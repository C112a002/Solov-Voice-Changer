"use strict";

/* Solov Voice Changer — Windows x64 桌面版（Electron）
   內建本機靜態伺服器提供網站檔案，讓麥克風、localStorage、
   Service Worker 等功能與網頁版一致運作；變聲在本機處理，
   AI 克隆直連使用者設定的 API。 */

const { app, BrowserWindow, session, shell, ipcMain } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

function startLocalServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        let pathname = decodeURIComponent(url.pathname);
        if (pathname === "/") pathname = "/index.html";
        const filePath = path.normalize(path.join(rootDir, pathname));
        if (!filePath.startsWith(rootDir)) {
          res.writeHead(403).end("Forbidden");
          return;
        }
        fs.readFile(filePath, (error, data) => {
          if (error) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" })
               .end("Not found");
            return;
          }
          res.writeHead(200, {
            "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] ||
                            "application/octet-stream",
            "Cache-Control": "no-cache",
          }).end(data);
        });
      } catch (_) {
        res.writeHead(500).end("Server error");
      }
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

let mainWindow = null;

async function createWindow() {
  const siteRoot = path.join(__dirname, "app");
  const port = await startLocalServer(siteRoot);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 880,
    minWidth: 420,
    minHeight: 600,
    autoHideMenuBar: true,
    backgroundColor: "#14121f",
    title: "Solov Voice Changer",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // 即時變臉的輸出視窗（同源）開成 App 內視窗，供 OBS 視窗擷取；
  // 其他外部連結（服務商文件等）用系統瀏覽器開啟
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === "127.0.0.1" && parsed.searchParams.has("output")) {
        return {
          action: "allow",
          overrideBrowserWindowOptions: {
            width: 1280,
            height: 720,
            autoHideMenuBar: true,
            backgroundColor: "#191423",
            title: "Solov 即時變臉輸出",
            webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
          },
        };
      }
    } catch (_) {}
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // 只允許開啟白名單官方連結（VB-CABLE 下載、GitHub）
  ipcMain.handle("solov:open-external", async (_event, url) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" &&
          ["vb-audio.com", "github.com", "obsproject.com"].includes(parsed.hostname)) {
        await shell.openExternal(url);
        return true;
      }
    } catch (_) {}
    return false;
  });

  app.whenReady().then(() => {
    // 允許麥克風與攝影機（錄音／即時監聽／克隆參考音檔／即時變臉追蹤）
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      callback(permission === "media");
    });
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

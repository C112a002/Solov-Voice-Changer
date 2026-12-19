"use strict";

/* 桌面版橋接：只暴露開啟官方外部連結的能力（白名單在主程序檢查）。 */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("solovDesktop", {
  isDesktop: true,
  platform: process.platform,
  openExternal: (url) => ipcRenderer.invoke("solov:open-external", url),
});

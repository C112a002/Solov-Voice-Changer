"use strict";

/* 把網站檔案複製到 desktop/app/，供 Electron 打包。
   網站原始碼在儲存庫根目錄，這裡只做複製，不修改來源。 */

const fs = require("fs");
const path = require("path");

const repoRoot = path.join(__dirname, "..");
const target = path.join(__dirname, "app");

const FILES = [
  "index.html",
  "styles.css",
  "app.js",
  "face.js",
  "stream.js",
  "favicon.svg",
  "icon-192.png",
  "icon-512.png",
  "manifest.webmanifest",
  "sw.js",
];
const DIRS = ["vendor", "licenses"];

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

for (const file of FILES) {
  fs.copyFileSync(path.join(repoRoot, file), path.join(target, file));
}
for (const dir of DIRS) {
  fs.cpSync(path.join(repoRoot, dir), path.join(target, dir), { recursive: true });
}

console.log(`Site files copied to ${target}`);

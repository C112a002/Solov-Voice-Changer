# Solov Voice Changer — Windows x64 桌面版

以 Electron 打包網站本體（變聲器、文字轉語音、AI 聲音克隆），
內建本機靜態伺服器提供檔案，麥克風與設定保存方式與網頁版一致。

## 下載

到儲存庫的 [Releases](https://github.com/C112a002/Solov-Voice-Changer/releases/latest) 下載：

- `Solov-Voice-Changer-Setup-x64.exe` — 安裝版（建議）
- `Solov-Voice-Changer-Portable-x64.exe` — 免安裝版，下載後直接執行

未經程式碼簽章，Windows SmartScreen 可能跳出提醒，
點「其他資訊 → 仍要執行」即可。

## 自己編譯

需要 Node.js 22+，在 Windows 上執行：

```bash
cd desktop
npm install
npm run dist
```

產出在 `desktop/dist/`。`npm run dist` 會先把網站檔案複製到
`desktop/app/` 再以 electron-builder 打包 x64 安裝版與免安裝版。

也可以在 GitHub Actions 手動執行 **Build Windows x64 App** workflow，
它會在 Windows runner 上編譯並發布到 Releases。

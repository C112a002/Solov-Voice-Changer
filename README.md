# Solov Voice Changer

變聲器 × 文字轉語音網站。純前端、零後端：錄音、變聲與朗讀全部在瀏覽器本機完成，音檔不會上傳到任何伺服器。

**線上使用：** https://c112a002.github.io/Solov-Voice-Changer/

## 功能

### 變聲器
- **錄音**：使用麥克風直接錄音，附即時音量表與計時
- **上傳音檔**：拖放或選擇 MP3、WAV、M4A、OGG、WebM 等檔案
- **12 種預設聲音**：原聲、花栗鼠、可愛、低沉大叔、惡魔、機器人、外星人、回音山谷、電話、廣播主持、慢動作、快轉
- **手動調整**：音調（±12 半音）、速度、回音、混響、機器人（環形調變）、失真，以及自然／明亮／悶沉／電話／廣播五種音色
- **即時變聲監聽**：邊說邊聽變聲效果（相位聲碼器音高偏移），換預設、調參數即時套用；請戴耳機避免回授
- **專業參數**：三段 EQ（低／中／高）、輸出增益、聲像、回音間隔
- **音檔編輯**：波形裁切範圍、淡入／淡出、音量正規化（峰值 -1 dB）
- **自訂預設**：儲存自己的參數組合，可匯出／匯入 JSON 備份分享
- **裝置選擇**：指定麥克風輸入與輸出裝置（輸出切換需瀏覽器支援 `setSinkId`）
- **波形顯示**與播放進度，聽到的效果與下載的一致
- **專業匯出**：WAV／MP3 雙格式。WAV 可選取樣率（22,050／44,100／48,000 Hz）、位元深度（16／24-bit PCM、32-bit Float）；MP3 可選位元率（128～320 kbps，附 ID3 標籤）；單／立體聲；或一鍵把 12 種預設全部渲染打包成 ZIP
- **快捷鍵**：R 錄音、M 即時監聽、P 播放變聲、S 停止、D 下載

### 文字轉語音
- 使用瀏覽器的 Speech Synthesis 朗讀文字（最長 5000 字，自動分段避免中斷）
- 可選裝置上的所有語音，中文語音自動排在最前面，可依語言篩選
- 調整語速、音調、音量，支援暫停／繼續／停止
- **插入停頓**標記、**預估朗讀時間**、朗讀時顯示目前段落
- **文稿庫**：儲存最多 20 篇常用文稿，隨時載入朗讀
- 範例文字一鍵填入，草稿自動保存在瀏覽器

### PWA
- 可安裝到主畫面（支援的瀏覽器會出現「安裝 App」按鈕）
- Service Worker 快取核心檔案，離線也能開啟使用

## 技術

| 項目 | 說明 |
| --- | --- |
| 架構 | 純 HTML / CSS / JavaScript，無框架、無外部資源（圖示已內嵌） |
| 圖示 | Google Material Symbols Rounded，Apache License 2.0，可免費商用 |
| 變聲 | Web Audio API：`playbackRate` 變調、WaveShaper 失真、BiquadFilter 音色與 EQ、環形調變、Delay 回音、Convolver 混響、StereoPanner 聲像、DynamicsCompressor 防爆音 |
| 即時監聽 | 自製相位聲碼器（phase vocoder）：STFT 真實頻率估計與頻譜搬移，不改變時間流速 |
| 錄音 | `getUserMedia` + `MediaRecorder`（依瀏覽器自動選擇 WebM/Opus 或 MP4） |
| 朗讀 | `speechSynthesis`，長文自動切段排隊 |
| 匯出 | `OfflineAudioContext` 渲染後編碼為 WAV（16／24-bit PCM、32-bit Float）或 MP3（lamejs，128～320 kbps，ID3v2.4 標籤）；批次匯出以自製 ZIP（store）打包 |
| PWA | `manifest.webmanifest` + Service Worker（網路優先、快取備援） |

## 本機執行

麥克風錄音需要安全環境（HTTPS 或 localhost），直接用 `file://` 開啟時錄音會被瀏覽器擋下，其他功能仍可使用。

```bash
# 任選一種，在專案根目錄執行
python3 -m http.server 8000
# 或
npx serve .
```

然後開啟 http://localhost:8000

## 瀏覽器支援

- Chrome / Edge：完整支援
- Safari（macOS / iOS）：支援錄音（MP4）、變聲與朗讀；可選語音依系統而定
- Firefox：支援變聲與朗讀，錄音格式依版本而定

## 隱私

- 錄音與上傳的音檔只存在於瀏覽器記憶體，不會上傳
- 效果設定、朗讀草稿與語音選擇保存在瀏覽器的 `localStorage`，清除瀏覽資料即可刪除

## MP3 編碼授權

MP3 編碼使用 [lamejs](https://github.com/zhuker/lamejs)（[LAME](https://lame.sourceforge.net) 的 JavaScript 移植版），以 LGPL 授權，可用於商業程式。依授權條件：編碼器保持為獨立檔案 `vendor/lame.min.js`（未經修改，lamejs 1.2.1）、網站頁尾與本文件標示出處並連結 LAME 官網。授權說明附於 `licenses/lamejs-LICENSE.txt`。

## 圖示授權

網站圖示來自 [Google Fonts Icons](https://fonts.google.com/icons) 的 [Material Symbols](https://github.com/google/material-design-icons)，以 Apache License 2.0 授權，可免費使用於商業產品，修改與再散布亦可。授權全文附於 `licenses/Material-Symbols-Apache-2.0.txt`。

## 檔案

```
index.html            頁面結構（含 Material Symbols SVG sprite）
styles.css            樣式
app.js                變聲器與文字轉語音邏輯
favicon.svg           網站圖示
icon-192.png          PWA 圖示
icon-512.png          PWA 圖示
manifest.webmanifest  PWA 設定
sw.js                 Service Worker（離線快取）
vendor/lame.min.js    MP3 編碼器（lamejs 1.2.1，LGPL，未經修改）
licenses/     第三方授權文件（Material Symbols，Apache 2.0）
```

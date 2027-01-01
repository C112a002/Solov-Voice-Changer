# Solov Voice Changer

變聲器 × 文字轉語音 × AI 聲音克隆網站。純前端、零後端：錄音、變聲與朗讀在瀏覽器本機完成；AI 克隆由瀏覽器直接連到使用者自訂的 API，本站沒有伺服器，不會收到 API Key 或音檔。

**線上使用：** https://c112a002.github.io/Solov-Voice-Changer/

## 功能

### 變聲器
- **錄音**：使用麥克風直接錄音，附即時音量表與計時
- **上傳音檔**：拖放或選擇 MP3、WAV、M4A、OGG、WebM 等檔案
- **12 種預設聲音**：原聲、花栗鼠、可愛、低沉大叔、惡魔、機器人、外星人、回音山谷、電話、廣播主持、慢動作、快轉
- **手動調整**：音調（±12 半音）、速度、回音、混響、機器人（環形調變）、失真，以及自然／明亮／悶沉／電話／廣播五種音色
- **即時變聲監聽**：邊說邊聽變聲，換預設、調參數即時套用。AudioWorklet 相位聲碼器音高偏移，三段延遲模式（低延遲／平衡／高品質，顯示估計延遲），內建噪音門（門檻可調）與自動增益 AGC
- **虛擬麥克風輸出**：偵測 VB-CABLE，一鍵把變聲輸出送進 CABLE Input，Discord／遊戲選 CABLE Output 當麥克風。含輸出指示燈、CABLE Output 回送電平偵測與一鍵鏈路測試（測試音送入後自動確認收到，再用預設裝置播確認音）
- **平滑過渡**：pitch 與噪音門門檻漸變、延遲模式切換 crossfade，減少爆音；音量表標示噪音門門檻位置（dB 刻度）
- **Formant Shift**：音色／聲道大小與音調獨立調整（±12 半音，頻譜包絡搬移）。往上更像小孩／女生，往下更像大人／巨人
- **Autotune**：YIN 音高偵測吸附到半音階／C 大調／A 小調／五聲音階，強度與速度可調（硬核機器人修音或輕微自然校正）
- **Chorus／Flanger**：雙延遲 LFO 合唱加厚（Rate／Depth／Mix）、短延遲回授掃頻金屬感
- **Bitcrusher**：位元量化（16→3 bit）＋取樣保持，8-bit 復古遊戲與破電話感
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
- **Kokoro 中文 AI 語音**：100 種中文語音（女聲 55＋男聲 45，Kokoro-82M v1.1-zh，Apache-2.0），瀏覽器本機生成，首次需下載模型（約 122～156MB，之後快取），可下載 WAV 或送到變聲器
- 範例文字一鍵填入，草稿自動保存在瀏覽器

### AI 聲音克隆（自訂 API 與模型）
- **自訂 API**：可填任意 Base URL、API Key、模型名稱與 Voice ID，設定保存在瀏覽器（金鑰可選擇是否記住），可匯出／匯入設定 JSON（不含金鑰）
- **內建服務商模式**：
  - **ElevenLabs**：上傳參考音檔建立 Instant Voice Clone（`POST /v1/voices/add`），以 `model_id` + Voice ID 生成，支援穩定度／相似度調整
  - **Fish Audio**：建立克隆聲音模型（`POST /model`），或參考音檔＋逐字稿零樣本克隆（MessagePack `references`），模型以 header 指定（s2.1-pro 等）
  - **OpenAI**：`POST /v1/audio/speech`，內建聲音或自訂 `voice_` ID，支援語氣指示
  - **自訂 OpenAI 相容 API**：自架 TTS／克隆伺服器（Kokoro、CosyVoice 相容閘道等）
  - **本機伺服器**：在本機跑 RVC／Seed-VC／OpenVoice 並提供 OpenAI 相容介面，零 API 費用
  - **完全自訂範本**：自訂路徑、Headers、Body JSON，支援 `{{text}}`、`{{model}}`、`{{voice}}`、`{{apiKey}}` 等變數
- **測試連線**顯示位址、延遲與 streaming 支援狀態；**取得模型清單**（服務商支援時）
- 參考音檔可上傳，或直接用變聲器目前錄好的聲音；建立克隆前需勾選授權確認
- **參考音檔品質檢查**：上傳後自動分析並給出分數與改善建議，可展開詳細數據（時長、峰值、RMS、靜音比例、削波、估計 SNR）
- **批次生成佇列**：空行分隔多段文字或拖入／匯入 .txt 依序生成，顯示每段狀態，可中途取消；失敗段落保留原始文字，可直接重試或帶回編輯
- 生成結果可播放、下載（MP3／WAV／Opus）、送回變聲器，或一鍵套用目前變聲效果試聽，並保留本次生成紀錄
- 注意：請求由瀏覽器直連服務商，若服務商不允許跨域（CORS）會被擋下，需改用支援 CORS 的代理或自架相容伺服器；AI 生成依服務商條款計費

### Windows x64 桌面版
- 網站右上角「安裝 App」可下載 **Windows x64 安裝版**（`Solov-Voice-Changer-Setup-x64.exe`）或**免安裝版**（`Solov-Voice-Changer-Portable-x64.exe`），發布於 [Releases](https://github.com/C112a002/Solov-Voice-Changer/releases/latest)
- 以 Electron 打包（`desktop/`），GitHub Actions 在 Windows runner 編譯；未簽章，SmartScreen 提醒點「其他資訊 → 仍要執行」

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
| AI 克隆 | 瀏覽器直連使用者自訂 API（ElevenLabs／Fish Audio／OpenAI／OpenAI 相容／自訂範本）；Fish 零樣本克隆使用自製 MessagePack 編碼 |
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

- 錄音與上傳的音檔只存在於瀏覽器記憶體；只有使用 AI 克隆時，參考音檔與文字才會送到你自己設定的 AI 服務商
- API Key 只送到你填的 API 位址；勾選「記住」時保存在這台裝置的 `localStorage`，匯出設定不含金鑰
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

## 即時變臉（v1.5.0，Minecraft 皮膚 v1.6.0）

- 匯入 VRM／GLB 模型（或拖放），攝影機臉部追蹤即時驅動頭部、眨眼、張嘴、微笑（MediaPipe Face Landmarker，Apache-2.0；three.js／three-vrm，MIT，首次使用從 CDN 載入）
- 內建示範頭像，不匯入模型也能先測試
- **Minecraft 皮膚轉模型**：匯入 64x64／64x32 皮膚 PNG，或輸入玩家名稱直接抓取皮膚，自動組裝成方塊人物（含外層、經典／纖細手臂），眨眼會即時反映（無眉毛／嘴巴動畫）；支援披風（匯入 PNG 或抓取 OptiFine 披風）與自訂名稱標籤文字／顯示開關
- 「開啟輸出視窗」產生只有模型的 1280×720 乾淨畫面；在 OBS 以「視窗擷取」擷取並啟動虛擬攝影機，即可在 Google Meet／Discord 選「OBS Virtual Camera」用模型露臉（Windows 虛擬攝影機需驅動，透過 OBS 是業界標準做法）
- 追蹤與渲染都在本機完成，攝影機畫面不上傳

## 即時 AI 變聲（v1.7.0，本機 RVC 串流）

- AI 聲音克隆分頁步驟 4：麥克風音訊以 16kHz PCM16 小塊經 WebSocket 送到本機伺服器轉換後即時播放，可輸出到虛擬麥克風（CABLE Input）
- 伺服器腳本 `server/rvc_stream_server.py`：`pip install websockets numpy` 後執行為 passthrough 測試模式；`pip install rvc-python` 並以 `--model` 指定 RVC 模型即啟用即時轉換，支援音高偏移與 100/200/400ms 切塊
- 顯示來回延遲與送收塊數；零 API 費用，延遲取決於 GPU

## 即時變臉強化（v1.9.0）

- One Euro Filter 速度自適應平滑、更多 blendshape（眉毛、眼神、ee/oh/ou 嘴型）、追蹤遺失緩回中性＋狀態燈、鏡像切換
- Minecraft：slim 自動偵測、披風彈簧擺動、名稱標籤顏色/粗體、全身/半身切換
- 模型資訊與最近使用清單、重置姿勢/參數、三種示範頭像、輸出 720p/1080p、漸層/透明/圖片背景、渲染 FPS、WebM 錄影
- 嘴型同步麥克風音量、表情風格預設（自然/可愛/機器人）、快捷鍵（空白鍵攝影機、R 重置）、新手引導

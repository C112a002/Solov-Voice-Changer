"use strict";

/* =========================================================
   Solov Voice Changer
   變聲器（Web Audio API）＋ 文字轉語音（Speech Synthesis）
   所有處理都在瀏覽器本機完成，音檔不會上傳。
   ========================================================= */

const $ = (id) => document.getElementById(id);

/* Material Symbols 圖示（定義在 index.html 的 SVG sprite） */
const iconUse = (name) => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;

/* ---------------- 分頁切換 ---------------- */
const tabs = [
  { tab: $("tabVoice"), panel: $("panelVoice"), hash: "voice" },
  { tab: $("tabTts"), panel: $("panelTts"), hash: "tts" },
];
function activateTab(index, updateHash = true) {
  tabs.forEach((t, i) => {
    const active = i === index;
    t.tab.classList.toggle("active", active);
    t.tab.setAttribute("aria-selected", String(active));
    t.panel.hidden = !active;
  });
  if (updateHash) history.replaceState(null, "", "#" + tabs[index].hash);
  if (index === 0) drawWaveform(lastProgress);
}
tabs.forEach((t, i) => t.tab.addEventListener("click", () => activateTab(i)));
if (location.hash === "#tts") activateTab(1, false);

/* =========================================================
   變聲器
   ========================================================= */

const PRESETS = [
  { id: "original", icon: "mic",            color: "#a5b4fc", name: "原聲",     pitch: 0,   speed: 1,    echo: 0,  reverb: 0,  robot: 0,  distortion: 0,  tone: "natural", ringFreq: 35 },
  { id: "chipmunk", icon: "pets",           color: "#fbbf24", name: "花栗鼠",   pitch: 9,   speed: 1.05, echo: 0,  reverb: 8,  robot: 0,  distortion: 0,  tone: "bright",  ringFreq: 35 },
  { id: "cute",     icon: "local_florist",  color: "#f9a8d4", name: "可愛",     pitch: 6,   speed: 1.02, echo: 0,  reverb: 18, robot: 0,  distortion: 0,  tone: "bright",  ringFreq: 35 },
  { id: "deep",     icon: "man",            color: "#93c5fd", name: "低沉大叔", pitch: -7,  speed: 0.92, echo: 0,  reverb: 12, robot: 0,  distortion: 0,  tone: "muffled", ringFreq: 35 },
  { id: "demon",    icon: "skull",          color: "#fb7185", name: "惡魔",     pitch: -10, speed: 0.85, echo: 25, reverb: 40, robot: 25, distortion: 30, tone: "muffled", ringFreq: 28 },
  { id: "robot",    icon: "smart_toy",      color: "#67e8f9", name: "機器人",   pitch: -2,  speed: 0.98, echo: 0,  reverb: 5,  robot: 92, distortion: 12, tone: "radio",   ringFreq: 32 },
  { id: "alien",    icon: "planet",         color: "#86efac", name: "外星人",   pitch: 4,   speed: 1,    echo: 32, reverb: 22, robot: 55, distortion: 5,  tone: "bright",  ringFreq: 85 },
  { id: "canyon",   icon: "terrain",        color: "#fdba74", name: "回音山谷", pitch: 0,   speed: 1,    echo: 78, reverb: 55, robot: 0,  distortion: 0,  tone: "natural", ringFreq: 35 },
  { id: "phone",    icon: "call",           color: "#6ee7b7", name: "電話",     pitch: 0,   speed: 1,    echo: 0,  reverb: 0,  robot: 0,  distortion: 18, tone: "phone",   ringFreq: 35 },
  { id: "radio",    icon: "radio",          color: "#c4b5fd", name: "廣播主持", pitch: -1,  speed: 1,    echo: 0,  reverb: 10, robot: 0,  distortion: 22, tone: "radio",   ringFreq: 35 },
  { id: "slowmo",   icon: "slow_motion_video", color: "#7dd3fc", name: "慢動作",   pitch: -5,  speed: 0.62, echo: 10, reverb: 15, robot: 0,  distortion: 0,  tone: "muffled", ringFreq: 35 },
  { id: "fast",     icon: "rocket_launch",  color: "#fca5a5", name: "快轉",     pitch: 3,   speed: 1.55, echo: 0,  reverb: 0,  robot: 0,  distortion: 0,  tone: "bright",  ringFreq: 35 },
];

const SLIDERS = [
  { key: "pitch",      format: (v) => (v > 0 ? "+" : "") + v + " 半音" },
  { key: "speed",      format: (v) => Number(v).toFixed(2) + "×" },
  { key: "echo",       format: (v) => v + "%" },
  { key: "reverb",     format: (v) => v + "%" },
  { key: "robot",      format: (v) => v + "%" },
  { key: "distortion", format: (v) => v + "%" },
];

let ringFreq = 35;           // 機器人環形調變頻率（由預設決定）
let activePresetId = "original";
let audioBuffer = null;      // 已解碼的原始聲音
let sourceName = "";
let peaks = null;            // 波形峰值
let lastProgress = 0;

function readSettings() {
  const s = { tone: $("toneSelect").value, ringFreq };
  for (const { key } of SLIDERS) s[key] = Number($("set-" + key).value);
  return s;
}

function refreshSliderLabels() {
  for (const { key, format } of SLIDERS) {
    $("val-" + key).textContent = format($("set-" + key).value);
  }
}

function markCustom() {
  activePresetId = null;
  document.querySelectorAll(".preset").forEach((el) => el.classList.remove("active"));
  saveVoiceSettings();
}

function applyPreset(preset) {
  activePresetId = preset.id;
  ringFreq = preset.ringFreq;
  for (const { key } of SLIDERS) $("set-" + key).value = preset[key];
  $("toneSelect").value = preset.tone;
  refreshSliderLabels();
  document.querySelectorAll(".preset").forEach((el) =>
    el.classList.toggle("active", el.dataset.preset === preset.id));
  saveVoiceSettings();
  setPlaybackStatus(audioBuffer ? `已切換為「${preset.name}」，按播放變聲聽聽看。` : `已選擇「${preset.name}」，錄音或上傳後即可播放。`);
}

/* 預設按鈕 */
const presetGrid = $("presetGrid");
for (const preset of PRESETS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "preset";
  btn.dataset.preset = preset.id;
  btn.innerHTML = `<span class="preset-icon" style="--icon-color:${preset.color}" aria-hidden="true">${iconUse(preset.icon)}</span><span class="preset-name">${preset.name}</span>`;
  btn.addEventListener("click", () => applyPreset(preset));
  presetGrid.appendChild(btn);
}

for (const { key } of SLIDERS) {
  $("set-" + key).addEventListener("input", () => { refreshSliderLabels(); markCustom(); });
}
$("toneSelect").addEventListener("change", markCustom);
$("resetBtn").addEventListener("click", () => applyPreset(PRESETS[0]));

/* 設定保存（只存在這台裝置的瀏覽器） */
function saveVoiceSettings() {
  try {
    localStorage.setItem("solov-voice-settings", JSON.stringify({ ...readSettings(), activePresetId }));
  } catch (_) { /* 私密模式等情況忽略 */ }
}
function restoreVoiceSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("solov-voice-settings") || "null");
    if (!saved) { applyPreset(PRESETS[0]); return; }
    ringFreq = saved.ringFreq || 35;
    for (const { key } of SLIDERS) if (saved[key] != null) $("set-" + key).value = saved[key];
    if (saved.tone) $("toneSelect").value = saved.tone;
    activePresetId = saved.activePresetId || null;
    refreshSliderLabels();
    document.querySelectorAll(".preset").forEach((el) =>
      el.classList.toggle("active", el.dataset.preset === activePresetId));
  } catch (_) {
    applyPreset(PRESETS[0]);
  }
}

/* ---------------- 音訊處理鏈 ---------------- */

function distortionCurve(amount) {
  const k = amount * 90;
  const curve = new Float32Array(512);
  for (let i = 0; i < 512; i++) {
    const x = (i / 511) * 2 - 1;
    curve[i] = ((3 + k) * x * 0.35) / (1 + k * Math.abs(x));
  }
  return curve;
}

function impulseResponse(ctx, seconds, decay) {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const buffer = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return buffer;
}

function toneFilters(ctx, tone) {
  const make = (type, freq, q, gain) => {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    if (q != null) f.Q.value = q;
    if (gain != null) f.gain.value = gain;
    return f;
  };
  switch (tone) {
    case "bright":  return [make("highshelf", 3800, null, 6), make("lowshelf", 240, null, -2)];
    case "muffled": return [make("lowpass", 950, 0.4), make("lowshelf", 200, null, 3)];
    case "phone":   return [make("highpass", 420), make("lowpass", 3300), make("peaking", 1300, 0.8, 5)];
    case "radio":   return [make("highpass", 520), make("lowpass", 4600), make("peaking", 2100, 0.7, 4)];
    default:        return [];
  }
}

/**
 * 建立變聲處理鏈。回傳 { start, stop, totalDuration }。
 * 同一套鏈同時用於即時播放（AudioContext）與下載渲染（OfflineAudioContext），
 * 所以聽到的和下載到的會一致。
 */
function buildVoiceGraph(ctx, buffer, settings, destination) {
  const playbackRate = Math.pow(2, settings.pitch / 12) * settings.speed;
  const echo = settings.echo / 100;
  const reverb = settings.reverb / 100;
  const robot = settings.robot / 100;
  const distortion = settings.distortion / 100;

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = playbackRate;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 18;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.18;
  compressor.connect(destination);

  const master = ctx.createGain();
  master.gain.value = 0.92;
  master.connect(compressor);

  // 輸入 → 失真 → 音色濾波
  let head = ctx.createGain();
  head.gain.value = 0.95;
  source.connect(head);
  if (distortion > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortionCurve(distortion);
    shaper.oversample = "4x";
    head.connect(shaper);
    head = shaper;
  }
  for (const filter of toneFilters(ctx, settings.tone)) {
    head.connect(filter);
    head = filter;
  }

  // 機器人：環形調變（dry / wet 混合）
  const oscillators = [];
  const dry = ctx.createGain();
  dry.gain.value = 1 - robot * 0.88;
  head.connect(dry);
  dry.connect(master);
  if (robot > 0) {
    const ring = ctx.createGain();
    ring.gain.value = 0;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = settings.ringFreq || 35;
    const oscGain = ctx.createGain();
    oscGain.gain.value = robot;
    osc.connect(oscGain);
    oscGain.connect(ring.gain);
    head.connect(ring);
    ring.connect(master);
    oscillators.push(osc);
  }

  // 回音
  if (echo > 0) {
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.27;
    const feedback = ctx.createGain();
    feedback.gain.value = echo * 0.52;
    const wet = ctx.createGain();
    wet.gain.value = echo * 0.55;
    master.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(compressor);
  }

  // 混響
  if (reverb > 0) {
    const convolver = ctx.createConvolver();
    convolver.buffer = impulseResponse(ctx, 1.1 + reverb * 1.9, 2.6);
    const wet = ctx.createGain();
    wet.gain.value = reverb * 0.65;
    master.connect(convolver);
    convolver.connect(wet);
    wet.connect(compressor);
  }

  const tail = Math.max(echo > 0 ? 1.4 : 0, reverb > 0 ? 2.1 : 0);
  return {
    totalDuration: buffer.duration / playbackRate + tail,
    start(when = 0) {
      source.start(when);
      oscillators.forEach((o) => o.start(when));
    },
    stop() {
      try { source.stop(); } catch (_) {}
      oscillators.forEach((o) => { try { o.stop(); } catch (_) {} });
    },
    onEnded: (fn) => { source.onended = fn; },
  };
}

/* ---------------- 載入聲音 ---------------- */

let sharedCtx = null;
function getAudioContext() {
  if (!sharedCtx) sharedCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (sharedCtx.state === "suspended") sharedCtx.resume();
  return sharedCtx;
}

function setPlaybackStatus(text) { $("playbackStatus").textContent = text; }

function formatDuration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

async function loadAudioData(arrayBuffer, name) {
  stopPlayback();
  const ctx = getAudioContext();
  audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  sourceName = name;
  computePeaks();
  lastProgress = 0;
  drawWaveform(0);
  $("progressBar").style.width = "0%";
  $("sourceInfo").textContent =
    `已載入：${name}（${formatDuration(audioBuffer.duration)}，${audioBuffer.numberOfChannels} 聲道）`;
  for (const id of ["playOriginalBtn", "playTransformedBtn", "downloadBtn"]) $(id).disabled = false;
  setPlaybackStatus("載入完成，選好聲音後按「播放變聲」。");
}

function computePeaks() {
  const count = 220;
  const data = audioBuffer.getChannelData(0);
  const block = Math.max(1, Math.floor(data.length / count));
  peaks = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let max = 0;
    const start = i * block;
    for (let j = 0; j < block; j += Math.max(1, Math.floor(block / 64))) {
      const v = Math.abs(data[start + j] || 0);
      if (v > max) max = v;
    }
    peaks[i] = Math.max(0.03, max);
  }
}

function drawWaveform(progress = 0) {
  const canvas = $("waveform");
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight || 96;
  if (!width) return;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const g = canvas.getContext("2d");
  g.scale(dpr, dpr);
  g.clearRect(0, 0, width, height);

  const bars = peaks ? peaks.length : 90;
  const barWidth = width / bars;
  const mid = height / 2;
  for (let i = 0; i < bars; i++) {
    const level = peaks ? peaks[i] : 0.08 + 0.05 * Math.sin(i * 0.55);
    const h = Math.max(3, level * (height - 14));
    const played = peaks && i / bars <= progress;
    g.fillStyle = played ? "#22d3ee" : "rgba(167,165,201,0.55)";
    const x = i * barWidth + barWidth * 0.22;
    const w = Math.max(1.5, barWidth * 0.56);
    g.beginPath();
    g.roundRect(x, mid - h / 2, w, h, w / 2);
    g.fill();
  }
}
window.addEventListener("resize", () => drawWaveform(lastProgress));

/* 上傳 */
const dropZone = $("dropZone");
const fileInput = $("fileInput");
dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
});
["dragenter", "dragover"].forEach((ev) =>
  dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add("dragover"); }));
["dragleave", "drop"].forEach((ev) =>
  dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove("dragover"); }));
dropZone.addEventListener("drop", (e) => {
  const file = e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) handleFile(file);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) handleFile(fileInput.files[0]);
  fileInput.value = "";
});

async function handleFile(file) {
  setPlaybackStatus(`正在讀取 ${file.name}…`);
  try {
    await loadAudioData(await file.arrayBuffer(), file.name);
  } catch (_) {
    setPlaybackStatus("這個檔案無法解碼，請換一個音檔試試（MP3、WAV、M4A 通常沒問題）。");
  }
}

/* ---------------- 錄音 ---------------- */

let mediaRecorder = null;
let mediaStream = null;
let recordedChunks = [];
let recordStartedAt = 0;
let recordTimerId = null;
let levelRafId = null;

$("recordBtn").addEventListener("click", async () => {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setPlaybackStatus("這個瀏覽器不支援錄音，請改用上傳音檔。");
    return;
  }
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (_) {
    setPlaybackStatus("無法使用麥克風：請允許麥克風權限，並確認是在 HTTPS 網站上開啟。");
    return;
  }

  const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]
    .find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  mediaRecorder = new MediaRecorder(mediaStream, mimeType ? { mimeType } : undefined);
  recordedChunks = [];
  mediaRecorder.addEventListener("dataavailable", (e) => {
    if (e.data.size > 0) recordedChunks.push(e.data);
  });
  mediaRecorder.addEventListener("stop", onRecordingStop);
  mediaRecorder.start(250);

  stopPlayback();
  recordStartedAt = Date.now();
  $("recordBtn").classList.add("recording");
  $("recordLabel").textContent = "停止錄音";
  setPlaybackStatus("錄音中…說完後再按一次停止。");
  recordTimerId = setInterval(() => {
    const sec = Math.floor((Date.now() - recordStartedAt) / 1000);
    $("recordTimer").textContent =
      String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
  }, 250);
  startLevelMeter(mediaStream);
});

function startLevelMeter(stream) {
  const ctx = getAudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  const tick = () => {
    analyser.getByteTimeDomainData(data);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
    $("levelBar").style.width = Math.min(100, peak * 130) + "%";
    levelRafId = requestAnimationFrame(tick);
  };
  tick();
}

async function onRecordingStop() {
  clearInterval(recordTimerId);
  cancelAnimationFrame(levelRafId);
  $("levelBar").style.width = "0%";
  $("recordBtn").classList.remove("recording");
  $("recordLabel").textContent = "開始錄音";
  $("recordTimer").textContent = "00:00";
  if (mediaStream) mediaStream.getTracks().forEach((t) => t.stop());
  mediaStream = null;

  const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || "audio/webm" });
  mediaRecorder = null;
  if (blob.size === 0) {
    setPlaybackStatus("沒有錄到聲音，請再試一次。");
    return;
  }
  setPlaybackStatus("正在處理錄音…");
  try {
    const time = new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    await loadAudioData(await blob.arrayBuffer(), `我的錄音 ${time}`);
  } catch (_) {
    setPlaybackStatus("錄音處理失敗，請再錄一次。");
  }
}

/* ---------------- 播放 ---------------- */

let currentGraph = null;
let progressRafId = null;

function stopPlayback() {
  if (currentGraph) { currentGraph.stop(); currentGraph = null; }
  cancelAnimationFrame(progressRafId);
  $("stopBtn").disabled = true;
}

function playWithSettings(settings, label) {
  if (!audioBuffer) return;
  stopPlayback();
  const ctx = getAudioContext();
  const graph = buildVoiceGraph(ctx, audioBuffer, settings, ctx.destination);
  currentGraph = graph;
  const startedAt = ctx.currentTime;
  graph.start();
  $("stopBtn").disabled = false;
  setPlaybackStatus(`播放${label}中…`);

  const tick = () => {
    if (currentGraph !== graph) return;
    const elapsed = ctx.currentTime - startedAt;
    lastProgress = Math.min(1, elapsed / graph.totalDuration);
    $("progressBar").style.width = lastProgress * 100 + "%";
    drawWaveform(lastProgress);
    if (elapsed < graph.totalDuration) {
      progressRafId = requestAnimationFrame(tick);
    } else {
      currentGraph = null;
      $("stopBtn").disabled = true;
      setPlaybackStatus("播放結束。");
    }
  };
  tick();
}

$("playOriginalBtn").addEventListener("click", () =>
  playWithSettings({ pitch: 0, speed: 1, echo: 0, reverb: 0, robot: 0, distortion: 0, tone: "natural", ringFreq: 35 }, "原聲"));
$("playTransformedBtn").addEventListener("click", () =>
  playWithSettings(readSettings(), "變聲"));
$("stopBtn").addEventListener("click", () => {
  stopPlayback();
  lastProgress = 0;
  $("progressBar").style.width = "0%";
  drawWaveform(0);
  setPlaybackStatus("已停止。");
});

/* ---------------- 下載 WAV ---------------- */

function encodeWav(buffer) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const length = buffer.length * channels;
  const bytes = new DataView(new ArrayBuffer(44 + length * 2));
  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) bytes.setUint8(offset + i, str.charCodeAt(i));
  };
  writeString(0, "RIFF");
  bytes.setUint32(4, 36 + length * 2, true);
  writeString(8, "WAVEfmt ");
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);                       // PCM
  bytes.setUint16(22, channels, true);
  bytes.setUint32(24, buffer.sampleRate, true);
  bytes.setUint32(28, buffer.sampleRate * channels * 2, true);
  bytes.setUint16(32, channels * 2, true);
  bytes.setUint16(34, 16, true);
  writeString(36, "data");
  bytes.setUint32(40, length * 2, true);

  const channelData = [];
  for (let ch = 0; ch < channels; ch++) channelData.push(buffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < channels; ch++) {
      const sample = Math.max(-1, Math.min(1, channelData[ch][i]));
      bytes.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([bytes.buffer], { type: "audio/wav" });
}

$("downloadBtn").addEventListener("click", async () => {
  if (!audioBuffer) return;
  const btn = $("downloadBtn");
  btn.disabled = true;
  btn.textContent = "處理中…";
  try {
    const settings = readSettings();
    const sampleRate = 44100;
    const rate = Math.pow(2, settings.pitch / 12) * settings.speed;
    const tail = Math.max(settings.echo > 0 ? 1.4 : 0, settings.reverb > 0 ? 2.1 : 0);
    const frames = Math.ceil((audioBuffer.duration / rate + tail) * sampleRate);
    const offline = new OfflineAudioContext(2, frames, sampleRate);
    const graph = buildVoiceGraph(offline, audioBuffer, settings, offline.destination);
    graph.start(0);
    const rendered = await offline.startRendering();
    const blob = encodeWav(rendered);

    const presetName = (PRESETS.find((p) => p.id === activePresetId) || {}).name || "自訂";
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `solov-voice-${presetName}-${stamp}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    setPlaybackStatus("WAV 已產生並開始下載。");
  } catch (_) {
    setPlaybackStatus("產生 WAV 時發生錯誤，請再試一次。");
  } finally {
    btn.disabled = false;
    btn.innerHTML = iconUse("download") + "下載 WAV";
  }
});

/* =========================================================
   文字轉語音
   ========================================================= */

const synth = window.speechSynthesis;
let voices = [];
let ttsChunks = [];
let ttsIndex = 0;
let ttsSpeaking = false;
let ttsPaused = false;
let ttsStopping = false;

function setTtsStatus(text) { $("ttsStatus").textContent = text; }

function populateVoices() {
  if (!synth) return;
  voices = synth.getVoices();
  const select = $("voiceSelect");
  const previous = select.value || localStorage.getItem("solov-tts-voice") || "";
  const rank = (v) => {
    const lang = (v.lang || "").toLowerCase();
    if (lang.startsWith("zh-tw")) return 0;
    if (lang.startsWith("zh-hk")) return 1;
    if (lang.startsWith("zh")) return 2;
    if (lang.startsWith("en")) return 3;
    return 4;
  };
  const sorted = [...voices].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  select.innerHTML = "";
  for (const voice of sorted) {
    const option = document.createElement("option");
    option.value = voice.voiceURI;
    option.textContent = `${voice.name}（${voice.lang}）${voice.default ? " · 預設" : ""}`;
    select.appendChild(option);
  }
  if (sorted.some((v) => v.voiceURI === previous)) select.value = previous;
  $("voiceCount").textContent = voices.length ? `· 共 ${voices.length} 種` : "";
  if (!voices.length) {
    select.innerHTML = '<option value="">（此裝置沒有可用語音）</option>';
  }
}

if (synth) {
  populateVoices();
  synth.addEventListener("voiceschanged", populateVoices);
} else {
  $("voiceSelect").innerHTML = '<option value="">（瀏覽器不支援文字轉語音）</option>';
  $("speakBtn").disabled = true;
  setTtsStatus("這個瀏覽器不支援文字轉語音，請換 Chrome、Edge 或 Safari 試試。");
}

$("voiceSelect").addEventListener("change", () => {
  try { localStorage.setItem("solov-tts-voice", $("voiceSelect").value); } catch (_) {}
});

const TTS_SLIDERS = [
  { id: "ttsRate", label: "val-ttsRate", format: (v) => Number(v).toFixed(2) + "×" },
  { id: "ttsPitch", label: "val-ttsPitch", format: (v) => Number(v).toFixed(2) },
  { id: "ttsVolume", label: "val-ttsVolume", format: (v) => Math.round(v * 100) + "%" },
];
function refreshTtsLabels() {
  for (const { id, label, format } of TTS_SLIDERS) $(label).textContent = format($(id).value);
}
for (const { id } of TTS_SLIDERS) $(id).addEventListener("input", refreshTtsLabels);

function updateCharCount() {
  $("charCount").textContent = `${$("ttsText").value.length} / 5000 字`;
}
$("ttsText").addEventListener("input", () => {
  updateCharCount();
  try { localStorage.setItem("solov-tts-text", $("ttsText").value); } catch (_) {}
});
$("clearTextBtn").addEventListener("click", () => {
  $("ttsText").value = "";
  updateCharCount();
  $("ttsText").focus();
});
document.querySelectorAll("[data-example]").forEach((chip) =>
  chip.addEventListener("click", () => {
    $("ttsText").value = chip.dataset.example;
    updateCharCount();
  }));

/* 長文切段，避免部分瀏覽器朗讀到一半中斷 */
function splitIntoChunks(text) {
  const sentences = text.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [text];
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    const piece = sentence.trim();
    if (!piece) continue;
    if (current && (current + piece).length > 160) {
      chunks.push(current);
      current = piece;
    } else {
      current += piece;
    }
    while (current.length > 220) {
      chunks.push(current.slice(0, 220));
      current = current.slice(220);
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function speakNextChunk() {
  if (ttsStopping || ttsIndex >= ttsChunks.length) {
    finishSpeaking(ttsStopping ? "已停止朗讀。" : "朗讀完成。");
    return;
  }
  const utterance = new SpeechSynthesisUtterance(ttsChunks[ttsIndex]);
  const voice = voices.find((v) => v.voiceURI === $("voiceSelect").value);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  }
  utterance.rate = Number($("ttsRate").value);
  utterance.pitch = Number($("ttsPitch").value);
  utterance.volume = Number($("ttsVolume").value);
  utterance.onend = () => { ttsIndex++; speakNextChunk(); };
  utterance.onerror = (e) => {
    if (e.error === "interrupted" || e.error === "canceled") return;
    ttsIndex++;
    speakNextChunk();
  };
  setTtsStatus(`朗讀中…第 ${ttsIndex + 1} / ${ttsChunks.length} 段`);
  synth.speak(utterance);
}

function finishSpeaking(message) {
  ttsSpeaking = false;
  ttsPaused = false;
  ttsStopping = false;
  $("speakBtn").disabled = false;
  $("pauseBtn").disabled = true;
  $("pauseBtn").innerHTML = iconUse("pause") + "暫停";
  $("stopTtsBtn").disabled = true;
  setTtsStatus(message);
}

$("speakBtn").addEventListener("click", () => {
  if (!synth) return;
  const text = $("ttsText").value.trim();
  if (!text) {
    setTtsStatus("請先輸入要朗讀的文字。");
    $("ttsText").focus();
    return;
  }
  synth.cancel();
  ttsChunks = splitIntoChunks(text);
  ttsIndex = 0;
  ttsSpeaking = true;
  ttsPaused = false;
  ttsStopping = false;
  $("speakBtn").disabled = true;
  $("pauseBtn").disabled = false;
  $("pauseBtn").innerHTML = iconUse("pause") + "暫停";
  $("stopTtsBtn").disabled = false;
  speakNextChunk();
});

$("pauseBtn").addEventListener("click", () => {
  if (!synth || !ttsSpeaking) return;
  if (ttsPaused) {
    synth.resume();
    ttsPaused = false;
    $("pauseBtn").innerHTML = iconUse("pause") + "暫停";
    setTtsStatus("繼續朗讀中…");
  } else {
    synth.pause();
    ttsPaused = true;
    $("pauseBtn").innerHTML = iconUse("play_arrow") + "繼續";
    setTtsStatus("已暫停。");
  }
});

$("stopTtsBtn").addEventListener("click", () => {
  if (!synth) return;
  ttsStopping = true;
  synth.cancel();
  finishSpeaking("已停止朗讀。");
});

/* ---------------- 初始化 ---------------- */
restoreVoiceSettings();
refreshTtsLabels();
try {
  const savedText = localStorage.getItem("solov-tts-text");
  if (savedText) $("ttsText").value = savedText;
} catch (_) {}
updateCharCount();
drawWaveform(0);

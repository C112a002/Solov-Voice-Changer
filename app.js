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
  { tab: $("tabAi"), panel: $("panelAi"), hash: "ai" },
  { tab: $("tabFace"), panel: $("panelFace"), hash: "face" },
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
  if (index === 3 && window.__solovFaceInit) window.__solovFaceInit();
}
tabs.forEach((t, i) => t.tab.addEventListener("click", () => activateTab(i)));

/* 收合列表（details）標題列自動加上開關指示圖示 */
const summaryChevron = () =>
  `<span class="summary-chevron" aria-hidden="true">${iconUse("expand_more")}</span>`;
document.querySelectorAll("details > summary").forEach((summary) => {
  summary.insertAdjacentHTML("beforeend", summaryChevron());
});
if (location.hash === "#tts") activateTab(1, false);
if (location.hash === "#ai") activateTab(2, false);
if (location.hash === "#face") activateTab(3, false);

/* =========================================================
   變聲器
   ========================================================= */

const PRESETS = [
  { id: "original", icon: "mic",            color: "#a5b4fc", name: "原聲",     pitch: 0,   speed: 1,    echo: 0,  reverb: 0,  robot: 0,  distortion: 0,  tone: "natural", ringFreq: 35 },
  { id: "chipmunk", icon: "pets",           color: "#fbbf24", name: "花栗鼠",   pitch: 9, formant: 6,   speed: 1.05, echo: 0,  reverb: 8,  robot: 0,  distortion: 0,  tone: "bright",  ringFreq: 35 },
  { id: "cute",     icon: "local_florist",  color: "#f9a8d4", name: "可愛",     pitch: 6, formant: 4, chorus: 22,   speed: 1.02, echo: 0,  reverb: 18, robot: 0,  distortion: 0,  tone: "bright",  ringFreq: 35 },
  { id: "deep",     icon: "man",            color: "#93c5fd", name: "低沉大叔", pitch: -7, formant: -5,  speed: 0.92, echo: 0,  reverb: 12, robot: 0,  distortion: 0,  tone: "muffled", ringFreq: 35 },
  { id: "demon",    icon: "skull",          color: "#fb7185", name: "惡魔",     pitch: -10, formant: -7, flanger: 28, speed: 0.85, echo: 25, reverb: 40, robot: 25, distortion: 30, tone: "muffled", ringFreq: 28 },
  { id: "robot",    icon: "smart_toy",      color: "#67e8f9", name: "機器人",   pitch: -2, autotune: 100, autotuneSpeed: 100, bitcrush: 14,  speed: 0.98, echo: 0,  reverb: 5,  robot: 92, distortion: 12, tone: "radio",   ringFreq: 32 },
  { id: "alien",    icon: "planet",         color: "#86efac", name: "外星人",   pitch: 4, formant: 3, flanger: 62, chorus: 30,   speed: 1,    echo: 32, reverb: 22, robot: 55, distortion: 5,  tone: "bright",  ringFreq: 85 },
  { id: "canyon",   icon: "terrain",        color: "#fdba74", name: "回音山谷", pitch: 0, chorus: 34,   speed: 1,    echo: 78, reverb: 55, robot: 0,  distortion: 0,  tone: "natural", ringFreq: 35 },
  { id: "phone",    icon: "call",           color: "#6ee7b7", name: "電話",     pitch: 0, bitcrush: 46,   speed: 1,    echo: 0,  reverb: 0,  robot: 0,  distortion: 18, tone: "phone",   ringFreq: 35 },
  { id: "radio",    icon: "radio",          color: "#c4b5fd", name: "廣播主持", pitch: -1, formant: -2, bitcrush: 16,  speed: 1,    echo: 0,  reverb: 10, robot: 0,  distortion: 22, tone: "radio",   ringFreq: 35 },
  { id: "slowmo",   icon: "slow_motion_video", color: "#7dd3fc", name: "慢動作",   pitch: -5, formant: -3,  speed: 0.62, echo: 10, reverb: 15, robot: 0,  distortion: 0,  tone: "muffled", ringFreq: 35 },
  { id: "fast",     icon: "rocket_launch",  color: "#fca5a5", name: "快轉",     pitch: 3, formant: 3,   speed: 1.55, echo: 0,  reverb: 0,  robot: 0,  distortion: 0,  tone: "bright",  ringFreq: 35 },
];

const DEFAULT_SETTINGS = {
  pitch: 0, formant: 0, speed: 1, echo: 0, reverb: 0, robot: 0, distortion: 0,
  eqLow: 0, eqMid: 0, eqHigh: 0, gain: 0, pan: 0, echoTime: 0.27,
  autotune: 0, autotuneSpeed: 50, autotuneScale: "chromatic",
  chorus: 0, chorusRate: 0.8, chorusDepth: 50,
  flanger: 0, flangerRate: 0.25, bitcrush: 0,
  tone: "natural", ringFreq: 35,
};

const dbFormat = (v) => (v > 0 ? "+" : "") + Number(v).toFixed(1) + " dB";
const SLIDERS = [
  { key: "pitch",      format: (v) => (v > 0 ? "+" : "") + v + " 半音" },
  { key: "formant",    format: (v) => (v > 0 ? "+" : "") + v + " 半音" },
  { key: "speed",      format: (v) => Number(v).toFixed(2) + "×" },
  { key: "echo",       format: (v) => v + "%" },
  { key: "reverb",     format: (v) => v + "%" },
  { key: "robot",      format: (v) => v + "%" },
  { key: "distortion", format: (v) => v + "%" },
  { key: "eqLow",      format: dbFormat },
  { key: "eqMid",      format: dbFormat },
  { key: "eqHigh",     format: dbFormat },
  { key: "gain",       format: dbFormat },
  { key: "pan",        format: (v) => v == 0 ? "中央" : (v < 0 ? "左 " + Math.abs(v) : "右 " + v) },
  { key: "echoTime",   format: (v) => Number(v).toFixed(2) + " 秒" },
  { key: "autotune",      format: (v) => v + "%" },
  { key: "autotuneSpeed", format: (v) => v + "%" },
  { key: "chorus",        format: (v) => v + "%" },
  { key: "chorusRate",    format: (v) => Number(v).toFixed(1) + " Hz" },
  { key: "chorusDepth",   format: (v) => v + "%" },
  { key: "flanger",       format: (v) => v + "%" },
  { key: "flangerRate",   format: (v) => Number(v).toFixed(2) + " Hz" },
  { key: "bitcrush",      format: (v) => v + "%" },
];

let ringFreq = 35;           // 機器人環形調變頻率（由預設決定）
let activePresetId = "original";
let audioBuffer = null;      // 已解碼的原始聲音
let sourceName = "";
let peaks = null;            // 波形峰值
let lastProgress = 0;

function readSettings() {
  const s = {
    ...DEFAULT_SETTINGS,
    tone: $("toneSelect").value,
    autotuneScale: $("autotuneScale").value,
    ringFreq,
  };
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
  scheduleLiveUpdate();
}

function applyPreset(preset) {
  activePresetId = preset.id;
  ringFreq = preset.ringFreq || DEFAULT_SETTINGS.ringFreq;
  for (const { key } of SLIDERS) {
    $("set-" + key).value = preset[key] != null ? preset[key] : DEFAULT_SETTINGS[key];
  }
  $("toneSelect").value = preset.tone || "natural";
  $("autotuneScale").value = preset.autotuneScale || DEFAULT_SETTINGS.autotuneScale;
  refreshSliderLabels();
  document.querySelectorAll(".preset").forEach((el) =>
    el.classList.toggle("active", el.dataset.preset === preset.id));
  saveVoiceSettings();
  scheduleLiveUpdate();
  if (liveState) {
    setPlaybackStatus(`即時監聽中，已切換為「${preset.name}」。`);
  } else {
    setPlaybackStatus(audioBuffer ? `已切換為「${preset.name}」，按播放變聲聽聽看。` : `已選擇「${preset.name}」，錄音或上傳後即可播放。`);
  }
}

/* ---------- 自訂預設 ---------- */
let customPresets = loadCustomPresets();

function loadCustomPresets() {
  try {
    const list = JSON.parse(localStorage.getItem("solov-custom-presets") || "[]");
    return Array.isArray(list) ? list.filter((p) => p && p.name) : [];
  } catch (_) { return []; }
}
function persistCustomPresets() {
  try { localStorage.setItem("solov-custom-presets", JSON.stringify(customPresets)); } catch (_) {}
}

const presetGrid = $("presetGrid");
function renderPresets() {
  presetGrid.innerHTML = "";
  const all = [
    ...PRESETS,
    ...customPresets.map((p) => ({
      ...p, id: "custom:" + p.name, icon: "tune", color: "#22d3ee", custom: true,
    })),
  ];
  for (const preset of all) {
    const wrap = document.createElement("div");
    wrap.className = "preset-wrap";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset" + (preset.id === activePresetId ? " active" : "");
    btn.dataset.preset = preset.id;
    btn.innerHTML = `<span class="preset-icon" style="--icon-color:${preset.color}" aria-hidden="true">${iconUse(preset.icon)}</span><span class="preset-name">${preset.name}</span>`;
    btn.addEventListener("click", () => applyPreset(preset));
    wrap.appendChild(btn);
    if (preset.custom) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "preset-delete";
      del.title = `刪除自訂預設「${preset.name}」`;
      del.setAttribute("aria-label", del.title);
      del.innerHTML = iconUse("close");
      del.addEventListener("click", () => {
        customPresets = customPresets.filter((p) => p.name !== preset.name);
        persistCustomPresets();
        if (activePresetId === preset.id) activePresetId = null;
        renderPresets();
        setPlaybackStatus(`已刪除自訂預設「${preset.name}」。`);
      });
      wrap.appendChild(del);
    }
    presetGrid.appendChild(wrap);
  }
}
renderPresets();

$("savePresetBtn").addEventListener("click", () => {
  const name = $("customPresetName").value.trim();
  if (!name) {
    setPlaybackStatus("請先輸入自訂預設的名稱。");
    $("customPresetName").focus();
    return;
  }
  const preset = { ...readSettings(), name };
  const existing = customPresets.findIndex((p) => p.name === name);
  if (existing >= 0) customPresets[existing] = preset;
  else customPresets.push(preset);
  persistCustomPresets();
  activePresetId = "custom:" + name;
  renderPresets();
  saveVoiceSettings();
  $("customPresetName").value = "";
  setPlaybackStatus(`已儲存自訂預設「${name}」。`);
});

$("exportPresetsBtn").addEventListener("click", () => {
  if (!customPresets.length) {
    setPlaybackStatus("還沒有自訂預設可以匯出，先儲存一個吧。");
    return;
  }
  downloadBlob(
    new Blob([JSON.stringify(customPresets, null, 2)], { type: "application/json" }),
    "solov-voice-presets.json");
  setPlaybackStatus(`已匯出 ${customPresets.length} 個自訂預設。`);
});

$("importPresetsBtn").addEventListener("click", () => $("importPresetsFile").click());
$("importPresetsFile").addEventListener("change", async () => {
  const file = $("importPresetsFile").files[0];
  $("importPresetsFile").value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : [data];
    let added = 0;
    for (const item of list) {
      if (!item || typeof item.name !== "string" || !item.name.trim()) continue;
      const preset = { ...DEFAULT_SETTINGS, ...item, name: item.name.trim().slice(0, 20) };
      const existing = customPresets.findIndex((p) => p.name === preset.name);
      if (existing >= 0) customPresets[existing] = preset;
      else customPresets.push(preset);
      added++;
    }
    if (!added) throw new Error("no presets");
    persistCustomPresets();
    renderPresets();
    setPlaybackStatus(`已匯入 ${added} 個自訂預設。`);
  } catch (_) {
    setPlaybackStatus("匯入失敗：這個檔案不是有效的預設 JSON。");
  }
});

for (const { key } of SLIDERS) {
  $("set-" + key).addEventListener("input", () => { refreshSliderLabels(); markCustom(); });
}
$("toneSelect").addEventListener("change", markCustom);
$("autotuneScale").addEventListener("change", markCustom);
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
    if (saved.autotuneScale) $("autotuneScale").value = saved.autotuneScale;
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
 * 效果鏈：輸入 → EQ → 失真 → 音色 → 機器人 → 主輸出 → 聲像 → 壓縮器，
 * 回音與混響以 send 方式並聯。錄音播放、離線匯出、即時監聽共用同一套，
 * 所以聽到的和下載到的會一致。
 */
function buildEffectChain(ctx, settings, destination) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const echo = s.echo / 100;
  const reverb = s.reverb / 100;
  const robot = s.robot / 100;
  const distortion = s.distortion / 100;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 18;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.18;
  compressor.connect(destination);

  let panNode = null;
  if (ctx.createStereoPanner) {
    panNode = ctx.createStereoPanner();
    panNode.pan.value = Math.max(-1, Math.min(1, s.pan / 50));
    panNode.connect(compressor);
  }
  const mixBus = panNode || compressor;

  const master = ctx.createGain();
  master.gain.value = 0.92;
  master.connect(mixBus);

  const input = ctx.createGain();
  input.gain.value = 0.95 * Math.pow(10, s.gain / 20);

  // 三段 EQ
  let head = input;
  if (s.eqLow || s.eqMid || s.eqHigh) {
    const bands = [
      ["lowshelf", 200, null, s.eqLow],
      ["peaking", 1000, 0.9, s.eqMid],
      ["highshelf", 4000, null, s.eqHigh],
    ];
    for (const [type, freq, q, gain] of bands) {
      if (!gain) continue;
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.gain.value = gain;
      if (q != null) f.Q.value = q;
      head.connect(f);
      head = f;
    }
  }

  if (distortion > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortionCurve(distortion);
    shaper.oversample = "4x";
    head.connect(shaper);
    head = shaper;
  }
  for (const filter of toneFilters(ctx, s.tone)) {
    head.connect(filter);
    head = filter;
  }

  const oscillators = [];

  // Chorus 合唱：雙短延遲 + LFO 反相調變，加厚聲音
  const chorusMix = (s.chorus || 0) / 100;
  if (chorusMix > 0) {
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = s.chorusRate || 0.8;
    const depthSeconds = 0.001 + ((s.chorusDepth || 50) / 100) * 0.006;
    for (const [baseDelay, sign] of [[0.018, 1], [0.027, -1]]) {
      const delay = ctx.createDelay(0.1);
      delay.delayTime.value = baseDelay;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = depthSeconds * sign;
      lfo.connect(lfoGain);
      lfoGain.connect(delay.delayTime);
      const wet = ctx.createGain();
      wet.gain.value = chorusMix * 0.42;
      head.connect(delay);
      delay.connect(wet);
      wet.connect(master);
    }
    oscillators.push(lfo);
  }

  // Flanger：極短延遲 + 回授，掃頻金屬感
  const flangerMix = (s.flanger || 0) / 100;
  if (flangerMix > 0) {
    const delay = ctx.createDelay(0.05);
    delay.delayTime.value = 0.0035;
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = s.flangerRate || 0.25;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.0018;
    lfo.connect(lfoGain);
    lfoGain.connect(delay.delayTime);
    const feedback = ctx.createGain();
    feedback.gain.value = flangerMix * 0.55;
    const wet = ctx.createGain();
    wet.gain.value = flangerMix * 0.6;
    head.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(master);
    oscillators.push(lfo);
  }

  // 機器人：環形調變（dry / wet 混合）
  const dry = ctx.createGain();
  dry.gain.value = 1 - robot * 0.88;
  head.connect(dry);
  dry.connect(master);
  if (robot > 0) {
    const ring = ctx.createGain();
    ring.gain.value = 0;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = s.ringFreq || 35;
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
    delay.delayTime.value = s.echoTime;
    const feedback = ctx.createGain();
    feedback.gain.value = echo * 0.52;
    const wet = ctx.createGain();
    wet.gain.value = echo * 0.55;
    master.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(mixBus);
  }

  // 混響
  if (reverb > 0) {
    const convolver = ctx.createConvolver();
    convolver.buffer = impulseResponse(ctx, 1.1 + reverb * 1.9, 2.6);
    const wet = ctx.createGain();
    wet.gain.value = reverb * 0.65;
    master.connect(convolver);
    convolver.connect(wet);
    wet.connect(mixBus);
  }

  return {
    input,
    startOscillators(when = 0) { oscillators.forEach((o) => o.start(when)); },
    stopOscillators() {
      oscillators.forEach((o) => { try { o.stop(); } catch (_) {} });
    },
    disconnect() {
      try { input.disconnect(); } catch (_) {}
      try { master.disconnect(); } catch (_) {}
    },
  };
}

function effectTailSeconds(settings) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  return Math.max(s.echo > 0 ? s.echoTime * 4 + 0.6 : 0, s.reverb > 0 ? 2.1 : 0);
}

/**
 * 播放／匯出用的完整圖：音檔來源（裁切、淡入淡出、正規化）→ 效果鏈。
 * editor: { trimStart, trimEnd（秒）, fadeIn, fadeOut（秒）, normalizeGain }
 */
function buildVoiceGraph(ctx, buffer, settings, destination, editor = {}, insertNodes = []) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const playbackRate = Math.pow(2, s.pitch / 12) * s.speed;
  const trimStart = Math.max(0, Math.min(editor.trimStart || 0, buffer.duration - 0.01));
  const trimEnd = Math.max(trimStart + 0.01, Math.min(editor.trimEnd || buffer.duration, buffer.duration));
  const selected = trimEnd - trimStart;
  const fadeIn = Math.max(0, editor.fadeIn || 0);
  const fadeOut = Math.max(0, editor.fadeOut || 0);
  const baseGain = editor.normalizeGain || 1;

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = playbackRate;

  const fadeGain = ctx.createGain();
  fadeGain.gain.value = baseGain;
  source.connect(fadeGain);

  const chain = buildEffectChain(ctx, s, destination);
  let head = fadeGain;
  for (const node of insertNodes) {
    head.connect(node);
    head = node;
  }
  head.connect(chain.input);

  const tail = effectTailSeconds(s);
  return {
    totalDuration: selected / playbackRate + tail,
    start(when = 0) {
      const outDuration = selected / playbackRate;
      const g = fadeGain.gain;
      if (fadeIn > 0) {
        g.setValueAtTime(0, when);
        g.linearRampToValueAtTime(baseGain, when + Math.min(fadeIn, outDuration));
      } else {
        g.setValueAtTime(baseGain, when);
      }
      if (fadeOut > 0) {
        const fadeStart = Math.max(when, when + outDuration - fadeOut);
        g.setValueAtTime(baseGain, fadeStart);
        g.linearRampToValueAtTime(0.0001, when + outDuration);
      }
      source.start(when, trimStart, selected);
      chain.startOscillators(when);
    },
    stop() {
      try { source.stop(); } catch (_) {}
      chain.stopOscillators();
    },
    onEnded: (fn) => { source.onended = fn; },
  };
}

/* ---------------- 即時變聲：相位聲碼器音高偏移 ----------------
   STFT 分析 → 真實頻率估計 → 頻譜搬移 → 相位累積合成，
   在不改變時間流速下改變音高，供即時監聽使用。 */

function fftInPlace(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len;
    const wRe = Math.cos(angle);
    const wIm = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
}

class PitchShifterCore {
  constructor(sampleRate, fftSize = 2048) {
    this.sampleRate = sampleRate;
    this.fftSize = fftSize;
    this.hop = fftSize / 4;
    this.ratio = 1;
    this.targetRatio = 1;
    this.formantRatio = 1;
    this.targetFormantRatio = 1;
    this.autotuneRatio = 1;
    this.window = new Float64Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / fftSize);
    }
    this.prevPhase = new Float64Array(fftSize);
    this.synthPhase = new Float64Array(fftSize);
    this.inQueue = [];
    this.outAccum = [];
    this.envAccum = [];
    this.readyQueue = [];
  }
  setFormantRatio(ratio) {
    this.targetFormantRatio = Math.max(0.25, Math.min(4, ratio || 1));
    if (!this._formantInitialized) {
      this.formantRatio = this.targetFormantRatio;
      this._formantInitialized = true;
    }
  }
  setAutotuneRatio(ratio) {
    this.autotuneRatio = Math.max(0.5, Math.min(2, ratio || 1));
  }
  setRatio(ratio) {
    // 只設定目標值，實際 ratio 在每幀平滑逼近，避免爆音
    this.targetRatio = Math.max(0.25, Math.min(4, ratio || 1));
    if (!this._ratioInitialized) { this.ratio = this.targetRatio; this._ratioInitialized = true; }
  }
  processFrame(frame) {
    this.ratio += (this.targetRatio - this.ratio) * 0.25;
    if (Math.abs(this.targetRatio - this.ratio) < 0.0005) this.ratio = this.targetRatio;
    this.formantRatio += (this.targetFormantRatio - this.formantRatio) * 0.25;
    if (Math.abs(this.targetFormantRatio - this.formantRatio) < 0.0005) {
      this.formantRatio = this.targetFormantRatio;
    }
    const N = this.fftSize;
    const hop = this.hop;
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = frame[i] * this.window[i];
    fftInPlace(re, im, false);

    const synthMag = new Float64Array(N / 2 + 1);
    const synthFreq = new Float64Array(N / 2 + 1);
    const effectiveRatio = this.ratio * this.autotuneRatio;

    // Formant：以 log 頻譜移動平均估計聲道包絡，搬移後與原包絡比值即增益
    let envelope = null;
    if (Math.abs(this.formantRatio - 1) > 0.01) {
      const half = N / 2;
      const logMag = new Float64Array(half + 2);
      for (let k = 0; k <= half; k++) {
        logMag[k + 1] = Math.log(Math.hypot(re[k], im[k]) + 1e-9);
      }
      const prefix = new Float64Array(half + 2);
      for (let k = 0; k <= half; k++) prefix[k + 1] = prefix[k] + logMag[k + 1];
      const halfWidth = Math.max(4, Math.round(N / 96));
      envelope = new Float64Array(half + 1);
      for (let k = 0; k <= half; k++) {
        const lo = Math.max(0, k - halfWidth);
        const hi = Math.min(half, k + halfWidth);
        envelope[k] = Math.exp((prefix[hi + 1] - prefix[lo]) / (hi - lo + 1));
      }
    }
    const envelopeAt = (bin) => {
      const clamped = Math.max(0, Math.min(N / 2, bin));
      const lo = Math.floor(clamped);
      const hi = Math.min(N / 2, lo + 1);
      return envelope[lo] + (envelope[hi] - envelope[lo]) * (clamped - lo);
    };

    for (let k = 0; k <= N / 2; k++) {
      let mag = Math.hypot(re[k], im[k]);
      const phase = Math.atan2(im[k], re[k]);
      const expected = (2 * Math.PI * hop * k) / N;
      let delta = phase - this.prevPhase[k] - expected;
      delta -= 2 * Math.PI * Math.round(delta / (2 * Math.PI));
      this.prevPhase[k] = phase;
      const trueFreq = (expected + delta) / hop;   // rad / sample
      const target = Math.round(k * effectiveRatio);
      if (target <= N / 2) {
        if (envelope) {
          const gain = Math.max(0.15, Math.min(6,
            envelopeAt(target / this.formantRatio) / Math.max(envelope[target], 1e-9)));
          mag *= gain;
        }
        if (mag > synthMag[target]) {
          synthMag[target] = mag;
          synthFreq[target] = trueFreq * effectiveRatio;
        }
      }
    }

    const outRe = new Float64Array(N);
    const outIm = new Float64Array(N);
    for (let k = 0; k <= N / 2; k++) {
      this.synthPhase[k] += synthFreq[k] * hop;
      const mag = synthMag[k];
      outRe[k] = mag * Math.cos(this.synthPhase[k]);
      outIm[k] = mag * Math.sin(this.synthPhase[k]);
      if (k > 0 && k < N / 2) {
        outRe[N - k] = outRe[k];
        outIm[N - k] = -outIm[k];
      }
    }
    fftInPlace(outRe, outIm, true);

    while (this.outAccum.length < N) {
      this.outAccum.push(0);
      this.envAccum.push(0);
    }
    for (let i = 0; i < N; i++) {
      const w = this.window[i];
      this.outAccum[i] += outRe[i] * w;
      this.envAccum[i] += w * w;
    }
    for (let i = 0; i < hop; i++) {
      const env = this.envAccum[i];
      this.readyQueue.push(env > 1e-4 ? this.outAccum[i] / env : 0);
    }
    this.outAccum.splice(0, hop);
    this.envAccum.splice(0, hop);
  }
  process(input, output) {
    for (let i = 0; i < input.length; i++) this.inQueue.push(input[i]);
    while (this.inQueue.length >= this.fftSize) {
      this.processFrame(this.inQueue.slice(0, this.fftSize));
      this.inQueue.splice(0, this.hop);
    }
    for (let i = 0; i < output.length; i++) {
      output[i] = this.readyQueue.length ? this.readyQueue.shift() : 0;
    }
  }
}

/* 噪音門 + 自動增益（即時鏈前端，避免背景噪音被效果放大） */
class GateAgcCore {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.gateEnabled = true;
    this.thresholdDb = -45;
    this.targetThresholdDb = -45;
    this.agcEnabled = true;
    this.envelope = 0;
    this.gateGain = 0;
    this.agcGain = 1;
  }
  setParams(params) {
    if (params.gateEnabled != null) this.gateEnabled = !!params.gateEnabled;
    if (params.thresholdDb != null) this.targetThresholdDb = params.thresholdDb;
    if (params.agcEnabled != null) this.agcEnabled = !!params.agcEnabled;
  }
  process(input, output) {
    this.thresholdDb += (this.targetThresholdDb - this.thresholdDb) * 0.08;
    const threshold = Math.pow(10, this.thresholdDb / 20);
    const targetRms = Math.pow(10, -18 / 20);
    for (let i = 0; i < input.length; i++) {
      const sample = input[i];
      const level = Math.abs(sample);
      this.envelope += (level - this.envelope) * (level > this.envelope ? 0.02 : 0.0004);
      const gateTarget = (!this.gateEnabled || this.envelope > threshold) ? 1 : 0;
      this.gateGain += (gateTarget - this.gateGain) * (gateTarget > this.gateGain ? 0.02 : 0.001);
      if (this.agcEnabled) {
        if (this.envelope > threshold) {
          const desired = Math.max(0.25, Math.min(4, targetRms / Math.max(this.envelope, 0.001)));
          this.agcGain += (desired - this.agcGain) * 0.00008;
        }
      } else {
        this.agcGain += (1 - this.agcGain) * 0.001;
      }
      output[i] = sample * this.gateGain * this.agcGain;
    }
  }
}

const LIVE_LATENCY_MODES = {
  low: { fftSize: 1024, label: "低延遲" },
  balanced: { fftSize: 2048, label: "平衡" },
  quality: { fftSize: 4096, label: "高品質" },
};

function liveParams() {
  const mode = LIVE_LATENCY_MODES[$("liveLatencyMode").value] || LIVE_LATENCY_MODES.low;
  return {
    fftSize: mode.fftSize,
    modeLabel: mode.label,
    gateEnabled: $("liveGateEnabled").checked,
    thresholdDb: Number($("liveGateThreshold").value),
    agcEnabled: $("liveAgcEnabled").checked,
  };
}

function estimateLiveLatencyMs(ctx, fftSize) {
  const windowMs = (fftSize / ctx.sampleRate) * 1000;
  const outputMs = ((ctx.outputLatency || ctx.baseLatency || 0) * 1000);
  return Math.round(windowMs + outputMs);
}

let liveWorkletReady = null;

/* =========================================================
   Autotune：自相關音高偵測 + 音階量化
   ========================================================= */

const AUTOTUNE_SCALES = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],          // C 大調
  minor: [9, 11, 0, 2, 4, 5, 7],          // A 小調
  pentatonic: [0, 2, 4, 7, 9],            // C 五聲
};

function quantizeMidi(midi, scaleName) {
  const scale = AUTOTUNE_SCALES[scaleName] || AUTOTUNE_SCALES.chromatic;
  let best = Math.round(midi);
  let bestDistance = Infinity;
  for (let candidate = Math.floor(midi) - 6; candidate <= Math.ceil(midi) + 6; candidate++) {
    const pitchClass = ((candidate % 12) + 12) % 12;
    if (!scale.includes(pitchClass)) continue;
    const distance = Math.abs(candidate - midi);
    if (distance < bestDistance) { bestDistance = distance; best = candidate; }
  }
  return best;
}

function estimateF0(samples, sampleRate) {
  // YIN 演算法：差異函數 + 累積平均正規化
  let rms = 0;
  for (let i = 0; i < samples.length; i++) rms += samples[i] * samples[i];
  rms = Math.sqrt(rms / samples.length);
  if (rms < 0.01) return 0;
  const minLag = Math.floor(sampleRate / 1000);
  const maxLag = Math.min(Math.ceil(sampleRate / 50), samples.length - 2);
  const windowSize = samples.length - maxLag;
  if (windowSize < 256) return 0;
  const diff = new Float64Array(maxLag + 2);
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < windowSize; i++) {
      const d = samples[i] - samples[i + lag];
      sum += d * d;
    }
    diff[lag] = sum;
  }
  const cmnd = new Float64Array(maxLag + 2);
  cmnd[0] = 1;
  let runningSum = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    runningSum += diff[lag];
    cmnd[lag] = runningSum > 0 ? diff[lag] * lag / runningSum : 1;
  }
  let bestLag = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (cmnd[lag] < 0.12) {
      while (lag + 1 <= maxLag && cmnd[lag + 1] < cmnd[lag]) lag++;
      bestLag = lag;
      break;
    }
  }
  if (bestLag < 0) {
    let minValue = Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (cmnd[lag] < minValue) { minValue = cmnd[lag]; bestLag = lag; }
    }
    if (minValue > 0.35) return 0;
  }
  const alpha = cmnd[bestLag - 1] != null ? cmnd[bestLag - 1] : cmnd[bestLag];
  const beta = cmnd[bestLag];
  const gamma = cmnd[bestLag + 1] != null ? cmnd[bestLag + 1] : cmnd[bestLag];
  const denom = alpha - 2 * beta + gamma;
  const shift = denom !== 0 ? 0.5 * (alpha - gamma) / denom : 0;
  return sampleRate / (bestLag + Math.max(-1, Math.min(1, shift)));
}

class AutotuneCore {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.ring = new Float32Array(4096);
    this.writePos = 0;
    this.sinceAnalysis = 0;
    this.currentRatio = 1;
    this.strength = 0;      // 0..1
    this.speed = 0.5;       // 0..1，1 = 硬調
    this.scale = "chromatic";
    this.analysis = new Float32Array(2048);
  }
  setParams(params) {
    if (params.autotune != null) this.strength = Math.max(0, Math.min(1, params.autotune / 100));
    if (params.autotuneSpeed != null) this.speed = Math.max(0, Math.min(1, params.autotuneSpeed / 100));
    if (params.autotuneScale) this.scale = params.autotuneScale;
  }
  process(input) {
    if (this.strength <= 0) { this.currentRatio = 1; return 1; }
    for (let i = 0; i < input.length; i++) {
      this.ring[this.writePos] = input[i];
      this.writePos = (this.writePos + 1) % this.ring.length;
    }
    this.sinceAnalysis += input.length;
    if (this.sinceAnalysis >= 512) {
      this.sinceAnalysis = 0;
      const size = this.analysis.length;
      for (let i = 0; i < size; i++) {
        this.analysis[i] = this.ring[(this.writePos - size + i + this.ring.length * 2) % this.ring.length];
      }
      const f0 = estimateF0(this.analysis, this.sampleRate);
      if (f0 > 0) {
        const midi = 69 + 12 * Math.log2(f0 / 440);
        const targetMidi = quantizeMidi(midi, this.scale);
        const fullRatio = Math.pow(2, (targetMidi - midi) / 12);
        const desired = Math.pow(fullRatio, this.strength);
        const coeff = 0.03 + 0.97 * this.speed * this.speed;
        this.currentRatio += (desired - this.currentRatio) * coeff;
      } else {
        this.currentRatio += (1 - this.currentRatio) * 0.05;
      }
    }
    return this.currentRatio;
  }
}

/* =========================================================
   Bitcrusher：位元量化 + 取樣保持
   ========================================================= */

class BitcrusherCore {
  constructor() {
    this.amount = 0;
    this.held = 0;
    this.counter = 0;
  }
  setAmount(amount) {
    this.amount = Math.max(0, Math.min(100, amount || 0));
  }
  process(input, output) {
    if (this.amount <= 0) { output.set(input); return; }
    const t = this.amount / 100;
    const bits = Math.max(2, Math.round(16 - t * 13));        // 16 → 3 bit
    const levels = Math.pow(2, bits - 1);
    const hold = Math.max(1, Math.round(1 + t * t * 31));     // 1 → 32 取樣保持
    for (let i = 0; i < input.length; i++) {
      if (this.counter <= 0) {
        this.held = Math.round(input[i] * levels) / levels;
        this.counter = hold;
      }
      this.counter--;
      output[i] = this.held;
    }
  }
}

function createBitcrushNode(ctx, amount) {
  if (!ctx.createScriptProcessor) return null;
  const cores = [new BitcrusherCore(), new BitcrusherCore()];
  cores.forEach((c) => c.setAmount(amount));
  const node = ctx.createScriptProcessor(1024, 2, 2);
  node.onaudioprocess = (e) => {
    for (let ch = 0; ch < 2; ch++) {
      cores[ch].process(
        e.inputBuffer.getChannelData(Math.min(ch, e.inputBuffer.numberOfChannels - 1)),
        e.outputBuffer.getChannelData(ch));
    }
  };
  node.setAmount = (next) => cores.forEach((c) => c.setAmount(next));
  return node;
}

async function createLivePitchNode(ctx, ratio, fxSettings) {
  const fx = fxSettings || readSettings();
  const params = {
    ...liveParams(),
    formantRatio: Math.pow(2, (fx.formant || 0) / 12),
    autotune: fx.autotune || 0,
    autotuneSpeed: fx.autotuneSpeed != null ? fx.autotuneSpeed : 50,
    autotuneScale: fx.autotuneScale || "chromatic",
  };
  // 優先使用 AudioWorklet（音訊執行緒，低延遲且不卡畫面）
  if (ctx.audioWorklet && window.AudioWorkletNode) {
    try {
      if (!liveWorkletReady) {
        const processorSource = [
          fftInPlace.toString(),
          PitchShifterCore.toString(),
          GateAgcCore.toString(),
          "const AUTOTUNE_SCALES = " + JSON.stringify(AUTOTUNE_SCALES) + ";",
          quantizeMidi.toString(),
          estimateF0.toString(),
          AutotuneCore.toString(),
          `class SolovLiveProcessor extends AudioWorkletProcessor {
             constructor(options) {
               super();
               const p = options.processorOptions;
               this.core = new PitchShifterCore(sampleRate, p.fftSize);
               this.core.setRatio(p.ratio);
               this.core.setFormantRatio(p.formantRatio);
               this.gate = new GateAgcCore(sampleRate);
               this.gate.setParams(p);
               this.autotune = new AutotuneCore(sampleRate);
               this.autotune.setParams(p);
               this.tmp = new Float32Array(128);
               this.port.onmessage = (e) => {
                 const data = e.data || {};
                 if (data.ratio != null) this.core.setRatio(data.ratio);
                 if (data.formantRatio != null) this.core.setFormantRatio(data.formantRatio);
                 this.gate.setParams(data);
                 this.autotune.setParams(data);
               };
             }
             process(inputs, outputs) {
               const input = inputs[0] && inputs[0][0];
               const output = outputs[0][0];
               if (!input) { output.fill(0); return true; }
               if (this.tmp.length !== input.length) this.tmp = new Float32Array(input.length);
               this.gate.process(input, this.tmp);
               this.core.setAutotuneRatio(this.autotune.process(this.tmp));
               this.core.process(this.tmp, output);
               for (let ch = 1; ch < outputs[0].length; ch++) outputs[0][ch].set(output);
               return true;
             }
           }
           registerProcessor("solov-live-processor", SolovLiveProcessor);`,
        ].join("\n");
        const blobUrl = URL.createObjectURL(
          new Blob([processorSource], { type: "application/javascript" }));
        liveWorkletReady = ctx.audioWorklet.addModule(blobUrl);
      }
      await liveWorkletReady;
      const node = new AudioWorkletNode(ctx, "solov-live-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        processorOptions: { ...params, ratio },
      });
      node.isWorklet = true;
      node.setLiveParams = (next) => node.port.postMessage(next);
      return node;
    } catch (_) {
      liveWorkletReady = null;
      // 落到下方 ScriptProcessor 備援
    }
  }
  if (!ctx.createScriptProcessor) return null;
  const core = new PitchShifterCore(ctx.sampleRate, params.fftSize);
  core.setRatio(ratio);
  core.setFormantRatio(params.formantRatio);
  const gate = new GateAgcCore(ctx.sampleRate);
  gate.setParams(params);
  const autotune = new AutotuneCore(ctx.sampleRate);
  autotune.setParams(params);
  const node = ctx.createScriptProcessor(512, 1, 1);
  const tmp = new Float32Array(512);
  node.onaudioprocess = (e) => {
    gate.process(e.inputBuffer.getChannelData(0), tmp);
    core.setAutotuneRatio(autotune.process(tmp));
    core.process(tmp, e.outputBuffer.getChannelData(0));
  };
  node.isWorklet = false;
  node.setLiveParams = (next) => {
    if (next.ratio != null) core.setRatio(next.ratio);
    if (next.formantRatio != null) core.setFormantRatio(next.formantRatio);
    gate.setParams(next);
    autotune.setParams(next);
  };
  return node;
}

/* ---------------- 裝置選擇 ---------------- */

function micConstraints(monitor = false) {
  const deviceId = $("inputDeviceSelect").value;
  return {
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: monitor,
      noiseSuppression: false,
      autoGainControl: false,
    },
  };
}

async function refreshDevices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const fill = (select, kind, fallbackLabel) => {
      const previous = select.value;
      const list = devices.filter((d) => d.kind === kind);
      select.innerHTML = "";
      const def = document.createElement("option");
      def.value = "";
      def.textContent = kind === "audioinput" ? "系統預設麥克風" : "系統預設輸出";
      select.appendChild(def);
      list.forEach((d, i) => {
        if (!d.deviceId || d.deviceId === "default") return;
        const option = document.createElement("option");
        option.value = d.deviceId;
        option.textContent = d.label || `${fallbackLabel} ${i + 1}`;
        select.appendChild(option);
      });
      if ([...select.options].some((o) => o.value === previous)) select.value = previous;
    };
    fill($("inputDeviceSelect"), "audioinput", "麥克風");
    if (window.AudioContext && "setSinkId" in AudioContext.prototype) {
      $("outputDeviceField").hidden = false;
      fill($("outputDeviceSelect"), "audiooutput", "輸出裝置");
    }
  } catch (_) { /* 沒有權限時清單可能是空的，忽略 */ }
}
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
  navigator.mediaDevices.addEventListener("devicechange", refreshDevices);
}
$("outputDeviceSelect").addEventListener("change", async () => {
  try {
    await getAudioContext().setSinkId($("outputDeviceSelect").value);
    setPlaybackStatus("已切換輸出裝置。");
  } catch (_) {
    setPlaybackStatus("這個瀏覽器無法切換輸出裝置。");
  }
});

/* ---------------- 即時變聲監聽 ---------------- */

let liveState = null;
let liveRebuildTimer = null;

function scheduleLiveUpdate() {
  if (!liveState) return;
  const settings = readSettings();
  if (liveState.pitchNode && liveState.pitchNode.setLiveParams) {
    liveState.pitchNode.setLiveParams({
      ratio: Math.pow(2, settings.pitch / 12),
      formantRatio: Math.pow(2, settings.formant / 12),
      autotune: settings.autotune,
      autotuneSpeed: settings.autotuneSpeed,
      autotuneScale: settings.autotuneScale,
    });
  }
  if (liveState.bitcrushNode && liveState.bitcrushNode.setAmount) {
    liveState.bitcrushNode.setAmount(settings.bitcrush);
  }
  clearTimeout(liveRebuildTimer);
  liveRebuildTimer = setTimeout(() => {
    if (!liveState) return;
    const ctx = getAudioContext();
    try { liveState.bitcrushNode.disconnect(); } catch (_) {}
    liveState.chain.stopOscillators();
    liveState.chain.disconnect();
    liveState.chain = buildEffectChain(ctx, readSettings(), ctx.destination);
    liveState.bitcrushNode.connect(liveState.chain.input);
    liveState.chain.startOscillators();
  }, 180);
}

async function startMonitor() {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    setPlaybackStatus("錄音中無法開啟即時監聽，請先停止錄音。");
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setPlaybackStatus("這個瀏覽器不支援麥克風監聽。");
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(micConstraints(true));
  } catch (_) {
    setPlaybackStatus("無法使用麥克風：請允許麥克風權限，並確認是在 HTTPS 網站上開啟。");
    return;
  }
  stopPlayback();
  const ctx = getAudioContext();
  const settings = readSettings();
  const source = ctx.createMediaStreamSource(stream);
  const pitchNode = await createLivePitchNode(ctx, Math.pow(2, settings.pitch / 12))
    || ctx.createGain();
  const chain = buildEffectChain(ctx, settings, ctx.destination);
  const pitchGain = ctx.createGain();
  const bitcrushNode = createBitcrushNode(ctx, settings.bitcrush) || ctx.createGain();
  source.connect(pitchNode);
  pitchNode.connect(pitchGain);
  pitchGain.connect(bitcrushNode);
  bitcrushNode.connect(chain.input);
  chain.startOscillators();
  liveState = { stream, source, pitchNode, pitchGain, bitcrushNode, chain };

  $("monitorBtn").classList.add("active");
  $("monitorBtn").innerHTML = iconUse("headphones") + "停止即時監聽";
  $("recordBtn").disabled = true;
  startLevelMeter(stream);
  refreshDevices();
  const params = liveParams();
  const engine = pitchNode.isWorklet ? "AudioWorklet" : "ScriptProcessor 備援";
  $("liveLatencyInfo").textContent =
    `目前：${params.modeLabel}模式（${engine}），估計延遲約 ${estimateLiveLatencyMs(ctx, params.fftSize)} ms` +
    `（取樣率 ${ctx.sampleRate} Hz）。`;
  setPlaybackStatus("即時變聲監聽中：說話就能聽到效果，換預設或調參數會即時套用（速度參數不影響即時監聽）。請戴耳機避免回授。");
}

function stopMonitor() {
  if (!liveState) return;
  clearTimeout(liveRebuildTimer);
  try { liveState.source.disconnect(); } catch (_) {}
  try { liveState.pitchNode.disconnect(); } catch (_) {}
  try { liveState.pitchGain.disconnect(); } catch (_) {}
  try { liveState.bitcrushNode.disconnect(); } catch (_) {}
  liveState.chain.stopOscillators();
  liveState.chain.disconnect();
  liveState.stream.getTracks().forEach((track) => track.stop());
  liveState = null;
  stopLevelMeter();
  $("monitorBtn").classList.remove("active");
  $("monitorBtn").innerHTML = iconUse("headphones") + "即時變聲監聽";
  $("recordBtn").disabled = false;
  setPlaybackStatus("已停止即時監聽。");
}

$("monitorBtn").addEventListener("click", () => {
  if (liveState) stopMonitor();
  else startMonitor();
});

function dbToPercent(db) {
  return Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
}
function refreshLiveGateLabel() {
  const threshold = Number($("liveGateThreshold").value);
  $("val-liveGateThreshold").textContent = `${threshold} dB`;
  const marker = $("gateMarker");
  if (marker) {
    marker.style.left = dbToPercent(threshold) + "%";
    marker.dataset.label = `${threshold} dB`;
    marker.classList.toggle("gate-off", !$("liveGateEnabled").checked);
  }
}
refreshLiveGateLabel();
for (const id of ["liveGateEnabled", "liveGateThreshold", "liveAgcEnabled"]) {
  $(id).addEventListener("input", () => {
    refreshLiveGateLabel();
    if (liveState && liveState.pitchNode && liveState.pitchNode.setLiveParams) {
      liveState.pitchNode.setLiveParams(liveParams());
    }
  });
}
$("liveLatencyMode").addEventListener("change", async () => {
  if (!liveState) return;
  const ctx = getAudioContext();
  const settings = readSettings();
  const newNode = await createLivePitchNode(ctx, Math.pow(2, settings.pitch / 12));
  if (!newNode || !liveState) return;
  // Crossfade：新舊節點同時輸出 180ms 漸變，避免切換爆音
  const oldNode = liveState.pitchNode;
  const oldGain = liveState.pitchGain;
  const newGain = ctx.createGain();
  newGain.gain.value = 0;
  liveState.source.connect(newNode);
  newNode.connect(newGain);
  newGain.connect(liveState.chain.input);
  const now = ctx.currentTime;
  oldGain.gain.cancelScheduledValues(now);
  oldGain.gain.setValueAtTime(oldGain.gain.value, now);
  oldGain.gain.linearRampToValueAtTime(0, now + 0.18);
  newGain.gain.setValueAtTime(0, now);
  newGain.gain.linearRampToValueAtTime(1, now + 0.18);
  setTimeout(() => {
    try { liveState.source.disconnect(oldNode); } catch (_) {}
    try { oldNode.disconnect(); } catch (_) {}
    try { oldGain.disconnect(); } catch (_) {}
  }, 260);
  liveState.pitchNode = newNode;
  liveState.pitchGain = newGain;
  const params = liveParams();
  $("liveLatencyInfo").textContent =
    `目前：${params.modeLabel}模式，估計延遲約 ${estimateLiveLatencyMs(ctx, params.fftSize)} ms。`;
  setPlaybackStatus(`已切換為${params.modeLabel}模式。`);
});

/* ---------------- 虛擬麥克風（VB-CABLE） ----------------
   Windows 虛擬音訊裝置需要微軟簽章驅動，App 無法自行建立；
   標準做法是把變聲輸出送進 VB-CABLE 的 CABLE Input，
   其他 App 選 CABLE Output 當麥克風。 */

let virtualMicActive = false;
let virtualMicLoopback = null;
let virtualMicTestPeak = 0;

function setVirtualMicIndicator(state, text) {
  const dot = $("virtualMicIndicator");
  dot.classList.toggle("on", state === "on");
  dot.classList.toggle("signal", state === "signal");
  if (text) $("virtualMicStateText").textContent = text;
}

async function startVirtualMicLoopback(cableOutput) {
  if (virtualMicLoopback || !cableOutput) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: cableOutput.deviceId },
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
      },
    });
    const ctx = getAudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    virtualMicLoopback = { stream, source, analyser, rafId: 0 };
    const tick = () => {
      if (!virtualMicLoopback) return;
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      virtualMicTestPeak = Math.max(virtualMicTestPeak, peak);
      const peakDb = 20 * Math.log10(Math.max(peak, 1e-9));
      $("virtualMicLevelBar").style.width = dbToPercent(peakDb) + "%";
      if (virtualMicActive) {
        if (peak > 0.01) {
          setVirtualMicIndicator("signal", "目前輸出中 · CABLE Output 已收到訊號");
          $("virtualMicSignal").textContent =
            `偵測到訊號送達 CABLE Output（電平 ${peakDb.toFixed(0)} dB）。` +
            "其他程式選 CABLE Output 作為麥克風即可收到；瀏覽器無法直接得知哪個程式正在使用它。";
        } else {
          setVirtualMicIndicator("on", "目前輸出中 → CABLE Input");
          $("virtualMicSignal").textContent =
            "輸出已啟用，說話時這裡會顯示 CABLE Output 收到的電平。";
        }
      }
      virtualMicLoopback.rafId = requestAnimationFrame(tick);
    };
    tick();
  } catch (_) {
    $("virtualMicSignal").textContent =
      "無法監聽 CABLE Output 回送訊號（權限或裝置問題），但輸出本身可能仍正常。";
  }
}

function stopVirtualMicLoopback() {
  if (!virtualMicLoopback) return;
  cancelAnimationFrame(virtualMicLoopback.rafId);
  try { virtualMicLoopback.source.disconnect(); } catch (_) {}
  virtualMicLoopback.stream.getTracks().forEach((track) => track.stop());
  virtualMicLoopback = null;
  $("virtualMicLevelBar").style.width = "0%";
}

function playTestTone(ctx, frequency, startAt, duration, gainValue = 0.22) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(gainValue, startAt + 0.03);
  gain.gain.setValueAtTime(gainValue, startAt + duration - 0.05);
  gain.gain.linearRampToValueAtTime(0, startAt + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.05);
}

async function findVirtualMicDevices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return {};
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    cableInput: devices.find((d) => d.kind === "audiooutput" && /CABLE Input/i.test(d.label)),
    cableOutput: devices.find((d) => d.kind === "audioinput" && /CABLE Output/i.test(d.label)),
  };
}

async function refreshVirtualMicStatus() {
  try {
    const { cableInput, cableOutput } = await findVirtualMicDevices();
    if (virtualMicActive) return;
    if (cableInput) {
      setVirtualMicIndicator("off", "已偵測到 VB-CABLE（未啟用）");
      $("virtualMicStatus").textContent =
        "已偵測到 VB-CABLE。按「啟用虛擬麥克風輸出」後，在 Discord／遊戲選 CABLE Output 作為麥克風。";
    } else if (cableOutput) {
      $("virtualMicStatus").textContent =
        "偵測到 CABLE Output，但找不到 CABLE Input 輸出裝置，請確認 VB-CABLE 安裝完整並重新開機。";
    } else {
      setVirtualMicIndicator("off", "虛擬麥克風未啟用");
      $("virtualMicStatus").textContent =
        "尚未偵測到 VB-CABLE。請先下載安裝（官方免費）並重新開機，再回到這裡啟用。";
    }
  } catch (_) {}
}

$("virtualMicDownloadBtn").addEventListener("click", () => {
  const url = "https://vb-audio.com/Cable/";
  if (window.solovDesktop && window.solovDesktop.openExternal) {
    window.solovDesktop.openExternal(url);
  } else {
    window.open(url, "_blank", "noopener");
  }
});

$("virtualMicBtn").addEventListener("click", async () => {
  const btn = $("virtualMicBtn");
  try {
    if (virtualMicActive) {
      const ctx = getAudioContext();
      if (ctx.setSinkId) await ctx.setSinkId("");
      $("outputDeviceSelect").value = "";
      virtualMicActive = false;
      stopVirtualMicLoopback();
      setVirtualMicIndicator("off", "虛擬麥克風未啟用");
      $("virtualMicSignal").textContent = "已停止輸出到虛擬麥克風。";
      btn.innerHTML = iconUse("cable") + "啟用虛擬麥克風輸出";
      $("virtualMicStatus").textContent = "已切回系統預設輸出（耳機監聽）。";
      return;
    }
    // 裝置標籤需要麥克風權限才看得到
    if (!liveState && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
        probe.getTracks().forEach((track) => track.stop());
      } catch (_) {}
    }
    await refreshDevices();
    const { cableInput } = await findVirtualMicDevices();
    if (!cableInput) {
      $("virtualMicStatus").textContent =
        "找不到 CABLE Input：請先安裝 VB-CABLE 並重新開機，安裝後再按一次啟用。";
      return;
    }
    const ctx = getAudioContext();
    if (!ctx.setSinkId) {
      $("virtualMicStatus").textContent =
        "這個瀏覽器不支援切換輸出裝置，請用桌面版或 Chrome／Edge 開啟。";
      return;
    }
    await ctx.setSinkId(cableInput.deviceId);
    $("outputDeviceSelect").value = cableInput.deviceId;
    virtualMicActive = true;
    setVirtualMicIndicator("on", "目前輸出中 → CABLE Input");
    btn.innerHTML = iconUse("cable") + "切回耳機監聽";
    if (!liveState) await startMonitor();
    const { cableOutput } = await findVirtualMicDevices();
    startVirtualMicLoopback(cableOutput);
    $("virtualMicStatus").textContent =
      "虛擬麥克風已啟用：變聲後的聲音正送進 CABLE Input。請在 Discord「設定 → 語音與視訊 → 輸入裝置」或遊戲語音設定選 CABLE Output。";
  } catch (error) {
    $("virtualMicStatus").textContent = "啟用失敗：" + (error.message || "請確認 VB-CABLE 已安裝並重新開機。");
  }
});
$("virtualMicTestBtn").addEventListener("click", async () => {
  const btn = $("virtualMicTestBtn");
  btn.disabled = true;
  try {
    if (!liveState && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
        probe.getTracks().forEach((track) => track.stop());
      } catch (_) {}
    }
    await refreshDevices();
    const { cableInput, cableOutput } = await findVirtualMicDevices();
    if (!cableInput || !cableOutput) {
      $("virtualMicStatus").textContent =
        "測試失敗：找不到完整的 VB-CABLE 裝置（需要 CABLE Input 與 CABLE Output），請先安裝並重新開機。";
      return;
    }
    const ctx = getAudioContext();
    if (!ctx.setSinkId) {
      $("virtualMicStatus").textContent = "這個瀏覽器不支援切換輸出裝置，請用桌面版或 Chrome／Edge。";
      return;
    }
    await startVirtualMicLoopback(cableOutput);
    $("virtualMicStatus").textContent = "測試中：送出測試音到 CABLE Input，並偵測 CABLE Output 是否收到…";
    await ctx.setSinkId(cableInput.deviceId);
    virtualMicTestPeak = 0;
    playTestTone(ctx, 880, ctx.currentTime + 0.05, 0.45);
    playTestTone(ctx, 1320, ctx.currentTime + 0.55, 0.45);
    await new Promise((resolve) => setTimeout(resolve, 1300));
    const detected = virtualMicTestPeak > 0.02;
    const peakDb = 20 * Math.log10(Math.max(virtualMicTestPeak, 1e-9));
    // 用系統預設播放裝置播確認音，讓使用者親耳確認
    await ctx.setSinkId("");
    if (detected) {
      playTestTone(ctx, 880, ctx.currentTime + 0.05, 0.22);
      playTestTone(ctx, 1320, ctx.currentTime + 0.32, 0.34);
      $("virtualMicStatus").textContent =
        `測試成功：CABLE Output 收到測試音（峰值 ${peakDb.toFixed(0)} dB），整條鏈路暢通。` +
        "在 Discord／遊戲選 CABLE Output 作為麥克風即可。";
    } else {
      playTestTone(ctx, 220, ctx.currentTime + 0.05, 0.4);
      $("virtualMicStatus").textContent =
        "測試未偵測到訊號：請確認 VB-CABLE 已安裝並重新開機，且 Windows 音效設定中 CABLE Input／Output 未被停用或靜音。";
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
    if (virtualMicActive) {
      await ctx.setSinkId(cableInput.deviceId);
    } else {
      stopVirtualMicLoopback();
    }
  } catch (error) {
    $("virtualMicStatus").textContent = "測試失敗：" + (error.message || "未知錯誤");
  } finally {
    btn.disabled = false;
  }
});
refreshVirtualMicStatus();


/* ---------------- 載入聲音 ---------------- */

let sharedCtx = null;
function getAudioContext() {
  if (!sharedCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    try { sharedCtx = new Ctor({ latencyHint: "interactive" }); }
    catch (_) { sharedCtx = new Ctor(); }
  }
  if (sharedCtx.state === "suspended") sharedCtx.resume();
  return sharedCtx;
}

function setPlaybackStatus(text) { $("playbackStatus").textContent = text; }

function formatDuration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

/* ---------------- 音檔編輯 ---------------- */

function getTrimFractions() {
  let start = Number($("editor-trimStart").value) / 100;
  let end = Number($("editor-trimEnd").value) / 100;
  if (!(end > start)) { start = 0; end = 1; }
  return { start, end };
}

function peakInSelection(startSec, endSec) {
  if (!audioBuffer) return 0;
  let peak = 0;
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    const from = Math.floor(startSec * audioBuffer.sampleRate);
    const to = Math.min(data.length, Math.floor(endSec * audioBuffer.sampleRate));
    const step = Math.max(1, Math.floor((to - from) / 200000));
    for (let i = from; i < to; i += step) peak = Math.max(peak, Math.abs(data[i]));
  }
  return peak;
}

function getEditorOptions(withFades = true) {
  if (!audioBuffer) return {};
  const { start, end } = getTrimFractions();
  const trimStart = start * audioBuffer.duration;
  const trimEnd = end * audioBuffer.duration;
  let normalizeGain = 1;
  if (withFades && $("normalizeToggle").checked) {
    const peak = peakInSelection(trimStart, trimEnd);
    if (peak > 0.001) normalizeGain = Math.min(4, 0.89 / peak);
  }
  return {
    trimStart,
    trimEnd,
    fadeIn: withFades ? Number($("editor-fadeIn").value) : 0,
    fadeOut: withFades ? Number($("editor-fadeOut").value) : 0,
    normalizeGain,
  };
}

function updateTrimLabels() {
  const { start, end } = getTrimFractions();
  $("val-trimStart").textContent = Math.round(start * 100) + "%";
  $("val-trimEnd").textContent = Math.round(end * 100) + "%";
  $("val-fadeIn").textContent = Number($("editor-fadeIn").value).toFixed(1) + " 秒";
  $("val-fadeOut").textContent = Number($("editor-fadeOut").value).toFixed(1) + " 秒";
  if (audioBuffer) {
    const selected = (end - start) * audioBuffer.duration;
    $("trimInfo").textContent =
      `選取範圍 ${formatDuration(start * audioBuffer.duration)} ～ ${formatDuration(end * audioBuffer.duration)}，共 ${formatDuration(selected)}。播放與匯出只會處理這一段。`;
  } else {
    $("trimInfo").textContent = "載入聲音後可以裁切要處理的範圍。";
  }
  drawWaveform(lastProgress);
}

for (const id of ["editor-trimStart", "editor-trimEnd", "editor-fadeIn", "editor-fadeOut"]) {
  $(id).addEventListener("input", () => {
    const startEl = $("editor-trimStart");
    const endEl = $("editor-trimEnd");
    if (Number(endEl.value) - Number(startEl.value) < 1) {
      if (id === "editor-trimStart") endEl.value = Math.min(100, Number(startEl.value) + 1);
      else startEl.value = Math.max(0, Number(endEl.value) - 1);
    }
    updateTrimLabels();
  });
}
$("normalizeToggle").addEventListener("change", updateTrimLabels);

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
  $("editor-trimStart").value = 0;
  $("editor-trimEnd").value = 100;
  for (const id of ["playOriginalBtn", "playTransformedBtn", "downloadBtn", "batchBtn"]) $(id).disabled = false;
  updateTrimLabels();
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
  const trim = peaks ? getTrimFractions() : { start: 0, end: 1 };
  const playhead = trim.start + Math.min(1, progress) * (trim.end - trim.start);
  for (let i = 0; i < bars; i++) {
    const level = peaks ? peaks[i] : 0.08 + 0.05 * Math.sin(i * 0.55);
    const h = Math.max(3, level * (height - 14));
    const frac = i / bars;
    const inSelection = frac >= trim.start && frac <= trim.end;
    const played = peaks && inSelection && frac <= playhead && progress > 0;
    g.fillStyle = played ? "#22d3ee"
      : inSelection ? "rgba(167,165,201,0.55)" : "rgba(167,165,201,0.18)";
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
  if (liveState) {
    setPlaybackStatus("即時監聽中無法錄音，請先停止監聽。");
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setPlaybackStatus("這個瀏覽器不支援錄音，請改用上傳音檔。");
    return;
  }
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia(micConstraints(false));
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
  $("monitorBtn").disabled = true;
  refreshDevices();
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

let levelNodes = null;
function startLevelMeter(stream) {
  stopLevelMeter();
  const ctx = getAudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  const source = ctx.createMediaStreamSource(stream);
  source.connect(analyser);
  levelNodes = { source, analyser };
  const data = new Uint8Array(analyser.fftSize);
  const tick = () => {
    analyser.getByteTimeDomainData(data);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
    const peakDb = 20 * Math.log10(Math.max(peak, 1e-9));
    $("levelBar").style.width = dbToPercent(peakDb) + "%";
    levelRafId = requestAnimationFrame(tick);
  };
  tick();
}

function stopLevelMeter() {
  cancelAnimationFrame(levelRafId);
  $("levelBar").style.width = "0%";
  if (levelNodes) {
    try { levelNodes.source.disconnect(); } catch (_) {}
    levelNodes = null;
  }
}

async function onRecordingStop() {
  clearInterval(recordTimerId);
  stopLevelMeter();
  $("monitorBtn").disabled = false;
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

async function playWithSettings(settings, label, editorOptions) {
  if (!audioBuffer) return;
  stopPlayback();
  const ctx = getAudioContext();
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const insertNodes = [];
  if (s.formant || s.autotune) {
    const node = await createLivePitchNode(ctx, 1, s);
    if (node) insertNodes.push(node);
  }
  if (s.bitcrush) {
    const node = createBitcrushNode(ctx, s.bitcrush);
    if (node) insertNodes.push(node);
  }
  const graph = buildVoiceGraph(
    ctx, audioBuffer, settings, ctx.destination,
    editorOptions || getEditorOptions(), insertNodes);
  currentGraph = graph;
  const startedAt = ctx.currentTime + 0.03;
  graph.start(startedAt);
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
  playWithSettings({ ...DEFAULT_SETTINGS }, "原聲", getEditorOptions(false)));
$("playTransformedBtn").addEventListener("click", () =>
  playWithSettings(readSettings(), "變聲"));
$("stopBtn").addEventListener("click", () => {
  stopPlayback();
  lastProgress = 0;
  $("progressBar").style.width = "0%";
  drawWaveform(0);
  setPlaybackStatus("已停止。");
});

/* ---------------- 匯出：WAV 格式選項與批次 ZIP ---------------- */

function downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function encodeWav(buffer, bitDepth = 16) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const bytesPerSample = bitDepth / 8;
  const dataSize = buffer.length * channels * bytesPerSample;
  const bytes = new DataView(new ArrayBuffer(44 + dataSize));
  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) bytes.setUint8(offset + i, str.charCodeAt(i));
  };
  writeString(0, "RIFF");
  bytes.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVEfmt ");
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, bitDepth === 32 ? 3 : 1, true);   // 3 = IEEE float, 1 = PCM
  bytes.setUint16(22, channels, true);
  bytes.setUint32(24, buffer.sampleRate, true);
  bytes.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
  bytes.setUint16(32, channels * bytesPerSample, true);
  bytes.setUint16(34, bitDepth, true);
  writeString(36, "data");
  bytes.setUint32(40, dataSize, true);

  const channelData = [];
  for (let ch = 0; ch < channels; ch++) channelData.push(buffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < channels; ch++) {
      const sample = Math.max(-1, Math.min(1, channelData[ch][i]));
      if (bitDepth === 32) {
        bytes.setFloat32(offset, sample, true);
      } else if (bitDepth === 24) {
        const v = Math.round(sample * 0x7fffff);
        bytes.setUint8(offset, v & 0xff);
        bytes.setUint8(offset + 1, (v >> 8) & 0xff);
        bytes.setUint8(offset + 2, (v >> 16) & 0xff);
      } else {
        bytes.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      }
      offset += bytesPerSample;
    }
  }
  return new Blob([bytes.buffer], { type: "audio/wav" });
}

function exportOptions() {
  return {
    format: $("exportFormat").value === "mp3" ? "mp3" : "wav",
    sampleRate: Number($("exportSampleRate").value) || 44100,
    bitDepth: Number($("exportBitDepth").value) || 16,
    bitrate: Number($("exportBitrate").value) || 192,
    channels: Number($("exportChannels").value) || 2,
  };
}

function updateExportUI() {
  const { format, sampleRate, bitrate } = exportOptions();
  const isMp3 = format === "mp3";
  $("exportBitDepth").disabled = isMp3;
  $("exportBitrate").disabled = !isMp3;
  $("downloadBtn").innerHTML = iconUse("download") + (isMp3 ? "下載 MP3" : "下載 WAV");
  $("exportHint").textContent = isMp3
    ? (sampleRate < 32000 && bitrate > 160
        ? "MP3 在 22,050 Hz 下位元率上限為 160 kbps，匯出時會自動調整。"
        : "MP3 檔案約為 WAV 的 1/7 大小，適合分享；192 kbps 以上音質接近無損。")
    : "WAV 為無損格式，檔案較大；想要小檔案可以切換成 MP3。";
}
$("exportFormat").addEventListener("change", updateExportUI);
$("exportSampleRate").addEventListener("change", updateExportUI);
$("exportBitrate").addEventListener("change", updateExportUI);

/* ID3v2.4 標籤（標題與演出者），讓 MP3 在播放器裡有名字 */
function buildId3Tag(title) {
  const encoder = new TextEncoder();
  const frame = (id, text) => {
    const payload = encoder.encode(text);
    const data = new Uint8Array(11 + payload.length);
    data.set(encoder.encode(id), 0);
    const size = payload.length + 1;                    // 含編碼位元組
    data[4] = (size >> 21) & 0x7f;
    data[5] = (size >> 14) & 0x7f;
    data[6] = (size >> 7) & 0x7f;
    data[7] = size & 0x7f;
    data[10] = 3;                                       // UTF-8
    data.set(payload, 11);
    return data;
  };
  const frames = [frame("TIT2", title), frame("TPE1", "Solov Voice Changer")];
  const bodySize = frames.reduce((sum, f) => sum + f.length, 0);
  const header = new Uint8Array(10);
  header.set(encoder.encode("ID3"), 0);
  header[3] = 4;                                        // v2.4
  header[6] = (bodySize >> 21) & 0x7f;
  header[7] = (bodySize >> 14) & 0x7f;
  header[8] = (bodySize >> 7) & 0x7f;
  header[9] = bodySize & 0x7f;
  return [header, ...frames];
}

/* MP3 編碼（lamejs / LAME，LGPL；獨立檔案 vendor/lame.min.js，未經修改） */
async function encodeMp3(buffer, bitrateKbps, title, onProgress) {
  if (typeof lamejs === "undefined" || !lamejs.Mp3Encoder) {
    throw new Error("MP3 編碼器載入失敗");
  }
  const channels = Math.min(2, buffer.numberOfChannels);
  // MPEG-2 LSF（取樣率 < 32kHz）位元率上限 160 kbps
  const bitrate = buffer.sampleRate < 32000 ? Math.min(bitrateKbps, 160) : bitrateKbps;
  const encoder = new lamejs.Mp3Encoder(channels, buffer.sampleRate, bitrate);
  const left = buffer.getChannelData(0);
  const right = channels > 1 ? buffer.getChannelData(1) : left;
  const parts = title ? buildId3Tag(title) : [];
  const chunkSize = 1152;
  let chunkCount = 0;
  for (let offset = 0; offset < buffer.length; offset += chunkSize) {
    const count = Math.min(chunkSize, buffer.length - offset);
    const leftChunk = new Int16Array(count);
    const rightChunk = new Int16Array(count);
    for (let i = 0; i < count; i++) {
      leftChunk[i] = Math.max(-1, Math.min(1, left[offset + i])) * 32767;
      rightChunk[i] = Math.max(-1, Math.min(1, right[offset + i])) * 32767;
    }
    const data = encoder.encodeBuffer(leftChunk, rightChunk);
    if (data.length) parts.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    if (++chunkCount % 120 === 0) {
      if (onProgress) onProgress(offset / buffer.length);
      await new Promise((resolve) => setTimeout(resolve, 0));   // 讓畫面保持反應
    }
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(new Uint8Array(tail.buffer, tail.byteOffset, tail.byteLength));
  return new Blob(parts, { type: "audio/mpeg" });
}

async function encodeExport(buffer, title, onProgress) {
  const { format, bitDepth, bitrate } = exportOptions();
  return format === "mp3"
    ? encodeMp3(buffer, bitrate, title, onProgress)
    : encodeWav(buffer, bitDepth);
}

async function renderOffline(settings) {
  const { sampleRate, channels } = exportOptions();
  const editor = getEditorOptions();
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const rate = Math.pow(2, s.pitch / 12) * s.speed;
  const selected = editor.trimEnd - editor.trimStart;
  const frames = Math.ceil((selected / rate + effectTailSeconds(s)) * sampleRate);
  const offline = new OfflineAudioContext(channels, frames, sampleRate);
  const graph = buildVoiceGraph(offline, audioBuffer, s, offline.destination, editor);
  graph.start(0);
  const rendered = await offline.startRendering();
  return processBufferFx(rendered, s);
}

/* 匯出後處理：Formant / Autotune（相位聲碼器核心）與 Bitcrusher */
function processBufferFx(buffer, settings) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  if (!s.formant && !s.autotune && !s.bitcrush) return buffer;
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  const chunkSize = 1024;
  const fftSize = 2048;
  const useVocoder = Boolean(s.formant || s.autotune);
  const cores = [];
  const crushers = [];
  for (let ch = 0; ch < channels; ch++) {
    if (useVocoder) {
      const core = new PitchShifterCore(buffer.sampleRate, fftSize);
      core.setRatio(1);
      core.setFormantRatio(Math.pow(2, s.formant / 12));
      cores.push(core);
    }
    const crusher = new BitcrusherCore();
    crusher.setAmount(s.bitcrush);
    crushers.push(crusher);
  }
  const autotune = new AutotuneCore(buffer.sampleRate);
  autotune.setParams(s);
  const outputs = [];
  for (let ch = 0; ch < channels; ch++) outputs.push(new Float32Array(length));
  const offset = useVocoder ? fftSize : 0;   // 補償聲碼器延遲
  const total = length + offset + chunkSize;
  const inChunk = new Float32Array(chunkSize);
  const midChunk = new Float32Array(chunkSize);
  const outChunk = new Float32Array(chunkSize);
  for (let pos = 0; pos < total; pos += chunkSize) {
    const n = Math.min(chunkSize, total - pos);
    if (s.autotune) {
      const src = buffer.getChannelData(0);
      inChunk.fill(0);
      for (let i = 0; i < n && pos + i < length; i++) inChunk[i] = src[pos + i];
      const ratio = autotune.process(inChunk.subarray(0, n));
      cores.forEach((core) => core.setAutotuneRatio(ratio));
    }
    for (let ch = 0; ch < channels; ch++) {
      const src = buffer.getChannelData(ch);
      inChunk.fill(0);
      for (let i = 0; i < n && pos + i < length; i++) inChunk[i] = src[pos + i];
      let stage = inChunk;
      if (useVocoder) {
        cores[ch].process(inChunk, midChunk);
        stage = midChunk;
      }
      crushers[ch].process(stage, outChunk);
      for (let i = 0; i < n; i++) {
        const outPos = pos + i - offset;
        if (outPos >= 0 && outPos < length) outputs[ch][outPos] = outChunk[i];
      }
    }
  }
  return {
    numberOfChannels: channels,
    sampleRate: buffer.sampleRate,
    length,
    duration: length / buffer.sampleRate,
    getChannelData: (ch) => outputs[ch],
  };
}

function activePresetName() {
  const builtin = PRESETS.find((p) => p.id === activePresetId);
  if (builtin) return builtin.name;
  if (activePresetId && activePresetId.startsWith("custom:")) {
    return activePresetId.slice("custom:".length);
  }
  return "自訂";
}

$("downloadBtn").addEventListener("click", async () => {
  if (!audioBuffer) return;
  const btn = $("downloadBtn");
  btn.disabled = true;
  btn.textContent = "處理中…";
  try {
    const { format } = exportOptions();
    const rendered = await renderOffline(readSettings());
    const blob = await encodeExport(
      rendered, `Solov Voice - ${activePresetName()}`,
      (ratio) => { btn.textContent = `編碼中 ${Math.round(ratio * 100)}%`; });
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    downloadBlob(blob, `solov-voice-${activePresetName()}-${stamp}.${format}`);
    setPlaybackStatus(`${format.toUpperCase()} 已產生並開始下載。`);
  } catch (_) {
    setPlaybackStatus("產生檔案時發生錯誤，請再試一次。");
  } finally {
    btn.disabled = false;
    updateExportUI();
  }
});

/* ZIP（store 無壓縮）打包，不需外部函式庫 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function createZipBlob(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = new Uint8Array(await file.blob.arrayBuffer());
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);          // UTF-8 檔名
    local.setUint16(8, 0, true);               // store
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)],
    { type: "application/zip" });
}

$("batchBtn").addEventListener("click", async () => {
  if (!audioBuffer) return;
  const editor = getEditorOptions();
  const selected = editor.trimEnd - editor.trimStart;
  if (selected > 180) {
    setPlaybackStatus("選取範圍超過 3 分鐘，批次匯出檔案會太大，請先裁切短一點。");
    return;
  }
  const btn = $("batchBtn");
  btn.disabled = true;
  $("downloadBtn").disabled = true;
  try {
    const files = [];
    for (let i = 0; i < PRESETS.length; i++) {
      const preset = PRESETS[i];
      setPlaybackStatus(`批次匯出中…正在處理「${preset.name}」（${i + 1} / ${PRESETS.length}）`);
      const rendered = await renderOffline({ ...DEFAULT_SETTINGS, ...preset });
      files.push({
        name: `${String(i + 1).padStart(2, "0")}-${preset.name}.${exportOptions().format}`,
        blob: await encodeExport(rendered, `Solov Voice - ${preset.name}`),
      });
    }
    const zip = await createZipBlob(files);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    downloadBlob(zip, `solov-voice-全部預設-${stamp}.zip`);
    setPlaybackStatus(`完成：${PRESETS.length} 種預設已打包成 ZIP 開始下載。`);
  } catch (_) {
    setPlaybackStatus("批次匯出時發生錯誤，請再試一次。");
  } finally {
    btn.disabled = false;
    $("downloadBtn").disabled = false;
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
  const langFilter = $("voiceLangFilter").value;
  const matchesFilter = (v) => {
    const lang = (v.lang || "").toLowerCase();
    if (langFilter === "zh") return lang.startsWith("zh");
    if (langFilter === "en") return lang.startsWith("en");
    if (langFilter === "other") return !lang.startsWith("zh") && !lang.startsWith("en");
    return true;
  };
  const sorted = [...voices]
    .filter(matchesFilter)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  select.innerHTML = "";
  for (const voice of sorted) {
    const option = document.createElement("option");
    option.value = voice.voiceURI;
    option.textContent = `${voice.name}（${voice.lang}）${voice.default ? " · 預設" : ""}`;
    select.appendChild(option);
  }
  if (sorted.some((v) => v.voiceURI === previous)) select.value = previous;
  $("voiceCount").textContent = voices.length
    ? `· ${sorted.length} / ${voices.length} 種` : "";
  if (!sorted.length) {
    select.innerHTML = '<option value="">（這個語言沒有可用語音）</option>';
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

$("voiceLangFilter").addEventListener("change", populateVoices);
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
for (const { id } of TTS_SLIDERS) {
  $(id).addEventListener("input", () => { refreshTtsLabels(); updateCharCount(); });
}

function estimateSpeechSeconds(text, rate) {
  const cjk = (text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const other = text.replace(/[\u4e00-\u9fff\u3400-\u4dbf\s]/g, "").length;
  // 中文約 260 字/分，其他文字約 850 字元/分（以語速 1.0 估計）
  return (cjk / 260 + other / 850) * 60 / Math.max(0.1, rate);
}

function updateCharCount() {
  const text = $("ttsText").value;
  $("charCount").textContent = `${text.length} / 5000 字`;
  const seconds = Math.round(estimateSpeechSeconds(text, Number($("ttsRate").value) || 1));
  $("ttsEstimate").textContent = seconds >= 60
    ? `預估 ${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
    : `預估 ${seconds} 秒`;
}
$("ttsText").addEventListener("input", () => {
  updateCharCount();
  try { localStorage.setItem("solov-tts-text", $("ttsText").value); } catch (_) {}
});
$("insertPauseBtn").addEventListener("click", () => {
  const textarea = $("ttsText");
  const token = "〔停頓〕";
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  textarea.value = textarea.value.slice(0, start) + token + textarea.value.slice(end);
  textarea.focus();
  textarea.selectionStart = textarea.selectionEnd = start + token.length;
  updateCharCount();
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

/* 長文切段，避免部分瀏覽器朗讀到一半中斷；〔停頓〕標記會變成停頓段 */
function splitIntoChunks(text) {
  const chunks = [];
  const parts = text.split("〔停頓〕");
  parts.forEach((part, partIndex) => {
    if (partIndex > 0) chunks.push({ type: "pause", seconds: 0.9 });
    const sentences = part.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [];
    let current = "";
    const flush = () => {
      if (current.trim()) chunks.push({ type: "text", text: current.trim() });
      current = "";
    };
    for (const sentence of sentences) {
      const piece = sentence.trim();
      if (!piece) continue;
      if (current && (current + piece).length > 160) flush();
      current += piece;
      while (current.length > 220) {
        chunks.push({ type: "text", text: current.slice(0, 220) });
        current = current.slice(220);
      }
    }
    flush();
  });
  return chunks;
}

let ttsPauseTimer = null;

function speakNextChunk() {
  if (ttsStopping || ttsIndex >= ttsChunks.length) {
    finishSpeaking(ttsStopping ? "已停止朗讀。" : "朗讀完成。");
    return;
  }
  const chunk = ttsChunks[ttsIndex];
  const textTotal = ttsChunks.filter((c) => c.type === "text").length;
  const textDone = ttsChunks.slice(0, ttsIndex).filter((c) => c.type === "text").length;
  if (chunk.type === "pause") {
    $("nowReading").hidden = false;
    $("nowReading").textContent = "（停頓）";
    setTtsStatus(`停頓中…已朗讀 ${textDone} / ${textTotal} 段`);
    ttsPauseTimer = setTimeout(() => { ttsIndex++; speakNextChunk(); }, chunk.seconds * 1000);
    return;
  }
  $("nowReading").hidden = false;
  $("nowReading").textContent = chunk.text;
  const utterance = new SpeechSynthesisUtterance(chunk.text);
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
  setTtsStatus(`朗讀中…第 ${textDone + 1} / ${textTotal} 段`);
  synth.speak(utterance);
}

function finishSpeaking(message) {
  clearTimeout(ttsPauseTimer);
  $("nowReading").hidden = true;
  ttsSpeaking = false;
  ttsPaused = false;
  ttsStopping = false;
  $("speakBtn").disabled = false;
  $("pauseBtn").disabled = true;
  $("pauseBtn").innerHTML = iconUse("pause") + "暫停";
  $("stopTtsBtn").disabled = true;
  setTtsStatus(message);
}


/* =========================================================
   Kokoro 中文 AI 語音（100 種，瀏覽器本機生成）
   模型：onnx-community/Kokoro-82M-v1.1-zh-ONNX（Apache-2.0）
   執行庫：@uzen/kokoro-js（Apache-2.0），首次使用才從 CDN 載入
   ========================================================= */

const KOKORO_FEMALE_VOICES = [
  "zf_001","zf_002","zf_003","zf_004","zf_005","zf_006","zf_007","zf_008",
  "zf_017","zf_018","zf_019","zf_021","zf_022","zf_023","zf_024","zf_026",
  "zf_027","zf_028","zf_032","zf_036","zf_038","zf_039","zf_040","zf_042",
  "zf_043","zf_044","zf_046","zf_047","zf_048","zf_049","zf_051","zf_059",
  "zf_060","zf_067","zf_070","zf_071","zf_072","zf_073","zf_074","zf_075",
  "zf_076","zf_077","zf_078","zf_079","zf_083","zf_084","zf_085","zf_086",
  "zf_087","zf_088","zf_090","zf_092","zf_093","zf_094","zf_099",
];
const KOKORO_MALE_VOICES = [
  "zm_009","zm_010","zm_011","zm_012","zm_013","zm_014","zm_015","zm_016",
  "zm_020","zm_025","zm_029","zm_030","zm_031","zm_033","zm_034","zm_035",
  "zm_037","zm_041","zm_045","zm_050","zm_052","zm_053","zm_054","zm_055",
  "zm_056","zm_057","zm_058","zm_061","zm_062","zm_063","zm_064","zm_065",
  "zm_066","zm_068","zm_069","zm_080","zm_081","zm_082","zm_089","zm_091",
  "zm_095","zm_096","zm_097","zm_098","zm_100",
];

let kokoroTts = null;
let kokoroLoading = null;
let kokoroResult = null;      // { blob, url, voice }
let kokoroPlayer = null;
let kokoroGenerating = false;
let kokoroForceWasm = false;

function populateKokoroVoices() {
  const select = $("kokoroVoiceSelect");
  select.innerHTML = "";
  const addGroup = (label, voices, genderLabel) => {
    const group = document.createElement("optgroup");
    group.label = `${label}（${voices.length} 種）`;
    voices.forEach((id, i) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = `${genderLabel} ${String(i + 1).padStart(2, "0")}（${id}）`;
      group.appendChild(option);
    });
    select.appendChild(group);
  };
  addGroup("女聲", KOKORO_FEMALE_VOICES, "女聲");
  addGroup("男聲", KOKORO_MALE_VOICES, "男聲");
  const saved = localStorage.getItem("solov-kokoro-voice");
  if (saved && [...KOKORO_FEMALE_VOICES, ...KOKORO_MALE_VOICES].includes(saved)) {
    select.value = saved;
  }
}
populateKokoroVoices();

function refreshTtsEngine() {
  const engine = $("ttsEngine").value;
  $("kokoroPanel").hidden = engine !== "kokoro";
  $("deviceVoicePanel").hidden = engine !== "device";
  try { localStorage.setItem("solov-tts-engine", engine); } catch (_) {}
  if (engine === "kokoro") {
    setTtsStatus(kokoroTts
      ? "Kokoro 模型已載入，選好語音按開始朗讀。"
      : "按開始朗讀後會下載 Kokoro 中文模型（首次約 122～156MB，之後快取）。");
  }
}
$("ttsEngine").addEventListener("change", refreshTtsEngine);
$("kokoroVoiceSelect").addEventListener("change", () => {
  try { localStorage.setItem("solov-kokoro-voice", $("kokoroVoiceSelect").value); } catch (_) {}
});
try {
  const savedEngine = localStorage.getItem("solov-tts-engine");
  if (savedEngine === "kokoro" || savedEngine === "device") $("ttsEngine").value = savedEngine;
} catch (_) {}
refreshTtsEngine();

async function loadKokoro() {
  if (kokoroTts) return kokoroTts;
  if (kokoroLoading) return kokoroLoading;
  kokoroLoading = (async () => {
    setTtsStatus("載入 Kokoro 執行庫中…");
    const { KokoroTTS } = await import(
      "https://cdn.jsdelivr.net/npm/@uzen/kokoro-js@1.2.4/dist/kokoro.web.js");
    // fp16 需要 GPU 支援 shader-f16，否則改用 WASM q8
    let useWebGpu = false;
    if (navigator.gpu && !kokoroForceWasm) {
      try {
        const adapter = await navigator.gpu.requestAdapter();
        useWebGpu = Boolean(adapter && adapter.features.has("shader-f16"));
      } catch (_) { useWebGpu = false; }
    }
    $("kokoroProgressTrack").hidden = false;
    const fileProgress = new Map();
    const loadWith = (device, dtype) => KokoroTTS.from_pretrained(
        "onnx-community/Kokoro-82M-v1.1-zh-ONNX",
        {
          dtype,
          device,
          voicePath:
            "https://huggingface.co/onnx-community/Kokoro-82M-v1.1-zh-ONNX/resolve/main/voices",
          progress_callback: (p) => {
            if (p.status === "progress" && p.file) {
              fileProgress.set(p.file, p.progress || 0);
              const values = [...fileProgress.values()];
              const avg = values.reduce((a, b) => a + b, 0) / values.length;
              $("kokoroProgressBar").style.width = Math.min(100, avg) + "%";
              setTtsStatus(
                `下載 Kokoro 中文模型中…${Math.round(avg)}%（首次下載後會快取）`);
            }
          },
        });
    try {
      try {
        kokoroTts = await loadWith(useWebGpu ? "webgpu" : "wasm", useWebGpu ? "fp16" : "q8");
      } catch (error) {
        if (!useWebGpu) throw error;
        setTtsStatus("WebGPU 載入失敗，改用 WASM 模式重試…");
        kokoroTts = await loadWith("wasm", "q8");
      }
    } finally {
      $("kokoroProgressTrack").hidden = true;
      $("kokoroProgressBar").style.width = "0%";
    }
    return kokoroTts;
  })();
  try {
    return await kokoroLoading;
  } catch (error) {
    kokoroLoading = null;
    throw error;
  }
}

function kokoroWavBlob(samples, sampleRate) {
  const buffer = {
    numberOfChannels: 1,
    sampleRate,
    length: samples.length,
    getChannelData: () => samples,
  };
  return encodeWav(buffer, 16);
}

async function speakWithKokoro(text) {
  kokoroGenerating = true;
  $("speakBtn").disabled = true;
  $("pauseBtn").disabled = true;
  $("stopTtsBtn").disabled = false;
  try {
    const tts = await loadKokoro();
    const voice = $("kokoroVoiceSelect").value;
    const speed = Number($("ttsRate").value) || 1;
    const chunks = splitIntoChunks(text);
    const parts = [];
    let sampleRate = 24000;
    const textTotal = chunks.filter((c) => c.type === "text").length;
    let textDone = 0;
    for (const chunk of chunks) {
      if (!kokoroGenerating) throw new Error("cancelled");
      if (chunk.type === "pause") {
        parts.push(new Float32Array(Math.round(sampleRate * chunk.seconds)));
        continue;
      }
      textDone++;
      $("nowReading").hidden = false;
      $("nowReading").textContent = chunk.text;
      setTtsStatus(`Kokoro 生成中…第 ${textDone} / ${textTotal} 段（${voice}）`);
      const audio = await tts.generate(chunk.text, { voice, speed });
      sampleRate = audio.sampling_rate || 24000;
      parts.push(audio.audio);
    }
    const totalLength = parts.reduce((sum, p) => sum + p.length, 0);
    const merged = new Float32Array(totalLength);
    let offset = 0;
    for (const part of parts) { merged.set(part, offset); offset += part.length; }
    const blob = kokoroWavBlob(merged, sampleRate);
    if (kokoroResult) URL.revokeObjectURL(kokoroResult.url);
    kokoroResult = { blob, url: URL.createObjectURL(blob), voice };
    $("kokoroDownloadBtn").disabled = false;
    $("kokoroSendBtn").disabled = false;

    kokoroPlayer = new Audio(kokoroResult.url);
    kokoroPlayer.volume = Number($("ttsVolume").value);
    kokoroPlayer.playbackRate = Number($("ttsPitch").value) || 1;
    ttsSpeaking = true;
    ttsPaused = false;
    $("pauseBtn").disabled = false;
    $("pauseBtn").innerHTML = iconUse("pause") + "暫停";
    setTtsStatus(`朗讀中…（Kokoro ${voice}，共 ${(totalLength / sampleRate).toFixed(1)} 秒）`);
    kokoroPlayer.onended = () => {
      if (ttsSpeaking) finishSpeaking("朗讀完成。可下載 WAV 或送到變聲器。");
    };
    await kokoroPlayer.play();
  } catch (error) {
    if (error.message === "cancelled") {
      finishSpeaking("已停止生成。");
    } else if (!kokoroForceWasm && /fp16|webgpu/i.test(error.message || "")) {
      kokoroForceWasm = true;
      kokoroTts = null;
      kokoroLoading = null;
      kokoroGenerating = false;
      setTtsStatus("WebGPU 不支援此模型精度，改用 WASM 模式重新生成…");
      return speakWithKokoro(text);
    } else {
      finishSpeaking("Kokoro 生成失敗：" + (error.message || "未知錯誤") +
        "。可改用裝置內建語音，或檢查網路後再試。");
    }
  } finally {
    kokoroGenerating = false;
    $("speakBtn").disabled = false;
  }
}

$("kokoroDownloadBtn").addEventListener("click", () => {
  if (!kokoroResult) return;
  downloadBlob(kokoroResult.blob, `solov-kokoro-${kokoroResult.voice}.wav`);
  setTtsStatus("WAV 已開始下載。");
});
$("kokoroSendBtn").addEventListener("click", async () => {
  if (!kokoroResult) return;
  try {
    await loadAudioData(await kokoroResult.blob.arrayBuffer(),
      `Kokoro 語音（${kokoroResult.voice}）`);
    activateTab(0);
    setPlaybackStatus("已載入 Kokoro 生成的語音，選預設或調參數後按播放變聲。");
  } catch (_) {
    setTtsStatus("送到變聲器失敗，請改下載 WAV 後上傳。");
  }
});

$("speakBtn").addEventListener("click", () => {
  const text0 = $("ttsText").value.trim();
  if ($("ttsEngine").value === "kokoro") {
    if (!text0) { setTtsStatus("請先輸入要朗讀的文字。"); $("ttsText").focus(); return; }
    if (synth) synth.cancel();
    if (kokoroPlayer) kokoroPlayer.pause();
    speakWithKokoro(text0);
    return;
  }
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
  if ($("ttsEngine").value === "kokoro" && kokoroPlayer && ttsSpeaking) {
    if (ttsPaused) {
      kokoroPlayer.play();
      ttsPaused = false;
      $("pauseBtn").innerHTML = iconUse("pause") + "暫停";
      setTtsStatus("繼續朗讀中…");
    } else {
      kokoroPlayer.pause();
      ttsPaused = true;
      $("pauseBtn").innerHTML = iconUse("play_arrow") + "繼續";
      setTtsStatus("已暫停。");
    }
    return;
  }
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
  if ($("ttsEngine").value === "kokoro") {
    kokoroGenerating = false;
    if (kokoroPlayer) { kokoroPlayer.pause(); kokoroPlayer.currentTime = 0; }
    finishSpeaking("已停止朗讀。");
    return;
  }
  if (!synth) return;
  ttsStopping = true;
  synth.cancel();
  finishSpeaking("已停止朗讀。");
});

/* ---------------- 文稿庫 ---------------- */

function loadScripts() {
  try {
    const list = JSON.parse(localStorage.getItem("solov-scripts") || "[]");
    return Array.isArray(list) ? list.filter((s) => s && s.text) : [];
  } catch (_) { return []; }
}
let savedScripts = loadScripts();

function renderScriptList() {
  const select = $("scriptSelect");
  select.innerHTML = "";
  if (!savedScripts.length) {
    select.innerHTML = '<option value="">（尚無儲存的文稿）</option>';
    return;
  }
  savedScripts.forEach((script, i) => {
    const option = document.createElement("option");
    option.value = String(i);
    const date = new Date(script.savedAt).toLocaleDateString("zh-TW");
    option.textContent = `${script.title}（${date}，${script.text.length} 字）`;
    select.appendChild(option);
  });
}

$("saveScriptBtn").addEventListener("click", () => {
  const text = $("ttsText").value.trim();
  if (!text) {
    setTtsStatus("沒有文字可以儲存，先輸入文稿吧。");
    return;
  }
  const title = text.replace(/\s+/g, " ").slice(0, 18) + (text.length > 18 ? "…" : "");
  savedScripts.unshift({ title, text, savedAt: Date.now() });
  savedScripts = savedScripts.slice(0, 20);
  try { localStorage.setItem("solov-scripts", JSON.stringify(savedScripts)); } catch (_) {}
  renderScriptList();
  setTtsStatus(`已儲存文稿「${title}」（共 ${savedScripts.length} 篇）。`);
});

$("loadScriptBtn").addEventListener("click", () => {
  const script = savedScripts[Number($("scriptSelect").value)];
  if (!script) {
    setTtsStatus("請先選擇一篇文稿。");
    return;
  }
  $("ttsText").value = script.text;
  updateCharCount();
  setTtsStatus(`已載入文稿「${script.title}」。`);
});

$("deleteScriptBtn").addEventListener("click", () => {
  const index = Number($("scriptSelect").value);
  const script = savedScripts[index];
  if (!script) {
    setTtsStatus("請先選擇一篇文稿。");
    return;
  }
  savedScripts.splice(index, 1);
  try { localStorage.setItem("solov-scripts", JSON.stringify(savedScripts)); } catch (_) {}
  renderScriptList();
  setTtsStatus(`已刪除文稿「${script.title}」。`);
});


/* =========================================================
   AI 聲音克隆（自訂 API 與模型）
   請求由瀏覽器直接送到使用者設定的服務商，本站沒有伺服器，
   不會收到 API Key、參考音檔或文字。
   ========================================================= */

const AI_PROVIDERS = {
  elevenlabs: {
    baseUrl: "https://api.elevenlabs.io",
    model: "eleven_multilingual_v2",
    models: ["eleven_multilingual_v2", "eleven_turbo_v2_5", "eleven_flash_v2_5", "eleven_v3"],
    voices: [],
    hint: "ElevenLabs：上傳參考音檔建立 Instant Voice Clone，取得 Voice ID 後生成。克隆功能需要付費方案。",
  },
  fish: {
    baseUrl: "https://api.fish.audio",
    model: "s2.1-pro",
    models: ["s2.1-pro", "s2.1-pro-free", "s1"],
    voices: [],
    hint: "Fish Audio：可建立克隆聲音模型，或不建模型、直接用參考音檔＋逐字稿零樣本克隆生成。",
  },
  openai: {
    baseUrl: "https://api.openai.com",
    model: "gpt-4o-mini-tts",
    models: ["gpt-4o-mini-tts", "tts-1", "tts-1-hd"],
    voices: ["alloy", "ash", "ballad", "coral", "echo", "fable", "onyx", "nova", "sage", "shimmer", "verse", "marin", "cedar"],
    hint: "OpenAI：使用內建聲音或你帳號的自訂 Voice ID（voice_ 開頭）生成；語氣指示只支援 gpt-4o-mini-tts。",
  },
  "openai-compatible": {
    baseUrl: "https://your-server.example.com",
    model: "your-model-name",
    models: [],
    voices: ["alloy"],
    hint: "自訂 OpenAI 相容 API：呼叫 POST /v1/audio/speech，適用自架 TTS／克隆伺服器（例如 Kokoro、CosyVoice 相容閘道）。Voice ID 填你的伺服器認識的聲音名稱。",
  },
  "local-server": {
    baseUrl: "http://127.0.0.1:8000",
    model: "rvc-model",
    models: ["rvc-model", "seed-vc", "openvoice"],
    voices: ["default"],
    hint: "本機伺服器：在自己的電腦跑 RVC／Seed-VC／OpenVoice 等開源克隆模型，對外提供 OpenAI 相容的 POST /v1/audio/speech 介面，零 API 費用。模型名稱填你的伺服器認識的名稱；伺服器需允許瀏覽器跨域（CORS）。",
  },
  custom: {
    baseUrl: "https://your-server.example.com",
    model: "your-model-name",
    models: [],
    voices: [],
    hint: "完全自訂：用下方範本自訂路徑、Headers 與 Body，適用任何回傳音訊檔案的 API。",
  },
};

let aiReference = null;        // { blob, name }
let aiResult = null;           // { blob, url, format, text }
let aiHistory = [];

function readAiConfig() {
  return {
    provider: $("aiProvider").value,
    baseUrl: $("aiBaseUrl").value.trim().replace(/\/+$/, ""),
    apiKey: $("aiApiKey").value.trim(),
    model: $("aiModel").value.trim(),
    voiceId: $("aiVoiceId").value.trim(),
    customPath: $("aiCustomPath").value.trim(),
    customHeaders: $("aiCustomHeaders").value,
    customBody: $("aiCustomBody").value,
  };
}

function saveAiSettings() {
  const config = readAiConfig();
  const stored = { ...config, rememberKey: $("aiRememberKey").checked };
  if (!stored.rememberKey) delete stored.apiKey;
  try { localStorage.setItem("solov-ai-settings", JSON.stringify(stored)); } catch (_) {}
}

function restoreAiSettings() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("solov-ai-settings") || "null"); } catch (_) {}
  if (saved && AI_PROVIDERS[saved.provider]) {
    $("aiProvider").value = saved.provider;
    $("aiBaseUrl").value = saved.baseUrl || "";
    $("aiModel").value = saved.model || "";
    $("aiVoiceId").value = saved.voiceId || "";
    if (saved.customPath) $("aiCustomPath").value = saved.customPath;
    if (saved.customHeaders) $("aiCustomHeaders").value = saved.customHeaders;
    if (saved.customBody) $("aiCustomBody").value = saved.customBody;
    $("aiRememberKey").checked = !!saved.rememberKey;
    if (saved.rememberKey && saved.apiKey) $("aiApiKey").value = saved.apiKey;
  } else {
    applyAiProviderDefaults($("aiProvider").value);
  }
  updateAiProviderUI();
}

function applyAiProviderDefaults(provider) {
  const preset = AI_PROVIDERS[provider];
  if (!preset) return;
  $("aiBaseUrl").value = preset.baseUrl;
  $("aiModel").value = preset.model;
}

function updateAiProviderUI() {
  const provider = $("aiProvider").value;
  const preset = AI_PROVIDERS[provider];
  $("aiProviderHint").textContent = preset ? preset.hint : "";
  $("aiModelList").innerHTML = (preset ? preset.models : [])
    .map((m) => `<option value="${m}"></option>`).join("");
  $("aiVoiceList").innerHTML = (preset ? preset.voices : [])
    .map((v) => `<option value="${v}"></option>`).join("");
  if (provider === "custom") $("aiCustomPanel").open = true;
}

$("aiProvider").addEventListener("change", () => {
  applyAiProviderDefaults($("aiProvider").value);
  updateAiProviderUI();
  saveAiSettings();
  if ($("aiProvider").value === "local-server") {
    renderAiConnectionStatus({
      config: readAiConfig(), state: "warn",
      message: "尚未測試（按「測試連線」量測延遲）",
    });
  } else {
    $("aiConnectionStatus").hidden = true;
  }
  setAiConfigStatus("已切換服務商並填入預設 Base URL 與模型，可再自行修改。");
});
for (const id of ["aiBaseUrl", "aiApiKey", "aiModel", "aiVoiceId",
                  "aiCustomPath", "aiCustomHeaders", "aiCustomBody"]) {
  $(id).addEventListener("input", saveAiSettings);
}
$("aiRememberKey").addEventListener("change", saveAiSettings);

function setAiConfigStatus(text) { $("aiConfigStatus").textContent = text; }
function setAiCloneStatus(text) { $("aiCloneStatus").textContent = text; }
function setAiStatus(text) { $("aiStatus").textContent = text; }

/* ---------- URL 與範本 ---------- */

function joinApiUrl(baseUrl, path) {
  if (/^https?:\/\//i.test(path)) return path;
  const base = (baseUrl || "").replace(/\/+$/, "");
  let suffix = path.startsWith("/") ? path : "/" + path;
  if (base.endsWith("/v1") && suffix.startsWith("/v1/")) suffix = suffix.slice(3);
  return base + suffix;
}

function fillTemplate(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = vars[key];
    if (value == null) return "";
    if (typeof value === "number") return String(value);
    return JSON.stringify(String(value)).slice(1, -1);
  });
}

function validateAiConfig(config, { needModel = true } = {}) {
  if (!config.baseUrl) throw new Error("請先填 API Base URL。");
  let url;
  try { url = new URL(config.baseUrl); } catch (_) {
    throw new Error("API Base URL 格式不正確，請填完整網址，例如 https://api.example.com");
  }
  if (!["https:", "http:"].includes(url.protocol)) {
    throw new Error("API Base URL 必須是 http 或 https。");
  }
  if (needModel && !config.model && config.provider !== "fish") {
    throw new Error("請填模型名稱（Model）。");
  }
  return url;
}

function aiAuthHeaders(config) {
  if (!config.apiKey) return {};
  if (config.provider === "elevenlabs") return { "xi-api-key": config.apiKey };
  return { Authorization: `Bearer ${config.apiKey}` };
}

async function fetchWithTimeout(url, options, timeoutMs = 120000, externalSignal = null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (externalSignal && externalSignal.aborted) {
      const cancelled = new Error("已取消生成。");
      cancelled.code = "cancelled";
      throw cancelled;
    }
    if (error.name === "AbortError") {
      throw new Error("請求逾時，服務商沒有在時間內回應。");
    }
    throw new Error(
      "連不上 API（可能是網路問題，或服務商不允許瀏覽器跨域 CORS）。" +
      "若是 CORS，請改用支援跨域的代理或自架 OpenAI 相容伺服器。");
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}

async function throwIfApiError(response) {
  if (response.ok) return;
  let detail = "";
  try {
    const text = await response.text();
    try {
      const json = JSON.parse(text);
      detail = json.detail?.message || json.detail || json.error?.message ||
               json.message || json.error || text;
      if (typeof detail !== "string") detail = JSON.stringify(detail);
    } catch (_) { detail = text; }
  } catch (_) {}
  throw new Error(`API 回傳 ${response.status}${detail ? "：" + String(detail).slice(0, 300) : ""}`);
}

/* ---------- MessagePack（Fish Audio 零樣本克隆需要） ---------- */

function msgpackEncode(value) {
  const chunks = [];
  const encoder = new TextEncoder();
  const push = (bytes) => chunks.push(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const encode = (v) => {
    if (v === null || v === undefined) { push([0xc0]); return; }
    if (v === true) { push([0xc3]); return; }
    if (v === false) { push([0xc2]); return; }
    if (typeof v === "number") {
      if (Number.isInteger(v) && v >= 0 && v < 128) { push([v]); return; }
      if (Number.isInteger(v) && v >= -32 && v < 0) { push([0x100 + v]); return; }
      if (Number.isInteger(v) && v >= 0 && v <= 0xffffffff) {
        if (v < 256) { push([0xcc, v]); return; }
        const buf = new DataView(new ArrayBuffer(v < 65536 ? 3 : 5));
        if (v < 65536) { buf.setUint8(0, 0xcd); buf.setUint16(1, v, false); }
        else { buf.setUint8(0, 0xce); buf.setUint32(1, v, false); }
        push(new Uint8Array(buf.buffer));
        return;
      }
      if (Number.isInteger(v) && v >= -128 && v < 0) { push([0xd0, v & 0xff]); return; }
      const buf = new DataView(new ArrayBuffer(9));
      buf.setUint8(0, 0xcb);
      buf.setFloat64(1, v, false);
      push(new Uint8Array(buf.buffer));
      return;
    }
    if (typeof v === "string") {
      const bytes = encoder.encode(v);
      if (bytes.length < 32) push([0xa0 | bytes.length]);
      else if (bytes.length < 256) push([0xd9, bytes.length]);
      else {
        const head = new DataView(new ArrayBuffer(3));
        head.setUint8(0, 0xda); head.setUint16(1, bytes.length, false);
        push(new Uint8Array(head.buffer));
      }
      push(bytes);
      return;
    }
    if (v instanceof Uint8Array) {
      const head = new DataView(new ArrayBuffer(5));
      head.setUint8(0, 0xc6); head.setUint32(1, v.length, false);
      push(new Uint8Array(head.buffer));
      push(v);
      return;
    }
    if (Array.isArray(v)) {
      if (v.length < 16) push([0x90 | v.length]);
      else {
        const head = new DataView(new ArrayBuffer(3));
        head.setUint8(0, 0xdc); head.setUint16(1, v.length, false);
        push(new Uint8Array(head.buffer));
      }
      v.forEach(encode);
      return;
    }
    const keys = Object.keys(v);
    if (keys.length < 16) push([0x80 | keys.length]);
    else {
      const head = new DataView(new ArrayBuffer(3));
      head.setUint8(0, 0xde); head.setUint16(1, keys.length, false);
      push(new Uint8Array(head.buffer));
    }
    for (const key of keys) { encode(key); encode(v[key]); }
  };
  encode(value);
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

/* PCM16 原始資料包裝成 WAV（ElevenLabs wav 輸出用） */
function wrapPcm16Wav(arrayBuffer, sampleRate, channels = 1) {
  const dataSize = arrayBuffer.byteLength;
  const header = new DataView(new ArrayBuffer(44));
  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) header.setUint8(offset + i, str.charCodeAt(i));
  };
  writeString(0, "RIFF");
  header.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, channels, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * channels * 2, true);
  header.setUint16(32, channels * 2, true);
  header.setUint16(34, 16, true);
  writeString(36, "data");
  header.setUint32(40, dataSize, true);
  return new Blob([header.buffer, arrayBuffer], { type: "audio/wav" });
}

/* ---------- 建立生成請求（依服務商） ---------- */

async function buildAiSpeechRequest(config, text, options, reference) {
  const { format, speed, instructions, stability, similarity } = options;
  const jsonHeaders = { "Content-Type": "application/json", ...aiAuthHeaders(config) };

  if (config.provider === "elevenlabs") {
    if (!config.voiceId) throw new Error("ElevenLabs 需要 Voice ID：先在上方建立克隆聲音，或填入既有的 Voice ID。");
    const outputFormat = format === "wav" ? "pcm_44100" : "mp3_44100_192";
    return {
      url: joinApiUrl(config.baseUrl,
        `/v1/text-to-speech/${encodeURIComponent(config.voiceId)}?output_format=${outputFormat}`),
      options: {
        method: "POST",
        headers: { ...jsonHeaders, Accept: "audio/mpeg" },
        body: JSON.stringify({
          text,
          model_id: config.model,
          voice_settings: {
            stability, similarity_boost: similarity,
            speed: Math.max(0.7, Math.min(1.2, speed)),
          },
        }),
      },
      responseKind: format === "wav" ? "pcm44100" : "audio",
      ext: format === "opus" ? "mp3" : format,
    };
  }

  if (config.provider === "fish") {
    const headers = { ...aiAuthHeaders(config), model: config.model || "s2.1-pro" };
    const fishFormat = format === "opus" ? "opus" : format;
    if (config.voiceId) {
      return {
        url: joinApiUrl(config.baseUrl, "/v1/tts"),
        options: {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            text, reference_id: config.voiceId, format: fishFormat,
            mp3_bitrate: 192, normalize: true, prosody: { speed },
          }),
        },
        responseKind: "audio", ext: fishFormat,
      };
    }
    if (reference && reference.blob) {
      if (!reference.transcript) {
        throw new Error("Fish Audio 零樣本克隆需要參考音檔的逐字稿，請填在上方欄位。");
      }
      const audioBytes = new Uint8Array(await reference.blob.arrayBuffer());
      return {
        url: joinApiUrl(config.baseUrl, "/v1/tts"),
        options: {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/msgpack" },
          body: msgpackEncode({
            text, format: fishFormat, mp3_bitrate: 192, normalize: true,
            prosody: { speed },
            references: [{ audio: audioBytes, text: reference.transcript }],
          }),
        },
        responseKind: "audio", ext: fishFormat,
      };
    }
    throw new Error("Fish Audio 需要 Voice ID，或上傳參考音檔＋逐字稿做零樣本克隆。");
  }

  if (config.provider === "custom") {
    const vars = {
      text, model: config.model, voice: config.voiceId, format,
      speed, instructions: instructions || "", apiKey: config.apiKey,
    };
    let headers;
    try {
      headers = JSON.parse(fillTemplate(config.customHeaders || "{}", vars));
    } catch (_) {
      throw new Error("Headers JSON 範本格式不正確，請檢查。");
    }
    const body = fillTemplate(config.customBody || "{}", vars);
    try { JSON.parse(body); } catch (_) {
      throw new Error("Body JSON 範本填入變數後不是有效 JSON，請檢查範本。");
    }
    return {
      url: joinApiUrl(config.baseUrl, fillTemplate(config.customPath || "/", vars)),
      options: { method: "POST", headers, body },
      responseKind: "audio", ext: format,
    };
  }

  // OpenAI 與 OpenAI 相容
  const voice = config.voiceId || "alloy";
  const body = {
    model: config.model,
    input: text,
    voice: config.provider === "openai" && voice.startsWith("voice_") ? { id: voice } : voice,
    response_format: format,
    speed,
  };
  if (instructions && !config.model.startsWith("tts-1")) body.instructions = instructions;
  return {
    url: joinApiUrl(config.baseUrl, "/v1/audio/speech"),
    options: { method: "POST", headers: jsonHeaders, body: JSON.stringify(body) },
    responseKind: "audio", ext: format,
  };
}

/* ---------- 測試連線與模型清單 ---------- */

function renderAiConnectionStatus({ config, state, latencyMs, streaming, message }) {
  const box = $("aiConnectionStatus");
  box.hidden = false;
  box.className = "quality-box " +
    (state === "ok" ? "quality-good" : state === "error" ? "quality-bad" : "quality-warn");
  const streamingText = streaming === true ? "支援（伺服器回報）"
    : streaming === false ? "不支援（完整回傳）"
    : "未知（伺服器未回報，生成採完整回傳）";
  box.innerHTML =
    `<span class="quality-score">${iconUse("cloud")} 連線狀態：${message}</span>` +
    '<table class="quality-table">' +
    `<tr><td>位址</td><td>${config.baseUrl || "（未填）"}</td></tr>` +
    `<tr><td>模型</td><td>${config.model || "（未填）"}</td></tr>` +
    `<tr><td>延遲</td><td>${latencyMs != null ? latencyMs + " ms" : "—"}</td></tr>` +
    `<tr><td>Streaming</td><td>${streamingText}</td></tr>` +
    "</table>";
}

async function probeAiConnection(config) {
  validateAiConfig(config, { needModel: false });
  let url;
  if (config.provider === "elevenlabs") url = joinApiUrl(config.baseUrl, "/v1/voices");
  else if (config.provider === "fish") url = joinApiUrl(config.baseUrl, "/model?page_size=1");
  else if (config.provider === "custom") {
    renderAiConnectionStatus({ config, state: "warn", message: "自訂範本模式無法自動測試" });
    throw new Error("自訂範本模式無法自動測試，請直接生成一次短文字驗證。");
  } else url = joinApiUrl(config.baseUrl, "/v1/models");

  const startedAt = performance.now();
  const response = await fetchWithTimeout(url,
    { method: "GET", headers: aiAuthHeaders(config) }, 30000);
  const latencyMs = Math.round(performance.now() - startedAt);
  await throwIfApiError(response);
  let streaming = null;
  const headerValue = response.headers.get("x-supports-streaming");
  if (headerValue != null) streaming = /^(1|true|yes)$/i.test(headerValue);
  if (streaming === null) {
    try {
      const data = await response.clone().json();
      const caps = data.capabilities || data;
      if (typeof caps.streaming === "boolean") streaming = caps.streaming;
      else if (typeof caps.supports_streaming === "boolean") streaming = caps.supports_streaming;
    } catch (_) {}
  }
  renderAiConnectionStatus({ config, state: "ok", latencyMs, streaming, message: "連線正常" });
  return { latencyMs, streaming };
}

$("aiTestBtn").addEventListener("click", async () => {
  const config = readAiConfig();
  try {
    setAiConfigStatus("連線測試中…");
    const { latencyMs } = await probeAiConnection(config);
    setAiConfigStatus(`連線成功（延遲 ${latencyMs} ms），API 位址與金鑰可用。`);
  } catch (error) {
    renderAiConnectionStatus({ config, state: "error", message: "連線失敗" });
    setAiConfigStatus(error.message);
  }
});

$("aiModelsBtn").addEventListener("click", async () => {
  const config = readAiConfig();
  try {
    validateAiConfig(config, { needModel: false });
    if (config.provider === "fish") {
      setAiConfigStatus("Fish Audio 模型以名稱指定（s2.1-pro 等），已列在模型欄位的建議清單。");
      return;
    }
    if (config.provider === "custom") {
      setAiConfigStatus("自訂範本模式請直接填模型名稱。");
      return;
    }
    setAiConfigStatus("取得模型清單中…");
    const path = config.provider === "elevenlabs" ? "/v1/models" : "/v1/models";
    const response = await fetchWithTimeout(joinApiUrl(config.baseUrl, path),
      { method: "GET", headers: aiAuthHeaders(config) }, 30000);
    await throwIfApiError(response);
    const data = await response.json();
    const list = Array.isArray(data) ? data : (data.data || data.models || []);
    const names = list.map((m) => m.model_id || m.id || m.name).filter(Boolean);
    if (!names.length) throw new Error("服務商沒有回傳模型清單。");
    $("aiModelList").innerHTML = names.map((m) => `<option value="${m}"></option>`).join("");
    setAiConfigStatus(`已取得 ${names.length} 個模型，點模型欄位可以選擇。`);
  } catch (error) {
    setAiConfigStatus(error.message);
  }
});

/* ---------- 設定匯出／匯入（不含金鑰） ---------- */

$("aiExportConfigBtn").addEventListener("click", () => {
  const { apiKey, ...config } = readAiConfig();
  downloadBlob(new Blob([JSON.stringify(config, null, 2)], { type: "application/json" }),
    "solov-ai-config.json");
  setAiConfigStatus("已匯出設定（不包含 API Key）。");
});
$("aiImportConfigBtn").addEventListener("click", () => $("aiImportConfigFile").click());
$("aiImportConfigFile").addEventListener("change", async () => {
  const file = $("aiImportConfigFile").files[0];
  $("aiImportConfigFile").value = "";
  if (!file) return;
  try {
    const config = JSON.parse(await file.text());
    if (AI_PROVIDERS[config.provider]) $("aiProvider").value = config.provider;
    if (config.baseUrl) $("aiBaseUrl").value = config.baseUrl;
    if (config.model) $("aiModel").value = config.model;
    if (config.voiceId) $("aiVoiceId").value = config.voiceId;
    if (config.customPath) $("aiCustomPath").value = config.customPath;
    if (config.customHeaders) $("aiCustomHeaders").value = config.customHeaders;
    if (config.customBody) $("aiCustomBody").value = config.customBody;
    updateAiProviderUI();
    saveAiSettings();
    setAiConfigStatus("已匯入設定，請再填入你的 API Key。");
  } catch (_) {
    setAiConfigStatus("匯入失敗：不是有效的設定 JSON。");
  }
});

/* ---------- 參考音檔 ---------- */

function analyzeReferenceQuality(buffer) {
  const data = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const duration = buffer.duration;
  const frameSize = Math.max(1, Math.floor(sampleRate * 0.02));
  const frameRms = [];
  let peak = 0;
  let clipped = 0;
  let sumSquares = 0;
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]);
    if (v > peak) peak = v;
    if (v > 0.999) clipped++;
    sumSquares += data[i] * data[i];
  }
  for (let start = 0; start + frameSize <= data.length; start += frameSize) {
    let sum = 0;
    for (let i = start; i < start + frameSize; i++) sum += data[i] * data[i];
    frameRms.push(Math.sqrt(sum / frameSize));
  }
  const sorted = [...frameRms].sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0;
  const toDb = (v) => 20 * Math.log10(Math.max(v, 1e-9));
  const rmsDb = toDb(Math.sqrt(sumSquares / Math.max(1, data.length)));
  const peakDb = toDb(peak);
  const silenceRatio = frameRms.length
    ? frameRms.filter((v) => toDb(v) < -50).length / frameRms.length : 0;
  const clippingRatio = data.length ? clipped / data.length : 0;
  const snrDb = Math.min(60, toDb(percentile(0.95)) - toDb(Math.max(percentile(0.05), 1e-4)));

  let score = 100;
  const suggestions = [];
  if (duration < 3) { score -= 40; suggestions.push("太短了：至少錄 10 秒，1～2 分鐘效果最好。"); }
  else if (duration < 10) { score -= 15; suggestions.push("長度偏短：建議 30 秒以上，克隆會更像。"); }
  else if (duration > 180) { score -= 10; suggestions.push("長度超過 3 分鐘：多數服務商用前 1～2 分鐘即可，太長上傳較慢。"); }
  if (silenceRatio > 0.5) { score -= 25; suggestions.push("靜音比例過高：剪掉開頭結尾與段落間的空白。"); }
  else if (silenceRatio > 0.3) { score -= 12; suggestions.push("靜音有點多：可以剪掉明顯空白段。"); }
  if (clippingRatio > 0.001 || peakDb > -0.5) {
    score -= 12; suggestions.push("音量太大有削波（破音）：錄音時離麥克風遠一點或降低增益。");
  }
  if (rmsDb < -35) { score -= 20; suggestions.push("整體音量太小：靠近麥克風或提高錄音音量。"); }
  else if (rmsDb < -28) { score -= 10; suggestions.push("音量偏小：可以再大聲一點。"); }
  if (snrDb < 10) { score -= 25; suggestions.push("背景噪音明顯：換安靜的房間、關掉風扇冷氣再錄。"); }
  else if (snrDb < 18) { score -= 12; suggestions.push("有一些背景噪音：更安靜的環境會讓克隆更乾淨。"); }
  if (!suggestions.length) suggestions.push("品質很好，可以直接建立克隆聲音。");
  return {
    duration, rmsDb, peakDb, silenceRatio, clippingRatio, snrDb,
    sampleRate, channels: buffer.numberOfChannels || 1,
    score: Math.max(0, Math.min(100, Math.round(score))), suggestions,
  };
}

async function checkReferenceQuality(blob) {
  const box = $("aiReferenceQuality");
  try {
    const ctx = getAudioContext();
    const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    const q = analyzeReferenceQuality(buffer);
    box.hidden = false;
    box.className = "quality-box " +
      (q.score >= 80 ? "quality-good" : q.score >= 55 ? "quality-warn" : "quality-bad");
    box.innerHTML =
      `<span class="quality-score">${iconUse("analytics")} 參考音檔品質：${q.score} 分</span>` +
      ` · 長度 ${q.duration.toFixed(1)} 秒 · 音量 ${q.rmsDb.toFixed(0)} dB` +
      ` · 靜音 ${(q.silenceRatio * 100).toFixed(0)}% · 訊噪比約 ${q.snrDb.toFixed(0)} dB` +
      "<ul>" + q.suggestions.map((s) => `<li>${s}</li>`).join("") + "</ul>" +
      `<details><summary>${iconUse("info")} 詳細數據${summaryChevron()}</summary>` +
      '<table class="quality-table">' +
      `<tr><td>時長</td><td>${q.duration.toFixed(2)} 秒</td></tr>` +
      `<tr><td>取樣率 / 聲道</td><td>${q.sampleRate} Hz / ${q.channels}</td></tr>` +
      `<tr><td>平均音量 RMS</td><td>${q.rmsDb.toFixed(1)} dBFS</td></tr>` +
      `<tr><td>峰值 Peak</td><td>${q.peakDb.toFixed(1)} dBFS</td></tr>` +
      `<tr><td>靜音比例（&lt; -50 dB）</td><td>${(q.silenceRatio * 100).toFixed(1)}%</td></tr>` +
      `<tr><td>削波比例</td><td>${(q.clippingRatio * 100).toFixed(3)}%</td></tr>` +
      `<tr><td>估計訊噪比 SNR</td><td>${q.snrDb.toFixed(1)} dB</td></tr>` +
      "</table></details>";
  } catch (_) {
    box.hidden = true;
  }
}

function setAiReference(blob, name) {
  aiReference = { blob, name };
  $("aiReferenceInfo").textContent =
    `參考音檔：${name}（${(blob.size / 1024).toFixed(0)} KB）`;
  const audio = $("aiReferenceAudio");
  audio.src = URL.createObjectURL(blob);
  audio.hidden = false;
  checkReferenceQuality(blob);
}

$("aiReferenceBtn").addEventListener("click", () => $("aiReferenceFile").click());
$("aiReferenceFile").addEventListener("change", () => {
  const file = $("aiReferenceFile").files[0];
  $("aiReferenceFile").value = "";
  if (file) setAiReference(file, file.name);
});
$("aiUseCurrentBtn").addEventListener("click", () => {
  if (!audioBuffer) {
    setAiCloneStatus("變聲器還沒有聲音，請先到變聲器分頁錄音或上傳音檔。");
    return;
  }
  setAiReference(encodeWav(audioBuffer, 16), "變聲器目前的聲音.wav");
  setAiCloneStatus("已使用變聲器目前的聲音作為參考音檔。");
});

/* ---------- 建立克隆聲音 ---------- */

$("aiCloneBtn").addEventListener("click", async () => {
  const config = readAiConfig();
  const btn = $("aiCloneBtn");
  try {
    validateAiConfig(config, { needModel: false });
    if (!["elevenlabs", "fish"].includes(config.provider)) {
      throw new Error("目前服務商不支援在這裡建立克隆聲音：OpenAI 請填既有 Voice ID；自訂 API 請依你的伺服器方式建立後填 Voice ID。Fish Audio 也可以不建模型，直接用參考音檔生成。");
    }
    if (!aiReference) throw new Error("請先上傳參考音檔，或使用變聲器目前的聲音。");
    if (!$("aiConsent").checked) throw new Error("請先勾選確認這是你的聲音或已取得授權。");
    const name = $("aiCloneName").value.trim() || "我的克隆聲音";
    btn.disabled = true;
    setAiCloneStatus("上傳參考音檔並建立克隆聲音中…");

    const form = new FormData();
    let url;
    if (config.provider === "elevenlabs") {
      url = joinApiUrl(config.baseUrl, "/v1/voices/add");
      form.append("name", name);
      form.append("files", aiReference.blob, aiReference.name);
    } else {
      url = joinApiUrl(config.baseUrl, "/model");
      form.append("type", "tts");
      form.append("title", name);
      form.append("visibility", "private");
      form.append("voices", aiReference.blob, aiReference.name);
    }
    const response = await fetchWithTimeout(url, {
      method: "POST",
      headers: aiAuthHeaders(config),
      body: form,
    }, 180000);
    await throwIfApiError(response);
    const data = await response.json();
    const voiceId = data.voice_id || data._id || data.id;
    if (!voiceId) throw new Error("服務商沒有回傳 Voice ID，請到服務商後台確認是否建立成功。");
    $("aiVoiceId").value = voiceId;
    saveAiSettings();
    setAiCloneStatus(
      `克隆聲音「${name}」建立完成，Voice ID 已自動填入：${voiceId}` +
      (data.state ? `（狀態：${data.state}，若還在訓練請稍等再生成）` : ""));
  } catch (error) {
    setAiCloneStatus(error.message);
  } finally {
    btn.disabled = false;
  }
});

/* ---------- 生成語音 ---------- */

const AI_SLIDERS = [
  { id: "aiSpeed", label: "val-aiSpeed", format: (v) => Number(v).toFixed(2) + "×" },
  { id: "aiStability", label: "val-aiStability", format: (v) => Number(v).toFixed(2) },
  { id: "aiSimilarity", label: "val-aiSimilarity", format: (v) => Number(v).toFixed(2) },
];
function refreshAiLabels() {
  for (const { id, label, format } of AI_SLIDERS) $(label).textContent = format($(id).value);
}
for (const { id } of AI_SLIDERS) $(id).addEventListener("input", refreshAiLabels);

function renderAiHistory() {
  const container = $("aiHistory");
  container.innerHTML = "";
  if (!aiHistory.length) {
    container.innerHTML = '<p class="hint">還沒有生成紀錄。</p>';
    return;
  }
  aiHistory.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "ai-history-item";
    const label = document.createElement("span");
    label.className = "ai-history-text";
    label.textContent = `${item.time} · ${item.text}`;
    label.title = item.text;
    const play = document.createElement("button");
    play.type = "button";
    play.className = "btn btn-ghost btn-small";
    play.innerHTML = iconUse("play_arrow") + "播放";
    play.addEventListener("click", () => {
      const audio = $("aiResultAudio");
      audio.src = item.url;
      audio.hidden = false;
      audio.play();
      aiResult = item;
      $("aiDownloadBtn").disabled = false;
      $("aiSendToChangerBtn").disabled = false;
      $("aiApplyEffectBtn").disabled = false;
    });
    const download = document.createElement("button");
    download.type = "button";
    download.className = "btn btn-ghost btn-small";
    download.innerHTML = iconUse("download") + item.ext.toUpperCase();
    download.addEventListener("click", () =>
      downloadBlob(item.blob, `solov-ai-voice-${index + 1}.${item.ext}`));
    row.append(label, play, download);
    container.appendChild(row);
  });
}

function splitAiSegments(text) {
  return text.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
}

let aiQueueAbort = null;
let aiQueueItems = [];
let aiQueueCancelled = false;

function renderAiQueue(queue) {
  const container = $("aiQueue");
  container.innerHTML = "";
  const stateLabel = {
    waiting: "等待中", running: "生成中…", done: "完成",
    failed: "失敗", cancelled: "已取消",
  };
  queue.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "ai-queue-item";
    row.dataset.state = item.state;
    const label = document.createElement("span");
    label.className = "queue-text";
    label.textContent = `${index + 1}. ${item.text}`;
    label.title = item.text;
    const state = document.createElement("span");
    state.className = "queue-state";
    state.textContent = stateLabel[item.state] || item.state;
    row.append(label, state);
    if (item.state === "failed" || item.state === "cancelled") {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn btn-ghost btn-small";
      retry.innerHTML = iconUse("refresh") + "重試";
      retry.addEventListener("click", () => retryAiSegment(index));
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-ghost btn-small";
      edit.textContent = "帶回編輯";
      edit.addEventListener("click", () => {
        $("aiText").value = item.text;
        $("aiText").focus();
        setAiStatus("已把這段文字帶回編輯框，修改後再按生成。");
      });
      row.append(retry, edit);
    }
    container.appendChild(row);
  });
}

async function generateAiSegment(config, text, signal) {
  const request = await buildAiSpeechRequest(config, text, {
    format: $("aiFormat").value,
    speed: Number($("aiSpeed").value),
    instructions: $("aiInstructions").value.trim(),
    stability: Number($("aiStability").value),
    similarity: Number($("aiSimilarity").value),
  }, aiReference ? { blob: aiReference.blob, transcript: $("aiTranscript").value.trim() } : null);

  const response = await fetchWithTimeout(request.url, request.options, 180000, signal);
  await throwIfApiError(response);
  const contentType = response.headers.get("content-type") || "";
  let blob;
  if (request.responseKind === "pcm44100") {
    blob = wrapPcm16Wav(await response.arrayBuffer(), 44100, 1);
  } else {
    blob = await response.blob();
    if (contentType.includes("json") || contentType.includes("text")) {
      const message = (await blob.text()).slice(0, 300);
      throw new Error("API 沒有回傳音訊：" + message);
    }
  }
  if (!blob.size) throw new Error("API 回傳了空的音訊。");
  return {
    blob,
    url: URL.createObjectURL(blob),
    ext: request.ext,
    text,
    time: new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" }),
  };
}

async function retryAiSegment(index) {
  const item = aiQueueItems[index];
  if (!item || item.state === "running") return;
  const config = readAiConfig();
  try {
    validateAiConfig(config);
    item.state = "running";
    renderAiQueue(aiQueueItems);
    setAiStatus(`重試第 ${index + 1} 段…`);
    aiQueueAbort = new AbortController();
    $("aiCancelBtn").disabled = false;
    const result = await generateAiSegment(config, item.text, aiQueueAbort.signal);
    item.state = "done";
    aiResult = result;
    aiHistory.unshift(result);
    aiHistory = aiHistory.slice(0, 10);
    renderAiHistory();
    const audio = $("aiResultAudio");
    audio.src = result.url;
    audio.hidden = false;
    $("aiDownloadBtn").disabled = false;
    $("aiSendToChangerBtn").disabled = false;
    $("aiApplyEffectBtn").disabled = false;
    setAiStatus(`第 ${index + 1} 段重試成功。`);
  } catch (error) {
    item.state = error.code === "cancelled" ? "cancelled" : "failed";
    setAiStatus(`第 ${index + 1} 段仍失敗：${error.message}（原始文字已保留，可帶回編輯修改）`);
  } finally {
    $("aiCancelBtn").disabled = true;
    aiQueueAbort = null;
    renderAiQueue(aiQueueItems);
  }
}

$("aiCancelBtn").addEventListener("click", () => {
  aiQueueCancelled = true;
  if (aiQueueAbort) aiQueueAbort.abort();
  setAiStatus("正在取消佇列…");
});

$("aiGenerateBtn").addEventListener("click", async () => {
  const config = readAiConfig();
  const segments = splitAiSegments($("aiText").value);
  const btn = $("aiGenerateBtn");
  try {
    validateAiConfig(config);
    if (!segments.length) throw new Error("請輸入要朗讀的文字。");
    if (config.provider === "fish" && !config.voiceId && aiReference && !$("aiConsent").checked) {
      throw new Error("零樣本克隆前請先勾選確認這是你的聲音或已取得授權。");
    }
    btn.disabled = true;
    $("aiCancelBtn").disabled = false;
    aiQueueCancelled = false;
    const queue = segments.map((text) => ({ text, state: "waiting" }));
    aiQueueItems = queue;
    renderAiQueue(queue);
    let doneCount = 0;
    let lastItem = null;

    for (const item of queue) {
      if (aiQueueCancelled) { item.state = "cancelled"; renderAiQueue(queue); continue; }
      item.state = "running";
      renderAiQueue(queue);
      setAiStatus(segments.length > 1
        ? `批次生成中：第 ${doneCount + 1} / ${segments.length} 段…`
        : "AI 生成語音中，請稍候…");
      aiQueueAbort = new AbortController();
      try {
        const result = await generateAiSegment(config, item.text, aiQueueAbort.signal);
        item.state = "done";
        doneCount++;
        lastItem = result;
        aiResult = result;
        aiHistory.unshift(result);
        aiHistory = aiHistory.slice(0, 10);
        renderAiHistory();
        const audio = $("aiResultAudio");
        audio.src = result.url;
        audio.hidden = false;
        $("aiDownloadBtn").disabled = false;
        $("aiSendToChangerBtn").disabled = false;
        $("aiApplyEffectBtn").disabled = false;
      } catch (error) {
        if (error.code === "cancelled" || aiQueueCancelled) {
          item.state = "cancelled";
          aiQueueCancelled = true;
        } else {
          item.state = "failed";
          setAiStatus(`第 ${queue.indexOf(item) + 1} 段失敗：${error.message}`);
        }
      }
      renderAiQueue(queue);
    }

    if (aiQueueCancelled) {
      setAiStatus(`已取消佇列，完成 ${doneCount} / ${segments.length} 段。`);
    } else if (doneCount === segments.length) {
      setAiStatus(segments.length > 1
        ? `批次生成完成，共 ${doneCount} 段，已加入生成紀錄。`
        : `生成完成（${(lastItem.blob.size / 1024).toFixed(0)} KB），按播放聽聽看。`);
      if (segments.length === 1) $("aiResultAudio").play().catch(() => {});
    } else if (doneCount > 0) {
      setAiStatus(`完成 ${doneCount} / ${segments.length} 段，其餘失敗原因如上。`);
    }
  } catch (error) {
    setAiStatus(error.message);
  } finally {
    btn.disabled = false;
    $("aiCancelBtn").disabled = true;
    aiQueueAbort = null;
  }
});

$("aiDownloadBtn").addEventListener("click", () => {
  if (!aiResult) return;
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  downloadBlob(aiResult.blob, `solov-ai-voice-${stamp}.${aiResult.ext}`);
});

async function sendAiResultToChanger(autoPlayEffect) {
  if (!aiResult) return;
  try {
    await loadAudioData(await aiResult.blob.arrayBuffer(), "AI 生成語音");
    activateTab(0);
    if (autoPlayEffect) {
      setPlaybackStatus(
        `已載入 AI 生成語音，並套用目前效果（${activePresetName()}）試聽中；` +
        "調整參數後可再按「播放變聲」，滿意後直接下載。");
      if (!$("playTransformedBtn").disabled) $("playTransformedBtn").click();
    } else {
      setPlaybackStatus("已載入 AI 生成語音，可以再用變聲器加工或匯出。");
    }
  } catch (_) {
    setAiStatus("這個音訊格式無法載入變聲器，請改用 WAV 或 MP3 生成。");
  }
}
$("aiSendToChangerBtn").addEventListener("click", () => sendAiResultToChanger(false));
$("aiApplyEffectBtn").addEventListener("click", () => sendAiResultToChanger(true));

async function importAiTextFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    if (!text.trim()) throw new Error("檔案是空的。");
    $("aiText").value = text.trim();
    const count = splitAiSegments(text).length;
    setAiStatus(`已匯入「${file.name}」，共 ${count} 段（以空行分段），按生成開始佇列。`);
  } catch (error) {
    setAiStatus("匯入失敗：" + error.message);
  }
}
$("aiImportTextBtn").addEventListener("click", () => $("aiImportTextFile").click());
$("aiImportTextFile").addEventListener("change", () => {
  const file = $("aiImportTextFile").files[0];
  $("aiImportTextFile").value = "";
  importAiTextFile(file);
});
for (const eventName of ["dragenter", "dragover"]) {
  $("aiText").addEventListener(eventName, (e) => {
    e.preventDefault();
    $("aiText").classList.add("drag-over");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  $("aiText").addEventListener(eventName, (e) => {
    e.preventDefault();
    $("aiText").classList.remove("drag-over");
  });
}
$("aiText").addEventListener("drop", (e) => {
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) importAiTextFile(file);
});

restoreAiSettings();
refreshAiLabels();
renderAiHistory();

/* ---------------- 快捷鍵（變聲器分頁） ---------------- */
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.target;
  if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
  if ($("panelVoice").hidden) return;
  const key = e.key.toLowerCase();
  if (key === "r") $("recordBtn").click();
  else if (key === "m") $("monitorBtn").click();
  else if (key === "p" && !$("playTransformedBtn").disabled) $("playTransformedBtn").click();
  else if (key === "s" && !$("stopBtn").disabled) $("stopBtn").click();
  else if (key === "d" && !$("downloadBtn").disabled) $("downloadBtn").click();
});

/* ---------------- PWA：離線使用與安裝 ---------------- */
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
});
$("installBtn").addEventListener("click", () => {
  const dialog = $("installDialog");
  if (!installPrompt) {
    const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
    $("installPwaHint").textContent = isIos
      ? "在 Safari 點分享按鈕，再選「加入主畫面」"
      : "若瀏覽器支援，會跳出安裝提示；也可以直接下載上方 Windows 版";
  }
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
});
$("installDialogClose").addEventListener("click", () => $("installDialog").close());
$("installDialog").addEventListener("click", (e) => {
  if (e.target === $("installDialog")) $("installDialog").close();
});
$("installPwaBtn").addEventListener("click", async () => {
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $("installDialog").close();
  } else {
    $("installPwaHint").textContent =
      "這個瀏覽器目前沒有提供安裝提示，請用瀏覽器選單的「安裝應用程式／加入主畫面」，或下載上方 Windows 版。";
  }
});

/* ---------------- 初始化 ---------------- */
restoreVoiceSettings();
updateExportUI();
updateTrimLabels();
refreshDevices();
renderScriptList();
refreshTtsLabels();
try {
  const savedText = localStorage.getItem("solov-tts-text");
  if (savedText) $("ttsText").value = savedText;
} catch (_) {}
updateCharCount();
drawWaveform(0);

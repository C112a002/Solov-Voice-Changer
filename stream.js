/* Solov 即時 AI 變聲（本機 RVC 串流）
   協定：WebSocket 連到本機伺服器，先送 JSON 設定，
   之後雙向傳 16kHz 單聲道 PCM16 小塊音訊。
   伺服器腳本見儲存庫 server/rvc_stream_server.py。 */
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const SAMPLE_RATE = 16000;
  let ws = null, stream = null, audioCtx = null, sourceNode = null, captureNode = null;
  let playCtx = null, nextPlayTime = 0, running = false;
  let sendTimes = [], latencyMs = null, chunksSent = 0, chunksRecv = 0;

  const setStatus = (t) => { const el = $("aiStreamStatus"); if (el) el.textContent = t; };

  function downsampleTo16k(input, inputRate) {
    if (inputRate === SAMPLE_RATE) return input;
    const ratio = inputRate / SAMPLE_RATE;
    const outLen = Math.floor(input.length / ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j];
      out[i] = sum / Math.max(1, end - start);
    }
    return out;
  }

  function floatToPcm16(float32) {
    const pcm = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return pcm;
  }

  function playPcm16(arrayBuffer) {
    const pcm = new Int16Array(arrayBuffer);
    if (!pcm.length) return;
    const buffer = playCtx.createBuffer(1, pcm.length, SAMPLE_RATE);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) data[i] = pcm[i] / 0x8000;
    const src = playCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(playCtx.destination);
    const now = playCtx.currentTime;
    // 抖動緩衝：落後太多就重新對齊，避免延遲累積
    if (nextPlayTime < now + 0.02) nextPlayTime = now + 0.06;
    if (nextPlayTime > now + 1.2) nextPlayTime = now + 0.06;
    src.start(nextPlayTime);
    nextPlayTime += buffer.duration;
    chunksRecv++;
    if (sendTimes.length) {
      const sentAt = sendTimes.shift();
      latencyMs = Math.round(performance.now() - sentAt);
    }
    updateStats();
  }

  function updateStats() {
    const el = $("aiStreamStats");
    if (el) el.textContent = running
      ? `已送 ${chunksSent} 塊 · 已收 ${chunksRecv} 塊${latencyMs !== null ? ` · 來回延遲約 ${latencyMs} ms` : ""}`
      : "";
  }

  async function refreshOutputs() {
    const select = $("aiStreamOutput");
    if (!select || !navigator.mediaDevices?.enumerateDevices) return;
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput");
    const current = select.value;
    select.innerHTML = `<option value="">系統預設輸出</option>` + devices.map((d, i) =>
      `<option value="${d.deviceId}">${d.label || `輸出裝置 ${i + 1}`}${/cable input/i.test(d.label) ? "（虛擬麥克風）" : ""}</option>`).join("");
    // 自動預選 CABLE Input（虛擬麥克風）
    const cable = devices.find((d) => /cable input/i.test(d.label));
    select.value = current || (cable ? cable.deviceId : "");
  }

  async function start() {
    const url = $("aiStreamUrl").value.trim() || "ws://127.0.0.1:8765";
    const chunkMs = Number($("aiStreamChunk").value) || 200;
    const pitch = Number($("aiStreamPitch").value) || 0;
    setStatus(`連線到 ${url} …`);
    ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error("連線失敗，請確認本機伺服器已啟動（python server/rvc_stream_server.py）"));
      setTimeout(() => reject(new Error("連線逾時，請確認伺服器位址與埠號")), 6000);
    });
    ws.send(JSON.stringify({ type: "config", sampleRate: SAMPLE_RATE, pitch, chunkMs }));
    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ready") setStatus(`已連線，伺服器後端：${msg.backend}。對著麥克風說話即可即時變聲。`);
          if (msg.type === "error") setStatus(`伺服器錯誤：${msg.message}`);
        } catch (_) {}
      } else {
        playPcm16(event.data);
      }
    };
    ws.onclose = () => { if (running) { stop(); setStatus("連線已中斷（伺服器關閉或網路問題）。"); } };

    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    audioCtx = new AudioContext({ latencyHint: "interactive" });
    playCtx = new AudioContext({ latencyHint: "interactive" });
    const outputId = $("aiStreamOutput").value;
    if (outputId && playCtx.setSinkId) {
      try { await playCtx.setSinkId(outputId); } catch (_) {}
    }
    sourceNode = audioCtx.createMediaStreamSource(stream);
    captureNode = audioCtx.createScriptProcessor(2048, 1, 1);
    let pending = [];
    let pendingLen = 0;
    const chunkSamples = Math.round(SAMPLE_RATE * chunkMs / 1000);
    captureNode.onaudioprocess = (e) => {
      if (!running || ws.readyState !== WebSocket.OPEN) return;
      const down = downsampleTo16k(e.inputBuffer.getChannelData(0), audioCtx.sampleRate);
      pending.push(down); pendingLen += down.length;
      while (pendingLen >= chunkSamples) {
        const merged = new Float32Array(pendingLen);
        let off = 0;
        for (const p of pending) { merged.set(p, off); off += p.length; }
        const chunk = merged.slice(0, chunkSamples);
        const rest = merged.slice(chunkSamples);
        pending = rest.length ? [rest] : [];
        pendingLen = rest.length;
        ws.send(floatToPcm16(chunk).buffer);
        sendTimes.push(performance.now());
        if (sendTimes.length > 50) sendTimes.shift();
        chunksSent++;
      }
    };
    sourceNode.connect(captureNode);
    captureNode.connect(audioCtx.destination);
    running = true;
    chunksSent = 0; chunksRecv = 0; latencyMs = null; sendTimes = [];
    nextPlayTime = 0;
    $("aiStreamBtn").textContent = "停止即時 AI 變聲";
    localStorage.setItem("solov-ai-stream-url", url);
    updateStats();
  }

  function stop() {
    running = false;
    try { ws?.close(); } catch (_) {}
    ws = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    try { captureNode?.disconnect(); sourceNode?.disconnect(); } catch (_) {}
    audioCtx?.close().catch(() => {});
    playCtx?.close().catch(() => {});
    audioCtx = playCtx = null;
    $("aiStreamBtn").textContent = "開始即時 AI 變聲";
    updateStats();
  }

  function bind() {
    const btn = $("aiStreamBtn");
    if (!btn) return;
    const saved = localStorage.getItem("solov-ai-stream-url");
    if (saved) $("aiStreamUrl").value = saved;
    btn.addEventListener("click", async () => {
      try {
        if (running) { stop(); setStatus("已停止即時 AI 變聲。"); }
        else await start();
      } catch (error) {
        stop();
        setStatus(`啟動失敗：${error.message}`);
      }
    });
    $("aiStreamPitch")?.addEventListener("input", (e) => {
      $("val-aiStreamPitch").textContent = `${e.target.value} 半音`;
      if (running && ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "config", sampleRate: SAMPLE_RATE, pitch: Number(e.target.value) }));
      }
    });
    refreshOutputs().catch(() => {});
    navigator.mediaDevices?.addEventListener?.("devicechange", () => refreshOutputs().catch(() => {}));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();

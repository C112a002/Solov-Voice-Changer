#!/usr/bin/env python3
"""Solov 即時 AI 變聲 — 本機 RVC 串流伺服器

協定（與網站 stream.js 對應）：
  WebSocket ws://127.0.0.1:8765
  1. 客戶端先送 JSON 設定：{"type":"config","sampleRate":16000,"pitch":0,"chunkMs":200}
  2. 之後雙向傳二進位 16kHz 單聲道 PCM16 小塊音訊
  3. 伺服器回 JSON {"type":"ready","backend":...} 與轉換後的音訊塊

用法：
  pip install websockets numpy
  python server/rvc_stream_server.py                 # passthrough 測試模式（原音回傳）
  pip install rvc-python
  python server/rvc_stream_server.py --model voice.pth --index voice.index

授權：本腳本 MIT。RVC 模型與權重請自行確認授權，只轉換你自己的或已授權的聲音。
"""

import argparse
import asyncio
import json
import sys

try:
    import numpy as np
    import websockets
except ImportError:
    sys.exit("缺少相依套件，請先執行：pip install websockets numpy")


class PassthroughBackend:
    name = "passthrough（原音回傳，測試鏈路用）"

    def convert(self, pcm16: bytes, pitch: int) -> bytes:
        return pcm16


class RvcBackend:
    """用 rvc-python 做即時轉換。模型載入一次，逐塊推論。"""

    def __init__(self, model_path: str, index_path: str | None, device: str):
        try:
            from rvc_python.infer import RVCInference
        except ImportError:
            sys.exit("找不到 rvc-python，請先執行：pip install rvc-python")
        self.rvc = RVCInference(device=device)
        self.rvc.load_model(model_path, index_path=index_path or "")
        self.name = f"RVC（{model_path}）"
        self._pitch = None

    def convert(self, pcm16: bytes, pitch: int) -> bytes:
        import io
        import wave

        if pitch != self._pitch:
            self.rvc.set_params(f0up_key=pitch)
            self._pitch = pitch
        # rvc-python 以檔案介面為主：把小塊包成 WAV 進出
        buf_in = io.BytesIO()
        with wave.open(buf_in, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            wf.writeframes(pcm16)
        buf_in.seek(0)
        out = self.rvc.infer_file(buf_in)
        if isinstance(out, (bytes, bytearray)):
            raw = bytes(out)
        else:
            raw = out.read()
        # 若回傳的是 WAV，剝掉檔頭取 PCM（假設 16kHz 單聲道 16-bit）
        if raw[:4] == b"RIFF":
            with wave.open(io.BytesIO(raw), "rb") as wf:
                raw = wf.readframes(wf.getnframes())
        return raw


async def handle(websocket, backend):
    pitch = 0
    await websocket.send(json.dumps({"type": "ready", "backend": backend.name}))
    async for message in websocket:
        if isinstance(message, str):
            try:
                cfg = json.loads(message)
                if cfg.get("type") == "config":
                    pitch = int(cfg.get("pitch", 0))
            except (ValueError, TypeError):
                pass
            continue
        try:
            converted = await asyncio.to_thread(backend.convert, message, pitch)
        except Exception as exc:  # 回報錯誤但不斷線
            await websocket.send(json.dumps(
                {"type": "error", "message": f"轉換失敗：{exc}"}))
            converted = message
        await websocket.send(converted)


async def main():
    parser = argparse.ArgumentParser(description="Solov 即時 AI 變聲本機伺服器")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--model", help="RVC 模型 .pth 路徑（不給則 passthrough 測試模式）")
    parser.add_argument("--index", help="RVC 索引 .index 路徑（可選）")
    parser.add_argument("--device", default="cuda:0", help="推論裝置，預設 cuda:0，無 GPU 用 cpu")
    args = parser.parse_args()

    backend = RvcBackend(args.model, args.index, args.device) if args.model else PassthroughBackend()
    print(f"Solov 即時 AI 變聲伺服器啟動：ws://{args.host}:{args.port}（後端：{backend.name}）")
    print("回到網站 AI 聲音克隆分頁，按「開始即時 AI 變聲」。Ctrl+C 結束。")
    async with websockets.serve(lambda ws: handle(ws, backend), args.host, args.port,
                                max_size=2 ** 22):
        await asyncio.Future()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n已停止。")

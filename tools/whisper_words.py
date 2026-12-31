"""Whisper local (mlx_whisper) → lời + giờ TỪNG CHỮ. Hàm dùng chung (07/12/2026).

Trước đây mỗi luồng tự gọi mlx_whisper một kiểu (karaoke Trung lyricclip.hear, karaoke Việt lyricclip_vi.hear,
podcast_voice chấm giọng). Việc mới gọi hàm này; các luồng cũ chuyển sang dần.

verbatim=True: ép Whisper chép ĐÚNG TỪNG TIẾNG, giữ "ừm / à / ờ". Mặc định Whisper tự làm sạch, xoá hết từ đệm
(đã thử 07/12 trên bản ghi "Từ bỏ giấc mơ": chép thường 0 từ đệm, chép verbatim 9 từ đệm / 2 phút).

    words(path, lang="vi", verbatim=False) -> {"text", "segments": [{start,end,text}], "words": [{w, s, e, p}]}
"""
from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from pathlib import Path

MODEL = "mlx-community/whisper-large-v3-turbo"
# Câu mồi kiểu nói có từ đệm: Whisper bắt chước văn phong của câu mồi nên giữ lại ừm/à/ờ.
VERBATIM = {
    "vi": "Ừm, à, ờ, thì, kiểu như là, ừm, nói chung là, à, cái, này nọ, ờ, rồi thì, ừm.",
    "en": "Um, uh, so, like, you know, um, I mean, uh, basically, um.",
    "zh": "嗯，那个，就是，呃，然后，嗯。",
}


def exe() -> str:
    e = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    if not Path(e).exists():
        raise RuntimeError("Chưa có mlx_whisper trên máy")
    return e


def words(path: str | Path, lang: str = "vi", verbatim: bool = False, prompt: str = "", timeout: int = 3600) -> dict:
    with tempfile.TemporaryDirectory() as td:
        wav = Path(td) / "a.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(path), "-vn", "-ac", "1", "-ar", "16000", str(wav)], check=True, timeout=900)
        cmd = [exe(), str(wav), "--model", MODEL, "--language", lang, "--word-timestamps", "True",
               "--output-format", "json", "--output-dir", td, "--output-name", "w", "--condition-on-previous-text", "False"]
        p = prompt or (VERBATIM.get(lang, "") if verbatim else "")
        if p:
            cmd += ["--initial-prompt", p]
        subprocess.run(cmd, check=True, capture_output=True, timeout=timeout)
        d = json.loads((Path(td) / "w.json").read_text())
    segs, W = [], []
    for s in d.get("segments", []):
        segs.append({"start": round(s["start"], 3), "end": round(s["end"], 3), "text": s.get("text", "").strip()})
        for w in s.get("words", []):
            W.append({"w": w["word"].strip(), "s": round(w["start"], 3), "e": round(w["end"], 3), "p": round(w.get("probability", 1), 3)})
    return {"text": " ".join(x["text"] for x in segs).strip(), "segments": segs, "words": W}

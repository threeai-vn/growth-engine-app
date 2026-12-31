"""Đọc giọng cho 1 tập podcast (tools/podcast.py gọi bằng .venv-tts). Chỉ đọc lại những câu đổi chữ / đổi giọng.

    .venv-tts/bin/python tools/podcast_voice.py <thư mục tập>

Đầu vào: <tập>/todo.json = {"speaker", "instruct", "lines": [{"id", "han", "sig"}]} (chỉ các câu cần đọc).
Đầu ra mỗi câu: lines/<id>.wav (24 kHz mono) + lines/<id>.json {sig, len, heard, zh} — Whisper nghe lại để chấm.
In "PROGRESS i/n" để trang Podcast hiện tiến độ.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import voice_tts as VT  # noqa: E402


def main(d: Path) -> None:
    todo = json.loads((d / "todo.json").read_text())
    L = todo["lines"]
    out = d / "lines"
    out.mkdir(exist_ok=True)
    if not L:
        print("DONE 0", flush=True)
        return
    from mlx_audio.tts.utils import load_model
    m = load_model(VT.MODEL)
    kw = {"instruct": todo["instruct"]} if todo.get("instruct") else {}
    for i, ln in enumerate(L, 1):
        a = np.concatenate([np.array(r.audio) for r in m.generate(text=ln["han"], voice=todo.get("speaker") or "serena", lang_code="auto", **kw)])
        a = VT.trim(a, m.sample_rate)
        VT.wav_write(out / f"{ln['id']}.wav", a, m.sample_rate)
        (out / f"{ln['id']}.json").write_text(json.dumps({"sig": ln["sig"], "len": round(len(a) / m.sample_rate, 3), "sr": m.sample_rate}))
        print(f"PROGRESS {i}/{len(L)} đọc câu", flush=True)
    # Whisper nghe lại một lượt cho mọi câu vừa đọc
    print(f"PROGRESS {len(L)}/{len(L)} Whisper nghe lại", flush=True)
    wavs = [str(out / f"{ln['id']}.wav") for ln in L]
    # mlx_whisper CLI nhiều file ghi đè cùng một tên → gọi thẳng thư viện trong môi trường của nó, nạp model 1 lần
    py = Path.home() / ".local/share/uv/tools/mlx-whisper/bin/python"
    code = ("import mlx_whisper,sys,json\nfor f in sys.argv[1:]:\n r=mlx_whisper.transcribe(f,path_or_hf_repo='mlx-community/whisper-large-v3-turbo',language='zh')\n"
            " open(f[:-4]+'.txt','w').write(r['text'].strip())")
    subprocess.run([str(py), "-c", code, *wavs], capture_output=True, text=True, timeout=1800)
    for ln in L:
        meta = json.loads((out / f"{ln['id']}.json").read_text())
        try:
            heard = (out / f"{ln['id']}.txt").read_text().strip()
            c = VT.compare(ln["han"], _cn_digits(heard))   # Whisper hay viết số Ả Rập (12月8号) cho câu chào theo ngày
            meta.update(heard=heard, zh=c["zh"])
        except Exception:
            meta.update(heard="", zh=None)
        (out / f"{ln['id']}.json").write_text(json.dumps(meta, ensure_ascii=False))
    print(f"DONE {len(L)}", flush=True)


def _cn_digits(s: str) -> str:
    import re
    N = "零一二三四五六七八九"
    def cn(m):
        n = int(m.group(0))
        if n < 10:
            return N[n]
        if n < 100:
            a, b = divmod(n, 10)
            return ("" if a == 1 else N[a]) + "十" + (N[b] if b else "")
        return "".join(N[int(c)] for c in m.group(0))
    return re.sub(r"\d+", cn, s)


if __name__ == "__main__":
    main(Path(sys.argv[1]))

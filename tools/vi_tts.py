"""OmniVoice (k2-fsa, Apache 2.0) đọc local, có tiếng Việt. Chạy bằng .venv-vi. Được voice_tts.py gọi, không chạy tay.

    .venv-vi/bin/python tools/vi_tts.py jobs.json --voice tin --lang vi

jobs.json: [{"text": "...", "out": "/đường/dẫn.wav", "lang": "vi"}] (lang từng câu, bỏ trống thì theo --lang). --voice: mã thư mục trong voices/ (clone theo ref.wav + ref.txt),
hoặc mô tả giọng bằng từ khoá của OmniVoice: male|female, child|teenager|young adult|middle-aged|elderly,
very low pitch|low pitch|moderate pitch|high pitch|very high pitch (cách nhau dấu phẩy).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


CACHE = Path.home() / "Library" / "Caches" / "growth-engine" / "voice-prompts"


def cached_prompt(m, wav: str, text: str):
    """Mẫu giọng đã phân tích, lưu lại giữa các lần chạy: bước phân tích đẩy RAM lên 7,4 GB (24/11/2026), máy 16 GB chỉ nên chịu 1 lần.
    Đổi file tiếng, lời mẫu hay bản OmniVoice thì tự phân tích lại."""
    import dataclasses
    import hashlib
    from importlib.metadata import version
    import torch
    from omnivoice.models.omnivoice import VoiceClonePrompt
    h = hashlib.sha1(Path(wav).read_bytes())
    h.update(f"|{text}|{version('omnivoice')}".encode())
    f = CACHE / f"{h.hexdigest()[:20]}.pt"
    names = [x.name for x in dataclasses.fields(VoiceClonePrompt)]
    try:
        d = torch.load(f, map_location="cpu", weights_only=True)
        if set(d) == set(names):
            return VoiceClonePrompt(**d)
    except Exception:  # chưa có hoặc file hỏng: phân tích lại
        pass
    p = m.create_voice_clone_prompt(ref_audio=wav, ref_text=text)
    try:
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = f.with_suffix(f".{os.getpid()}.tmp")
        torch.save({k: (v.detach().cpu() if hasattr(v := getattr(p, k), "detach") else v) for k in names}, tmp)
        tmp.replace(f)
    except Exception as e:  # không lưu được thì vẫn đọc bình thường
        print("không lưu được mẫu giọng:", str(e)[:120], flush=True)
    return p


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("jobs"); ap.add_argument("--voice", default="female, young adult"); ap.add_argument("--lang", default="vi")
    a = ap.parse_args()
    jobs = json.loads(Path(a.jobs).read_text())
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    import numpy as np
    import soundfile as sf
    import torch
    from omnivoice import OmniVoice
    m = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="mps" if torch.backends.mps.is_available() else "cpu", dtype=torch.float16)
    # 09/12/2026 cụt cuối câu: OmniVoice dừng sinh ~150 ms sau âm cuối + nhỏ dần 8 ms → tiếng nền mẫu DJI tắt phựt.
    # RR_OV_TAIL (giây, mặc định 0): sinh dài thêm — KHÔNG thêm lặng mà máy đọc chậm cả câu; RR_OV_FADEOUT (giây, mặc định 0.15): đuôi nhỏ dần.
    TAIL = float(os.environ.get("RR_OV_TAIL", "0"))   # 0.3 làm máy kéo giãn cả câu (nghe lạ, 09/12) → tắt; chỉ giữ đuôi nhỏ dần
    FADEOUT = float(os.environ.get("RR_OV_FADEOUT", "0.15"))
    if TAIL > 0:
        _est = m._estimate_target_tokens
        _fr = m.audio_tokenizer.config.frame_rate
        m._estimate_target_tokens = lambda *x, **y: _est(*x, **y) + int(round(TAIL * _fr))
    ref = ROOT / "voices" / a.voice
    kw = {"language": None if a.lang in ("", "auto") else a.lang}
    samples, prompts, default = [], {}, None
    if (ref / "ref.wav").exists() or (ref / "thu-am").exists():
        sys.path.insert(0, str(ROOT / "tools"))
        import voice_samples as VS
        samples = VS.prepare(a.voice, log=lambda s: print(s, flush=True))  # nạp file mới anh thả vào voices/<mã>/thu-am/

        def prompt_of(wav: str, text: str):
            if wav not in prompts:
                prompts[wav] = cached_prompt(m, wav, text)
            return prompts[wav]
        if (ref / "ref.wav").exists():
            default = (str(ref / "ref.wav"), (ref / "ref.txt").read_text().strip())
    if not samples and not default:
        kw["instruct"] = a.voice
    # voices/cach-doc.txt (+ voices/<giọng>/cach-doc.txt): viết lại chữ tiếng Anh / viết tắt để máy đọc đúng. Chỉ đổi lời đưa cho máy đọc.
    import re
    rules = []
    for f in (ROOT / "voices" / "cach-doc.txt", ref / "cach-doc.txt"):
        if f.exists():
            for ln in f.read_text().splitlines():
                if "=" in ln and not ln.lstrip().startswith("#"):
                    k, v = (x.strip() for x in ln.split("=", 1))
                    if k and v:
                        rules.append((re.compile(r"(?<![\w])" + re.escape(k) + r"(?![\w])", re.I), v))

    def say(t: str) -> str:
        for rx, v in rules:
            t = rx.sub(v, t)
        return t
    sp = ref / "toc-do.txt"  # voices/<giọng>/toc-do.txt: tốc độ đọc (1 = như mẫu, 0.9 = chậm hơn 10%)
    try:
        spd = float(sp.read_text().split()[0]) if sp.exists() else 1.0
    except (ValueError, IndexError):
        spd = 1.0
    if abs(spd - 1.0) > 0.005:
        kw["speed"] = max(0.7, min(1.3, spd))
    used: dict[str, int] = {}
    import nhe
    t0 = time.time()
    for n, j in enumerate(jobs, 1):
        t_c = time.time()
        k2 = dict(kw)
        if j.get("lang"):
            k2["language"] = None if j["lang"] == "auto" else j["lang"]
        if samples or default:
            sm = VS.pick(j["text"], samples) if samples else None  # câu không trùng chữ: dùng mẫu chính 00 (KHÔNG trộn với ref.wav: 2 bản thu khác micro nghe như 2 giọng)  # mẫu thu có nhiều chữ trùng với câu này nhất; không có thì mẫu chính
            wav, text, sid = (sm["wav"], sm["text"], sm["id"]) if sm else (default[0], default[1], "ref") if default else (None, None, None)
            if wav is None:
                k2["instruct"] = "male, young adult"
            else:
                k2["voice_clone_prompt"] = prompt_of(wav, text); used[sid] = used.get(sid, 0) + 1
        # fade 8 ms: mặc định của OmniVoice là 100 ms, làm mờ mất phụ âm đầu câu (24/11/2026)
        # RR_OV_EXTRA='{"postprocess_output": false}' : thử tham số OmniVoice không cần sửa code
        au = m.generate(text=say(j["text"]), **{"fade_duration": 0.008, **k2, **json.loads(os.environ.get("RR_OV_EXTRA") or "{}")})
        au = au[0] if isinstance(au, (list, tuple)) else au
        au = au.detach().float().cpu().numpy() if hasattr(au, "detach") else np.asarray(au)
        au = au.squeeze().astype(np.float32)
        if FADEOUT > 0 and au.size:   # bỏ phần đệm 0 ở cuối (OmniVoice pad 0.1 s), cho đuôi nhỏ dần rồi đệm lại
            nz = np.flatnonzero(np.abs(au) > 1e-6)
            end = int(nz[-1]) + 1 if nz.size else au.size
            n = min(int(FADEOUT * 24000), end)
            au[end - n:end] *= np.linspace(1.0, 0.0, n, dtype=np.float32) ** 1.5
        sf.write(j["out"], au, 24000)
        nhe.nhuong(time.time() - t_c)   # anh đang dùng máy thì nghỉ xen kẽ
        print(f"PROGRESS {n}/{len(jobs)} câu · {time.time() - t0:.0f}s (OmniVoice)", flush=True)
    if used:
        print("MẪU DÙNG " + ", ".join(f"{k}×{v}" for k, v in used.items()), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # dòng cuối là lời báo lỗi cho giao diện
        sys.exit(f"OmniVoice lỗi: {type(e).__name__}: {str(e)[:300]}")

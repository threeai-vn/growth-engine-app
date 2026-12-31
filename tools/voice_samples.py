"""Mẫu giọng thu âm cho máy đọc clone (OmniVoice). Chỉ dùng thư viện chuẩn + ffmpeg (+ mlx_whisper khi file chưa có lời).

Thư mục 1 giọng:  voices/<mã>/
    ref.wav + ref.txt      mẫu gốc (dùng khi chưa có mẫu nào khác)
    cau-nen-thu.md     các câu nên thu (mỗi câu 1 file, đặt tên theo số: 00.m4a, 01.m4a…)
    thu-am/                ANH THẢ FILE THU VÀO ĐÂY (m4a, wav, mp3, mp4, mov; tên tuỳ ý)
    mau/                   máy tự tạo: <tên>.wav (24 kHz, 1 kênh, cắt lặng, cân âm lượng) + <tên>.txt (lời trong file)

    .venv/bin/python tools/voice_samples.py tin        # xử lý file mới trong thu-am/, in danh sách mẫu

Lời của mỗi file lấy theo thứ tự: <tên>.txt đặt cạnh file thu → câu cùng số trong cau-nen-thu.md → Whisper chép (ghi chú "cần soát").
Khi đọc, mỗi câu được ghép với mẫu có nhiều chữ trùng nhất (pick); không mẫu nào trùng thì dùng mẫu chính (00… hoặc ref.wav).
Đây là clone theo mẫu (zero-shot), không huấn luyện lại mô hình.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXT = {".wav", ".m4a", ".mp3", ".mp4", ".mov", ".aac", ".flac", ".ogg", ".caf"}
STOP = set("là và của có cho các một những thì mà ở đã đang sẽ được với này đó khi để rồi cũng không như ra vào lại nên hay hoặc bạn mình tụi nó thế nào gì đi lên xuống nhé nha ạ à ơi the a an of to is and in it".split())
WHISPER = Path.home() / ".local/bin/mlx_whisper"


def script_lines(vdir: Path) -> dict[str, str]:
    f = vdir / "cau-nen-thu.md"
    out = {}
    if f.exists():
        for m in re.finditer(r"^\s*(\d{2})\s*[·\.\)]\s*(.+)$", f.read_text(), re.M):
            out[m.group(1)] = m.group(2).strip()
    return out


def _dur(f: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def prepare(voice: str, log=print) -> list[dict]:
    """Xử lý file mới trong thu-am/ → mau/. Trả danh sách mẫu dùng được [{id, wav, text, dur, main, note}]."""
    vdir = ROOT / "voices" / voice
    inbox, out = vdir / "thu-am", vdir / "mau"
    if not vdir.exists():
        return []
    inbox.mkdir(exist_ok=True); out.mkdir(exist_ok=True)
    sc = script_lines(vdir)
    for f in sorted(inbox.iterdir()):
        if f.suffix.lower() not in EXT or f.name.startswith("."):
            continue
        stem = re.sub(r"[^\w\-]+", "_", unicodedata.normalize("NFC", f.stem)).strip("_") or "mau"
        wav, txt = out / f"{stem}.wav", out / f"{stem}.txt"
        if wav.exists() and wav.stat().st_mtime >= f.stat().st_mtime and txt.exists():
            continue
        # 1 kênh 24 kHz, cắt lặng 2 đầu, cân âm lượng về -19 LUFS (không nén động, giữ chất giọng)
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-vn", "-ac", "1", "-ar", "24000", "-af",
                            "highpass=f=60,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,"
                            "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12,areverse,loudnorm=I=-19:TP=-2:LRA=11",
                            "-ar", "24000", str(wav)], capture_output=True, text=True)
        if r.returncode or not wav.exists():
            log(f"MẪU LỖI {f.name}: {r.stderr.strip()[-160:]}")
            continue
        side = f.with_suffix(".txt")
        num = re.match(r"(\d{2})(?!\d)", f.stem)
        if side.exists() and side.read_text().strip():
            txt.write_text(side.read_text().strip())
        elif num and num.group(1) in sc:
            txt.write_text(sc[num.group(1)])
        elif WHISPER.exists():
            subprocess.run([str(WHISPER), str(wav), "--model", "mlx-community/whisper-large-v3-turbo", "--language", "vi",
                            "--output-format", "txt", "--output-dir", str(out), "--output-name", stem + "_whisper"], capture_output=True, text=True)
            w = out / f"{stem}_whisper.txt"
            txt.write_text(" ".join(w.read_text().split()) if w.exists() else "")
            w.unlink(missing_ok=True)
            (out / f"{stem}.can-soat").write_text("Lời do máy chép, anh mở file .txt cùng tên sửa cho đúng từng chữ rồi xoá file này.")
        log(f"MẪU MỚI {wav.name} · {_dur(wav):.1f}s · {txt.read_text()[:60] if txt.exists() else '(chưa có lời)'}")
    res = []
    for wav in sorted(out.glob("*.wav")):
        txt = wav.with_suffix(".txt")
        text = txt.read_text().strip() if txt.exists() else ""
        d = _dur(wav)
        note = "" if text else "thiếu lời"
        if d < 3:
            note = "quá ngắn (< 3 giây)"
        elif d > 25:
            note = "quá dài (> 25 giây): cắt bớt hoặc thu lại"
        res.append({"id": wav.stem, "wav": str(wav), "text": text, "dur": round(d, 1), "main": wav.stem.startswith("00"), "note": note,
                    "check": wav.with_suffix(".can-soat").exists()})
    return res


def _words(s: str) -> list[str]:
    return [w for w in re.findall(r"[\w]+", unicodedata.normalize("NFC", s.lower())) if w]


def pick(text: str, samples: list[dict], fallback_main: bool = True) -> dict | None:
    """Mẫu hợp nhất cho 1 câu: nhiều chữ hiếm trùng nhất (cụm 2 chữ trùng được cộng thêm). Không đủ trùng → mẫu chính."""
    ok = [s for s in samples if not s["note"]]
    if not ok:
        return None
    main = next((s for s in ok if s["main"]), None)
    tw = _words(text); tset = {w for w in tw if w not in STOP}; tbi = set(zip(tw, tw[1:]))
    best, bs = None, 0.0
    for s in ok:
        sw = _words(s["text"])
        sc = len(tset & {w for w in sw if w not in STOP}) + 1.5 * len(tbi & set(zip(sw, sw[1:])))
        if sc > bs:
            best, bs = s, sc
    return best if best is not None and bs >= 3 else ((main or None) if fallback_main else None)


if __name__ == "__main__":
    v = sys.argv[1] if len(sys.argv) > 1 else sys.exit("Thiếu mã giọng: thư mục trong voices/")
    ss = prepare(v)
    print(json.dumps([{k: s[k] for k in ("id", "dur", "main", "note", "check", "text")} for s in ss], ensure_ascii=False, indent=1))
    print(f"{len([s for s in ss if not s['note']])} mẫu dùng được trong voices/{v}/mau/")

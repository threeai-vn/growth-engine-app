"""Đài nhạc cho cảnh Chờ / Nghỉ / Kết của Bàn live (20/12/2026).

Gộp mọi bài trong "Nền live/Nhạc" của thư mục thành phẩm thành 1 file dài cho OBS phát vòng: đổi cảnh nhạc không đứt, đóng trang nhạc vẫn chạy.
Kèm dai.json: tên bài, mốc, và mức 16 dải tần (12 lần / giây) để sóng trên thẻ nhảy đúng theo bài.
Thêm / bớt bài: thả file vào thư mục Nhạc, lần mở bàn sau tự gộp lại. Tên file "1 · Piano sáng.m4a" hiện lên hình là "Piano sáng".
Chạy tay: .venv/bin/python tools/live_nhac.py
"""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
NEN = PRJ.XUAT / "Nền live"
D = ROOT / "data/live/dai"
SR, FPS, DAI = 48000, 12, 16


def bai() -> list[Path]:
    for d in (NEN / "Nhạc", ROOT / "resources/live/nhac"):   # máy mới chưa có thư mục riêng: dùng nhạc đi kèm mẫu buổi live
        try:
            if l := sorted(f for f in d.iterdir() if f.suffix.lower() in (".m4a", ".mp3", ".wav", ".aac", ".flac") and not f.name.startswith(".")):
                return l
        except OSError:
            pass
    return []


def ma(l: list[Path]) -> str:
    return hashlib.sha1("|".join(f"{f.name}{f.stat().st_size}{int(f.stat().st_mtime)}" for f in l).encode()).hexdigest()[:10]


def doc() -> dict | None:
    """Đài đang có sẵn, hoặc None."""
    try:
        x = json.loads((D / "dai.json").read_text())
        return x if Path(x["file"]).exists() else None
    except (OSError, ValueError, KeyError):
        return None


def can() -> bool:
    l = bai(); x = doc()
    return bool(l) and (not x or x["v"] != ma(l))


def dung() -> dict:
    import numpy as np
    l = bai(); v = ma(l); D.mkdir(parents=True, exist_ok=True)
    out, tracks, t, hong = [], [], 0.0, []
    for f in l:
        r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-vn", "-af", "loudnorm=I=-18:TP=-2", "-ar", str(SR), "-ac", "2", "-f", "f32le", "-"], capture_output=True)
        a = np.frombuffer(r.stdout, np.float32).reshape(-1, 2).copy()
        if r.returncode or len(a) < SR * 5:   # 1 file hỏng không được làm mất cả đài
            hong.append(f.name); continue
        n = int(SR * 1.2); e = np.linspace(0, 1, n, dtype=np.float32)[:, None]
        a[:n] *= e; a[-n:] *= e[::-1]
        out.append(a); d = len(a) / SR
        tracks.append({"t": re.sub(r"^\s*\d+\s*[·.\-_]\s*", "", f.stem)[:60], "a": round(t, 3), "b": round(t + d, 3)}); t += d
    if not out:
        raise SystemExit("Không đọc được bài nào")
    a = np.concatenate(out); m = a.mean(1); N, hop = 4096, SR // FPS
    f = np.fft.rfftfreq(N, 1 / SR); canh = np.geomspace(50, 9000, DAI + 1); w = np.hanning(N)
    p = np.zeros((len(m) // hop, DAI))
    for i in range(len(p)):
        x = m[i * hop:i * hop + N]
        s = np.abs(np.fft.rfft(np.pad(x, (0, N - len(x))) * w))
        p[i] = [s[(f >= lo) & (f < hi)].max(initial=0) for lo, hi in zip(canh, canh[1:])]
    db = 20 * np.log10(p + 1e-6); lo, hi = np.percentile(db, 25, axis=0), np.percentile(db, 99, axis=0)   # mỗi dải tự so với chính nó, dải cao không bị lặng
    so = np.clip((db - lo) / np.maximum(hi - lo, 6) * 9, 0, 9).round().astype(int)
    tep = D / f"dai-{v}.m4a"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(tep)], input=a.tobytes(), check=True)
    x = {"v": v, "file": str(tep), "tong": round(t, 3), "fps": FPS, "dai": DAI, "tracks": tracks, "hong": hong}
    (D / f"song-{v}.txt").write_text("".join(map(str, so.ravel())))
    q = D / "dai.tmp"; q.write_text(json.dumps(x, ensure_ascii=False)); q.replace(D / "dai.json")
    for c in [*D.glob("dai-*.m4a"), *D.glob("song-*.txt")]:   # bản gộp cũ: OBS đã mở thì vẫn đọc tiếp được, file tự mất khi đóng
        if v not in c.name:
            c.unlink(missing_ok=True)
    return x


if __name__ == "__main__":
    if "--can" in sys.argv and not can():
        sys.exit()
    print(json.dumps(dung(), ensure_ascii=False))

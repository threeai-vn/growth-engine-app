"""Tiếng micro luôn ra đủ 2 tai (24/12/2026). Bộ thu DJI ở chế độ Stereo gửi mỗi máy phát 1 kênh: đeo 1 mic là câm hẳn 1 tai.
Mọi chỗ THU gọi loc() / sua() trước khi lưu; mọi cổng XUẤT (khay chat, soat_cat, kho đăng) gọi kiem().

    .venv/bin/python tools/mic.py kiem <file…>    # đo từng giây, ✗ = có đoạn lệch tai (mã thoát 1)
    .venv/bin/python tools/mic.py sua  <file…>    # bản THU 1 giọng: đưa giọng ra đều 2 tai, giữ nguyên hình
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 8000


def _pcm(f) -> np.ndarray | None:
    """(mẫu, kênh) hoặc None nếu không có tiếng / chỉ 1 kênh."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", str(f)], capture_output=True, text=True, timeout=60).stdout.strip().strip(",")
    if r != "2":
        return None
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-map", "0:a:0", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True, timeout=1800).stdout
    x = np.frombuffer(b[:len(b) // 4 * 4], np.int16).reshape(-1, 2).astype(np.float32) / 32768
    return x if len(x) >= SR // 4 else None


def _db(x: np.ndarray) -> np.ndarray:
    return 20 * np.log10(np.sqrt((x ** 2).mean(0)) + 1e-6)


def loc(f, kenh: int = 2) -> str:
    """Bộ lọc -af cho bản thu giọng. "" = đã đều, khỏi đụng.
    Một kênh câm → lấy kênh có tiếng. Hai kênh khác nhau (2 người 2 mic) → trộn cả hai, không bỏ ai."""
    x = _pcm(f)
    if x is None:
        return ""
    a, b = _db(x)
    if max(a, b) < -70:
        return ""
    if abs(a - b) > 30:
        c = "c0" if a > b else "c1"
    else:
        lech = 20 * np.log10(np.sqrt(((x[:, 0] - x[:, 1]) ** 2).mean()) + 1e-6)
        if lech < max(a, b) - 15:   # hai tai gần như một
            return ""
        c = "0.5*c0+0.5*c1" if np.corrcoef(x[:, 0], x[:, 1])[0, 1] > .5 else "c0+c1"
    p = f"pan=mono|c0={c}" if kenh == 1 else f"pan=stereo|c0={c}|c1={c}"
    return p + (",alimiter=limit=0.95:level=false" if c == "c0+c1" else "")


def af(f, kenh: int = 2) -> list[str]:
    """Đoạn tham số chèn thẳng vào lệnh ffmpeg. Đo hỏng thì vẫn giữ bản thu (cổng xuất sẽ bắt sau), không làm mất video anh vừa quay."""
    try:
        s = loc(f, kenh)
    except Exception as e:  # noqa: BLE001
        print(f"mic: chưa đo được 2 tai của {f}: {e}", file=sys.stderr); s = ""
    return ["-af", s] if s else []


def sua(f) -> bool:
    """Sửa tại chỗ (giữ hình, chỉ nén lại tiếng). True = có sửa."""
    f = Path(f); s = loc(f)
    if not s:
        return False
    t = f.with_name(f".mic-{f.stem}{f.suffix}")
    ma = {".webm": ["libopus", "-b:a", "160k"], ".ogg": ["libopus", "-b:a", "160k"], ".wav": ["pcm_s16le"], ".mp3": ["libmp3lame", "-b:a", "192k"]}.get(f.suffix.lower(), ["aac", "-b:a", "192k"])
    try:
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-map", "0:v?", "-map", "0:a:0", "-c:v", "copy", "-af", s, "-c:a", *ma, *(["-movflags", "+faststart"] if f.suffix.lower() in (".mp4", ".mov", ".m4a") else []), str(t)], capture_output=True, text=True, timeout=3600)
        if r.returncode or not t.is_file() or t.stat().st_size < 500:
            raise RuntimeError("Chưa chia đều được 2 tai: " + r.stderr.strip()[-200:])
        t.replace(f)
    finally:
        t.unlink(missing_ok=True)
    return True


def kiem(f, nguong: float = 12.0) -> list[tuple[int, int, str]]:
    """Các đoạn ≥ 2 giây có tiếng mà 1 tai nhỏ hơn hẳn: [(từ giây, tới giây, "trái"|"phải" = tai có tiếng)]. Đo TỪNG GIÂY:
    video trộn giọng 1 tai với nhạc / clip 2 tai thì đo gộp cả bài không thấy."""
    x = _pcm(f)
    if x is None:
        return []
    out: list[list] = []
    for i in range(len(x) // SR):
        a, b = _db(x[i * SR:(i + 1) * SR])
        if max(a, b) < -45 or abs(a - b) < nguong:
            continue
        t = "trái" if a > b else "phải"
        if out and out[-1][2] == t and i - out[-1][1] <= 2:
            out[-1][1] = i + 1
        else:
            out.append([i, i + 1, t])
    return [(a, b, t) for a, b, t in out if b - a >= min(2, max(1, len(x) // SR))]


def loi(f) -> str:
    """1 câu báo lỗi cho cổng xuất, "" = đều."""
    L = kiem(f)
    return "" if not L else "Tiếng chỉ nghe rõ ở 1 tai: " + ", ".join(f"{a // 60}:{a % 60:02d}–{b // 60}:{b % 60:02d} (tai {t})" for a, b, t in L[:6])


if __name__ == "__main__":
    viec, L, hong = sys.argv[1], sys.argv[2:], 0
    for p in L:
        if viec == "sua":
            print("đã chia đều 2 tai" if sua(p) else "đã đều sẵn", "·", p)
        else:
            s = loi(p); hong |= bool(s); print("✗ " + s if s else "✓ 2 tai đều", "·", p)
    sys.exit(hong)

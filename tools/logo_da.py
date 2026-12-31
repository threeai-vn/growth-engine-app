"""Logo của dự án trên thanh bên và Trang chủ (21/12/2026): 1 file chuẩn projects/<mã>/brand/logo.png, vuông 256 px.

    python3 tools/logo_da.py <mã> <ảnh>     # đặt logo (cắt vuông giữa ảnh, thu 256 px; bản cũ chép sang data/tmp)
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import project as PRJ

MAX = 15 * 1024 * 1024


def path(pid: str) -> Path:
    return PRJ.PROJECTS / pid / "brand" / "logo.png"


def url(pid: str) -> str:
    f = path(pid)
    return f"/pjlogo/{pid}.png?v={int(f.stat().st_mtime)}" if f.is_file() else ""


def dat(pid: str, data: bytes) -> str:
    if pid not in PRJ.ids():
        raise ValueError("Không có dự án này")
    if not data or len(data) > MAX:
        raise ValueError("Ảnh trống hoặc nặng quá 15 MB")
    if not (data[:8] == b"\x89PNG\r\n\x1a\n" or data[:3] == b"\xff\xd8\xff" or (data[:4] == b"RIFF" and data[8:12] == b"WEBP")):
        raise ValueError("Chỉ nhận ảnh PNG, JPG hoặc WebP")
    f = path(pid)
    with tempfile.TemporaryDirectory() as d:
        a, b = Path(d) / "vao", Path(d) / "ra.png"
        a.write_bytes(data)
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(a), "-frames:v", "1", "-vf", "crop='min(iw,ih)':'min(iw,ih)',scale=256:256:flags=lanczos", str(b)], capture_output=True, text=True, timeout=30)
        if r.returncode or not b.exists():
            raise ValueError("Không đọc được ảnh này")
        f.parent.mkdir(parents=True, exist_ok=True)
        if f.exists():
            t = PRJ.ROOT / "data" / "tmp"; t.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, t / f"logo-{pid}-{int(time.time())}.png")
        shutil.move(str(b), str(f))
    return url(pid)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    print(dat(sys.argv[1], Path(sys.argv[2]).expanduser().read_bytes()))

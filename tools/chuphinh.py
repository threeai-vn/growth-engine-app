"""Trang Chụp hình /app/snap (19/12/2026), web/src/pages/snap.jsx. Ảnh nằm thẳng ở "Ảnh chụp" trong thư mục thành phẩm (project.XUAT), không có sổ riêng:
anh đổi tên, dời hay xoá trong Finder thì trang tự theo."""
from __future__ import annotations

import shutil
import subprocess
import time
from pathlib import Path

import project as PRJ

D = PRJ.XUAT / "Ảnh chụp"
MAX = 40 * 1024 ** 2


def file_of(name: str) -> Path:
    f = D / (name or "")
    if not name or name.startswith(".") or "/" in name or "\0" in name or f.suffix.lower() != ".jpg" or f.is_symlink() or not f.is_file():
        raise ValueError("Không thấy ảnh này")
    return f


def _row(f: Path) -> dict:
    s = f.stat()
    return {"name": f.name, "t": s.st_mtime, "size": s.st_size}


def listing(n: int = 60) -> list[dict]:
    if not D.is_dir():
        return []
    return sorted((_row(f) for f in D.iterdir() if f.suffix.lower() == ".jpg" and not f.name.startswith(".") and f.is_file() and not f.is_symlink()), key=lambda x: -x["t"])[:n]


def save(n: int, rf) -> dict:
    if not 0 < n <= MAX:
        raise ValueError("Ảnh trống hoặc lớn quá 40 MB")
    b = rf.read(n)
    if len(b) != n or b[:3] != b"\xff\xd8\xff":
        raise ValueError("Dữ liệu ảnh bị hỏng, bạn chụp lại")
    D.mkdir(parents=True, exist_ok=True)
    ten, k = time.strftime("Ảnh %Y-%m-%d %H.%M.%S"), 1
    while True:
        f = D / (ten + (f" ({k})" if k > 1 else "") + ".jpg")
        try:
            with open(f, "xb") as fh:   # x: không bao giờ ghi đè ảnh đã có
                fh.write(b)
            return _row(f)
        except FileExistsError:
            k += 1


def delete(name: str) -> dict:
    f = file_of(name)
    shutil.move(str(f), str(Path.home() / ".Trash" / f"{f.stem} {time.strftime('%H%M%S')}{f.suffix}"))   # vào Thùng rác, lấy lại được
    return {"ok": True}


def reveal(name: str) -> dict:
    subprocess.run(["open", "-R", str(file_of(name))], check=False)
    return {"ok": True}

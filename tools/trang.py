"""Trang Facebook của từng dự án, đọc từ projects/<mã>/project.json → publish.fb_page_id (người dùng chọn ở trang Kết nối).

TRANG là bảng {mã dự án: (tên Trang, mã Trang)}. Mã Trang trong khay bài chính là mã dự án, nên nối thêm Trang mới không phải sửa mã.
Bảng tự đọc lại khi project.json đổi, vì máy chủ chạy lâu ngày.
"""
from __future__ import annotations

import json
from collections.abc import Iterator, Mapping

import project as PRJ


class _Trang(Mapping):
    def __init__(self) -> None:
        self._dau: tuple = ()
        self._bang: dict[str, tuple[str, str]] = {}

    def _doc(self) -> dict[str, tuple[str, str]]:
        files = sorted(PRJ.PROJECTS.glob("*/project.json"))
        dau = tuple((str(f), f.stat().st_mtime_ns) for f in files)
        if dau != self._dau:
            bang = {}
            for f in files:
                c = json.loads(f.read_text())
                p = c.get("publish") or {}
                if p.get("fb_page_id"):
                    bang[f.parent.name] = (p.get("fb_page_name") or c.get("name") or f.parent.name, str(p["fb_page_id"]))
            self._dau, self._bang = dau, bang
        return self._bang

    def __getitem__(self, k: str) -> tuple[str, str]:
        return self._doc()[k]

    def __iter__(self) -> Iterator[str]:
        return iter(self._doc())

    def __len__(self) -> int:
        return len(self._doc())


TRANG = _Trang()

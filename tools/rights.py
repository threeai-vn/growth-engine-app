"""Sổ bản quyền bài hát.

Anh đăng clip karaoke lên Facebook / YouTube / TikTok, hãng nhạc (UMG, Sony…) claim thì anh đánh dấu ở đây,
theo từng MV (id YouTube) và từng nền tảng. Bàn cắt + lưới MV hiện nhãn, xuất clip từ bài đã bị chặn thì hỏi lại.
Dữ liệu: data/rights/<pid>.json = {yt: {title, marks: {platform: {status, owner, places, note, at}}}}
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "rights"
_LOCK = threading.Lock()

# nặng dần: bài có nhiều nền tảng thì nhãn chung lấy mức nặng nhất
STATUS = ["ok", "claim", "mute", "block", "down"]
PLATFORMS = ["facebook", "youtube", "tiktok", "instagram"]


def _f(pid: str) -> Path:
    return DATA / f"{re.sub(r'[^\w-]', '', pid)}.json"


def all_of(pid: str) -> dict:
    try:
        return json.loads(_f(pid).read_text())
    except Exception:
        return {}


def worst(entry: dict) -> str:
    ss = [m.get("status") for m in (entry.get("marks") or {}).values() if m.get("status") in STATUS]
    return max(ss, key=STATUS.index) if ss else ""


def put(pid: str, yt: str, platform: str, mark: dict | None, title: str = "") -> dict:
    """mark = None → xoá dấu của nền tảng đó. Trả lại cả sổ."""
    yt = re.sub(r"[^\w-]", "", yt)[:11]
    if not yt or platform not in PLATFORMS:
        raise ValueError("Thiếu MV hoặc nền tảng không hợp lệ")
    with _LOCK:
        d = all_of(pid)
        e = d.get(yt) or {"marks": {}}
        if title:
            e["title"] = title[:200]
        if mark is None:
            e["marks"].pop(platform, None)
        else:
            st = mark.get("status")
            if st not in STATUS:
                raise ValueError("Trạng thái không hợp lệ")
            e["marks"][platform] = {"status": st,
                                    "owner": str(mark.get("owner") or "").strip()[:80],
                                    "places": str(mark.get("places") or "").strip()[:200],
                                    "note": str(mark.get("note") or "").strip()[:500],
                                    "at": str(mark.get("at") or time.strftime("%Y-%m-%d"))[:10]}
        if e["marks"]:
            d[yt] = e
        else:
            d.pop(yt, None)
        f = _f(pid); f.parent.mkdir(parents=True, exist_ok=True)
        tmp = f.with_name(f"{f.name}.{os.getpid()}.{time.time_ns()}.tmp")
        tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1)); tmp.replace(f)
        return d

"""Ảnh bìa thật của người khác, để đặt bìa của mình vào giữa một feed thật mà thử: video nhiều lượt xem của kênh đối thủ
(competitors.txt) và kết quả tìm kiếm YouTube. Danh sách công khai, không đăng nhập.

    .venv/bin/python tools/thumbs.py rivals <pid>
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

import project as PRJ

OUT = Path(__file__).resolve().parent.parent / "data" / "thumbs"


def rivals(pid: str, per: int = 8, fresh: bool = False) -> list[dict]:
    """Video dài nhiều lượt xem của các kênh YouTube đối thủ (danh sách công khai, không đăng nhập). Lưu 7 ngày."""
    f = OUT / pid / "rivals.json"
    if f.exists() and not fresh and time.time() - f.stat().st_mtime < 7 * 86400:
        return json.loads(f.read_text())
    cf = PRJ.PROJECTS / pid / "competitors.txt"
    if f.exists() and not (cf.exists() and "youtube.com/@" in cf.read_text()):   # 28/11: dự án chưa ghi kênh YouTube đối thủ thì giữ bản đã có (vd chép từ dự án cùng ngách)
        return json.loads(f.read_text())
    import yt_dlp
    out = []
    lines = (PRJ.PROJECTS / pid / "competitors.txt").read_text().split()
    for h in dict.fromkeys(m.group(1) for ln in lines if (m := re.search(r"youtube\.com/@([\w.-]+)", ln))):
        try:
            with yt_dlp.YoutubeDL({"extract_flat": "in_playlist", "quiet": True, "no_warnings": True, "skip_download": True, "playlistend": 60, "ignoreerrors": True}) as y:
                d = y.extract_info(f"https://www.youtube.com/@{h}/videos", download=False) or {}
        except Exception:
            continue
        vs = [e for e in d.get("entries") or [] if e and e.get("id") and e.get("view_count")]
        for e in sorted(vs, key=lambda e: -e["view_count"])[:per]:
            out.append({"id": e["id"], "title": e.get("title") or "", "views": e["view_count"], "dur": int(e.get("duration") or 0), "channel": d.get("channel") or h, "handle": h})
        time.sleep(0.8)
    if out:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(out, ensure_ascii=False))
    return out


def search(pid: str, text: str, n: int = 16, cached: bool = False) -> list[dict]:
    """Kết quả tìm kiếm YouTube thật (công khai, không đăng nhập) để đặt bìa mình vào giữa. Lưu 3 ngày, giữ 40 từ khoá gần nhất."""
    text = " ".join(str(text or "").split())[:100]
    if not text:
        return []
    f = OUT / pid / "_search.json"
    try:
        db = json.loads(f.read_text())
    except Exception:
        db = {}
    k = text.lower(); hit = db.get(k)
    if hit and (cached or time.time() - hit["t"] < 3 * 86400):
        return hit["list"]
    if cached:
        return []
    import yt_dlp
    with yt_dlp.YoutubeDL({"extract_flat": "in_playlist", "quiet": True, "no_warnings": True, "skip_download": True, "ignoreerrors": True, "socket_timeout": 15}) as y:
        d = y.extract_info(f"ytsearch{n + 8}:{text}", download=False) or {}
    out = [{"id": e["id"], "title": e.get("title") or "", "views": e.get("view_count") or 0, "dur": int(e["duration"]), "channel": e.get("channel") or e.get("uploader") or ""}
           for e in d.get("entries") or [] if e and e.get("id") and (e.get("duration") or 0) > 60][:n]   # bỏ Shorts, trực tiếp
    if out:
        db[k] = {"t": int(time.time()), "list": out}
        f.parent.mkdir(parents=True, exist_ok=True)
        tmp = f.with_name(f"_search.{time.time_ns()}.tmp")
        tmp.write_text(json.dumps(dict(sorted(db.items(), key=lambda x: -x[1]["t"])[:40]), ensure_ascii=False)); tmp.replace(f)
    return out


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "rivals":
        sys.exit(__doc__)
    r = rivals(sys.argv[2], fresh=True)
    print(len(r), "video;", sorted({x["channel"] for x in r}))

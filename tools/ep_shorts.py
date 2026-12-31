"""Reel 9:16 của tập Remotion (talking head / bài giảng) render xong → Video ngắn · Chờ đăng (03/12/2026, anh hỏi:
"render xong sao lại đưa vào Kênh đăng, không đưa vào Video ngắn được à?").

Mỗi file "0N Reel N - ….mp4" trong thư mục thành phẩm (vlog.episodes[].final) thành 1 reel key ep_<pid>_<tập>_rN, giống
cách tools/raea_proj.py publish_short làm: data/clone/<key>/<key>_clone.mp4, ảnh bìa, tài khoản "ep:<dự án>" trong db.
Đã duyệt sẵn (anh duyệt trong Remotion Studio trước khi render) → vào thẳng Chờ đăng, hẹn giờ hàng loạt như mọi reel.
Bản dài 16:9 vẫn ở Kênh đăng / Video dài. Render lại thì thay MP4, giữ duyệt.

    python3 tools/ep_shorts.py <pid> <tập> [--cho-duyet]   # --cho-duyet: vào Chờ duyệt thay vì Chờ đăng
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
sys.path.insert(0, str(TOOLS.parent))
sys.path.insert(0, str(TOOLS))


def key_of(pid: str, ep: str, n: str) -> str:
    return f"ep_{pid}_{ep}_r{int(n)}"


def episode(pid: str, ep: str) -> dict:
    import project as PRJ
    return next((e for e in (PRJ.load(pid).get("vlog") or {}).get("episodes") or [] if e.get("id") == ep), {}) or {}


def reels(pid: str, ep: str) -> list[tuple[str, Path]]:
    """[(số "01", file mp4)] các reel 9:16 trong thư mục thành phẩm của tập"""
    p = Path(episode(pid, ep).get("final") or "/khong-co")
    out = []
    for f in sorted(p.glob("*.mp4")) if p.is_dir() else []:
        m = re.match(r"(\d+)\s+Reel\b", f.name)
        if m:
            out.append((m[1], f))
    return out


def keys(pid: str) -> set[str]:
    """các file thành phẩm đã thành reel ở Video ngắn (tools/dist.py ẩn chúng khỏi Kênh đăng để khỏi đăng 2 lần)"""
    import studio
    out = set()
    for d in studio.CLONE.glob(f"ep_{pid}_*"):
        try:
            out.add(json.loads((d / "content.json").read_text())["ep"]["file"])
        except Exception:
            pass
    return out


def publish(pid: str, ep: str, cho_duyet: bool = False) -> list[str]:
    """cho_duyet=True (15/12, anh: "render đưa vào phần chờ duyệt"): reel vào Video ngắn · Chờ duyệt, anh duyệt MP4 rồi mới sang Chờ đăng."""
    import radar
    import studio
    e = episode(pid, ep)
    made, now = [], int(time.time())
    acc = f"ep:{pid}"
    a_ = {"platform": "ep", "handle": pid, "url": "", "followers": 0, "name": "Bản dựng Remotion", "metric_name": "views", "scanned": 0, "updated": now}
    vs = {}
    for n, f in reels(pid, ep):
        k = key_of(pid, ep, n); d = studio.cdir(k)
        (d / "project.txt").write_text(pid)
        title = re.sub(r"^Reel \d+ · ", "", (e.get("titles") or {}).get(n) or f.stem)
        cap = (e.get("captions") or {}).get(n) or {}
        story = {"chu_de": title, "kieu_hook": "talking head", "cau_truc": f"Remotion · {e.get('name') or ep} · Reel {int(n)}", "tu_khoa": [],
                 "tom_tat": cap.get("fb") or "", "mo_ta": title}
        dur = 0.0
        try:
            dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True, timeout=30).stdout.strip() or 0)
        except Exception:
            pass
        (d / "content.json").write_text(json.dumps({"ep": {"pid": pid, "ep": ep, "n": n, "file": str(f)}, "duration": dur, "scenes": [], "texts": [], "speech": [],
                                                    "audio": {"kind": "voice"}, "pace": {}, "rhythm": {}, "story": story}, ensure_ascii=False, indent=1))
        (d / "story.json").write_text(json.dumps(story, ensure_ascii=False, indent=1))
        mp4 = d / f"{k}_clone.mp4"
        fresh = not mp4.exists() or mp4.stat().st_mtime < f.stat().st_mtime
        if fresh:
            shutil.copy2(f, mp4)
            (d / "gate.json").unlink(missing_ok=True)
        cov = next(iter(sorted(f.parent.glob(f"{n} Anh bia*.png"))), None)
        if cov or fresh or not (d / "cover.jpg").exists():   # 16/12: không có file ảnh bìa riêng → lấy khung đầu của reel (bìa nằm sẵn ở khung 0), thẻ không còn đen
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(cov or mp4), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", str(d / "cover.jpg")], capture_output=True, timeout=60)
        if cho_duyet:
            ap = d / "approved.json"   # duyệt cũ có trước file MP4 mới → bỏ, chờ anh duyệt lại bản mới
            if fresh or (ap.exists() and ap.stat().st_mtime < mp4.stat().st_mtime):
                studio.set_approved(k, False)
        elif not (d / "approved.json").exists():   # anh đã duyệt bản dựng trong Studio trước khi render
            studio.set_approved(k, True)
        studio.set_status(k, "done", 1, f"Reel {int(n)} của {e.get('name') or ep} (render Remotion)", file=f"clone/{k}/{mp4.name}")
        vs[k] = {"id": k, "url": "", "caption": title, "ts": now, "views": 0, "likes": None, "comments": None, "shares": None, "duration": dur,
                 "thumb": f"clone/{k}/cover.jpg", "pinned": False, "metric": 0, "outlier": 0, "metric_name": "views", "key": k, "platform": "ep",
                 "account": acc, "handle": "remotion", "top": True, "first_seen": now, "updated": now}
        made.append(k)

    def fn(db):
        db["accounts"].setdefault(acc, a_)
        for k, v in vs.items():
            db["videos"].setdefault(k, v).update(updated=now, caption=v["caption"], thumb=v["thumb"], duration=v["duration"])
    if vs:
        radar.update_db(fn)
    return made


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if x != "--cho-duyet"]
    if len(a) != 2:
        sys.exit(__doc__)
    print(publish(a[0], a[1], cho_duyet="--cho-duyet" in sys.argv))

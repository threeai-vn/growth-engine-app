"""Phiên đăng tay: ~15 phút hẹn giờ sẵn nhiều bài ảnh trong Meta Business Suite (Facebook giữ giờ, máy không cần bật).

Luồng: plan() chọn bài + xếp giờ (né giờ đã có bài trên Trang) → anh làm từng bài, bấm Xong → mark() ghi giờ đã hẹn
→ verify() đọc lịch hẹn thật của Trang qua Composio, khớp theo dòng đầu caption → bài sang "Đã hẹn" / tới giờ thì "Đã đăng".
Ghi vào post.json: manual_at (giờ anh nói đã hẹn), fb_sched_at + fb_post_id (giờ / mã bài Facebook xác nhận).
Cấu hình (projects/<pid>/project.json → publish): post_slots ["07:00","12:00","22:00"], post_n 9.
"""
from __future__ import annotations

import datetime as dt
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import posts  # noqa: E402
import project as PRJ  # noqa: E402
import schedule  # noqa: E402

TZ = schedule.TZ
DEFAULT = {"post_slots": ["07:00", "12:00", "22:00"], "post_n": 9}
LEAD = 30 * 60      # khe đầu tiên cách bây giờ ít nhất 30 phút
NEAR = 45 * 60      # khe cách bài đã có trên Trang dưới 45 phút thì bỏ


def cfg(pid: str) -> dict:
    p = PRJ.load(pid).get("publish") or {}
    return {k: p.get(k) or v for k, v in DEFAULT.items()}


def set_cfg(pid: str, d: dict) -> dict:
    c = PRJ.load(pid)
    pub = dict(c.get("publish") or {})
    if "post_slots" in d:
        s = sorted({x for x in d["post_slots"] if re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(x))})
        pub["post_slots"] = s or DEFAULT["post_slots"]
    if "post_n" in d:
        pub["post_n"] = max(1, min(30, int(d["post_n"])))
    _save_pub(pid, pub)
    return cfg(pid)


def _save_pub(pid: str, pub: dict) -> None:
    import json
    f = PRJ.load(pid)["dir"] / "project.json"
    d = json.loads(f.read_text())
    d["publish"] = pub
    f.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")


def _head(s: str) -> str:
    """Dòng đầu caption, bỏ dấu cách / ký tự lạ để so khớp với bài trên Facebook."""
    first = (s or "").strip().split("\n")[0]
    return re.sub(r"\W+", "", first.lower())[:50]


def _todo(pid: str) -> list[dict]:
    """Bài của mình còn chờ đăng: có ảnh, chưa đăng, chưa hẹn. Bài đã duyệt lên trước, rồi bài cũ trước."""
    import dist
    out = []
    for p in posts.listing(pid)["posts"]:
        if not p.get("image") or p.get("posted") or p.get("status") in ("mẫu", "đang clone", "đang sửa", "lỗi"):
            continue
        if p.get("fb_sched_at") or p.get("manual_at"):
            continue
        if dist.marked(pid, "p:" + p["id"], "fb"):
            continue
        out.append(p)
    out.sort(key=lambda p: (not p.get("approved_at"), p.get("created") or 0))
    return out


def busy(pid: str) -> list[int]:
    ats = [x["at"] for x in schedule.page_busy(pid)]
    for p in posts.listing(pid)["posts"]:
        a = p.get("fb_sched_at") or p.get("manual_at")
        if a and a > time.time():
            ats.append(int(a))
    return sorted(set(ats))


def plan(pid: str, n: int = 0, start: str = "", slots: list[str] | None = None, skip: list[str] | None = None) -> dict:
    c = cfg(pid)
    n, slots = n or c["post_n"], slots or c["post_slots"]
    skip = set(skip or [])
    todo = [p for p in _todo(pid) if p["id"] not in skip][:n]
    taken = busy(pid)
    day = dt.datetime.strptime(start, "%Y-%m-%d").date() if start else dt.datetime.now(TZ).date()
    items, guard = [], 0
    while len(items) < len(todo) and guard < 400:
        for s in sorted(slots):
            h, m = map(int, s.split(":"))
            at = int(dt.datetime(day.year, day.month, day.day, h, m, tzinfo=TZ).timestamp())
            if at < time.time() + LEAD or any(abs(at - b) < NEAR for b in taken):
                continue
            p = todo[len(items)]
            items.append({"id": p["id"], "at": at, "title": posts.post_title(p) or p["id"], "n": len(p.get("images") or []),
                          "thumb": p["image"], "approved": bool(p.get("approved_at")), "caption": p.get("caption") or ""})
            taken.append(at)
            if len(items) == len(todo):
                break
        day += dt.timedelta(days=1)
        guard += 1
    return {"items": items, "left": max(0, len(_todo(pid)) - len(items)), "cfg": c,
            "composer": posts.composer_url(pid), "busy": len(taken)}


def mark(pid: str, post_id: str, at: int) -> dict:
    """Anh bấm Xong: bài đã hẹn trong Meta Business Suite lúc `at` (chờ verify xác nhận). Tự duyệt nếu chưa."""
    cur = posts._post_set(pid, post_id, manual_at=int(at))
    if not cur.get("approved_at"):
        posts._post_set(pid, post_id, approved_at=int(time.time()))
    return {"ok": True}


def unmark(pid: str, post_id: str) -> dict:
    posts._post_set(pid, post_id, manual_at=0, fb_sched_at=0, fb_post_id="")
    return {"ok": True}


def verify(pid: str) -> dict:
    """Khớp các bài anh đã hẹn tay với lịch hẹn thật trên Trang (dòng đầu caption)."""
    fb = schedule.page_busy(pid, fresh=True)
    by = {}
    for x in fb:
        by.setdefault(_head(x["title"]), []).append(x)
    ok, off, miss = [], [], []
    for p in posts.listing(pid)["posts"]:
        want = p.get("manual_at")
        if not want or p.get("posted"):
            continue
        if p.get("fb_sched_at") and p["fb_sched_at"] <= time.time():
            continue   # đã tới giờ: coi là đã đăng
        hit = by.get(_head(p.get("caption") or ""))
        title = posts.post_title(p) or p["id"]
        if not hit:
            miss.append({"id": p["id"], "title": title, "at": want})
            continue
        x = min(hit, key=lambda x: abs(x["at"] - want))
        posts._post_set(pid, p["id"], fb_sched_at=int(x["at"]), fb_post_id=x.get("id", ""))
        (ok if abs(x["at"] - want) < 60 else off).append({"id": p["id"], "title": title, "at": want, "fb_at": x["at"]})
    return {"ok": ok, "off": off, "miss": miss, "t": int(time.time())}


def download(pid: str, items: list[dict]) -> dict:
    """Tải cả phiên: Downloads/<kênh> · Phiên dd-mm/<n> · <thứ dd-mm HHhMM> · <tiêu đề>/01.png … caption.txt, rồi mở thư mục."""
    import json
    import shutil
    import subprocess
    c = PRJ.load(pid)
    clean = lambda x: re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", x)).strip()
    ch = clean(c.get("channel") or c.get("name") or pid)[:40]
    first = dt.datetime.fromtimestamp(items[0]["at"], TZ) if items else dt.datetime.now(TZ)
    root = Path.home() / "Downloads" / f"{ch} · Phiên {first:%d-%m}"
    if root.exists():
        shutil.rmtree(root)
    root.mkdir(parents=True)
    WD = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
    n = 0
    for k, it in enumerate(items, 1):
        d = posts.POSTS / pid / it["id"]
        spec = json.loads((d / "post.json").read_text())
        when = dt.datetime.fromtimestamp(it["at"], TZ)
        out = root / f"{k} · {WD[when.weekday()]} {when:%d-%m %Hh%M} · {clean(posts.post_title(spec) or it['id'])[:50]}"
        out.mkdir()
        for i, p in enumerate(posts.images(d)):
            shutil.copy2(p, out / f"{i + 1:02d}.png")
            n += 1
        (out / "caption.txt").write_text((spec.get("caption") or "") + "\n")
    subprocess.run(["open", str(root)], capture_output=True)
    return {"dir": str(root), "posts": len(items), "images": n}


def prep(pid: str, post_id: str) -> dict:
    """Làm từng bài: Finder mở thư mục bài trong phiên đã tải, ảnh chọn sẵn (không có thì tải riêng bài đó)."""
    root = sorted((Path.home() / "Downloads").glob("* · Phiên *"), key=lambda p: p.stat().st_mtime)
    spec_title = None
    try:
        import json
        spec_title = posts.post_title(json.loads((posts.POSTS / pid / post_id / "post.json").read_text()))
    except Exception:
        pass
    if root and spec_title:
        key = re.sub(r'[\\/:*?"<>|\n]+', " ", spec_title)[:30]
        hit = [p for p in root[-1].iterdir() if p.is_dir() and key[:20] in p.name]
        if hit:
            posts.reveal_selected(hit[0])
            return {"dir": str(hit[0])}
    return posts.export(pid, post_id)

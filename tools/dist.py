"""Sổ phân phối chung cho MỌI dự án (25/11/2026; trang Kênh đăng gỡ 25/12/2026, giữ mã nền cho Bộ đăng, Kịch bản quay, hẹn giờ). Món nào đã lên nền tảng nào, gói đăng tay, hẹn giờ Instagram / TikTok.

Món (item) gom từ mọi luồng của dự án:  v:<key> video ngắn đã duyệt · p:<mã bài> bài ảnh · f:<mã tập>:<tên file> bản dựng vlog / bài giảng (project.json → vlog.episodes[].final)
Facebook, YouTube: đọc trạng thái từ schedule.json / used.json / post.json / yt_*.json, KHÔNG ghi vào đó (luồng hẹn giờ cũ giữ nguyên).
Nền tảng khác + đánh dấu tay: data/dist/<pid>.json → {item: {plat: {state, at, t, url, id, err, caption}}}
  state: due (chờ tới giờ) · sending · posted · inbox (đã vào hộp nháp) · manual (anh đánh dấu đã đăng) · missed (lỡ giờ) · error · unsure (không rõ đã đăng chưa)
Hẹn giờ: máy chủ gọi tick() mỗi 30 giây; tới giờ thì xếp việc "dist" cho thợ. Lỡ quá 60 phút (máy tắt) thì KHÔNG đăng bù, báo lỡ giờ.
Thử không đăng thật: RR_SCHED_DRY=1.
"""
from __future__ import annotations

import datetime as dt
import fcntl
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import platforms as PF  # noqa: E402
import posts  # noqa: E402
import project as PRJ  # noqa: E402
import publish  # noqa: E402
import schedule  # noqa: E402
import studio  # noqa: E402

DIR = ROOT / "data" / "dist"
TZ = schedule.TZ
GRACE = 60 * 60     # lỡ giờ quá mức này thì không đăng bù
LEAD = 5 * 60       # hẹn phải cách bây giờ ít nhất 5 phút
ST_DONE = ("posted", "inbox", "manual", "due", "sending", "unsure")
_AC: dict = {"t": 0, "v": None}


# ------------------------------------------------------------------ sổ trạng thái
def _read(pid: str) -> dict:
    try:
        return json.loads((DIR / f"{pid}.json").read_text())
    except Exception:
        return {}


def _edit(pid: str, fn) -> dict:
    """Sửa sổ của dự án trong khoá file (máy chủ và thợ cùng ghi)."""
    DIR.mkdir(parents=True, exist_ok=True)
    with open(DIR / f"{pid}.lock", "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        f = DIR / f"{pid}.json"
        d = json.loads(f.read_text()) if f.exists() else {}   # sổ hỏng thì báo lỗi, không ghi đè sổ rỗng lên
        out = fn(d)
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1))
        tmp.replace(f)
        return out


def _put(pid: str, item: str, plat: str, **kw) -> dict:
    def fn(d):
        c = d.setdefault(item, {}).setdefault(plat, {})
        c.update(kw, t=int(time.time()))
        return dict(c)
    return _edit(pid, fn)


# ------------------------------------------------------------------ món của dự án
def _probe(f: Path) -> dict:
    """Thời lượng + khổ của video, nhớ theo giờ sửa file."""
    DIR.mkdir(parents=True, exist_ok=True)
    cf = DIR / "_probe.json"
    try:
        C = json.loads(cf.read_text())
    except Exception:
        C = {}
    st = f.stat()
    sig = f"{int(st.st_mtime)}-{st.st_size}"
    hit = C.get(str(f))
    if hit and hit.get("sig") == sig:
        return hit
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", str(f)],
                       capture_output=True, text=True, timeout=30)
    try:
        j = json.loads(r.stdout)
        s = (j.get("streams") or [{}])[0]
        out = {"sig": sig, "dur": round(float(j["format"]["duration"]), 1), "w": s.get("width") or 0, "h": s.get("height") or 0}
    except Exception:
        return {"sig": sig, "dur": 0, "w": 0, "h": 0}
    C[str(f)] = out
    tmp = cf.with_suffix(f".{time.time_ns()}.tmp")
    tmp.write_text(json.dumps(C))
    tmp.replace(cf)
    return out


def _videos(pid: str, only: str = "", any_stage: bool = False) -> list[dict]:
    out = []
    for d in ([studio.CLONE / only] if only else studio.CLONE.iterdir()):
        k = d.name
        mp4 = d / f"{k}_clone.mp4"
        if not mp4.exists() or studio.owner(k) != pid:
            continue
        if not any_stage and not (studio.used_info(k) or schedule.summary(k) or studio.approved_info(k)):   # chưa duyệt thì chưa đưa ra kênh
            continue
        out.append({"id": "v:" + k, "kind": "video", "src": "Video ngắn", "title": schedule.title_of(k), "thumb": schedule.poster(k), "path": str(mp4),
                    "t": int(mp4.stat().st_mtime), "has_kit": bool(publish.get(k).get("title")), "key": k, **{x: _probe(mp4)[x] for x in ("dur", "w", "h")}})
    return out


def _albums(pid: str) -> list[dict]:
    out = []
    for p in posts.listing(pid)["posts"]:
        if not p.get("image") or p.get("status") in ("mẫu", "đang clone", "đang sửa", "lỗi"):
            continue
        if not (p.get("approved_at") or p.get("posted") or p.get("manual_at") or p.get("fb_sched_at")):
            continue
        out.append(_album(p))
    return out


def _album(p: dict) -> dict:
    return {"id": "p:" + p["id"], "kind": "album", "src": "Bài ảnh", "title": posts.post_title(p) or p["id"], "thumb": p["image"], "n": len(p["images"]),
            "t": int(p.get("created") or 0), "has_kit": True, "pins": len(p.get("pins") or []), "_post": p}


def _cover(e: dict, f: Path) -> str:
    """Ảnh bìa của 1 bản dựng (02/12/2026): ảnh .png/.jpg cùng thư mục, tên mở đầu cùng số với file video ("00 …", "01 …").
    Chép sang data/thumbs/_covers để trang đọc được; không có thì ''."""
    num = re.match(r"(\d+)\s", f.name)
    if not num:
        return ""
    pic = next((x for x in sorted(f.parent.iterdir()) if x.suffix.lower() in (".png", ".jpg", ".jpeg") and x.name.startswith(num[1] + " ")), None)
    if not pic:
        return ""
    dst = ROOT / "data" / "thumbs" / "_covers" / f"final-{e.get('id')}-{num[1]}{pic.suffix.lower()}"
    if not dst.exists() or dst.stat().st_mtime < pic.stat().st_mtime:
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(pic, dst)
    return f"thumbs/_covers/{dst.name}"


def _finals(pid: str) -> list[dict]:
    """Bản dựng xong của vlog / bài giảng: file hoặc thư mục MP4 ghi ở vlog.episodes[].final."""
    out, shorts = [], None
    for e in (PRJ.load(pid).get("vlog") or {}).get("episodes") or []:
        p = Path(e.get("final") or "/khong-co")
        fs = sorted(p.glob("*.mp4")) if p.is_dir() else [p] if p.suffix.lower() == ".mp4" and p.exists() else []
        if shorts is None:
            import ep_shorts
            shorts = ep_shorts.keys(pid)
        fs_all = fs; fs = [f for f in fs if str(f) not in shorts]
        import vlong
        if not vlong.steps(pid, e)["done"]:   # 11/12 → 15/12: bản dài phải đủ 3 bước (duyệt · bìa · tiêu đề + mô tả) ở Đăng video dài mới sang Kênh đăng
            fs = [f for f in fs if not f.name.startswith("00 ")]   # 03/12: reel đã sang Video ngắn (đăng ở đó), Kênh đăng chỉ còn bản dài
        for f in fs:
            num = (re.match(r"(\d+)\s", f.name) or [None, ""])[1]
            name = (e.get("titles") or {}).get(num)   # tên đẹp theo số đầu file (project.json → titles)
            cap = (e.get("captions") or {}).get(num)
            ym = vlong.yt(pid, e) if num == "00" else None   # tiêu đề + mô tả anh chốt ở bước 3
            if ym:
                name, cap = ym["title"] or name, {**(cap or {}), "yt": ym["title"] + "\n\n" + ym["description"]}
            out.append({"id": f"f:{e.get('id')}:{f.name}", "kind": "video", "src": "Bản dựng", "title": name or ((e.get("name") or f.stem) + (f" · {f.stem}" if len(fs_all) > 1 else "")),
                        "ep": e.get("id"), "ep_name": e.get("name") or "", "ep_script": e.get("script") or "", "num": num,
                        "thumb": _cover(e, f), "path": str(f), "t": int(f.stat().st_mtime), "has_kit": bool(cap), "_cap": cap or {}, "_yt": ym,
                        **{x: _probe(f)[x] for x in ("dur", "w", "h")}})
    return out


def _pods(pid: str) -> list[dict]:
    """Podcast Studio (tools/podcast.py): bản xuất MỚI NHẤT của mỗi tập đã duyệt."""
    import podcast
    out = []
    for x in podcast.listing(pid):
        if not x["versions"]:
            continue
        e = podcast._read(pid, x["id"]); v = e["versions"][-1]; f = podcast._dir(pid, x["id"]) / v["file"]
        if not f.is_file():
            continue
        th = f.with_suffix(".jpg")
        out.append({"id": f"c:{x['id']}", "kind": "video", "src": "Podcast", "title": f"{e.get('title')} · v{v['n']}", "ep": x["id"], "ep_name": e.get("title") or "",
                    "thumb": f"/podcast/{pid}/{x['id']}/out/{th.name}" if th.is_file() else "", "path": str(f), "t": int(v["at"]),
                    "has_kit": bool(e.get("caption")), "_cap": {"all": e["caption"]} if e.get("caption") else {}, **{k: _probe(f)[k] for k in ("dur", "w", "h")}})
    return out


def items(pid: str) -> list[dict]:
    return sorted(_videos(pid) + _albums(pid) + _finals(pid) + _pods(pid), key=lambda x: -x["t"])


def item(pid: str, iid: str, any_stage: bool = False) -> dict:
    """Đúng 1 món (kiểm id thuộc dự án, không nhận đường dẫn lạ). any_stage: cả video chưa duyệt (xem trước Bộ đăng)."""
    if re.fullmatch(r"v:[A-Za-z0-9_-][A-Za-z0-9._-]*", iid):   # đọc thẳng 1 video, không quét cả thư mục
        v = _videos(pid, iid[2:], any_stage)
        if v:
            return v[0]
    if any_stage and re.fullmatch(r"p:[A-Za-z0-9_-][A-Za-z0-9._-]*", iid):
        p = next((x for x in posts.listing(pid)["posts"] if x["id"] == iid[2:] and x.get("image")), None)
        if p:
            return _album(p)
    src = {"v": _videos, "p": _albums, "f": _finals, "c": _pods}.get(iid[:1])
    hit = next((x for x in src(pid) if x["id"] == iid), None) if src else None
    if not hit:
        raise ValueError("Không thấy món này trong dự án (chưa duyệt, hoặc file đã dời đi)")
    return hit


# ------------------------------------------------------------------ chữ cho từng nền tảng
def caption(pid: str, it: dict, plat: str, book: dict | None = None) -> str:
    """Chữ đăng: bản anh sửa → dựng từ Bộ đăng / caption bài ảnh. Không gọi máy viết."""
    book = _read(pid) if book is None else book
    own = ((book.get(it["id"]) or {}).get(plat) or {}).get("caption") if plat in PF.DIST else None   # Facebook, YouTube: chữ gốc của Bộ đăng (hẹn giờ cũng dùng)
    if own is not None:
        return own
    P = PF.PLATFORMS[plat]
    if it.get("_cap"):   # bản dựng: chữ đăng soạn sẵn theo tập (project.json → vlog.episodes[].captions[số][nền tảng | "all"])
        c = it["_cap"]
        return (c.get(plat) or c.get("all") or "") if isinstance(c, dict) else str(c)
    if it["kind"] == "album":
        c = (it.get("_post") or {}).get("caption") or ""
        return PF.limit_tags(c, P["tags"]) if plat in PF.DIST else c
    pub = publish.get(it["key"]) if it.get("key") else {}
    if not pub.get("title"):
        return ""
    if plat == "fb":
        return schedule._fb_text(pub)
    if plat == "yt":
        return pub["title"] + "\n\n" + (pub.get("description") or "")
    # hashtag riêng của bài trước, rồi tới từ khoá chung của dự án
    tags = []
    for t in (pub.get("extra") or [])[:3] + (pub.get("top") or []):
        h = publish.hashtag(t)
        if h and 3 <= len(h) <= 30 and h.lower() not in {x.lower() for x in tags}:
            tags.append(h)
    desc, short = PF.HASH.sub("", pub.get("description") or "").strip(), pub.get("short") or ""
    vn = bool(re.search(r"[ăâđêôơưạảấầẩậắằặẹẻẽếềểễệịọỏốồổộớờởợụủứừửựỳỵỷỹ]", desc.lower()))
    desc = re.sub(r"\s*:?\s*https?://\S+", " (link ở trang cá nhân)" if vn else " (link in bio)", desc)   # link trong caption không bấm được ở đây
    # TikTok: 1 câu ngắn là đủ; Instagram: câu ngắn rồi mô tả. Bộ đăng cũ chưa có câu ngắn thì dùng tiêu đề
    body = short if short and plat == "tt" else (short or PF.HASH.sub("", pub["title"]).strip()) + "\n\n" + desc
    return (body + "\n\n" + " ".join(tags[:P["tags"]])).strip()


# ------------------------------------------------------------------ trạng thái món × nền tảng
def _legacy(it: dict, plat: str, fb_on: bool) -> dict:
    """Facebook / YouTube: suy từ sổ cũ của từng luồng."""
    now = time.time()
    if it["kind"] == "album":
        p = it["_post"]
        if plat != "fb":
            return {}
        if p.get("posted"):
            return {"state": "posted", "at": p.get("posted_at") or 0}
        at = p.get("fb_sched_at") or p.get("manual_at")
        return {"state": "due", "at": at, "ext": True} if at else {}
    k = it.get("key")
    if not k:
        return {}
    sc = schedule.summary(k) or {}
    x = sc.get(plat) or {}
    if x.get("ok"):
        at = x.get("at") or sc.get("at") or 0
        return {"state": "posted" if at <= now else "due", "at": at, "url": x.get("url") or "", "ext": True}
    if plat in (sc.get("plats") or []) and sc.get("state") in ("queued", "running"):
        return {"state": "sending", "at": sc.get("at") or 0, "ext": True}
    if x.get("err"):
        return {"state": "error", "err": x["err"], "ext": True}
    if plat == "fb" and fb_on and studio.used_info(k):
        return {"state": "posted", "at": studio.used_info(k).get("t") or 0, "ext": True}
    if plat == "yt":
        d = studio.CLONE / k
        if (d / "yt_manual.json").exists():
            return {"state": "manual"}
        if (d / "youtube.json").exists():
            import yt_upload
            return {"state": "inbox", "url": yt_upload.info(k).get("studio") or "", "ext": True}   # đã tải lên riêng tư, chưa công khai
    return {}


def _noi(pid: str, its: list[dict]) -> dict:
    """Món đã lên / đã hẹn ở trang nào theo lịch thật (tools/noidung.py), 20/12/2026. Lỗi thì trả {}: bảng vẫn chạy bằng sổ cũ."""
    import trang
    if pid not in trang.TRANG and not ((PRJ.load(pid).get("publish") or {}).get("yt_account")):   # chưa gắn Trang hay kênh nào
        return {}
    try:
        import noidung
        return noidung.noi([{"id": x["id"], "kind": "anh" if x["kind"] == "album" else "video", "dur": x.get("dur"),
                             "kho": x.get("key") or ("anh:" + x["id"][2:] if x["kind"] == "album" else x.get("path")),
                             "ten": [x["title"], ((x.get("_post") or {}).get("caption") or "").strip().split("\n")[0]]} for x in its])
    except Exception as e:  # noqa: BLE001
        print("dist._noi:", e, flush=True)
        return {}


def board(pid: str) -> dict:
    chs, book = PF.channels(pid), _read(pid)
    on = [k for k in PF.ORDER if chs[k]["on"]]
    out, its = [], items(pid)
    noi = _noi(pid, its)
    for it in its:
        cell = {}
        for k in on:
            f = PF.fit(k, it)
            c = (book.get(it["id"]) or {}).get(k) or {}
            st = {x: c[x] for x in ("state", "at", "url", "err", "warn2") if c.get(x)} if c.get("state") else {}
            if not st and k in ("fb", "yt"):
                st = _legacy(it, k, chs["fb"]["on"])
            if k in ("fb", "yt") and st.get("state") in (None, "due", "error") and (th := next((n for n in noi.get(it["id"], []) if n["nt"] == k), None)):
                st = {"state": "posted" if th["st"] == "dang" else "due", "at": th["ts"], "url": th["url"], "ext": True}
            cell[k] = {**f, **st, "modes": PF.PLATFORMS[k]["modes"].get(it["kind"]) or []}
        out.append({k: v for k, v in it.items() if not k.startswith("_") and k != "path"} | {"cells": cell, "noi": noi.get(it["id"], [])})
    stat = {k: {"todo": sum(1 for x in out if x["cells"][k]["ok"] and x["cells"][k].get("state") in (None, "error", "missed")),
                "done": sum(1 for x in out if x["cells"][k].get("state") in ("posted", "manual", "inbox")),
                "due": sum(1 for x in out if x["cells"][k].get("state") in ("due", "sending"))} for k in on}
    return {"channels": chs, "on": on, "items": out, "stat": stat, "modes": PF.MODES,
            "plats": {k: {"name": v["name"], "open": v["open"], "how": v["how"], "caption": v["caption"], "toolkit": v["toolkit"]} for k, v in PF.PLATFORMS.items()},
            "slots": schedule.cfg(pid)["slots"], "dry": schedule.dry(), "now": int(time.time())}


def detail(pid: str, iid: str, plat: str) -> dict:
    it = item(pid, iid, True)
    t = caption(pid, it, plat)
    return {"id": iid, "plat": plat, "caption": t, "check": PF.check(plat, t), "fit": PF.fit(plat, it), "max": PF.PLATFORMS[plat]["caption"]}


def set_caption(pid: str, iid: str, plat: str, text: str | None) -> dict:
    item(pid, iid, True)
    if plat not in PF.DIST:
        raise ValueError("Chữ Facebook, YouTube sửa ở phần Sửa chữ gốc của Bộ đăng")

    def fn(d):
        c = d.setdefault(iid, {}).setdefault(plat, {})
        c.pop("caption", None) if text is None else c.update(caption=str(text)[:6000])
    _edit(pid, fn)
    return detail(pid, iid, plat)


def marked(pid: str, iid: str, plat: str) -> bool:
    """Anh đã tự đăng / app đã gửi món này lên nền tảng đó chưa (sổ dist)."""
    return ((_read(pid).get(iid) or {}).get(plat) or {}).get("state") in ("posted", "manual")


def _states(pid: str, it: dict) -> tuple[list[str], dict]:
    """(nền tảng dự án phải đăng món này, trạng thái từng nền tảng)."""
    chs, book = PF.channels(pid), _read(pid).get(it["id"]) or {}
    st = {p: (book.get(p) or {}).get("state") or (_legacy(it, p, chs["fb"]["on"]).get("state") if p in ("fb", "yt") else None) for p in PF.ORDER}
    return [p for p in PF.ORDER if chs[p]["on"] and PF.fit(p, it)["ok"]], st


def _close(pid: str, it: dict) -> bool:
    """Món đã lên MỌI nền tảng dự án bật → Đã đăng (dự án chưa bật nền tảng nào: đăng 1 nơi là xong)."""
    on, st = _states(pid, it)
    need = on or [p for p in PF.ORDER if st[p] in ("posted", "manual")][:1]
    if not need or any(st[p] not in ("posted", "manual") for p in need):
        return False
    if it.get("key"):
        if not studio.used_info(it["key"]):
            studio.set_used(it["key"], True, "Bộ đăng: đủ nền tảng")
    elif it["kind"] == "album" and not it["_post"].get("posted"):
        posts.set_posted(pid, it["id"][2:], True)
    return True


def mark(pid: str, iid: str, plat: str, on: bool = True) -> dict:
    """Đánh dấu / bỏ đánh dấu đã đăng tay ở 1 nền tảng. Trả nền tảng còn lại và món đã xong hẳn chưa."""
    it = item(pid, iid, True)
    if plat not in PF.PLATFORMS or not PF.fit(plat, it)["ok"]:
        raise ValueError("Món này không đăng lên nền tảng đó")

    def fn(d):
        c = d.setdefault(iid, {}).setdefault(plat, {})
        if c.get("state") == "sending":
            raise ValueError("Đang gửi, chờ xong đã")
        for x in ("state", "at", "url", "err", "warn2", "id"):
            c.pop(x, None)
        if on:
            c.update(state="manual", at=int(time.time()))
        c["t"] = int(time.time())
    _edit(pid, fn)
    if plat == "yt" and it.get("key"):   # Phiên YouTube dùng chung dấu này
        import yt_session
        yt_session.mark(it["key"], on)
    closed = _close(pid, it) if on else False
    if not on:   # bỏ dấu 1 nơi: món quay lại Chờ đăng
        if it.get("key") and studio.used_info(it["key"]):
            studio.set_used(it["key"], False)
        elif it["kind"] == "album" and it["_post"].get("posted"):
            posts.set_posted(pid, iid[2:], False)
    need, st = _states(pid, it)
    return {"ok": True, "closed": closed, "left": [p for p in need if st[p] not in ("posted", "manual", "due", "sending", "inbox")]}


def unmark_all(pid: str, iid: str) -> None:
    """Bỏ "Đã đăng" của cả món: xoá mọi dấu tay (giữ món đã hẹn / đã gửi qua API)."""
    def fn(d):
        for c in (d.get(iid) or {}).values():
            if c.get("state") == "manual":
                c.pop("state", None)
    if iid in _read(pid):
        _edit(pid, fn)
    if iid.startswith("v:"):
        import yt_session
        yt_session.mark(iid[2:], False)


def kit(pid: str, iid: str) -> dict:
    """Bộ đăng của 1 món: đủ mọi nền tảng trong 1 lần đọc (giao diện chuyển tab, chép không phải gọi lại máy chủ)."""
    it, chs, book = item(pid, iid, True), PF.channels(pid), _read(pid)
    on, st = _states(pid, it)
    k = it.get("key")
    pub = publish.get(k) if k else {}
    out = {}
    for p in ("fb", "yt", "ig", "tt"):
        f = PF.fit(p, it)
        if it["kind"] == "album" and p == "yt":
            continue
        t = caption(pid, it, p, book)
        if p == "yt":
            import yt_session
            m = yt_session.meta(k) if pub.get("title") else (it.get("_yt") or {})
            fields = [{"id": i, "label": l, "text": m.get(i) or "", "max": x} for i, l, x in (("title", "Tiêu đề", 100), ("description", "Mô tả", 5000), ("tags", "Tag", 500))]
        else:
            fields = [{"id": "text", "label": "Chữ đăng", "text": t, "max": PF.PLATFORMS[p]["caption"]}]
            if it["kind"] == "album" and it["_post"].get("answer"):
                fields.append({"id": "answer", "label": "Bình luận đầu", "text": it["_post"]["answer"], "max": 2200})
        out[p] = {**f, "name": PF.PLATFORMS[p]["name"], "open": PF.PLATFORMS[p]["open"], "how": PF.PLATFORMS[p]["how"], "on": chs[p]["on"], "state": st[p] or "",
                  "fields": fields, "check": PF.check(p, t) if f["ok"] and (k is None or pub.get("title")) else [], "own": p in PF.DIST and ((book.get(iid) or {}).get(p) or {}).get("caption") is not None}
    err = ""
    if k and (studio.CLONE / k / "publish.err").exists():
        err = (studio.CLONE / k / "publish.err").read_text()[:200]
    return {"id": iid, "kind": it["kind"], "has": bool(pub.get("title")) if k else True, "making": publish.making(k) if k else False, "stale": bool(k and pub.get("title") and publish.need(k)),
            "err": err, "on": on, "plats": out, "base": pub if k else None}


# ------------------------------------------------------------------ gói đăng tay
def _clean(x: str, n: int = 70) -> str:
    return re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", x)).strip()[:n]


def _slideable(src: Path, dst: Path) -> None:
    """PNG → JPEG (Instagram chỉ nhận JPEG), giữ khổ 4:5."""
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-q:v", "2", "-pix_fmt", "yuvj444p", str(dst)], check=True, timeout=60)


def pack(pid: str, plat: str, ids: list[str], reveal: bool = True) -> dict:
    """Downloads/<kênh> · <nền tảng> dd-mm HHhMM/01 · <tiêu đề>.mp4 (hoặc thư mục ảnh) + captions.txt, rồi mở Finder."""
    c = PRJ.load(pid)
    name = _clean(c.get("channel") or c.get("name") or pid, 40)
    root = Path.home() / "Downloads" / f"{name} · {PF.PLATFORMS[plat]['name']} {dt.datetime.now(TZ):%d-%m %Hh%M%S}"
    book, txt, out = _read(pid), [], []
    pool = {x["id"]: x for x in items(pid)}
    for iid in ids[:50]:
        it = pool.get(iid)
        if not it or not PF.fit(plat, it)["ok"]:
            continue
        n = len(out) + 1
        cap = caption(pid, it, plat, book)
        base = f"{n:02d} · {_clean(it['title']) or it['id']}"
        root.mkdir(parents=True, exist_ok=True)
        if it["kind"] == "video":
            dst = root / f"{base}.mp4"
            publish.clone_file(Path(it["path"]), dst)
        elif plat == "pin":
            for j, p in enumerate(it["_post"]["pins"]):
                d = root / base / f"ghim {j + 1}"
                d.mkdir(parents=True)
                for q, fn in enumerate(p["files"]):
                    shutil.copy2(posts.POSTS / pid / iid[2:] / "pins" / fn, d / f"{q + 1:02d}.png")
                (d / "pin.txt").write_text(f"Title:\n{p['title']}\n\nDescription:\n{p['desc']}\n\nLink:\n{p['link']}\n\nBoard:\n{p['board']}\n\nAlt text:\n{p['alt']}\n")
        else:
            d = root / base
            d.mkdir()
            for j, f in enumerate(posts.images(posts.POSTS / pid / iid[2:])):
                _slideable(f, d / f"{j + 1:02d}.jpg")
            (d / "caption.txt").write_text(cap + "\n")
        out.append({"id": iid, "n": n, "title": it["title"], "caption": cap, "check": PF.check(plat, cap)})
        txt.append(f"===== {base}\n{cap}\n")
    if not out:
        raise ValueError("Không có món nào đăng được lên nền tảng này")
    (root / "captions.txt").write_text("\n".join(txt))
    if reveal:
        subprocess.run(["open", str(root)], capture_output=True)
    return {"dir": str(root), "items": out}


# ------------------------------------------------------------------ tài khoản Instagram / TikTok đã kết nối
def accounts(fresh: bool = False) -> dict:
    """{"ig": [{account, id, name, kind}], "tt": [{account, name, privacy, max_s}], "errors": []}"""
    if not fresh and _AC["v"] and time.time() - _AC["t"] < 600:
        return _AC["v"]
    out = {"ig": [], "tt": [], "errors": []}
    try:
        r = subprocess.run([schedule.COMPOSIO, "connections", "list"], capture_output=True, text=True, timeout=45, stdin=subprocess.DEVNULL, cwd=str(Path.home()))
        conns = schedule._json_in(r.stdout) or {}
    except Exception as e:  # noqa: BLE001
        return out | {"errors": [f"Composio: {e}"]}
    for a in conns.get("instagram") or []:
        if a.get("status") != "ACTIVE":
            continue
        acc = a.get("alias") or a.get("word_id") or a.get("id")
        try:
            d = schedule.execute("INSTAGRAM_GET_USER_INFO", {}, account=acc, timeout=60)
            out["ig"].append({"account": acc, "id": str(d.get("user_id") or d.get("id") or "me"), "name": "@" + (d.get("username") or acc), "kind": d.get("account_type") or ""})
        except Exception as e:  # noqa: BLE001
            out["errors"].append(f"Instagram {acc}: {human(str(e))}")
    for a in conns.get("tiktok") or []:
        if a.get("status") != "ACTIVE":
            continue
        acc = a.get("alias") or a.get("word_id") or a.get("id")
        try:
            d = schedule.execute("TIKTOK_QUERY_CREATOR_INFO", {}, account=acc, timeout=60)
            d = d.get("data") or d
            out["tt"].append({"account": acc, "name": "@" + (d.get("creator_username") or acc), "privacy": d.get("privacy_level_options") or [], "max_s": d.get("max_video_post_duration_sec") or 0})
        except Exception as e:  # noqa: BLE001
            out["errors"].append(f"TikTok {acc}: {human(str(e))}")
    _AC.update(t=time.time(), v=out)
    return out


def human(err: str) -> str:
    if "unaudited_client" in err or "only post to a private account" in err:
        return "TikTok chưa duyệt ứng dụng kết nối nên không cho đăng công khai. Dùng cách Đăng tay hoặc Đẩy vào hộp nháp"
    if "personal" in err.lower() and "account" in err.lower():
        return "Instagram cần tài khoản Business hoặc Creator"
    if "spam_risk" in err or "rate_limit" in err or "too many" in err.lower():
        return "Nền tảng báo đăng quá nhiều, thử lại sau"
    return " ".join(err.split())[:300]


# ------------------------------------------------------------------ hẹn giờ + gửi
def plan(pid: str, plat: str, ids: list[str], start: str = "", slots: list[str] | None = None) -> list[dict]:
    """Xếp món vào khe giờ trống kế tiếp của nền tảng (mặc định theo giờ đăng của dự án)."""
    slots = sorted(slots or schedule.cfg(pid)["slots"])
    if not slots or any(not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", s) for s in slots):
        raise ValueError("Giờ đăng không hợp lệ")
    book = _read(pid)
    busy = {int((c.get(plat) or {}).get("at") or 0) for c in book.values() if (c.get(plat) or {}).get("state") == "due"}
    day = dt.datetime.strptime(start, "%Y-%m-%d").date() if start else dt.datetime.now(TZ).date()
    out, todo = [], list(dict.fromkeys(ids))[:60]
    for _ in range(120):
        for s in slots:
            if len(out) >= len(todo):
                return out
            h, m = map(int, s.split(":"))
            at = int(dt.datetime(day.year, day.month, day.day, h, m, tzinfo=TZ).timestamp())
            if at >= time.time() + LEAD and at not in busy:
                out.append({"id": todo[len(out)], "at": at})
        day += dt.timedelta(days=1)
    return out


def _ready(pid: str, plat: str) -> dict:
    c = PF.channels(pid)[plat]
    if plat not in PF.DIST:
        raise ValueError("Facebook và YouTube hẹn giờ ở Video ngắn → Hẹn giờ đăng hàng loạt")
    if not c["on"]:
        raise ValueError(f"Dự án chưa bật {c['label']}")
    if c["mode"] == "manual":
        raise ValueError(f"{c['label']} đang ở cách Đăng tay: dùng nút Gom file")
    if not c["account"]:
        raise ValueError(f"Chưa gán tài khoản {c['label']} cho dự án")
    return c


def enqueue(pid: str, plat: str, its: list[dict]) -> int:
    c = _ready(pid, plat)
    pool, book, n = {x["id"]: x for x in items(pid)}, _read(pid), 0
    for x in its:
        it, at = pool.get(str(x.get("id"))), int(x.get("at") or 0)
        if not it or c["mode"] not in (PF.PLATFORMS[plat]["modes"].get(it["kind"]) or []) or not PF.fit(plat, it)["ok"]:
            continue
        if at < time.time() + 60:
            raise ValueError("Giờ hẹn đã quá sát, chọn lại giờ")
        if ((book.get(it["id"]) or {}).get(plat) or {}).get("state") in ST_DONE:
            continue
        cap = caption(pid, it, plat, book)
        bad = [b for b in PF.check(plat, cap) if b.startswith(("Chưa có chữ", "Dài quá"))]
        if bad:
            raise ValueError(f"“{it['title'][:50]}”: {bad[0].lower()}")
        _put(pid, it["id"], plat, state="due", at=at, caption=cap, mode=c["mode"], account=c["account"], err="", url="", warn2="")   # chốt chữ + tài khoản lúc anh bấm
        n += 1
    return n


def cancel(pid: str, iid: str, plat: str) -> dict:
    """Bỏ hẹn (chỉ khi chưa gửi) hoặc xoá lỗi để làm lại."""
    def fn(d):
        c = (d.get(iid) or {}).get(plat) or {}
        if c.get("state") not in ("due", "missed", "error", "unsure"):
            raise ValueError("Món này không ở trạng thái bỏ hẹn được")
        for x in ("state", "at", "err", "url", "warn2", "mode", "account"):
            c.pop(x, None)
    _edit(pid, fn)
    return {"ok": True}


def tick() -> int:
    """Máy chủ gọi đều: món tới giờ → xếp việc cho thợ; lỡ quá GRACE → báo lỡ giờ, không đăng bù."""
    import jobs
    n, now = 0, time.time()
    for f in DIR.glob("*.json"):
        pid = f.stem
        if pid.startswith("_") or pid not in PRJ.ids():
            continue
        go = []

        def fn(d):
            for iid, cs in d.items():
                for plat, c in cs.items():
                    if c.get("state") == "sending" and now - c.get("t", now) > 3 * 3600:   # việc biến mất khỏi hàng chờ: không tự gửi lại
                        c.update(state="unsure", step="", err="Không thấy kết quả gửi, mở nền tảng kiểm xem bài đã lên chưa", t=int(now))
                    if c.get("state") != "due" or c.get("at", 0) > now or plat not in PF.DIST:
                        continue
                    if now - c["at"] > GRACE:
                        c.update(state="missed", err="Máy tắt hoặc app không chạy lúc tới giờ, chưa đăng", t=int(now))
                    else:
                        c.update(state="sending", job="queued", t=int(now))
                        go.append((iid, plat))
        if any((c.get("state") == "due" and c.get("at", 0) <= now) or (c.get("state") == "sending" and now - c.get("t", now) > 3 * 3600) for cs in _read(pid).values() for c in cs.values()):
            _edit(pid, fn)
        for iid, plat in go:
            jobs.enqueue("dist", f"dist:{pid}:{plat}:{iid}", pid=pid, plat=plat, id=iid)
            n += 1
    return n


def _ig_wait(cid: str, acc: str, secs: int = 600) -> None:
    """Chờ Instagram xử lý xong (video mất 30–120 giây trở lên)."""
    end = time.time() + secs
    while time.time() < end:
        d = schedule.execute("INSTAGRAM_GET_POST_STATUS", {"creation_id": cid}, account=acc, timeout=60)
        d = d.get("data") or d
        s = str(d.get("status_code") or d.get("status") or "").upper()
        if s.startswith("FINISHED"):
            return
        if s.startswith(("ERROR", "EXPIRED")):
            raise RuntimeError(f"Instagram không nhận file: {s} {d.get('status') or ''}"[:200])
        time.sleep(5)
    raise RuntimeError("Instagram xử lý video quá lâu")


def _id(d: dict) -> str:
    d = d.get("data") if isinstance(d.get("data"), dict) else d
    return str(d.get("id") or d.get("creation_id") or "")


def _send_ig(pid: str, it: dict, c: dict) -> dict:
    acc = c["account"]
    who = next((x for x in accounts(True)["ig"] if x["account"] == acc), None)
    if not who:
        raise RuntimeError("Tài khoản Instagram đã gán không còn kết nối")
    uid, cap = who["id"], c.get("caption") or ""
    if it["kind"] == "video":
        cid = _id(schedule.execute("INSTAGRAM_POST_IG_USER_MEDIA", {"ig_user_id": uid, "media_type": "REELS", "video_file": it["path"], "caption": cap, "share_to_feed": True}, account=acc))
    else:
        tmp = DIR / "_tmp" / f"{pid}-{it['id'][2:]}"
        shutil.rmtree(tmp, ignore_errors=True)
        tmp.mkdir(parents=True)
        try:
            kids = []
            src = posts.images(posts.POSTS / pid / it["id"][2:])
            for j, f in enumerate(src):
                jp = tmp / f"{j + 1:02d}.jpg"
                _slideable(f, jp)
                kids.append(_id(schedule.execute("INSTAGRAM_POST_IG_USER_MEDIA", {"ig_user_id": uid, "image_file": str(jp), **({"is_carousel_item": True} if len(src) > 1 else {"caption": cap})}, account=acc)))
            if not all(kids):
                raise RuntimeError("Instagram không trả mã ảnh")
            for k in kids:
                _ig_wait(k, acc, 120)
            cid = kids[0] if len(kids) == 1 else _id(schedule.execute("INSTAGRAM_CREATE_CAROUSEL_CONTAINER", {"ig_user_id": uid, "children": kids, "caption": cap}, account=acc))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    if not cid:
        raise RuntimeError("Instagram không trả mã bài")
    _ig_wait(cid, acc)
    _put(pid, it["id"], "ig", step="publish")   # từ đây trở đi mà đứt thì không rõ đã đăng chưa
    mid = _id(schedule.execute("INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH", {"ig_user_id": uid, "creation_id": cid, "max_wait_seconds": 120}, account=acc))
    out = {"id": mid, "url": "", "warn2": ""}
    try:   # đọc lại bài thật: lấy link + soát caption (Composio ghi # có thể cần mã hoá)
        m = schedule.execute("INSTAGRAM_GET_IG_MEDIA", {"ig_media_id": mid, "fields": "permalink,caption"}, account=acc, timeout=60)
        m = m.get("data") or m
        out["url"] = m.get("permalink") or ""
        if "caption" in m and PF.HASH.findall(cap) and not PF.HASH.findall(m.get("caption") or ""):
            out["warn2"] = "Bài đã lên nhưng mất hashtag, kiểm lại trên Instagram"
    except Exception:  # noqa: BLE001
        out["warn2"] = "Bài đã lên, chưa đọc lại được link"
    return {"state": "posted", **out}


def _send_tt(pid: str, it: dict, c: dict) -> dict:
    acc, mode = c["account"], c.get("mode")
    a = {"file_to_upload": it["path"]}
    if mode == "auto":
        who = next((x for x in accounts(True)["tt"] if x["account"] == acc), None)
        if not who:
            raise RuntimeError("Tài khoản TikTok đã gán không còn kết nối")
        if "PUBLIC_TO_EVERYONE" not in who["privacy"]:
            raise RuntimeError("TikTok không cho ứng dụng này đăng công khai với tài khoản của bạn. Đổi sang Đẩy vào hộp nháp hoặc Đăng tay")
        if who["max_s"] and it["dur"] > who["max_s"]:
            raise RuntimeError(f"Tài khoản TikTok chỉ được đăng video tối đa {who['max_s']} giây")
        a |= {"publish": True, "caption": c.get("caption") or "", "privacy_level": "PUBLIC_TO_EVERYONE"}
    elif mode != "inbox":
        raise RuntimeError("Cách đăng TikTok không hợp lệ")
    _put(pid, it["id"], "tt", step="publish")
    d = schedule.execute("TIKTOK_UPLOAD_VIDEO", a, account=acc)
    d = d.get("data") if isinstance(d.get("data"), dict) else d
    pub = str(d.get("publish_id") or "")
    if not pub:
        raise RuntimeError("TikTok không trả mã đăng")
    want = "PUBLISH_COMPLETE" if mode == "auto" else "SEND_TO_USER_INBOX"
    last = ""
    for _ in range(40):
        s = schedule.execute("TIKTOK_FETCH_PUBLISH_STATUS", {"publish_id": pub}, account=acc, timeout=60)
        s = s.get("data") if isinstance(s.get("data"), dict) else s
        last = str(s.get("status") or "")
        if last == want or last == "PUBLISH_COMPLETE":
            return {"state": "posted" if mode == "auto" else "inbox", "id": pub, "url": "", "warn2": "" if mode == "auto" else "Mở app TikTok → Hộp thư để dán chữ và bấm đăng"}
        if last == "FAILED":
            _put(pid, it["id"], "tt", step="")   # TikTok nói rõ là hỏng: chắc chắn chưa lên
            raise RuntimeError("TikTok từ chối: " + str(s.get("fail_reason") or "không rõ lý do"))
        time.sleep(6)
    return {"state": "unsure", "id": pub, "err": f"TikTok vẫn đang xử lý ({last or 'chưa rõ'}), mở app kiểm lại"}


def run(pid: str, plat: str, iid: str) -> dict:
    """Thợ gọi: gửi đúng 1 món. Việc bị ngắt rồi chạy lại thì KHÔNG gửi lần hai nếu lần trước đã chạm bước đăng."""
    c = (_read(pid).get(iid) or {}).get(plat) or {}
    if c.get("state") != "sending":
        return {"skipped": True}
    if c.get("step") == "publish":
        return _put(pid, iid, plat, state="unsure", step="", err="Bị ngắt lúc đang đăng, mở nền tảng kiểm xem bài đã lên chưa")
    try:
        it = item(pid, iid)
        f = PF.fit(plat, it)
        if not f["ok"]:
            raise RuntimeError(f["why"])
        if schedule.dry():
            r = {"state": "posted", "id": f"dry-{int(time.time())}", "url": "", "warn2": "chế độ thử"}
        else:
            r = {"ig": _send_ig, "tt": _send_tt}[plat](pid, it, c)
        out = _put(pid, iid, plat, **{"err": "", **r}, step="", at=int(time.time()))
        if not schedule.dry():
            _close(pid, it)
        return out
    except subprocess.TimeoutExpired:
        hot = ((_read(pid).get(iid) or {}).get(plat) or {}).get("step") == "publish"
        return _put(pid, iid, plat, state="unsure" if hot else "error", step="", err="Nền tảng không trả lời kịp" + (", mở kiểm xem bài đã lên chưa" if hot else ""))
    except Exception as e:  # noqa: BLE001
        hot = ((_read(pid).get(iid) or {}).get(plat) or {}).get("step") == "publish"   # lỗi sau bước đăng: có thể bài đã lên, không để gửi lại ngay
        return _put(pid, iid, plat, state="unsure" if hot else "error", step="", err=human(str(e)) + (" (mở nền tảng kiểm trước khi làm lại)" if hot else ""))


def fail(key: str, msg: str) -> None:
    """Thợ báo việc chết ngang: dist:<pid>:<plat>:<item>."""
    _, pid, plat, iid = key.split(":", 3)
    c = (_read(pid).get(iid) or {}).get(plat) or {}
    if c.get("state") == "sending":
        _put(pid, iid, plat, state="unsure" if c.get("step") == "publish" else "error", step="", err=msg[:300])


def watch() -> None:
    while True:
        try:
            tick()
        except Exception as e:  # noqa: BLE001
            print(f"⚠️  Kênh đăng: {type(e).__name__}: {e}", flush=True)
        time.sleep(30)


if __name__ == "__main__":
    b = board(sys.argv[1])
    print(json.dumps({"on": b["on"], "stat": b["stat"], "items": len(b["items"])}, ensure_ascii=False))

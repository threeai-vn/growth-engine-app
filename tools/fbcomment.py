"""Bình luận đầu tự động trên Trang Facebook (08/12/2026).

Anh bật cho bài nào (1 bài hoặc cả lô đang hẹn lịch) → app nhớ trong post.json → "fc". Chưa gọi Composio lúc bật.
Máy chạy nền (watch, 2 phút 1 lần, chỉ đọc file khi không có việc):
  1. Khớp bài với Facebook theo caption: 1 lượt FACEBOOK_GET_PAGE_POSTS (bài đã lên) + 1 lượt FACEBOOK_GET_SCHEDULED_POSTS (bài hẹn),
     dùng chung cho mọi bài đang chờ, tối đa 30 phút 1 lần. Bài hẹn thì ghi luôn giờ lên.
  2. Bài đã lên (hoặc quá giờ hẹn 3 phút) → 1 lượt FACEBOOK_CREATE_COMMENT bằng tên Trang: chữ + ảnh (vd ảnh thẻ mời có mã QR).
     Ảnh tải lên Facebook 1 lần ở chế độ ẩn (FACEBOOK_UPLOAD_PHOTOS_BATCH, published=false), giữ mã ảnh dùng lại;
     Facebook không nhận lại mã cũ thì tự tải ảnh mới rồi gửi lại (thêm 1 lượt).
Cấu hình theo dự án: project.json → "first_comment": {"text": "...", "image": "đường dẫn từ gốc repo"}. Dự án chưa khai thì không bình luận.
"""
from __future__ import annotations

import hashlib
import json
import re
import time
from pathlib import Path

import posts
import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
DEFAULT = {"text": "", "image": ""}   # chưa khai first_comment thì không bình luận gì
MATCH_EVERY = 30 * 60      # giây giữa 2 lượt khớp bài (mỗi lượt 2 lần gọi Composio, dùng chung cho mọi bài chờ)
GRACE = 3 * 60             # bài hẹn: chờ quá giờ lên bấy nhiêu giây rồi mới bình luận
MAX_TRY = 3


def cfg(pid: str) -> dict:
    p = PRJ.load(pid)
    c = {**DEFAULT, **(p.get("first_comment") or {})}
    c["on"] = bool(p.get("first_comment"))
    c["page"] = str((p.get("publish") or {}).get("fb_page_id") or "")
    c["page_name"] = (p.get("publish") or {}).get("fb_page_name") or ""
    return c


def _state_file(pid: str) -> Path:
    return posts.POSTS / pid / "_fc.json"


def _st(pid: str) -> dict:
    try:
        return json.loads(_state_file(pid).read_text())
    except Exception:
        return {}


def _st_put(pid: str, **kw) -> None:
    s = _st(pid)
    s.update(kw)
    _state_file(pid).parent.mkdir(parents=True, exist_ok=True)
    _state_file(pid).write_text(json.dumps(s, ensure_ascii=False, indent=1))


def _post(pid: str, iid: str) -> dict:
    f = posts.POSTS / pid / iid / "post.json"
    if not f.exists():
        raise ValueError("Không có bài này")
    return json.loads(f.read_text())


def _set(pid: str, iid: str, **kw) -> dict:
    fc = {**(_post(pid, iid).get("fc") or {}), **kw}
    posts._post_set(pid, iid, fc=fc)
    return fc


def _cx(slug: str, args: dict) -> dict:
    import mine
    return mine._cx(slug, args)


def _key(text: str) -> str:
    """Khớp caption: 80 ký tự chữ/số đầu, bỏ dấu cách, hashtag, link (Facebook có thể đổi xuống dòng / rút gọn link)."""
    t = re.sub(r"https?://\S+|#\S+", "", text or "")
    return re.sub(r"[\W_]+", "", t.lower())[:80]


# ───────── bật / tắt (không gọi Composio) ─────────
def queue(pid: str, ids: list[str]) -> dict:
    c = cfg(pid)
    if not c["on"]:
        raise ValueError("Dự án chưa bật bình luận đầu (project.json → first_comment)")
    if not c["page"]:
        raise ValueError("Dự án chưa nối Trang Facebook (project.json → publish.fb_page_id)")
    n = 0
    for iid in ids:
        p = _post(pid, iid)
        if not (p.get("caption") or "").strip():
            continue
        old = p.get("fc") or {}
        if old.get("state") == "xong":
            continue
        _set(pid, iid, state="chờ", on=int(time.time()), err="", tries=0)
        n += 1
    _st_put(pid, last_match=0)   # có bài mới bật: lượt kế khớp ngay
    return {"queued": n}


def cancel(pid: str, iid: str) -> dict:
    p = _post(pid, iid)
    if (p.get("fc") or {}).get("state") == "xong":
        raise ValueError("Bài này đã bình luận rồi")
    posts._post_set(pid, iid, fc={})
    return {"ok": True}


def pending(pid: str) -> list[dict]:
    d = posts.POSTS / pid
    out = []
    if not d.is_dir():
        return out
    for f in sorted(d.glob("*/post.json")):
        try:
            p = json.loads(f.read_text())
        except Exception:
            continue
        if (p.get("fc") or {}).get("state") in ("chờ", "đã khớp", "đang gửi"):
            out.append({**p, "id": f.parent.name})
    return out


# ───────── khớp bài với Facebook ─────────
def match(pid: str, items: list[dict] | None = None) -> dict:
    """2 lượt gọi cho mọi bài đang chờ: bài đã lên + bài hẹn lịch. Ghi fb_id / giờ lên vào fc."""
    c = cfg(pid)
    items = pending(pid) if items is None else items
    live, sched = {}, {}
    r = _cx("FACEBOOK_GET_PAGE_POSTS", {"page_id": c["page"], "limit": 25, "fields": "id,message,created_time,permalink_url"})
    for x in r.get("data") or []:
        k = _key(x.get("message") or "")
        if k:
            live.setdefault(k, x)
    try:
        r = _cx("FACEBOOK_GET_SCHEDULED_POSTS", {"page_id": c["page"], "limit": 70, "fields": "id,message,scheduled_publish_time"})
        for x in r.get("data") or []:
            k = _key(x.get("message") or "")
            if k:
                sched.setdefault(k, x)
    except Exception:
        pass
    _st_put(pid, last_match=int(time.time()))
    out = {}
    for p in items:
        k = _key(p.get("caption") or "")
        if k in live:
            x = live[k]
            out[p["id"]] = _set(pid, p["id"], state="đã khớp", fb_id=str(x["id"]), live=True, url=x.get("permalink_url") or "", at=0)
        elif k in sched:
            x = sched[k]
            fid = str(x["id"])
            fid = fid if "_" in fid else f"{c['page']}_{fid}"
            out[p["id"]] = _set(pid, p["id"], state="đã khớp", fb_id=fid, live=False, at=int(x.get("scheduled_publish_time") or 0))
        else:
            out[p["id"]] = (p.get("fc") or {})
    return out


# ───────── ảnh đính kèm ─────────
def _photo(pid: str, fresh: bool = False) -> str:
    c = cfg(pid)
    if not c["image"]:
        return ""
    img = ROOT / c["image"]
    if not img.is_file():
        raise ValueError(f"Thiếu ảnh bình luận: {c['image']}")
    h = hashlib.sha1(img.read_bytes()).hexdigest()[:12]
    s = _st(pid)
    if not fresh and s.get("photo_id") and s.get("photo_hash") == h:
        return s["photo_id"]
    r = _cx("FACEBOOK_UPLOAD_PHOTOS_BATCH", {"page_id": c["page"], "photos": [str(img)], "published": False})
    pid_ = _find_id(r)
    if not pid_:
        raise RuntimeError("Tải ảnh lên Facebook không trả mã ảnh: " + json.dumps(r, ensure_ascii=False)[:200])
    _st_put(pid, photo_id=pid_, photo_hash=h, photo_t=int(time.time()))
    return pid_


def _find_id(r) -> str:
    """Kết quả tải ảnh lồng nhiều kiểu (data[], results[], body json…): lấy mã ảnh đầu tiên."""
    if isinstance(r, dict):
        for k in ("id", "photo_id"):
            if isinstance(r.get(k), (str, int)) and str(r[k]).strip():
                return str(r[k])
        for v in r.values():
            x = _find_id(v)
            if x:
                return x
    elif isinstance(r, list):
        for v in r:
            x = _find_id(v)
            if x:
                return x
    elif isinstance(r, str) and r.strip().startswith("{"):
        try:
            return _find_id(json.loads(r))
        except Exception:
            return ""
    return ""


# ───────── bình luận ─────────
def comment(pid: str, iid: str) -> dict:
    c = cfg(pid)
    fc = _post(pid, iid).get("fc") or {}
    if not fc.get("fb_id"):
        raise ValueError("Chưa khớp được bài trên Facebook")
    _set(pid, iid, state="đang gửi", t_send=int(time.time()))
    args = {"page_id": c["page"], "object_id": fc["fb_id"], "message": c["text"]}
    try:
        if c["image"]:
            args["attachment_id"] = _photo(pid)
        try:
            r = _cx("FACEBOOK_CREATE_COMMENT", args)
        except RuntimeError as e:
            if "attachment_id" not in args or not re.search(r"attach|photo|image|ảnh", str(e), re.I):
                raise
            args["attachment_id"] = _photo(pid, fresh=True)   # mã ảnh cũ không dùng lại được → tải ảnh mới
            r = _cx("FACEBOOK_CREATE_COMMENT", args)
        cid = str(r.get("id") or _find_id(r) or "")
        return _set(pid, iid, state="xong", comment_id=cid, done=int(time.time()), err="")
    except Exception as e:  # noqa: BLE001
        tries = int(fc.get("tries") or 0) + 1
        msg = " ".join(str(e).split())[:300]
        not_live = re.search(r"not (yet )?published|scheduled|does not exist|unsupported", msg, re.I)
        return _set(pid, iid, state="đã khớp" if (not_live and tries < MAX_TRY * 4) or tries < MAX_TRY else "lỗi", tries=tries, err=msg)


def dry(pid: str, iid: str) -> dict:
    """Kiểm tra không đăng: khớp bài (2 lượt đọc) rồi báo máy sẽ làm gì. Không tải ảnh, không bình luận."""
    c = cfg(pid)
    p = {**_post(pid, iid), "id": iid}
    fc = match(pid, [p]).get(iid) or {}
    img = ROOT / c["image"]
    return {"text": c["text"], "image": c["image"], "image_ok": not c["image"] or img.is_file(), "page": c["page_name"] or c["page"], "fc": fc,
            "photo_cached": bool(_st(pid).get("photo_id")),
            "plan": ("Bài đã lên: bấm Bình luận ngay là gửi (1 lượt)" if fc.get("live") else
                     f"Bài đang hẹn lịch lúc {time.strftime('%H:%M %d/%m', time.localtime(fc['at']))}: máy tự bình luận ~3 phút sau giờ lên" if fc.get("at") else
                     "Chưa thấy bài trên Trang (chưa đăng / chưa hẹn, hoặc caption trên Facebook khác caption trong app)")}


# ───────── chạy nền ─────────
def tick() -> None:
    now = int(time.time())
    for pr in PRJ.registry():
        pid = pr["id"]
        items = pending(pid)
        if not items:
            continue
        c = cfg(pid)
        if not (c["on"] and c["page"]):
            continue
        need = [p for p in items if not (p.get("fc") or {}).get("fb_id")]
        # bài hẹn đã quá giờ nhưng chưa biết đã lên chưa: cứ thử bình luận (bài chưa lên thì Facebook từ chối, lượt sau thử lại)
        if need and now - int(_st(pid).get("last_match") or 0) >= MATCH_EVERY:
            match(pid, need)
            items = pending(pid)
        for p in items:
            fc = p.get("fc") or {}
            if fc.get("state") == "đang gửi" and now - int(fc.get("t_send") or 0) < 600:
                continue
            if fc.get("fb_id") and (fc.get("live") or (fc.get("at") and now >= int(fc["at"]) + GRACE)):
                if fc.get("err") and now - int(fc.get("t_send") or 0) < 15 * 60:   # lần trước lỗi: 15 phút sau mới thử lại
                    continue
                _set(pid, p["id"], t_send=now)
                r = comment(pid, p["id"])
                print(f"💬 Bình luận đầu {pid}/{p['id']}: {r.get('state')} {r.get('err') or ''}", flush=True)


def watch() -> None:
    time.sleep(40)
    while True:
        try:
            tick()
        except Exception as e:  # noqa: BLE001
            print(f"⚠️  Bình luận đầu: {type(e).__name__}: {e}", flush=True)
        time.sleep(120)

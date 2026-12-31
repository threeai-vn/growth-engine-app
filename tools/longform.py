"""YouTube LONG FORM: video dài của kênh đối thủ (tab /videos). Shorts vẫn đi luồng Reels (radar.py).

Bật theo từng dự án: project.json → "long": {"on": true, "scan": 200, "top": 10, "latest": 15, "download": 5, "max_min": 90, "height": 720}
  scan     số video gần nhất đọc lướt (tiêu đề + lượt xem) để xếp hạng
  top      số video NHIỀU LƯỢT XEM NHẤT giữ lại / kênh        latest   số video MỚI NHẤT giữ lại / kênh
  download số video top tự tải MP4 về máy (0 = không tự tải)   max_min  video dài hơn số phút này không tự tải (vẫn bấm tải tay được)
  height   độ phân giải tối đa khi tải (720 cho nhẹ)

Dữ liệu: data/long/<kênh>.json (mỗi kênh 1 file), ảnh + MP4 ở data/media/long_<id>.*, sổ chặn data/long/_hidden.txt.

    .venv/bin/python tools/longform.py scan <dự-án> <link kênh>
    .venv/bin/python tools/longform.py dl <kênh> <id video>
"""
from __future__ import annotations

import json
import re
import shutil
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import radar  # noqa: E402
import project as PRJ  # noqa: E402

LONG = radar.DATA / "long"
MEDIA = radar.MEDIA
DEF = {"scan": 200, "top": 10, "latest": 15, "download": 5, "max_min": 90, "height": 360}   # 16/11/2026: anh dặn tạm chỉ tải chất lượng thấp


def log(s: str) -> None:
    print(s, flush=True)


def cfg(pid: str) -> dict:
    c = PRJ.load(pid).get("long") or {}
    return {**DEF, **{k: v for k, v in c.items() if k in DEF}, "on": bool(c.get("on"))}


def set_on(pid: str, on: bool) -> dict:
    f = PRJ.PROJECTS / pid / "project.json"
    c = json.loads(f.read_text())
    c["long"] = {**DEF, **(c.get("long") or {}), "on": bool(on)}
    f.write_text(json.dumps(c, ensure_ascii=False, indent=2) + "\n")
    return cfg(pid)


def target(link: str) -> tuple[str, str] | None:
    """Link kênh YouTube → (mã kênh, link gốc của kênh không kèm /shorts, /videos)."""
    t = radar.parse_target(link)
    if not t or t[0] != "youtube":
        return None
    return t[1], t[2].rsplit("/", 1)[0]


def safe(handle: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", handle)


def chan_file(handle: str) -> Path:
    return LONG / f"{safe(handle)}.json"


def chan(handle: str) -> dict:
    try:
        return json.loads(chan_file(handle).read_text())
    except Exception:
        return {}


def _save(handle: str, d: dict) -> None:
    LONG.mkdir(parents=True, exist_ok=True)
    tmp = chan_file(handle).with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1))
    tmp.replace(chan_file(handle))


def hidden() -> set[str]:
    f = LONG / "_hidden.txt"
    return {x.strip() for x in f.read_text().splitlines() if x.strip()} if f.exists() else set()


def hide(handle: str, vid: str) -> None:
    """Xoá 1 video khỏi trang + chặn quét lại. MP4 / ảnh dời vào data/.trash/long/, không xoá hẳn."""
    LONG.mkdir(parents=True, exist_ok=True)
    (LONG / "_hidden.txt").write_text("\n".join(sorted(hidden() | {vid})) + "\n")
    with radar.db_lock():
        d = chan(handle)
        if d:
            d["videos"] = [v for v in d.get("videos", []) if v["id"] != vid]
            _save(handle, d)
    trash = radar.DATA / ".trash" / "long"
    for ext in ("mp4", "jpg"):
        src = MEDIA / f"long_{vid}.{ext}"
        if src.is_file():
            trash.mkdir(parents=True, exist_ok=True)
            shutil.move(str(src), str(trash / src.name))


def _thumb(vid: str) -> str | None:
    dest = MEDIA / f"long_{vid}.jpg"
    if dest.exists():
        return f"media/{dest.name}"
    MEDIA.mkdir(parents=True, exist_ok=True)
    for name in ("hq720", "mqdefault"):  # hq720 = 1280×720 không viền đen; kênh cũ không có thì lấy mqdefault
        if radar.http_get(f"https://i.ytimg.com/vi/{vid}/{name}.jpg", dest):
            return f"media/{dest.name}"
    return None


def _detail(url: str) -> dict:
    """Ngày đăng, like, comment, mô tả của 1 video (danh sách kênh chỉ có tiêu đề + lượt xem + thời lượng)."""
    import yt_dlp
    try:
        with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "noprogress": True, "skip_download": True, **radar.yt_auth()}) as ydl:
            d = ydl.extract_info(url, download=False)
        time.sleep(1.5)   # giãn nhịp: mở dồn dập nhiều video là YouTube nghi bot
    except Exception as e:
        log(f"     ⚠️  Không lấy được chi tiết {url} ({type(e).__name__}: {str(e)[:100]})")
        return {}
    out = {"ts": d.get("timestamp"), "likes": d.get("like_count"), "comments": d.get("comment_count"),
           "desc": (d.get("description") or "").strip()[:1500], "duration": d.get("duration")}
    if d.get("view_count"):
        out["views"] = d["view_count"]
    return {k: v for k, v in out.items() if v not in (None, "")}


def scan(pid: str, link: str) -> dict:
    import yt_dlp
    t = target(link)
    if not t:
        log(f"❌ Không phải link kênh YouTube: {link}")
        return {}
    handle, base = t
    c = cfg(pid)
    log(f"YouTube long form @{handle}: đọc {c['scan']} video gần nhất")
    try:
        with yt_dlp.YoutubeDL({"extract_flat": "in_playlist", "playlistend": c["scan"], "quiet": True, "no_warnings": True, "skip_download": True}) as ydl:
            data = ydl.extract_info(base + "/videos", download=False)
    except Exception as e:
        log(f"❌ Lỗi khi lấy danh sách video: {type(e).__name__}: {str(e)[:200]}")
        return {}
    gone = hidden()
    items = []
    for n, e in enumerate(data.get("entries") or []):
        if e and e.get("id") and str(e["id"]) not in gone:
            items.append({"id": str(e["id"]), "url": f"https://www.youtube.com/watch?v={e['id']}", "title": (e.get("title") or "").strip(),
                          "views": e.get("view_count") or 0, "duration": e.get("duration"), "pos": n})
    if not items:
        log("❌ Kênh này không có video dài nào (hoặc YouTube không trả danh sách)")
        return {}
    med = statistics.median([i["views"] for i in items if i["views"]] or [1]) or 1
    for i in items:
        i["outlier"] = round(i["views"] / med, 2)
    top = [i["id"] for i in sorted(items, key=lambda i: i["views"], reverse=True)[:c["top"]]]
    latest = [i["id"] for i in items[:c["latest"]]]
    old = {v["id"]: v for v in chan(handle).get("videos", [])}
    keep = [i for i in items if i["id"] in top or i["id"] in latest]
    keep_ids = {i["id"] for i in keep}
    log(f"  ✅ Quét {len(items)} video · trung vị {int(med):,} lượt xem · giữ top {len(top)} + {len(latest)} mới nhất".replace(",", "."))
    now, recs = int(time.time()), []
    for n, i in enumerate(keep, 1):
        o = old.get(i["id"], {})
        rec = {**o, **i, "handle": handle, "top": i["id"] in top, "rank": top.index(i["id"]) + 1 if i["id"] in top else 0,
               "latest": i["id"] in latest, "first_seen": o.get("first_seen", now), "updated": now}
        if not o.get("ts"):
            log(f"     · {n}/{len(keep)} {i['title'][:60]}")
            rec.update(_detail(i["url"]))
        else:
            rec.update({k: o[k] for k in ("ts", "desc") if o.get(k)})
        rec["thumb"] = o.get("thumb") or _thumb(i["id"])
        recs.append(rec)
    for o in old.values():  # video đã tải MP4 mà giờ rớt khỏi top / mới nhất: vẫn giữ (không mất file anh đã tải)
        if o["id"] not in keep_ids and o.get("file") and o["id"] not in gone:
            recs.append({**o, "top": False, "rank": 0, "latest": False})
    out = {"handle": handle, "base": base, "name": data.get("channel") or data.get("uploader") or handle,
           "followers": data.get("channel_follower_count"), "updated": now, "scanned": len(items), "median": int(med), "videos": recs}
    with radar.db_lock():
        cur = {v["id"]: v for v in chan(handle).get("videos", [])}   # lượt tải chạy song song có thể vừa ghi "file"
        for r in recs:
            for k in ("file", "dl_error"):
                if cur.get(r["id"], {}).get(k) and not r.get(k):
                    r[k] = cur[r["id"]][k]
        _save(handle, out)
    # tự tải MP4 cho vài video top (mỗi video 1 việc riêng trong hàng chờ, không giữ chỗ làn quét)
    import jobs
    busy, q = jobs.active_keys(), 0
    for r in sorted((r for r in recs if r["top"]), key=lambda r: r["rank"])[:c["download"]]:
        if r.get("file") or (r.get("duration") or 0) > c["max_min"] * 60 or dl_key(r["id"]) in busy:
            continue
        jobs.enqueue("longdl", dl_key(r["id"]), handle=handle, id=r["id"], pid=pid, line=f"Tải video dài @{handle}: {r['title'][:50]}")
        q += 1
    if q:
        log(f"  ⬇️  Xếp tải {q} video top (tối đa {c['height']}p)")
    log(f"✅ Xong @{handle}: {len(recs)} video dài")
    return out


def dl_key(vid: str) -> str:
    return "longdl_" + vid


def download(handle: str, vid: str, height: int = 360) -> bool:
    """Tải MP4 của 1 video dài (h264 + aac, tối đa <height>p). Không ném lỗi: lỗi ghi vào dl_error của video."""
    import yt_dlp
    MEDIA.mkdir(parents=True, exist_ok=True)
    dest, err = MEDIA / f"long_{vid}.mp4", ""
    if not dest.exists():
        fmt = (f"bv*[vcodec^=avc1][height<={height}]+ba[ext=m4a]/b[ext=mp4][height<={height}]/bv*[height<={height}]+ba/b[height<={height}]/b")
        try:
            with yt_dlp.YoutubeDL({"outtmpl": str(MEDIA / f"long_{vid}.%(ext)s"), "format": fmt, "merge_output_format": "mp4", "max_filesize": 700 * 2**20,
                                   "quiet": True, "no_warnings": True, "noprogress": True, **radar.yt_auth()}) as ydl:
                ydl.download([f"https://www.youtube.com/watch?v={vid}"])
        except Exception as e:
            err = f"{type(e).__name__}: {str(e)[:200]}"
    ok = dest.exists()
    with radar.db_lock():
        d = chan(handle)
        for v in d.get("videos", []):
            if v["id"] == vid:
                v.pop("dl_error", None)
                if ok:
                    v["file"], v["size"] = f"media/{dest.name}", dest.stat().st_size
                else:
                    v["dl_error"] = err or "Không tải được"
        if d:
            _save(handle, d)
    return ok


def set_field(handle: str, vid: str, **kw) -> None:
    """Ghi vài trường của 1 video (None = bỏ trường đó)."""
    with radar.db_lock():
        d = chan(handle)
        for v in d.get("videos", []):
            if v["id"] == vid:
                for k, x in kw.items():
                    v.pop(k, None) if x is None else v.__setitem__(k, x)
        if d:
            _save(handle, d)


def link_handle(pid: str) -> str:
    """03/12/2026 (anh): video dài thêm theo link từng video (1:1), không qua kênh đối thủ. Gom trong 1 'kênh' riêng của dự án."""
    return "_link_" + safe(pid)


def LINK_KEY(pid: str) -> str:
    return "longadd_" + safe(pid)


def link_ids(text: str) -> list[str]:
    """mọi mã video YouTube trong đoạn dán (watch?v=, youtu.be/, shorts/, live/, embed/); dán dính liền nhiều link vẫn tách được"""
    ids = re.findall(r"(?:[?&]v=|youtu\.be/|/shorts/|/live/|/embed/)([A-Za-z0-9_-]{11})", text or "")
    return list(dict.fromkeys(ids))


def add_links(pid: str, ids: list[str]) -> int:
    """thêm từng video theo link: lấy tiêu đề / kênh / lượt xem / thời lượng, ảnh bìa, rồi xếp tải MP4 như video top"""
    import jobs
    h, c, n = link_handle(pid), cfg(pid), 0
    gone = hidden()
    if set(ids) & gone:   # anh dán lại link video đã xoá trước đây: bỏ chặn
        (LONG / "_hidden.txt").write_text("\n".join(sorted(gone - set(ids))) + "\n")
    for vid in ids:
        url = f"https://www.youtube.com/watch?v={vid}"
        import yt_dlp
        try:
            with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "noprogress": True, "skip_download": True, **radar.yt_auth()}) as ydl:
                d = ydl.extract_info(url, download=False)
        except Exception as e:
            log(f"❌ {vid}: {type(e).__name__}: {str(e)[:150]}"); continue
        now = int(time.time())
        rec = {"id": vid, "url": url, "title": (d.get("title") or "").strip(), "views": d.get("view_count") or 0, "duration": d.get("duration"),
               "ts": d.get("timestamp"), "likes": d.get("like_count"), "comments": d.get("comment_count"), "desc": (d.get("description") or "").strip()[:1500],
               "handle": h, "link": True, "chan_name": d.get("channel") or d.get("uploader") or "", "chan_url": d.get("channel_url") or "",
               "top": False, "rank": 0, "latest": False, "outlier": 0, "thumb": _thumb(vid), "updated": now}
        with radar.db_lock():
            cur = chan(h) or {"handle": h, "name": "🔗 Video theo link", "videos": []}
            old = next((v for v in cur["videos"] if v["id"] == vid), {})
            rec = {**old, **{k: v for k, v in rec.items() if v not in (None, "")}, "first_seen": old.get("first_seen", now)}
            cur["videos"] = [rec] + [v for v in cur["videos"] if v["id"] != vid]
            cur["updated"] = now
            _save(h, cur)
        n += 1
        log(f"✅ {rec['title'][:60]} · {rec['chan_name']}")
        if not rec.get("file") and (rec.get("duration") or 0) <= c["max_min"] * 60 and dl_key(vid) not in jobs.active_keys():
            jobs.enqueue("longdl", dl_key(vid), handle=h, id=vid, pid=pid, line=f"Tải video dài theo link: {rec['title'][:50]}")
        time.sleep(1)
    return n


def listing(handles: list[str]) -> list[dict]:
    gone, out = hidden(), []
    for h in handles:
        for v in chan(h).get("videos", []):
            if v["id"] in gone:
                continue
            x = {**v, "teardown": (LONG / "teardown" / v["id"] / "index.html").is_file()}
            if x.get("file") and not (radar.DATA / x["file"]).is_file():   # 03/12: file đã mất (dọn ổ 01/12) → trang phát qua YouTube thay vì khung đen 404
                x.pop("file", None); x.pop("size", None); x["file_lost"] = True
            out.append(x)
    return out


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["scan"] and len(a) == 3:
        sys.exit(0 if scan(a[1], a[2]) else 1)
    if a[:1] == ["dl"] and len(a) >= 3:
        sys.exit(0 if download(a[1], a[2], int(a[3]) if len(a) > 3 else 360) else 1)
    sys.exit(__doc__)

"""KÊNH CỦA MÌNH: nơi anh nhập thông tin + định hướng nội dung kênh của chính mình cho từng dự án, và máy theo dõi kênh đó theo ngày.

Thông tin anh nhập: projects/<dự-án>/project.json → "mine": {youtube: [...], facebook: [...], about, audience, pillars, goal, goal_n, goal_date, notes}
Số liệu theo dõi:   data/mine/<dự-án>.json → {channels: {<kênh>: {name, followers, videos: [...]}}, history: [{date, <kênh>: {subs, n, views, eng, median}}]}
Ảnh bìa Facebook:   data/mine/<dự-án>/<kênh>/<id>.jpg (link ảnh của Facebook hết hạn sau vài giờ nên phải tải về)
Chỉ đọc số liệu công khai, không đăng nhập: kênh YouTube (tab Videos + Shorts), Trang Facebook (tab Reels + bài đăng trên dòng thời gian).
Mỗi mục có "kind": video | short | reel | post. Bài đăng (post) không có lượt xem, đo bằng tương tác = thích + bình luận + chia sẻ.

    .venv/bin/python tools/mine.py scan <dự-án>
"""
from __future__ import annotations

import json
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import radar  # noqa: E402
import project as PRJ  # noqa: E402
import longform  # noqa: E402

DIR = radar.DATA / "mine"
FIELDS = ("about", "audience", "pillars", "goal", "goal_n", "goal_date", "notes")
KINDS = ("video", "short", "reel", "post")


def _split(links) -> dict:
    """Chia link theo nền tảng: YouTube / Facebook. Link không nhận ra để ở "other"."""
    out = {"youtube": [], "facebook": [], "other": []}
    for x in links or []:
        x = (x or "").strip()
        if not x:
            continue
        t = radar.parse_target(x)
        out[t[0] if t and t[0] in ("youtube", "facebook") else "other"].append(x)
    return out


def info(pid: str) -> dict:
    m = PRJ.load(pid).get("mine") or {}
    sp = _split((m.get("youtube") or []) + (m.get("facebook") or []) + (m.get("links") or []))
    yt, fb = list(dict.fromkeys(sp["youtube"])), list(dict.fromkeys(sp["facebook"]))
    return {"youtube": yt, "facebook": fb, "links": yt + fb, **{k: m.get(k) or "" for k in FIELDS}}


def save(pid: str, d: dict) -> dict:
    f = PRJ.PROJECTS / pid / "project.json"
    c = json.loads(f.read_text())

    def lst(k):
        v = d.get(k) or []
        return [x.strip() for x in (v.split() if isinstance(v, str) else v) if x.strip()][:20]
    sp = _split(lst("youtube") + lst("facebook") + lst("links"))   # dán nhầm ô vẫn về đúng nền tảng
    c["mine"] = {"youtube": list(dict.fromkeys(sp["youtube"])), "facebook": list(dict.fromkeys(sp["facebook"])),
                 **{k: str(d.get(k) or "").strip()[:4000] for k in FIELDS}}
    f.write_text(json.dumps(c, ensure_ascii=False, indent=2) + "\n")
    return info(pid)


def _file(pid: str) -> Path:
    return DIR / f"{pid}.json"


def data(pid: str) -> dict:
    try:
        return json.loads(_file(pid).read_text())
    except Exception:
        return {"channels": {}, "history": []}


def _key(platform: str, handle: str) -> str:
    return handle if platform == "youtube" else f"fb_{handle}"


def link_key(link: str) -> str | None:
    t = radar.parse_target(link)
    return _key(t[0], t[1]) if t and t[0] in ("youtube", "facebook") else None


# ───────── YouTube ─────────
def _list(url: str, n: int) -> tuple[list[dict], dict]:
    import yt_dlp
    try:
        with yt_dlp.YoutubeDL({"extract_flat": "in_playlist", "playlistend": n, "quiet": True, "no_warnings": True, "skip_download": True}) as ydl:
            d = ydl.extract_info(url, download=False)
    except Exception:
        return [], {}
    return [e for e in d.get("entries") or [] if e and e.get("id")], d


def _youtube(link: str) -> tuple[str, dict, list[dict]] | None:
    t = longform.target(link)
    if not t:
        return None
    handle, base = t
    vids, meta = [], {}
    for kind, tab in (("video", "/videos"), ("short", "/shorts")):
        es, m = _list(base + tab, 200)
        meta = meta or m
        vids += [{"id": str(e["id"]), "title": (e.get("title") or "").strip(), "views": e.get("view_count") or 0, "duration": e.get("duration"),
                  "kind": kind, "pos": i, "thumb": f"https://i.ytimg.com/vi/{e['id']}/mqdefault.jpg",
                  "url": ("https://www.youtube.com/shorts/" if kind == "short" else "https://www.youtube.com/watch?v=") + str(e["id"])} for i, e in enumerate(es)]
    if not vids and not meta:
        return None
    return handle, {"platform": "youtube", "handle": handle, "base": base, "name": meta.get("channel") or meta.get("uploader") or handle,
                    "followers": meta.get("channel_follower_count")}, vids


# ───────── Facebook ─────────
_FBJS = """els => els.filter(e => !e.parentElement.closest('[role=article]')).map(e => ({
  t: e.innerText.slice(0, 3000),
  links: [...e.querySelectorAll('a[href]')].map(a => a.href).slice(0, 40),
  imgs: [...e.querySelectorAll('img')].filter(i => i.naturalWidth >= 200 && /scontent|fbcdn/.test(i.src)).map(i => i.src).slice(0, 3)}))"""
_MON = {m: i + 1 for i, m in enumerate("january february march april may june july august september october november december".split())}
_D1 = re.compile(r"(\d{1,2}) ([A-Za-z]+) (\d{4})(?: at (\d{1,2}):(\d\d))?")                       # 13 September 2026 at 20:00
_D2 = re.compile(r"([A-Za-z]+) (\d{1,2}), (\d{4})(?: at (\d{1,2}):(\d\d)\s*([AP]M)?)?", re.I)      # September 13, 2026 at 8:00 PM
_NUM = re.compile(r"^[\d.,]+\s*[KMB]?$", re.I)
_SKIP = {"Like", "Comment", "Share", "Follow", "See more", "…", "Active", "Online status indicator", "All reactions:"}


def _ts(s: str) -> int | None:
    m = _D1.search(s)
    if m and m.group(2).lower() in _MON:
        return int(datetime(int(m.group(3)), _MON[m.group(2).lower()], int(m.group(1)), int(m.group(4) or 12), int(m.group(5) or 0)).timestamp())
    m = _D2.search(s)
    if m and m.group(1).lower() in _MON:
        h = int(m.group(4) or 12)
        if (m.group(6) or "").upper() == "PM" and h < 12:
            h += 12
        return int(datetime(int(m.group(3)), _MON[m.group(1).lower()], int(m.group(2)), h, int(m.group(5) or 0)).timestamp())
    return None


def _fb_article(a: dict, page_name: str) -> dict | None:
    """1 khối bài trên dòng thời gian của Trang → 1 bài đăng (mọi loại: chữ, ảnh, dẫn link, video). Reel đã đọc ở tab Reels nên bỏ."""
    links, text = a.get("links") or [], a.get("t") or ""
    if any(re.search(r"/reel/\d+", h) for h in links):
        return None
    perm = next((h for h in links if re.search(r"story_fbid=|/posts/|/videos/\d+", h)), None) or next((h for h in links if "/photo" in h), None)
    if not perm:
        return None
    m = re.search(r"story_fbid=([\w]+)", perm) or re.search(r"/posts/([\w]+)", perm) or re.search(r"/videos/(\d+)", perm) or re.search(r"fbid=(\d+)", perm)
    if not m:
        return None
    lines = [x.strip() for x in text.split("\n") if x.strip()]
    ts = next((t for t in (_ts(x) for x in lines[:8]) if t), None)
    end = next((i for i, x in enumerate(lines) if x in ("All reactions:", "Like", "Comment")), len(lines))
    start = lines.index("·") + 1 if "·" in lines[:end] else None
    body = lines[start:end] if start is not None else []
    dom = next((i for i, x in enumerate(body) if re.fullmatch(r"[A-Z0-9.-]+\.[A-Z]{2,}", x)), None)   # dòng tên miền của thẻ link: YOUTUBE.COM
    link_title = " ".join(body[dom + 1:dom + 2]) if dom is not None else ""
    cap = " ".join(x for x in (body[:dom] if dom is not None else body) if x not in _SKIP and not re.fullmatch(r"\+\d+", x))
    cap = re.sub(r"…?\s*See more$", "…", cap).strip()
    if not cap:   # bài hệ thống: "… updated their cover photo."
        cap = next((x for x in lines[:5] if page_name and x.startswith(page_name) and len(x) > len(page_name) + 3), "")
    ext = next((h for h in links if "l.facebook.com/l.php" in h), None)
    if ext:
        try:
            ext = urllib.parse.parse_qs(urllib.parse.urlparse(ext).query).get("u", [""])[0].split("&fbclid")[0].split("?fbclid")[0] or None
        except Exception:
            ext = None
    nums = []
    if "All reactions:" in lines:
        i = lines.index("All reactions:")
        for x in lines[i + 1:i + 4]:
            if not _NUM.match(x):
                break
            nums.append(radar.parse_count(x) or 0)

    def word(w):   # "3 comments", "1 share"
        mm = re.search(rf"([\d.,]+\s*[KMB]?)\s+{w}s?\b", text, re.I)
        return radar.parse_count(mm.group(1)) if mm else None
    re_, co, sh = (nums[0] if nums else 0), word("comment"), word("share")
    if co is None and sh is None and len(nums) >= 2:
        co, sh = (nums[1], nums[2]) if len(nums) == 3 else (None, nums[1])
    sub = "link" if ext else "video" if "/videos/" in perm else "photo" if a.get("imgs") and any("/photo" in h for h in links) else "text"
    return {"id": m.group(1), "url": re.split(r"[?&]__cft__", perm)[0], "kind": "post", "sub": sub, "title": cap[:400], "link_title": link_title[:200], "link": ext,
            "ts": ts, "views": None, "reactions": re_, "comments": co or 0, "shares": sh or 0, "eng": re_ + (co or 0) + (sh or 0),
            "duration": None, "thumb_url": (a.get("imgs") or [None])[0]}


def _fb_posts(url: str, limit: int = 40) -> tuple[list[dict], dict]:
    """Mở dòng thời gian của Trang (không đăng nhập), cuộn và lấy các bài đăng + tương tác."""
    from playwright.sync_api import sync_playwright
    found: dict[str, dict] = {}
    meta: dict = {}
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True)
        pg = b.new_page(locale="en-US", viewport={"width": 1280, "height": 1600}, user_agent=radar.UA)
        pg.goto(url, wait_until="domcontentloaded", timeout=60000)
        pg.wait_for_timeout(4500)
        try:
            h1 = pg.query_selector("h1")
            meta["name"] = ((h1.inner_text() if h1 else "") or pg.title().split(" | ")[0]).replace("\xa0", " ").strip()
            fm = re.search(r"([\d.,]+\s*[KMB]?)\s+followers", pg.inner_text("body"), re.I)
            meta["followers"] = radar.parse_count(fm.group(1)) if fm else None
        except Exception:
            pass
        stale = rounds = 0
        while len(found) < limit and stale < 5 and rounds < 45:
            try:
                pg.locator("[aria-label='Close']").first.click(timeout=600)
            except Exception:
                pass
            before = len(found)
            for a in pg.eval_on_selector_all("[role='article']", _FBJS):
                r = _fb_article(a, meta.get("name") or "")
                if r and (r["id"] not in found or (r["thumb_url"] and not found[r["id"]]["thumb_url"])):
                    found[r["id"]] = r
            stale = stale + 1 if len(found) == before else 0
            rounds += 1
            pg.mouse.wheel(0, 2600)
            pg.wait_for_timeout(1300)
        b.close()
    items = list(found.values())[:limit]
    for i, r in enumerate(items):
        r["pos"] = i
    return items, meta


def _facebook(link: str) -> tuple[str, dict, list[dict]] | None:
    """Trang Facebook: tab Reels (lượt xem) + bài đăng trên dòng thời gian (thích, bình luận, chia sẻ), không đăng nhập."""
    t = radar.parse_target(link)
    if not t or t[0] != "facebook":
        return None
    base = f"https://www.facebook.com/profile.php?id={t[1]}" if t[1].isdigit() else f"https://www.facebook.com/{t[1]}"
    reels, m1, posts, m2 = [], {}, [], {}
    try:
        reels, m1 = radar.fetch_facebook(t[2], 60)
    except Exception as e:
        print(f"⚠️  Không đọc được tab Reels {link}: {type(e).__name__}: {str(e)[:120]}", flush=True)
    try:
        posts, m2 = _fb_posts(base)
    except Exception as e:
        print(f"⚠️  Không đọc được bài đăng {link}: {type(e).__name__}: {str(e)[:120]}", flush=True)
    name = m2.get("name") or (m1.get("name") or "").replace("| Facebook", "").strip()
    if not reels and not posts and not name:
        return None
    vids = [{"id": i["id"], "title": "", "views": i.get("views") or 0, "duration": None, "kind": "reel", "pos": n, "thumb_url": i.get("thumb_url"), "url": i["url"]} for n, i in enumerate(reels)]
    return t[1], {"platform": "facebook", "handle": t[1], "base": base, "name": name or t[1], "followers": m2.get("followers") or m1.get("followers")}, vids + posts


def _thumb(pid: str, key: str, iid: str, url: str | None) -> str | None:
    """Tải ảnh bìa Facebook về máy (link gốc hết hạn sau vài giờ)."""
    f = DIR / pid / re.sub(r"[^\w.-]", "_", key) / f"{re.sub(r'[^\w-]', '', iid)[:80]}.jpg"
    rel = f"mine/{pid}/{f.parent.name}/{f.name}"
    if f.exists():
        return rel
    if not url:
        return None
    try:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": radar.UA}), timeout=25).read())
        return rel
    except Exception:
        return None


def _metric(v: dict) -> int:
    return (v.get("eng") if v["kind"] == "post" else v.get("views")) or 0


def scan(pid: str, light: bool = False) -> dict:
    """Đọc lại kênh YouTube và Trang Facebook của mình, ghi mốc số liệu hôm nay.
    light=True (16/12, nút Kéo số mới): chỉ Insights của Trang; kênh công khai, hộp thư, lịch hẹn giữ số của lần quét đầy đủ gần nhất."""
    cur, today, snap, bad, keep = data(pid), time.strftime("%Y-%m-%d"), {}, [], set()
    inf = info(pid)
    if light:
        keep.update(cur["channels"])
    for platform, links in () if light else (("youtube", inf["youtube"]), ("facebook", inf["facebook"])):
        for link in links:
            r = _youtube(link) if platform == "youtube" else _facebook(link)
            if not r:
                bad.append(link)
                k = link_key(link)
                if k:
                    keep.add(k)   # lần này đọc lỗi: giữ số liệu cũ của kênh, không xoá
                continue
            handle, ch, vids = r
            k = _key(platform, handle)
            keep.add(k)
            old = {v["id"]: v for v in (cur["channels"].get(k) or {}).get("videos", [])}
            now = int(time.time())
            for v in vids:
                o = old.get(v["id"], {})
                v["first_seen"] = o.get("first_seen", now)
                same = o.get("day") == today   # quét lại trong cùng ngày: giữ mốc so sánh của ngày trước
                v["prev_views"] = o.get("prev_views") if same else o.get("views")
                v["prev_eng"] = o.get("prev_eng") if same else o.get("eng")
                v["day"] = today
                if platform == "facebook":
                    v["thumb"] = _thumb(pid, k, v["id"], v.pop("thumb_url", None)) or o.get("thumb")
            if platform == "facebook":   # Facebook chỉ cho xem một phần khi chưa đăng nhập: giữ lại mục của các lần quét trước
                have = {v["id"] for v in vids}
                vids += [{**o, "stale": True} for i, o in old.items() if i not in have][:300]
            meds = {}
            for kind in KINDS:
                vals = [_metric(v) for v in vids if v["kind"] == kind and _metric(v)]
                meds[kind] = int(statistics.median(vals)) if vals else 0
            for v in vids:
                v["outlier"] = round(_metric(v) / meds[v["kind"]], 2) if meds[v["kind"]] else None
            main = next((kd for kd in KINDS if any(v["kind"] == kd for v in vids)), "video")
            cur["channels"][k] = {**ch, "key": k, "link": link, "updated": now, "videos": vids, "median": meds[main], "medians": meds, "main": main}
            snap[k] = {"subs": ch.get("followers"), "n": len(vids), "views": sum(v.get("views") or 0 for v in vids),
                       "eng": sum(v.get("eng") or 0 for v in vids), "median": meds[main]}
    try:   # Trang Facebook của dự án qua Insights (số thật, lấy tự động mỗi lần quét)
        r = _fb_page(pid, light)
    except Exception as e:  # noqa: BLE001
        r = None; bad.append(f"Facebook Insights: {str(e)[:160]}")
        keep.update(k for k in cur["channels"] if k.startswith("fbp_"))
    if r:
        k, ch, vids, days = r
        keep.add(k)
        if light:
            o_ = cur["channels"].get(k) or {}
            ch |= {f: o_[f] for f in ("inbox", "upcoming", "merged") if f in o_}
        old = {v["id"]: v for v in (cur["channels"].get(k) or {}).get("videos", [])}
        for v in vids:
            o = old.get(v["id"], {}); same = o.get("day") == today
            v["prev_views"] = o.get("prev_views") if same else o.get("views")
            v["day"] = today
        meds = {}
        for kind in ("reel", "post"):
            vals = [v["views"] for v in vids if v["kind"] == kind and v["views"]]
            meds[kind] = int(statistics.median(vals)) if vals else 0
        for v in vids:
            v["outlier"] = round(v["views"] / meds[v["kind"]], 2) if meds.get(v["kind"]) else None
        med = meds["reel"]
        cur["channels"][k] = {**ch, "key": k, "link": ch["base"], "updated": int(time.time()), "videos": vids, "median": med,
                              "medians": meds, "main": "reel", "daily": days}
        snap[k] = {"subs": ch.get("followers"), "n": len(vids), "views": sum(v["views"] for v in vids), "eng": sum(v["eng"] for v in vids), "median": med}
        hist = {h.get("date"): h for h in cur.get("history", [])}   # điền ngược các ngày trước từ Insights (follow + lượt xem theo ngày)
        for dday, x in days.items():
            if dday != today and x.get("page_follows") is not None:
                h = hist.setdefault(dday, {"date": dday})
                h[k] = {**(h.get(k) or {}), "subs": x.get("page_follows"), "day_views": x.get("page_media_view"), "day_follows": x.get("page_daily_follows_unique")}
        cur["history"] = sorted(hist.values(), key=lambda h: h["date"])
        t = days.get(today) or {}
        snap[k] |= {"day_views": t.get("page_media_view"), "day_follows": t.get("page_daily_follows_unique")}
    cur["channels"] = {k: c for k, c in cur["channels"].items() if k in keep}
    fbp = next((c for k, c in cur["channels"].items() if k.startswith("fbp_")), None)
    if fbp:   # cùng 1 Trang vừa đọc công khai (link anh dán) vừa đọc Insights: gộp làm 1, reel lấy số Insights, bài ảnh lấy từ bản công khai
        for k in [k for k, c in cur["channels"].items() if c.get("platform") == "facebook" and not k.startswith("fbp_") and c.get("name") == fbp.get("name")]:
            fbp["merged"] = cur["channels"][k].get("link")
            del cur["channels"][k]
            for h in cur.get("history", []):
                h.pop(k, None)
            snap.pop(k, None)
    cur["channels"] = dict(sorted(cur["channels"].items(), key=lambda kv: not kv[0].startswith("fbp_")))   # Trang Facebook là kênh chính: lên đầu
    for k, c in cur["channels"].items():   # dữ liệu của bản cũ thiếu vài trường
        c.setdefault("key", k), c.setdefault("platform", "youtube")
    if snap:
        day = next((h for h in cur.get("history", []) if h.get("date") == today), {})
        cur["history"] = [h for h in cur.get("history", []) if h.get("date") != today] + [{**day, "date": today, **snap}]
        cur["history"] = cur["history"][-400:]
    cur["bad"], cur["updated"] = bad, int(time.time())
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = _file(pid).with_suffix(".tmp")
    tmp.write_text(json.dumps(cur, ensure_ascii=False, indent=1))
    tmp.replace(_file(pid))
    return cur


# ───────── Trang Facebook của dự án: số liệu THẬT từ Insights (Composio, chỉ đọc) ─────────
# 23/11/2026: trước đây trang Kênh của mình chỉ đọc YouTube (Facebook chỉ cào được phần công khai).
# Trang đã nối Composio để hẹn giờ đăng (project.json → publish.fb_page_id) nên đọc thẳng Insights: follow theo ngày,
# lượt xem nội dung theo ngày, và từng reel: lượt phát, follow kéo về, cảm xúc, bình luận, chia sẻ, thời gian xem trung bình.
def _cx(slug: str, args: dict) -> dict:
    import schedule
    acc = schedule.fb_account(slug)
    res = schedule._run(["execute", slug, "-d", json.dumps(args, ensure_ascii=False), *(["--account", acc] if acc else [])], timeout=300)
    if isinstance(res, dict) and res.get("storedInFile") and res.get("outputFilePath"):   # kết quả lớn: Composio ghi ra file
        res = json.loads(Path(res["outputFilePath"]).read_text())
    if not isinstance(res, dict) or not res.get("successful"):
        raise RuntimeError(str((res or {}).get("error") if isinstance(res, dict) else res)[:300])
    return res.get("data") or {}


def _our_titles(pid: str) -> dict:
    """id video Facebook → tiêu đề bản của mình (reel hẹn giờ qua app ghi id ở schedule.json)."""
    import studio
    out = {}
    for f in studio.CLONE.glob("*/schedule.json"):
        try:
            s = json.loads(f.read_text()); fid = str((s.get("fb") or {}).get("id") or "")
            if fid and s.get("pid") == pid:
                out[fid] = (f.parent.name, (json.loads((f.parent / "publish.json").read_text()).get("title") if (f.parent / "publish.json").exists() else ""))
        except Exception:
            pass
    return out


def _ts_fb(x: str | None) -> int | None:
    if not x:
        return None
    try:
        return int(datetime.strptime(x[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=__import__("datetime").timezone.utc).timestamp())
    except Exception:
        return None


def _fmt_guess(title: str) -> str:
    """Dạng video đoán theo tiêu đề (bài không đăng qua app nên không có format.txt). Cùng id với video_formats.json."""
    t = (title or "").lower()
    if re.search(r"podcast", t):
        return "podcast"
    if re.search(r"songs?|sing[- ]along|lyrics|karaoke|bài hát|歌", t):
        return "song"
    return "video"


def _fb_page(pid: str, light: bool = False) -> tuple[str, dict, list[dict], dict] | None:
    pub = PRJ.load(pid).get("publish") or {}
    page = str(pub.get("fb_page_id") or "")
    if not page:
        return None
    k = f"fbp_{page}"
    since = time.strftime("%Y-%m-%d", time.localtime(time.time() - 89 * 86400))
    days: dict = {}
    for mets in ("page_follows,page_daily_follows_unique,page_daily_unfollows_unique,page_media_view,page_post_engagements,page_video_views,page_actions_post_reactions_total",
                 "page_total_media_view_unique"):   # tách 2 lượt: gộp chung metric "unique" hay bị trả rỗng
        try:
            d = _cx("FACEBOOK_GET_PAGE_INSIGHTS", {"page_id": page, "since": since, "until": time.strftime("%Y-%m-%d"), "period": "day", "metrics": mets})
        except Exception:
            if "page_follows" in mets:
                raise
            continue
        for m in (d.get("data") if isinstance(d, dict) else d) or []:
            for v in m.get("values") or []:
                # end_time = 0h giờ Thái Bình Dương của ngày HÔM SAU → số của ngày trước đó
                day = time.strftime("%Y-%m-%d", time.gmtime(time.mktime(time.strptime(v["end_time"][:10], "%Y-%m-%d")) - 86400 + 43200))
                days.setdefault(day, {})[m["name"]] = v.get("value")
    ours = _our_titles(pid)
    try:
        import publish as PUB
    except Exception:
        PUB = None
    def fmt_of(key: str, title: str) -> str:
        if key and PUB:
            try:
                f = PUB.format_of(key)
                if f:
                    return f
            except Exception:
                pass
        return _fmt_guess(title)

    vids = []
    reels, after = [], None
    for _ in range(10):   # tối đa ~1000 reel
        a = {"page_id": page, "limit": 100, "fields": "id,title,description,created_time,length,permalink_url,picture,video_insights"}
        if after:
            a["after"] = after
        r = _cx("FACEBOOK_LIST_PAGE_REELS", a)
        reels += r.get("data") or []
        after = ((r.get("paging") or {}).get("cursors") or {}).get("after")
        if not after or not (r.get("paging") or {}).get("next"):
            break
    for i, x in enumerate(reels):
        m = {y["name"]: (y.get("values") or [{}])[0].get("value") for y in (x.get("video_insights") or {}).get("data") or []}
        sa, rx = m.get("post_video_social_actions") or {}, m.get("post_video_likes_by_reaction_type") or {}
        key, t2 = ours.get(str(x["id"]), ("", ""))
        title = t2 or x.get("title") or (x.get("description") or "").split("\n")[0].split(" #")[0][:140]
        reac = sum(v for v in rx.values() if isinstance(v, (int, float)))
        rg = m.get("post_video_retention_graph") or {}
        ret = [round(rg[k], 4) for k in sorted(rg, key=lambda z: int(z))] if isinstance(rg, dict) else []
        vids.append({"replays": m.get("fb_reels_replay_count") or 0, "first_plays": m.get("blue_reels_play_count") or 0,
                     "view_time": round((m.get("post_video_view_time") or 0) / 1000), "ret": ret,
                     "reac_types": {k.replace("REACTION_", "").lower(): v for k, v in rx.items()},
                     "id": str(x["id"]), "kind": "reel", "pos": i, "title": title, "ts": _ts_fb(x.get("created_time")), "duration": x.get("length"),
                     "url": "https://www.facebook.com" + (x.get("permalink_url") or f"/reel/{x['id']}/"), "views": m.get("fb_reels_total_plays") or 0,
                     "follows": m.get("post_video_followers") or 0, "reactions": reac, "comments": sa.get("COMMENT", 0), "shares": sa.get("SHARE", 0),
                     "eng": reac + sa.get("COMMENT", 0) + sa.get("SHARE", 0), "avg_watch": round((m.get("post_video_avg_time_watched") or 0) / 1000, 1),
                     "key": key, "fmt": fmt_of(key, title), "thumb": _thumb(pid, k, str(x["id"]), x.get("picture"))})
    have = {v["id"] for v in vids}
    posts, after = [], None
    for _ in range(5):   # bài ảnh / bài viết (bài video đã có ở phần reel)
        a = {"page_id": page, "limit": 100, "fields": "id,message,created_time,full_picture,permalink_url,status_type,shares,"
             "reactions.summary(true).limit(0),comments.summary(true).limit(100){message,created_time,like_count},"
             "insights.metric(post_media_view,post_total_media_view_unique,post_clicks),attachments{target{id}}"}
        if after:
            a["after"] = after
        try:
            r = _cx("FACEBOOK_GET_PAGE_POSTS", a)
        except Exception:
            break
        posts += r.get("data") or []
        after = ((r.get("paging") or {}).get("cursors") or {}).get("after")
        if not after or not (r.get("paging") or {}).get("next"):
            break
    byid = {v["id"]: v for v in vids}
    comments = []   # bình luận của người xem (không lưu tên người), để đọc người xem đang hỏi gì
    def _cm(x, item):
        out = []
        for c in ((x.get("comments") or {}).get("data") or []):
            msg = (c.get("message") or "").strip()
            if msg:
                out.append({"ts": _ts_fb(c.get("created_time")), "msg": msg[:400], "likes": c.get("like_count") or 0,
                            "on": item["id"] if item else str(x["id"]), "on_title": (item or {}).get("title", "")})
        return out
    for i, x in enumerate(posts):
        tgt = str((((x.get("attachments") or {}).get("data") or [{}])[0].get("target") or {}).get("id") or "")
        if (x.get("status_type") or "") in ("added_video",) or str(x["id"]).split("_")[-1] in have or tgt in have:
            comments += _cm(x, byid.get(tgt) or byid.get(str(x["id"]).split("_")[-1]))
            continue
        m = {y["name"]: (y.get("values") or [{}])[0].get("value") for y in (x.get("insights") or {}).get("data") or []}
        reac = ((x.get("reactions") or {}).get("summary") or {}).get("total_count") or 0
        com = ((x.get("comments") or {}).get("summary") or {}).get("total_count") or 0
        sh = (x.get("shares") or {}).get("count") or 0
        msg = (x.get("message") or "").strip()
        title = msg.split("\n")[0].split(" #")[0][:140]
        vids.append({"id": str(x["id"]), "kind": "post", "pos": 1000 + i, "title": title, "ts": _ts_fb(x.get("created_time")),
                     "url": x.get("permalink_url") or "", "views": m.get("post_media_view") or 0, "reach": m.get("post_total_media_view_unique"),
                     "clicks": m.get("post_clicks"), "reactions": reac, "comments": com, "shares": sh, "eng": reac + com + sh,
                     "fmt": "photo", "thumb": _thumb(pid, k, str(x["id"]), x.get("full_picture"))})
        comments += _cm(x, vids[-1])
    comments.sort(key=lambda c: -(c["ts"] or 0))
    # Tin nhắn Trang: chỉ đếm số cuộc trò chuyện theo ngày có tin mới (không lưu tên, không lưu nội dung)
    inbox, after = {}, None
    try:
        for _ in range(0 if light else 40):
            a = {"page_id": page, "limit": 25}
            if after:
                a["after"] = after
            r = _cx("FACEBOOK_GET_PAGE_CONVERSATIONS", a)
            for c in r.get("data") or []:
                t = _ts_fb(c.get("updated_time"))
                if t:
                    d0 = time.strftime("%Y-%m-%d", time.localtime(t))
                    inbox[d0] = inbox.get(d0, 0) + 1
            after = ((r.get("paging") or {}).get("cursors") or {}).get("after")
            if not after or not (r.get("paging") or {}).get("next"):
                break
    except Exception:
        pass
    try:
        info = _cx("FACEBOOK_GET_PAGE_DETAILS", {"page_id": page, "fields": "id,name,fan_count,followers_count,talking_about_count,category"})
    except Exception:
        info = {}
    upcoming = []   # lịch sắp đăng: bài hẹn trên Facebook + reel app đã hẹn (schedule.json)
    try:
        # 07/12: mặc định chỉ 25 bài; Meta trả tối đa ~70 (lớn hơn thì trả rỗng), không phân trang
        r = {} if light else _cx("FACEBOOK_GET_SCHEDULED_POSTS", {"page_id": page, "limit": 70, "fields": "id,message,scheduled_publish_time,created_time"})
        for x in r.get("data") or []:
            t = x.get("scheduled_publish_time") or _ts_fb(x.get("created_time"))
            ti = (x.get("message") or "").split("\n")[0][:120]
            upcoming.append({"ts": int(t) if t else None, "title": ti, "kind": "post", "id": x.get("id"), "fmt": _fmt_guess(ti)})
    except Exception:
        pass
    try:   # podcast hẹn qua Meta / tools/pod_sched.py: nhật ký đủ mọi tập, kể cả tập ngoài 70 bài Meta trả về
        pl = radar.DATA / "podcast" / pid / "_fb_sched.json"
        if pl.is_file():
            have_ts = {u["ts"] for u in upcoming}
            eps = {}
            for f in (radar.DATA / "podcast" / pid).glob("*/ep.json"):
                e = json.loads(f.read_text()); dd = e.get("date") or {}
                if dd.get("iso"):
                    eps[dd["iso"] + (":s" if dd.get("greet") == "morning" else ":t")] = e.get("title") or ""
            from datetime import datetime as _D, timedelta as _T, timezone as _Z
            for k0, v0 in json.loads(pl.read_text()).items():
                if v0.get("missed"):
                    continue
                y_, m_, d_ = map(int, k0[:10].split("-"))
                at = int(_D(y_, m_, d_, 0 if k0.endswith(":s") else 21, 30, tzinfo=_Z(_T(hours=7))).timestamp())
                if at > time.time() and at not in have_ts:
                    upcoming.append({"ts": at, "title": (v0.get("title") or eps.get(k0) or k0)[:120], "kind": "reel", "fmt": "podcast", "src": "podcast"})
    except Exception:
        pass
    try:
        import studio
        now = time.time()
        for f in studio.CLONE.glob("*/schedule.json"):
            sj = json.loads(f.read_text())
            if sj.get("pid") == pid and (sj.get("fb") or {}).get("ok") and (sj.get("at") or 0) > now:
                pj = f.parent / "publish.json"
                upcoming.append({"ts": int(sj["at"]), "title": (json.loads(pj.read_text()).get("title") if pj.exists() else f.parent.name)[:120], "kind": "reel", "key": f.parent.name})
    except Exception:
        pass
    upcoming.sort(key=lambda x: x.get("ts") or 0)
    last = days[max(days)] if days else {}
    ch = {"platform": "facebook", "handle": page, "base": f"https://www.facebook.com/{page}", "name": pub.get("fb_page_name") or page,
          "followers": info.get("followers_count") or last.get("page_follows"), "source": "insights", "upcoming": upcoming,
          "comments": comments[:300], "inbox": inbox, "talking": info.get("talking_about_count"), "category": info.get("category")}
    return k, ch, vids, days


def rivals(pid: str, handles: list[str]) -> list[dict]:
    """Số liệu video dài của các kênh đối thủ YouTube (đã quét ở Long form) để đặt cạnh kênh mình."""
    out = []
    for h in handles:
        c = longform.chan(h)
        if c:
            out.append({"handle": h, "name": c.get("name") or h, "followers": c.get("followers"), "median": c.get("median"), "scanned": c.get("scanned")})
    return sorted(out, key=lambda c: -(c.get("followers") or 0))


def state(pid: str, comp_handles: list[str]) -> dict:
    inf = info(pid)
    D = data(pid)
    merged = {c.get("merged"): k for k, c in (D.get("channels") or {}).items() if c.get("merged")}   # link FB đã gộp vào Trang đọc qua Insights
    return {"info": inf, "keys": {x: merged.get(x) or link_key(x) for x in inf["links"]}, **D, "rivals": rivals(pid, comp_handles)}


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["scan"] and len(a) == 2:
        r = scan(a[1])
        print({h: len(c["videos"]) for h, c in r["channels"].items()}, r.get("bad"))
        sys.exit(0)
    sys.exit(__doc__)

#!/usr/bin/env python3
"""Growth Engine — lấy video tốt nhất của đối thủ (Instagram / TikTok / YouTube Shorts) về 1 chỗ.

Cách chạy:
    ./radar                      # quét mọi link trong competitors.txt
    ./radar https://tiktok.com/@abc   # quét nhanh 1 link
    ./radar --top 15 --scan 60   # lấy 15 video tốt nhất / kênh, quét 60 video gần nhất
    ./radar --no-download        # không tải mp4, chỉ xem bằng link gốc

Điểm "Viral x" = chỉ số của video ÷ trung vị chỉ số của chính kênh đó.
  - TikTok / YouTube / Instagram (có login): chỉ số = lượt xem
  - Instagram không login: chỉ số = likes + 3 × comments (IG giấu view khi chưa login)
"""
from __future__ import annotations

import argparse
import contextlib
import fcntl
import json
import os
import re
import statistics
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
MEDIA = DATA / "media"
DB_PATH = DATA / "db.json"
COMPETITORS = ROOT / "competitors.txt"

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"


def log(msg: str) -> None:
    print(msg, flush=True)


# ---------------------------------------------------------------- parse input
def parse_target(raw: str) -> tuple[str, str, str] | None:
    """Trả về (platform, handle, url chuẩn) từ 1 dòng nhập."""
    s = raw.strip()
    if not s or s.startswith("#"):
        return None
    if "instagram.com" in s:
        m = re.search(r"instagram\.com/([A-Za-z0-9._]+)", s)
        if m and m.group(1) not in ("reel", "p", "reels", "stories"):
            return "instagram", m.group(1), f"https://www.instagram.com/{m.group(1)}/"
    if "facebook.com" in s or "fb.com" in s:
        m = re.search(r"profile\.php\?id=(\d+)", s)
        if m:
            return "facebook", m.group(1), f"https://www.facebook.com/profile.php?id={m.group(1)}&sk=reels_tab"
        m = re.search(r"(?:facebook|fb)\.com/(?:pg/)?([A-Za-z0-9.\-]+)", s)
        if m and m.group(1) not in ("reel", "watch", "share", "groups", "people"):
            return "facebook", m.group(1), f"https://www.facebook.com/{m.group(1)}/reels/"
    if "tiktok.com" in s:
        m = re.search(r"tiktok\.com/@([A-Za-z0-9._-]+)", s)
        if m:
            return "tiktok", m.group(1), f"https://www.tiktok.com/@{m.group(1)}"
    if "youtube.com" in s or "youtu.be" in s:
        m = re.search(r"youtube\.com/(@[^/?#\s]+|channel/[A-Za-z0-9_-]+|c/[^/?#\s]+|user/[^/?#\s]+)", s)
        if m:
            base = f"https://www.youtube.com/{m.group(1)}"
            tab = "videos" if s.rstrip("/").endswith("/videos") else "shorts"
            return "youtube", m.group(1).lstrip("@"), f"{base}/{tab}"
    log(f"  ⚠️  Không nhận ra link: {s}")
    return None


# ---------------------------------------------------------------- fetchers
def fetch_instagram(handle: str, scan: int, session_user: str | None) -> tuple[list[dict], dict]:
    import instaloader

    L = instaloader.Instaloader(
        download_pictures=False, download_videos=False, download_video_thumbnails=False,
        save_metadata=False, quiet=True, user_agent=None,
    )
    if session_user:
        try:
            L.load_session_from_file(session_user)
            log(f"  🔑 Dùng session Instagram của @{session_user}")
        except FileNotFoundError:
            log(f"  ⚠️  Chưa có session cho @{session_user}. Chạy: .venv/bin/instaloader -l {session_user}")
    profile = instaloader.Profile.from_username(L.context, handle)
    info = {"followers": profile.followers, "name": profile.full_name}
    items: list[dict] = []
    seen = 0
    try:
        for post in profile.get_posts():
            seen += 1
            if seen > scan * 2:  # bài ảnh cũng tính vào lượt duyệt
                break
            if not post.is_video:
                continue
            views = post.video_play_count or post.video_view_count
            caption = post.caption or ""
            items.append({
                "id": post.shortcode,
                "url": f"https://www.instagram.com/reel/{post.shortcode}/",
                "caption": caption[:500],
                "ts": int(post.date_utc.replace(tzinfo=timezone.utc).timestamp()),
                "views": views,
                "likes": post.likes,
                "comments": post.comments,
                "shares": None,
                "duration": post.video_duration,
                "thumb_url": post.url,
                "video_url": post.video_url,
                "pinned": bool(getattr(post, "is_pinned", False)),
            })
            if len(items) >= scan:
                break
    except Exception as e:  # IG hay chặn khi phân trang lúc chưa login
        log(f"  ⚠️  Instagram dừng giữa chừng ({type(e).__name__}): giữ {len(items)} video đã lấy")
    mark_pinned(items)
    return items, info


def mark_pinned(items: list[dict]) -> None:
    """Bài ghim nằm đầu danh sách nhưng cũ hơn các bài phía sau → đánh dấu ghim."""
    for idx, it in enumerate(items[:5]):
        later = [x["ts"] for x in items[idx + 1:] if x.get("ts")]
        if it.get("ts") and later and it["ts"] < max(later):
            it["pinned"] = True


def parse_count(text: str | None) -> int | None:
    """'25K' → 25000, '1.2M' → 1200000, '1,234' → 1234."""
    if not text:
        return None
    m = re.search(r"([\d.,]+)\s*([KMB])?", text.replace(" ", " "), re.I)
    if not m:
        return None
    num, suf = m.group(1), (m.group(2) or "").upper()
    if suf:
        val = float(num.replace(",", "."))
    else:
        val = float(num.replace(",", "").replace(".", ""))
    return int(val * {"": 1, "K": 1e3, "M": 1e6, "B": 1e9}[suf])


def fetch_facebook(url: str, scan: int) -> tuple[list[dict], dict]:
    """Mở tab Reels của Page bằng Chrome headless, cuộn để lấy reel + lượt xem."""
    from playwright.sync_api import sync_playwright

    found: dict[str, dict] = {}
    info: dict = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(locale="en-US", viewport={"width": 1280, "height": 1600}, user_agent=UA)
        page.goto(url, wait_until="domcontentloaded", timeout=60000)
        page.wait_for_timeout(4000)
        try:
            info["name"] = page.title().split(" Reels")[0].split(" | ")[0]
            if info["name"].strip(" |") in ("", "Facebook"):   # 25/12/2026: Trang dạng profile.php có title "| Facebook", tên thật nằm ở h1
                h1 = page.locator("h1").first
                info["name"] = h1.inner_text(timeout=2000).replace("\xa0", " ").strip() or info["name"]
            body = page.inner_text("body")
            fm = re.search(r"([\d.,]+\s*[KMB]?)\s+followers", body, re.I)
            info["followers"] = parse_count(fm.group(1)) if fm else None
        except Exception:
            pass
        stale = 0
        while len(found) < scan and stale < 4:
            try:  # đóng popup "See more on Facebook"
                page.locator("[aria-label='Close']").first.click(timeout=800)
            except Exception:
                pass
            rows = page.eval_on_selector_all(
                "a[href*='/reel/']",
                "els => els.map(e => ({h: e.getAttribute('href'), t: e.innerText, img: (e.querySelector('img')||{}).src || null}))")
            before = len(found)
            for r in rows:
                m = re.search(r"/reel/(\d+)", r["h"] or "")
                if m and m.group(1) not in found:
                    found[m.group(1)] = r
            stale = stale + 1 if len(found) == before else 0
            page.mouse.wheel(0, 2500)
            page.wait_for_timeout(1500)
        browser.close()
    items = []
    for rid, r in list(found.items())[:scan]:
        items.append({
            "id": rid, "url": f"https://www.facebook.com/reel/{rid}",
            "caption": "", "ts": None, "views": parse_count(r["t"]),
            "likes": None, "comments": None, "shares": None, "duration": None,
            "thumb_url": r["img"], "video_url": None, "pinned": False,
        })
    return items, info


def enrich_facebook(item: dict, key: str, download: bool) -> dict:
    """Lấy caption, ngày đăng, reactions (+ tải mp4) cho 1 reel FB qua yt-dlp."""
    import yt_dlp

    opts = {"quiet": True, "no_warnings": True, "noprogress": True,
            "outtmpl": str(MEDIA / f"{key}.%(ext)s"),
            "format": "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b", "merge_output_format": "mp4"}
    out: dict = {}
    try:
        with yt_dlp.YoutubeDL({**opts, **yt_auth(item["url"])}) as ydl:
            d = ydl.extract_info(item["url"], download=download)
    except Exception as e:
        log(f"     ⚠️  Không lấy được chi tiết {item['url']} ({type(e).__name__})")
        return out
    title = d.get("title") or ""
    rm = re.search(r"([\d.,]+\s*[KMB]?)\s+reactions", title, re.I)
    cm = re.search(r"([\d.,]+\s*[KMB]?)\s+comments", title, re.I)
    out.update({
        "caption": (d.get("description") or title.split(" | ")[1] if " | " in title else title)[:500],
        "ts": d.get("timestamp"), "duration": d.get("duration"),
        "likes": parse_count(rm.group(1)) if rm else d.get("like_count"),
        "comments": parse_count(cm.group(1)) if cm else d.get("comment_count"),
    })
    if (MEDIA / f"{key}.mp4").exists():
        out["file"] = f"media/{key}.mp4"
    return out


YT_MAX_SEC = 180   # dài hơn thế là video dài, thuộc luồng Long form (tools/longform.py), không tải ở đây
YT_FORMAT = "bv*[vcodec^=avc1][height<=1920]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b"  # h264 + aac: trình duyệt nào cũng phát được


def enrich_youtube(item: dict, key: str, download: bool) -> dict:
    """Lấy ngày đăng, thời lượng, like, comment, mô tả (+ tải mp4) cho 1 Short / video YouTube qua yt-dlp.
    Danh sách kênh (quét nhanh) chỉ có tiêu đề + lượt xem, nên video top cần bước này, giống enrich_facebook."""
    import yt_dlp

    opts = {"quiet": True, "no_warnings": True, "noprogress": True, "outtmpl": str(MEDIA / f"{key}.%(ext)s"),
            "format": YT_FORMAT, "merge_output_format": "mp4", "max_filesize": 300 * 2**20}
    out: dict = {}
    try:
        with yt_dlp.YoutubeDL({**opts, **yt_auth(item["url"])}) as ydl:
            d = ydl.extract_info(item["url"], download=False)
            # Luồng này chỉ dành cho Shorts / video ngắn để bóc nội dung và clone: video dài hơn YT_MAX_SEC không tải (16/11/2026: từng tải nhầm bản dài 6 GB làm đầy ổ đĩa)
            if download and 0 < (d.get("duration") or 0) <= YT_MAX_SEC:
                ydl.download([item["url"]])
    except Exception as e:
        log(f"     ⚠️  Không lấy được chi tiết {item['url']} ({type(e).__name__}: {str(e)[:120]})")
        return out
    title, desc = (d.get("title") or "").strip(), (d.get("description") or "").strip()
    out.update({"caption": (title + ("\n" + desc if desc and desc != title else ""))[:500], "ts": d.get("timestamp"),
                "duration": d.get("duration"), "likes": d.get("like_count"), "comments": d.get("comment_count")})
    if d.get("view_count"):
        out["views"] = d["view_count"]
    if (MEDIA / f"{key}.mp4").exists():
        out["file"] = f"media/{key}.mp4"
    return out


ENRICH = {"facebook": enrich_facebook, "youtube": enrich_youtube}  # nền tảng mà danh sách kênh thiếu ngày đăng / like / thời lượng


def yt_auth(url: str = "youtube.com") -> dict:
    """Tuỳ chọn yt-dlp để dùng đăng nhập YouTube trong trình duyệt của anh (YouTube đòi đăng nhập khi nghi máy là bot).
    Bật / tắt ở data/yt_login.json: {"on": true, "browser": "chrome", "profile": "Default"}. Chỉ áp cho link YouTube,
    và chỉ cho các lượt mở TỪNG VIDEO (tải MP4, lấy chi tiết, phụ đề); đọc danh sách kênh vẫn không đăng nhập."""
    if "youtube.com" not in url and "youtu.be" not in url:
        return {}
    try:
        c = json.loads((DATA / "yt_login.json").read_text())
    except Exception:
        return {}
    if not c.get("on"):
        return {}
    browser, profile = c.get("browser") or "chrome", c.get("profile") or None
    if browser == "chrome" and not _chrome_cookies_ok(profile):
        return {}   # macOS chặn đọc thư mục Chrome: tải không đăng nhập thay vì hỏng cả lượt (25/11/2026)
    return {"cookiesfrombrowser": (browser, profile, None, None)}


def _chrome_cookies_ok(profile: str | None) -> bool:
    """Tiến trình này có thật sự đọc được file cookie của Chrome không (thiếu quyền macOS thì yt-dlp báo 'could not find chrome cookies database')."""
    root = Path.home() / "Library/Application Support/Google/Chrome"
    base = root / (profile or "Default")
    for f in (base / "Network/Cookies", base / "Cookies"):
        try:
            with f.open("rb") as h:
                h.read(1)
            return True
        except OSError:
            continue
    return False


def fetch_ytdlp_list(url: str, scan: int) -> tuple[list[dict], dict]:
    import yt_dlp

    opts = {"extract_flat": "in_playlist", "playlistend": scan, "quiet": True,
            "no_warnings": True, "skip_download": True}
    with yt_dlp.YoutubeDL(opts) as ydl:
        data = ydl.extract_info(url, download=False)
    items = []
    for e in data.get("entries") or []:
        if not e:
            continue
        thumbs = e.get("thumbnails") or []
        thumb = thumbs[-1]["url"] if thumbs else None
        vid = str(e.get("id"))
        is_yt = "youtube" in url
        if is_yt:
            thumb = f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
            link = f"https://www.youtube.com/shorts/{vid}" if url.endswith("/shorts") else f"https://www.youtube.com/watch?v={vid}"
        else:
            link = e.get("url") or e.get("webpage_url")
        items.append({
            "id": vid,
            "url": link,
            "caption": (e.get("description") or e.get("title") or "")[:500],
            "ts": e.get("timestamp"),
            "views": e.get("view_count"),
            "likes": e.get("like_count"),
            "comments": e.get("comment_count"),
            "shares": e.get("repost_count"),
            "duration": e.get("duration"),
            "thumb_url": thumb,
            "video_url": None,
            "pinned": False,
        })
    mark_pinned(items)
    info = {"followers": data.get("channel_follower_count"), "name": data.get("channel") or data.get("uploader")}
    return items, info


# ---------------------------------------------------------------- scoring
def score(items: list[dict]) -> str:
    """Gắn metric + outlier cho từng video. Trả về tên metric đã dùng."""
    has_views = sum(1 for i in items if i.get("views")) >= max(1, len(items) // 2)
    metric_name = "views" if has_views else "engagement"
    for i in items:
        if has_views:
            i["metric"] = i.get("views") or 0
        else:
            i["metric"] = (i.get("likes") or 0) + 3 * (i.get("comments") or 0)
    base = [i["metric"] for i in items if not i["pinned"] and i["metric"] > 0] or [1]
    med = statistics.median(base) or 1
    for i in items:
        i["outlier"] = round(i["metric"] / med, 2)
        i["metric_name"] = metric_name
    return metric_name


# ---------------------------------------------------------------- downloads
def http_get(url: str, dest: Path) -> bool:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
            while chunk := r.read(1 << 16):
                f.write(chunk)
        return dest.stat().st_size > 1000
    except Exception:
        dest.unlink(missing_ok=True)
        return False


def download_thumb(item: dict, key: str) -> str | None:
    dest = MEDIA / f"{key}.jpg"
    if dest.exists():
        return f"media/{dest.name}"
    if item.get("thumb_url") and http_get(item["thumb_url"], dest):
        return f"media/{dest.name}"
    return None


def download_video(item: dict, key: str) -> str | None:
    dest = MEDIA / f"{key}.mp4"
    if dest.exists():
        return f"media/{dest.name}"
    # IG: instaloader đã có link mp4 trực tiếp
    if item.get("video_url") and http_get(item["video_url"], dest):
        return f"media/{dest.name}"
    import yt_dlp

    opts = {
        "outtmpl": str(MEDIA / f"{key}.%(ext)s"),
        "format": "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
        "merge_output_format": "mp4",
        "quiet": True, "no_warnings": True, "noprogress": True,
    }
    try:
        with yt_dlp.YoutubeDL({**opts, **yt_auth(item["url"])}) as ydl:
            ydl.download([item["url"]])
    except Exception as e:
        log(f"     ⚠️  Không tải được {item['url']} ({type(e).__name__})")
        return None
    return f"media/{dest.name}" if dest.exists() else None


# ---------------------------------------------------------------- db + viewer
HIDDEN_PATH = DATA / "hidden.json"   # reel anh đã xoá: {key: giây}. Quét lại không đưa vào db nữa, trang không hiện nữa.


def hidden() -> dict:
    try:
        return json.loads(HIDDEN_PATH.read_text())
    except Exception:
        return {}


def hide(keys: list[str], on: bool = True) -> dict:
    """Thêm / bỏ reel khỏi sổ chặn (ghi trong khoá db để nhiều tiến trình không đè nhau)."""
    with db_lock():
        h = hidden()
        for k in keys:
            if on:
                h[k] = int(time.time())
            else:
                h.pop(k, None)
        tmp = HIDDEN_PATH.with_name(f"hidden.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(h, ensure_ascii=False, indent=1))
        tmp.replace(HIDDEN_PATH)
    return h


def load_db() -> dict:
    if DB_PATH.exists():
        return json.loads(DB_PATH.read_text())
    return {"accounts": {}, "videos": {}}


def save_db(db: dict) -> None:
    tmp = DB_PATH.with_name(f"db.{os.getpid()}.tmp")  # ghi ra file tạm rồi đổi tên: tiến trình khác không bao giờ đọc phải file dở
    tmp.write_text(json.dumps(db, ensure_ascii=False, indent=1))
    tmp.replace(DB_PATH)


@contextlib.contextmanager
def db_lock():
    """Khoá db.json giữa mọi tiến trình (máy chủ, thợ, nhiều lượt quét song song). Chỉ giữ khoá lúc đọc-sửa-ghi, không giữ lúc tải video."""
    DATA.mkdir(parents=True, exist_ok=True)
    with open(DATA / "db.lock", "w") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)


def update_db(fn) -> dict:
    """Đọc db mới nhất → fn(db) sửa tại chỗ → ghi, tất cả trong khoá. Dùng thay cho load_db() … save_db() cách xa nhau."""
    with db_lock():
        db = load_db()
        fn(db)
        save_db(db)
    return db


def viewer_data(db: dict) -> dict:
    """Dữ liệu trang Video ngắn (bản React gọi GET /api/videos_data)."""
    gone = hidden()
    return {"accounts": db["accounts"], "videos": [v for k, v in db["videos"].items() if k not in gone],
            "generated": datetime.now().strftime("%d/%m/%Y %H:%M")}


# ---------------------------------------------------------------- main
def run(targets: list[str], scan: int, top: int, download: bool, ig_session: str | None) -> None:
    MEDIA.mkdir(parents=True, exist_ok=True)
    db = load_db()
    parsed = [t for t in (parse_target(x) for x in targets) if t]
    if not parsed:
        log("Chưa có link đối thủ nào. Thêm link vào competitors.txt (mỗi dòng 1 link).")
        return
    now = int(time.time())
    for n, (platform, handle, url) in enumerate(parsed, 1):
        acc_key = f"{platform}:{handle}"
        log(f"\n[{n}/{len(parsed)}] {platform} @{handle}")
        try:
            if platform == "instagram":
                items, info = fetch_instagram(handle, scan, ig_session)
            elif platform == "facebook":
                items, info = fetch_facebook(url, scan)
            else:
                items, info = fetch_ytdlp_list(url, scan)
        except Exception as e:
            if platform == "youtube" and "does not have a shorts tab" in str(e):  # kênh chỉ có video dài: không phải lỗi
                log("  ✅ Kênh này không có Shorts (chỉ có video dài)")
                continue
            log(f"  ❌ Lỗi khi lấy dữ liệu: {type(e).__name__}: {str(e)[:200]}")
            continue
        if not items:
            log("  ❌ Không lấy được video nào")
            continue
        metric_name = score(items)
        best = sorted(items, key=lambda i: i["outlier"], reverse=True)[:top]
        best_ids = {i["id"] for i in best}
        log(f"  ✅ Quét {len(items)} video · xếp theo {metric_name} · lấy top {len(best)}")
        acc_rec = {"platform": platform, "handle": handle, "url": url,
                   "followers": info.get("followers"), "name": info.get("name"),
                   "metric_name": metric_name, "scanned": len(items), "updated": now}
        recs: dict[str, dict] = {}
        gone = hidden()
        for i in items:
            key = f"{platform}_{handle}_{i['id']}".replace("/", "_")
            if key in gone:  # reel anh đã xoá: không tải, không ghi lại vào db
                continue
            old = db["videos"].get(key, {})
            rec = {**old, **{k: v for k, v in i.items() if k not in ("video_url",)},
                   "key": key, "platform": platform, "account": acc_key, "handle": handle,
                   "top": i["id"] in best_ids or old.get("top", False),
                   "first_seen": old.get("first_seen", now), "updated": now}
            if platform in ENRICH:  # danh sách kênh FB / YouTube không có ngày, like, thời lượng (FB còn thiếu caption) → giữ dữ liệu cũ
                for f in ("caption", "ts", "likes", "comments", "duration"):
                    if old.get(f) and (not i.get(f) or (f == "caption" and old.get("ts"))):
                        rec[f] = old[f]
            if rec["top"]:
                rec["thumb"] = old.get("thumb") or download_thumb(i, key)
                if platform in ENRICH and (not old.get("ts") or (download and not old.get("file"))):
                    if download:
                        log(f"     ⬇️  {i['outlier']}x  {i['url']}")
                    rec.update(ENRICH[platform](i, key, download))
                elif download and not old.get("file"):
                    log(f"     ⬇️  {i['outlier']}x  {i['url']}")
                    rec["file"] = download_video(i, key)
            recs[key] = rec
        # Quét 1 kênh mất vài phút; trong lúc đó máy chủ / thợ có thể đã ghi db (bài tự lên plan, video dán link…).
        # Đọc lại db mới nhất rồi chỉ chèn phần của kênh này, không ghi đè cả file bằng bản cũ.
        db = update_db(lambda d: (d["accounts"].__setitem__(acc_key, acc_rec), d["videos"].update({k: r for k, r in recs.items() if k not in hidden()})))
    log("\n🎬 Xong! Xem ở trang Video ngắn của app.")


def main() -> None:
    ap = argparse.ArgumentParser(description="Growth Engine — video tốt nhất của đối thủ về 1 chỗ")
    ap.add_argument("links", nargs="*", help="Link trang đối thủ (bỏ trống = đọc competitors.txt)")
    ap.add_argument("--scan", type=int, default=40, help="Số video gần nhất cần quét / kênh (mặc định 40)")
    ap.add_argument("--top", type=int, default=10, help="Số video tốt nhất giữ lại / kênh (mặc định 10)")
    ap.add_argument("--no-download", action="store_true", help="Không tải mp4 về máy")
    ap.add_argument("--ig-session", default=None, help="Username IG đã login bằng instaloader -l (để có lượt xem)")
    a = ap.parse_args()
    if a.links[:1] == ["serve"]:  # Clone Studio: bóc nội dung → clone → render
        sys.path.insert(0, str(ROOT / "tools"))
        import server
        server.serve(int(a.links[1]) if len(a.links) > 1 else 8765)
        return
    targets = a.links or (COMPETITORS.read_text().splitlines() if COMPETITORS.exists() else [])
    run(targets, a.scan, a.top, not a.no_download, a.ig_session)


if __name__ == "__main__":
    main()

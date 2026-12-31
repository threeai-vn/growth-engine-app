"""Tìm đối thủ theo hashtag Facebook.

Facebook chỉ hiện đủ bài trong hashtag khi đã đăng nhập, nên Growth Engine có 1 hồ sơ Chrome riêng
(data/.fb-profile, chỉ nằm trên máy này). Anh tự đăng nhập 1 lần (khuyên dùng nick phụ):
    .venv/bin/python tools/hashtag.py login
Quét 1 hashtag → data/hashtag/<tag>.json (reel + các Page đang dùng hashtag đó):
    .venv/bin/python tools/hashtag.py scan animation --scan 80
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import radar  # noqa: E402

PROFILE = radar.DATA / ".fb-profile"
MARK = PROFILE / ".logged_in"
OUT = radar.DATA / "hashtag"


def log(m: str) -> None:
    print(m, flush=True)


def clean_tag(t: str) -> str:
    return re.sub(r"[^\w]", "", t.strip().lstrip("#"), flags=re.UNICODE).lower()


def logged_in() -> dict:
    return json.loads(MARK.read_text()) if MARK.exists() else {}


def _ctx(p, headless: bool):
    """Cùng 1 hồ sơ Chrome cho lúc đăng nhập (có cửa sổ) và lúc quét (ẩn), dùng đúng user-agent lúc đăng nhập."""
    PROFILE.mkdir(parents=True, exist_ok=True)
    ua = logged_in().get("ua") if headless else None
    return p.chromium.launch_persistent_context(
        str(PROFILE), channel="chrome", headless=headless, locale="en-US",
        viewport={"width": 1280, "height": 1500}, user_agent=ua or None)


def login(timeout: int = 600) -> None:
    """Mở cửa sổ Chrome thật, anh tự đăng nhập; tự đóng khi thấy đã vào được."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        ctx = _ctx(p, headless=False)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto("https://www.facebook.com/login", wait_until="domcontentloaded")
        log("Cửa sổ Chrome đã mở: anh đăng nhập Facebook trong đó (nên dùng nick phụ).")
        t0 = time.time()
        while time.time() - t0 < timeout:
            c = {x["name"]: x["value"] for x in ctx.cookies("https://www.facebook.com")}
            if c.get("c_user"):
                page.wait_for_timeout(2500)
                ua = page.evaluate("navigator.userAgent").replace("HeadlessChrome", "Chrome")
                MARK.write_text(json.dumps({"uid": c["c_user"], "t": int(time.time()), "ua": ua}))
                log("✅ Đã đăng nhập. Đóng cửa sổ.")
                break
            if not ctx.pages:
                break
            time.sleep(2)
        else:
            log("❌ Hết 10 phút mà chưa đăng nhập.")
        ctx.close()
    if not MARK.exists():
        sys.exit(1)


SKIP = re.compile(r"facebook\.com/(reel|reels|hashtag|watch|photo|photos|groups|stories|share|events|search|login|help|"
                  r"policies|privacy|l\.php|ads|business|marketplace|gaming|friends|notifications|messages|bookmarks|"
                  r"settings|saved|memories|video|videos|story\.php|permalink\.php|home\.php|me)(/|\?|$)")

JS = r"""
(skipSrc) => {
  const SKIP = new RegExp(skipSrc);
  const prof = /facebook\.com\/(profile\.php\?id=\d+|people\/[^/]+\/\d+|[A-Za-z0-9.\-]+\/?(\?|$))/;
  const out = [];
  for (const a of document.querySelectorAll("a[href*='/reel/'], a[href*='/videos/'], a[href*='watch/?v=']")) {
    const m = a.href.match(/\/reel\/(\d+)|\/videos\/(?:[^/?]+\/)?(\d{6,})|[?&]v=(\d+)/);
    if (!m) continue;
    let el = a, author = null, box = a;
    for (let i = 0; i < 14 && el && !author; i++) {
      el = el.parentElement; if (!el) break; box = el;
      for (const b of el.querySelectorAll("a[href]")) {
        const h = b.href, t = (b.innerText || b.getAttribute("aria-label") || "").trim();
        if (!t || t.length > 70 || SKIP.test(h) || !prof.test(h)) continue;
        author = {href: h.split("&__")[0].split("?__")[0], name: t.split("\n")[0]}; break;
      }
    }
    const txt = (box.innerText || "").slice(0, 600);
    out.push({id: m[1] || m[2] || m[3], href: a.href.split("?")[0], text: (a.innerText || "").slice(0, 300),
              box: txt, img: (a.querySelector("img") || box.querySelector("img") || {}).src || null, author});
  }
  return out;
}
"""


def norm_page(href: str) -> tuple[str, str, str] | None:
    t = radar.parse_target(href)
    return t if t and t[0] == "facebook" else None


def scan(tag: str, n: int = 80) -> dict:
    from playwright.sync_api import sync_playwright
    tag = clean_tag(tag)
    if not tag:
        raise SystemExit("Hashtag trống")
    if not logged_in():
        log("❌ Chưa đăng nhập Facebook cho Growth Engine. Bấm 'Đăng nhập Facebook' trên trang Hashtag trước.")
        sys.exit(2)
    found: dict[str, dict] = {}
    urls = [f"https://www.facebook.com/hashtag/{urllib.parse.quote(tag)}",
            f"https://www.facebook.com/search/reels/?q=%23{urllib.parse.quote(tag)}"]
    with sync_playwright() as p:
        ctx = _ctx(p, headless=True)
        page = ctx.new_page()
        for u in urls:
            log(f"Mở {u}")
            page.goto(u, wait_until="domcontentloaded", timeout=60000)
            page.wait_for_timeout(4500)
            if "login" in page.url:
                MARK.unlink(missing_ok=True)
                log("❌ Facebook đã đăng xuất phiên của Growth Engine. Đăng nhập lại.")
                sys.exit(2)
            stale, before_src = 0, len(found)
            while len(found) - before_src < n and stale < 5:
                try:
                    rows = page.evaluate(JS, SKIP.pattern)
                except Exception:
                    rows = []
                before = len(found)
                for r in rows:
                    old = found.get(r["id"])
                    if not old or (r["author"] and not old.get("author")):
                        found[r["id"]] = r
                stale = stale + 1 if len(found) == before else 0
                log(f"  {len(found)} video · cuộn tiếp…")
                page.mouse.wheel(0, 2200)
                page.wait_for_timeout(1700)  # cuộn chậm cho giống người, tránh bị chặn
        ctx.close()

    # video chưa rõ chủ: hỏi yt-dlp (tối đa 20, chậm nhưng chắc)
    miss = [r for r in found.values() if not (r["author"] and norm_page(r["author"]["href"]))][:20]
    if miss:
        import yt_dlp
        log(f"Tra chủ của {len(miss)} video còn thiếu…")
        with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "skip_download": True}) as ydl:
            for r in miss:
                try:
                    d = ydl.extract_info(f"https://www.facebook.com/reel/{r['id']}", download=False)
                    u = d.get("uploader_url") or d.get("channel_url") or (
                        f"https://www.facebook.com/profile.php?id={d['uploader_id']}" if d.get("uploader_id") else None)
                    if u:
                        r["author"] = {"href": u, "name": d.get("uploader") or ""}
                    r["views"] = d.get("view_count")
                    r["caption"] = (d.get("description") or "")[:300]
                except Exception:
                    pass

    reels, pages = [], {}
    cur = {(c[0], c[1]) for c in (radar.parse_target(l) for l in (radar.COMPETITORS.read_text().splitlines()
                                                                   if radar.COMPETITORS.exists() else [])
                                  if l.strip() and not l.strip().startswith("#")) if c}
    for r in found.values():
        vm = re.search(r"([\d.,]+\s*[KMB]?)\s*(?:views|lượt xem)", (r["text"] + " " + r["box"]), re.I)
        views = r.get("views") or (radar.parse_count(vm.group(1)) if vm else None)
        pg = norm_page(r["author"]["href"]) if r.get("author") else None
        rec = {"id": r["id"], "url": f"https://www.facebook.com/reel/{r['id']}", "thumb": r["img"], "views": views,
               "caption": r.get("caption") or r["box"][:300], "page": pg[1] if pg else None}
        reels.append(rec)
        if not pg:
            continue
        k = pg[1]
        P = pages.setdefault(k, {"handle": k, "url": pg[2], "name": r["author"]["name"], "reels": 0, "views": 0,
                                 "thumbs": [], "is_competitor": ("facebook", k) in cur})
        P["reels"] += 1
        P["views"] += views or 0
        if r["img"] and len(P["thumbs"]) < 4:
            P["thumbs"].append(r["img"])
    res = {"tag": tag, "fetched": int(time.time()), "reels": reels,
           "pages": sorted(pages.values(), key=lambda x: (-x["reels"], -x["views"]))}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{tag}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    log(f"✅ #{tag}: {len(reels)} video · {len(pages)} Page")
    return res


if __name__ == "__main__":
    if sys.argv[1:2] == ["login"]:
        login()
    elif sys.argv[1:2] == ["scan"]:
        k = int(sys.argv[sys.argv.index("--scan") + 1]) if "--scan" in sys.argv else 80
        scan(sys.argv[2], k)
    else:
        print(__doc__)

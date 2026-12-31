"""Bài đăng Facebook (ảnh 4:5 + caption) của từng dự án, tách khỏi luồng Reels.

    .venv/bin/python tools/posts.py render <dự án> [<mã bài> …]   # vẽ lại ảnh (bỏ mã = mọi bài)
    .venv/bin/python tools/posts.py list <dự án>
    .venv/bin/python tools/posts.py scan <dự án> [<link Trang> …]  # quét bài ảnh của đối thủ (bỏ link = mọi đối thủ bài đăng)

Mỗi bài: data/posts/<dự án>/<mã>/post.json (nội dung + caption) → image.png, vẽ bằng khuôn projects/<dự án>/post/post.html.
Khuôn nhận __SPEC__ (post.json), __MAI__ (ảnh nhân vật brand/mai_ai.png, base64), __FONTS__. Concept: projects/<dự án>/skills/facebook-post.md.
"""
from __future__ import annotations

import base64
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
POSTS = DATA / "posts"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SIZE = (1080, 1350)


def pdir(pid: str) -> Path:
    return ROOT / "projects" / pid


def template(pid: str) -> Path:
    return pdir(pid) / "post" / "post.html"


def _shot(html: str, out: Path, size: tuple[int, int] | None = None) -> None:
    size = size or SIZE
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "post.html"
        page.write_text(html)
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                        "--force-device-scale-factor=1", f"--window-size={size[0]},{size[1]}", "--virtual-time-budget=6000",
                        f"--user-data-dir={tmp}/chrome", f"--screenshot={out}", f"file://{page}"],
                       capture_output=True, timeout=120)
    if not out.exists():
        raise RuntimeError("Không chụp được ảnh bài đăng")


def images(d: Path) -> list[Path]:
    """Ảnh của 1 bài: image.png (bài 1 ảnh) hoặc image-1.png … image-N.png (tài liệu nhiều trang)."""
    multi = sorted(d.glob("image-*.png"), key=lambda p: int(p.stem.split("-")[1]))
    return multi or ([d / "image.png"] if (d / "image.png").exists() else [])


# Tối ưu cho điện thoại: ảnh 1080 hiện ~390pt trên Facebook điện thoại (chữ còn ~36%), nên mỗi trang ít mục để chữ đủ to.
# Trang nhiều mục hơn được chia đều sang trang sau lúc vẽ; post.json giữ nguyên như Claude viết.
MOBILE_MAX = {"table": 7, "pairs": 5, "grid": 9, "compare": 2}


def mobile_pages(spec: dict) -> dict:
    pages = spec.get("pages")
    if not pages:
        return spec
    out = []
    for pg in pages:
        rows, mx = pg.get("rows") or [], MOBILE_MAX.get(pg.get("layout"), 0)
        if not mx or len(rows) <= mx:
            out.append(pg)
            continue
        k = -(-len(rows) // mx)
        base, extra, i0 = len(rows) // k, len(rows) % k, 0
        for j in range(k):
            m = base + (1 if j < extra else 0)
            out.append({**pg, "rows": rows[i0:i0 + m], "start": (pg.get("start") or 1) + i0})
            i0 += m
    if len(out) >= 2 and not spec.get("nocover"):   # (truyện tranh, tình huống: trang 1 tự là bìa) bài nhiều ảnh: ảnh đầu hiện to nhất trên Facebook → thêm ẢNH BÌA hook (khuôn tự vẽ từ tiêu đề + từ mẫu)
        out = [{"layout": "cover"}] + out
    return {**spec, "pages": out}


def _album_items(spec: dict) -> tuple[str, list]:
    """Chọn đề cho ảnh thử thách: 9 từ ngắn (1–2 chữ, rải đều cả album) hoặc ≤ 5 câu ngắn nếu album là câu."""
    words, sents = [], []
    for pg in spec.get("pages") or []:
        for r in pg.get("rows") or []:
            if isinstance(r, dict):
                words += [c[:3] for c in r.get("chars") or [] if c and len(str(c[0])) <= 2]
            elif isinstance(r, list) and r and r[0]:
                pairs = [r[:3], r[3:6]] if pg.get("layout") == "pairs" and len(r) >= 6 else [r[:3]]
                for q in pairs:
                    n = len(str(q[0]).strip("。？！?!，, "))
                    (words if n <= 2 else sents if n <= 8 else []).append(q)
    pick = lambda a, k: [a[round(i * (len(a) - 1) / max(1, k - 1))] for i in range(k)] if len(a) >= k else a
    if len(words) >= 9:
        seen, out = set(), []
        for q in pick(words, len(words)):
            if q[0] not in seen:
                seen.add(q[0]); out.append(q)
        return "words", pick(out, 9) if len(out) >= 9 else out[:9]
    return ("sents", pick(sents, 5)) if len(sents) >= 3 else ("", [])


def album_pages(pid: str, spec: dict) -> dict:
    """ĐỊNH DẠNG ALBUM (06/12/2026): bìa → ảnh 2 thử thách + theo dõi → trang học → ảnh cuối đáp án + lưu + theo dõi.
    Chỉ bật khi khuôn của dự án có vẽ 'challenge'; bài có "noalbum": true giữ kiểu cũ."""
    pages = spec.get("pages") or []
    if spec.get("noalbum") or len(pages) < 3 or pages[0].get("layout") != "cover" or "function challenge" not in template(pid).read_text():
        return spec
    if spec.get("thu"):   # 24/12/2026: thử thách soạn sẵn, nhiều kiểu (kieu: mot, chon, noi, trong, sap, diem), xem post/hsk/lam.py
        ch = {"layout": "challenge", "mode": "words", **spec["thu"]}
    else:
        mode, items = _album_items(spec)
        if not items:
            return spec
        ch = {"layout": "challenge", "mode": mode, "items": items}
    return {**spec, "pages": [pages[0], ch, *pages[1:], {**ch, "layout": "end"}]}


def _base(pid: str) -> str:
    tpl = template(pid)
    if not tpl.exists():
        raise RuntimeError(f"Dự án {pid} chưa có khuôn bài đăng (projects/{pid}/post/post.html)")
    mai = pdir(pid) / "brand" / "mai_ai.png"
    return (tpl.read_text().replace("__MAI__", base64.b64encode(mai.read_bytes()).decode() if mai.exists() else "")
            .replace("__FONTS__", str(DATA / "fonts")))


def render(pid: str, post_id: str) -> list[Path]:
    d = POSTS / pid / post_id
    spec = json.loads((d / "post.json").read_text())
    base = _base(pid)
    for old in images(d):
        old.unlink()
    spec = album_pages(pid, mobile_pages(spec))
    n = len(spec.get("pages") or [])
    drawn = "album" if any(p.get("layout") == "challenge" for p in spec.get("pages") or []) else ""
    if json.loads((d / "post.json").read_text()).get("drawn", "") != drawn:
        _post_set(pid, post_id, drawn=drawn)
    if not n:
        _shot(base.replace("__SPEC__", json.dumps(spec, ensure_ascii=False)), d / "image.png")
    for i in range(n):
        _shot(base.replace("__SPEC__", json.dumps({**spec, "_page": i}, ensure_ascii=False)), d / f"image-{i + 1}.png")
    return images(d)


def listing(pid: str) -> dict:
    """Danh sách bài đăng + bộ nhận diện của dự án (cho trang posts.html)."""
    out = []
    for f in sorted((POSTS / pid).glob("*/post.json")):
        try:
            s = json.loads(f.read_text())
        except Exception:
            continue
        imgs = [f"posts/{pid}/{f.parent.name}/{p.name}?t={int(p.stat().st_mtime)}" for p in images(f.parent)]
        due = s.get("fb_sched_at") or s.get("manual_at")
        if due and due <= time.time() and not s.get("posted"):   # hẹn tay đã tới giờ → Facebook đã đăng
            s = {**s, "posted": True, "posted_at": due}
        if s.get("drawn") == "album" and imgs:
            s = {**s, "format": "album"}   # ảnh đang có được vẽ theo định dạng ALBUM (bìa + thử thách + đáp án), xem album_pages()
        out.append({"created": int(f.stat().st_mtime), "posted": False, **s, "id": f.parent.name, "image": imgs[0] if imgs else "", "images": imgs})
    out.sort(key=lambda p: (p.get("status") == "mẫu", p.get("kind") != "sheet", -(f.stat().st_mtime if (f := POSTS / pid / p["id"] / "post.json").exists() else 0)))
    brand = []
    src = pdir(pid) / "brand"
    if src.is_dir():
        dst = POSTS / pid / "_brand"
        dst.mkdir(parents=True, exist_ok=True)
        for p in sorted(src.glob("*.png")):
            if p.name.startswith(("xem-thu", "mai_ai")):
                continue
            q = dst / p.name
            if not q.exists() or q.stat().st_mtime < p.stat().st_mtime:
                shutil.copy2(p, q)
            brand.append({"name": p.name, "url": f"posts/{pid}/_brand/{p.name}?t={int(p.stat().st_mtime)}", "path": str(p)})
    concept = pdir(pid) / "skills" / "facebook-post.md"
    return {"posts": out, "brand": brand, "has_template": template(pid).exists(), "concept": concept.read_text() if concept.exists() else "", "competitors": comp_list(pid),
            "composer": composer_url(pid), "can_pin": bool(pin_cfg(pid)), "page": page_info(pid)}


def page_info(pid: str) -> dict:
    """Tên Trang + logo cho khung xem trước điện thoại (08/12/2026): lấy đúng bộ nhận diện brand/identity.json
    (logo.file nằm trong brand/sources/), không có thì brand/avatar*.png, cuối cùng là tên dự án không logo."""
    try:
        prj = PRJ_load(pid)
    except Exception:
        prj = {}
    name, src = prj.get("channel") or prj.get("name") or pid, None
    bd = pdir(pid) / "brand"
    try:
        idt = json.loads((bd / "identity.json").read_text())
        f = (idt.get("logo") or {}).get("file") or ""
        if f and (bd / "sources" / f).is_file():
            src = bd / "sources" / f
    except Exception:
        pass
    if not src:
        av = sorted(bd.glob("avatar*.png")) if bd.is_dir() else []
        src = av[0] if av else None
    url = ""
    if src:
        dst = POSTS / pid / "_brand" / ("_page-logo" + src.suffix)
        if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
            dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(src, dst)
        url = f"posts/{pid}/_brand/{dst.name}?t={int(src.stat().st_mtime)}"
    return {"name": name, "avatar": url, "handle": re.sub(r"[^a-z0-9]", "", urllib.parse.unquote(((prj.get("mine") or {}).get("facebook") or [""])[0]).rstrip("/").rsplit("/", 1)[-1].lower()) or pid.replace("-", "")}


def composer_url(pid: str) -> str:
    """Không tự mở trang Facebook nào (anh tự mở). Để rỗng = tắt; điền link nếu sau này muốn app mở giúp."""
    return ""


def PRJ_load(pid: str) -> dict:
    sys.path.insert(0, str(ROOT / "tools"))
    import project as PRJ
    return PRJ.load(pid)


def reveal_selected(folder: Path, ext: str = "png") -> None:
    """Finder hiện thư mục bài với ảnh CHỌN SẴN để kéo một lần. Dùng lại 1 cửa sổ: nếu cửa sổ Finder phía trước đang ở
    trong ~/Downloads (thư mục bài đăng) thì chuyển nó sang bài mới, không mở thêm cửa sổ. Cửa sổ khác của anh không đụng."""
    dl = str(Path.home() / "Downloads") + "/"
    script = ['tell application "Finder"', "activate", f'set f to (POSIX file "{folder}" as alias)', "set reuse to false",
              "if (count of Finder windows) > 0 then",
              "  try", f'    if (POSIX path of (target of Finder window 1 as alias)) starts with "{dl}" then set reuse to true', "  end try",
              "end if",
              "if reuse then", "  set target of Finder window 1 to f",
              "else", "  open f", "end if",
              f'select (every file of f whose name extension is "{ext}")', "end tell"]
    try:
        r = subprocess.run(["osascript", *sum((["-e", s] for s in script), [])], capture_output=True, timeout=8)
        if r.returncode == 0:
            return
    except Exception:
        pass
    subprocess.run(["open", str(folder)], capture_output=True)


# ------------------------------------------------------------------ đối thủ của BÀI ĐĂNG (tách khỏi đối thủ reel)
def comp_file(pid: str) -> Path:
    return pdir(pid) / "post-competitors.txt"


def _norm(raw: str) -> str:
    """Nhận link Trang Facebook / Instagram (hoặc tên trang trần), trả link gọn; sai thì ValueError."""
    u = raw.strip().strip("<>\"'")
    if not u:
        raise ValueError(raw)
    if not re.match(r"https?://", u):
        if re.fullmatch(r"@?[\w.\-]{3,}", u):
            u = "https://www.facebook.com/" + u.lstrip("@")
        else:
            u = "https://" + u
    m = urllib.parse.urlparse(u)
    host = m.netloc.lower().removeprefix("www.").removeprefix("m.").removeprefix("web.")
    if host not in ("facebook.com", "fb.com", "instagram.com"):
        raise ValueError(raw)
    q = urllib.parse.parse_qs(m.query)
    if host != "instagram.com" and m.path.rstrip("/") == "/profile.php" and q.get("id"):
        return f"https://www.facebook.com/profile.php?id={q['id'][0]}"
    seg = [x for x in m.path.split("/") if x]
    if not seg or seg[0] in ("reel", "watch", "share", "photo", "photo.php", "groups", "p", "stories"):
        raise ValueError(raw)
    return f"https://www.{'instagram.com' if host == 'instagram.com' else 'facebook.com'}/{seg[0]}"


def comp_list(pid: str) -> list[dict]:
    f = comp_file(pid)
    out = []
    for line in (f.read_text().splitlines() if f.exists() else []):
        u = line.strip()
        if u and not u.startswith("#"):
            name = urllib.parse.parse_qs(urllib.parse.urlparse(u).query).get("id", [u.rstrip("/").rsplit("/", 1)[-1]])[0]
            out.append({"url": u, "name": name, "platform": "instagram" if "instagram.com" in u else "facebook",
                        "open": u + ("/photos" if "facebook.com" in u and "profile.php" not in u else "")})
    return out


def comp_add(pid: str, raws: list[str]) -> dict:
    have = [c["url"] for c in comp_list(pid)]
    added, dup, bad = [], [], []
    for r in raws:
        try:
            u = _norm(r)
        except ValueError:
            bad.append(r.strip())
            continue
        (dup if u in have or u in added else added).append(u)
    if added:
        f = comp_file(pid)
        f.write_text("\n".join(have + added) + "\n")
    return {"added": added, "dup": dup, "bad": bad, "list": comp_list(pid)}


def comp_del(pid: str, url: str) -> dict:
    keep = [c["url"] for c in comp_list(pid) if c["url"] != url]
    comp_file(pid).write_text("\n".join(keep) + ("\n" if keep else ""))
    return {"list": comp_list(pid)}


# ------------------------------------------------------------------ QUÉT bài ảnh của đối thủ (Facebook, không đăng nhập)
SCAN = "_scan"
_JS = """els => els.filter(e => !e.parentElement.closest('[role=article]')).map(e => ({
  t: e.innerText.slice(0, 1500),
  links: [...e.querySelectorAll('a[href]')].map(a => a.href).filter(h => /photo|\\/posts\\/|permalink|story_fbid|\\/reel\\/|\\/videos\\//.test(h)).slice(0, 12),
  imgs: [...e.querySelectorAll('img')].filter(i => i.naturalWidth >= 300 && /scontent|fbcdn/.test(i.src)).map(i => i.src).slice(0, 5)}))"""
_NUM = re.compile(r"^[\d.,]+\s*[KMB]?$", re.I)
_DATE = re.compile(r"(January|February|March|April|May|June|July|August|September|October|November|December)", re.I)


def scan_dir(pid: str) -> Path:
    return POSTS / pid / SCAN


def _parse_article(a: dict) -> dict | None:
    """1 khối bài trên dòng thời gian → bài ẢNH (bỏ reel / video / bài không ảnh)."""
    links, text = a.get("links") or [], a.get("t") or ""
    photo = [h for h in links if re.search(r"/photo(\.php)?[/?]|/posts/|permalink|story_fbid", h)]
    if not photo or not a.get("imgs") or any("/reel/" in h or "/videos/" in h for h in links) or re.search(r"\d:\d\d / \d+:\d\d", text):
        return None
    h = photo[0]
    m = re.search(r"set=pcb\.(\d+)", h) or re.search(r"/posts/([\w]+)", h) or re.search(r"story_fbid=([\w]+)", h) or re.search(r"fbid=(\d+)", h)
    if not m:
        return None
    lines = [x.strip() for x in text.split("\n")]
    cap, nums, date = [], [], ""
    if "All reactions:" in lines:
        i = lines.index("All reactions:")
        for x in lines[i + 1:i + 4]:
            if not _NUM.match(x):
                break
            nums.append(x)
        j = lines.index("·") + 1 if "·" in lines[:i] else 0
        cap = [x for x in lines[j:i] if x and x not in ("See more", "…", "Follow") and not x.startswith("+")]
    for x in lines[:6]:
        if _DATE.search(x):
            date = x
            break
    more = next((int(x[1:]) for x in lines if re.fullmatch(r"\+\d+", x)), 0)
    return {"id": m.group(1), "url": h.split("&__cft__")[0].split("?__cft__")[0], "caption": " ".join(cap)[:600], "date": date,
            "nums": nums, "img_urls": a["imgs"], "n_images": len(a["imgs"]) + more}


def _sig(r: dict) -> str:
    """dấu nhận 1 bài ảnh bất kể mã: Facebook đổi mã pfbid mỗi lần quét (03/12/2026: 1 bài bị lưu thành 15 bài).
    = vân ảnh đầu (aHash 12×15), thiếu ảnh thì ngày + đầu caption. Gọi trong phạm vi 1 Trang."""
    h = ""
    for im in (r.get("images") or [])[:1]:
        try:
            from PIL import Image
            px = list(Image.open(DATA / im).convert("L").resize((12, 15)).getdata())
            m = sum(px) / len(px); h = "%x" % int("".join("1" if x > m else "0" for x in px), 2)
        except Exception:
            pass
    return h or f"{r.get('date') or ''}|{(r.get('caption') or '')[:80]}"   # cùng 1 Trang + cùng ảnh = 1 bài (kể cả đăng lại / lần quét không đọc được ngày)


def dedupe(pid: str, posts: list[dict]) -> list[dict]:
    """gộp bài trùng (cùng dấu _sig): giữ mã cũ nhất (để bài đã xoá / đã clone vẫn khớp), lấy số tương tác mới nhất (bài đứng trước).
    Bài nào trong nhóm anh đã xoá thì cả nhóm coi như đã xoá."""
    gone, groups, order = hidden(pid), {}, []
    for r in posts:
        k = _sig(r)
        if k not in groups:
            groups[k] = []; order.append(k)
        groups[k].append(r)
    out, new_gone = [], set()
    for k in order:
        g = groups[k]
        if any(x["id"] in gone for x in g):
            new_gone |= {x["id"] for x in g}; continue
        keep = next((x for x in g if (POSTS / pid / clone_id(x["id"])).exists()), g[-1])   # đã clone thì giữ đúng mã đó
        out.append({**keep, **{f: g[0][f] for f in ("reactions", "comments", "shares") if g[0].get(f) is not None},
                    "images": max((x.get("images") or [] for x in g), key=len)})
    if new_gone - gone:
        hidden_file(pid).write_text("\n".join(sorted(gone | new_gone)) + "\n")
    return out


def scan(pid: str, url: str, limit: int = 24) -> dict:
    """Mở Trang đối thủ, cuộn dòng thời gian, lấy các bài ảnh + lượt tương tác, tải ảnh về data/posts/<pid>/_scan/<tên>/."""
    sys.path.insert(0, str(ROOT))
    import radar
    from playwright.sync_api import sync_playwright
    import urllib.request

    c = next((x for x in comp_list(pid) if x["url"] == url), None) or {"url": url, "name": url.rstrip("/").rsplit("/", 1)[-1].split("=")[-1]}
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", c["name"])
    print(f"Quét bài ảnh của {c['name']} …", flush=True)
    found: dict[str, dict] = {}
    info: dict = {}
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True)
        pg = b.new_page(locale="en-US", viewport={"width": 1280, "height": 1600}, user_agent=radar.UA)
        pg.goto(url, wait_until="domcontentloaded", timeout=60000)
        pg.wait_for_timeout(4000)
        try:
            info["title"] = pg.title().split(" | ")[0]
            fm = re.search(r"([\d.,]+\s*[KMB]?)\s+followers", pg.inner_text("body"), re.I)
            info["followers"] = radar.parse_count(fm.group(1)) if fm else None
        except Exception:
            pass
        stale, rounds, seen_any = 0, 0, 0
        while len(found) < limit and stale < 5 and rounds < 60:
            try:
                pg.locator("[aria-label='Close']").first.click(timeout=600)
            except Exception:
                pass
            before = len(found)
            arts = pg.eval_on_selector_all("[role='article']", _JS)
            seen_any = max(seen_any, len(arts))
            for a in arts:
                r = _parse_article(a)
                if r and (r["id"] not in found or len(r["img_urls"]) > len(found[r["id"]]["img_urls"])):
                    found[r["id"]] = r
            stale = stale + 1 if len(found) == before else 0
            rounds += 1
            if rounds % 5 == 0:
                print(f"  đã thấy {len(found)} bài ảnh", flush=True)
            pg.mouse.wheel(0, 2600)
            pg.wait_for_timeout(1400)
        b.close()
    if not found:
        print(f"❌ {c['name']}: không đọc được bài ảnh nào ({'trang không cho xem khi chưa đăng nhập' if not seen_any else 'trang chỉ có reel / video trong phần xem được'})", flush=True)
        return {}
    d = scan_dir(pid) / name
    d.mkdir(parents=True, exist_ok=True)
    out = []
    for r in list(found.values())[:limit]:
        imgs = []
        for i, u in enumerate(r.pop("img_urls")[:4]):
            f = d / f"{r['id']}-{i + 1}.jpg"
            try:
                if not f.exists():
                    req = urllib.request.Request(u, headers={"User-Agent": radar.UA})
                    f.write_bytes(urllib.request.urlopen(req, timeout=30).read())
                imgs.append(f"posts/{pid}/{SCAN}/{name}/{f.name}")
            except Exception:
                pass
        n = [radar.parse_count(x) or 0 for x in r.pop("nums")]
        r.update(images=imgs, reactions=n[0] if n else None, comments=n[1] if len(n) == 3 else None, shares=n[2] if len(n) == 3 else (n[1] if len(n) == 2 else None))
        if imgs:
            out.append(r)
    old_f = scan_dir(pid) / f"{name}.json"
    if old_f.exists():  # cộng dồn: Facebook chỉ cho xem ~12 bài mới nhất khi không đăng nhập, nên giữ lại bài của các lần quét trước
        try:
            have = {r["id"] for r in out}
            out += [r for r in json.loads(old_f.read_text()).get("posts", []) if r["id"] not in have]
        except Exception:
            pass
    out = dedupe(pid, out)   # gộp bài trùng do Facebook đổi mã mỗi lần quét + bỏ bài anh đã xoá
    rs = sorted(x["reactions"] for x in out if x["reactions"])
    med = rs[len(rs) // 2] if rs else 0
    for r in out:
        r["outlier"] = round(r["reactions"] / med, 1) if med and r["reactions"] else None
    res = {"url": url, "name": c["name"], "title": info.get("title") or c["name"], "followers": info.get("followers"), "t": int(time.time()), "median": med, "posts": out}
    (scan_dir(pid) / f"{name}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    print(f"✅ {res['title']}: {len(found)} bài ảnh lần này, tổng {len(out)} bài, tương tác giữa {med}", flush=True)
    return res


def hidden_file(pid: str) -> Path:
    return scan_dir(pid) / "_hidden.txt"   # mỗi dòng 1 mã bài đối thủ anh đã xoá (không phải .json nên scanned() không đọc nhầm)


def hidden(pid: str) -> set[str]:
    f = hidden_file(pid)
    return {x.strip() for x in f.read_text().splitlines() if x.strip()} if f.exists() else set()


def inspo_hide(pid: str, ids: list[str]) -> int:
    """Xoá bài đối thủ khỏi danh sách và ghi sổ chặn: lần quét sau có gặp lại cũng bỏ qua."""
    h = hidden(pid) | {i for i in ids if i}
    scan_dir(pid).mkdir(parents=True, exist_ok=True)
    hidden_file(pid).write_text("\n".join(sorted(h)) + "\n")
    for f in scan_dir(pid).glob("*.json"):
        try:
            d = json.loads(f.read_text())
            keep = [r for r in d.get("posts", []) if r["id"] not in h]
            if len(keep) != len(d.get("posts", [])):
                f.write_text(json.dumps({**d, "posts": keep}, ensure_ascii=False, indent=1))
        except Exception:
            pass
    return len(h)


def scanned(pid: str) -> dict[str, dict]:
    out = {}
    for f in scan_dir(pid).glob("*.json"):
        try:
            d = json.loads(f.read_text())
            out[d["url"]] = d
        except Exception:
            pass
    return out


def inspo(pid: str) -> list[dict]:
    """Mọi bài ảnh đã quét của các đối thủ còn trong danh sách, bài vượt trội nhất lên đầu."""
    sc, out, gone = scanned(pid), [], hidden(pid)
    for c in comp_list(pid):
        d = sc.get(c["url"])
        for r in (d or {}).get("posts", []):
            if r["id"] in gone:
                continue
            cf = POSTS / pid / clone_id(r["id"]) / "post.json"
            st = ""
            if cf.exists():
                try:
                    st = json.loads(cf.read_text()).get("status") or ""
                except Exception:
                    pass
            out.append({**r, "page": d["title"], "page_url": c["url"], "clone": st})
    out.sort(key=lambda r: (-(r.get("outlier") or 0), -(r.get("reactions") or 0)))
    return out


# ------------------------------------------------------------------ CLONE 1 bài ảnh của đối thủ thành album của mình
CLONE_PROMPT = """Bạn đang làm bài ảnh Facebook cho kênh "{channel}". Hồ sơ kênh (giọng, người xem, điều cấm): {brand}. Đọc trước.
Đọc các ảnh sau bằng công cụ Read. Đây là bài của một kênh khác, chỉ để học CHỦ ĐỀ và cách chia ý:
{images}
Caption gốc: {caption}
Bài gốc có {n_images} ảnh; ở đây có {n_have} ảnh đầu.

Việc cần làm: viết một bài MỚI cùng chủ đề cho kênh này, bằng ngôn ngữ của kênh ({lang}). Không chép câu chữ, tên, logo, link hay lời giới thiệu của kênh kia. Số liệu chỉ dùng khi thấy nguồn trong ảnh; không có nguồn thì bỏ. Tối đa {max_pages} trang.
Đọc {rules} để biết khuôn JSON, các loại trang và giới hạn chữ, rồi trả về DUY NHẤT một khối JSON đúng khuôn đó (không lời dẫn, không ```).
Nếu bài gốc chỉ là quảng cáo, thông báo hoặc ảnh chụp không có ý để học thì trả về {{"error": "<lý do ngắn>"}}."""
MAX_ROWS = {"table": 15, "pairs": 20, "grid": 30, "compare": 4, "fix": 5, "tones": 6, "trio": 3, "lego": 4, "scene": 8, "tree": 8, "people": 5}


def _clean_pages(pages, max_pages: int) -> list[dict]:
    """Lọc trang máy viết trả về: đúng khuôn, không quá số mục. "panel" (truyện tranh) không có rows mà có text."""
    out = []
    for pg in (pages or [])[:max_pages]:
        if pg.get("layout") == "panel":
            if pg.get("text"):
                out.append(pg)
            continue
        rows = [x for x in (pg.get("rows") or []) if x][:MAX_ROWS.get(pg.get("layout"), 0)]
        if rows:
            out.append({**pg, "rows": rows})
    return out


def _json_of(text: str) -> dict | None:
    for i, ch in enumerate(text):
        if ch == "{":
            try:
                v = json.JSONDecoder().raw_decode(text[i:])[0]
                return v if isinstance(v, dict) else None
            except Exception:
                continue
    return None


def _prompt(pid: str, name: str, default: str) -> str:
    """Lời nhắc riêng của dự án ở projects/<dự án>/post/<name>.md (clone | fix); không có thì dùng bản mặc định, viết theo khuôn chung resources/luat-chung/bai-anh.md."""
    f = pdir(pid) / "post" / f"{name}.md"
    return f.read_text() if f.exists() else default


def clone_id(src_id: str) -> str:
    return "cl-" + re.sub(r"[^A-Za-z0-9]+", "", src_id)[-14:]


def _post_set(pid: str, post_id: str, **kw) -> dict:
    d = POSTS / pid / post_id
    d.mkdir(parents=True, exist_ok=True)
    f = d / "post.json"
    cur = json.loads(f.read_text()) if f.exists() else {}
    cur.update(kw)
    f.write_text(json.dumps(cur, ensure_ascii=False, indent=1))
    return cur


def set_posted(pid: str, post_id: str, on: bool) -> dict:
    if not (POSTS / pid / post_id / "post.json").exists():
        raise ValueError("Không có bài này")
    return _post_set(pid, post_id, posted=bool(on), posted_at=int(time.time()) if on else 0)


def set_approved(pid: str, post_id: str, on: bool) -> dict:
    """Duyệt bài ảnh (xem xong thấy ổn) → Chờ đăng. Sửa theo góp ý xong thì tự bỏ duyệt (re_review) để anh xem lại bản mới."""
    if not (POSTS / pid / post_id / "post.json").exists():
        raise ValueError("Không có bài này")
    return _post_set(pid, post_id, approved_at=int(time.time()) if on else 0, re_review=False)


def post_title(s: dict) -> str:
    t = s.get("title") or s.get("question")
    return " ".join(t) if isinstance(t, list) and t else (f"{s['han']} {s.get('meaning', '')}".strip() if s.get("han") else "")


def export(pid: str, post_id: str, reveal: bool = True) -> dict:
    """Chép ảnh (đúng thứ tự trang) + caption.txt của 1 bài ra ~/Downloads/<kênh>/<tiêu đề>/ rồi mở thư mục trong Finder."""
    sys.path.insert(0, str(ROOT / "tools"))
    import project as PRJ

    d = POSTS / pid / post_id
    if not (d / "post.json").exists():
        raise ValueError("Không có bài này")
    spec = json.loads((d / "post.json").read_text())
    imgs = images(d)
    if not imgs:
        raise ValueError("Bài này chưa có ảnh")
    c = PRJ.load(pid)
    clean = lambda x: re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", x)).strip()[:60]
    out = Path.home() / "Downloads" / (clean(c.get("channel") or c.get("name") or pid) or pid) / (clean(post_title(spec)) or post_id)
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.png"):   # bài đã sửa ít trang hơn: không để sót ảnh cũ
        if old.name not in {f"{i + 1:02d}.png" for i in range(len(imgs))}:
            old.unlink()
    for i, p in enumerate(imgs):
        q = out / f"{i + 1:02d}.png"
        if not q.exists() or q.stat().st_mtime < p.stat().st_mtime or q.stat().st_size != p.stat().st_size:
            shutil.copy2(p, q)
    cap = spec.get("caption") or ""
    (out / "caption.txt").write_text(cap + (("\n\n--- Bình luận đầu ---\n" + spec["answer"]) if spec.get("answer") else "") + "\n")
    if reveal:
        reveal_selected(out)
    return {"dir": str(out), "n": len(imgs)}


def clone_start(pid: str, src_id: str) -> str:
    """Ghi bài nháp 'đang clone' ngay để giao diện thấy; việc nặng do clone() làm trong tiến trình của thợ."""
    src = next((r for r in inspo(pid) if r["id"] == src_id), None)
    if not src:
        raise ValueError("Không thấy bài đối thủ này (quét lại?)")
    cid = clone_id(src_id)
    _post_set(pid, cid, kind="sheet", status="đang clone", title=["Đang clone…"], pages=[], caption="", error="", created=int(time.time()), posted=False,
              source={"id": src_id, "url": src["url"], "page": src["page"], "caption": src["caption"], "image": src["images"][0], "reactions": src.get("reactions"), "shares": src.get("shares")})
    return cid


def clone(pid: str, src_id: str, max_pages: int = 4) -> dict:
    sys.path.insert(0, str(ROOT / "tools"))
    import llm as LLM
    import project as PRJ

    cid = clone_id(src_id)
    try:
        src = next((r for r in inspo(pid) if r["id"] == src_id), None)
        if not src:
            raise RuntimeError("Không thấy bài đối thủ này")
        imgs = [DATA / u for u in src["images"]]
        prompt = _prompt(pid, "clone", CLONE_PROMPT).format(images="\n".join(f"- {p}" for p in imgs), caption=src["caption"] or "(không có)",
                                     n_images=src.get("n_images") or len(imgs), n_have=len(imgs), max_pages=max_pages, **_dan(pid))
        r = LLM.ask(PRJ.llm_cli(pid), prompt, ROOT, [scan_dir(pid)], timeout=900)
        text = r.stdout or ""
        spec = None
        for i, ch in enumerate(text):
            if ch == "{":
                try:
                    spec = json.JSONDecoder().raw_decode(text[i:])[0]
                    break
                except Exception:
                    continue
        if not isinstance(spec, dict):
            raise RuntimeError("Máy viết không trả về JSON: " + " ".join((text or r.stderr or "").split())[:200])
        if spec.get("error"):
            raise RuntimeError("Bài này không clone được: " + str(spec["error"])[:200])
        if not template(pid).exists():
            n = _ve_moi(pid, cid, spec)
            _post_set(pid, cid, status="clone")
            return {"id": cid, "pages": n}
        pages = _clean_pages(spec.get("pages"), max_pages)
        if not pages or not spec.get("title"):
            raise RuntimeError("Máy viết trả về bài rỗng")
        _post_set(pid, cid, kind="sheet", status="clone", error="", title=[str(x) for x in spec["title"]][:2], sub=str(spec.get("sub") or ""),
                  call=str(spec.get("call") or "")[:30], part="", pages=pages, caption=str(spec.get("caption") or ""))
        render(pid, cid)
        return {"id": cid, "pages": len(pages)}
    except Exception as e:
        _post_set(pid, cid, status="lỗi", error=f"{type(e).__name__}: {e}"[:400])
        raise


FIX_PROMPT = """Bạn đang sửa một bài ảnh Facebook của kênh "{channel}". Hồ sơ kênh: {brand}.
Bài hiện tại (JSON):
{cur}

GÓP Ý CỦA CHỦ KÊNH (làm đúng góp ý này):
{fb}
{src}
Phần nào góp ý không nhắc tới thì GIỮ NGUYÊN, không viết lại, không đổi thứ tự. Tối đa {max_pages} trang.
Đọc {rules} để giữ đúng khuôn JSON và giới hạn chữ, rồi trả về DUY NHẤT một khối JSON (không lời dẫn, không ```).
Nếu góp ý không thực hiện được thì trả về {{"error": "<lý do ngắn>"}}."""


def _dan(pid: str) -> dict:
    """Phần chung của lời nhắc mặc định: tên kênh, hồ sơ, ngôn ngữ, luật bài ảnh."""
    import project as PRJ
    c = PRJ.load(pid)
    return {"channel": c.get("channel") or c.get("name") or pid, "brand": c["dir"] / "brand" / "brand.md", "lang": c.get("language") or "vi", "rules": ROOT / "resources/luat-chung/bai-anh.md"}


def _ve_moi(pid: str, post_id: str, spec: dict) -> int:
    """Dự án không có khuôn riêng: vẽ bằng khuôn chung (tools/veanh.py). Trả số trang."""
    import veanh
    veanh.ve(pid, {**spec, "slug": post_id})
    return len(spec["slides"])


def fix_start(pid: str, post_id: str, fb: str) -> None:
    f = POSTS / pid / post_id / "post.json"
    cur = json.loads(f.read_text()) if f.exists() else None
    if not cur or not (isinstance(cur.get("spec"), dict) or (cur.get("kind") == "sheet" and cur.get("pages"))):
        raise ValueError("Bài này chưa vẽ xong nên chưa sửa được")
    if cur.get("status") in ("đang clone", "đang sửa"):
        raise ValueError("Bài này đang được máy xử lý")
    if not fb.strip():
        raise ValueError("Chưa có góp ý")
    _post_set(pid, post_id, status="đang sửa", prev_status=cur.get("status") or "clone", error="", fixing=fb.strip())


def fix(pid: str, post_id: str, fb: str, max_pages: int = 4) -> dict:
    """Làm lại bài của mình theo góp ý: máy đọc bài hiện tại (+ ảnh gốc của đối thủ nếu có), sửa đúng chỗ được góp ý, vẽ lại ảnh.
    Bản trước giữ ở post.prev.json; lỗi thì bài giữ nguyên nội dung cũ và ghi lý do."""
    sys.path.insert(0, str(ROOT / "tools"))
    import llm as LLM
    import project as PRJ

    d = POSTS / pid / post_id
    cur = json.loads((d / "post.json").read_text())
    back = cur.get("prev_status") or "clone"
    try:
        moi = isinstance(cur.get("spec"), dict)
        keep = cur["spec"] if moi else {k: cur.get(k) for k in ("kind", "title", "sub", "call", "part", "pages", "caption")}
        max_pages = max(max_pages, len(keep.get("slides" if moi else "pages") or []))
        src = next((r for r in inspo(pid) if r["id"] == cur["source"].get("id")), None) if isinstance(cur.get("source"), dict) else None
        src_txt = ("\nẢnh bài gốc của đối thủ (đọc bằng công cụ Read nếu cần đối chiếu hoặc lấy thêm mục):\n"
                   + "\n".join(f"- {DATA / u}" for u in src["images"]) + "\n") if src else ""
        prompt = _prompt(pid, "fix", FIX_PROMPT).format(cur=json.dumps(keep, ensure_ascii=False), fb=fb.strip(), src=src_txt, max_pages=max_pages, **_dan(pid))
        r = LLM.ask(PRJ.llm_cli(pid), prompt, ROOT, [scan_dir(pid)], timeout=900)
        text = r.stdout or ""
        spec = None
        for i, ch in enumerate(text):
            if ch == "{":
                try:
                    spec = json.JSONDecoder().raw_decode(text[i:])[0]
                    break
                except Exception:
                    continue
        if not isinstance(spec, dict):
            raise RuntimeError("Máy viết không trả về JSON: " + " ".join((text or r.stderr or "").split())[:200])
        if spec.get("error"):
            raise RuntimeError("Không sửa được: " + str(spec["error"])[:200])
        hist = (cur.get("feedback") or []) + [{"t": int(time.time()), "fb": fb.strip()}]
        if moi:
            n = _ve_moi(pid, post_id, spec)
            (d / "post.prev.json").write_text(json.dumps({**cur, "status": back}, ensure_ascii=False, indent=1))
            _post_set(pid, post_id, status=back, error="", fixing="", feedback=hist, re_review=bool(cur.get("approved_at") or cur.get("re_review")))
            return {"id": post_id, "pages": n}
        pages = _clean_pages(spec.get("pages"), max_pages)
        if not pages or not spec.get("title"):
            raise RuntimeError("Máy viết trả về bài rỗng")
        (d / "post.prev.json").write_text(json.dumps({**cur, "status": back}, ensure_ascii=False, indent=1))
        _post_set(pid, post_id, status=back, error="", fixing="", feedback=hist, title=[str(x) for x in spec["title"]][:2],
                  re_review=bool(cur.get("approved_at")) or bool(cur.get("re_review")), approved_at=0,
                  sub=str(spec.get("sub") or ""), call=str(spec.get("call") or cur.get("call") or "")[:30],
                  part=str(spec.get("part") if "part" in spec else cur.get("part") or "")[:8], pages=pages, caption=str(spec.get("caption") or ""))
        render(pid, post_id)
        return {"id": post_id, "pages": len(pages)}
    except Exception as e:
        _post_set(pid, post_id, status=back, fixing="", error=f"Sửa theo góp ý lỗi: {type(e).__name__}: {e}"[:400])
        raise


# ------------------------------------------------------------------ GHIM PINTEREST 2:3 từ bài đã vẽ (pin.md + pinterest.json của dự án)
def pin_cfg(pid: str) -> dict:
    f = pdir(pid) / "post" / "pinterest.json"
    return json.loads(f.read_text()) if f.exists() and (pdir(pid) / "post" / "pin.md").exists() else {}


def pin_plan(spec: dict) -> list[list[int]]:
    """Bài → các ghim, mỗi ghim là danh sách trang. Truyện / cảnh đoán = 1 ghim carousel (API cho 2–5 ảnh); trang bảng = ghim ảnh đơn. Câu đố A/B không làm ghim."""
    if spec.get("kind") == "word":
        return [[0]]
    if spec.get("kind") != "sheet":
        return []
    ps = mobile_pages(spec)["pages"]
    story = [i for i, p in enumerate(ps) if p["layout"] == "panel" or "show" in p]
    save = [i for i, p in enumerate(ps) if i not in story and p["layout"] != "cover"]
    if not story:
        return [[i] for i in save]
    car = (story + save)[:5] if len(story) + len(save) >= 2 else []
    if len(story) > 4 and save:
        car = story[:4] + save[:1]
    return ([car] if car else []) + [[i] for i in save]


def pin(pid: str, ids: list[str]) -> dict:
    """Viết chữ (1 lần gọi cho cả loạt) + vẽ ghim 1080×1620 vào <bài>/pins/. Không đăng."""
    sys.path.insert(0, str(ROOT / "tools"))
    import llm as LLM
    import project as PRJ

    cfg, specs = pin_cfg(pid), {}
    if not cfg:
        raise RuntimeError("Dự án này chưa có định dạng ghim (post/pinterest.json + pin.md)")
    for i in ids:
        s = json.loads((POSTS / pid / i / "post.json").read_text())
        if pin_plan(s):
            specs[i] = s
        else:
            _post_set(pid, i, pin_status="", pin_error="Dạng bài này không làm ghim")
    try:
        ask = {i: {"title": post_title(s), "caption": s.get("caption", ""), "ghim": [{"loai": "carousel" if len(g) > 1 else "anh", "trang": [mobile_pages(s)["pages"][k] for k in g] if s["kind"] == "sheet" else {"han": s.get("han"), "meaning": s.get("meaning"), "ex": s.get("ex")}} for g in pin_plan(s)]} for i, s in specs.items()}
        out: dict = {}
        if ask:
            prompt = (pdir(pid) / "post" / "pin.md").read_text().format(posts=json.dumps(ask, ensure_ascii=False), boards=" | ".join(cfg["boards"]))
            r = LLM.ask(PRJ.llm_cli(pid), prompt, ROOT, [], timeout=900)
            out = _json_of(r.stdout or "") or {}
            if not out:
                raise RuntimeError("Máy viết không trả về JSON: " + " ".join((r.stdout or r.stderr or "").split())[:200])
        base = _base(pid)
        for i, s in specs.items():
            d, metas, pins = POSTS / pid / i / "pins", out.get(i) or [], []
            plan = pin_plan(s)
            if len(metas) != len(plan):
                _post_set(pid, i, pin_status="lỗi", pin_error=f"Máy viết {len(metas)} ghim, cần {len(plan)}")
                continue
            d.mkdir(exist_ok=True)
            for old in d.glob("*.png"):
                old.unlink()
            for k, (g, m) in enumerate(zip(plan, metas)):
                files = []
                for j, pg in enumerate(g):
                    out_f = d / f"pin-{k + 1}-{j + 1}.png"
                    spec = {**(mobile_pages(s) if s["kind"] == "sheet" else s), "_page": pg, "_k": j, "_n": len(g), "_pin": {"head": m.get("head", ""), "label": m.get("label", "")}}
                    _shot(base.replace("__SPEC__", json.dumps(spec, ensure_ascii=False)), out_f, (1080, 1620))
                    files.append(out_f.name)
                pins.append({"files": files, "head": m.get("head", ""), "label": m.get("label", ""), "title": str(m.get("title") or "")[:100], "desc": str(m.get("desc") or "")[:500], "alt": str(m.get("alt") or "")[:500],
                             "board": m.get("board") if m.get("board") in cfg["boards"] else cfg["boards"][0],
                             "link": f"{cfg['link']}?utm_source=pinterest&utm_medium=social&utm_campaign={i}-{k + 1}"})
            _post_set(pid, i, pins=pins, pin_status="xong", pin_error="", pin_at=int(time.time()))
        return {"n": len(specs)}
    except Exception as e:
        for i in specs:
            if json.loads((POSTS / pid / i / "post.json").read_text()).get("pin_status") == "đang làm":
                _post_set(pid, i, pin_status="lỗi", pin_error=f"{type(e).__name__}: {e}"[:300])
        raise


def pin_export(pid: str, post_id: str, k: int) -> dict:
    """Chép ảnh của 1 ghim + pin.txt ra ~/Downloads/<kênh>/Pinterest/… rồi mở Finder."""
    s = json.loads((POSTS / pid / post_id / "post.json").read_text())
    p = (s.get("pins") or [])[k]
    clean = lambda x: re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", x)).strip()[:60]
    c = PRJ_load(pid)
    out = Path.home() / "Downloads" / (clean(c.get("channel") or c.get("name") or pid) or pid) / "Pinterest" / clean(f"{post_id}-{k + 1} {p['title']}")
    out.mkdir(parents=True, exist_ok=True)
    for n, fn in enumerate(p["files"]):
        shutil.copy2(POSTS / pid / post_id / "pins" / fn, out / f"{n + 1:02d}.png")
    (out / "pin.txt").write_text(f"Title:\n{p['title']}\n\nDescription:\n{p['desc']}\n\nLink:\n{p['link']}\n\nBoard:\n{p['board']}\n\nAlt text:\n{p['alt']}\n")
    reveal_selected(out)
    return {"dir": str(out), "n": len(p["files"])}


# ------------------------------------------------------------------ VIẾT bài mới từ một mục của Kế hoạch nội dung
def write_id(iid: int) -> str:
    return f"pl-{int(iid)}"


def can_write(pid: str) -> bool:
    return (pdir(pid) / "post" / "write.md").exists()


def _plan_item(pid: str, iid: int) -> dict:
    it = next((i for i in json.loads((pdir(pid) / "plan.json").read_text())["items"] if int(i["id"]) == int(iid)), None)
    if not it:
        raise ValueError("Không có mục này trong kế hoạch")
    return it


def write_start(pid: str, iid: int) -> str:
    if not can_write(pid):
        raise ValueError("Dự án này chưa có lời nhắc viết bài (post/write.md)")
    it, wid = _plan_item(pid, iid), write_id(iid)
    f = POSTS / pid / wid / "post.json"
    cur = json.loads(f.read_text()) if f.exists() else {}
    if cur.get("status") == "đang viết" or images(f.parent) and not cur.get("error"):
        raise ValueError("Bài này đang viết hoặc đã có rồi")
    _post_set(pid, wid, kind="sheet", status="đang viết", title=[it["cau_hoi"]], pages=[], caption="", error="", created=int(time.time()), posted=False, plan=int(iid), series=it.get("series") or "")
    return wid


_PATH = re.compile(r"[MmLlHhVvCcSsQqTtAaZz0-9.,\s+-]{4,1200}")


def _pics(pid: str, spec: dict) -> dict:
    """Hình riêng của bài: chỉ nhận path SVG + màu hex. Hình mới ghi vào kho pics.json để bài sau dùng lại (không đè hình cũ)."""
    import fcntl
    f = pdir(pid) / "post" / "pics.json"
    new = {}
    for n, ps in (spec.get("pics") or {}).items():
        n = re.sub(r"[^a-z0-9_-]", "", str(n).lower())[:24]
        ok = [[a[0], a[1] if isinstance(a[1], str) and re.fullmatch(r"#[0-9a-fA-F]{3,6}", a[1]) else None, float(a[2]) if len(a) > 2 and isinstance(a[2], (int, float)) else 5]
              for a in ps if isinstance(a, list) and len(a) > 1 and isinstance(a[0], str) and _PATH.fullmatch(a[0])][:12]
        if n and ok:
            new[n] = ok
    lk = open(f.with_suffix(".lock"), "w")
    fcntl.flock(lk, fcntl.LOCK_EX)
    try:
        bank = json.loads(f.read_text()) if f.exists() else {}
        if new:
            f.write_text(json.dumps({**new, **bank}, ensure_ascii=False, indent=0))
    finally:
        lk.close()
    return {**{k: v for k, v in bank.items() if f'"{k}"' in json.dumps(spec.get("pages") or [], ensure_ascii=False)}, **new}


def _pic_names(pid: str) -> list[str]:
    js, f = pdir(pid) / "post" / "pics.js", pdir(pid) / "post" / "pics.json"
    names = re.findall(r"^  (\w+)\(\) \{", js.read_text(), re.M) if js.exists() else []
    return names + (list(json.loads(f.read_text())) if f.exists() else [])


def _used_pics(pages: list[dict]) -> set[str]:
    out: set = set()
    for pg in pages:
        lay, rows = pg.get("layout"), pg.get("rows") or []
        if lay == "panel" and pg.get("pic"):
            out |= set(pg["pic"] if isinstance(pg["pic"], list) else [pg["pic"]])
        elif lay == "trio":
            out |= {r[3] for r in rows}
        elif lay == "lego":
            out |= {c[2] for r in rows for c in r}
        elif lay in ("scene", "tree"):
            out |= {r[2] for r in rows if len(r) > 2}
            if pg.get("root"):
                out.add(pg["root"][2])
    return out


def _apply_spec(pid: str, wid: str, spec: dict) -> None:
    if spec.get("error"):
        raise RuntimeError("Không viết được: " + str(spec["error"])[:200])
    kw = {k: spec[k] for k in ("color", "who") if spec.get(k)}
    if spec.get("kind") == "quiz":
        if not spec.get("question") or len(spec.get("options") or []) < 2:
            raise RuntimeError("Máy viết trả về câu đố thiếu")
        kw.update(kind="quiz", pages=[], label=spec.get("label") or "QUICK QUIZ", question=spec["question"][:2], options=spec["options"][:2], cta=(spec.get("cta") or [])[:2], answer=str(spec.get("answer") or ""))
    else:
        pages = _clean_pages(spec.get("pages"), 6)
        if not pages or not spec.get("title"):
            raise RuntimeError("Máy viết trả về bài rỗng")
        pics = _pics(pid, spec)
        miss = _used_pics(pages) - set(pics) - set(_pic_names(pid))
        if miss:
            raise RuntimeError("Bài thiếu hình: " + ", ".join(sorted(map(str, miss)))[:200])
        kw.update(kind="sheet", pages=pages, pics=pics, nocover=bool(spec.get("nocover")) or pages[0]["layout"] in ("panel", "scene", "people"),
                  sub=str(spec.get("sub") or ""), call=str(spec.get("call") or "")[:30])
    _post_set(pid, wid, error="", title=[str(x) for x in spec.get("title") or spec.get("question")][:2], caption=str(spec.get("caption") or ""), **kw)
    render(pid, wid)


def write(pid: str, iid: int) -> dict:
    """Máy viết + vẽ bài cho một mục trong kế hoạch, tự nhìn ảnh soát 1 lượt, rồi nằm ở Chờ duyệt. Không tự đăng."""
    sys.path.insert(0, str(ROOT / "tools"))
    import llm as LLM
    import project as PRJ

    wid = write_id(iid)
    try:
        it = _plan_item(pid, iid)
        sf = pdir(pid) / "series.json"
        allser = json.loads(sf.read_text())["series"] if sf.exists() else []
        ser = next((s for s in allser if s["id"] == it.get("series")), None)
        script = ""
        if it.get("loai") != "post":   # bài đi kèm reel: bám lời đã đọc trong reel
            vr = DATA / "clone" / f"plan_{pid}_{iid}" / "voice_report.json"
            if vr.exists():
                script = "Bài này ĐI KÈM một reel, lời reel (dạy đúng các cụm này, giữ đủ ý): " + " / ".join(x["text"] for x in json.loads(vr.read_text())["segments"])
        auto = "tự chọn chuyên mục hợp nhất trong: " + "; ".join(f"{s['id']} = {s['ten']} ({s['cach_choi']} khuôn {s['khuon']})" for s in allser) + '. Thêm khoá "series":"<mã>" vào JSON'
        have = "; ".join(post_title(p) for p in listing(pid)["posts"] if p["id"] != wid and p.get("images"))
        prompt = (pdir(pid) / "post" / "write.md").read_text().format(
            cau_hoi=it.get("cau_hoi", ""), hook=it.get("hook", ""), dan_y=it.get("dan_y") if isinstance(it.get("dan_y"), str) else json.dumps(it.get("dan_y") or "", ensure_ascii=False),
            ten=ser["ten"] if ser else auto, cach_choi=ser["cach_choi"] if ser else "theo chuyên mục", khuon=ser["khuon"] if ser else "theo chuyên mục", script=script, have=have[:3000], pics=", ".join(_pic_names(pid)))
        cli = PRJ.llm_cli(pid)
        r = LLM.ask(cli, prompt, ROOT, [], timeout=900)
        spec = _json_of(r.stdout or "")
        if not spec:
            raise RuntimeError("Máy viết không trả về JSON: " + " ".join((r.stdout or r.stderr or "").split())[:200])
        _apply_spec(pid, wid, spec)
        if not ser and spec.get("series") in {s["id"] for s in allser}:
            _post_set(pid, wid, series=spec["series"])
        chk = pdir(pid) / "post" / "check.md"
        if chk.exists():   # soát bằng mắt 1 lượt; soát hỏng thì giữ bản đầu
            d = POSTS / pid / wid
            before = (d / "post.json").read_text()
            cur = {k: v for k, v in json.loads(before).items() if k in ("kind", "color", "who", "nocover", "title", "sub", "call", "pages", "pics", "caption", "label", "question", "options", "cta", "answer")}
            try:
                v = _json_of(LLM.ask(cli, chk.read_text().format(images="\n".join(f"- {p}" for p in images(d)), cur=json.dumps(cur, ensure_ascii=False)), ROOT, [d], timeout=900).stdout or "")
                if v and not v.get("ok") and not v.get("error"):
                    _apply_spec(pid, wid, v)
            except Exception as e:
                (d / "post.json").write_text(before)
                render(pid, wid)
                print("soát bài lỗi, giữ bản đầu:", e, flush=True)
        _post_set(pid, wid, status="máy viết")
        return {"id": wid}
    except Exception as e:
        _post_set(pid, wid, status="lỗi", error=f"{type(e).__name__}: {e}"[:400])
        raise


def main() -> None:
    a = sys.argv[1:]
    if len(a) < 2:
        raise SystemExit(__doc__)
    pid = a[1]
    if a[0] == "scan":
        for u in a[2:] or [c["url"] for c in comp_list(pid) if c["platform"] == "facebook"]:
            try:
                scan(pid, u)
            except Exception as e:
                print(f"❌ {u}: {type(e).__name__}: {e}", flush=True)
        return
    if a[0] == "fix":
        fix_start(pid, a[2], a[3])
        print("XONG", fix(pid, a[2], a[3]), flush=True)
        return
    if a[0] == "pin":
        print("XONG", pin(pid, a[2:]), flush=True)
        return
    if a[0] == "write":
        write_start(pid, int(a[2]))
        print("XONG", write(pid, int(a[2])), flush=True)
        return
    if a[0] == "clone":
        print("XONG", clone(pid, a[2]), flush=True)
        return
    if a[0] == "list":
        for p in listing(pid)["posts"]:
            print(p["id"], p.get("kind"), "có ảnh" if p["image"] else "chưa có ảnh")
        return
    for i in a[2:] or [f.parent.name for f in sorted((POSTS / pid).glob("*/post.json"))]:
        print("XONG", i, len(render(pid, i)), "ảnh", flush=True)


if __name__ == "__main__":
    main()

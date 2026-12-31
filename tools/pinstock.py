"""KHO STOCK PINTEREST (01/12/2026, trang /app/pinstock).
Tìm video trên Pinterest ngay trong Growth Engine, xem trước, bấm một cái là tải về máy.

Pinterest không trả kết quả tìm khi chưa đăng nhập, nên máy lấy phiên đăng nhập từ Chrome anh đang dùng
(đọc cookie pinterest.com, macOS hỏi quyền "Chrome Safe Storage" lần đầu). Cách cũ mở cửa sổ riêng vẫn còn: login_window(). Phiên đăng nhập (cookie) cất trong Keychain: growth-engine / pinterest_cookies.
Hồ sơ Chrome tạm bị xoá ngay sau khi lấy được phiên.

    .venv/bin/python tools/pinstock.py login              mở cửa sổ đăng nhập
    .venv/bin/python tools/pinstock.py search "từ khoá"   thử tìm (in 5 kết quả đầu)

File tải về: <thư mục thành phẩm>/Pinterest Stock/1 · Chờ đăng/NN · <mã pin>.mp4. Anh đăng/lên lịch Facebook xong bấm "Đã lên lịch"
→ file chuyển sang 2 · Đã lên lịch/<dd-mm HHhMM>/ (POST /api/pin_mark). Sổ chung danh-sach.csv ở thư mục gốc., sổ ghi ở data/pinstock/index.json.
"""
import json, re, shutil, subprocess, sys, tempfile, threading, time, urllib.parse
from pathlib import Path

import requests

import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data" / "pinstock"
INDEX = D / "index.json"
CACHE = D / "pins.json"          # pin đã thấy trong kết quả tìm: mã → dữ liệu gọn (để tải không phải hỏi lại)
OUT = PRJ.XUAT / "Pinterest Stock"
KC = "pinterest_cookies"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
_lock = threading.Lock()
LOGIN = {"state": "idle", "msg": ""}   # idle | waiting | ok | error


# ── phiên đăng nhập (Keychain) ──
def _kc_get():
    r = subprocess.run(["security", "find-generic-password", "-a", "growth-engine", "-s", KC, "-w"], capture_output=True, text=True)
    if r.returncode:
        return None
    try:
        return json.loads(r.stdout.strip())
    except Exception:
        return None


def _kc_set(cookies: dict):
    subprocess.run(["security", "add-generic-password", "-U", "-a", "growth-engine", "-s", KC, "-w", json.dumps(cookies)], check=True, capture_output=True)


def logged_in() -> bool:
    if MODE.is_file() and MODE.read_text().strip() == "chrome":
        return True
    c = _kc_get()
    return bool(c and c.get("_auth") == "1")


def status():
    return {"logged_in": logged_in(), "login": LOGIN, "out": str(OUT), "counts": counts()}


def _login_run():
    from playwright.sync_api import sync_playwright
    prof = tempfile.mkdtemp(prefix="pin-login-")
    LOGIN.update(state="waiting", msg="Đã mở cửa sổ Chrome: anh đăng nhập Pinterest, xong cửa sổ tự đóng.")
    try:
        with sync_playwright() as p:
            ctx = p.chromium.launch_persistent_context(prof, headless=False, executable_path=CHROME, viewport={"width": 1100, "height": 820})
            pg = ctx.pages[0] if ctx.pages else ctx.new_page()
            pg.goto("https://www.pinterest.com/login/")
            t0 = time.time()
            while time.time() - t0 < 600:
                ck = {c["name"]: c["value"] for c in ctx.cookies("https://www.pinterest.com")}
                if ck.get("_auth") == "1" and ck.get("_pinterest_sess"):
                    time.sleep(2)
                    ck = {c["name"]: c["value"] for c in ctx.cookies("https://www.pinterest.com")}
                    _kc_set(ck)
                    LOGIN.update(state="ok", msg="Đã đăng nhập.")
                    break
                if not ctx.pages:
                    break
                time.sleep(1.5)
            else:
                LOGIN.update(state="error", msg="Hết 10 phút chưa thấy đăng nhập.")
            if LOGIN["state"] == "waiting":
                LOGIN.update(state="error", msg="Cửa sổ đã đóng trước khi đăng nhập xong.")
            try:
                ctx.close()
            except Exception:
                pass
    except Exception as e:
        LOGIN.update(state="error", msg=str(e)[:200])
    finally:
        shutil.rmtree(prof, ignore_errors=True)


def _chrome_import():
    """Lấy phiên Pinterest từ Chrome anh đang dùng (đã đăng nhập sẵn). Chỉ đọc cookie của pinterest.com.
    Lần đầu macOS hỏi quyền "Chrome Safe Storage": anh bấm Cho phép."""
    import hashlib, sqlite3
    base = Path.home() / "Library/Application Support/Google/Chrome"
    profs = [p for p in base.iterdir() if p.is_dir() and (p.name == "Default" or p.name.startswith("Profile")) and (p / "Cookies").is_file()]
    r = subprocess.run(["security", "find-generic-password", "-w", "-s", "Chrome Safe Storage"], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError("Chưa được phép đọc khoá của Chrome (bấm Cho phép khi macOS hỏi)")
    key = hashlib.pbkdf2_hmac("sha1", r.stdout.strip().encode(), b"saltysalt", 1003, 16)
    best = None
    for p in profs:
        tmp = Path(tempfile.mkdtemp(prefix="pinck-")) / "c.db"
        try:
            shutil.copy(p / "Cookies", tmp)
            db = sqlite3.connect(tmp)
            try:
                ver = int(db.execute("select value from meta where key='version'").fetchone()[0])
            except Exception:
                ver = 0
            rows = db.execute("select name, value, encrypted_value from cookies where host_key like '%pinterest.com'").fetchall()
            db.close()
        finally:
            shutil.rmtree(tmp.parent, ignore_errors=True)
        ck = {}
        for name, val, enc in rows:
            if val:
                ck[name] = val; continue
            if not enc or enc[:3] not in (b"v10", b"v11"):
                continue
            o = subprocess.run(["openssl", "enc", "-aes-128-cbc", "-d", "-K", key.hex(), "-iv", "20" * 16], input=enc[3:], capture_output=True)
            if o.returncode:
                continue
            pt = o.stdout[32:] if ver >= 24 else o.stdout
            try:
                ck[name] = pt.decode()
            except UnicodeDecodeError:
                continue
        if ck.get("_auth") == "1" and ck.get("_pinterest_sess"):
            best = ck; break
    if not best:
        raise RuntimeError("Không thấy phiên Pinterest đã đăng nhập trong Chrome. Bạn mở pinterest.com trên Chrome, đăng nhập rồi bấm lại.")
    _kc_set(best)
    return len(best)


MODE = D / "mode.txt"   # "chrome" = tìm qua tab Pinterest trong Chrome anh đang dùng (01/12/2026)
_AS = r'''on run argv
  set js to item 1 of argv
  set lastErr to ""
  tell application "Google Chrome"
    if (count of windows) is 0 then make new window
    repeat with w in windows
      repeat with t in tabs of w
        if URL of t contains "pinterest.com" then
          try
            return execute t javascript js
          on error m
            set lastErr to m
          end try
        end if
      end repeat
    end repeat
    set w to front window
    set cur to active tab index of w
    set t to make new tab at end of tabs of w with properties {URL:"https://www.pinterest.com/"}
    set active tab index of w to cur
    delay 5
    try
      return execute t javascript js
    on error m
      error "Tab mới: " & m & " | Tab cũ: " & lastErr
    end try
  end tell
end run'''


def _chrome_get(url: str) -> str:
    """GET một link pinterest.com bằng chính tab Pinterest trong Chrome (phiên đăng nhập của anh, không lấy cookie ra)."""
    js = ("(function(){var x=new XMLHttpRequest();x.open('GET'," + json.dumps(url) + ",false);"
          "x.setRequestHeader('Accept','application/json');x.setRequestHeader('X-Requested-With','XMLHttpRequest');"
          "x.setRequestHeader('X-Pinterest-PWS-Handler','www/search/[scope].js');"
          "var m=document.cookie.match(/csrftoken=([^;]+)/);if(m)x.setRequestHeader('X-CSRFToken',m[1]);"
          "x.send();return x.status+'\\n'+x.responseText;})()")
    r = subprocess.run(["osascript", "-e", _AS, js], capture_output=True, text=True, timeout=60)
    if r.returncode:
        e = r.stderr.strip()
        if ("turned off" in e or "đã tắt" in e) and "Tab mới" not in e:
            raise RuntimeError("Chrome đang tắt quyền chạy JavaScript từ Apple Events. Trong Chrome: menu Xem → Nhà phát triển → Cho phép JavaScript từ Apple Events, rồi bấm lại. (Chrome: " + e[-200:] + ")")
        if "-1743" in e or "not allowed" in e.lower() or "không được phép" in e:
            raise RuntimeError("macOS chưa cho Growth Engine điều khiển Chrome. Vào Cài đặt hệ thống → Quyền riêng tư & Bảo mật → Tự động hoá, bật Google Chrome cho python/Terminal, rồi bấm lại.")
        raise RuntimeError("Chrome: " + e[-240:])
    out = r.stdout.rstrip("\n")
    code, _, body = out.partition("\n")
    if code != "200":
        raise RuntimeError(f"Pinterest trả {code}" + (" (tab Pinterest chưa đăng nhập?)" if code in ("401", "403") else ""))
    return body


def login():
    """Dùng Chrome anh đang mở (01/12/2026): thử tìm một lần qua tab Pinterest, được thì bật chế độ chrome."""
    try:
        j = json.loads(_chrome_get(_search_url("video", "", "videos")))
        n = len(((j.get("resource_response") or {}).get("data") or {}).get("results") or [])
        if not n:
            raise RuntimeError("Tab Pinterest trong Chrome chưa đăng nhập (tìm thử ra 0 kết quả). Bạn đăng nhập pinterest.com trên Chrome rồi bấm lại.")
        D.mkdir(parents=True, exist_ok=True); MODE.write_text("chrome")
        LOGIN.update(state="ok", msg=f"Đã nối với Chrome, tìm thử ra {n} video.")
    except Exception as e:
        LOGIN.update(state="error", msg=str(e)[:300])
    return status()


def login_window():
    if LOGIN["state"] == "waiting":
        return status()
    threading.Thread(target=_login_run, daemon=True).start()
    time.sleep(0.3)
    return status()


# ── tìm ──
def _sess():
    ck = _kc_get()
    if not ck:
        raise RuntimeError("Chưa đăng nhập Pinterest")
    s = requests.Session()
    s.headers.update({"User-Agent": UA, "Accept": "application/json", "X-Requested-With": "XMLHttpRequest",
                      "X-Pinterest-PWS-Handler": "www/search/[scope].js", "X-CSRFToken": ck.get("csrftoken", "")})
    for k, v in ck.items():
        s.cookies.set(k, v, domain=".pinterest.com")
    return s


def _videos(pin):
    """Mọi video_list trong pin (video thường + story pin), trả về [(rộng, cao, url, kiểu)]."""
    out = []
    def walk(x):
        if isinstance(x, dict):
            for k, v in x.items():
                if k == "video_list" and isinstance(v, dict):
                    for vk, vv in v.items():
                        if isinstance(vv, dict) and vv.get("url"):
                            out.append((vv.get("width") or 0, vv.get("height") or 0, vv["url"], vk, vv.get("duration") or 0))
                else:
                    walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(pin)
    return out


def _slim(pin):
    vs = _videos(pin)
    if not vs:
        return None
    mp4 = sorted([v for v in vs if ".mp4" in v[2]], key=lambda v: -(v[0] * v[1]))
    hls = [v for v in vs if ".m3u8" in v[2]]
    prev = sorted(mp4, key=lambda v: v[0] * v[1])   # bản nhỏ nhất để xem trước
    img = pin.get("images") or {}
    th = (img.get("474x") or img.get("236x") or img.get("orig") or {})
    best = mp4[0] if mp4 else (max(hls, key=lambda v: v[0] * v[1]) if hls else None)
    dur = max((v[4] for v in vs), default=0)
    return {"id": str(pin.get("id")), "title": (pin.get("grid_title") or pin.get("title") or "").strip(),
            "desc": (pin.get("description") or "").strip()[:200],
            "thumb": th.get("url"), "tw": th.get("width"), "th": th.get("height"),
            "w": best[0] if best else 0, "h": best[1] if best else 0, "dur": round(dur / 1000) if dur > 1000 else round(dur),
            "src": best[2] if best else None, "hls": bool(best and ".m3u8" in best[2]),
            "preview": prev[0][2] if prev else None,
            "by": ((pin.get("pinner") or {}).get("full_name") or ""), "user": ((pin.get("pinner") or {}).get("username") or ""),
            "ad": bool(pin.get("is_promoted")),
            "saves": ((pin.get("aggregated_pin_data") or {}).get("aggregated_stats") or {}).get("saves") or pin.get("repin_count") or 0,
            "created": _iso(pin.get("created_at")), "link": pin.get("link") or ""}


def _iso(t):
    try:
        from email.utils import parsedate_to_datetime
        return parsedate_to_datetime(t).strftime("%Y-%m-%d")
    except Exception:
        return ""


def pin_id(x: str) -> str:
    m = re.search(r"pin/(\d+)", x or "") or re.fullmatch(r"\s*(\d{8,})\s*", x or "")
    return m.group(1) if m else ""


def info(x: str):
    """Thông tin 1 pin (không cần đăng nhập): tiêu đề, người đăng, lượt lưu, ngày, video."""
    pid = pin_id(x)
    if not pid:
        raise RuntimeError("Không đọc được mã pin từ link")
    s = requests.Session()
    s.headers.update({"User-Agent": UA, "Accept": "application/json", "X-Requested-With": "XMLHttpRequest", "X-Pinterest-PWS-Handler": "www/pin/[id].js"})
    s.get("https://www.pinterest.com/", timeout=20)
    src = f"/pin/{pid}/"
    r = s.get("https://www.pinterest.com/resource/PinResource/get/", params={"source_url": src, "data": json.dumps({"options": {"id": pid, "field_set_key": "detailed"}, "context": {}})}, timeout=25)
    p = (r.json().get("resource_response") or {}).get("data") or {}
    if not p:
        raise RuntimeError(f"Pinterest không trả pin {pid}")
    it = _slim(p)
    if not it:   # pin ảnh, không có video
        img = p.get("images") or {}
        th = img.get("474x") or img.get("orig") or {}
        it = {"id": pid, "title": (p.get("title") or p.get("grid_title") or "").strip(), "desc": "", "thumb": th.get("url"), "tw": th.get("width"), "th": th.get("height"),
              "src": None, "by": ((p.get("pinner") or {}).get("full_name") or ""), "saves": ((p.get("aggregated_pin_data") or {}).get("aggregated_stats") or {}).get("saves") or 0,
              "created": _iso(p.get("created_at")), "noVideo": True}
    else:
        _cache_put([it])
    it["desc"] = (p.get("description") or "").strip()
    it["board"] = ((p.get("board") or {}).get("name") or "")
    it["saved"] = it["id"] in _index()
    return it


def _cache_put(items):
    with _lock:
        c = json.loads(CACHE.read_text()) if CACHE.is_file() else {}
        for it in items:
            c[it["id"]] = it
        if len(c) > 4000:
            c = dict(list(c.items())[-3000:])
        D.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(c, ensure_ascii=False))


def _search_url(q, bookmark, scope):
    src = f"/search/{scope}/?q={urllib.parse.quote(q)}&rs=typed"
    opt = {"query": q, "scope": scope, "page_size": 50, "rs": "typed", "source_url": src, "bookmarks": [bookmark] if bookmark else [],
           "redux_normalize_feed": True, "auto_correction_disabled": False, "appliedProductFilters": "---"}
    return "https://www.pinterest.com/resource/BaseSearchResource/get/?" + urllib.parse.urlencode({"source_url": src, "data": json.dumps({"options": opt, "context": {}})})


def search(q: str, bookmark: str = "", scope: str = "videos"):
    q = (q or "").strip()
    if not q:
        return {"items": [], "bookmark": ""}
    url = _search_url(q, bookmark, scope)
    if MODE.is_file() and MODE.read_text().strip() == "chrome":
        raw = json.loads(_chrome_get(url))
    else:
        r = _sess().get(url, timeout=25)
        if r.status_code in (401, 403):
            raise RuntimeError("Phiên Pinterest hết hạn, đăng nhập lại")
        raw = r.json()
    return parse(raw)


def parse(raw):
    """Đọc kết quả tìm (từ máy chủ hoặc do tiện ích Chrome gửi về)."""
    if isinstance(raw, str):
        raw = json.loads(raw)
    j = raw.get("resource_response") or {}
    d = j.get("data") or {}
    res = d.get("results", []) if isinstance(d, dict) else (d or [])
    items = [x for x in (_slim(p) for p in res if isinstance(p, dict)) if x]
    _cache_put(items)
    saved = _index()
    for it in items:
        it["saved"] = it["id"] in saved
    return {"items": items, "bookmark": j.get("bookmark") or "", "raw": len(res)}


# ── tải ──
def _index():
    return json.loads(INDEX.read_text()) if INDEX.is_file() else {}


def _safe(s):
    s = re.sub(r"[\\/:*?\"<>|\n\r\t]+", " ", s or "").strip()
    return s[:60] or "khac"


# Thư mục theo TRẠNG THÁI ĐĂNG (01/12/2026, anh: "đã upload Facebook, đặt lịch rồi, quay lại bị lạc"):
#   1 · Chờ đăng/NN · <mã>.mp4                     video mới tải, chưa đăng
#   2 · Đã lên lịch/<dd-mm HHhMM>/NN · <mã>.mp4    anh bấm "Đã lên lịch" thì máy chuyển sang đây
# File bị kéo đi chỗ khác trong Finder vẫn tìm lại được theo mã pin. Sổ chung: Pinterest Stock/danh-sach.csv.
WAIT = "1 · Chờ đăng"
DONE = "2 · Đã lên lịch"
PROJ = "3 · Dự án"   # 07/12/2026: tải stock CHO 1 dự án video (vd "Từ bỏ giấc mơ") → 3 · Dự án/<tên>/, không lẫn với video chờ đăng Facebook


def _find(pid, hint=""):
    if hint and Path(hint).is_file():
        return Path(hint)
    for p in OUT.rglob(f"*{pid}.mp4"):
        if re.search(rf"(^|\D){pid}\.mp4$", p.name):
            return p
    return None


def _status(f: Path):
    return "project" if PROJ in f.parts else "scheduled" if DONE in f.parts else "wait"


def _col_of(f: Path) -> str:
    """Tên dự án = thư mục ngay dưới 3 · Dự án (anh đổi tên thư mục trong Finder thì theo tên mới)."""
    try:
        return f.relative_to(OUT / PROJ).parts[0]
    except (ValueError, IndexError):
        return ""


def _next_no():
    idx = _index()
    return max([int(v.get("no") or 0) for v in idx.values()] + [0]) + 1


def download(pid: str, q: str = "", col: str = ""):
    pid = re.sub(r"\D", "", str(pid))
    col = _safe(col) if col.strip() else ""
    idx = _index()
    if pid in idx:
        f0 = _find(pid, idx[pid].get("file"))
        if f0:
            if col and _col_of(f0) != col:   # đã tải trước đó cho chỗ khác: chép thêm 1 bản vào dự án này (bản cũ giữ nguyên)
                d = OUT / PROJ / col; d.mkdir(parents=True, exist_ok=True)
                dst = d / f0.name
                if not dst.exists():
                    shutil.copy(f0, dst)
                with _lock:
                    idx = _index(); v = idx[pid]
                    v.setdefault("cols", [])
                    if col not in v["cols"]:
                        v["cols"].append(col)
                    INDEX.write_text(json.dumps(idx, ensure_ascii=False, indent=1))
                return {"ok": True, "file": str(dst), "status": "project", "col": col, "copied": True}
            return {"ok": True, "file": str(f0), "already": True, "status": _status(f0), "col": _col_of(f0)}
        # đã xoá file trước đó: anh bấm tải lại thì tải lại vào Chờ đăng (giữ số cũ)
    c = json.loads(CACHE.read_text()) if CACHE.is_file() else {}
    it = c.get(pid)
    if not it or not it.get("src"):
        raise RuntimeError("Không thấy video của pin này, tìm lại rồi bấm")
    with _lock:
        nn = (idx.get(pid) or {}).get("no") or _next_no()
        folder = OUT / PROJ / col if col else OUT / WAIT
        folder.mkdir(parents=True, exist_ok=True)
        f = folder / f"{nn:02d} · {pid}.mp4"
    shutil.copy(preview(pid), f)
    with _lock:
        idx = _index()
        idx[pid] = {"file": str(f), "no": nn, "q": q, "title": it.get("title"), "by": it.get("by"), "saves": it.get("saves"), "thumb": it.get("thumb"),
                    "w": it.get("w"), "h": it.get("h"), "dur": it.get("dur"), "url": f"https://www.pinterest.com/pin/{pid}/",
                    "at": time.strftime("%Y-%m-%d %H:%M"), "size": f.stat().st_size, "status": "project" if col else "wait", **({"cols": [col]} if col else {})}
        INDEX.write_text(json.dumps(idx, ensure_ascii=False, indent=1))
        _csv_write(idx)
    return {"ok": True, "file": str(f), "status": "project" if col else "wait", "col": col}


def projects():
    """Các dự án đang có trong Pinterest Stock/3 · Dự án: tên + số video (đếm file thật trong thư mục)."""
    d = OUT / PROJ
    if not d.is_dir():
        return []
    return sorted(({"name": p.name, "n": len(list(p.glob("*.mp4"))), "at": p.stat().st_mtime} for p in d.iterdir() if p.is_dir()), key=lambda x: -x["at"])


def project_new(name: str):
    n = _safe(name) if name.strip() else ""
    if not n:
        raise ValueError("Đặt tên dự án đã")
    (OUT / PROJ / n).mkdir(parents=True, exist_ok=True)
    return {"ok": True, "name": n, "projects": projects()}


def project_items(name: str):
    """Video trong 1 dự án = file .mp4 trong thư mục dự án (kể cả bản chép từ Chờ đăng)."""
    d = OUT / PROJ / _safe(name)
    idx = _index(); out = []
    for f in sorted(d.glob("*.mp4"), key=lambda p: p.stat().st_mtime) if d.is_dir() else []:
        m = re.search(r"(\d{6,})\.mp4$", f.name); pid = m.group(1) if m else f.stem
        v = idx.get(pid, {})
        out.append({"id": pid, **v, "file": str(f), "exists": True, "status": "project", "col": d.name})
    return out


def mark(ids, on=True):
    """Đánh dấu đã lên lịch (chuyển file sang 2 · Đã lên lịch/<giờ>) hoặc trả về Chờ đăng."""
    stamp = time.strftime("%d-%m %Hh%M")
    n = 0
    with _lock:
        idx = _index()
        for pid in ids:
            pid = re.sub(r"\D", "", str(pid)); v = idx.get(pid)
            if not v:
                continue
            f = _find(pid, v.get("file"))
            if not f:
                continue
            if on and _status(f) == "wait":
                d = OUT / DONE / stamp
                v["sched_at"] = time.strftime("%Y-%m-%d %H:%M")
            elif not on and _status(f) == "scheduled":
                d = OUT / WAIT
                v.pop("sched_at", None)
            else:
                continue
            d.mkdir(parents=True, exist_ok=True)
            dst = d / f.name
            shutil.move(str(f), dst)
            v["file"] = str(dst); v["status"] = "scheduled" if on else "wait"; n += 1
            old = f.parent
            if old != OUT / WAIT and old.is_dir() and not [p for p in old.iterdir() if p.name != ".DS_Store"]:
                shutil.rmtree(old, ignore_errors=True)
        INDEX.write_text(json.dumps(idx, ensure_ascii=False, indent=1))
        _csv_write(idx)
    return {"ok": True, "n": n, "folder": stamp if on else WAIT, "counts": counts()}


def delete(ids):
    """Xoá file (chuyển vào Thùng rác macOS, lấy lại được) nhưng GIỮ dòng trong sổ: pin vẫn tính là đã tải,
    lần sau tìm vẫn bị ẩn, không tải trùng. (01/12/2026)"""
    trash = Path.home() / ".Trash"
    n = 0
    with _lock:
        idx = _index()
        for pid in ids:
            pid = re.sub(r"\D", "", str(pid)); v = idx.get(pid)
            if not v:
                continue
            f = _find(pid, v.get("file"))
            if f:
                dst = trash / f.name
                if dst.exists():
                    dst = trash / f"{f.stem} {time.strftime('%H%M%S')}{f.suffix}"
                shutil.move(str(f), dst)
                old = f.parent
                if old.parent == OUT / DONE and not [p for p in old.iterdir() if p.name != ".DS_Store"]:
                    shutil.rmtree(old, ignore_errors=True)
            v["deleted_at"] = time.strftime("%Y-%m-%d %H:%M"); n += 1
        INDEX.write_text(json.dumps(idx, ensure_ascii=False, indent=1))
        _csv_write(idx)
    return {"ok": True, "n": n, "counts": counts()}


def counts():
    w = OUT / WAIT
    return {"wait": len(list(w.glob("*.mp4"))) if w.is_dir() else 0, "scheduled": len(list((OUT / DONE).rglob("*.mp4"))) if (OUT / DONE).is_dir() else 0}


def _csv_write(idx):
    import csv
    OUT.mkdir(parents=True, exist_ok=True)
    rows = sorted(idx.items(), key=lambda x: x[1].get("no") or 0)
    with open(OUT / "danh-sach.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["stt", "trang_thai", "len_lich_luc", "file", "pin", "nguon_tham_khao", "tieu_de", "nguoi_dang", "luot_luu", "do_dai_giay", "tai_luc"])
        for pid, v in rows:
            q = v.get("q") or ""
            src = f"https://www.pinterest.com/pin/{q[4:]}/" if q.startswith("pin-") else (f"tìm: {q}" if q else "")
            f = Path(v.get("file") or "")
            w.writerow([v.get("no"), {"scheduled": "Đã lên lịch", "project": "Dự án"}.get(v.get("status"), "Chờ đăng"), v.get("sched_at", ""),
                        str(f.relative_to(OUT)) if OUT in f.parents else f.name, v.get("url"), src, v.get("title") or "", v.get("by") or "",
                        v.get("saves") or 0, v.get("dur") or "", v.get("at")])


PREV = D / "prev"


_plocks = {}
_pool = None


def warm(ids):
    """Chuyển sẵn bản xem nhẹ (540p) cho vài video kế tiếp, 2 việc cùng lúc, để không giành mạng với video đang xem."""
    global _pool
    from concurrent.futures import ThreadPoolExecutor
    if _pool is None:
        _pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="pinwarm")
    n = 0
    for pid in ids[:4]:
        pid = re.sub(r"\D", "", str(pid))
        if pid and not cached_prev(pid):
            _pool.submit(lambda p=pid: _try(_sd_file, p)); n += 1
    return {"ok": True, "queued": n}


# ---- Xem trước nhẹ (01/12/2026, anh: "xem dạng mobile load chậm, đứng yên vẫn chậm") ----
# Trước: chờ ffmpeg kéo trọn bản 720p rồi mới gửi (8 giây). Giờ: lấy biến thể ~540p trong m3u8,
# xuất mp4 phân mảnh ra luồng, gửi tới trình duyệt ngay khi có đoạn đầu, đồng thời ghi <id>.sd.mp4.
# Bản 720p đầy đủ (<id>.mp4) chỉ làm khi anh bấm tải.
SD_W = 540


def cached_prev(pid):
    pid = re.sub(r"\D", "", str(pid))
    for n in (f"{pid}.mp4", f"{pid}.sd.mp4"):
        p = PREV / n
        if p.is_file() and p.stat().st_size > 1000:
            return p
    return None


def _item(pid):
    c = json.loads(CACHE.read_text()) if CACHE.is_file() else {}
    it = c.get(pid)
    if not it or not it.get("src"):
        raise RuntimeError("Không thấy video của pin này")
    return it


def _sd_inputs(src):
    """m3u8 gốc → [-i video_540, -i audio] (không có thì dùng nguyên m3u8)."""
    try:
        txt = requests.get(src, headers={"User-Agent": UA}, timeout=10).text
    except Exception:
        return ["-i", src], ["-map", "0:v:0?", "-map", "0:a:0?"]
    base = src.rsplit("/", 1)[0] + "/"
    lines = txt.splitlines()
    vs, aud = [], None
    for k, ln in enumerate(lines):
        if ln.startswith("#EXT-X-MEDIA") and "TYPE=AUDIO" in ln:
            m = re.search(r'URI="([^"]+)"', ln)
            aud = aud or (m and urllib.parse.urljoin(base, m.group(1)))
        if ln.startswith("#EXT-X-STREAM-INF"):
            m = re.search(r"RESOLUTION=(\d+)x(\d+)", ln)
            uri = next((x for x in lines[k + 1:] if x and not x.startswith("#")), None)
            if m and uri:
                vs.append((int(m.group(1)), urllib.parse.urljoin(base, uri)))
    if not vs:
        return ["-i", src], ["-map", "0:v:0?", "-map", "0:a:0?"]
    w, v = min(vs, key=lambda x: (abs(x[0] - SD_W), -x[0]))
    ua = ["-user_agent", UA]
    if aud:
        return ua + ["-i", v] + ua + ["-i", aud], ["-map", "0:v:0", "-map", "1:a:0"]
    return ua + ["-i", v], ["-map", "0:v:0", "-map", "0:a:0?"]


def _sd_cmd(it, out):
    ins, maps = _sd_inputs(it["src"])
    return ["ffmpeg", "-y", "-loglevel", "error"] + ins + maps + ["-c", "copy", "-bsf:a", "aac_adtstoasc",
            "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-frag_duration", "400000", "-f", "mp4", out]


def _sd_file(pid):
    if cached_prev(pid):
        return cached_prev(pid)
    it = _item(pid)
    if not it.get("hls"):
        return preview(pid)
    PREV.mkdir(parents=True, exist_ok=True)
    tmp = PREV / f"{pid}.sd.part.mp4"
    r = subprocess.run(_sd_cmd(it, str(tmp)), capture_output=True, text=True, timeout=300)
    if r.returncode:
        tmp.unlink(missing_ok=True)
        raise RuntimeError("ffmpeg: " + r.stderr[-200:])
    tmp.rename(PREV / f"{pid}.sd.mp4")
    return PREV / f"{pid}.sd.mp4"


def stream_sd(pid, write):
    """Gửi bản xem nhẹ ngay khi ffmpeg có đoạn đầu (write(bytes)); xong trọn thì giữ lại làm <id>.sd.mp4."""
    pid = re.sub(r"\D", "", str(pid))
    it = _item(pid)
    PREV.mkdir(parents=True, exist_ok=True)
    tmp = PREV / f"{pid}.sd.{threading.get_ident()}.part.mp4"
    p = subprocess.Popen(_sd_cmd(it, "pipe:1"), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    ok = False
    try:
        with open(tmp, "wb") as fh:
            while True:
                ch = p.stdout.read(1 << 16)
                if not ch:
                    break
                fh.write(ch)
                write(ch)
        ok = p.wait(timeout=60) == 0
    finally:
        if p.poll() is None:
            p.kill()
        if ok and tmp.stat().st_size > 1000 and not cached_prev(pid):
            tmp.rename(PREV / f"{pid}.sd.mp4")
        else:
            tmp.unlink(missing_ok=True)


def _try(fn, *a):
    try:
        return fn(*a)
    except Exception:
        return None


def preview(pid: str) -> Path:
    """Bản mp4 để xem trước (pin chỉ có HLS): ffmpeg chép luồng sang mp4, giữ ở data/pinstock/prev; tải về dùng lại file này."""
    pid = re.sub(r"\D", "", str(pid))
    f = PREV / f"{pid}.mp4"
    if f.is_file() and f.stat().st_size > 1000:
        return f
    with _lock:
        lk = _plocks.setdefault(pid, threading.Lock())
    with lk:   # chuyển sẵn và anh lướt tới cùng lúc: chỉ chạy ffmpeg 1 lần
        return _preview(pid, f)


def _preview(pid, f):
    if f.is_file() and f.stat().st_size > 1000:
        return f
    c = json.loads(CACHE.read_text()) if CACHE.is_file() else {}
    it = c.get(pid)
    if not it or not it.get("src"):
        raise RuntimeError("Không thấy video của pin này")
    PREV.mkdir(parents=True, exist_ok=True)
    tmp = PREV / f"{pid}.part.mp4"
    if it.get("hls"):
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-user_agent", UA, "-i", it["src"], "-c", "copy", "-bsf:a", "aac_adtstoasc", "-movflags", "+faststart", str(tmp)], capture_output=True, text=True, timeout=300)
        if r.returncode:
            raise RuntimeError("ffmpeg: " + r.stderr[-200:])
    else:
        with requests.get(it["src"], headers={"User-Agent": UA}, stream=True, timeout=60) as r:
            r.raise_for_status()
            with open(tmp, "wb") as fh:
                for ch in r.iter_content(1 << 16):
                    fh.write(ch)
    tmp.rename(f)
    return f


def saved():
    idx = _index()
    out = []
    for k, v in idx.items():
        f = _find(k, v.get("file"))
        out.append({"id": k, **v, "file": str(f) if f else v.get("file"), "exists": bool(f), "status": _status(f) if f else "deleted"})
    out.sort(key=lambda x: x.get("at", ""), reverse=True)
    return {"items": out, "out": str(OUT), "counts": counts(), "projects": projects()}


def reveal(pid: str = ""):
    if pid.startswith("proj:"):
        d = OUT / PROJ / _safe(pid[5:]); d.mkdir(parents=True, exist_ok=True); subprocess.run(["open", str(d)]); return {"ok": True}
    if pid in ("wait", "scheduled"):
        d = OUT / (WAIT if pid == "wait" else DONE)
        d.mkdir(parents=True, exist_ok=True); subprocess.run(["open", str(d)]); return {"ok": True}
    if pid == "ext":
        subprocess.run(["open", str(ROOT / "tools" / "pin-ext")]); return {"ok": True}
    idx = _index()
    p_ = re.sub(r"\D", "", str(pid)); f = _find(p_, idx.get(p_, {}).get("file")) if p_ else None
    if f:
        subprocess.run(["open", "-R", f])
    else:
        OUT.mkdir(parents=True, exist_ok=True)
        subprocess.run(["open", str(OUT)])
    return {"ok": True}


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "login":
        print(login())
    elif a and a[0] == "search":
        r = search(" ".join(a[1:]))
        print(r["raw"], "pin,", len(r["items"]), "video")
        for it in r["items"][:5]:
            print(it["id"], it["w"], "x", it["h"], it["dur"], "s", it["hls"], it["title"][:50])

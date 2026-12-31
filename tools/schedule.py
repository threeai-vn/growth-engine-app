"""Hẹn giờ đăng hàng loạt lên Facebook (Reels của Trang) và YouTube (Shorts) qua Composio, đăng tự động đúng giờ.

Cách mỗi nền tảng tự đăng đúng giờ (không cần máy anh bật lúc đó):
- Facebook: FACEBOOK_PUBLISH_PAGE_REEL tải MP4 lên với video_state=SCHEDULED + scheduled_publish_time. Meta giữ và tự đăng.
  Giới hạn của Meta: giờ hẹn cách hiện tại 10 phút đến 29 ngày; tối đa 30 reel / 24 giờ / Trang.
- YouTube: tải lên RIÊNG TƯ (yt_upload) rồi đặt status.publishAt qua `composio proxy` (videos.update). YouTube tự chuyển công khai.
  Quota mặc định của YouTube Data API ~6 lượt tải / ngày / dự án Google, nên lượt hẹn quá nhiều có thể bị từ chối giữa chừng.

Cấu hình theo dự án (projects/<pid>/project.json → "publish"):
  {"fb_page_id", "fb_page_name", "yt_account", "yt_channel", "slots": ["07:00", "19:00"], "plats": ["fb", "yt"]}
Kết quả từng video: data/clone/<key>/schedule.json
  {"at": unix, "plats": [...], "state": "queued|running|scheduled|partial|error", "fb": {...}, "yt": {...}, "t": unix}
Thử không đăng thật: biến môi trường RR_SCHED_DRY=1 (giả lập, ghi id giả).
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import project as PRJ  # noqa: E402
import publish  # noqa: E402
import studio  # noqa: E402

COMPOSIO = shutil.which("composio") or str(Path.home() / ".local/bin/composio")
TZ = dt.timezone(dt.timedelta(hours=7))   # giờ Việt Nam
FB_MIN, FB_MAX, FB_DAY = 10 * 60, 29 * 86400, 30
LEAD = 30 * 60   # khe giờ đầu tiên phải cách bây giờ ít nhất 30 phút (tải lên mất vài phút + luật 10 phút của Meta)
DEFAULT = {"slots": ["19:00"], "plats": ["fb", "yt"], "freq": "1d", "every": 1, "weekdays": []}
# Tần suất có sẵn: giờ gợi ý theo người xem của kênh (19:00 VN = 7:00 sáng New York;
# 07:00 VN = 19:00 New York + sáng Đông Nam Á; 12:00 VN = trưa châu Á).
FREQS = {
    "1d": {"label": "1 video / ngày", "slots": ["19:00"], "every": 1, "weekdays": []},
    "2d": {"label": "2 video / ngày", "slots": ["07:00", "19:00"], "every": 1, "weekdays": []},
    "3d": {"label": "3 video / ngày", "slots": ["07:00", "12:00", "19:00"], "every": 1, "weekdays": []},
    "alt": {"label": "Cách 1 ngày", "slots": ["19:00"], "every": 2, "weekdays": []},
    "3w": {"label": "3 video / tuần", "slots": ["19:00"], "every": 1, "weekdays": [0, 2, 4]},
}
_TGT: dict = {"t": 0, "v": None}


def dry() -> bool:
    return os.environ.get("RR_SCHED_DRY") == "1"


# ------------------------------------------------------------------ Composio
def _json_in(text: str):
    for i, ch in enumerate(text):
        if ch in "{[":
            try:
                return json.JSONDecoder().raw_decode(text[i:])[0]
            except Exception:
                continue
    return None


def _run(args: list[str], timeout: int = 120, data: str | None = None) -> dict:
    r = subprocess.run([COMPOSIO, *args], capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL if data is None else None,
                       input=data, cwd=str(Path.home()))
    res = _json_in((r.stdout or "") + (r.stderr or ""))
    if res is None:
        raise RuntimeError(" ".join(((r.stdout or "") + (r.stderr or "")).split())[:300] or "Composio không trả lời")
    return res


# Composio có nhiều kết nối cùng nền tảng thì phải ghi rõ dùng cái nào khi lệnh không nêu tài khoản: đặt tên (alias) của nó vào biến môi trường.
# Chỉ có 1 kết nối thì để trống. YT_READ chỉ dùng cho lệnh ĐỌC; lệnh đăng / sửa không ghi tài khoản thì để Composio báo lỗi, tránh đăng nhầm kênh.
FB_ACCOUNT = os.environ.get("GE_FB_ACCOUNT", "")
YT_READ = os.environ.get("GE_YT_ACCOUNT", "")


def fb_account(slug: str, account: str = "") -> str:
    if not account and slug.upper().startswith(("YOUTUBE_LIST_", "YOUTUBE_GET_", "YOUTUBE_SEARCH_")):
        return YT_READ
    return account or (FB_ACCOUNT if slug.upper().startswith("FACEBOOK_") else "")


def execute(slug: str, args: dict, account: str = "", timeout: int = 900) -> dict:
    account = fb_account(slug, account)
    res = _run(["execute", slug, "-d", json.dumps(args, ensure_ascii=False), *(["--account", account] if account else [])], timeout)
    if not isinstance(res, dict) or not res.get("successful"):
        err = (res or {}).get("error") if isinstance(res, dict) else res
        raise RuntimeError(" ".join(str(err).split())[:400])
    return res.get("data") or {}


def proxy(url: str, method: str = "GET", body: dict | None = None, account: str = "", toolkit: str = "youtube") -> dict:
    if toolkit == "facebook" and not account:
        account = FB_ACCOUNT
    if toolkit == "youtube" and not account and method.upper() == "GET":
        account = YT_READ
    a = ["proxy", url, "--toolkit", toolkit, "--method", method, *(["--account", account] if account else [])]
    if body is not None:
        a += ["-H", "content-type: application/json", "-d", json.dumps(body, ensure_ascii=False)]
    res = _run(a, 120)
    d = res.get("data", res) if isinstance(res, dict) else res
    if isinstance(d, dict) and d.get("error"):
        raise RuntimeError(" ".join(json.dumps(d["error"], ensure_ascii=False).split())[:400])
    return d if isinstance(d, dict) else {}


def human(err: str) -> str:
    """Lỗi API → câu ngắn."""
    if "quotaExceeded" in err or "exceeded your" in err:
        return ("YouTube đã hết hạn mức API hôm nay (Google tính chung cho cả ứng dụng Composio). Hạn mức mới vào 14:00–15:00 giờ Việt Nam; "
                "muốn ổn định thì kết nối YouTube bằng ứng dụng Google Cloud riêng của anh")
    if "(#200)" in err or "permission" in err.lower():
        return "Facebook từ chối quyền đăng lên Trang này: kết nối lại Facebook và tick quyền quản lý Trang"
    return err


def targets(fresh: bool = False) -> dict:
    """Trang Facebook và kênh YouTube đang kết nối (không giữ access token)."""
    if not fresh and _TGT["v"] and time.time() - _TGT["t"] < 600:
        return _TGT["v"]
    out = {"fb": [], "yt": [], "errors": []}
    try:
        d = execute("FACEBOOK_LIST_MANAGED_PAGES", {}, timeout=60)
        out["fb"] = [{"id": p["id"], "name": p.get("name", "")} for p in (d.get("data") or []) if "CREATE_CONTENT" in (p.get("tasks") or ["CREATE_CONTENT"])]
    except Exception as e:  # noqa: BLE001
        out["errors"].append(f"Facebook: {e}")
    try:
        conns = _json_in(subprocess.run([COMPOSIO, "connections", "list"], capture_output=True, text=True, timeout=45, stdin=subprocess.DEVNULL,
                                        cwd=str(Path.home())).stdout) or {}
        for a in conns.get("youtube") or []:
            if a.get("status") != "ACTIVE":
                continue
            acc = a.get("alias") or a.get("word_id") or a.get("id")
            try:
                ch = (proxy("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", account=acc).get("items") or [{}])[0]
                out["yt"].append({"account": acc, "channel_id": ch.get("id", ""), "name": (ch.get("snippet") or {}).get("title") or acc})
            except Exception as e:  # noqa: BLE001   vẫn cho chọn tài khoản (chưa đọc được tên kênh) để lưu cấu hình
                out["yt"].append({"account": acc, "channel_id": "", "name": f"{acc} (chưa đọc được tên kênh)"})
                out["errors"].append(f"YouTube {acc}: {human(str(e))}")
    except Exception as e:  # noqa: BLE001
        out["errors"].append(f"YouTube: {e}")
    _TGT.update(t=time.time(), v=out)
    return out


def usage() -> dict:
    """Trang / kênh nào đang được dự án nào dùng để hẹn giờ đăng: {"fb": {page_id: [tên dự án]}, "yt": {account: [tên dự án]}}."""
    out = {"fb": {}, "yt": {}}
    for p in PRJ.registry():
        c = PRJ.load(p["id"]).get("publish") or {}
        nm = p.get("name") or p["id"]
        if c.get("fb_page_id"):
            out["fb"].setdefault(c["fb_page_id"], []).append(nm)
        if c.get("yt_account"):
            out["yt"].setdefault(c["yt_account"], []).append(nm)
    return out


# ------------------------------------------------------------------ cấu hình dự án
def cfg(pid: str) -> dict:
    return DEFAULT | (PRJ.load(pid).get("publish") or {})


def set_cfg(pid: str, d: dict) -> dict:
    f = PRJ.load(pid)["dir"] / "project.json"
    c = json.loads(f.read_text())
    cur = c.get("publish") or {}
    for k in ("fb_page_id", "fb_page_name", "yt_account", "yt_channel"):
        if k in d:
            cur[k] = str(d[k] or "")
    if "slots" in d:
        cur["slots"] = sorted({s for s in d["slots"] if re.fullmatch(r"([01]?\d|2[0-3]):[0-5]\d", str(s))}, key=lambda s: (int(s.split(":")[0]), s)) or DEFAULT["slots"]
        cur["slots"] = [f"{int(s.split(':')[0]):02d}:{s.split(':')[1]}" for s in cur["slots"]]
    if "freq" in d and (d["freq"] in FREQS or d["freq"] == "custom"):
        cur["freq"] = d["freq"]
        if d["freq"] in FREQS:
            cur |= {k: FREQS[d["freq"]][k] for k in ("slots", "every", "weekdays")}
    if d.get("freq") == "custom" and "slots" not in d and not cur.get("slots"):
        cur["slots"] = DEFAULT["slots"]
    if "every" in d:
        cur["every"] = max(1, min(7, int(d["every"] or 1)))
    if "weekdays" in d:
        cur["weekdays"] = sorted({int(x) for x in d["weekdays"] or [] if 0 <= int(x) <= 6})
    if "plats" in d:
        cur["plats"] = [p for p in ("fb", "yt") if p in (d["plats"] or [])]
    c["publish"] = cur
    f.write_text(json.dumps(c, ensure_ascii=False, indent=2) + "\n")
    return cfg(pid)


# ------------------------------------------------------------------ trạng thái từng video
def info(key: str) -> dict:
    try:
        return json.loads((studio.CLONE / key / "schedule.json").read_text())
    except Exception:
        return {}


def _save(key: str, s: dict) -> None:
    s["t"] = int(time.time())
    plats = s.get("plats") or []
    oks = [bool((s.get(p) or {}).get("ok")) for p in plats]
    errs = [bool((s.get(p) or {}).get("err")) for p in plats]
    if s.get("state") not in ("queued", "running", "redo"):   # redo = anh đã bấm "Hẹn lại phần lỗi", chờ chọn giờ mới · đang chạy thì giữ "running" tới khi xong hết các nền tảng
        s["state"] = "scheduled" if all(oks) else "partial" if any(oks) else "error" if any(errs) else s.get("state", "queued")
    f = studio.CLONE / key / "schedule.json"
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(s, ensure_ascii=False, indent=1))
    tmp.replace(f)


def fb_hen(page: str, fields: str = "id,message,scheduled_publish_time") -> list[dict]:
    """MỌI bài đang hẹn của 1 Trang, lật từng trang 20 bài (20/12/2026).
    Gọi 1 lượt limit 70 thì Facebook trả về RỖNG không báo lỗi khi Trang có ~40 bài, app tưởng trống và bước chống đăng trùng bị mù.
    Đọc không trọn thì ném lỗi, không bao giờ trả danh sách thiếu."""
    import urllib.error
    import urllib.request
    from urllib.parse import quote
    G = "https://graph.facebook.com/v21.0/"
    tok = proxy(f"{G}{page}?fields=access_token", toolkit="facebook").get("access_token")
    if not tok:
        raise RuntimeError("Không lấy được quyền đọc lịch của Trang, kết nối lại Facebook")
    out, after = {}, ""
    for _ in range(40):
        u = f"{G}{page}/scheduled_posts?fields={quote(fields, safe=',')}&limit=20" + (f"&after={quote(after)}" if after else "")
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={"Authorization": "Bearer " + tok}), timeout=60) as r:
                d = json.load(r)
        except urllib.error.HTTPError as e:
            raise RuntimeError("Facebook: " + " ".join(e.read().decode(errors="replace").split())[:300]) from None
        if not isinstance(d.get("data"), list):
            raise RuntimeError("Facebook trả lịch hẹn rỗng, chưa đọc được")
        out.update({x["id"]: x for x in d["data"]})
        pg = d.get("paging") or {}
        after = (pg.get("cursors") or {}).get("after") if pg.get("next") else ""
        if not after:
            return list(out.values())
    raise RuntimeError("Lịch hẹn của Trang quá dài, chưa đọc hết")


_PB: dict = {}


def page_busy(pid: str, fresh: bool = False) -> list[dict]:
    """Bài ĐÃ HẸN sẵn trên Trang Facebook của dự án (kể cả bài anh tự hẹn trong Meta Business Suite): [{at, title}].
    Đọc lại tối đa 2 phút / lần. Lỗi đọc thì trả [] (không chặn việc xếp lịch)."""
    page = cfg(pid).get("fb_page_id")
    if not page or dry():
        return []
    hit = _PB.get(page)
    if hit and not fresh and time.time() - hit[0] < 120:
        return hit[1]
    out = []
    try:
        for x in fb_hen(page):
            at = int(x.get("scheduled_publish_time") or 0)
            if at > time.time():
                out.append({"at": at, "title": ((x.get("message") or "").split("\n")[0])[:90], "id": x.get("id", "")})
    except Exception:  # noqa: BLE001
        return hit[1] if hit else []
    _PB[page] = (time.time(), sorted(out, key=lambda x: x["at"]))
    return _PB[page][1]


def taken(pid: str) -> set[int]:
    """Các mốc giờ dự án đã có video hẹn (để lượt sau không chồng lên)."""
    out = set()
    for f in studio.CLONE.glob("*/schedule.json"):
        if studio.owner(f.parent.name) == pid:
            try:
                s = json.loads(f.read_text())
                if s.get("state") != "error" and s.get("at", 0) > time.time():
                    out.add(int(s["at"]))
            except Exception:
                pass
    return out | {x["at"] for x in page_busy(pid)}


FB_REEL_MAX = 90   # giây: Reels API của Meta chỉ nhận video 3–90 giây


def dur(key: str) -> float:
    import yt_upload
    f = studio.CLONE / key / f"{key}_clone.mp4"
    return round(yt_upload.duration(f), 1) if f.exists() else 0.0


def title_of(key: str) -> str:
    """Tên BẢN CỦA MÌNH (không phải caption video mẫu): Bộ đăng → <title> của film → mô tả câu chuyện."""
    d = studio.CLONE / key
    t = (publish.get(key) or {}).get("title") or ""
    if not t and key.startswith("lyric_"):   # clip karaoke chưa có Bộ đăng: hiện đúng tiêu đề máy sẽ đăng (khuôn Bài hát), không phải tên MV gốc
        try:
            t = publish._song_kit(key)[0]
        except Exception:
            pass
    if not t and (d / "film.html").exists():
        m = re.search(r"<title>([^<]{3,120})</title>", (d / "film.html").read_text()[:4000])
        t = m.group(1).strip() if m else ""
    if not t:
        for f in ("story.json", "content.json"):
            try:
                j = json.loads((d / f).read_text())
                t = (j.get("story") or j).get("mo_ta") or ""
                if t:
                    break
            except Exception:
                pass
    return " ".join(t.split())[:110] or key


def poster(key: str) -> str:
    """Ảnh nhỏ của bản của mình (khung ở giây 1.5), làm 1 lần rồi giữ: data/clone/<key>/poster.jpg."""
    d = studio.CLONE / key
    f, mp4 = d / "poster.jpg", d / f"{key}_clone.mp4"
    if mp4.exists() and (not f.exists() or f.stat().st_mtime < mp4.stat().st_mtime):
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "1.5", "-i", str(mp4), "-frames:v", "1", "-vf", "scale=160:-2", "-q:v", "5", str(f)],
                       capture_output=True, timeout=30)
    return f"clone/{key}/poster.jpg?v={int(f.stat().st_mtime)}" if f.exists() else ""


def plan(pid: str, keys: list[str], start: str = "", slots: list[str] | None = None, per_day: int = 0,
         every: int | None = None, weekdays: list[int] | None = None) -> list[dict]:
    """Xếp các video vào khe giờ trống kế tiếp: mỗi ngày đúng các giờ trong `slots`, bắt đầu từ ngày `start` (YYYY-MM-DD, trống = hôm nay).
    Bỏ khe đã có video hẹn của dự án và khe cách bây giờ chưa đủ 30 phút."""
    c = cfg(pid)
    slots = slots or c["slots"]
    every = max(1, int(every if every is not None else c.get("every") or 1))
    weekdays = list(weekdays if weekdays is not None else c.get("weekdays") or [])
    now = time.time()
    day = dt.datetime.strptime(start, "%Y-%m-%d").replace(tzinfo=TZ) if start else dt.datetime.now(TZ).replace(hour=0, minute=0, second=0, microsecond=0)
    day0 = day
    busy = taken(pid)
    out, i = [], 0
    for _ in range(400):
        if i >= len(keys):
            break
        on = day.weekday() in weekdays if weekdays else (day - day0).days % every == 0
        for s in (slots[: per_day or None] if on else []):
            h, m = map(int, s.split(":"))
            at = int(day.replace(hour=h, minute=m).timestamp())
            if at < now + LEAD or at in busy:
                continue
            if at > now + FB_MAX:
                break
            out.append({"key": keys[i], "at": at, "when": dt.datetime.fromtimestamp(at, TZ).strftime("%a %d/%m %H:%M"), "dur": dur(keys[i]),
                        "title": title_of(keys[i]), "thumb": poster(keys[i])})
            i += 1
            if i >= len(keys):
                break
        day += dt.timedelta(days=1)
    return out


def enqueue(pid: str, items: list[dict], plats: list[str], now: bool = False) -> int:
    """now=True: đăng ngay (công khai luôn), không hẹn giờ."""
    import jobs
    c = cfg(pid)
    if "fb" in plats and not c.get("fb_page_id"):
        raise ValueError("Chưa chọn Trang Facebook cho dự án này")
    if "yt" in plats and not c.get("yt_account"):
        raise ValueError("Chưa chọn kênh YouTube cho dự án này")
    n = 0
    for it in items:
        key, at = it["key"], int(it["at"])
        if not (studio.CLONE / key / f"{key}_clone.mp4").exists():
            continue
        prev = info(key)
        if prev.get("state") in ("queued", "running", "scheduled"):
            continue
        if now:
            at = int(time.time())
        elif at < time.time() + FB_MIN + 120:
            raise ValueError(f"Giờ hẹn {dt.datetime.fromtimestamp(at, TZ):%H:%M %d/%m} quá sát hiện tại (cần cách ít nhất 12 phút)")
        done = [p for p in prev.get("plats") or [] if (prev.get(p) or {}).get("ok")]   # nền tảng đã hẹn xong ở lượt trước: giữ, không tải lại
        import dist
        todo = [p for p in plats if p not in done and not dist.marked(pid, "v:" + key, p)]   # anh đã tự đăng nơi đó (Bộ đăng) thì không đăng lần hai
        if not todo:
            continue
        keep = {p: prev[p] for p in done}
        _save(key, {"at": at, "plats": done + todo, "state": "queued", "pid": pid, "now": now, **keep})
        jobs.enqueue("sched", key, at=at, plats=todo, pid=pid, now=now)
        n += 1
    return n


# ------------------------------------------------------------------ chạy 1 video (thợ gọi)
def _fb_text(pub: dict) -> str:
    return ((pub.get("fb_title") or pub.get("title") or "") + ("\n\n" + pub["description"] if pub.get("description") else "")).strip()


def run(key: str, at: int, plats: list[str], pid: str, now: bool = False) -> dict:
    if not key or not (studio.CLONE / key).is_dir():
        raise ValueError(f"Không có video {key!r}")
    s = info(key) or {"at": at, "plats": plats, "pid": pid}
    s.update(at=at, plats=list(dict.fromkeys((s.get("plats") or []) + list(plats))), state="running")
    _save(key, s)
    try:   # 03/12: reel đã chốt bìa mà video chưa mang bìa (dán dở / hỏng) → dán lại trước khi tải lên
        import reel_cover
        if reel_cover.on(pid) and reel_cover._need(pid, key):
            reel_cover.stamp(pid, key)
    except Exception as e:
        print("reel_cover trước khi đăng:", e)
    c = cfg(pid)
    mp4 = studio.CLONE / key / f"{key}_clone.mp4"
    pub = publish.get(key) or ({} if dry() else publish.make(key))
    iso = dt.datetime.fromtimestamp(at, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if "fb" in plats and not (s.get("fb") or {}).get("ok"):
        try:
            as_reel = dur(key) <= FB_REEL_MAX   # Reels API chỉ nhận 3–90 giây; dài hơn thì đăng video thường của Trang (cũng hẹn giờ được)
            if not now and at - time.time() < FB_MIN + 60:
                raise RuntimeError("Giờ hẹn đã quá sát (Meta cần cách ít nhất 10 phút); chọn giờ khác")
            if dry():
                d = {"video_id": f"dry-fb-{int(time.time())}"}
            else:
                if not c.get("fb_page_id"):
                    raise RuntimeError("Chưa chọn Trang Facebook cho dự án")
                if as_reel:
                    d = execute("FACEBOOK_PUBLISH_PAGE_REEL", {"page_id": c["fb_page_id"], "video": str(mp4), "description": _fb_text(pub)[:2200],
                                                              **({"video_state": "PUBLISHED"} if now else {"video_state": "SCHEDULED", "scheduled_publish_time": at})})
                else:
                    d = execute("FACEBOOK_CREATE_VIDEO_POST", {"page_id": c["fb_page_id"], "video": str(mp4), "title": (pub.get("title") or "")[:250],
                                                              "description": _fb_text(pub)[:5000],
                                                              **({"published": True} if now else {"published": False, "scheduled_publish_time": at})})
            vid = d.get("video_id") or d.get("id") or (d.get("response_data") or {}).get("video_id") or ""
            s["fb"] = {"ok": True, "at": at, "kind": "reel" if as_reel else "video", "id": str(vid), "page": c.get("fb_page_name") or c.get("fb_page_id", ""), "t": int(time.time()),
                       "url": (f"https://www.facebook.com/reel/{vid}" if as_reel else f"https://www.facebook.com/{c.get('fb_page_id')}/videos/{vid}") if vid and not dry() else ""}
        except Exception as e:  # noqa: BLE001
            s["fb"] = {"ok": False, "err": human(str(e))[:400], "t": int(time.time())}
        _save(key, s)
    if "yt" in plats and not (s.get("yt") or {}).get("ok"):
        try:
            import yt_upload
            if dry():
                vid = f"dry-yt-{int(time.time())}"
            else:
                y = yt_upload.upload(key, "private", account=c.get("yt_account") or "")
                vid = y["video_id"]
                cur = (proxy(f"https://www.googleapis.com/youtube/v3/videos?part=status&id={vid}", account=c.get("yt_account") or "").get("items") or [{}])[0].get("status") or {}
                if cur.get("privacyStatus") == "public":
                    raise RuntimeError(f"Video {vid} đã công khai trên YouTube, không hẹn lại được")
                st = {k: cur[k] for k in ("license", "embeddable", "publicStatsViewable", "selfDeclaredMadeForKids", "containsSyntheticMedia") if k in cur}
                st |= {"privacyStatus": "private", "publishAt": iso}
                r = proxy("https://www.googleapis.com/youtube/v3/videos?part=status", "PUT", {"id": vid, "status": st}, account=c.get("yt_account") or "")
                if (r.get("status") or {}).get("publishAt") is None:
                    raise RuntimeError("YouTube không nhận giờ hẹn: " + json.dumps(r, ensure_ascii=False)[:300])
            s["yt"] = {"ok": True, "at": at, "id": vid, "channel": c.get("yt_channel") or "", "url": f"https://youtu.be/{vid}" if not dry() else "",
                       "studio": f"https://studio.youtube.com/video/{vid}/edit" if not dry() else "", "t": int(time.time())}
        except Exception as e:  # noqa: BLE001
            s["yt"] = {"ok": False, "err": human(str(e))[:400], "t": int(time.time())}
        _save(key, s)
    s["state"] = "done"
    _save(key, s)
    return s


def fail(key: str, msg: str) -> None:
    s = info(key)
    if s:
        for p in s.get("plats") or []:
            if not (s.get(p) or {}).get("ok"):
                s[p] = {"ok": False, "err": msg[:400], "t": int(time.time())}
        s["state"] = "done"
        _save(key, s)


def clear(key: str) -> bool:
    """Bỏ bản ghi hẹn lỗi để hẹn lại (KHÔNG gỡ bài đã hẹn trên Facebook / YouTube: việc đó làm trong Meta Business Suite / YouTube Studio)."""
    s = info(key)
    if s and s.get("state") in ("error", "partial"):
        keep = {p: s[p] for p in s.get("plats") or [] if (s.get(p) or {}).get("ok")}
        if keep:   # nền tảng đã hẹn xong thì giữ; video về Chờ đăng để hẹn giờ mới cho phần lỗi (enqueue chỉ tải phần chưa xong)
            s["state"] = "redo"
            _save(key, s)
        else:
            (studio.CLONE / key / "schedule.json").unlink(missing_ok=True)
        return True
    return False


def summary(key: str) -> dict | None:
    """Gọn cho /api/state: trạng thái hẹn giờ, giờ đăng, đã tới giờ chưa."""
    s = info(key)
    if not s:
        return None
    st = s.get("state")
    return {"state": st, "at": s.get("at"), "plats": s.get("plats") or [], "live": st == "scheduled" and s.get("at", 0) <= time.time(),
            "fb": s.get("fb"), "yt": s.get("yt"), "dry": any(str((s.get(p) or {}).get("id", "")).startswith("dry-") for p in ("fb", "yt"))}

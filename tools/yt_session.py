"""Phiên YouTube: anh tự tải tay video lên YouTube Studio (giới hạn ~15 video/ngày, kéo tối đa 15 file/lần).

App lo: chọn video (đã đăng / đã hẹn trên Facebook, chưa có trên kênh YouTube), chia theo ngày, tải MP4 ra Downloads
(tên có thứ tự để tìm trong Studio), soạn sẵn TIÊU ĐỀ · MÔ TẢ · TAG từ Bộ đăng (publish.json), chép từng phần khi anh làm.
Đọc danh sách video của kênh qua Composio (chỉ đọc, 1 điểm hạn mức / 50 video) để không đăng trùng.
Ghi data/clone/<key>/yt_manual.json khi anh bấm Xong.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT))
import project as PRJ  # noqa: E402
import schedule  # noqa: E402
import studio  # noqa: E402

CLONE = ROOT / "data" / "clone"
TZ = schedule.TZ
SHORT_MAX = 180   # YouTube: video dọc ≤ 3 phút = Shorts
_UP: dict = {}
RAW = re.compile(r"^\d{1,2}(\s*·\s*|\s{2,})")


def _norm(s: str) -> str:
    import unicodedata
    s = "".join(c for c in unicodedata.normalize("NFKD", (s or "").lower()) if not unicodedata.combining(c)).replace("đ", "d")   # dān = dan (YouTube bỏ dấu thanh)
    return re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", s)


def _on_channel(names: list[str], have: set[str]) -> bool:
    """Khớp tiêu đề kể cả khi trên YouTube bị sửa nhẹ (thêm số / bớt dấu câu ở đầu, cuối)."""
    for n in map(_norm, names):
        if len(n) >= 12 and any(n in h or (len(h) >= 12 and h in n) for h in have):
            return True
    return False


def channel_titles(fresh: bool = False) -> dict:
    """Tiêu đề các video đang có trên kênh YouTube (đã kết nối). Lỗi thì trả rỗng + lý do."""
    if _UP and not fresh and time.time() - _UP["t"] < 300:
        return _UP["v"]
    out = {"titles": [], "raw": [], "channel": "", "error": ""}
    try:
        ch = schedule.proxy("https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&mine=true")
        it = (ch.get("items") or [{}])[0]
        out["channel"] = (it.get("snippet") or {}).get("title", "")
        up = ((it.get("contentDetails") or {}).get("relatedPlaylists") or {}).get("uploads")
        tok = ""
        while up:
            d = schedule.proxy(f"https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId={up}" + (f"&pageToken={tok}" if tok else ""))
            for x in d.get("items") or []:
                sn = x.get("snippet") or {}
                t = sn.get("title", "")
                # tiêu đề còn là tên file ("10 · …") hoặc chưa có mô tả = mới tải lên, CHƯA điền → vẫn cần làm
                (out["raw"] if RAW.match(t) or not (sn.get("description") or "").strip() else out["titles"]).append(t)
            tok = d.get("nextPageToken") or ""
            if not tok:
                break
    except Exception as e:  # noqa: BLE001
        out["error"] = schedule.human(str(e))
    _UP.update(t=time.time(), v=out)
    return out


def meta(key: str) -> dict:
    """Tiêu đề / mô tả / tag YouTube của 1 video, dựng từ Bộ đăng."""
    pub = json.loads((CLONE / key / "publish.json").read_text()) if (CLONE / key / "publish.json").exists() else {}
    title = (pub.get("yt_title") or pub.get("title") or schedule.title_of(key) or key).strip()   # yt_title: tiêu đề riêng YouTube (bản ngang khớp ảnh bìa)
    if len(title) > 100:
        title = title[:99].rsplit(" ", 1)[0] + "…"
    forced = {t.strip().lower() for t in (pub.get("top") or [])}   # 10 từ khoá chung Bộ đăng ép vào mọi video: không dùng để khớp
    own = [t.strip() for t in (pub.get("yt_tags") or []) if t.strip() and t.strip().lower() not in forced]
    tags = [t.strip() for t in common_tags(pid_of(key))["tags"].split(",") if t.strip()]   # bộ tag chung của dự án
    tag_txt = tags
    dur = schedule.dur(key)
    hs = ["#" + re.sub(r"[^0-9A-Za-z]", "", w.title()) for w in tags[:3]]
    if dur <= SHORT_MAX:
        hs.append("#Shorts")
    desc = (pub.get("description") or "").strip()
    desc = (desc + "\n\n" if desc else "") + " ".join(dict.fromkeys(h for h in hs if len(h) > 1))
    return {"title": title, "description": desc[:4900], "tags": ", ".join(tag_txt), "dur": round(dur), "short": dur <= SHORT_MAX}


GENERIC = set("learn learning chinese mandarin pinyin beginner beginners for daily vocabulary phrases phrase spoken basic basics "
              "practice pronunciation speak speaking characters listening words word easy lesson study".split())
YT_MAX = 500   # YouTube: tổng tag ≤ 500 ký tự, tag có dấu cách tính thêm 2 (dấu ngoặc kép), mỗi dấu phẩy 1
_PK: dict = {}


def pid_of(key: str) -> str:
    f = CLONE / key / "project.txt"
    return f.read_text().strip() if f.exists() else ""


def _yt_len(tags: list[str]) -> int:
    return sum(len(t) + (2 if " " in t else 0) for t in tags) + max(0, len(tags) - 1)


def _toks(s: str) -> list[str]:
    return re.findall(r"[\u4e00-\u9fff]+|[a-z0-9]+", (s or "").lower())


def viral_tags(pid: str, text: str, own: list[str]) -> list[str]:
    """Tag YouTube theo Công thức viral: từ khoá của video đối thủ (≥ 3 video, xếp theo trung vị view).
    Từ khoá chung (learn chinese, pinyin…) luôn dùng; từ khoá riêng (chữ Hán, greetings, song…) chỉ lấy khi khớp nội dung video.
    Thứ tự: riêng khớp nội dung → chung → tag riêng của video; dừng khi đủ 500 ký tự."""
    if pid not in _PK or time.time() - _PK[pid][0] > 600:
        import server
        kws = [k for k in server.patterns(pid).get("keywords") or [] if (k.get("n") or 0) >= 3 and k.get("med_views")]
        _PK[pid] = (time.time(), sorted(kws, key=lambda k: -k["med_views"]))
    T = text.lower()
    words = set(_toks(text))
    spec, gen = [], []
    for k in _PK[pid][1]:
        kw = k["kw"].strip().lower()
        tk = _toks(kw)
        if not tk or len(kw) > 40 or re.search(r"[^\x00-\x7f\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]", kw):   # bỏ từ khoá tiếng Việt / ký tự lạ
            continue
        if all(t in GENERIC for t in tk):
            gen.append((k["views"], kw))
        elif all((t in words) if t.isascii() else (t in T) for t in tk):
            spec.append(kw)
    gen = [kw for _, kw in sorted(gen, reverse=True)]   # từ khoá chung: xếp theo TỔNG view (tầm phủ đã chứng minh)
    out = []
    for t in spec[:12] + gen[:10] + [o.lower() for o in own] + spec[12:] + gen[10:]:
        if t in out:
            continue
        if _yt_len(out + [t]) > YT_MAX:
            continue
        out.append(t)
    return out


def common_tags(pid: str) -> dict:
    """Bộ tag chung cho MỌI video YouTube của dự án. Anh đã lưu thì dùng bản đã lưu (project.json → publish.yt_tags);
    chưa có thì lấy từ Công thức viral: từ khoá có ở ≥ 10 video đối thủ, xếp theo tổng view, lấp tới 500 ký tự."""
    saved = ((PRJ.load(pid).get("publish") or {}).get("yt_tags") or "").strip()
    if saved:
        return {"tags": saved, "len": _yt_len([t.strip() for t in saved.split(",") if t.strip()]), "source": "đã lưu"}
    import server
    K = [k for k in server.patterns(pid).get("keywords") or []
         if (k.get("n") or 0) >= 10 and re.fullmatch(r"[a-z0-9 '\-]+", k["kw"].strip().lower())]
    out: list[str] = []
    for k in sorted(K, key=lambda k: -(k.get("views") or 0)):
        t = k["kw"].strip().lower()
        if t not in out and _yt_len(out + [t]) <= YT_MAX:
            out.append(t)
    return {"tags": ", ".join(out), "len": _yt_len(out), "source": "Công thức viral"}


def set_common_tags(pid: str, tags: str) -> dict:
    import post_session
    T: list[str] = []
    for t in (tags or "").split(","):
        t = t.strip()
        if t and t.lower() not in [x.lower() for x in T]:
            T.append(t)
    while T and _yt_len(T) > YT_MAX:
        T.pop()
    pub = dict(PRJ.load(pid).get("publish") or {})
    pub["yt_tags"] = ", ".join(T)
    post_session._save_pub(pid, pub)
    return common_tags(pid)


def _posted_at(key: str, st: dict) -> int:
    sc = st.get("sched") or {}
    if sc.get("at"):
        return int(sc["at"])
    u = st.get("used") or st.get("posted")
    return int(u) if isinstance(u, (int, float)) and u > 1e9 else 0


def candidates(pid: str, fresh: bool = False) -> dict:
    """Video của dự án đã đăng / đã hẹn trên Facebook, có MP4, chưa có trên YouTube và chưa bấm Xong."""
    ch = channel_titles(fresh)
    have = {_norm(t) for t in ch["titles"]}
    raw = {_norm(RAW.sub("", t)) for t in ch.get("raw") or []}
    out = []
    for d in CLONE.iterdir():
        pt = d / "project.txt"
        if not pt.exists() or pt.read_text().strip() != pid:
            continue
        st = studio.state(d.name)
        sc = st.get("sched") or {}
        if not (sc.get("state") == "scheduled" or st.get("used") or st.get("posted")):
            continue
        mp4 = next(iter(d.glob("*_clone.mp4")), None)
        if not mp4:
            continue
        m = meta(d.name)
        done = (d / "yt_manual.json").exists()
        on_yt = _on_channel([m["title"], schedule.title_of(d.name)], have)
        up = not on_yt and _on_channel([m["title"], schedule.title_of(d.name)], raw)
        out.append({"key": d.name, **m, "uploaded": up, "fb_at": _posted_at(d.name, st), "done": done, "on_yt": on_yt,
                    "thumb": schedule.poster(d.name), "mp4": f"clone/{d.name}/{mp4.name}", **wide(d.name)})
    out.sort(key=lambda x: (x["fb_at"] or 0))
    todo = [x for x in out if not x["done"] and not x["on_yt"]]
    todo.sort(key=lambda x: not x["uploaded"])   # đã tải lên Studio nhưng chưa điền: làm trước
    return {"tags": common_tags(pid), "todo": todo, "skipped": [x for x in out if x["done"] or x["on_yt"]], "channel": ch["channel"], "error": ch["error"]}


def wide(key: str) -> dict:
    """Bản ngang 16:9 cho YouTube dài (26/11/2026): data/clone/<key>/wide.mp4 + wide_thumb.jpg (ảnh bìa), dựng từ film_169.html."""
    d = CLONE / key
    if not (d / "wide.mp4").exists():
        return {}
    return {"wide": True, "mp4": f"clone/{key}/wide.mp4",
            "wthumb": f"clone/{key}/wide_thumb.jpg" if (d / "wide_thumb.jpg").exists() else ""}


def download(pid: str, keys: list[str], per_day: int = 15) -> dict:
    """Downloads/<kênh> · YouTube dd-mm/Ngày 1/01 · <tiêu đề>.mp4 … + youtube.txt (tiêu đề / mô tả / tag từng video)."""
    c = PRJ.load(pid)
    clean = lambda x: re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", x)).strip()
    root = Path.home() / "Downloads" / f"{clean(c.get('channel') or c.get('name') or pid)[:40]} · YouTube {dt.datetime.now(TZ):%d-%m}"
    if root.exists():
        shutil.rmtree(root)
    for i, k in enumerate(keys):
        day = root / f"Ngày {i // per_day + 1}"
        day.mkdir(parents=True, exist_ok=True)
        m = meta(k)
        n = i % per_day + 1
        w = wide(k)
        mp4 = ROOT / "data" / w["mp4"] if w else next((CLONE / k).glob("*_clone.mp4"))
        dst = day / f"{n:02d} · {clean(m['title'])[:70]}.mp4"
        if w.get("wthumb"):   # ảnh bìa đi kèm, cùng số thứ tự
            shutil.copy2(ROOT / "data" / w["wthumb"], day / f"{n:02d} · ảnh bìa.jpg")
        try:
            dst.hardlink_to(mp4)   # không tốn thêm dung lượng
        except Exception:
            shutil.copy2(mp4, dst)
        with open(day / "youtube.txt", "a") as f:
            f.write(f"===== {n:02d} {'(Shorts)' if m['short'] else '(video thường > 3 phút)'}\nTIÊU ĐỀ:\n{m['title']}\n\nMÔ TẢ:\n{m['description']}\n\nTAG:\n{m['tags']}\n\n")
    subprocess.run(["open", str(root)], capture_output=True)
    return {"dir": str(root), "n": len(keys), "days": -(-len(keys) // per_day)}


def mark(key: str, on: bool = True) -> dict:
    f = CLONE / key / "yt_manual.json"
    if on:
        f.write_text(json.dumps({"t": int(time.time())}))
    elif f.exists():
        f.unlink()
    return {"ok": True}


# ---------- Điền + hẹn giờ tự động (26/11/2026) ----------
# Anh kéo file "NN · <tiêu đề>.mp4" vào Studio rồi đóng. Nút này: đọc kênh, tìm video mới tải lên chưa điền
# (tiêu đề còn là tên file / mô tả trống / còn dòng mẫu), khớp với video trong máy, điền tiêu đề · mô tả · tag
# và hẹn giờ nối tiếp lịch đang có (videos.update ~50 điểm hạn mức / video).
PLACEHOLDER = "[Write one line"
SONG_TAG = re.compile(r"song|sing along|lyric", re.I)
API = "https://www.googleapis.com/youtube/v3/"


def _channel_videos() -> list[dict]:
    ch = schedule.proxy(API + "channels?part=contentDetails&mine=true")
    up = ((ch.get("items") or [{}])[0].get("contentDetails") or {}).get("relatedPlaylists", {}).get("uploads")
    ids, tok = [], ""
    while up:
        d = schedule.proxy(API + f"playlistItems?part=contentDetails&maxResults=50&playlistId={up}" + (f"&pageToken={tok}" if tok else ""))
        ids += [x["contentDetails"]["videoId"] for x in d.get("items") or []]
        tok = d.get("nextPageToken") or ""
        if not tok:
            break
    out = []
    for i in range(0, len(ids), 50):
        out += schedule.proxy(API + "videos?part=snippet,status&id=" + ",".join(ids[i:i + 50])).get("items") or []
    return out


def _footer(pid: str) -> str:
    """Khối link chèn vào mọi mô tả YouTube: project.json → publish.yt_footer."""
    return ((PRJ.load(pid).get("publish") or {}).get("yt_footer") or "").strip()


def _desc(pid: str, m: dict) -> str:
    d, f = m["description"].strip(), _footer(pid)
    if not f or f in d:
        return d
    head, _, last = d.rpartition("\n\n")
    if head and last.lstrip().startswith("#"):     # chèn trên dòng hashtag
        return f"{head}\n\n{f}\n\n{last}"[:4900]
    return f"{d}\n\n{f}"[:4900]


def autofill(pid: str, hour: int = 20, gap: int = 2, dry: bool = True) -> dict:
    tz = TZ
    vids = _channel_videos()
    now = dt.datetime.now(dt.timezone.utc)
    pend, last = [], now
    for v in vids:
        sn, st = v.get("snippet") or {}, v.get("status") or {}
        if st.get("publishAt"):
            last = max(last, dt.datetime.fromisoformat(st["publishAt"].replace("Z", "+00:00")))
        if st.get("privacyStatus") != "private" or st.get("publishAt") or st.get("uploadStatus") not in ("processed", "uploaded"):
            continue
        t, d = sn.get("title") or "", (sn.get("description") or "").strip()
        if RAW.match(t) or not d or PLACEHOLDER in d:
            pend.append(v)
    # video trong máy của dự án (có MP4) → khớp theo tiêu đề
    local = []
    for d in CLONE.iterdir():
        pt = d / "project.txt"
        if pt.exists() and pt.read_text().strip() == pid and next(iter(d.glob("*_clone.mp4")), None):
            local.append(d.name)
    M = {k: meta(k) for k in local}
    def match(t: str) -> str:
        n = _norm(RAW.sub("", t))
        for k, m in M.items():
            for c in (m["title"], schedule.title_of(k)):
                c = _norm(c)
                if len(c) >= 12 and (c[:60] in n or n[:60] in c):
                    return k
        # tên file bản ngang 16:9 ("Tên kênh · 16 everyday phrases · 16x9"): mọi chữ của tên phải có trong đúng 1 tiêu đề
        w = set(re.findall(r"[a-z0-9]+", re.sub(r"16x9|\.mp4", " ", RAW.sub("", t).lower())))
        if len(w) >= 2:
            hit = {k for k, m in M.items() if w <= set(re.findall(r"[a-z0-9]+", (m["title"] + " " + schedule.title_of(k)).lower()))}
            if len(hit) == 1:
                return hit.pop()
        return ""
    num = lambda t: int(m.group(1)) if (m := re.match(r"^(\d{1,3})", t)) else 999
    pend.sort(key=lambda v: num(v["snippet"]["title"]))
    # giờ đầu tiên: sau lịch cuối cùng `gap` ngày, đúng `hour`; không sớm hơn 2 tiếng nữa
    base = last.astimezone(tz)
    slot = base.replace(hour=hour, minute=0, second=0, microsecond=0) + dt.timedelta(days=gap if last > now else 0)
    while slot <= now.astimezone(tz) + dt.timedelta(hours=2):
        slot += dt.timedelta(days=1)
    plan, miss = [], []
    for v in pend:
        k = match(v["snippet"]["title"])
        if not k:
            miss.append(v["snippet"]["title"])
            continue
        m = M[k]
        tags = [t.strip() for t in m["tags"].split(",") if t.strip()]
        if not (k.startswith("lyric_") or re.search(r"song|lyrics|sing", m["title"], re.I)):
            tags = [t for t in tags if not SONG_TAG.search(t)]
        plan.append({"id": v["id"], "key": k, "from": v["snippet"]["title"], "title": m["title"], "desc": _desc(pid, m), "tags": tags,
                     "short": m["short"], "at": slot.isoformat(), "at_txt": slot.strftime("%d/%m %H:%M")})
        slot += dt.timedelta(days=gap)
    res = {"plan": plan, "miss": miss, "last": last.astimezone(tz).strftime("%d/%m %H:%M") if last > now else "", "done": 0, "errors": []}
    if dry:
        return res
    for p in plan:
        body = {"id": p["id"], "snippet": {"title": p["title"], "description": p["desc"], "tags": p["tags"], "categoryId": "27",
                                         "defaultLanguage": "en"},
                "status": {"privacyStatus": "private", "selfDeclaredMadeForKids": False, "embeddable": True, "license": "youtube",
                           "publishAt": dt.datetime.fromisoformat(p["at"]).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}}
        try:
            r = schedule.proxy(API + "videos?part=snippet,status", "PUT", body, account=schedule.YT_READ)
            if (r.get("status") or {}).get("publishAt"):
                res["done"] += 1
                mark(p["key"], True)
            else:
                res["errors"].append(f'{p["title"][:40]}: YouTube không nhận lịch')
        except Exception as e:  # noqa: BLE001
            res["errors"].append(f'{p["title"][:40]}: {schedule.human(str(e))[:160]}')
            if "quota" in str(e).lower():
                break
    _UP.clear()
    return res

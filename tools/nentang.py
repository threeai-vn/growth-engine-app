"""YouTube + TikTok cho video ĐÃ HẸN Facebook trong khay phiên chat.

Facebook nhận lịch xong (bai.hen.st = ok) thì máy hẹn thêm, cùng giờ bai.at, cùng caption.
Nền tảng đi Buffer thì hẹn ngay từ lúc anh DUYỆT, theo giờ của bài trong hàng chờ trang; giờ đổi thì dời, bài bị trả về / bỏ thì gỡ (doi(), sua1()).
Chỉ video DỌC ≤ 3 phút; video ngang / dài đi luồng Đăng video dài như cũ.
- YouTube: tải lên RIÊNG TƯ qua Composio (tài khoản theo trang) rồi đặt status.publishAt = giờ Facebook. YouTube tự công khai đúng giờ.
  Video ≤ 3 phút, dọc 9:16 thì YouTube tự xếp vào Shorts.
- TikTok: đưa MP4 lên Cloudinary (link công khai), tạo bài hẹn giờ trong Buffer cho kênh TikTok của trang. Buffer đăng đúng giờ.
Kết quả ở bai.yt / bai.tt {st: xong | loi | het, id, url, err, n, t}. Lỗi thì 10 phút sau thử lại, tối đa 4 lần. Chỉ làm khi giờ đăng còn cách ≥ 15 phút.

Cấu hình theo trang trong data/chat/kit/_nhip.json → <trang>: {"yt": "<tài khoản Composio> | buffer:<mã kênh YouTube trong Buffer>", "tt": "buffer:<mã kênh TikTok>"}
  YouTube đi Buffer ("buffer:…") thì khỏi vướng hạn mức YouTube API của Composio (~6 lượt tải / ngày).
    .venv/bin/python tools/nentang.py kenh                 kênh TikTok nào đang nối trong Buffer (lấy mã để điền "tt")
    .venv/bin/python tools/nentang.py noi <trang> [--yt <tài khoản>] [--tt <mã kênh>]   ("" = bỏ)
    .venv/bin/python tools/nentang.py ds                   bài nào đang chờ lên YouTube / TikTok
    .venv/bin/python tools/nentang.py chay [--thu]         1 lượt (máy chủ tự gọi mỗi phút). --thu: chỉ in việc sẽ làm
"""
from __future__ import annotations

import datetime as dt
import fcntl
import hashlib
import json
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "tools"), str(ROOT)]
import chatkit as K  # noqa: E402

TRANG = K.TRANG   # mọi Trang đã gắn vào dự án; Trang chưa nối YouTube / TikTok thì không làm gì
SOM, LAI, THU = 15 * 60, 10 * 60, 4
YT_NGAY = 3   # 24/12: YouTube (qua Buffer) chỉ nhận 3 bài hẹn / ngày / kênh. Ngày đầy thì YouTube lùi sang ngày trống gần nhất, cùng giờ; Facebook, TikTok giữ nguyên
TEN = {"yt": "YouTube", "tt": "TikTok"}
DAI = 180   # chỉ video DỌC ≤ 3 phút (Shorts / TikTok). Video ngang, video dài đi luồng Đăng video dài, không đụng tới
_KT: dict = {}


def cfg(k: str) -> dict:
    """kênh đang BẬT của trang: tắt (<p>_on = false) thì trả rỗng như chưa nối"""
    n = K._nhips().get(k, {})
    return {p: n.get(p, "") if n.get(p + "_on", True) else "" for p in ("yt", "tt")}


_TEN: dict = {"t": 0, "v": {}}


def ten_kenh() -> dict:
    """mã kênh Buffer → tên (đọc lại 10 phút / lần, lỗi mạng thì giữ bản cũ)"""
    if time.time() - _TEN["t"] > 600:
        _TEN["t"] = time.time()
        try:
            _TEN["v"] = {c["id"]: c["name"] for c in kenh()}
        except Exception:
            pass
    return _TEN["v"]


def nen(k: str) -> dict:
    """chiến lược nền tảng của trang cho giao diện: Facebook luôn bật; YouTube / TikTok: đã nối kênh chưa, đang bật không"""
    n, out = K._nhips().get(k, {}), {}
    for p in ("yt", "tt"):
        c = n.get(p, "")
        out[p] = {"ten": TEN[p], "noi": bool(c), "on": bool(c) and n.get(p + "_on", True),
                  "kenh": ten_kenh().get(c.split(":", 1)[1], "") if c.startswith("buffer:") else c}
    return out


def _doc(b: dict) -> bool:
    """video dọc và ≤ 3 phút (đọc 1 lần cho mỗi file)"""
    m = Path(b["media"][0]); k = f"{m}:{m.stat().st_mtime}"
    if k not in _KT:
        r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", str(m)],
                           capture_output=True, text=True)
        try:
            d = json.loads(r.stdout); w, h = d["streams"][0]["width"], d["streams"][0]["height"]
            _KT[k] = h > w and float(d["format"]["duration"]) <= DAI
        except Exception:
            _KT[k] = False
    return _KT[k]


def _quota() -> int:
    """hạn mức YouTube API mới vào 0:00 giờ Thái Bình Dương (≈ 14:00–15:00 giờ VN): chờ tới 15:10 VN kế tiếp"""
    n = dt.datetime.now(K.VN); m = n.replace(hour=15, minute=10, second=0, microsecond=0)
    return int((m if m > n else m + dt.timedelta(days=1)).timestamp())


def _qb(k: str, p: str) -> bool:
    """nền tảng này của trang đi Buffer (dời giờ, gỡ được) → hẹn được ngay từ lúc anh duyệt"""
    return cfg(k)[p].startswith("buffer:")


def _muc(het: list) -> dict:
    """giờ lên của từng bài: đã hẹn Facebook → giờ đó; đã duyệt, đủ điều kiện → giờ trong hàng chờ của trang (21/12 anh: duyệt là hẹn YouTube luôn); còn lại 0"""
    Q, M = {k: K._xep(k, het=het) for k in TRANG}, {}
    for c, b in het:
        st = K._st(b)
        M[c, b["id"]] = b["lai"] if b.get("lai") else b.get("at", 0) if st in ("ok", "dang") else Q[b["trang"]].get((c, b["id"]), 0) if st == "duyet" and b.get("trang") in TRANG and not K._thieu(b) else 0
    return M


def _can(b: dict, p: str, now: float, t: int) -> bool:
    x, k = b.get(p) or {}, b.get("trang")
    return (b.get("loai") == "video" and k in TRANG and cfg(k)[p] and p not in (b.get("bo_nen") or []) and (K._st(b) == "ok" or K._st(b) == "duyet" and _qb(k, p))
            and x.get("st") not in ("xong", "het") and t >= now + SOM and now - x.get("t", 0) >= LAI and now >= x.get("sau", 0)
            and Path(b["media"][0]).exists() and _doc(b))


def _dem(het: list) -> dict:
    """(trang, ngày) → số bài YouTube đã hẹn / đã lên qua Buffer"""
    n: dict = {}
    for _, b in het:
        x = b.get("yt") or {}
        if x.get("st") == "xong" and x.get("buf") and x.get("at"):
            k = b.get("trang"), K._ngay(x["at"]); n[k] = n.get(k, 0) + 1
    return n


def _lui(k: str, t: int, n: dict) -> int:
    """giờ YouTube gần nhất từ t trở đi, cùng giờ trong ngày, mà ngày đó chưa đủ YT_NGAY bài"""
    while n.get((k, K._ngay(t)), 0) >= YT_NGAY:
        t += 86400
    return t


def toi() -> list[tuple[str, dict, str, int]]:
    now, het = time.time(), K._het(); M, n, out = _muc(het), _dem(het), []
    for c, b, p, t in sorted(((c, b, p, M[c, b["id"]]) for c, b in het for p in ("yt", "tt") if _can(b, p, now, M[c, b["id"]])), key=lambda x: x[3]):
        if p == "yt" and _qb(b["trang"], p):
            t = _lui(b["trang"], t, n); k = b["trang"], K._ngay(t); n[k] = n.get(k, 0) + 1
        out.append((c, b, p, t))
    return sorted(out, key=lambda x: x[3])


def doi() -> list[tuple[str, dict, str, int]]:
    """bài đã hẹn qua Buffer mà giờ lên đổi (hàng chờ xếp lại, anh ghim giờ) hoặc bị trả về chưa duyệt / bỏ: dời hoặc gỡ trên Buffer"""
    now, het = time.time(), K._het(); M, n, out = _muc(het), _dem(het), []
    for c, b in het:
        for p in ("yt", "tt"):
            x = b.get(p) or {}
            if x.get("st") == "xong" and x.get("buf") and x.get("at", 0) > now + SOM:
                t = 0 if p in (b.get("bo_nen") or []) or not cfg(b.get("trang") or "").get(p) else M.get((c, b["id"]), 0)   # anh tắt nền tảng của bài / của trang → gỡ
                if p == "yt" and t and abs(t - x["at"]) > 60:   # ngày muốn dời tới đã đủ bài YouTube: để yên giờ cũ, không gửi lại mỗi phút
                    cu, moi = (b["trang"], K._ngay(x["at"])), (b["trang"], K._ngay(t))
                    if n.get(moi, 0) - (cu == moi) >= YT_NGAY:
                        continue
                    n[cu] -= 1; n[moi] = n.get(moi, 0) + 1
                if not t or abs(t - x["at"]) > 60:
                    out.append((c, b, p, t))
    return out


def _ghi(cid: str, i: str, p: str, **x) -> None:
    with K._edit(cid) as J:
        b = K._get(J, i); b[p] = {**(b.get(p) or {}), **x, "t": int(time.time())}


def _cap_yt(cap: str) -> str:
    """caption trong khay mang link mời Discord của Facebook. Lên YouTube thì đổi sang link mời YouTube (data/links.json → invites) để đếm đúng người tới từ đâu (24/12/2026)"""
    m = (json.loads((ROOT / "data" / "links.json").read_text()).get("invites") or {}) if (ROOT / "data" / "links.json").exists() else {}
    ma = lambda k: (m.get(k) or "").rstrip("/").rsplit("/", 1)[-1]
    fb, yt = ma("facebook"), ma("youtube")
    return cap.replace("discord.gg/" + fb, "discord.gg/" + yt) if fb and yt else cap


def _tags(cap: str) -> list[str]:
    return [t.lstrip("#") for t in re.findall(r"#[\wÀ-ỹ]+", cap)][:15]


# ---------------------------------------------------------------- YouTube
def _yt(cid: str, b: dict) -> str:
    import schedule as S
    acc, x = cfg(b["trang"])["yt"], b.get("yt") or {}
    iso = dt.datetime.fromtimestamp(b["at"], dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    vid = x.get("id") or ""
    if not vid:   # lần trước tải lên xong mà chưa hẹn được giờ thì không tải lại (tránh 2 video)
        sach = lambda s: re.sub(r"[<>]", "", s)
        d = S.execute("YOUTUBE_UPLOAD_VIDEO", {"title": sach(b["t"])[:100], "description": sach(_cap_yt(b["cap"]))[:4900], "tags": _tags(b["cap"]),
                                               "categoryId": "27", "privacyStatus": "private", "videoFilePath": b["media"][0]}, account=acc)
        v = d.get("response_data") or d.get("video") or d
        vid = v.get("id") or d.get("id") or d.get("video_id") or ""
        if not vid:
            raise RuntimeError("Tải xong nhưng không thấy mã video: " + json.dumps(d, ensure_ascii=False)[:200])
        _ghi(cid, b["id"], "yt", id=vid, url=f"https://youtube.com/shorts/{vid}", studio=f"https://studio.youtube.com/video/{vid}/edit")
    cur = (S.proxy(f"https://www.googleapis.com/youtube/v3/videos?part=status&id={vid}", account=acc).get("items") or [{}])[0].get("status") or {}
    if not cur:
        raise RuntimeError(f"Không đọc được video {vid} trên YouTube")
    if cur.get("privacyStatus") == "public":
        raise RuntimeError(f"Video {vid} đã công khai, không hẹn lại")
    st = {k: cur[k] for k in ("license", "embeddable", "publicStatsViewable", "selfDeclaredMadeForKids", "containsSyntheticMedia") if k in cur}
    r = S.proxy("https://www.googleapis.com/youtube/v3/videos?part=status", "PUT", {"id": vid, "status": st | {"privacyStatus": "private", "publishAt": iso}}, account=acc)
    if not (r.get("status") or {}).get("publishAt"):
        raise RuntimeError("YouTube không nhận giờ hẹn: " + json.dumps(r, ensure_ascii=False)[:200])
    return vid


# ---------------------------------------------------------------- TikTok qua Buffer
def kenh() -> list[dict]:
    import tiktok_buffer as T
    org = T._gql("query{account{organizations{id}}}")["account"]["organizations"][0]["id"]
    return T._gql("query($o:OrganizationId!){channels(input:{organizationId:$o}){id name service}}", {"o": org})["channels"]


def _cloud(b: dict) -> str:
    import tiktok_buffer as T
    cn, ak, sec = T._kc("cloudinary_cloud_name"), T._kc("cloudinary_api_key"), T._kc("cloudinary_api_secret")
    m = Path(b["media"][0]); pid = f"{b['trang']}_{hashlib.md5(f'{m}:{m.stat().st_size}'.encode()).hexdigest()[:12]}"
    if m.stat().st_size > 25e6:   # 21/12: file 40–200 MB đẩy lên rất chậm (10 phút được 8 MB). Nén về ~4 Mbps, Shorts / TikTok cũng tự nén lại
        n = Path("/private/tmp") / f"nentang-{pid}.mp4"
        if not n.exists():
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(m), "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "4M", "-bufsize", "8M",
                            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(n.with_suffix(".tmp.mp4"))], check=True)
            n.with_suffix(".tmp.mp4").replace(n)
        m = n
    ts, fo = str(int(time.time())), "khay-" + b["trang"]
    sig = hashlib.sha1(f"folder={fo}&public_id={pid}&timestamp={ts}{sec}".encode()).hexdigest()
    r = subprocess.run(["curl", "-s", "-m", "900", f"https://api.cloudinary.com/v1_1/{cn}/video/upload", "-F", 'file=@"' + str(m).replace("\\", "\\\\").replace('"', '\\"') + '"',   # 21/12: tên file có dấu phẩy làm curl tách thành nhiều file
                        "--form-string", f"api_key={ak}", "--form-string", f"timestamp={ts}", "--form-string", f"public_id={pid}",
                        "--form-string", f"folder={fo}", "--form-string", f"signature={sig}"], capture_output=True, text=True)
    d = json.loads(r.stdout or "{}")
    if not d.get("secure_url"):
        raise RuntimeError("Cloudinary: " + str((d.get("error") or {}).get("message") or r.stderr or r.stdout or f"curl mã {r.returncode}")[:200])
    return d["secure_url"]


def _buf(cid: str, b: dict, p: str, ch: str) -> str:   # b["at"] = giờ lên
    """hẹn qua Buffer: TikTok, hoặc YouTube Short khi kênh YouTube của trang ghi "buffer:<mã kênh>" """
    import tiktok_buffer as T
    x = b.get(p) or {}
    url = x.get("video") or (b.get("tt" if p == "yt" else "yt") or {}).get("video") or _cloud(b)   # 1 lần tải Cloudinary dùng cho cả 2
    if not x.get("video"):
        _ghi(cid, b["id"], p, video=url)
    meta = {"youtube": {"title": re.sub(r"[<>]", "", b["t"])[:100], "categoryId": "27", "privacy": "public", "type": "short", "madeForKids": False,
                        "notifySubscribers": True}} if p == "yt" else {}
    due = dt.datetime.fromtimestamp(b["at"], dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    q = "mutation($i:CreatePostInput!){createPost(input:$i){... on PostActionSuccess{post{id dueAt}} ... on MutationError{message}}}"
    out = T._gql(q, {"i": {"text": _cap_yt(b["cap"])[:5000] if p == "yt" else b["cap"][:2200], "channelId": ch, **({"metadata": meta} if meta else {}), "schedulingType": "automatic", "mode": "customScheduled",
                           "dueAt": due, "assets": [{"video": {"url": url, "metadata": {"thumbnailOffset": 0}}}]}})["createPost"]
    if not out.get("post"):
        raise RuntimeError(out.get("message") or "Buffer không nhận bài")
    return out["post"]["id"]


def lam1(cid: str, b: dict, p: str) -> str:
    ten = f"{TEN[p]} {b['id']} · {b['t'][:50]}"
    try:
        c = cfg(b["trang"])[p]
        i = _buf(cid, b, p, c.split(":", 1)[1]) if p == "tt" or c.startswith("buffer:") else _yt(cid, b)
    except Exception as e:  # noqa: BLE001
        import schedule as S
        raw = " ".join(str(e).split()); err = S.human(raw)[:300]
        if "quotaExceeded" in raw or "exceeded your" in raw:   # hết hạn mức trong ngày: không tính là 1 lần hỏng, chờ hạn mức mới
            _ghi(cid, b["id"], p, st="loi", err="YouTube hết hạn mức API hôm nay, máy thử lại sau 15:10", sau=_quota()); return f"… {ten}: chờ hạn mức YouTube"
        if (p == "tt" or cfg(b["trang"])[p].startswith("buffer:")) and re.search(r"(scheduled|queue)\w* (post|limit)|post limit|limit of \d+", raw, re.I):   # Buffer miễn phí: kênh đã đủ 10 bài chờ. Không tính là hỏng, 1 tiếng sau xem lại
            _ghi(cid, b["id"], p, st="loi", err="Buffer đã đủ 10 bài chờ của kênh, máy chờ có chỗ trống", sau=int(time.time()) + 3600); return f"… {ten}: Buffer đầy"
        if "maximum number of posts" in raw:   # ngày đó YouTube đã đủ bài: không tính là hỏng, 1 tiếng sau xếp lại
            _ghi(cid, b["id"], p, st="loi", err="Ngày này YouTube đã đủ 3 bài, máy xếp sang ngày khác", sau=int(time.time()) + 3600); return f"… {ten}: YouTube đủ bài trong ngày"
        if re.search(r"rate.?limit|too many requests|429", raw, re.I):   # Buffer chặn vì gửi dồn: 5 phút sau thử lại, không tính là hỏng
            _ghi(cid, b["id"], p, st="loi", err="Buffer bảo gửi chậm lại, máy thử lại sau 5 phút", sau=int(time.time()) + 300 - LAI); return f"… {ten}: Buffer bảo chậm lại ({raw[:80]})"
        n = (b.get(p) or {}).get("n", 0) + 1
        _ghi(cid, b["id"], p, st="het" if n >= THU else "loi", err=err, n=n)
        return f"✗ {ten}: {err}"
    _ghi(cid, b["id"], p, st="xong", id=i, err="", at=b["at"], buf=p == "tt" or c.startswith("buffer:"))
    return f"✓ {ten}: hẹn {dt.datetime.fromtimestamp(b['at'], K.VN):%H:%M %d/%m}"


def chay(thu: bool = False) -> None:
    K.DIR.mkdir(parents=True, exist_ok=True)
    with open(K.DIR / ".nentang.lock", "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return
        log = lambda s: print(f"{dt.datetime.now(K.VN):%d/%m %H:%M} {s}", flush=True)
        gio = lambda t: f"{dt.datetime.fromtimestamp(t, K.VN):%H:%M %d/%m}"
        for c, b, p, t in doi():
            if thu:
                log(f"[thử] sẽ {'dời' if t else 'gỡ'} {TEN[p]} {b['id']} · {b['t'][:50]}" + (f" sang {gio(t)}" if t else "")); continue
            log(sua1(c, b, p, t))
        cho = _cho()   # chỗ trống của từng kênh Buffer
        for c, b, p, t in toi():
            b = K._get(K._load(c), b["id"])   # đọc lại: lượt trước có thể vừa ghi
            if not _can(b, p, time.time(), t):
                continue
            ch = cfg(b["trang"])[p].split(":", 1)[-1]
            if ch in cho and cho[ch] <= 0:
                continue   # kênh Buffer đã đủ bài chờ: để lượt sau, không tính là lỗi
            if thu:
                log(f"[thử] sẽ hẹn {TEN[p]} {b['id']} · {b['t'][:50]} lúc {gio(t)}"); cho[ch] = cho.get(ch, 99) - 1; continue
            kq = lam1(c, {**b, "at": t}, p); log(kq)
            if kq[0] == "✓" and ch in cho:
                cho[ch] -= 1


def _cho() -> dict:
    """số bài còn hẹn thêm được của từng kênh Buffer (gói miễn phí: 10 bài chờ / kênh)"""
    import tiktok_buffer as T
    try:
        org, lim, _ = T._org()
        n: dict = {}
        for x in T._scheduled(org):
            n[x["channelId"]] = n.get(x["channelId"], 0) + 1
        return {c["id"]: lim - n.get(c["id"], 0) for c in kenh()}
    except Exception:
        return {}


def sua1(cid: str, b: dict, p: str, t: int) -> str:
    import tiktok_buffer as T
    x, ten = b[p], f"{TEN[p]} {b['id']} · {b['t'][:50]}"
    try:
        if t:
            due = dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
            o = T._gql("mutation($i:EditPostInput!){editPost(input:$i){... on PostActionSuccess{post{id dueAt}} ... on MutationError{message}}}",
                       {"i": {"id": x["id"], "dueAt": due, "schedulingType": "automatic", "mode": "customScheduled"}})["editPost"]
            if not o.get("post"):
                raise RuntimeError(o.get("message") or "Buffer không nhận giờ mới")
            _ghi(cid, b["id"], p, at=t); return f"✓ {ten}: dời sang {dt.datetime.fromtimestamp(t, K.VN):%H:%M %d/%m}"
        o = T._gql("mutation($i:DeletePostInput!){deletePost(input:$i){__typename ... on MutationError{message}}}", {"i": {"id": x["id"]}})["deletePost"]
        if o.get("__typename") != "DeletePostSuccess":
            raise RuntimeError(o.get("message") or "Buffer không gỡ được")
        with K._edit(cid) as J:
            y = K._get(J, b["id"]); y[p] = {"video": x.get("video"), "t": int(time.time()) - LAI}   # giữ link video để lần sau khỏi tải lại
        return f"✓ {ten}: bài không còn trong hàng chờ, đã gỡ lịch trên Buffer"
    except Exception as e:  # noqa: BLE001
        return f"✗ {ten}: {' '.join(str(e).split())[:200]}"


# ---------------------------------------------------------------- đăng lại reel cũ đã lên Facebook
def danglai(k: str, thu: bool = False, luc: str = "19:00") -> None:
    """gom reel dọc ≤ 3 phút đã lên / đã hẹn Facebook ở luồng cũ (data/clone) vào khay riêng "danglai-<trang>".
    Bài Facebook còn hẹn ở tương lai: YouTube / TikTok cùng giờ đó. Bài đã lên: mỗi ngày 1 bài lúc `luc`, từ ngày mai.
    Nền tảng đã có video từ trước (vd YouTube của luồng cũ) thì ghi là xong, không đăng lần 2."""
    import publish
    import schedule as S
    import studio
    if k not in TRANG:
        sys.exit("Chưa có Trang Facebook cho dự án này")
    pid = k   # mã trang = mã dự án
    cid, now = f"danglai-{k}", time.time()
    J = K._load(cid); co = {b.get("src") for b in J["bai"]}
    try:   # giờ thật trên Facebook (lần đọc lịch gần nhất): bài có thể đã bị dời sau khi hẹn
        that = {str(x.get("vid")): x["ts"] for x in json.loads((ROOT / "data/noidung.json").read_text())["bai"][k]["ds"] if x.get("vid")}
    except Exception:
        that = {}
    L = []
    for d in sorted((ROOT / "data/clone").iterdir()):
        pt, sj, mp4 = d / "project.txt", d / "schedule.json", d / f"{d.name}_clone.mp4"
        if not (pt.exists() and pt.read_text().strip() == pid and mp4.exists()) or f"clone:{d.name}" in co:
            continue
        s = json.loads(sj.read_text()) if sj.exists() else {}
        fb = s.get("fb") or {}
        if not fb.get("ok") or not fb.get("at") or not _doc({"media": [str(mp4)]}):
            continue
        fb = {**fb, "at": that.get(str(fb.get("id")), fb["at"])}
        pub = publish.get(d.name) or {}
        try:   # caption đúng như đã đăng trên Facebook
            cap = (S.proxy(f"https://graph.facebook.com/v21.0/{fb.get('id')}?fields=description", toolkit="facebook").get("description") or "").strip() if fb.get("id") else ""
        except Exception:
            cap = ""
        cap = cap or (S._fb_text(pub) if pub else "")
        L.append({"src": f"clone:{d.name}", "loai": "video", "trang": k, "t": (pub.get("title") or cap.split("\n")[0] or d.name)[:140], "cap": cap,
                  "media": [str(mp4)], "at": int(fb["at"]), "hen": {"st": "ok", "id": str(fb.get("id") or ""), "lai": True}, "bl": False,
                  **({"len": {"url": fb.get("url") or "", "t": int(fb["at"])}} if fb["at"] < now else {}),
                  **({"yt": {"st": "xong", "id": (s.get("yt") or {}).get("id"), "cu": True}} if (s.get("yt") or {}).get("ok") else {})})
    h, m = map(int, luc.split(":"))
    ngay = dt.datetime.now(K.VN).replace(hour=h, minute=m, second=0, microsecond=0) + dt.timedelta(days=1)
    for b in sorted(L, key=lambda x: x["at"]):
        if b["at"] < now + SOM:
            b["lai"] = int(ngay.timestamp()); ngay += dt.timedelta(days=1)
        print(("[thử] " if thu else "") + f"{b['t'][:55]} · Facebook {dt.datetime.fromtimestamp(b['at'], K.VN):%d/%m} → YouTube/TikTok "
              + f"{dt.datetime.fromtimestamp(b.get('lai') or b['at'], K.VN):%H:%M %d/%m}" + (" (YouTube đã có, chỉ TikTok)" if b.get("yt") else "") + ("" if b["cap"] else " · THIẾU caption"))
    if thu or not L:
        print(f"{len(L)} bài" + (", chưa ghi gì" if thu else "")); return
    with K._edit(cid) as J:
        for b in L:
            J["n"] = J.get("n", 0) + 1; b["id"] = f"b{J['n']}"; b["t0"] = int(time.time())
            K._duyet(b); J["bai"].append(b)
    print(f"Đã thêm {len(L)} bài vào khay {cid}")


def main() -> None:
    a = sys.argv[1:]
    v = a[0] if a else ""
    if v == "kenh":
        for c in kenh():
            print(c["service"], c["name"], f"buffer:{c['id']}")
    elif v == "noi":
        k = a[1]
        if k not in TRANG:
            sys.exit(f"Chỉ áp cho: {', '.join(TRANG)}")
        with K._lock("nhip"):
            J = json.loads(K.NHIP.read_text()) if K.NHIP.exists() else {}
            for p in ("yt", "tt"):
                if f"--{p}" in a:
                    J.setdefault(k, {})[p] = a[a.index(f"--{p}") + 1]
            t = K.NHIP.with_suffix(".tmp"); t.write_text(json.dumps(J, ensure_ascii=False, indent=1)); t.replace(K.NHIP)
        print(k, cfg(k))
    elif v == "ds":
        for k in TRANG:
            print(k, cfg(k))
        for c, b, p, t in toi():
            print(f"  chờ {TEN[p]}: {c} {b['id']} · {b['t'][:50]} · {dt.datetime.fromtimestamp(t, K.VN):%H:%M %d/%m}")
    elif v == "danglai":
        danglai(a[1], "--thu" in a, a[a.index("--gio") + 1] if "--gio" in a else "19:00")
    elif v == "chay":
        chay("--thu" in a)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()

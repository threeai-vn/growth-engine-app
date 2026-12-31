"""NỘI DUNG & LỊCH: bài đã đăng / đã hẹn THẬT trên Trang Facebook và kênh YouTube của các dự án, ngày nào sắp trống. Chỉ đọc, không đăng gì.

Kênh lấy từ project.json → publish (người dùng nối ở trang Kết nối): Trang Facebook có mã = mã dự án, kênh YouTube có mã = "yt:<mã dự án>".
Kết quả lưu data/noidung.json. Nhịp bài/tuần của từng kênh nằm ở khoá "nhip".

    .venv/bin/python tools/noidung.py [quet]
"""
from __future__ import annotations

import json
import re
import sys
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import project as PRJ
from trang import TRANG

ROOT = Path(__file__).resolve().parent.parent
FILE = ROOT / "data" / "noidung.json"
VN = timezone(timedelta(hours=7))
NHIP = 7   # bài/tuần khi người dùng chưa đặt
_SCAN, _IO = threading.Lock(), threading.Lock()


def kenh() -> list[tuple[str, str, str, str]]:
    """[(mã, tên, "fb" | "yt", mã Trang | tài khoản Composio)]"""
    out = [(pid, ten, "fb", page) for pid, (ten, page) in TRANG.items()]
    for pid in PRJ.ids():
        p = PRJ.load(pid).get("publish") or {}
        if p.get("yt_account"):
            out.append((f"yt:{pid}", p.get("yt_channel") or f"YouTube {pid}", "yt", p["yt_account"]))
    return out


def _read() -> dict:
    try:
        return json.loads(FILE.read_text())
    except (OSError, ValueError):
        return {}


def _write(fn) -> None:
    with _IO:
        J = _read()
        fn(J)
        FILE.parent.mkdir(parents=True, exist_ok=True)
        t = FILE.with_suffix(".tmp"); t.write_text(json.dumps(J, ensure_ascii=False, indent=1)); t.replace(FILE)


def _n(s: str) -> str:
    s = "".join(c for c in unicodedata.normalize("NFKD", (s or "").lower()) if not unicodedata.combining(c)).replace("đ", "d")
    return re.sub(r"[^a-z0-9]+", "", s)


def _rows(r) -> list:
    while isinstance(r, dict) and "data" in r:
        r = r["data"]
    return r if isinstance(r, list) else []


def _fb(page: str) -> list[dict]:
    import schedule as S
    att = "attachments{media_type,target{id}}"
    out, ids = [], []
    for slug, ts, st, more in (("FACEBOOK_GET_PAGE_POSTS", "created_time", "dang", "permalink_url,"), ("FACEBOOK_GET_SCHEDULED_POSTS", "scheduled_publish_time", "hen", "")):
        fl = f"id,message,{ts},{more}{att}"
        for x in (S.fb_hen(page, fl) if st == "hen" else _rows(S.execute(slug, {"page_id": page, "limit": 50, "fields": fl}, timeout=90))):
            t = x.get(ts)
            t = int(t) if isinstance(t, (int, float)) or str(t).isdigit() else int(datetime.strptime(t, "%Y-%m-%dT%H:%M:%S%z").timestamp())
            a = ((x.get("attachments") or {}).get("data") or [{}])[0]
            v = (a.get("target") or {}).get("id") if a.get("media_type") == "video" else None
            msg = (x.get("message") or "").strip()
            if not msg and not v:   # đổi ảnh đại diện / ảnh bìa trang: không tính là bài
                continue
            if v:
                ids.append(v)
            out.append({"id": x["id"], "ts": t, "st": st, "t": re.sub(r"\s*#\S+", "", msg.split("\n")[0])[:120], "kind": "video" if v else "anh", "vid": v,
                        "url": x.get("permalink_url") or (f"https://www.facebook.com/reel/{v}" if v else f"https://www.facebook.com/{x['id']}")})
    for i in range(0, len(ids), 40):
        d = S.proxy(f"https://graph.facebook.com/v23.0/?ids={','.join(ids[i:i + 40])}&fields=length", toolkit="facebook")
        for o in out:
            if o["vid"] in d and isinstance(d[o["vid"]], dict):
                o["dur"] = d[o["vid"]].get("length")
    return out


def _yt(acc: str) -> list[dict]:
    import schedule as S
    G = "https://www.googleapis.com/youtube/v3/"

    def get(u: str) -> list:   # hạn mức Composio lúc được lúc không: thử lại vài lần
        loi = ""
        for k in range(4):
            if k:
                time.sleep(1.5 * k)
            try:
                d = S.proxy(G + u, account=acc)
                if "items" in d:
                    return d["items"]
                loi = json.dumps(d, ensure_ascii=False)
            except RuntimeError as e:
                loi = str(e)
        raise RuntimeError(loi)
    ch = get("channels?part=contentDetails&mine=true")
    if not ch:
        return []
    ups = ch[0]["contentDetails"]["relatedPlaylists"]["uploads"]
    ids = [x["contentDetails"]["videoId"] for x in get(f"playlistItems?part=contentDetails&maxResults=50&playlistId={ups}")]
    out = []
    for x in get("videos?part=snippet,status,contentDetails&id=" + ",".join(ids)) if ids else []:
        s = x["status"]; at = s.get("publishAt") or (x["snippet"]["publishedAt"] if s.get("privacyStatus") == "public" else None)
        if not at:   # bản nháp chưa hẹn
            continue
        m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", x["contentDetails"].get("duration") or "")
        out.append({"id": x["id"], "ts": int(datetime.fromisoformat(at.replace("Z", "+00:00")).timestamp()), "st": "hen" if s.get("publishAt") else "dang", "t": x["snippet"]["title"][:120],
                    "kind": "video", "vid": x["id"], "url": f"https://youtu.be/{x['id']}", "dur": sum(int(v or 0) * k for v, k in zip(m.groups(), (3600, 60, 1))) if m else None})
    return out


def scan() -> dict:
    if not _SCAN.acquire(blocking=False):
        raise RuntimeError("Đang đọc lịch rồi, chờ lượt trước xong")
    err = {}

    def one(k: tuple[str, str, str, str]) -> None:
        ma, ten, nt, i = k
        try:
            L = (_yt if nt == "yt" else _fb)(i)
            _write(lambda J: J.setdefault("bai", {}).update({ma: {"t": int(time.time()), "nt": nt, "ds": sorted(L, key=lambda x: x["ts"])}}))
        except Exception as e:  # noqa: BLE001  1 kênh hỏng không chặn kênh khác, lỗi trả về cho giao diện
            import schedule as S
            err[ten] = S.human(str(e))[:200]
    try:
        with ThreadPoolExecutor(6) as ex:
            list(ex.map(one, kenh()))
    finally:
        _SCAN.release()
    return {**state(), "errors": err}


def state(so_ngay: int = 14) -> dict:
    """mỗi kênh: bài từ hôm nay trở đi + ngày trống cần lấp để đủ nhịp"""
    J, nowd = _read(), datetime.now(VN)
    now, today = nowd.timestamp(), nowd.date()
    s0 = 1 if nowd.hour >= 18 else 0   # sau 18 giờ coi như hôm nay đã xong, tính từ ngày mai
    D = [(today + timedelta(days=i)).isoformat() for i in range(so_ngay + s0)]
    nhip, out = J.get("nhip") or {}, []
    for ma, ten, nt, _ in kenh():
        B = (J.get("bai") or {}).get(ma) or {}
        L = [{**b, "st": "dang" if b["st"] == "hen" and b["ts"] <= now else b["st"], "day": datetime.fromtimestamp(b["ts"], VN).date().isoformat()} for b in B.get("ds") or []]
        n, goi = int(nhip.get(ma, NHIP)), []
        for i in range(s0, len(D), 7):
            w = D[i:i + 7]; co = {b["day"] for b in L}
            trong = [d for d in w if d not in co]; can = min(len(trong), max(0, n - sum(b["day"] in w for b in L)))
            goi += [{"day": trong[int((k + 0.5) * len(trong) / can)]} for k in range(can)]   # rải đều các ngày trống
        out.append({"ma": ma, "ten": ten, "nt": nt, "nhip": n, "doc": B.get("t"), "goi": goi, "bai": [b for b in L if b["day"] >= D[0]]})
    return {"today": today.isoformat(), "days": D, "kenh": out}


def noi(items: list[dict]) -> dict[str, list[dict]]:
    """{id: [{ma, ten, nt, st, ts, url}]}: món nào đã lên / đã hẹn ở đâu theo lần đọc lịch gần nhất.
    items: [{id, kind: anh|video, ten: [tiêu đề, câu mở caption], dur}]. Khớp theo tiêu đề, không được thì theo thời lượng video."""
    J, now, out = _read().get("bai") or {}, time.time(), {}
    ten = {k[0]: (k[1], k[2]) for k in kenh()}
    for it in items:
        L: dict = {}
        names = [n for n in map(_n, it.get("ten") or []) if len(n) >= 12]
        for ma, B in J.items():
            if ma not in ten:
                continue
            for b in B.get("ds") or []:
                if (it["kind"] == "anh") != (b["kind"] == "anh"):
                    continue
                t = _n(b["t"])
                hit = len(t) >= 12 and any(n in t or t in n for n in names)
                if not hit and it.get("dur") and b.get("dur") and ten[ma][1] == "fb":
                    hit = abs(it["dur"] - b["dur"]) <= 0.05
                st = "dang" if b["st"] == "hen" and b["ts"] <= now else b["st"]
                if hit and (ma not in L or (L[ma]["st"] == "hen" and st == "dang")):
                    L[ma] = {"st": st, "ts": b["ts"], "url": b["url"]}
        if L:
            out[it["id"]] = sorted(({"ma": ma, "ten": ten[ma][0], "nt": ten[ma][1], **v} for ma, v in L.items()), key=lambda x: (x["st"] != "dang", x["ts"]))
    return out


def save(body: dict) -> dict:
    """sửa nhịp 1 kênh: {ma, nhip}"""
    ma, n = str(body.get("ma") or ""), int(body.get("nhip"))
    if ma not in [k[0] for k in kenh()] or not 0 <= n <= 35:
        raise ValueError("Sai kênh hoặc nhịp")
    _write(lambda J: J.setdefault("nhip", {}).update({ma: n}))
    return state()


if __name__ == "__main__":
    s = scan() if "quet" in sys.argv else state()
    for ten, loi in (s.get("errors") or {}).items():
        print(f"✗ {ten}: {loi}")
    for k in s["kenh"]:
        print(f"{k['ten']}: {len(k['bai'])} bài từ hôm nay · nhịp {k['nhip']}/tuần · trống {', '.join(g['day'] for g in k['goi']) or 'không'}")

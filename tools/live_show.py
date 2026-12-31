"""Nội dung của buổi live (20/12/2026), đi cùng tools/live.py: chương trình, lớp phủ trên hình, mốc, bình luận YouTube, nhường máy.

- show.json: chương trình buổi (các phần), thứ đang phủ trên hình, mốc đã bấm, cài đặt máy quay. Lớp phủ trong OBS đọc lại 2 lần / giây.
- Dừng phát → buoi/<mã>.json: chương cho YouTube + mốc. Cắt buổi thực chiến đọc mốc này khi tự cắt bản ghi (moc_cho).
- Bình luận: chỉ YouTube (Composio, chỉ đọc). Facebook chặn đọc live nếu ứng dụng chưa được họ duyệt (lỗi #10, thử 20/12/2026).
- Nhường máy: đang phát thì việc nặng trong hàng chờ đứng đợi (jobs.nhuong), việc đang chạy dở bị đẩy xuống ưu tiên nền.
"""
from __future__ import annotations

import base64
import functools
import json
import re
import subprocess
import threading
import time
from pathlib import Path

import live_nhac
import hoso
import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data" / "live"
SHOW, BUOI = D / "show.json", D / "buoi"
MAU = ["Cho xem kết quả trước", "Việc hôm nay là gì", "Làm trên màn hình", "Hỏi đáp", "Chốt lại, lời mời"]
Y = "https://www.googleapis.com/youtube/v3/"
_lock = threading.RLock()
_chat: dict = {"state": "", "items": [], "viewers": None, "peak": 0, "err": "", "video": ""}
_chat_th: threading.Thread | None = None


def _js(f: Path, d):
    try:
        return json.loads(f.read_text())
    except (OSError, ValueError):
        return d


_dai: dict = {"on": False, "cur": 0.0, "at": 0.0, **_js(D / "dai/vi-tri.json", {})}   # trang báo vị trí đài nhạc trong OBS, thẻ tự tính tiếp từ đó


def _w(f: Path, o) -> None:
    f.parent.mkdir(parents=True, exist_ok=True)
    t = f.with_suffix(f".{threading.get_ident()}.tmp"); t.write_text(json.dumps(o, ensure_ascii=False, indent=1)); t.replace(f)


def show() -> dict:
    s = _js(SHOW, {})
    for k, v in {"src": "", "beats": [{"t": t, "k": []} for t in MAU], "i": -1, "at": 0, "step": True, "q": None, "qr": 0, "text": "", "timer": None,
                 "marks": [], "asked": [], "brand": PRJ.DEFAULT, "cam": {}, "rec": "", "yen": True, "last": "", "ghi": 0,
                 "moi": {"on": False, "every": 8, "t0": 0, "ngay": 0},
                 "lich": {"on": False, "t0": 0, "ngay": 0, "t": "", "g": "", "n": ""}}.items():
        s.setdefault(k, v)
    return s


def _live() -> tuple[bool, float]:
    c = _js(D / "config.json", {})
    return bool(c.get("live")), float(c.get("since") or 0)


def _dang() -> bool:
    """Đang có buổi: đang phát, hoặc đang ghi vào máy mà không live (24/12/2026). Mốc và chương chạy ở cả hai."""
    return _live()[0] or bool(show()["ghi"])


def _chu(x, n: int) -> str:
    return " ".join(str(x or "").split())[:n]


# ---------- việc của trang ----------
def put(b: dict) -> dict:
    """Đổi chương trình / thương hiệu / cài đặt máy quay."""
    with _lock:
        s = show()
        if "beats" in b:
            bs = [{"t": _chu(x.get("t"), 90), "k": [_chu(k, 60) for k in (x.get("k") or [])[:6]], "l": [_chu(k, 400) for k in (x.get("l") or [])[:8]], "a": bool(x.get("a"))}
                  for x in (b["beats"] or [])[:40] if isinstance(x, dict)]
            s["beats"] = [x for x in bs if x["t"]]
            s["src"] = _chu(b.get("src"), 200)
            if s["i"] >= len(s["beats"]) or b.get("reset"):
                s["i"], s["at"] = -1, 0
        if b.get("brand") in PRJ.ids():
            s["brand"] = b["brand"]
        if isinstance(b.get("cam"), dict):
            s["cam"] = {**s["cam"], **{k: v[:24] if isinstance(v, str) else v for k, v in b["cam"].items() if k in ("bo", "goc", "co", "vt", "kieu", "ten", "g1", "g2", "z1", "z2", "tre", "doc", "ip", "dem") and isinstance(v, (str, int, float, bool))}}
        if "yen" in b:
            s["yen"] = bool(b["yen"])
        _w(SHOW, s)
    if "yen" in b and _dang():
        uu_tien(not b["yen"])
    return s


def _mark(s: dict, k: str, l: str) -> None:
    s["marks"].append({"t": time.time(), "k": k, "l": _chu(l, 90)})


def step(b: dict) -> dict:
    """Sang phần i. Đang phát thì tự ghi 1 mốc, sau này thành chương."""
    with _lock:
        s = show(); i = int(b.get("i", -1))
        if not -1 <= i < len(s["beats"]):
            raise ValueError("Không có phần này")
        if i != s["i"]:
            s["i"], s["at"] = i, time.time()
            if i >= 0 and _dang():
                _mark(s, "phan", s["beats"][i]["t"])
        _w(SHOW, s)
        return s


def mark(b: dict) -> dict:
    with _lock:
        if not _dang():
            raise ValueError("Lên sóng hoặc bấm Ghi rồi mới đánh dấu được")
        s = show()
        if b.get("undo"):
            j = next((n for n in range(len(s["marks"]) - 1, -1, -1) if s["marks"][n]["k"] == "hay"), None)
            if j is not None:
                s["marks"].pop(j)
        else:
            _mark(s, "hay", b.get("l") or (s["beats"][s["i"]]["t"] if s["i"] >= 0 else "Đoạn hay"))
        _w(SHOW, s)
        return s


def over(b: dict) -> dict:
    """Thứ phủ lên hình: step (tên phần), q (bình luận), qr (giây), text (câu chữ), timer (phút). Gửi giá trị rỗng là gỡ."""
    with _lock:
        s, now = show(), time.time()
        if "step" in b:
            s["step"] = bool(b["step"])
        if "q" in b:
            q = b["q"]
            s["q"] = {"n": _chu(q.get("n"), 40), "t": _chu(q.get("t"), 220), "id": _chu(q.get("id"), 200), "p": q.get("p") if q.get("p") in ("youtube", "facebook") else "", "end": now + 25} if isinstance(q, dict) and _chu(q.get("t"), 220) else None
            if s["q"]:
                s["asked"] = (s["asked"] + [{"t": now, "n": s["q"]["n"], "q": s["q"]["t"], "id": s["q"]["id"]}])[-200:]
                if _dang():
                    _mark(s, "hoi", "Hỏi: " + s["q"]["t"])
        if "qr" in b:
            s["qr"] = now + min(120, max(0, int(b["qr"] or 0)))
        if "text" in b:
            s["text"] = _chu(b["text"], 90)
        if "timer" in b:
            m = max(0, min(180, int(b["timer"] or 0))); s["timer"] = now + m * 60 if m else None
        if isinstance(b.get("moi"), dict):   # thẻ mời tự bật góc phải
            m, o = s["moi"], b["moi"]
            if "every" in o:
                m["every"] = max(3, min(30, int(o["every"] or 8)))
            if "on" in o and bool(o["on"]) != bool(m.get("on")):
                m["on"], m["t0"] = bool(o["on"]), now
            if o.get("ngay"):
                m["ngay"], s["lich"]["ngay"] = now, 0   # 2 thẻ đứng cùng chỗ: gọi cái này thì cất cái kia
        if isinstance(b.get("lich"), dict):   # thẻ lịch live hằng tuần (23/12/2026)
            l, o = s["lich"], b["lich"]
            for k, n in (("t", 24), ("g", 16), ("n", 30)):
                if k in o:
                    l[k] = _chu(o[k], n)
            if "on" in o and bool(o["on"]) != bool(l.get("on")):
                l["on"], l["t0"] = bool(o["on"]), now
            if o.get("ngay"):
                l["ngay"], s["moi"]["ngay"] = now, 0
        _w(SHOW, s)
        return s


def rec(b: dict) -> dict:
    """Trang báo file bản ghi vừa xong, để màn Vừa xong chỉ đúng chỗ."""
    with _lock:
        s = show(); s["rec"] = str(b.get("path") or "")[:400]
        if s["ghi"] and not _live()[0]:   # ghi không live: hết ghi là hết buổi
            _w(SHOW, s)
            ended(s["ghi"], _js(D / "config.json", {}).get("card", {}).get("title") or "Ghi hình", [], "ghi")
            return {"ok": True}
        f = BUOI / f"{s['last']}.json"
        x = _js(f, {}) if s["last"] else {}
        if x:
            x["rec"] = s["rec"]; _w(f, x)
        _w(SHOW, s)
        return {"ok": True}


def ghi(_b: dict) -> dict:
    """OBS bắt đầu ghi mà không live: mở 1 buổi ghi để có đồng hồ, mốc, chương. Đang live thì buổi live đã lo."""
    if not _live()[0] and not show()["ghi"]:
        began(time.time())
    return show()


def la_ghi(ten: str) -> bool:
    """File này là bản ghi không live? Bài quay riêng, trang Thực chiến đừng tự cắt."""
    return any(x.get("kieu") == "ghi" and Path(x.get("rec") or "").name == ten for x in (_js(f, {}) for f in BUOI.glob("2*.json")))


def seen(_b: dict) -> dict:
    with _lock:
        s = show(); s["last"] = ""; _w(SHOW, s)
        return s


def nhac(b: dict) -> dict:
    """Trang báo đài nhạc đang ở giây nào, có bật không."""
    _dai.update(on=bool(b.get("on")), cur=max(0.0, float(b.get("cur") or 0)), at=time.time())
    _w(D / "dai/vi-tri.json", _dai)   # khởi động lại máy chủ giữa buổi thì sóng trên thẻ vẫn chạy tiếp
    return {"ok": True}


MOI_DAU, MOI_LAU = 20, 14   # bật tự mời: 20 giây sau hiện lần đầu, mỗi lần ở trên hình 14 giây


def moi_dang(m: dict, now: float) -> int | None:
    """Thẻ mời đang hiện thì trả số lần (đổi câu mỗi lần), không thì None."""
    if now - (m.get("ngay") or 0) < MOI_LAU:
        return int(m["ngay"]) % 97
    if not m.get("on"):
        return None
    p, t = (m.get("every") or 8) * 60, now - (m.get("t0") or now) - MOI_DAU
    return int(t // p) if t >= 0 and t % p < MOI_LAU else None


def lich_dang(l: dict, m: dict, now: float) -> bool:
    """Thẻ lịch live đang hiện không. Chung chu kỳ với thẻ mời; cả 2 cùng tự hiện thì lệch nửa chu kỳ để xen kẽ."""
    if now - (l.get("ngay") or 0) < MOI_LAU:
        return True
    if not l.get("on"):
        return False
    p = (m.get("every") or 8) * 60
    t = now - ((m if m.get("on") else l).get("t0") or now) - MOI_DAU - (p / 2 if m.get("on") else 0)
    return t >= 0 and t % p < MOI_LAU


# Lề nền 3 mức (24/12/2026): [lề, rộng màn, cao màn, rộng mặt, cao mặt]. CÙNG SỐ với LUOI trong web/src/pages/live/obs.js
LUOI = {
    "ip": {"rong": (40, 1456, 1012, 344, 430), "vua": (20, 1496, 1040, 364, 456), "sat": (8, 1532, 1064, 364, 456)},
    "may": {"rong": (24, 1504, 846, 344, 430), "vua": (14, 1566, 880, 312, 390), "sat": (8, 1616, 910, 280, 350)},
    "cot": {"rong": (32, 1376, 774, 448, 774), "vua": (18, 1446, 814, 420, 814), "sat": (8, 1504, 846, 392, 846)},
    "docip": {"rong": (57, 709, 1020, 1040, 585), "vua": (32, 723, 1040, 1101, 619), "sat": (16, 739, 1064, 1133, 637)},
    "docmay": {"rong": (64, 602, 1020, 1126, 633), "vua": (36, 585, 1040, 1227, 690), "sat": (16, 598, 1064, 1274, 717)},
}
LE_GOC = {"rong": 40, "vua": 24, "sat": 12}


def _mat(cam: dict) -> dict:
    """Khung mặt [x, y, rộng, cao], kiểu, tên: thẻ vẽ viền và chữ phủ né ra theo đây. CÙNG LUẬT với matBo() trong web/src/pages/live/obs.js: sửa 1 bên thì sửa cả 2."""
    bo, doc, ip, k = cam.get("bo"), bool(cam.get("doc")), bool(cam.get("ip")), cam.get("kieu")
    le = cam.get("dem") if cam.get("dem") in LE_GOC else "rong"
    k = k if k in ("vien", "bo", "tron") else "vien"
    if doc and k == "tron":
        k = "vien"
    tron, r = k == "tron", {"kieu": k, "ten": cam.get("ten") or "", "goc": "", "co": "", "vt": ""}
    m, sw, sh, fw, fh = LUOI[("docip" if ip else "docmay") if doc else "cot" if bo == "cot" else "ip" if ip else "may"][le]
    sy = (1080 - sh) // 2
    if doc:
        return {**r, "hop": [m, m, fw, fh]}
    if bo == "cot":
        return {**r, "hop": [2 * m + sw + 14, (1080 - fw + 28) // 2, fw - 28, fw - 28] if tron else [2 * m + sw, sy, fw, fh]}
    if bo == "82":
        v = cam.get("vt") if cam.get("vt") in ("tt", "tg", "td", "pt", "pg", "pd") else "pg"
        w, h = (fw - 14, fw - 14) if tron else (fw, fh); trai = v[0] == "t"; x = m if trai else 2 * m + sw
        # luoi: chữ phủ đứng theo cột mặt và dải trống [lề, y màn, x cột mặt, rộng cột mặt, x màn]
        return {**r, "vt": v, **({"ip": True} if ip else {}), "luoi": [m, sy, x, fw, 2 * m + fw if trai else m],
                "hop": [x + (fw - w) // 2, {"t": sy, "g": (1080 - h) // 2, "d": 1080 - sy - h}[v[1]], w, h]}
    g = cam.get("goc") if cam.get("goc") in ("tt", "pt", "td", "pd") else "pt" if bo == "tren" else "pd"
    c = cam.get("co") if cam.get("co") in ("nho", "vua", "lon") else "lon" if bo == "lon" else "vua"
    w, h = ({"nho": 230, "vua": 290, "lon": 420}[c],) * 2 if tron else {"nho": (384, 216), "vua": (480, 270), "lon": (720, 405)}[c]
    n = LE_GOC[le]
    return {**r, "goc": g, "co": c, "hop": [n if g[0] == "t" else 1920 - n - w, n if g[1] == "t" else 1080 - n - h, w, h]}


def vien(b: dict) -> dict:
    """Ảnh viền + tên cho khung mặt, trang đặt vào OBS cùng lúc với mặt."""
    import live_mat
    w, h, k = int(b.get("w") or 0), int(b.get("h") or 0), b.get("kieu")
    if not (100 <= w <= 1920 and 100 <= h <= 1080) or k not in ("vien", "bo", "tron"):
        raise ValueError("Khung mặt không hợp lệ")
    return {"file": str(live_mat.vien(w, h, k, str(b.get("ten") or ""), "#D4FF4F"))}


def nghe(b: dict) -> dict:
    """Thu vài giây tiếng từ trạm (đúng tiếng khách nghe) ra file để OBS phát lại vào tai nghe."""
    g = max(2, min(10, int(b.get("giay") or 5))); d = D / "nghe"; d.mkdir(parents=True, exist_ok=True)
    f = d / f"{int(time.time() * 1000)}.wav"
    try:
        r = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-rtsp_transport", "tcp", "-i", "rtsp://127.0.0.1:8554/live", "-map", "0:a:0", "-t", str(g), "-c:a", "pcm_s16le", str(f)], capture_output=True, text=True, timeout=g + 8)
    except subprocess.TimeoutExpired:
        raise ValueError("Chưa thu được tiếng, OBS chưa gửi hình vào trạm") from None
    if r.returncode or not f.exists() or f.stat().st_size < 50_000:
        raise ValueError("Chưa thu được tiếng, OBS chưa gửi hình vào trạm")
    x = "data:audio/wav;base64," + base64.b64encode(f.read_bytes()).decode()
    f.unlink(missing_ok=True)
    return {"tieng": x}


def bo_man(b: dict) -> dict:
    """Mặt nạ bo góc cho màn hình được chiếu."""
    import live_mat
    w, h, r = (int(b.get(k) or 0) for k in ("w", "h", "r"))
    if not (100 <= w <= 8000 and 100 <= h <= 8000 and 1 <= r <= 600):
        raise ValueError("Cỡ màn hình không hợp lệ")
    return {"file": str(live_mat.man(w, h, r))}


def overlay() -> dict:
    s, now = show(), time.time()
    tu = not s["ghi"]   # ghi không live: thẻ mời và lịch live không tự nhảy vào video, bấm tay vẫn hiện
    i = s["i"]; hien = [n for n, x in enumerate(s["beats"]) if not x.get("a")]   # "a" = phần chỉ anh thấy (mở bài, câu chốt, kết)
    return {"v": int((ROOT / "tools/live_card.html").stat().st_mtime), "nhac": {**_dai, "v": d["v"], "tong": d["tong"], "fps": d["fps"], "dai": d["dai"], "tracks": d["tracks"]} if (d := live_nhac.doc()) else None, "brand": hoso.moi(s["brand"]), "now": now, "step": {"i": hien.index(i) + 1, "n": len(hien), "t": s["beats"][i]["t"]} if s["step"] and i in hien else None,
            "q": s["q"] if s["q"] and s["q"]["end"] > now else None, "qr": s["qr"] > now, "text": s["text"], "timer": s["timer"], "bo": s["cam"].get("bo") or "", **_mat(s["cam"]), "doc": bool(s["cam"].get("doc")), "moi": None if now - (s["lich"].get("ngay") or 0) < MOI_LAU else moi_dang({**s["moi"], "on": s["moi"]["on"] and tu}, now), "lich": {k: s["lich"][k] for k in "tgn"} if lich_dang({**s["lich"], "on": s["lich"]["on"] and tu}, s["moi"], now) else None}


# ---------- bắt đầu / kết thúc buổi ----------
def began(ghi: float = 0) -> None:
    with _lock:
        s = show(); s.update(marks=[], asked=[], last="", rec="", ghi=ghi)
        if 0 <= s["i"] < len(s["beats"]):
            s["at"] = time.time(); _mark(s, "phan", s["beats"][s["i"]]["t"])
        _w(SHOW, s)
        _chat.update(state="", items=[], viewers=None, peak=0, err="", video="")
    if s["yen"]:
        uu_tien(False)


def ended(since: float, title: str, dests: list, kieu: str = "live") -> None:
    with _lock:
        s = show(); now = time.time()
        if since:
            i = time.strftime("%Y-%m-%d_%H-%M-%S", time.localtime(since))
            _w(BUOI / f"{i}.json", {"id": i, "kieu": kieu, "since": since, "end": now, "title": title, "dests": dests, "marks": s["marks"], "asked": s["asked"], "rec": s["rec"],
                                     "video": _chat["video"], "peak": _chat["peak"], "chat": len(_chat["items"])})
            s["last"] = i
        s.update(i=-1, at=0, q=None, qr=0, text="", timer=None, ghi=0)
        _w(SHOW, s)
    uu_tien(True)


def _mmss(t: float) -> str:
    t = max(0, int(t)); return f"{t // 3600}:{t // 60 % 60:02d}:{t % 60:02d}" if t >= 3600 else f"{t // 60}:{t % 60:02d}"


def chapters(x: dict) -> str:
    """Chương theo luật YouTube: bắt đầu 0:00, ít nhất 3 chương, mỗi chương từ 10 giây. Không đủ thì trả rỗng."""
    dur = x["end"] - x["since"]; out = [[0.0, "Mở đầu"]]
    for m in x["marks"]:
        t = m["t"] - x["since"]
        if m["k"] != "phan" or t > dur - 10:
            continue
        if t - out[-1][0] < 10:      # bấm lướt qua: giữ tên phần bấm sau
            out[-1][1] = m["l"]
        elif m["l"] != out[-1][1]:
            out.append([t, m["l"]])
    return "\n".join(f"{_mmss(t)} {l}" for t, l in out) if len(out) >= 3 else ""


def last() -> dict | None:
    i = show()["last"]
    x = _js(BUOI / f"{i}.json", None) if i else None
    if not x:
        return None
    return {"id": i, "kieu": x.get("kieu") or "live", "dur": x["end"] - x["since"], "title": x["title"], "chapters": chapters(x), "video": x.get("video") or "", "peak": x.get("peak") or 0,
            "rec": Path(x["rec"]).name if x.get("rec") else "", "hay": [[_mmss(m["t"] - x["since"]), m["l"]] for m in x["marks"] if m["k"] == "hay"],
            "hoi": [[_mmss(a["t"] - x["since"]), a["n"], a["q"]] for a in x["asked"] if a["t"] >= x["since"]]}


@functools.lru_cache(maxsize=200)
def _dai_ghi(f: str, _size: int) -> float:
    """Bản ghi dài bao nhiêu giây (22/12/2026: buổi 78 phút mà file chỉ có 23 giây, không ai báo)."""
    try:
        return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True, timeout=8).stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        return 0.0


def buoi(_b: dict) -> dict:
    """Đang phát chưa (chấm đỏ trên thanh bên) + mọi buổi đã live, mới nhất trước."""
    on, since = _live(); L = []
    for f in sorted(BUOI.glob("2*.json"), reverse=True)[:60]:
        x = _js(f, {})
        if not x.get("since"):
            continue
        r = Path(x["rec"]) if x.get("rec") else None
        L.append({"id": x["id"], "kieu": x.get("kieu") or "live", "since": x["since"], "dur": x["end"] - x["since"], "title": x["title"], "dests": x["dests"], "peak": x.get("peak") or 0, "video": x.get("video") or "", "chapters": chapters(x),
                  "hay": [[_mmss(m["t"] - x["since"]), m["l"]] for m in x["marks"] if m["k"] == "hay"], "hoi": len(x["asked"]),
                  "rec": r.name if r else "", "gb": round(r.stat().st_size / 1e9, 2) if r and r.exists() else 0, "ghi": _dai_ghi(str(r), r.stat().st_size) if r and r.exists() else 0})
    return {"live": on, "since": since, "ds": L}


def moc_cho(t0: float, dur: float) -> str:
    """Mốc của buổi live trùng giờ với 1 bản ghi (t0 = giờ bắt đầu ghi), cho Claude chọn đoạn."""
    L = []
    for f in sorted(BUOI.glob("2*.json")):
        x = _js(f, {})
        if x and x["since"] < t0 + dur and x["end"] > t0:
            for m in x["marks"]:
                a = m["t"] - t0
                if 0 <= a <= dur:
                    L.append(f"[{a:.0f}] {'ĐOẠN HAY (anh bấm lúc live, đoạn cần lấy thường nằm ngay trước mốc)' if m['k'] == 'hay' else 'Trả lời bình luận' if m['k'] == 'hoi' else 'Sang phần'}: {m['l']}")
    return "\n".join(L)


# ---------- nhường máy ----------
def _cay(pids: list[int]) -> list[int]:
    ps = subprocess.run(["/bin/ps", "-axo", "pid=,ppid="], capture_output=True, text=True, timeout=5).stdout
    con: dict[int, list[int]] = {}
    for ln in ps.splitlines():
        a, b = map(int, ln.split()); con.setdefault(b, []).append(a)
    out, st = [], list(pids)
    while st:
        p = st.pop()
        if p not in out:
            out.append(p); st += con.get(p, [])
    return out


def uu_tien(thuong: bool) -> None:
    """Chỉ đụng các việc do hàng chờ Growth Engine đang chạy: đẩy xuống nền lúc live (nhân tiết kiệm điện), trả lại khi xong."""
    try:
        import jobs
        for p in _cay([j["pid"] for j in jobs.all_jobs() if j["status"] == "running" and j.get("pid") and jobs.alive(j["pid"])]):
            subprocess.run(["/usr/sbin/taskpolicy", "-B" if thuong else "-b", "-p", str(p)], capture_output=True, timeout=5)
    except (OSError, ValueError, subprocess.SubprocessError) as e:
        print("live uu_tien:", e, flush=True)


def viec() -> dict:
    import jobs
    js = jobs.all_jobs()
    return {"cho": sum(j["status"] == "queued" for j in js), "chay": sum(j["status"] == "running" for j in js), "nhuong": jobs.nhuong()}


# ---------- bình luận YouTube ----------
def _items(d: dict) -> list:
    out = []
    for m in d.get("items") or []:
        sn, au = m.get("snippet") or {}, m.get("authorDetails") or {}
        t = _chu(sn.get("displayMessage"), 300)
        if t and sn.get("type") in ("textMessageEvent", "superChatEvent"):
            out.append({"id": m.get("id"), "n": _chu(au.get("displayName"), 40), "t": t, "me": bool(au.get("isChatOwner")), "at": sn.get("publishedAt") or ""})
    return out




def _trang(u: str) -> str:
    import urllib.request
    r = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36", "Accept-Language": "en"})
    with urllib.request.urlopen(r, timeout=12) as x:
        return x.read(4_000_000).decode("utf-8", "replace")


def _soi(u: str) -> tuple[str, int | None]:
    """Mã video + số người xem đọc từ trang công khai của YouTube, không tốn hạn mức API. Không đang live thì trả rỗng."""
    t = _trang(u); v = re.search(r'rel="canonical" href="https://www\.youtube\.com/watch\?v=([\w-]{11})', t)
    if not v or '"isLiveNow":true' not in t:
        return "", None
    n = re.search(r'"originalViewCount":"(\d+)"', t)
    return v[1], int(n[1]) if n else None


def _xem_run(since: float) -> None:
    """Đường chính cho khung chat + số người xem (22/12/2026: API YouTube hay hết hạn mức chung, buổi 78 phút không về được bình luận nào)."""
    while _live() == (True, since):
        try:
            if _chat["video"]:
                v, n = _soi("https://www.youtube.com/watch?v=" + _chat["video"])
            else:
                for k in _js(D / "config.json", {}).get("yt_kenh") or []:   # ["@ten-kenh"]: chưa khai thì dán link buổi live vào bàn
                    v, n = _soi(f"https://www.youtube.com/{k}/live")
                    if v:
                        break
            if v and _live() == (True, since):
                _chat["video"] = _chat["video"] or v
                if n is not None:
                    _chat.update(viewers=n, peak=max(_chat["peak"], n))
        except (OSError, ValueError) as e:
            print("live xem:", e, flush=True)
        for _ in range(45 if _chat["video"] else 12):
            if _live() != (True, since):
                return
            time.sleep(1)


def chat_link(b: dict) -> dict:
    """Buổi live không công khai thì máy không tự thấy: anh dán link."""
    v = re.search(r"(?:v=|youtu\.be/|/live/|/video/)([\w-]{11})", str(b.get("url") or ""))
    if not v:
        raise ValueError("Link này không có mã video YouTube")
    _chat["video"] = v[1]
    return {"ok": True}


def _chat_run(since: float) -> None:
    import schedule
    acc = chat = None; tok = ""; nghi = 8.0; dem = 0
    _chat.update(state="tim", err="")
    while True:
        on, s0 = _live()
        if not on or s0 != since or "youtube" not in _js(D / "config.json", {}).get("live", []):
            return
        try:
            if not chat:
                for a in [x.get("account") or x.get("alias") or "" for x in _accounts()]:
                    d = schedule.proxy(Y + "liveBroadcasts?part=id,snippet&broadcastStatus=active&maxResults=5", account=a)
                    if d.get("items"):
                        it = d["items"][0]; acc, chat = a, (it["snippet"].get("liveChatId") or ""); _chat.update(state="ok", video=it["id"], err=""); break
                if not chat:
                    if time.time() - since > 180:
                        _chat.update(state="loi", err="Chưa thấy buổi live nào trên các kênh đã kết nối")
                    time.sleep(20); continue
            d = schedule.proxy(Y + f"liveChat/messages?part=snippet,authorDetails&maxResults=200&liveChatId={chat}" + (f"&pageToken={tok}" if tok else ""), account=acc)
            tok = d.get("nextPageToken") or tok; moi = _items(d); co = {x["id"] for x in _chat["items"]}
            moi = [x for x in moi if x["id"] not in co]
            if moi:
                _chat["items"] = (_chat["items"] + moi)[-300:]
            _chat.update(state="ok", err="")
            nghi = 6 if moi else min(20, nghi + 2)      # vắng thì hỏi thưa lại cho đỡ tốn hạn mức (mỗi lượt 5 điểm, hạn mức dùng chung)
            if dem % 4 == 0:
                v = (schedule.proxy(Y + f"videos?part=liveStreamingDetails&id={_chat['video']}", account=acc).get("items") or [{}])[0].get("liveStreamingDetails") or {}
                n = int(v["concurrentViewers"]) if v.get("concurrentViewers") else None
                _chat.update(viewers=n, peak=max(_chat["peak"], n or 0))
            dem += 1
        except Exception as e:  # noqa: BLE001  (mạng, hạn mức, đổi dạng dữ liệu: bàn live vẫn phải chạy)
            m = str(e)
            if "liveChatEnded" in m or "liveChatNotFound" in m:
                chat = None
            _chat.update(state="loi", err=_chu(schedule.human(m), 180)); nghi = 300 if "uota" in m or "exceeded" in m else 30
        for _ in range(int(nghi)):
            if not _live()[0]:
                return
            time.sleep(1)


_acc: dict = {"t": 0.0, "v": []}


def _accounts() -> list:
    """Các kênh YouTube đang kết nối Composio."""
    if time.time() - _acc["t"] > 600:
        import schedule
        _acc.update(t=time.time(), v=schedule.targets().get("yt") or [])
    return _acc["v"]


def ensure_chat() -> None:
    global _chat_th
    on, since = _live()
    if on and "youtube" in _js(D / "config.json", {}).get("live", []) and not _js(D / "config.json", {}).get("urls"):
        with _lock:
            if not (_chat_th and _chat_th.is_alive()):
                _chat_th = threading.Thread(target=_chat_run, args=(since,), daemon=True); _chat_th.start()
                threading.Thread(target=_xem_run, args=(since,), daemon=True).start()


def status() -> dict:
    ensure_chat()
    s = show()
    return {"show": s, "chat": {**_chat, "items": _chat["items"][-80:]}, "viec": viec(), "nhac": live_nhac.doc(), "last": None if _live()[0] else last()}


ACTIONS = {"live_show": put, "live_step": step, "live_mark": mark, "live_over": over, "live_rec": rec, "live_ghi": ghi, "live_seen": seen, "live_nhac": nhac, "live_vien": vien, "live_boman": bo_man, "live_nghe": nghe, "live_chatlink": chat_link, "live_buoi": buoi}

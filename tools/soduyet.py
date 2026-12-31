"""SỔ DUYỆT. Nằm cạnh khay bài (tools/chatkit.py), lo phần trí nhớ và soát:
  1. Giữ mọi góp ý (trước đây bấm Duyệt là mất), rút ra TỪ KHÓ và bài học cho lô sau: data/chat/kit/_bai-hoc.md
  2. Máy nghe lại file MP4 cuối cùng, chỉ đúng giây có từ khó, từ nào nghe lệch thì ghi rõ
  3. Xếp bài theo rủi ro: "ky" = xem hết, "luot" = lướt được (concept đã sạch 10 bài liền, 5 bài vẫn bốc 1 bài xem hết)
  4. Bài đang sửa: chờ tới lượt / đang sửa / chờ anh thu tiếng / kẹt
Không tự duyệt, không tự sửa bài, không gửi gì ra ngoài.

    K=".venv/bin/python tools/soduyet.py"
    $K soat <phiên> [bài]…         máy nghe lại bài, in chỗ nghi. CHẠY SAU KHI SỬA GIỌNG, trước khi báo anh xong
    $K tu                          sổ từ khó
    $K tu them "NotebookLM" [--ghi "đọc nốt búc eo em"]     thêm từ khó    ·    $K tu bo "Go"
    $K bang                        tỷ lệ qua ngay lần đầu, góp ý lặp, từng concept
    $K nghe                        nghe mọi video đang chờ (trang duyệt tự gọi)
Cách đọc đúng của 1 từ vẫn ghi ở voices/cach-doc.txt (máy đọc dùng file đó), mẫu anh thu ở voices/<giọng>/thu-am/.
"""
from __future__ import annotations

import difflib
import fcntl
import hashlib
import json
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "tools"), str(ROOT)]
import chatkit as K  # noqa: E402

SO, TU, HOC = K.DIR / "_so.jsonl", K.DIR / "_tu.json", K.DIR / "_bai-hoc.md"
NGHE = K.DATA / "chat" / "nghe"
CHIN, BOC, SACH_TU = 10, 5, 5   # concept sạch 10 bài liền thì lướt được · 5 bài bốc 1 · từ khó qua 5 bài không bị góp ý thì thôi nhắc
WH = Path.home() / ".local/bin/mlx_whisper"
NHOM = {"doc": "Đọc sai", "chu": "Câu chữ", "so": "Số liệu", "hinh": "Hình", "khac": "Khác", "xam": "Đề xàm"}
_mt: dict = {}


def _theo(f: Path, doc):
    """nhớ kết quả đọc file theo giờ sửa file"""
    try:
        s = f.stat(); m = (s.st_mtime_ns, s.st_size)
    except OSError:
        return doc(None)
    if _mt.get(f, (0,))[0] != m:
        _mt[f] = (m, doc(f))
    return _mt[f][1]


def gon(s: str) -> str:
    return re.sub(r"[^\w,]", "", str(s).lower()).strip(",_")


# ---------- sổ góp ý + từ khó ----------
def so() -> list[dict]:
    return _theo(SO, lambda f: [json.loads(x) for x in f.read_text().splitlines() if x.strip()] if f else [])


def tu() -> list[dict]:
    return _theo(TU, lambda f: json.loads(f.read_text()) if f else [])


def _ghi_tu(L: list[dict]) -> None:
    t = TU.with_suffix(".tmp"); t.write_text(json.dumps(L, ensure_ascii=False, indent=1)); t.replace(TU)


def nhom(s: str) -> str:
    x = re.sub(r"giá trị đọc|khó đọc|dễ đọc", "", s.lower())
    if re.search(r"đọc|sai nè|sai r[ồò]i|nói sai|record|thu lại|phát âm|giọng|vấp", x):
        return "doc"
    if re.search(r"\bgiá\b|số liệu|nguồn|sai số|bao nhiêu", x):
        return "so"
    if re.search(r"hình|ảnh|meme|avatar|chữ to|trực quan|màu|zoom|bố cục|album", x):
        return "hinh"
    if re.search(r"cụm|câu|từ |chữ|đổi|thành|tự nhiên|hiểu|caption|viết", x):
        return "chu"
    return "khac"


def tu_trong(s: str, W: list = ()) -> list[str]:
    """từ bị chê đọc sai trong 1 câu góp ý. Khớp sổ trước, rồi "cụm X đọc sai", "từ X"; gõ nhầm thì dò theo lời của bài"""
    x = " " + re.sub(r"\s+", " ", s.lower()) + " "
    ra = [t["chu"] for t in tu() if not t.get("re") and re.search(r"(?<!\w)" + r"\s?".join(map(re.escape, re.sub(r"\s", "", t["chu"].lower()))) + r"(?!\w)", x)]
    for m in re.finditer(r"(?:cụm|từ|chữ|đoạn)\s+(?:từ\s+)?(.{2,24}?)(?=\s+(?:đang|vẫn|đọc|nói|này|cần|và|bị|là|phải|không)\b|\s*[,.\n]|\s*$)", x):
        c = m[1].strip()
        if len(c.split()) > 3 or any(gon(c) == gon(t) for t in ra) or not re.search(r"\w{2}", c):
            continue
        w = next((" ".join(str(q[0]) for q in W[i:i + n]).strip(" ,.?!:") for n in (1, 2, 3) for i in range(len(W) - n + 1)
                  if difflib.SequenceMatcher(None, gon("".join(str(q[0]) for q in W[i:i + n])), gon(c)).ratio() > .82), "")
        if w and all(gon(w) != gon(t) for t in ra):
            ra.append(w)
    return ra


def them_tu(chu: str, ghi: str = "", t: int = 0) -> None:
    with K._lock("tu"):
        L = json.loads(TU.read_text()) if TU.exists() else []
        o = next((x for x in L if gon(x["chu"]) == gon(chu)), None)
        if not o:
            L.append(o := {"chu": chu, "ghi": "", "lan": 0, "t": 0})
        o["lan"] += 1; o["t"] = max(o["t"], t or int(time.time())); o["ghi"] = ghi or o["ghi"]
        _ghi_tu(L)


def ghi(c: str, b: dict, s: str) -> None:
    """anh vừa góp ý bài b: ghi sổ, rút từ khó, viết lại bài học"""
    n, t = nhom(s), int(time.time())
    T = tu_trong(s, loi(b)) if n == "doc" else []
    if re.search(r"\d\s*(?:phẩy|,)\s*\d", s) and n == "doc":
        T.append("số thập phân")
    _them_so({"t": t, "c": c, "id": b["id"], "ten": b["t"], "trang": b.get("trang", ""), "loai": b["loai"], "cc": cc(b), "s": s, "nhom": n, "tu": T})
    for x in T:
        them_tu(x, t=t)
    viet_hoc()


# ---------- đề anh đã bỏ (21/12/2026: "bỏ khỏi khay meaning là chủ đề đó viết xàm") ----------
def ghi_bo(c: str, b: dict) -> None:
    _them_so({"t": int(time.time()), "c": c, "id": b["id"], "ten": b["t"], "trang": b.get("trang", ""), "loai": b["loai"], "cc": cc(b), "s": K._cau1(b), "nhom": "xam", "tu": [], "src": b.get("src") or ""})
    viet_hoc()


def bo_ghi(c: str, i: str) -> None:
    """anh lấy lại bài: xoá dấu đã bỏ"""
    with K._lock("so"):
        L = [json.loads(x) for x in SO.read_text().splitlines() if x.strip()] if SO.exists() else []
        t = SO.with_suffix(".tmp"); t.write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in L if not (e["nhom"] == "xam" and e["c"] == c and e["id"] == i))); t.replace(SO)
    viet_hoc()


def _de(ten: str) -> str:
    """phần đề trong tên bài "TRANG · Dạng · Đề" """
    return gon(ten.split(" · ")[-1]) if len(ten.split(" · ")[-1].split()) > 2 else ""


def da_bo(b: dict) -> str:
    """tên đề đã bỏ nếu bài này là bài đó đưa lại: cùng file, cùng tên đề hoặc cùng câu mở"""
    c1 = K._cau1(b) if b.get("cap") else ""
    for e in so():
        if e["nhom"] == "xam" and ((e.get("src") and e["src"] == b.get("src")) or (_de(e["ten"]) and _de(e["ten"]) == _de(b.get("t") or "")) or (len(c1) > 20 and c1 == e["s"])):
            return e["ten"]
    return ""


def _them_so(e: dict) -> None:
    with K._lock("so"), open(SO, "a") as f:
        f.write(json.dumps(e, ensure_ascii=False) + "\n")


def _dang_doc() -> dict:
    """voices/cach-doc.txt: chữ → cách viết cho máy đọc"""
    return _theo(ROOT / "voices/cach-doc.txt", lambda f: {gon(a): b.strip() for a, b in (x.split("=", 1) for x in f.read_text().splitlines() if "=" in x and x[0] != "#")} if f else {})


def viet_hoc() -> None:
    D, L = _dang_doc(), sorted(so(), key=lambda e: -e["t"])
    o = ["# Bài học từ góp ý của chủ kênh (máy tự viết, đừng sửa tay)", "", "Đọc trước khi làm lô mới. Lỗi có trong đây mà lặp lại là lỗi nặng.", ""]
    X, co = [e for e in L if e["nhom"] == "xam"][:60], {(e["c"], e["id"]) for e in L}
    if X:
        o += ["## Đề anh đã BỎ vì viết xàm: không làm lại, không làm đề na ná"] + [f"- {e['ten'][:90]}: «{' '.join(e['s'].split())[:120]}»" for e in X] + [""]
        D = sorted((b for c, b in K._het() if b.get("duyet_t") and b.get("loai") == "anh" and (c, b["id"]) not in co), key=lambda b: -b["duyet_t"])[:25]
        o += ["## Đề ảnh anh DUYỆT NGAY, mới nhất trước: soi vào đây khi chọn đề"] + [f"- {b['t'][:90]}: «{' '.join(K._cau1(b).split())[:120]}»" for b in D] + [""]
    o += ["## Từ khó, giọng máy hay đọc sai"]
    o += [f"- **{t['chu']}** (bị góp ý {t['lan']} lần)" + (f": máy đọc theo `{D[gon(t['chu'])]}`" if gon(t["chu"]) in D else "") + (f". {t['ghi']}" if t.get("ghi") else "") for t in sorted(tu(), key=lambda t: -t["lan"])]
    for k in ("chu", "so", "hinh", "khac"):
        E = [e for e in L if e["nhom"] == k][:25]
        if E:
            o += ["", "## " + NHOM[k]] + [f"- «{' '.join(e['s'].split())[:260]}» ({e['ten'][:60]})" for e in E]
    HOC.write_text("\n".join(o) + "\n")


def nap_cu() -> int:
    """chạy 1 lần: gom góp ý cũ từ các phiên chat vào sổ"""
    import chat
    co = {(e["c"], e["id"], e["s"]) for e in so()}; E = []
    for f in chat.DIR.glob("*.json"):
        try:
            J = json.loads(f.read_text())
        except ValueError:
            continue
        B = {b["id"]: b for b in K._load(f.stem)["bai"]}
        for m in (J.get("msgs") or []) + [{**q, "role": "user", "t": int(time.time())} for q in J.get("queue") or []]:
            if m.get("role") != "user":
                continue
            for i, ten, s in re.findall(r'Sửa bài (b\d+) "(.*?)"(?:, đang xem ảnh \d+)?: (.*?)(?=\n+Sửa bài b|\n\(Máy|\Z)', m.get("text") or "", re.S):
                s = s.strip()
                if not s or (f.stem, i, s) in co or re.search(r"rất ok|bỏ bài này|luôn chứ", s):
                    continue
                co.add((f.stem, i, s)); b = B.get(i) or {}
                E.append({"t": m.get("t") or 0, "c": f.stem, "id": i, "ten": ten, "trang": b.get("trang", ""), "loai": b.get("loai", ""), "cc": cc(b) if b else "", "s": s, "nhom": nhom(s), "tu": [], "_b": b})
    for e in sorted(E, key=lambda e: e["t"]):
        b = e.pop("_b")
        if e["nhom"] == "doc":
            e["tu"] = tu_trong(e["s"], loi(b) if b else [])
            for x in e["tu"]:
                them_tu(x, t=e["t"])
        _them_so(e)
    viet_hoc()
    return len(E)


# ---------- lời của bài, từng chữ có giây ----------
def _tai(b: dict) -> list | None:
    """máy nghe file MP4 ra gì: [[chữ, giây đầu, giây cuối]], None = chưa nghe"""
    if b.get("loai") != "video":
        return None
    return _theo(NGHE / f"{K._ma(b)}.json", lambda f: json.loads(f.read_text()) if f else None)


def loi(b: dict) -> list:
    return _tai(b) or []


def _tim(chu: dict, W: list) -> list[tuple[float, float]]:
    if chu.get("re"):
        return [(w[1], w[2]) for w in W if re.fullmatch(chu["re"], gon(w[0]))]
    g, ra, i = gon(chu["chu"]), [], 0
    while i < len(W):
        n = next((n for n in (1, 2, 3, 4) if i + n <= len(W) and gon("".join(str(w[0]) for w in W[i:i + n])) == g), 0)
        if n:
            ra.append((W[i][1], W[i + n - 1][2]))
        i += n or 1
    return ra


def _sach() -> dict:
    """từ khó → số bài đã duyệt có từ đó kể từ lần chê cuối"""
    n = {t["chu"]: 0 for t in tu()}; T = {t["chu"]: t["t"] for t in tu()}
    for _, b in K._het():
        for x in b.get("tu0") or []:
            if x in n and (b.get("duyet_t") or 0) > T[x]:
                n[x] += 1
    return n


def kho(b: dict, sach: dict | None = None) -> list[dict]:
    """từ khó có trong bài: [{chu, s: [giây], sai: máy nghe ra gì (nếu lệch)}]"""
    W = loi(b)
    sach, ra = sach if sach is not None else _sach(), []
    for x in tu():
        if (P := _tim(x, W)) and sach.get(x["chu"], 0) < SACH_TU:
            ra.append({"chu": x["chu"], "s": [round(max(0, a - .8), 1) for a, _ in P[:4]], "sai": ""})
    return ra


# ---------- concept + rủi ro ----------
def cc(b: dict) -> str:
    """concept của bài, đoán từ nơi đặt file"""
    s, m = str(b.get("src") or ""), Path((b.get("media") or ["-"])[0]); t = K.TRANG.get(b.get("trang"), ("Chưa chọn trang",))[0]
    if s.startswith("clip:"):
        return "Karaoke" if "lyric" in s else "Reel dựng"
    if b.get("loai") == "video":
        return m.parent.name if s.startswith("file:") else "Reel cắt từ video anh quay"
    return ("Album" if len(b.get("media") or []) > 1 else "Ảnh") + " · " + t


def _lich_su() -> dict:
    """concept → {duyet, dau (qua ngay lần đầu), sach (số bài sạch liền), xem7 (lượt xem sau 7 ngày)}"""
    def f():
        E = {}
        for e in so():
            E.setdefault((e["c"], e["id"]), []).append(e["t"])
        C, moc, xem = {}, {}, _xem()
        for e in so():
            if e.get("cc"):
                moc[e["cc"]] = max(moc.get(e["cc"], 0), e["t"])
        for c, b in K._het():
            if not b.get("duyet_t"):
                continue
            o = C.setdefault(cc(b), {"duyet": 0, "dau": 0, "sach": 0, "v": []}); L = E.get((c, b["id"]))
            o["duyet"] += 1; o["dau"] += not L; o["sach"] += not L and b["duyet_t"] > moc.get(cc(b), 0)
            i = str((b.get("hen") or {}).get("id") or "").split("_")[-1]
            if i in xem and time.time() - xem[i][0] > 7 * 86400:
                o["v"].append(xem[i][1])
        for k in moc:
            C.setdefault(k, {"duyet": 0, "dau": 0, "sach": 0, "v": []})
        return C
    return K._nho("soduyet", f)


def _xem() -> dict:
    """mã bài Facebook → (giờ đăng, lượt xem) từ số đã quét ở trang Kênh của tôi"""
    ra = {}
    for f in (K.DATA / "mine").glob("*.json"):
        def d(f):
            C = json.loads(f.read_text()).get("channels") or {}
            return {m[0]: (v.get("ts") or 0, v["views"]) for k, h in (C.items() if isinstance(C, dict) else []) if str(k).startswith("fbp_") for v in h.get("videos") or [] if v.get("views") is not None
                    for m in [re.findall(r"\d{10,}", str(v.get("url") or v.get("id") or ""))[-1:]] if m}
        ra |= _theo(f, d)
    return ra


def rui(c: str, b: dict, sach: dict | None = None) -> dict:
    """bài này anh cần xem kỹ tới đâu, vì sao"""
    k, h = cc(b), _lich_su().get(cc(b)) or {"sach": 0}
    ly, T = [], kho(b, sach)
    if b.get("gopy0"):
        ly.append("Vừa sửa theo góp ý")
    if h["sach"] < CHIN:
        ly.append(f"Concept mới {h['sach']}/{CHIN} bài sạch")
    if re.search(r"\d[\d.,]*\s*(?:k|nghìn|ngàn|đồng|đ|đô|usd|triệu|tr|tỷ|%)(?!\w)|\$\s*\d", b.get("cap") or "", re.I) or (len(W := " ".join(str(w[0]) for w in loi(b))) and re.search(r"\d[\d.,]*\s*(?:nghìn|đồng|đô|triệu|tỷ)(?!\w)", W, re.I)):
        ly.append("Có số tiền, tỷ lệ")
    if T:
        ly.append("Có từ khó đọc")
    if not ly and int(hashlib.md5(f"{c}/{b['id']}".encode()).hexdigest(), 16) % BOC == 0:
        ly.append("Bốc thăm 1 trong 5")
    return {"muc": "ky" if ly else "luot", "ly": ly, "tu": T, "cc": k}


def _nhac(i: str, s: str) -> bool:
    return bool(re.search(rf"Sửa bài {i}(?!\d)", s or ""))


def dang(c: str, b: dict) -> dict:
    """bài đang sửa thật ra đang ở đâu"""
    import chat
    J = K._nho(("chat", c), lambda: chat.get(c) or {}); i, t = b["id"], b.get("gopy_t") or 0
    Q = [k for k, q in enumerate(J.get("queue") or []) if _nhac(i, q.get("text"))]
    if Q:
        return {"k": "cho", "s": f"Chờ tới lượt, trước nó {Q[0]} việc" if Q[0] else "Kế tiếp, chờ Claude xong việc đang làm"}
    U = [m for m in J.get("msgs") or [] if m.get("role") == "user"]
    if U and _nhac(i, U[-1].get("text")) and J.get("busy"):
        return {"k": "dang", "s": f"Claude đang sửa, {max(1, int((time.time() - (U[-1].get('t') or time.time())) / 60))} phút rồi"}
    if re.search(r"anh (?:sẽ )?(?:record|thu)|cần (?:record|thu) lại", b.get("gopy", ""), re.I):
        t = t or max((e["t"] for e in so() if e["c"] == c and e["id"] == i), default=0)
        if any(f.stat().st_mtime > t for f in (K.DATA / "chat" / "vo" / c).glob("*.wav")):   # anh đã thu sau lúc góp ý
            return {"k": "dang", "s": "Anh đã thu, Claude đang ghép"} if J.get("busy") else {"k": "ket", "s": "Anh đã thu mà Claude chưa ghép vào video"}
        return {"k": "anh", "s": "Chờ anh thu tiếng"}
    if time.time() - t < 25:
        return {"k": "cho", "s": "Đang gửi cho Claude"}
    if J.get("busy"):
        return {"k": "ket", "s": "Claude đang làm việc khác, bài này chưa có trong hàng chờ" if not any(_nhac(i, m.get("text")) for m in U) else "Claude đã trả lời mà chưa đưa bản mới, giờ đang làm việc khác"}
    return {"k": "ket", "s": "Claude đã dừng mà chưa đưa bản mới" if any(_nhac(i, m.get("text")) for m in U) else "Góp ý chưa tới được Claude"}


def lan(c: str, i: str, s: str) -> str:
    """bài khác dính cùng từ vừa bị chê: câu nhắc thêm cho Claude. Chỉ xét từ đọc sai, vì lỗi câu chữ máy không khớp chắc được"""
    e = next((e for e in reversed(so()) if e["c"] == c and e["id"] == i and e["s"] == s), None)
    T = [t for t in tu() if e and t["chu"] in e["tu"]]
    if not T:
        return ""
    A, H = [], []
    for c2, b in K._het():
        if (c2, b["id"]) == (c, i) or b.get("loai") != "video" or not any(_tim(t, loi(b)) for t in T):
            continue
        st = K._st(b)
        (A if c2 == c and st in ("cho", "sua") else H).append(f"{b['id']} \"{b['t'][:40]}\"" + ("" if c2 == c else f" (phiên {c2})") + {"ok": " đã hẹn", "duyet": " đã duyệt"}.get(st, ""))
    ra = []
    if A:
        ra.append("Cùng phiên này còn " + ", ".join(A[:12]) + ": soát, sai cùng kiểu thì sửa luôn.")
    if H:
        ra.append("Ngoài ra có " + ", ".join(H[:8]) + (f" và {len(H) - 8} bài nữa" if len(H) > 8 else "") + ": KHÔNG tự sửa, chỉ nghe thử rồi báo anh bài nào sai.")
    return f"\n(Máy thấy từ {', '.join(t['chu'] for t in T)} cũng có ở bài khác. " + " ".join(ra) + ")" if ra else ""


def bang() -> dict:
    """số để biết đã nên tăng số bài chưa (7 ngày gần nhất)"""
    t0 = time.time() - 7 * 86400; E = [e for e in so() if e["t"] > t0]; bo = sum(e["nhom"] == "xam" for e in E); co = {(e["c"], e["id"]) for e in so()}
    D = [(c, b) for c, b in K._het() if (b.get("duyet_t") or 0) > t0]
    # lặp = chê đọc sai 1 từ đã từng bị chê ở bài khác trước đó
    lap, thay = 0, {}
    for e in sorted(so(), key=lambda e: e["t"]):
        if e["t"] > t0 and any(thay.get(x, e["id"] + e["c"]) != e["id"] + e["c"] for x in e["tu"]):
            lap += 1
        for x in e["tu"]:
            thay.setdefault(x, e["id"] + e["c"])
    s = _sach(); X = [b["xem"] for _, b in D if b.get("xem") is not None]
    return {"duyet": len(D), "dau": sum((c, b["id"]) not in co for c, b in D), "gopy": len(E) - bo, "bo": bo, "lap": lap, "nhom": {NHOM[k]: n for k in NHOM if (n := sum(e["nhom"] == k for e in E))}, "xem": round(statistics.median(X)) if X else None,
            "cc": sorted(({"t": k, "duyet": v["duyet"], "dau": v["dau"], "sach": min(v["sach"], CHIN), "v": round(statistics.median(v["v"])) if v["v"] else None, "nv": len(v["v"])} for k, v in _lich_su().items() if v["duyet"] > 1), key=lambda x: (x["sach"] >= CHIN, -x["duyet"])),
            "tu": [{"chu": t["chu"], "lan": t["lan"], "sach": min(s.get(t["chu"], 0), SACH_TU), "doc": _dang_doc().get(gon(t["chu"]), "")} for t in sorted(tu(), key=lambda t: (s.get(t["chu"], 0) >= SACH_TU, -t["lan"]))], "chin": CHIN, "sachtu": SACH_TU}


# ---------- máy nghe ----------
def _thieu_nghe() -> list[dict]:
    return [b for _, b in K._het() if b.get("loai") == "video" and K._st(b) in ("cho", "sua") and b.get("media") and Path(b["media"][0]).exists() and not (NGHE / f"{K._ma(b)}.json").exists()]


def nghe1(b: dict) -> None:
    f = NGHE / f"{K._ma(b)}.json"
    if f.exists() or not WH.exists():
        return
    NGHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        w = Path(d) / "a.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", b["media"][0], "-vn", "-ac", "1", "-ar", "16000", str(w)], check=True)
        subprocess.run([str(WH), str(w), "--model", "mlx-community/whisper-large-v3-turbo", "--language", "vi", "--word-timestamps", "True", "--output-format", "json", "--output-dir", d], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=900)
        J = json.loads(w.with_suffix(".json").read_text())
    t = f.with_suffix(".tmp"); t.write_text(json.dumps([[x["word"].strip(), round(x["start"], 2), round(x["end"], 2)] for s in J["segments"] for x in s.get("words", [])], ensure_ascii=False)); t.replace(f)


def nghe() -> None:
    """1 tiến trình 1 lúc, từng bài một"""
    with open(K.DIR / ".nghe.lock", "w") as l:
        try:
            fcntl.flock(l, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return
        hong = set()
        while L := [b for b in _thieu_nghe() if b["media"][0] not in hong]:
            try:
                nghe1(L[0]); print("đã nghe", L[0]["id"], L[0]["t"], flush=True)
            except Exception as e:
                hong.add(L[0]["media"][0]); print("lỗi nghe", L[0]["id"], str(e)[:200], flush=True)


_goi = [0.0]


def goi_nghe() -> None:
    """trang duyệt gọi: còn video chưa nghe thì mở tiến trình riêng (tối đa 1 lần / 5 phút, ưu tiên thấp để không giành máy với render)"""
    if time.time() - _goi[0] > 300 and shutil.which("nice") and _thieu_nghe():
        _goi[0] = time.time()
        with open(K.DIR / "nghe.log", "a") as f:
            subprocess.Popen(["nice", "-n", "15", sys.executable, str(ROOT / "tools/soduyet.py"), "nghe"], cwd=ROOT, stdout=f, stderr=f, start_new_session=True)


def gan(c: str, b: dict, st: str, sach: dict) -> dict:
    """phần thêm vào mỗi bài trên trang duyệt; lỗi ở đây không được làm hỏng trang"""
    try:
        return {"rr": rui(c, b, sach), **({"dg": dang(c, b)} if st == "sua" else {})}
    except Exception as e:
        return {"rr": {"muc": "ky", "ly": ["Máy chưa soát được: " + str(e)[:80]], "tu": [], "cc": ""}}


if __name__ == "__main__":
    a = sys.argv[1:] or ["bang"]
    if a[0] == "nghe":
        nghe()
    elif a[0] == "nap":
        print("đã gom", nap_cu(), "góp ý cũ")
    elif a[0] == "tu":
        if a[1:2] == ["them"]:
            them_tu(a[2], a[a.index("--ghi") + 1] if "--ghi" in a else ""); viet_hoc()
        elif a[1:2] == ["bo"]:
            with K._lock("tu"):
                _ghi_tu([t for t in tu() if gon(t["chu"]) != gon(a[2])])
            viet_hoc()
        s = _sach()
        for t in tu():
            print(f"{t['chu']}: bị chê {t['lan']} lần, sạch {s[t['chu']]}/{SACH_TU} bài" + (f", đọc theo {_dang_doc()[gon(t['chu'])]}" if gon(t["chu"]) in _dang_doc() else ""))
    elif a[0] == "soat":
        for b in K._load(a[1])["bai"]:
            if b["loai"] == "video" and (b["id"] in a[2:] or (not a[2:] and K._st(b) in ("cho", "sua"))):
                nghe1(b); T = kho(b)
                print(f"{b['id']} {b['t']}: " + ("; ".join(f"{'✗' if x['sai'] else '?'} «{x['chu']}» giây {', '.join(map(str, x['s']))}" + (f" máy nghe ra «{x['sai']}»" if x["sai"] else "") for x in T) or "✓ không có từ khó"))
        print("✗ = nghe lệch, phải sửa. ? = máy nghe ra đúng chữ, nhưng từ này từng bị anh chê: ghi giây đó khi báo anh.")
    elif a[0] == "bang":
        print(json.dumps(bang(), ensure_ascii=False, indent=1))
    else:
        print(__doc__)

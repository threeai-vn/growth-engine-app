"""XƯỞNG SẢN XUẤT trong trang Chat (17/12/2026): mỗi phiên chat có 1 khay bài (ảnh / video), xem nhiều bài cùng lúc, duyệt, góp ý, rồi hẹn giờ lên Facebook.
Claude trong phiên gọi bằng lệnh; anh xem + duyệt ở tab "Bài đăng" bên phải (web/src/pages/chat/Kit.jsx). Khay: data/chat/kit/<phiên>.json

    K=".venv/bin/python tools/chatkit.py"
    $K ds <phiên>                                    khay đang có gì, bài nào đã duyệt, góp ý gì
    $K ve <phiên> <bai.json> [pid]                   vẽ bài ảnh theo tools/veanh.py (máy soát luật), xong tự vào khay
    $K them <phiên> <nguồn>... [--t ..] [--cap ..]   thêm vào khay. nguồn = file ảnh/video (nhiều ảnh = 1 album) hoặc tệp bất kỳ để anh xem: PDF, Word, Excel, slide, HTML, md, âm thanh… (mỗi tệp 1 mục, không lên lịch đăng) | anh:<dự án>/<mã bài ảnh> | clip:<mã clone>
                                                     HAI LOẠI MỤC (24/12): BÀI ĐỂ ĐĂNG (anh duyệt, vào hàng chờ) và XEM THỬ (mẫu, ảnh chụp kiểm tra, tài liệu: chỉ xem, không duyệt, không đếm, không đăng).
                                                     --xem / --dang chọn loại, --nhom "Bàn live" gom mục xem thử. Không ghi thì: tài liệu, ảnh trần (không caption, không trang) = xem thử; còn lại = để đăng.
    $K sua <phiên> <bài> [--xem | --dang] [--nhom ..] đổi loại qua lại
    $K sua <phiên> <bài> [--t] [--cap] [--trang] [--gio "2026-12-20 17:00"] [--luuy] [--cua "2026-12-28 2027-01-03"] [--chuoi dem-nguoc-tet]
                                                     --cua: bài chỉ được lên trong khoảng ngày đó (hàng chờ + hẹn tay + tự đăng đều chặn)
    $K bo <phiên> <bài>                              bỏ khỏi khay (không xoá file)
    $K lich [trang]                                  trang nào trống ngày nào, bài nào đang hẹn
    $K nhip [trang --ngay 1 --so 3 --luc "08:00" --cach 1 --tu 2026-12-18]   xem / đổi nhịp đăng của trang (không bật tự đăng được từ đây)
    $K hen <phiên> <bài>... --loi "câu anh vừa nhắn"  HẸN GIỜ THẬT. Thêm --thu để chạy thử, không gửi gì

Hai chặng (17/12, anh chốt): CHƯA DUYỆT chỉ xem ảnh / video; ĐÃ DUYỆT mới có trang, giờ, caption và nằm trong HÀNG CHỜ của trang.
Mỗi trang 1 nhịp (_nhip.json): cứ N ngày đăng M bài, các khung giờ. Bài đã duyệt không ghim giờ thì tự nhận khung trống kế tiếp, tránh giờ trang đã có bài.
Anh bật "Tự động đăng" của trang trên giao diện thì chay() gửi lịch lên Facebook trước giờ đăng tối đa 48 tiếng. Tắt thì không gửi gì.

Luật của hen(): phải trích đúng câu anh đã nhắn trong phiên (máy đối chiếu), giờ cách hiện tại 12 phút đến 29 ngày, bài đang có góp ý chưa sửa thì không hẹn,
trang đã có bài cùng câu mở đầu thì không hẹn lần hai. Gửi xong đọc lại từ Facebook để chắc đúng giờ + đủ ảnh.

Bình luận dưới bài: mỗi trang 1 công tắc (_nhip.json → bl, mặc định tắt), mỗi bài bật / tắt riêng (bai.bl).
Bài đã hẹn qua khay (có hen.id) lên Facebook được 3 phút thì máy bình luận bằng tên Trang, câu mẫu do người dùng đặt cho từng trang.
Đặt câu mẫu: `nhip <trang> --blchu ".."`; sửa 1 bài: `sua <phiên> <bài> --blchu ".."` ("" = trả về tự động). Mẫu mặc định và ảnh kèm lấy ở project.json → first_comment.
Kết quả ghi bai.blk {st: xong | loi, id, err, n}. Lỗi thì 10 phút sau thử lại, tối đa 4 lần.
    $K binhluan [<phiên> <bài>]                      chạy 1 lượt bình luận (có phiên + bài: bình luận ngay bài đó nếu nó đã lên)
"""
from __future__ import annotations

import contextlib
import fcntl
import functools
import hashlib
import json
import re
import subprocess
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "tools"), str(ROOT)]
import project as PRJ  # noqa: E402
from trang import TRANG  # noqa: E402  mã trang trong khay = mã dự án
DATA = ROOT / "data"
DIR = DATA / "chat" / "kit"
TEP = DATA / "chat" / "tep"   # 24/12/2026: tệp làm ở chỗ tạm (/tmp…) được chép về đây, mỗi phiên 1 thư mục: <phiên>/<bN>/<tên gốc> + MUC-LUC.md
VN = timezone(timedelta(hours=7))
ANH, VIDEO = {".png", ".jpg", ".jpeg", ".webp"}, {".mp4", ".mov"}


def _file(cid: str) -> Path:
    return DIR / f"{re.sub(r'[^A-Za-z0-9-]', '', cid)}.json"


_NHO = threading.local()   # sổ nhớ trong 1 lượt ĐỌC (state, tat_ca). 21/12/2026: xếp giờ 5 trang đọc lại 50 khay cả nghìn lần, anh bấm Duyệt chờ 12–35 giây


def _nhanh(f):
    """bọc hàm chỉ đọc: trong lượt đó mỗi khay, mỗi file chỉ đọc 1 lần. KHÔNG bọc hàm có sửa khay (_edit)"""
    @functools.wraps(f)
    def g(*a, **k):
        if getattr(_NHO, "d", None) is not None:
            return f(*a, **k)
        _NHO.d = {}
        try:
            return f(*a, **k)
        finally:
            _NHO.d = None
    return g


def _nho(k, f):
    d = getattr(_NHO, "d", None)
    if d is None:
        return f()
    if k not in d:
        d[k] = f()
    return d[k]


def _load(cid: str) -> dict:
    return _nho(("khay", cid), lambda: _doc_khay(cid))


def _doc_khay(cid: str) -> dict:
    try:
        return json.loads(_file(cid).read_text())
    except Exception:
        return {"n": 0, "bai": []}


@contextlib.contextmanager
def _lock(name: str):
    DIR.mkdir(parents=True, exist_ok=True)
    with open(DIR / f".{name}.lock", "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


@contextlib.contextmanager
def _edit(cid: str):
    """đọc → sửa → ghi 1 lần, khoá chung giữa máy chủ và lệnh của Claude"""
    with _lock(_file(cid).stem):
        J = _load(cid)
        yield J
        f = _file(cid); t = f.with_suffix(".tmp"); t.write_text(json.dumps(J, ensure_ascii=False, indent=1)); t.replace(f)
        with contextlib.suppress(Exception):
            _muc_luc(f.stem, J)


def _get(J: dict, i: str) -> dict:
    b = next((x for x in J["bai"] if x["id"] == i), None)
    if not b:
        raise ValueError(f"Khay không có bài {i}")
    return b


def _ma(b: dict) -> str:
    """mã ảnh / video đang có: đổi file là phải duyệt lại. Caption theo dõi riêng (capok), trang và giờ chỉnh sau khi duyệt"""
    return _nho(("ma", *b["media"]), lambda: _tinh_ma(b))


def _tinh_ma(b: dict) -> str:
    fs = "|".join(f"{m}:{Path(m).stat().st_size}:{int(Path(m).stat().st_mtime)}" if Path(m).exists() else m + ":mat" for m in b["media"])
    return hashlib.md5(fs.encode()).hexdigest()[:12]


def la_xem(b: dict) -> bool:
    """mục chỉ để xem: tài liệu, ảnh mẫu, ảnh chụp kiểm tra. Không duyệt, không đếm, không vào hàng chờ đăng"""
    return b.get("loai") == "tep" or bool(b.get("kt"))


def _nhom(b: dict) -> str:
    return b.get("nhom") or ("Tài liệu" if b.get("loai") == "tep" else b["t"].split(" · ")[0] if " · " in b["t"] else "Khác")


def _st(b: dict) -> str:
    h = (b.get("hen") or {}).get("st")
    return h if h in ("ok", "dang") else ("sua" if b.get("gopy") else "xem") if la_xem(b) else "sua" if b.get("gopy") else "duyet" if b.get("duyet") == _ma(b) else "cho"


def _mc(b: dict) -> str:
    return hashlib.md5(b.get("cap", "").encode()).hexdigest()[:12]


def _giu(cid: str, i: str, b: dict) -> None:
    """tệp nằm ở chỗ tạm của máy thì chép về TEP: /tmp bị xoá khi khởi động lại, 24/12 khay mất 14 ảnh mẫu vì vậy. src vẫn là đường dẫn gốc để đưa lại bản mới đúng mục cũ"""
    ra = []
    for m in b.get("media") or []:
        f = Path(m); p = str(f.resolve())
        if f.suffix.lower() in (".html", ".htm") or not f.is_file() or not p.startswith(("/private/tmp/", "/private/var/folders/", str(DATA / "tmp") + "/")):
            ra.append(m); continue   # HTML còn kéo theo ảnh, css cạnh nó: để nguyên chỗ
        d = TEP / _file(cid).stem / i / f.name
        if str(d) in ra:   # album có 2 ảnh cùng tên ở 2 thư mục
            d = d.with_name(f"{len(ra) + 1}-{f.name}")
        d.parent.mkdir(parents=True, exist_ok=True)
        if subprocess.run(["cp", "-cp", p, str(d)], capture_output=True).returncode:   # -c: bản sao APFS, không tốn thêm ổ
            subprocess.run(["cp", "-p", p, str(d)], check=True)
        ra.append(str(d))
    b["media"] = ra


def _muc_luc(cid: str, J: dict) -> None:
    """chỉ mục 1 phiên, máy tự viết lại mỗi lần khay đổi"""
    ten = {"ok": "đã hẹn / đã đăng", "dang": "đang gửi", "sua": "đang sửa theo góp ý", "duyet": "đã duyệt", "cho": "chưa duyệt"}
    ro = lambda m: str(Path(m)).replace(str(ROOT) + "/", "") + ("" if Path(m).is_file() else " (mất tệp)")
    dong = lambda b, s: f"- {b['id']} · {b['t']}{s}\n" + "".join(f"  - {ro(m)}\n" for m in b["media"])
    s = f"# Khay phiên {cid}\n\nMáy tự viết (tools/chatkit.py), đừng sửa tay.\n\n## Bài để đăng (cần duyệt)\n\n"
    s += "".join(dong(b, f" · {ten.get(_st(b), _st(b))}" + (f" · {TRANG[b['trang']][0]}" if b.get("trang") in TRANG else "")) for b in J["bai"] if not la_xem(b)) or "Không có.\n"
    s += "\n## Xem thử (không cần duyệt)\n"
    G: dict = {}
    for b in J["bai"]:
        if la_xem(b):
            G.setdefault(_nhom(b), []).append(b)
    s += "".join(f"\n### {g}\n\n" + "".join(dong(b, " · đang sửa theo góp ý" if b.get("gopy") else "") for b in L) for g, L in G.items()) or "\nKhông có.\n"
    d = TEP / cid; d.mkdir(parents=True, exist_ok=True); (d / "MUC-LUC.md").write_text(s)


def _duyet(b: dict) -> None:
    b["gopy"], b["gopy0"], b["duyet"], b["capok"], b["duyet_t"] = "", "", _ma(b), _mc(b), int(time.time())


def _thieu(b: dict) -> str:
    """vì sao bài đã duyệt chưa vào hàng tự đăng được"""
    h = b.get("hen") or {}
    if la_xem(b):
        return "Mục xem thử, không lên lịch đăng"
    if b.get("trang") not in TRANG:
        return "Chưa chọn trang"
    if h.get("st") == "loi":
        return "Lỗi lần gửi trước"
    if not b["cap"]:
        return "Chưa có caption"
    if b.get("capok") != _mc(b):
        return "Caption vừa được sửa, anh xem lại"
    if (t := _trung(b)):
        return t
    return _ngoai_cua(b)


def _cua(b: dict) -> tuple[int, int] | None:
    """bài trong chuỗi theo ngày (vd Đếm ngược Tết) chỉ được lên trong cửa [tu, den] (giờ VN). 18/12 anh dặn: không đăng sai ngày"""
    c = b.get("cua")
    return (int(c[0]), int(c[1])) if c else None


def _trong_cua(b: dict, at: int) -> bool:
    c = _cua(b)
    return not c or c[0] <= at <= c[1]


def _ngoai_cua(b: dict, at: int | None = None) -> str:
    c = _cua(b)
    if not c:
        return ""
    ten = f"{datetime.fromtimestamp(c[0], VN):%d/%m}–{datetime.fromtimestamp(c[1], VN):%d/%m}"
    if time.time() + SOM > c[1]:
        return f"Đã qua tuần phải lên ({ten}), không đăng nữa"
    at = b.get("at", 0) if at is None else at
    if at and not c[0] <= at <= c[1]:
        return f"Giờ ghim {datetime.fromtimestamp(at, VN):%H:%M %d/%m} nằm ngoài tuần phải lên ({ten})"
    return ""


# ---------------------------------------------------------------- nhịp đăng + hàng chờ của từng trang (chung mọi phiên)
NHIP = DIR / "_nhip.json"
# Câu mẫu của trang: mỗi đoạn (cách nhau 1 dòng trống) là 1 câu, máy xoay vòng theo bài. {bai} {tu} {pinyin} {nghia} {so} lấy từ caption bài dạy ngôn ngữ, câu nào thiếu dữ liệu thì không dùng.
BL_BIEN = ("bai", "tu", "pinyin", "nghia", "so")
BL_CHO, BL_LAI, BL_THU = 3 * 60, 10 * 60, 4   # lên được 3 phút mới bình luận · lỗi thì 10 phút sau thử lại · tối đa 4 lần
SOM, NGHI, TRUOC = 13 * 60, 10 * 60, 48 * 3600   # Facebook đòi hẹn trước ≥ 10 phút · vừa duyệt / sửa thì chờ 10 phút · gửi lịch sớm nhất 48 tiếng


def _bl_dau(k: str) -> dict:
    """bình luận đầu khai ở project.json → first_comment {text, image}"""
    import fbcomment
    return fbcomment.cfg(k)


def _bl_mau(k: str, n: dict) -> str:
    return n.get("blchu") or _bl_dau(k)["text"]


def _nhips() -> dict:
    try:
        J = json.loads(NHIP.read_text())
    except Exception:
        J = {}
    return {k: {"on": False, "bl": False, "ngay": 1, "bai": 1, "gio": "17:00", "cach": 1, "tu": f"{datetime.now(VN):%Y-%m-%d}", **J.get(k, {})} for k in TRANG}


def _phut(s: str) -> list[int]:
    """"8, 12h, 17h30, 20:15" → phút trong ngày"""
    L = []
    for x in re.split(r"[,;\s]+", str(s).strip().lower()):
        if not x:
            continue
        m = re.fullmatch(r"(\d{1,2})(?:[:hg.](\d{2})?)?", x)
        if not m or int(m[1]) > 23 or int(m[2] or 0) > 59:
            raise ValueError(f"Không hiểu giờ \"{x}\". Gõ như 08:00, nhiều giờ thì cách nhau dấu phẩy")
        L.append(int(m[1]) * 60 + int(m[2] or 0))
    if not L:
        raise ValueError("Cần ít nhất 1 giờ đăng, ví dụ 08:00")
    return sorted(set(L))


def _khung(n: dict) -> list[int]:
    """các giờ đăng trong 1 ngày: giờ anh ghi, thiếu thì cộng tiếp khoảng cách, không qua nửa đêm"""
    L = _phut(n["gio"])[:n["bai"]]
    while len(L) < n["bai"] and (x := L[-1] + round(n["cach"] * 60)) < 1440:
        L.append(x)
    return L


def luu_nhip(k: str, d: dict) -> None:
    if k not in TRANG:
        raise ValueError("Không có trang này")

    def so(x, a, b, ten, ep=int):
        try:
            v = float(str(x).replace(",", "."))
        except ValueError:
            raise ValueError(f"{ten} phải là số") from None
        if not a <= v <= b or (ep is int and v != int(v)):
            raise ValueError(f"{ten} từ {a} đến {b}")
        return ep(v)
    with _lock("nhip"):
        n = _nhips()[k]
        if "ngay" in d:
            n["ngay"] = so(d["ngay"], 1, 30, "Số ngày")
        if "bai" in d:
            n["bai"] = so(d["bai"], 1, 15, "Số bài mỗi lần")
        if "cach" in d:
            n["cach"] = so(d["cach"], 0.25, 23, "Khoảng cách (tiếng)", float)
        if "gio" in d:
            L = _phut(d["gio"])
            n["gio"] = ", ".join(f"{x // 60:02d}:{x % 60:02d}" for x in L)
            if len(L) > n["bai"]:   # ghi 3 giờ là muốn 3 bài
                n["bai"] = min(len(L), 15)
        if "tu" in d:
            n["tu"] = datetime.strptime(str(d["tu"]), "%Y-%m-%d").strftime("%Y-%m-%d")
        if "bl" in d:
            n["bl"] = bool(d["bl"])
        for p in ("yt", "tt"):   # 21/12: chiến lược nền tảng của trang (tools/nentang.py). Tắt thì lịch chưa lên của nền tảng đó được gỡ
            if p + "_on" in d:
                n[p + "_on"] = bool(d[p + "_on"])
        if "blchu" in d:
            x = _bl_hop(d["blchu"])
            if x and x != _bl_dau(k)["text"]:
                n["blchu"] = x
            else:
                n.pop("blchu", None)   # để trống = về câu mẫu gốc của trang
        if "on" in d:
            n["on"] = bool(d["on"])
            n.pop("loi", None); n.pop("nghi", None)
            n["bat_t"] = int(time.time())
        J = json.loads(NHIP.read_text()) if NHIP.exists() else {}
        J[k] = n
        t = NHIP.with_suffix(".tmp"); t.write_text(json.dumps(J, ensure_ascii=False, indent=1)); t.replace(NHIP)


def _het() -> list[tuple[str, dict]]:
    return _nho("het", lambda: [(f.stem, b) for f in sorted(DIR.glob("*.json")) if f.name[0] not in "._" for b in _load(f.stem)["bai"]])


def _tren_so() -> dict:
    """bài trên trang theo lần đọc lịch gần nhất (data/noidung.json)"""
    return _nho("so", _doc_so)


def _doc_so() -> dict:
    try:
        return {k: v.get("ds") or [] for k, v in json.loads((DATA / "noidung.json").read_text())["bai"].items()}
    except (OSError, ValueError, KeyError):
        return {}


def _cau1(b: dict) -> str:
    return re.sub(r"\s*#\S+", "", b["cap"].split("\n")[0])[:120].strip()


def _co_san(b: dict, so: dict) -> dict | None:
    """bài này đã nằm trên trang rồi. Bài hẹn qua khay: khớp đúng mã bài Facebook.
    Bài chưa hẹn qua khay (vd hẹn tay trong Meta Business Suite): khớp câu đầu caption, trừ bài Facebook đã là của bài khác trong khay
    (18/12: b29 cùng câu mở với b3 bị nhận nhầm là đã hẹn)"""
    L, h = so.get(b.get("trang"), []), (b.get("hen") or {}).get("id")
    if h:
        return next((x for x in L if x["id"] == h), None)
    t, cua = _cau1(b), {(x.get("hen") or {}).get("id") for _, x in _het()}
    return next((x for x in L if t and x["t"].strip() == t and x["id"] not in cua), None)


def _trung(b: dict) -> str:
    """bài khác trong khay, cùng trang, đã hẹn / đã lên, cùng câu mở"""
    t = _cau1(b)
    x = next((x for _, x in _het() if x is not b and x.get("id") != b.get("id") and x.get("trang") == b.get("trang") and _st(x) in ("ok", "dang") and _cau1(x) == t), None) if t else None
    return f"Trùng câu mở với bài {x['id']} đã hẹn, sửa câu mở hoặc bỏ bài" if x else ""


MEME_NGAY = 2   # meme mỗi ngày tối đa 2, đăng xen kẽ
MEME_CACH = 4 * 3600 - 300   # 18/12 anh: 2 meme cách nhau ít nhất 4 tiếng


def la_meme(b: dict) -> bool:
    """bài meme: gắn b["meme"] = True, hoặc tên bài mở bằng "Meme" """
    return bool(b.get("meme")) or str(b.get("t") or "").strip().lower().startswith("meme")


def _day_du(ban: list, t: float, tran: int) -> bool:
    """29/12 anh: 3 bài/ngày là TRẦN. Trang có "tran" trong _nhip.json thì ngày đã đủ bài (đã hẹn, ghim giờ) không nhận thêm"""
    return bool(tran) and len({int(x) // 60 for x in ban if x and _ngay(x) == _ngay(t)}) >= tran


def _dang(b: dict) -> str:
    """dạng bài để xoay: lấy ở giữa tên "Kênh · Câu hỏi · …"; nhiều ảnh là album, kèm số ảnh"""
    if b.get("loai") == "video": return "video"
    if len(b.get("media") or []) > 1: return f"album{len(b['media'])}"
    p = [x.strip() for x in str(b.get("t") or "").split("·")]
    return p[1].lower() if len(p) > 2 else ""


def _ngay(ts: float) -> str:
    return f"{datetime.fromtimestamp(ts, VN):%Y-%m-%d}"


def _xep(k: str, them_ban: list[int] = (), het: list | None = None) -> dict[tuple[str, str], int]:
    """giờ đăng của từng bài trong hàng chờ 1 trang: bài ghim giữ giờ của nó, còn lại lần lượt vào khung trống"""
    now, n = time.time(), _nhips()[k]
    L = [(c, b) for c, b in (_het() if het is None else het) if b.get("trang") == k]
    so = _tren_so()
    L = [(c, b) for c, b in L if _st(b) != "duyet" or not _co_san(b, so)]
    ban = [x["ts"] for x in so.get(k, [])] + list(them_ban) + [b.get("at", 0) for _, b in L if _st(b) == "duyet" and _thieu(b)] + [b["at"] for _, b in L if _st(b) in ("ok", "dang")]
    cho = sorted(((c, b) for c, b in L if _st(b) == "duyet" and not _thieu(b)), key=lambda x: (x[1].get("duyet_t", 0), x[0], int(x[1]["id"][1:])))
    out = {}
    mem, mt = {}, []   # 18/12 anh: meme tối đa MEME_NGAY bài/ngày mỗi trang, cách nhau MEME_CACH
    for c, b in L:
        if _st(b) in ("ok", "dang") and la_meme(b):
            mem[_ngay(b["at"])] = mem.get(_ngay(b["at"]), 0) + 1; mt.append(b["at"])
    for c, b in cho:
        if b.get("at", 0) >= now + SOM:
            out[c, b["id"]] = b["at"]; ban.append(b["at"])
            if la_meme(b):
                mem[_ngay(b["at"])] = mem.get(_ngay(b["at"]), 0) + 1; mt.append(b["at"])
    khung = _khung(n); tran = n["bai"] if n.get("tran") and n["ngay"] == 1 else 0
    ho = min([1800] + [(y - x) * 30 for x, y in zip(khung, khung[1:])])   # 2 bài phải cách nhau: 30 phút, hoặc nửa khoảng cách nếu nhịp dày hơn
    d0 = datetime.strptime(n["tu"], "%Y-%m-%d").replace(tzinfo=VN)
    i = max(0, int((now - d0.timestamp()) // 86400) // n["ngay"])
    con = [(c, b) for c, b in cho if (c, b["id"]) not in out]
    da = [(b["at"], _dang(b), b.get("loai")) for _, b in L if _st(b) in ("ok", "dang") and b.get("at")] + [(out[c, b["id"]], _dang(b), b.get("loai")) for c, b in cho if (c, b["id"]) in out]   # 20/12 anh: xoay định dạng

    def phat(b, t, giua):   # điểm trừ: trùng dạng với bài kề, ngày đã có album. Khung giữa ngày ưu tiên album, để album rải đều thay vì dồn cuối hàng
        d = _dang(b); gan = sorted((abs(x - t), y, z) for x, y, z in da if abs(x - t) < 86400)[:2]
        co = any(y.startswith("album") and _ngay(x) == _ngay(t) for x, y, _ in da)
        ke = min(((abs(x - t), z) for x, _, z in da if abs(x - t) < 4 * 3600), default=(0, None))[1]   # 21/12 anh: ảnh và video xen kẽ, không dồn hết ảnh rồi mới tới video
        return (bool(d) and any(y == d for _, y, _ in gan)) * 2 + (d.startswith("album") and co) * 3 - (d.startswith("album") and giua and not co) + (ke is not None and ke == b.get("loai"))
    for j in range(i, i + 800):
        if not con:
            break
        ngay = d0 + timedelta(days=j * n["ngay"])
        for p in khung:
            t = int(ngay.timestamp()) + p * 60
            if t < now + SOM or any(abs(t - x) < ho for x in ban):
                continue
            if _day_du(ban, t, tran):
                continue
            x = min((x for x in con if t >= max(x[1].get("duyet_t", 0), x[1].get("sua_t", 0)) + NGHI + 15 * 60 and _trong_cua(x[1], t)
                      and not (la_meme(x[1]) and (mem.get(_ngay(t), 0) >= MEME_NGAY or any(abs(t - y) < MEME_CACH for y in mt)))), key=lambda x: phat(x[1], t, p == khung[len(khung) // 2]), default=None)
            if x:
                da.append((t, _dang(x[1]), x[1].get("loai")))
                out[x[0], x[1]["id"]] = t; ban.append(t); con.remove(x)
                if la_meme(x[1]):
                    mem[_ngay(t)] = mem.get(_ngay(t), 0) + 1; mt.append(t)
    return out


@_nhanh
def tat_ca(so_ngay: int = 8) -> dict:
    """20/12/2026, trang Duyệt nhanh (/app/duyetnhanh): bài chưa duyệt của MỌI phiên + mỗi trang 8 ngày tới có bao nhiêu bài so với nhịp"""
    import chat, de_doc, soduyet
    soduyet.goi_nghe(); sach = soduyet._sach()
    het, so, nh, gio = _het(), _tren_so(), _nhips(), {}
    for k in TRANG:
        gio |= _xep(k, het=het)
    hom = datetime.now(VN).date()
    D = [f"{hom + timedelta(days=i):%Y-%m-%d}" for i in range(so_ngay)]
    ngay = {k: {d: 0 for d in D} for k in TRANG}
    for k, L in so.items():
        for x in L if k in ngay else []:
            if _ngay(x["ts"]) in ngay[k]:
                ngay[k][_ngay(x["ts"])] += 1
    out, ten = [], {}
    for c, b in het:
        if la_xem(b):   # mục xem thử chỉ xem ở khay của phiên, không phải bài đăng
            continue
        st, k = _st(b), b.get("trang") or ""
        t = b.get("at", 0) if st in ("ok", "dang") else gio.get((c, b["id"]), 0)
        if st in ("ok", "dang") and any(abs(x["ts"] - t) < 120 for x in so.get(k, [])):
            t = 0   # đã đếm từ lịch của trang
        if t and k in ngay and _ngay(t) in ngay[k]:
            ngay[k][_ngay(t)] += 1
        xem = st in ("cho", "sua") or (st == "duyet" and _thieu(b).startswith("Caption vừa"))
        if not xem:
            continue
        ms = [Path(m) for m in b["media"]]
        if c not in ten:
            x = chat.get(c) or {}
            ten[c] = (x.get("title") or c, x.get("pid") or "")
        out.append({**{x: b.get(x) for x in ("id", "loai", "t", "cap", "trang", "luuy", "gopy", "gopy0", "t0")}, "c": c, "phien": ten[c][0], "pid": ten[c][1], "kho": de_doc.soat(b.get("cap") or ""), "st": "cap" if st == "duyet" else st, "ma": _ma(b),
                    **soduyet.gan(c, b, st, sach), "cua": f"{datetime.fromtimestamp(b['cua'][0], VN):%d/%m}–{datetime.fromtimestamp(b['cua'][1], VN):%d/%m}" if b.get("cua") else "", "qua": bool(_cua(b)) and _ngoai_cua(b).startswith("Đã qua"),
                    "media": [f"/chatkit/{c}/{b['id']}/{i}{m.suffix.lower()}?v={int(m.stat().st_mtime)}" for i, m in enumerate(ms) if m.exists()]})
    return {"bai": out, "trang": {k: v[0] for k, v in TRANG.items()}, "ngay": ngay, "can": {k: n["bai"] if n["ngay"] == 1 else 1 for k, n in nh.items()}, "on": {k: n["on"] for k, n in nh.items()}, "cl": soduyet.bang()}


def _nen(k: str) -> dict:
    import nentang
    try:
        return nentang.nen(k)
    except Exception:
        return {}


def _nt(b: dict) -> list[dict]:
    """YouTube / TikTok của 1 video dọc ≤ 3 phút (tools/nentang.py): chỉ hiện nền tảng trang đang bật"""
    import nentang
    if b.get("loai") != "video" or b.get("trang") not in nentang.TRANG or not Path(b["media"][0]).exists() or not nentang._doc(b):
        return []
    c, bo = nentang.cfg(b["trang"]), b.get("bo_nen") or []
    return [{"k": p, "p": nentang.TEN[p], "noi": True, "on": p not in bo, **{k: (b.get(p) or {}).get(k) for k in ("st", "err", "url", "studio", "n", "at")}}
            for p in ("yt", "tt") if c[p]]


@_nhanh
def state(cid: str) -> dict:
    if cid == "*":
        return tat_ca()
    J = _load(cid)
    out, het, so, me = [], _het(), _tren_so(), _file(cid).stem
    nh, gio = {}, {}
    for k, n in _nhips().items():
        g = _xep(k, het=het); gio |= g; kh = _khung(n)
        nh[k] = {**{x: n.get(x) for x in ("on", "bl", "ngay", "bai", "gio", "cach", "tu", "loi")}, "khung": [f"{x // 60:02d}:{x % 60:02d}" for x in kh], "nen": _nen(k), "khac": sum(c != me for c, _ in g), "blchu": _bl_mau(k, n)}
    for b in J["bai"]:
        ms, st, at = [Path(m) for m in b["media"]], _st(b), b.get("at", 0)
        san = _co_san(b, so) if st in ("duyet", "ok") else None
        if san and st == "duyet":
            st, at = "ok", san["ts"]
        out.append({**{k: b.get(k) for k in ("id", "loai", "t", "cap", "trang", "at", "luuy", "gopy", "hen", "cua", "chuoi")}, "st": st, "kt": la_xem(b), "nhom": _nhom(b) if la_xem(b) else "", "ma": _ma(b),
                    "thieu": (_thieu(b) or (f"Hết khung trống trong {datetime.fromtimestamp(b['cua'][0], VN):%d/%m}–{datetime.fromtimestamp(b['cua'][1], VN):%d/%m}, cần ghim giờ hoặc thêm khung" if _cua(b) and not gio.get((me, b["id"])) and not (b.get("at", 0) > time.time()) else "")) if st == "duyet" else "", "gio": at if st in ("ok", "dang") else gio.get((me, b["id"]), 0) or (at if st == "duyet" and at > time.time() else 0),
                    "len": (b.get("len") or {}).get("url") or (san["url"] if san and san["st"] == "dang" else ""), "blurl": _bl_url(b), "dapan": b.get("dapan") or "", "dak": b.get("dak") or {}, "mbs": f"https://business.facebook.com/latest/posts/scheduled_posts?asset_id={TRANG[b['trang']][1]}" if st in ("ok", "dang") and b.get("trang") in TRANG else "", "bl": _bl_muon(b), "blk": b.get("blk") or {}, "blchu": (b.get("blk") or {}).get("chu") or _bl_chu(b), "blrieng": bool(b.get("blchu")), "nt": _nt(b), "xem": _xem(b),
                    "media": [f"/chatkit/{me}/{b['id']}/{i}{m.suffix.lower()}?v={int(m.stat().st_mtime)}" for i, m in enumerate(ms) if m.exists()]})
    bo = [{"id": b["id"], "t": b["t"], "loai": b["loai"], "kt": la_xem(b), "trang": b.get("trang", ""), "bo_t": b.get("bo_t", 0), "xem": _xem(b), "media": [f"/chatkit/{me}/{b['id']}/0{Path(b['media'][0]).suffix.lower()}"] if b.get("media") and Path(b["media"][0]).exists() else []} for b in reversed(J.get("bo", []))]
    return {"bai": out, "bo": bo, "trang": {k: v[0] for k, v in TRANG.items()}, "nhip": nh}


def _xem(b: dict) -> dict | None:
    """bản xem trước của tệp (tools/xemtep.py), chưa có thì dựng ngầm"""
    if b.get("loai") != "tep" or not b.get("media") or not Path(b["media"][0]).is_file():
        return None
    import xemtep
    f = Path(b["media"][0]); x = xemtep.lay(f); u = f"/kitxem/{x['ma']}/"
    return {**{k: x.get(k) for k in ("k", "nhan", "ghi", "loi")}, "f": [u + n for n in x["f"]], "bia": u + x["bia"] if x.get("bia") else "", "duoi": f.suffix[1:].upper()[:5] or "TỆP", "ten": f.name}


def brief(cid: str) -> dict:
    L = _load(cid)["bai"]
    return {"n": len(L), "cho": sum(_st(b) == "cho" for b in L), "xem": sum(map(la_xem, L))}


def path(cid: str, i: str, k: int) -> Path:
    J = _load(cid); m = Path(_get({"bai": J["bai"] + J.get("bo", [])}, i)["media"][k])
    if not m.is_file():
        raise ValueError
    return m


def save(body: dict) -> dict:
    """anh bấm trên trang: {c, id, cap?, trang?, at?, gopy?, duyet?, ma?, capok?, thulai?, bo?, lay?} hoặc {c, nhip: {trang, on?, ngay?, bai?, gio?, cach?, tu?}}"""
    cid = str(body.get("c") or "")
    if body.get("nhip"):
        luu_nhip(str(body["nhip"].get("trang")), body["nhip"])
        return state(cid)
    if body.get("mo"):   # mở thư mục chứa tệp, không chạy tệp
        subprocess.run(["open", "-R", str(path(cid, str(body.get("id")), 0))], check=False)
        return state(cid)
    if body.get("lay"):   # lấy lại bài đã bỏ: về đúng chỗ cũ, xoá dấu "đề xàm" trong sổ
        with _edit(cid) as J:
            b = _get({"bai": J.get("bo", [])}, str(body.get("id"))); J["bo"].remove(b); b.pop("bo_t", None)
            J["bai"].insert(min(b.pop("bo_i", len(J["bai"])), len(J["bai"])), b)
        import soduyet
        soduyet.bo_ghi(cid, b["id"])
        return state(cid)
    if "nen" in body and not body.get("bo"):   # 21/12: bật / tắt YouTube, TikTok cho riêng 1 bài, được cả khi bài đã hẹn
        with _edit(cid) as J:
            b = _get(J, str(body.get("id"))); bo = set(b.get("bo_nen") or [])
            for p, v in (body["nen"] or {}).items():
                if p in ("yt", "tt"):
                    (bo.discard if v else bo.add)(p)
            b["bo_nen"] = sorted(bo)
        return state(cid)
    if ("bl" in body or "blchu" in body) and not body.get("bo"):   # bật / tắt / sửa câu bình luận dưới bài: được cả khi bài đã hẹn
        with _edit(cid) as J:
            b = _get(J, str(body.get("id")))
            if (b.get("blk") or {}).get("st") == "xong":
                raise ValueError("Bài này đã bình luận rồi")
            if "bl" in body:
                b["bl"] = bool(body["bl"])
            if "blchu" in body:
                _set(b, {"blchu": body["blchu"]})
            b.pop("blk", None)
        return state(cid)
    with _edit(cid) as J:
        b = _get(J, str(body.get("id")))
        if _st(b) in ("ok", "dang"):
            raise ValueError("Bài đã hẹn trên Facebook, muốn đổi thì nhắn Claude hoặc sửa trong Meta Business Suite")
        if body.get("bo"):   # bỏ khỏi khay nghĩa là chủ đề đó không đạt. Giữ lại để hoàn tác, ghi sổ để không ai làm lại
            b["bo_i"], b["bo_t"] = J["bai"].index(b), int(time.time())
            J["bai"].remove(b); J.setdefault("bo", []).append(b)
        elif "kt" in body:   # 24/12: đổi loại Để đăng ↔ Xem thử
            _set(b, {"kt": bool(body["kt"])})
        else:
            if body.get("duyet") and la_xem(b):
                raise ValueError("Mục này chỉ để xem, không cần duyệt. Muốn đăng thì bấm Đây là bài để đăng trước")
            if body.get("duyet") and body.get("ma") != _ma(b):
                raise ValueError("Bài vừa đổi, bạn xem lại bản mới rồi duyệt")
            if body.get("at") and int(body["at"]) < time.time() + SOM:
                raise ValueError("Giờ đăng phải cách bây giờ ít nhất 15 phút")
            doi = {k: body[k] for k in ("cap", "trang", "at") if k in body}
            _set(b, doi)
            if doi:
                b["sua_t"] = int(time.time())
            if "cap" in body or body.get("capok"):   # chữ do chính anh sửa hoặc đã xem lại
                b["capok"] = _mc(b)
            if body.get("thulai"):
                b.pop("hen", None); b["sua_t"] = int(time.time())
            if "gopy" in body:
                b["gopy"] = str(body["gopy"]).strip()[:2000]; b["gopy_t"] = int(time.time())
                b.pop("duyet", None)
            if "duyet" in body:
                if body["duyet"]:
                    _duyet(b); b.pop("xem", None)
                    if isinstance(body.get("xem"), (int, float)):   # anh đã nghe bao nhiêu % video lúc bấm duyệt
                        b["xem"] = max(0, min(100, int(body["xem"])))
                    with contextlib.suppress(Exception):   # sổ duyệt: bài này có từ khó nào, để biết từ nào đã đọc ổn
                        import soduyet
                        W = soduyet.loi(b); b["tu0"] = [t["chu"] for t in soduyet.tu() if soduyet._tim(t, W)]
                else:
                    b.pop("duyet", None)
    if body.get("bo"):
        if not la_xem(b):   # bỏ 1 tài liệu, 1 ảnh mẫu không phải là chê đề
            import soduyet
            soduyet.ghi_bo(cid, b)
        return state(cid)
    g = str(body.get("gopy") or "").strip()[:2000]
    if g:   # 21/12: giữ góp ý vào sổ, tìm bài khác dính cùng từ (tools/soduyet.py)
        r = state(cid)
        with contextlib.suppress(Exception):
            import soduyet
            if not body.get("lai") and not b.get("kt"):   # góp ý ảnh mẫu giao diện không phải bài học viết bài
                soduyet.ghi(cid, dict(_get(_load(cid), str(body.get("id")))), g)
            r["lan"] = soduyet.lan(cid, str(body.get("id")), g)
        return r
    return state(cid)


def _set(b: dict, d: dict) -> None:
    if "kt" in d:
        if not d["kt"] and b.get("loai") == "tep":
            raise ValueError("Tài liệu không đăng được lên Trang. Muốn đăng thì đưa ảnh hoặc video vào khay")
        b["kt"] = bool(d["kt"])
        if b["kt"]:
            b.pop("duyet", None)
    elif b.get("kt") and (d.get("trang") or d.get("cap")):   # có trang hoặc caption là bài để đăng
        b["kt"] = False
    if "nhom" in d:
        b["nhom"] = " ".join(str(d["nhom"]).split())[:60]
    if "blchu" in d:
        x = str(d["blchu"] or "").strip()[:2000]
        b.pop("blchu", None)
        if x and x != _bl_chu(b):   # để trống hoặc giống câu máy chọn = trả về tự động
            b["blchu"] = x
    if "cap" in d:
        b["cap"] = str(d["cap"]).strip()
    if "t" in d:
        b["t"] = " ".join(str(d["t"]).split())[:140]
    if "luuy" in d:
        b["luuy"] = str(d["luuy"]).strip()[:600]
    if "trang" in d:
        if d["trang"] and d["trang"] not in TRANG:
            raise ValueError("Trang phải là một trong: " + ", ".join(TRANG))
        if d["trang"] and b.get("loai") == "tep":
            raise ValueError("Tài liệu không đăng được lên Trang. Muốn đăng thì đưa ảnh hoặc video vào khay")
        b["trang"] = d["trang"] or ""
    if "at" in d:
        b["at"] = int(d["at"] or 0)
    if "cua" in d:
        b["cua"] = d["cua"] or None
    if "chuoi" in d:
        b["chuoi"] = d["chuoi"] or ""


def _cua_tu_chu(s: str) -> list[int] | None:
    """'2026-12-28 2027-01-03' → [00:00 ngày đầu, 23:59 ngày cuối] giờ VN; '-' = bỏ cửa"""
    if s.strip() in ("", "-"):
        return None
    a, b = s.split()
    d = lambda x: datetime.strptime(x, "%Y-%m-%d").replace(tzinfo=VN)
    return [int(d(a).timestamp()), int((d(b) + timedelta(days=1)).timestamp()) - 60]


# ---------------------------------------------------------------- Claude gọi
def _gio(s: str) -> int:
    return int(datetime.strptime(s.strip(), "%Y-%m-%d %H:%M").replace(tzinfo=VN).timestamp())


def soduyet_bo(b: dict) -> str:
    import soduyet
    return soduyet.da_bo(b)


def _put(cid: str, b: dict) -> str:
    """thêm bài; cùng nguồn (src) thì cập nhật bài cũ, góp ý coi như đã sửa"""
    import soduyet
    if (x := soduyet.da_bo(b)):
        raise ValueError(f"Người dùng đã bỏ đề này vì viết xàm: \"{x}\". Đổi đề khác, đừng sửa chữ rồi đưa lại")
    with _edit(cid) as J:
        o = next((x for x in J["bai"] if x.get("src") and x["src"] == b.get("src")), None)
        if o:
            if _st(o) in ("ok", "dang"):
                raise ValueError(f"{o['id']} đã hẹn trên Facebook, không ghi đè")
            _giu(cid, o["id"], b); b.pop("_moi", None)   # đưa lại bản mới: giữ nguyên loại cũ, trừ khi lệnh ghi rõ --xem / --dang
            o.update({k: v for k, v in b.items() if k == "kt" or v not in ("", None, 0)}); o["gopy0"] = o.get("gopy") or o.get("gopy0") or ""; o["gopy"] = ""
            return o["id"]
        J["n"] += 1
        if b.pop("_moi", False):
            b["kt"] = True
        _giu(cid, f"b{J['n']}", b)
        J["bai"].append({"id": f"b{J['n']}", "luuy": "", "gopy": "", "trang": "", "at": 0, "cap": "", "t0": int(time.time()), **b})
        return f"b{J['n']}"


def _bai_anh(ma: str, pid: str) -> dict:
    d = DATA / "posts" / pid / re.sub(r"[^A-Za-z0-9._-]", "", ma)
    p = json.loads((d / "post.json").read_text())
    ims = sorted(d.glob("image-*.png"), key=lambda f: int(re.sub(r"\D", "", f.stem) or 0))
    if not ims:
        raise ValueError(f"{ma} chưa có ảnh")
    t = p.get("title"); t = (t[0] if t else "") if isinstance(t, list) else t
    return {"loai": "anh", "t": t or ma, "media": [str(f) for f in ims], "cap": p.get("caption") or "", "src": f"anh:{pid}/{ma}"}


def _nguon(x: str) -> list[dict]:
    k, _, v = x.partition(":")
    if k == "anh":
        pid, _, ma = v.partition("/")
        if not ma:
            raise ValueError("Ghi anh:<mã dự án>/<mã bài ảnh>")
        return [_bai_anh(ma, pid)]
    if k == "clip":
        import schedule as S
        f = DATA / "clone" / v / f"{v}_clone.mp4"
        if not f.exists():
            raise ValueError(f"Không có video {v}")
        pub, pj = S.publish.get(v) or {}, f.parent / "project.txt"
        pid = pj.read_text().strip() if pj.exists() else ""
        return [{"loai": "video", "t": S.title_of(v), "media": [str(f)], "cap": S._fb_text(pub), "src": x,
                 "trang": pid if pid in TRANG else ""}]
    raise ValueError(f"Không hiểu nguồn {x}")


def them(cid: str, ng: list[str], opt: dict) -> list[str]:
    fs = [Path(x).expanduser().resolve() for x in ng if Path(x).expanduser().is_file()]
    L = [b for x in ng if not Path(x).expanduser().is_file() for b in _nguon(x)]
    im, vi = [str(f) for f in fs if f.suffix.lower() in ANH], [str(f) for f in fs if f.suffix.lower() in VIDEO]
    if im:
        L.append({"loai": "anh", "t": Path(im[0]).stem, "media": im, "src": "file:" + im[0], "_moi": "kt" not in opt and not (opt.get("cap") or opt.get("trang") or opt.get("at") or opt.get("chuoi"))})
    L += [{"loai": "video", "t": Path(v).stem, "media": [v], "src": "file:" + v} for v in vi]
    for f in fs:   # 21/12/2026: tệp khác để anh xem ngay trong khay
        if f.suffix.lower() not in ANH | VIDEO:
            import xemtep
            if (x := xemtep.dung(f)).get("loi"):
                print(f"{f.name}: {x['loi']}. Vẫn vào khay, anh chỉ mở được tệp gốc")
            L.append({"loai": "tep", "t": f.stem, "media": [str(f)], "src": "file:" + str(f)})
    if not L:
        raise ValueError("Không thấy file nào")
    if (x := [e for b in L for e in _tai(b)]):
        raise ValueError("; ".join(x) + ". Chia đều bản thu gốc: .venv/bin/python tools/mic.py sua <bản thu>, dựng lại rồi đưa vào khay")
    ids = []
    for b in L:
        _set(b, {k: v for k, v in opt.items() if k != "kt" or b["loai"] != "tep"})
        i = _put(cid, b); ids.append(i)
    return ids


DUOI_VOT = "pdf|docx?|xlsx?|csv|pptx?|key|pages|numbers|html?|md|png|jpe?g|webp|gif|svg|mp4|mov|webm|mp3|wav|m4a|srt|zip"
_DUONG = re.compile(r"(?:~|\$HOME|\$\{HOME\}|" + re.escape(str(Path.home())) + r")/[^\n\r\"'`<>|*?\\]+?\.(?:" + DUOI_VOT + r")(?![\w.])", re.I)


def _chu_trong(x) -> list[str]:
    return [x] if isinstance(x, str) else [s for y in (x.values() if isinstance(x, dict) else x if isinstance(x, list) else []) for s in _chu_trong(y)]


def _tai_lieu(f: Path) -> bool:
    """tài liệu làm cho anh nhưng cất trong thư mục dự án: PDF, Office ở đâu cũng lấy; HTML, md chỉ lấy ở ngăn tài liệu, chỗ khác là khuôn dựng và luật máy đọc"""
    if not f.is_relative_to(ROOT / "projects"):
        return False
    return f.suffix.lower() in {".pdf", ".docx", ".xlsx", ".pptx"} or f.suffix.lower() in {".html", ".htm", ".md"} and bool({"research", "giai-doan", "reports"} & set(f.relative_to(ROOT / "projects").parts[1:-1]))


def vot(cid: str, out: Path, t0: float, loi: str) -> list[str]:
    """Cuối mỗi lượt chat (tài nguyên nào tạo ra cũng phải xem được trong khay, không để người dùng đi tìm file):
    tệp làm ra TRONG lượt này mà chưa có trong khay thì tự đưa vào. Lấy đường dẫn từ nhật ký của chính lượt này nên không vơ nhầm tệp của phiên khác.
    Tệp ngoài thư mục thành phẩm hoặc trong thư mục mã nguồn chỉ lấy khi câu trả lời cho anh có nhắc tới."""
    nk = []
    for ln in out.read_text(errors="replace").splitlines():
        try:
            d = json.loads(ln)
        except ValueError:
            continue
        if isinstance(d, dict) and d.get("type") in ("assistant", "user", "item.completed", "tool_use", "tool_result"):
            nk += _chu_trong(d)
    J = _load(cid)
    co = {str(Path(m).resolve()) for b in J["bai"] + J.get("bo", []) for m in [*(b.get("media") or []), *([b["src"][5:]] if str(b.get("src")).startswith("file:") else [])]}
    nhac = {m[0] for m in _DUONG.finditer(loi)}
    L: list[Path] = []
    for s in [*nhac, *(m[0] for x in nk for m in _DUONG.finditer(x))]:
        f = Path(re.sub(r"^(~|\$HOME|\$\{HOME\})", str(Path.home()), s))
        try:
            f = f.resolve()
            if f in L or str(f) in co or not f.is_file() or f.stat().st_mtime < t0 or any(p.startswith(".") for p in f.parts):
                continue
        except OSError:
            continue
        if s in nhac or (f.is_relative_to(PRJ.XUAT) and not f.is_relative_to(ROOT)) or _tai_lieu(f):
            L.append(f)
    nhom: dict = {}
    for f in L:   # ảnh cùng thư mục là 1 album, tệp khác mỗi tệp 1 mục
        nhom.setdefault(f.parent if f.suffix.lower() in ANH else f, []).append(str(f))
    ids = []
    for g in list(nhom.values())[:20]:
        try:
            ids += them(cid, sorted(g), {})
        except Exception as e:
            print("vot", g[0], type(e).__name__, str(e)[:160], flush=True)
    return ids


def ve(cid: str, f: Path, pid: str = "") -> str:
    import chat
    import veanh
    pid = pid or (chat.get(cid) or {}).get("pid") or PRJ.DEFAULT
    return _put(cid, _bai_anh(veanh.ve(pid, json.loads(f.read_text())), pid))


def lich(chi: str = "") -> str:
    import noidung
    out = []
    for k in noidung.state()["kenh"]:
        if chi and k["ma"] != chi:
            continue
        trong = sorted({g["day"] for g in k["goi"]})
        out.append(f"{k['ten']} ({k['ma']}): cần {k['nhip']} bài/tuần, lịch đọc lúc {datetime.fromtimestamp(k['doc'], VN):%H:%M %d/%m}" if k["doc"] else k["ten"])
        out += [f"  {datetime.fromtimestamp(b['ts'], VN):%d/%m %H:%M} {'đã đăng' if b['st'] == 'dang' else 'đã hẹn'}: {b['t']}" for b in k["bai"]]
        out.append("  còn trống: " + (", ".join(d[8:] + "/" + d[5:7] for d in trong) or "không"))
    return "\n".join(out)


def du(k: str, n: int = 14) -> str:
    """18/12: mỗi ngày phải đủ số bài anh đặt ở Tự động đăng. Đếm bài đã hẹn + bài đã duyệt (mọi khay) + bài chờ duyệt, báo ngày thiếu."""
    import noidung
    from datetime import timedelta
    if k not in TRANG:
        raise ValueError("Trang phải là một trong: " + (", ".join(TRANG) or "(chưa dự án nào nối Trang Facebook)"))
    nh = _nhips()[k]
    can = int(nh["bai"]) if int(nh.get("ngay") or 1) == 1 else 0
    kn = next((x for x in noidung.state()["kenh"] if x["ma"] == k), {"bai": []})
    hen = {}
    for b in kn["bai"]:
        d = f"{datetime.fromtimestamp(b['ts'], VN):%Y-%m-%d}"
        hen[d] = hen.get(d, 0) + 1
    duyet, cho = [0, 0], [0, 0]   # [thường, meme]
    hm = {}   # meme đã hẹn theo ngày (đọc từ khay)
    for f in DIR.glob("[0-9a-f]*.json"):
        for b in json.loads(f.read_text()).get("bai", []):
            if b.get("trang") != k:
                continue
            st, m = _st(b), int(la_meme(b))
            if st == "duyet":
                duyet[m] += 1
            elif st in ("cho", "sua"):
                cho[m] += 1
            elif st in ("ok", "dang") and m and b.get("at"):
                hm[_ngay(b["at"])] = hm.get(_ngay(b["at"]), 0) + 1
    hom = datetime.now(VN).date()

    def chay(th: int, me: int) -> tuple[list[str], int, str | None]:
        out, het = [], None
        for i in range(n):
            d = f"{hom + timedelta(days=i):%Y-%m-%d}"
            co = hen.get(d, 0)
            lm = min(max(can - co, 0), me, max(MEME_NGAY - hm.get(d, 0), 0)); me -= lm
            lt = min(max(can - co - lm, 0), th); th -= lt
            thieu = max(can - co - lm - lt, 0)
            if thieu and het is None:
                het = d
            out.append(f"  {d[8:]}/{d[5:7]}: đã hẹn {co}" + (f" + lấp {lm + lt} bài đã duyệt ({lm} meme)" if lm + lt else "") + (f" → THIẾU {thieu}" if thieu else " → đủ"))
        return out, sum(int(x.split("THIẾU ")[1]) for x in out if "THIẾU" in x), het

    out, tong, het = chay(*duyet)
    _, tong2, _ = chay(duyet[0] + cho[0], duyet[1] + cho[1])
    dau = f"{TRANG[k][0]}: cần {can} bài/ngày, meme tối đa {MEME_NGAY}/ngày. Đã duyệt chưa hẹn: {sum(duyet)} ({duyet[1]} meme). Chờ anh duyệt: {sum(cho)} ({cho[1]} meme)."
    cuoi = f"  Thiếu tổng {tong} bài trong {n} ngày" + (f", ngày đầu thiếu: {het[8:]}/{het[5:7]}" if het else "") + f". Nếu anh duyệt hết {sum(cho)} bài chờ thì còn thiếu {tong2}."
    return "\n".join([dau, *out, cuoi])


# ---------------------------------------------------------------- hẹn giờ
def _gon(s: str) -> str:
    return " ".join(str(s).lower().split())


def _cho_phep(cid: str, loi: str) -> None:
    import chat
    q = _gon(loi)
    us = [_gon(m.get("text") or "") for m in chat.get(cid).get("msgs") or [] if m.get("role") == "user"][-3:]
    if len(q) < 4 or not any(q in u for u in us):
        raise ValueError("Câu ở --loi không có trong 3 tin gần nhất của người dùng. Hỏi họ muốn hẹn bài nào, trang nào, lúc nào, rồi chờ họ nhắn.")


def _tren_trang(page: str) -> list[dict]:
    """bài đã hẹn + vừa đăng của trang. Không đọc được thì báo lỗi, không hẹn mù."""
    import schedule as S
    out = []
    for slug, ts, n in (("FACEBOOK_GET_SCHEDULED_POSTS", "scheduled_publish_time", 70), ("FACEBOOK_GET_PAGE_POSTS", "created_time", 30)):
        fl = f"id,message,{ts},attachments{{media_type,subattachments.limit(30){{target{{id}}}}}}"
        r = S.fb_hen(page, fl) if ts == "scheduled_publish_time" else S.execute(slug, {"page_id": page, "limit": n, "fields": fl}, timeout=90)   # 20/12: lịch hẹn phải lật trang
        while isinstance(r, dict) and "data" in r:
            r = r["data"]
        for x in r or []:
            a = ((x.get("attachments") or {}).get("data") or [{}])[0]
            out.append({"id": x["id"], "m": (x.get("message") or "").strip(), "at": int(x[ts]) if str(x.get(ts)).isdigit() else 0,
                        "n": len(((a.get("subattachments") or {}).get("data")) or []) or (1 if a else 0)})
    return out


def _mo(s: str) -> str:
    return _gon(s.strip().split("\n")[0])


def _tai(b: dict) -> list[str]:
    """24/12: video / tiếng chỉ nghe 1 tai (mic DJI chế độ Stereo) thì không vào khay, không hẹn đăng"""
    import mic
    return [f"{Path(m).name}: {e}" for m in b.get("media") or [] if Path(m).suffix.lower() in VIDEO | {".mp3", ".wav", ".m4a", ".aac"} and Path(m).is_file() and (e := mic.loi(m))]


def _kiem(b: dict) -> list[str]:
    L, now = _tai(b), time.time()
    if la_xem(b):
        L.append("mục này chỉ để xem thử, không phải bài đăng (đổi loại: sua <phiên> <bài> --dang)")
    if b.get("trang") not in TRANG:
        L.append("chưa chọn trang")
    if not now + 12 * 60 <= b.get("at", 0) <= now + 29 * 86400:
        L.append("giờ hẹn phải cách hiện tại từ 12 phút đến 29 ngày")
    if not b["cap"]:
        L.append("chưa có caption")
    if b.get("gopy"):
        L.append("anh đang có góp ý chưa sửa")
    if any(not Path(m).exists() for m in b["media"]):
        L.append("thiếu file ảnh / video")
    return L


def _ids(r) -> list[str]:
    """mã ảnh theo đúng thứ tự tải lên, dù Composio bọc kết quả kiểu nào (body có thể là JSON dạng chữ)"""
    if isinstance(r, str):
        try:
            r = json.loads(r)
        except Exception:
            return []
    if isinstance(r, dict):
        for k in ("id", "photo_id"):
            if str(r.get(k) or "").isdigit():
                return [str(r[k])]
        return next((x for x in map(_ids, r.values()) if x), [])
    return [i for x in r for i in _ids(x)] if isinstance(r, list) else []


def _gui(b: dict) -> None:
    import schedule as S
    import yt_upload
    page, at, M = TRANG[b["trang"]][1], b["at"], b["media"]
    if b["loai"] == "video":
        if yt_upload.duration(Path(M[0])) <= S.FB_REEL_MAX:
            S.execute("FACEBOOK_PUBLISH_PAGE_REEL", {"page_id": page, "video": M[0], "description": b["cap"], "video_state": "SCHEDULED", "scheduled_publish_time": at})
        else:
            S.execute("FACEBOOK_CREATE_VIDEO_POST", {"page_id": page, "video": M[0], "title": b["t"][:250], "description": b["cap"], "published": False, "scheduled_publish_time": at})
    elif len(M) == 1:
        S.execute("FACEBOOK_CREATE_PHOTO_POST", {"page_id": page, "photo": M[0], "message": b["cap"], "published": False, "scheduled_publish_time": at})
    else:   # album (18/12): Composio bỏ attached_media, nên lấy token của Trang qua Composio rồi gọi thẳng Graph; ảnh gửi thẳng từ máy, không cần chỗ host
        _album(page, M, b["cap"], at)


def _album(page: str, M: list, cap: str, at: int | None) -> str:
    import schedule as S
    tok = S.proxy(f"{GRAPH}{page}?fields=access_token", toolkit="facebook").get("access_token")
    if not tok:
        raise RuntimeError("Không lấy được quyền đăng của Trang, kết nối lại Facebook")
    ids = []
    for m in M:   # từng ảnh một để giữ đúng thứ tự
        r = _g("POST", f"{page}/photos", tok, files={"source": m}, data={"published": "false"})
        if not str(r.get("id") or "").isdigit():
            raise RuntimeError(f"Facebook không nhận ảnh {Path(m).name}: {r.get('error', r)}")
        ids.append(r["id"])
    a = {"message": cap, "published": False, "attached_media": [{"media_fbid": i} for i in ids]}
    if at:
        a["scheduled_publish_time"] = at
    r = _g("POST", f"{page}/feed", tok, js=a)
    if not r.get("id"):
        raise RuntimeError(" ".join(str(r.get("error", r)).split())[:400])
    return r["id"]


GRAPH = "https://graph.facebook.com/v21.0/"


def _g(method: str, path: str, tok: str, files: dict | None = None, data: dict | None = None, js: dict | None = None) -> dict:
    """gọi Graph bằng curl, token đi trong form/body chứ không nằm trên dòng lệnh log"""
    import subprocess
    a = ["curl", "-sSg", "-X", method, "--max-time", "300"]
    for k, v in (files or {}).items():
        a += ["-F", f"{k}=@{v}"]
    for k, v in (data or {}).items():
        a += ["--form-string", f"{k}={v}"]
    if js is not None:
        a += ["-H", "content-type: application/json", "-d", json.dumps({**js, "access_token": tok}, ensure_ascii=False)]
    else:
        a += ["--form-string", f"access_token={tok}"]
    for lan in range(3):   # 18/12: Facebook trả về rỗng 1 lần (mạng chập) làm hỏng album 4 kiểu dùng AI. Rỗng thì chờ rồi thử lại, vẫn rỗng thì ghi rõ lỗi curl
        r = subprocess.run(a + [GRAPH + path], capture_output=True, text=True)
        try:
            return json.loads(r.stdout)
        except Exception:
            if r.stdout.strip() or not files:   # chỉ thử lại lúc tải ảnh ẩn; tạo bài (feed) không thử lại để khỏi ra 2 bài
                break
            time.sleep(5 * (lan + 1))
    if r.stdout.strip():
        return {"error": r.stdout[:300]}
    return {"error": f"Facebook không trả lời (curl mã {r.returncode}: {r.stderr.strip()[:200] or 'không rõ'}), có thể mạng chập"}


def _thay(b: dict, cho: int = 5) -> dict | None:
    """tìm đúng bài vừa hẹn trên trang (Facebook xử lý video mất một lúc nên thử vài lần)"""
    for k in range(cho):
        if k:
            time.sleep(12)
        x = next((x for x in _tren_trang(TRANG[b["trang"]][1]) if _mo(x["m"]) == _mo(b["cap"]) and abs(x["at"] - b["at"]) < 60), None)
        if x:
            return x
    return None


def _hen1(cid: str, i: str, at: int, loi: str, thu: bool = False, may: bool = False) -> str:
    """hẹn 1 bài lên Facebook. may=True: do hàng chờ tự gửi (anh đã bật Tự động đăng của trang)"""
    def ghi_lai(h):
        with _edit(cid) as J:
            x = _get(J, i); x["at"] = at; x["hen"] = {**h, "t": int(time.time()), "loi_anh": loi[:200]}

    b = _get(_load(cid), i)
    with _lock("trang-" + (b.get("trang") or "chua")):
        b = {**_get(_load(cid), i), "at": at}   # đọc lại sau khi chờ tới lượt: lệnh khác có thể vừa hẹn xong, hoặc anh vừa sửa / tắt
        ten = f"{i} · {b['t']}"
        if _st(b) in ("ok", "dang"):
            return f"– {ten}: đã hẹn từ trước, bỏ qua"
        if may and (_st(b) != "duyet" or _thieu(b) or not _nhips()[b["trang"]]["on"]):
            return f"– {ten}: anh vừa đổi, để lượt sau"
        if (e := _kiem(b)):
            return f"✗ {ten}: {'; '.join(e)}"
        if not at or (e := _ngoai_cua(b, at)):
            return f"✗ {ten}: {e or 'chưa có giờ đăng'}"
        noi = f"{TRANG[b['trang']][0]}, {datetime.fromtimestamp(at, VN):%H:%M %d/%m}"
        try:
            L = _tren_trang(TRANG[b["trang"]][1])
        except Exception as e:
            return f"✗ {ten}: chưa đọc được lịch của trang nên không hẹn ({str(e)[:160]})"
        if (x := next((x for x in L if _mo(x["m"]) == _mo(b["cap"])), None)):
            if may:
                ghi_lai({"st": "loi", "err": "Trang đã có bài cùng câu mở đầu, máy không đăng lần hai"})
            return f"✗ {ten}: trang {noi.split(',')[0]} đã có bài cùng câu mở đầu ({x['id']}), không hẹn lần hai"
        sat = next((x for x in L if x["at"] and abs(x["at"] - at) < 1800), None)
        ghi = f". Lưu ý: cách dưới 30 phút có bài \"{x_[:50]}\"" if (x_ := _mo(sat["m"]) if sat else "") else ""
        if thu:
            return f"✓ {ten}: chạy thử được, sẽ lên {noi}{ghi}. CHƯA gửi gì"
        ghi_lai({"st": "dang"})
        try:
            _gui(b)
            err = ""
        except Exception as e:
            import schedule as S
            err = S.human(str(e))[:300]
        try:
            x = _thay(b, 1 if err else 5)
        except Exception:
            x = None
        if err and not x:
            ghi_lai({"st": "loi", "err": err}); return f"✗ {ten}: {err}"
        if x and b["loai"] == "anh" and x["n"] != len(b["media"]):   # bài thiếu ảnh: gỡ đúng bài vừa tạo để nó không tự lên
            import schedule as S
            try:
                S.execute("FACEBOOK_DELETE_POST", {"post_id": x["id"], "page_id": TRANG[b["trang"]][1]}); go = "đã gỡ bài hỏng đó"
            except Exception as e:
                go = f"CHƯA gỡ được bài hỏng {x['id']}, cần gỡ tay trong Meta Business Suite ({str(e)[:100]})"
            ghi_lai({"st": "loi", "err": f"Facebook nhận {x['n']}/{len(b['media'])} ảnh, {go}"}); return f"✗ {ten}: Facebook chỉ nhận {x['n']}/{len(b['media'])} ảnh, {go}"
        ghi_lai({"st": "ok", "id": x["id"] if x else "", "thay": bool(x)})
        return f"✓ {ten}: đã hẹn {noi}" + (", đọc lại trên Facebook thấy đúng giờ" if x else ". Facebook đã nhận nhưng chưa hiện trong lịch, vài phút nữa kiểm lại") + ghi


def _quet() -> None:   # cập nhật Nội dung & lịch
    subprocess.Popen([sys.executable, str(ROOT / "tools/noidung.py"), "quet"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def hen(cid: str, ids: list[str], loi: str, thu: bool = False) -> list[str]:
    _cho_phep(cid, loi)
    out = []
    for i in ids:
        b = _get(_load(cid), i)
        at = b.get("at") or (_xep(b["trang"]).get((_file(cid).stem, i), 0) if b.get("trang") in TRANG else 0)   # chưa ghim giờ thì lấy giờ trong hàng chờ
        out.append(_hen1(cid, i, at, loi, thu))
    if not thu and any(x.startswith("✓") for x in out):
        _quet()
    return out


# ---------------------------------------------------------------- tự động đăng
def _toi_luot(k: str, ban: list[int] = ()) -> list[tuple[int, str, str]]:
    now, het = time.time(), _het()
    B = {(c, b["id"]): b for c, b in het}
    return sorted((at, c, i) for (c, i), at in _xep(k, ban, het).items()
                  if at <= now + TRUOC and max(B[c, i].get("duyet_t", 0), B[c, i].get("sua_t", 0), _nhips()[k].get("bat_t", 0)) + NGHI <= now)


def _ket() -> list[tuple[str, dict]]:
    """bài đang gửi dở quá 30 phút (máy tắt giữa chừng)"""
    return [(c, b) for c, b in _het() if (b.get("hen") or {}).get("st") == "dang" and time.time() - b["hen"]["t"] > 1800]


def _mo_trang() -> list[str]:
    return [k for k, n in _nhips().items() if n["on"] and n.get("nghi", 0) < time.time()]


def chay() -> None:
    """1 lượt tự gửi. Chỉ 1 tiến trình chạy cùng lúc; mọi trang đang tắt thì không làm gì."""
    DIR.mkdir(parents=True, exist_ok=True)
    with open(DIR / ".chay.lock", "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return
        xong = False
        if (DATA / "noidung.json").exists() and time.time() - (DATA / "noidung.json").stat().st_mtime > 3 * 3600:
            _quet()

        def nghi(k, loi):
            with _lock("nhip"):
                J = json.loads(NHIP.read_text()); J[k] |= {"nghi": int(time.time()) + 600, "loi": loi[:200]}
                t = NHIP.with_suffix(".tmp"); t.write_text(json.dumps(J, ensure_ascii=False, indent=1)); t.replace(NHIP)
        for c, b in _ket():
            try:
                x = _thay(b, 1)
            except Exception:
                continue
            with _edit(c) as J:
                _get(J, b["id"])["hen"] |= {"st": "ok", "id": x["id"], "thay": True} if x else {"st": "loi", "err": "Đang gửi thì bị ngắt, Facebook chưa có bài này"}
        for k in _mo_trang():
            if not _toi_luot(k):
                continue
            try:
                ban = [x["at"] for x in _tren_trang(TRANG[k][1]) if x["at"]]
            except Exception as e:
                nghi(k, f"Chưa đọc được lịch của trang, 10 phút nữa thử lại ({str(e)[:100]})"); continue
            for at, c, i in _toi_luot(k, ban):
                if not _nhips()[k]["on"]:
                    break
                kq = _hen1(c, i, at, "Tự động đăng", may=True)
                print(f"{datetime.now(VN):%d/%m %H:%M} {k} {kq}", flush=True)
                if kq[0] == "✓":
                    xong = True; ban.append(at)
                elif kq[0] == "✗" and (_get(_load(c), i).get("hen") or {}).get("st") != "loi":
                    nghi(k, kq[2:]); break
                with _lock("nhip"):
                    J = json.loads(NHIP.read_text())
                    if J[k].pop("loi", None):
                        NHIP.write_text(json.dumps(J, ensure_ascii=False, indent=1))
        if xong:
            _quet()


# ---------------------------------------------------------------- bình luận dưới bài
def _bl_hop(s) -> str:
    s = "\n".join(x.rstrip() for x in str(s or "").strip().splitlines())[:3000]
    if (la := sorted(set(re.findall(r"\{([^{}]*)\}", s)) - set(BL_BIEN))):
        raise ValueError("Không có ô {" + la[0] + "}. Dùng được: " + ", ".join("{" + x + "}" for x in BL_BIEN))
    return s


def _bl_bien(b: dict) -> dict:
    """tên bài hát + từ đầu tiên của video, đọc từ caption"""
    c, v = b.get("cap") or "", {}
    if (m := re.search(r"Sing along to ([\u3400-\u9fff]+)", c)):
        v["bai"] = m[1]
    m = re.search(r"Words in this clip:\s*([\u3400-\u9fff]+)\s+([^=·\n]+?)\s*=\s*([^·\n]+)", c) or re.search(r"([\u3400-\u9fff]+) \(([^()\n]+)\) means ([^\n.]+)", c)
    if m:
        v |= {"tu": m[1], "pinyin": m[2].strip(), "nghia": m[3].strip().strip('"“”')}
    if b.get("loai") == "anh" and (m := re.match(r"(\d{2,3}) (?:Chinese|HSK [\d–-]+) words", c)):   # album từ vựng: số từ ở câu đầu caption
        v["so"] = m[1]
    return v


def _bl_chu(b: dict) -> str:
    """câu sẽ bình luận dưới bài: câu riêng của bài → câu mẫu của trang"""
    if b.get("blchu"):
        return b["blchu"]
    k = b.get("trang") or ""
    if k not in TRANG:
        return ""
    v, mau = _bl_bien(b), [x.strip() for x in re.split(r"\n\s*\n", _bl_mau(k, _nhips()[k])) if x.strip()]
    du = [(len(o), x) for x in mau if (o := set(re.findall(r"\{(\w+)\}", x))) <= set(v)]
    if "bai" in v:   # video bài hát: ưu tiên câu nhắc tên bài
        du = [x for x in du if "{bai}" in x[1]] or du
    du = [x for x in du if x[0]] or du   # có câu riêng cho video thì không dùng câu chung
    if not du:
        return ""
    x = du[int(re.sub(r"\D", "", b.get("id") or "") or 0) % len(du)][1]
    return re.sub(r"\{(\w+)\}", lambda m: v[m[1]], x)


def _da_co(page: str, post: str, chu: str) -> str:
    """lần gửi trước báo lỗi nhưng bình luận có thể đã lên: tìm đúng câu đó dưới bài, có thì trả mã"""
    import mine
    g = lambda s: " ".join(str(s or "").split())
    r = mine._cx("FACEBOOK_GET_COMMENTS", {"object_id": post, "fields": "id,message", "limit": 100, "order": "chronological"})
    return next((str(x["id"]) for x in r.get("data") or [] if g(x.get("message")) == g(chu)), "")


def _bl_muon(b: dict) -> bool:
    return bool(b["bl"]) if b.get("bl") is not None else bool(_nhips().get(b.get("trang") or "", {}).get("bl"))


def _bl_toi() -> list[tuple[str, dict]]:
    """bài đã lên Facebook ≥ 3 phút, muốn bình luận, chưa xong, không quá 3 ngày"""
    now = time.time()
    out = []
    for c, b in _het():
        h, k = b.get("hen") or {}, b.get("blk") or {}
        if _st(b) != "ok" or not h.get("id") or not (b.get("len") or {}).get("url") or not _bl_muon(b) or not _bl_chu(b) or k.get("st") in ("xong", "het"):
            continue
        if b["at"] + BL_CHO <= now <= b["at"] + 3 * 86400 and now - k.get("t", 0) >= BL_LAI:
            out.append((c, b))
    return out


def _bl_url(b: dict) -> str:
    """link thẳng tới bình luận của Trang (Facebook mở bài và cuộn tới bình luận)"""
    u, c = (b.get("len") or {}).get("url"), (b.get("blk") or {}).get("id") or ""
    return f"{u}{'&' if '?' in u else '?'}comment_id={c.split('_')[-1]}" if u and c and (b.get("blk") or {}).get("st") == "xong" else ""


def _len_toi() -> list[tuple[str, dict]]:
    """bài đã hẹn, quá giờ lên ≥ 1 phút, chưa xác nhận đã lên (đọc lại Facebook 5 phút/lần, tới 3 ngày)"""
    now = time.time()
    return [(c, b) for c, b in _het() if _st(b) == "ok" and (b.get("hen") or {}).get("id") and not (b.get("len") or {}).get("url")
            and b.get("at") and b["at"] + 60 <= now <= b["at"] + 3 * 86400 and now - b.get("len_t", 0) >= 300]


def _len1(cid: str, i: str) -> str:
    """đọc bài trên Facebook: đã lên thì ghi link thật vào khay + data/noidung.json"""
    import schedule as S
    b = _get(_load(cid), i)
    pid = b["hen"]["id"]
    try:
        d = S.execute("FACEBOOK_GET_POST", {"post_id": pid, "page_id": TRANG[b["trang"]][1], "fields": "id,permalink_url,is_published,created_time,message"}, timeout=90)
        if not isinstance(d, dict) or "id" not in d:
            raise RuntimeError(str(d)[:200])
    except Exception as e:  # noqa: BLE001
        with _edit(cid) as J:
            _get(J, i)["len_t"] = int(time.time())
        return f"✗ đọc lại {i}: {' '.join(str(e).split())[:200]}"
    if not d.get("is_published"):
        with _edit(cid) as J:
            _get(J, i)["len_t"] = int(time.time())
        return f"… {i} chưa lên Facebook (vẫn đang hẹn)"
    url = d.get("permalink_url") or f"https://www.facebook.com/{pid}"
    ts = int(datetime.strptime(d["created_time"], "%Y-%m-%dT%H:%M:%S%z").timestamp()) if d.get("created_time") else b["at"]
    with _edit(cid) as J:
        x = _get(J, i); x["len"] = {"url": url, "t": ts}; x.pop("len_t", None)
    try:   # cập nhật lịch đăng chung ngay, không chờ lượt đọc mỗi ngày
        import noidung
        msg = (d.get("message") or b["cap"]).strip()
        it = {"id": pid, "ts": ts, "st": "dang", "t": re.sub(r"\s*#\S+", "", msg.split("\n")[0])[:120], "kind": "anh", "vid": None, "url": url}
        def f(J):
            B = J.setdefault("bai", {}).setdefault(b["trang"], {"t": 0, "nt": "fb", "ds": []})
            B["ds"] = sorted([y for y in B.get("ds") or [] if y["id"] != pid] + [it], key=lambda y: y["ts"])
        noidung._write(f)
    except Exception as e:  # noqa: BLE001
        return f"✓ {i} đã lên {url} (chưa ghi được lịch chung: {e})"
    return f"✓ {i} đã lên · {b['t'][:60]} · {url}"


def _bl_anh(page: str, anh: Path, moi: bool = False) -> str:
    import fbcomment
    import mine
    f, h = DIR / "_bl.json", hashlib.sha1(anh.read_bytes()).hexdigest()[:12]
    J = json.loads(f.read_text()) if f.exists() else {}
    if not moi and (J.get(page) or {}).get("hash") == h:
        return J[page]["id"]
    i = fbcomment._find_id(mine._cx("FACEBOOK_UPLOAD_PHOTOS_BATCH", {"page_id": page, "photos": [str(anh)], "published": False}))
    if not i:
        raise RuntimeError("Facebook không trả mã ảnh thẻ QR")
    J[page] = {"id": i, "hash": h, "t": int(time.time())}
    f.write_text(json.dumps(J, indent=1))
    return i


def _bl_anh_bo(page: str) -> None:
    """20/12: mã ảnh đã đính vào 1 bình luận mà dùng lại thì Facebook báo lỗi 500 → gửi xong là bỏ mã"""
    f = DIR / "_bl.json"
    J = json.loads(f.read_text()) if f.exists() else {}
    if J.pop(page, None):
        f.write_text(json.dumps(J, indent=1))


def _bl1(cid: str, i: str) -> str:
    import mine
    b = _get(_load(cid), i)
    page, k = TRANG[b["trang"]][1], b.get("blk") or {}
    a = {"page_id": page, "object_id": b["hen"]["id"], "message": _bl_chu(b)}
    f = _bl_dau(b["trang"])["image"]   # ảnh kèm (vd thẻ mời có mã QR), chỉ đi với câu mẫu của trang
    anh = ROOT / f if f and not b.get("blchu") and (ROOT / f).is_file() else None
    try:
        if not a["message"]:
            raise RuntimeError("Trang này chưa có câu bình luận nào dùng được cho bài")
        if k.get("chu"):   # lần trước lỗi: gửi lại đúng câu cũ, và chỉ khi nó chưa nằm dưới bài (không để trùng 2 bình luận)
            a["message"] = k["chu"]
        co = _da_co(page, a["object_id"], a["message"]) if k.get("n") else ""
        if anh:
            a["attachment_id"] = _bl_anh(page, anh, moi=bool(k.get("n")))   # đã lỗi 1 lần thì không dùng lại mã ảnh cũ
        try:
            r = {"id": co} if co else mine._cx("FACEBOOK_CREATE_COMMENT", a)
        except RuntimeError as e:
            if not anh or not re.search(r"attach|photo|image", str(e), re.I):
                raise
            a["attachment_id"] = _bl_anh(page, anh, moi=True)   # mã ảnh cũ hết dùng được: tải ảnh mới
            r = mine._cx("FACEBOOK_CREATE_COMMENT", a)
        if anh and not co:
            _bl_anh_bo(page)
        import fbcomment
        kq = {"st": "xong", "id": str(r.get("id") or fbcomment._find_id(r) or ""), "t": int(time.time()), "n": k.get("n", 0) + 1}
    except Exception as e:  # noqa: BLE001
        n = k.get("n", 0) + 1
        kq = {"st": "het" if n >= BL_THU else "loi", "err": " ".join(str(e).split())[:300], "t": int(time.time()), "n": n}
    with _edit(cid) as J:
        _get(J, i)["blk"] = {**kq, "chu": a["message"]}
    return f"{'✓' if kq['st'] == 'xong' else '✗'} bình luận {i} · {b['t'][:60]}" + (f": {kq['err']}" if kq.get("err") else "")


def _da_toi() -> list[tuple[str, dict]]:
    """bài Đố (có dapan): đã lên, đủ dapan_sau giây (mặc định 2 tiếng), chưa đăng đáp án"""
    now = time.time()
    out = []
    for c, b in _het():
        L, k = b.get("len") or {}, b.get("dak") or {}
        if not b.get("dapan") or not L.get("url") or k.get("st") in ("xong", "het"):
            continue
        if L.get("t", 0) + int(b.get("dapan_sau") or 7200) <= now <= L.get("t", 0) + 3 * 86400 and now - k.get("t", 0) >= BL_LAI:
            out.append((c, b))
    return out


def _da1(cid: str, i: str) -> str:
    import mine
    b = _get(_load(cid), i)
    k = b.get("dak") or {}
    try:
        r = mine._cx("FACEBOOK_CREATE_COMMENT", {"page_id": TRANG[b["trang"]][1], "object_id": b["hen"]["id"], "message": b["dapan"]})
        import fbcomment
        kq = {"st": "xong", "id": str(r.get("id") or fbcomment._find_id(r) or ""), "t": int(time.time()), "n": k.get("n", 0) + 1}
    except Exception as e:  # noqa: BLE001
        n = k.get("n", 0) + 1
        kq = {"st": "het" if n >= BL_THU else "loi", "err": " ".join(str(e).split())[:300], "t": int(time.time()), "n": n}
    with _edit(cid) as J:
        _get(J, i)["dak"] = kq
    return f"{'✓' if kq['st'] == 'xong' else '✗'} đáp án {i} · {b['t'][:60]}" + (f": {kq['err']}" if kq.get("err") else "")


def binh_luan() -> None:
    with open(DIR / ".bl.lock", "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return
        for c, b in _len_toi():
            print(f"{datetime.now(VN):%d/%m %H:%M} {b.get('trang')} {_len1(c, b['id'])}", flush=True)
        for c, b in _da_toi():
            print(f"{datetime.now(VN):%d/%m %H:%M} {b.get('trang')} {_da1(c, b['id'])}", flush=True)
        for c, b in _bl_toi():
            print(f"{datetime.now(VN):%d/%m %H:%M} {b.get('trang')} {_bl1(c, b['id'])}", flush=True)


def watch() -> None:
    """máy chủ gọi: mỗi phút xem có bài tới lượt không, có thì mở tiến trình riêng để gửi (khởi động lại máy chủ không đứt)"""
    while True:
        time.sleep(60)
        try:
            if _ket() or any(_toi_luot(k) for k in _mo_trang()):
                with open(DATA / "chat" / "kit" / "tu-dong.log", "a") as f:
                    subprocess.Popen([sys.executable, str(ROOT / "tools/chatkit.py"), "chay"], cwd=ROOT, stdout=f, stderr=f, start_new_session=True)
            import nentang   # 21/12: video đã hẹn Facebook thì hẹn thêm YouTube + TikTok cùng giờ (tools/nentang.py)
            if nentang.toi() or nentang.doi():
                with open(DATA / "chat" / "kit" / "tu-dong.log", "a") as f:
                    subprocess.Popen([sys.executable, str(ROOT / "tools/nentang.py"), "chay"], cwd=ROOT, stdout=f, stderr=f, start_new_session=True)
            if _len_toi() or _bl_toi() or _da_toi():
                with open(DATA / "chat" / "kit" / "tu-dong.log", "a") as f:
                    subprocess.Popen([sys.executable, str(ROOT / "tools/chatkit.py"), "binhluan"], cwd=ROOT, stdout=f, stderr=f, start_new_session=True)
        except Exception as e:
            print(f"⚠️  Tự động đăng: {type(e).__name__}: {e}", flush=True)


# ---------------------------------------------------------------- ghi chú cho Claude trong phiên
def quy_dinh(cid: str) -> str:
    """1 câu dùng chung cho MỌI khung chat: trang Chat lớn (note) và Chat nhanh ở các trang (chat._run)"""
    return f"""- MỌI TÀI NGUYÊN em tạo ra cho anh (ảnh, video, PDF, Word, Excel, slide, HTML, tài liệu .md, âm thanh…) BẮT BUỘC đưa vào khay bằng `cd {ROOT} && .venv/bin/python tools/chatkit.py them {cid} <tệp> --t "Tên dễ hiểu"` TRƯỚC khi báo xong, rồi kiểm bản xem trước dựng được. Khay có 2 loại, chọn cho đúng: BÀI ĐỂ ĐĂNG lên Trang thì thêm `--dang` (anh phải duyệt); mẫu thiết kế, ảnh chụp giao diện, ảnh bìa để chọn, bản nháp, tệp để kiểm tra thì thêm `--xem --nhom "Tên việc"` (anh chỉ xem, đừng bảo anh duyệt); tài liệu luôn là xem thử. Anh xem ngay trong khay của khung chat (trang Chat lớn: tab "Bài đăng"). Không bắt anh đi tìm file trên máy: câu trả lời chỉ nói "em để trong khay, mục bN" (mục xem thử thì nói thêm "tab Xem thử"), không đưa đường dẫn trừ khi anh hỏi. Sửa tệp thì đưa lại bản mới. Nhiều thứ thì đưa hết vào 1 khay. Tệp nháp, mã nguồn thì không đưa."""


def note(cid: str) -> str:
    L = _load(cid)["bai"]
    ten = {"ok": "đã hẹn", "dang": "đang gửi", "sua": "anh góp ý", "duyet": "anh đã duyệt", "cho": "chờ anh duyệt", "xem": "xem thử, không cần duyệt"}
    s = f"""
XƯỞNG SẢN XUẤT (mã phiên này: {cid}). Phiên chat này làm được trọn vòng: nghĩ đề → làm bài ảnh / video → anh xem → hẹn giờ lên Facebook.
- Anh nhờ việc gì về nội dung, bài ảnh, reel, lịch đăng, chân dung khách (ICP) thì ĐỌC TRƯỚC {ROOT}/resources/luat-chung/xuong-trong-chat.md: luật, bản đồ dữ liệu, cách gọi lệnh.
{quy_dinh(cid)}
- HẸN GIỜ chỉ khi tin nhắn của anh bảo hẹn / đăng. Anh đã nói rõ thì làm luôn, không hỏi lại; thiếu trang hay giờ thì đề xuất từ `chatkit.py lich` rồi hỏi 1 câu. Duyệt bài không phải là bảo hẹn: bài đã duyệt nằm trong hàng chờ theo nhịp của trang, chỉ tự lên khi chính anh bật "Tự động đăng" ở tab Bài đăng (em không bật thay). Không đăng ngay, không gỡ bài đã lên."""
    s += f"""
- SỔ DUYỆT (tools/soduyet.py, 21/12/2026): trước khi làm lô mới ĐỌC {DIR}/_bai-hoc.md (từ khó, góp ý cũ của anh). Sửa giọng xong, trước khi báo anh: `.venv/bin/python tools/soduyet.py soat {cid} <bài>`, còn ✗ thì sửa tiếp; ? thì ghi giây cần nghe khi báo anh. Tìm ra cách đọc đúng của 1 từ thì ghi voices/cach-doc.txt sau khi anh nghe ổn. Góp ý nào cũng phải đưa bản mới vào khay (`chatkit.py them` cùng file, hoặc `sua`), không thì bài kẹt ở Đang sửa."""
    s += f"""
- Anh bấm BỎ một bài nghĩa là CHỦ ĐỀ đó viết xàm: không sửa lại bài đó, không làm đề na ná. Danh sách đề đã bỏ nằm đầu file {DIR}/_bai-hoc.md; so với các đề anh duyệt ngay ở mục kế bên để chọn đề mới."""
    if _load(cid).get("bo"):
        s += "\n- Đề anh đã bỏ ở phiên này: " + "; ".join(f"{b['id']} \"{b['t']}\"" for b in _load(cid)["bo"][-20:] if b.get("loai") != "tep")
    return s + ("\n- Khay hiện có: " + "; ".join(f"{b['id']} \"{b['t']}\" ({ten[_st(b)]}{': ' + b['gopy'] if b.get('gopy') else ''})" for b in L) if L else "")


def main() -> None:
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("viec", choices=["ds", "ve", "them", "sua", "bo", "lich", "hen", "nhip", "chay", "binhluan", "du"]); ap.add_argument("arg", nargs="*")
    for k in ("t", "cap", "cap-file", "trang", "gio", "luuy", "loi", "ngay", "so", "luc", "cach", "tu", "cua", "chuoi", "blchu", "nhom"):
        ap.add_argument("--" + k)
    ap.add_argument("--thu", action="store_true"); g = ap.add_mutually_exclusive_group(); g.add_argument("--xem", action="store_true"); g.add_argument("--dang", action="store_true")
    a = ap.parse_args()
    opt = {k: getattr(a, k) for k in ("t", "cap", "trang", "luuy", "chuoi", "blchu", "nhom") if getattr(a, k) is not None}
    if a.xem or a.dang:
        opt["kt"] = a.xem
    if a.cua is not None:
        opt["cua"] = _cua_tu_chu(a.cua)
    if a.cap_file:
        opt["cap"] = Path(a.cap_file).read_text()
    if a.gio:
        opt["at"] = _gio(a.gio)
    if a.viec == "lich":
        return print(lich(*a.arg[:1]))
    if a.viec == "chay":
        return chay()
    if a.viec == "binhluan":
        return print(_bl1(*a.arg[:2])) if len(a.arg) >= 2 else binh_luan()
    if a.viec == "du":
        print(du(a.arg[0] if a.arg else "", int(a.arg[1]) if len(a.arg) > 1 else 14)); return
    if a.viec == "nhip":
        d = {k: v for k, v in {"ngay": a.ngay, "bai": a.so, "gio": a.luc, "cach": a.cach, "tu": a.tu, "blchu": a.blchu}.items() if v is not None}
        if a.arg and d:
            luu_nhip(a.arg[0], d)
        for k, n in _nhips().items():
            if not a.arg or k == a.arg[0]:
                print(f"{TRANG[k][0]} ({k}): cứ {n['ngay']} ngày đăng {n['bai']} bài, lúc {', '.join(f'{x // 60:02d}:{x % 60:02d}' for x in _khung(n))}, từ {n['tu']}, tự động đăng {'BẬT' if n['on'] else 'tắt'}, bình luận dưới bài {'BẬT' if n['bl'] else 'tắt'}")
        return
    if not a.arg:
        ap.error("thiếu mã phiên")
    cid, r = a.arg[0], a.arg[1:]
    import chat
    if not chat.get(cid):
        raise ValueError(f"Không có phiên {cid}")
    if a.viec == "ve":
        r = [ve(cid, Path(r[0]), *r[1:2])]
        if opt:
            with _edit(cid) as J:
                _set(_get(J, r[0]), opt)
    elif a.viec == "them":
        r = them(cid, r, opt)
    elif a.viec == "sua":
        with _edit(cid) as J:
            b = _get(J, r[0])
            if _st(b) in ("ok", "dang"):
                raise ValueError("Bài đã hẹn trên Facebook, sửa ở khay không đổi được bài đã hẹn")
            _set(b, opt); b["gopy0"] = b.get("gopy") or b.get("gopy0") or ""; b["gopy"] = ""
    elif a.viec == "bo":
        b = _get(_load(cid), r[0])   # 23/12/2026: gỡ lịch YouTube / TikTok trên Buffer trước, bỏ xong là mất mã bài, không gỡ được nữa
        for p in ("yt", "tt"):
            x = b.get(p) or {}
            if x.get("st") == "xong" and x.get("buf") and x.get("at", 0) > time.time():
                import nentang
                kq = nentang.sua1(cid, b, p, 0); print(kq)
                if kq[0] != "✓":
                    raise ValueError("Chưa gỡ được lịch trên Buffer nên chưa bỏ bài")
        with _edit(cid) as J:
            J["bai"].remove(_get(J, r[0]))
    elif a.viec == "hen":
        return print("\n".join(hen(cid, r, a.loi or "", a.thu)))
    ten = {"ok": "đã hẹn", "dang": "đang gửi", "sua": "cần sửa", "duyet": "đã duyệt", "cho": "chờ duyệt", "xem": "xem thử"}
    for b in _load(cid)["bai"]:
        h = b.get("hen") or {}
        print(f"{b['id']} [{ten[_st(b)]}] {b['t']} · {b['loai']} ×{len(b['media'])} · {TRANG.get(b.get('trang'), ('chưa chọn trang',))[0]} · "
              f"{datetime.fromtimestamp(b['at'], VN).strftime('%H:%M %d/%m') if b.get('at') else 'chưa có giờ'}" + (f" · phải lên {datetime.fromtimestamp(b['cua'][0], VN):%d/%m}–{datetime.fromtimestamp(b['cua'][1], VN):%d/%m}" if b.get("cua") else "") + (f"\n    người dùng góp ý: {b['gopy']}" if b.get("gopy") else "") + (f"\n    lỗi lần hẹn trước: {h['err']}" if h.get("err") else ""))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, FileNotFoundError, RuntimeError) as e:
        sys.exit(f"✗ {e}")

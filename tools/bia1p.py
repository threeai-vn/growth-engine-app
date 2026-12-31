"""Ảnh bìa reel 1 phút làm hàng loạt: title hook + mặt anh, dùng lại khung hình thật, giữ nguyên nền phòng.
Riêng cho reel 1 phút. Bìa video dài + reel cắt từ tập làm ở Xưởng ảnh bìa (mặt lấy từ chính video).
Mặt: thả ảnh chân dung .jpg (mặt rõ, chừa trống hai bên) vào data/bia1p/khung/. Chưa có ảnh thì bìa chỉ có chữ.
Chữ: "/" xuống dòng, [cụm nhấn] nằm trong khối màu. Mọi mặt được đo và thu về cùng cỡ, nên cả lưới nhìn như một bộ.

    .venv-vi/bin/python tools/bia1p.py ve <ra.jpg> "AI THAY VIỆC / CHƯA THAY / [ĐƯỢC NGƯỜI]" [mặt]
    .venv-vi/bin/python tools/bia1p.py them <phiên chat> "HOOK / [NHẤN]" [mặt]   # thêm vào tab Ảnh bìa của phiên, anh chọn
    .venv-vi/bin/python tools/bia1p.py ds
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import sys
import threading
import unicodedata
import uuid
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
KHO = ROOT / "data/bia1p"
W, H = 1080, 1920
X0, X1, Y0 = 104, 976, 255          # vùng an toàn của reel; lưới hồ sơ cắt còn y 240–1680
LH = 1.43
DINH = 760                          # ảnh bắt đầu từ đây xuống đáy, phần trên là chữ
KHONG = "khong"                     # bìa chỉ có chữ


def MAT() -> dict[str, str]:
    """Các khung mặt chủ kênh đã thả vào data/bia1p/khung (tên file = tên hiện)."""
    L = sorted((KHO / "khung").glob("*.jpg"))
    return {f.stem: f.stem.replace("-", " ").capitalize() for f in L} or {KHONG: "Không mặt"}


# nền · chữ · khối nhấn · chữ trong khối, khối phẳng không bóng tím. Chỉ 1 kiểu: nền đen mờ dần vào ảnh như bìa reel TH10 (anh chốt 16/12, bỏ nền phẳng trắng / lime / tím)
MAU = {"muc": ("#14112B", "#FFFFFF", "#D4FF4F", "#14112B")}


@lru_cache(64)
def font(sz: int):
    f = ImageFont.truetype(str(ROOT / "data/fonts/Lexend.ttf"), sz)
    f.set_variation_by_axes([900])
    return f


def _hop(k: str, im: Image.Image) -> list[float]:
    """Ô mặt [x, y, rộng, cao] theo tỉ lệ ảnh, đo 1 lần rồi nhớ. Không thấy mặt thì coi như mặt ở giữa phía trên."""
    f, p = KHO / "khung/box.json", KHO / "khung" / f"{k}.jpg"
    B = json.loads(f.read_text()) if f.exists() else {}
    if k not in B:
        r = subprocess.run([str(ROOT / "tools/thumb_vision"), "faceimg", str(p)], capture_output=True, text=True, timeout=60).stdout if (ROOT / "tools/thumb_vision").exists() else ""
        fs = next((json.loads(x).get("faces") or [] for x in r.splitlines() if x.startswith("{")), [])
        B[k] = max((g if isinstance(g[0], (int, float)) else g[0] for g in fs), key=lambda g: g[2] * g[3]) if fs else [.35, .15, .3, .3]
        f.write_text(json.dumps(B))
    return B[k]


def mat(k: str, cao: int) -> Image.Image:
    """Khung hình thật cắt vừa phần dưới bìa: mặt ở giữa, các bìa cùng cỡ mặt."""
    if k == KHONG:
        return Image.new("RGB", (W, cao), MAU["muc"][0])
    im = Image.open(KHO / "khung" / f"{k}.jpg").convert("RGB"); x, y, w, h = _hop(k, im)[:4]
    s = max(cao / im.height, W / im.width, 430 / (w * im.width)); im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    l = max(0, min(im.width - W, round((x + w / 2) * im.width - W / 2)))
    t = max(0, min(im.height - cao, round((y - .95 * h) * im.height)))      # chừa trọn tóc
    return im.crop((l, t, l + W, t + cao))


def tach(title: str) -> list[list[tuple[str, bool]]]:
    L = []
    for d in unicodedata.normalize("NFC", title).upper().split("/"):
        r = [(s.strip("[] "), s.startswith("[")) for s in re.findall(r"\[[^\]]*\]|[^\[\]]+", d) if s.strip("[] ")]
        if r: L.append(r)
    return L


def rong(s: str, sz: int) -> float:
    return sum(font(sz).getlength(c) - .04 * sz for c in s) + .04 * sz


def viet(d, x, y, s, sz, fill):       # khít −0,04em như font brand
    for c in s:
        d.text((x, y), c, font=font(sz), fill=fill, anchor="ls"); x += font(sz).getlength(c) - .04 * sz


def _chu(d, L: list, x0: int, x1: int, y: float, sz: int, mau: str, giua: bool) -> None:
    _, chu, khoi, trong = MAU[mau]; lh = sz * LH
    for r in L:
        x, by = (x0 + x1 - dong(r, sz)) / 2 if giua else x0, y + lh * .5 + sz * .36
        for t, n in r:
            ww = rong(t, sz)
            if n:
                cao = max(sz * .98, -font(sz).getbbox(t, anchor="ls")[1] + sz * .07)      # khối ôm trọn dấu (Ỗ, Ề…), không để dấu chìm vào nền đen
                d.rounded_rectangle((x, by - cao, x + ww + sz * .36, y + lh * .5 + sz * .54), sz * .12, fill=khoi)
                viet(d, x + sz * .18, by, t, sz, trong); x += ww + sz * .36
            else: viet(d, x, by, t, sz, chu); x += ww
            x += sz * .2
        y += lh


def dong(r: list, sz: int) -> float: return sum(rong(t, sz) + (sz * .36 if n else 0) for t, n in r) + sz * .2 * (len(r) - 1)


def ve(out: Path, title: str, k: str = "", mau: str = "muc", ngang: bool = False) -> dict:
    L = tach(title)
    if not L: raise ValueError("Bìa chưa có chữ")
    k = k or next(iter(MAT()))
    if len(L) > 3: raise ValueError("Tối đa 3 dòng chữ")
    nen = MAU[mau][0]; w, h = (H, W) if ngang else (W, H)
    im = Image.new("RGB", (w, h), nen); phu = Image.new("RGB", (w, h), nen)
    if ngang and k == KHONG:
        x0, x1, y0, y1 = 96, w - 96, 90, h - 90
    elif ngang:                       # 16:9: chữ trái, mặt phải, nền đen mờ dần từ trái; góc phải dưới để trống cho thời lượng
        f = Image.open(KHO / "khung" / f"{k}.jpg").convert("RGB"); x, y, bw, bh = _hop(k, f)[:4]
        s = max(1.08 * w / f.width, 490 / (bw * f.width)); f = f.resize((round(f.width * s), round(f.height * s)), Image.LANCZOS)
        tam = 1390; l = min(round(tam - (x + bw / 2) * f.width), w - 1); l = max(l, w - f.width); t = min(0, max(h - f.height, -round((y - .95 * bh) * f.height)))
        im.paste(f, (l, t)); mep = round((x * f.width) + l); m = Image.new("L", (w, 1), 0); a0, a1 = max(l + 10, round(mep * .42)), mep + 30
        for i in range(w): m.putpixel((i, 0), 255 if i <= a0 else round(255 * max(0, 1 - (i - a0) / max(1, a1 - a0)) ** .9))
        im.paste(phu, (0, 0), m.resize((w, h))); x0, x1, y0, y1 = 96, mep - 70, 90, h - 90
    else:
        f = mat(k, H - DINH + 70); im.paste(f, (0, H - f.height)); m, y0 = Image.new("L", (1, H), 0), H - f.height
        for i in range(H): m.putpixel((0, i), 255 if i < y0 else round(255 * max(0, 1 - (i - y0) / 230) ** 1.4))
        im.paste(phu, (0, 0), m.resize((W, H))); x0, x1, y0, y1 = X0, X1, Y0, DINH - 70
    sz = 230 if ngang else 190      # chữ to nhất có thể trong vùng trống
    while sz > 60 and (max(dong(r, sz) for r in L) > x1 - x0 or len(L) * sz * LH > y1 - y0): sz -= 2
    _chu(ImageDraw.Draw(im), L, x0, x1, (h - len(L) * sz * LH) / 2 if ngang else y0, sz, mau, not ngang)   # dọc: chữ sát trên, cách đầu một khoảng thở (anh chốt 16/12)
    out.parent.mkdir(parents=True, exist_ok=True)
    t = out.with_name(f"{out.stem}.{uuid.uuid4().hex[:6]}.tmp.jpg"); im.save(t, quality=95, subsampling=0); t.replace(out)
    return {"co": sz, "dong": len(L)}


# ───────── tab Ảnh bìa trong phiên chat: mỗi hook 1 bìa, anh chọn 1 → dán vào khung đầu video dọc đã xuất
LOCK, VE, RAP = threading.RLock(), threading.Lock(), threading.Lock()
RA = PRJ.XUAT / "Ảnh bìa reel"


def anh(title: str, k: str, mau: str, ngang: bool = False) -> Path:
    """Ảnh của 1 bìa, vẽ 1 lần rồi giữ lại."""
    if k not in MAT() or mau not in MAU or len(title) > 90: raise ValueError("Bìa không hợp lệ")
    f = KHO / "anh" / (hashlib.md5(json.dumps([title, k, mau, ngang, Path(__file__).stat().st_mtime]).encode()).hexdigest()[:16] + ".jpg")
    with VE:
        if not f.exists(): ve(f, title, k, mau, ngang)
    return f


def _p(cid: str) -> Path:
    if not re.fullmatch(r"[0-9a-f]{6,20}", cid or ""): raise ValueError("Không có phiên này")
    return KHO / "phien" / f"{cid}.json"


def doc(cid: str) -> dict:
    p = _p(cid)
    d = json.loads(p.read_text()) if p.exists() else {}
    for x in d.get("list", []): x["mau"] = x["mau"] if x["mau"] in MAU else "muc"
    return {"list": [], "pick": "", **d,
            "mat": [[k, v] for k, v in MAT().items()], "mau": [[k, v[0], v[2]] for k, v in MAU.items()]}


def _ghi(cid: str, d: dict) -> dict:
    p = _p(cid); p.parent.mkdir(parents=True, exist_ok=True)
    t = p.with_suffix(f".{uuid.uuid4().hex[:6]}.tmp"); t.write_text(json.dumps({k: d[k] for k in ("list", "pick")}, ensure_ascii=False, indent=1)); t.replace(p)
    return doc(cid)


def them(cid: str, titles: list[str], k: str = "", mau: str = "") -> dict:
    """Mỗi hook 1 bìa; mặt xoay vòng để các bìa cạnh nhau không giống nhau."""
    with LOCK:
        d, M, C = doc(cid), list(MAT()), list(MAU)
        for t in titles[:30]:
            t = chia(t.strip())
            if not t: continue
            if len(t) > 90 or len(tach(t)) > 3: raise ValueError(f"Hook dài quá: {t[:40]}")
            n = len(d["list"]); d["list"].append({"id": uuid.uuid4().hex[:8], "title": t, "mat": k if k in MAT() else M[n % len(M)], "mau": mau if mau in MAU else C[n % len(C)]})
        return _ghi(cid, d)


def chia(t: str) -> str:
    """Gõ trơn cũng được: tự chia dòng cho đều, dòng cuối thành cụm nhấn."""
    t = re.sub(r"\s+", " ", t)
    if "/" in t or "[" in t: return t
    w = t.split()
    if len(w) < 2: return f"[{t}]" if t else ""
    import itertools
    n = 2 if len(t) <= 22 else 3
    best = min((c for c in itertools.combinations(range(1, len(w)), min(n, len(w)) - 1)), key=lambda c: max(len(" ".join(w[a:b])) for a, b in zip((0, *c), (*c, len(w)))))
    L = [" ".join(w[a:b]) for a, b in zip((0, *best), (*best, len(w)))]
    return " / ".join([*L[:-1], f"[{L[-1]}]"])


def sua(cid: str, i: str, x: dict) -> dict:
    with LOCK:
        d = doc(cid); it = next((o for o in d["list"] if o["id"] == i), None)
        if not it: raise ValueError("Bìa này không còn")
        if x.get("xoa"):
            d["list"].remove(it); d["pick"] = "" if d["pick"] == i else d["pick"]
        else:
            n = {**it, **{k: str(x[k]) for k in ("title", "mat", "mau") if k in x}}; n["title"] = re.sub(r"\s+", " ", n["title"]).strip()
            anh(n["title"], n["mat"], n["mau"]); it.update(n)
            if d["pick"] == i: d["pick"] = ""   # sửa bìa đã chọn thì phải chọn lại mới dán
        return _ghi(cid, d)


def luu(cid: str) -> dict:
    """Chép mọi bìa của phiên ra thư mục thành phẩm."""
    L = doc(cid)["list"]; RA.mkdir(parents=True, exist_ok=True)
    for x in L:
        for ng in (False, True): shutil.copy2(anh(x["title"], x["mat"], x["mau"], ng), RA / (re.sub(r'[\[\]:"?*<>|\\]+', "", " ".join(x["title"].replace("/", " ").split())).strip()[:70] + f" · {x['id'][:3]} · {'16x9' if ng else '9x16'}.jpg"))
    return {"n": len(L), "dir": RA.name}


def da_chon(cid: str) -> Path | None:
    d = doc(cid); x = next((o for o in d["list"] if o["id"] == d["pick"]), None)
    return anh(x["title"], x["mat"], x["mau"]) if x else None


def dan(goc: Path, bia: Path, ra: Path, ngang: bool = False) -> None:
    """Dán bìa lên 3 khung đầu rồi mờ vào video; tiếng và độ dài giữ nguyên."""
    t = ra.with_name(f".{ra.stem}.{uuid.uuid4().hex[:6]}.mp4")
    dur = lambda f: float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True).stdout or 0)
    try:
        subprocess.run(["nice", "-n", "5", "ffmpeg", "-v", "error", "-y", "-i", str(goc), "-loop", "1", "-t", "0.5", "-i", str(bia), "-filter_complex",
                        f"[1:v]scale={'1920:1080' if ngang else '1080:1920'},format=rgba,fade=t=out:st=0.1:d=0.1:alpha=1[c];[0:v][c]overlay=0:0:eof_action=pass:shortest=0[v]", "-map", "[v]", "-map", "0:a?",
                        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", str(t)], check=True, timeout=600, stdin=subprocess.DEVNULL)
        if abs(dur(t) - dur(goc)) > .3: raise RuntimeError("Dán bìa ra file lỗi, video giữ nguyên")
        t.replace(ra)
    finally: t.unlink(missing_ok=True)


def chon(cid: str, i: str, chi: str = "") -> dict:
    """Chọn 1 bìa → dán vào bản dọc + bản ngang mới nhất đã xuất (từ bản sạch, đổi bìa bao nhiêu lần cũng được). chi = chỉ dán khổ "doc" / "ngang"."""
    import chatcut
    with RAP:
        d = doc(cid); x = next((o for o in d["list"] if o["id"] == i), None)
        if not x: raise ValueError("Bìa này không còn")
        ra, O = [], chatcut.outs(cid)["list"]
        for doc_ in (True, False):
            v = next((o for o in O if o["doc"] == doc_), None)
            if not v or chi and chi != ("doc" if doc_ else "ngang"): continue
            b, f, goc = anh(x["title"], x["mat"], x["mau"], not doc_), chatcut.out_path(cid, v["id"]), KHO / "goc" / f"{v['id']}.mp4"
            if not goc.exists():
                goc.parent.mkdir(parents=True, exist_ok=True); subprocess.run(["cp", "-c", str(f), str(goc)], check=True)
            dan(goc, b, f, not doc_); shutil.copy2(b, f.with_name(f"{f.stem} · anh bia.jpg")); chatcut.out_bia(cid, v["id"]); ra.append("dọc" if doc_ else "ngang")
        with LOCK:
            d = doc(cid); d["pick"] = i; r = {**_ghi(cid, d), "video": ra}
    if not chi:
        import chatpub
        chatpub.dong_bo(cid)      # video đang ở Chờ đăng thì thay bìa ở đó luôn
    return r


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["ve"]: print(json.dumps(ve(Path(a[1]), a[2], *(a[3:5]))))
    elif a[:1] == ["them"]: print(json.dumps(them(a[1], [a[2]], *(a[3:5]))["list"][-1], ensure_ascii=False))
    else: print("mặt:", ", ".join(MAT()), "")

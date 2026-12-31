"""Bản xem trước của tệp trong khay phiên chat (21/12/2026): PDF, slide, HTML ra ảnh từng trang; Word, Excel, chữ ra trang đọc; âm thanh, video lạ ra bản nghe / xem được.
Dựng tại máy, không gửi tệp đi đâu. Kết quả: data/chat/kit-xem/<mã tệp>/xem.json + file kèm. Tệp đổi nội dung là mã đổi, tự dựng lại.

    .venv/bin/python tools/xemtep.py <tệp>      dựng (hoặc đọc bản đã dựng), in xem.json

xem.json: {k: trang | khung | tieng | phim | khong, f: [file], nhan: [tên từng trang], ghi: lưu ý, loi: vì sao không xem được, bia: file ảnh bìa}
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KHO = ROOT / "data" / "chat" / "kit-xem"
BAN = "2"   # đổi cách dựng thì tăng số này, mọi bản xem dựng lại
MAX_TRANG, MAX_DONG, MAX_CHU = 200, 500, 400_000
CHU = {".txt", ".srt", ".vtt", ".json", ".log", ".yml", ".yaml", ".xml", ".css", ".js", ".jsx", ".ts", ".py", ".sh"}
TIENG = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".aiff", ".aif", ".opus"}
PHIM = {".webm", ".mkv", ".avi", ".m4v", ".mpg", ".mpeg"}
ANH_THANG, ANH_DOI = {".gif", ".avif"}, {".heic", ".heif", ".tif", ".tiff", ".bmp", ".psd"}
CSS = """<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:22px 24px;background:#fff;color:#1b1a22;font:16px/1.65 -apple-system,"Helvetica Neue",Arial,sans-serif;overflow-wrap:anywhere}
img{max-width:100%;height:auto}h1,h2,h3{line-height:1.3}table{border-collapse:collapse;font-size:14px;overflow-wrap:normal}td,th{border:1px solid #cfccd8;padding:6px 10px;text-align:left;vertical-align:top;min-width:40px;max-width:360px}
th{background:#f1eff8}pre{white-space:pre-wrap;font:13.5px/1.6 ui-monospace,Menlo,monospace;margin:0}code{font-family:ui-monospace,Menlo,monospace}.b{overflow-x:auto;margin-bottom:28px}</style>"""


def ma(f: Path) -> str:
    s = f.stat()
    return hashlib.md5(f"{BAN}|{f}|{s.st_size}|{s.st_mtime_ns}".encode()).hexdigest()[:16]


def _pdf(f: Path, d: Path) -> dict:
    import pypdfium2 as P
    try:
        D = P.PdfDocument(str(f))
    except P.PdfiumError as e:
        raise ValueError("PDF có mật khẩu, máy không mở được" if "assword" in str(e) else "PDF hỏng, máy không đọc được") from None
    n, L = len(D), []
    for i in range(min(n, MAX_TRANG)):
        p = D[i]
        p.render(scale=min(4, 1500 / max(p.get_width(), 1))).to_pil().convert("RGB").save(d / f"{i + 1}.jpg", quality=84)
        L.append(f"{i + 1}.jpg")
    return {"k": "trang", "f": L, "ghi": f"Tệp có {n} trang, ở đây hiện {MAX_TRANG} trang đầu" if n > MAX_TRANG else ""}


def _trinh_duyet(viec):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        try:
            return viec(b)
        finally:
            b.close()


def _web(f: Path, d: Path) -> dict:
    def viec(b):
        L, cat = [], False
        for ten, w, h in (("Máy tính", 1280, 800), ("Điện thoại", 390, 844)):
            g = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1 if w > 500 else 2)
            g.goto(f.as_uri(), wait_until="load", timeout=30000); g.wait_for_timeout(1200)
            cao = g.evaluate("Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)"); cat |= cao > 8000
            g.screenshot(path=str(d / f"{len(L) + 1}.png"), full_page=True, clip={"x": 0, "y": 0, "width": w, "height": max(h, min(cao, 8000))})
            L.append(f"{len(L) + 1}.png"); g.close()
        return {"k": "trang", "f": L, "nhan": ["Máy tính", "Điện thoại"], "ghi": "Trang dài, ở đây chỉ chụp phần đầu" if cat else ""}
    return _trinh_duyet(viec)


def _svg(f: Path, d: Path) -> dict:
    def viec(b):
        g = b.new_page(viewport={"width": 1400, "height": 1000})
        (d / "v.html").write_text(f'<body style="margin:0;background:#fff"><img src="{html.escape(f.as_uri())}" style="display:block;width:1400px">')
        g.goto((d / "v.html").as_uri()); g.locator("img").screenshot(path=str(d / "1.png")); (d / "v.html").unlink()
        return {"k": "trang", "f": ["1.png"]}
    return _trinh_duyet(viec)


def _slide(f: Path, d: Path) -> dict:
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(["qlmanage", "-p", "-o", t, str(f)], capture_output=True, timeout=120)
        h = next(Path(t).glob("*.qlpreview/Preview.html"), None)
        if not h:
            raise ValueError("Máy không đọc được slide này")

        def viec(b):
            g = b.new_page(viewport={"width": 1400, "height": 1000}, device_scale_factor=2)
            g.goto(h.as_uri(), wait_until="load", timeout=60000); g.wait_for_timeout(500)
            L, S = [], g.locator("div.slide")
            for i in range(min(S.count(), MAX_TRANG)):
                S.nth(i).screenshot(path=str(d / f"{i + 1}.png")); L.append(f"{i + 1}.png")
            return L
        L = _trinh_duyet(viec)
    if not L:
        raise ValueError("Slide này không có trang nào")
    return {"k": "trang", "f": L, "ghi": "Phông chữ và hiệu ứng có thể khác PowerPoint"}


def _khung(d: Path, than: str, ghi: str = "") -> dict:
    (d / "xem.html").write_text(CSS + than)

    def chup(b):   # ảnh bìa ngoài danh sách. Tắt mã chạy và mạng: chữ trong tệp là của người khác
        c = b.new_context(viewport={"width": 640, "height": 800}, java_script_enabled=False, offline=True)
        g = c.new_page(); g.set_content(CSS + than[:200_000], wait_until="domcontentloaded"); g.screenshot(path=str(d / "bia.png"))
    try:
        _trinh_duyet(chup)
    except Exception as e:   # thiếu ảnh bìa thì vẫn đọc được
        print(f"ảnh bìa: {e!r}", file=sys.stderr)
    return {"k": "khung", "f": ["xem.html"], "ghi": ghi, "bia": "bia.png" if (d / "bia.png").exists() else ""}


def _bang(ten: str, dong: list) -> str:
    o = lambda v: html.escape("" if v is None else str(v))
    return (f"<h3>{html.escape(ten)}</h3>" if ten else "") + '<div class="b"><table>' + "".join(
        "<tr>" + "".join(f"<{'td' if i else 'th'}>{o(v)}</{'td' if i else 'th'}>" for v in r) + "</tr>" for i, r in enumerate(dong)) + "</table></div>"


def _excel(f: Path, d: Path) -> dict:
    import openpyxl
    W, s, cat = openpyxl.load_workbook(f, data_only=True, read_only=False), "", False
    for w in W.worksheets:
        L = [list(r) for r in w.iter_rows(max_row=MAX_DONG, max_col=60, values_only=True)]
        cat |= w.max_row > MAX_DONG or w.max_column > 60
        while L and all(v is None for v in L[-1]):
            L.pop()
        rong = max((i + 1 for r in L for i, v in enumerate(r) if v is not None), default=0)
        s += _bang(w.title, [r[:rong] for r in L]) if rong else f"<h3>{html.escape(w.title)}</h3><p>Trang tính trống hoặc chỉ có hình, biểu đồ.</p>"
    return _khung(d, s, (f"Mỗi trang tính hiện tối đa {MAX_DONG} dòng, 60 cột. " if cat else "") + "Biểu đồ và màu ô chỉ xem được trong Excel")


def _csv(f: Path, d: Path) -> dict:
    import csv
    import io
    L = list(csv.reader(io.StringIO(_doc(f)), delimiter="\t" if f.suffix.lower() == ".tsv" else ","))
    return _khung(d, _bang("", L[:MAX_DONG]), f"Tệp có {len(L)} dòng, ở đây hiện {MAX_DONG} dòng đầu" if len(L) > MAX_DONG else "")


def _doc(f: Path) -> str:
    b = f.read_bytes()[:MAX_CHU * 4]
    for c in ("utf-8-sig", "utf-16") if b[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig",):
        try:
            return b.decode(c)
        except UnicodeDecodeError:
            pass
    return b.decode("utf-8", "replace")


def _word(f: Path, d: Path) -> dict:
    import mammoth
    with f.open("rb") as h:
        return _khung(d, mammoth.convert_to_html(h).value, "Đọc chữ, bảng và ảnh. Cách chia trang chỉ đúng khi mở bằng Word")


def _tieng(f: Path, d: Path) -> dict:
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-filter_complex", "showwavespic=s=1000x260:colors=#b9adff", "-frames:v", "1", str(d / "song.png")], capture_output=True, timeout=120)
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-vn", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(d / "nghe.m4a")], capture_output=True, timeout=600)
    if r.returncode:
        raise ValueError("Máy không đọc được tệp âm thanh này")
    return {"k": "tieng", "f": ["nghe.m4a"], "bia": "song.png" if (d / "song.png").exists() else ""}


def _phim(f: Path, d: Path) -> dict:
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-vf", "scale='min(1280,iw)':-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", str(d / "xem.mp4")], capture_output=True, timeout=1800)
    if r.returncode:
        raise ValueError("Máy không đọc được video này")
    return {"k": "phim", "f": ["xem.mp4"], "ghi": "Bản xem nhẹ, tệp gốc giữ nguyên. Muốn đăng thì cần đổi sang mp4"}


def _iwork(f: Path, d: Path) -> dict:
    """Pages / Keynote / Numbers: trong tệp có sẵn ảnh trang đầu"""
    if f.is_file() and zipfile.is_zipfile(f):
        with zipfile.ZipFile(f) as z:
            n = z.namelist()
            if "QuickLook/Preview.pdf" in n:
                (d / "p.pdf").write_bytes(z.read("QuickLook/Preview.pdf")); r = _pdf(d / "p.pdf", d); (d / "p.pdf").unlink()
                return r
            if "preview.jpg" in n:
                (d / "1.jpg").write_bytes(z.read("preview.jpg"))
                return {"k": "trang", "f": ["1.jpg"], "ghi": "Tệp của Apple chỉ cho xem trang đầu. Cần xem đủ thì nhờ Claude xuất PDF"}
    raise ValueError("Tệp này không có sẵn ảnh xem trước")


def _dung(f: Path, d: Path) -> dict:
    s = f.suffix.lower()
    if s == ".pdf":
        return _pdf(f, d)
    if s in (".html", ".htm"):
        return _web(f, d)
    if s == ".svg":
        return _svg(f, d)
    if s in (".pptx", ".ppt"):
        return _slide(f, d)
    if s == ".docx":
        return _word(f, d)
    if s in (".doc", ".rtf", ".odt"):
        r = subprocess.run(["textutil", "-convert", "html", "-stdout", str(f)], capture_output=True, timeout=60)
        if r.returncode or not r.stdout:
            raise ValueError("Máy không đọc được tệp này")
        return _khung(d, re.sub(r"(?is)^.*?<body[^>]*>|</body>.*$", "", r.stdout.decode("utf-8", "replace")), "Chỉ xem được phần chữ")
    if s in (".xlsx", ".xlsm"):
        return _excel(f, d)
    if s in (".csv", ".tsv"):
        return _csv(f, d)
    if s in (".md", ".markdown"):
        import markdown
        t = re.sub(r"\A---\n.*?\n---\n", "", _doc(f), flags=re.S)
        return _khung(d, markdown.markdown(t, extensions=["tables", "fenced_code", "sane_lists", "nl2br"]))
    if s in CHU:
        t = _doc(f)
        return _khung(d, f"<pre>{html.escape(t[:MAX_CHU])}</pre>", "Tệp dài, ở đây chỉ hiện phần đầu" if len(t) > MAX_CHU else "")
    if s in TIENG:
        return _tieng(f, d)
    if s in PHIM:
        return _phim(f, d)
    if s in ANH_THANG:
        shutil.copy(f, d / ("1" + s)); return {"k": "trang", "f": ["1" + s]}
    if s in ANH_DOI:
        r = subprocess.run(["sips", "-s", "format", "jpeg", "-Z", "2400", str(f), "--out", str(d / "1.jpg")], capture_output=True, timeout=60)
        if r.returncode or not (d / "1.jpg").exists():
            raise ValueError("Máy không đọc được ảnh này")
        return {"k": "trang", "f": ["1.jpg"]}
    if s in (".pages", ".key", ".numbers"):
        return _iwork(f, d)
    if s == ".zip":
        with zipfile.ZipFile(f) as z:
            L = [x for x in z.infolist() if not x.is_dir() and "__MACOSX" not in x.filename]
        return _khung(d, _bang("", [["Tệp trong gói", "Dung lượng"]] + [[x.filename, f"{x.file_size / 1024:,.0f} KB"] for x in L[:MAX_DONG]]), f"Gói có {len(L)} tệp. Muốn xem từng tệp thì nhờ Claude đưa riêng vào khay")
    raise ValueError(f"Chưa xem trước được tệp {s or 'không có đuôi'}")


def _doc_san(m: str) -> dict | None:
    try:
        return json.loads((KHO / m / "xem.json").read_text())
    except (OSError, ValueError):
        return None


def dung(f: Path) -> dict:
    """dựng ngay (chờ tới khi xong). Lỗi cũng ghi lại để không dựng đi dựng lại"""
    m = ma(f)
    if (x := _doc_san(m)):
        return x
    KHO.mkdir(parents=True, exist_ok=True)
    d = Path(tempfile.mkdtemp(prefix=".dang-", dir=KHO))
    try:
        try:
            x = _dung(f, d)
        except ValueError as e:
            x = {"k": "khong", "f": [], "loi": str(e)}
        except Exception as e:
            print(f"{f}: {e!r}", file=sys.stderr)
            x = {"k": "khong", "f": [], "loi": "Máy không dựng được bản xem trước của tệp này"}
        (d / "xem.json").write_text(json.dumps(x, ensure_ascii=False))
        try:
            d.rename(KHO / m)
        except OSError:   # lượt khác vừa dựng xong cùng tệp
            x = _doc_san(m) or x
    finally:
        shutil.rmtree(d, ignore_errors=True)
    return x


_DANG: set[str] = set()
_KHOA, _LUOT = threading.Lock(), threading.Semaphore(2)   # dựng tối đa 2 tệp cùng lúc


def lay(f: Path) -> dict:
    """cho giao diện: có thì trả ngay, chưa có thì dựng ở tiến trình riêng và báo đang dựng"""
    m = ma(f)
    if (x := _doc_san(m)):
        return {**x, "ma": m}

    def chay():
        try:
            with _LUOT:
                r = subprocess.run([sys.executable, str(Path(__file__)), str(f)], capture_output=True, timeout=2400)
            if r.returncode:
                raise RuntimeError
        except Exception:   # tiến trình chết giữa chừng: ghi lỗi để không lặp mãi
            (KHO / m).mkdir(parents=True, exist_ok=True)
            (KHO / m / "xem.json").write_text(json.dumps({"k": "khong", "f": [], "loi": "Máy không dựng được bản xem trước của tệp này"}, ensure_ascii=False))
        finally:
            _DANG.discard(m)
    with _KHOA:
        if m not in _DANG:
            _DANG.add(m); threading.Thread(target=chay, daemon=True).start()
    return {"k": "cho", "f": [], "ma": m}


def tep(m: str, ten: str) -> Path | None:
    """1 file của bản xem, chỉ những file có trong xem.json"""
    x = _doc_san(m) if re.fullmatch(r"[0-9a-f]{16}", m) else None
    return KHO / m / ten if x and ten in [*x["f"], x.get("bia")] and (KHO / m / ten).is_file() else None


if __name__ == "__main__":
    print(json.dumps(dung(Path(sys.argv[1]).expanduser().resolve()), ensure_ascii=False))

"""Xưởng ảnh bìa · bước ⑤ + ⑥: chụp ảnh bìa bằng Chrome rồi qua cổng kiểm, có vòng TỰ SỬA bố cục (23/11/2026).

Từ 24/11/2026 ảnh bìa vẽ bằng tools/xuong_draw.js (cùng code với khung sửa trực tiếp trong trang), chụp qua
tools/xuong_render.html bằng Chrome headless như tools/thumbs.py compose(). Không còn render raea (raea/<slug>/thumb.tsx để lại, không dùng).

Mỗi concept: chụp PNG → tools/thumb_gate.py. Trượt bố cục ("chữ đè mặt", "chữ đủ to", "mặt trọn trong khung") thì tự sửa,
CHỈ ghi vào concept.auto (faceX, fs), tối đa 6 lượt. Phần anh đã đặt tay (concept.pin chứa "text" / "face") thì máy không động vào.
Kết quả cuối (ảnh + từng mục cổng + các lượt sửa + "ver" = bản concept đã chụp) ghi vào gate.json; trang so "ver" với concept
hiện tại để biết kết quả kiểm có còn đúng bản đang thấy không.

    python3 tools/thumb_make.py <pid> <slug> [id …]
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import thumb_gate  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PORT = int(os.environ.get("RR_PORT") or 8765)
W, H = 1280, 720
# các ô quyết định hình của bìa: gate.json ghi lại đúng bản đã chụp
VER = ["title", "lines", "face", "faceX", "faceY", "faceH", "bg", "tiles", "auto", "tx", "ty", "fs", "pin",
       "tpl", "faceStyle", "flip", "obj", "bgImg", "shade", "logos", "vien", "light", "txt", "arrow", "accent", "accentInk", "fmt", "align", "theme", "anh"]


def dims(c: dict) -> tuple[int, int]:
    """cỡ khung của 1 concept: bìa reel (khuôn frame, fmt 9:16) 1080×1920, còn lại 1280×720"""
    return (1080, 1920) if c.get("tpl") == "frame" and c.get("fmt") == "9:16" else (W, H)


def render(pid: str, slug: str, cid: str, dst: Path, port: int = PORT, scale: int = 1, sid: str = "", size: tuple[int, int] = (W, H)) -> None:
    """chụp 1 concept ra PNG 1280×720, bìa reel 1080×1920 (giống tools/thumbs.py compose)"""
    prof = ROOT / "data" / ".chrome-thumb"
    url = f"http://127.0.0.1:{port}/xuong_render.html?p={pid}&e={slug}&c={cid}" + (f"&s={sid}" if sid else "")   # sid: vẽ đúng bản đã chốt trong bộ A/B
    if dst.exists():
        dst.unlink()
    subprocess.run([CHROME, "--headless=new", f"--user-data-dir={prof}", "--hide-scrollbars", f"--window-size={size[0]},{size[1]}", f"--force-device-scale-factor={scale}", "--virtual-time-budget=8000",
                    f"--screenshot={dst}", url], capture_output=True, timeout=120)
    if not dst.exists():
        raise SystemExit(f"Chrome không chụp được concept {cid} ({url})")


def _num(*a, d=0.0):
    for v in a:
        if v is not None and v != "":
            return float(v)
    return d


def text_fs(c: dict, f: dict) -> int:
    """cỡ chữ đang dùng: auto → tay → vừa khoảng trống trái mặt (y hệt xuongLayout trong xuong_draw.js)"""
    if f.get("var"):   # mặt studio: bản theo phông
        sang = c.get("tpl") != "thp" and c.get("bg") in ("st-trang", "st-tim") or (c.get("tpl") == "st" and c.get("bg") not in ("st-den", "navy", "room"))   # khớp stK trong xuong_draw.js
        f = {**f, **(f["var"].get("trang" if sang else "den") or f["var"]["trang"])}
    a = c.get("auto") or {}
    v3 = c.get("tpl") in ("v3", "v4", "st", "thp")   # v4 "Studio" bố cục như v3
    fx, fh = _num(a.get("faceX"), c.get("faceX"), d=0.79 if v3 else 0.72), _num(a.get("faceH"), c.get("faceH"), d=0.95 if v3 else 1.1)
    tx = _num(a.get("tx"), c.get("tx"), d=52 if v3 else 56)
    bx, by, bw, bh = f.get("body") or [0.2, 0.1, 0.6, 0.9]
    b = f.get("box") or [0.35, 0.3, 0.25, 0.4]
    iw, ih = f.get("w") or 1920, f.get("h") or 1080   # ảnh chụp có kích thước riêng
    s = H * fh / (bh * ih); w = iw * s
    flip = bool(c.get("flip"))
    head = fx * W - ((1 - bx - bw / 2) if flip else (bx + bw / 2)) * w + ((1 - b[0] - b[2]) if flip else b[0]) * w
    room = head - tx - 30
    fit = min([168] + [room / (sum(len(x[0] or "") * 0.7 for x in ln) + (len(ln) - 1) * 0.155) for ln in c.get("lines") or [] if ln])
    return max(20, round(_num(a.get("fs"), c.get("fs"), d=fit if fit > 0 else 120)))


def make(tdir: Path, ids: list[str] | None = None, pid: str = "", slug: str = "") -> dict:
    tdir = tdir.resolve()
    pid, slug = pid or tdir.parent.name, slug or tdir.name
    cf = tdir / "concepts.json"
    out = tdir / "out"; out.mkdir(exist_ok=True)
    faces = {x["id"]: x for n in ("faces.json", "photos.json") if (tdir / "faces" / n).exists()
             for x in json.loads((tdir / "faces" / n).read_text()).get("faces") or []}   # khung video + ảnh chụp
    import thumb_studio
    faces.update({x["id"]: x for x in thumb_studio.studio_faces(pid)})
    faces.update({x["id"]: x for x in thumb_studio.global_faces(pid, slug)})   # 14/12: mặt của video khác dùng chung
    for c0 in json.loads(cf.read_text())["concepts"]:
        cid = c0["id"]
        if ids and cid not in ids:
            continue
        fixes = []
        for n in range(7):
            C = json.loads(cf.read_text())
            c = next(x for x in C["concepts"] if x["id"] == cid)
            png = out / f"{cid}.png"
            render(pid, slug, cid, png, size=dims(c))
            g = thumb_gate.gate(str(png), C, cid)
            bad = {x[1] for x in g if x[0] is False}
            if not bad & {"Chữ không đè mặt", "Chữ đủ to", "Mặt trọn trong khung"} or n == 6 or c.get("tpl") in ("frame", "anh"):   # ảnh làm sẵn: không tự sửa; khuôn frame: không tự dời, anh chỉnh trên khung
                break
            pin = set(c.get("pin") or [])
            if not isinstance(c.get("auto"), dict):   # trang lưu null khi anh bấm Tự căn lại
                c["auto"] = {}
            a = c["auto"]
            f = faces.get(c.get("face")) or next(iter(faces.values()), {})
            fx = _num(a.get("faceX"), c.get("faceX"), d=0.72)
            fs = text_fs(c, f) if f else 160
            can_face, can_text = "face" not in pin, "text" not in pin
            if "Chữ không đè mặt" not in bad and "Mặt trọn trong khung" in bad and can_face:   # mặt lẹm mép phải: kéo mặt vào
                a["faceX"] = round(fx - 0.03, 3); a.pop("fs", None); fixes.append(f"kéo mặt vào trong → {a['faceX']}")
            elif "Chữ không đè mặt" not in bad and "Chữ đủ to" in bad and fx < 0.76 and can_face:   # chữ nhỏ vì thiếu chỗ: dời mặt sang phải
                a["faceX"] = round(min(0.76, fx + 0.04), 3); a.pop("fs", None); fixes.append(f"dời mặt sang phải cho chữ to ra → {a['faceX']}")
            elif fs > 112 and can_text:
                a["fs"] = round(fs * 0.92); fixes.append(f"thu chữ → {a['fs']} px")
            elif fx < 0.76 and can_face:
                a["faceX"] = round(min(0.76, fx + 0.03), 3); fixes.append(f"đẩy mặt sang phải → {a['faceX']}")
            else:
                fixes.append("không tự sửa thêm: phần này anh đã đặt tay, hoặc cần ít chữ hơn / khung mặt khác"); break
            cf.write_text(json.dumps(C, ensure_ascii=False, indent=1))
        # đọc lại gate.json ngay trước khi ghi: trong lúc chụp, trang có thể đã lưu (và xoá kết quả cũ) concept khác
        res = json.loads((tdir / "gate.json").read_text()) if (tdir / "gate.json").exists() else {}
        res[cid] = {"img": f"out/{cid}.png", "t": int(time.time()), "gate": g, "fixes": fixes,
                    "pass": all(x[0] is not False for x in g), "ver": {k: c.get(k) for k in VER}}
        (tdir / "gate.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
        print(cid, "QUA" if res[cid]["pass"] else "TRƯỢT", "·", len(fixes), "lượt sửa", *(f"\n  {'✓' if x[0] else '·' if x[0] is None else '✗'} {x[1]} — {x[2]}" for x in g))
    return json.loads((tdir / "gate.json").read_text()) if (tdir / "gate.json").exists() else {}


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 2:
        sys.exit(__doc__)
    make(ROOT / "data" / "thumbs" / a[0] / a[1], a[2:] or None, a[0], a[1])

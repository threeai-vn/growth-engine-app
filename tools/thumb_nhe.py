"""Xưởng ảnh bìa · ẢNH NHẸ (25/11/2026, trang từng làm lag máy): mỗi mặt đã tách nền sinh 4 bản webp trong _nhe/:
  <tên>.webp (cao ≤ 1080, khung sửa + ảnh đăng) · <tên>-v.webp (đã in sẵn viền trắng + bóng, khỏi 12 lớp filter CSS) · <tên>-s.webp / -vs.webp (nhỏ, cho thẻ concept và ô chọn)
Chỉ làm lại bản thiếu hoặc cũ hơn ảnh gốc.   .venv-vi/bin/python tools/thumb_nhe.py <pid> | logo"""
import json, sys
from pathlib import Path
from PIL import Image, ImageFilter, ImageChops
ROOT = Path(__file__).resolve().parent.parent

def vien(im, r):
    a = im.getchannel("A").point(lambda v: 255 if v > 110 else 0); W, H = im.size; r = max(2, round(r))
    P = Image.new("L", (W + 4 * r, H + 4 * r)); P.paste(a, (2 * r, 2 * r))
    d = P
    for _ in range(r): d = d.filter(ImageFilter.MaxFilter(3))
    d = d.filter(ImageFilter.GaussianBlur(r * .75)).point(lambda v: max(0, min(255, int((v - 105) * 5.5))))   # bo tròn, hết răng cưa tóc
    box = (2 * r, 2 * r, 2 * r + W, 2 * r + H); ring = d.crop(box); bong = ImageChops.offset(d, 0, r).crop(box)
    o = Image.new("RGBA", (W, H), (20, 17, 43, 0)); o.putalpha(bong)
    w = Image.new("RGBA", (W, H), (255, 255, 255, 0)); w.putalpha(ring)
    return Image.alpha_composite(Image.alpha_composite(o, w), im)

def mot(cut: Path, bh: float):
    D = cut.parent / "_nhe"; D.mkdir(exist_ok=True); n = cut.stem
    if (D / f"{n}-vs.webp").exists() and (D / f"{n}-vs.webp").stat().st_mtime > cut.stat().st_mtime: return
    im = Image.open(cut).convert("RGBA"); im.thumbnail((1920, 1080), Image.LANCZOS)
    v = vien(im, 11 * bh * im.height / 720)
    for x, hau in ((im, ""), (v, "-v")):
        x.save(D / f"{n}{hau}.webp", quality=88, method=4)
    for x, hau in ((im, "-s"), (v, "-vs")):
        y = x.copy(); y.thumbnail((320, 180), Image.LANCZOS); y.save(D / f"{n}{hau}.webp", quality=80)
    print(n)

def main(pid):
    B = ROOT / "data" / "thumbs" / pid
    for j in [*B.glob("*/faces/faces.json"), *B.glob("*/faces/photos.json")]:
        for f in json.loads(j.read_text()).get("faces") or []:
            c = j.parent / (f.get("cut") or f["img"])
            if c.exists(): mot(c, (f.get("body") or [0, 0, 1, .9])[3])
    s = B / "_studio" / "studio.json"
    for f in (json.loads(s.read_text())["faces"] if s.exists() else []):
        for v in f["var"].values():
            if (s.parent / v["cut"]).exists(): mot(s.parent / v["cut"], v["body"][3])

if __name__ == "__main__":
    if sys.argv[1] == "logo":
        L = ROOT / "resources" / "ai-logos"; (L / "nho").mkdir(exist_ok=True)
        for p in L.glob("*.png"):
            im = Image.open(p).convert("RGBA"); im.thumbnail((96, 96), Image.LANCZOS); im.save(L / "nho" / (p.stem + ".webp"), quality=85)
    else: main(sys.argv[1])

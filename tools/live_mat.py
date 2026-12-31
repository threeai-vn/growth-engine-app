"""Mặt nạ bo góc / tròn cho khung mặt của Bàn live (22/12/2026). Chạy lại khi đổi kích thước khung: .venv/bin/python tools/live_mat.py

Cảnh lồng "Khung mặt" luôn 1920×1080, đặt vào ô w×h kiểu phủ kín (OUTER) nên phần nhìn thấy là khối giữa cảnh. Mặt nạ vẽ đúng khối đó,
bán kính chia theo tỉ lệ thu để lên hình luôn bo 26 px. Tên file <w>x<h>.png (bo góc), tron.png (tròn), khớp với maNa() trong web/src/pages/live/obs.js.
"""
import hashlib
import unicodedata
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
D, V = ROOT / "resources/live/mat", ROOT / "data/live/vien"
M = 60   # lề quanh ô mặt cho viền, bóng, thẻ tên. Trùng với LE trong obs.js
W, H, R = 1920, 1080, 26
O = [(384, 216), (480, 270), (720, 405), (344, 430), (448, 774), (1126, 633), (1040, 585),
     (364, 456), (312, 390), (280, 350), (420, 814), (392, 846), (1101, 619), (1133, 637), (1227, 690), (1274, 717)]   # dòng này: lề Vừa, Sát (LUOI)


def ve(w: int, h: int, r: float) -> Image.Image:
    s, n = max(w / W, h / H), 3   # vẽ to gấp 3 rồi thu cho mép mịn
    vw, vh = w / s, h / s
    a = Image.new("L", (W * n, H * n), 0)
    ImageDraw.Draw(a).rounded_rectangle([(W - vw) / 2 * n, (H - vh) / 2 * n, (W + vw) / 2 * n - 1, (H + vh) / 2 * n - 1], r / s * n, fill=255)
    im = Image.new("RGBA", (W, H), (255, 255, 255, 0)); im.putalpha(a.resize((W, H), Image.LANCZOS))
    return im


def man(w: int, h: int, r: int) -> Path:
    """Mặt nạ bo góc cho màn hình được chiếu (Mac, iPad): đúng cỡ nguồn, r tính theo điểm ảnh của nguồn."""
    f = V / f"man-{w}x{h}-{r}.png"
    if not f.exists():
        V.mkdir(parents=True, exist_ok=True)
        a = Image.new("L", (w * 2, h * 2), 0); ImageDraw.Draw(a).rounded_rectangle([0, 0, w * 2 - 1, h * 2 - 1], r * 2, fill=255)
        im = Image.new("RGBA", (w, h), (255, 255, 255, 0)); im.putalpha(a.resize((w, h), Image.LANCZOS))
        t = f.with_suffix(".tmp"); im.save(t, "PNG"); t.replace(f)
    return f


def vien(w: int, h: int, kieu: str, ten: str = "", nhan: str = "#D4FF4F") -> Path:
    """Viền + bóng + thẻ tên thành 1 ảnh trong suốt (ô mặt để thủng). Là ảnh đặt trong cảnh nên đi cùng nhịp với mặt; bản trang web trước đó lên trễ hơn mặt (22/12/2026)."""
    ten = unicodedata.normalize("NFC", " ".join(ten.split()))[:24]
    f = V / f"{w}x{h}-{kieu}-{hashlib.sha1(f'2|{ten}|{nhan}'.encode()).hexdigest()[:10]}.png"
    if f.exists():
        return f
    n = 3; W2, H2 = (w + 2 * M) * n, (h + 2 * M) * n; r = min(w, h) / 2 if kieu == "tron" else R
    def khoi(no: int, dy: int) -> Image.Image:
        a = Image.new("L", (W2, H2), 0)
        ImageDraw.Draw(a).rounded_rectangle([(M - no) * n, (M - no + dy) * n, (M + w + no) * n - 1, (M + h + no + dy) * n - 1], (r + no) * n, fill=255)
        return a
    im = Image.new("RGBA", (W2, H2), (0, 0, 0, 0))
    if kieu == "bo":
        im.paste((0, 0, 0, 255), mask=khoi(0, 12).filter(ImageFilter.GaussianBlur(18 * n)).point(lambda x: int(x * .6)))
    else:
        im.paste("#14112B", mask=khoi(6, 13)); im.paste(nhan, mask=khoi(6, 0))
    im.paste((0, 0, 0, 0), mask=khoi(0, 0))
    if ten:
        ft = ImageFont.truetype(str(ROOT / "data/fonts/Lexend.ttf"), 25 * n); ft.set_variation_by_axes([900])
        dai = lambda t: ft.getlength(t) - len(t) * .75 * n
        if dai(ten) > (w - 64) * n:
            while ten and dai(ten + "…") > (w - 64) * n:
                ten = ten[:-1].rstrip()
            ten += "…"
        rong = dai(ten) + 32 * n; x = (W2 - rong) / 2 if kieu == "tron" else (M + 16) * n; y = (M + h - (60 if kieu == "bo" else 30)) * n
        the = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(the)
        d.rounded_rectangle([x, y, x + rong, y + 46 * n], 13 * n, fill=(20, 17, 43, 217 if kieu == "bo" else 255))
        for i, ch in enumerate(ten):
            d.text((x + 16 * n + ft.getlength(ten[:i]) - i * .75 * n, y + 30.4 * n), ch, font=ft, fill="#fff", anchor="ls")
        im.alpha_composite(the)
    V.mkdir(parents=True, exist_ok=True); t = f.with_suffix(".tmp")
    im.resize((w + 2 * M, h + 2 * M), Image.LANCZOS).save(t, "PNG"); t.replace(f)
    return f


if __name__ == "__main__":
    D.mkdir(parents=True, exist_ok=True)
    for w, h in O:
        ve(w, h, R).save(D / f"{w}x{h}.png", optimize=True)
    ve(300, 300, 150).save(D / "tron.png", optimize=True)
    print(*sorted(f"{f.name} {f.stat().st_size // 1024}K" for f in D.glob("*.png")))

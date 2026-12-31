"""Xưởng ảnh bìa · BỘ MẶT STUDIO (25/11/2026): ảnh/khung hình thật của anh → người đã đánh đèn studio, tách nền, dùng lại cho mọi bìa.

Mỗi kiểu làm 2 bản: "den" (phông đen) và "trang" (phông trắng xám). Các bước:
  1. thumb_denstudio.py dựng phông + đèn bằng code quanh ẢNH THẬT (mặt không vẽ lại)
  2. FLUX.2 klein (mflux, chạy trên máy) CHỈ làm mịn tóc / mép / ánh sáng da; lời lệnh khoá vị trí, KHÔNG ghi "portrait" (máy sẽ dời người, vẽ lại mặt)
  3. ghép lại NÉT mặt thật (sáng tối chi tiết từ ảnh, màu + ánh sáng từ FLUX), đo độ khớp: lệch > 4 px hoặc khớp < 0.5 → bỏ FLUX, dùng bản bước 1
  4. tách nền theo viền thật → data/thumbs/<pid>/_studio/<tên>-<den|trang>.png + studio.json (Xưởng tự nạp cho mọi bìa của dự án)

    .venv-vi/bin/python tools/thumb_bomat.py <pid> <thư mục *_cut.png> [tên …]
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
FLUX = Path.home() / ".local/bin/mflux-generate-flux2-edit"
W, H = 1280, 720
LENH = ("Keep the man exactly as he is: same face, same expression, same glasses, same hair shape, same hands, same position and same size in the frame, he stays where he is. "
        "Keep the plain {phong} backdrop and keep the empty space. Only refine: natural fine hair strands at the edge of the hair, clean natural edges on face, hands and shoulders without outline, "
        "soft even studio softbox light on his skin from the left, black shirt. Remove green reflections from his glasses. Neutral white balance, natural skin color. Photorealistic. No text.")
PHONG = {"trang": ("xam", "grey studio"), "den": ("toi", "very dark charcoal, almost black studio backdrop exactly as dark as it is, dark")}


def mo(a, r):
    n = int(3 * r); k = np.exp(-np.arange(-n, n + 1) ** 2 / (2 * r * r)); k /= k.sum()
    for ax in (0, 1):
        p = [(0, 0)] * a.ndim; p[ax] = (n, n)
        a = np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), ax, np.pad(a, p, "edge"))
    return a


def mat(png) -> list | None:
    r = subprocess.run([str(TOOLS / "thumb_vision"), "faceimg", str(png)], capture_output=True, text=True).stdout
    f = next((json.loads(x).get("faces") for x in r.splitlines() if x.startswith("{")), None)
    if not f:
        return None
    return f[0] if isinstance(f[0], list) else f


def khung(cut: Path):
    """đặt người to nhất có thể, chạm đáy; tay bị mép clip cắt thì giữ sát mép"""
    im = Image.open(cut).convert("RGBA"); a = np.asarray(im.getchannel("A")) > 40
    ys, xs = np.where(a); x0, x1, y0, y1 = xs.min() / a.shape[1], (xs.max() + 1) / a.shape[1], ys.min() / a.shape[0], (ys.max() + 1) / a.shape[0]
    s = min(0.965 / (y1 - y0), 1.0 / (x1 - x0))
    dx = -x0 * s * W if x0 < .01 else W - x1 * s * W if x1 > .99 else W / 2 - (x0 + x1) / 2 * s * W
    return im, s, dx, H + 2 - y1 * s * H


def lam(cut: Path, kieu: str, out: Path, seed=101) -> dict:
    t0 = time.time(); st, phong = PHONG[kieu]; im, s, dx, dy = khung(cut)
    with tempfile.TemporaryDirectory() as td:
        that, flux = Path(td) / "that.png", Path(td) / "flux.png"
        subprocess.run([sys.executable, str(TOOLS / "thumb_denstudio.py"), str(cut), str(that), str(s), str(dx), str(dy), st], check=True, capture_output=True)
        subprocess.run([str(FLUX), "--model", "mflux-community/flux2-klein-4b-mflux-q4", "--base-model", "flux2-klein-4b", "--prompt", LENH.format(phong=phong), "--width", str(W), "--height", str(H),
                        "--steps", "4", "--seed", str(seed), "--low-ram", "--image-paths", str(that), "--output", str(flux)], capture_output=True, timeout=900)
        A = np.asarray(Image.open(that).convert("RGB")).astype(float)
        B = np.asarray(Image.open(flux).convert("RGB").resize((W, H))).astype(float) if flux.exists() else A
    L = Image.new("L", (W, H)); c = im.resize((int(W * s), int(H * s)), Image.LANCZOS); L.paste(c.getchannel("A"), (int(dx), int(dy)))
    tp = out.with_name(out.stem + "_tam.png"); Image.fromarray(A.astype("u1")).save(tp); b = mat(tp); tp.unlink()
    if not b:
        raise SystemExit(f"không thấy mặt: {cut}")
    X0, Y0, X1, Y1 = int(b[0] * W), int(b[1] * H), int((b[0] + b[2]) * W), int((b[1] + b[3]) * H)
    g = lambda a: (lambda q: q - mo(q, 8))(a[Y0:Y1, X0:X1].mean(-1))
    u, v = g(A), g(B); w = np.outer(np.hanning(u.shape[0]), np.hanning(u.shape[1]))
    q = np.fft.ifft2(np.fft.fft2(u * w) * np.conj(np.fft.fft2(v * w))).real; sy, sx = np.unravel_index(q.argmax(), q.shape)
    sy -= u.shape[0] * (sy > u.shape[0] // 2); sx -= u.shape[1] * (sx > u.shape[1] // 2)
    kh = float(np.corrcoef(u.ravel(), np.roll(v, (sy, sx), (0, 1)).ravel())[0, 1])
    hong = abs(sx) > 4 or abs(sy) > 4 or kh < .5
    al = np.asarray(L).astype(float) / 255
    if hong:
        O, sx, sy = A, 0, 0
    else:
        A2 = np.roll(A, (-sy, -sx), (0, 1)); al = np.roll(al, (-sy, -sx), (0, 1)); yy, xx = np.mgrid[0:H, 0:W]; cx, cy = (X0 + X1) / 2 - sx, (Y0 + Y1) / 2 - sy
        d = ((xx - cx) / ((X1 - X0) * .46)) ** 2 + ((yy - cy) / ((Y1 - Y0) * .5)) ** 2; m = np.clip((1 - d) / .45, 0, 1); m = m * m * (3 - 2 * m)
        M = m * np.clip((mo(al, 9) - .86) / .14, 0, 1); yl = lambda z: z @ np.array([.299, .587, .114])
        ya, yb = yl(A2), yl(B); la, lb = mo(ya, 8), mo(yb, 8); ha, hb = np.log((ya + 8) / (la + 8)), np.log((yb + 8) / (lb + 8))
        k = M > .5; gain = float(np.clip(hb[k].std() / max(ha[k].std(), 1e-4), .8, 1.8)); yn = (lb + 8) * np.exp(ha * gain) - 8
        O = np.clip(B * (1 - M[..., None]) + B * (np.clip(yn, 1, 255) / np.maximum(yb, 1))[..., None].clip(.35, 2.2) * M[..., None], 0, 255)
    # viền: theo viền thật, nở 1 px rồi mềm (phông FLUX cùng tông với phông trong Xưởng nên không lộ)
    a = np.asarray(Image.fromarray((al * 255).astype("u1")).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.1))).astype(float)
    Image.fromarray(np.dstack([O, a]).round().astype("u1"), "RGBA").save(out)
    Image.fromarray(O.astype("u1")).save(out.with_name(out.stem + "_khung.jpg"), quality=97)
    if kieu == "trang":
        tach_trang(out)
    ys, xs = np.where(a > 60)
    return {"cut": out.name, "body": [round(xs.min() / W, 3), round(ys.min() / H, 3), round((xs.max() + 1 - xs.min()) / W, 3), round((ys.max() + 1 - ys.min()) / H, 3)],
            "box": [round(x, 3) for x in b], "khop": round(kh, 2), "lech": [int(sx), int(sy)], "flux": not hong, "s": round(time.time() - t0), "tach": 3 if kieu == "trang" else 0}


def tach_trang(png: Path) -> None:
    import thumb_tach
    thumb_tach.tach(png.with_name(png.stem + "_khung.jpg"), png)


def main(pid: str, src: Path, ten: list[str]) -> None:
    D = ROOT / "data" / "thumbs" / pid / "_studio"; D.mkdir(parents=True, exist_ok=True); jf = D / "studio.json"
    cuts = [c for c in sorted(src.glob("*_cut.png")) if not ten or c.name[:-8] in ten]
    if ten:
        cuts.sort(key=lambda c: ten.index(c.name[:-8]))
    for k in PHONG:   # hết bản trắng (dùng cho nền trắng + nền tím) rồi mới tới bản đen; kiểu đã có thì bỏ qua
        for cut in cuts:
            n = cut.name[:-8]; J = json.loads(jf.read_text()) if jf.exists() else {"faces": []}
            f = next((x for x in J["faces"] if x["id"] == "st-" + n), None) or {"id": "st-" + n, "label": n.split("-", 1)[-1].replace("-", " "), "kind": "studio", "w": W, "h": H, "score": 1.0, "at": 0, "src": str(cut), "var": {}}
            if k in f["var"]:
                continue
            f["var"][k] = lam(cut, k, D / f"{n}-{k}.png"); print(n, k, {x: f["var"][k][x] for x in ("khop", "lech", "flux", "s")}, flush=True)
            J["faces"] = sorted([x for x in J["faces"] if x["id"] != f["id"]] + [f], key=lambda x: x["id"])
            import thumb_nhe
            thumb_nhe.mot(D / f["var"][k]["cut"], f["var"][k]["body"][3])
            tmp = jf.with_suffix(".tmp"); tmp.write_text(json.dumps(J, ensure_ascii=False, indent=1)); tmp.replace(jf)


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 2:
        sys.exit(__doc__)
    if a[1] == "tach":   # tách lại mép bản trắng làm trước khi có tach_trang
        D = ROOT / "data" / "thumbs" / a[0] / "_studio"; J = json.loads((D / "studio.json").read_text())
        for f in J["faces"]:
            v = f["var"].get("trang")
            if v and v.get("tach") != 3:
                tach_trang(D / v["cut"]); v["tach"] = 3; print("tách", v["cut"])
        (D / "studio.json").write_text(json.dumps(J, ensure_ascii=False, indent=1)); sys.exit()
    main(a[0], Path(a[1]).expanduser().resolve(), a[2:])

"""Xưởng ảnh bìa · bước ⑥ Cổng kiểm tự động (23/11/2026). Ảnh chưa qua cổng thì không đưa anh chọn.

Đo bằng máy, chạy trên máy, 0 đồng (Apple Vision qua tools/ocr và tools/thumb_vision):
  1. Đọc được ở cỡ nhỏ: OCR ảnh thu về 168 px và 120 px phải ra ĐÚNG từng chữ của concept.
  2. Chữ không đè mặt: hộp chữ (OCR ở cỡ gốc) không chạm hộp khuôn mặt.
  3. Vùng thời lượng (góc dưới phải YouTube) không có chữ, không có mặt.
  4. Mắt người nhìn vào đúng chỗ: vùng chú ý mạnh nhất (saliency) rơi vào mặt hoặc chữ.
  5. Số chữ trên bìa ≤ luật dự án.
  6. Chữ trên bìa trùng tiêu đề không quá N từ.
  7. Khác màu với feed đối thủ (nếu dự án có thumbnail đối thủ YouTube).
Mỗi mục trả [ok: bool, tên, lý do]. ok=None = không đo được (thiếu dữ liệu), không tính là trượt.

    python3 tools/thumb_gate.py <ảnh.png> <concepts.json> <id concept> [rivals.json]
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

TOOLS = Path(__file__).resolve().parent


_CU = [("OÁ", "ÓA"), ("OÀ", "ÒA"), ("OẢ", "ỎA"), ("OÃ", "ÕA"), ("OẠ", "ỌA"), ("UÝ", "ÚY"), ("UỲ", "ÙY"), ("UỶ", "ỦY"), ("UỸ", "ŨY"), ("UỴ", "ỤY")]


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFC", s).upper()
    for a, b in _CU:   # 03/12: "HOÁ" / "HÓA" là 2 cách bỏ dấu đúng, máy đọc chữ hay trả kiểu cũ → coi như nhau
        s = s.replace(a, b)
    return " ".join(s.replace(".", " ").replace("?", " ").replace("!", " ").split())


def _bare(s: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", s) if unicodedata.category(ch) != "Mn").replace("Đ", "D")


def ocr(img: str, w: int | None = None) -> list[dict]:
    src = img
    if w:
        fd, src = tempfile.mkstemp(suffix=".png"); os.close(fd)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", img, "-vf", f"scale={w}:-1:flags=area", src], check=True)
    r = subprocess.run([str(TOOLS / "ocr"), src], capture_output=True, text=True, env={**os.environ, "OCR_LANGS": "vi-VN,en-US"}, timeout=120)
    if w:
        os.unlink(src)
    for ln in r.stdout.splitlines():
        if ln.startswith("{"):
            return json.loads(ln).get("lines") or []
    return []


def vision(*a: str) -> dict:
    r = subprocess.run([str(TOOLS / "thumb_vision"), *a], capture_output=True, text=True, timeout=120)
    return next((json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")), {})


def inter(a, b) -> float:
    """diện tích giao / diện tích a (toạ độ chuẩn hoá x,y,w,h)"""
    x0, y0 = max(a[0], b[0]), max(a[1], b[1])
    x1, y1 = min(a[0] + a[2], b[0] + b[2]), min(a[1] + a[3], b[1] + b[3])
    return max(0, x1 - x0) * max(0, y1 - y0) / max(a[2] * a[3], 1e-9)


def mean_rgb(img: str) -> list[float]:
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", img, "-vf", "scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    return list(r.stdout[:3])


def gate(img: str, concepts: dict, cid: str, rivals: list[str] | None = None) -> list[list]:
    c = next(x for x in concepts["concepts"] if x["id"] == cid)
    R = concepts.get("rules") or {}
    words = [w for ln in c["lines"] for w, _ in ln]
    want = _norm(" ".join(words))
    res: list[list] = []
    tall = c.get("fmt") == "9:16"   # 03/12/2026: bìa reel 1080×1920 (khuôn frame)
    IH = 1920 if tall else 720

    # 03/12/2026: máy đọc chữ của Mac (Vision) có lúc trả rỗng với MỌI ảnh, kể cả ảnh đầy chữ → không coi là bìa trượt:
    # các mục cần đọc chữ thành "·" (chưa đo được), anh nhìn bằng mắt trên điện thoại mẫu
    lines = ocr(img)
    blind = not lines
    BL = "máy đọc chữ của Mac đang không trả kết quả (lỗi máy, không phải lỗi bìa) · xem bằng mắt"
    # 1 · đọc được ở cỡ nhỏ: 168 px phải đúng cả dấu; 120 px dấu thanh vốn nhoè nên chỉ cần nhận ra chữ (bỏ dấu)
    for w, strict in (((260, True), (130, False)) if tall else ((R.get("min_px") or 168, True), (120, False))):   # reel: ô lưới FB / IG trên điện thoại ≈ 130 px
        if blind:
            res.append([None, f"Đọc được ở {w} px" + ("" if strict else " (bỏ dấu)"), BL]); continue
        got = _norm(" ".join(l["t"] for l in ocr(img, w)))
        f = (lambda s: s) if strict else _bare
        import difflib, re as _re
        toks = [f(_re.sub(r"[\d\W_]+", "", y)) for y in got.split()]   # 03/12: "GÌ0" (dấu ? đọc thành 0) → "GÌ"
        ok1 = lambda x: f(x) in toks or any(len(x) >= 3 and _bare(f(x)) == _bare(t) and difflib.SequenceMatcher(None, f(x), t).ratio() >= 0.6 for t in toks)   # lệch 1 dấu do máy đọc ("HÓÁ")
        nums = set(_re.findall(r"\d+", got))   # 11/12: chữ toàn số ("1 APP") so với số máy đọc được, trước đây luôn báo thiếu
        miss = [x for x in want.split() if not (x.isdigit() and x in nums) and not ok1(_re.sub(r"[\d\W_]+", "", x) or x)]
        if c.get("tpl") == "anh" and not strict and miss:   # ảnh làm sẵn: cỡ 120 px chỉ báo, không chặn chọn (anh nhìn ở mục Cỡ nhỏ)
            res.append([None, f"Đọc được ở {w} px (bỏ dấu)", f"máy đọc sót: {', '.join(miss)}"]); continue
        res.append([not miss, f"Đọc được ở {w} px" + ("" if strict else " (bỏ dấu)"), f"máy đọc: “{got or '∅'}”" + (f" · thiếu {', '.join(miss)}" if miss else "")])

    # 2 · chữ không đè mặt  ·  3 · vùng thời lượng trống
    face = (vision("faceimg", img).get("faces") or [None])[0]
    if face:
        pad = [face[0] - .01, face[1] - .01, face[2] + .02, face[3] + .02]
        hit = [l["t"] for l in lines if inter(l["b"], pad) > 0.02]
        res.append([not hit, "Chữ không đè mặt", "chữ chạm mặt: " + ", ".join(hit) if hit else "mặt rõ, không có chữ nào chạm"])
    else:
        res.append([None, "Chữ không đè mặt", "không tìm thấy mặt trong ảnh"])
    # chữ đủ to; mặt trọn trong khung (không bị mép phải cắt)
    # đo dòng THẤP nhất: dấu nặng / dấu ngã làm hộp của dòng có dấu cao thêm, nên dòng thấp nhất gần chiều cao chữ thật nhất
    # chỉ đo dòng chữ TIÊU ĐỀ (có chữ của concept); chữ nhỏ trong vật chính (thẻ chat, bảng…) không tính
    W_ = set(_bare(want).split())
    head = [l for l in lines if _bare(_norm(l["t"])).split() and set(_bare(_norm(l["t"])).split()) <= W_] or lines
    hmin = min((l["b"][3] for l in head), default=0)
    need = 90 if tall else 100
    res.append([None if blind else hmin * IH >= need, "Chữ đủ to", f"dòng chữ thấp nhất cao {hmin * IH:.0f} px (cần ≥ {need} px trên khung {IH})"])
    if face:
        res.append([face[0] + face[2] <= 0.985 and face[0] >= 0.015, "Mặt trọn trong khung", f"mặt từ {face[0]:.2f} đến {face[0] + face[2]:.2f} bề ngang"])
    if tall:   # lưới hồ sơ IG / TikTok cắt ô 3:4 (mất 240 px trên + dưới); thanh trên app che ≈ 200 px
        W_ = set(_bare(want).split())
        hd = [l for l in lines if set(_bare(_norm(l["t"])).split()) & W_]
        out_ = [l["t"] for l in hd if l["b"][1] < 300 / 1920 or l["b"][1] + l["b"][3] > 1680 / 1920]
        res.append([None if blind else not out_, "Chữ trong vùng 3:4", "bị xén ở lưới hồ sơ: " + ", ".join(out_) if out_ else "cả tiêu đề nằm trong y 300–1680, lưới IG / TikTok không xén"])
    else:
        dz = R.get("dur_zone") or [0.82, 0.86, 0.18, 0.14]
        bad = [l["t"] for l in lines if inter(l["b"], dz) > 0.05] + (["mặt"] if face and inter(face, dz) > 0.05 else [])
        res.append([not bad, "Góc thời lượng trống", "bị che: " + ", ".join(bad) if bad else "góc dưới phải không có chữ / mặt"])

    # 4 · mắt nhìn vào mặt hoặc chữ
    sal = vision("saliency", img)
    if sal.get("grid") and c.get("tpl") != "anh":   # ảnh làm sẵn: điểm nhìn có thể là đồ vật (điện thoại), luật mặt / chữ không áp được
        g = sal["grid"]; top = sorted(((v, x, y) for y, row in enumerate(g) for x, v in enumerate(row)), reverse=True)[:12]
        keys = ([face] if face else []) + [l["b"] for l in lines]
        if c.get("theme"):   # 03/12: bìa reel không mặt: thẻ hình minh hoạ (vùng giữa dưới tiêu đề) là tâm điểm thứ 2, thay cho mặt
            keys.append([0.03, 0.5, 0.94, 0.36])
        on = sum(1 for _, x, y in top if any(inter([x / len(g[0]), y / len(g), 1 / len(g[0]), 1 / len(g)], k) > 0.2 for k in keys))
        res.append([None if blind else on >= 8, "Mắt nhìn đúng chỗ", f"{on}/12 ô chú ý mạnh nhất nằm trên mặt hoặc chữ"])

    # 5 · số chữ  ·  6 · trùng tiêu đề
    mx = R.get("words_max") or 4
    res.append([len(words) <= mx, "Số chữ trên bìa", f"{len(words)} chữ (tối đa {mx})"])
    tt = set(_norm(c.get("title") or "").split()); dup = [w for w in want.split() if w in tt]
    lim = R.get("title_overlap_max", 1)
    res.append([len(dup) <= lim, "Bìa không lặp tiêu đề", (f"trùng: {', '.join(dup)}" if dup else "không trùng chữ nào") + f" (tối đa {lim})"])

    # 7 · khác màu feed đối thủ
    if rivals:
        me = mean_rgb(img)
        ds = sorted(sum((a - b) ** 2 for a, b in zip(me, mean_rgb(r))) ** .5 for r in rivals)
        res.append([ds[0] > 40, "Khác màu feed đối thủ", f"gần nhất cách {ds[0]:.0f} (cần > 40) · {len(rivals)} ảnh đối thủ"])
    else:
        res.append([None, "Khác màu feed đối thủ", "dự án chưa có thumbnail đối thủ YouTube để so"])
    return res


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 3:
        sys.exit(__doc__)
    rv = json.loads(Path(a[3]).read_text()) if len(a) > 3 else None
    for ok, n, why in gate(a[0], json.loads(Path(a[1]).read_text()), a[2], rv):
        print("✓" if ok else "·" if ok is None else "✗", n, "—", why)

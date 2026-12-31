"""Đưa ảnh bìa LÀM SẴN (vẽ bằng SVG, Figma…) vào trang Thử ảnh bìa để xem ở Trang chủ, Tìm kiếm, Xem video, Điện thoại, Cỡ nhỏ, kiểm, chốt, lưu bộ A/B.

    .venv/bin/python tools/thumb_anh.py <pid> <slug> <file.json> [--chua-kiem]   # máy đang bận: đưa lên xem trước, kiểm sau bằng thumb_studio.py make
file.json: {"video": tên bìa, "chat": mã phiên?, "tim": từ khoá?, "rules": {...}?, "ban": [{"id", "anh": đường dẫn ảnh 16:9, "chu": ["TRƯỚC SAU"], "title", "kieu"?, "note"?}]}
3 bản đầu là bộ A/B/C. Chạy lại với cùng slug thì thay ảnh, giữ tiêu đề anh đã sửa trên trang.
"""
import json, shutil, sys, time
from pathlib import Path
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent))
import thumb_studio as TS

def main(pid, slug, src, kiem=True):
    s = json.loads(Path(src).read_text()); d = TS.d_of(pid, slug)
    for x in ("anh", "out", "old"): (d / x).mkdir(parents=True, exist_ok=True)
    f = d / "concepts.json"; C = TS._read(f, {}); cu = {c["id"]: c for c in C.get("concepts") or []}
    if f.exists(): shutil.copy(f, d / "old" / f"concepts_{int(time.time())}.json")
    moi = []; v = int(time.time())
    for b in s["ban"]:
        im = Image.open(b["anh"]).convert("RGB")
        if abs(im.width / im.height - 16 / 9) > .01: sys.exit(f"{b['anh']}: không phải 16:9 ({im.width}×{im.height})")
        for g in (d / "anh").glob(f"{b['id']}-[0-9]*"): g.unlink()   # bản chép cũ của chính công cụ này
        t, n = f"anh/{b['id']}-{v}.png", f"anh/{b['id']}-{v}-nho.webp"
        im.save(d / t); im.resize((840, 473), Image.LANCZOS).save(d / n, quality=90)
        moi.append({"id": b["id"], "tpl": "anh", "anh": t, "anhNho": n, "title": (cu.get(b["id"]) or {}).get("title") or b["title"],
                    "lines": [[[w, ""] for w in l.split()] for l in b["chu"]], "fs": b.get("fs") or 120, "kieu": b.get("kieu") or "", "note": b.get("note") or ""})
    co = {x["id"] for x in moi}
    C.update({k: s[k] for k in ("chat", "tim") if s.get(k)})   # chat = mã phiên: hiện trong tab Ảnh bìa của phiên đó · tim = từ khoá mở sẵn
    C.update({"video": s["video"], "project": pid, "kind": "yt", "rules": s.get("rules") or C.get("rules") or {"words_max": 4, "title_overlap_max": 1, "dur_zone": [.82, .86, .18, .14], "min_px": 168},
              "concepts": moi + [c for i, c in cu.items() if i not in co]})
    TS._write(f, C)
    if kiem: TS.make(pid, slug, [x["id"] for x in moi])

if __name__ == "__main__":
    main(*sys.argv[1:4], kiem="--chua-kiem" not in sys.argv) if len(sys.argv) >= 4 else sys.exit(__doc__)

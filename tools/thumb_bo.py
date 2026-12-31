"""Bộ bìa của 1 tập (03/12/2026): 1 bìa 16:9 + các bìa reel 9:16, làm hết trong Xưởng ảnh bìa (tools/thumb_studio.py).

Mỗi bìa trong bộ là 1 bìa Xưởng bình thường, slug "<tập>-<phần>" (th01-long, th01-r1 …), concepts.json ghi thêm
  bo: "<tập>", piece: "long" | "r1"…, fmt: "16:9" | "9:16", và concept dùng khuôn tpl "frame" (khung hình thật trong video).
Brief của cả bộ: data/thumbs/<pid>/_bo/<tập>/brief.json (Claude viết theo projects/<pid>/cover/prompt.md):
  {"ep": "th01", "pieces": [{"piece": "long", "hoi": "câu người xem đang tự hỏi", "variants": [{"id": "a", "kieu": "Câu hỏi", "title": "DÙNG AI / CÓ CẦN [HỌC?]"}, …]}, …]}
Khung mặt: lấy từ chính video (quét Apple Vision 1 lần, tools/vcover.py), mỗi phần chỉ lấy khung nằm trong đoạn của reel đó,
ưu tiên khung đang nói há miệng, mắt mở, nét. Chốt 1 bản (Enter trong Xưởng) → export(): chép ra thư mục thành phẩm
và remotion/public/<kit>/cover/pick-<phần>.png (khung 0 của reel dùng đúng ảnh này).

    python3 tools/thumb_bo.py init <pid> <tập>     # tạo / cập nhật bộ từ brief.json (giữ nguyên bản anh đã sửa)
    python3 tools/thumb_bo.py list <pid>
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))
import thumb_studio as TS  # noqa: E402
import vcover  # noqa: E402
import vreview  # noqa: E402

N_FACES = 12


def brief_path(pid: str, ep: str) -> Path:
    return TS.DATA / TS._slug(pid) / "_bo" / TS._slug(ep) / "brief.json"


def slug_of(ep: str, piece: str) -> str:
    return f"{TS._slug(ep)}-{TS._slug(piece)}"


def _idx(piece: str) -> int:
    return 0 if piece == "long" else int(piece[1:])


def _em(lines: list) -> float:
    """bề rộng dòng dài nhất tính theo em (khớp emOf trong tools/xuong_draw.js)"""
    return max([1.0] + [sum(len(w or "") * 0.7 for w, _ in ln) + (len(ln) - 1) * 0.22 + (0.3 if any(c == "box" for _, c in ln) else 0) for ln in lines])


def _face(pid: str, ep: str, k: dict, f: dict, d: Path, cur: bool = False) -> dict:
    """tách 1 khung 1920×1080 (+ bản nhỏ 640) từ video gốc vào faces/ của bìa"""
    t = round(f["t"], 2); n = f"t{str(t).replace('.', '_')}"
    big, small = d / f"{n}.jpg", d / f"{n}-s.jpg"
    if not big.exists():
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", str(ROOT / k["video"]), "-frames:v", "1", "-q:v", "2", str(big)], timeout=60, check=True)
    if not small.exists():
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(big), "-vf", "scale=640:-2", "-q:v", "4", str(small)], timeout=60, check=True)
    x, y, w, h = f["box"]   # Vision: gốc dưới trái → đổi sang gốc trên trái
    return {"id": n, "img": big.name, "nho": small.name, "w": 1920, "h": 1080, "box": [round(x, 4), round(1 - y - h, 4), round(w, 4), round(h, 4)],
            "at": t, "score": round(min(1, (f.get("q") or 0) * 0.6 + (f.get("eye") or 0) * 0.8), 3), "kind": "frame", **({"dang_dung": True} if cur else {})}


def _faces(pid: str, ep: str, e: dict, k: dict, piece: str, d: Path) -> list[dict]:
    i = _idx(piece)
    allf = vcover._frames(pid, ep)
    c = vcover.cands(pid, ep, i, "open", N_FACES)["list"]
    ts = [x["t"] for x in c]
    cur = (vcover._ovr(e).get(piece) or {}).get("t")
    out, seen = [], set()
    for t in ([cur] if cur is not None else []) + ts:
        f = min(allf, key=lambda f: abs(f["t"] - float(t)))
        if round(f["t"], 2) in seen:
            continue
        seen.add(round(f["t"], 2)); out.append(_face(pid, ep, k, f, d, cur is not None and abs(f["t"] - cur) < 0.13))
    return out


def init(pid: str, ep: str) -> list[str]:
    b = json.loads(brief_path(pid, ep).read_text())
    e, k = vcover._kit(pid, ep)
    if not vcover._scan_path(pid, ep).exists():
        print("quét mặt cả video (vài phút)…"); vcover.scan(pid, ep)
    out = []
    for p in b["pieces"]:
        piece = p["piece"]; slug = slug_of(ep, piece); d = TS.d_of(pid, slug)
        (d / "faces").mkdir(parents=True, exist_ok=True)
        fs = _faces(pid, ep, e, k, piece, d / "faces")
        TS._write(d / "faces" / "faces.json", {"faces": fs, "t": int(time.time())})
        fmt = "16:9" if piece == "long" else "9:16"
        cf = d / "concepts.json"; C = TS._read(cf, None) or {}
        have = {x["id"]: x for x in C.get("concepts") or []}
        cs = []
        for v in p["variants"]:
            x = have.pop(v["id"], None)
            if x is None or v.get("ep_lai"):   # bản mới (hoặc brief ghi ep_lai): mặt = khung đang dùng, không có thì khung tốt nhất; chữ theo brief
                x = {**(x or {}), "id": v["id"], "lines": vcover.parse_title(v["title"]), "title": p.get("caption") or "",
                     "face": (x or {}).get("face") or ((next((f for f in fs if f.get("dang_dung")), None) or fs[0])["id"] if fs else None)}
            x.update({"tpl": "frame", "fmt": fmt, "kieu": v.get("kieu") or x.get("kieu") or ""})   # bản đã có: giữ chữ / mặt / vị trí anh đã sửa
            if fmt == "9:16" and b.get("reel_fs") and not x.get("fs"):   # cả bộ reel chung 1 cỡ; dòng nào quá dài thì riêng bản đó nhỏ lại cho vừa 940 px
                x["fs"] = min(int(b["reel_fs"]), int(940 / _em(x["lines"])))
            cs.append(x)
        cs += list(have.values())   # bản anh tự thêm trong Xưởng (nhân bản) giữ lại
        C.update({"video": f"{e.get('name') or ep} · {'Bìa 16:9' if piece == 'long' else 'Reel ' + piece[1:]}", "kind": "frame", "bo": ep, "piece": piece, "fmt": fmt,
                  "hoi": p.get("hoi") or "", "rules": {"words_max": 7, "title_overlap_max": 99, **(C.get("rules") or {})}, "concepts": cs})
        TS._write(cf, C); out.append(slug)
        print(slug, "·", len(fs), "khung mặt ·", len(cs), "bản")
    return out


def siblings(pid: str, ep: str) -> list[dict]:
    """các bìa trong bộ, theo thứ tự long, r1, r2 … (ảnh = bìa đã chốt, chưa chốt thì bản đầu đã chụp)"""
    out = []
    for f in sorted((TS.DATA / TS._slug(pid)).glob(f"{TS._slug(ep)}-*/concepts.json")):
        c = TS._read(f, {})
        if c.get("bo") != ep:
            continue
        d = f.parent; img = None
        if (d / "cover.png").exists():
            img = f"thumbs/{d.parent.name}/{d.name}/cover.png?v={int((d / 'cover.png').stat().st_mtime)}"
        cc = next((x for x in c.get("concepts") or [] if x["id"] == c.get("pick")), (c.get("concepts") or [None])[0])
        ff = {f["id"]: f for f in TS._read(d / "faces" / "faces.json", {}).get("faces") or []}
        out.append({"slug": d.name, "piece": c.get("piece"), "fmt": c.get("fmt"), "img": img, "pick": c.get("pick"), "hoi": c.get("hoi") or "",
                    "l": "Bìa 16:9" if c.get("piece") == "long" else "Reel " + str(c.get("piece"))[1:], "c": cc,
                    "faces": [ff[cc["face"]]] if cc and cc.get("face") in ff else [], "base": f"thumbs/{d.parent.name}/{d.name}/"})
    return sorted(out, key=lambda x: _idx(x["piece"]) if x["piece"] else 99)


def export(pid: str, slug: str) -> str | None:
    """bìa vừa chốt thuộc bộ của tập → thư mục thành phẩm + remotion/public/<kit>/cover/pick-<phần>.png, rồi dựng lại data.json"""
    d = TS.d_of(pid, slug); c = TS._read(d / "concepts.json", {})
    ep, piece = c.get("bo"), c.get("piece")
    if not ep or not piece or not (d / "cover.png").exists():
        return None
    e, k = vcover._kit(pid, ep)
    i = _idx(piece)
    dst = vcover._final_file(e, i)
    shutil.copy(d / "cover.png", dst)
    kit = ROOT / k["dir"]; kit.mkdir(parents=True, exist_ok=True)
    shutil.copy(d / "cover.png", kit / f"pick-{piece}.png")
    py = ROOT / ".venv" / "bin" / "python"
    subprocess.run([str(py if py.exists() else "python3"), str(ROOT / e["edl"]), "--noprev"], cwd=str(ROOT), capture_output=True, timeout=300)
    vreview.covers_ok(pid, ep, False)   # bìa đổi → chờ anh duyệt lại
    return str(dst)


def listing(pid: str) -> list[dict]:
    base = TS.DATA / TS._slug(pid) / "_bo"
    out = []
    for f in sorted(base.glob("*/brief.json")) if base.is_dir() else []:
        ep = f.parent.name; sb = siblings(pid, ep)
        try:
            e = vreview.episode(pid, ep); st = e and vreview.get(pid, ep).get("covers_state") or ""
        except Exception:
            e, st = {}, ""
        out.append({"ep": ep, "name": (e or {}).get("name") or ep, "slugs": [x["slug"] for x in sb], "n": len(sb), "picked": sum(1 for x in sb if x["pick"]), "st": st})
    return out


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["init"] and len(a) == 3:
        init(a[1], a[2])
    elif a[:1] == ["list"] and len(a) == 2:
        print(json.dumps(listing(a[1]), ensure_ascii=False, indent=1))
    else:
        sys.exit(__doc__)

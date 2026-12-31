"""Bài ảnh 1080×1350 từ 1 file json: soát luật, vẽ theo màu và logo của dự án, ghi vào data/posts/<pid>/<slug>/.
Khuôn: tools/baianh/kit.html. Luật viết: resources/luat-chung/bai-anh.md."""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import hoso
import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
POSTS = ROOT / "data" / "posts"
LOAI = ("cover", "text", "list", "stat", "quote", "cta")
TOI_DA = {"kicker": 6, "head": 14, "sub": 20, "take": 18, "btn": 6, "big": 2}


def _chu(s) -> int:
    return len(str(s or "").replace("*", "").split())


def soat(b: dict) -> list[str]:
    e = []
    S = b.get("slides")
    if not re.fullmatch(r"[a-z0-9-]{2,60}", str(b.get("slug") or "")):
        e.append("slug chỉ gồm a-z, 0-9, dấu gạch ngang")
    if not str(b.get("caption") or "").strip():
        e.append("thiếu caption")
    if not isinstance(S, list) or not 1 <= len(S) <= 10:
        return e + ["slides cần 1 tới 10 trang"]
    for i, s in enumerate(S, 1):
        P = f"trang {i}"
        if s.get("type") not in LOAI:
            e.append(f"{P}: type phải là một trong {', '.join(LOAI)}"); continue
        if not s.get("head"):
            e.append(f"{P}: thiếu head")
        e += [f"{P}: {k} {_chu(s.get(k))} chữ, tối đa {m}" for k, m in TOI_DA.items() if _chu(s.get(k)) > m]
        if sum(map(_chu, s.get("body") or [])) > 45:
            e.append(f"{P}: đoạn thân quá 45 chữ, chuyển bớt xuống caption")
        it = s.get("items") or []
        if s["type"] in ("list", "stat") and not 2 <= len(it) <= 4:
            e.append(f"{P}: cần 2 tới 4 mục")
        for j, x in enumerate(it, 1):
            if not x.get("t") or _chu(x["t"]) > 7 or _chu(x.get("d")) > 14:
                e.append(f"{P}: mục {j} cần t (tối đa 7 chữ), d tối đa 14 chữ")
            if s["type"] == "stat" and (isinstance(x.get("v"), bool) or not isinstance(x.get("v"), (int, float)) or x["v"] < 0):
                e.append(f"{P}: mục {j} cần v là số không âm")
        if s["type"] == "stat" and not s.get("src"):
            e.append(f"{P}: có số liệu thì ghi nguồn ở src")
    if len(S) > 1 and S[0].get("type") != "cover":
        e.append("album thì trang 1 phải là cover")
    return e


def _sang(h: str) -> float:
    r = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in r]
    return .2126 * r[0] + .7152 * r[1] + .0722 * r[2]


def kenh(pid: str) -> dict:
    """tên, link, logo, màu. Màu lấy từ bộ nhận diện: màu có sắc độ rõ nhất làm màu chính, màu tối nhất làm mực."""
    c = PRJ.load(pid)
    b = c["dir"] / "brand"
    try:
        I = json.loads((b / "identity.json").read_text())
    except (OSError, ValueError):
        I = {}
    P = [x["hex"].lower() for x in I.get("palette") or [] if re.fullmatch(r"#[0-9a-fA-F]{6}", x.get("hex") or "")]
    sac = lambda h: max(r := [int(h[i:i + 2], 16) for i in (1, 3, 5)]) - min(r)
    main = max(P, key=sac, default="")
    if not main or sac(main) < 40:
        main = "#2457d6"
    ink = min(P, key=_sang, default="#15171c")
    if _sang(ink) > .1:
        ink = "#15171c"
    lg = [b / "logo.png", b / "logo.svg", b / "sources" / ((I.get("logo") or {}).get("file") or "-")]
    m = hoso.moi(pid)
    link = "" if "TODO" in m["link"] else re.sub(r"^https?://", "", m["link"]).rstrip("/")
    return {"ten": c.get("channel") or c.get("name") or pid, "link": link, "logo": next((str(f) for f in lg if f.is_file()), ""),
            "mau": {"main": main, "ink": ink, "tren": "#ffffff" if 1.05 / (_sang(main) + .05) >= 4.5 else "#15171c"}}


def ve(pid: str, b: dict) -> str:
    """Vẽ bài, trả mã bài. Sai luật hoặc chữ tràn thì ValueError và giữ nguyên bản cũ."""
    e = soat(b)
    if not e:
        with tempfile.TemporaryDirectory() as t:
            v = Path(t) / "viec.json"
            v.write_text(json.dumps({"bai": b, "kenh": kenh(pid), "out": t}, ensure_ascii=False))
            r = subprocess.run(["node", str(ROOT / "tools/baianh/render.cjs"), str(v)], capture_output=True, text=True, timeout=180)
            if r.returncode == 2:
                e = json.loads(r.stdout)
            elif r.returncode:
                raise RuntimeError((r.stderr or r.stdout or "render.cjs lỗi")[-300:])
            else:
                d = POSTS / pid / b["slug"]
                d.mkdir(parents=True, exist_ok=True)
                for f in d.glob("image*.png"):
                    f.unlink()
                for f in Path(t).glob("image-*.png"):
                    shutil.copy2(f, d / f.name)
                f = d / "post.json"
                old = json.loads(f.read_text()) if f.is_file() else {}
                f.write_text(json.dumps({**old, "kind": "anh", "format": "album" if len(b["slides"]) > 1 else "single", "title": [str(b.get("title") or b["slides"][0]["head"]).replace("*", "")],
                                         "caption": b["caption"], "spec": b, "status": "tự viết", "error": "", "approved_at": 0}, ensure_ascii=False, indent=1))
                return b["slug"]
    raise ValueError("Máy soát chặn bài, sửa rồi vẽ lại:\n- " + "\n- ".join(e))

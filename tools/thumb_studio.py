"""Xưởng ảnh bìa (23/11/2026): một luồng ảnh bìa cho MỌI video của mọi dự án, chạy trên máy, 0 đồng.

Một "bìa" = thư mục data/thumbs/<pid>/<slug>/:
  concepts.json  luật dự án + 3 concept (chữ, mặt, nền, ô icon) + nguồn (raea/edl/media) + chọn
  faces/         khung mặt máy chọn từ video (thumb_faces.py): faceN.png + faceN_cut.png + faces.json
  out/           ảnh bìa đã chụp (tools/xuong_draw.js qua Chrome, 24/11/2026; trước đó raea) · gate.json: kết quả cổng kiểm từng concept · old/: bản trước
Các bước: ① brief · ② concept · ④ nguyên liệu (mặt) · ⑤ ghép · ⑥ kiểm · ⑦ chốt. Bước ③ (nháp ảnh nền model) chỉ
dùng cho bìa vẽ nền bằng model (tools/thumbs.py); bìa có mặt thật thì bỏ qua.
Việc nặng chạy qua hàng chờ: kind "thumbface" (quét mặt) và "thumbmake" (ghép + kiểm + tự sửa).

    python3 tools/thumb_studio.py list <pid>
    python3 tools/thumb_studio.py faces <pid> <slug>
    python3 tools/thumb_studio.py make <pid> <slug> [id …]
"""
from __future__ import annotations

import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

import project as PRJ

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))
DATA = ROOT / "data" / "thumbs"
STEPS = ["brief", "concept", "faces", "make", "gate", "pick"]


def _slug(s: str) -> str:
    return re.sub(r"[^\w-]", "", str(s or ""))[:80]


def d_of(pid: str, slug: str) -> Path:
    return DATA / _slug(pid) / _slug(slug)


def _read(f: Path, dflt):
    try:
        return json.loads(f.read_text())
    except Exception:
        return dflt


def _write(f: Path, obj) -> None:
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f"{f.name}.{os.getpid()}.{time.time_ns()}.tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1)); tmp.replace(f)


def step_of(d: Path) -> str:
    """bước hiện tại của 1 bìa: bước đầu tiên chưa xong"""
    c = _read(d / "concepts.json", {})
    if not c.get("concepts"):
        return "concept"
    if any(x.get("face") for x in c["concepts"]) and not (d / "faces" / "faces.json").exists():
        return "faces"
    g = _read(d / "gate.json", {})
    if not all(x["id"] in g for x in c["concepts"]):
        return "make"
    if c.get("pick"):
        return "done"
    return "pick"


def _anh(d: Path) -> str | None:
    """ảnh nhỏ cho thanh chọn video: bìa đã chốt, chưa có thì ảnh máy vừa chụp gần nhất"""
    f = d / "cover.png"
    if not f.exists():
        f = max((d / "out").glob("*.png"), key=lambda x: x.stat().st_mtime, default=None) if (d / "out").is_dir() else None
    return f and f"thumbs/{d.parent.name}/{d.name}/{f.relative_to(d)}?v={int(f.stat().st_mtime)}"


def listing(pid: str) -> list[dict]:
    """mọi video của dự án có bìa trong Xưởng (thư mục có concepts.json), mới nhất trước"""
    base = DATA / _slug(pid)
    out = []
    for d in sorted(base.glob("*/concepts.json"), key=lambda f: -f.stat().st_mtime) if base.is_dir() else []:
        if d.parent.name.startswith("_"):   # thư mục sao lưu (_ban-cu-…), không phải bìa
            continue
        c = _read(d, {}); g = _read(d.parent / "gate.json", {})
        out.append({"slug": d.parent.name, "video": c.get("video") or d.parent.name, "kind": c.get("kind") or "raea",
                    "step": step_of(d.parent), "n": len(c.get("concepts") or []), "pass": sum(1 for v in g.values() if v.get("pass")),
                    "pick": c.get("pick"), "t": int(d.stat().st_mtime), "bo": c.get("bo"), "chat": c.get("chat"), "piece": c.get("piece"), "fmt": c.get("fmt"), "img": _anh(d.parent)})
    return out


NHAN = {"nghiem": "nghiêm", "nghiem gan": "nghiêm gần", "cuoi": "cười", "cuoi to": "cười to", "cuoi nghieng": "cười nghiêng", "nghi ngo": "nghi ngờ", "khoanh tay": "khoanh tay", "chi tay phai": "chỉ phải",
        "ngac nhien hai tay": "ngạc nhiên", "chong cam cuoi": "chống cằm", "chong cam nghiem": "suy nghĩ", "ngon cai": "ngón cái", "chi tay trai": "chỉ trái", "ha hoc": "há hốc"}


def _nhe(d: Path, rel: str, f: dict) -> dict:
    """gắn ảnh nhẹ (tools/thumb_nhe.py) nếu đã có: cut, vien (in sẵn viền trắng), nho / vnho (thẻ concept, ô chọn)"""
    c = f.get("cut") or f.get("img") or ""
    n, b = Path(c).stem, d / "_nhe"
    if not (b / f"{n}-vs.webp").exists():
        return {}
    v = int((b / f"{n}-vs.webp").stat().st_mtime)
    return {k: f"{rel}_nhe/{n}{h}.webp?v={v}" for k, h in (("cut", ""), ("vien", "-v"), ("nho", "-s"), ("vnho", "-vs"))}


def studio_faces(pid: str) -> list[dict]:
    """bộ mặt studio dùng chung của dự án (tools/thumb_bomat.py): mỗi kiểu 2 bản theo phông đen / trắng"""
    out = []
    D = DATA / _slug(pid) / "_studio"
    for f in _read(D / "studio.json", {}).get("faces") or []:
        # ?v= theo giờ sửa file: tách lại mép là trang đang mở đổi ngay, không dùng bản cũ
        f = {**f, "var": {k: {**v, "cut": f"../../_studio/{v['cut']}?v={int((D / v['cut']).stat().st_mtime)}", **_nhe(D, "../../_studio/", v)} for k, v in f["var"].items() if (D / v["cut"]).exists()}}
        k = f["var"].get("trang") or f["var"].get("den")
        if k:
            f["label"] = NHAN.get(f["label"], f["label"]); f["img"], f["box"] = k.get("nho") or k["cut"], k["box"]   # ô chọn mặt cũng dùng PNG nền trong
            out.append(f)
    return out


def global_faces(pid: str, slug: str) -> list[dict]:
    """14/12/2026 (anh): mặt của các video khác trong cùng dự án dùng chung cho mọi bìa ("làm global, video nào xài cũng được").
    Mỗi khung lấy từ faces/ của bìa khác (bìa cùng 1 tập chung 1 video → chỉ lấy 1 lần). id = "g~<bìa>~<id>", đường dẫn ảnh đi từ faces/ của bìa đang mở."""
    out, seen = [], set()
    own = _read(d_of(pid, slug) / "concepts.json", {})
    own_src = _slug(pid) + "/" + (own.get("bo") or slug)
    me = DATA / _slug(pid)
    # 14/12 (anh): dùng chung cả mặt ở bìa các dự án khác, dự án đang mở xếp trước
    files = sorted(me.glob("*/faces/faces.json")) + sorted(f for f in DATA.glob("*/*/faces/faces.json") if f.parent.parent.parent != me and not f.parent.parent.parent.name.startswith("_"))
    for f in files:
        d = f.parent.parent
        if (d.parent == me and d.name == slug) or d.name.startswith("_"):
            continue
        c = _read(d / "concepts.json", {})
        src = d.parent.name + "/" + (c.get("bo") or d.name)
        if src == own_src:
            continue
        # 14/12 (anh): chỉ lấy "hình chuẩn" = mặt đang dùng trong bản đã chốt của bìa đó, không lấy khung thô trong video (lọc thêm sau)
        dung = {x.get("face") for x in c.get("concepts") or [] if x.get("id") == c.get("pick") or x.get("id") in (c.get("pick_ab") or [])}
        for x in _read(f, {}).get("faces") or []:
            if x.get("kind") not in (None, "frame", "photo") or not x.get("img") or x.get("id") not in dung:
                continue
            k = (src, x.get("at"), x.get("img"))
            if k in seen:
                continue
            seen.add(k)
            rel = f"../../{d.name}/faces/" if d.parent == me else f"../../../{d.parent.name}/{d.name}/faces/"
            out.append({**x, "id": f"g~{d.parent.name}~{d.name}~{x['id']}", "img": rel + x["img"], "nho": rel + (x.get("nho") or x["img"]),
                        "nguon": (c.get("video") or src) + ("" if d.parent == me else f" ({d.parent.name})"),
                        "label": "mặt dùng chung · " + (c.get("video") or src), "global": True, "dang_dung": False,
                        **({"cut": rel + x["cut"]} if x.get("cut") else {})})
    return out


# 25/11/2026: xoá mặt khỏi ô chọn (chỉ ẩn, file gốc còn nguyên, bìa đang dùng không hỏng) + preset bố cục dùng chung mọi video của dự án
def _khoa(slug: str, f: dict) -> str:
    if f.get("global"):
        return f"g:{f['id']}"
    return f"st:{f['id']}" if f.get("kind") == "studio" else f"{slug}:{f['id']}:{f.get('src') or f.get('at') or ''}"   # quét lại ra khung khác thì không bị ẩn theo


def xoa_mat(pid: str, slug: str, fid: str, on: bool) -> dict:
    f = next((x for x in get(pid, slug).get("faces") or [] if x["id"] == fid), None)
    if not f:
        raise ValueError("Không có mặt này")
    # 14/12: mặt dùng chung (global) xoá 1 lần là ẩn ở mọi bìa, mọi dự án → sổ chung data/thumbs/_xoa_chung.json
    p = (DATA / "_xoa_chung.json") if f.get("global") else (DATA / _slug(pid) / "_xoa.json"); k = _khoa(_slug(slug), f)
    ls = [x for x in _read(p, []) if x != k]
    _write(p, ls + [k] if on else ls)
    return get(pid, slug)


PRE = {"name", "fx", "fy", "fh", "flip", "tpl", "bg", "faceStyle", "vien", "light", "txt", "tx", "ty", "fs", "te",
       "fmt", "faceX", "faceY", "faceH", "pinText"}   # 03/12/2026: preset khuôn frame (bìa lấy khung video, 16:9 / 9:16)


def preset(pid: str, slug: str, v: dict | None = None, xoa: str = "") -> dict:
    p = DATA / _slug(pid) / "_preset.json"; ls = _read(p, [])
    if xoa:
        ls = [x for x in ls if x["id"] != xoa]
    else:
        v = {k: x for k, x in (v or {}).items() if k in PRE}
        v["name"] = " ".join(str(v.get("name") or "").split())[:40]
        if not v["name"] or not all(isinstance(v.get(k), (int, float)) for k in ("fx", "fy", "fh", "tx", "ty", "fs", "te")):
            raise ValueError("Preset thiếu tên hoặc vị trí")
        i = next((i for i, x in enumerate(ls) if x["name"].lower() == v["name"].lower()), None)   # trùng tên = ghi đè
        v["id"] = ls[i]["id"] if i is not None else f"p{time.time_ns() // 1_000_000}"
        if i is None: ls.append(v)
        else: ls[i] = v
    _write(p, ls)
    return get(pid, slug)


def logos() -> list[dict]:
    """Bộ logo đi kèm app (resources/ai-logos). den/trang = tên file trong thư mục đó."""
    return _read(ROOT / "resources" / "ai-logos" / "logos.json", [])


def get(pid: str, slug: str) -> dict:
    d = d_of(pid, slug)
    c = _read(d / "concepts.json", None)
    if c is None:
        return {"error": "Chưa có bìa này"}
    v = int(max((p.stat().st_mtime for p in (d / "out").glob("*.png")), default=0))   # phá cache ảnh khi ghép lại
    fs = [{**f, **_nhe(d / "faces", "", f), "img": _nhe(d / "faces", "", f).get("nho") or f["img"]} for n in ("faces.json", "photos.json") for f in (_read(d / "faces" / n, {}).get("faces") or [])] + studio_faces(pid) + [{**f, "img": f["nho"]} for f in global_faces(pid, d.name)]
    an = set(_read(d.parent / "_xoa.json", [])) | set(_read(DATA / "_xoa_chung.json", []))
    return {"slug": d.name, "concepts": c, "faces": fs, "an": [f["id"] for f in fs if _khoa(d.name, f) in an], "presets": _read(d.parent / "_preset.json", []),
            "logos": logos(),
            "old": c.get("old") and f"thumbs/{d.parent.name}/{d.name}/{c['old']}",   # 28/11: ảnh bìa đang dùng trên YouTube (bản "Cũ" trong feed)
            "sets": bos(d), "gate": _read(d / "gate.json", {}), "step": step_of(d), "base": f"thumbs/{d.parent.name}/{d.name}/", "v": v,
            **(_bo_tap(pid, c) if c.get("bo") else {})}


def _bo_tap(pid: str, c: dict) -> dict:
    """03/12/2026: bìa thuộc bộ của 1 tập (tools/thumb_bo.py) → kèm các bìa cùng bộ (dải chọn phần + lưới Facebook / IG / TikTok)"""
    if c.get("rkey"):   # 03/12: bìa reel không mặt (tools/reel_cover.py): cả loạt reel đã duyệt của dự án là 1 "bộ"
        import reel_cover
        return {"bo": {"ep": "rc", "piece": c.get("piece"), "fmt": "9:16", "hoi": c.get("hoi") or "", "list": reel_cover.siblings(pid), "rc": True}}
    import thumb_bo
    return {"bo": {"ep": c["bo"], "piece": c.get("piece"), "fmt": c.get("fmt"), "hoi": c.get("hoi") or "", "list": thumb_bo.siblings(pid, c["bo"])}}


# chỉ sửa được những ô này qua giao diện (luật dự án, nguồn video sửa bằng tay trong concepts.json)
# 24/11/2026: thêm vị trí đặt tay trên khung sửa trực tiếp: tx, ty, fs (chữ), faceY (dời mặt dọc, px), pin (phần anh đã đặt tay, máy không tự sửa)
# 24/11/2026 (khuôn v3): tpl, faceStyle, flip, obj (vật chính), bgImg + shade (nền ảnh)
EDIT = {"title", "lines", "face", "faceH", "faceX", "faceY", "tx", "ty", "fs", "pin", "bg", "tiles", "auto", "note",
        "tpl", "faceStyle", "flip", "obj", "bgImg", "shade", "logos", "vien", "light", "txt", "arrow", "align", "theme", "anh", "anhNho"}


def save(pid: str, slug: str, concepts: list[dict], pick: str | None = None) -> dict:
    d = d_of(pid, slug); f = d / "concepts.json"
    c = _read(f, None)
    if c is None:
        raise ValueError("Chưa có bìa này")
    old = {x["id"]: x for x in c["concepts"]}
    keep = []
    vt = {x["id"]: i for i, x in enumerate(c["concepts"])}   # thứ tự do máy chủ giữ (A/B/C là 3 bản đầu): tab cũ lưu không xáo lại
    for x in sorted(concepts, key=lambda x: vt.get(_slug(x.get("id")), 999)):
        cid = _slug(x.get("id"))
        if not cid or (cid not in old and any(y["id"] == cid for y in c.get("xoa") or [])):   # tab cũ lưu đè không được làm sống lại bản đã xoá
            continue
        base = dict(old.get(cid) or {"id": cid})
        base.update({k: v for k, v in x.items() if k in EDIT})
        keep.append(base)
    co = {k["id"] for k in keep}
    keep = sorted(keep + [x for x in c["concepts"] if x["id"] not in co], key=lambda x: vt.get(x["id"], 999))   # tab mở từ trước khi có bản mới: không gửi lên thì giữ nguyên (xoá đi qua xoa_ban)
    (d / "old").mkdir(exist_ok=True)
    shutil.copy(f, d / "old" / f"concepts_{int(time.time())}.json")   # giữ bản trước, không mất gì khi sửa nhầm
    c["concepts"] = keep
    if pick is not None:
        c["pick"] = pick or None
    _write(f, c)
    g = _read(d / "gate.json", {})   # concept đổi chữ / mặt thì kết quả kiểm cũ không còn đúng
    for x in keep:
        if x["id"] in g and any((old.get(x["id"]) or {}).get(k) != x.get(k) for k in EDIT - {"note"}):
            g.pop(x["id"])
    _write(d / "gate.json", g)
    return get(pid, slug)


def xoa_ban(pid: str, slug: str, cid: str, on: bool) -> dict:
    """25/11/2026: xoá / lấy lại 1 bản bìa (A, B, C…). Bản xoá nằm ở concepts.json → xoa, kèm chỗ đứng cũ."""
    d = d_of(pid, slug); f = d / "concepts.json"; c = _read(f, None)
    if c is None:
        raise ValueError("Chưa có bìa này")
    ls, bin_ = c["concepts"], c.get("xoa") or []
    if on:
        i = next((i for i, x in enumerate(ls) if x["id"] == cid), None)
        if i is None:
            raise ValueError("Không có bản này")
        if c.get("pick") == cid:
            raise ValueError("Bản này đang là bìa đã chốt, chốt bản khác rồi hãy xoá")
        if len(ls) < 2:
            raise ValueError("Phải còn ít nhất một bản")
        bin_ = [*bin_, {**ls.pop(i), "_i": i}]
    else:
        x = next((x for x in bin_ if x["id"] == cid), None)
        if x is None:
            raise ValueError("Không có bản này trong phần đã xoá")
        bin_ = [y for y in bin_ if y["id"] != cid]
        ls.insert(min(x.get("_i", len(ls)), len(ls)), {k: v for k, v in x.items() if k != "_i"})
    (d / "old").mkdir(exist_ok=True)
    shutil.copy(f, d / "old" / f"concepts_{int(time.time())}.json")
    c["concepts"], c["xoa"] = ls, bin_
    _write(f, c)
    return get(pid, slug)


# ---- 25/11/2026 · bộ A/B: 3 bản đầu dải = A, B, C; lưu một lần ra 3 ảnh 4K + tiêu đề (đúng luật Test & compare của YouTube: tối đa 3 bản)
AB_OUT = PRJ.XUAT / "Ảnh bìa A-B"


def ban(pid: str, slug: str, do: str, cid: str, to: int = 0, tu: dict | None = None) -> dict:
    """đổi chỗ / nhân bản / lấy bản trong bộ đã lưu về sửa tiếp"""
    d = d_of(pid, slug); f = d / "concepts.json"; c = _read(f, None)
    if c is None:
        raise ValueError("Chưa có bìa này")
    ls = c["concepts"]; i = next((i for i, x in enumerate(ls) if x["id"] == cid), None)
    if do == "swap":
        if i is None or not 0 <= to < len(ls):
            raise ValueError("Không có bản này")
        ls[i], ls[to] = ls[to], ls[i]
    else:
        src = tu or (ls[i] if i is not None else None)
        if src is None:
            raise ValueError("Không có bản này")
        ls.insert(max(0, min(to, len(ls))), {**{k: v for k, v in json.loads(json.dumps(src)).items() if k in EDIT}, "id": f"v{time.time_ns() // 1_000_000}"})
    (d / "old").mkdir(exist_ok=True)
    shutil.copy(f, d / "old" / f"concepts_{int(time.time())}.json")
    _write(f, c)
    return get(pid, slug)


def _bo(pid: str, slug: str, sid: str) -> Path:
    p = d_of(pid, slug) / "ab" / _slug(sid) / "set.json"
    if not _slug(sid) or not p.exists():
        raise ValueError("Không có bộ này")
    return p


def bos(d: Path) -> list[dict]:
    return sorted((x for x in (_read(p, None) for p in d.glob("ab/*/set.json")) if x), key=lambda x: -x["t"])


def bo_moi(pid: str, slug: str, ids: list[str]) -> str:
    """chốt lại đúng 3 bản đang thấy (chép cả thông số), ảnh chụp sau ở hàng chờ"""
    d = d_of(pid, slug); c = _read(d / "concepts.json", {}); by = {x["id"]: x for x in c.get("concepts") or []}
    ids = list(dict.fromkeys(i for i in ids if i in by))
    if not 2 <= len(ids) <= 3:
        raise ValueError("Một bộ A/B cần 2 hoặc 3 bản")
    n = 1 + max((x["n"] for x in bos(d) + [y for y in (_read(p, None) for p in d.glob("ab_xoa/*/set.json")) if y]), default=0)
    sid = f"b{time.time_ns() // 1_000_000}"
    _write(d / "ab" / sid / "set.json", {"id": sid, "n": n, "t": int(time.time()), "st": "dang",
           "v": [{"k": "ABC"[i], "c": by[x], "title": by[x].get("title") or ""} for i, x in enumerate(ids)]})
    return sid


def _sach(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", s)).strip()[:70]


def bo_chup(pid: str, slug: str, sid: str) -> None:
    import subprocess

    import thumb_gate
    import thumb_make
    p = _bo(pid, slug, sid); s = _read(p, {}); C = _read(d_of(pid, slug) / "concepts.json", {})
    try:
        for v in s["v"]:
            png = p.parent / f"{v['k']}.png"
            thumb_make.render(pid, slug, v["c"]["id"], png, scale=3, sid=sid)   # 3840×2160, cỡ YouTube khuyên dùng
            for w, dst, fmt in ((1280, f"{v['k']}_1280.png", "png"), (640, f"{v['k']}.jpg", "jpeg")):
                subprocess.run(["sips", "-s", "format", fmt, "--resampleWidth", str(w), str(png), "--out", str(p.parent / dst)], capture_output=True, timeout=60, check=True)
            try:   # cổng kiểm chỉ để ghi chú, không chặn lưu và KHÔNG tự sửa: ảnh lưu phải đúng bản anh thấy
                g = thumb_gate.gate(str(p.parent / f"{v['k']}_1280.png"), {**C, "concepts": [v["c"]]}, v["c"]["id"])
                v["bad"] = [f"{x[1]}: {x[2]}" for x in g if x[0] is False]
            except Exception as e:   # noqa: BLE001
                v["bad"] = None; print("cổng kiểm lỗi:", e, flush=True)
        out = AB_OUT / f"{_sach(C.get('video') or slug)} ({_slug(slug)})" / f"Bộ {s['n']}"
        s["dir"] = str(out); _ra(s, p)
        s.update(st="xong", dir=str(out)); s.pop("err", None)
    except BaseException as e:   # noqa: BLE001   render dùng SystemExit
        s.update(st="loi", err=f"{type(e).__name__}: {str(e)[:160]}")
    now = _read(p, {})   # trong lúc chụp anh có thể đã ghi kết quả
    _write(p, {**now, **{k: s[k] for k in ("st", "dir", "err", "v") if k in s}, **({} if "err" in s else {"err": None})})


def _ra(s: dict, p: Path) -> None:
    """chép 1 bộ ra thư mục thành phẩm"""
    out = Path(s["dir"]); out.mkdir(parents=True, exist_ok=True)
    for v in s["v"]:
        shutil.copy2(p.parent / f"{v['k']}.png", out / f"{v['k']}.png")
    (out / "Tiêu đề.txt").write_text("\n".join(f"{v['k']}: {v['title']}" for v in s["v"]) + "\n")


def _don(s: dict) -> None:
    """dọn thư mục thành phẩm của 1 bộ: chỉ xoá đúng file app đã chép ra, file anh tự bỏ thêm thì để nguyên"""
    out = Path(s.get("dir") or "")
    if not s.get("dir") or AB_OUT not in out.parents or out.is_symlink() or not out.is_dir():
        return
    for n in [f"{v['k']}.png" for v in s["v"]] + ["Tiêu đề.txt"]:
        (out / n).unlink(missing_ok=True)
    for d in (out, out.parent, AB_OUT):   # thư mục trống (bỏ qua .DS_Store) thì dọn luôn
        if {x.name for x in d.iterdir()} - {".DS_Store"}:
            break
        (d / ".DS_Store").unlink(missing_ok=True); d.rmdir()


def bo_sua(pid: str, slug: str, sid: str, do: str, body: dict) -> dict:
    d = d_of(pid, slug)
    if do == "lay":   # lấy lại bộ đã xoá
        a = d / "ab_xoa" / _slug(sid)
        if not (a / "set.json").exists():
            raise ValueError("Không có bộ này")
        (d / "ab").mkdir(exist_ok=True); a = a.rename(d / "ab" / a.name)
        s = _read(a / "set.json", {})
        if s.get("st") == "xong" and s.get("dir"):
            _ra(s, a / "set.json")
        return get(pid, slug)
    p = _bo(pid, slug, sid); s = _read(p, {})
    if do == "xoa":   # 25/11 (anh chốt): xoá là xoá cả ảnh ở thư mục thành phẩm; kho giữ 1 ngày để Hoàn tác rồi bỏ hẳn
        bin_ = d / "ab_xoa"; bin_.mkdir(exist_ok=True)
        for x in bin_.iterdir():
            if (x / "set.json").exists() and time.time() - _read(x / "set.json", {}).get("xoa_t", time.time()) > 86400:
                shutil.rmtree(x, ignore_errors=True)
        s["xoa_t"] = int(time.time()); _write(p, s); p.parent.rename(bin_ / p.parent.name); _don(s)
    elif do == "ket":   # kết quả YouTube trả: thắng / như nhau / chưa rõ + % thời lượng xem từng bản
        ks = {v["k"] for v in s["v"]}; w = body.get("win")
        if w not in ks | {"nhau", "chua", None}:
            raise ValueError("Kết quả không hợp lệ")
        s["win"] = w
        pt = body.get("pct") or {}
        s["pct"] = {k: max(0, min(100, float(pt[k]))) for k in ks if isinstance(pt.get(k), (int, float))}
        _write(p, s)
    elif do == "bia":   # đặt 1 bản trong bộ làm bìa chính (cover.png)
        k = str(body.get("k") or "")
        if s.get("st") != "xong" or not any(v["k"] == k for v in s["v"]):
            raise ValueError("Bản này chưa có ảnh")
        shutil.copy(p.parent / f"{k}_1280.png", d / "cover.png")
        c = _read(d / "concepts.json", {}); cid = next(v["c"]["id"] for v in s["v"] if v["k"] == k)
        c["pick"] = cid; c["pick_ab"] = {"id": sid, "k": k}; c["picked_at"] = time.strftime("%Y-%m-%d %H:%M"); _write(d / "concepts.json", c)
    elif do == "sua":   # chép bản trong bộ thành một bản nháp mới ở cuối dải
        v = next((v for v in s["v"] if v["k"] == body.get("k")), None)
        if not v:
            raise ValueError("Không có bản này")
        return ban(pid, slug, "dup", "", 9999, v["c"])
    elif do == "mo":
        import subprocess
        out = Path(s.get("dir") or "")
        if not s.get("dir") or not out.is_dir():   # anh đã dọn thư mục thành phẩm: chép lại từ kho
            if s.get("st") != "xong":
                raise ValueError("Bộ này chưa chụp xong")
            _ra(s, p)
        subprocess.run(["open", str(out)], timeout=15)
    else:
        raise ValueError("Thao tác không hợp lệ")
    return get(pid, slug)


def faces(pid: str, slug: str) -> None:
    import thumb_faces
    d = d_of(pid, slug); c = _read(d / "concepts.json", {})
    src = c.get("source") or {}
    edl = _read(ROOT / src["edl"], {})
    edl = edl.get("main", {}).get("edl", edl) if isinstance(edl, dict) else edl
    thumb_faces.pick(edl, ROOT / src["media"], d / "faces", int(src.get("faces") or 8))
    nhe(pid)


def nhe(pid: str) -> None:
    import subprocess
    subprocess.run(["nice", "-n", "15", str(ROOT / ".venv-vi/bin/python"), str(TOOLS / "thumb_nhe.py"), _slug(pid)], timeout=900)


def make(pid: str, slug: str, ids: list[str] | None = None) -> None:
    import thumb_make   # 24/11/2026: chụp bằng Chrome qua tools/xuong_render.html (cùng bộ vẽ với trang), không render raea nữa
    thumb_make.make(d_of(pid, slug), ids or None, pid, slug)


def pick(pid: str, slug: str, cid: str) -> str:
    """chốt concept: chép ảnh ra cover.png (bản dùng để đăng) và ghi vào concepts.json"""
    d = d_of(pid, slug)
    g = _read(d / "gate.json", {}).get(cid)
    if not g or not g.get("pass"):
        raise ValueError("Concept này chưa qua cổng kiểm")
    if not (d / "out" / f"{cid}.png").exists():   # 03/12: ảnh đã kiểm bị mất (2 lần kiểm chồng nhau) → chụp + kiểm lại rồi mới chốt
        make(pid, slug, [cid])
        g = _read(d / "gate.json", {}).get(cid)
        if not g or not g.get("pass") or not (d / "out" / f"{cid}.png").exists():
            raise ValueError("Chụp lại bìa không đạt cổng kiểm, bấm Duyệt lại")
    shutil.copy(d / "out" / f"{cid}.png", d / "cover.png")
    c = _read(d / "concepts.json", {}); c["pick"] = cid; c.pop("pick_ab", None); c["picked_at"] = time.strftime("%Y-%m-%d %H:%M"); _write(d / "concepts.json", c)
    if c.get("rkey"):   # bìa reel không mặt: dán vào 3 khung đầu của MP4 (khung đầu = ảnh bìa khi tải hàng loạt)
        import reel_cover
        reel_cover.stamp(pid, c["rkey"])
    elif c.get("bo"):   # bìa của tập Remotion: chép ra thư mục thành phẩm + khung 0 của reel
        import thumb_bo
        thumb_bo.export(pid, d.name)
    return str(d / "cover.png")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["list"] and len(a) >= 2:
        print(json.dumps(listing(a[1]), ensure_ascii=False, indent=1))
    elif a[:1] == ["faces"] and len(a) >= 3:
        faces(a[1], a[2]); print("ok")
    elif a[:1] == ["make"] and len(a) >= 3:
        make(a[1], a[2], a[3:]); print("ok")
    else:
        sys.exit(__doc__)

"""Video xuất từ phiên chat → hàng Chờ đăng (16/12/2026, anh chốt: đã xuất = đã duyệt = chờ đăng, anh đăng tay và chép caption).

Bản dọc  → Video ngắn · Chờ đăng   (tools/ep_shorts.py, key ep_<dự án>_chat-<phiên>_r1, duyệt sẵn)
Bản ngang → Đăng video dài          (tools/vlong.py: duyệt video + bìa + chữ xong thì sang Kênh đăng)
Mỗi phiên là 1 "tập" id chat-<phiên>, ghi ở data/chatpub/_tap/<dự án>.json; tools/project.py ghép vào vlog.episodes lúc đọc (không đụng project.json).
Caption: bản ghi bằng lệnh `chu`, không có thì lấy **Tiêu đề** / **Mô tả** Claude viết gần nhất trong phiên; cũng không có thì máy viết (tools/publish.py).
KHÔNG đăng gì ra ngoài.

    python3 tools/chatpub.py chu <phiên> <file.json>    # {"title": "…", "description": "… #tag", "tags": ["cụm tag YouTube"]}
    python3 tools/chatpub.py xep <phiên> [dự án]        # đưa bản mới nhất vào Chờ đăng
    python3 tools/chatpub.py xem <phiên>
"""
from __future__ import annotations

import fcntl
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
for _p in (str(ROOT), str(ROOT / "tools")):
    if _p not in sys.path:
        sys.path.insert(0, _p)
import project as PRJ  # noqa: E402

D = ROOT / "data/chatpub"


@contextmanager
def _lock():
    D.mkdir(parents=True, exist_ok=True)
    with open(D / ".lock", "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def _p(cid: str) -> Path:
    if not re.fullmatch(r"[0-9a-f]{6,20}", cid or ""):
        raise ValueError("Không có phiên này")
    return D / f"{cid}.json"


def _read(cid: str) -> dict:
    try:
        return json.loads(_p(cid).read_text())
    except FileNotFoundError:
        return {}


def _w(p: Path, d) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    t = p.with_name(f"{p.stem}.{time.time_ns()}.tmp"); t.write_text(json.dumps(d, ensure_ascii=False, indent=1)); t.replace(p)


def _tap(pid: str, ep: str, e: dict | None) -> None:
    p = D / "_tap" / f"{pid}.json"
    L = [x for x in (json.loads(p.read_text()) if p.exists() else []) if x["id"] != ep]
    _w(p, L + ([e] if e else []))


# ───────── caption
def _trong_phien(cid: str) -> dict:
    """Tiêu đề + mô tả Claude viết gần nhất, ở phiên quay hoặc phiên dựng riêng."""
    import chat
    import chatcut
    M = [m for c in {cid, (chatcut._read().get(cid) or {}).get("chat") or cid} for m in (chat.get(c) or {}).get("msgs") or [] if m.get("role") == "assistant"]
    for m in sorted(M, key=lambda m: -(m.get("t") or 0)):
        t = re.search(r"\*\*Tiêu đề[^*\n]*\*\*:?[ \t]*(.+)", m.get("text") or "")
        d = re.search(r"\*\*Mô tả[^*\n]*\*\*:?[ \t]*\n+((?:[ \t]*>.*\n?)+)", m.get("text") or "")
        if t and d:
            return {"title": re.sub(r"[*`\"“”]", "", t[1]).strip().rstrip("."), "description": re.sub(r"(?m)^[ \t]*> ?", "", d[1]).strip(), "tags": []}
    return {}


def chu(cid: str) -> dict:
    return _read(cid).get("chu") or _trong_phien(cid)


def ghi_chu(cid: str, v: dict) -> dict:
    c = {"title": str(v.get("title") or "").strip()[:200], "description": str(v.get("description") or "").strip()[:5000], "tags": [str(x).strip() for x in v.get("tags") or chu(cid).get("tags") or [] if str(x).strip()][:12]}
    if not c["title"] or not c["description"]:
        raise ValueError("Cần đủ tiêu đề và mô tả")
    with _lock():
        _w(_p(cid), {**_read(cid), "chu": c})
    return xep(cid) if _read(cid).get("pid") else state(cid)


def _kit(pid: str, c: dict) -> dict:
    """Caption → Bộ đăng đúng chiến lược tag của dự án."""
    import publish
    ht = re.findall(r"#\w+", c["description"]); low = [h.lower() for h in ht]; s = publish.strategy(pid) or {}
    pil = next((p["id"] for p in s.get("pillars") or [] if p["tag"].lower() in low), "")
    brd = next((b["tag"] for b in s.get("broad") or [] if b["tag"].lower() in low), "")
    body = re.sub(r"(?:\s*#\w+)+\s*$", "", c["description"]).strip()
    return {**publish._build(pid, c["title"], body, c.get("tags") or ([] if s else [h[1:] for h in ht]), pil, brd), "edited": True}


# ───────── xếp / rút
def du_an(cid: str) -> str:
    """Kênh hợp lý nhất khi anh chưa chọn: dự án của phiên, không có thì dự án mặc định."""
    import chat
    p = (chat.get(cid) or {}).get("pid")
    return p if p in PRJ.ids() else PRJ.DEFAULT


def _khoa(pid: str, cid: str) -> str:
    import ep_shorts
    return ep_shorts.key_of(pid, f"chat-{cid}", "01")


def _da_len(pid: str, cid: str) -> bool:
    import studio
    k = _khoa(pid, cid)
    return bool(studio.used_info(k) or studio._sched(k) or _dai_da_len(pid, cid))


def _dai_da_len(pid: str, cid: str) -> bool:
    import dist
    return any(i.startswith(f"f:chat-{cid}:") and any((x or {}).get("state") in dist.ST_DONE for x in v.values() if isinstance(x, dict)) for i, v in dist._read(pid).items() if isinstance(v, dict))


def _bo_reel(pid: str, cid: str) -> None:
    import radar
    import studio
    k = _khoa(pid, cid)
    if (studio.CLONE / k).is_dir():
        shutil.rmtree(studio.CLONE / k)   # chỉ là bản sao để đăng, file gốc vẫn ở thư mục thành phẩm
        radar.update_db(lambda db: db["videos"].pop(k, None))


def rut(cid: str) -> dict:
    """Rút khỏi Chờ đăng. File thành phẩm giữ nguyên."""
    with _lock():
        s = _read(cid); pid = s.get("pid")
        if pid:
            if _da_len(pid, cid):
                raise ValueError("Video này đã đăng hoặc đã hẹn giờ, không rút được")
            _bo_reel(pid, cid); _tap(pid, f"chat-{cid}", None)
            shutil.rmtree(D / cid, ignore_errors=True)
            (ROOT / "data/review" / pid / f"chat-{cid}.json").unlink(missing_ok=True)
            _w(_p(cid), {k: v for k, v in s.items() if k not in ("pid", "ghi")})
    return state(cid)


def xep(cid: str, pid: str = "") -> dict:
    """Đưa bản dọc + bản ngang MỚI NHẤT vào Chờ đăng. Gọi lại bao nhiêu lần cũng được: đổi bìa, xuất lại, sửa caption."""
    import chatcut
    import ep_shorts
    import publish
    import studio
    import vlong
    import vreview
    s = _read(cid); pid = pid or s.get("pid") or du_an(cid)
    if pid not in PRJ.ids():
        raise ValueError("Không có kênh này")
    O = chatcut.outs(cid)["list"]
    if not O:
        return rut(cid) if s.get("pid") else state(cid)
    if s.get("pid") not in (None, pid):
        rut(cid)
    with _lock():
        s = _read(cid); c = chu(cid); ep = f"chat-{cid}"; T = D / cid; T.mkdir(parents=True, exist_ok=True)
        ten = c.get("title") or ((chatcut._read().get(cid) or {}).get("look") or {}).get("title") or Path(O[0]["name"]).stem.split(" · ")[0]
        sach = re.sub(r"[/:\\#?%]+", " ", ten).strip(" .")[:70]
        for doc, stem, bia in ((True, "01 Reel 1 - ", "01 Anh bia - Reel 1"), (False, "00 Long 16x9 - ", "00 Anh bia - Long")):
            x = next((o for o in O if o["doc"] == doc), None); f = chatcut.out_path(cid, x["id"]) if x else None; ra = T / f"{stem}{sach}.mp4"
            for old in T.glob(stem[:2] + " *"):
                if not f or old.suffix == ".png" or old != ra:
                    old.unlink()
            if not f:
                continue
            if not ra.exists() or abs(ra.stat().st_mtime - f.stat().st_mtime) > 1 or ra.stat().st_size != f.stat().st_size:
                ra.unlink(missing_ok=True); subprocess.run(["cp", "-cp", str(f), str(ra)], check=True)   # bản sao APFS, không tốn chỗ
            b = f.with_name(f"{f.stem} · anh bia.jpg")
            if x.get("bia") and b.exists():
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(b), str(T / f"{bia}.png")], check=True)
        kit = _kit(pid, c) if c else {}
        yt = (kit.get("yt_description") or c.get("description") or "") if c else ""
        _tap(pid, ep, {"id": ep, "name": ten, "chat": cid, "date": time.strftime("%d/%m/%Y"), "status": "đã xuất từ phiên chat", "final": str(T), "titles": {"00": ten, "01": ten},
                       "captions": {"00": {"yt": f"{ten}\n\n{yt}"}, "01": {"fb": (kit.get("description") or "") + "\n\n" + " ".join(kit.get("fb_tags") or [])}} if c else {}})
        dau = hashlib.md5(json.dumps([pid, c], ensure_ascii=False).encode()).hexdigest()   # caption chưa đổi thì không đè chữ anh sửa ở trang đăng
        moi = bool(c) and s.get("ghi") != dau
        if any(o["doc"] for o in O):
            k = ep_shorts.publish(pid, ep)[0]
            if moi or (c and not publish.get(k)):
                publish._write(studio.cdir(k), kit)
            elif not c and not publish.get(k):
                cut = chatcut._read().get(cid) or {}
                (studio.cdir(k) / "content.md").write_text("Lời nói trong video:\n" + "\n".join(str(z.get("text") or z.get("t") or "") for y in cut.get("clips") or [] for z in y.get("sents") or [] if not z.get("off")))
                publish.auto(k)
        else:
            _bo_reel(pid, cid)
        if any(not o["doc"] for o in O):
            try:   # đã xuất = đã duyệt
                if not vlong.is_ok(pid, vreview.episode(pid, ep)) or not (vreview._read(pid, ep).get("long") or {}).get("ok_t"):
                    vlong.approve(pid, ep)
                if moi:
                    m = {"title": ten, "description": yt, "tags": kit.get("yt_tags_text") or ""}
                    try:
                        vlong.set_meta(pid, ep, m, ok=True)
                    except ValueError:   # chữ chưa đạt luật YouTube: để anh xem ở bước 3
                        vlong.set_meta(pid, ep, m)
            except ValueError as e:
                print("bản ngang:", e)   # còn góp ý đang mở thì vẫn nằm ở bước duyệt
        _w(_p(cid), {**s, "pid": pid, "ghi": dau if c else "", "t": int(time.time())})
    return state(cid)


def dong_bo(cid: str) -> None:
    """Sau khi đổi bìa / xoá bản xuất: phiên đã nằm ở Chờ đăng thì thay file ở đó."""
    if _read(cid).get("pid"):
        xep(cid)


def state(cid: str) -> dict:
    import chatcut
    import publish
    import schedule
    import studio
    import vlong
    import vreview
    s, c = _read(cid), chu(cid); pid = s.get("pid") or ""
    r = {"on": bool(pid), "pid": pid or du_an(cid), "kenh": [[i, PRJ.load(i).get("name") or i] for i in PRJ.ids()], "title": c.get("title") or "", "description": c.get("description") or ""}
    if not pid:
        return r
    D_ = {o["doc"] for o in chatcut.outs(cid)["list"]}
    if True in D_:
        k = _khoa(pid, cid); pub = publish.get(k)
        r["doc"] = {"key": k, "st": "Đã đăng" if studio.used_info(k) else "Đã hẹn giờ" if studio._sched(k) else "Chờ đăng", "cap": schedule._fb_text(pub) if pub.get("title") else "",
                    "viet": publish.making(k), "title": pub.get("title") or "", "description": ((pub.get("description") or "") + "\n\n" + " ".join(pub.get("fb_tags") or [])).strip()}
    if False in D_:
        e = vreview.episode(pid, f"chat-{cid}"); z = vlong.steps(pid, e); m = vlong.yt(pid, e) or {}
        thieu = [l for q, l in (("video", "duyệt video"), ("bia", "ảnh bìa"), ("chu", "tiêu đề + mô tả")) if not z[q]]
        r["ngang"] = {"ep": e["id"], "st": "Đã đăng" if _dai_da_len(pid, cid) else "Chờ đăng" if not thieu else "Thiếu " + ", ".join(thieu), "title": m.get("title") or "", "description": m.get("description") or "", "tags": m.get("tags") or ""}
    return r


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) == 3 and a[0] == "chu":
        ghi_chu(a[1], json.loads(Path(a[2]).read_text())); print("Đã ghi tiêu đề + mô tả")
    elif len(a) in (2, 3) and a[0] == "xep":
        print(json.dumps(xep(*a[1:]), ensure_ascii=False, indent=1))
    elif len(a) == 2 and a[0] == "xem":
        print(json.dumps(state(a[1]), ensure_ascii=False, indent=1))
    else:
        sys.exit(__doc__)

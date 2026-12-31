"""Ảnh bìa của tập Remotion (03/12/2026): luồng riêng trong trang Ảnh bìa, tách khỏi bảng Duyệt bản dựng.

Mỗi tập có cover_kit trong project.json → vlog.episodes[]:
  {"video": "<main.mp4 của tập>", "dir": "<thư mục PNG khung mặt v-long / v-r1…>", "data": "<data.json Remotion>"}
Bìa i: 0 = "long" (16:9), 1..n = "r<n>" (reel). Chọn khung + tiêu đề ghi vào covers.json cạnh edl.py,
edl.py đọc đè lên, rồi render lại ĐÚNG bìa đó (npx remotion still) vào thư mục thành phẩm.

Khung ứng viên lấy từ bản quét Apple Vision data/review/<pid>/<ep>.faces.jsonl (tools/thumb_vision faces <video> 0.25),
chỉ trong các đoạn có mặt trong reel đó. Luật anh chốt: mặt ĐANG HÁ MIỆNG nói, mắt mở, nét; phóng ≤ 1,25 lần.

    python3 tools/vcover.py scan <pid> <ep>     # quét lại mặt (≈ 1 phút)
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import vreview  # noqa: E402

LOCK = threading.Lock()
MODES = {
    "open": lambda f: f["eye"] > 0.27 and f["q"] > 0.55 and f["mouth"] > 0.3,    # đang nói, há miệng (mặc định)
    "calm": lambda f: f["eye"] > 0.26 and f["q"] > 0.5 and f["mouth"] < 0.22,    # miệng khép / cười mỉm
}


def _kit(pid: str, ep: str) -> tuple[dict, dict]:
    e = vreview.episode(pid, ep)
    k = e.get("cover_kit")
    if not k or not e.get("covers"):
        raise ValueError("Tập này chưa có bộ làm bìa (project.json → cover_kit)")
    return e, k


def _which(e: dict, i: int) -> str:
    if not 0 <= i < len(e["covers"]):
        raise ValueError("Không có bìa này")
    return "long" if i == 0 else f"r{i}"


def _ovr_path(e: dict) -> Path:
    return (ROOT / e["edl"]).parent / "covers.json"


def _ovr(e: dict) -> dict:
    try:
        return json.loads(_ovr_path(e).read_text())
    except Exception:
        return {}


def _scan_path(pid: str, ep: str) -> Path:
    return ROOT / "data" / "review" / pid / f"{ep}.faces.jsonl"


def scan(pid: str, ep: str) -> int:
    e, k = _kit(pid, ep)
    r = subprocess.run([str(ROOT / "tools" / "thumb_vision"), "faces", str(ROOT / k["video"]), "0.25"], capture_output=True, text=True, timeout=1800)
    lines = [x for x in r.stdout.splitlines() if x.startswith("{")]
    p = _scan_path(pid, ep)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("\n".join(lines))
    return len(lines)


def _frames(pid: str, ep: str) -> list[dict]:
    p = _scan_path(pid, ep)
    if not p.exists():
        raise ValueError("Chưa quét mặt cho tập này: python3 tools/vcover.py scan " + pid + " " + ep)
    return [json.loads(x) for x in p.read_text().splitlines() if x.startswith("{")]


def _cx(f: dict) -> int:
    x, y, w, h = f["box"]
    return round((x + w / 2) * 1920)


def _cy(f: dict) -> int:
    x, y, w, h = f["box"]
    return round((1 - (y + h / 2)) * 1080)


def _ranges(e: dict, k: dict, which: str) -> list[tuple[float, float]] | None:
    """các đoạn (giờ trong video nguồn) có mặt trong reel; bìa dài = cả video"""
    if which == "long":
        return None
    d = json.loads((ROOT / k["data"]).read_text())
    s = next(x for x in d["shorts"] if f"r{x['id']}" == which)
    if k.get("main_cut"):   # 14/12 (TH10): video bìa = bản cắt dài ghép sẵn 1080p (nhiều lần quay) → giờ nguồn = giờ bản dài
        return [(a, b) for a, b, _o in s["segs"]]
    out = []
    for c in d["main"]["edl"]:   # cắt của bản dài: start (giờ bản dài) ↔ src (giờ nguồn)
        if not str(c["file"]).endswith(Path(k["video"]).name):
            continue
        for a, b, _o in s["segs"]:
            lo, hi = max(a, c["start"]), min(b, c["start"] + c["dur"])
            if lo < hi:
                out.append((c["src"] + lo - c["start"], c["src"] + hi - c["start"]))
    return out


def _thumb(pid: str, ep: str, k: dict, f: dict) -> str:
    d = ROOT / "data" / "review" / pid / f"{ep}-cand"
    t = round(f["t"], 2)
    out = d / f"{t}.jpg"
    if not out.exists():
        d.mkdir(parents=True, exist_ok=True)
        x0 = min(max(_cx(f) - 320, 0), 1920 - 640)
        y0 = min(max(_cy(f) - 400, 0), 1080 - 800)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", str(ROOT / k["video"]), "-frames:v", "1",
                        "-vf", f"crop=640:800:{x0}:{y0},scale=240:300", "-q:v", "3", str(out)], timeout=60)
    return f"review/{pid}/{ep}-cand/{t}.jpg"


def cands(pid: str, ep: str, i: int, mode: str = "open", n: int = 12) -> dict:
    e, k = _kit(pid, ep)
    which = _which(e, i)
    ok = MODES.get(mode) or MODES["open"]
    rg = _ranges(e, k, which)
    allf = _frames(pid, ep)
    inr = [f for f in allf if rg is None or any(a <= f["t"] <= b for a, b in rg)]
    fs = [f for f in inr if ok(f)]
    if len(fs) < 3 * n and mode == "open" and allf:   # 15/12 (TH11): quay webcam mềm hơn DJI, điểm nét cả video < 0,55 → lấy nhóm nét hơn một nửa của CHÍNH video đó
        q0 = min(0.55, sorted(f["q"] for f in allf)[len(allf) // 2])
        fs = [f for f in inr if f["q"] >= q0 and 0.27 < f["eye"] < 0.42 and f["mouth"] > 0.3]
    front = [f for f in fs if abs(f.get("yaw") or 0) < 0.5]   # yaw = radian, Vision chia nấc 0,785 (45°): bỏ lúc quay sang nhìn màn hình
    fs = front if len(front) >= n else fs
    if which == "long":   # bìa 16:9: chữ bên trái → cần mặt lệch phải
        # 15/12 (TH11): ngồi giữa khung thì mấy khung "lệch phải" toàn là lúc quay sang nhìn màn hình → chỉ ép lệch phải khi đó là chỗ ngồi thường ngày
        rt = [f for f in fs if _cx(f) > 1060]
        fs = rt if len(rt) > 0.3 * len(fs) else fs
    fs.sort(key=lambda f: -(f["q"] + f["eye"]))
    pick: list[dict] = []
    for f in fs:
        if all(abs(f["t"] - g["t"]) > 1.5 for g in pick):
            pick.append(f)
        if len(pick) >= n:
            break
    cur = (_ovr(e).get(which) or {}).get("t")
    pick.sort(key=lambda f: f["t"])
    return {"which": which, "cur": cur, "list": [{"t": round(f["t"], 2), "img": _thumb(pid, ep, k, f), "cx": _cx(f)} for f in pick]}


def _final_file(e: dict, i: int) -> Path:
    fin = Path(e["final"])
    fin.mkdir(parents=True, exist_ok=True)
    num = f"{i:02d}"
    hit = next((x for x in sorted(fin.iterdir()) if x.suffix.lower() == ".png" and x.name.startswith(num + " ")), None)
    return hit or fin / (f"{num} Anh bia - Long.png" if i == 0 else f"{num} Anh bia - Reel {i}.png")


def _rebuild(pid: str, ep: str, e: dict, i: int) -> None:
    py = ROOT / ".venv" / "bin" / "python"
    r = subprocess.run([str(py if py.exists() else "python3"), str(ROOT / e["edl"]), "--noprev"], cwd=str(ROOT), capture_output=True, text=True, timeout=300)
    if r.returncode:
        raise RuntimeError("edl.py lỗi: " + (r.stderr or r.stdout)[-400:])
    out = _final_file(e, i)
    r = subprocess.run(["npx", "remotion", "still", "src/index.ts", e["covers"][i], str(out), "--frame=0", "--log=error"],
                       cwd=str(ROOT / "remotion"), capture_output=True, text=True, timeout=300)
    if r.returncode:
        raise RuntimeError("render bìa lỗi: " + (r.stderr or r.stdout)[-400:])
    vreview.covers_ok(pid, ep, False)   # đổi bìa → chờ anh duyệt lại


def _save(e: dict, which: str, **kv) -> None:
    o = _ovr(e)
    o.setdefault(which, {}).update(kv)
    _ovr_path(e).write_text(json.dumps(o, ensure_ascii=False, indent=1))


def set_face(pid: str, ep: str, i: int, t: float) -> dict:
    e, k = _kit(pid, ep)
    which = _which(e, i)
    f = min(_frames(pid, ep), key=lambda f: abs(f["t"] - float(t)))
    with LOCK:
        png = ROOT / k["dir"] / f"v-{which}.png"
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(f["t"]), "-i", str(ROOT / k["video"]), "-frames:v", "1", str(png)], timeout=60)
        if r.returncode:
            raise RuntimeError("Không tách được khung")
        _save(e, which, t=round(f["t"], 2), fx=_cx(f))
        _rebuild(pid, ep, e, i)
    return state(pid, ep)


def parse_title(s: str) -> list:
    """'AI GIỎI / [GÌ?]' → [[['AI GIỎI','']], [['GÌ?','box']]]: '/' xuống dòng, [..] = khối chanh"""
    out = []
    for ln in str(s or "").split("/"):
        segs = [(m.group(1), "box") if m.group(1) is not None else (m.group(2).strip(), "") for m in re.finditer(r"\[([^\]]+)\]|([^\[\]]+)", ln)]
        segs = [[w.strip(), c] for w, c in segs if w.strip()]
        for j in range(len(segs) - 1, 0, -1):   # "[CHƯA ĐỠ VIỆC]?" → dấu câu dính vào chữ trước, không thành chữ riêng
            if re.fullmatch(r"[?!.,…:]+", segs[j][0]):
                segs[j - 1][0] += segs.pop(j)[0]
        if segs:
            out.append(segs)
    if not out or sum(len(l) for l in out) > 6 or len(out) > 4:
        raise ValueError("Tiêu đề 1–4 dòng, ngăn dòng bằng /, chữ khối chanh để trong [ ]")
    return out


def title_str(lines: list) -> str:
    return " / ".join(" ".join(f"[{w}]" if c == "box" else w for w, c in l) for l in lines)


def set_title(pid: str, ep: str, i: int, s: str) -> dict:
    e, _k = _kit(pid, ep)
    which = _which(e, i)
    lines = parse_title(s)
    with LOCK:
        _save(e, which, lines=lines)
        _rebuild(pid, ep, e, i)
    return state(pid, ep)


def state(pid: str, ep: str) -> dict:
    e, k = _kit(pid, ep)
    r = vreview.get(pid, ep)
    d = json.loads((ROOT / k["data"]).read_text())
    o = _ovr(e)
    for i, c in enumerate(r["covers"]):
        which = _which(e, i)
        lines = d["cover"]["lines"] if which == "long" else next(x["cover"] for x in d["shorts"] if f"r{x['id']}" == which)
        c.update(which=which, title=title_str(lines), t=(o.get(which) or {}).get("t"))
        if i:
            s = d["shorts"][i - 1]
            c["name"] = s.get("title") or c["l"]
            c["dur"] = s.get("dur")
    return {"ep": ep, "name": r["name"], "covers": r["covers"], "covers_state": r["covers_state"], "state": r["state"],
            "scanned": _scan_path(pid, ep).exists()}


def listing(pid: str) -> list[dict]:
    out = []
    for x in vreview.listing(pid):
        e = vreview.episode(pid, x["ep"])
        if e.get("covers"):
            d = vreview._read(pid, x["ep"])
            out.append({"ep": x["ep"], "name": x["name"], "n": len(e["covers"]), "kit": bool(e.get("cover_kit")),
                        "st": d.get("covers") or ("pending" if d.get("state") == "done" else "")})
    return out[::-1]   # tập mới nhất trước


def feed(pid: str, n: int = 60) -> list[dict]:
    """reel đối thủ (có ảnh bìa đã tải về) của các kênh trong competitors của dự án, để đặt bìa mình cạnh"""
    import project as PRJ
    import radar
    p = PRJ.load(pid)
    c = p.get("competitors") or ""
    txt = (ROOT / c).read_text() if isinstance(c, str) and (ROOT / c).exists() else "\n".join(c if isinstance(c, list) else [])
    urls = [u.strip() for u in txt.splitlines() if u.strip() and not u.strip().startswith("#")]
    db = radar.load_db()
    keys = {k for k, a in db["accounts"].items() if any(a.get("url") and (a["url"].rstrip("/") in u or u.rstrip("/") in a["url"] or f"/{a.get('handle')}" in u or f"id={a.get('handle')}" in u) for u in urls)}
    vs = db["videos"].values() if isinstance(db["videos"], dict) else db["videos"]
    out = [{"img": v["thumb"], "views": v.get("views") or 0, "pf": v.get("platform"), "acc": (db["accounts"].get(v["account"]) or {}).get("name") or v.get("handle")}
           for v in vs if v.get("account") in keys and v.get("thumb") and (ROOT / "data" / v["thumb"]).exists()]
    out.sort(key=lambda x: -x["views"])
    return out[:n]


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["scan"] and len(a) == 3:
        print(scan(a[1], a[2]), "khung")
    else:
        print(__doc__)

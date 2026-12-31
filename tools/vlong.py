"""Đăng video dài (11/12/2026, 15/12 thành luồng 3 bước cho YouTube): Duyệt video → Ảnh bìa → Tiêu đề / Mô tả → Kênh đăng.
Sửa dựng vẫn duyệt ở Remotion; trang này lo từ lúc ĐÃ RENDER tới lúc đủ bộ để đăng.

Bước 1: xem FILE bản dài đã render (không phải bản dựng trong Studio) như trên YouTube,
góp ý kèm mốc giây, bấm Duyệt thì mới sang Kênh đăng.

Bản dài của 1 tập = MP4 số "00 " trong thư mục final của tập (project.json → vlog.episodes[]).
Sổ duyệt dùng chung với Duyệt bản dựng: data/review/<pid>/<ep>.json → "long": {ok_t, ok_mtime, notes: [...]}
  - ok_mtime = mtime file lúc anh duyệt; file render lại (mtime khác) thì coi như chưa duyệt.
  - góp ý: {id, t, text, st: open|fixed|ok, reply, at}

  - bước 3: "meta": {title, description, tags, alts: [tiêu đề khác], ok_t}; chưa có thì lấy tạm từ captions['00']['yt'] của tập.
  - bước 2 xong khi bìa 16:9 đã chốt trong Xưởng ảnh bìa (bộ <tập>-long), hoặc thư mục final có sẵn ảnh "00 …".
Tập anh duyệt trước CUT (chưa có luồng này) coi như đủ 3 bước.

Claude đọc / trả lời:
    python3 tools/vlong.py meta <pid> <ep> <file.json>   # {title, alts, description, tags} cho bước 3 (không đè chữ anh đã sửa)
    python3 tools/vlong.py notes <pid> <ep>
    python3 tools/vlong.py fixed <pid> <ep> <id> "<đã sửa gì>"
"""
from __future__ import annotations

import re
import sys
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import vreview as VR  # noqa: E402
import project as PRJ  # noqa: E402


def _file(e: dict) -> Path | None:
    fin = Path(e.get("final") or "/khong-co")
    if not fin.is_dir():
        return None
    # 13/12 (anh): thư mục có thể còn bản dài cũ (đổi tên lúc render lại) → lấy bản "00 " MỚI NHẤT, không lấy theo thứ tự tên
    longs = [x for x in fin.glob("*.mp4") if x.name.startswith("00 ")]
    return max(longs, key=lambda x: x.stat().st_mtime, default=None)


def _chapters(e: dict) -> list[dict]:
    """Mốc chương lấy từ mô tả YouTube đã viết (captions['00']['yt']): dòng '0:00 Tên chương'."""
    yt = ((e.get("captions") or {}).get("00") or {}).get("yt") or ""
    out = []
    for ln in yt.splitlines():
        m = re.match(r"\s*(?:(\d+):)?(\d{1,2}):(\d{2})\s*[-–·]?\s*(.+)", ln)
        if m:
            out.append({"t": int(m[1] or 0) * 3600 + int(m[2]) * 60 + int(m[3]), "l": m[4].strip()})
    return out


CUT = 1797350400   # 15/12/2026 23:00: trước mốc này chỉ có bước duyệt video
QC_RUN: set = set()


def _cut_chapters(e: dict) -> list[dict]:
    """Mốc chương THẬT theo bản cắt (data.json của Remotion), để soi mô tả có bị cũ không."""
    import json
    f = ROOT / str(e.get("src") or "/khong-co") / "data.json"
    try:
        return [{"t": float(t), "l": l} for t, l in json.loads(f.read_text())["main"]["chapters"]]
    except Exception:
        return []


def _parse_ch(txt: str) -> list[dict]:
    return _chapters({"captions": {"00": {"yt": txt}}})


def _cover(pid: str, e: dict, f: Path) -> dict:
    """Bước 2: {img, ok, bo: slug bìa 16:9 trong Xưởng hoặc '', reels: [đã chốt, tổng]}"""
    import dist
    import thumb_studio as TS
    img, bo, ok, r = dist._cover(e, f), "", False, [0, 0]
    base = TS.DATA / TS._slug(pid)
    for c in base.glob(f"{TS._slug(e['id'])}-*/concepts.json"):
        d = TS._read(c, {})
        if d.get("bo") != e["id"]:
            continue
        done = bool(d.get("pick")) and (c.parent / "cover.png").exists()
        if d.get("piece") == "long":
            bo, ok = c.parent.name, done
        else:
            r[0] += done; r[1] += 1
    return {"img": ("/" + img) if img else "", "ok": ok if bo else bool(img), "bo": bo, "reels": r}


def _meta(e: dict, L: dict) -> dict:
    m = L.get("meta") or {}
    if m:
        return {"title": m.get("title") or "", "alts": m.get("alts") or [], "description": m.get("description") or "", "tags": m.get("tags") or "", "ok_t": m.get("ok_t") or 0}
    yt = (((e.get("captions") or {}).get("00") or {}).get("yt") or "").strip()
    head, _, body = yt.partition("\n")
    return {"title": head.strip(), "alts": [], "description": body.strip(), "tags": "", "ok_t": 0}


def check(pid: str, e: dict, m: dict, dur: float = 0) -> list[dict]:
    """Soát chữ YouTube: [{ok, l, must}]. must = sai thì chưa cho xong bước 3."""
    t, d = m["title"].strip(), m["description"].strip()
    ch, real = _parse_ch(d), _cut_chapters(e)
    tags = [x.strip() for x in m["tags"].split(",") if x.strip()]
    ht = re.findall(r"#\w+", d)
    out = []

    def a(ok, l, must=False):
        out.append({"ok": bool(ok), "l": l, "must": must})
    a(0 < len(t) <= 100, f"Tiêu đề {len(t)}/100 ký tự", True)
    a(0 < len(t) <= 60, "Tiêu đề ≤ 60 ký tự (dài hơn bị cắt trên điện thoại)")
    a("<" not in t + d and ">" not in t + d, "Không có dấu < > (YouTube không nhận)", True)
    a(0 < len(d) <= 5000, f"Mô tả {len(d)}/5000 ký tự", True)
    if real or ch:
        ends = [c["t"] for c in ch[1:]] + [dur or 1e9]
        a(len(ch) >= 3 and ch[0]["t"] == 0 and all(b - c["t"] >= 10 for c, b in zip(ch, ends)), "Chương bắt đầu 0:00, ít nhất 3 chương, mỗi chương ≥ 10 giây")
    if real:
        a(len(ch) == len(real) and all(abs(int(x["t"]) - c["t"]) <= 1 for x, c in zip(real, ch)), "Mốc chương khớp bản cắt mới nhất")
    S = PRJ.load(pid).get("tag_strategy") or {}
    if S:
        fx = [x["tag"].lower() for x in S.get("fixed") or []]
        a(all(x in [h.lower() for h in ht] for x in fx) and len(ht) <= int(S.get("fb_max") or 4), "Có " + " ".join(x["tag"] for x in S.get("fixed") or []) + f", tối đa {int(S.get('fb_max') or 4)} hashtag")
    import hoso
    moi = hoso.moi(pid)["link"]
    if moi:
        a(moi.split("://")[-1].rstrip("/") in d, "Có link mời của kênh trong mô tả")
    n = len(",".join(tags))
    a(tags and len(tags) <= 14 and n <= 480, f"Tag: {len(tags)} cụm, {n}/480 ký tự")
    return out


def _qc_path(pid: str, ep: str) -> Path:
    return ROOT / "data" / "review" / pid / f"{ep}.qc.json"


def qc(pid: str, e: dict, f: Path) -> dict | None:
    """Máy soát file đã render (độ lớn tiếng, màn đen, khoảng câm), nhớ theo mtime. Chưa có thì chạy ngầm, trả None."""
    import json
    import threading
    p = _qc_path(pid, e["id"]); mt = int(f.stat().st_mtime)
    try:
        d = json.loads(p.read_text())
        if d.get("mtime") == mt:
            return d
    except Exception:
        pass
    k = (pid, e["id"], mt)
    if k in QC_RUN or time.time() - mt < 60:   # đang soát, hoặc file còn đang chép
        return None
    QC_RUN.add(k)

    def run():
        import subprocess
        import dist
        try:
            r = subprocess.run(["nice", "-n", "10", "ffmpeg", "-hide_banner", "-nostats", "-i", str(f), "-vf", "scale=320:-2,blackdetect=d=0.3:pix_th=0.08",
                                "-af", "silencedetect=n=-50dB:d=2,ebur128", "-f", "null", "-"], capture_output=True, text=True, timeout=1800)
            x = r.stderr; pr = dist._probe(f); dur = pr["dur"]
            i = re.findall(r"I:\s+(-?[\d.]+) LUFS", x)
            bl = [(float(a), float(b)) for a, b in re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", x)]
            sl = [(float(a), float(b)) for a, b in re.findall(r"silence_start: (-?[\d.]+)[\s\S]*?silence_end: ([\d.]+)", x)]
            mid = [b for b in bl if b[0] > 1 and b[1] < dur - 1]
            msl = [s for s in sl if s[1] < dur - 6]
            mm = lambda s: f"{int(s // 60)}:{int(s % 60):02d}"
            L = [{"ok": pr["w"] >= 1920 and pr["h"] >= 1080, "l": f"Khổ {pr['w']}×{pr['h']}"}]
            lu = float(i[-1]) if i else None
            L.append({"ok": lu is not None and -16 <= lu <= -12.5, "l": f"Tiếng {lu:.1f} LUFS".replace(".", ",") if lu is not None else "Không đo được tiếng"})
            L.append({"ok": not mid, "l": "Không có màn đen giữa video" if not mid else "Màn đen ở " + ", ".join(mm(b[0]) for b in mid[:4]), **({"t": mid[0][0]} if mid else {})})
            L.append({"ok": not msl, "l": "Không có chỗ câm quá 2 giây" if not msl else "Câm quá 2 giây ở " + ", ".join(mm(max(0, s[0])) for s in msl[:4]), **({"t": max(0, msl[0][0])} if msl else {})})
            if r.returncode:
                L = [{"ok": False, "l": "Máy không đọc hết được file này"}]
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(json.dumps({"mtime": mt, "dur": dur, "list": L}, ensure_ascii=False))
        except Exception as x:   # lỗi thì ghi lại, không chạy lặp mỗi lần mở trang
            p.write_text(json.dumps({"mtime": mt, "dur": 0, "list": [{"ok": False, "l": "Máy soát lỗi: " + str(x)[:120]}]}, ensure_ascii=False))
        finally:
            QC_RUN.discard(k)
    threading.Thread(target=run, daemon=True).start()
    return None


def steps(pid: str, e: dict) -> dict:
    """{video, bia, chu, done}: 3 bước của bản dài. done = đủ bộ, hiện ở Kênh đăng."""
    v = is_ok(pid, e); f = _file(e)
    L = (VR._read(pid, e["id"]).get("long") or {}) if VR._path(pid, e["id"]).exists() else {}
    if not f:
        return {"video": v, "bia": v, "chu": v, "done": v}
    b, c = _cover(pid, e, f)["ok"], bool((L.get("meta") or {}).get("ok_t"))
    old = v and L.get("ok_t", 0) < CUT   # tập cũ: giữ ở Kênh đăng như trước, nhưng vẫn nói thật bước nào còn thiếu
    return {"video": v, "bia": b, "chu": c, "done": old or (v and b and c)}


def set_meta(pid: str, ep: str, kv: dict, ok: bool | None = None) -> dict:
    e = VR.episode(pid, ep)
    lim = {"title": 200, "description": 6000, "tags": 1000}

    def fn(d):
        L = _long(d)
        m = _meta(e, L)
        m.update({k: str(kv[k])[:n] for k, n in lim.items() if isinstance(kv.get(k), str)})
        if isinstance(kv.get("alts"), list):
            m["alts"] = [str(x)[:200] for x in kv["alts"][:6]]
        if ok:
            bad = [x["l"] for x in check(pid, e, m) if x["must"] and not x["ok"]]
            if bad:
                raise ValueError("Chưa xong được: " + "; ".join(bad))
        m["ok_t"] = int(time.time()) if ok else 0   # sửa chữ = phải bấm Xong lại
        L["meta"] = m
    VR._edit(pid, ep, fn)
    return _one(pid, e)


def yt(pid: str, e: dict) -> dict | None:
    """Chữ YouTube anh đã chốt ở bước 3 (Kênh đăng dùng). Chưa có thì None."""
    m = (VR._read(pid, e["id"]).get("long") or {}).get("meta")
    return _meta(e, {"meta": m}) if m else None


def _long(d: dict) -> dict:
    return d.setdefault("long", {"notes": []})


def is_ok(pid: str, e: dict) -> bool:
    """Bản dài đã được duyệt đúng file đang có chưa. Tập không có sổ duyệt (tập cũ) thì coi như duyệt rồi."""
    f = _file(e)
    if not f:
        return True
    p = VR._path(pid, e["id"])
    if not p.exists():
        return True
    L = (VR._read(pid, e["id"]).get("long") or {})
    return bool(L.get("ok_mtime")) and abs(L["ok_mtime"] - f.stat().st_mtime) < 1


def _one(pid: str, e: dict) -> dict | None:
    f = _file(e)
    if not f:
        return None
    L = VR._read(pid, e["id"]).get("long") or {}
    ns = L.get("notes") or []
    import dist
    cov, m, q = _cover(pid, e, f), _meta(e, L), qc(pid, e, f)
    st = steps(pid, e)
    return {"ep": e["id"], "name": e.get("name") or e["id"], "title": (e.get("titles") or {}).get("00") or f.stem,
            "file": f.name, "mtime": int(f.stat().st_mtime), "src": f"/vlong/{pid}/{e['id']}.mp4?v={int(f.stat().st_mtime)}",
            "cover": cov["img"], "bia": cov, "meta": m, "check": check(pid, e, m, (q or {}).get("dur") or 0), "qc": (q or {}).get("list"), "steps": st, "done": st["done"],
            "chapters": _parse_ch(m["description"]) or _chapters(e), "cut": [{"t": int(c["t"]), "l": c["l"]} for c in _cut_chapters(e)], "dur": dist._probe(f)["dur"], "folder": str(f.parent), "notes": ns,
            "ok": is_ok(pid, e), "ok_t": L.get("ok_t") or 0, "stale": bool(L.get("ok_mtime")) and not is_ok(pid, e),
            "open": sum(1 for n in ns if n.get("st") == "open"), "fixed": sum(1 for n in ns if n.get("st") == "fixed")}


def listing(pid: str) -> list[dict]:
    out = [x for e in (PRJ.load(pid).get("vlog") or {}).get("episodes") or [] if (x := _one(pid, e))]
    return sorted(out, key=lambda x: (x["done"], -x["mtime"]))   # chưa duyệt lên trước


def path(pid: str, ep: str) -> Path:
    f = _file(VR.episode(pid, ep))
    if not f:
        raise ValueError("Tập này chưa có bản dài")
    return f


def add(pid: str, ep: str, t, text: str) -> dict:
    e = VR.episode(pid, ep)
    text = (text or "").strip()[:2000]
    if not text:
        raise ValueError("Góp ý trống")
    n = {"id": uuid.uuid4().hex[:8], "t": t if isinstance(t, (int, float)) else None, "text": text, "st": "open", "reply": "", "at": int(time.time())}

    def fn(d):
        L = _long(d)
        L.setdefault("notes", []).append(n)
        L.pop("ok_mtime", None)   # có góp ý mới = chưa duyệt
    VR._edit(pid, ep, fn)
    return _one(pid, e)


def set_note(pid: str, ep: str, nid: str, st: str, reply: str | None = None) -> dict:
    e = VR.episode(pid, ep)
    if st not in ("open", "fixed", "ok", "del"):
        raise ValueError("Trạng thái không hợp lệ")

    def fn(d):
        ns = _long(d).setdefault("notes", [])
        n = next((x for x in ns if x["id"] == nid), None)
        if not n:
            raise ValueError("Không thấy góp ý này")
        if st == "del":
            ns.remove(n)
            return
        n["st"] = st
        if reply is not None:
            n["reply"] = str(reply)[:2000]
        if st == "fixed":
            n["fixed_at"] = int(time.time())
    VR._edit(pid, ep, fn)
    return _one(pid, e)


def approve(pid: str, ep: str, ok: bool = True) -> dict:
    e = VR.episode(pid, ep)
    f = path(pid, ep)
    L = VR._read(pid, ep).get("long") or {}
    left = [n for n in L.get("notes") or [] if n.get("st") in ("open", "fixed")]
    if ok and left:
        raise ValueError(f"Còn {len(left)} góp ý chưa xong")

    def fn(d):
        L = _long(d)
        if ok:
            L["ok_mtime"], L["ok_t"] = f.stat().st_mtime, int(time.time())
        else:
            L.pop("ok_mtime", None)
    VR._edit(pid, ep, fn)
    return _one(pid, e)


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) >= 3 and a[0] == "notes":
        for n in (VR._read(a[1], a[2]).get("long") or {}).get("notes") or []:
            if n.get("st") in ("open", "fixed"):
                t = n.get("t")
                print(f"[{n['id']}] {n['st']:5} {int(t // 60)}:{int(t % 60):02d} " if t is not None else f"[{n['id']}] {n['st']:5} --:-- ", n["text"])
    elif len(a) >= 5 and a[0] == "fixed":
        set_note(a[1], a[2], a[3], "fixed", a[4])
        print("ok")
    elif len(a) == 4 and a[0] == "meta":
        import json
        if ((VR._read(a[1], a[2]).get("long") or {}).get("meta") or {}).get("ok_t"):
            sys.exit("Anh đã chốt chữ của tập này, không đè")
        for c in set_meta(a[1], a[2], json.loads(Path(a[3]).read_text()))["check"]:
            print("✓" if c["ok"] else "✗", c["l"])
    else:
        print(__doc__)

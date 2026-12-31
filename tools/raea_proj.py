"""Video dựng bằng raea (Render Anything Engine) trong Growth Engine (23/11/2026).

Mỗi dự án raea là 1 thư mục raea/<slug>/ có raea.json:
  {"project": "kenh-cua-toi", "title": "...", "kind": "educate"|"vlog"|..., "edu": 12, "episode": "edu12",
   "keep_master": true,                       # false = xoá bản gốc (master) sau khi có bản đăng, đỡ tốn đĩa
   "known": [{"check": "contrast", "match": "regex trên câu 'says'", "why": "vì sao bỏ qua"}],   # lỗi soát đã biết là báo nhầm
   "comps": [{"file": "edu12-long.tsx", "out": "edu12-long", "shape": "16:9", "publish": null|"short", "title": "..."}]}
Chỉ file trong media/ của thư mục dùng được trong raea (symlink trỏ đường dẫn tuyệt đối, dời thư mục không sao).

Mỗi lần dựng (việc "raea" trong hàng chờ, 1 bản raea một lúc) ra out/<out>-vN.mp4 (bản gốc) + out/<out>-vN-share.mp4
(bản đăng: loudnorm -14 LUFS, x264 crf 20, aac 192k) + out/<out>-vN.render.json + out/<out>-vN.check.json (raea check
trên bản đăng). Không tự xoá phiên bản cũ (quy ước raea: mọi phiên bản giữ lại); chỉ xoá bản gốc của chính lần dựng khi
keep_master=false. File cũ đặt tên kiểu <out>.mp4 / <out>-share.mp4 hiện là "bản đầu" (v0).
Trạng thái dựng: out/<out>.studio.json. Clip 9:16 (publish: "short") dựng xong tự vào Video ngắn · Chờ duyệt (publish_short).

Dùng:
  python3 tools/raea_proj.py list [pid]              # các dự án raea (+ phiên bản, trạng thái)
  python3 tools/raea_proj.py render <slug> [file]    # xếp việc dựng vào hàng chờ (thợ chạy)
  python3 tools/raea_proj.py run <slug> [file]       # dựng ngay trong tiến trình này (không qua hàng chờ)
  python3 tools/raea_proj.py short <slug> <file> [v] # đưa bản đăng 9:16 vào Video ngắn · Chờ duyệt
  python3 tools/raea_proj.py new <dir> <pid> <title> <file.tsx> [shape]   # đăng ký 1 thư mục raea có sẵn
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
RAEA = ROOT / "raea"
BIN = shutil.which("raea") or str(Path.home() / ".local" / "bin" / "raea")
SHARE_AF = "loudnorm=I=-14:TP=-1.5:LRA=11"
MIN_FREE = 3 << 30            # dưới 3 GB trống thì không dựng (đĩa máy anh hay sát)
SLUG = re.compile(r"[a-z0-9][a-z0-9_-]{0,60}")


# ---------------------------------------------------------------- sổ dự án
def pdir(slug: str) -> Path:
    if not SLUG.fullmatch(slug or ""):
        raise ValueError("Tên thư mục raea không hợp lệ")
    return RAEA / slug


def cfg(slug: str) -> dict:
    f = pdir(slug) / "raea.json"
    if not f.is_file():
        raise ValueError(f"Không có thư mục raea “{slug}” (thiếu raea/{slug}/raea.json)")
    return json.loads(f.read_text())


def save_cfg(slug: str, c: dict) -> None:
    f = pdir(slug) / "raea.json"
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(c, ensure_ascii=False, indent=1))
    tmp.replace(f)


def set_cfg(slug: str, **kw) -> dict:
    """Đổi cài đặt của thư mục (giờ chỉ keep_master)."""
    c = cfg(slug)
    if "keep_master" in kw:
        c["keep_master"] = bool(kw["keep_master"])
    save_cfg(slug, c)
    return c


def slugs() -> list[str]:
    return sorted(f.parent.name for f in RAEA.glob("*/raea.json") if SLUG.fullmatch(f.parent.name))


def comp_of(slug: str, file: str | None = None) -> dict:
    cs = cfg(slug).get("comps") or []
    for c in cs:
        if not file or c["file"] == file:
            return {"out": Path(c["file"]).stem, "shape": "16:9", **c}
    raise ValueError(f"Không có composition {file} trong {slug}")


def key(slug: str, file: str) -> str:
    return f"raea_{slug}_{Path(file).stem}"


# ---------------------------------------------------------------- trạng thái 1 composition
def _stf(slug: str, c: dict) -> Path:
    return pdir(slug) / "out" / f"{c['out']}.studio.json"


def status(slug: str, c: dict) -> dict:
    try:
        return json.loads(_stf(slug, c).read_text())
    except Exception:
        return {}


def set_status(slug: str, c: dict, **kw) -> dict:
    f = _stf(slug, c)
    f.parent.mkdir(parents=True, exist_ok=True)
    st = {**status(slug, c), **kw, "t": time.time()}
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(st, ensure_ascii=False))
    tmp.replace(f)
    return st


def check_summary(f: Path, known: list[dict] | None = None) -> dict | None:
    """Tóm tắt out/*.check.json: số lỗi / cảnh báo / ghi chú, gộp theo loại; lỗi khớp 'known' tách riêng (báo nhầm đã biết)."""
    try:
        d = json.loads(f.read_text())
    except Exception:
        return None
    n = {"error": 0, "warn": 0, "note": 0}
    groups: dict[tuple, dict] = {}
    known_n = 0
    for x in d.get("findings") or []:
        lv, ck, says = x.get("level") or "note", x.get("check") or "?", x.get("says") or ""
        why = next((k.get("why") or "đã biết" for k in known or [] if k.get("check") == ck and re.search(k.get("match") or "", says)), None)
        if why:
            known_n += 1
            g = groups.setdefault(("known", ck), {"level": "known", "check": ck, "n": 0, "says": why, "frames": []})
        else:
            n[lv] = n.get(lv, 0) + 1
            g = groups.setdefault((lv, ck), {"level": lv, "check": ck, "n": 0, "says": says[:240], "frames": []})
        g["n"] += 1
        if len(g["frames"]) < 6 and x.get("frames"):
            g["frames"].append(x["frames"][0])
    order = {"error": 0, "warn": 1, "note": 2, "known": 3}
    return {"errors": n["error"], "warns": n["warn"], "notes": n["note"], "known": known_n, "fps": d.get("fps") or 30,
            "groups": sorted(groups.values(), key=lambda g: (order.get(g["level"], 9), -g["n"])), "t": f.stat().st_mtime}


def _dur(f: Path) -> float | None:
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True, timeout=20)
        return round(float(r.stdout.strip()), 2)
    except Exception:
        return None


_DUR: dict[str, tuple] = {}


def _dur_cached(f: Path) -> float | None:
    k, mt = str(f), f.stat().st_mtime
    if _DUR.get(k, (0,))[0] != mt:
        _DUR[k] = (mt, _dur(f))
    return _DUR[k][1]


def versions(slug: str, c: dict) -> list[dict]:
    """Các bản đã dựng của 1 composition, mới nhất trước. v0 = bản đầu đặt tên kiểu cũ (<out>.mp4, <out>-share.mp4)."""
    out, o, known = pdir(slug) / "out", c["out"], cfg(slug).get("known") or []
    vs: dict[int, dict] = {}
    for f in out.glob(f"{o}*.mp4"):
        m = re.fullmatch(re.escape(o) + r"(?:-v(\d+))?(-share)?\.mp4", f.name)
        if not m:
            continue
        v = int(m[1] or 0)
        vs.setdefault(v, {"v": v})["share" if m[2] else "master"] = f.name
    res = []
    for v, x in vs.items():
        base = f"{o}-v{v}" if v else o
        f = out / (x.get("share") or x.get("master"))
        res.append({**x, "base": base, "t": f.stat().st_mtime, "size": f.stat().st_size, "dur": _dur_cached(f),
                    "master_size": (out / x["master"]).stat().st_size if x.get("master") else None,
                    "check": check_summary(out / f"{base}.check.json", known)})
    return sorted(res, key=lambda x: -x["v"])


def listing(pid: str | None = None, edu: int | None = None) -> list[dict]:
    """Dự án raea (lọc theo dự án Growth Engine / bài giảng), kèm trạng thái + phiên bản từng composition."""
    import jobs
    act = jobs.active()
    res = []
    for s in slugs():
        try:
            c = cfg(s)
        except Exception:
            continue
        if (pid and c.get("project") != pid) or (edu is not None and c.get("edu") != edu):
            continue
        comps = []
        for x in c.get("comps") or []:
            x = comp_of(s, x["file"])
            st, j = status(s, x), act.get(key(s, x["file"]))
            if st.get("state") in ("queued", "running") and not j:   # việc đã mất khỏi hàng chờ mà trạng thái còn treo
                st = {**st, "state": "error", "error": st.get("error") or "Việc dừng giữa chừng, bấm Dựng lại"}
            comps.append({**x, "status": st, "job": {"status": j["status"], "started": j.get("started")} if j else None, "versions": versions(s, x),
                          "key": key(s, x["file"])})
        res.append({"slug": s, **{k: v for k, v in c.items() if k != "comps"}, "keep_master": c.get("keep_master", True), "comps": comps,
                    "free": shutil.disk_usage(RAEA).free})
    return res


# ---------------------------------------------------------------- dựng (việc "raea" trong hàng chờ)
def enqueue(slug: str, file: str | None = None) -> str:
    import jobs
    c = comp_of(slug, file)
    k = key(slug, c["file"])
    if k in jobs.active_keys():
        raise ValueError("Bản này đang dựng hoặc đang chờ lượt rồi")
    set_status(slug, c, state="queued", step="Chờ lượt…", pct=0, error=None)
    jobs.enqueue("raea", k, slug=slug, file=c["file"], pid=cfg(slug).get("project"), line=f"Dựng raea: {cfg(slug).get('title') or slug} · {c['file']}")
    return k


def fail(k: str, msg: str) -> None:
    """Thợ gọi khi việc chết giữa chừng (bị kill, lỗi nạp code)."""
    for s in slugs():
        for x in cfg(s).get("comps") or []:
            if key(s, x["file"]) == k:
                set_status(s, comp_of(s, x["file"]), state="error", step="Lỗi", error=msg)
                return
    print("không tìm thấy composition cho", k, flush=True)


def _ffmpeg_share(src: Path, dst: Path, dur: float | None, on_pct) -> None:
    """Bản đăng: chuẩn âm lượng -14 LUFS + x264 crf 20. Báo tiến độ theo out_time của ffmpeg."""
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(src), "-af", SHARE_AF, "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-progress", "pipe:1", "-nostats", str(dst)]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    for ln in p.stdout:
        m = re.match(r"out_time_(?:ms|us)=(\d+)", ln)
        if m and dur:
            on_pct(min(1.0, int(m[1]) / 1e6 / dur))
    err = p.stderr.read()
    if p.wait():
        raise RuntimeError("ffmpeg lỗi: " + err[-300:])


def run(slug: str, file: str | None = None) -> dict:
    """Dựng 1 composition: raea render → bản đăng (loudnorm) → raea check → (xoá bản gốc nếu cài vậy) → (clip ngắn: vào Chờ duyệt)."""
    import jobs
    c = comp_of(slug, file)
    d, conf = pdir(slug), cfg(slug)
    out = d / "out"
    out.mkdir(exist_ok=True)
    st0 = status(slug, c)
    t0 = time.time()

    def put(**kw):
        return set_status(slug, c, **kw)

    put(state="queued", step="Chờ lượt GPU (1 bản raea một lúc)…", pct=0, error=None)
    slot = jobs.Slots("raea", 1)
    slot.acquire()
    try:
        vs = versions(slug, c)
        need = max([x.get("master_size") or 0 for x in vs] + [0]) * 1.4 + (1 << 30)
        free = shutil.disk_usage(out).free
        if free < max(MIN_FREE, need):
            raise RuntimeError(f"Đĩa còn {free / 2**30:.1f} GB, cần ít nhất {max(MIN_FREE, need) / 2**30:.1f} GB để dựng. Dọn bớt rồi bấm Dựng lại.")
        v = max([x["v"] for x in vs] + [0]) + 1
        base = f"{c['out']}-v{v}"
        master, share, man, chk = out / f"{base}.mp4", out / f"{base}-share.mp4", out / f"{base}.render.json", out / f"{base}.check.json"
        log = out / f"{base}.log"
        exp = st0.get("render_secs") or 120   # raea không in tiến độ từng khung: ước theo lần dựng trước
        t1 = time.time()
        put(state="running", step="Đang dựng trên GPU (raea render)…", pct=0.01, v=v, started=t0, eta=int(exp))
        stop = threading.Event()

        def tick():
            while not stop.wait(2):
                e = time.time() - t1
                put(pct=round(min(0.7, 0.7 * e / exp), 3), eta=max(5, int(exp - e)))
        th = threading.Thread(target=tick, daemon=True)
        th.start()
        try:
            with log.open("w") as lf:
                p = subprocess.Popen([BIN, "render", c["file"], "-o", str(master.relative_to(d)), "--manifest", str(man.relative_to(d))],
                                     cwd=str(d), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
                tail: list[str] = []
                for ln in p.stdout:
                    if ln.startswith(("[WARN ", "[INFO ", "[DEBUG ")):   # cảnh báo thư viện (đọc mp4, svg) lặp hàng nghìn dòng, bỏ
                        continue
                    lf.write(ln)
                    tail = (tail + [ln.rstrip()])[-12:]
                    m = re.search(r"(\d+)\s*/\s*(\d+)\s*frames?", ln)   # phòng khi bản raea sau in tiến độ khung
                    if m and int(m[2]):
                        put(pct=round(0.7 * int(m[1]) / int(m[2]), 3))
                rc = p.wait()
        finally:
            stop.set()
        rsecs = round(time.time() - t1)
        if rc or not master.exists():
            raise RuntimeError("raea render lỗi: " + " | ".join(t for t in tail if t)[-500:])
        put(step="Đang làm bản đăng (chuẩn âm lượng -14 LUFS)…", pct=0.7, render_secs=rsecs, eta=None)
        dur = _dur(master)
        _ffmpeg_share(master, share, dur, lambda f: put(pct=round(0.7 + 0.22 * f, 3)))
        sdur = _dur(share)
        if not sdur or (dur and abs(sdur - dur) > 1.0):
            raise RuntimeError(f"Bản đăng không khớp độ dài bản gốc ({sdur} so với {dur} giây)")
        put(step="Đang soát bản đăng (raea check)…", pct=0.93)
        r = subprocess.run([BIN, "check", str(share.relative_to(d)), "--manifest", str(man.relative_to(d)), "--shape", c.get("shape") or "16:9", "-o", str(chk.relative_to(d))],
                           cwd=str(d), capture_output=True, text=True, errors="replace", timeout=1800)
        with log.open("a") as lf:
            lf.write("\n# raea check\n" + "\n".join(x for x in (r.stdout + r.stderr).splitlines() if not x.startswith(("[WARN ", "[INFO ", "[DEBUG "))) + "\n")
        summ = check_summary(chk, conf.get("known"))
        dropped = False
        if not conf.get("keep_master", True):   # chỉ xoá bản gốc của chính lần dựng này, sau khi bản đăng đã kiểm độ dài
            master.unlink(missing_ok=True)
            dropped = True
        short = None
        if c.get("publish") == "short":
            short = publish_short(slug, c["file"], v)
        secs = round(time.time() - t0)
        put(state="done", step="Xong", pct=1, v=v, error=None, eta=None, secs=secs, finished=time.time(), master_dropped=dropped, short_key=short,
            check={k: summ[k] for k in ("errors", "warns", "notes", "known")} if summ else None)
        return {"v": v, "share": str(share), "secs": secs, "check": summ}
    except Exception as e:
        put(state="error", step="Lỗi", error=f"{str(e)[:600]}", eta=None)
        raise
    finally:
        slot.release()


# ---------------------------------------------------------------- clip 9:16 → Video ngắn · Chờ duyệt
def publish_short(slug: str, file: str, v: int | None = None) -> str:
    """Bản đăng 9:16 của raea → 1 reel ở Video ngắn · Chờ duyệt, theo cách tools/lyricclip.py publish làm: thư mục data/clone/<key>/,
    MP4 thành <key>_clone.mp4, ảnh bìa, tài khoản 'raea:<dự án>' trong db. Dựng lại thì thay MP4 và bỏ duyệt cũ để anh xem lại.
    Không có film.html: clip này sửa bằng raea, không qua Claude."""
    import radar
    import studio
    c, conf = comp_of(slug, file), cfg(slug)
    if (c.get("shape") or "") != "9:16":
        raise ValueError("Chỉ clip dọc 9:16 mới vào Video ngắn")
    vs = [x for x in versions(slug, c) if x.get("share") and (v is None or x["v"] == v)]
    if not vs:
        raise ValueError("Chưa có bản đăng nào để đưa vào Video ngắn")
    x = vs[0]
    src = pdir(slug) / "out" / x["share"]
    pid = conf.get("project") or ""
    k = f"raea_{pid}_{slug}_{c['out']}"
    dd = studio.cdir(k)
    (dd / "project.txt").write_text(pid)
    title = c.get("title") or conf.get("title") or c["out"]
    story = {"chu_de": title, "kieu_hook": conf.get("kind") or "raea", "cau_truc": f"Dựng bằng raea · {slug}/{c['file']} · v{x['v']}", "tu_khoa": [],
             "tom_tat": c.get("summary") or "", "mo_ta": title}
    (dd / "content.json").write_text(json.dumps({"raea": {"slug": slug, "file": c["file"], "v": x["v"]}, "duration": x.get("dur"), "scenes": [], "texts": [],
                                                 "speech": [], "audio": {"kind": "voice"}, "pace": {}, "rhythm": {}, "story": story}, ensure_ascii=False, indent=1))
    (dd / "story.json").write_text(json.dumps(story, ensure_ascii=False, indent=1))
    for f in ("approved.json", "gate.json", "cover.jpg", "publish.json"):   # bản mới: duyệt lại từ đầu
        (dd / f).unlink(missing_ok=True)
    shutil.copy2(src, dd / f"{k}_clone.mp4")
    t = min(1.5, max(0.2, (x.get("dur") or 2) / 3))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", str(dd / f"{k}_clone.mp4"), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4",
                    str(dd / "cover.jpg")], capture_output=True, timeout=120)
    studio.set_status(k, "done", 1, f"Clip raea đã xuất (v{x['v']})")
    acc, now = f"raea:{pid}", int(time.time())
    a_ = {"platform": "raea", "handle": pid, "url": "", "followers": 0, "name": "Dựng bằng raea", "metric_name": "views", "scanned": 0, "updated": now}
    v_ = {"id": k, "url": "", "caption": title, "ts": now, "views": 0, "likes": None, "comments": None, "shares": None, "duration": x.get("dur") or 0,
          "thumb": f"clone/{k}/cover.jpg", "pinned": False, "metric": 0, "outlier": 0, "metric_name": "views", "key": k, "platform": "raea", "account": acc,
          "handle": "raea", "top": True, "first_seen": now, "updated": now}

    def fn(db):
        db["accounts"].setdefault(acc, a_)
        db["videos"].setdefault(k, v_).update(updated=now, caption=title, thumb=v_["thumb"], duration=v_["duration"])
    radar.update_db(fn)
    return k


# ---------------------------------------------------------------- đăng ký thư mục mới
def register(folder: str, pid: str, title: str, file: str, shape: str = "16:9", kind: str = "educate", edu: int | None = None) -> Path:
    d = Path(folder).expanduser().resolve()
    if not (d / file).exists():
        raise SystemExit(f"Không thấy {d / file}")
    if d.parent != RAEA:
        raise SystemExit(f"Thư mục phải nằm trong {RAEA} (dời vào rồi để symlink ở chỗ cũ)")
    f = d / "raea.json"
    if f.exists():
        raise SystemExit(f"{f} đã có")
    c = {"project": pid, "title": title, "kind": kind, "edu": edu, "keep_master": True, "known": [],
         "comps": [{"file": file, "out": Path(file).stem, "shape": shape, "publish": "short" if shape == "9:16" else None}]}
    f.write_text(json.dumps(c, ensure_ascii=False, indent=1))
    return f


def _cli(a: list[str]) -> None:
    if not a or a[0] in ("-h", "--help"):
        print(__doc__)
        return
    cmd = a[0]
    if cmd == "list":
        for p in listing(a[1] if len(a) > 1 else None):
            print(f"{p['slug']}  [{p.get('project')}] {p.get('title')}  keep_master={p['keep_master']}")
            for c in p["comps"]:
                st = c["status"]
                print(f"  {c['file']} ({c['shape']}) · {st.get('state') or 'chưa dựng'} {st.get('step') or ''} {st.get('error') or ''}")
                for v in c["versions"]:
                    ck = v.get("check")
                    print(f"    v{v['v']}: {v.get('share') or '-'} | gốc {v.get('master') or 'đã xoá'} | {v.get('dur')} s"
                          + (f" | soát: {ck['errors']} lỗi, {ck['warns']} cảnh báo, {ck['known']} báo nhầm đã biết" if ck else ""))
    elif cmd == "render":
        print("đã xếp việc", enqueue(a[1], a[2] if len(a) > 2 else None))
    elif cmd == "run":
        print(json.dumps(run(a[1], a[2] if len(a) > 2 else None), ensure_ascii=False, indent=1)[:2000])
    elif cmd == "short":
        print(publish_short(a[1], a[2], int(a[3]) if len(a) > 3 else None))
    elif cmd == "new":
        print(register(a[1], a[2], a[3], a[4], a[5] if len(a) > 5 else "16:9"))
    else:
        print(__doc__)


if __name__ == "__main__":
    _cli(sys.argv[1:])

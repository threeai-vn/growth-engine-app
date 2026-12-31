"""Clone Studio server: phục vụ data/ + API cho 3 bước Bóc nội dung → Clone (copy lệnh) → Render.

Chỉ nghe ở 127.0.0.1. Chạy bằng: ./radar serve
"""
from __future__ import annotations

import http.server
import json
import mimetypes
import os
import re
import subprocess
import sys
import threading
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import radar  # noqa: E402
import studio  # noqa: E402

DATA = radar.DATA
import jobs  # noqa: E402


MEDIA_EXT = (".mp4", ".m4a", ".mp3", ".wav", ".webm", ".mov")

class _Running:
    """Bài đang chờ / đang chạy, đọc từ hàng chờ trên đĩa (tools/jobs.py), không còn nằm trong bộ nhớ máy chủ."""

    def __contains__(self, k) -> bool:
        return k in jobs.active_keys()

    def add(self, k) -> None:
        pass

    def discard(self, k) -> None:
        pass


running = _Running()
SCAN = {"running": False, "label": "", "lines": [], "ok": None, "t": 0}
HT = {"running": False, "label": "", "lines": [], "ok": None, "t": 0}
import hashtag  # noqa: E402
import new_project  # noqa: E402
import formats  # noqa: E402
import brandkit  # noqa: E402
import assets as artassets  # noqa: E402
import planner  # noqa: E402
import publish  # noqa: E402
import posts
import longform
import aiconnect
import caidat
import perf
import chat
import mine
import resources
import library
import thumbs
import remotion

PRJ = studio.PRJ


# ------------------------------------------------------------------ đối thủ (competitors.txt)
def comp_lines(pid: str | None = None) -> list[str]:
    f = PRJ.competitors_file(pid or PRJ.DEFAULT)
    return f.read_text().splitlines() if f.exists() else []


def competitors(pid: str | None = None, db: dict | None = None) -> list[dict]:
    db = db if db is not None else radar.load_db()   # projects_info truyền db đã đọc sẵn: đỡ đọc lại db.json mỗi dự án (22/11/2026)
    out = []
    p_ = pid or PRJ.DEFAULT
    lf = longform.cfg(p_)["on"]
    pcl = posts.comp_list(p_)   # 25/12/2026: 1 hộp Đối thủ cho cả reel lẫn bài ảnh, dự án chưa có khuôn bài ảnh cũng đếm
    psd = posts.scanned(p_) if pcl else {}
    psc = {c["name"]: (c["url"], len((psd.get(c["url"]) or {}).get("posts", [])), (psd.get(c["url"]) or {}).get("title")) for c in pcl}
    tops: dict[str, int] = {}
    for v in db["videos"].values():
        if v.get("top"):
            tops[v.get("account")] = tops.get(v.get("account"), 0) + 1
    for ln in comp_lines(pid):
        t = radar.parse_target(ln) if ln.strip() and not ln.strip().startswith("#") else None
        if not t:
            continue
        platform, handle, url = t
        acc = db["accounts"].get(f"{platform}:{handle}", {})
        c = {"line": ln.strip(), "platform": platform, "handle": handle, "url": url, "name": acc.get("name"),
             "followers": acc.get("followers"), "updated": acc.get("updated"), "top": tops.get(f"{platform}:{handle}", 0),
             "scan": scan_state(scan_key(platform, handle))}
        if platform == "youtube" and lf:  # video dài của kênh (tools/longform.py)
            ch = longform.chan(handle)
            c |= {"long": len(longform.listing([handle])), "long_scan": scan_state(long_scan_key(handle)), "long_updated": ch.get("updated"),
                  "name": c["name"] or ch.get("name"), "followers": c["followers"] or ch.get("followers")}
        if platform == "facebook" and handle in psc:
            c |= {"post_url": psc[handle][0], "posts": psc[handle][1], "post_title": psc[handle][2], "post_scan": scan_state(post_scan_key(handle))}
        out.append(c)
    return out


# ------------------------------------------------------------------ quét đối thủ qua hàng chờ (mỗi kênh 1 việc, thợ chạy song song)
def scan_key(platform: str, handle: str) -> str:
    return "scan_" + re.sub(r"[^A-Za-z0-9._-]+", "_", f"{platform}_{handle}")


def scan_state(key: str) -> dict | None:
    """Trạng thái lượt quét gần nhất của 1 kênh: queued | running | done | error (+ dòng nhật ký cuối)."""
    j = jobs.active().get(key)
    st = jobs.scan_get(key)
    if j:
        return {"state": j["status"], "line": (st.get("lines") or [""])[-1] if j["status"] == "running" else "", "t": j.get("started") or j.get("t")}
    if not st:
        return None
    return {"state": "done" if st.get("ok") else "error", "line": st.get("summary") or (st.get("lines") or [""])[-1], "t": st.get("t")}


def enqueue_scans(lines: list[str], pid: str | None) -> dict:
    """Mỗi link kênh → 1 việc 'scan' trong hàng chờ. Kênh đang chờ / đang quét thì bỏ qua (không xếp trùng)."""
    pid = pid or PRJ.DEFAULT
    sc = PRJ.load(pid).get("scan") or {}
    n, top = int(sc.get("n", 40)), int(sc.get("top", 10))
    queued, skipped = 0, 0
    for ln in lines:
        t = radar.parse_target(ln)
        if not t:
            continue
        key = scan_key(t[0], t[1])
        if key in jobs.active_keys():
            skipped += 1
            continue
        jobs.scan_set(key, running=False, ok=None, lines=[], platform=t[0], handle=t[1], pid=pid, line=ln.strip())
        jobs.enqueue("scan", key, line=ln.strip(), pid=pid, platform=t[0], handle=t[1], n=n, top=top,
                     download=sc.get("download", True))   # 25/12/2026: "download": false = chỉ cập nhật số view, không tải mp4
        queued += 1
    return {"queued": queued, "skipped": skipped, "n": n, "top": top}


def post_scan_key(name: str) -> str:
    return scan_key("facebook", "post_" + name)


def enqueue_post_scans(pid: str, urls: list[str] | None = None) -> dict:
    """Mỗi đối thủ BÀI ĐĂNG (Facebook) → 1 việc 'scan' kiểu bài ảnh; đang chờ / đang quét thì bỏ qua."""
    queued = skipped = 0
    for c in posts.comp_list(pid):
        if c["platform"] != "facebook" or (urls and c["url"] not in urls):
            continue
        key = post_scan_key(c["name"])
        if key in jobs.active_keys():
            skipped += 1
            continue
        jobs.scan_set(key, running=False, ok=None, lines=[], platform="facebook", handle=c["name"], pid=pid, line=c["url"])
        jobs.enqueue("scan", key, line=c["url"], pid=pid, platform="facebook", handle=c["name"], mode="post")
        queued += 1
    return {"queued": queued, "skipped": skipped}


def has_posts(pid: str) -> bool:
    return (posts.pdir(pid) / "post" / "post.html").exists()


def sync_competitors(pid: str) -> dict:
    """Một Trang Facebook là đối thủ ở CẢ HAI luồng: có trong danh sách reel thì thêm vào danh sách bài đăng và ngược lại.
    Chỉ áp dụng cho dự án có luồng bài đăng. Trả các link vừa thêm ở mỗi bên để xếp việc quét."""
    if not has_posts(pid):
        return {"reels": [], "posts": []}
    fb = [c["url"] for c in competitors(pid) if c["platform"] == "facebook"]
    to_posts = posts.comp_add(pid, fb)["added"] if fb else []
    to_reels = []
    for c in posts.comp_list(pid):
        if c["platform"] != "facebook":
            continue
        try:
            if not add_competitor(c["url"], pid)["exists"]:
                to_reels.append(c["url"])
        except ValueError:
            pass
    return {"reels": to_reels, "posts": to_posts}


def posts_state(pid: str) -> dict:
    d = posts.listing(pid)
    sc = posts.scanned(pid)
    for c in d["competitors"]:
        c["scan"] = scan_state(post_scan_key(c["name"])) if c["platform"] == "facebook" else {"state": "unsupported", "line": "Chưa quét được Instagram"}
        c["count"] = len((sc.get(c["url"]) or {}).get("posts", []))
        c["title"] = (sc.get(c["url"]) or {}).get("title") or c["name"]
    d["inspo"] = posts.inspo(pid)
    try:
        import fbcomment
        c = fbcomment.cfg(pid)
        d["fc_cfg"] = {"on": c["on"] and bool(c["page"]), "text": c["text"], "image": ""}
        src_ = ROOT / c["image"]
        if d["fc_cfg"]["on"] and src_.is_file():   # chép ảnh sang data/ để giao diện xem được (data/ là thư mục phát file)
            dst_ = posts.POSTS / pid / "_fc-image.png"
            if not dst_.exists() or dst_.stat().st_mtime < src_.stat().st_mtime:
                _shutil.copyfile(src_, dst_)
            d["fc_cfg"]["image"] = f"posts/{pid}/_fc-image.png?t={int(dst_.stat().st_mtime)}"
    except Exception:  # noqa: BLE001
        d["fc_cfg"] = {"on": False}
    return d


SCAN_QUIET, SCAN_TOTAL = 12 * 60, 60 * 60   # giây: im lặng tối đa / tổng thời gian tối đa của 1 lượt quét


def long_scan_key(handle: str) -> str:
    return scan_key("youtube", "long_" + handle)


def enqueue_long_scans(pid: str, handles: set[str] | None = None) -> dict:
    """Dự án bật Long form: mỗi kênh YouTube thêm 1 việc quét tab /videos (top + mới nhất). handles=None: mọi kênh."""
    if not longform.cfg(pid)["on"]:
        return {"queued": 0, "skipped": 0}
    queued = skipped = 0
    for c in competitors(pid):
        if c["platform"] != "youtube" or (handles is not None and c["handle"] not in handles):
            continue
        key = long_scan_key(c["handle"])
        if key in jobs.active_keys():
            skipped += 1
            continue
        jobs.scan_set(key, running=False, ok=None, lines=[], platform="youtube", handle=c["handle"], pid=pid, line=c["line"])
        jobs.enqueue("scan", key, line=c["line"], pid=pid, platform="youtube", handle=c["handle"], mode="long")
        queued += 1
    return {"queued": queued, "skipped": skipped}


def long_notes(vid: str, k: str = "", text: str | None = None) -> dict:
    d = longform.LONG / "teardown" / re.sub(r"[^A-Za-z0-9_-]", "", vid)
    if not vid or not d.is_dir():
        return {}
    f = d / "notes.json"
    try:
        cur = json.loads(f.read_text())
    except Exception:
        cur = {}
    if k and text is not None:
        cur[k[:40]] = text[:5000]
        f.write_text(json.dumps(cur, ensure_ascii=False, indent=1))
    return cur


def long_state(pid: str) -> dict:
    cf = longform.cfg(pid)
    chans = [c for c in competitors(pid) if c["platform"] == "youtube"]
    act = jobs.active()
    lh = longform.link_handle(pid)
    adding = any(str(k).startswith(longform.LINK_KEY(pid)) for k in act)
    vids = longform.listing([c["handle"] for c in chans] + [lh]) if cf["on"] else []
    for v in vids:
        j = act.get(longform.dl_key(v["id"]))
        v["dl"] = j["status"] if j else ""
    return {"on": cf["on"], "cfg": cf, "videos": vids,
            "channels": [{"handle": c["handle"], "line": c["line"], "name": c.get("name") or "@" + c["handle"], "followers": c.get("followers"),
                          "updated": c.get("long_updated"), "scan": c.get("long_scan"), "url": c["url"].rsplit("/", 1)[0] + "/videos"} for c in chans]
            + ([{"handle": lh, "line": "", "name": "🔗 Video theo link", "link": True, "updated": longform.chan(lh).get("updated"),
                 "scan": {"state": "running"} if adding else None}] if adding or any(v["handle"] == lh for v in vids) else [])}


def scan_one(j: dict) -> None:
    """Chạy trong tiến trình của thợ (tools/runjob.py): quét đúng 1 kênh bằng radar.py, ghi nhật ký ra data/.queue/scan/<key>.json."""
    a, key = j.get("args") or {}, j["key"]
    lines: list[str] = []
    jobs.scan_set(key, running=True, ok=None, lines=[], started=time.time())
    ok = False
    try:
        cmd = ([sys.executable, "-u", str(ROOT / "tools" / "posts.py"), "scan", a["pid"], a["line"]] if a.get("mode") == "post"
               else [sys.executable, "-u", str(ROOT / "tools" / "longform.py"), "scan", a["pid"], a["line"]] if a.get("mode") == "long"
               else [sys.executable, "-u", str(ROOT / "radar.py"), a["line"], "--scan", str(a.get("n", 40)), "--top", str(a.get("top", 10)),
                     *([] if a.get("download", True) else ["--no-download"])])
        p = subprocess.Popen(cmd, cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, stdin=subprocess.DEVNULL,
                             start_new_session=True)
        # Chó canh: trình duyệt quét đôi khi treo im (đã gặp 1 lượt đứng 6 tiếng, giữ mất 1 làn quét Facebook).
        # Im quá SCAN_QUIET giây hoặc chạy quá SCAN_TOTAL giây thì dừng cả nhóm tiến trình của lượt quét.
        beat = {"t": time.time(), "killed": ""}
        t0 = time.time()

        def watch():
            import os as _os
            import signal as _signal
            while p.poll() is None:
                time.sleep(5)
                quiet, total = time.time() - beat["t"], time.time() - t0
                if quiet > SCAN_QUIET or total > SCAN_TOTAL:
                    beat["killed"] = (f"không có tín hiệu {int(quiet // 60)} phút" if quiet > SCAN_QUIET else f"chạy quá {SCAN_TOTAL // 60} phút")
                    try:
                        _os.killpg(p.pid, _signal.SIGKILL)
                    except Exception:
                        p.kill()
                    return

        threading.Thread(target=watch, daemon=True).start()
        bad = False
        for ln in p.stdout:
            beat["t"] = time.time()
            ln = ln.strip()
            if ln:
                bad = bad or "❌" in ln
                lines = (lines + [ln])[-8:]
                jobs.scan_set(key, running=True, lines=lines)
        ok = p.wait() == 0 and not bad  # radar.py vẫn thoát mã 0 khi 1 kênh lỗi, nên xét cả dòng ❌
        if beat["killed"]:
            ok = False
            lines.append(f"❌ Lượt quét bị treo ({beat['killed']}), đã dừng. Bấm quét lại kênh này.")
    except Exception as e:
        lines.append(f"{type(e).__name__}: {e}")
    finally:
        summ = next((x for x in reversed(lines) if "❌" in x), None) or next((x for x in reversed(lines) if "✅" in x), None) or (lines[-1] if lines else "")
        jobs.scan_set(key, running=False, ok=ok, lines=lines, summary=summ.strip())


def add_competitor(raw: str, pid: str | None = None) -> dict:
    t = radar.parse_target(raw)
    if not t:
        raise ValueError("Không nhận ra link trang (Facebook Page / TikTok @ / IG / YouTube kênh)")
    if any(c["platform"] == t[0] and c["handle"] == t[1] for c in competitors(pid)):
        return {"platform": t[0], "handle": t[1], "exists": True}
    lines = comp_lines(pid)
    while lines and not lines[-1].strip():
        lines.pop()
    f = PRJ.competitors_file(pid or PRJ.DEFAULT)
    f.parent.mkdir(parents=True, exist_ok=True)
    if t[0] == "youtube" and longform.cfg(pid or PRJ.DEFAULT)["on"]:  # dự án có Long form: Shorts vào Reels, tab /videos do longform.py quét riêng
        raw = t[2].rsplit("/", 1)[0] + "/shorts"
    f.write_text("\n".join(lines + [raw.strip()]) + "\n")
    return {"platform": t[0], "handle": t[1], "exists": False}


def remove_competitor(line: str, pid: str | None = None) -> None:
    """Chỉ bỏ khỏi danh sách quét, video đã lấy về vẫn giữ."""
    PRJ.competitors_file(pid or PRJ.DEFAULT).write_text("\n".join(l for l in comp_lines(pid) if l.strip() != line.strip()) + "\n")


_PJ = {"t": 0.0, "n": 0, "d": None}   # 21/12/2026: nhiều nơi hỏi danh sách dự án cùng lúc thì tính 1 lần, giữ 4 giây; có lệnh ghi (POST) là bỏ bản giữ
_PJ_LOCK = threading.Lock()


def projects_info() -> list[dict]:
    with _PJ_LOCK:
        d = _PJ["d"]
        if d is not None and time.time() - _PJ["t"] < 4:
            return d
        n = _PJ["n"]
        d = _projects_info()
        _PJ.update(d=d if n == _PJ["n"] else None, t=time.time())
        return d


def _projects_info() -> list[dict]:
    """Danh sách dự án kèm số liệu: reel thuộc dự án = project.txt của reel, hoặc tài khoản nằm trong danh sách đối thủ của dự án."""
    db = radar.load_db()
    amap = PRJ.account_map()
    reg = PRJ.registry()
    for p in reg:   # ảnh đại diện concept của dự án (cho ô chọn concept khi tạo dự án mới): avatar trong brand/ nếu có
        p["logo"] = logo_da.url(p["id"])
        bd = PRJ.PROJECTS / p["id"] / "brand"
        av = sorted(bd.glob("avatar*.png")) if bd.is_dir() else []
        p["ref"] = ""
        if av:   # dùng lại bản chép trong data/posts/<pid>/_brand (chỗ trang Bộ nhận diện vẫn đọc); chưa có thì chép
            dst = posts.POSTS / p["id"] / "_brand" / av[0].name
            if not dst.exists() or dst.stat().st_mtime < av[0].stat().st_mtime:
                dst.parent.mkdir(parents=True, exist_ok=True); _shutil.copy2(av[0], dst)
            p["ref"] = f"posts/{p['id']}/_brand/{av[0].name}"
    stats = {p["id"]: {"competitors": len(competitors(p["id"], db)), "videos": 0, "extracted": 0, "cloned": 0, "mp4": 0,
                       "used": 0, "running": 0, "review": 0, "ready": 0, "last": 0, "cover": []} for p in reg}
    try:   # Podcast Studio (tools/podcast.py): dự án có tập podcast → mục Podcast trên thanh bên, số = tập chờ anh duyệt
        import podcast
        for p in reg:
            if (podcast.DIR / p["id"]).is_dir() or (p.get("podcast") or {}).get("on"):
                L = podcast.listing(p["id"])
                stats[p["id"]]["podcast"] = {"n": len(L), "review": sum(x["state"] == "review" or x["notes"] > 0 for x in L)}
    except Exception:
        pass
    try:   # ảnh bìa chờ duyệt sau khi render tập Remotion (tools/vreview.py)
        import vreview
        for p in reg:
            stats[p["id"]]["bia"] = vreview.pending_covers(p["id"])
            # 03/12 (anh): mục "Bản dựng" ở thanh bên: tập Remotion chờ duyệt / đang render / đã render (số MP4 trong thư mục thành phẩm)
            eps = [vreview.get(p["id"], x["ep"]) for x in vreview.listing(p["id"])]
            if eps:
                stats[p["id"]]["ep"] = {"n": len(eps), "review": sum(e["state"] in ("review", "error") for e in eps),
                                        "rendering": sum(e["state"] == "rendering" for e in eps), "mp4": sum(e["n_mp4"] for e in eps if e["state"] == "done"),
                                        "last": eps[-1]["ep"]}
    except Exception:
        pass
    try:   # 11/12: Duyệt video dài (tools/vlong.py): bản dài đã render, chưa duyệt
        import vlong
        for p in reg:
            L = vlong.listing(p["id"])
            if L:
                stats[p["id"]]["vlong"] = {"n": len(L), "review": sum(not x["done"] for x in L)}
    except Exception:
        pass
    # 05/12/2026: dòng "Bàn cắt karaoke" ở thanh bên: dự án có MV trong bàn cắt → số clip chưa xuất (chỉ đếm file, không đọc Video ngắn)
    for p in reg:
        kd = ROOT / "data" / "lyricclip" / p["id"]
        if kd.is_dir():
            cs = [x for x in kd.iterdir() if x.is_dir() and not x.name.startswith("_") and (x / "clip.json").exists()]
            if cs:
                stats[p["id"]]["karaoke"] = {"n": len(cs), "todo": sum(not (x / "out.mp4").exists() for x in cs)}
    frames: dict[str, list] = {}
    for k, v in db["videos"].items():
        d = studio.CLONE / k
        pt = d / "project.txt"
        pid = pt.read_text().strip() if pt.exists() else amap.get(v.get("account"), "")
        st = stats.get(pid)
        if st is None:
            continue
        st["videos"] += 1
        if not d.exists():
            continue
        st["extracted"] += (d / "content.json").exists()
        st["cloned"] += (d / "film.html").exists()
        mp4 = (d / f"{k}_clone.mp4").exists()
        used = (d / "used.json").exists()
        st["mp4"] += mp4 and not used
        if mp4 and not used:  # trang Dự án tách: chờ duyệt (chưa nghe duyệt) và chờ đăng (đã duyệt)
            try:
                ok = bool(studio.approved_info(k))
            except Exception:
                ok = False
            st["ready" if ok else "review"] += 1
        try:  # lần hoạt động gần nhất của dự án (dựng / render / đăng)
            st["last"] = max(st["last"], int(max((f.stat().st_mtime for f in (d / "status.json", d / "used.json", d / "film.html") if f.exists()), default=0)))
        except Exception:
            pass
        st["used"] += used
        st["running"] += k in running
        if mp4 and len(st["cover"]) < 4:
            cv, src = d / "cover.jpg", d / f"{k}_clone.mp4"  # ảnh bìa nhẹ cho trang Dự án (không để trình duyệt tải cả MP4)
            if not cv.exists() or cv.stat().st_mtime < src.stat().st_mtime:
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "4", "-i", str(src), "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", str(cv)],
                               capture_output=True, timeout=30)
            if cv.exists():
                st["cover"].append(k)
        sc = d / "scenes" / "s01.jpg"
        if not sc.exists():
            sc = d / "scenes" / "s00.jpg"
        if sc.exists():   # khung hình video đối thủ: ảnh dự phòng cuối cùng cho thẻ dự án
            frames.setdefault(pid, []).append((v.get("views") or 0, f"clone/{k}/scenes/{sc.name}"))
    for k, v in db["videos"].items():   # chưa có khung hình nào trên máy: thumbnail gốc của video đối thủ (tải 1 lần, lưu data/thumbs/_covers)
        pid = amap.get(v.get("account"))
        if pid in stats and v.get("thumb_url"):
            frames.setdefault(pid, []).append((-1e12 + (v.get("views") or 0), ("url", k, v["thumb_url"])))
    for p in reg:
        p["imgs"] = _project_imgs(p, stats[p["id"]], frames.get(p["id"], []))
    return [p | {"stats": stats[p["id"]], "accounts": sorted(a for a, x in amap.items() if x == p["id"])} for p in reg]


_COVERS = DATA / "thumbs" / "_covers"


def _frame(src: Path, name: str, at: float = 4) -> str:
    """Rút 1 khung hình nhẹ (360px) từ video, lưu ở data/thumbs/_covers; trả đường dẫn web hoặc ''."""
    dst = _COVERS / f"{name}.jpg"
    if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
        dst.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(at), "-i", str(src), "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", str(dst)],
                       capture_output=True, timeout=30)
    return f"thumbs/_covers/{dst.name}" if dst.exists() else ""


def _project_imgs(p: dict, st: dict, frames: list) -> list[str]:
    """Tối đa 4 ảnh cho thẻ dự án, theo thứ tự: avatar brand → bìa bản dựng → render Remotion → ảnh bài đăng → ảnh brand khác → khung hình video đối thủ (nhiều view nhất)."""
    out: list[str] = []
    add = lambda u: u and u not in out and len(out) < 4 and out.append(u)
    add(p.get("ref"))
    for k in st["cover"]:
        add(f"clone/{k}/cover.jpg")
    pd = posts.POSTS / p["id"]
    if pd.is_dir() and len(out) < 4:
        pics = [f for f in pd.glob("*/*") if f.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp") and f.parent.name != "_brand"]
        for f in sorted(pics, key=lambda f: f.stat().st_mtime, reverse=True)[:4]:
            add(f"posts/{p['id']}/{f.parent.name}/{f.name}")
    bd = PRJ.PROJECTS / p["id"] / "brand"
    if bd.is_dir() and len(out) < 4:
        for f in sorted(bd.glob("*.png")) + sorted(bd.glob("*.jpg")):
            if "watermark" in f.name or "avatar" in f.name:
                continue
            dst = posts.POSTS / p["id"] / "_brand" / f.name
            if not dst.exists() or dst.stat().st_mtime < f.stat().st_mtime:
                dst.parent.mkdir(parents=True, exist_ok=True); _shutil.copy2(f, dst)
            add(f"posts/{p['id']}/_brand/{f.name}")
    remote = []
    for _, u in sorted(frames, key=lambda x: x[0], reverse=True):
        if len(out) + len(remote) >= 4:
            break
        if isinstance(u, tuple):
            dst = _COVERS / f"{u[1]}.jpg"
            if dst.exists():
                add(f"thumbs/_covers/{dst.name}")
            else:
                remote.append(u)
        else:
            add(u)
    if remote:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(4) as ex:
            for u in ex.map(_fetch_thumb, remote):
                add(u)
    return out


def _fetch_thumb(u: tuple) -> str:
    import urllib.request
    _, k, url = u
    dst = _COVERS / f"{k}.jpg"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=6) as r:
            b = r.read()
        if len(b) > 1000:
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(b)
            return f"thumbs/_covers/{dst.name}"
    except Exception:
        pass
    return ""


def scan_job(links: list[str], label: str, st: dict = SCAN, cmd: list[str] | None = None) -> None:
    SCAN_ = st
    SCAN_.update(running=True, label=label, lines=[], ok=None, t=time.time())
    try:
        p = subprocess.Popen(cmd or [sys.executable, "-u", str(ROOT / "radar.py"), *links], cwd=str(ROOT),
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, stdin=subprocess.DEVNULL)
        for ln in p.stdout:
            ln = ln.rstrip()
            if ln:
                SCAN_["lines"] = (SCAN_["lines"] + [ln])[-8:]
        p.wait()
        SCAN_["ok"] = p.returncode == 0
    except Exception as e:
        SCAN_["lines"].append(f"{type(e).__name__}: {e}")
        SCAN_["ok"] = False
    finally:
        SCAN_["running"] = False


# ------------------------------------------------------------------ Pattern Viral
BPM_B = [(0, 80, "< 80"), (80, 100, "80–99"), (100, 120, "100–119"), (120, 140, "120–139"), (140, 999, "≥ 140")]
PACE_B = [(0, 1.5, "< 1,5s"), (1.5, 2.5, "1,5–2,5s"), (2.5, 4, "2,5–4s"), (4, 6, "4–6s"), (6, 999, "≥ 6s")]


def patterns(pid: str | None = None) -> dict:
    """Thống kê pattern của các reel đã bóc, CHỈ trong dự án pid (reel thuộc dự án theo project.txt hoặc tài khoản đối thủ)."""
    import statistics as stt
    db = radar.load_db()["videos"]
    pid = pid or PRJ.DEFAULT
    amap = PRJ.account_map()
    vids, old, old_keys = [], 0, []
    for f in studio.CLONE.glob("*/content.json"):
        k = f.parent.name
        v = db.get(k)
        if not v:
            continue
        pt = f.parent / "project.txt"
        if (pt.read_text().strip() if pt.exists() else amap.get(v.get("account"), "")) != pid:
            continue
        c = json.loads(f.read_text())
        st = c.get("story") or {}
        if "pace" not in c or "story" not in c or (c.get("story") or {}).get("error"):
            old += 1
            old_keys.append(k)
        pc = c.get("pace") or studio.pace(c["scenes"], c["texts"], c["duration"])
        vids.append({"key": k, "thumb": v.get("thumb"), "url": v.get("url"), "handle": v.get("handle"),
                     "views": v.get("views") or 0, "viral": v.get("outlier") or 0, "caption": (v.get("caption") or "")[:120],
                     "bpm": (c.get("rhythm") or {}).get("bpm"), "on_beat": (c.get("rhythm") or {}).get("cuts_on_beat"),
                     "scene_s": pc.get("scene_median"), "text_s": pc.get("text_every"), "dur": c.get("duration"),
                     "topic": st.get("chu_de"), "hook": st.get("kieu_hook"), "structure": st.get("cau_truc"),
                     "keywords": st.get("tu_khoa") or []})

    def agg(items: list[dict]) -> dict:
        vs = [x["views"] for x in items]
        return {"n": len(items), "views": sum(vs), "avg_views": round(stt.mean(vs)) if vs else 0,
                "med_views": round(stt.median(vs)) if vs else 0,
                "avg_viral": round(stt.mean(x["viral"] for x in items), 1) if items else 0,
                "keys": [x["key"] for x in sorted(items, key=lambda x: -x["views"])[:6]]}

    def buckets(field: str, B) -> list[dict]:
        out = []
        for lo, hi, lab in B:
            its = [x for x in vids if x[field] is not None and lo <= x[field] < hi]
            if its:
                out.append({"label": lab, **agg(its)})
        return sorted(out, key=lambda b: -b["avg_views"])

    def group(fn) -> list[dict]:
        g: dict[str, list] = {}
        for x in vids:
            for kw in fn(x):
                if kw:
                    g.setdefault(kw.strip().lower(), []).append(x)
        return sorted(({"kw": k, **agg(v)} for k, v in g.items()), key=lambda r: (-r["views"], -r["n"]))

    return {"videos": sorted(vids, key=lambda x: -x["views"]), "outdated": old, "outdated_keys": old_keys,
            "bpm": buckets("bpm", BPM_B), "pace": buckets("scene_s", PACE_B), "text_pace": buckets("text_s", PACE_B),
            "keywords": group(lambda x: x["keywords"]), "topics": group(lambda x: [x["topic"]]),
            "hooks": group(lambda x: [x["hook"]]), "structures": group(lambda x: [x["structure"]])}


def add_by_url(url: str) -> str:
    """Dán link 1 reel bất kỳ → tải về, thêm vào db (nhóm 'Dán link')."""
    import yt_dlp
    radar.MEDIA.mkdir(parents=True, exist_ok=True)
    with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "skip_download": True}) as ydl:
        d = ydl.extract_info(url, download=False)
    platform = ("facebook" if ("facebook" in url or "fb." in url) else "tiktok" if "tiktok" in url
                else "instagram" if "instagram" in url else "youtube")
    vid = str(d.get("id"))
    key = f"{platform}_manual_{vid}"
    item = {"id": vid, "url": d.get("webpage_url") or url, "thumb_url": d.get("thumbnail"), "video_url": None}
    db = radar.load_db()
    now = int(time.time())
    db["accounts"].setdefault("manual:dan-link", {"platform": platform, "handle": "dan-link", "url": "", "followers": None,
                                                   "name": "Dán link", "metric_name": "views", "scanned": 0, "updated": now})
    title = d.get("title") or ""
    rm = re.search(r"([\d.,]+\s*[KMB]?)\s+reactions", title, re.I)
    rec = {"key": key, "id": vid, "url": item["url"], "platform": platform, "account": "manual:dan-link", "handle": "dan-link",
           "caption": (d.get("description") or title)[:500], "ts": d.get("timestamp"), "views": d.get("view_count"),
           "likes": radar.parse_count(rm.group(1)) if rm else d.get("like_count"), "comments": d.get("comment_count"),
           "shares": None, "duration": d.get("duration"), "thumb_url": item["thumb_url"], "pinned": False,
           "metric": d.get("view_count") or 0, "outlier": 0, "metric_name": "views", "top": True,
           "first_seen": now, "updated": now}
    rec["thumb"] = radar.download_thumb(item, key)
    rec["file"] = radar.download_video(item, key)
    acc = db["accounts"]["manual:dan-link"]
    radar.hide([key], on=False)  # anh tự dán lại link của reel đã xoá: bỏ khỏi sổ chặn
    db = radar.update_db(lambda d: (d["accounts"].setdefault("manual:dan-link", acc), d["videos"].__setitem__(key, rec)))  # tải xong mới chèn vào db mới nhất
    return key


def ensure_video(key: str) -> Path:
    db = radar.load_db()
    v = db["videos"][key]
    f = DATA / v["file"] if v.get("file") else None
    if f and f.exists():
        return f
    studio.set_status(key, "extract", 0.01, "Tải video gốc")
    if v["platform"] in radar.ENRICH:
        v.update(radar.ENRICH[v["platform"]](v, key, True))
    else:
        v["file"] = radar.download_video(v, key)
    radar.update_db(lambda d: d["videos"].__setitem__(key, v))  # tải mất vài chục giây: chèn vào db mới nhất, không ghi đè bằng bản đọc lúc đầu
    if not v.get("file"):
        raise RuntimeError("Không tải được video gốc")
    return DATA / v["file"]


def job(action: str, key: str, fb: str = "", base: int = 0) -> None:
    try:
        if action == "fix" and base and not key.startswith("lyric_") and base != studio.current_version(key):  # góp ý cho 1 bản cũ: lấy bản đó làm gốc
            studio.restore(key, base)
        if action == "extract" or (action in ("auto", "ideas") and not (studio.CLONE / key / "content.json").exists()):
            studio.extract(key, ensure_video(key), radar.load_db()["videos"][key])
        if action == "auto":  # 1 click: bóc (nếu chưa) → Claude viết film.html → xem HTML trước khi render
            studio.auto_clone(key, fb)
            studio.mark_built(key)
            if base and (studio.CLONE / key / "film.html").exists() and studio.state(key).get("step") != "error":  # v=1: dựng xong render luôn để duyệt có tiếng
                studio.render(key)
        elif action == "render":
            studio.render(key, fb or None)
        elif action == "ideas":
            studio.remix_ideas(key)
        elif action == "remix":
            if studio.remix(key, int(fb or 0)):
                studio.mark_built(key)
                studio.render(key)
        elif action == "fix" and key.startswith("lyric_"):   # 03/12: clip karaoke không có film.html → Claude sửa lời / đoạn cắt theo góp ý, xuất lại
            import lyricclip
            lyricclip.feedback_fix(key, fb)
        elif action == "fix":  # góp ý → Claude sửa film.html → render lại luôn
            g = studio.CLONE / key / "gate.json"   # giữ kết quả soát của bản trước để trang so "đã hết / còn / phát sinh" sau khi sửa
            if g.exists():
                _shutil.copy2(g, studio.CLONE / key / "gate.prev.json")
            if studio.revise(key, fb):
                studio.mark_built(key)
                studio.render(key)
    except Exception as e:
        studio.set_status(key, "error", 1.0, f"{type(e).__name__}: {str(e)[:300]}")
    finally:
        running.discard(key)


PLAN_SLOTS = threading.BoundedSemaphore(3)  # tối đa 3 bài plan dựng cùng lúc (bấm 11 bài một lượt thì 8 bài kia xếp hàng): đỡ tranh máy và quota


def plan_job(pid: str, iid: int, stage: str = "build", note: str = "") -> None:
    """stage: script = chỉ viết kịch bản rồi dừng chờ anh duyệt · build = dựng hình + MP4 từ kịch bản đã duyệt (26/11/2026)."""
    key = planner.key_of(pid, iid)
    try:
        if not PLAN_SLOTS.acquire(blocking=False):
            studio.set_status(key, "ideas", 0.01, "Đang xếp hàng: chờ bài trước dựng xong (tối đa 3 bài cùng lúc)")
            PLAN_SLOTS.acquire()
        try:
            planner.write_script(pid, iid, note) if stage == "script" else planner.build(pid, iid)
        finally:
            PLAN_SLOTS.release()
    except Exception as e:
        studio.set_status(key, "error", 1.0, f"{type(e).__name__}: {str(e)[:300]}")
    finally:
        running.discard(key)


def plan_queue(pid: str, ids: list[int]) -> None:
    """Dựng lần lượt (mỗi lúc 1 bài, để không tranh máy và quota)."""
    for iid in ids:
        plan_job(pid, iid)


# ------------------------------------------------------------------ Kết nối app ngoài qua Composio CLI (trang /connect)
import shutil as _shutil  # noqa: E402

COMPOSIO = _shutil.which("composio") or str(Path.home() / ".local/bin/composio")
# App Growth Engine cần: slug Composio, tên, nhóm, dùng để làm gì. Thêm app mới thì thêm 1 dòng ở đây.
CONNECT_APPS = [
    ("facebook", "Facebook Page", "Đăng bài", "Đăng reel lên Page, đọc lượt xem và bình luận"),
    ("youtube", "YouTube", "Đăng bài", "Đăng Shorts, đọc số liệu kênh và bình luận"),
    ("instagram", "Instagram", "Đăng bài", "Đăng Reels lên tài khoản Business / Creator"),
    ("tiktok", "TikTok", "Đăng bài", "Đăng video lên TikTok"),
    ("telegram", "Telegram", "Báo việc", "Nhắn anh khi render xong, có lỗi hoặc hàng chờ trống"),
    ("discord", "Discord", "Báo việc", "Nhắn vào kênh Discord khi có việc xong hoặc lỗi"),
    ("googlesheets", "Google Sheets", "Dữ liệu và lịch", "Ghi báo cáo lượt xem hằng ngày của các kênh"),
    ("googlecalendar", "Google Calendar", "Dữ liệu và lịch", "Đưa lịch đăng của kế hoạch nội dung lên lịch"),
    ("googledrive", "Google Drive", "Dữ liệu và lịch", "Lưu MP4 và bộ đăng lên Drive"),
    ("notion", "Notion", "Dữ liệu và lịch", "Đẩy kịch bản, tiến độ sản xuất sang Notion"),
    ("gmail", "Gmail", "Dữ liệu và lịch", "Gửi báo cáo tổng kết qua email"),
]
_CONN = {"t": 0.0, "v": None}


def _composio(*args: str, timeout: int = 60) -> tuple[int, str]:
    try:
        r = subprocess.run([COMPOSIO, *args], capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL, cwd=str(Path.home()))
        return r.returncode, (r.stdout or "") + (r.stderr or "")
    except FileNotFoundError:
        return 127, "Chưa cài Composio CLI"
    except subprocess.TimeoutExpired:
        return 124, "Composio không trả lời (quá thời gian chờ)"


def _json_in(text: str):
    """Composio in JSON kèm vài dòng gợi ý: lấy khối JSON đầu tiên."""
    for i, ch in enumerate(text):
        if ch in "{[":
            try:
                return json.JSONDecoder().raw_decode(text[i:])[0]
            except Exception:
                continue
    return None


def connect_state(fresh: bool = False) -> dict:
    """Trạng thái kết nối: đã cài / đã đăng nhập Composio chưa, mỗi app có những tài khoản nào (ACTIVE = dùng được)."""
    now = time.time()
    if not fresh and _CONN["v"] and now - _CONN["t"] < 4:
        return _CONN["v"]
    if not Path(COMPOSIO).exists():
        out = {"installed": False, "logged_in": False, "apps": [], "other": []}
    else:
        who = _json_in(_composio("whoami", timeout=30)[1]) or {}
        conns = (_json_in(_composio("connections", "list", timeout=45)[1]) or {}) if who else {}
        acc = lambda slug: [{"id": a.get("id"), "status": a.get("status"), "alias": a.get("alias"), "word_id": a.get("word_id"),
                             "name": a.get("display_name") or a.get("provider_display_name")} for a in conns.get(slug) or []]
        known = {a[0] for a in CONNECT_APPS}
        out = {"installed": True, "logged_in": bool(who), "org": who.get("current_org_name"),
               "apps": [{"slug": sl, "name": nm, "group": gr, "use": use, "accounts": acc(sl)} for sl, nm, gr, use in CONNECT_APPS],
               "other": [{"slug": sl, "name": sl, "group": "App khác", "use": "", "accounts": acc(sl)} for sl in conns if sl not in known]}
    _CONN.update(t=now, v=out)
    return out


def connect_clean(toolkit: str | None = None, only_id: str | None = None) -> int:
    """Gỡ các kết nối DỞ (chưa cấp quyền xong / lỗi / hết hạn). Không bao giờ gỡ tài khoản ACTIVE; việc đó làm ở dashboard Composio."""
    conns = _json_in(_composio("connections", "list", timeout=45)[1]) or {}
    n = 0
    for slug, accs in conns.items():
        if toolkit and slug != toolkit:
            continue
        for a in accs:
            if a.get("status") == "ACTIVE" or (only_id and a.get("id") != only_id) or not re.fullmatch(r"[A-Za-z0-9_-]{4,60}", a.get("id") or ""):
                continue
            n += _composio("connections", "remove", a["id"], "--yes", timeout=45)[0] == 0
    _CONN["t"] = 0.0
    return n


def connect_remove(acc_id: str) -> dict:
    """Ngắt 1 tài khoản đã kết nối (kể cả ACTIVE) theo đúng mã. Bài đã hẹn giờ trên Facebook / YouTube không bị gỡ."""
    conns = _json_in(_composio("connections", "list", timeout=45)[1]) or {}
    hit = next(((slug, a) for slug, accs in conns.items() for a in accs if a.get("id") == acc_id), None)
    if not hit or not re.fullmatch(r"[A-Za-z0-9_-]{4,60}", acc_id):
        raise ValueError("Không thấy tài khoản này (có thể đã ngắt rồi)")
    code, text = _composio("connections", "remove", acc_id, "--yes", timeout=45)
    _CONN["t"] = 0.0
    if "schedule" in sys.modules:   # danh sách Trang / kênh của hộp hẹn giờ đọc lại
        sys.modules["schedule"]._TGT["t"] = 0
    if code != 0:
        raise ValueError(" ".join(text.split())[:300] or "Composio không ngắt được")
    slug, a = hit
    used = []   # dự án đang dùng tài khoản này để hẹn giờ đăng
    for p in PRJ.registry():
        c = (PRJ.load(p["id"]).get("publish") or {})
        if slug == "youtube" and c.get("yt_account") in (a.get("alias"), a.get("word_id"), acc_id):
            used.append(p.get("name") or p["id"])
        if slug == "facebook" and c.get("fb_page_id"):
            used.append(p.get("name") or p["id"])
        ch = (c.get("channels") or {}).get({"instagram": "ig", "tiktok": "tt"}.get(slug, "")) or {}
        if ch.get("account") and ch["account"] in (a.get("alias"), a.get("word_id"), acc_id):
            used.append(p.get("name") or p["id"])
    return {"ok": True, "toolkit": slug, "used": used}


def connect_link(toolkit: str, alias: str = "") -> dict:
    """Xin link cấp quyền cho 1 app (composio link <app> --no-wait). Trả redirect_url để giao diện mở tab mới."""
    toolkit = toolkit.strip().lower()
    if not re.fullmatch(r"[a-z0-9_]{2,40}", toolkit):
        raise ValueError("Tên app chỉ gồm chữ thường, số, gạch dưới (vd: youtube, googlesheets)")
    if alias and not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", alias):
        raise ValueError("Tên gợi nhớ chỉ gồm chữ, số, gạch ngang, gạch dưới")
    connect_clean(toolkit)  # mỗi lần bấm Kết nối tạo 1 bản ghi "chờ cấp quyền": dọn các bản dở cũ của app này trước, không để dồn
    code, text = _composio("link", toolkit, "--no-browser", "--no-wait", *(["--alias", alias] if alias else []), timeout=60)
    d = _json_in(text) or {}
    _CONN["t"] = 0.0
    if not d.get("redirect_url"):
        msg = " ".join(text.split())[:300]
        if "dashboard.composio.dev" in msg:   # app không có OAuth dùng chung (vd TikTok, kiểm 25/11/2026): Composio chỉ trả trang cài đặt, phải có ứng dụng developer riêng
            raise ValueError("Composio không có sẵn ứng dụng kết nối cho " + toolkit + ": cần ứng dụng developer riêng (Client ID + Secret) khai trong Composio."
                             + (" Không cần kết nối vẫn đăng được: mở Bộ đăng của video, chọn TikTok rồi đăng tay." if toolkit == "tiktok" else ""))
        if "alias" in msg.lower():
            raise ValueError("App này đã có tài khoản kết nối. Muốn thêm tài khoản thứ hai thì điền tên gợi nhớ (vd: kenh-2) rồi bấm lại.")
        raise ValueError(msg or f"Composio không trả link (mã {code})")
    return {"ok": True, "url": d["redirect_url"], "toolkit": toolkit, "account": d.get("connected_account_id")}


def jobs_board() -> dict:
    """Bảng theo dõi thợ (trang /workers): việc đang chạy / chờ lượt, vừa xong trong 1 giờ, thợ, làn, tải máy, nhật ký."""
    import os
    now = time.time()
    vids = radar.load_db()["videos"]
    names = {p["id"]: p.get("name") or p["id"] for p in PRJ.registry()}

    def info(key: str) -> dict:
        pid = studio.pid_of(key)
        return {"key": key, "project": pid, "project_name": names.get(pid, pid), "title": ((vids.get(key) or {}).get("caption") or "").strip()[:140],
                "handle": (vids.get(key) or {}).get("handle") or ""}

    def status(key: str) -> dict:
        try:
            return json.loads((studio.CLONE / key / "status.json").read_text())
        except Exception:
            return {}
    out, queued = [], set()
    for j in jobs.all_jobs():
        queued.add(j["key"])
        if j["kind"] == "scan":
            a, ss = j.get("args") or {}, jobs.scan_get(j["key"])
            out.append({"key": j["key"], "project": a.get("pid"), "project_name": names.get(a.get("pid"), a.get("pid")), "title": a.get("line", ""),
                        "handle": "", "id": j["id"], "kind": "scan", "status": j["status"], "tries": j.get("tries", 0), "t": j.get("t"),
                        "started": j.get("started"), "pid": j.get("pid"), "alive": jobs.alive(j["pid"]) if j.get("pid") else None,
                        "pct": None, "msg": (ss.get("lines") or [""])[-1] if j["status"] == "running" else "", "seen": ss.get("t")})
            continue
        if j["kind"] == "plangen":
            a = j.get("args") or {}
            out.append({"key": j["key"], "project": a.get("pid"), "project_name": names.get(a.get("pid"), a.get("pid")), "title": f"Lên {a.get('n') or 12} bài cho kế hoạch nội dung",
                        "handle": "", "id": j["id"], "kind": "plangen", "status": j["status"], "tries": j.get("tries", 0), "t": j.get("t"), "started": j.get("started"),
                        "pid": j.get("pid"), "alive": jobs.alive(j["pid"]) if j.get("pid") else None, "pct": None, "msg": (planner.JOB.get(a.get("pid")) or {}).get("msg", ""),
                        "seen": None, "eta": jobs.eta(j, now)})
            continue
        if j["kind"] == "raea":   # dựng raea (tools/raea_proj.py): tiến độ ở out/<tên>.studio.json
            import raea_proj
            a = j.get("args") or {}
            try:
                rs = raea_proj.status(a["slug"], raea_proj.comp_of(a["slug"], a.get("file")))
            except Exception:
                rs = {}
            out.append({"key": j["key"], "project": a.get("pid"), "project_name": names.get(a.get("pid"), a.get("pid")), "title": a.get("line") or f"Dựng raea {a.get('slug')}",
                        "handle": "", "id": j["id"], "kind": "raea", "status": j["status"], "tries": j.get("tries", 0), "t": j.get("t"), "started": j.get("started"),
                        "pid": j.get("pid"), "alive": jobs.alive(j["pid"]) if j.get("pid") else None, "pct": rs.get("pct") if j["status"] == "running" else 0,
                        "msg": rs.get("step", "") if j["status"] == "running" else "", "seen": rs.get("t"), "eta": rs.get("eta") or jobs.eta(j, now)})
            continue
        if j["kind"] == "eduwrite":   # Bài giảng 3 phút: máy viết script
            a = j.get("args") or {}
            out.append({"key": j["key"], "project": a.get("pid"), "project_name": names.get(a.get("pid"), a.get("pid")), "title": f"{ {'review': 'Kiểm', 'beats': 'Tách ý để nói cho', 'toqs': 'Chuyển sang câu hỏi'}.get(a.get('mode'), 'Viết + kiểm') } script bài giảng #{a.get('iid')}",
                        "handle": "", "id": j["id"], "kind": "eduwrite", "status": j["status"], "tries": j.get("tries", 0), "t": j.get("t"), "started": j.get("started"),
                        "pid": j.get("pid"), "alive": jobs.alive(j["pid"]) if j.get("pid") else None, "pct": None, "msg": "", "seen": None, "eta": jobs.eta(j, now)})
            continue
        st = status(j["key"])
        out.append({**info(j["key"]), "eta": jobs.eta(j, now), "id": j["id"], "kind": j["kind"], "status": j["status"], "tries": j.get("tries", 0), "t": j.get("t"),
                    "started": j.get("started"), "pid": j.get("pid"), "alive": jobs.alive(j["pid"]) if j.get("pid") else None,
                    "pct": st.get("pct") if j["status"] == "running" else 0, "msg": st.get("msg", "") if j["status"] == "running" else "", "seen": st.get("t")})
    recent = []
    for f in studio.CLONE.glob("*/status.json"):
        try:
            if now - f.stat().st_mtime > 3600 or f.parent.name in queued:
                continue
            st = json.loads(f.read_text())
            recent.append({**info(f.parent.name), "step": st.get("step"), "msg": st.get("msg", "")[:300], "t": st.get("t")})
        except Exception:
            pass
    for f in jobs.SCAN_DIR.glob("*.json"):
        try:
            ss = json.loads(f.read_text())
            if now - (ss.get("t") or 0) > 3600 or ss["key"] in queued or ss.get("ok") is None:
                continue
            recent.append({"key": ss["key"], "project": ss.get("pid"), "project_name": names.get(ss.get("pid"), ss.get("pid")), "title": ss.get("line", ""),
                           "handle": "", "step": "scanned" if ss.get("ok") else "error", "msg": (ss.get("summary") or (ss.get("lines") or [""])[-1])[:300], "t": ss.get("t")})
        except Exception:
            pass
    recent.sort(key=lambda r: -(r.get("t") or 0))
    wpid = None
    try:
        wpid = int((jobs.Q / "worker.pid").read_text().strip())
    except Exception:
        pass
    try:
        log = (jobs.Q / "worker.log").read_text().splitlines()[-60:]
    except Exception:
        log = []
    return {"now": now, "jobs": out, "recent": recent[:400], "recent_n": len(recent), "errors": len([r for r in recent if r["step"] == "error"]),
            "worker": {"pid": wpid, "alive": bool(wpid and jobs.worker_alive(wpid))}, "limits": {"llm": jobs.LLM_MAX, "render": studio.RENDER_SLOTS.n},
            "load": [round(x, 1) for x in os.getloadavg()], "cpus": os.cpu_count(), "log": log}


# ------------------------------------------------------------------ Hot reload giao diện (22/11/2026)
# Bộ vẽ dùng chung (tools/*.html|js) phát THẲNG từ tools/; giao diện React ở web/. Thanh bên hỏi /api/dev/ver mỗi 1,5 s,
# file đổi thì trang tự tải lại. Vẫn chép sang data/ (ui_sync) cho các bộ render mở bằng file://.
UI_DIR = ROOT / "tools"
import logo_da  # noqa: E402  logo dự án trên thanh bên
import webapp  # noqa: E402  giao diện React (web/, Vite)
# Đường dẫn kiểu /<slug>.html (công thức quy trình, dữ liệu cũ) mở đúng trang React /app/<slug>.
WEB_ALIAS = {"index": "videos"}


def web_ready() -> list[str]:
    """Các trang React đang bật (web/src/ready.json)."""
    try:
        return json.loads((ROOT / "web" / "src" / "ready.json").read_text())
    except Exception:
        return []


def web_redirect(path: str) -> str | None:
    m = re.fullmatch(r"/([\w-]+)\.html", path) if path != "/" else re.match(r"()", "")
    if not m:
        return None
    slug = "projects" if path == "/" else WEB_ALIAS.get(m[1], m[1])
    return "/app/" + slug if slug in web_ready() or slug in ("plan", "dist") else None   # plan, dist: trang đã gỡ 25/12/2026, main.jsx chuyển sang chỗ thay thế
UI_EXT = (".html", ".js", ".css")


def ui_files() -> list[Path]:
    return [f for f in UI_DIR.iterdir() if f.suffix in UI_EXT and f.is_file()]


def ui_sync() -> None:
    for f in ui_files():
        d = DATA / f.name
        try:
            if f.name != "index.html" and (not d.exists() or f.stat().st_mtime > d.stat().st_mtime):
                _shutil.copy2(f, d)
        except OSError:
            pass
    try:
        studio.sync_assets()   # lib.js + lib-*.js của dự án → data/ (film.html dùng)
    except Exception:
        pass


def ui_ver() -> int:
    fs = ui_files() + [*(ROOT / "projects").glob("*/lib-*.js")]
    return int(max((f.stat().st_mtime for f in fs if f.exists()), default=0) * 1000)


_refetch_locks: dict = {}
_refetch_fail: dict = {}


def refetch_media(key: str):
    """01/12/2026: video top còn tên trong sổ nhưng file mp4 có thể đã bị dọn.
    Không tải lại cả loạt (≈10 GB): video nào anh bấm xem thì tải lại video đó. Lỗi thì 10 phút sau mới thử lại."""
    if time.time() - _refetch_fail.get(key, 0) < 600:
        return None
    with _refetch_locks.setdefault(key, threading.Lock()):
        dest = radar.MEDIA / f"{key}.mp4"
        if dest.is_file():
            return dest
        v = radar.load_db()["videos"].get(key)
        if not v or not v.get("url"):
            return None
        try:
            r = radar.download_video(v, key)
        except Exception:
            r = None
        if not r or not dest.is_file():
            _refetch_fail[key] = time.time()
            return None
        if v.get("file") != r:
            radar.update_db(lambda d: d["videos"].get(key, {}).__setitem__("file", r))
        return dest


_thumb_sem = threading.Semaphore(3)


def refetch_thumb(key: str):
    """Ảnh bìa video đối thủ mất file: thử link cũ → yt-dlp hỏi link ảnh mới → cắt 1 khung từ video nếu có. Lỗi thì 10 phút sau thử lại."""
    k_ = "t:" + key
    if time.time() - _refetch_fail.get(k_, 0) < 600:
        return None
    dest = radar.MEDIA / f"{key}.jpg"
    with _thumb_sem:
        if dest.is_file():
            return dest
        v = radar.load_db()["videos"].get(key)
        if not v:
            return None
        try:
            if radar.download_thumb(v, key):
                return dest
            mp4 = radar.MEDIA / f"{key}.mp4"
            if v.get("url") and not mp4.is_file():
                import yt_dlp
                with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "skip_download": True, **radar.yt_auth(v["url"])}) as y:
                    t_ = (y.extract_info(v["url"], download=False) or {}).get("thumbnail")
                if t_ and radar.http_get(t_, dest):
                    radar.update_db(lambda d: d["videos"].get(key, {}).__setitem__("thumb_url", t_))
                    return dest
            if mp4.is_file():
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "0.5", "-i", str(mp4), "-frames:v", "1", "-vf", "scale=480:-2", str(dest)], timeout=30)
                if dest.is_file():
                    return dest
        except Exception:
            pass
        _refetch_fail[k_] = time.time()
        return None


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(DATA), **k)

    def log_message(self, *a):
        pass

    def send_response(self, code, message=None):
        self._code = code
        super().send_response(code, message)

    def end_headers(self):
        # ảnh thu nhỏ / video GỐC của đối thủ (data/media/) và font không bao giờ đổi → cho trình duyệt lưu đệm 7 ngày
        # (trước đây mỗi lần mở trang tải lại ~340 ảnh ≈ 14 MB). Mọi thứ khác (HTML, API, bản clone) luôn lấy mới.
        # chỉ lưu đệm khi trả file thật: lưu đệm cả 404 thì ảnh tải bù sau vẫn hiện trống suốt 7 ngày
        path = urllib.parse.urlparse(self.path).path
        if path.startswith(("/media/", "/fonts/")) and getattr(self, "_code", 200) < 300:
            self.send_header("Cache-Control", "public, max-age=604800, immutable")
        else:
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_ranged(self, f: Path, ctype: str) -> None:
        size, a, b = f.stat().st_size, 0, None
        rg = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
        if rg and (rg[1] or rg[2]):
            a = int(rg[1]) if rg[1] else max(0, size - int(rg[2]))
            b = int(rg[2]) if rg[1] and rg[2] else None
        else:
            rg = None
        b = size - 1 if b is None or b >= size else b
        if a > b:
            self.send_response(416); self.send_header("Content-Range", f"bytes */{size}"); self.end_headers(); return
        self.send_response(206 if rg else 200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes"); self.send_header("Content-Length", str(b - a + 1))
        if rg:
            self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
        self.end_headers()
        try:
            with f.open("rb") as fh:
                fh.seek(a); left = b - a + 1
                while left > 0:
                    chunk = fh.read(min(1 << 18, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk); left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def web_app(self, path: str) -> None:
        if webapp.up_cached():
            try:
                code, hd, body = webapp.fetch(path, dict(self.headers))
                self.send_response(code)
                for k in ("Content-Type", "ETag"):
                    if hd.get(k):
                        self.send_header(k, hd[k])
                self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body); return
            except Exception:
                pass
        f = webapp.dist_file(path)
        if not f:
            return self.js({"error": "Giao diện React chưa sẵn sàng: Vite đang khởi động và chưa có bản build (cd web && npm run build)"}, 503)
        b = f.read_bytes()
        self.send_response(200); self.send_header("Content-Type", (mimetypes.guess_type(f.name)[0] or "application/octet-stream")); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def _safe(self, fn):
        """Lỗi trong 1 yêu cầu: trả JSON {error} thay vì cắt kết nối (trước đây trình duyệt chỉ thấy "Không gọi được máy chủ",
        tưởng máy chủ sập dù nó vẫn chạy, 23/11/2026)."""
        import traceback
        try:
            return fn()
        except (BrokenPipeError, ConnectionResetError):
            return None
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            try:
                return self.js({"error": f"Lỗi máy chủ: {type(e).__name__}: {str(e)[:300]}"}, 500)
            except Exception:
                return None

    def js(self, obj, code=200):
        if self.command == "POST":   # vừa ghi xong: danh sách dự án phải tính lại, bỏ TRƯỚC khi trả lời để lượt hỏi kế tiếp không nhận bản cũ
            _PJ["n"] += 1; _PJ["d"] = None
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        return self._safe(self._do_GET)

    def _do_GET(self):
        if (self.headers.get("Host") or "").split(":")[0] not in ("127.0.0.1", "localhost"):   # DNS rebinding: data/ có lịch sử chat và khoá
            return self.send_error(403)
        u = urllib.parse.urlparse(self.path)
        if not u.path.startswith("/app/") and any(x.startswith(".") for x in urllib.parse.unquote(u.path).split("/")):   # tệp ẩn trong data/ (.secrets.json, .fb-profile) không phát ra
            return self.send_error(404)
        q = urllib.parse.parse_qs(u.query)
        if u.path == "/":   # 21/12/2026: mở app là vào Trang chủ
            self.send_response(302); self.send_header("Location", "/app/home"); self.end_headers(); return
        if u.path == "/projects":
            self.send_response(302); self.send_header("Location", "/app/home"); self.end_headers(); return
        if u.path == "/projects.html":   # 21/12/2026: bỏ trang Dự án, quản lý ngay trên thanh bên
            self.send_response(302); self.send_header("Location", "/app/home"); self.end_headers(); return
        if (to_ := web_redirect(u.path)):   # trang đã chuyển sang React: link cũ vẫn dùng được
            self.send_response(302); self.send_header("Location", to_ + (("?" + u.query) if u.query else "")); self.end_headers(); return
        if re.fullmatch(r"/app/[\w.-]+\.(js|css)", u.path) and (UI_DIR / u.path[5:]).is_file():   # Vite gắn /app/ vào script dùng chung (terms.js, sidebar.js…)
            u = u._replace(path=u.path[4:])
        if u.path == "/app" or u.path.startswith("/app/"):   # giao diện React: Vite (HMR) nếu đang chạy, không thì bản build web/dist
            return self.web_app(self.path if u.path != "/app" else "/app/")
        if u.path == "/api/ai":   # cổng vào (21/12/2026): AI nào đã kết nối, tools/aiconnect.py
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            return self.js(aiconnect.state((q.get("fresh") or [""])[0] == "1"))
        if u.path in ("/api/cai", "/api/cai_mau"):   # cài bằng 1 nút (21/12/2026), tools/caidat.py: phải gọi được cả khi app còn khoá
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            if u.path == "/api/cai":
                return self.js(caidat.state(bool(q.get("thu")), (q.get("bo") or [""])[0] if (q.get("bo") or [""])[0] in caidat.BO else "chinh"))
            f_ = caidat.mau((q.get("f") or [""])[0])
            return self.send_ranged(f_, mimetypes.guess_type(f_.name)[0] or "application/octet-stream") if f_ else self.send_error(404)
        if u.path.startswith("/api/") and u.path != "/api/dev/ver" and not aiconnect.is_open():
            return self.js({"error": "Chưa kết nối AI nào", "locked": True}, 401)
        if u.path == "/api/perf":   # hiệu suất máy (21/12/2026), tools/perf.py. ?brief=1: chỉ câu kết luận cho nút Cài đặt
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            return self.js(perf.brief() if q.get("brief") else perf.state())
        if u.path == "/api/videos_data":   # dữ liệu trang Video ngắn (bản React)
            return self.js(radar.viewer_data(radar.load_db()))
        if u.path == "/api/dev/ver":   # hot reload: dấu thời gian mới nhất của file giao diện
            ui_sync()
            return self.js({"v": ui_ver()})
        if re.fullmatch(r"/[\w.-]+\.(html|js|css)", u.path) and (UI_DIR / u.path[1:]).is_file():   # giao diện: phát thẳng bản gốc
            f_ = UI_DIR / u.path[1:]
            b_ = f_.read_bytes()
            self.send_response(200); self.send_header("Content-Type", (mimetypes.guess_type(f_.name)[0] or "text/plain") + "; charset=utf-8"); self.send_header("Content-Length", str(len(b_))); self.end_headers()
            self.wfile.write(b_); return
        if u.path == "/api/projects":
            L_, cat_ = projects_info(), set(PRJ.hidden())   # dự án đã cất: không vào danh sách, thanh bên có chỗ mở lại
            return self.js({"list": [p for p in L_ if p["id"] not in cat_], "cat": [{"id": p["id"], "name": p.get("name") or p["id"]} for p in L_ if p["id"] in cat_], "trash": PRJ.trash_list()})
        if u.path == "/api/assets":   # sổ Art assets của dự án (hình vẽ bằng code dùng lại)
            p_ = (q.get("p") or [""])[0]
            if p_ not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            return self.js(artassets.state(p_))
        if u.path == "/api/brandkit":   # nguồn + kết quả rút bộ nhận diện của một dự án
            p_ = (q.get("p") or [""])[0]
            if p_ not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            return self.js(brandkit.state(p_))
        if u.path == "/api/project_modes":   # định dạng nội dung dự án đang dùng + các bước quy trình của từng định dạng
            try:
                return self.js(formats.info((q.get("p") or [PRJ.DEFAULT])[0]))
            except Exception as e:
                return self.js({"error": str(e)[:200]})
        if m_ := re.fullmatch(r"/ai-logos/((?:nho/)?[\w-]+\.(?:png|webp))", u.path):   # logo AI đi kèm app
            f_ = ROOT / "resources/ai-logos" / m_[1]
            return self.send_ranged(f_, mimetypes.guess_type(f_.name)[0] or "image/png") if f_.is_file() else self.send_error(404)
        if u.path == "/fonts/Lexend.ttf" and not (ROOT / "data/fonts/Lexend.ttf").is_file():   # máy mới chưa có data/fonts: dùng bản đi theo app
            return self.send_ranged(ROOT / "web/src/assets/Lexend.woff2", "font/woff2")
        if (m_ := re.fullmatch(r"/media/([^/]+)\.jpg", u.path)) and (radar.MEDIA / f"{m_[1]}.jpg").is_file() and ".." not in m_[1] and "/" not in m_[1]:
            return self.send_ranged(radar.MEDIA / f"{m_[1]}.jpg", "image/jpeg")
        if (m_ := re.fullmatch(r"/media/([^/]+)\.jpg", u.path)) and ".." not in m_[1] and not any((radar.MEDIA / f"{k_}.jpg").is_file() for k_ in (m_[1], urllib.parse.unquote(m_[1]))):
            f2 = refetch_thumb(m_[1]) or refetch_thumb(urllib.parse.unquote(m_[1]))   # mã có sẵn "%" (kênh tên tiếng Trung): thử cả 2 cách đọc   # ảnh bìa mất (link cũ hết hạn): hỏi link ảnh mới, hoặc cắt khung từ video
            return self.send_ranged(f2, "image/jpeg") if f2 else self.send_error(404)
        if u.path == "/api/thucchien":   # Thực chiến (17/12/2026): buổi quay OBS, tools/thucchien.py
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            import thucchien
            return self.js(thucchien.state())
        if u.path == "/api/chat_kit" or u.path.startswith("/chatkit/"):   # khay bài của phiên chat (17/12/2026), tools/chatkit.py: danh sách + phát ảnh / video
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            import chatkit
            if u.path == "/api/chat_kit":
                return self.js(chatkit.state((q.get("c") or [""])[0]))
            m = re.fullmatch(r"/chatkit/([A-Za-z0-9-]+)/(b\d+)/(\d+)\.\w+", u.path)
            try:
                f_ = chatkit.path(m[1], m[2], int(m[3])) if m else None
            except (ValueError, IndexError):
                f_ = None
            return self.send_ranged(f_, mimetypes.guess_type(f_.name)[0] if f_.suffix.lower() in chatkit.ANH | chatkit.VIDEO else "application/octet-stream") if f_ else self.send_error(404)   # tệp khác chỉ tải về, không mở trong app
        if (m_ := re.fullmatch(r"/kitxem/([0-9a-f]{16})/([\w.-]+)", u.path)):   # bản xem trước của tệp trong khay (21/12/2026), tools/xemtep.py
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            import xemtep
            f_ = xemtep.tep(m_[1], m_[2])
            if not f_:
                return self.send_error(404)
            if f_.suffix != ".html":
                return self.send_ranged(f_, mimetypes.guess_type(f_.name)[0] or "application/octet-stream")
            b_ = f_.read_bytes()
            self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(b_)))
            self.send_header("X-Content-Type-Options", "nosniff"); self.send_header("Content-Security-Policy", "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'")   # chữ trong tệp không chạy được mã, không gọi ra mạng
            self.end_headers(); self.wfile.write(b_); return None
        if (m_ := re.fullmatch(r"/pjlogo/([\w-]+)\.png", u.path)):   # logo dự án (tools/logo_da.py)
            f_ = logo_da.path(m_[1])
            return self.send_ranged(f_, "image/png") if f_.is_file() else self.send_error(404)
        if u.path.startswith("/rpub/"):   # file của Remotion (remotion/public) cho trình phát trong khung chat, có Range để tua
            base_ = (ROOT / "remotion/public").resolve(); f = (base_ / urllib.parse.unquote(u.path[6:])).resolve()
            if not f.is_relative_to(base_) or not f.is_file():
                return self.send_error(404)
            return self.send_ranged(f, mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        if u.path.lower().endswith(MEDIA_EXT):   # video / âm thanh trong data/: trả theo Range để TUA được (bài dài, duyệt theo mốc giờ)
            f = Path(self.translate_path(u.path))
            if not f.is_file() and u.path.startswith("/media/") and "/" not in u.path[7:]:
                f = radar.MEDIA / u.path[7:]   # tên file có sẵn "%"
            if f.is_file():
                return self.send_ranged(f, mimetypes.guess_type(f.name)[0] or "application/octet-stream")
            m_ = re.fullmatch(r"/media/([^/]+)\.mp4", u.path)
            m_ = m_ if m_ and ".." not in m_[1] else None
            if m_ and (f2 := refetch_media(m_[1]) or refetch_media(urllib.parse.unquote(m_[1]))):   # video gốc đối thủ đã mất file (dọn ổ đĩa…): tải lại đúng lúc anh bấm xem
                return self.send_ranged(f2, "video/mp4")
        if u.path.startswith("/raea/"):   # bản dựng raea: /raea/<thư mục>/<file trong out/>, có Range để tua (tools/raea_proj.py)
            import raea_proj
            m = re.fullmatch(r"/raea/([a-z0-9][a-z0-9_-]{0,60})/([\w.-]+\.(?:mp4|png|jpg))", u.path)
            f = raea_proj.RAEA / m[1] / "out" / m[2] if m else None
            if not f or not f.is_file():
                return self.send_error(404)
            return self.send_ranged(f, mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        if u.path == "/api/raea":   # dự án raea của 1 dự án (lọc theo bài giảng ?edu=12): trạng thái dựng, phiên bản, tóm tắt soát
            import raea_proj
            e_ = (q.get("edu") or [""])[0]
            return self.js({"list": raea_proj.listing((q.get("p") or [None])[0], int(e_) if e_.isdigit() else None)})
        if u.path == "/api/lyricclips":   # bàn cắt clip karaoke của dự án
            import lyricclip
            p_ = (q.get("p") or [PRJ.DEFAULT])[0]; L_ = lyricclip.all_clips(p_)
            # lời cả bài của từng MV (nghe 1 lần, 23/11/2026): làn lời + điệp khúc trên bàn cắt
            import rights
            return self.js({"list": L_, "songs": {y: lyricclip.song_brief(p_, y) for y in {lyricclip.yt_of(c, c["id"]) for c in L_}}, "rights": rights.all_of(p_)})
        if u.path == "/api/reelcover":   # 03/12: bìa reel không mặt (tools/reel_cover.py): reel đã duyệt → bìa nháp tự tạo, trạng thái chốt / dán
            import reel_cover
            p_ = (q.get("p") or [PRJ.DEFAULT])[0]
            if not reel_cover.on(p_):
                return self.js({"on": False, "list": []})
            try:
                reel_cover.init(p_)
            except Exception as e:
                print("reelcover init:", e)
            import threading   # dán bù reel thiếu bìa / dán dở (chạy nền, mỗi reel vài giây)
            if not getattr(reel_cover, "_healing", False):
                def _h():
                    reel_cover._healing = True
                    try:
                        reel_cover.heal(p_)
                    finally:
                        reel_cover._healing = False
                threading.Thread(target=_h, daemon=True).start()
            st = reel_cover.state(p_)
            return self.js({"on": True, "list": [{"key": k, "slug": reel_cover.slug_of(k), "st": v} for k, v in st.items()]})
        if u.path == "/api/thumbstudio":   # Xưởng ảnh bìa (tools/thumb_studio.py, 23/11/2026): không e = danh sách bìa, có e = 1 bìa
            import thumb_studio
            p_, e_ = (q.get("p") or [PRJ.DEFAULT])[0], (q.get("e") or [""])[0]
            act = jobs.active_keys()
            if not e_:
                L_ = thumb_studio.listing(p_)
                for x in L_:
                    x["busy"] = any(k.startswith(f"thumbs:{p_}:{x['slug']}:") for k in act)
                return self.js({"list": L_})
            d_ = thumb_studio.get(p_, e_)
            d_["busy"] = [k.rsplit(":", 1)[-1] for k in act if k.startswith(f"thumbs:{p_}:{e_}:")]
            return self.js(d_)
        if u.path == "/api/rights":   # sổ bản quyền bài hát (tools/rights.py, 23/11/2026)
            import rights
            return self.js({"rights": rights.all_of((q.get("p") or [PRJ.DEFAULT])[0]), "status": rights.STATUS, "platforms": rights.PLATFORMS})
        if u.path.startswith("/vlong/"):   # Duyệt video dài (tools/vlong.py, 11/12): phát file bản dài "00 …mp4" của tập, có Range để tua
            import vlong
            m = re.fullmatch(r"/vlong/([a-z0-9-]+)/([A-Za-z0-9_-]+)\.mp4", u.path)
            try:
                if not m or m[1] not in PRJ.ids():
                    raise ValueError
                return self.send_ranged(vlong.path(m[1], m[2]), "video/mp4")
            except ValueError:
                return self.send_error(404)
        if u.path == "/api/vlong":   # danh sách bản dài cần duyệt của dự án
            import vlong
            p_ = (q.get("p") or [PRJ.DEFAULT])[0]
            if p_ not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 400)
            return self.js({"list": vlong.listing(p_)})
        if u.path == "/api/project":
            pid = q["p"][0]
            c = PRJ.load(pid)
            return self.js({k: c.get(k) for k in ("id", *PRJ.FIELDS)} | {"llm": (c.get("llm") or {}).get("cli", "claude"),
                           "bpm": (c.get("render") or {}).get("bpm", 96), "files": PRJ.files(pid), "clis": list(studio.LLM.PRESETS),
                            "music_default": (c.get("render") or {}).get("music_default", "code"), "voice": studio.voice_cfg(pid), "voices": studio.voice_options(),
                            "el_key": ("••••" + studio.secret("elevenlabs_key")[-4:]) if studio.secret("elevenlabs_key") else "",
                            "scan_n": (c.get("scan") or {}).get("n", 40), "scan_top": (c.get("scan") or {}).get("top", 10),
                            "safe": round(float((c.get("render") or {}).get("safe", 0.88) or 0) * 100),
                            "lib": (c.get("film") or {}).get("lib", "lib.js"), "has_tts": studio.TTS_PY.exists()})
        if u.path == "/api/pin_prev":   # Kho stock Pinterest: video xem trước. Có sẵn → gửi theo đoạn (Range); chưa có → phát ngay khi đang chuyển 540p
            import pinstock
            pid_ = re.sub(r"\D", "", (q.get("id") or [""])[0])
            try:
                f_ = pinstock.cached_prev(pid_)
                if not f_ and not (pinstock._item(pid_).get("hls")):
                    f_ = pinstock.preview(pid_)
            except Exception as e:
                return self.js({"error": str(e)[:200]}, 404)
            if f_:
                size = f_.stat().st_size; a_, b_ = 0, size - 1
                m_ = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
                if m_ and (m_.group(1) or m_.group(2)):
                    if m_.group(1):
                        a_ = int(m_.group(1)); b_ = min(int(m_.group(2)), size - 1) if m_.group(2) else size - 1
                    else:
                        a_ = max(0, size - int(m_.group(2)))
                    self.send_response(206); self.send_header("Content-Range", f"bytes {a_}-{b_}/{size}")
                else:
                    self.send_response(200)
                self.send_header("Content-Type", "video/mp4"); self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Length", str(b_ - a_ + 1)); self.send_header("Cache-Control", "max-age=86400"); self.end_headers()
                try:
                    with open(f_, "rb") as fh:
                        fh.seek(a_); left = b_ - a_ + 1
                        while left > 0:
                            ch = fh.read(min(1 << 16, left))
                            if not ch:
                                break
                            self.wfile.write(ch); left -= len(ch)
                except (BrokenPipeError, ConnectionResetError):
                    pass
                return
            self.send_response(200); self.send_header("Content-Type", "video/mp4"); self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close"); self.end_headers(); self.close_connection = True
            try:
                pinstock.stream_sd(pid_, lambda b: (self.wfile.write(b), self.wfile.flush()))
            except (BrokenPipeError, ConnectionResetError):
                pass
            return
        if u.path in ("/api/pin_status", "/api/pin_search", "/api/pin_saved", "/api/pin_info"):   # Kho stock Pinterest (01/12/2026)
            import pinstock
            try:
                if u.path == "/api/pin_status":
                    return self.js(pinstock.status())
                if u.path == "/api/pin_saved":
                    pj = (q.get("proj") or [""])[0]
                    return self.js({"items": pinstock.project_items(pj), "projects": pinstock.projects()} if pj else pinstock.saved())
                if u.path == "/api/pin_info":   # dán link 1 pin: thông tin pin (không cần đăng nhập)
                    return self.js(pinstock.info((q.get("id") or [""])[0]))
                return self.js(pinstock.search((q.get("q") or [""])[0], (q.get("b") or [""])[0], "pins" if (q.get("s") or [""])[0] == "pins" else "videos"))
            except Exception as e:
                return self.js({"error": str(e)[:300]})
        if u.path == "/api/icp":   # Thị trường & ICP: projects/<pid>/icp.json, chỉ đọc. Chưa có file → empty (trang hiện việc cần nghiên cứu)
            p_ = re.sub(r"[^a-z0-9-]", "", (q.get("p") or [PRJ.DEFAULT])[0])
            f_ = ROOT / "projects" / p_ / "icp.json"
            if not f_.is_file():
                return self.js({"empty": True, "pid": p_, "name": (PRJ.load(p_) or {}).get("name", p_) if (ROOT / "projects" / p_ / "project.json").is_file() else p_})
            return self.js(json.loads(f_.read_text()))
        if u.path == "/api/project_file":
            return self.js({"text": PRJ.read_file(q["p"][0], q["f"][0])})
        if u.path == "/connect":
            self.path = "/connect.html"
            return super().do_GET()
        if u.path == "/api/cong":   # cổng Metricool, Buffer (MCP trong Claude Code)
            return self.js(caidat.cong(bool(q.get("fresh"))))
        if u.path == "/api/connect":
            return self.js(connect_state(bool(q.get("fresh"))))
        if u.path == "/api/posts":
            return self.js(posts_state((q.get("p") or [PRJ.DEFAULT])[0]))
        if u.path == "/api/practice":   # Phòng tập nói (07/12/2026), tools/practice.py: danh sách, hoặc ?id= 1 lần quay
            import practice as _pr
            try:
                i_ = (q.get("id") or [""])[0]
                return self.js(_pr.get(i_) if i_ else _pr.listing())
            except ValueError as e:
                return self.js({"error": str(e)}, 404)
        if u.path == "/api/voice_notes":   # Giọng nói của anh (28/11/2026), tools/voice_notes.py
            import voice_notes as _vn
            return self.js(_vn.listing())
        if u.path.startswith("/vn/"):   # file ghi âm gốc
            import voice_notes as _vn
            f_ = _vn.audio_path(u.path[4:])
            if not f_:
                return self.js({"error": "Không có file"}, 404)
            return self.send_ranged(f_, mimetypes.guess_type(f_.name)[0] or ("audio/webm" if f_.suffix == ".webm" else "audio/mp4"))
        if u.path == "/api/nha":   # Tổng quan mọi dự án ở Trang chủ (21/12/2026), tools/nha.py
            import nha
            return self.js(nha.state())
        if u.path == "/api/noidung":   # lịch thật của các kênh đã nối, tools/noidung.py
            import noidung as _nd
            return self.js(_nd.state())
        if u.path == "/api/links":   # Link UTM + rút gọn (27/11/2026), tools/links.py
            import links as _lk
            return self.js(_lk.listing())
        if u.path == "/api/yt_session":   # phiên YouTube: video đã lên Facebook, chưa có trên kênh YouTube
            import yt_session
            try:
                return self.js(yt_session.candidates((q.get("p") or [PRJ.DEFAULT])[0], bool(q.get("fresh"))))
            except Exception as e:  # noqa: BLE001
                return self.js({"error": str(e)[:300]}, 500)
        if u.path == "/api/post_session":   # phiên đăng tay: chọn bài + xếp giờ
            import post_session
            pid_ = (q.get("p") or [PRJ.DEFAULT])[0]
            try:
                return self.js(post_session.plan(pid_, int((q.get("n") or ["0"])[0] or 0), (q.get("start") or [""])[0],
                                                 [s for s in (q.get("slots") or [""])[0].split(",") if s] or None, q.get("skip") or []))
            except Exception as e:  # noqa: BLE001
                return self.js({"error": str(e)[:300]}, 500)
        if u.path == "/workers":
            self.path = "/workers.html"
            return super().do_GET()
        if u.path == "/remotion":   # Remotion Studio nhúng trong Growth Engine (tools/remotion.py)
            self.path = "/remotion.html"
            return super().do_GET()
        if u.path == "/api/podcast":   # Podcast Studio (tools/podcast.py): ?p= danh sách tập · &e= 1 tập · &scenes=1 ảnh cảnh cũ
            import podcast
            p_ = (q.get("p") or [""])[0]
            if p_ not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            e_ = (q.get("e") or [""])[0]
            try:
                if e_ and (q.get("scenes") or [""])[0]:
                    return self.js({"scenes": podcast.scenes(p_, e_)})
                if (q.get("stock") or [""])[0]:   # kho clip nền dùng chung
                    return self.js({"stock": podcast.stock_list()})
                return self.js(podcast.get(p_, e_) if e_ else {"list": podcast.listing(p_)})
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if u.path == "/api/vreview":   # Duyệt bản dựng: ?p=&e= 1 tập, không e = danh sách tập
            import vreview
            p_ = (q.get("p") or [""])[0]
            if p_ not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            e_ = (q.get("e") or [""])[0]
            try:
                return self.js(vreview.get(p_, e_) if e_ else {"list": vreview.listing(p_)})
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if u.path == "/api/vcover":   # Ảnh bìa tập Remotion (tools/vcover.py): ?p= danh sách · &e= 1 tập · &i=&m= khung ứng viên · feed=1 reel đối thủ
            import vcover
            p_ = (q.get("p") or [""])[0]
            if p_ not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            e_, i_ = (q.get("e") or [""])[0], (q.get("i") or [""])[0]
            try:
                if (q.get("feed") or [""])[0]:
                    return self.js({"list": vcover.feed(p_)})
                if not e_:
                    return self.js({"list": vcover.listing(p_)})
                if i_ != "":
                    return self.js(vcover.cands(p_, e_, int(i_), (q.get("m") or ["open"])[0]))
                return self.js(vcover.state(p_, e_))
            except (ValueError, KeyError) as e:
                return self.js({"error": str(e)}, 400)
        if u.path == "/api/remotion":
            st = remotion.state()
            p_ = (q.get("p") or [""])[0]
            if p_ in PRJ.ids():
                st["project"] = (PRJ.load(p_).get("vlog") or {})
            return self.js(st)
        if u.path == "/api/jobs":
            return self.js(jobs_board())
        if u.path in ("/api/sched_cfg", "/api/sched_targets"):   # hẹn giờ đăng: cấu hình kênh của dự án + Trang / kênh đang kết nối
            import schedule
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            if u.path == "/api/sched_targets":
                return self.js(schedule.targets(bool(q.get("fresh"))) | {"use": schedule.usage()})
            return self.js({"cfg": schedule.cfg(p), "freqs": schedule.FREQS, "dry": schedule.dry(), "today": time.strftime("%Y-%m-%d")})
        if u.path in ("/api/dist", "/api/dist_accounts", "/api/kit"):   # Kênh đăng (tools/dist.py): bảng món × nền tảng của mọi dự án
            import dist
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            if p not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            try:
                if u.path == "/api/dist_accounts":
                    return self.js(dist.accounts(bool(q.get("fresh"))))
                if u.path == "/api/kit":   # Bộ đăng 1 món, đủ mọi nền tảng
                    return self.js(dist.kit(p, (q.get("id") or [""])[0]))
                return self.js(dist.board(p))
            except (ValueError, KeyError) as e:
                return self.js({"error": str(e)}, 400)
        if u.path == "/api/fb_hints":   # ô góp ý: câu hay gõ (chip) + góp ý chung dự án đã nhớ
            import learned
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            return self.js({"chips": learned.chips(p), "rules": learned.rules(p)})
        if u.path == "/api/gate_eval":   # báo đúng của máy soát theo nhãn anh gắn (30 ngày gần nhất, theo dự án)
            import gate_eval
            return self.js(gate_eval.labels_summary((q.get("p") or [None])[0], time.time() - 30 * 86400))
        if u.path == "/api/ping":
            return self.js({"ok": True})
        if u.path == "/api/state":
            keys = q.get("key") or [p.name for p in studio.CLONE.glob("*") if p.is_dir()]
            act = jobs.active()
            return self.js({k: {**studio.state(k), "running": k in running, "eta": jobs.eta(act[k]) if k in act else None} for k in keys})
        if u.path == "/api/publish":
            k = (q.get("key") or [""])[0]
            return self.js(publish.get(k) or {"empty": True, "top": publish.top_tags(studio.pid_of(k))[0]})
        if u.path == "/api/flow":  # 22/11/2026: quy trình dựng của dự án (projects/<pid>/quy-trinh.json) cho trang quy-trinh.html
            pid = (q.get("p") or [PRJ.DEFAULT])[0]
            f = ROOT / "projects" / pid / "quy-trinh.json"
            if not re.fullmatch(r"[\w-]+", pid) or not f.exists():
                return self.js({"error": "chưa có quy trình"})
            try:
                return self.js(json.loads(f.read_text()))
            except Exception as e:  # noqa: BLE001
                return self.js({"error": f"quy-trinh.json lỗi: {e}"})
        if u.path == "/api/educate":   # 23/11/2026: Bài giảng 3 phút (tools/educate.py)
            import educate
            pid = (q.get("p") or [PRJ.DEFAULT])[0]
            if pid not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            return self.js(educate.load(pid) | {"project": PRJ.load(pid).get("name"), "id": pid})
        if u.path == "/api/plan":
            pid = (q.get("p") or [PRJ.DEFAULT])[0]
            pl = planner.load(pid)
            for it in pl["items"]:
                if it.get("key"):
                    it["running"] = it["key"] in running
            return self.js(pl | {"project": PRJ.load(pid).get("name"), "id": pid})
        if u.path == "/api/patterns":
            return self.js(patterns((q.get("p") or [None])[0]) | {"project": PRJ.load((q.get("p") or [PRJ.DEFAULT])[0]).get("name")})
        if u.path == "/api/fb":
            return self.js({"logged_in": bool(hashtag.logged_in()), "job": HT})
        if u.path == "/api/hashtags":
            hashtag.OUT.mkdir(parents=True, exist_ok=True)
            fs = sorted(hashtag.OUT.glob("*.json"), key=lambda f: -f.stat().st_mtime)
            try:   # 24/12/2026: thẻ gợi ý = tag ngách của dự án (project.json → tag_strategy), bỏ tag quá rộng và tag thương hiệu
                S_ = PRJ.load((q.get("p") or [PRJ.DEFAULT])[0]).get("tag_strategy") or {}
            except Exception:
                S_ = {}
            goi = [hashtag.clean_tag(x["tag"]) for x in (S_.get("pillars") or []) + [f for f in S_.get("fixed") or [] if not f.get("cuoi")] if x.get("tag")]
            return self.js({"goi": [t for t in dict.fromkeys(goi) if t not in ("xuhuong", "viral", "ai")], "list": [{"tag": f.stem, "t": int(f.stat().st_mtime)} for f in fs]})
        if u.path == "/api/hashtag":
            f = hashtag.OUT / f"{hashtag.clean_tag(q['tag'][0])}.json"
            if not f.exists():
                return self.js({"error": "chưa quét"}, 404)
            d = json.loads(f.read_text())
            cur = {c["handle"] for c in competitors()}
            for pg in d["pages"]:
                pg["is_competitor"] = pg["handle"] in cur
            return self.js(d)
        if u.path == "/api/autoscan":   # trạng thái quét tự động hằng ngày; ?run=1 quét ngay, ?on=0|1 tắt / bật
            if (q.get("on") or q.get("run")) and self._foreign():
                return self.js({"error": "Chặn"}, 403)
            if q.get("on"):
                try:
                    st = json.loads(AUTOSCAN.read_text())
                except Exception:
                    st = {}
                st["on"] = q["on"][0] == "1"
                AUTOSCAN.parent.mkdir(parents=True, exist_ok=True)
                AUTOSCAN.write_text(json.dumps(st, ensure_ascii=False, indent=1))
            if q.get("run"):
                return self.js(daily_scan(force=True))
            try:
                return self.js(json.loads(AUTOSCAN.read_text()))
            except Exception:
                return self.js({})
        if u.path == "/api/mine":        # kênh của mình: thông tin anh nhập + số liệu theo dõi
            p_ = (q.get("p") or [PRJ.DEFAULT])[0]
            return self.js(mine.state(p_, [c["handle"] for c in competitors(p_) if c["platform"] == "youtube"]))
        if u.path in ("/api/thumb_rivals", "/api/thumb_search"):   # ảnh bìa đối thủ để thử bìa
            p_ = (q.get("p") or [PRJ.DEFAULT])[0]
            if p_ not in PRJ.ids():
                return self.js({"error": f"Không có dự án {p_}"}, 404)
            if u.path == "/api/thumb_rivals":
                try:
                    return self.js({"list": thumbs.rivals(p_, fresh=bool(q.get("fresh")))})
                except Exception as e:
                    return self.js({"list": [], "error": str(e)[:200]})
            if u.path == "/api/thumb_search":   # kết quả tìm kiếm YouTube thật cho 1 từ khoá (cached=1: chỉ đọc bản đã lưu)
                try:
                    return self.js({"list": thumbs.search(p_, (q.get("q") or [""])[0], cached=bool(q.get("cached")))})
                except Exception as e:
                    return self.js({"list": [], "error": str(e)[:200]})
        if u.path == "/api/library":     # kho nội dung (library/*.md) + mục đã gán cho dự án
            return self.js({"list": library.listing(), "picks": library.picks()})
        if u.path == "/api/tech":        # tab Công nghệ của 1 dự án: cấu hình đang chạy + ghi chú riêng + sổ chung
            try:
                return self.js(resources.project_tech((urllib.parse.parse_qs(u.query).get("p") or [PRJ.DEFAULT])[0]))
            except Exception as e:  # noqa: BLE001
                return self.js({"error": str(e)[:300]})
        if u.path == "/api/resources":   # bộ tài nguyên anh lưu (resources/*.md)
            return self.js({"list": resources.listing()})
        if u.path in ("/api/bia", "/bia1p.jpg"):   # ảnh bìa reel 1 phút (tools/bia1p.py)
            import bia1p
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            g = lambda k: (q.get(k) or [""])[0]
            try:
                return self.js(bia1p.doc(g("c"))) if u.path == "/api/bia" else self.send_ranged(bia1p.anh(g("t"), g("m"), g("n"), g("k") == "ngang"), "image/jpeg")
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if u.path == "/api/chat_out" or u.path.startswith("/chatout/"):   # bản đã xuất của phiên: danh sách + phát / tải file
            import chatcut
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            try:
                if u.path == "/api/chat_out":
                    import chatpub
                    c_ = (q.get("c") or [""])[0]
                    return self.js({**chatcut.outs(c_), "dang": chatpub.state(c_)})
                m_ = re.fullmatch(r"/chatout/([0-9a-f]{6,20})/([0-9a-f]{8})\.mp4", u.path)
                return self.send_ranged(chatcut.out_path(m_[1], m_[2]), "video/mp4") if m_ else self.send_error(404)
            except ValueError as e:
                return self.js({"error": str(e)}, 404)
        if u.path == "/api/chat_cut_raw":   # dữ liệu cho trình phát bản dựng ngay trong khung chat
            import chatcut
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            try:
                return self.js(chatcut.raw((q.get("c") or [""])[0]))
            except ValueError as e:
                return self.js({"error": str(e)})
        if u.path == "/api/chat_cut":   # bản dựng Remotion của phiên chat (tools/chatcut.py)
            import chatcut
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            try:
                return self.js(chatcut.view((q.get("c") or [""])[0]))
            except ValueError as e:
                return self.js({"error": str(e)}, 404)
        if u.path in ("/api/snaps", "/api/snap_img"):   # trang Chụp hình (19/12/2026), tools/chuphinh.py
            import chuphinh
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            if u.path == "/api/snaps":
                return self.js({"list": chuphinh.listing()})
            try:
                b_ = chuphinh.file_of((q.get("f") or [""])[0]).read_bytes()
            except (ValueError, OSError) as e:
                return self.js({"error": str(e)}, 404)
            self.send_response(200); self.send_header("Content-Type", "image/jpeg"); self.send_header("Content-Length", str(len(b_)))
            self.send_header("X-Content-Type-Options", "nosniff"); self.send_header("Cache-Control", "private, max-age=86400"); self.end_headers()
            self.wfile.write(b_); return None
        if u.path.startswith("/livenen/"):   # sóng nhạc của thẻ live (tools/live_nhac.py)
            import live
            n_ = u.path[9:]; f = live.live_show.live_nhac.D / n_
            return self.send_ranged(f, "text/plain") if re.fullmatch(r"song-[0-9a-f]{10}\.txt", n_) and f.is_file() else self.send_error(404)
        if u.path in ("/api/live_status", "/api/live_card"):   # Bàn live (20/12/2026), tools/live.py
            import live
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            if u.path == "/api/live_status":
                return self.js({**live._cfg()["card"], **live.live_show.overlay()} if q.get("card") else live.status())
            b_ = live.card_html()
            self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(b_)))
            self.send_header("Cache-Control", "no-store"); self.end_headers()
            self.wfile.write(b_); return None
        if u.path == "/api/chat_takes":   # video quay trong phiên chat: ?id= 1 video, hoặc ?c= cả phiên
            import chattake
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            try:
                if q.get("kbds"):   # mọi tập có kịch bản của dự án, kèm đã quay chưa (27/12/2026)
                    return self.js({"list": chattake.kich_ban_ds((q.get("p") or [""])[0] or (chattake.chat.get((q.get("c") or [""])[0]) or {}).get("pid") or "")})
                if q.get("kb"):   # kịch bản phiên đang quay theo
                    return self.js(chattake.kich_ban((q.get("c") or [""])[0]))
                return self.js(chattake.view(q["id"][0]) if q.get("id") else {"list": chattake.listing((q.get("c") or [""])[0])})
            except ValueError as e:
                return self.js({"error": str(e)}, 404)
        if u.path in ("/api/chat_vo", "/api/chat_thu"):   # tab Thu tiếng trong phiên chat (19/12/2026), tools/chatvo.py
            import chatvo
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            try:
                return self.js((chatvo.thu if u.path == "/api/chat_thu" else chatvo.listing)((q.get("c") or [""])[0]))
            except ValueError as e:
                return self.js({"error": str(e)}, 404)
        if u.path == "/api/hoso":   # dự án còn thiếu gì, hiện ở màn hình chat mới (29/12/2026)
            import hoso
            try:
                return self.js(hoso.kiem((q.get("p") or [""])[0]))
            except ValueError as e:
                return self.js({"error": str(e)}, 404)
        if u.path == "/api/growth":
            import chatskill
            return self.js(chatskill.growth())
        if u.path == "/api/chat_skills":   # menu / trong khung chat (29/12/2026)
            import chatskill
            return self.js({"list": chatskill.ds()})
        if u.path in ("/api/chat_sessions", "/api/chat_one", "/api/chat_file"):   # trang Chat với Claude (16/12/2026), tools/chatroom.py
            if self._foreign():
                return self.js({"error": "Chặn"}, 403)
            import chatroom
            if u.path == "/api/chat_sessions":
                return self.js({"list": chatroom.sessions((q.get("q") or [""])[0], (q.get("arch") or [""])[0] == "1")})
            if u.path == "/api/chat_one":
                fr = (q.get("from") or ["0"])[0]
                return self.js(chatroom.detail((q.get("id") or [""])[0], int(fr) if fr.isdigit() else 0))
            p_ = chatroom.file_of((q.get("f") or [""])[0])
            if not p_:
                return self.js({"error": "Không thấy tệp"}, 404)
            self.send_response(200)
            self.send_header("Content-Type", chatroom.mime(p_))
            self.send_header("Content-Length", str(p_.stat().st_size))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "sandbox")   # tệp html/svg không chạy được mã trong trang của app
            self.send_header("Cache-Control", "private, max-age=86400")
            self.end_headers()
            with open(p_, "rb") as f_:
                _shutil.copyfileobj(f_, self.wfile)
            return None
        if u.path == "/api/chat":        # 1 cuộc trò chuyện (?id=) hoặc danh sách của dự án (?p=)
            cid = (q.get("id") or [""])[0]
            return self.js(chat.get(cid) if cid else {"list": chat.listing((q.get("p") or [PRJ.DEFAULT])[0])})
        if u.path == "/api/ideas_note":   # sổ ý tưởng chưa làm của dự án: projects/<pid>/y-tuong.md (mỗi mục ##, dòng "Trạng thái:")
            p_ = (q.get("p") or [""])[0]
            if p_ not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            fn = PRJ.PROJECTS / p_ / "y-tuong.md"
            items, cur = [], None
            for ln in (fn.read_text().splitlines() if fn.exists() else []):
                if ln.startswith("## "):
                    cur = {"title": ln[3:].strip(), "status": "chưa làm", "date": "", "lines": []}; items.append(cur)
                elif cur is not None and ln.startswith("Trạng thái:"):
                    cur["status"] = ln.split(":", 1)[1].strip()
                elif cur is not None and ln.startswith("Ngày ghi:"):
                    cur["date"] = ln.split(":", 1)[1].strip()
                elif cur is not None and ln.strip():
                    cur["lines"].append(ln.strip())
            return self.js({"file": f"projects/{p_}/y-tuong.md", "items": items})
        if u.path == "/api/long_note":   # góp ý từng phần của bản nháp kịch bản (data/long/teardown/<id>/notes.json)
            return self.js({"notes": long_notes((q.get("id") or [""])[0])})
        if u.path == "/api/long":
            return self.js(long_state((q.get("p") or [PRJ.DEFAULT])[0]))
        if u.path == "/api/competitors":
            cl = competitors((q.get("p") or [None])[0])
            sts = [c["scan"]["state"] for c in cl if c.get("scan")]
            for c in cl:
                sts += [c[k]["state"] for k in ("long_scan", "post_scan") if c.get(k)]
            p_ = (q.get("p") or [None])[0] or PRJ.DEFAULT
            return self.js({"list": cl, "long": longform.cfg(p_)["on"], "has_posts": has_posts(p_),
                            "download": (PRJ.load(p_).get("scan") or {}).get("download", True),
                            "scan": {"running": sts.count("running"), "queued": sts.count("queued"),
                                                 "max": jobs.SCAN_MAX, "limits": jobs.SCAN_PLATFORM_MAX}})
        if u.path == "/api/prompt":
            k = q["key"][0]
            ok = (studio.CLONE / k / "content.json").exists()
            return self.js({"prompt": studio.prompt_for(k) if ok else ""})
        return super().do_GET()

    def _foreign(self) -> bool:
        """Chặn trang web khác (mở trong cùng trình duyệt) hoặc DNS rebinding gọi API của app. Cần thiết vì chat có full quyền chạy lệnh."""
        host = (self.headers.get("Host") or "").split(":")[0]
        if host not in ("127.0.0.1", "localhost"):
            return True
        org = self.headers.get("Origin") or ""
        if org and urllib.parse.urlparse(org).hostname not in ("127.0.0.1", "localhost"):
            return True
        site = self.headers.get("Sec-Fetch-Site") or ""
        return site not in ("", "same-origin", "same-site", "none")

    def do_POST(self):
        return self._safe(self._do_POST)

    def _do_POST(self):
        if self._foreign():
            return self.js({"error": "Chặn: yêu cầu không đến từ trang của Growth Engine"}, 403)
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        action = u.path.rsplit("/", 1)[-1]
        if action in ("ai_on", "ai_off", "ai_key", "ai_code", "ai_cancel"):   # kết nối AI (21/12/2026)
            n = int(self.headers.get("Content-Length") or 0)
            dd = json.loads(self.rfile.read(min(n, 20000)).decode() or "{}") if n else {}
            i_ = str(dd.get("id") or "")
            r = (aiconnect.key(i_, str(dd.get("key") or "")) if action == "ai_key" else aiconnect.code(i_, str(dd.get("code") or "")) if action == "ai_code"
                 else {"ai_on": aiconnect.connect, "ai_off": aiconnect.off, "ai_cancel": aiconnect.cancel}[action](i_))
            return self.js(r, 400 if r.get("error") else 200)
        if action in ("cai_chay", "cai_dung"):   # cài bằng 1 nút: chạy lúc app còn khoá
            n = int(self.headers.get("Content-Length") or 0)
            dd = json.loads(self.rfile.read(min(n, 20000)).decode() or "{}") if n else {}
            thu_ = bool(dd.get("thu"))
            bo_ = dd["bo"] if dd.get("bo") in list(caidat.BO) else "chinh"
            return self.js(caidat.dung(thu_, bo_) if action == "cai_dung" else caidat.chay(thu_, [str(x) for x in dd.get("goi") or []], self.server.server_address[1], bo_))
        if not aiconnect.is_open():
            self.close_connection = True   # body chưa đọc
            return self.js({"error": "Chưa kết nối AI nào", "locked": True}, 401)
        if action == "chat" and not aiconnect.on("claude"):   # chat nhanh ⌘J và các nút "Gửi Claude sửa" chỉ chạy bằng Claude
            self.close_connection = True
            return self.js({"error": "Chat nhanh chạy bằng Claude. Bạn nối Claude ở Cài đặt, hoặc dùng trang Chat với GPT / Gemini."}, 400)
        if action in ("pin_login", "pin_dl", "pin_reveal", "pin_parse", "pin_mark", "pin_delete", "pin_warm", "pin_proj_new"):   # Kho stock Pinterest (01/12/2026)
            import pinstock
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            try:
                if action == "pin_login":
                    return self.js(pinstock.login())
                if action == "pin_warm":   # chuyển sẵn mp4 cho các video sắp xem
                    return self.js(pinstock.warm([str(x) for x in (body.get("ids") or [])]))
                if action == "pin_delete":   # xoá file vào Thùng rác, sổ vẫn nhớ pin đã tải
                    return self.js(pinstock.delete([str(x) for x in (body.get("ids") or [])]))
                if action == "pin_mark":   # đã lên lịch Facebook: chuyển file sang "2 · Đã lên lịch/<giờ>" (on=false: trả về Chờ đăng)
                    return self.js(pinstock.mark([str(x) for x in (body.get("ids") or [])], body.get("on", True) is not False))
                if action == "pin_parse":   # kết quả tìm do tiện ích Chrome (tools/pin-ext) gửi về
                    return self.js(pinstock.parse(body.get("raw") or "{}"))
                if action == "pin_dl":   # col: tải cho 1 dự án video → Pinterest Stock/3 · Dự án/<col>/
                    return self.js(pinstock.download(str(body.get("id") or ""), str(body.get("q") or ""), str(body.get("col") or "")))
                if action == "pin_proj_new":
                    return self.js(pinstock.project_new(str(body.get("name") or "")))
                return self.js(pinstock.reveal(str(body.get("id") or "")))
            except Exception as e:
                return self.js({"error": str(e)[:300]})
        if action in ("thumbstudio_save", "thumbstudio_run", "thumbstudio_pick", "thumbstudio_face", "thumbstudio_preset", "thumbstudio_concept", "thumbstudio_ab"):   # Xưởng ảnh bìa
            import thumb_studio
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            if p not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            e = thumb_studio._slug(body.get("slug"))
            if not (thumb_studio.d_of(p, e) / "concepts.json").exists():
                return self.js({"error": "Chưa có bìa này"}, 404)
            try:
                if action == "thumbstudio_save":
                    return self.js(thumb_studio.save(p, e, body.get("concepts") or [], body.get("pick")))
                if action == "thumbstudio_face":   # xoá / khôi phục 1 mặt trong ô chọn
                    return self.js(thumb_studio.xoa_mat(p, e, str(body.get("id") or ""), bool(body.get("on"))))
                if action == "thumbstudio_ab":   # bộ A/B: lưu, chụp lại, ghi kết quả, xoá, mở thư mục
                    do, sid = str(body.get("do") or ""), thumb_studio._slug(body.get("id"))
                    if do in ("luu", "lai"):
                        key = f"thumbs:{p}:{e}:ab"
                        if key in jobs.active_keys():
                            return self.js({"error": "Đang chụp một bộ, đợi vài giây"}, 409)
                        if do == "luu":
                            sid = thumb_studio.bo_moi(p, e, [thumb_studio._slug(i) for i in body.get("ids") or []])
                        else:
                            thumb_studio._bo(p, e, sid)
                        jobs.enqueue("thumbab", key, pid=p, slug=e, sid=sid)
                        d_ = thumb_studio.get(p, e); d_["busy"] = ["ab"]
                        return self.js(d_)
                    if do == "xoa" and f"thumbs:{p}:{e}:ab" in jobs.active_keys():
                        return self.js({"error": "Đang chụp một bộ, đợi vài giây rồi xoá"}, 409)
                    return self.js(thumb_studio.bo_sua(p, e, sid, do, body))
                if action == "thumbstudio_concept" and body.get("do") in ("swap", "dup"):   # đổi chỗ / nhân bản
                    return self.js(thumb_studio.ban(p, e, body["do"], thumb_studio._slug(body.get("id")), int(body.get("to") or 0)))
                if action == "thumbstudio_concept":   # xoá / lấy lại 1 bản bìa
                    return self.js(thumb_studio.xoa_ban(p, e, thumb_studio._slug(body.get("id")), bool(body.get("on"))))
                if action == "thumbstudio_preset":   # lưu / xoá preset bố cục
                    return self.js(thumb_studio.preset(p, e, body.get("preset"), str(body.get("del") or "")))
                if action == "thumbstudio_pick":
                    thumb_studio.pick(p, e, thumb_studio._slug(body.get("id")))
                    return self.js(thumb_studio.get(p, e))
                step = body.get("step")
                if step not in ("faces", "make"):
                    return self.js({"error": "Bước không hợp lệ"}, 400)
                key = f"thumbs:{p}:{e}:{step}"
                if key not in jobs.active_keys():
                    jobs.enqueue("thumb" + step, key, pid=p, slug=e, ids=[thumb_studio._slug(i) for i in body.get("ids") or []])
                return self.js({"queued": key})
            except ValueError as ex:
                return self.js({"error": str(ex)}, 400)
        if action == "rights_save":   # đánh dấu bản quyền 1 MV trên 1 nền tảng; mark null = xoá dấu
            import rights
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            if p not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            try:
                return self.js({"rights": rights.put(p, str(body.get("yt") or ""), str(body.get("platform") or ""), body.get("mark"), str(body.get("title") or ""))})
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if action in ("lyricclip_save", "lyricclip_run", "lyricclip_del", "lyricsong_run"):   # clip karaoke 9:16 từ video dài (tools/lyricclip.py)
            import lyricclip
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            if p not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            if action == "lyricclip_save":   # lưu cài đặt cắt của nhiều video: [{id, handle, title, start, end, crop, cut}]
                for it in body.get("items") or []:
                    vid = re.sub(r"[^\w-]", "", str(it.get("id") or ""))
                    if vid:
                        lyricclip.put(p, vid, **{k: it[k] for k in ("vid", "handle", "title", "start", "end", "crop", "cut") if k in it})
                        y = re.sub(r"[^\w-]", "", str(it.get("vid") or ""))   # MV mới vào bàn cắt: nghe lời cả bài ngay (1 lần)
                        if y and not lyricclip.song_get(p, y) and "lyrsong_" + y not in jobs.active_keys():
                            lyricclip._song_put(p, y, state="queued", step="Chờ lượt…")
                            jobs.enqueue("lyricsong", "lyrsong_" + y, pid=p, yt=y, handle=str(it.get("handle") or ""), line=f"Nghe lời cả bài: {it.get('title') or y}")
                return self.js({"list": lyricclip.all_clips(p)})
            if action == "lyricsong_run":   # nghe lại lời cả bài (khi lỗi)
                y = re.sub(r"[^\w-]", "", str(body.get("yt") or ""))
                if y and "lyrsong_" + y not in jobs.active_keys():
                    lyricclip._song_put(p, y, state="queued", step="Chờ lượt…", error=None)
                    jobs.enqueue("lyricsong", "lyrsong_" + y, pid=p, yt=y, handle=str(body.get("handle") or ""), line=f"Nghe lời cả bài: {y}")
                return self.js({"ok": True})
            if action == "lyricclip_del":   # bỏ video khỏi bàn cắt (xoá cả clip đã xuất của video đó)
                vid = re.sub(r"[^\w-]", "", (q.get("id") or [""])[0])
                if vid and lyricclip.d_of(p, vid).is_dir():
                    _shutil.rmtree(lyricclip.d_of(p, vid))
                return self.js({"list": lyricclip.all_clips(p)})
            act = jobs.active_keys(); n_ = 0
            for vid in body.get("ids") or []:
                vid = re.sub(r"[^\w-]", "", str(vid)); key = "lyric_" + vid
                if not vid or key in act or not lyricclip.d_of(p, vid).is_dir():
                    continue
                lyricclip.put(p, vid, state="queued", step="Chờ lượt…", error=None, prog=0)
                jobs.enqueue("lyricclip", key, pid=p, id=vid, line=f"Clip karaoke 9:16: {lyricclip.get(p, vid).get('title') or vid}"); n_ += 1
            return self.js({"queued": n_, "list": lyricclip.all_clips(p)})
        if action.startswith("pod_"):   # Podcast Studio (tools/podcast.py)
            import podcast
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            n = int(self.headers.get("Content-Length") or 0)
            try:
                if p not in PRJ.ids():
                    raise ValueError("Không có dự án này")
                if action == "pod_scene_up":   # ảnh cảnh: thân = byte ảnh, ?e=
                    return self.js(podcast.upload_scene(p, (q.get("e") or [""])[0], self.rfile.read(n)))
                body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                ep = str(body.get("ep") or "")
                if action == "pod_create":
                    return self.js(podcast.create(p, str(body.get("title") or ""), str(body.get("aspect") or "16:9"), str(body.get("script") or ""), str(body.get("copy_scene") or ""),
                                                  str(body.get("date") or ""), str(body.get("greet") or ""), [str(c) for c in body.get("clips") or []]))
                if action == "pod_stock_add":   # kho nền video: dán link Pinterest (tools/podcast.py stock_add)
                    return self.js(podcast.stock_add(str(body.get("links") or "")))
                if action == "pod_stock_del":
                    return self.js(podcast.stock_del(str(body.get("id") or "")))
                if action == "pod_save":
                    return self.js(podcast.save(p, ep, body))
                if action == "pod_scene":
                    return self.js(podcast.set_scene(p, ep, body))
                if action == "pod_scene_restore":
                    return self.js(podcast.restore_scene(p, ep, str(body.get("name") or "")))
                if action == "pod_note_add":
                    return self.js(podcast.note_add(p, ep, body.get("t"), str(body.get("target") or "all"), str(body.get("text") or "")))
                if action == "pod_note_set":
                    return self.js(podcast.note_set(p, ep, str(body.get("id") or ""), str(body.get("st") or ""), body.get("reply")))
                if action == "pod_job":
                    return self.js(podcast.enqueue(p, ep, str(body.get("kind") or "")))
                if action == "pod_posted":
                    return self.js(podcast.posted(p, ep, body))
                return self.js({"error": "Không có lệnh này"}, 404)
            except (ValueError, KeyError) as e:
                return self.js({"error": str(e)}, 400)
        if action in ("vlong_add", "vlong_set", "vlong_ok", "vlong_meta"):   # Duyệt video dài (tools/vlong.py)
            import vlong
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            n = int(self.headers.get("Content-Length") or 0)
            try:
                body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                if p not in PRJ.ids():
                    raise ValueError("Không có dự án này")
                ep = str(body.get("ep") or "")
                if action == "vlong_add":
                    return self.js(vlong.add(p, ep, body.get("t"), str(body.get("text") or "")))
                if action == "vlong_set":
                    return self.js(vlong.set_note(p, ep, str(body.get("id") or ""), str(body.get("st") or ""), body.get("reply")))
                if action == "vlong_meta":   # bước 3: tiêu đề + mô tả + tag
                    return self.js(vlong.set_meta(p, ep, body, bool(body.get("ok"))))
                return self.js(vlong.approve(p, ep, body.get("ok", True) is not False))
            except (ValueError, KeyError) as e:
                return self.js({"error": str(e)}, 400)
        if action in ("vreview_add", "vreview_set", "vreview_approve", "vreview_covers", "vreview_chat", "vreview_chat_stop"):   # Duyệt bản dựng Remotion (tools/vreview.py)
            import vreview
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            n = int(self.headers.get("Content-Length") or 0)
            try:
                body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                if p not in PRJ.ids():
                    raise ValueError("Không có dự án này")
                ep = str(body.get("ep") or "")
                if action == "vreview_chat":
                    return self.js(vreview.chat_send(p, ep, str(body.get("comp") or ""), body.get("t"), str(body.get("text") or "")))
                if action == "vreview_chat_stop":
                    return self.js(vreview.chat_stop(p, ep))
                if action == "vreview_add":
                    return self.js(vreview.add(p, ep, str(body.get("comp") or ""), body.get("t"), str(body.get("text") or "")))
                if action == "vreview_set":
                    return self.js(vreview.set_note(p, ep, str(body.get("id") or ""), str(body.get("st") or ""), body.get("reply")))
                if action == "vreview_covers":
                    return self.js(vreview.covers_ok(p, ep, body.get("ok", True) is not False))
                return self.js(vreview.approve(p, ep))
            except (ValueError, KeyError) as e:
                return self.js({"error": str(e)}, 400)
        if action in ("vcover_face", "vcover_title"):   # đổi khung mặt / tiêu đề 1 bìa → render lại bìa đó
            import vcover
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            n = int(self.headers.get("Content-Length") or 0)
            try:
                body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                if p not in PRJ.ids():
                    raise ValueError("Không có dự án này")
                ep, i = str(body.get("ep") or ""), int(body.get("i"))
                if action == "vcover_face":
                    return self.js(vcover.set_face(p, ep, i, float(body.get("t"))))
                return self.js(vcover.set_title(p, ep, i, str(body.get("title") or "")))
            except (ValueError, KeyError, TypeError, RuntimeError) as e:
                return self.js({"error": str(e)}, 400)
        if action == "remotion_start":   # bật lại Remotion Studio (nút trên trang Remotion)
            remotion.OFF.unlink(missing_ok=True)
            return self.js({"state": remotion.ensure()} | remotion.state())
        if action == "remotion_stop":   # tắt để nhẹ máy (Cài đặt → Dịch vụ)
            remotion.stop()
            return self.js({"ok": True})
        if action in ("dist_channel", "dist_caption", "dist_mark"):   # Bộ đăng (web/src/lib/PubKit.jsx)
            import dist
            import platforms
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            n = int(self.headers.get("Content-Length") or 0)
            try:
                body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                if p not in PRJ.ids():
                    raise ValueError("Không có dự án này")
                pl, iid = str(body.get("plat") or ""), str(body.get("id") or "")
                if pl not in platforms.PLATFORMS:
                    raise ValueError("Không có nền tảng này")
                if action == "dist_channel":
                    return self.js({"channels": platforms.set_channel(p, pl, body)})
                if action == "dist_caption":
                    return self.js(dist.set_caption(p, iid, pl, body.get("text")))
                r = {"ok": True}
                for i in (body.get("ids") or [iid]):
                    r = dist.mark(p, str(i), pl, bool(body.get("on", True)))
                return self.js(r)
            except (ValueError, KeyError) as e:
                return self.js({"error": str(e)}, 400)
        if action in ("sched_cfg", "sched_plan", "sched_go", "sched_clear"):   # hẹn giờ đăng hàng loạt (tools/schedule.py)
            import schedule
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            try:
                if action == "sched_cfg":
                    return self.js({"cfg": schedule.set_cfg(p, body)})
                if action == "sched_plan":
                    return self.js({"plan": schedule.plan(p, [str(k) for k in body.get("keys") or []], str(body.get("start") or ""), body.get("slots") or None,
                                                          every=body.get("every"), weekdays=body.get("weekdays")),
                                    "busy": schedule.page_busy(p, bool(body.get("fresh")))})
                if action == "sched_clear":
                    return self.js({"ok": schedule.clear(str(body.get("key") or ""))})
                return self.js({"n": schedule.enqueue(p, body.get("items") or [], [x for x in body.get("plats") or [] if x in ("fb", "yt")])})
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if action == "learned":   # góp ý chung dự án: ?p=&op=add (body {text}) | op=del&i=
            import learned
            p = (q.get("p") or [PRJ.DEFAULT])[0]
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            op = (q.get("op") or [""])[0]
            L = learned.add(p, body.get("text", "")) if op == "add" else learned.delete(p, int((q.get("i") or ["-1"])[0])) if op == "del" else None
            return self.js({"rules": L} if L is not None else {"error": "op?"}, 200 if L is not None else 400)
        if action == "restart":   # nút Khởi động lại trên giao diện: nạp code mới, việc trong hàng chờ không mất (thợ chạy riêng)
            def _go():
                time.sleep(0.4)
                if os.environ.get("XPC_SERVICE_NAME") == "com.growthengine.serve":
                    subprocess.Popen(["launchctl", "kickstart", "-k", f"gui/{os.getuid()}/com.growthengine.serve"], start_new_session=True)
                else:
                    os.execv(sys.executable, [sys.executable] + sys.argv)
            threading.Thread(target=_go, daemon=True).start()
            return self.js({"ok": True})
        pid = (q.get("p") or [None])[0]
        if pid and pid not in PRJ.ids():
            return self.js({"error": f"Không có dự án {pid}"}, 404)
        if action in ("brand_src", "brand_meta", "brand_extract", "brand_src_del"):   # bộ nhận diện: nhận nguồn (file, link, chữ dán) rồi rút
            if not pid:
                return self.js({"error": "Thiếu dự án"}, 400)
            n = int(self.headers.get("Content-Length") or 0)
            if n > brandkit.MAXF:
                return self.js({"error": "File lớn hơn 40 MB"}, 413)
            body = self.rfile.read(n) if n else b""
            try:
                if action == "brand_src":
                    return self.js({"name": brandkit.add_file(pid, (q.get("name") or ["file"])[0], body)})
                if action == "brand_meta":
                    d = json.loads(body.decode() or "{}")
                    return self.js(brandkit.set_meta(pid, d.get("urls"), d.get("note")))
                if action == "brand_src_del":   # bỏ một file nguồn: dời vào thùng rác của tool
                    f = brandkit.sdir(pid) / brandkit._safe((q.get("name") or [""])[0])
                    if f.is_file():
                        t = ROOT / "data" / ".trash" / f"brand-src-{pid}"; t.mkdir(parents=True, exist_ok=True); f.rename(t / f"{int(time.time())}-{f.name}")
                    return self.js({"ok": True})
                brandkit._status(pid, step="Chờ tới lượt")
                jobs.enqueue("brandkit", f"brandkit:{pid}", pid=pid)
                return self.js({"ok": True})
            except Exception as e:
                return self.js({"error": str(e)[:200]}, 400)
        if action in ("practice_upload", "practice_update", "practice_del", "practice_clean", "practice_check", "practice_attach"):   # Phòng tập nói (07/12/2026)
            import practice as _pr
            n_ = int(self.headers.get("Content-Length") or 0)
            try:
                if action == "practice_upload":   # thân = file video; ?ext=&topic=
                    g_ = lambda k: (q.get(k) or [""])[0]
                    lv_ = {k: float(g_(k)) for k in ("syl", "wpm", "ta", "tb") if re.fullmatch(r"\d+(\.\d+)?", g_(k))}   # số đo trực tiếp trên trang (đếm âm tiết theo sóng) + ta/tb: giây cắt đầu/cuối (chế độ "Khi nói")
                    return self.js(_pr.upload(self.rfile, n_, g_("ext"), g_("topic"), lv_))
                if action == "practice_check":   # soát khung hình + ánh sáng: thân = ảnh JPEG chụp từ webcam
                    return self.js(_pr.check_frame(self.rfile.read(n_) if n_ < 20 << 20 else b"", (q.get("angle") or ["B"])[0]))
                if action == "practice_attach":   # file ghi riêng từng máy (ISO): ?id=&name=iso-<ô>.<đuôi>&s=&a=
                    g_ = lambda k: (q.get(k) or [""])[0]
                    return self.js(_pr.attach(self.rfile, n_, g_("id"), g_("name"), g_("s"), g_("a")))
                b_ = json.loads(self.rfile.read(n_) or b"{}") if n_ else {}
                if action == "practice_update":
                    return self.js(_pr.update(b_))
                if action == "practice_del":
                    return self.js(_pr.delete(str(b_.get("id") or "")))
                return self.js(_pr.clean(str(b_.get("id") or "")))
            except (ValueError, RuntimeError, subprocess.CalledProcessError) as e:
                return self.js({"error": str(e)[:300]}, 400)
        if action in ("voice_upload", "voice_update"):   # Giọng nói của anh (28/11/2026)
            import voice_notes as _vn
            n_ = int(self.headers.get("Content-Length") or 0)
            if action == "voice_upload":
                if n_ > _vn.MAX:
                    return self.js({"error": "File quá 300 MB"}, 413)
                g_ = lambda k: (q.get(k) or [""])[0]
                return self.js(_vn.upload(self.rfile.read(n_) if n_ else b"", g_("ext"), g_("title"), g_("kind")))
            return self.js(_vn.update(json.loads(self.rfile.read(n_) or b"{}") if n_ else {}))
        if action in ("links_create", "links_update", "links_shorten"):   # Link UTM (27/11/2026)
            import links as _lk
            n_ = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n_) or b"{}") if n_ else {}
            if action == "links_create":
                return self.js(_lk.create(body))
            if action == "links_shorten":
                return self.js(_lk.shorten(str(body.get("id") or "")))
            return self.js(_lk.update(body))
        if action == "tiktok_buffer":   # hẹn TikTok qua Buffer (dry=1: chỉ xem trước)
            import tiktok_buffer
            try:
                n_ = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n_) or b"{}") if n_ else {}
                return self.js(tiktok_buffer.plan(pid or PRJ.DEFAULT, int(body.get("hour") or 20), max(1, int(body.get("gap") or 2)),
                                                  bool(body.get("dry", True)), bool(body.get("songs"))))
            except Exception as e:  # noqa: BLE001
                return self.js({"error": str(e)[:300]}, 500)
        if action in ("yt_session_download", "yt_session_mark", "yt_session_unmark", "yt_session_tags", "yt_session_autofill"):
            import yt_session
            pid = pid or PRJ.DEFAULT
            try:
                if action == "yt_session_tags":
                    n_ = int(self.headers.get("Content-Length") or 0)
                    body = json.loads(self.rfile.read(n_) or b"{}") if n_ else {}
                    return self.js(yt_session.set_common_tags(pid, str(body.get("tags") or "")))
                if action == "yt_session_autofill":   # điền + hẹn giờ video đã kéo vào Studio (dry=1: chỉ xem trước)
                    n_ = int(self.headers.get("Content-Length") or 0)
                    body = json.loads(self.rfile.read(n_) or b"{}") if n_ else {}
                    return self.js(yt_session.autofill(pid, int(body.get("hour") or 20), max(1, int(body.get("gap") or 2)), bool(body.get("dry", True))))
                if action == "yt_session_download":
                    n_ = int(self.headers.get("Content-Length") or 0)
                    body = json.loads(self.rfile.read(n_) or b"{}") if n_ else {}
                    keys = [re.sub(r"[^A-Za-z0-9._-]", "", str(k)) for k in body.get("keys") or []]
                    return self.js(yt_session.download(pid, [k for k in keys if (yt_session.CLONE / k).is_dir()], int(body.get("per_day") or 15)))
                k_ = re.sub(r"[^A-Za-z0-9._-]", "", (q.get("key") or [""])[0])
                return self.js(yt_session.mark(k_, action == "yt_session_mark"))
            except Exception as e:  # noqa: BLE001
                return self.js({"error": str(e)[:300]}, 500)
        if action in ("post_session_mark", "post_session_unmark", "post_session_verify", "post_session_cfg", "post_session_download", "post_session_prep"):
            import post_session
            pid = pid or PRJ.DEFAULT
            i = re.sub(r"[^A-Za-z0-9._-]", "", (q.get("id") or [""])[0])
            try:
                if action == "post_session_mark":
                    return self.js(post_session.mark(pid, i, int((q.get("at") or ["0"])[0])))
                if action in ("post_session_download", "post_session_prep"):
                    n_ = int(self.headers.get("Content-Length") or 0)
                    body = json.loads(self.rfile.read(n_) or b"{}") if n_ else {}
                    if action == "post_session_prep":
                        return self.js(post_session.prep(pid, i))
                    return self.js(post_session.download(pid, [{"id": str(x["id"]), "at": int(x["at"])} for x in body.get("items") or []]))
                if action == "post_session_unmark":
                    return self.js(post_session.unmark(pid, i))
                if action == "post_session_cfg":
                    d = {}
                    if q.get("slots"):
                        d["post_slots"] = [s for s in q["slots"][0].split(",") if s]
                    if q.get("n"):
                        d["post_n"] = q["n"][0]
                    return self.js(post_session.set_cfg(pid, d))
                return self.js(post_session.verify(pid))
            except Exception as e:  # noqa: BLE001
                return self.js({"error": str(e)[:300]}, 500)
        if action in ("post_pin", "post_pin_export", "post_pin_done"):   # ghim Pinterest: làm ghim · tải 1 ghim · đánh dấu đã ghim
            pid = pid or PRJ.DEFAULT
            i = re.sub(r"[^A-Za-z0-9._-]", "", (q.get("id") or [""])[0])
            try:
                f = posts.POSTS / pid / i / "post.json"
                if not i or not f.exists():
                    raise ValueError("Không có bài này")
                k = int((q.get("k") or ["0"])[0])
                if action == "post_pin_export":
                    return self.js(posts.pin_export(pid, i, k))
                if action == "post_pin_done":
                    pins = json.loads(f.read_text()).get("pins") or []
                    pins[k]["done_at"] = int(time.time()) if (q.get("on") or ["1"])[0] == "1" else 0
                    posts._post_set(pid, i, pins=pins)
                    return self.js({"ok": True})
                if f"postpin_{pid}_{i}" in jobs.active_keys():
                    raise ValueError("Ghim của bài này đang được làm rồi")
                posts._post_set(pid, i, pin_status="đang làm", pin_error="")
                jobs.ensure_worker()
                jobs.enqueue("postpin", f"postpin_{pid}_{i}", pid=pid, ids=[i], line="Làm ghim Pinterest: " + i)
                return self.js({"ok": True})
            except (ValueError, IndexError) as e:
                return self.js({"error": str(e)}, 400)
        if action == "post_fc":   # bình luận đầu tự động (08/12/2026, tools/fbcomment.py): op=queue|cancel|dry|now, id=… (lặp được)
            import fbcomment
            pid = pid or PRJ.DEFAULT
            op = (q.get("op") or ["queue"])[0]
            ids = [re.sub(r"[^A-Za-z0-9._-]", "", x) for x in (q.get("id") or [])]
            try:
                if op == "queue":
                    return self.js(fbcomment.queue(pid, ids))
                if op == "cancel":
                    return self.js(fbcomment.cancel(pid, ids[0]))
                if op == "dry":
                    return self.js(fbcomment.dry(pid, ids[0]))
                if op == "now":   # khớp lại rồi gửi ngay nếu bài đã lên
                    fbcomment.queue(pid, ids[:1])
                    fc = fbcomment.match(pid, [{**fbcomment._post(pid, ids[0]), "id": ids[0]}]).get(ids[0]) or {}
                    if not fc.get("live"):
                        return self.js({"error": "Bài chưa lên Trang (máy vẫn giữ trong hàng chờ, lên là tự bình luận)", "fc": fc})
                    return self.js({"fc": fbcomment.comment(pid, ids[0])})
                return self.js({"error": "op lạ"}, 400)
            except (ValueError, RuntimeError) as e:
                return self.js({"error": str(e)[:300]}, 400)
        if action in ("post_status", "post_export"):
            pid = pid or PRJ.DEFAULT
            i = re.sub(r"[^A-Za-z0-9._-]", "", (q.get("id") or [""])[0])
            try:
                if action == "post_status":
                    if "approved" in q:   # duyệt / bỏ duyệt bài ảnh
                        posts.set_approved(pid, i, q["approved"][0] == "1")
                    else:
                        on_ = (q.get("posted") or ["1"])[0] == "1"
                        posts.set_posted(pid, i, on_)
                        if not on_:
                            import dist
                            dist.unmark_all(pid, "p:" + i)
                    return self.js({"ok": True})
                return self.js(posts.export(pid, i, reveal=(q.get("reveal") or ["1"])[0] == "1"))
            except ValueError as e:
                return self.js({"error": str(e)}, 404)
        if action == "post_inspo_del":  # xoá bài đối thủ (id=… lặp nhiều lần) + chặn quét lại
            pid = pid or PRJ.DEFAULT
            posts.inspo_hide(pid, q.get("id") or [])
            return self.js(posts_state(pid))
        if action == "post_fix":  # làm lại bài của mình theo góp ý (id=…, fb=…)
            pid = pid or PRJ.DEFAULT
            iid = re.sub(r"[^A-Za-z0-9._-]", "", (q.get("id") or [""])[0])
            fb = (q.get("fb") or [""])[0]
            key = "postfix_" + iid
            if key in jobs.active_keys():
                return self.js({"error": "Bài này đang được sửa rồi"}, 400)
            try:
                posts.fix_start(pid, iid, fb)
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
            jobs.ensure_worker()
            jobs.enqueue("postfix", key, pid=pid, id=iid, fb=fb, line="Sửa bài ảnh theo góp ý: " + iid)
            return self.js(posts_state(pid))
        if action in ("post_clone", "post_del"):
            pid = pid or PRJ.DEFAULT
            if action == "post_del":  # xoá 1 bài của mình (bài clone hỏng / không dùng)
                pid_ = re.sub(r"[^A-Za-z0-9._-]", "", (q.get("id") or [""])[0])
                d = posts.POSTS / pid / pid_
                if pid_ and not pid_.startswith("_") and (d / "post.json").exists():
                    _shutil.rmtree(d)
                return self.js(posts_state(pid))
            src = (q.get("id") or [""])[0]
            key = "postclone_" + posts.clone_id(src)
            if key in jobs.active_keys():
                return self.js({"error": "Bài này đang được clone rồi"}, 400)
            try:
                cid = posts.clone_start(pid, src)
            except ValueError as e:
                return self.js({"error": str(e)}, 404)
            jobs.enqueue("postclone", key, pid=pid, src=src, line="Clone bài ảnh: " + cid)
            return self.js({"id": cid, **posts_state(pid)})
        if action in ("post_competitor", "post_competitor_del", "post_scan"):
            pid = pid or PRJ.DEFAULT
            if action == "post_scan":  # url=… để quét 1 đối thủ; bỏ trống = quét mọi đối thủ, CẢ bài đăng lẫn reel
                if not q.get("url"):
                    sync_competitors(pid)
                    jobs.ensure_worker()
                    enqueue_scans([c["line"] for c in competitors(pid)], pid)
                return self.js({**enqueue_post_scans(pid, q.get("url")), **posts_state(pid)})
            if action == "post_competitor_del":
                posts.comp_del(pid, (q.get("url") or [""])[0])
                return self.js(posts_state(pid))
            raws = [x for u_ in q.get("url", []) for x in re.split(r"[\s,;]+", u_) if x.strip()]
            r = posts.comp_add(pid, raws)
            if not (r["added"] or r["dup"]):
                return self.js({**r, "error": "Không nhận ra link nào (cần link Trang Facebook hoặc Instagram)"}, 400)
            if r["added"]:
                jobs.ensure_worker()
                enqueue_post_scans(pid, r["added"])  # thêm xong là quét luôn, như đối thủ reel
                enqueue_scans(sync_competitors(pid)["reels"], pid)  # cùng Trang đó: quét luôn reel
            return self.js({**r, **posts_state(pid), "list": posts_state(pid)["competitors"]})
        if action == "library_pick":     # gán 1 mục của kho nội dung cho dự án (?p= rỗng = bỏ gán)
            k = (q.get("k") or [""])[0]
            if not k:
                return self.js({"error": "Thiếu mục"}, 400)
            return self.js({"picks": library.pick(k, (q.get("p") or [""])[0])})
        if action == "thucchien":   # 17/12/2026: làm tiếp / cắt lại / duyệt 1 buổi quay OBS (không đăng gì)
            import thucchien
            try:
                n = int(self.headers.get("Content-Length") or 0)
                return self.js(thucchien.save(json.loads(self.rfile.read(n).decode() or "{}") if n else {}))
            except Exception as e:
                return self.js({"error": str(e)[:200]}, 400)
        if action == "chat_kit":   # 17/12/2026: anh duyệt / góp ý / sửa chữ, trang, giờ 1 bài trong khay của phiên (không gửi gì lên Facebook)
            import chatkit
            try:
                n = int(self.headers.get("Content-Length") or 0)
                return self.js(chatkit.save(json.loads(self.rfile.read(n).decode() or "{}") if n else {}))
            except Exception as e:
                return self.js({"error": str(e)[:200]}, 400)
        if action == "visits":   # 24/12/2026: lượt mở từng trang (rr-visits của trình duyệt) → data/visits.json, để soát trang nào ít dùng. Nhiều trình duyệt thì giữ số lớn nhất
            n = int(self.headers.get("Content-Length") or 0)
            f_ = ROOT / "data" / "visits.json"
            try:
                body = json.loads(self.rfile.read(min(n, 50000)).decode() or "{}")
                V = json.loads(f_.read_text()) if f_.exists() else {}
                for k_, x_ in body.items():
                    o_ = V.get(k_) or {"n": 0, "t": 0}
                    V[str(k_)[:40]] = {"n": max(o_["n"], int(x_["n"])), "t": max(o_["t"], int(x_["t"]))}
                t_ = f_.with_suffix(".tmp"); t_.write_text(json.dumps(V, ensure_ascii=False, indent=1)); t_.replace(f_)
                return self.js({"ok": True})
            except Exception as e:
                return self.js({"error": str(e)[:200]}, 400)
        if action in ("noidung_save", "noidung_scan"):   # 17/12/2026: sửa nhịp bài/tuần · đọc lại lịch 5 Trang + YouTube (chỉ đọc, không đăng)
            import noidung as _nd
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                return self.js(_nd.save(body) if action == "noidung_save" else _nd.scan())
            except Exception as e:
                return self.js({"error": f"{type(e).__name__}: {str(e)[:200]}"}, 400)
        if action in ("mine_save", "mine_scan"):
            p_ = pid or PRJ.DEFAULT
            try:
                if action == "mine_save":
                    n = int(self.headers.get("Content-Length") or 0)
                    mine.save(p_, json.loads(self.rfile.read(n).decode() or "{}") if n else {})
                else:
                    mine.scan(p_)
            except Exception as e:
                return self.js({"error": f"{type(e).__name__}: {str(e)[:200]}"}, 400)
            return self.js(mine.state(p_, [c["handle"] for c in competitors(p_) if c["platform"] == "youtube"]))
        if action in ("cut_send", "cut_act", "cut_look", "cut_brief", "cut_ask", "cut_render", "cut_open", "out_open", "out_del", "bia_them", "bia_sua", "bia_chon", "bia_luu", "dang_xep", "dang_rut", "dang_chu"):
            import chatcut
            n = int(self.headers.get("Content-Length") or 0)
            dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            cid = str(dd.get("cid") or "")
            try:
                if action == "cut_brief":
                    import cutbrief
                    try:
                        return self.js(cutbrief.read(str(dd.get("text") or ""), [str(x) for x in (dd.get("takes") or [])[:50]], cid))
                    except ValueError:
                        raise
                    except Exception as e:  # noqa: BLE001  — Claude bận / trả sai kiểu: trang vẫn cho gửi thẳng chữ anh gõ
                        return self.js({"error": f"Chưa đọc được đề bài: {str(e)[:160]}"}, 502)
                if action == "cut_look":
                    return self.js(chatcut.look(cid, dd.get("look") or {}))
                if action == "cut_ask":
                    chatcut.view(cid); chatcut.ask(cid, dd.get("todo") or [], dd.get("brief") if isinstance(dd.get("brief"), dict) else None)
                    return self.js({"ok": True, "chat": chatcut.view(cid).get("chat")})
                if action == "cut_render":
                    return self.js(chatcut.render(cid, bool(dd.get("doc"))))
                if action.startswith("bia_"):
                    import bia1p
                    if action == "bia_them":
                        return self.js(bia1p.them(cid, [str(t) for t in dd.get("titles") or []]))
                    if action == "bia_luu":
                        return self.js(bia1p.luu(cid))
                    return self.js(bia1p.chon(cid, str(dd.get("id") or "")) if action == "bia_chon" else bia1p.sua(cid, str(dd.get("id") or ""), dd))
                if action.startswith("dang_"):   # Chờ đăng (tools/chatpub.py)
                    import chatpub
                    return self.js(chatpub.xep(cid, str(dd.get("pid") or "")) if action == "dang_xep" else chatpub.rut(cid) if action == "dang_rut" else chatpub.ghi_chu(cid, dd))
                if action == "out_open":
                    subprocess.run(["open", "-R", str(chatcut.out_path(cid, str(dd.get("id") or "")))], timeout=10)
                    return self.js({"ok": True})
                if action == "out_del":
                    import chatpub
                    return self.js({**chatcut.out_del(cid, str(dd.get("id") or "")), "dang": chatpub.state(cid)})
                if action == "cut_open":
                    f = chatcut.render_state(cid).get("file") or ""
                    if not Path(f).is_file():
                        raise ValueError("File không còn ở chỗ cũ")
                    subprocess.run(["open", "-R", f], timeout=10)
                    return self.js({"ok": True})
                if action == "cut_act":
                    return self.js(chatcut.act(cid, str(dd.get("clip") or ""), str(dd.get("act") or ""), *(dd.get("v") or [])))
                tk = [str(x) for x in (dd.get("takes") or [])[:50]]
                if not cid:   # quay ở màn phiên mới, chưa nhắn gì: tạo phiên giữ các video này
                    import chattake
                    for x in tk:
                        if chattake.meta(x).get("cid") != "":
                            raise ValueError("Video này thuộc phiên khác")
                    cid = chat.new_empty("Video quay " + time.strftime("%H:%M %d/%m"))["id"]
                    for x in dict.fromkeys(tk + [str(y) for y in (dd.get("adopt") or [])[:50]]):
                        if chattake.meta(x).get("cid") == "":
                            chattake._set(x, cid=cid)
                return self.js(chatcut.send(cid, tk, dd.get("look") or {}, dd.get("todo") or [], dd.get("brief") if isinstance(dd.get("brief"), dict) else None))
            except (ValueError, IndexError, TypeError, OSError, subprocess.CalledProcessError) as e:
                return self.js({"error": str(e)[:200]}, 400)
        if action.startswith("live_"):   # Bàn live: phát YouTube + Facebook cùng lúc (tools/live.py)
            import live
            n = int(self.headers.get("Content-Length") or 0)
            try:
                dd = json.loads(self.rfile.read(min(n, 20000)).decode() or "{}") if n else {}
                if action not in live.ACTIONS or not isinstance(dd, dict):
                    return self.js({"error": "Không có lệnh này"}, 404)
                return self.js(live.ACTIONS[action](dd))
            except (ValueError, TypeError, OSError, subprocess.SubprocessError) as e:
                return self.js({"error": str(e)[:300]}, 400)
        if action == "logo_set":   # đổi logo dự án từ menu ⋯ (tools/logo_da.py), thân = file ảnh
            n = int(self.headers.get("Content-Length") or 0)
            if n > logo_da.MAX:
                self.close_connection = True
                return self.js({"error": "Ảnh nặng quá 15 MB"}, 400)
            try:
                return self.js({"ok": True, "logo": logo_da.dat(q.get("p", [""])[0], self.rfile.read(n))})
            except (ValueError, OSError, subprocess.SubprocessError) as e:
                return self.js({"error": str(e)[:200]}, 400)
        if action == "folder_open":   # mở thư mục dự án trong Finder (tools/khung.py); không đặt tên project_* vì nhánh đó xử lý khác
            import khung
            try:
                return self.js(khung.open_dir(q.get("p", [""])[0]))
            except (ValueError, OSError) as e:
                return self.js({"error": str(e)[:200]}, 400)
        if action in ("snap_save", "snap_del", "snap_reveal"):   # trang Chụp hình (tools/chuphinh.py)
            import chuphinh
            n = int(self.headers.get("Content-Length") or 0)
            try:
                if action == "snap_save":
                    return self.js(chuphinh.save(n, self.rfile))
                dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                return self.js({"snap_del": chuphinh.delete, "snap_reveal": chuphinh.reveal}[action](str(dd.get("name") or "")))
            except (ValueError, OSError) as e:
                self.close_connection = True   # body có thể chưa đọc hết
                return self.js({"error": str(e)[:200]}, 400)
        if action in ("take_start", "take_chunk", "take_finish", "take_del", "take_reveal", "take_star", "take_kichban"):   # quay mặt trong phiên chat (tools/chattake.py)
            import chattake
            n = int(self.headers.get("Content-Length") or 0)
            g = lambda k: (q.get(k) or [""])[0]
            try:
                if action == "take_chunk":
                    return self.js(chattake.chunk(g("id"), g("k"), int(g("at") or 0), n, self.rfile))
                dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                if action == "take_start":
                    return self.js(chattake.start(str(dd.get("cid") or ""), dd.get("cams") or [], str(dd.get("doan") or "")))
                if action == "take_kichban":   # quay theo kịch bản (22/12/2026)
                    return self.js(chattake.kich_ban_dat(str(dd.get("cid") or ""), str(dd.get("src") or ""), str(dd.get("bai") or "")))
                if action == "take_star":
                    return self.js(chattake.star(str(dd.get("id") or ""), bool(dd.get("on"))))
                return self.js({"take_finish": chattake.finish, "take_del": chattake.delete, "take_reveal": chattake.reveal}[action](str(dd.get("id") or "")))
            except (ValueError, OSError) as e:
                self.close_connection = True
                return self.js({"error": str(e)[:200]}, 400)
        if action in ("vo_add", "vo_star", "vo_del", "vo_script", "vo_thu"):   # tab Thu tiếng trong phiên chat (tools/chatvo.py)
            import chatvo
            n = int(self.headers.get("Content-Length") or 0)
            try:
                if action == "vo_add":
                    return self.js(chatvo.add((q.get("c") or [""])[0], n, self.rfile))
                dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                cid, i_ = str(dd.get("cid") or ""), str(dd.get("id") or "")
                if action == "vo_thu":   # tab Nghe thử: thêm câu, chọn giọng
                    return self.js(chatvo.thu_set(cid, dd))
                return self.js(chatvo.star(cid, i_, bool(dd.get("on"))) if action == "vo_star" else chatvo.delete(cid, i_) if action == "vo_del" else chatvo.script(cid, str(dd.get("text") or "")))
            except (ValueError, OSError, subprocess.SubprocessError) as e:
                self.close_connection = True
                return self.js({"error": str(e)[:200]}, 400)
        if action in ("chat_send", "chat_edit", "chat_upload", "chat_voice"):   # trang Chat với Claude (16/12/2026)
            import chatroom
            n = int(self.headers.get("Content-Length") or 0)
            if action == "chat_voice":   # nói thay gõ: trả chữ ngay trong lần gọi này
                r = chatroom.voice(n, self.rfile)
                if r.get("error"):
                    self.close_connection = True
                return self.js(r, 400 if r.get("error") else 200)
            if action == "chat_upload":
                r = chatroom.upload((q.get("name") or ["tep"])[0], n, self.rfile)
                if r.get("error"):
                    self.close_connection = True   # body có thể chưa đọc hết
                return self.js(r, 400 if r.get("error") else 200)
            dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            r = chatroom.send(dd) if action == "chat_send" else chatroom.edit(str(dd.get("id") or ""), dd)
            return self.js(r, 400 if r.get("error") else 200)
        if action == "chat_stop":   # dừng lượt Claude đang chạy (giết cả nhóm tiến trình)
            r = chat.stop(str((q.get("id") or [""])[0]))
            return self.js(r, 400 if r.get("error") else 200)
        if action == "chat":
            n = int(self.headers.get("Content-Length") or 0)
            dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            import chatroom
            fl = [{**chatroom.info(str(x)), "path": str(chatroom.file_of(str(x)))} for x in (dd.get("files") or [])[:20] if chatroom.file_of(str(x))]
            r = chat.send(pid or PRJ.DEFAULT, str(dd.get("page") or ""), str(dd.get("text") or ""), str(dd.get("id") or ""), dd.get("ctx") if isinstance(dd.get("ctx"), dict) else None, files=fl, queue=True)
            return self.js(r, 400 if r.get("error") else 200)
        if action in ("asset_save", "asset_del"):
            n = int(self.headers.get("Content-Length") or 0)
            dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            if pid not in PRJ.ids():
                return self.js({"error": "Không có dự án này"}, 404)
            try:
                if action == "asset_save":
                    return self.js({"ok": True, "item": artassets.save_item(pid, dd)})
                artassets.del_item(pid, str(dd.get("id") or ""))
                return self.js({"ok": True})
            except Exception as e:
                return self.js({"error": str(e)}, 400)
        if action in ("raea_render", "raea_set"):   # dựng lại 1 composition raea / đổi cài đặt thư mục (giữ bản gốc)
            import raea_proj
            n = int(self.headers.get("Content-Length") or 0)
            data = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            try:
                slug = str(data.get("slug") or "")
                if action == "raea_render":
                    return self.js({"ok": True, "key": raea_proj.enqueue(slug, data.get("file") or None)})
                return self.js({"ok": True, "cfg": raea_proj.set_cfg(slug, **{k: data[k] for k in ("keep_master",) if k in data})})
            except (ValueError, FileNotFoundError) as e:
                return self.js({"error": str(e)[:300]}, 400)
        if action.startswith("edu_"):   # Bài giảng 3 phút: lưu / xoá bài, luật chữ, máy viết script
            import educate
            n = int(self.headers.get("Content-Length") or 0)
            data = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            pid = pid or PRJ.DEFAULT
            try:
                if action == "edu_save":
                    return self.js({"item": educate.upsert(pid, data)})
                if action == "edu_del":
                    educate.delete(pid, int(data["id"]))
                elif action == "edu_rules":
                    return self.js({"rules": educate.set_rules(pid, data)})
                elif action in ("edu_write", "edu_review", "edu_beats", "edu_toqs", "edu_deep"):   # viết (vòng 1 + tự kiểm vòng 2) hoặc chỉ kiểm script đang có
                    iid = int(data["id"]); key = f"edu_{pid}_{iid}"
                    if key in jobs.active_keys():
                        return self.js({"error": "Máy đang làm bài này rồi"}, 400)
                    educate.mark_queued(pid, iid)
                    jobs.enqueue("eduwrite", key, pid=pid, iid=iid, note=str(data.get("note") or ""), mode={"edu_review": "review", "edu_beats": "beats", "edu_toqs": "toqs", "edu_deep": "deep"}.get(action, "write"))
                else:
                    return self.js({"error": "Không có lệnh này"}, 404)
                return self.js({"ok": True})
            except Exception as e:
                return self.js({"error": f"{type(e).__name__}: {str(e)[:300]}"}, 400)
        if action.startswith("plan_"):
            n = int(self.headers.get("Content-Length") or 0)
            data = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            pid = pid or PRJ.DEFAULT
            try:
                if action == "plan_funnel":   # sản phẩm & giá (web/src/pages/product.jsx)
                    planner.set_funnel(pid, data)
                elif action.startswith("plan_phase_"):   # file .md giai đoạn ở thanh bên (tools/giaidoan.py)
                    import giaidoan
                    k = action[11:]
                    if k == "save":
                        return self.js({"ok": True, "id": giaidoan.save(pid, str(data.get("name") or ""), str(data.get("text") or ""), bool(data.get("use", True)))})
                    if k == "get":
                        return self.js({"ok": True, "text": giaidoan.read(pid, str(data.get("id") or ""))})
                    if k == "use":
                        giaidoan.use(pid, str(data.get("id") or ""))
                    elif k == "del":
                        giaidoan.delete(pid, str(data.get("id") or ""))
                    else:
                        return self.js({"error": "Không có lệnh này"}, 404)
                else:
                    return self.js({"error": "Không có lệnh này"}, 404)
                return self.js({"ok": True})
            except Exception as e:
                return self.js({"error": f"{type(e).__name__}: {str(e)[:300]}"}, 400)
        if action.startswith("project_") or action == "voice_test":
            n = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(n).decode() if n else ""
            try:
                if action == "project_new":
                    d = json.loads(body)
                    return self.js({"id": new_project.create(d["id"].strip().lower(), d["name"].strip(), d.get("desc", "").strip(), d.get("modes"), d.get("concept_from") or None)})
                if action == "project_modes":   # bật / tắt định dạng của một dự án
                    d = json.loads(body)
                    return self.js({"modes": formats.set_modes(d["id"], d["modes"])})
                if action == "project_save":
                    data = json.loads(body)
                    if str(data.get("el_key") or "").strip():  # khoá API: lưu riêng trên máy, dùng chung mọi dự án, không ghi vào project.json
                        studio.set_secret("elevenlabs_key", str(data.pop("el_key")))
                    data.pop("el_key", None)
                    return self.js({"ok": True, "project": PRJ.save(pid, data)})
                if action == "voice_test":
                    return self.js({"ok": True, "file": studio.voice_test(pid)})
                if action == "project_file":
                    PRJ.write_file(pid, q["f"][0], body)
                    return self.js({"ok": True})
                if action == "project_hide":   # cất / mở lại trên thanh bên (21/12/2026)
                    PRJ.hide(pid or "", q.get("on", ["1"])[0] == "1")
                    return self.js({"ok": True})
                if action == "project_restore":
                    return self.js({"ok": True, "id": PRJ.restore(q.get("f", [""])[0])})
                if action == "project_del":
                    if not pid:
                        raise ValueError("Thiếu mã dự án")
                    PRJ.delete(pid)
                    return self.js({"ok": True})
            except Exception as e:
                return self.js({"error": str(e)}, 400)
            return self.js({"error": "?"}, 400)
        if action == "add":
            try:
                key = add_by_url(q["url"][0])
                if pid and pid != PRJ.DEFAULT:
                    (studio.cdir(key) / "project.txt").write_text(pid)
                return self.js({"key": key})
            except Exception as e:
                return self.js({"error": f"{type(e).__name__}: {str(e)[:200]}"}, 400)
        if action in ("fblogin", "hashtag"):
            if HT["running"]:
                return self.js({"error": "Đang chạy, chờ xong đã"}, 409)
            hp = str(ROOT / "tools" / "hashtag.py")
            if action == "fblogin":
                cmd, label = [sys.executable, "-u", hp, "login"], "đăng nhập Facebook"
            else:
                tag = hashtag.clean_tag(q.get("tag", [""])[0])
                if not tag:
                    return self.js({"error": "Nhập hashtag"}, 400)
                n = str(min(300, max(20, int(q.get("n", ["80"])[0]))))
                cmd, label = [sys.executable, "-u", hp, "scan", tag, "--scan", n], f"#{tag}"
            threading.Thread(target=scan_job, args=([], label, HT, cmd), daemon=True).start()
            return self.js({"ok": True, "label": label})
        if action == "connect_link":
            try:
                return self.js(connect_link((q.get("toolkit") or [""])[0], (q.get("alias") or [""])[0].strip()))
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if action == "connect_remove":   # nút Ngắt kết nối (trang Kết nối tài khoản)
            try:
                return self.js(connect_remove((q.get("id") or [""])[0]))
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if action == "connect_clean":  # ?id=<1 kết nối dở> hoặc ?toolkit=<app> hoặc không tham số = dọn mọi kết nối dở
            return self.js({"ok": True, "removed": connect_clean((q.get("toolkit") or [None])[0], (q.get("id") or [None])[0])})
        if action == "long_add":   # 03/12: dán link từng video dài (1:1), không cần thêm kênh đối thủ
            p_ = pid or PRJ.DEFAULT
            n = int(self.headers.get("Content-Length") or 0)
            dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            ids = longform.link_ids(str(dd.get("text") or ""))
            if not ids:
                return self.js({"error": "Không thấy link video YouTube nào (dán link dạng youtube.com/watch?v=… hoặc youtu.be/…)"}, 400)
            if not longform.cfg(p_)["on"]:
                longform.set_on(p_, True)
            jobs.ensure_worker()
            jobs.enqueue("longadd", longform.LINK_KEY(p_) + "_" + str(int(time.time())), pid=p_, ids=ids, line=f"Thêm {len(ids)} video dài theo link")
            return self.js({"ok": True, "n": len(ids)})
        if action in ("long_opt", "long_dl", "long_del", "long_note"):
            p_ = pid or PRJ.DEFAULT
            if action == "long_note":
                n = int(self.headers.get("Content-Length") or 0)
                dd = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
                return self.js({"notes": long_notes((q.get("id") or [""])[0], str(dd.get("k") or ""), str(dd.get("text") or ""))})
            if action == "long_opt":  # bật / tắt Long form cho dự án; bật thì quét luôn các kênh YouTube đang có
                longform.set_on(p_, (q.get("on") or ["1"])[0] == "1")
                jobs.ensure_worker()
                return self.js({"ok": True, **enqueue_long_scans(p_), "state": long_state(p_)})
            h, vid = (q.get("h") or [""])[0], re.sub(r"[^A-Za-z0-9_-]", "", (q.get("id") or [""])[0])
            if not any(v["id"] == vid for v in longform.chan(h).get("videos", [])):
                return self.js({"error": "không có video này"}, 404)
            if action == "long_dl":
                if longform.dl_key(vid) not in jobs.active_keys():
                    jobs.ensure_worker()
                    td = (q.get("td") or ["0"])[0] == "1"
                    jobs.enqueue("longdl", longform.dl_key(vid), handle=h, id=vid, pid=p_, td=td, line=f"Tải{' + phân tích' if td else ''} video dài @{h}: {vid}")
            else:
                if longform.dl_key(vid) in jobs.active_keys():
                    return self.js({"error": "Video này đang tải, chờ xong rồi xoá"}, 400)
                longform.hide(h, vid)
            return self.js(long_state(p_))
        if action == "scan_opt":   # 25/12/2026: ?download=0|1 → quét có tải mp4 của đối thủ về máy không (video ngắn + video dài)
            p_, on = pid or PRJ.DEFAULT, (q.get("download") or ["1"])[0] == "1"
            f_ = PRJ.PROJECTS / p_ / "project.json"
            c_ = json.loads(f_.read_text())
            c_["scan"] = {**(c_.get("scan") or {}), "download": on}
            if c_.get("long"):
                c_["long"]["download"] = longform.DEF["download"] if on else 0
            f_.write_text(json.dumps(c_, ensure_ascii=False, indent=2) + "\n")
            return self.js({"ok": True, "download": on})
        if action in ("competitor", "scan", "scan_line", "uncompetitor"):
            if action == "uncompetitor":
                # Trang Facebook nằm ở cả 2 danh sách: bỏ cả 2, không thì sync_competitors lần sau tự thêm lại
                t_ = radar.parse_target(q["line"][0])
                for c_ in posts.comp_list(pid or PRJ.DEFAULT) if t_ and t_[0] == "facebook" else []:
                    if c_["platform"] == "facebook" and c_["name"] == t_[1]:
                        posts.comp_del(pid or PRJ.DEFAULT, c_["url"])
                remove_competitor(q["line"][0], pid)
                return self.js({"ok": True})
            try:
                bad: list[str] = []
                if action == "competitor":  # url=… lặp nhiều lần, mỗi giá trị có thể chứa nhiều link (xuống dòng / dấu cách / dấu phẩy)
                    raws = [x for u_ in q.get("url", []) for x in re.split(r"[\s,;]+", u_) if x.strip()]
                    added, links = [], []
                    for x in raws:
                        try:
                            added.append(add_competitor(x, pid))
                            links.append(x.strip())
                        except ValueError:
                            bad.append(x.strip())
                    if not links:
                        return self.js({"error": "Không nhận ra link nào (Facebook Page / TikTok @ / Instagram / kênh YouTube)", "bad": bad}, 400)
                    new = sum(not a["exists"] for a in added)
                    if q.get("noscan"):
                        return self.js({"ok": True, "added": new, "bad": bad})
                    label = f"@{added[0]['handle']}" if len(added) == 1 else f"{len(added)} đối thủ"
                elif action == "scan_line":  # quét lại đúng 1 kênh
                    links, new = [q["line"][0]], 0
                    label = "1 đối thủ"
                else:
                    links, new = [c["line"] for c in competitors(pid)], 0
                    label = f"tất cả {len(links)} đối thủ"
                    if not links:
                        return self.js({"error": "Dự án này chưa có đối thủ"}, 400)
            except Exception as e:
                return self.js({"error": str(e)}, 400)
            r = enqueue_scans(links, pid)  # mỗi kênh 1 việc trong hàng chờ, thợ quét song song (tools/worker.py)
            sy = sync_competitors(pid or PRJ.DEFAULT)  # Trang Facebook: quét luôn bài đăng ảnh
            hs = {t[1] for t in (radar.parse_target(x) for x in links) if t}
            if posts.comp_list(pid or PRJ.DEFAULT):
                only = None if action == "scan" else ([c["url"] for c in posts.comp_list(pid or PRJ.DEFAULT) if c["name"] in hs] if action == "scan_line" else sy["posts"]) or ["-"]
                pr = enqueue_post_scans(pid or PRJ.DEFAULT, only)
                r["posts_queued"] = pr["queued"]
            r["long_queued"] = enqueue_long_scans(pid or PRJ.DEFAULT, None if action == "scan" else hs)["queued"]
            return self.js({"ok": True, "label": label, "added": new, "bad": bad, **r})
        if action == "rerender_stale":  # render lại mọi bài của dự án có MP4 dựng bằng bộ vẽ cũ (không gọi LLM)
            todo = [k for k in (p_.name for p_ in studio.CLONE.glob("*") if p_.is_dir())
                    if studio.pid_of(k) == (pid or PRJ.DEFAULT) and k not in running and studio.stale_info(k)["lib"]]
            for k in todo:
                studio.set_status(k, "render", 0.0, "Chờ render lại (bộ vẽ mới)")
                jobs.enqueue("render", k, fb="", base=0)
            return self.js({"ok": True, "n": len(todo)})
        if action == "bulk_open":  # mở lại thư mục của gói hàng loạt mới nhất trong Finder
            dd = publish.bulk_last(pid or PRJ.DEFAULT).get("dir")
            if dd and Path(dd).is_dir():
                subprocess.run(["open", dd])
            return self.js({"ok": bool(dd), "dir": dd})
        if action == "reel_bulk_last":  # dựng lại bảng của gói mới nhất (trang bị tải lại giữa chừng)
            return self.js(publish.bulk_last(pid or PRJ.DEFAULT))
        key = (q.get("key") or [""])[0]
        if key not in radar.load_db()["videos"]:
            return self.js({"error": "không có video này"}, 404)
        if action == "gate_label":   # nhãn eval máy soát: tp = lỗi thật · fp = báo nhầm · miss = máy bỏ sót · clear = gỡ nhãn
            lab = (q.get("label") or [""])[0]
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
            if lab not in ("tp", "fp", "miss", "clear"):
                return self.js({"error": "nhãn không hợp lệ"}, 400)
            f = ROOT / "data" / "eval" / "labels.jsonl"
            f.parent.mkdir(parents=True, exist_ok=True)
            with f.open("a") as fh:
                for txt in body.get("texts") or [body.get("text") or ""]:
                    fh.write(json.dumps({"t": int(time.time()), "key": key, "pid": studio.pid_of(key), "text": str(txt)[:600], "label": lab,
                                         "src": str(body.get("src") or "")[:20], "md5": studio.state(key).get("cur_md5")}, ensure_ascii=False) + "\n")
            return self.js({"ok": True})
        if action == "reel_del":  # XOÁ SẠCH (anh chốt 18/11): video mẫu, bản dựng, mọi phiên bản xoá hẳn, không thùng rác.
            # Ghi sổ chặn (data/hidden.json) để lần quét sau không lấy lại; gỡ khỏi db + data/clone nên Công thức viral, gợi ý, kế hoạch cũng không dùng tới nữa.
            # Hoàn tác nằm ở trang (chờ 6 giây rồi mới gọi API này).
            if key in running or any(j.get("key") == key for j in jobs.all_jobs()):
                return self.js({"error": "Video này đang có việc chạy, chờ xong rồi xoá"}, 400)
            rec = radar.load_db()["videos"].get(key) or {}
            radar.hide([key])   # ghi sổ chặn TRƯỚC khi gỡ khỏi db: lượt quét đang chạy cũng không chèn lại được
            radar.update_db(lambda d: d["videos"].pop(key, None))
            for rel in (rec.get("file"), rec.get("thumb")):
                src = radar.DATA / rel if rel else None
                if src and src.is_file():
                    src.unlink(missing_ok=True)
            if (studio.CLONE / key).is_dir():
                _shutil.rmtree(studio.CLONE / key, ignore_errors=True)
            return self.js({"ok": True})
        if action == "open":
            subprocess.run(["open", str(studio.cdir(key))])
            return self.js({"ok": True})
        if action == "unidea":  # xoá gợi ý: i=<số> xoá 1 cái, i=all xoá hết
            i = (q.get("i") or ["all"])[0]
            return self.js(studio.remove_idea(key, None if i == "all" else int(i)))
        if action == "delver":
            if key in running:
                return self.js({"error": "Đang chạy, chờ xong đã"}, 409)
            try:
                return self.js(studio.delete_version(key, int(q["v"][0])))
            except Exception as e:
                return self.js({"error": str(e)}, 400)
        if action in ("publish", "publish_save"):  # bộ đăng: tiêu đề, mô tả, tag FB + YouTube
            try:
                if action == "publish":
                    return self.js(publish.make(key))
                n = int(self.headers.get("Content-Length") or 0)
                dd = json.loads(self.rfile.read(n).decode() or "{}")
                return self.js(publish.save(key, str(dd.get("title") or ""), str(dd.get("description") or "")))
            except Exception as e:
                return self.js({"error": f"{type(e).__name__}: {str(e)[:300]}"}, 400)
        if action == "reel_bulk":  # gói nhiều reel vào 1 thư mục cho "Tải lên hàng loạt" của Facebook
            try:
                return self.js(publish.bulk(pid or PRJ.DEFAULT, q.get("key") or [], reveal=(q.get("reveal") or ["1"])[0] == "1"))
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if action == "used_bulk":
            return self.js({"ok": True, "n": sum(bool(studio.set_used(k, True, "đăng hàng loạt")) for k in (q.get("key") or []) if (studio.CLONE / k).is_dir())})
        if action == "kit_auto":  # xếp việc viết Bộ đăng ngầm cho video đã duyệt
            if not studio.approved_info(key):
                return self.js({"error": "Video chưa duyệt"}, 400)
            return self.js({"ok": True, "queued": publish.auto(key)})
        if action == "reel_export":  # MP4 + caption.txt ra Downloads, trả caption Facebook để chép
            try:
                return self.js(publish.export(key, reveal=(q.get("reveal") or ["1"])[0] == "1"))
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
            except Exception as e:
                return self.js({"error": f"Không viết được Bộ đăng: {e}"[:300]}, 500)
        if action == "retry":  # nút Thử lại sau khi lỗi: chạy lại đúng việc vừa lỗi của video này
            try:
                lj = json.loads((studio.cdir(key) / "last_job.json").read_text())
            except Exception:
                st = studio.state(key)
                lj = {"action": "extract"} if not st.get("extracted") else {"action": "render"} if st.get("cloned") else None
            if not lj:
                return self.js({"error": "Chưa rõ việc cần chạy lại. Mở tab Làm bài và bấm nút chính."}, 400)
            if key in running:
                return self.js({"error": "Video này đang có việc chạy"}, 409)
            running.add(key)
            studio.set_status(key, lj["action"], 0.0, "Chạy lại")
            jobs.enqueue(lj["action"], key, fb=lj.get("fb", ""), base=int(lj.get("v") or 0))
            return self.js({"ok": True, "action": lj["action"]})
        if action == "approve":  # duyệt bản MP4 (v=1) → Chờ đăng / bỏ duyệt (v=0) → Chờ duyệt
            try:
                r = studio.set_approved(key, (q.get("v") or ["1"])[0] == "1")
                if r.get("approved"):
                    try:
                        publish.auto(key)   # viết Bộ đăng ngầm ngay, tới lúc đăng là có sẵn
                    except Exception as e:  # noqa: BLE001   không để việc phụ chặn việc duyệt
                        print("pubkit:", e, flush=True)
                return self.js(r)
            except ValueError as e:
                return self.js({"error": str(e)}, 400)
        if action == "used":  # đánh dấu đã đăng lên fanpage (v=1) / bỏ đánh dấu (v=0)
            on_ = (q.get("v") or ["1"])[0] == "1"
            r = studio.set_used(key, on_, (q.get("note") or [""])[0])
            if not on_:
                import dist
                dist.unmark_all(studio.pid_of(key), "v:" + key)
            return self.js(r)
        if action == "restore":
            if key in running:
                return self.js({"error": "đang chạy"}, 409)
            try:
                studio.migrate_versions(key)
                return self.js(studio.restore(key, int(q["v"][0])))
            except Exception as e:
                return self.js({"error": str(e)}, 400)
        if action not in ("extract", "render", "auto", "fix", "ideas", "remix"):
            return self.js({"error": "sai lệnh"}, 400)
        if key in running:
            return self.js({"error": "đang chạy"}, 409)
        fb = (q.get("fb") or q.get("i") or [""])[0].strip()
        if action == "fix" and not fb:
            return self.js({"error": "Viết góp ý trước đã"}, 400)
        if action == "fix" and (m_ := re.fullmatch(r"ep_(.+?)_([^_]+)_r(\d+)", key)):   # 11/12: reel cắt từ bản dựng Remotion không có film.html → ghi góp ý vào sổ Duyệt bản dựng cho Claude sửa
            import vreview
            try:
                e_ = vreview.episode(m_[1], m_[2])
                comp_ = (e_.get("shorts") or [])[int(m_[3]) - 1]
                t_ = re.match(r"\[(\d+):(\d{2})\]", fb)
                vreview.add(m_[1], m_[2], comp_, int(t_[1]) * 60 + int(t_[2]) if t_ else None, fb)
            except (ValueError, IndexError) as e:
                return self.js({"error": str(e)}, 400)
            studio.set_status(key, "fix", 1.0, "Đã ghi góp ý vào sổ Duyệt bản dựng · nhắn Claude “sửa theo góp ý” để sửa")
            return self.js({"ok": True, "note": True})
        running.add(key)
        studio.set_status(key, action, 0.0, "Bắt đầu")
        base = int((q.get("v") or ["0"])[0] or 0)
        (studio.cdir(key) / "last_job.json").write_text(json.dumps({"action": action, "fb": fb, "v": base, "t": time.time()}, ensure_ascii=False))   # để nút Thử lại chạy đúng việc vừa lỗi
        jobs.enqueue(action, key, fb=fb, base=base)
        return self.js({"ok": True})


AUTOSCAN = DATA / "autoscan.json"   # KHÔNG để trong data/.queue: mọi file .json ở đó bị đọc như 1 việc


def scan_all(pid: str) -> dict:
    """Xếp quét mọi đối thủ của 1 dự án: reel / Shorts, bài đăng ảnh Facebook (nếu dự án có), video dài YouTube (nếu bật)."""
    links = [c["line"] for c in competitors(pid)]
    if not links:
        return {}
    r = enqueue_scans(links, pid)
    sync_competitors(pid)
    if has_posts(pid):
        r["posts_queued"] = enqueue_post_scans(pid, None)["queued"]
    r["long_queued"] = enqueue_long_scans(pid, None)["queued"]
    return r


def daily_scan(force: bool = False) -> dict:
    """Mỗi ngày 1 lần (lần đầu máy chủ chạy trong ngày): quét lại mọi đối thủ của mọi dự án. Tắt: data/autoscan.json → "on": false."""
    try:
        st = json.loads(AUTOSCAN.read_text())
    except Exception:
        st = {}
    today = time.strftime("%Y-%m-%d")
    if not force and (st.get("on") is False or st.get("date") == today):
        return {"skipped": True, **st}
    out = {}
    cat_ = set(PRJ.hidden())
    for p in PRJ.registry():
        if p["id"] in cat_:   # dự án đã cất: ngừng quét đối thủ
            continue
        try:
            out[p["id"]] = scan_all(p["id"])
            if mine.info(p["id"])["links"] or (PRJ.load(p["id"]).get("publish") or {}).get("fb_page_id"):   # có Trang FB nối Composio: lấy Insights mỗi ngày
                mine.scan(p["id"])
                out[p["id"]]["mine"] = True
        except Exception as e:
            out[p["id"]] = {"error": f"{type(e).__name__}: {str(e)[:120]}"}
    import noidung
    if noidung.kenh():   # lịch thật của các kênh đã nối
        out["noidung"] = noidung.scan()["errors"] or "ok"
    st = {"on": st.get("on", True), "date": today, "t": int(time.time()), "result": out}
    AUTOSCAN.parent.mkdir(parents=True, exist_ok=True)
    AUTOSCAN.write_text(json.dumps(st, ensure_ascii=False, indent=1))
    jobs.ensure_worker()
    print(f"🗓  Quét tự động hằng ngày {today}: {out}", flush=True)
    return st


def _daily_loop() -> None:
    time.sleep(20)   # chờ máy chủ + mạng sẵn sàng sau khi mở máy
    while True:
        try:
            daily_scan()
        except Exception as e:
            print(f"⚠️  Quét tự động lỗi: {type(e).__name__}: {e}", flush=True)
        time.sleep(1800)   # máy để qua đêm / ngủ rồi thức: sang ngày mới vẫn quét


def serve(port: int = 8765) -> None:
    for d in (PRJ.XUAT, DATA / "clone"):   # máy mới chưa có
        d.mkdir(parents=True, exist_ok=True)
    ui_sync()   # bản chép trong data/ cho các bộ render mở bằng file:// (trình duyệt thì lấy thẳng tools/)
    chat.recover()
    jobs.ensure_worker()  # thợ chạy việc (tiến trình riêng, sống qua các lần khởi động lại máy chủ)
    import resource   # mặc định 256 file mở cùng lúc là thiếu khi nhiều tab
    resource.setrlimit(resource.RLIMIT_NOFILE, (4096, resource.getrlimit(resource.RLIMIT_NOFILE)[1]))
    http.server.ThreadingHTTPServer.request_queue_size = 256   # 25/11/2026: mặc định 5, mở trang xin hàng chục file một lúc là rớt kết nối → trang trống
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), H)
    try:
        import voice_notes as _vn; _vn.resume()   # ghi âm đang chép dở lúc tắt máy chủ
        import chattake as _ct; _ct.resume()   # video quay trong phiên chat
        import chatvo as _cv; _cv.resume()   # bản thu tiếng trong phiên chat
        import practice as _pr; _pr.resume()   # lần quay tập nói đang chép dở lúc tắt máy chủ
    except Exception:  # noqa: BLE001
        pass
    url = f"http://127.0.0.1:{port}/"
    print(f"🎬 Growth Engine: {url}  (Ctrl+C để tắt)", flush=True)
    if not os.environ.get("RR_NO_OPEN"):   # tự chạy lúc mở máy (LaunchAgent) thì không bật trình duyệt
        subprocess.run(["open", url])
    threading.Thread(target=_daily_loop, daemon=True).start()
    import dist
    threading.Thread(target=dist.watch, daemon=True).start()
    import fbcomment
    threading.Thread(target=fbcomment.watch, daemon=True).start()   # bình luận đầu: bài đã bật, lên Trang là tự bình luận   # Kênh đăng: tới giờ thì xếp việc gửi Instagram / TikTok
    import thucchien
    threading.Thread(target=thucchien.watch, daemon=True).start()   # Thực chiến: OBS quay xong là tự chép lời + cắt nháp
    import chatkit
    threading.Thread(target=chatkit.watch, daemon=True).start()   # hàng chờ của tab Bài đăng: chỉ gửi trang nào anh đã bật Tự động đăng
    threading.Thread(target=perf.watch, daemon=True).start()
    threading.Thread(target=remotion.watch, daemon=True).start()
    threading.Thread(target=webapp.watch, daemon=True).start()   # Vite (giao diện React, cổng 5173) luôn chạy cùng   # Remotion Studio luôn chạy cùng (cổng 3030)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    serve(int(sys.argv[1]) if len(sys.argv) > 1 else 8765)

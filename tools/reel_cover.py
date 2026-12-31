"""Ảnh bìa reel không có mặt (03/12/2026, anh): video dựng theo concept (film.html) tải lên hàng loạt thì nền tảng lấy
KHUNG ĐẦU làm ảnh bìa, không chỉnh tay được. Nên mỗi reel đã duyệt có 1 ảnh bìa riêng, duyệt trong Xưởng ảnh bìa (khung điện thoại +
lưới Facebook / IG / TikTok như bìa reel talking head), chốt xong máy DÁN ảnh lên 3 khung đầu của MP4 (mờ trong ~0,25 s, không render lại,
tiếng + độ dài giữ nguyên, duyệt video không mất vì duyệt gắn với film.html).

Bìa = khuôn "frame" của Xưởng, kèm theme (tools/xuong_draw.js · RC_THEMES): nền 60 % · chữ + thẻ hình 30 % · khối nhấn 10 %.
Màu đổi theo từng reel (2 reel cạnh nhau trên lưới không trùng nền). Mạch lạc: 1 câu hỏi ≤ 7 chữ, 1 cụm nhấn, 1 hình chính lấy từ chính reel.

Mỗi reel: data/thumbs/<pid>/rc-<mã>/ (concepts.json có bo "rc", rkey = mã reel; faces/ = 6 khung trong reel làm "hình")
Bật theo dự án: project.json → "reel_cover": true.

    python3 tools/reel_cover.py init <pid>        # tạo bìa cho mọi reel Chờ đăng chưa có
    python3 tools/reel_cover.py stamp <pid> <mã>  # dán lại bìa đã chốt vào MP4
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))
sys.path.insert(0, str(ROOT))
import thumb_studio as TS  # noqa: E402

THEMES = ["purple", "lime", "ink", "lav"]   # 03/12 anh chốt 4 màu; thứ tự xoay tối ↔ sáng để 2 reel cạnh nhau tương phản
FRAC = [0.22, 0.32, 0.42, 0.52, 0.62, 0.72]                           # 6 khung "hình" rải trong phần thân reel (né hook đầu + màn mời cuối)
BOX = [0.02, 0.455, 0.96, 0.33]                                        # vùng hình minh hoạ của reel concept: dưới tiêu đề hook, trên phụ đề


def on(pid: str) -> bool:
    import project as PRJ
    return bool(PRJ.load(pid).get("reel_cover"))


def slug_of(key: str) -> str:
    return "rb-" + TS._slug(key.split("_")[-1] if key.split("_")[-1].isdigit() else key)[-40:]


def _mp4(key: str) -> Path:
    import studio
    return studio.CLONE / key / f"{key}_clone.mp4"


def _orig(key: str) -> Path:
    import studio
    return studio.CLONE / key / f"{key}_clone.nocover.mp4"


def _plan_q(key: str) -> str:
    """câu hỏi gốc của reel trong plan.json (plan_<pid>_<số>)"""
    m = re.match(r"plan_(.+)_(\d+)$", key)
    if not m:
        return ""
    import project as PRJ
    try:
        P = json.loads((PRJ.load(m.group(1))["dir"] / "plan.json").read_text())
    except Exception:
        return ""
    return next((x.get("title") or "" for x in P.get("items") or [] if str(x.get("id")) == m.group(2)), "")


def hook(key: str) -> str:
    """câu hook trong film.html (TD / HL([...])): chọn câu khớp câu hỏi của plan nhất → 'Hoá đơn khách, / [có lộ?]'"""
    import studio
    f = studio.CLONE / key / "film.html"
    s = f.read_text() if f.exists() else ""
    q = set(re.findall(r"\w+", _plan_q(key).lower()))
    best, sc = "", -1.0
    for m in re.finditer(r"\b(?:TD|HL|H1|TITLE)\(\s*\[([^\]]+)\]", s):
        parts = re.findall(r"'([^']*)'|\"([^\"]*)\"", m.group(1))
        lines = [(a or b).strip() for a, b in parts if (a or b).strip()]
        if not lines:
            continue
        txt = " / ".join(re.sub(r"\*([^*]+)\*", r"[\1]", x) for x in lines)
        w = set(re.findall(r"\w+", txt.lower()))
        v = len(w & q) / max(1, len(w)) + (0.5 if "?" in txt else 0) - m.start() / 1e7   # khớp câu hỏi + có dấu hỏi, hoà thì câu đầu
        if v > sc:
            best, sc = txt, v
    return best


def _dur(p: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except Exception:
        return 0.0


def _frames(key: str, d: Path) -> list[dict]:
    """6 khung trong reel làm hình chính; điểm = độ "nhiều nội dung" trong vùng hình (khung trống / chuyển cảnh điểm thấp)"""
    from PIL import Image, ImageStat
    src = _orig(key) if _orig(key).exists() else _mp4(key)
    du = _dur(src)
    d.mkdir(parents=True, exist_ok=True)
    out = []
    for fr in FRAC:
        t = round(du * fr, 2)
        n = f"t{str(t).replace('.', '_')}"
        big, small = d / f"{n}.jpg", d / f"{n}-s.jpg"
        if not big.exists():
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", str(src), "-frames:v", "1", "-q:v", "2", str(big)], timeout=60, check=True)
        if not small.exists():
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(big), "-vf", "scale=360:-2", "-q:v", "4", str(small)], timeout=60, check=True)
        im = Image.open(big).convert("L")
        W, H = im.size
        crop = im.crop((int(BOX[0] * W), int(BOX[1] * H), int((BOX[0] + BOX[2]) * W), int((BOX[1] + BOX[3]) * H)))
        sc = min(1.0, ImageStat.Stat(crop).stddev[0] / 70)
        out.append({"id": n, "img": big.name, "nho": small.name, "w": W, "h": H, "box": BOX, "at": t, "score": round(sc, 3), "kind": "frame"})
    return out


def _order(pid: str) -> list[str]:
    """reel đã duyệt của dự án (Chờ đăng + đã hẹn / đã đăng), cũ trước: thứ tự để xoay màu"""
    import studio
    ks = []
    for d in studio.CLONE.iterdir():
        k = d.name
        if k.startswith(("ep_", "lyric_", "raea_")):   # reel có bìa riêng: tập Remotion (bộ bìa Xưởng), karaoke, raea
            continue
        if not _mp4(k).exists() and not _orig(k).exists():
            continue
        try:
            if studio.owner(k) != pid:
                continue
            a = studio.approved_info(k)
        except Exception:
            continue
        if a:
            ks.append((a.get("t") or 0, k))
    return [k for _, k in sorted(ks)]


def init(pid: str, keys: list[str] | None = None) -> list[str]:
    """tạo bìa (1 bản, khuôn frame 9:16 + theme) cho các reel chưa có; bìa đã có giữ nguyên chữ / màu / hình anh đã sửa"""
    allk = _order(pid)
    made = []
    used = {}
    for k in allk:
        c = TS._read(TS.d_of(pid, slug_of(k)) / "concepts.json", None)
        if c:
            used[k] = ((c.get("concepts") or [{}])[0]).get("theme")
    for i, k in enumerate(allk):
        if keys and k not in keys:
            continue
        d = TS.d_of(pid, slug_of(k)); cf = d / "concepts.json"
        if cf.exists():
            continue
        fs = _frames(k, d / "faces")
        TS._write(d / "faces" / "faces.json", {"faces": fs, "t": int(time.time())})
        prev = used.get(allk[i - 1]) if i else None
        nxt = used.get(allk[i + 1]) if i + 1 < len(allk) else None
        th = next(t for t in THEMES[i % len(THEMES):] + THEMES if t not in (prev, nxt))
        used[k] = th
        import vcover
        title = hook(k) or "Câu hỏi / [của người xem]?"
        try:
            lines = vcover.parse_title(title)
        except Exception:
            lines = vcover.parse_title("Câu hỏi / [của người xem]?")
        best = max(fs, key=lambda f: f["score"])["id"] if fs else None
        import schedule
        C = {"video": schedule.title_of(k) or k, "kind": "frame", "bo": "rc", "piece": "r" + str(i + 1), "fmt": "9:16", "rkey": k,
             "hoi": "Bìa = khung đầu reel khi tải hàng loạt", "rules": {"words_max": 7, "title_overlap_max": 99},
             "concepts": [{"id": "a", "tpl": "frame", "fmt": "9:16", "theme": th, "lines": lines, "title": "", "face": best, "kieu": "Câu hỏi"}]}
        TS._write(cf, C)
        made.append(slug_of(k))
    return made


def siblings(pid: str) -> list[dict]:
    """mọi bìa reel của dự án, theo thứ tự đăng (dải chọn + lưới Facebook / IG / TikTok)"""
    out = []
    for i, k in enumerate(_order(pid)):
        d = TS.d_of(pid, slug_of(k)); c = TS._read(d / "concepts.json", None)
        if not c:
            continue
        img = f"thumbs/{d.parent.name}/{d.name}/cover.png?v={int((d / 'cover.png').stat().st_mtime)}" if (d / "cover.png").exists() else None
        cc = (c.get("concepts") or [None])[0]
        ff = {f["id"]: f for f in TS._read(d / "faces" / "faces.json", {}).get("faces") or []}
        out.append({"slug": d.name, "piece": "r" + str(i + 1), "fmt": "9:16", "img": img, "pick": c.get("pick"), "hoi": c.get("video") or "",
                    "l": c.get("video") or k, "c": cc, "faces": [ff[cc["face"]]] if cc and cc.get("face") in ff else [], "base": f"thumbs/{d.parent.name}/{d.name}/",
                    "rkey": k, "stamped": bool(c.get("stamped"))})
    return out


def _dur(f) -> float:
    try:
        return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)],
                                    capture_output=True, text=True, timeout=30).stdout.strip() or 0)
    except Exception:
        return 0.0


def _need(pid: str, k: str) -> bool:
    """bìa đã chốt nhưng video chưa mang đúng bìa: chưa dán / chốt bìa mới sau lần dán / MP4 hỏng hoặc lệch độ dài bản gốc"""
    d = TS.d_of(pid, slug_of(k)); c = TS._read(d / "concepts.json", {}); cov = d / "cover.png"
    if not c.get("pick") or not cov.exists():
        return False
    st = c.get("stamped") or 0
    if st < int(cov.stat().st_mtime) - 1 or not _orig(k).exists():
        return True
    return abs(_dur(_mp4(k)) - _dur(_orig(k))) > 0.3


def heal(pid: str) -> list[str]:
    """03/12/2026 (anh: "đảm bảo các luồng vận hành mượt, không cần anh nhắc"): tự dán lại reel còn thiếu bìa / dán dở / MP4 hỏng.
    Gọi mỗi lần trang Chờ đăng hỏi trạng thái (chạy nền) và trước khi hẹn giờ đăng."""
    fixed = []
    for k in _order(pid):
        try:
            if _need(pid, k):
                stamp(pid, k); fixed.append(k)
        except Exception as e:
            print("reel_cover heal:", k, e)
    return fixed


def state(pid: str) -> dict:
    """cho trang Video ngắn: mã reel → "" (chưa có bìa) | "draft" (chưa chốt) | "ok" (đã chốt + dán vào video)"""
    if not on(pid):
        return {}
    out = {}
    for k in _order(pid):
        c = TS._read(TS.d_of(pid, slug_of(k)) / "concepts.json", None)
        cov = TS.d_of(pid, slug_of(k)) / "cover.png"
        out[k] = "" if not c else "ok" if c.get("pick") and c.get("stamped") and cov.exists() and c["stamped"] >= int(cov.stat().st_mtime) - 1 else "draft"
    return out


def _card(key: str, png) -> None:
    """ảnh thẻ ở Video ngắn (data/clone/<key>/cover.jpg) = bìa đã chốt, để nhìn lưới là thấy đúng bìa sẽ đăng; ảnh cũ giữ ở cover.orig.jpg"""
    import shutil, subprocess
    import studio
    cd = studio.cdir(key); f = cd / "cover.jpg"
    if f.exists() and not (cd / "cover.orig.jpg").exists():
        shutil.copy2(f, cd / "cover.orig.jpg")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(png), "-vf", "scale=540:-2", "-q:v", "3", str(f)], capture_output=True, timeout=60)
    try:   # đường dẫn có ?v= để trình duyệt tải ảnh mới, không giữ ảnh cũ trong bộ nhớ đệm
        import sys as _s; _s.path.insert(0, str(TS.ROOT)) if hasattr(TS, "ROOT") else None
        import radar
        t = f"clone/{key}/cover.jpg?v={int(f.stat().st_mtime)}"
        def fn(db):
            if key in db.get("videos", {}):
                db["videos"][key]["thumb"] = t
        radar.update_db(fn)
    except Exception as e:
        print("reel_cover thẻ:", e)


def stamp(pid: str, key: str) -> str:
    """dán cover.png lên 3 khung đầu của MP4 (mờ hết ở khung 10), từ bản gốc chưa dán; tiếng chép nguyên"""
    d = TS.d_of(pid, slug_of(key)); cov = d / "cover.png"
    if not cov.exists():
        raise ValueError("Chưa chốt bìa")
    mp4, orig = _mp4(key), _orig(key)
    if not orig.exists():
        shutil.copy2(mp4, orig)
    import fcntl, os   # 03/12: 2 lần dán chồng nhau ghi chung 1 file tạm → MP4 hỏng; khoá theo reel + tên tạm riêng
    lk = open(mp4.with_suffix(".stamp.lock"), "w"); fcntl.flock(lk, fcntl.LOCK_EX)
    tmp = mp4.with_name(f"{mp4.stem}.stamp{os.getpid()}.mp4")
    subprocess.run(["nice", "-n", "10", "ffmpeg", "-v", "error", "-y", "-i", str(orig), "-loop", "1", "-t", "0.5", "-i", str(cov),
                    "-filter_complex", "[1:v]scale=1080:1920,format=rgba,fade=t=out:st=0.1:d=0.1:alpha=1[c];[0:v][c]overlay=0:0:eof_action=pass:shortest=0[v]",
                    "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "copy",
                    "-movflags", "+faststart", str(tmp)], check=True, timeout=600)
    if abs(_dur(tmp) - _dur(orig)) > 0.3:   # bản dán hỏng / thiếu (máy chủ tắt giữa chừng…) thì không thay MP4 thật
        tmp.unlink(missing_ok=True)
        raise RuntimeError(f"Dán bìa {key} ra file lỗi, giữ nguyên video")
    tmp.replace(mp4)
    _card(key, d / "cover.png")
    c = TS._read(d / "concepts.json", {}); c["stamped"] = int(time.time()); TS._write(d / "concepts.json", c)
    return str(mp4)


def restamp(key: str) -> None:
    """reel vừa render lại (MP4 mới): bản gốc cũ hết hiệu lực; bìa đã chốt thì dán lại vào bản mới"""
    o = _orig(key)
    if o.exists():
        o.unlink()
    try:
        import studio
        pid = studio.pid_of(key)
        d = TS.d_of(pid, slug_of(key))
        if (d / "cover.png").exists() and TS._read(d / "concepts.json", {}).get("pick"):
            stamp(pid, key)
    except Exception as e:
        print("restamp:", e)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["init"] and len(a) >= 2:
        print(init(a[1], a[2:] or None))
    elif a[:1] == ["stamp"] and len(a) == 3:
        print(stamp(a[1], a[2]))
    else:
        sys.exit(__doc__)

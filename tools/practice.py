"""Phòng tập nói trước ống kính (07/12/2026). Trang /app/practice.

Anh quay ngay trong trang (webcam Mac) hoặc thả file DJI vào → máy chép lời ĐÚNG TỪNG TIẾNG (whisper_words verbatim,
giữ ừm/à/ờ) → chấm: từ đệm mỗi phút, tốc độ nói, chỗ im lâu, chỗ nói lặp → lần nào ổn bấm "Xuất bản sạch":
máy cắt từ đệm + rút chỗ im, ra bản sạch ở thư mục thành phẩm (project.XUAT) để dựng tiếp.

Dữ liệu: data/practice/<id>/
- src.<đuôi>    file gốc (webm từ trình duyệt, mp4/mov từ DJI)
- take.mp4      bản xem (h264, tua được)
- meta.json     {id, t, topic, dur, status, err, words, stats, marks, clean}
- clean.mp4     bản đã cắt từ đệm (khi bấm Xuất bản sạch)
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import threading
import time
import unicodedata
from pathlib import Path

import mic

import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data" / "practice"
DESK = PRJ.XUAT / "Phòng tập nói"
EXTS = ("webm", "mp4", "mov", "m4v", "mkv")
MAX = 4 * 1024 ** 3
_ONE = threading.Semaphore(1)   # chép lời từng lần quay một, không tranh máy
_LOCK = threading.Lock()

# ── luật từ đệm (tiếng Việt) ──
PURE = {"ừm", "ừ", "ờ", "ơ", "ậm", "hừm", "ừmm", "ưm", "um", "uh", "hmm", "ừa"}
PHRASES = [("kiểu", "như", "là"), ("nói", "chung", "là"), ("nói", "chung"), ("kiểu", "như"), ("kiểu", "là"), ("này", "nọ"),
           ("các", "thứ"), ("thì", "là"), ("cái", "gọi", "là"), ("đại", "loại", "là"), ("đại", "loại")]
# từ mở câu cho có (anh duyệt 08/11: tự cắt "Rồi / Thì / Rồi thì / OK" ở ĐẦU câu, giữ "thì" giữa câu)
STARTERS = [("rồi", "thì"), ("à", "thì"), ("rồi",), ("thì",), ("ok",), ("okay",), ("ừ", "thì")]
PAUSE = 1.0        # im hơn 1 giây = chỗ khựng
GOAL = 2.0         # mục tiêu: ≤ 2 từ đệm / phút
LABEL = {"pure": "Ậm ừ", "phrase": "Cụm đệm", "starter": "Mở câu cho có", "pause": "Im lâu", "repeat": "Nói lặp"}


def _n(w: str) -> str:
    return re.sub(r"[^\w]", "", unicodedata.normalize("NFC", w.lower()))


def _id_ok(i: str) -> bool:
    return bool(re.fullmatch(r"[0-9a-z\-]{6,40}", i or ""))


def _meta(i: str) -> dict:
    f = D / i / "meta.json"
    return json.loads(f.read_text()) if f.is_file() else {}


def _save(i: str, m: dict) -> None:
    with _LOCK:
        (D / i / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))


def _set(i: str, **kw) -> None:
    with _LOCK:
        f = D / i / "meta.json"
        m = json.loads(f.read_text()) if f.is_file() else {}
        m.update(kw)
        f.write_text(json.dumps(m, ensure_ascii=False, indent=1))


def _dur(f: Path) -> float:
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True, timeout=60)
        return round(float(r.stdout.strip()), 2)
    except Exception:  # noqa: BLE001
        return 0.0


# ── chấm ──
def analyze(W: list[dict], dur: float) -> tuple[list[dict], dict]:
    """W = [{w,s,e}] → marks [{k: pure|phrase|starter|pause|repeat, a, b, i, j, txt}] + stats."""
    N = [_n(x["w"]) for x in W]
    marks, used = [], set()

    def clause_start(i: int) -> bool:
        if i == 0:
            return True
        prev = W[i - 1]["w"]
        return bool(re.search(r"[,.!?;:…]$", prev)) or W[i]["s"] - W[i - 1]["e"] > 0.6

    i = 0
    while i < len(W):
        hit = None
        if N[i] in PURE or (N[i] == "à" and (re.search(r",$", W[i]["w"]) or clause_start(i))) and not re.search(r"\?$", W[i]["w"]):
            hit = ("pure", 1)
        if not hit:
            for ph in PHRASES:
                if tuple(N[i:i + len(ph)]) == ph:
                    hit = ("phrase", len(ph)); break
        if not hit and clause_start(i):
            for st in STARTERS:
                if tuple(N[i:i + len(st)]) == st and i + len(st) < len(W):
                    hit = ("starter", len(st)); break
        if hit:
            k, n = hit
            j = i + n - 1
            marks.append({"k": k, "a": W[i]["s"], "b": W[j]["e"], "i": i, "j": j, "txt": " ".join(x["w"] for x in W[i:j + 1]).strip(" ,.")})
            used.update(range(i, j + 1)); i = j + 1; continue
        i += 1
    # nói lặp: cụm 2–3 tiếng nói lại liền nhau ("anh muốn anh muốn")
    for n in (3, 2):
        for i in range(len(N) - 2 * n + 1):
            if N[i:i + n] == N[i + n:i + 2 * n] and all(N[i:i + n]) and not used.intersection(range(i, i + 2 * n)):
                marks.append({"k": "repeat", "a": W[i]["s"], "b": W[i + n - 1]["e"], "i": i, "j": i + n - 1, "txt": " ".join(x["w"] for x in W[i:i + n]).strip(" ,.")})
                used.update(range(i, i + 2 * n))
    for i in range(1, len(W)):
        g = W[i]["s"] - W[i - 1]["e"]
        if g > PAUSE:
            marks.append({"k": "pause", "a": W[i - 1]["e"], "b": W[i]["s"], "i": i, "j": i - 1, "txt": f"{g:.1f}s"})
    marks.sort(key=lambda m: m["a"])
    mins = max(dur, 1) / 60
    fill = [m for m in marks if m["k"] in ("pure", "phrase", "starter")]
    by = {}
    for m in fill:
        t = m["txt"].lower(); by[t] = by.get(t, 0) + 1
    speak = sum(x["e"] - x["s"] for x in W)
    stats = {"dur": round(dur, 1), "words": len(W), "wpm": round(len(W) / mins) if W else 0,
             "fill": len(fill), "fpm": round(len(fill) / mins, 1), "goal": GOAL,
             "pauses": sum(m["k"] == "pause" for m in marks), "longest": round(max([m["b"] - m["a"] for m in marks if m["k"] == "pause"] or [0]), 1),
             "repeats": sum(m["k"] == "repeat" for m in marks), "top": sorted(by.items(), key=lambda x: -x[1])[:6],
             "speak": round(speak / max(dur, 1) * 100)}
    return marks, stats


# ── cắt bản sạch: bỏ từ đệm, rút chỗ im còn 0,35 giây, bỏ đầu/cuối thừa ──
def cuts(W: list[dict], marks: list[dict], dur: float) -> list[tuple[float, float]]:
    rm = []
    if W:
        rm.append((0, max(0, W[0]["s"] - 0.3)))
        rm.append((min(dur, W[-1]["e"] + 0.6), dur))
    for m in marks:
        if m["k"] in ("pure", "phrase", "starter"):
            a, b = m["a"], m["b"]
            pe = W[m["i"] - 1]["e"] if m["i"] > 0 else 0
            ns = W[m["j"] + 1]["s"] if m["j"] + 1 < len(W) else dur
            rm.append((max(pe + 0.06, a - 0.15), min(ns - 0.06, b + 0.25)))
        elif m["k"] == "pause":   # giữ khoảng nghỉ tự nhiên: cuối câu 0,6s, giữa câu 0,45s (rút sát quá nghe dồn, đã thử 07/12: 234 tiếng/phút)
            end = bool(re.search(r"[.!?…]$", W[m["i"] - 1]["w"])) if m["i"] > 0 else False
            keep = 0.6 if end else 0.45
            if m["b"] - m["a"] > keep + 0.2:
                rm.append((m["a"] + keep * 0.6, m["b"] - keep * 0.4))
    rm = sorted((a, b) for a, b in rm if b - a > 0.04)
    merged = []
    for a, b in rm:
        if merged and a <= merged[-1][1] + 0.02:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else:
            merged.append((a, b))
    keep, t = [], 0.0
    for a, b in merged:
        if a - t > 0.05:
            keep.append((round(t, 3), round(a, 3)))
        t = max(t, b)
    if dur - t > 0.05:
        keep.append((round(t, 3), round(dur, 3)))
    return keep


# ── dữ liệu ──
def listing() -> dict:
    out = []
    if D.is_dir():
        for p in D.iterdir():
            m = _meta(p.name) if p.is_dir() else {}
            if m:
                o = {k: m.get(k) for k in ("id", "t", "topic", "dur", "status", "err", "stats", "clean", "file", "chon")}
                o["scr"] = bool(m.get("screen"))
                o["ml"] = (m.get("mach_lac") or {}).get("score")
                o["url"] = f"/practice/{p.name}/take.mp4" if (p / "take.mp4").is_file() else (f"/practice/{p.name}/{m['src']}" if m.get("src") else "")   # 15/12: Kịch bản quay xem lại nhiều bản
                out.append(o)
    out.sort(key=lambda x: -(x.get("t") or 0))
    return {"takes": out, "goal": GOAL, "desk": str(DESK), "labels": LABEL}


def get(i: str) -> dict:
    if not _id_ok(i):
        raise ValueError("Mã không hợp lệ")
    m = _meta(i)
    if not m:
        raise ValueError("Không có lần quay này")
    m["url"] = f"/practice/{i}/take.mp4" if (D / i / "take.mp4").is_file() else (f"/practice/{i}/{m.get('src')}" if m.get("src") else "")
    m["iso"] = [{**x, "url": f"/practice/{i}/{x['name']}"} for x in m.get("iso") or [] if (D / i / x["name"]).is_file()]
    if m.get("screen") and (D / i / m["screen"]).is_file():
        m["screen_url"] = f"/practice/{i}/{m['screen']}"
    if (D / i / "clean.mp4").is_file():
        m["clean_url"] = f"/practice/{i}/clean.mp4?v={int((D / i / 'clean.mp4').stat().st_mtime)}"
    return m


def peaks(f: Path, n: int = 1200) -> list[float]:
    """Sóng âm cả lần quay cho trang xem lại: n cột, mỗi cột = đỉnh |biên độ| 0–1 (ffmpeg → PCM 8 kHz)."""
    import array
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], capture_output=True, timeout=900)
    a = array.array("h"); a.frombytes(r.stdout[: len(r.stdout) // 2 * 2])
    if not a:
        return []
    step = max(1, len(a) // n)
    return [round(max(abs(x) for x in a[i:i + step]) / 32768, 3) for i in range(0, len(a), step)][:n]


def upload(rf, n: int, ext: str, topic: str, live: dict | None = None) -> dict:
    """rf = luồng đọc thân yêu cầu: ghi thẳng ra đĩa từng khúc (file DJI 4K cả GB, không nạp hết vào RAM)."""
    ext = (ext or "webm").lower().strip(".")
    if ext not in EXTS:
        raise ValueError("Chỉ nhận video: " + ", ".join(EXTS))
    if n < 1000:
        raise ValueError("File rỗng")
    if n > MAX:
        raise ValueError("File quá 4 GB")
    i = time.strftime("%y%m%d-%H%M%S") + "-" + format(int(time.time() * 1000) % 4096, "03x")
    (D / i).mkdir(parents=True, exist_ok=True)
    src = f"src.{ext}"
    with open(D / i / src, "wb") as fh:
        left = n
        while left > 0:
            b = rf.read(min(8 << 20, left))
            if not b:
                break
            fh.write(b); left -= len(b)
    _save(i, {"id": i, "t": int(time.time()), "topic": (topic or "").strip()[:200], "src": src, "status": "cho", "live": live or {}})
    threading.Thread(target=process, args=(i,), daemon=True).start()
    return get(i)


def attach(rf, n: int, i: str, name: str, slot: str = "", angle: str = "") -> dict:
    """File ghi riêng từng máy (ISO) của 1 lần quay nhiều góc: iso-<ô>.<đuôi>, ghi thẳng ra đĩa từng khúc."""
    if not _id_ok(i) or not _meta(i):
        raise ValueError("Không có lần quay này")
    if not re.fullmatch(r"(iso-[0-9]{1,2}|screen)\.(webm|mp4)", name or ""):
        raise ValueError("Tên file ISO không hợp lệ")
    if n < 1000 or n > MAX:
        raise ValueError("File rỗng hoặc quá 4 GB")
    with open(D / i / name, "wb") as fh:
        left = n
        while left > 0:
            b = rf.read(min(8 << 20, left))
            if not b:
                break
            fh.write(b); left -= len(b)
    with _LOCK:
        f = D / i / "meta.json"; m = json.loads(f.read_text())
        if name.startswith("screen."):   # 15/12: chế độ Quay màn hình — file màn hình đi kèm lần quay webcam
            m["screen"] = name
        else:
            m["iso"] = [x for x in m.get("iso") or [] if x.get("name") != name] + [{"name": name, "s": slot[:4], "a": angle[:2]}]
        f.write_text(json.dumps(m, ensure_ascii=False, indent=1))
    return get(i)


def process(i: str) -> None:
    import whisper_words as WW
    m = _meta(i)
    if not m:
        return
    with _ONE:
        try:
            _set(i, status="dang", err="", step="Chuyển sang mp4 để tua được…")
            src = D / i / m["src"]
            take = D / i / "take.mp4"
            if not take.is_file():   # webm của trình duyệt không có độ dài, tua không được → mp4 (bộ mã hoá phần cứng cho nhanh)
                # Chế độ "Khi nói" (09/12): máy ghi sẵn từ lúc bấm, trang gửi ta = giây bắt đầu nói (đã lùi 0,6s), tb = 0,8s sau câu cuối.
                # Cắt ở đây để take.mp4 bắt đầu đúng câu đầu; file ISO giữ nguyên, lệch đúng live.ta giây so với take.
                lv = m.get("live") or {}
                ta, tb = float(lv.get("ta") or 0), float(lv.get("tb") or 0)
                tr = (["-ss", f"{ta:.2f}"] if ta > 0.05 else []) + (["-to", f"{tb:.2f}"] if tb > ta + 1 else [])
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), *tr, "-r", "30", "-c:v", "h264_videotoolbox", "-b:v", "10M", "-pix_fmt", "yuv420p",
                                *mic.af(src), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(take)], check=True, timeout=3600)
            dur = _dur(take)
            _set(i, dur=dur, peaks=peaks(take), step="Chép lời từng tiếng (giữ cả ừm, à)…")
            r = WW.words(take, "vi", verbatim=True)
            marks, stats = analyze(r["words"], dur)
            _set(i, status="xong", step="", words=r["words"], text=r["text"], marks=marks, stats=stats)
        except Exception as e:  # noqa: BLE001
            _set(i, status="loi", err=str(e)[:300], step="")
            return
    judge(i)   # ngoài khoá _ONE: chấm mạch lạc bằng Claude không giữ lượt chép lời của lần quay sau


def resume() -> None:
    """Máy chủ khởi động lại giữa chừng: chạy tiếp các lần quay chưa chép lời."""
    if not D.is_dir():
        return
    for p in sorted(D.iterdir()):
        m = _meta(p.name) if p.is_dir() else {}
        if m.get("status") in ("cho", "dang"):
            threading.Thread(target=process, args=(p.name,), daemon=True).start()
        if (m.get("screen_out") or {}).get("status") in ("cho", "dang"):   # ghép màn hình đang dở
            threading.Thread(target=screen_build, args=(p.name,), daemon=True).start()


def update(body: dict) -> dict:
    i = str(body.get("id") or "")
    if not _id_ok(i) or not _meta(i):
        raise ValueError("Không có lần quay này")
    if "topic" in body:
        _set(i, topic=str(body["topic"])[:200])
    if "chon" in body:   # 13/12: anh đánh dấu lần quay được chọn để dựng
        _set(i, chon=bool(body["chon"]))
    if isinstance(body.get("cuts"), list):   # nhật ký đổi góc trong lúc quay: [{t, s: ô nguồn, a: góc A–E}]
        cuts = [{"t": round(float(c.get("t") or 0), 2), "s": str(c.get("s") or "")[:4], "a": str(c.get("a") or "")[:2]} for c in body["cuts"][:2000] if isinstance(c, dict)]
        _set(i, cuts=cuts)
    if isinstance(body.get("cams"), list):   # sơ đồ góc máy lúc quay
        _set(i, cams=[{k: c.get(k) for k in ("k", "angle", "label", "virtual", "z")} for c in body["cams"][:8] if isinstance(c, dict)])
    if isinstance(body.get("plan"), dict):   # dàn ý lúc quay (outline.js compact) để chấm mạch lạc
        _set(i, plan=body["plan"])
    if isinstance(body.get("beats"), list):   # mốc giờ anh bấm sang nhịp (chế độ Dàn ý)
        _set(i, beats=[{"t": round(float(b.get("t") or 0), 1), "i": int(b.get("i") or 0), "b": str(b.get("b") or "")[:80]} for b in body["beats"][:500] if isinstance(b, dict)])
    if body.get("view") in ("chu", "y"):
        _set(i, view=body["view"])
    if "file" in body:   # bài trong lịch thử thách (talking-head/… hoặc educate:<id>)
        _set(i, file=str(body["file"] or "")[:200])
    if body.get("screen_build"):   # 15/12: ghép màn hình + mặt thành 16:9 và 9:16 (chờ chép lời xong để cắt từ đệm)
        _set(i, screen_out={"status": "cho"})
        threading.Thread(target=screen_build, args=(i, body.get("clean", True)), daemon=True).start()
    if body.get("judge"):
        _set(i, mach_lac={"status": "dang"})
        threading.Thread(target=judge, args=(i,), daemon=True).start()
    if body.get("retry"):
        _set(i, status="cho")
        threading.Thread(target=process, args=(i,), daemon=True).start()
    return get(i)


def delete(i: str) -> dict:
    if not _id_ok(i) or not (D / i).is_dir():
        raise ValueError("Không có lần quay này")
    trash = Path.home() / ".Trash" / f"practice-{i}"
    shutil.move(str(D / i), trash)   # vào Thùng rác, lấy lại được
    return listing()


def clean(i: str) -> dict:
    """Bản sạch: cắt từ đệm + rút chỗ im → clean.mp4, chép ra thư mục thành phẩm."""
    m = get(i)
    if m.get("status") != "xong":
        raise ValueError("Chờ chép lời xong đã")
    keep = cuts(m["words"], m["marks"], m["dur"])
    if not keep:
        raise ValueError("Không còn đoạn nào để giữ")
    sel = "+".join(f"between(t,{a},{b})" for a, b in keep)
    out = D / i / "clean.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(D / i / "take.mp4"),
                    "-vf", f"select='{sel}',setpts=N/FRAME_RATE/TB", "-af", f"aselect='{sel}',asetpts=N/SR/TB",
                    "-c:v", "h264_videotoolbox", "-b:v", "12M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)],
                   check=True, timeout=3600)
    DESK.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[\\/:*?\"<>|\n]+", " ", m.get("topic") or "Tập nói").strip()[:60]
    desk = DESK / f"{time.strftime('%d-%m', time.localtime(m['t']))} · {name} · bản sạch.mp4"
    shutil.copy(out, desk)
    cut = round(m["dur"] - sum(b - a for a, b in keep), 1)
    _set(i, clean={"file": str(desk), "dur": round(sum(b - a for a, b in keep), 1), "cut": cut, "at": int(time.time())})
    return get(i)


# ── Quay màn hình (15/12/2026) ──
# Trang ghi 2 luồng cùng lúc: webcam + mic (take, đi qua chép lời / chấm như mọi lần quay) và màn hình (screen.webm).
# Máy ghép: 16:9 = màn hình đầy khung + mặt tròn góc phải dưới; 9:16 = màn hình nửa trên (cắt giữa, phóng 0,89) + mặt nửa dưới.
# Bản sạch cắt từ đệm / chỗ im theo lời trong webcam, cắt CẢ màn hình cùng chỗ. Chương = mốc anh bấm M (beats), dời theo chỗ cắt.
def _mmss(t: float) -> str:
    return f"{int(t // 60)}:{int(t % 60):02d}"


def screen_build(i: str, clean: bool = True) -> None:
    for _ in range(1800):   # chờ chép lời xong (tối đa 1 tiếng)
        m = _meta(i)
        if m.get("status") in ("xong", "loi"):
            break
        _set(i, screen_out={"status": "cho", "step": "Chờ chép lời xong…"})
        time.sleep(2)
    m = _meta(i)
    try:
        if not m.get("screen") or not (D / i / m["screen"]).is_file():
            raise ValueError("Không có file màn hình")
        cam = D / i / "take.mp4"
        if not cam.is_file():
            raise ValueError("Chưa có bản webcam")
        scr = D / i / m["screen"]
        _set(i, screen_out={"status": "dang", "step": "Ghép bản 16:9…"})
        keep = cuts(m.get("words") or [], m.get("marks") or [], m.get("dur") or _dur(cam)) if clean and m.get("status") == "xong" else []
        sel = "+".join(f"between(t,{a},{b})" for a, b in keep)
        cutv = f",select='{sel}',setpts=N/FRAME_RATE/TB" if sel else ""
        cuta = f"aselect='{sel}',asetpts=N/SR/TB" if sel else "anull"
        enc = ["-c:v", "h264_videotoolbox", "-b:v", "12M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"]
        circ = "format=yuva420p,geq=lum='p(X,Y)':cb='p(X,Y)':cr='p(X,Y)':a='if(lte(hypot(X-170,Y-170),166),255,0)'"
        o169, o916 = D / i / "screen_16x9.mp4", D / i / "screen_9x16.mp4"
        # 16:9: nền mực, màn hình vừa khung 1920x1080; mặt tròn 340 px viền trắng góc phải dưới
        f169 = (f"[1:v]fps=30,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x14151a,setsar=1[s];"
                f"[0:v]fps=30,crop='min(iw,ih)':'min(iw,ih)',scale=340:340,{circ}[c];"
                f"color=c=white:s=352x352,format=yuva420p,geq=lum=255:cb=128:cr=128:a='if(lte(hypot(X-176,Y-176),176),255,0)'[r];"
                f"[s][r]overlay=W-w-44:H-h-44:shortest=1[s2];[s2][c]overlay=W-w-50:H-h-50{cutv}[v];[0:a]{cuta}[a]")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(cam), "-i", str(scr), "-filter_complex", f169, "-map", "[v]", "-map", "[a]", "-shortest", *enc, str(o169)], check=True, timeout=7200)
        _set(i, screen_out={"status": "dang", "step": "Ghép bản 9:16…"})
        # 9:16: trên 1080x960 = màn hình cao 960 cắt giữa; dưới 1080x960 = mặt
        f916 = (f"[1:v]fps=30,scale=-2:960,crop=1080:960,setsar=1[s];"
                f"[0:v]fps=30,scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960,setsar=1[c];"
                f"[s][c]vstack=2{cutv}[v];[0:a]{cuta}[a]")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(cam), "-i", str(scr), "-filter_complex", f916, "-map", "[v]", "-map", "[a]", "-shortest", *enc, str(o916)], check=True, timeout=7200)
        # chương từ mốc M, dời theo chỗ cắt
        def newt(t):
            if not keep:
                return t
            n = 0.0
            for a, b in keep:
                if t >= b:
                    n += b - a
                elif t > a:
                    return n + t - a
                else:
                    break
            return n
        bs = sorted(m.get("beats") or [], key=lambda b: b.get("t") or 0)
        ch = ["0:00 Mở đầu"] + [f"{_mmss(newt(b['t']))} {b.get('b') or f'Bước {k + 1}'}" for k, b in enumerate(bs) if newt(b["t"]) > 3]
        DESK.mkdir(parents=True, exist_ok=True)
        name = re.sub(r"[\\/:*?\"<>|\n]+", " ", m.get("topic") or "Quay màn hình").strip()[:60]
        day = time.strftime('%d-%m', time.localtime(m['t']))
        d169, d916, dch = (DESK / f"{day} · {name} · màn hình 16x9.mp4", DESK / f"{day} · {name} · màn hình 9x16.mp4", DESK / f"{day} · {name} · chương.txt")
        shutil.copy(o169, d169); shutil.copy(o916, d916); dch.write_text("\n".join(ch) + "\n")
        _set(i, screen_out={"status": "xong", "f169": str(d169), "f916": str(d916), "chapters": ch, "clean": bool(keep), "dur": round(_dur(o169), 1), "at": int(time.time()),
                            "u169": f"/practice/{i}/screen_16x9.mp4?v={int(o169.stat().st_mtime)}", "u916": f"/practice/{i}/screen_9x16.mp4?v={int(o916.stat().st_mtime)}"})
    except Exception as e:  # noqa: BLE001
        _set(i, screen_out={"status": "loi", "err": str(e)[:300]})


# ── soát khung hình + ánh sáng từ 1 ảnh chụp webcam (07/12/2026) ──
# cỡ mặt chuẩn theo góc máy (chiều cao mặt / chiều cao khung), khớp web/src/pages/practice/angles.js
SIZE = {"A": (0.10, 0.20), "B": (0.22, 0.38), "C": (0.40, 0.60), "D": (0.18, 0.34)}
SIZE_NAME = {"A": "khung toàn", "B": "khung trung cận", "C": "khung cận", "D": "khung nghiêng"}


def check_frame(raw: bytes, angle: str = "B") -> dict:
    """Ảnh JPEG từ trang → mặt (Apple Vision, tools/thumb_vision) + đo sáng (PIL) → danh sách nhận xét có số đo.
    Chuẩn talking head 16:9: mắt ở khoảng 1/3 trên khung, mặt cao 22–38% khung, đầu cách mép trên 6–18%,
    mặt sáng hơn nền, một bên mặt sáng hơn bên kia một chút (đèn chính chéo 45°) thay vì phẳng lì."""
    import tempfile
    from PIL import Image, ImageFilter, ImageStat
    with tempfile.TemporaryDirectory() as td:
        f = Path(td) / "f.jpg"; f.write_bytes(raw)
        r = subprocess.run([str(ROOT / "tools" / "thumb_vision"), "faceimg", str(f)], capture_output=True, text=True, timeout=60)
        try:
            faces = json.loads(r.stdout or "{}").get("faces") or []
        except json.JSONDecodeError:
            faces = []
        im = Image.open(f).convert("RGB")
    W, H = im.size
    g = im.convert("L")
    out = []

    def add(k, lvl, label, val, tip=""):
        out.append({"k": k, "lvl": lvl, "label": label, "val": val, "tip": tip})

    hist = g.histogram(); n = W * H
    hi = sum(hist[250:]) / n * 100; lo = sum(hist[:8]) / n * 100
    if not faces:
        add("face", "bad", "Không thấy mặt", "", "Ngồi vào giữa khung, nhìn thẳng camera, bật thêm đèn nếu phòng tối.")
        return {"items": out, "face": None, "score": 0}
    x, y, w, h = faces[0]
    eye = y + h * 0.42; cx = x + w / 2
    # bố cục
    add("eye", "good" if 0.28 <= eye <= 0.42 else "warn" if 0.22 <= eye <= 0.48 else "bad", "Tầm mắt trong khung", f"{eye * 100:.0f}% từ trên xuống",
        "" if 0.28 <= eye <= 0.42 else ("Mắt đang thấp quá: nâng camera lên ngang tầm mắt hoặc ngồi thẳng/cao lên." if eye > 0.42 else "Mắt đang cao quá: hạ camera xuống hoặc lùi ghế ra."))
    angle = angle if angle in SIZE else "B"
    lo_, hi_ = SIZE[angle]
    add("size", "good" if lo_ <= h <= hi_ else "warn" if lo_ * 0.75 <= h <= hi_ * 1.2 else "bad", f"Cỡ mặt ({SIZE_NAME[angle]})", f"mặt cao {h * 100:.0f}% khung · chuẩn {lo_ * 100:.0f}–{hi_ * 100:.0f}%",
        "" if lo_ <= h <= hi_ else ("Mặt nhỏ so với góc này: đưa máy lại gần hoặc tăng zoom." if h < lo_ else "Mặt to so với góc này: lùi máy ra hoặc giảm zoom."))
    top = y - h * 0.35   # khung mặt của Vision bắt đầu ở trán: cộng thêm phần tóc ≈ 35% chiều cao mặt
    if angle == "C":   # cận: cắt nhẹ đỉnh đầu là đúng chất
        add("head", "good" if -0.06 <= top <= 0.08 else "warn", "Khoảng trên đầu", f"{top * 100:.0f}% khung",
            "" if -0.06 <= top <= 0.08 else ("Cắt mất trán nhiều quá: hạ khung xuống một chút." if top < -0.06 else "Cận mà trên đầu còn trống: tăng zoom hoặc nâng khung."))
    else:
        add("head", "good" if 0.03 <= top <= 0.14 + (0.1 if angle == "A" else 0) else "warn", "Khoảng trên đầu", f"{max(0, top) * 100:.0f}% khung",
            "" if 0.03 <= top <= 0.14 + (0.1 if angle == "A" else 0) else ("Đỉnh đầu sát / mất mép trên: hạ camera hoặc lùi ra." if top < 0.03 else "Trên đầu trống nhiều: nâng camera hoặc ngồi gần hơn."))
    if angle == "D":   # nghiêng: mặt nằm ở đường 1/3, chừa khoảng trống phía trước mặt
        add("center", "good" if 0.25 <= cx <= 0.42 or 0.58 <= cx <= 0.75 else "warn", "Vị trí ngang", f"tâm mặt ở {cx * 100:.0f}%",
            "" if 0.25 <= cx <= 0.42 or 0.58 <= cx <= 0.75 else "Góc nghiêng nên đặt mặt ở đường 1/3, chừa khoảng trống về phía mặt đang nhìn.")
    else:
        add("center", "good" if 0.38 <= cx <= 0.62 else "warn", "Vị trí ngang", f"tâm mặt ở {cx * 100:.0f}%",
            "" if 0.38 <= cx <= 0.62 else "Lệch hẳn sang một bên: ngồi vào giữa (hoặc chủ ý lệch 1/3 thì chừa chỗ cho chữ/minh hoạ).")
    # ánh sáng
    fb = (int(x * W), int(y * H), int((x + w) * W), int((y + h) * H))
    face = g.crop(fb); fl = ImageStat.Stat(face).mean[0]
    bg = ImageStat.Stat(g).mean[0]
    add("exp", "good" if 105 <= fl <= 185 else "warn" if 80 <= fl <= 205 else "bad", "Độ sáng mặt", f"{fl:.0f}/255",
        "" if 105 <= fl <= 185 else ("Mặt tối: thêm đèn phía trước, chếch 45°, hoặc quay mặt về phía cửa sổ." if fl < 105 else "Mặt cháy sáng: giảm đèn hoặc lùi đèn ra xa."))
    add("bg", "good" if fl >= bg + 8 else "warn" if fl >= bg - 12 else "bad", "Mặt so với nền", f"mặt {fl:.0f} · cả khung {bg:.0f}",
        "" if fl >= bg + 8 else "Nền sáng ngang hoặc hơn mặt nên mắt người xem bị kéo ra nền: thêm sáng cho mặt hoặc kéo rèm / tắt đèn phía sau.")
    hw = face.width // 2
    L = ImageStat.Stat(face.crop((0, 0, hw, face.height))).mean[0]; R = ImageStat.Stat(face.crop((hw, 0, face.width, face.height))).mean[0]
    ratio = max(L, R) / max(1, min(L, R))
    add("key", "good" if 1.15 <= ratio <= 2.2 else "warn", "Khối mặt (hai bên mặt)", f"chênh {ratio:.2f} lần",
        "" if 1.15 <= ratio <= 2.2 else ("Sáng phẳng, mặt trông bẹt: đặt đèn chính chếch 45° một bên, bên kia để tối hơn chút." if ratio < 1.15 else "Một bên mặt tối hẳn: thêm đèn phụ nhẹ hoặc tấm hắt sáng bên tối."))
    add("clip", "good" if hi < 2 else "warn" if hi < 8 else "bad", "Vùng cháy trắng", f"{hi:.1f}% khung",
        "" if hi < 2 else "Có vùng trắng xoá (thường là cửa sổ / đèn trong khung): xoay góc máy tránh cửa sổ hoặc kéo rèm.")
    fr, fg_, fbl = ImageStat.Stat(im.crop(fb)).mean
    cast = "xanh lá" if fg_ > (fr + fbl) / 2 * 1.06 else "xanh dương" if fbl > fr * 1.0 else "cam" if fr > fbl * 1.6 else ""
    add("wb", "warn" if cast else "good", "Màu da", "ám " + cast if cast else "tự nhiên",
        f"Da đang ám {cast}: dùng một loại đèn (đừng trộn đèn vàng với ánh sáng cửa sổ), hoặc chỉnh cân bằng trắng của webcam." if cast else "")
    sharp = ImageStat.Stat(g.crop(fb).filter(ImageFilter.FIND_EDGES)).var[0]
    add("sharp", "good" if sharp > 120 else "warn", "Độ nét mặt", f"{sharp:.0f}",
        "" if sharp > 120 else "Mặt hơi mờ: lau ống kính, thêm sáng (webcam thiếu sáng sẽ mờ), hoặc tắt lấy nét tự động rồi chỉnh tay.")
    score = round(sum({"good": 1, "warn": 0.5, "bad": 0}[o["lvl"]] for o in out) / len(out) * 100)
    return {"items": out, "face": [x, y, w, h], "eye": eye, "score": score, "size": [W, H], "angle": angle}


# ── Chấm mạch lạc (09/12/2026) ──
# So lời anh thật sự nói (Whisper, có giờ) với dàn ý lúc quay theo "4 thông tin · Mạch lạc" (resources/luat-chung/4-thong-tin.md)
# + khung 1 video = 1 ý. Không có dàn ý (nói tự do) thì chấm: có 1 ý chính không, câu chốt, chỗ lan man.
JUDGE = """Bạn là biên tập viên video giáo dục tiếng Việt. Chấm độ MẠCH LẠC của một lần quay nói trước máy.

Luật "4 thông tin · Mạch lạc":
- 1 video = 1 ý. Có 1 câu chốt ≤15 chữ, nói rõ thành lời (không câm).
- Tối đa 3 ý đỡ. Mỗi cụm chỉ khoảng 4 thứ mới người xem phải nhớ.
- Bỏ mọi chi tiết lạc đề dù hấp dẫn (lan man = đoạn bỏ đi người xem không hiểu kém hơn).
- Chuyển ý có câu cầu nối. Kết: nhắc lại câu chốt bằng lời rồi mời người xem làm một việc.
- Ví dụ/chuyện được giữ khi chính nó minh hoạ ý đang nói.

%s

LỜI ANH NÓI (giây · câu):
%s
%s
Trả về DUY NHẤT một khối JSON (không giải thích ngoài JSON), đúng khuôn:
{"score": 0-100,
 "tom_tat": "1 câu nhận xét chung, giọng nói chuyện, ≤30 chữ",
 "chot": {"noi": true/false, "t": giây hoặc null, "cau": "câu chốt anh thật sự nói (trích)", "ngan": true/false},
 "cum": [{"id": "id cụm trong dàn ý hoặc c1,c2… nếu nói tự do", "title": "tên cụm", "muc": "du|thieu|bo|ngoai", "t0": giây, "t1": giây, "ghi": "đủ/thiếu gì, ≤20 chữ"}],
 "lan_man": [{"t0": giây, "t1": giây, "noi": "trích ngắn ≤15 chữ", "vi_sao": "≤15 chữ"}],
 "y_moi": số ý lớn anh nói thêm không có trong dàn ý,
 "sua": ["đúng 3 việc cụ thể cho lần quay sau, mỗi việc ≤25 chữ"]}
muc: du = nói đủ ý của cụm; thieu = có nói nhưng thiếu từ khoá/ý chính; bo = bỏ hẳn; ngoai = đoạn không thuộc dàn ý.
Chấm điểm: 40 đủ các cụm và đúng thứ tự · 20 câu chốt nói rõ, ngắn · 20 ít lan man (theo thời lượng) · 20 mỗi cụm gọn ≤4 thứ mới, chuyển ý có cầu nối.
Với cụm mở bài/câu chốt/kết có lời mẫu: không bắt đúng từng chữ, chỉ cần đúng ý và đủ gọn."""


def _sents(W: list[dict]) -> list[tuple[float, str]]:
    out, cur, t0 = [], [], 0.0
    for k, w in enumerate(W):
        if not cur:
            t0 = w["s"]
        cur.append(w["w"])
        gap = W[k + 1]["s"] - w["e"] if k + 1 < len(W) else 9
        if gap > 0.6 or re.search(r"[.?!…]$", w["w"]) or len(cur) >= 30:
            out.append((round(t0, 1), " ".join(cur))); cur = []
    return out


def judge(i: str) -> None:
    import llm
    m = _meta(i)
    if not m or not m.get("words"):
        return
    _set(i, mach_lac={"status": "dang"})
    plan, beats = m.get("plan") or {}, m.get("beats") or []
    if plan.get("sections"):
        L = [f"DÀN Ý (khuôn: {plan.get('khuon') or '—'} · câu chốt định nói: {plan.get('chot') or '—'}):"]
        for s_ in plan["sections"]:
            L.append(f"- [{s_['id']}] {s_['title']} ({s_.get('kind')})")
            for u in s_.get("subs") or []:
                L.append(f"    · {u.get('title') or ''}" + (f" | từ khoá: {', '.join(u.get('keys') or [])}" if u.get("keys") else "") + (f" | lời mẫu: {u['say'][:300]}" if u.get("say") else ""))
        ctx = "\n".join(L)
        if plan.get("src") == "hoi":   # trả lời một câu hỏi về chuyện của mình, không phải bài dạy
            ctx += ("\n\nĐÂY LÀ CÂU TRẢ LỜI CHUYỆN ĐỜI, không phải bài dạy: KHÔNG đòi lời mời, không đòi từ khoá."
                    " Chấm theo khuôn 'một chuyện, một luật': có đọc câu em hỏi rồi trả lời thẳng trong khoảng 10 giây đầu không (không chào, không giới thiệu tên, quê);"
                    " chỉ kể MỘT chặng đời, kể sang chặng khác là lan man; cả bài nên 3–5 phút;"
                    " có kể một cảnh cụ thể (nơi, lúc, người, quyết định gì, rồi sao) khoảng 60–90 giây không; có nói ra một luật người xem làm được trước phút 3 không;"
                    " kết bằng một câu gửi người xem. Câu chốt = câu trả lời gọn nhất cho câu hỏi mà anh thật sự nói."
                    " Chuyện phụ chỉ tính lan man khi không giúp trả lời câu hỏi.")
    else:
        ctx = f"KHÔNG CÓ DÀN Ý: anh nói tự do về đề \"{m.get('topic') or 'không ghi'}\". Tự chia lời thành các cụm theo ý (id c1, c2…), chỉ ra ý chính và chỗ lạc."
    bt = ""
    if beats:
        bt = "\nMốc anh bấm sang nhịp trên teleprompter (giây · nhịp): " + " · ".join(f"{b['t']}s {b['b']}" for b in beats[:80]) + "\n"
    tx = "\n".join(f"{t} · {x}" for t, x in _sents(m["words"]))[:24000]
    try:
        r = llm.ask("claude", JUDGE % (ctx, tx, bt), ROOT, [], timeout=420)
        out = r.stdout or ""
        a, b = out.find("{"), out.rfind("}")
        if a < 0 or b <= a:
            raise ValueError("Máy chấm không trả JSON: " + (out or r.stderr or "")[:200])
        j = json.loads(out[a:b + 1])
        j["score"] = max(0, min(100, int(j.get("score") or 0)))
        j["status"] = "xong"; j["at"] = int(time.time()); j["co_dan_y"] = bool(plan.get("sections"))
        _set(i, mach_lac=j)
    except Exception as e:  # noqa: BLE001
        _set(i, mach_lac={"status": "loi", "err": str(e)[:300]})

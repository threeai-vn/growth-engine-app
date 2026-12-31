"""Quay mặt ngay trong phiên chat (16/12/2026). Trang /app/chat → ⋯ → Quay mặt.
Trình duyệt ghi 1–2 máy cùng lúc (chung 1 micro), gửi từng khúc 2 giây nên tắt tab cũng không mất phần đã quay.
Dừng → ghép lại cho tua được, chép lời từng tiếng, lấy khung hình. Claude không xem được video trực tiếp: đọc loi.md + ảnh khung hình.

data/chat/takes/<mã>/: raw-a, raw-b (bản đang ghi) → a.mp4, b.mp4 · khung-a.jpg, khung-b.jpg · loi.md · meta.json {id, cid, t, dur, status, cams, words, stats, peaks}
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path

import chat
import mic
import practice as PR

D = chat.DIR / "takes"
_lock = threading.RLock()
GB = 1024 ** 3


def _d(i: str) -> Path:
    if not re.fullmatch(r"[0-9a-f\-]{10,40}", i or ""):
        raise ValueError("Mã video không hợp lệ")
    return D / i


def meta(i: str) -> dict:
    try:
        return json.loads((_d(i) / "meta.json").read_text())
    except (OSError, json.JSONDecodeError):
        return {}


def _set(i: str, **kw) -> dict:
    with _lock:
        m = {**meta(i), **kw}
        t = _d(i) / "meta.tmp"
        t.write_text(json.dumps(m, ensure_ascii=False, indent=1)); t.replace(_d(i) / "meta.json")
        return m


def start(cid: str, cams: list, doan: str = "") -> dict:
    if shutil.disk_usage(chat.ROOT).free < 3 * GB:
        raise ValueError("Ổ cứng còn dưới 3 GB, bạn dọn bớt rồi quay")
    if cid and not chat.get(cid):
        raise ValueError("Không có phiên này")
    cams = [str(c)[:80] for c in cams][:2]
    if not cams:
        raise ValueError("Chưa chọn camera")
    i = time.strftime("%y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:4]
    _d(i).mkdir(parents=True)
    _set(i, id=i, cid=cid, t=int(time.time()), status="quay", cams=[{"k": "ab"[n], "name": c} for n, c in enumerate(cams)], **({"doan": str(doan)[:120]} if doan else {}))
    return {"id": i}


def chunk(i: str, k: str, at: int, n: int, rf) -> dict:
    """1 khúc nối vào đúng vị trí `at`: gửi lại vì rớt mạng cũng không bị lặp."""
    if k not in ("a", "b") or meta(i).get("status") != "quay":
        raise ValueError("Lần quay này đã đóng")
    if not 0 < n <= 200 * 1024 ** 2:
        raise ValueError("Khúc video không hợp lệ")
    if shutil.disk_usage(chat.ROOT).free < 1.5 * GB:
        raise ValueError("Ổ cứng gần đầy")
    b = rf.read(n)
    if len(b) != n:
        raise ValueError("Khúc video bị đứt")
    f = _d(i) / f"raw-{k}"
    f.touch()
    with open(f, "r+b") as fh:
        if f.stat().st_size < at:
            raise ValueError("Thiếu khúc trước")
        fh.seek(at); fh.write(b); fh.truncate()
    return {"size": at + n}


def finish(i: str) -> dict:
    with _lock:
        if meta(i).get("status") != "quay":
            return view(i)
        _set(i, status="dang", step="Đang ghép video")
    threading.Thread(target=_process, args=(i,), daemon=True).start()
    return view(i)


def _ff(*a) -> None:
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, a)], capture_output=True, text=True, timeout=3600)
    if r.returncode:
        raise RuntimeError(r.stderr.strip()[-250:] or "ffmpeg lỗi")


def _hinh(f: Path) -> bool:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-read_intervals", "%+3", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(f)], capture_output=True, text=True, timeout=60).stdout
    return (r.strip().strip(",") or "0") not in ("0", "N/A")


def _sheet(f: Path, out: Path, dur: float) -> list[float]:
    """Tối đa 12 khung rải đều, ghép lưới. Trả về giây của từng khung (trái → phải, trên → dưới)."""
    n = max(1, min(12, int(dur // 2) or 1))
    ts = [round(dur * (j + .5) / n, 1) for j in range(n)]
    fs = []
    for j, t in enumerate(ts):
        p = out.with_name(f"{out.stem}-{j}.tmp.jpg")
        _ff("-ss", t, "-i", f, "-frames:v", 1, "-vf", "scale=480:-2", p)
        if p.is_file():
            fs.append((t, p))
    if fs:
        c = min(4, len(fs))
        _ff(*[x for _, p in fs for x in ("-i", p)], "-filter_complex",
            (f"{''.join(f'[{j}]' for j in range(len(fs)))}xstack=inputs={len(fs)}:fill=black:layout=" + "|".join(
                f"{'+'.join(['w0'] * (j % c)) or 0}_{'+'.join(['h0'] * (j // c)) or 0}" for j in range(len(fs)))) if len(fs) > 1 else "null", "-frames:v", 1, out)
    for _, p in fs:
        p.unlink(missing_ok=True)
    return [t for t, _ in fs]


def _loop(W: list[dict]) -> bool:
    """Whisper kẹt, lặp 1 chữ ("à, à, à…")."""
    w = [PR._n(x["w"]) for x in W]
    return len(w) > 8 and max(w.count(x) for x in set(w)) > len(w) * .5


def _hear(i: str) -> None:
    """Chép lời + ghi loi.md. Gọi khi đang giữ PR._ONE."""
    d, m = _d(i), meta(i)
    cams, dur = m["cams"], m["dur"]
    err, W, stats = "", [], {}
    try:
        if max(m.get("peaks") or [0]) < 0.02:   # im lặng thì Whisper bịa ra câu "Hãy subscribe…"
            raise RuntimeError("video không có tiếng, bạn kiểm lại micro")
        import whisper_words as WW
        f = d / f"{cams[0]['k']}.mp4"
        W = WW.words(f, "vi", verbatim=True)["words"]
        if _loop(W):
            W = WW.words(f, "vi", verbatim=False)["words"]
            if _loop(W):
                W = []
                raise RuntimeError("máy nghe không ra lời")
        stats = PR.analyze(W, dur)[1]
    except Exception as e:  # noqa: BLE001
        err = f"Không chép được lời: {str(e)[:200]}"
    sents = [[round(a, 1), s] for a, s in PR._sents(W)] if W else []
    L = [f"# Video anh quay {time.strftime('%H:%M %d/%m/%Y', time.localtime(m['t']))} · {dur:.1f} giây", ""]
    for c in cams:
        L.append(f"- Máy {c['k'].upper()} ({c['name']}): {d / (c['k'] + '.mp4')} · khung hình trong khung-{c['k']}.jpg ở giây {', '.join(map(str, c['frames']))}")
    if stats:
        L.append("- Số đo giọng: " + json.dumps(stats, ensure_ascii=False))
    L += ["", "## Lời nói (giây bắt đầu từng câu)", "", *([f"[{a}] {s}" for a, s in sents] or [err or "(không nghe thấy lời nói)"])]
    (d / "loi.md").write_text("\n".join(L) + "\n")
    _set(i, err=err, sents=sents, stats=stats, words=W)


def hear(i: str) -> dict:
    """Bản quay trước khi có lưu từng chữ, hoặc chép lời bị lặp: nghe lại. Trả về meta."""
    m = meta(i)
    if "words" not in m or _loop(m["words"]):
        with PR._ONE:
            _hear(i)
    return meta(i)


def _process(i: str) -> None:
    d = _d(i)
    try:
        with PR._ONE:
            m = meta(i)
            cams, mat = [], []
            for c in m["cams"]:
                raw, out = d / f"raw-{c['k']}", d / f"{c['k']}.mp4"
                if not out.is_file():
                    if not raw.is_file() or raw.stat().st_size < 2000:
                        continue
                    if not _hinh(raw):   # máy chỉ gửi tiếng (Osmo ngắt hình, 21/12): bỏ máy đó, giữ máy còn lại
                        mat.append(c["name"]); continue
                    tmp = d / f"{c['k']}.tmp.mp4"; af = mic.af(raw)   # bộ thu DJI gửi giọng 1 kênh → chia đều 2 tai (24/12)
                    try:   # trình duyệt đã ghi h264: chỉ đóng gói lại, không nén lần nữa
                        codec = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", str(raw)], capture_output=True, text=True, timeout=60).stdout.strip().strip(",")
                        if codec != "h264":
                            raise RuntimeError(codec)
                        _ff("-i", raw, "-c:v", "copy", *af, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp)
                    except RuntimeError:
                        _ff("-i", raw, "-r", 30, "-c:v", "h264_videotoolbox", "-b:v", "10M", "-pix_fmt", "yuv420p", *af, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp)
                    tmp.replace(out)
                cams.append(c)
            if not cams:
                raise RuntimeError(f"{' và '.join(mat)} không gửi hình, chỉ có tiếng. Rút cắm lại máy rồi quay lại" if mat else "Chưa ghi được hình nào")
            main = d / f"{cams[0]['k']}.mp4"
            dur = PR._dur(main)
            for c in cams:
                c["frames"] = _sheet(d / f"{c['k']}.mp4", d / f"khung-{c['k']}.jpg", PR._dur(d / f"{c['k']}.mp4"))
            _set(i, cams=cams, mat=mat, dur=dur, peaks=PR.peaks(main, 600), step="Đang chép lời")
            for c in cams:
                (d / f"raw-{c['k']}").unlink(missing_ok=True)   # đã có bản mp4
            _hear(i)
            _set(i, status="xong", step="")
    except Exception as e:  # noqa: BLE001
        (d / "loi.md").write_text(f"Video này xử lý lỗi: {str(e)[:300]}\n")
        _set(i, status="loi", step="", err=str(e)[:300])


def view(i: str) -> dict:
    m = meta(i)
    if not m:
        raise ValueError("Không có video này")
    d = _d(i)
    m.pop("words", None)   # nặng, trang không cần
    for c in m.get("cams") or []:
        c["url"] = f"/chat/takes/{i}/{c['k']}.mp4" if (d / f"{c['k']}.mp4").is_file() else ""
    return m


def listing(cid: str) -> list[dict]:
    """Video của 1 phiên. cid rỗng = quay ở màn phiên mới, chưa gửi."""
    out = [view(p.name) for p in D.iterdir() if p.is_dir() and meta(p.name).get("cid", None) == cid] if D.is_dir() else []
    import chatcut
    w = chatcut.where(cid) if cid else {}
    for m in out:
        m["remo"] = w.get(m["id"])   # đã nằm trong bản dựng Remotion của phiên
    return sorted(out, key=lambda m: -m["t"])


def delete(i: str) -> dict:
    """Anh bấm Xoá (trang đã hỏi lại)."""
    if not meta(i):
        raise ValueError("Không có video này")
    if meta(i).get("status") == "dang":
        raise ValueError("Máy đang xử lý video này, chờ một chút")
    shutil.rmtree(_d(i))
    return {"ok": True}


def star(i: str, on: bool) -> dict:
    """Anh bấm sao = chọn bản này."""
    if not meta(i):
        raise ValueError("Không có video này")
    _set(i, star=bool(on))
    return {"ok": True}


def note(cid: str) -> str:
    """Danh sách video của phiên gửi kèm mỗi lượt, để Claude biết bản nào anh đã chọn."""
    l = [m for m in listing(cid) if m.get("status") == "xong"]
    if not l:
        return ""
    kb = kich_ban(cid)
    return ((f"\n- Anh quay theo kịch bản {kb['src']} (mỗi bản quay ghi đoạn nào)" if kb.get("src") else "") + "\n- Video anh đã quay trong phiên này (★ = anh CHỌN bản đó; nhắc tới \"bản đã chọn\", \"video đã sao\" là các bản ★):\n"
            + "\n".join(f"  {'★' if m.get('star') else '·'} {time.strftime('%H:%M:%S', time.localtime(m['t']))}{(' · đoạn ' + m['doan']) if m.get('doan') else ''}, {m.get('dur') or 0:.0f} giây{', đã ở Remotion' if m.get('remo') else ''}: {_d(m['id'])}/ (đọc loi.md, khung-*.jpg)" for m in l[:40]))


def reveal(i: str) -> dict:
    v = [c for c in view(i)["cams"] if c["url"]]
    subprocess.run(["open", "-R", str(_d(i) / f"{v[0]['k']}.mp4")] if v else ["open", str(_d(i))], check=False)
    return {"ok": True}


def as_file(i: str) -> dict:
    m = view(i)
    return {"take": i, "name": "Video quay " + time.strftime("%H:%M", time.localtime(m["t"])), "cams": [c["k"] for c in m["cams"]], "size": 0, "dur": m.get("dur") or 0}


def prompt(i: str) -> str:
    d, m = _d(i), meta(i)
    return (f"- Video anh vừa quay trong phiên này ({len(m['cams'])} máy, chung tiếng): {', '.join(str(d / (c['k'] + '.mp4')) for c in m['cams'])}\n"
            f"  Xem video bằng cách đọc lời và số đo ở {d / 'loi.md'} rồi xem ảnh khung hình {', '.join(str(d / ('khung-' + c['k'] + '.jpg')) for c in m['cams'])}. "
            "Cần soi kỹ giây nào thì dùng ffmpeg trích thêm khung ở giây đó.")


def wait(ids: list[str], alive) -> None:
    while alive() and any(meta(i).get("status") in ("quay", "dang") for i in ids):
        time.sleep(1)


def resume() -> None:
    """Máy chủ khởi động lại: xử lý tiếp video đang dở. Video đang quay thì trang vẫn gửi tiếp, không đụng vào,
    trừ khi đã im quá 10 phút (tab bị tắt): đóng lại, giữ phần đã quay."""
    def go():
        while True:
            for p in D.iterdir() if D.is_dir() else []:
                m = meta(p.name)
                if m.get("status") == "quay" and time.time() - max([f.stat().st_mtime for f in p.iterdir()] or [0]) > 600:
                    finish(p.name)
            time.sleep(120)
    for p in D.iterdir() if D.is_dir() else []:
        if meta(p.name).get("status") == "dang":
            threading.Thread(target=_process, args=(p.name,), daemon=True).start()
    threading.Thread(target=go, daemon=True).start()


# Quay theo kịch bản (kịch bản .md trong khay vừa đọc vừa quay song song, quay xong đoạn tự sang đoạn kế).
# Phiên nhớ 1 kịch bản: anh chọn ở khay, hoặc tự lấy kịch bản .md (thư mục talking-head) mới nhất trong khay của phiên.
KB = chat.DIR / "kichban"


def _kb_khay(cid: str) -> list[Path]:
    import chatkit
    try:
        L = chatkit._load(cid).get("bai") or []
    except Exception:
        return []
    out = []
    for b in L:
        src = str(b.get("src") or "")
        f = Path(src[5:]) if src.startswith("file:") else None
        if f and f.suffix == ".md" and "talking-head" in f.parts and f.is_file():
            out.append(f)
    return out


def kich_ban(cid: str) -> dict:
    """{src, ten, md}: kịch bản phiên đang quay theo. Đọc lại tệp mỗi lần, Claude sửa kịch bản là trang thấy ngay."""
    if not cid:
        return {}
    f = None
    j = KB / f"{cid}.json"
    if j.is_file():
        x = json.loads(j.read_text())
        if x.get("tat"):
            return {"tat": True, "co": [str(p) for p in _kb_khay(cid)]}
        f = Path(x.get("src") or "")
    if not f or not f.is_file():
        L = _kb_khay(cid)
        f = L[-1] if L else None
    if not f:
        return {}
    md = f.read_text()
    m = re.search(r"^#\s+(.+)$", md, re.M)
    return {"src": str(f), "ten": m.group(1).strip() if m else f.stem, "md": md}


# 27/12/2026: chọn tập theo tên, biết tập nào chưa quay.
# Mã tập = phần trước dấu chấm ở tên đoạn: "### 21.A1" → 21 ("## Tập 21 · Tên"), "### T1.A1" → T1 ("## Thử 1 · Tên", chưa xếp lịch).
_TAP = re.compile(r"^#{1,2}\s+(Tập|Thử)\s+(\d+)\s*·\s*(.+)$", re.M)


def kich_ban_ds(pid: str) -> list[dict]:
    """Mọi tập có lời đọc trong talking-head/ của dự án: [{src, f, bo, ma, ten, tt}], tt = chua | do | xong (đã có video ở thanh-pham)."""
    p = chat.ROOT / "projects" / pid
    if not re.fullmatch(r"[\w-]+", pid or "") or not (p / "talking-head").is_dir():
        return []
    da, cua = set(), {}
    for m in (meta(x.name) for x in (D.iterdir() if D.is_dir() else [])):
        k = re.match(r"(T?\d+)\.", str(m.get("doan") or ""))
        if k:
            c = m.get("cid")
            if c not in cua:
                cua[c] = (chat.get(c) or {}).get("pid")
            if cua[c] == pid:
                da.add(k[1])
    vid = {str(int(k[1])) for t in ("video-ngan", "video-dai") for x in (p / "thanh-pham" / t).glob("*.mp4") if (k := re.match(r"(\d+)-", x.name))}
    out, co = [], {}
    for f in sorted((p / "talking-head").glob("*.md"), key=lambda x: x.stat().st_mtime):
        if f.name.lower() in ("readme.md", "backlog.md"):
            continue
        md = f.read_text(errors="replace")
        if not re.search(r"^>\s?\S", md, re.M):
            continue
        h = re.search(r"^#\s+(.+)$", md, re.M); bo = h[1].strip() if h else f.stem
        for loai, n, ten in _TAP.findall(md) or [("", "", bo)]:
            ma = ("T" if loai == "Thử" else "") + n
            b = {"src": str(f), "f": "talking-head/" + f.name, "bo": bo, "ma": ma, "ten": ten.strip(), "tt": "xong" if ma in vid else "do" if ma in da else "chua"}
            if ma and ma in co:   # cùng 1 tập ở 2 tệp (bản lẻ và bản quay một mạch, quay bù): giữ tệp mới nhất
                out.remove(co[ma])
            co[ma or f.name] = b; out.append(b)
    return sorted(out, key=lambda b: (not b["ma"], b["ma"][:1] == "T", int(b["ma"].lstrip("T") or 0)))


def kich_ban_dat(cid: str, src: str = "", bai: str = "") -> dict:
    """Anh bấm Quay theo kịch bản ở khay (bai = mã bài trong khay, hoặc src = đường dẫn .md), hoặc tắt (cả 2 rỗng)."""
    if not chat.get(cid):
        raise ValueError("Không có phiên này")
    KB.mkdir(parents=True, exist_ok=True)
    if bai:
        import chatkit
        b = next((x for x in chatkit._load(cid).get("bai") or [] if x.get("id") == bai), None)
        s0 = str((b or {}).get("src") or "")
        if not s0.startswith("file:"):
            raise ValueError("Bài này không phải tệp kịch bản")
        src = s0[5:]
    if src:
        f = Path(src)
        if f.suffix != ".md" or not f.is_file() or not f.resolve().is_relative_to(chat.ROOT.resolve()):
            raise ValueError("Kịch bản phải là tệp .md trong Growth Engine")
        if not re.search(r"^>\s?\S", f.read_text(), re.M):
            raise ValueError("Tệp này chưa có lời đọc (dòng bắt đầu bằng >), chưa quay theo được")
        (KB / f"{cid}.json").write_text(json.dumps({"src": str(f.resolve()), "t": int(time.time())}, ensure_ascii=False))
    else:
        (KB / f"{cid}.json").write_text(json.dumps({"tat": True, "t": int(time.time())}))
    return kich_ban(cid)

"""Trang Chat với Claude (/app/chat, 16/12/2026): danh sách phiên, tệp đính kèm, đổi tên / ghim / lưu trữ.
Phần chạy Claude dùng chung tools/chat.py. Phiên tạo từ trang này có main=True: chạy ở thư mục nhà (cwd=~) như phiên
Claude Code ngoài terminal, nên dùng chung bộ nhớ của anh và mở tiếp được bằng `claude --resume <sid>`.
Không có lệnh xoá: "Lưu trữ" chỉ giấu phiên khỏi danh sách."""
from __future__ import annotations

import subprocess
import tempfile
import threading
import json
import mimetypes
import re
import shutil
import time
import unicodedata
import uuid
from pathlib import Path

import chat

FILES = chat.DIR / "files"
MAX = 1024 ** 3
IMG = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
_cache: dict = {}


def _src(c: dict) -> str:
    """main = trang chat · panel = khung chat nhanh · auto = phiên sửa video máy tự mở (Duyệt bản dựng, Duyệt tất cả)"""
    if c.get("main"):
        return "main"
    return "auto" if (c.get("msgs") or [{}])[0].get("page") in ("vreview", "kho") else "panel"


def _all() -> list[dict]:
    out = []
    for f in chat.DIR.glob("*.json") if chat.DIR.is_dir() else []:
        try:
            m = f.stat().st_mtime_ns
            if _cache.get(f.name, (0,))[0] != m:
                _cache[f.name] = (m, json.loads(f.read_text()))
            c = _cache[f.name][1]
        except Exception:
            continue
        if isinstance(c, dict) and c.get("id") and (c.get("msgs") or c.get("main")):
            out.append(c)
    return out


def _plain(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s).lower()).replace("đ", "d")
    return "".join(ch for ch in s if not unicodedata.combining(ch))


def sessions(q: str = "", arch: bool = False) -> list[dict]:
    import chatkit
    import chatten
    k, out = _plain(q).strip(), []
    for c in _all():
        if bool(c.get("arch")) != arch:
            continue
        hit, tn = "", chatten.ten(c)
        if k and k not in _plain(tn + " " + (c.get("title") or "")):
            for m in c["msgs"]:
                t = str(m.get("text") or "")
                i = _plain(t).find(k)
                if i >= 0:
                    hit = " ".join(t[max(0, i - 30):i + 70].split())
                    break
            if not hit:
                continue
        out.append({"id": c["id"], "title": tn, **chatten.dong(c), "pid": c.get("pid") or "", "t": (c["msgs"] or [c])[-1].get("t") or 0,
                    "n": len(c["msgs"]), "busy": bool(c.get("busy")), "pin": bool(c.get("pin")), "src": _src(c),
                    "err": bool(c["msgs"]) and c["msgs"][-1].get("role") == "error", "hit": hit, "cho": chatkit.brief(c["id"])["cho"] if chatkit._file(c["id"]).exists() else 0})
    return sorted(out, key=lambda c: (not c["pin"], -c["t"]))


def detail(cid: str, frm: int = 0) -> dict:
    c = chat.get(cid)
    if not c:
        return {"error": "Không có phiên này"}
    ms = c.get("msgs") or []
    import chatcut
    import chatkit
    import chattake
    import chatten
    for m in ms[frm:]:
        for f in m.get("files") or []:
            if f.get("take"):   # lúc gửi có thể chưa đo xong độ dài
                f["dur"] = f.get("dur") or chattake.meta(f["take"]).get("dur") or 0
    return {"id": c["id"], "title": chatten.ten(c), "pid": c.get("pid") or "", "sid": c.get("sid"), "model": chat.chatai.full(c.get("model") or ""), "claude": any((m.get("ai") or "claude") == "claude" and m.get("role") == "assistant" for m in ms),
            "main": bool(c.get("main")), "src": _src(c), "pin": bool(c.get("pin")), "arch": bool(c.get("arch")), "cwd": str(chat.cwd_of(c)),
            "cut": chatcut.src_of(cid), "kit": chatkit.brief(cid), "busy": bool(c.get("busy")), "t0": (c.get("run") or {}).get("t0"), "queue": c.get("queue") or [],
            "live": chat.LIVE.get(cid) or {"blocks": [], "partial": ""}, "n": len(ms), "from": frm, "msgs": ms[frm:]}


def edit(cid: str, d: dict) -> dict:
    with chat._lock:
        c = chat.get(cid)
        if not c:
            return {"error": "Không có phiên này"}
        if "title" in d:
            c["title"] = " ".join(str(d["title"]).split())[:100] or c.get("title") or ""
        for k in ("pin", "arch"):
            if k in d:
                c[k] = bool(d[k])
        if d.get("xong"):   # anh bấm Xong ở nhóm Cần anh: rời nhóm cho tới khi phiên có tin mới
            c["xong"] = len(c.get("msgs") or [])
        if "model" in d and chat.chatai.valid(str(d["model"])):
            c["model"] = d["model"]
        if "unqueue" in d:
            c["queue"] = [x for x in c.get("queue") or [] if x.get("id") != d["unqueue"]]
        chat._save(c)
    return {"ok": True}


def upload(name: str, size: int, rfile) -> dict:
    """Nhận 1 tệp (body thô), ghi dần ra data/chat/files/<ngày>/. Trả về mã để gửi kèm tin nhắn."""
    if size <= 0:
        return {"error": "Tệp trống, hoặc đây là thư mục"}
    if size > MAX:
        return {"error": "Tệp quá 1 GB. Bạn dán đường dẫn của tệp vào ô chat, Claude đọc thẳng trên máy"}
    if shutil.disk_usage(chat.ROOT).free - size < 2 * 1024 ** 3:
        return {"error": "Ổ cứng gần đầy, bạn dán đường dẫn của tệp vào ô chat thay vì tải lên"}
    name = unicodedata.normalize("NFC", Path(name.replace("\\", "/")).name)
    safe = re.sub(r"[^\w.\- ()]", "_", name).strip(" .")[-120:] or "tep"
    rel = f"{time.strftime('%Y%m%d')}/{uuid.uuid4().hex[:8]}-{safe}"
    p = FILES / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    left = size
    try:
        with open(p, "wb") as fo:
            while left:
                b = rfile.read(min(left, 1 << 20))
                if not b:
                    raise OSError("đứt giữa chừng")
                fo.write(b)
                left -= len(b)
    except Exception as e:
        p.unlink(missing_ok=True)
        return {"error": f"Tải tệp lỗi: {str(e)[:120]}"}
    return info(rel)


def file_of(rel: str) -> Path | None:
    p = (FILES / str(rel)).resolve()
    return p if p.is_relative_to(FILES.resolve()) and p.is_file() else None


def info(rel: str) -> dict:
    p = file_of(rel)
    return {"id": rel, "name": p.name[9:], "size": p.stat().st_size, "img": p.suffix.lower() in IMG} if p else {"error": "Không thấy tệp"}


def mime(p: Path) -> str:
    return mimetypes.guess_type(p.name)[0] or "application/octet-stream"


def send(d: dict) -> dict:
    files = []
    for r in (d.get("files") or [])[:20]:
        p = file_of(str(r))
        if not p:
            return {"error": "Không thấy một tệp đính kèm, bạn gắn lại"}
        files.append({**info(str(r)), "path": str(p)})
    import chattake
    takes = [str(x) for x in (d.get("takes") or [])[:5]]
    try:
        files += [chattake.as_file(x) for x in takes]
    except ValueError as e:
        return {"error": str(e)}
    r = chat.send_main(str(d.get("text") or ""), str(d.get("id") or ""), str(d.get("pid") or ""), str(d.get("model") or ""), files)
    if r.get("id"):
        for x in dict.fromkeys(takes + [str(y) for y in (d.get("adopt") or [])[:50] if re.fullmatch(r"[0-9a-f-]{10,40}", str(y))]):   # quay lúc chưa có phiên: giờ thuộc phiên vừa tạo
            if chattake.meta(x).get("cid") == "":
                chattake._set(x, cid=r["id"])
    return r


# ───────── nói thay gõ (16/12/2026): Whisper chạy trên máy, không gửi giọng ra ngoài, không giữ file ghi âm
NGHE = threading.Lock()
TU = "Anh nói với Claude về Growth Engine: reel, caption, kịch bản, Remotion, ảnh bìa, hook, UI UX, sidebar."
BIA_RA = re.compile(r"(hãy )?(đăng ký|subscribe).{0,60}(kênh|video)|cảm ơn các bạn đã (theo dõi|xem)|ghiền mì gõ|la la school", re.I)   # câu Whisper hay tự bịa lúc im lặng


def voice(n: int, rf) -> dict:
    if not 0 < n <= 60 * 1024 * 1024:
        return {"error": "Đoạn ghi trống hoặc dài quá"}
    exe = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    if not Path(exe).exists():
        return {"error": "Máy chưa có bộ chép lời mlx_whisper"}
    raw = rf.read(n)
    try:
        with NGHE, tempfile.TemporaryDirectory() as td:
            f, wav = Path(td) / "a.bin", Path(td) / "a.wav"
            f.write_bytes(raw)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-ac", "1", "-ar", "16000", "-af", "loudnorm=I=-18:TP=-2", str(wav)], check=True, timeout=120)
            subprocess.run([exe, str(wav), "--model", "mlx-community/whisper-large-v3-turbo", "--language", "vi", "--output-format", "json", "--output-dir", td, "--output-name", "w",
                            "--condition-on-previous-text", "False", "--initial-prompt", TU], check=True, capture_output=True, timeout=600)
            S = json.loads((Path(td) / "w.json").read_text()).get("segments", [])
    except Exception as e:  # noqa: BLE001
        print("nói thay gõ:", e)
        return {"error": "Chưa chép được lời, bạn bấm thử lại"}
    t = " ".join(s["text"].strip() for s in S if s.get("text", "").strip() and s.get("no_speech_prob", 0) < .8 and not BIA_RA.search(s["text"]))
    return {"ok": True, "text": re.sub(r"\s+", " ", t).strip()}

"""Giọng nói của anh (28/11/2026). Trang /app/voice.

Anh thu giọng (hoặc tải file ghi âm) kể chuyện, câu từ, góc nhìn → máy chép lời bằng Whisper local (mlx_whisper, tiếng Việt)
→ Claude đọc lại để lấy chất liệu viết bài / kịch bản.

Dữ liệu: data/voice-notes/
- <id>.<đuôi>      file gốc (webm từ trình duyệt, hoặc m4a/mp3/wav anh tải lên)
- <id>.md          lời đã chép (anh sửa được trên trang)
- index.json       {"notes": [{id, t, title, kind, dur, file, status, err}]}
- tat-ca.md        gộp mọi ghi chú, mới nhất trước: file Claude đọc khi anh nói "đọc giọng nói của anh"
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import mic

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data" / "voice-notes"
IDX = D / "index.json"
EXTS = ("webm", "m4a", "mp3", "wav", "ogg", "mp4", "aac", "caf")
KINDS = {"chuyen": "Câu chuyện", "goc-nhin": "Góc nhìn", "cau-tu": "Câu từ hay", "y-tuong": "Ý tưởng", "viec": "Việc cần làm"}
MAX = 300 * 1024 * 1024
_LOCK = threading.Lock()
_ONE = threading.Semaphore(1)   # chép lời từng file một, không tranh máy


def _load() -> dict:
    return json.loads(IDX.read_text()) if IDX.exists() else {"notes": []}


def _save(d: dict) -> None:
    D.mkdir(parents=True, exist_ok=True)
    IDX.write_text(json.dumps(d, ensure_ascii=False, indent=1))
    _merge(d)


def _text(nid: str) -> str:
    f = D / f"{nid}.md"
    return f.read_text() if f.exists() else ""


def _merge(d: dict) -> None:
    out = ["# Ghi âm của chủ kênh", "", "Máy chép lời (Whisper). Mới nhất trước. Nguồn: /app/voice", ""]
    for n in sorted(d["notes"], key=lambda x: -x["t"]):
        tx = _text(n["id"]).strip()
        if not tx:
            continue
        out += [f"## {n.get('title') or 'Không tên'}", f"{time.strftime('%d/%m/%Y %H:%M', time.localtime(n['t']))} · "
                f"{KINDS.get(n.get('kind'), 'Khác')} · {int(n.get('dur') or 0) // 60}:{int(n.get('dur') or 0) % 60:02d} · id {n['id']}", "", tx, ""]
    (D / "tat-ca.md").write_text("\n".join(out))


def _dur(f: Path) -> float:
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)],
                           capture_output=True, text=True, timeout=30)
        return float(r.stdout.strip() or 0)
    except Exception:  # noqa: BLE001
        return 0.0


def listing() -> dict:
    d = _load()
    for n in d["notes"]:
        n["text"] = _text(n["id"])
    d["notes"].sort(key=lambda x: -x["t"])
    d["kinds"] = KINDS
    d["merged"] = str(D / "tat-ca.md")
    return d


def upload(raw: bytes, ext: str, title: str, kind: str) -> dict:
    ext = re.sub(r"[^a-z0-9]", "", (ext or "webm").lower())
    if ext not in EXTS:
        return {"error": f"Không nhận đuôi .{ext}"}
    if not raw or len(raw) > MAX:
        return {"error": "File rỗng hoặc quá 300 MB"}
    D.mkdir(parents=True, exist_ok=True)
    nid = time.strftime("%y%m%d-%H%M%S") + "-" + hex(int(time.time() * 1000) % 4096)[2:]
    f = D / f"{nid}.{ext}"
    f.write_bytes(raw)
    n = {"id": nid, "t": int(time.time()), "title": str(title or "").strip()[:160], "kind": kind if kind in KINDS else "chuyen",
         "dur": round(_dur(f), 1), "file": f.name, "status": "cho"}
    with _LOCK:
        d = _load(); d["notes"].append(n); _save(d)
    threading.Thread(target=transcribe, args=(nid,), daemon=True).start()
    return {"ok": True, "note": n}


def _set(nid: str, **kw) -> None:
    with _LOCK:
        d = _load()
        for n in d["notes"]:
            if n["id"] == nid:
                n.update(kw)
        _save(d)


def transcribe(nid: str) -> None:
    n = next((x for x in _load()["notes"] if x["id"] == nid), None)
    if not n:
        return
    exe = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    if not Path(exe).exists():
        return _set(nid, status="loi", err="Chưa có mlx_whisper trên máy")
    with _ONE:
        _set(nid, status="dang")
        try:
            with tempfile.TemporaryDirectory() as td:
                wav = Path(td) / "a.wav"
                try:   # bộ thu DJI gửi giọng 1 kênh → chia đều 2 tai ngay trong file phát lại (24/12)
                    mic.sua(D / n["file"])
                except Exception as e:  # noqa: BLE001
                    print(f"mic: {n['file']}: {e}")
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(D / n["file"]), "-ac", "1", "-ar", "16000", str(wav)],
                               check=True, timeout=600)
                subprocess.run([exe, str(wav), "--model", "mlx-community/whisper-large-v3-turbo", "--language", "vi",
                                "--output-format", "json", "--output-dir", td, "--output-name", "w",
                                "--condition-on-previous-text", "False"], check=True, capture_output=True, timeout=3600)
                segs = json.loads((Path(td) / "w.json").read_text()).get("segments", [])
            # mỗi lần anh ngừng > 1,2 giây thì xuống dòng: dễ đọc, dễ sửa
            paras, cur, last = [], [], None
            for s in segs:
                t = s.get("text", "").strip()
                if not t:
                    continue
                if last is not None and s["start"] - last > 1.2 and cur:
                    paras.append(" ".join(cur)); cur = []
                cur.append(t); last = s["end"]
            if cur:
                paras.append(" ".join(cur))
            if not _text(nid).strip():   # anh đã tự gõ thì không ghi đè
                (D / f"{nid}.md").write_text("\n\n".join(paras))
            _set(nid, status="xong", err="")
        except Exception as e:  # noqa: BLE001
            _set(nid, status="loi", err=str(e)[:300])


def update(body: dict) -> dict:
    nid = str(body.get("id") or "")
    if not re.fullmatch(r"[0-9a-f-]{8,40}", nid):
        return {"error": "Sai id"}
    with _LOCK:
        d = _load()
        n = next((x for x in d["notes"] if x["id"] == nid), None)
        if not n:
            return {"error": "Không thấy ghi âm"}
        if body.get("delete"):   # chuyển vào data/voice-notes/.xoa, không xoá hẳn
            bin_ = D / ".xoa"; bin_.mkdir(exist_ok=True)
            for f in (D / n["file"], D / f"{nid}.md"):
                if f.exists():
                    f.rename(bin_ / f.name)
            d["notes"] = [x for x in d["notes"] if x is not n]
            _save(d)
            return {"ok": True}
        if "title" in body:
            n["title"] = str(body["title"] or "").strip()[:160]
        if body.get("kind") in KINDS:
            n["kind"] = body["kind"]
        if "text" in body:
            (D / f"{nid}.md").write_text(str(body["text"] or ""))
        redo = bool(body.get("redo"))
        if redo:
            (D / f"{nid}.md").unlink(missing_ok=True)
            n["status"] = "cho"
        _save(d)
    if redo:
        threading.Thread(target=transcribe, args=(nid,), daemon=True).start()
    return {"ok": True}


def audio_path(name: str) -> Path | None:
    if not re.fullmatch(r"[0-9a-f-]{8,40}\.(" + "|".join(EXTS) + ")", name):
        return None
    f = D / name
    return f if f.exists() else None


def resume() -> None:
    """Máy chủ khởi động lại giữa chừng: chép tiếp các file đang chờ / đang dở."""
    for n in _load()["notes"]:
        if n.get("status") in ("cho", "dang"):
            threading.Thread(target=transcribe, args=(n["id"],), daemon=True).start()

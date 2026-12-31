"""Thu tiếng (lồng giọng) ngay trong phiên chat (19/12/2026). Trang /app/chat, tab "Thu tiếng".
Lời đọc do Claude viết sẵn (anh sửa được) → anh thu nhiều bản → chọn ☆ 1 bản → Claude cắt và lồng vào video.

data/chat/vo/<mã phiên>/: loi-doc.txt (mỗi dòng: [hình trên màn] câu đọc) · <mã>.wav (48 kHz, 1 kênh, chưa xử lý gì) · <mã>.json {id, t, dur, status, text, words, peaks, db, star, err}
Bản anh xoá chuyển vào .xoa/, không mất hẳn.
"""
from __future__ import annotations

import array
import json
import math
import re
import subprocess
import threading
import time
import uuid
from pathlib import Path

import chat
import mic

D = chat.DIR / "vo"
MAX = 200 * 1024 * 1024
_lock = threading.RLock()


def _d(cid: str) -> Path:
    if not re.fullmatch(r"[0-9a-f]{6,40}", cid or "") or not chat.get(cid):
        raise ValueError("Không có phiên này")
    return D / cid


def _f(cid: str, i: str) -> Path:
    if not re.fullmatch(r"\d{6}-\d{6}-[0-9a-f]{4}", i or ""):
        raise ValueError("Mã bản thu không hợp lệ")
    return _d(cid) / f"{i}.json"


def _meta(f: Path) -> dict:
    try:
        return json.loads(f.read_text())
    except (OSError, json.JSONDecodeError):
        return {}


def _set(f: Path, **kw) -> dict:
    with _lock:
        if not f.parent.is_dir() or ("id" not in kw and not f.is_file()):   # anh vừa xoá bản này
            return {}
        m = {**_meta(f), **kw}
        t = f.with_suffix(".tmp"); t.write_text(json.dumps(m, ensure_ascii=False, indent=1)); t.replace(f)
        return m


def _all(cid: str) -> list[dict]:
    d = _d(cid)
    return sorted((m for f in d.glob("*.json") if (m := _meta(f)).get("id")), key=lambda m: -m["t"]) if d.is_dir() else []


def listing(cid: str) -> dict:
    l = _all(cid)
    for m in l:
        m.pop("words", None); m["url"] = f"/chat/vo/{cid}/{m['id']}.wav"
    s = _d(cid) / "loi-doc.txt"
    return {"list": l, "script": s.read_text() if s.is_file() else ""}


def script(cid: str, text: str) -> dict:
    d = _d(cid); d.mkdir(parents=True, exist_ok=True)
    (d / "loi-doc.txt").write_text(str(text)[:20000])
    return {"ok": True}


def add(cid: str, n: int, rf) -> dict:
    if not 0 < n <= MAX:
        raise ValueError("Bản thu rỗng hoặc quá 200 MB")
    d = _d(cid); d.mkdir(parents=True, exist_ok=True)
    i = time.strftime("%y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:4]
    raw, wav = d / f"{i}.raw", d / f"{i}.wav"
    try:
        raw.write_bytes(rf.read(n))
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-vn", *mic.af(raw, 1), "-ac", "1", "-ar", "48000", str(wav)], capture_output=True, text=True, timeout=300)
        if r.returncode or not wav.is_file() or wav.stat().st_size < 10000:
            wav.unlink(missing_ok=True)
            raise ValueError("Không đọc được bản thu")
    finally:
        raw.unlink(missing_ok=True)
    pcm = array.array("h", subprocess.run(["ffmpeg", "-v", "error", "-i", str(wav), "-ar", "8000", "-f", "s16le", "-"], capture_output=True, timeout=300).stdout)
    k = max(1, len(pcm) // 160)
    pk = [round(max(map(abs, pcm[a:a + k])) / 32768, 3) for a in range(0, len(pcm) - k + 1, k)][:160]
    db = round(20 * math.log10(max(1e-5, max(pk or [0]))), 1)
    m = _set(_f(cid, i), id=i, t=int(time.time()), dur=round(len(pcm) / 8000, 1), status="dang", peaks=pk, db=db)
    threading.Thread(target=_hear, args=(cid, i), daemon=True).start()
    return m


def _hear(cid: str, i: str) -> None:
    import practice as PR
    import whisper_words as WW
    f = _f(cid, i); W, err = [], ""
    try:
        if max(_meta(f).get("peaks") or [0]) < 0.02:   # im lặng thì Whisper bịa lời
            raise RuntimeError("không có tiếng, bạn kiểm lại micro")
        with PR._ONE:
            W = WW.words(f.with_suffix(".wav"), "vi", verbatim=True)["words"]
    except Exception as e:  # noqa: BLE001
        err = f"Không chép được lời: {str(e)[:160]}"
    _set(f, status="xong", err=err, words=W, text=" ".join(s for _, s in PR._sents(W)) if W else "")


def star(cid: str, i: str, on: bool) -> dict:
    """Chọn 1 bản để lồng: chọn bản này thì bỏ bản kia."""
    with _lock:
        if not _meta(_f(cid, i)):
            raise ValueError("Không có bản thu này")
        for m in _all(cid):
            if bool(m.get("star")) != (on and m["id"] == i):
                _set(_f(cid, m["id"]), star=on and m["id"] == i)
    return {"ok": True}


def delete(cid: str, i: str) -> dict:
    f = _f(cid, i)
    with _lock:
        if not _meta(f):
            raise ValueError("Không có bản thu này")
        b = f.parent / ".xoa"; b.mkdir(exist_ok=True)
        for x in (f, f.with_suffix(".wav")):
            if x.is_file():
                x.rename(b / x.name)
    return {"ok": True}


# ---- Tab Nghe thử (20/12/2026): mỗi câu đọc bằng mọi giọng đang cân nhắc, anh nghe cạnh nhau rồi chọn 1 giọng.
# thu/thu.json {v: [{id (mã trong voices/), t (tên hiện)}], c: [{id, nhan, t (câu hiện), doc (chữ đưa máy đọc)}], pick, err} · tiếng ở thu/<câu>-<giọng>.wav, chưa có file = chưa đọc xong
VOICES = Path(__file__).resolve().parent.parent / "voices"
_tw: set[str] = set()   # phiên đang có thợ đọc


def _tf(cid: str) -> Path:
    return _d(cid) / "thu" / "thu.json"


def _thu(cid: str) -> dict:
    m = _meta(_tf(cid))
    return m if m.get("v") else {"v": [{"id": f.parent.name, "t": f.parent.name} for f in sorted(VOICES.glob("*/ref.wav"))[:6]], "c": [], "pick": ""}


def _tsave(cid: str, m: dict) -> None:
    f = _tf(cid); f.parent.mkdir(parents=True, exist_ok=True)
    t = f.with_suffix(".tmp"); t.write_text(json.dumps(m, ensure_ascii=False, indent=1)); t.replace(f)


def _miss(cid: str, m: dict) -> dict[str, list[dict]]:
    d = _tf(cid).parent
    return {v["id"]: l for v in m["v"] if (l := [{"text": c.get("doc") or c["t"], "out": str(d / f"{c['id']}-{v['id']}.wav")} for c in m["c"] if not (d / f"{c['id']}-{v['id']}.wav").is_file()])}


def thu(cid: str) -> dict:
    m, d = _thu(cid), _tf(cid).parent
    def url(c, v):
        f = d / f"{c}-{v}.wav"
        return f"/chat/vo/{cid}/thu/{f.name}?{int(f.stat().st_mtime)}" if f.is_file() else ""
    return {"v": m["v"], "pick": m.get("pick") or "", "err": m.get("err") or "",
            "c": [{"id": c["id"], "nhan": c.get("nhan") or "", "t": c["t"], "a": {v["id"]: url(c["id"], v["id"]) for v in m["v"]}} for c in m["c"]]}


def thu_set(cid: str, dd: dict) -> dict:
    """text = thêm câu · pick = chọn giọng · lai = đọc lại phần lỗi."""
    with _lock:
        m = _thu(cid)
        if "text" in dd:
            t = re.sub(r"\s+", " ", str(dd["text"])).strip()
            if not 3 <= len(t) <= 300:
                raise ValueError("Câu đọc thử dài từ 3 đến 300 chữ cái")
            if not m["v"]:
                raise ValueError("Chưa có mẫu giọng nào")
            m["c"].insert(0, {"id": "a" + uuid.uuid4().hex[:8], "nhan": "Câu của anh", "t": t})
        if "pick" in dd:
            if dd["pick"] and dd["pick"] not in [v["id"] for v in m["v"]]:
                raise ValueError("Không có giọng này")
            m["pick"] = dd["pick"]
        else:
            m["err"] = ""
        _tsave(cid, m)
    if "pick" not in dd:
        _tgo(cid)
    return thu(cid)


def _tgo(cid: str) -> None:
    with _lock:
        if cid in _tw:
            return
        _tw.add(cid)
    threading.Thread(target=_tread, args=(cid,), daemon=True).start()


def _tread(cid: str) -> None:
    root, err = VOICES.parent, ""
    try:
        while True:
            while subprocess.run(["pgrep", "-f", r"^[^ ]*[Pp]ython[^ ]* [^ ]*tools/vi_tts\.py"], capture_output=True).returncode == 0:   # máy 16 GB: 1 máy đọc một lúc
                time.sleep(1)
            with _lock:
                w = _miss(cid, _thu(cid))
                if not w:
                    _tw.discard(cid)
                    return
            v, jobs = next(iter(w.items()))
            jf = root / "data" / "tmp" / f"thu-{cid}.json"; jf.parent.mkdir(parents=True, exist_ok=True); jf.write_text(json.dumps(jobs, ensure_ascii=False))
            r = subprocess.run([str(root / ".venv-vi/bin/python"), "tools/vi_tts.py", str(jf), "--voice", v, "--lang", "vi"], cwd=root, capture_output=True, text=True, timeout=1800)
            if not all(Path(j["out"]).is_file() for j in jobs):
                raise RuntimeError(((r.stdout + r.stderr).strip().splitlines() or ["máy đọc dừng giữa chừng"])[-1][:160])
    except Exception as e:  # noqa: BLE001
        err = f"Đọc thử bị lỗi: {e}"
    with _lock:
        _tw.discard(cid)
        try:
            _tsave(cid, {**_thu(cid), "err": err})
        except ValueError:   # phiên đã bị xoá
            pass


def note(cid: str) -> str:
    """Gửi kèm mỗi lượt để Claude biết anh đã thu gì, chọn bản nào."""
    try:
        l, d = _all(cid), _d(cid)
    except ValueError:
        return ""
    s = f"\n- Tab Thu tiếng của phiên: lời đọc anh nhìn khi thu nằm ở {d}/loi-doc.txt (mỗi dòng: [hình trên màn] câu đọc). Viết lời cho anh lồng giọng thì ghi vào đó, chép bản cũ sang data/tmp trước khi ghi đè."
    m = _meta(_tf(cid))
    if m.get("c"):
        p = next((f"{v['t']} = voices/{v['id']}" for v in m["v"] if v["id"] == m.get("pick")), "")
        s += f"\n- Tab Nghe thử của phiên (anh so các giọng đọc): {_tf(cid)}. " + (f"Giọng anh CHỌN: {p}." if p else "Anh chưa chọn giọng nào.")
    return s + ("\n- Bản tiếng anh đã thu (★ = anh CHỌN; .json cùng tên có lời + giờ từng chữ):\n" + "\n".join(
        f"  {'★' if m.get('star') else '·'} {time.strftime('%H:%M:%S %d/%m', time.localtime(m['t']))}, {m.get('dur') or 0:.0f} giây: {d}/{m['id']}.wav" for m in l[:30]) if l else "")


def resume() -> None:
    """Máy chủ tắt giữa lúc chép lời: chép tiếp."""
    for f in D.glob("*/*.json"):
        if _meta(f).get("status") == "dang":
            threading.Thread(target=_hear, args=(f.parent.name, f.stem), daemon=True).start()
    for f in D.glob("*/thu/thu.json"):
        cid = f.parent.parent.name
        try:
            if not _meta(f).get("err") and _miss(cid, _thu(cid)):
                _tgo(cid)
        except ValueError:   # phiên không còn
            pass

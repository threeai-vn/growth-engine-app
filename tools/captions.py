"""Phụ đề khớp giọng + biên độ giọng + độ co bố cục cho film vẽ bằng code. Ghi data/clone/<key>/cap.js. Không gọi LLM.

    .venv/bin/python tools/captions.py <key> [<key>…]      # sinh lại cap.js bằng tay, in kết quả

Dự án bật ở project.json → render.captions = true (bộ vẽ của dự án phải biết đọc RR_CAP, vd bộ vẽ riêng của dự án).
studio._render_one gọi build() sau khi giọng đã đọc xong và trước khi chụp khung hình.

cap.js:  const RR_CAP = { s, amp, cap }
- cap: cụm phụ đề [{a, b, w: [[chữ, bắt đầu, kết thúc], …]}]. Chữ lấy từ bản viết (voice.json / voice_report.json),
  mốc giờ từng tiếng lấy từ Whisper (mlx_whisper --word-timestamps) nghe lại voice.wav. Số tiếng lệch thì chia đều theo độ dài chữ.
- amp: biên độ giọng 30 khung/giây (0..1), để nhân vật nhép miệng.
- s:   độ co bố cục. Bộ vẽ đặt nội dung thẳng vào vùng app không che (không thu 88% lúc render). Film vẽ quá rộng / quá thấp
       thì đo trên khung hình thật rồi hạ s cho nội dung nằm trên dòng phụ đề và ngoài cột nút.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
FPS = 30
S0, TX, TY = 0.94, 11, 160          # khớp SAFE_* trong bộ vẽ (bộ vẽ riêng của dự án)
BOTTOM = 1540                       # nội dung không xuống dưới vạch này (dòng phụ đề bắt đầu từ ~1566)
COL = (891, 1050, 1080, 1650)       # cột nút phải của app
COL_MAX = 0.02                      # phần cột nút được phép có nét vẽ (đường kẻ mảnh thì cho qua, chữ / mặt thì không)
S_MIN = 0.80
MAX_WORDS, MAX_CHARS = 6, 28
# tiếng hay đứng đầu một cụm: ưu tiên ngắt dòng ngay trước chúng
HEADS = set("và hay hoặc nhưng mà thì là để khi nếu vì nên rồi cũng vẫn đã sẽ đang được phải cần muốn không chưa chỉ cho của với như từ đến trong ngoài trên dưới theo bằng ở tại về một các những mỗi mọi".split())


def _sh(cmd: list[str], **kw) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, **kw)


def amp(wav: Path, dur: float) -> list[float]:
    r = _sh(["ffmpeg", "-v", "error", "-i", str(wav), "-ac", "1", "-ar", "24000", "-f", "s16le", "-"])
    x = np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32) / 32768
    hop, n = 24000 // FPS, int(round(dur * FPS))
    rms = np.array([float(np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2))) if (i + 1) * hop <= len(x) else 0.0 for i in range(n)])
    loud = rms[rms > 0.005]
    if not len(loud):
        return [0.0] * n
    a = np.clip(rms / float(np.percentile(loud, 90)), 0, 1)
    a[a < 0.12] = 0
    out, p = [], 0.0
    for v in a:                      # mở nhanh, khép trong ~80ms để miệng không giật
        p = float(v) if v > p else p * 0.55
        out.append(round(p, 2))
    return out


def words(wav: Path, lang: str = "vi") -> list[dict]:
    """Mốc giờ từng tiếng do Whisper nghe được: [{word, start, end}]."""
    exe = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    if not Path(exe).exists():
        return []
    with tempfile.TemporaryDirectory() as td:
        _sh([exe, str(wav), "--model", "mlx-community/whisper-large-v3-turbo", "--language", lang, "--word-timestamps", "True",
             "--output-format", "json", "--output-dir", td, "--output-name", "w", "--condition-on-previous-text", "False"], timeout=900)
        f = Path(td) / "w.json"
        if not f.exists():
            return []
        segs = json.loads(f.read_text()).get("segments", [])
    return [{"word": w["word"].strip(), "start": float(w["start"]), "end": float(w["end"])} for s in segs for w in s.get("words", []) if w["word"].strip()]


def _chunks(ws: list[list]) -> list[list[list]]:
    """Chia 1 câu thành các cụm ≤ 5 tiếng: ưu tiên ngắt sau dấu câu và trước hư từ, các cụm dài gần bằng nhau."""
    n = len(ws)
    if n <= MAX_WORDS and len(" ".join(w[0] for w in ws)) <= MAX_CHARS:
        return [ws]
    best: list[tuple[float, int]] = [(0.0, -1)] + [(1e9, -1)] * n   # best[i] = (giá, điểm ngắt trước) cho i tiếng đầu
    for i in range(1, n + 1):
        for j in range(max(0, i - MAX_WORDS), i):
            seg = ws[j:i]
            if len(" ".join(w[0] for w in seg)) > MAX_CHARS or any(w[0][-1] in ".?!…" for w in seg[:-1]):   # một cụm không vắt qua hai câu
                continue
            L = len(seg)
            cost = best[j][0] + (L - 4) ** 2 * (2.0 if L < 3 else 1.0)
            if i < n:                 # giá của điểm ngắt sau tiếng thứ i
                last, nxt = ws[i - 1][0], re.sub(r"\W", "", ws[i][0].lower())
                cost += 0 if last[-1] in ",.;:?!…" else (1.5 if nxt in HEADS else 6.0)
            if cost < best[i][0]:
                best[i] = (cost, j)
    out, i = [], n
    while i > 0:
        j = best[i][1]
        if j < 0:                     # không chia được (chữ quá dài): cắt cứng
            return [ws[k:k + MAX_WORDS] for k in range(0, n, MAX_WORDS)]
        out.append(ws[j:i]); i = j
    return out[::-1]


def cues(sents: list[dict], heard: list[dict]) -> list[dict]:
    """sents: [{text, at, len}] (bản viết + chỗ đặt trong voice.wav) · heard: tiếng Whisper nghe được."""
    chunks: list[list[list]] = []
    for k, s in enumerate(sents):
        txt = s["text"].split()
        if not txt:
            continue
        a0, a1 = float(s["at"]), float(s["at"]) + float(s["len"])
        nxt = float(sents[k + 1]["at"]) if k + 1 < len(sents) else 1e9
        hw = [w for w in heard if a0 - 0.25 <= (w["start"] + w["end"]) / 2 < min(a1 + 0.25, nxt)]
        if len(hw) == len(txt):       # khớp 1–1: lấy mốc giờ thật của từng tiếng
            ws = [[t, round(max(q["start"], q["end"] - 0.4, a0 - 0.05), 2), round(q["end"], 2)] for t, q in zip(txt, hw)]
        else:                         # lệch số tiếng (số, chữ viết tắt…): chia khoảng nghe được theo độ dài chữ
            b0, b1 = (max(a0, hw[0]["end"] - 0.4), hw[-1]["end"]) if hw else (a0, a1)
            tot, acc, ws = sum(len(t) + 1 for t in txt), 0, []
            for t in txt:
                st = b0 + (b1 - b0) * acc / tot; acc += len(t) + 1
                ws.append([t, round(st, 2), round(b0 + (b1 - b0) * acc / tot, 2)])
        chunks += _chunks(ws)
    out = []
    for i, c in enumerate(chunks):
        nxt = chunks[i + 1][0][1] - 0.12 if i + 1 < len(chunks) else 1e9
        out.append({"a": round(max(c[0][1] - 0.12, 0), 2), "b": round(min(c[-1][2] + 0.6, nxt), 2), "w": c})
    return out


def _write(d: Path, s: float, a: list[float], c: list[dict]) -> None:
    (d / "cap.js").write_text("// máy sinh lúc render (tools/captions.py), đừng sửa tay: s = độ co bố cục · amp = biên độ giọng 30 khung/giây · cap = cụm phụ đề [chữ, bắt đầu, kết thúc]\n"
                              f"const RR_CAP = {{ s: {s}, amp: {json.dumps(a)}, cap: {json.dumps(c, ensure_ascii=False)} }};\n")


def fit(d: Path, dur: float) -> tuple[float, dict]:
    """Đo bố cục trên khung hình thật (chế độ #fit của bộ vẽ: nền trơn, S = 0,94), trả về độ co s cần dùng."""
    import studio
    td = Path(tempfile.mkdtemp())
    try:
        times = [f"{t:.2f}" for t in np.arange(0.4, dur, 0.5)]
        r = subprocess.run(["node", str(TOOLS / "shots.cjs"), str(d / "film.html"), str(td), "t", *times],
                           capture_output=True, text=True, env={**os.environ, "RR_HASH": "fit"})
        masks = []
        for f in sorted(td.glob("t*.jpg")):
            raw = _sh(["ffmpeg", "-v", "error", "-i", str(f), "-vf", "scale=540:960", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout
            if len(raw) != 540 * 960 * 3:
                continue
            im = np.frombuffer(raw, dtype=np.uint8).reshape(960, 540, 3).astype(np.int16)
            bgc = np.median(im[:, :3].reshape(-1, 3), axis=0)      # mép trái ngoài cùng luôn là nền
            masks.append((np.abs(im - bgc).max(axis=2) > 28))
    finally:
        shutil.rmtree(td, ignore_errors=True)
    if not masks:
        return S0, {"err": (r.stdout or r.stderr)[-200:]}
    keep = np.sum(masks, axis=0) >= 3                                # nét chỉ lướt qua (bay vào từ ngoài khung, < 1,5 giây) thì không tính
    masks = [m & keep for m in masks]
    ys, xs = np.mgrid[0:960, 0:540]
    X0, Y0 = xs * 2.0, ys * 2.0                                     # toạ độ MP4 khi S = S0
    zone = (COL[2] - COL[0]) * (COL[3] - COL[1])
    info = {}
    for s in [round(S0 - 0.01 * i, 2) for i in range(int(round((S0 - S_MIN) / 0.01)) + 1)]:
        k = s / S0
        X1, Y1 = (X0 - TX) * k + TX, (Y0 - TY) * k + TY
        bottom, col = 0.0, 0.0
        incol = (X1 > COL[0]) & (Y1 > COL[1]) & (Y1 < COL[3])
        for m in masks:
            rows = np.where(m.sum(axis=1) >= 3)[0]
            if len(rows):
                bottom = max(bottom, (rows[-1] * 2.0 - TY) * k + TY)
            col = max(col, float((m & incol).sum()) * 4 * k * k / zone)
        info = {"s": s, "bottom": round(bottom), "col": round(col, 3)}
        if bottom <= BOTTOM and col <= COL_MAX:
            return s, info
    return S_MIN, {**info, "tight": True}


def build(key: str, measure: bool = True) -> dict:
    import studio
    d = studio.cdir(key)
    film = d / "film.html"
    m = re.search(r"const\s+DUR\s*=\s*([\d.]+)", film.read_text()) if film.exists() else None
    dur = float(m.group(1)) if m else 0.0
    a, c = [], []
    vw, vr = d / "voice.wav", d / "voice_report.json"
    if vw.exists() and vr.exists() and dur and studio.music_pref(key) == "voice":
        rp = json.loads(vr.read_text())
        sents = [s for s in (rp.get("segments") or []) if s.get("text")]
        lang = "vi" if "vi" in ((studio.voice_cfg(studio.pid_of(key)).get("script")) or "vi") else "en"
        a = amp(vw, dur)
        c = cues(sents, words(vw, lang))
    _write(d, S0, a, c)               # ghi trước để chế độ đo không báo thiếu file
    s, info = (fit(d, dur) if (measure and film.exists() and dur) else (S0, {}))
    _write(d, s, a, c)
    out = {"s": s, "cues": len(c), "fit": info}
    (d / "cap.json").write_text(json.dumps(out, ensure_ascii=False))
    return out


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(TOOLS))
    for k in sys.argv[1:]:
        print(k, build(k))

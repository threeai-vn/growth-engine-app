"""Giọng đọc: đọc voice.json (lời đã soát) bằng 1 trong 2 máy đọc — qwen (Qwen3-TTS local, miễn phí, KHÔNG đọc tiếng Việt)
hoặc elevenlabs (cloud, tốn credit, đọc được tiếng Việt; khoá API lấy từ biến môi trường ELEVENLABS_API_KEY), xếp từng câu vào đúng mốc thời gian của reel gốc,
rồi cho Whisper nghe lại để chấm. Chạy bằng .venv-tts (KHÔNG phải .venv của server):

    .venv-tts/bin/python tools/voice_tts.py <thư mục clone> [--speaker serena] [--lang auto] [--dur 89] [--only 3,7]

Vào:  <dir>/voice.json   {"voice": [{"start","end","text"}]}
Ra:   <dir>/voice/NNN.wav (từng câu, giữ lại để lần sau chỉ tạo lại câu đổi lời)
      <dir>/voice.wav     (cả bài, 48 kHz mono)
      <dir>/voice_report.json (vị trí từng câu, tốc độ, điểm Whisper, chỗ cần nghe lại)
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import re
import subprocess
import sys
import time
import unicodedata
import wave
from pathlib import Path

import numpy as np

import nhe

MODEL = "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit"
WHISPER = Path.home() / ".local/bin/mlx_whisper"
SR = 48000
MAX_SPEED = 1.22   # nhanh hơn nữa thì nghe gấp
LO = 16            # 21/12/2026: đọc chừng này câu tiếng Trung trong 1 lượt GPU (đo M4 16 GB: câu thường 0,96 → 0,50 s, câu chậm 1,68 → 0,93 s, RAM đỉnh không tăng, Whisper nghe đúng ngang đọc từng câu)
LO_NHE = 5         # lô khi anh đang dùng máy (nhe.py)
GAP = 0.12         # khoảng lặng tối thiểu giữa 2 câu
HAN = re.compile(r"[一-鿿]")
# đoạn 1–2 chữ Hán đọc riêng (dạy từ, dạy thanh điệu): không dặn thì máy hay đọc sai thanh (đo 17/11/2026: 你/我/马 đọc thành thanh 1, 2)
CITE = "用标准普通话朗读，一个字一个字读，声调清晰饱满，语速慢。"
# lời dặn theo thanh cho âm tiết đơn (đo 17/11/2026, 6 lần đọc mỗi chữ): thanh 1 dặn chung chỉ đúng 0–2/6, dặn "cao và ngang" đúng 4–5/6
TONE_INS = {1: ["用标准普通话读这个字，读第一声，音调又高又平，从头到尾保持不变，拖长一点。"],
            4: [CITE, CITE + "读第四声，从最高降到最低，干脆有力。"]}
TONE_V = "t4"      # đổi cách đọc/chấm thanh → tăng số này để các đoạn tiếng Trung được đọc lại
# 26/11/2026 (anh nghe bài video dài: "đọc chậm giọng bị rè, kéo âm"): câu đọc chậm = Qwen ĐỌC CHẬM THẬT theo lời dặn này,
# không lấy bản thường kéo giãn 1,33–2× bằng rubberband nữa. Đo: 咖啡很好喝，但是很贵。 thường 2,45 s → dặn chậm 5,9 s, Whisper nghe đúng cả câu.
SLOW_INS = "用很慢、很清楚的语速朗读，像老师教初学者，每个字都读清楚。"
SLOW_V = "n3"      # đổi cách đọc chậm → tăng số này để các đoạn chậm được đọc lại
MIN_SYL = 0.8      # đoạn 1 âm tiết đọc chậm: tối thiểu chừng này giây mới nghe ra đường lên xuống của thanh


def zh_opts(text: str, lang: str, instruct: str) -> tuple[str, str, int]:
    """→ (ngôn ngữ, lời dặn, số chữ Hán nếu đoạn THUẦN tiếng Trung, không thì 0). Đoạn thuần tiếng Trung ép đọc tiếng Trung thay vì để máy tự đoán."""
    n = len(HAN.findall(text))
    if not n or re.search(r"[A-Za-zÀ-ỹ]", text):
        return lang, instruct, 0
    return ("chinese" if lang == "auto" else lang), (instruct or (CITE if n <= 2 else "")), n


class Hear:
    """Whisper nghe lại TỪNG đoạn ngắn ngay lúc tạo (nạp model 1 lần, chạy bằng python của công cụ mlx_whisper).
    Dùng cho đoạn 1–2 chữ Hán: bản đọc nào Whisper không nghe ra đúng âm thì đọc lại."""

    def __init__(self, lang: str = "zh") -> None:
        self.p = None
        self.dead = False
        self.lang = lang

    def ask(self, wav: Path, dung=None) -> str | None:
        """dung(chữ nghe ra) → đúng chưa: nghe khung ngắn cho nhẹ trước, chưa đúng mới nghe kỹ khung 30 giây. Không có dung thì nghe kỹ luôn."""
        t0 = time.time()
        h = self._hoi(wav, 10) if dung else None
        if h is None or not dung(h):
            h = self._hoi(wav, 30)
        nhe.nhuong(time.time() - t0)
        return h

    def _hoi(self, wav: Path, giay: int) -> str | None:
        if self.dead:
            return None
        try:
            if self.p is None:
                py = WHISPER.read_text(errors="ignore").splitlines()[0].lstrip("#!").strip()
                self.p = subprocess.Popen([py, str(Path(__file__).with_name("nghe_nhe.py"))], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            self.p.stdin.write(f"{giay}\t{self.lang}\t{wav}\n"); self.p.stdin.flush()
            while True:
                ln = self.p.stdout.readline()
                if not ln:
                    raise RuntimeError("whisper thoát")
                if ln.startswith("HEARD "):
                    return json.loads(ln[6:])
        except Exception:  # noqa: BLE001
            self.dead = True
            return None

    def close(self) -> None:
        if self.p:
            try:
                self.p.stdin.close(); self.p.wait(timeout=10)
            except Exception:  # noqa: BLE001
                self.p.kill()


def stretch(src: Path, dst: Path, factor: float) -> None:
    """Kéo dài tiếng (factor > 1 = chậm hơn) mà giữ nguyên cao độ: rubberband nếu có, không thì atempo của ffmpeg."""
    import shutil
    # atempo kéo chậm 1,3–2× nghe vang như echo → ưu tiên rubberband, kể cả khi Homebrew cài mà chưa link vào bin
    cands = [shutil.which("rubberband"), shutil.which("rubberband-r3"), "/opt/homebrew/bin/rubberband", "/usr/local/bin/rubberband",
             *sorted(map(str, Path("/opt/homebrew/Cellar/rubberband").glob("*/bin/rubberband")), reverse=True),
             *sorted(map(str, Path("/usr/local/Cellar/rubberband").glob("*/bin/rubberband")), reverse=True)]
    for rb in dict.fromkeys(c for c in cands if c and Path(c).exists()):
        for opt in (["-3"], ["--fine"], []):
            dst.unlink(missing_ok=True)
            r = subprocess.run([rb, "-q", *opt, "-t", f"{factor:.4f}", str(src), str(dst)], capture_output=True)
            if not r.returncode and dst.exists() and dst.stat().st_size > 44:
                return
    print(f"CẢNH BÁO: không có rubberband, kéo chậm bằng atempo (dễ nghe vang): {src.name}", flush=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-af", f"atempo={1 / factor:.4f}", str(dst)], capture_output=True)


def wav_write(p: Path, a: np.ndarray, sr: int) -> None:
    with wave.open(str(p), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())


def wav_read(p: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, dtype="<f4").copy()


def trim(a: np.ndarray, sr: int, th: float = 0.012) -> np.ndarray:
    idx = np.where(np.abs(a) > th)[0]
    if not len(idx):
        return a
    return a[max(idx[0] - int(0.06 * sr), 0)  # 60 ms: giữ phụ âm đầu nhỏ tiếng
             : min(idx[-1] + int(0.10 * sr), len(a))]


def doc_lo(model, viec: list[tuple[int, str, str, str]], voice: str) -> dict[int, np.ndarray]:
    """[(số câu, chữ, lời dặn, ngôn ngữ)] → {số câu: tiếng thô}. Câu gần bằng độ dài đi chung lô để không câu nào phải chờ câu dài."""
    ra: dict[int, np.ndarray] = {}
    nhom: dict[tuple, list] = {}
    for v in viec:
        nhom.setdefault((v[3], bool(v[2])), []).append(v)
    n0, t0 = 0, time.time()
    for (lg, _), L in nhom.items():
        L.sort(key=lambda v: len(v[1]))
        a = 0
        while a < len(L):
            P = L[a:a + (LO_NHE if nhe.dang_dung() else LO)]   # anh đang dùng máy: lô nhỏ, nghỉ xen kẽ
            a += len(P); t1 = time.time()
            mx = int((max(len(HAN.findall(v[1])) for v in P) * 0.3 + 0.6) * (3.2 if P[0][2] else 2.2) * 12.5) + 12
            try:
                for r in model.batch_generate([v[1] for v in P], voices=[voice] * len(P), instructs=[v[2] or None for v in P], lang_code=lg, max_tokens=mx):
                    ra[P[r.sequence_idx][0]] = np.array(r.audio).reshape(-1)
            except Exception as e:  # noqa: BLE001  — lô hỏng thì vòng đọc từng câu bên dưới lo
                print("PROGRESS đọc theo lô lỗi, chuyển sang đọc từng câu:", str(e)[:120], flush=True)
                return ra
            n0 += len(P)
            print(f"PROGRESS đọc theo lô {n0}/{len(viec)} câu · {time.time() - t0:.0f}s", flush=True)
            nhe.nhuong(time.time() - t1)
    return ra


def eleven(text: str, voice: str, model: str, out: Path) -> None:
    """ElevenLabs text-to-speech → file wav. Lỗi thì ném RuntimeError kèm lời nhắn của ElevenLabs."""
    import os
    import urllib.error
    import urllib.request
    key = os.environ.get("ELEVENLABS_API_KEY", "")
    if not key:
        raise RuntimeError("Chưa nhập khoá API ElevenLabs (⚙ Quản lý → Giọng đọc)")
    if not voice:
        raise RuntimeError("Chưa nhập Voice ID ElevenLabs (⚙ Quản lý → Giọng đọc)")
    req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{voice}?output_format=mp3_44100_128",
                                 data=json.dumps({"text": text, "model_id": model}).encode(),
                                 headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            mp3 = r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"ElevenLabs báo lỗi {e.code}: {e.read().decode('utf-8', 'ignore')[:300]}") from None
    tmp = out.with_suffix(".mp3")
    tmp.write_bytes(mp3)
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-ac", "1", "-ar", "24000", str(out)], capture_output=True, text=True)
    tmp.unlink(missing_ok=True)
    if r.returncode:
        raise RuntimeError("Không đọc được file tiếng ElevenLabs trả về: " + r.stderr[-200:])


def omni(jobs: list[dict], voice: str, lang: str) -> None:
    """OmniVoice local (đọc được tiếng Việt): chạy tools/vi_tts.py trong .venv-vi, nạp model 1 lần cho mọi câu."""
    root = Path(__file__).resolve().parent.parent
    py = root / ".venv-vi" / "bin" / "python"
    if not py.exists():
        raise RuntimeError("Máy này chưa cài OmniVoice (.venv-vi)")
    jf = Path(jobs[0]["out"]).parent / "_omni_jobs.json"
    jf.write_text(json.dumps(jobs, ensure_ascii=False))
    p = subprocess.Popen([str(py), str(root / "tools" / "vi_tts.py"), str(jf), "--voice", voice, "--lang", lang],
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    for line in p.stdout:  # type: ignore[union-attr]
        if line.startswith("PROGRESS"):
            print(line.strip(), flush=True)
    err = p.stderr.read()  # type: ignore[union-attr]
    jf.unlink(missing_ok=True)
    if p.wait() or not all(Path(j["out"]).exists() for j in jobs):
        raise RuntimeError(([l for l in err.splitlines() if l.strip()] or ["OmniVoice không tạo được tiếng"])[-1][-300:])


def term_rules(voice: str) -> list[str]:
    """Các chữ có trong bảng cách đọc (voices/cach-doc.txt + voices/<giọng>/cach-doc.txt): Agent, LLM, ChatGPT…"""
    root = Path(__file__).resolve().parent.parent / "voices"
    keys = []
    for f in (root / "cach-doc.txt", root / voice / "cach-doc.txt"):
        if f.exists():
            for ln in f.read_text().splitlines():
                if "=" in ln and not ln.lstrip().startswith("#"):
                    k = ln.split("=", 1)[0].strip()
                    if k:
                        keys.append(k)
    return sorted(set(keys), key=len, reverse=True)


def term_check(segs: list[dict], todo: list[int], vd: Path, voice: str, lang: str, rounds: int = 2) -> dict[int, int]:
    """("AI Agent" bị đọc trượt thành "AI Aizen" dù bảng cách đọc đúng "Ei zầnt"):
    câu nào có chữ trong bảng cách đọc thì Whisper nghe lại; không nghe ra đúng chữ gốc thì đọc lại câu đó, tối đa `rounds` lần nữa.
    Trả về số lần đọc của từng câu đã soát. Không có Whisper thì bỏ qua (không chặn việc đọc)."""
    keys = term_rules(voice)
    if not keys or not WHISPER.exists():
        return {}
    nz = lambda x: re.sub(r"[^a-z0-9]+", "", x.lower())
    want = {}
    for i in todo:
        t = segs[i - 1]["text"]
        ks = [nz(k).rstrip("s") for k in keys if re.search(r"(?<![\w])" + re.escape(k) + r"(?![\w])", t, re.I)]
        if ks:
            want[i] = sorted(set(ks))
    if not want:
        return {}
    hear = Hear("vi" if lang in ("vi", "auto") else lang)
    tries = {i: 1 for i in want}
    bad = []
    try:
        left = dict(want)
        for r in range(rounds + 1):
            miss = []
            for i, ks in left.items():
                h = hear.ask(vd / f"{i:03d}.wav")
                if h is None:
                    return tries
                if not all(k in nz(h) for k in ks):
                    miss.append(i)
                    print(f"PROGRESS câu {i}: máy nghe ra \"{h.strip()[:60]}\", thiếu {', '.join(ks)}" + (" → đọc lại" if r < rounds else " (vẫn trượt sau 3 lần)"), flush=True)
            if not miss or r == rounds:
                bad = miss
                break
            omni([{"text": segs[i - 1]["text"].strip(), "out": str(vd / f"{i:03d}.wav")} for i in miss], voice, lang)
            for i in miss:
                tries[i] += 1
            left = {i: want[i] for i in miss}
    finally:
        hear.close()
    for i in bad:
        tries[i] = 9  # đánh dấu: đọc 3 lần vẫn trượt chữ trong bảng cách đọc → cổng soát báo nghe lại
    return tries


VI_MARK = re.compile(r"«([^»]+)»")
MIX_MARK = re.compile(r"(«[^»]+»|‹[^›]+›)")


def mix_parts(text: str) -> list[tuple[str, str]]:
    """Tách câu thành các đoạn (loại, chữ): «…» = vi (giọng clone đọc tiếng Việt), ‹…› = ryan (Qwen3 đọc ngọng), còn lại = en (giọng clone đọc tiếng Anh)."""
    parts = []
    for p in MIX_MARK.split(text):
        k = "vi" if p.startswith("«") else "ryan" if p.startswith("‹") else "en"
        q = (p[1:-1] if k != "en" else p.lstrip(" .,;:!?")).strip(" ,;:")
        if q and re.search(r"\w", q):
            parts.append((k, q))
    return parts


def mix_say(lang: str, q: str) -> str:
    q = q[0].upper() + q[1:] if lang == "vi" else q
    return q if q[-1] in ".!?" else q + "."


def mix_key(lang: str, q: str, vi_voice: str) -> str:
    """Tên file của 1 đoạn giọng clone: đổi chữ, mẫu giọng, tốc độ hay bảng cách đọc thì tên đổi (đọc mới); giống hệt thì dùng lại, khỏi đọc."""
    v = Path(__file__).resolve().parent.parent / "voices"
    h = hashlib.sha1(f"{lang}|{mix_say(lang, q)}|{vi_voice}".encode())
    for f in (v / "cach-doc.txt", *(v / vi_voice / n for n in ("cach-doc.txt", "toc-do.txt", "ref.txt", "ref.wav"))):
        h.update(f.read_bytes() if f.exists() else b"-")
    for f in sorted((v / vi_voice / "thu-am").glob("*")):
        h.update(f"{f.name}{int(f.stat().st_mtime)}".encode())
    return f"{lang}-{h.hexdigest()[:12]}.wav"


def mix_batch(texts: list[str], d: Path, vi_voice: str, force: set[str] = frozenset(), langs: tuple = ("vi", "en")) -> dict:
    """Đọc sẵn MỌI đoạn tiếng Anh / tiếng Việt của cả bài bằng OmniVoice: cả tiếng Anh lẫn tiếng Việt nạp model 1 lần."""
    tmp = d / "_mix_pre"
    tmp.mkdir(exist_ok=True)
    pre: dict = {}
    jobs = []
    for lang in langs:   # Ryan dẫn (narrator): OmniVoice chỉ đọc "vi"
        for t in texts:
            for k, q in mix_parts(t):
                if k == lang and (k, q) not in pre:
                    pre[(k, q)] = tmp / mix_key(lang, q, vi_voice)
                    if pre[(k, q)].exists() and t not in force:   # đã đọc ở lượt trước (bị ngắt, render lại): dùng luôn
                        continue
                    jobs.append({"text": mix_say(lang, q), "out": str(pre[(k, q)]), "lang": lang})
    if jobs:
        omni(jobs, vi_voice, "vi")
    return pre


def loud(a: np.ndarray) -> float:
    """Mức tiếng của phần có lời (bỏ khoảng lặng)."""
    v = a[np.abs(a) > 0.02]
    return float(np.sqrt((v ** 2).mean())) if len(v) > 200 else 0.0


VI_GAP = 0.55   # khoảng nghỉ giữa 2 lần đọc cùng một cụm tiếng Việt


def mix_read(text: str, out: Path, get_model, speaker: str, vi_voice: str, pre: dict | None = None, narrate: bool = False, rep: int = 1, hear=None) -> None:
    """Bài dạy tiếng Việt cho người nói tiếng Anh, MỘT giọng chính: giọng clone OmniVoice <vi_voice> đọc cả lời giảng
    tiếng Anh lẫn cụm tiếng Việt bọc «…». Giọng Qwen3 <speaker> (Ryan) CHỈ đọc cụm bọc ‹…›: chỗ Ryan đọc thử ngọng. Ghép thành 1 file,
    có khoảng lặng ngắn quanh cụm tiếng Việt / cụm ngọng để người học nghe ra ranh giới.
    narrate=True: Ryan đọc MỌI lời tiếng Anh, giọng clone chỉ đọc «…»; rep=2: mỗi cụm «…» đọc 2 lần, nghỉ VI_GAP."""
    parts = mix_parts(text)
    tmp = out.parent / f"_mix_{out.stem}"
    tmp.mkdir(exist_ok=True)
    pre = pre or {}
    jobs = [{"text": mix_say(k, q), "out": str(tmp / f"{n:02d}.wav"), "lang": k} for n, (k, q) in enumerate(parts) if (k == "vi" or (k == "en" and not narrate)) and (k, q) not in pre]
    if jobs:   # phần chưa đọc sẵn (mix_batch): 1 lượt OmniVoice
        omni(jobs, vi_voice, "vi")
    if any(k == "ryan" or (k == "en" and narrate) for k, _ in parts):   # Qwen3 chỉ nạp khi có cụm ‹…›, SAU khi OmniVoice đã thoát
        model = get_model()
    chunks = []
    for n, (k, q) in enumerate(parts):
        if k == "ryan" or (k == "en" and narrate):
            f, best = tmp / f"{n:02d}_ryan.wav", None
            for _ in range(4 if k == "en" and hear is not None else 1):   # lời giảng: Whisper nghe lại, lệch thì đọc lại, giữ bản khớp nhất
                raw = np.concatenate([np.array(r.audio) for r in model.generate(text=q if q[-1] in ".!?," else q + ".", voice=speaker, lang_code="english", max_tokens=int((len(q.split()) * 0.5 + 2.5) * 12.5) + 12)])
                wav_write(f, trim(raw, model.sample_rate), model.sample_rate)
                sc = compare(q, hear.ask(f) or "")["all"] if k == "en" and hear is not None else 1.0
                ln, est = len(wav_read(f)) / SR, len(q.split()) * 0.38 + 0.6
                rank = (sc >= 0.999 and ln <= est * 1.5, sc, -abs(ln - est))   # model đôi lúc kéo dài câu ngắn tới 3 giây
                if best is None or rank > best[0]:
                    best = (rank, wav_read(f))
                if rank[0]:
                    break
            au = best[1]
            lv = [x for x in (loud(wav_read(w)) for w in list(pre.values())[:12] if w.exists()) if x]   # Ryan to bằng giọng clone của bài (reel 13: nhỏ một nửa, lọt tai)
            if lv and loud(au):
                g = min(float(np.median(lv)) / loud(au), 0.95 / max(float(np.abs(au).max()), 1e-6), 4.0)
                au = au * max(g, 0.5)
        else:
            au = trim(wav_read(pre[(k, q)] if (k, q) in pre else tmp / f"{n:02d}.wav"), SR)
            if k == "vi" and rep > 1:
                au = np.concatenate([au] + [x for _ in range(rep - 1) for x in (np.zeros(int(SR * VI_GAP), dtype="float32"), au)])
        if chunks:
            edge = k != "en" or parts[n - 1][0] != "en"
            chunks.append(np.zeros(int(SR * (0.28 if edge else 0.12)), dtype="float32"))
        chunks.append(au.astype("float32"))
    wav_write(out, np.concatenate(chunks) if chunks else np.zeros(int(SR * 0.2), dtype="float32"), SR)
    import shutil
    shutil.rmtree(tmp, ignore_errors=True)


def tokens(s: str) -> list[tuple[str, str]]:
    """→ [(chuỗi la-tinh không dấu để so, chữ gốc)]: chữ Hán đổi sang pinyin không thanh, từ la-tinh viết thường."""
    try:
        from pypinyin import lazy_pinyin
    except ImportError:  # chạy ngoài .venv-tts: so chữ Hán nguyên dạng
        lazy_pinyin = lambda w: [w]  # noqa: E731
    out = []
    for m in re.finditer(r"[一-鿿]|[A-Za-zÀ-ỹ']+|\d+", s):
        w = m.group(0)
        if HAN.match(w):
            out.append((lazy_pinyin(w)[0].lower(), w))
        else:
            k = "".join(c for c in unicodedata.normalize("NFD", w.lower()) if c.isalnum())
            if k:
                out.append((k, w))
    return out


def compare(expect: str, heard: str) -> dict:
    """So ở mức chữ cái (để 'daochu' = 到+处). Trả điểm và danh sách chữ gốc không khớp."""
    e, h = tokens(expect), tokens(heard)
    es, hs = "".join(k for k, _ in e), "".join(k for k, _ in h)
    owner, pos = [], 0
    for i, (k, _) in enumerate(e):
        owner += [i] * len(k)
    bad = set()
    sm = difflib.SequenceMatcher(None, es, hs, autojunk=False)
    for tag, i1, i2, _, _ in sm.get_opcodes():
        if tag in ("replace", "delete"):
            bad |= set(owner[i1:i2])
    zh = [i for i, (_, w) in enumerate(e) if HAN.match(w)]
    en = [i for i, (_, w) in enumerate(e) if not HAN.match(w)]
    sc = lambda ids: round(1 - len([i for i in ids if i in bad]) / len(ids), 4) if ids else None
    # gom các chữ sai liền nhau thành cụm kèm 3 chữ trước/sau cho dễ tìm
    runs, cur = [], []
    for i in sorted(bad):
        if cur and i - cur[-1] > 1:
            runs.append(cur); cur = []
        cur.append(i)
    if cur:
        runs.append(cur)
    j = lambda a, b: "".join(w if HAN.match(w) else " " + w + " " for _, w in e[max(a, 0):b]).strip()
    miss = [{"sai": j(r[0], r[-1] + 1), "ngu_canh": j(r[0] - 4, r[-1] + 5), "zh": any(i in zh for i in r), "tok": [r[0], r[-1]]} for r in runs]
    return {"zh": sc(zh), "en": sc(en), "all": round(sm.ratio(), 4), "miss": miss}


def khop(chu: str, nghe_ra: str) -> bool:
    """Whisper nghe câu lẻ có đúng âm không: so pinyin không thanh (他/她, giản/phồn thể coi như nhau), tha chữ đệm cuối câu 了/啦/吧."""
    try:
        from pypinyin import lazy_pinyin
    except ImportError:
        lazy_pinyin = list  # noqa: E731
    S = "零一二三四五六七八九"

    def so(m: re.Match) -> str:   # "58" → 五十八 (Whisper hay ghi số; trước dịch từng chữ số nên 五十八岁 bị báo nhầm là đọc sai)
        n = int(m[0])
        if n > 999:
            return "".join(S[int(c)] for c in m[0])
        t, c, d = n // 100, n % 100 // 10, n % 10
        return ((S[t] + "百") if t else "") + ((("" if c == 1 and not t else S[c]) + "十") if c else ("零" if t and d else "")) + (S[d] if d or n == 0 else "")
    gon = lambda x: re.sub(r"\d+", so, re.sub(r"(\d+):(\d\d)", lambda m: m[1] + "点" + (m[2] if m[2] != "00" else ""), x)).replace("两", "二")
    p = lambda x: "".join(lazy_pinyin("".join(HAN.findall(gon(x))))).replace("ü", "v")
    e, h = p(chu), p(nghe_ra)
    if e == h or e == p(re.sub(r"\d", lambda m: S[int(m[0])], nghe_ra)):   # số phòng, số điện thoại đọc từng chữ số: 404 = 四零四
        return True
    duoi = r"(le|la|ba|ya|a|o|e|ne)$"
    return re.sub(duoi, "", e) == re.sub(duoi, "", re.sub(r"^(o|e|a|en)(?=[a-z]{3})", "", h) if not e.startswith(("o", "e", "a")) else h)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("dir"); ap.add_argument("--speaker", default="serena"); ap.add_argument("--lang", default="auto")
    ap.add_argument("--instruct", default=""); ap.add_argument("--dur", type=float, default=0)
    ap.add_argument("--only", default="", help="chỉ tạo lại các câu số này (từ 1), vd 3,7")
    ap.add_argument("--no-check", action="store_true"); ap.add_argument("--round", type=int, default=0)
    ap.add_argument("--engine", default="qwen", choices=["qwen", "elevenlabs", "omnivoice"])
    ap.add_argument("--ov-voice", default="female, young adult"); ap.add_argument("--check-lang", default="")
    ap.add_argument("--mix-vi", default="", help="giọng OmniVoice (clone) đọc cả tiếng Anh lẫn cụm tiếng Việt «…»; --speaker Qwen3 chỉ đọc cụm ngọng bọc ‹…›")
    ap.add_argument("--el-voice", default=""); ap.add_argument("--el-model", default="eleven_v3")
    ap.add_argument("--gen-only", action="store_true", help="chỉ tạo từng câu + chấm thanh, ghi độ dài vào voice_report.json; chưa xếp dòng thời gian")
    ap.add_argument("--nghe", action="store_true", help="Whisper nghe RIÊNG từng câu tiếng Trung ngay lúc đọc, lệch âm thì đọc lại (thay cho nghe cả bài)")
    ap.add_argument("--max-speed", type=float, default=MAX_SPEED, help="1.0 = cấm ép nhanh (bài dạy phát âm): câu dài hơn chỗ trống thì đẩy lùi câu sau")
    ap.add_argument("--say", default="", help="nghe thử: đọc 1 câu ra file --out rồi thoát (dir bỏ qua)"); ap.add_argument("--out", default="")
    a = ap.parse_args()
    if a.engine != "elevenlabs":
        nhe.khoa(90 if a.say else 0)   # cả máy 1 việc giọng nói một lúc; nghe thử thì chờ tối đa 90 giây
    who = {"qwen": a.speaker + (f"+{a.mix_vi}" if a.mix_vi else ""), "omnivoice": a.ov_voice}.get(a.engine, f"{a.el_voice}/{a.el_model}")
    olang = "auto" if a.lang == "auto" and not a.check_lang else (a.check_lang or a.lang)
    if a.say:
        if a.engine == "elevenlabs":
            eleven(a.say, a.el_voice, a.el_model, Path(a.out))
        elif a.engine == "omnivoice":
            omni([{"text": a.say, "out": a.out}], a.ov_voice, olang)
        else:
            from mlx_audio.tts.utils import load_model
            kw = {"instruct": a.instruct} if a.instruct else {}
            if a.mix_vi:
                mix_read(a.say, Path(a.out), lambda: load_model(MODEL), a.speaker, a.mix_vi)
                print("DONE nghe thử")
                return
            m = load_model(MODEL)
            wav_write(Path(a.out), trim(np.concatenate([np.array(r.audio) for r in m.generate(text=a.say, voice=a.speaker, lang_code=a.lang, **kw)]), m.sample_rate), m.sample_rate)
        print("DONE nghe thử")
        return
    d = Path(a.dir)
    vj = json.loads((d / "voice.json").read_text())
    segs = vj["voice"]
    if a.engine == "omnivoice" and vj.get("ov_voice"):   # giọng riêng của bài này thay cho giọng dự án
        a.ov_voice = str(vj["ov_voice"])
    if a.mix_vi and vj.get("ov_voice"):   # giọng OmniVoice riêng của bài này (voices/<mã>), vd "tin-viet"
        a.mix_vi = str(vj["ov_voice"])
    narrate, vi_rep = vj.get("narrator") == "ryan", int(vj.get("vi_repeat") or 1)   # ghi ở voice.json của từng bài: "narrator":"ryan","vi_repeat":2
    segs = [s for s in segs if str(s.get("text", "")).strip()]
    vd = d / "voice"; vd.mkdir(exist_ok=True)
    only = {int(x) for x in a.only.split(",") if x.strip()}
    _vdir = Path(__file__).resolve().parent.parent / "voices"
    extra = ""  # giọng OmniVoice: đổi tốc độ (toc-do.txt) hay bảng cách đọc (cach-doc.txt) thì phải đọc lại
    if a.engine == "omnivoice":
        extra = "".join(f.read_text() for f in (_vdir / a.ov_voice / "toc-do.txt", _vdir / "cach-doc.txt", _vdir / a.ov_voice / "cach-doc.txt") if f.exists())
        extra += "".join(sorted(f.name + str(int(f.stat().st_mtime)) for f in (_vdir / a.ov_voice / "thu-am").glob("*") if f.is_file())) if (_vdir / a.ov_voice / "thu-am").exists() else ""  # thêm/đổi mẫu thu → đọc lại
        extra += f"|{vj['ov_voice']}" if vj.get("ov_voice") else ""
        extra += "v2"  # 14/11: mọi câu dùng mẫu thu (không trộn ref.wav)
        extra = "|" + hashlib.md5(extra.encode()).hexdigest()[:6] if extra else ""
    if a.mix_vi:
        extra += ("|mix2" if not narrate and vi_rep == 1 else f"|mix3|{narrate}|{vi_rep}") + (f"|{vj['ov_voice']}" if vj.get("ov_voice") else "")   # 24/11/2026: giọng clone đọc cả bài, Ryan chỉ đọc ‹…› → bài cũ đọc lại
    def sig(s: dict) -> str:
        zx = ""  # đoạn thuần tiếng Trung / đoạn đọc chậm có cách đọc riêng → chữ ký riêng (đoạn thường giữ chữ ký cũ, không phải đọc lại)
        if a.engine == "qwen":
            lg, ins, nz = zh_opts(s["text"].strip(), a.lang, a.instruct)
            zx = (f"|{lg}|{ins}|{TONE_V}" if nz else "") + (f"|slow{float(s['slow']):.2f}|rb" if s.get("slow") else "") + (f"|{SLOW_V}" if s.get("slow") and nz > 2 else "")  # |rb: 18/11 đổi atempo → rubberband, bản chậm cũ bị vang phải kéo lại
        return hashlib.md5(f"{a.engine}|{who}|{a.lang}|{a.instruct}|{s['text'].strip()}{extra}{zx}".encode()).hexdigest()[:10]
    old = {}
    try:
        old = {x["i"]: x for x in json.loads((d / "voice_report.json").read_text())["segments"]}
    except Exception:
        pass
    todo = [i for i, s in enumerate(segs, 1) if i in only or not (vd / f"{i:03d}.wav").exists() or old.get(i, {}).get("sig") != sig(s)]
    model = None
    def qwen():   # nạp 1 lần, đúng lúc cần: Qwen3 5,7 GB không được nằm chung RAM với OmniVoice (máy 16 GB đơ 24/11/2026)
        nonlocal model
        if model is None:
            from mlx_audio.tts.utils import load_model
            model = load_model(MODEL)
            import mlx.core as mx
            mx.set_cache_limit(500_000_000)   # đừng ôm RAM thừa giữa các câu
        return model
    if todo and a.engine == "qwen" and not a.mix_vi:
        qwen()
    t0 = time.time()
    tries = {}
    tone = {i: o["tone"] for i, o in old.items() if o.get("tone")}
    nghe = {i: o["nghe"] for i, o in old.items() if o.get("nghe") and i not in set(todo)}
    first: dict[str, int] = {}   # câu lặp lại (đọc 3 lượt) dùng chung 1 bản đọc đã chấm thanh
    for i, s in enumerate(segs, 1):
        first.setdefault(sig(s), i)
    rng = None
    hear = Hear()
    hear_en = Hear("en") if a.mix_vi and narrate and not a.no_check else None
    if a.engine == "qwen":
        try:
            import zh_tone
            rng = zh_tone.RANGE.get(a.speaker)
            if rng is None:
                tr = [zh_tone.f0_track(str(f))[1] for f in sorted(vd.glob("[0-9][0-9][0-9].wav"))[:40]]
                rng = zh_tone.speaker_range(tr) if len(tr) >= 5 else None
        except Exception as e:  # noqa: BLE001
            print("PROGRESS không chấm được thanh điệu:", str(e)[:120], flush=True)
    if todo and a.engine == "omnivoice":
        omni([{"text": segs[i - 1]["text"].strip(), "out": str(vd / f"{i:03d}.wav")} for i in todo], a.ov_voice, olang)
        tries = {i: 1 for i in todo}
        tries.update(term_check(segs, todo, vd, a.ov_voice, olang))  # chữ trong bảng cách đọc (Agent…): nghe lại, trượt thì đọc lại
        todo_gen = []
    else:
        todo_gen = todo
    todo_gen = [i for i in todo_gen if not segs[i - 1].get("slow")] + [i for i in todo_gen if segs[i - 1].get("slow")]  # bản thường trước, bản chậm kéo ra từ bản thường
    mix_pre: dict = {}
    if a.mix_vi and todo_gen:   # đọc sẵn mọi đoạn OmniVoice của cả bài trong 1 lượt nạp model
        uniq = list(dict.fromkeys(segs[i - 1]["text"].strip() for i in todo_gen))
        mix_pre = mix_batch(uniq, vd, a.mix_vi, {segs[i - 1]["text"].strip() for i in only}, ("vi",) if narrate else ("vi", "en"))
    lo: dict[int, np.ndarray] = {}
    if a.engine == "qwen" and not a.mix_vi and todo_gen:
        viec = []
        for i in todo_gen:
            lg, ins, nz = zh_opts(segs[i - 1]["text"].strip(), a.lang, a.instruct)
            if nz > 2 and (first[sig(segs[i - 1])] == i or i in only):
                viec.append((i, segs[i - 1]["text"].strip(), SLOW_INS if segs[i - 1].get("slow") and not a.instruct else ins, lg))
        if len(viec) > 2:
            lo = doc_lo(qwen(), viec, a.speaker)
    t_c = time.time()
    for n, i in enumerate(todo_gen, 1):
        if a.engine == "qwen":
            nhe.nhuong(time.time() - t_c); t_c = time.time()
        s = segs[i - 1]
        if a.engine == "elevenlabs":  # cloud: mỗi câu gọi 1 lần (tốn credit), câu đã có thì không gọi lại
            eleven(s["text"].strip(), a.el_voice, a.el_model, vd / f"{i:03d}.wav")
            tries[i] = 1
            print(f"PROGRESS {n}/{len(todo)} câu {i} · {time.time() - t0:.0f}s (ElevenLabs)", flush=True)
            continue
        j = first[sig(s)]
        if j != i and i not in only and (vd / f"{j:03d}.wav").exists():  # đã có bản đọc y hệt ở câu trước → dùng lại
            import shutil
            shutil.copy2(vd / f"{j:03d}.wav", vd / f"{i:03d}.wav")
            tries[i] = tries.get(j) or old.get(j, {}).get("tries", 1)
            if nghe.get(j):
                nghe[i] = nghe[j]
            if tone.get(j):
                tone[i] = tone[j]
            else:
                tone.pop(i, None)
            continue
        if a.mix_vi:   # giọng clone OmniVoice đọc tiếng Anh + cụm «…»; Qwen3 chỉ đọc cụm ngọng ‹…›
            mix_read(s["text"].strip(), vd / f"{i:03d}.wav", qwen, a.speaker, a.mix_vi, mix_pre, narrate, vi_rep, hear_en if narrate and not a.no_check else None)
            tries[i] = 1
            tone.pop(i, None)
            print(f"PROGRESS {n}/{len(todo)} câu {i} · {time.time() - t0:.0f}s (hai giọng)", flush=True)
            continue
        lg, ins, nz = zh_opts(s["text"].strip(), a.lang, a.instruct)
        native = bool(s.get("slow")) and a.engine == "qwen" and nz > 2 and not a.instruct   # câu chậm: Qwen đọc chậm thật (SLOW_INS)
        if native:
            ins = SLOW_INS
        if s.get("slow") and a.engine == "qwen" and not native:  # (từ 1–2 chữ) bản chậm = CHÍNH bản thường của câu đó kéo dài ra (cùng một lần đọc, chắc chắn chậm hơn, cùng thanh điệu)
            tw = next((j for j, q in enumerate(segs, 1) if not q.get("slow") and q["text"].strip() == s["text"].strip() and (vd / f"{j:03d}.wav").exists()), 0)
            if tw:
                g = len(wav_read(vd / f"{tw:03d}.wav")) / SR
                stretch(vd / f"{tw:03d}.wav", vd / f"{i:03d}.wav", min(max(1 / float(s["slow"]), (MIN_SYL / g) if nz == 1 else 0), 2.0))
                if (vd / f"{i:03d}.wav").exists():
                    tries[i] = tries.get(tw) or old.get(tw, {}).get("tries", 1)
                    if tone.get(tw):
                        tone[i] = tone[tw]
                    else:
                        tone.pop(i, None)
                    continue
        kw = {"instruct": ins} if ins else {}
        chk = rng is not None and 0 < nz <= 2
        n_try = (8 if nz == 1 else 4) if chk else 3
        ins_list = [ins]
        if chk and nz == 1 and not a.instruct:
            try:
                w1 = (zh_tone.from_pinyin(s.get("py") or "", 1) or zh_tone.expect(s["text"]))[0]
                ins_list = TONE_INS.get(w1) or [ins]
            except Exception:  # noqa: BLE001
                pass
        # chặn "đọc lan man": model đôi lúc bịa thêm cả chục giây → giới hạn theo độ dài câu gốc, quá thì tạo lại (tối đa 3 lần)
        orig = max(float(s.get("end") or 0) - float(s["start"]), 0)
        est = len(HAN.findall(s["text"])) * 0.3 + len(re.findall(r"[A-Za-z']+", s["text"])) * 0.38 + 0.6
        cap = max(orig * 1.7, est * 1.8, orig + 2.5) if orig else est * 2.2
        if native:   # đọc chậm thật: tối đa ~2,3 lần bản thường, dài hơn là lê thê / ngắt lạ → đọc lại (26/11/2026)
            tw0 = next((j for j, q in enumerate(segs, 1) if not q.get("slow") and q["text"].strip() == s["text"].strip() and (vd / f"{j:03d}.wav").exists()), 0)
            gn0 = len(wav_read(vd / f"{tw0:03d}.wav")) / SR if tw0 else 0
            cap = max(gn0 * 2.4, est * 1.3) if gn0 else max(cap, est * 3.2)   # bản thường đọc nhanh (1,09 s cho 6 chữ) thì đừng siết bản chậm theo
        best, best_rank, best_tone = None, None, None
        tmp = vd / f"_{i:03d}.wav"
        for k in range(n_try):
            if ins_list[k % len(ins_list)]:
                kw = {"instruct": ins_list[k % len(ins_list)]}
            au = lo.pop(i) if k == 0 and i in lo else np.concatenate([np.array(r.audio) for r in model.generate(text=s["text"].strip(), voice=a.speaker, lang_code=lg,
                                                                             max_tokens=int((max(cap, est * 3.2) if native else cap) * 12.5) + 12, **kw)])
            au = trim(au, model.sample_rate)
            g = len(au) / model.sample_rate
            sane = max(est * (0.3 if a.nghe and nz > 2 else 0.45), 0.42 if nz == 1 else 0) <= g <= (1.25 if nz == 1 and chk else cap * 0.97)  # âm tiết đơn kéo quá 1,25 s là bản đọc hỏng
            tn, heard = None, None
            if chk:  # chấm thanh điệu bằng đường cao độ; sai thì đọc lại
                wav_write(tmp, au, model.sample_rate)
                try:
                    tn = zh_tone.check(str(tmp), s["text"].strip(), rng, s.get("py") or "")
                except Exception:  # noqa: BLE001
                    tn = None
            tr = {"ok": 0, "nghi": 1, "sai": 2}.get((tn or {}).get("muc", "ok"), 0)
            if chk and tr == 0 and sane and not a.no_check and WHISPER.exists():  # đúng thanh rồi mới tốn công nghe: Whisper có nghe ra đúng âm không
                heard = hear.ask(tmp, lambda h: compare("".join(HAN.findall(s["text"])), h)["zh"] == 1.0)
                if heard is not None and compare("".join(HAN.findall(s["text"])), heard)["zh"] != 1.0:
                    tr = 2
                    if tn is not None:
                        tn = {**tn, "nghe": heard.strip()[:24]}
            ng = None
            if a.nghe and nz > 2:   # câu dài: nghe riêng từng câu, không dựa ngữ cảnh cả bài (20/12: cả bài 99,8% vẫn lọt 13 câu méo)
                wav_write(tmp, au, model.sample_rate)
                heard = hear.ask(tmp, lambda h: khop(s["text"], h))
                if heard is not None:
                    ok = khop(s["text"], heard)
                    ng = {"ok": ok, "nghe": heard.strip()[:60]}
                    tr = 0 if ok else 2
            rank = (tr, 0 if sane else 1, abs(g - est))
            if best is None or rank < best_rank:
                best, best_rank, best_tone = au, rank, tn
                if a.nghe and nz > 2:
                    nghe[i] = ng or {"ok": False, "nghe": ""}
            if rank[0] == 0 and sane:
                break
        tmp.unlink(missing_ok=True)
        tries[i] = k + 1
        if best_tone:
            tone[i] = {"muc": "sai" if best_tone.get("nghe") else best_tone["muc"], "want": best_tone["want"], "got": best_tone["got"],
                       **({"nghe": best_tone["nghe"]} if best_tone.get("nghe") else {})}
        else:
            tone.pop(i, None)
        wav_write(vd / f"{i:03d}.wav", best, model.sample_rate)
        if s.get("slow"):  # lượt đọc chậm: kéo dài thật (giữ cao độ), âm tiết đơn tối thiểu MIN_SYL giây
            g = len(best) / model.sample_rate
            # đoạn 1–2 chữ đã được dặn đọc chậm sẵn: chỉ kéo thêm nếu còn ngắn hơn mức tối thiểu; câu dài thì kéo theo tỉ lệ
            fac = min(max(1.0 if 0 < nz <= 2 else 1 / float(s["slow"]), (MIN_SYL * nz / g) if 0 < nz <= 2 else 0), 2.0)
            if native:   # máy đã đọc chậm thật: chỉ kéo nhẹ (≤ 1,2×) khi bản chậm chưa dài hơn bản thường 1,3 lần
                tw = next((j for j, q in enumerate(segs, 1) if not q.get("slow") and q["text"].strip() == s["text"].strip() and (vd / f"{j:03d}.wav").exists()), 0)
                gn = len(wav_read(vd / f"{tw:03d}.wav")) / SR if tw else 0
                fac = (2.3 * gn / g if g > 2.4 * gn else min(1.2, max(1.0, 1.3 * gn / g))) if gn else 1.0   # 3 lần vẫn lê thê → nén nhẹ về 2,3× (nén ít méo hơn kéo)
            raw_f = vd / f"_{i:03d}.raw.wav"
            (vd / f"{i:03d}.wav").rename(raw_f)
            stretch(raw_f, vd / f"{i:03d}.wav", fac)
            if not (vd / f"{i:03d}.wav").exists():
                raw_f.rename(vd / f"{i:03d}.wav")
            raw_f.unlink(missing_ok=True)
        print(f"PROGRESS {n}/{len(todo)} câu {i} · {time.time() - t0:.0f}s" + (f" · tạo lại {k} lần" if k else ""), flush=True)

    hear.close()
    if hear_en is not None:
        hear_en.close()

    def tone_sum() -> dict:
        return {"cham": len(tone), "sai": sorted(i for i, t in tone.items() if t["muc"] == "sai" and i <= len(segs)),
                "nghi": sorted(i for i, t in tone.items() if t["muc"] == "nghi" and i <= len(segs))}

    if a.gen_only:  # bài xếp thời gian theo giọng (read-along): trả độ dài thật từng câu để dựng dòng thời gian rồi mới ghép
        rep = [{"i": i, "text": s["text"].strip(), "len": round(len(wav_read(vd / f"{i:03d}.wav")) / SR, 3), "sig": sig(s),
                "tries": tries.get(i) or old.get(i, {}).get("tries", 1), **({"tone": tone[i]} if tone.get(i) else {}), **({"nghe": nghe[i]} if nghe.get(i) else {})} for i, s in enumerate(segs, 1)]
        (d / "voice_report.json").write_text(json.dumps({"speaker": who, "engine": a.engine, "instruct": a.instruct, "lang": a.lang, "partial": True,
                                                         "tone": tone_sum(), "segments": rep}, ensure_ascii=False, indent=1))
        print(f"DONE {len(rep)} câu (chưa ghép)")
        return

    # xếp vào dòng thời gian: đúng mốc gốc; dài hơn chỗ trống thì tăng tốc tối đa MAX_SPEED, còn dư thì đẩy lùi câu sau
    total = max(a.dur, float(segs[-1].get("end") or 0)) + 6
    mix = np.zeros(int(total * SR), dtype=np.float32)
    cursor, rep = 0.0, []
    for i, s in enumerate(segs, 1):
        f = vd / f"{i:03d}.wav"
        au = wav_read(f)
        g = len(au) / SR
        start = max(float(s["start"]), cursor)
        nxt = float(segs[i]["start"]) if i < len(segs) else (a.dur or 1e9)
        room = max(nxt - GAP - start, 0.4)
        speed = 1.0
        if g > room:
            speed = min(g / room, a.max_speed)
        if speed > 1.001:
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-af", f"atempo={speed:.4f}", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                                 capture_output=True).stdout
            au = np.frombuffer(raw, dtype="<f4").copy(); g = len(au) / SR
        p = int(start * SR)
        if p + len(au) > len(mix):
            mix = np.concatenate([mix, np.zeros(p + len(au) - len(mix), dtype=np.float32)])
        mix[p:p + len(au)] += au
        cursor = start + g + GAP
        rep.append({"i": i, "text": s["text"].strip(), "start": float(s["start"]), "at": round(start, 2), "len": round(g, 2),
                    "speed": round(speed, 3), "late": round(start - float(s["start"]), 2), "sig": sig(s),
                    "tries": tries.get(i) or old.get(i, {}).get("tries", 1), **({"tone": tone[i]} if tone.get(i) else {}),
                    **({"slow": float(s["slow"])} if s.get("slow") else {}), **({"nghe": nghe[i]} if nghe.get(i) else {})})
    end = cursor - GAP
    mix = mix[: int((max(end, a.dur) if a.dur else end) * SR)]
    pk = float(np.abs(mix).max()) or 1.0
    wav_write(d / "voice.wav", mix * min(0.9 / pk, 4.0), SR)

    out = {"speaker": who, "engine": a.engine, "instruct": a.instruct, "lang": a.lang,
           "model": {"qwen": MODEL, "omnivoice": "k2-fsa/OmniVoice"}.get(a.engine, a.el_model), "chars": sum(len(segs[i - 1]["text"]) for i in todo), "t": int(time.time()), "end": round(end, 2), "dur": a.dur,
           "over": round(max(end - a.dur, 0), 2) if a.dur else 0, "max_late": max(r["late"] for r in rep),
           "sped": len([r for r in rep if r["speed"] > 1.001]), "tone": tone_sum(), "tv": TONE_V, "segments": rep}
    if a.nghe:   # đã nghe riêng từng câu lúc đọc: khỏi nghe lại cả bài
        N = [r for r in rep if r.get("nghe")]
        out["check"] = {"zh": round(sum(bool(r["nghe"]["ok"]) for r in N) / len(N), 4) if N else None, "en": None, "rieng": True,
                        "miss": [{"sai": r["text"], "ngu_canh": r["nghe"]["nghe"], "zh": True, "cau": [r["i"]]} for r in N if not r["nghe"]["ok"]]}
    elif not a.no_check and WHISPER.exists():
        print("PROGRESS Whisper nghe lại", flush=True)
        hear.close()
        if a.engine == "qwen" and model is not None:   # trả RAM máy đọc trước khi nạp máy nghe
            import gc
            import mlx.core as mx
            model = None; gc.collect(); mx.clear_cache()
        subprocess.run([str(WHISPER), str(d / "voice.wav"), "--model", "mlx-community/whisper-large-v3-turbo", "--output-format", "json",
                        "--output-dir", str(d), "--output-name", "voice_heard", "--condition-on-previous-text", "False"] + (["--language", a.check_lang] if a.check_lang else []),
                       capture_output=True, timeout=900)
        try:
            heard = json.loads((d / "voice_heard.json").read_text())["text"]
            out["check"] = compare(" ".join(r["text"] for r in rep), heard)
            out["heard"] = heard
            # chỗ chữ Hán bị nghi: nghe lại riêng câu đó với Whisper ép tiếng Trung (câu trộn Anh–Trung hay bị chép thành phiên âm)
            keep, bounds, pos = [], [], 0
            for r in rep:  # câu nào giữ token thứ mấy
                n_tok = len(tokens(r["text"]))
                bounds.append((pos, pos + n_tok, r)); pos += n_tok
            for ms in out["check"]["miss"]:
                a0, a1 = ms.pop("tok")
                hit = [r for b0, b1, r in bounds if b0 <= a1 and a0 < b1]
                ms["cau"] = [r["i"] for r in hit]
                if not ms["zh"]:
                    keep.append(ms)
                    continue
                ok = bool(hit)
                for r in hit:
                    if (r.get("tone") or {}).get("muc") == "ok":  # đoạn ngắn đã được chấm thanh + Whisper nghe riêng lúc tạo: tin kết quả đó (bản kéo chậm Whisper hay nghe lệch)
                        r["zh_check"] = 1.0
                    if "zh_check" not in r:
                        subprocess.run([str(WHISPER), str(vd / f"{r['i']:03d}.wav"), "--model", "mlx-community/whisper-large-v3-turbo", "--language", "zh",
                                        "--output-format", "json", "--output-dir", str(vd), "--output-name", f"{r['i']:03d}",
                                        "--condition-on-previous-text", "False"], capture_output=True, timeout=300)
                        h2 = json.loads((vd / f"{r['i']:03d}.json").read_text())["text"]
                        r["zh_heard"] = h2
                        r["zh_check"] = compare("".join(HAN.findall(r["text"])), h2)["zh"]
                    ok = ok and r["zh_check"] == 1.0
                if ok:
                    continue
                keep.append(ms)
            out["check"]["miss_before"] = len(out["check"]["miss"])
            out["check"]["miss"] = keep
        except Exception as e:  # noqa: BLE001
            out["check"] = {"error": str(e)}
    (d / "voice_report.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    c = out.get("check") or {}
    bad = sorted({i for ms in c.get("miss") or [] for i in ms.get("cau") or []})
    if bad and a.round < 2 and a.engine == "qwen" and not a.mix_vi:  # bài trộn tiếng Việt: Whisper nghe bằng tiếng Anh luôn gắn cờ cụm «…», đọc lại chỉ tốn giờ (24/11/2026: vòng đọc lại thiếu --mix-vi đã đè giọng Ryan lên cả bài)
        # câu Whisper nghe chưa đúng: tạo lại (tối đa 2 vòng; chỉ máy local vì cloud tốn credit)
        print(f"PROGRESS tạo lại {len(bad)} câu Whisper nghe chưa đúng (vòng {a.round + 1})", flush=True)
        del model
        sys.exit(subprocess.run([sys.executable, __file__, a.dir, "--engine", a.engine, "--speaker", a.speaker, "--lang", a.lang, "--instruct", a.instruct,
                                 "--dur", str(a.dur), "--only", ",".join(map(str, bad)), "--round", str(a.round + 1), "--max-speed", str(a.max_speed)] + (["--mix-vi", a.mix_vi] if a.mix_vi else [])).returncode)
    print(f"DONE {len(rep)} câu · hết ở {end:.1f}s · tăng tốc {out['sped']} câu · trễ nhiều nhất {out['max_late']}s · Whisper zh {c.get('zh')} en {c.get('en')} · {len(c.get('miss') or [])} chỗ cần nghe · thanh điệu: chấm {out['tone']['cham']}, sai {len(out['tone']['sai'])}, nghi {len(out['tone']['nghi'])}")


if __name__ == "__main__":
    sys.exit(main())

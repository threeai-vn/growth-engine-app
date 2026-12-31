"""Clone Studio: bóc 100% nội dung 1 reel → prompt clone → render MP4.

Mọi kết quả nằm ở data/clone/<key>/:
  status.json      tiến độ (trang web đọc để hiện thanh tiến trình)
  content.json     toàn bộ nội dung đã bóc (cảnh, chữ trên màn hình, lời nói, màu, âm thanh)
  content.md       bản đọc nhanh
  scenes/sNN.jpg   khung giữa mỗi cảnh · sheet.jpg (1 khung/giây) · audio.m4a
  prompt.txt       lệnh clone dán vào Claude Code
  film.html        bản clone (Claude viết) · sfx.txt (tuỳ chọn)
  <key>_clone.mp4  bản render
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
DATA = ROOT / "data"
CLONE = DATA / "clone"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import project as PRJ  # noqa: E402
import llm as LLM  # noqa: E402
FONTS_SRC = Path(__file__).resolve().parent.parent / "resources/fonts-studio"


def sync_assets() -> None:
    """lib.js + font nằm trong data/ để film.html dùng đường dẫn tương đối (xem được qua http lẫn file://)."""
    (DATA / "fonts").mkdir(parents=True, exist_ok=True)
    for f in ("BeVietnamPro-Black.ttf", "BeVietnamPro-ExtraBold.ttf", "Lexend.ttf"):
        if (FONTS_SRC / f).exists() and not (DATA / "fonts" / f).exists():
            shutil.copy2(FONTS_SRC / f, DATA / "fonts" / f)
    src, dst = TOOLS / "lib.js", DATA / "lib.js"
    if src.exists() and (not dst.exists() or src.stat().st_mtime > dst.stat().st_mtime):
        shutil.copy2(src, dst)
    for src in [*(ROOT / "resources/ve").glob("lib-*.js"), *(ROOT / "projects").glob("*/lib-*.js")]:  # bộ vẽ đi kèm app, rồi bộ vẽ riêng của từng dự án
        dst = DATA / src.name
        if not dst.exists() or src.stat().st_mtime > dst.stat().st_mtime:
            shutil.copy2(src, dst)


sync_assets()


def pid_of(key: str) -> str:
    """Dự án của 1 reel: ghi trong clone/<key>/project.txt, chưa có thì là dự án mặc định."""
    f = CLONE / key / "project.txt"
    try:
        p = f.read_text().strip()
        return p if p in PRJ.ids() else PRJ.DEFAULT
    except Exception:
        pass
    try:  # chưa ghi: suy từ kênh của reel (kênh nằm trong danh sách đối thủ của dự án nào)
        for acc, pid in PRJ.account_map().items():
            if key.startswith(acc.replace(":", "_", 1) + "_"):
                if (CLONE / key).exists():
                    f.write_text(pid)
                return pid
    except Exception:
        pass
    return PRJ.DEFAULT


def owner(key: str) -> str:
    """Dự án đang mở của 1 reel, dùng để LỌC danh sách. Khác pid_of: reel của dự án đã cất
    (hoặc kênh không thuộc dự án nào) trả "" thay vì rơi về dự án mặc định."""
    f = CLONE / key / "project.txt"
    if f.exists():
        p = f.read_text().strip()
        return p if p in PRJ.ids() else ""
    p = pid_of(key)
    return p if (CLONE / key / "project.txt").exists() else ""


def cdir(key: str) -> Path:
    d = CLONE / key
    d.mkdir(parents=True, exist_ok=True)
    return d


def set_status(key: str, step: str, pct: float, msg: str, **extra) -> None:
    st = {"step": step, "pct": round(pct, 3), "msg": msg, "t": time.time(), **extra}
    (cdir(key) / "status.json").write_text(json.dumps(st, ensure_ascii=False))


def sh(cmd: list[str], **kw) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def probe(path: Path) -> dict:
    r = sh(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate",
            "-of", "json", str(path)])
    j = json.loads(r.stdout or "{}")
    v = next((s for s in j.get("streams", []) if s.get("codec_type") == "video"), {})
    num, den = (v.get("r_frame_rate") or "30/1").split("/")
    return {"duration": float(j.get("format", {}).get("duration", 0)), "width": v.get("width"), "height": v.get("height"),
            "fps": round(float(num) / float(den or 1), 2),
            "has_audio": any(s.get("codec_type") == "audio" for s in j.get("streams", []))}


def scene_cuts(path: Path, dur: float, min_len: float = 0.4) -> list[float]:
    """Ngưỡng tự thích nghi: reel nền đen đổi cảnh chỉ đạt điểm ~0.1, reel quay thật đạt 0.3+."""
    r = sh(["ffmpeg", "-hide_banner", "-i", str(path), "-an", "-vf",
            "scale=270:-2,select='gte(scene,0)',metadata=print:file=-", "-f", "null", "-"])
    pts = [float(x) for x in re.findall(r"pts_time:([\d.]+)", r.stdout)]
    sc = [float(x) for x in re.findall(r"scene_score=([\d.]+)", r.stdout)]
    if not sc:
        return [0.0, round(dur, 3)]
    srt = sorted(sc)
    thr = max(0.05, min(0.3, srt[int(len(srt) * 0.95)] * 12))
    cand = sorted([(t, s) for t, s in zip(pts, sc) if s >= thr], key=lambda x: -x[1])
    cuts: list[float] = []
    for t, _ in cand:  # giữ điểm mạnh nhất trong mỗi cụm
        if t >= min_len and dur - t >= min_len and all(abs(t - c) >= min_len for c in cuts):
            cuts.append(round(t, 3))
    # cảnh quá dài (> 8s) thường có 1 lần đổi bối cảnh nhẹ → cắt ở điểm mạnh nhất bên trong
    bounds = [0.0] + sorted(cuts) + [dur]
    for a, b in zip(bounds, bounds[1:]):
        if b - a > 8:
            inner = [(s, t) for t, s in zip(pts, sc) if a + 1.5 < t < b - 1.5]
            if inner and max(inner)[0] >= 0.015:
                cuts.append(round(max(inner)[1], 3))
    return [0.0] + sorted(cuts) + [round(dur, 3)]


def avg_color(path: Path, t: float) -> str:
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", str(path), "-frames:v", "1", "-vf", "scale=1:1",
                        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    b = r.stdout[:3]
    return "#%02x%02x%02x" % tuple(b) if len(b) == 3 else "#000000"


def ocr(files: list[Path], langs: str = "") -> dict[str, list[dict]]:
    """langs: ngôn ngữ nhận chữ của dự án (project.json "ocr_langs", vd "zh-Hans,en-US"); trống = Anh + Việt."""
    import os
    out: dict[str, list[dict]] = {}
    env = {**os.environ, **({"OCR_LANGS": langs} if langs else {})}
    for i in range(0, len(files), 40):
        r = sh([str(TOOLS / "ocr"), *map(str, files[i:i + 40])], env=env)
        for ln in r.stdout.splitlines():
            try:
                j = json.loads(ln)
                out[j["f"]] = [x for x in j["lines"] if x["c"] >= 0.35 and (len(x["t"].strip()) > 1 or re.search(r"[一-鿿]", x["t"]))]
            except Exception:
                pass
    return out


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def transcribe(audio: Path, d: Path) -> list[dict]:
    exe = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    if not Path(exe).exists():
        return []
    r = sh([exe, str(audio), "--model", "mlx-community/whisper-large-v3-turbo", "--output-format", "json",
            "--output-dir", str(d), "--output-name", "speech", "--condition-on-previous-text", "False"], timeout=600)
    f = d / "speech.json"
    if not f.exists():
        return []
    segs = json.loads(f.read_text()).get("segments", [])
    keep = []
    for s in segs:  # nhạc nền hay bị nhận nhầm thành lời → lọc
        if s.get("no_speech_prob", 0) > 0.55 or s.get("avg_logprob", 0) < -1.0 or s.get("compression_ratio", 0) > 2.4:
            continue
        # "you", "Thank you" lẻ loi trên nền nhạc → bỏ. Tiếng Trung/Nhật không có dấu cách: đếm theo chữ (≥ 2 chữ là giữ)
        if len(s["text"].split()) < 2 and len(re.findall(r"[\u3040-\u30ff\u4e00-\u9fff]", s["text"])) < 2:
            continue
        keep.append({"start": round(s["start"], 2), "end": round(s["end"], 2), "text": s["text"].strip()})
    return keep


def _keep_speech(segs: list[dict]) -> list[dict]:
    keep = []
    for s in segs:
        if s.get("no_speech_prob", 0) > 0.55 or s.get("avg_logprob", 0) < -1.0 or s.get("compression_ratio", 0) > 2.4:
            continue
        if len(s["text"].split()) < 2 and len(re.findall(r"[\u3040-\u30ff\u4e00-\u9fff]", s["text"])) < 2:
            continue
        keep.append({"start": round(s["start"], 2), "end": round(s["end"], 2), "text": s["text"].strip()})
    return keep


def refilter_speech(key: str) -> int:
    """Lọc lại lời thoại từ speech.json đã có (không chạy Whisper lại) → cập nhật content.json + content.md."""
    d = CLONE / key
    c = json.loads((d / "content.json").read_text())
    sp = _keep_speech(json.loads((d / "speech.json").read_text()).get("segments", []))
    if len(sp) == len(c.get("speech") or []):
        return 0
    added = len(sp) - len(c.get("speech") or [])
    c["speech"] = sp
    if sp:
        c["audio_kind"] = "có lời nói"
    try:
        c["story"] = json.loads((d / "story.json").read_text())
    except Exception:
        pass
    (d / "content.json").write_text(json.dumps(c, ensure_ascii=False, indent=1))
    (d / "content.md").write_text(to_md(c))
    return added


def extract(key: str, video: Path, meta: dict) -> dict:
    d = cdir(key)
    (d / "scenes").mkdir(exist_ok=True)
    (d / "ocr").mkdir(exist_ok=True)
    for f in (d / "scenes").glob("*.jpg"):
        f.unlink()
    set_status(key, "extract", 0.02, "Đọc thông tin video")
    info = probe(video)
    dur = info["duration"]

    set_status(key, "extract", 0.08, "Tách cảnh")
    cuts = scene_cuts(video, dur)
    scenes = []
    for i in range(len(cuts) - 1):
        a, b = cuts[i], cuts[i + 1]
        mid = (a + b) / 2
        img = d / "scenes" / f"s{i:02d}.jpg"
        sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{mid:.3f}", "-i", str(video), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "3", str(img)])
        scenes.append({"i": i, "start": a, "end": b, "len": round(b - a, 2), "thumb": f"scenes/{img.name}", "color": avg_color(video, mid)})

    set_status(key, "extract", 0.25, f"{len(scenes)} cảnh · lấy khung đọc chữ")
    step = 0.5
    for f in (d / "ocr").glob("*.jpg"):
        f.unlink()
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vf", f"fps=1/{step},scale=1080:-2", "-q:v", "2", str(d / "ocr" / "f%04d.jpg")])
    frames = sorted((d / "ocr").glob("f*.jpg"))
    set_status(key, "extract", 0.4, f"Đọc chữ trên {len(frames)} khung")
    res = ocr(frames, str(PRJ.load(pid_of(key)).get("ocr_langs") or ""))
    # dòng thời gian chữ: mỗi dòng chữ xuất hiện từ lúc nào tới lúc nào, ở đâu
    tracks: dict[str, dict] = {}
    for n, f in enumerate(frames):
        t = n * step
        for ln in res.get(str(f), []):
            k = norm(ln["t"]).lower()
            tr = tracks.get(k)
            if tr and t - tr["end"] <= step * 1.5:
                tr["end"] = round(t + step, 2)
                tr["conf"] = max(tr["conf"], ln["c"])
            else:
                if tr:  # dòng cũ đã tắt rồi hiện lại → giữ bản cũ dưới khoá khác
                    tracks[f"{k}#{tr['start']}"] = tr
                tracks[k] = {"text": norm(ln["t"]), "start": round(t, 2), "end": round(t + step, 2), "conf": ln["c"],
                             "y": round(ln["b"][1], 3), "x": round(ln["b"][0] + ln["b"][2] / 2, 3), "h": round(ln["b"][3], 3)}

    def clean(v: dict) -> bool:
        letters = sum(ch.isalpha() for ch in v["text"])
        if letters < 2 or letters / max(len(v["text"].replace(" ", "")), 1) < 0.6:
            return False  # rác OCR kiểu "01se1", "15^1"
        return v["end"] - v["start"] > step or v["conf"] >= 0.9

    allt = [v for v in tracks.values() if clean(v)]
    cover: dict[str, float] = {}
    for v in allt:
        cover[v["text"]] = cover.get(v["text"], 0) + v["end"] - v["start"]
    watermark = sorted(t for t, c in cover.items() if c >= 0.6 * dur)
    wm_words = {w.upper() for t in watermark for w in t.split() if len(w) >= 3}

    def strip_wm(s: str) -> str:  # bỏ cả bản đọc lỗi của watermark ("PIMPLY ANIMATED", "FAI SIMPLY ANIMATED")
        import difflib
        keep = [w for w in s.split() if not any(difflib.SequenceMatcher(None, w.upper().strip("[]|"), x).ratio() >= 0.75 for x in wm_words)]
        return " ".join(keep).strip(" [|")

    texts = []
    for v in allt:
        if v["text"] in watermark:
            continue
        s2 = strip_wm(v["text"]) if wm_words else v["text"]
        if sum(ch.isalpha() for ch in s2) >= 2:
            texts.append({**v, "text": s2})
    texts.sort(key=lambda v: (v["start"], v["y"]))
    for v in texts:
        v["conf"] = round(v["conf"], 2)

    # chuyển cảnh mờ dần không có điểm cắt rõ → chia theo lúc cả khối chữ đổi
    cut_ts = [s["start"] for s in scenes[1:]]
    for t0 in sorted({v["start"] for v in texts}):
        if t0 < 1.0 or dur - t0 < 1.0 or any(abs(t0 - c) < 1.5 for c in cut_ts):
            continue
        if not any(v["start"] < t0 - 0.6 and v["end"] > t0 + 0.6 for v in texts):
            cut_ts.append(t0)
    if len(cut_ts) > len(scenes) - 1:
        bounds = [0.0] + sorted(cut_ts) + [round(dur, 3)]
        scenes = []
        for i in range(len(bounds) - 1):
            a, b = bounds[i], bounds[i + 1]
            mid = (a + b) / 2
            img = d / "scenes" / f"s{i:02d}.jpg"
            sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{mid:.3f}", "-i", str(video), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "3", str(img)])
            scenes.append({"i": i, "start": round(a, 3), "end": round(b, 3), "len": round(b - a, 2), "thumb": f"scenes/{img.name}", "color": avg_color(video, mid)})
    for s in scenes:
        seen: list[str] = []
        for x in texts:
            if x["start"] < s["end"] - 0.05 and x["end"] > s["start"] + 0.05 and x["text"] not in seen:
                seen.append(x["text"])
        s["text"] = seen

    set_status(key, "extract", 0.6, "Tạo tờ xem nhanh")
    cols = 6
    n = max(1, int(dur))
    rows = (n + cols - 1) // cols
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vf", f"fps=1,scale=180:-2,tile={cols}x{rows}", "-frames:v", "1", str(d / "sheet.jpg")])

    speech: list[dict] = []
    if info["has_audio"]:
        set_status(key, "extract", 0.68, "Tách âm thanh")
        sh(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vn", "-c:a", "aac", "-b:a", "160k", str(d / "audio.m4a")])
        r = sh(["ffmpeg", "-hide_banner", "-i", str(video), "-af", "ebur128", "-f", "null", "-"])
        m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
        info["lufs"] = float(m[-1]) if m else None
        set_status(key, "extract", 0.75, "Nghe lời thoại (Whisper)")
        try:
            speech = transcribe(d / "audio.m4a", d)
        except Exception:
            speech = []
    rhythm: dict = {}
    if info["has_audio"]:
        set_status(key, "extract", 0.82, "Đo nhịp nhạc (BPM)")
        try:
            rhythm = beat_track(d / "audio.m4a", [s["start"] for s in scenes] + [dur])
        except Exception as e:
            rhythm = {"error": str(e)[:120]}
    content = {
        "rhythm": rhythm, "pace": pace(scenes, texts, dur),
        "key": key, "url": meta.get("url"), "account": meta.get("handle"), "caption": meta.get("caption") or "",
        "views": meta.get("views"), "likes": meta.get("likes"), "outlier": meta.get("outlier"),
        "video": str(video), **info, "scene_count": len(scenes), "scenes": scenes, "texts": texts, "watermark": watermark,
        "speech": speech, "audio_kind": "có lời nói" if speech else ("chỉ nhạc / hiệu ứng" if info["has_audio"] else "không có tiếng"),
        "extracted": time.strftime("%d/%m/%Y %H:%M"),
    }
    (d / "content.json").write_text(json.dumps(content, ensure_ascii=False, indent=1))
    (d / "content.md").write_text(to_md(content))
    set_status(key, "extract", 0.88, "Claude đọc câu chuyện (tóm tắt, nhịp truyện, từ khoá)")
    try:
        content["story"] = story(key)
    except Exception as e:
        content["story"] = {"error": f"{type(e).__name__}: {str(e)[:160]}"}
    (d / "content.json").write_text(json.dumps(content, ensure_ascii=False, indent=1))
    (d / "content.md").write_text(to_md(content))
    (d / "prompt.txt").write_text(make_prompt(content, d))
    set_status(key, "extracted", 1.0, f"Xong: {len(scenes)} cảnh · {len(texts)} dòng chữ · {len(speech)} câu thoại")
    return content


# ------------------------------------------------------------------ nhịp nhạc + tốc độ cắt + câu chuyện
def beat_track(audio: Path, cuts: list[float]) -> dict:
    """BPM bằng onset (spectral flux) + tự tương quan; kiểm tra cắt cảnh có rơi đúng phách không."""
    import numpy as np
    sr, hop, nfft = 11025, 256, 1024
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(audio), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"],
                         capture_output=True).stdout
    y = np.frombuffer(raw, dtype=np.float32)
    if len(y) < sr * 3:
        return {}
    win = np.hanning(nfft).astype(np.float32)
    nfr = 1 + (len(y) - nfft) // hop
    idx = np.arange(nfft)[None, :] + hop * np.arange(nfr)[:, None]
    mag = np.log1p(10 * np.abs(np.fft.rfft(y[idx] * win, axis=1)))
    flux = np.maximum(0, np.diff(mag, axis=0)).sum(axis=1)
    flux = flux - np.convolve(flux, np.ones(16) / 16, mode="same")
    flux = np.maximum(flux, 0)
    if flux.std() < 1e-6:
        return {}
    fps = sr / hop
    ac = np.correlate(flux, flux, mode="full")[len(flux) - 1:]
    lags = np.arange(len(ac))
    lo, hi = int(fps * 60 / 200), int(fps * 60 / 55)
    bpms = 60 * fps / lags[lo:hi]
    w = np.exp(-0.5 * (np.log2(bpms / 115) / 0.9) ** 2)  # ưu tiên quanh 115 BPM như các thư viện chuẩn
    score = ac[lo:hi] * w
    k = int(np.argmax(score))
    bpm = float(bpms[k])
    conf = float(ac[lo + k] / (ac[0] + 1e-9))
    period = 60 / bpm
    # pha của phách: dịch nào làm tổng onset trên lưới phách lớn nhất
    tgrid = np.arange(len(flux)) / fps
    best, phase = -1.0, 0.0
    for ph in np.linspace(0, period, 24, endpoint=False):
        bt = np.arange(ph, tgrid[-1], period)
        v = flux[np.clip((bt * fps).astype(int), 0, len(flux) - 1)].sum()
        if v > best:
            best, phase = v, ph
    beats = [round(float(b), 3) for b in np.arange(phase, tgrid[-1], period)]
    inner = cuts[1:-1]
    on = sum(1 for c in inner if min(abs(c - b) for b in beats) <= 0.09) if beats and inner else 0
    return {"bpm": round(bpm), "bpm_conf": round(min(1.0, conf * 3), 2), "beat_period": round(period, 3),
            "cuts_on_beat": f"{on}/{len(inner)}" if inner else "—", "beats": beats[:400]}


def pace(scenes: list[dict], texts: list[dict], dur: float) -> dict:
    import statistics as st
    L = [s["len"] for s in scenes]
    starts = sorted({round(x["start"], 1) for x in texts if x["start"] > 0.2})
    gaps = [b - a for a, b in zip([0.0] + starts, starts)] if starts else []
    med = st.median(L) if L else dur
    label = "rất nhanh" if med < 1.2 else "nhanh" if med < 2.5 else "vừa" if med < 5 else "chậm"
    return {"cuts_per_min": round(60 * max(0, len(L) - 1) / dur, 1) if dur else 0,
            "scene_avg": round(st.mean(L), 2) if L else None, "scene_median": round(med, 2),
            "scene_min": round(min(L), 2) if L else None, "scene_max": round(max(L), 2) if L else None,
            "text_every": round(st.median(gaps), 2) if gaps else None, "text_changes": len(starts), "label": label}


STORY_KEYS = ("tom_tat", "chu_de", "thong_diep", "cam_xuc", "nhip_truyen", "mo_ta", "tu_khoa", "kieu_hook", "cau_truc")


def story(key: str, timeout: int = 240) -> dict:
    """Claude Code (chỉ được đọc file trong thư mục reel) đọc nội dung đã bóc + tờ khung hình → phân tích câu chuyện."""
    d = cdir(key)
    pid = pid_of(key)
    prompt = PRJ.prompt("story", pid, dir=d)
    r = LLM.ask(PRJ.llm_cli(pid), prompt, d, [d], timeout=timeout)
    m = re.search(r"\{.*\}", r.stdout, re.S)
    if not m:
        raise RuntimeError(f"Claude không trả JSON: {(r.stdout or r.stderr)[:200]}")
    data = json.loads(m.group(0))
    out = {k: data.get(k) for k in STORY_KEYS}
    out["tu_khoa"] = [str(x).lower().lstrip("#").strip() for x in (out.get("tu_khoa") or []) if str(x).strip()]
    (d / "story.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    return out


def fmt_t(t: float) -> str:
    return f"{int(t // 60)}:{t % 60:04.1f}"


def to_md(c: dict) -> str:
    L: list[str] = [f"# Nội dung reel {c['key']}", "", f"- Link: {c['url']}", f"- Caption: {c['caption']}",
         f"- {c['duration']:.1f}s · {c['width']}×{c['height']} · {c['fps']} fps · âm thanh: {c['audio_kind']}",
         f"- Watermark của kênh gốc (KHÔNG đưa vào bản clone): {', '.join(c['watermark']) or 'không có'}", ""]
    st, rh, pc = c.get("story") or {}, c.get("rhythm") or {}, c.get("pace") or {}
    if st and not st.get("error"):
        L += ["## Câu chuyện", "", f"- Tóm tắt: {st.get('tom_tat')}", f"- Chủ đề: {st.get('chu_de')} · cảm xúc: {st.get('cam_xuc')}",
              f"- Thông điệp: {st.get('thong_diep')}", f"- Hook: {st.get('kieu_hook')} · khung kể: {st.get('cau_truc')}",
              f"- Từ khoá: {', '.join(st.get('tu_khoa') or [])}", f"- Mô tả gợi ý: {st.get('mo_ta')}", "", "Nhịp truyện:", ""]
        L += [f"- {fmt_t(float(b.get('start', 0)))}–{fmt_t(float(b.get('end', 0)))} **{b.get('nhip')}**: {b.get('mo_ta')}" for b in st.get("nhip_truyen") or []]
        L.append("")
    L += ["## Nhịp & tốc độ", "",
          f"- Nhạc: {str(rh.get('bpm')) + ' BPM (độ chắc ' + str(rh.get('bpm_conf')) + '), 1 phách = ' + str(rh.get('beat_period')) + 's, cắt cảnh trúng phách ' + rh.get('cuts_on_beat', '—') if rh.get('bpm') else 'không đo được'}",
          f"- Cảnh: {pc.get('label')} · trung vị {pc.get('scene_median')}s/cảnh (ngắn nhất {pc.get('scene_min')}s, dài nhất {pc.get('scene_max')}s) · {pc.get('cuts_per_min')} lần cắt/phút",
          f"- Chữ đổi: {pc.get('text_changes')} lần, trung bình {pc.get('text_every')}s đổi 1 lần", "",
          "## Cảnh", "", "| # | Thời gian | Dài | Màu nền | Chữ trên màn hình |", "|---|---|---|---|---|"]
    for s in c["scenes"]:
        L.append(f"| {s['i'] + 1} | {fmt_t(s['start'])}–{fmt_t(s['end'])} | {s['len']}s | {s['color']} | {' / '.join(s['text']) or '—'} |")
    L += ["", "## Dòng thời gian chữ", ""] + [f"- {fmt_t(x['start'])}–{fmt_t(x['end'])} (y {x['y']:.2f}): {x['text']}" for x in c["texts"]]
    if c["speech"]:
        L += ["", "## Lời thoại", ""] + [f"- {fmt_t(s['start'])}–{fmt_t(s['end'])}: {s['text']}" for s in c["speech"]]
    return "\n".join(L) + "\n"


def make_prompt(c: dict, d: Path) -> str:
    return PRJ.prompt("clone", pid_of(d.name), dir=d, tools=TOOLS, data=DATA, dur=round(c["duration"]), scene_count=c["scene_count"],
                      duration=f"{c['duration']:.1f}", audio_kind=c["audio_kind"], caption=c["caption"][:200],
                      bpm=(c.get("rhythm") or {}).get("bpm") or "?", scene_median=(c.get("pace") or {}).get("scene_median"),
                      text_every=(c.get("pace") or {}).get("text_every"), tom_tat=(c.get("story") or {}).get("tom_tat") or "",
                      scenes="\n".join(f"- Cảnh {s['i'] + 1} {fmt_t(s['start'])}–{fmt_t(s['end'])}: {' / '.join(s['text']) or '(không chữ)'}" for s in c["scenes"]))


def prompt_for(key: str) -> str:
    """Dựng lại lệnh clone từ content.json (luôn theo mẫu mới nhất)."""
    d = cdir(key)
    p = make_prompt(json.loads((d / "content.json").read_text()), d)
    (d / "prompt.txt").write_text(p)
    return p


# ------------------------------------------------------------------ tự clone (1 click): Claude Code chỉ đọc/ghi file trong thư mục reel
def _claude(key: str, prompt: str, label: str, done_msg: str) -> bool:
    """Chạy Claude Code nền trong thư mục reel (chỉ Read/Write/Edit, không shell). True nếu có film.html."""
    d = cdir(key)
    before = (d / "film.html").stat().st_mtime if (d / "film.html").exists() else 0
    t0 = time.time()
    with open(d / "clone.log", "w") as log:
        pid = pid_of(key)
        p = LLM.start_edit(PRJ.llm_cli(pid), prompt, d, [d, DATA / "fonts", PRJ.load(pid)["dir"]], log)
        while p.poll() is None:
            el = time.time() - t0
            f = d / "film.html"
            msg = label if not (f.exists() and f.stat().st_mtime > before) else "Claude đang hoàn thiện (sfx, soát lỗi)"
            set_status(key, "clone", min(0.95, 0.05 + el / 400), f"{msg} · {int(el)}s")
            time.sleep(2)
    if (d / "film.html").exists():
        set_status(key, "cloned", 1.0, done_msg.format(s=int(time.time() - t0)))
        return True
    set_status(key, "error", 1.0, f"Claude chưa dựng xong bản video (mã {p.returncode})")
    return False


# ------------------------------------------------------------------ phiên bản (lưu mọi lần clone / sửa / render để review)
KIND = {"remix": "Remix", "clone": "Tự clone", "fix": "Sửa theo góp ý", "render": "Render", "restore": "Khôi phục", "old": "Bản có sẵn"}


def _vdir(key: str) -> Path:
    v = cdir(key) / "versions"
    v.mkdir(exist_ok=True)
    return v


def versions(key: str) -> list[dict]:
    vd = CLONE / key / "versions"
    out = []
    for m in sorted(vd.glob("*/meta.json")) if vd.exists() else []:
        try:
            out.append(json.loads(m.read_text()))
        except Exception:
            pass
    return out


def _mp4tag(p: Path) -> str:
    """Clip không có film.html (karaoke…): lấy giờ sửa + cỡ MP4 làm mã phiên bản để trình duyệt tải bản mới (05/12/2026)."""
    try:
        st = p.stat(); return f"m{int(st.st_mtime)}-{st.st_size}"
    except OSError:
        return ""


def _hash(p: Path) -> str:
    import hashlib
    return hashlib.md5(p.read_bytes()).hexdigest() if p.exists() else ""


def _cp_film(src: Path, dst: Path, deeper: bool) -> None:
    """film.html dùng ../../lib.js; bản trong versions/NNN/ sâu hơn 2 cấp nên đổi đường dẫn khi chép qua lại."""
    t = src.read_text()
    t = re.sub(r"""(["'(])\.\./\.\./(?!\.\./)""", r"\1../../../../", t) if deeper else \
        re.sub(r"""(["'(])\.\./\.\./\.\./\.\./""", r"\1../../", t)
    dst.write_text(t)


def snapshot(key: str, kind: str, **meta) -> dict:
    """Chụp film.html + sfx.txt hiện tại thành 1 phiên bản mới versions/NNN/ (không bao giờ ghi đè)."""
    d = cdir(key)
    vs = versions(key)
    n = (vs[-1]["n"] + 1) if vs else 1
    vd = _vdir(key) / f"{n:03d}"
    vd.mkdir()
    if (d / "film.html").exists():
        _cp_film(d / "film.html", vd / "film.html", True)
    if (d / "sfx.txt").exists():
        shutil.copy2(d / "sfx.txt", vd / "sfx.txt")
    m = {"n": n, "t": int(time.time()), "kind": kind, "label": KIND.get(kind, kind), "film_md5": _hash(d / "film.html"),
         "mp4": None, **meta}
    (vd / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))
    return m


def _attach_mp4(key: str, mp4: Path) -> None:
    """MP4 vừa render gắn vào phiên bản có đúng film.html đó; chưa có thì tạo phiên bản mới."""
    vs = versions(key)
    h = _hash(cdir(key) / "film.html")
    m = next((v for v in reversed(vs) if v.get("film_md5") == h), None)
    if m and m.get("mp4"):  # đã render bản này rồi → giữ cả MP4 cũ, ghi bản mới thành phiên bản riêng
        m = None
    if not m:
        m = snapshot(key, "render")
    vd = _vdir(key) / f"{m['n']:03d}"
    shutil.copy2(mp4, vd / "clone.mp4")
    if (cdir(key) / "cap.js").exists():  # phụ đề + độ co bố cục của đúng bản này, để mở lại film.html của phiên bản vẫn đúng hình
        shutil.copy2(cdir(key) / "cap.js", vd / "cap.js")
    m["mp4"] = f"versions/{m['n']:03d}/clone.mp4"
    m["rendered_t"] = int(time.time())
    (vd / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))


def migrate_versions(key: str) -> None:
    """Reel clone từ trước khi có lưu phiên bản: chụp bản cũ (film.vN.html, feedback.json, film.html, MP4) vào versions/."""
    d = CLONE / key
    if not (d / "film.html").exists() or (d / "versions").exists():
        return
    fb = json.loads((d / "feedback.json").read_text()) if (d / "feedback.json").exists() else []
    for f in sorted(d.glob("film.v*.html"), key=lambda x: int(re.sub(r"\D", "", x.stem) or 0)):
        tmp = d / "film.html.cur"
        shutil.copy2(d / "film.html", tmp)
        shutil.copy2(f, d / "film.html")
        snapshot(key, "old", note=f"Bản trước góp ý {f.stem[6:]}")
        shutil.move(tmp, d / "film.html")
        f.unlink()
    last = fb[-1] if fb else {}
    m = snapshot(key, "fix" if fb else "old", feedback=last.get("text"), reply=last.get("reply"))
    mp4 = d / f"{key}_clone.mp4"
    if mp4.exists():
        vd = d / "versions" / f"{m['n']:03d}"
        shutil.copy2(mp4, vd / "clone.mp4")
        m["mp4"] = f"versions/{m['n']:03d}/clone.mp4"
        (vd / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))


def current_version(key: str) -> int:
    cur = _hash(cdir(key) / "film.html")
    return max([m["n"] for m in versions(key) if m.get("film_md5") == cur] or [0])


def delete_version(key: str, n: int) -> dict:
    """Xoá hẳn 1 phiên bản cũ (thư mục versions/NNN). Không xoá được bản đang dùng."""
    if n == current_version(key):
        raise ValueError("Đây là bản đang dùng, khôi phục bản khác trước rồi mới xoá")
    vd = _vdir(key) / f"{n:03d}"
    if not vd.exists():
        raise FileNotFoundError(f"Không có phiên bản {n}")
    shutil.rmtree(vd)
    return {"ok": True}


def restore(key: str, n: int) -> dict:
    d = cdir(key)
    vd = _vdir(key) / f"{n:03d}"
    if not (vd / "film.html").exists():
        raise FileNotFoundError(f"Không có phiên bản {n}")
    _cp_film(vd / "film.html", d / "film.html", False)
    if (vd / "sfx.txt").exists():
        shutil.copy2(vd / "sfx.txt", d / "sfx.txt")
    if (vd / "clone.mp4").exists():
        shutil.copy2(vd / "clone.mp4", d / f"{key}_clone.mp4")
        try:
            import reel_cover
            reel_cover.restamp(key)
        except Exception as e:
            print("reel_cover:", e)
    else:
        (d / f"{key}_clone.mp4").unlink(missing_ok=True)
    m = snapshot(key, "restore", note=f"Khôi phục từ v{n}")
    if (vd / "clone.mp4").exists():
        shutil.copy2(vd / "clone.mp4", _vdir(key) / f"{m['n']:03d}" / "clone.mp4")
        m["mp4"] = f"versions/{m['n']:03d}/clone.mp4"
        (_vdir(key) / f"{m['n']:03d}" / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))
    set_status(key, "cloned", 1.0, f"Đã khôi phục phiên bản v{n}")
    return m


def _reply(key: str) -> str:
    f = cdir(key) / "clone.log"
    return f.read_text(errors="ignore").strip()[-1500:] if f.exists() else ""


def formats(pid: str) -> list[dict]:
    """Dạng video của dự án (project.json → formats): mỗi dạng trỏ tới 1 file skill."""
    return PRJ.load(pid).get("formats") or []


def format_of(key: str) -> str:
    f = cdir(key) / "format.txt"
    return f.read_text().strip() if f.exists() else ""


def format_note(key: str, fmt: str = "") -> str:
    """Câu dặn gắn cuối prompt (dựng, soát, sửa, lời đọc) để máy làm theo skill của dạng video đã chọn."""
    pid = pid_of(key)
    fm = next((x for x in formats(pid) if x["id"] == (fmt or format_of(key))), None)
    if not fm:
        return ""
    if not fm.get("skill"):   # 11/12: dạng chưa có file hướng dẫn riêng → chỉ ghi tên dạng, đừng chết KeyError
        return f"\n\nDẠNG VIDEO: {fm['name']}.\n"
    return (f"\n\nDẠNG VIDEO: {fm['name']}. Đọc {PRJ.load(pid)['dir'] / fm['skill']} trước khi làm; "
            "chỗ nào file đó mâu thuẫn với lệnh ở trên (cảnh mở, cách viết film / mốc giây, khung kể của concept) thì làm theo file đó. "
            "THỨ BẬC khi các luật vênh nhau: góp ý lần này của anh > GÓP Ý CHUNG của dự án > file dạng video này > concept.md > luật đăng bài / lề an toàn > lệnh nền ở trên.\n")


def auto_clone(key: str, fmt: str = "") -> None:
    d = cdir(key)
    try:  # lời đọc của bản remix không dùng cho bản clone sát gốc → bỏ để soát lại từ lời reel gốc
        if json.loads((d / "voice.json").read_text()).get("src") == "remix":
            (d / "voice.json").unlink()
    except Exception:
        pass
    migrate_versions(key)
    note = format_note(key, fmt)
    if note:
        new = fmt or format_of(key)
        if new != format_of(key) or next((x for x in formats(pid_of(key)) if x["id"] == new), {}).get("voice") == "film":
            (d / "voice.json").unlink(missing_ok=True)  # đổi dạng video, hoặc dạng có lời đọc theo film: lời cũ không còn khớp film mới
        (d / "format.txt").write_text(new)
    prompt = prompt_for(key) + PRJ.prompt("clone_auto", pid_of(key)) + note
    (d / "film.html").unlink(missing_ok=True)  # bản cũ đã nằm trong versions/
    (d / "feedback.json").unlink(missing_ok=True)
    if _claude(key, prompt, "Claude đang viết film.html", "Xong bản clone HTML sau {s}s: xem thử bên dưới rồi bấm Render"):
        qa_pass(key)
        snapshot(key, "clone", reply=_reply(key))
        set_status(key, "cloned", 1.0, "Xong bản clone (đã soát hình): xem thử rồi bấm Render")


# ------------------------------------------------------------------ REMIX theo playbook + phản diện (chuẩn từng yếu tố)
# Số liệu: 169 reel / 17 kênh (13/11/2026). "trong kênh" = lượt xem ÷ trung vị của chính kênh đó (loại hiệu ứng kênh to).
SPEC = (PRJ.load()["dir"] / PRJ.load()["spec"]).read_text()  # luật remix nằm ở projects/<id>/spec.md


def remix_ideas(key: str, timeout: int = 300) -> list[dict]:
    """Claude đọc reel gốc + chuẩn remix → 3 ý tưởng remix có phản diện (chưa vẽ gì)."""
    d = cdir(key)
    set_status(key, "ideas", 0.1, "Claude đang nghĩ 3 ý tưởng remix")
    used = []  # ẩn dụ đã dùng ở reel khác → cấm lặp
    for f in CLONE.glob("*/ideas.json"):
        if f.parent.name != key and pid_of(f.parent.name) == pid_of(key):
            try:
                used += [i.get("ten", "") for i in json.loads(f.read_text()).get("ideas", [])]
            except Exception:
                pass
    used = ", ".join(sorted({u for u in used if u}))[:1500] or "(chưa có)"
    pid = pid_of(key)
    prompt = PRJ.prompt("ideas", pid, dir=d, used=used)
    r = LLM.ask(PRJ.llm_cli(pid), prompt, d, [d], timeout=timeout)
    m = re.search(r"\{.*\}", r.stdout, re.S)
    if not m:
        set_status(key, "error", 1.0, f"Claude không trả ý tưởng: {(r.stdout or r.stderr)[:200]}")
        return []
    js = json.loads(m.group(0))
    ideas = js.get("ideas") or []
    (d / "ideas.json").write_text(json.dumps({"t": int(time.time()), "goc": js.get("goc"), "ideas": ideas}, ensure_ascii=False, indent=1))
    set_status(key, "ideas_ready", 1.0, "Có 3 ý tưởng remix: chọn 1 để Claude dựng phim")
    return ideas


def remove_idea(key: str, i: int | None) -> dict:
    """Xoá 1 gợi ý (i) hoặc tất cả (i=None). Ý đã xoá cũng không còn bị tính là "đã dùng" ở reel khác."""
    f = CLONE / key / "ideas.json"
    if not f.exists():
        return {"ok": True, "ideas": []}
    js = json.loads(f.read_text())
    ideas = js.get("ideas", [])
    if i is None:
        f.unlink()
        ideas = []
    else:
        if 0 <= i < len(ideas):
            ideas.pop(i)
        js["ideas"] = ideas
        if ideas:
            f.write_text(json.dumps(js, ensure_ascii=False, indent=1))
        else:
            f.unlink()
    st = CLONE / key / "status.json"
    try:
        s = json.loads(st.read_text())
        if not ideas and s.get("step") == "ideas_ready":
            set_status(key, "extracted", 1.0, "Đã xoá gợi ý")
    except Exception:
        pass
    return {"ok": True, "ideas": ideas}


def ideas_of(key: str) -> list[dict]:
    f = CLONE / key / "ideas.json"
    return json.loads(f.read_text()).get("ideas", []) if f.exists() else []


def qa_pass(key: str, focus: str = "") -> None:
    """Soát hình: chụp khung hình thật của film.html → ghép 1 tờ → Claude XEM ảnh và sửa (không còn viết mù)."""
    d = cdir(key)
    film = d / "film.html"
    ra_prep(key)
    src = film.read_text()
    m = re.search(r"const\s+DUR\s*=\s*([\d.]+)", src)
    dur = float(m.group(1)) if m else 30.0
    qa = d / "qa"
    shutil.rmtree(qa, ignore_errors=True)
    times = [0.3, 0.9] + [round(dur * k / 10, 2) for k in range(1, 10)] + [round(dur - 0.5, 2)]
    set_status(key, "clone", 0.9, "Chụp 12 khung để Claude soát")
    r = sh(["node", str(TOOLS / "shots.cjs"), str(film), str(qa), "pick", *map(str, times)], timeout=300)
    errs = "\n".join(l for l in (r.stdout + r.stderr).splitlines() if "PAGEERR" in l or "CONSOLE" in l)[:1500]
    shots = sorted(qa.glob("t*.jpg"), key=lambda f: float(f.stem[1:])) if qa.exists() else []
    if not shots and not errs:
        return
    if shots:  # tờ 6×2, mỗi ô 300px, ghi giây
        sh(["ffmpeg", "-v", "error", "-y", "-pattern_type", "glob", "-i", str(qa / "t*.jpg"),
            "-vf", "scale=300:-1,tile=6x2:padding=6:color=0x333333", "-frames:v", "1", str(d / "qa_sheet.jpg")])
    order = ", ".join(f"{float(f.stem[1:]):g}s" for f in shots)
    prompt = PRJ.prompt("qa", pid_of(key), order=order, errs=errs or "không có", focus=("Góp ý cần kiểm lại: " + focus) if focus else "") + format_note(key)
    log = (d / "clone.log").read_text(errors="ignore") if (d / "clone.log").exists() else ""
    _claude(key, prompt, "Claude đang xem ảnh chụp để soát lỗi", "Đã soát hình sau {s}s")
    qa_log = (d / "clone.log").read_text(errors="ignore")
    (d / "clone.log").write_text(log + "\n\n--- SOÁT HÌNH ---\n" + qa_log)
    # Chốt cú pháp (22/11/2026): bước soát từng chèn chú thích // GIỮA dòng code, nuốt mất phần sau ("X.restore(); }", phần tử mảng)
    # → film hỏng, bước xuất báo "drawAt is not defined" (#2, #34). Hỏng thì cho Claude sửa đúng lỗi 1 lần; vẫn hỏng thì trả về bản trước khi soát.
    bad = js_syntax(film)
    if bad:
        _claude(key, f"film.html vừa sửa bị LỖI CÚ PHÁP JavaScript, trình duyệt không chạy được:\n{bad}\n"
                     "Chỉ sửa đúng lỗi cú pháp này (thường là chú thích // nằm giữa dòng nuốt mất code phía sau: tách phần code ra dòng mới). "
                     "Không đổi gì khác. Chú thích // chỉ được nằm ở CUỐI dòng sau toàn bộ code, hoặc trên dòng riêng.",
                "Sửa lỗi cú pháp film sau bước soát", "Đã sửa cú pháp sau {s}s")
        if js_syntax(film):
            film.write_text(src)
            print("qa_pass: film hỏng cú pháp sau soát, trả về bản trước soát:", key, flush=True)
    ra_prep(key)  # Claude có thể vừa sửa bài học: xếp lại thời gian, soát lại chữ


def js_syntax(film: Path) -> str:
    """Kiểm cú pháp khối <script> cuối của film.html bằng node (không chạy). Trả "" nếu ổn, hoặc dòng lỗi."""
    js = (
        "const s=require('fs').readFileSync(process.argv[1],'utf8');const m=s.match(/<script>([\\s\\S]*?)<\\/script>/g)||[];"
        "if(!m.length)process.exit(0);try{new (require('vm').Script)(m[m.length-1].replace(/<\\/?script>/g,''),{filename:'film.js'})}"
        "catch(e){console.log(e.stack.split('\\n').slice(0,3).join(' | '));process.exit(1)}"
    )
    try:
        r = subprocess.run(["node", "-e", js, str(film)], capture_output=True, text=True, timeout=30)
        return "" if r.returncode == 0 else (r.stdout or r.stderr).strip()[:600] or "lỗi cú pháp"
    except Exception:
        return ""


def ra_prep(key: str) -> None:
    """Bài read-along (film có khối lesson): sửa pinyin sai rõ ràng, xếp dòng thời gian theo giọng (hoặc ước lượng), rồi soát chữ → zh_check.json.
    Bài dạng khác của dự án tiếng Trung: chỉ soát chữ. Lỗi ở đây không được làm hỏng bước dựng."""
    d = cdir(key)
    try:
        if "zh" not in ((PRJ.load(pid_of(key)).get("voice") or {}).get("script") or ""):
            return
        import readalong
        import zh_check
        if readalong.is_ra((d / "film.html").read_text()):
            zh_check.fix_lesson(d)
            readalong.sync(d)
        zh_check.check(d)
    except Exception as e:  # noqa: BLE001
        print("ra_prep lỗi:", key, e, flush=True)
        try:
            (d / "zh_check.json").write_text(json.dumps({"ok": False, "issues": [{"loai": "lesson", "muc": "sai", "msg": str(e)[:300]}]}, ensure_ascii=False))
        except Exception:
            pass


def remix(key: str, idx: int) -> bool:
    d = cdir(key)
    ideas = ideas_of(key)
    if not (0 <= idx < len(ideas)):
        raise ValueError("Chưa có ý tưởng này: bấm 'Gợi ý 3 ý tưởng remix' trước")
    idea = ideas[idx]
    migrate_versions(key)
    dur = idea.get("dur") or 37.5
    prompt = PRJ.prompt("remix", pid_of(key), idea=json.dumps(idea, ensure_ascii=False, indent=1), data=DATA, dur=dur)
    _pc = PRJ.load(pid_of(key))
    if (_pc.get("render") or {}).get("music_default") == "voice" and "voice.json" not in prompt:  # dự án có giọng đọc: remix viết luôn lời
        prompt += ("\nViết voice.json (BẮT BUỘC, reel của dự án này có giọng đọc): {\"src\": \"remix\", \"voice\": [{\"start\": giây, \"end\": giây, \"text\": \"câu đọc\"}], \"sua\": []}. "
                   + SCRIPT_LANG.get(voice_cfg(pid_of(key)).get("script"), "") +
                   " Mỗi câu ≤ 12 giây, không chồng nhau, cách nhau ≥ 0,4 giây, câu cuối kết thúc trước DUR − 1; số viết bằng chữ, không emoji. "
                   "film.html phải khớp voice.json: hình/chữ của câu nào hiện đúng \"start\" của câu đó.\n")
    _end = ((_pc.get("voice") or {}).get("end_line") or "").strip()
    if _end and (_pc.get("render") or {}).get("music_default") == "voice":  # 22/11/2026: câu cuối cố định của dự án, máy từng bỏ quên
        prompt += f"\nCÂU CUỐI của voice.json BẮT BUỘC đúng nguyên văn: \"{_end}\" (đọc trên outro; chừa đủ chỗ trước DUR). Không câu nào khác sau nó.\n"
    if (d / "film.html").exists() and not versions(key):
        snapshot(key, "old", note="Bản trước khi remix")
    (d / "film.html").unlink(missing_ok=True)
    (d / "format.txt").unlink(missing_ok=True)  # remix không theo dạng video: bỏ để bước soát / lời đọc không áp nhầm skill của bản clone cũ
    (d / "feedback.json").unlink(missing_ok=True)
    ok = _claude(key, prompt, f"Claude đang dựng remix “{idea.get('ten', '')}”", "Đã dựng remix sau {s}s")
    if not ok:
        return False
    reply = _reply(key)
    qa_pass(key)
    snapshot(key, "remix", idea=idea.get("ten"), reply=reply + "\n\n--- Soát hình ---\n" + _reply(key).split("--- SOÁT HÌNH ---")[-1].strip())
    set_status(key, "cloned", 1.0, "Xong remix (đã soát hình): xem thử rồi bấm Render")
    return True


def used_info(key: str) -> dict | None:
    f = CLONE / key / "used.json"
    try:
        return json.loads(f.read_text())
    except Exception:
        return None


def set_used(key: str, on: bool, note: str = "") -> dict:
    """Đánh dấu bản clone đã đăng lên fanpage → trạng thái "Đã dùng". Ghi kèm phiên bản MP4 đang dùng."""
    f = cdir(key) / "used.json"
    if not on:
        f.unlink(missing_ok=True)
        return {"ok": True, "used": None}
    vs = versions(key)
    cur = _hash(cdir(key) / "film.html")
    n = max([m["n"] for m in vs if m.get("film_md5") == cur and m.get("mp4")] or [0])
    info = {"t": int(time.time()), "version": n or None, "audio": music_info(key), "note": note}
    f.write_text(json.dumps(info, ensure_ascii=False))
    return {"ok": True, "used": info}


def approved_info(key: str) -> dict | None:
    """Đã duyệt (nghe / xem MP4 thấy ổn) → "Chờ đăng". Film bị sửa hay dựng lại sau đó thì hết hiệu lực, reel quay về "Chờ duyệt"."""
    try:
        a = json.loads((CLONE / key / "approved.json").read_text())
    except Exception:
        return None
    return a if a.get("md5") == _hash(CLONE / key / "film.html") else None


def approved_stale(key: str) -> dict | None:
    """Đã từng duyệt nhưng film bị sửa / dựng lại sau đó → bản mới cần duyệt lại (để trang báo rõ thay vì lặng lẽ mất duyệt)."""
    try:
        a = json.loads((CLONE / key / "approved.json").read_text())
    except Exception:
        return None
    return None if a.get("md5") == _hash(CLONE / key / "film.html") else {"t": a.get("t"), "version": a.get("version")}


def gate_info(key: str) -> dict | None:
    """Kết quả máy soát (tools/gate.py → gate.json) của MP4 hiện tại. MP4 xuất lại sau lần soát thì coi như chưa soát."""
    d = CLONE / key
    try:
        g = json.loads((d / "gate.json").read_text())
    except Exception:
        return None
    mp4 = d / f"{key}_clone.mp4"
    if not mp4.exists() or (g.get("t") or 0) < mp4.stat().st_mtime - 120:
        return None
    out = []
    for s in g.get("issues") or []:   # gắn mốc để trang bấm vào là tua tới: "giây 3.2" → at, "câu 10" → line (trang tra giờ từ lời đọc)
        it = {"text": s, "level": "nghi" if re.search(r"\(xem lại\)|chưa chắc|nghe lại", s) else "sai"}
        m = re.search(r"giây\s+([\d.]+)", s)
        if m:
            it["at"] = float(m.group(1))
        m = re.search(r"câu\s+(\d+)", s)
        if m:
            it["line"] = int(m.group(1))
        out.append(it)
    return {"ok": bool(g.get("ok")), "issues": out, "t": g.get("t")}


def _sched(key: str) -> dict | None:
    if not (CLONE / key / "schedule.json").exists():
        return None
    import schedule
    return schedule.summary(key)


def gate_diff(key: str) -> dict | None:
    """Sau khi bấm Điều chỉnh / sửa theo góp ý: so điểm soát bản trước (gate.prev.json) với bản mới → đã hết / còn / phát sinh."""
    d = CLONE / key
    cur = gate_info(key)
    try:
        prev = json.loads((d / "gate.prev.json").read_text())
    except Exception:
        return None
    if not cur or (cur.get("t") or 0) <= (prev.get("t") or 0):
        return None   # bản mới chưa soát xong
    norm = lambda s: re.sub(r"\d+(\.\d+)?", "#", s)   # "câu 10" và "câu 11" coi là cùng loại lỗi
    a, b = [norm(s) for s in prev.get("issues") or []], [norm(x["text"]) for x in cur["issues"]]
    return {"before": len(a), "fixed": sum(1 for x in a if x not in b), "left": [x["text"] for x in cur["issues"] if norm(x["text"]) in a],
            "new": [x["text"] for x in cur["issues"] if norm(x["text"]) not in a], "t": cur.get("t")}


def set_approved(key: str, on: bool) -> dict:
    f = cdir(key) / "approved.json"
    if not on:
        f.unlink(missing_ok=True)
        return {"ok": True, "approved": None}
    if not (cdir(key) / f"{key}_clone.mp4").exists():
        raise ValueError("Chưa có MP4 để duyệt")
    info = {"t": int(time.time()), "md5": _hash(cdir(key) / "film.html"), "version": current_version(key) or None}
    # ghi file tạm rồi thay: thư mục đồng bộ iCloud có lúc biến file thành bản giữ chỗ (dataless) → ghi đè thẳng báo
    # "Resource deadlock avoided" (gặp 23/11/2026 khi duyệt clip karaoke); thay cả file thì không bị
    tmp = f.with_name(f"approved.{os.getpid()}.{time.time_ns()}.tmp")
    tmp.write_text(json.dumps(info, ensure_ascii=False)); os.replace(tmp, f)
    return {"ok": True, "approved": info}


def feedback_list(key: str) -> list[dict]:
    f = CLONE / key / "feedback.json"
    return json.loads(f.read_text()) if f.exists() else []


def revise(key: str, feedback: str) -> bool:
    """Sửa film.html hiện có theo góp ý của anh. Bản trước và bản sau đều nằm trong versions/."""
    d = cdir(key)
    film = d / "film.html"
    if not film.exists():
        raise FileNotFoundError("Chưa có film.html: bấm Tự clone trước")
    migrate_versions(key)
    vs = versions(key)
    if not vs or vs[-1].get("film_md5") != _hash(film):
        snapshot(key, "old", note="Bản trước khi góp ý")
    prev = versions(key)[-1]["n"]
    hist = feedback_list(key)
    n = len(hist) + 1
    hist.append({"n": n, "t": int(time.time()), "text": feedback.strip()})
    (d / "feedback.json").write_text(json.dumps(hist, ensure_ascii=False, indent=1))
    old = "\n".join(f"- Lần {h['n']}: {h['text']}" for h in hist[:-1]) or "(chưa có)"
    prompt = PRJ.prompt("fix", pid_of(key), n=n, feedback=feedback.strip(), old=old) + format_note(key)
    ok = _claude(key, prompt, f"Claude đang sửa theo góp ý lần {n}", "Đã sửa theo góp ý sau {s}s")
    if ok:
        qa_pass(key, focus=feedback.strip())
    hist[-1]["reply"] = _reply(key)
    (d / "feedback.json").write_text(json.dumps(hist, ensure_ascii=False, indent=1))
    if ok:
        snapshot(key, "fix", feedback=feedback.strip(), reply=hist[-1]["reply"], parent=prev)
    else:  # Claude hỏng thì trả lại bản trước
        _cp_film(_vdir(key) / f"{prev:03d}" / "film.html", film, False)
    return ok


# ------------------------------------------------------------------ render
SFX = {
    "drone": ("aevalsrc='0.5*sin(2*PI*55*t)+0.3*sin(2*PI*82.4*t)*sin(2*PI*0.25*t)':d={d},afade=in:d=1,afade=out:st={d0}:d=1", 0.3),
    "thunder": ("anoisesrc=c=brown:d=1.4:a=0.9,lowpass=f=300,afade=in:d=0.02,afade=out:st=0.1:d=1.3", 0.9),
    "whisper": ("anoisesrc=c=pink:d=1.6:a=0.5,bandpass=f=1400:w=1000,lowpass=f=3000,afade=in:d=0.4,afade=out:st=0.7:d=0.9", 0.4),
    "whoosh": ("aevalsrc='sin(2*PI*(520*t-450*t*t))*sin(PI*t/0.4)*sin(PI*t/0.4)':d=0.4,lowpass=f=1200", 0.28),
    "thud": ("aevalsrc='sin(2*PI*55*t)*exp(-7*t)':d=0.7", 0.9),
    "tick": ("aevalsrc='sin(2*PI*1200*t)*exp(-40*t)':d=0.12", 0.35),
    "chime": ("aevalsrc='(sin(2*PI*660*t)+0.6*sin(2*PI*990*t)+0.4*sin(2*PI*1320*t))*exp(-3*t)':d=1.4", 0.3),
    "low": ("aevalsrc='sin(2*PI*98*t)*exp(-4*t)+0.4*sin(2*PI*92*t)*exp(-4*t)':d=0.9", 0.5),
    "glass": ("aevalsrc='(sin(2*PI*2093*t)+0.7*sin(2*PI*2637*t)+0.5*sin(2*PI*3136*t)+0.35*sin(2*PI*3951*t))*exp(-5*t)':d=1.2", 0.22),
    "pad": ("aevalsrc='0.3*(sin(2*PI*261.6*t)+sin(2*PI*329.6*t)+sin(2*PI*392*t)+0.5*sin(2*PI*523.2*t))':d=3.5,afade=in:d=1,afade=out:st=2:d=1.5", 0.5),
    "rumble": ("anoisesrc=c=brown:d=1.2:a=0.8,lowpass=f=180,afade=in:d=0.3,afade=out:st=0.6:d=0.6", 0.6),
    "pluck": ("aevalsrc='sin(2*PI*{f}*t)*exp(-7*t)':d=0.5", 0.35),
}


def build_sfx(events: list[str], dur: float, out: Path) -> None:
    args, parts = [], []
    for e in events:
        p = e.strip().split(":")
        if len(p) < 2 or p[0] not in SFX:
            continue
        k, t = p[0], float(p[1])
        src, vol = SFX[k]
        if k == "drone":
            src = src.format(d=dur, d0=max(dur - 1, 0)); t = 0
        args += ["-f", "lavfi", "-i", src.format(f=p[2] if len(p) > 2 else "523")]
        i = len(parts); ms = int(t * 1000)
        parts.append(f"[{i}:a]volume={vol},aformat=channel_layouts=stereo,adelay={ms}|{ms}[a{i}]")
    if not parts:
        events = [f"drone:{dur}"]
        return build_sfx(events, dur, out)
    g = ";".join(parts) + ";" + "".join(f"[a{i}]" for i in range(len(parts))) + \
        f"amix=inputs={len(parts)}:normalize=0,lowpass=f=5500,apad=whole_dur={dur},atrim=0:{dur},loudnorm=I=-14:TP=-1.5[o]"
    # -t: chặn cứng độ dài (apad không giới hạn có lúc làm ffmpeg chạy mãi)
    r = sh(["ffmpeg", "-v", "error", "-y", *args, "-filter_complex", g, "-map", "[o]", "-t", f"{dur}", "-ar", "48000", str(out)])
    if r.returncode:
        raise RuntimeError(r.stderr[-400:])


MUSIC_SRC = {"code": "nhạc code", "orig": "nhạc gốc", "none": "chỉ SFX", "voice": "giọng mới"}
TTS_PY = ROOT / ".venv-tts" / "bin" / "python"
SECRETS = DATA / ".secrets.json"  # khoá API dùng chung mọi dự án, chỉ nằm trên máy này (không ghi vào project.json)
VI_PY = ROOT / ".venv-vi" / "bin" / "python"
VOICES = ROOT / "voices"  # giọng clone cho OmniVoice: voices/<mã>/ref.wav + ref.txt + name.txt
OV_DESIGN = [("female, young adult", "Nữ trẻ"), ("female, middle-aged, low pitch", "Nữ trung niên, trầm"), ("female, young adult, high pitch", "Nữ trẻ, giọng cao"),
             ("male, young adult", "Nam trẻ"), ("male, middle-aged, low pitch", "Nam trung niên, trầm"), ("male, elderly, low pitch", "Nam lớn tuổi")]
EL_VI = [  # giọng tiếng Việt chọn sẵn trên ElevenLabs (xem 14/11/2026); giọng thư viện phải bấm "Add to My Voices" trong ElevenLabs trước khi gọi qua API
    ("ObhtJZSfI8Ps4i8lwyVx", "Minh Sơn · nam Bắc · thuyết minh, review công nghệ"),
    ("PByMyr3Vmu5rbA8GcJps", "BinhVV · nam Bắc · giảng dạy, tự tin"),
    ("1spX5aWUTJxCVTQHaBi1", "Dũng Anda · nam Bắc · trầm ấm"),
    ("PLYUX3PLjYrBi89RORwo", "Ben Tong · nam Sài Gòn · gần gũi, kể chuyện"),
    ("UsgbMVmY3U59ijwK5mdh", "Triệu Dương · nam trẻ miền Nam · nhẹ"),
    ("5yEPTrA0uAhZsBEhHjfi", "Chi · nữ Bắc trẻ · mạng xã hội, tự nhiên"),
    ("jlF8iBnNc6M1ZP5hRcRw", "Clara Trần · nữ giọng chuẩn · năng lượng, giáo dục"),
    ("zIusdI28yOZPwIBus0aI", "Bé Hồng Ân · nữ miền Nam trẻ · đời thường"),
    ("X0V9HEDEuaVhVqzVPUKM", "Giang Xì Gòn · nữ miền Nam · chuyên nghiệp"),
    ("FRYq6nepIbR0lbu7Lus4", "Anh Thư · nữ miền Nam · quảng cáo (hợp model turbo v2.5)"),
    ("foH7s9fX31wFFH2yqrFa", "Huyền · nữ Đà Nẵng · rõ, dễ nghe mọi miền"),
]


def voice_options() -> dict:
    """Danh sách giọng cho ⚙ Quản lý."""
    clones = []
    if VOICES.exists():
        for v in sorted(VOICES.iterdir()):
            if (v / "ref.wav").exists() and (v / "ref.txt").exists():
                nm = (v / "name.txt").read_text().strip() if (v / "name.txt").exists() else v.name
                clones.append([v.name, nm])
    return {"omnivoice": clones + [[k, n + " (giọng máy tự tạo)"] for k, n in OV_DESIGN], "elevenlabs_vi": [list(x) for x in EL_VI],
            "has_qwen": TTS_PY.exists(), "has_omni": VI_PY.exists()}


VOICE_DEFAULT = {"ov_voice": "female, young adult", "engine": "qwen", "speaker": "serena", "lang": "auto", "instruct": "", "music": 0.07,
                 "el_voice": "", "el_model": "eleven_v3", "script": "keep"}
SCRIPT_LANG = {  # ngôn ngữ lời đọc → luật chèn vào prompt soát lời / viết lời
    "keep": "Giữ nguyên ngôn ngữ của reel gốc; KHÔNG dịch.",
    "vi": "Lời đọc bằng TIẾNG VIỆT đời thường. Reel gốc nói tiếng khác thì chuyển ý sang tiếng Việt tự nhiên, dài tương đương để vừa mốc thời gian.",
    "en": "Lời đọc bằng TIẾNG ANH tự nhiên, câu ngắn. Reel gốc nói tiếng khác thì chuyển ý sang tiếng Anh, dài tương đương để vừa mốc thời gian.",
    "en+vi": "Lời giảng bằng TIẾNG ANH tự nhiên, câu ngắn, nói với người nói tiếng Anh đang học tiếng Việt. Từ và câu TIẾNG VIỆT đang dạy thì giữ nguyên, viết đủ dấu, mỗi câu lời đọc có tối đa 1–2 cụm tiếng Việt và lặp lại cụm đó ít nhất một lần để người xem nghe kịp. KHÔNG giảng bằng tiếng Việt. BẮT BUỘC bọc MỌI từ và cụm tiếng Việt trong lời đọc bằng dấu «…» (vd: Say «chào anh» to a man a bit older.) (phần trong «…» máy đọc bằng giọng tiếng Việt; cả bài, kể cả lời giảng tiếng Anh, là giọng clone); không để từ tiếng Việt nào nằm ngoài «…», không bọc từ tiếng Anh.",
    "en+zh": "Phần tiếng Trung giữ nguyên (viết chữ Hán). Phần giảng giải bằng TIẾNG ANH: reel gốc giảng bằng tiếng Anh thì giữ nguyên, giảng bằng tiếng Việt hoặc tiếng khác thì chuyển ý sang tiếng Anh tự nhiên, dài tương đương.",
}


def secret(name: str) -> str:
    try:
        return str(json.loads(SECRETS.read_text()).get(name) or "")
    except Exception:
        return ""


def set_secret(name: str, value: str) -> None:
    try:
        cur = json.loads(SECRETS.read_text())
    except Exception:
        cur = {}
    cur[name] = value.strip()
    SECRETS.write_text(json.dumps(cur))
    SECRETS.chmod(0o600)


def voice_cfg(pid: str) -> dict:
    """Cấu hình giọng đọc của dự án, đã điền mặc định. engine: qwen (local, miễn phí, không tiếng Việt) | elevenlabs (cloud, tốn credit)."""
    return {**VOICE_DEFAULT, **(PRJ.load(pid).get("voice") or {})}


def _voice_cmd(vc: dict) -> tuple[list[str], dict]:
    """→ (lệnh chạy voice_tts.py chưa có tham số bài, biến môi trường). Kiểm tra cấu hình trước khi tốn thời gian."""
    import os
    env = dict(os.environ)
    if vc["engine"] == "elevenlabs":
        if not secret("elevenlabs_key"):
            raise RuntimeError("Chưa nhập khoá API ElevenLabs: vào ⚙ Quản lý → Giọng đọc")
        if not vc.get("el_voice"):
            raise RuntimeError("Chưa nhập Voice ID ElevenLabs: vào ⚙ Quản lý → Giọng đọc")
        env["ELEVENLABS_API_KEY"] = secret("elevenlabs_key")
        py = str(TTS_PY) if TTS_PY.exists() else sys.executable
        return [py, str(TOOLS / "voice_tts.py"), "--engine", "elevenlabs", "--el-voice", vc["el_voice"], "--el-model", vc.get("el_model") or "eleven_v3"] + \
            (["--check-lang", vc["script"]] if vc.get("script") in ("vi", "en") else []), env
    if not TTS_PY.exists():
        raise RuntimeError("Máy này chưa cài Qwen3-TTS (.venv-tts): đổi máy đọc sang ElevenLabs trong ⚙ Quản lý, hoặc cài Qwen3")
    if vc["engine"] == "omnivoice":
        if not VI_PY.exists():
            raise RuntimeError("Máy này chưa cài OmniVoice (.venv-vi): đổi máy đọc trong ⚙ Quản lý")
        return [str(TTS_PY), str(TOOLS / "voice_tts.py"), "--engine", "omnivoice", "--ov-voice", vc.get("ov_voice") or "female, young adult"] + \
            (["--check-lang", vc["script"]] if vc.get("script") in ("vi", "en") else []), env
    if vc.get("script") == "en+vi":   # giọng clone OmniVoice đọc cả bài (tiếng Anh + cụm «…»)
        if not VI_PY.exists():
            raise RuntimeError("Máy này chưa cài OmniVoice (.venv-vi) để đọc phần tiếng Việt")
        sp = vc.get("speaker") if vc.get("speaker") in ("ryan", "aiden") else "ryan"
        return [str(TTS_PY), str(TOOLS / "voice_tts.py"), "--engine", "qwen", "--speaker", sp, "--lang", "english", "--mix-vi", vc.get("ov_voice") or "female, young adult"], env
    if "vi" in (vc.get("script") or ""):
        raise RuntimeError("Qwen3 không đọc được tiếng Việt: vào ⚙ Quản lý đổi máy đọc sang OmniVoice (local) hoặc ElevenLabs")
    return [str(TTS_PY), str(TOOLS / "voice_tts.py"), "--engine", "qwen", "--speaker", vc.get("speaker") or "serena", "--lang", vc.get("lang") or "auto"] + \
        (["--instruct", vc["instruct"]] if vc.get("instruct") else []), env


def voice_who(vc: dict) -> str:
    if vc["engine"] == "omnivoice":
        return vc.get("ov_voice") or "female, young adult"
    if vc["engine"] == "qwen" and vc.get("script") == "en+vi":   # khớp "speaker" mà voice_tts.py ghi cho bài trộn
        return (vc.get("speaker") if vc.get("speaker") in ("ryan", "aiden") else "ryan") + "+" + (vc.get("ov_voice") or "female, young adult")
    return f"{vc.get('el_voice')}/{vc.get('el_model') or 'eleven_v3'}" if vc["engine"] == "elevenlabs" else (vc.get("speaker") or "serena")


def voice_test(pid: str) -> str:
    """Nghe thử giọng đang cấu hình: đọc 1 câu ngắn → data/voice_test/<pid>.wav. Trả đường dẫn tương đối trong data/."""
    vc = voice_cfg(pid)
    cmd, env = _voice_cmd(vc)
    say = {"vi": "Xin chào, đây là giọng đọc thử của dự án. Một, hai, ba.", "en": "Hello, this is a voice test for this project.",
           "en+vi": "Today's phrase is «chào anh». «Chào anh» means hello, to a man a bit older than you.",
           "en+zh": "Today's word is 你好. 你好 means hello."}.get(vc.get("script"), "Hello, this is a voice test. 你好，这是试听。" if vc["engine"] == "qwen" else "Xin chào, đây là giọng đọc thử. Hello, this is a voice test.")
    out = DATA / "voice_test" / f"{pid}.wav"
    out.parent.mkdir(exist_ok=True)
    out.unlink(missing_ok=True)
    r = subprocess.run(cmd[:2] + ["-", *cmd[2:], "--say", say, "--out", str(out)], capture_output=True, text=True, env=env, timeout=240)
    if r.returncode or not out.exists():
        lines = [l for l in (r.stdout + r.stderr).splitlines() if l.strip() and "transformers" not in l]
        raise RuntimeError((lines[-1] if lines else "không tạo được file tiếng")[-400:])
    return f"voice_test/{pid}.wav"


def voice_script(key: str, timeout: int = 300, _try: int = 0) -> list[dict]:
    """LLM (chỉ đọc) soát lại lời máy chép của reel gốc → voice.json để máy đọc lại bằng giọng mới."""
    d = cdir(key)
    pid = pid_of(key)
    c = json.loads((d / "content.json").read_text())
    has_speech = bool(c.get("speech"))  # không có lời gốc (bài từ kế hoạch, reel chỉ có nhạc): máy viết lời theo film.html
    fm = next((x for x in formats(pid) if x["id"] == format_of(key)), {})
    if fm.get("voice") == "film":  # dạng video tự xếp lại bài (vd read-along đọc 3 lượt): lời đọc theo film.html, không theo lời reel gốc
        has_speech = False
    if not has_speech and not (d / "film.html").exists():
        raise RuntimeError("Chưa có film.html để viết lời đọc: làm bước Clone / Dựng trước")
    vc = voice_cfg(pid)
    r = LLM.ask(PRJ.llm_cli(pid), PRJ.prompt("voice" if has_speech else "voice_film", pid, dir=d, voice_note=vc.get("note", "giọng máy đọc"),
                                             lang_rule=SCRIPT_LANG.get(vc.get("script"), SCRIPT_LANG["keep"])) + format_note(key), d, [d], timeout=timeout)
    m = re.search(r"\{.*\}", r.stdout, re.S)
    if not m:
        raise RuntimeError(f"LLM không trả JSON: {(r.stdout or r.stderr)[:200]}")
    data = json.loads(m.group(0))
    segs = [{"start": float(x["start"]), "end": float(x.get("end") or 0), "text": str(x["text"]).strip()}
            for x in data.get("voice") or [] if str(x.get("text", "")).strip()]
    if not segs:
        raise RuntimeError("LLM trả lời thoại rỗng")
    segs.sort(key=lambda x: x["start"])
    # chốt chặn: bản soát không được làm rớt lời (đếm chữ Hán + từ la-tinh so với bản máy chép)
    cnt = lambda t: (len(re.findall(r"[\u4e00-\u9fff]", t)), len(re.findall(r"[A-Za-z']+", t)))
    (h0, w0), (h1, w1) = cnt(" ".join(x["text"] for x in c.get("speech") or [])), cnt(" ".join(x["text"] for x in segs))
    if vc.get("script") in ("vi", "en") or not has_speech:  # lời được chuyển ngữ: không so số chữ với bản gốc
        h0 = w0 = 0
    if h1 < h0 * 0.9 or w1 < w0 * 0.5:  # phần giảng có thể được dịch sang tiếng Anh nên chỉ chặn khi hụt hẳn một nửa
        if _try < 2:
            return voice_script(key, timeout, _try + 1)
        raise RuntimeError(f"Bản soát lời bị thiếu: chữ Hán {h1}/{h0}, từ {w1}/{w0}")
    (d / "voice.json").write_text(json.dumps({"src": "goc" if has_speech else "film", "voice": segs, "sua": data.get("sua") or []}, ensure_ascii=False, indent=1))
    return segs


def source_info(key: str) -> dict:
    """Reel này có gì để dùng: video mẫu, tiếng gốc, lời nói gốc, lời đọc đã viết. Giao diện dựa vào đây để chỉ hiện lựa chọn làm được."""
    d = CLONE / key
    try:
        c = json.loads((d / "content.json").read_text())
    except Exception:
        c = {}
    vsrc = ""
    try:
        vj = json.loads((d / "voice.json").read_text())
        vsrc = vj.get("src") or "goc"
    except Exception:
        pass
    return {"planned": bool(c.get("planned")), "audio": (d / "audio.m4a").exists(), "speech": bool(c.get("speech")), "script": vsrc}


def make_voice(key: str, redo: bool = False, only: str = "") -> dict:
    """Giọng đọc: voice.json (soát lời, nếu chưa có) → máy đọc của dự án (Qwen3 local hoặc ElevenLabs) đọc từng câu → voice.wav + voice_report.json."""
    d = cdir(key)
    vc = voice_cfg(pid_of(key))
    base, env = _voice_cmd(vc)  # báo lỗi cấu hình ngay, trước khi gọi LLM
    import readalong
    if (d / "film.html").exists() and readalong.is_ra((d / "film.html").read_text()):
        return _make_voice_ra(key, base, env, redo, only)
    if redo or not (d / "voice.json").exists():
        set_status(key, "rendering", 0.02, "Soát lại lời thoại")
        voice_script(key)
    film = d / "film.html"
    m = re.search(r"const\s+DUR\s*=\s*([\d.]+)", film.read_text()) if film.exists() else None
    dur = float(m.group(1)) if m else json.loads((d / "content.json").read_text())["duration"]
    cmd = base[:2] + [str(d)] + base[2:] + ["--dur", f"{dur}"] + (["--only", only] if only else [])
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    last = ""
    for line in p.stdout:  # type: ignore[union-attr]
        line = line.strip()
        if line.startswith("PROGRESS"):
            set_status(key, "rendering", 0.03, "Giọng mới: " + line[9:])
        if line:
            last = line
    if p.wait() or not (d / "voice.wav").exists():
        raise RuntimeError("Tạo giọng lỗi: " + last[-300:])
    return json.loads((d / "voice_report.json").read_text())


def _tts_run(key: str, cmd: list[str], env: dict, label: str) -> None:
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    last = ""
    for line in p.stdout:  # type: ignore[union-attr]
        line = line.strip()
        if line.startswith("PROGRESS"):
            set_status(key, "rendering", 0.03, label + line[9:])
        if line:
            last = line
    if p.wait():
        raise RuntimeError("Tạo giọng lỗi: " + last[-300:])


def _make_voice_ra(key: str, base: list[str], env: dict, redo: bool, only: str) -> dict:
    """Giọng cho bài read-along: lời đọc lấy thẳng từ bài học (không gọi LLM) → đọc từng câu + chấm thanh điệu → lấy ĐỘ DÀI THẬT
    xếp lại dòng thời gian (khoảng lặng đọc theo đúng luật) → ghép voice.wav, cấm ép nhanh → phụ đề .srt."""
    import readalong
    d = cdir(key)
    if redo:
        shutil.rmtree(d / "voice", ignore_errors=True)
    ra_prep(key)
    if readalong.sync(d) is None:
        raise RuntimeError("film.html không còn khối lesson của dạng read-along")
    head = base[:2] + [str(d)] + base[2:]
    if readalong.lesson_of((d / "film.html").read_text()).get("mode") == "story":   # truyện: nghe riêng từng câu lúc đọc, khỏi nghe cả bài
        head += ["--nghe"]
    set_status(key, "rendering", 0.02, "Giọng mới: đọc từng câu và chấm thanh điệu")
    _tts_run(key, head + ["--gen-only"] + (["--only", only] if only else []), env, "Giọng mới: ")
    dur = readalong.sync(d, real=True)   # dòng thời gian theo độ dài giọng thật
    _tts_run(key, head + ["--dur", f"{dur}", "--max-speed", "1.0", "--round", "2"], env, "Ghép giọng: ")
    if not (d / "voice.wav").exists():
        raise RuntimeError("Tạo giọng lỗi: không có voice.wav")
    try:
        readalong.srt(d, d / f"{key}_clone.srt")
    except Exception as e:  # noqa: BLE001
        print("srt lỗi:", e, flush=True)
    return json.loads((d / "voice_report.json").read_text())


def voice_info(key: str) -> dict:
    try:
        r = json.loads((CLONE / key / "voice_report.json").read_text())
    except Exception:
        return {}
    c = r.get("check") or {}
    return {"speaker": r.get("speaker"), "engine": r.get("engine") or "qwen", "n": len(r.get("segments") or []), "zh": c.get("zh"), "en": c.get("en"),
            "miss": c.get("miss") or [], "over": r.get("over"), "max_late": r.get("max_late"), "t": r.get("t")}


def music_info(key: str) -> dict:
    """Âm thanh của MP4 đang dùng. MP4 render trước khi có render.json thì đoán theo file còn lại."""
    d = CLONE / key
    try:
        return json.loads((d / "render.json").read_text())
    except Exception:
        pass
    if not (d / f"{key}_clone.mp4").exists():
        return {}
    film = d / "film.html"
    if (d / "music.wav").exists():
        m = re.search(r"const\s+BPM\s*=\s*([\d.]+)", film.read_text()) if film.exists() else None
        return {"music": "code", "bpm": float(m.group(1)) if m else 96.0, "guess": True}
    return {"music": "none", "guess": True}


def music_pref(key: str) -> str:
    # 03/12/2026: dạng video có "music" riêng (vd 🎵 Bài hát → "orig" = 100% âm thanh reel gốc) thắng mặc định của dự án
    fm = next((x for x in formats(pid_of(key)) if x["id"] == format_of(key)), {}) if format_of(key) else {}
    return music_info(key).get("music") or fm.get("music") or (PRJ.load(pid_of(key)).get("render") or {}).get("music_default", "code")


import threading  # noqa: E402

import jobs as _jobs  # noqa: E402

RENDER_SLOTS = _jobs.Slots("render", 1)  # tối đa 1 lần đọc giọng + render cùng lúc trên cả máy (khoá file, dùng chung mọi tiến trình)


def render(key: str, music_src: str | None = None) -> Path:
    if not RENDER_SLOTS.acquire(blocking=False):
        set_status(key, "rendering", 0.01, "Đang xếp hàng render (mỗi lần 1 bài)")
        RENDER_SLOTS.acquire()
    try:
        out = _render_one(key, music_src)
        try:  # cổng soát tự động (tools/gate.py): vùng an toàn, nhịp đọc, lời đọc, chữ nhiễu → gate.json + ghi vào dòng trạng thái
            import gate
            g = gate.check(key)
            sf = cdir(key) / "status.json"
            st = json.loads(sf.read_text())
            st["msg"] = (st.get("msg") or "") + (" · Soát: đạt" if g["ok"] else f" · Soát: {len(g['issues'])} điểm cần xem — " + " | ".join(g["issues"])[:400])
            sf.write_text(json.dumps(st, ensure_ascii=False))
        except Exception as e:
            print("gate lỗi:", e, flush=True)
        return out
    finally:
        RENDER_SLOTS.release()


def _render_one(key: str, music_src: str | None = None) -> Path:
    """music_src: code = nhạc tạo bằng code đúng BPM · orig = tái dùng audio của reel gốc · none = chỉ SFX
    · voice = giọng mới (Qwen3-TTS đọc lại lời reel gốc) + nhạc code thật nhỏ, không SFX.
    Bỏ trống = dùng lựa chọn lần trước (render.json), mặc định code."""
    d = cdir(key)
    if music_src not in MUSIC_SRC:
        music_src = music_pref(key)
    film = d / "film.html"
    if not film.exists():
        raise FileNotFoundError("Chưa có film.html: làm bước Clone trước")
    ra_prep(key)  # bài read-along: bài học đổi thì voice.json đổi theo → bên dưới sẽ đọc lại giọng
    _dur = lambda: (lambda m: float(m.group(1)) if m else json.loads((d / "content.json").read_text())["duration"])(re.search(r"const\s+DUR\s*=\s*([\d.]+)", film.read_text()))
    dur = _dur()
    use_voice = music_src == "voice"
    if use_voice:
        vj, vw = d / "voice.json", d / "voice.wav"
        vc = voice_cfg(pid_of(key))
        try:
            rp = json.loads((d / "voice_report.json").read_text())
        except Exception:
            rp = {}
        changed = rp.get("speaker") != voice_who(vc) or (rp.get("engine") or "qwen") != vc["engine"] or (rp.get("instruct") or "") != (vc.get("instruct") or "")
        try:  # cách đọc / chấm thanh tiếng Trung đổi (TONE_V trong voice_tts.py) → bản đọc cũ phải đọc lại
            tv = re.search(r'TONE_V = "(\w+)"', (TOOLS / "voice_tts.py").read_text()).group(1)
            changed = changed or (rp.get("tv") is not None and rp["tv"] != tv)
        except Exception:
            pass
        if vc["engine"] == "omnivoice" and vw.exists() and not changed:  # đổi bảng cách đọc / tốc độ / thêm bớt mẫu thu sau lần đọc trước → đọc lại
            vd_ = ROOT / "voices"; g_ = vd_ / (vc.get("ov_voice") or "")
            fs_ = [vd_ / "cach-doc.txt", g_, g_ / "cach-doc.txt", g_ / "toc-do.txt", g_ / "thu-am", *(g_ / "thu-am").glob("*")]
            changed = any(f.exists() and f.stat().st_mtime > vw.stat().st_mtime for f in fs_)
        if not vw.exists() or not vj.exists() or vj.stat().st_mtime > vw.stat().st_mtime or changed:  # đổi lời / đổi giọng → đọc lại
            make_voice(key)
            dur = _dur()  # read-along: thời lượng xếp lại theo giọng thật
    if (PRJ.load(pid_of(key)).get("render") or {}).get("captions"):  # phụ đề khớp giọng + nhép miệng + độ co bố cục → cap.js cạnh film.html
        set_status(key, "rendering", 0.03, "Lấy mốc giờ từng tiếng cho phụ đề, đo bố cục")
        import sys as _s
        _s.path.insert(0, str(TOOLS))
        import captions
        try:
            captions.build(key)
        except Exception as e:  # noqa: BLE001  thiếu cap.js thì bộ vẽ chạy mặc định (không phụ đề), không chặn render
            print("captions lỗi:", e, flush=True)
    frames = d / "frames"
    shutil.rmtree(frames, ignore_errors=True)
    set_status(key, "rendering", 0.05, f"Chụp {int(dur * 30)} khung hình")
    p = subprocess.Popen(["node", str(TOOLS / "shots.cjs"), str(film), str(frames), "all", str(dur)],
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    total = int(round(dur * 30))
    while p.poll() is None:
        time.sleep(0.7)
        n = len(list(frames.glob("f*.jpg"))) if frames.exists() else 0
        set_status(key, "rendering", 0.05 + 0.75 * n / max(total, 1), f"Chụp khung {n}/{total}")
    outp = p.stdout.read() if p.stdout else ""
    if "PAGEERR" in outp or not frames.exists():
        raise RuntimeError(outp[-400:])
    set_status(key, "rendering", 0.85, "Tạo nhạc + âm thanh")
    src = film.read_text()
    mb = re.search(r"const\s+BPM\s*=\s*([\d.]+)", src)
    bpm = float(mb.group(1)) if mb else 96.0
    orig = d / "audio.m4a"
    if music_src == "orig" and not orig.exists():
        raise FileNotFoundError("Reel gốc không có audio.m4a (bóc lại hoặc chọn nhạc code)")
    use_music = music_src == "code" and not re.search(r"const\s+MUSIC\s*=\s*false", src)
    use_orig = music_src == "orig"
    if (d / "sfx.txt").exists():
        ev = [l for l in (d / "sfx.txt").read_text().splitlines() if l.strip() and not l.startswith("#")]
    else:  # mặc định: whoosh ở mỗi lần chuyển cảnh của reel gốc
        c = json.loads((d / "content.json").read_text())
        ev = ([] if use_music else [f"drone:{dur}"]) + [f"whoosh:{max(s['start'] - 0.15, 0):.2f}" for s in c["scenes"][1:]] + [f"chime:{max(dur - 3, 0):.2f}"]
    if use_music or use_orig:
        ev = [e for e in ev if not e.startswith("drone")]
    if not use_orig and not use_voice:  # nhạc gốc = 100% audio gốc, không SFX
        build_sfx(ev, dur, d / "sfx.wav")
    audio = d / "sfx.wav"
    if use_voice:  # giọng mới ở −16 LUFS + nhạc code rất nhỏ (thấp hơn giọng ~20 dB), không SFX
        import sys as _s
        _s.path.insert(0, str(TOOLS))
        import music
        music.build(bpm, dur, d / "music.wav")
        vol = float(voice_cfg(pid_of(key)).get("music", 0.07))
        r = sh(["ffmpeg", "-v", "error", "-y", "-i", str(d / "voice.wav"), "-i", str(d / "music.wav"), "-filter_complex",
                f"[0:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[v];[1:a]volume={vol},afade=t=out:st={max(dur - 1.5, 0)}:d=1.5[m];"
                f"[v][m]amix=inputs=2:normalize=0,apad=whole_dur={dur},atrim=0:{dur},alimiter=limit=0.89:level=false[o]",
                "-map", "[o]", "-t", f"{dur}", "-ar", "48000", str(d / "mix.wav")])
        if r.returncode:
            raise RuntimeError(r.stderr[-400:])
        audio = d / "mix.wav"
    elif use_music:  # nhạc nền đúng BPM, dưới SFX, cả bài −14 LUFS
        import sys as _s
        _s.path.insert(0, str(TOOLS))
        import music
        music.build(bpm, dur, d / "music.wav")
        r = sh(["ffmpeg", "-v", "error", "-y", "-i", str(d / "music.wav"), "-i", str(d / "sfx.wav"), "-filter_complex",
                f"[0:a]volume=0.55[m];[1:a]volume=0.9[s];[m][s]amix=inputs=2:normalize=0,atrim=0:{dur},loudnorm=I=-14:TP=-1.5[o]",
                "-map", "[o]", "-ar", "48000", str(d / "mix.wav")])
        if r.returncode:
            raise RuntimeError(r.stderr[-400:])
        audio = d / "mix.wav"
    elif use_orig:  # 100% audio reel gốc, KHÔNG SFX: lặp nếu ngắn hơn phim, tắt dần 1,5s cuối, −14 LUFS
        fo = max(dur - 1.5, 0)
        try:  # chỉnh âm lượng đều cả bài (không nén động như loudnorm) để giữ nguyên chất audio gốc
            gain = max(-12.0, min(12.0, -14.0 - float(json.loads((d / "content.json").read_text())["lufs"])))
        except Exception:
            gain = 0.0
        r = sh(["ffmpeg", "-v", "error", "-y", "-stream_loop", "-1", "-i", str(orig), "-af",
                f"atrim=0:{dur},asetpts=N/SR/TB,aformat=sample_rates=48000:channel_layouts=stereo,afade=t=out:st={fo}:d=1.5,volume={gain:.2f}dB,alimiter=limit=0.89:level=false",
                "-t", f"{dur}", "-ar", "48000", str(d / "mix.wav")])
        if r.returncode:
            raise RuntimeError(r.stderr[-400:])
        audio = d / "mix.wav"
    set_status(key, "rendering", 0.93, "Ghép MP4")
    out = d / f"{key}_clone.mp4"
    # Lề an toàn: thu cả khung về giữa (mặc định 88%), đẩy xuống dưới thanh trên của app; phần hở lấp bằng chính khung hình làm nhoè.
    # Nhờ vậy chữ/logo không bị Facebook Reels, YouTube Shorts cắt mép hay đè nút. project.json → render.safe (0 = tắt).
    safe = float((PRJ.load(pid_of(key)).get("render") or {}).get("safe", 0.88) or 0)
    vf = []
    _cv = re.search(r'<canvas[^>]*id="c"[^>]*width="(\d+)"[^>]*height="(\d+)"', film.read_text())
    if _cv and int(_cv.group(1)) > int(_cv.group(2)):   # khung ngang (video dài YouTube 16:9): không có nút app che, giữ nguyên khung
        safe = 0
    if 0.5 <= safe < 1:
        w, h = int(1080 * safe) // 2 * 2, int(1920 * safe) // 2 * 2
        ox, oy = (1080 - w) // 2, min(1920 - h - 48, max((1920 - h) // 2, 235 - int(60 * safe)))
        vf = ["-filter_complex", f"[0:v]split[a][b];[a]scale=270:480,gblur=sigma=14,scale=1080:1920[bg];[b]scale={w}:{h}:flags=lanczos[fg];[bg][fg]overlay={ox}:{oy}[v]",
              "-map", "[v]", "-map", "1:a"]
    r = sh(["ffmpeg", "-v", "error", "-y", "-framerate", "30", "-i", str(frames / "f%05d.jpg"), "-i", str(audio), *vf,
            "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest",
            "-movflags", "+faststart", str(out)])
    if r.returncode:
        raise RuntimeError(r.stderr[-400:])
    shutil.rmtree(frames, ignore_errors=True)
    # ghi SAU khi render xong: MP4 hiện tại thật sự dùng âm thanh nào
    (d / "render.json").write_text(json.dumps({"music": music_src if (use_music or use_orig or use_voice or music_src == "none") else "none",
                                                "bpm": bpm if use_music else None, "t": int(time.time()), "lib": lib_sig(pid_of(key)),
                                                **({"voice": voice_info(key)} if use_voice else {})}))
    migrate_versions(key)
    _attach_mp4(key, out)
    try:   # 03/12: MP4 mới thì bản "chưa dán bìa" cũ hết hiệu lực; reel đã chốt bìa (tools/reel_cover.py) được dán lại ngay
        import reel_cover
        reel_cover.restamp(key)
    except Exception as e:
        print("reel_cover:", e)
    set_status(key, "rendered", 1.0, f"Xong MP4 · {f'nhạc code {bpm:g} BPM' if use_music else MUSIC_SRC[music_src]} (đã lưu vào lịch sử phiên bản)", file=f"clone/{key}/{out.name}")
    return out


def lib_sig(pid: str) -> str:
    """Chữ ký bộ vẽ đang cài (data/lib.js + lib riêng của dự án): đổi bộ vẽ → MP4 cũ cần RENDER lại (không cần LLM)."""
    import hashlib
    h = hashlib.md5()
    fc = PRJ.load(pid).get("film") or {}
    for n in sorted({"lib.js", fc.get("lib") or "lib.js", *(fc.get("libs") or [])}):  # sorted: thứ tự set đổi theo từng tiến trình
        f = DATA / n
        h.update(f.read_bytes() if f.exists() else b"")
    return h.hexdigest()[:10]


def rules_sig(pid: str) -> str:
    """Chữ ký luật dựng (luật vẽ, spec, prompt dựng/sửa, skills bắt buộc): đổi luật → film cũ cần Claude SỬA/DỰNG lại."""
    import hashlib
    c = PRJ.load(pid)
    h = hashlib.md5(((c.get("film") or {}).get("rules") or "").encode())
    for n in [c.get("spec") or "spec.md", "prompts/remix.md", "prompts/clone.md", "prompts/fix.md"] + list(c.get("skills_build") or []):
        f = c["dir"] / n
        h.update(f.read_bytes() if f.exists() else b"")
    return h.hexdigest()[:10]


def mark_built(key: str) -> None:
    """Ghi lại film.html này được dựng/sửa theo bộ luật nào (gọi sau remix / clone / sửa theo góp ý)."""
    try:
        (cdir(key) / "built.json").write_text(json.dumps({"rules": rules_sig(pid_of(key)), "t": int(time.time())}))
    except Exception:
        pass


def stale_info(key: str) -> dict:
    """lib: MP4 render bằng bộ vẽ cũ · rules: film dựng theo luật cũ. Bài chưa có ghi nhận thì không báo."""
    d, out = CLONE / key, {"lib": False, "rules": False}
    try:
        pid = pid_of(key)
        if (d / "render.json").exists() and (d / f"{key}_clone.mp4").exists():
            l = json.loads((d / "render.json").read_text()).get("lib")
            out["lib"] = bool(l) and l != lib_sig(pid)
        if (d / "built.json").exists():
            out["rules"] = json.loads((d / "built.json").read_text()).get("rules") != rules_sig(pid)
    except Exception:
        pass
    return out


def pub_title(key: str) -> str:
    """Tiêu đề video của mình (từ Bộ đăng), để thẻ ở tab Chờ đăng / Đã đăng hiện tên bài thay vì tên kênh đối thủ."""
    try:
        t = json.loads((CLONE / key / "publish.json").read_text()).get("title") or ""
    except Exception:
        t = ""
    if not t and key.startswith(("lyric_", "raea_")):   # clip karaoke chưa có Bộ đăng: hiện tên bài thay vì "@clip-karaoke"
        try:
            t = json.loads((CLONE / key / "content.json").read_text())["story"]["chu_de"]
        except Exception:
            pass
    return t


_PLANQ: dict = {}


def plan_q(key: str) -> str:
    """Bài dựng từ Kế hoạch nội dung (mã plan_<dự án>_<số>): trả "#<số> <câu hỏi trong plan>", để tìm được theo tên trong plan."""
    m = re.match(r"plan_(.+)_(\d+)$", key)
    if not m:
        return ""
    f = ROOT / "projects" / m.group(1) / "plan.json"
    try:
        mt = f.stat().st_mtime
        if _PLANQ.get(str(f), (0,))[0] != mt:
            _PLANQ[str(f)] = (mt, {int(i["id"]): i.get("cau_hoi") or "" for i in json.loads(f.read_text())["items"]})
        return f"#{m.group(2)} " + _PLANQ[str(f)][1].get(int(m.group(2)), "")
    except Exception:
        return f"#{m.group(2)}"


def state(key: str) -> dict:
    d = CLONE / key
    st = {}
    if (d / "status.json").exists():
        st = json.loads((d / "status.json").read_text())
    st.update({"extracted": (d / "content.json").exists(), "cloned": (d / "film.html").exists() or (key.startswith(("lyric_", "raea_", "ep_")) and (d / f"{key}_clone.mp4").exists()),   # clip karaoke / bản dựng ngoài (ep_, 10/12): không có film.html, MP4 chính là bản của mình
               "rendered": (d / f"{key}_clone.mp4").exists(), "feedback": feedback_list(key), "versions": versions(key), "ideas": ideas_of(key),
               "cur_md5": _hash(d / "film.html") or _mp4tag(d / f"{key}_clone.mp4"), "music": music_pref(key), "audio": music_info(key), "voice": voice_info(key), "used": used_info(key), "src": source_info(key),
               "stale": stale_info(key), "title": pub_title(key), "plan_q": plan_q(key), "formats": formats(pid_of(key)), "format": format_of(key), "approved": approved_info(key),
               "approved_stale": approved_stale(key), "gate": gate_info(key), "gate_diff": gate_diff(key), "sched": _sched(key),
               "project": (d / "project.txt").read_text().strip() if (d / "project.txt").exists() else None})
    return st

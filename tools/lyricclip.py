"""Clip karaoke 9:16 từ video dài (22/11/2026).

Anh chọn nhiều video dài, mỗi video đặt giây bắt đầu / kết thúc (trống = tới hết) và cách xử lý chữ in sẵn ở MV
(cut = phóng nhẹ, cắt bỏ dải phụ đề ở đáy hình; keep = giữ nguyên khung 16:9). Máy:
  1. tải MP4 (nếu chưa có), cắt đoạn;
  2. Whisper nghe đoạn đó (tiếng Trung, mốc từng chữ);
  3. Claude soát lời nghe nhầm (giữ số chữ), đổi sang giản thể, dịch tiếng Anh; pinyin do pypinyin ghép (máy, không đoán);
  4. vẽ nửa dưới karaoke bằng canvas (tools/lyricclip.html qua shots.cjs), ghép video ở trên → MP4 1080×1920.
Dữ liệu: data/lyricclip/<pid>/<vid>/clip.json (cài đặt + trạng thái), lyrics.json, out.mp4.
"""
from __future__ import annotations

import json
import os
import threading
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
sys.path.insert(0, str(TOOLS)); sys.path.insert(0, str(ROOT))
import llm  # noqa: E402
import longform  # noqa: E402
import radar  # noqa: E402
import project as PRJ

DATA = ROOT / "data" / "lyricclip"
FPS = 30
TOP_Y, TOP_H = 225, 608   # video nằm ngay dưới vùng app che phía trên (y < 225), khung 16:9 rộng 1080
CUT_DEFAULT = 0.18        # cut: bỏ 18% đáy hình gốc (dải phụ đề in sẵn), phóng phần còn lại cho kín khung 16:9


def d_of(pid: str, vid: str) -> Path:
    return DATA / pid / vid


def get(pid: str, vid: str) -> dict:
    f = d_of(pid, vid) / "clip.json"
    try:
        c = json.loads(f.read_text())
    except Exception:
        c = {"id": vid}
    o = d_of(pid, vid) / "out.mp4"
    c["mp4"] = f"lyricclip/{pid}/{vid}/out.mp4?v={int(o.stat().st_mtime)}" if o.exists() else ""
    # 05/12/2026 bàn cắt xếp MV mới → cũ: lúc thêm clip (ngày tạo thư mục) + lúc xuất xong
    try:
        st = d_of(pid, vid).stat()
        c["added"] = int(getattr(st, "st_birthtime", st.st_ctime))
    except OSError:
        c["added"] = 0
    c["done_at"] = int(o.stat().st_mtime) if o.exists() else 0
    # 05/12/2026: trạng thái thật bên Video ngắn của clip đã xuất: used (đã đăng) · approved (chờ đăng) · review (chờ duyệt)
    c["rev"], c["rev_at"] = "", 0
    if o.exists():
        import studio
        k = key_of(pid, vid); u = studio.used_info(k)
        if u:
            c["rev"], c["rev_at"] = "used", int(u.get("t") or 0)
        elif (a := studio.approved_info(k)):
            c["rev"], c["rev_at"] = "approved", int(a.get("t") or 0)
        elif (studio.CLONE / k).is_dir():
            c["rev"] = "review"
    return c


def put(pid: str, vid: str, /, **kv) -> dict:   # / : cho phép lưu trường "vid" (id YouTube) trong kv
    d = d_of(pid, vid); d.mkdir(parents=True, exist_ok=True)
    c = get(pid, vid); c.pop("mp4", None); c.pop("added", None); c.pop("done_at", None); c.pop("rev", None); c.pop("rev_at", None)
    c.update({k: v for k, v in kv.items()})
    # tên tạm riêng mỗi lần ghi: 2 lệnh lưu cùng lúc (trình duyệt gửi trùng) không giẫm lên nhau rồi báo lỗi
    tmp = d / f"clip.{os.getpid()}.{threading.get_ident()}.{time.time_ns()}.tmp"
    tmp.write_text(json.dumps(c, ensure_ascii=False, indent=1)); tmp.replace(d / "clip.json")
    return get(pid, vid)


def all_clips(pid: str) -> list[dict]:
    """Mọi clip của dự án. 1 MV cắt được nhiều clip (23/11/2026): id clip = id YouTube (11 ký tự), clip thêm = <id>-2, <id>-3…
    Thư mục bắt đầu bằng _ (vd _src: bản HD dùng chung) không phải clip."""
    base = DATA / pid
    if not base.is_dir():
        return []
    ds = [p for p in base.iterdir() if p.is_dir() and p.name != "_src"]   # 20/12/2026: mã YouTube có thể bắt đầu bằng "_", chỉ bỏ đúng _src
    ds.sort(key=lambda p: (p.name[:11], int(p.name[12:] or 1) if p.name[12:].isdigit() else 1))
    return [get(pid, p.name) for p in ds]


def yt_of(c: dict, cid: str) -> str:
    return c.get("vid") or cid[:11]


def credit_of(c: dict) -> str:
    """Credit kênh gốc (anh dặn 23/11/2026: nhạc cắt không phải của mình thì ghi @kênh). handle trong dữ liệu có thể bị mã hoá %XX."""
    from urllib.parse import unquote
    h = unquote(c.get("handle") or "").strip().lstrip("@")
    return "@" + h if h else ""


def _sh(cmd: list[str], timeout: int = 1800) -> subprocess.CompletedProcess:
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout)[-400:])
    return r


def _dur(f: Path) -> float:
    return float(_sh(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)]).stdout.strip() or 0)


# ---------------------------------------------------------------- nghe lời
def hear(wav: Path) -> list[dict]:
    """Whisper (mlx, large-v3-turbo) nghe tiếng Trung: [{text, chars: [[chữ, đầu, cuối]]}] theo câu Whisper chia."""
    exe = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    with tempfile.TemporaryDirectory() as td:
        _sh([exe, str(wav), "--model", "mlx-community/whisper-large-v3-turbo", "--language", "zh", "--word-timestamps", "True",
             "--output-format", "json", "--output-dir", td, "--output-name", "w", "--condition-on-previous-text", "False",
             "--initial-prompt", "以下是普通话歌词。"], timeout=1800)
        segs = json.loads((Path(td) / "w.json").read_text()).get("segments", [])
    out = []
    for s in segs:
        chars = []
        for w in s.get("words") or []:
            cs = [c for c in w["word"] if re.match(r"[\u3400-\u9fff]", c)]
            if not cs:
                continue
            a, b = float(w["start"]), float(w["end"]); step = (b - a) / len(cs)
            chars += [[c, round(a + i * step, 3), round(a + (i + 1) * step, 3)] for i, c in enumerate(cs)]
        if chars:
            out.append({"chars": chars})
    return out


def _split(lines: list[dict], maxn: int = 16) -> list[dict]:
    """Câu Whisper dài quá 16 chữ thì tách đôi chỗ ngắt dài nhất (Claude chia tiếp thành dòng ≤ 7 chữ)."""
    out = []
    for ln in lines:
        cs = ln["chars"]
        while len(cs) > maxn:
            lo, hi = max(4, len(cs) // 2 - 4), min(len(cs) - 4, len(cs) // 2 + 4)
            k = max(range(lo, hi + 1), key=lambda i: cs[i][1] - cs[i - 1][2])
            out.append({"chars": cs[:k]}); cs = cs[k:]
        out.append({"chars": cs})
    return out


MAXN = 7   # tối đa 7 chữ một dòng hiện: chữ Hán ~110px, đọc rõ trên điện thoại (người học HSK 1)


def polish(pid: str, lines: list[dict], title: str) -> tuple[str, list[dict]]:
    """Claude: sửa lời nghe nhầm thành lời gốc (giản thể), chia dòng ≤ 7 chữ, tách từ + nghĩa từng từ, dịch câu tiếng Anh đơn giản
    cho người nói tiếng Anh học HSK 1. Máy khớp lại mốc giờ từng chữ (_align) và ghép pinyin (pypinyin). Trả (tên bài, các dòng)."""
    src = [{"i": i, "han": "".join(c[0] for c in ln["chars"])} for i, ln in enumerate(lines)]
    prompt = ("Đây là lời một bài hát tiếng Trung do máy nghe (Whisper) chép lại, từng dòng. Tiêu đề video: " + title + "\n"
              "Người xem: NGƯỜI NÓI TIẾNG ANH mới học tiếng Trung (HSK 1). Trả về DUY NHẤT một object JSON:\n"
              "{\"song\": \"tên bài bằng chữ Hán giản thể\", \"lines\": [{\"i\": số dòng gốc, \"han\": \"...\", \"words\": [[\"từ\", \"nghĩa\"], ...], \"en\": \"...\"}]}\n"
              "- han: lời ĐÚNG, GIẢN THỂ, không dấu câu. Biết bài thì dùng đúng lời gốc (Whisper hay nhầm chữ đồng âm, nhầm 他/她/你); không biết thì chỉ"
              " sửa chữ rõ ràng vô nghĩa. Số chữ được khác dòng gốc một chút (máy tự khớp mốc giờ).\n"
              "- Mỗi phần tử tối đa 7 chữ Hán. Dòng gốc dài hơn thì tách thành nhiều phần tử CÙNG số i, theo thứ tự, ngắt ở ranh giới từ / nhịp hát.\n"
              "- words: tách han thành từ (ghép các \"từ\" lại phải đúng bằng han). nghĩa = 1–2 từ tiếng Anh dễ, nghĩa trong câu này"
              " (他 he, 的 's / of, 心里 in heart, 一个 a, 不 not). Trợ từ ghi chức năng ngắn (了 (done), 吗 (?)).\n"
              "- en: câu tiếng Anh đơn giản trình độ A2 cho người học HSK 1: từ thông dụng, câu ngắn tối đa ~8 từ, bám thứ tự chữ Hán khi"
              " tiếng Anh vẫn đúng ngữ pháp; giữ đúng chủ ngữ (他 he, 她 she, 你 you, 我 I); không thành ngữ, không từ văn chương hiếm; ẩn dụ dịch nghĩa đen;"
              " viết hoa chữ đầu, không dấu chấm cuối.\n"
              + _rules(pid) + "Dữ liệu:\n" + json.dumps(src, ensure_ascii=False))
    song, by = "", {}
    try:
        r = llm.ask("claude", prompt, ROOT, [ROOT], timeout=600)
        m = re.search(r"\{.*\}", r.stdout, re.S)
        d = json.loads(m.group(0)) if m else {}
        song = re.sub(r"[^\u3400-\u9fff]", "", d.get("song") or "")
        for x in d.get("lines") or []:
            by.setdefault(int(x["i"]), []).append(x)
    except Exception:
        pass
    from pypinyin import Style, pinyin
    out = []
    for i, ln in enumerate(lines):
        cs = [list(c) for c in ln["chars"]]
        parts = [dict(x, han=re.sub(r"[^\u3400-\u9fff]", "", x.get("han") or "")) for x in by.get(i, [])]
        parts = [x for x in parts if x["han"]]
        full = "".join(x["han"] for x in parts)
        if not full or abs(len(full) - len(cs)) > max(3, len(cs) // 2):   # Claude lỗi / lệch quá nhiều: giữ bản nghe, chia máy ≤ 7 chữ
            parts = [{"han": "".join(c[0] for c in cs[k:k + MAXN]), "en": "", "words": []} for k in range(0, len(cs), MAXN)]
            full = "".join(x["han"] for x in parts)
        else:
            cs = _align(cs, full)
        k = 0
        for x in parts:
            seg = cs[k:k + len(x["han"])]; k += len(x["han"])
            if not seg:
                continue
            py = [p[0] for p in pinyin(x["han"], style=Style.TONE, heteronym=False)]
            words, pos = [], 0   # nghĩa từng từ → khoảng chữ [a, b) trong dòng; từ không khớp han thì bỏ nghĩa
            for w in x.get("words") or []:
                ww = re.sub(r"[^\u3400-\u9fff]", "", str(w[0] if isinstance(w, list) else ""))
                if ww and x["han"][pos:pos + len(ww)] == ww:
                    words.append({"a": pos, "b": pos + len(ww), "en": str(w[1]).strip()}); pos += len(ww)
            out.append({"start": seg[0][1], "end": seg[-1][2], "en": (x.get("en") or "").strip(), "words": words,
                        "chars": [{"h": c[0], "p": py[n] if n < len(py) else "", "s": c[1], "e": c[2]} for n, c in enumerate(seg)]})
    return song, fill_en(out)


HALLU = re.compile(r"感谢观看|谢谢观看|谢谢收看|字幕|订阅|点赞|下集|请不吝|明镜")   # Whisper bịa lúc nhạc dạo (kênh YouTube Trung)


def fill_en(out: list[dict]) -> list[dict]:
    """03/12/2026: dòng không có tiếng Anh (Claude lệch số chữ → máy giữ bản nghe thô) → bỏ nếu là rác Whisper
    (câu bịa kiểu 感谢观看, 1 chữ, 1 chữ lặp ≥ 3 lần), còn lại hỏi Claude dịch riêng các dòng đó. Không dòng nào lên hình thiếu tiếng Anh."""
    han = lambda l: "".join(c["h"] for c in l["chars"])
    junk = lambda h: len(h) < 2 or bool(HALLU.search(h)) or max(h.count(c) for c in set(h)) >= max(3, len(h) // 2 + 1)
    out = [l for l in out if l.get("en") or not junk(han(l))]
    miss = [i for i, l in enumerate(out) if not l.get("en")]
    if not miss:
        return out
    prompt = ("Dịch từng dòng lời bài hát tiếng Trung sau cho NGƯỜI NÓI TIẾNG ANH mới học (HSK 1). Trả về DUY NHẤT JSON:\n"
              "{\"lines\": [{\"i\": số, \"en\": \"câu tiếng Anh A2, tối đa ~8 từ, viết hoa chữ đầu, không chấm cuối\", \"words\": [[\"từ\", \"nghĩa 1–2 từ\"], ...]}]}\n"
              "words: tách đúng dòng chữ Hán thành từ (ghép lại phải đúng bằng dòng). Dòng vô nghĩa (máy nghe nhầm) thì en = \"-\".\n"
              "Dữ liệu:\n" + json.dumps([{"i": i, "han": han(out[i])} for i in miss], ensure_ascii=False))
    try:
        r = llm.ask("claude", prompt, ROOT, [ROOT], timeout=300)
        m = re.search(r"\{.*\}", r.stdout, re.S)
        for x in (json.loads(m.group(0)) if m else {}).get("lines") or []:
            i = int(x["i"]); h = han(out[i]); en = (x.get("en") or "").strip()
            if i not in miss or not en:
                continue
            out[i]["en"] = en; ws, pos = [], 0
            for w in x.get("words") or []:
                ww = re.sub(r"[^\u3400-\u9fff]", "", str(w[0]))
                if ww and h[pos:pos + len(ww)] == ww:
                    ws.append({"a": pos, "b": pos + len(ww), "en": str(w[1]).strip()}); pos += len(ww)
            out[i]["words"] = ws
    except Exception:
        pass
    return [l for l in out if l.get("en") and l["en"] != "-"]


def _align(cs: list[list], han: str) -> list[list]:
    """Khớp lời đã sửa vào mốc giờ Whisper: chữ trùng giữ mốc của nó, chữ mới chia đều khoảng giữa 2 chữ trùng gần nhất."""
    import difflib
    old = "".join(c[0] for c in cs)
    t = [None] * len(han)
    for blk in difflib.SequenceMatcher(None, old, han, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            t[blk.b + k] = (cs[blk.a + k][1], cs[blk.a + k][2])
    a0, b0 = cs[0][1], cs[-1][2]
    i = 0
    while i < len(han):
        if t[i] is not None:
            i += 1; continue
        j = i
        while j < len(han) and t[j] is None:
            j += 1
        lo = t[i - 1][1] if i > 0 else a0
        hi = t[j][0] if j < len(han) else b0
        if hi <= lo:
            hi = lo + 0.15 * (j - i)
        step = (hi - lo) / (j - i)
        for k in range(i, j):
            t[k] = (round(lo + (k - i) * step, 3), round(lo + (k - i + 1) * step, 3))
        i = j
    return [[h, a, b] for h, (a, b) in zip(han, t)]


# ---------------------------------------------------------------- lời cả bài (nghe 1 lần / MV)
# 23/11/2026 anh chốt "tập trung tốc độ": MV vào bàn cắt là máy nghe lời CẢ BÀI 1 lần (_src/<yt>.lyr.json), bàn cắt hiện làn lời
# + tô điệp khúc để bấm 1 câu là ra clip ~25 giây; lúc xuất cắt lời từ bản này, không cho Whisper nghe lại từng clip.
def song_f(pid: str, yt: str) -> Path:
    return DATA / pid / "_src" / f"{yt}.lyr.json"


def song_get(pid: str, yt: str) -> dict:
    try:
        return json.loads(song_f(pid, yt).read_text())
    except Exception:
        return {}


def _song_put(pid: str, yt: str, **kv) -> None:
    f = song_f(pid, yt); f.parent.mkdir(parents=True, exist_ok=True)
    s = song_get(pid, yt); s.update(kv)
    tmp = f.with_name(f"{f.name}.{os.getpid()}.{threading.get_ident()}.{time.time_ns()}.tmp")
    tmp.write_text(json.dumps(s, ensure_ascii=False)); tmp.replace(f)


def _src_of(pid: str, yt: str, handle: str = "") -> Path:
    src = hd(yt, DATA / pid / yt)
    if not src:
        src = longform.MEDIA / f"long_{yt}.mp4"
        if not src.exists() and handle:
            longform.download(handle, yt, 360)
        if not src.exists():
            raise RuntimeError("Không tải được video gốc")
    return src


def ocr_subs(src: Path, fps: float = 2.0) -> list[dict]:
    """03/12/2026: đọc dòng lời chữ Hán IN SẴN trong MV (Apple Vision, chạy trên máy) → [{s, e, han}].
    Whisper hay nghe sót cả câu / nghe nhầm chữ đồng âm; MV có phụ đề chữ Hán thì đó là lời đúng + đúng lúc hiện."""
    import collections, difflib, studio
    HAN = re.compile(r"[\u3400-\u9fff]")
    with tempfile.TemporaryDirectory() as td:
        _sh(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf", f"fps={fps},scale=960:-2", "-q:v", "3", str(Path(td) / "f%05d.jpg")], timeout=900)
        fs = sorted(Path(td).glob("f*.jpg"))
        res = studio.ocr(fs, "zh-Hans,zh-Hant")
        per = []   # mỗi khung: các dòng gần như toàn chữ Hán, ≥ 2 chữ
        for i, f in enumerate(fs):
            ls = []
            for x in res.get(str(f)) or []:
                t = re.sub(r"\s+", "", x["t"]); h = HAN.findall(t)
                if len(h) >= 2 and len(h) >= 0.7 * len(re.sub(r"[^\w]", "", t) or "x"):
                    ls.append("".join(h))
            per.append(((i + 0.5) / fps, ls))
    cnt = collections.Counter(t for _, ls in per for t in set(ls))
    static = {t for t, n in cnt.items() if n > 0.3 * len(per)}   # logo / tên kênh đứng yên cả bài: không phải lời
    segs: list[dict] = []
    for t, ls in per:
        ls = [x for x in ls if x not in static]
        if not ls:
            continue
        txt = max(ls, key=len)
        if segs and t - segs[-1]["e"] <= 3.0 and difflib.SequenceMatcher(None, segs[-1]["han"], txt).ratio() >= 0.9:   # cùng câu, OCR sót vài khung giữa chừng
            segs[-1]["e"] = t + 0.5 / fps; segs[-1]["all"].append(txt)
        else:
            segs.append({"s": t - 0.5 / fps, "e": t + 0.5 / fps, "han": txt, "all": [txt]})
    out = []
    for g in segs:
        if g["e"] - g["s"] < 0.9:   # thoáng qua < 1 giây: chữ chạy / nhận nhầm
            continue
        out.append({"s": round(g["s"], 2), "e": round(g["e"], 2), "han": collections.Counter(g["all"]).most_common(1)[0][0]})
    return out


def merge_ocr(lines: list[dict], subs: list[dict]) -> tuple[list[dict], dict]:
    """Ghép lời Whisper với phụ đề in sẵn: dòng Whisper trùng thời gian 1 phụ đề → lấy CHỮ của phụ đề (giữ mốc hát của Whisper);
    phụ đề không có dòng Whisper nào (Whisper nghe sót) → thêm dòng mới, chữ chia đều trong lúc phụ đề hiện.
    MV không có phụ đề chữ Hán (khớp < 40% dòng) → giữ nguyên bản Whisper."""
    def ov(a0, a1, b0, b1):
        return max(0.0, min(a1, b1) - max(a0, b0))
    if not subs or not lines:
        return lines, {"ocr": 0}
    used, out, hit = set(), [], 0
    for ln in lines:
        cs = ln["chars"]; a0, a1 = cs[0][1], cs[-1][2]
        best = max(range(len(subs)), key=lambda j: ov(a0, a1, subs[j]["s"], subs[j]["e"]))
        if ov(a0, a1, subs[best]["s"], subs[best]["e"]) >= 0.4 * max(a1 - a0, 0.3) and best not in used:
            used.add(best); hit += 1; g = subs[best]
            if a1 - a0 < 0.5 * (g["e"] - g["s"]):   # Whisper chỉ nghe được 1 mẩu: chữ chia đều trong lúc phụ đề hiện, không nén vào mẩu đó
                a, b = min(a0, g["s"] + 0.15), max(a1, g["e"] - 0.3); st = (b - a) / len(g["han"])
                out.append({"chars": [[c, round(a + k * st, 3), round(a + (k + 1) * st, 3)] for k, c in enumerate(g["han"])]})
            else:
                out.append({"chars": _align([list(c) for c in cs], g["han"])})
        elif best in used and (ov(a0, a1, subs[best]["s"], subs[best]["e"]) >= 0.4 * max(a1 - a0, 0.3) or a1 - a0 < 0.5):
            continue   # mẩu vụn (< 0,5 s) nằm trong câu phụ đề đã dùng: bỏ   # phụ đề này đã dùng cho dòng trước (Whisper tách 1 câu làm 2): bỏ phần thừa
        else:
            out.append(ln)
    if hit < 0.4 * len(lines):
        return lines, {"ocr": len(subs), "khop": hit, "dung": False}
    add = 0
    import difflib
    for j, g in enumerate(subs):
        if j in used:
            continue
        busy = sum(ov(g["s"], g["e"], l["chars"][0][1], l["chars"][-1][2]) for l in out)
        near = any(abs(l["chars"][0][1] - g["s"]) < 8 and difflib.SequenceMatcher(None, "".join(c[0] for c in l["chars"]), g["han"]).ratio() >= 0.75 for l in out)
        if busy > 0.3 * (g["e"] - g["s"]) or near:   # lúc đó đang có câu hát khác / câu này đã có: phụ đề còn sót lại, không thêm
            continue
        a, b = g["s"] + 0.15, max(g["e"] - 0.3, g["s"] + 0.5); h = g["han"]; st = (b - a) / len(h)
        out.append({"chars": [[c, round(a + k * st, 3), round(a + (k + 1) * st, 3)] for k, c in enumerate(h)]}); add += 1
    out.sort(key=lambda l: l["chars"][0][1])
    return out, {"ocr": len(subs), "khop": hit, "them": add, "dung": True}


def _chorus(lines: list[dict]) -> None:
    """Đánh dấu câu lặp (điệp khúc): rep = số LẦN câu này xuất hiện trong bài (giống ≥ 70%); các lần cách nhau < 15 giây tính là 1
    (Whisper hay tự nhắc lại 1 câu nhiều lần liền nhau, và 2 câu na ná trong cùng đoạn verse không phải điệp khúc)."""
    import difflib
    for l in lines:
        ts = []
        if len(l["han"]) >= 3:
            for g in lines:
                if len(g["han"]) >= 3 and difflib.SequenceMatcher(None, l["han"], g["han"], autojunk=False).ratio() >= 0.7:
                    if not ts or g["s"] - ts[-1] >= 15:
                        ts.append(g["s"])
        l["rep"] = max(1, len(ts))


def song_run(pid: str, yt: str, handle: str = "") -> None:
    import lyricclip_vi
    if lyricclip_vi.is_vi(pid):   # kênh dạy tiếng Việt (tools/lyricclip_vi.py)
        return lyricclip_vi.song_run(pid, yt, handle)
    try:
        _song_put(pid, yt, state="running", step="Đang tải MV…", error=None)
        src = _src_of(pid, yt, handle)
        _song_put(pid, yt, step="Whisper đang nghe cả bài…")
        with tempfile.TemporaryDirectory() as td:
            wav = Path(td) / "a.wav"
            _sh(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", str(wav)])
            raw = _split(hear(wav))
        _song_put(pid, yt, step="Đọc lời in sẵn trong MV…")
        try:
            raw, oi = merge_ocr(raw, ocr_subs(src))   # 03/12: MV có phụ đề chữ Hán → sửa chữ nghe nhầm + thêm câu Whisper nghe sót
        except Exception as e:  # noqa: BLE001
            oi = {"loi": f"{type(e).__name__}: {str(e)[:120]}"}
        dd = []   # Whisper lặp 1 câu liền nhau (ảo giác): gộp thành 1
        for ln in raw:
            h = "".join(c[0] for c in ln["chars"])
            if dd and h == "".join(c[0] for c in dd[-1]["chars"]) and ln["chars"][0][1] - dd[-1]["chars"][0][1] < 10:
                continue
            dd.append(ln)
        raw = dd
        from pypinyin import Style, pinyin
        lines = []
        for ln in raw:
            cs = ln["chars"]; han = "".join(c[0] for c in cs)
            lines.append({"s": cs[0][1], "e": cs[-1][2], "han": han,
                          "py": " ".join(p[0] for p in pinyin(han, style=Style.TONE)), "chars": cs})
        _chorus(lines)
        _song_put(pid, yt, state="done", step="", lines=lines, dur=_dur(src), t=time.time(), ocr=oi)
    except BaseException as e:  # noqa: BLE001
        _song_put(pid, yt, state="error", step="", error=f"{type(e).__name__}: {str(e)[:300]}")


def song_brief(pid: str, yt: str) -> dict:
    """Bản gọn gửi cho bàn cắt (bỏ mốc từng chữ)."""
    s = song_get(pid, yt)
    if not s:
        return {}
    return {k: s.get(k) for k in ("state", "step", "error", "dur", "ref", "warn")} | {
        "lines": [{k: l.get(k) for k in ("s", "e", "han", "py", "rep", "ok")} for l in s.get("lines") or []]}


def _slice(song: dict, a: float, b: float) -> list[dict]:
    """Lời trong đoạn [a, b] của bản nghe cả bài, mốc giờ tính lại từ đầu clip."""
    out = []
    for l in song.get("lines") or []:
        cs = [[c[0], round(c[1] - a, 3), round(c[2] - a, 3)] for c in l["chars"] if c[1] >= a - 0.05 and c[2] <= b + 0.3]
        if cs:
            out.append({"chars": cs})
    return out


# ---------------------------------------------------------------- đưa vào luồng video ngắn
def key_of(pid: str, vid: str) -> str:
    return f"lyric_{pid}_{vid}"


def publish(pid: str, vid: str) -> str:
    """Clip xuất xong → 1 reel của dự án ở Video ngắn · Chờ duyệt (anh chốt 23/11/2026), giống cách Kế hoạch nội dung đưa bài tự dựng vào
    (tools/planner.py prepare). Xuất lại thì thay MP4 và bỏ duyệt cũ để anh xem lại. Không có film.html: clip này không sửa bằng Claude."""
    import studio
    c = get(pid, vid); key = key_of(pid, vid); d = studio.cdir(key); yt = yt_of(c, vid); cr = credit_of(c)
    (d / "project.txt").write_text(pid)
    L = json.loads((d_of(pid, vid) / "lyrics.json").read_text())
    song = L.get("song") or c.get("title") or vid
    story = {"chu_de": f"Karaoke {song} ({L.get('song_py') or ''})", "kieu_hook": "karaoke", "cau_truc": "MV + lời chữ Hán / pinyin / tiếng Anh",
             "tu_khoa": [], "tom_tat": " / ".join(("" if L.get("lang") != "vi" else " ").join(ch["h"] for ch in ln["chars"]) for ln in L.get("lines", [])[:6]), "mo_ta": c.get("title"), "credit": cr}
    (d / "content.json").write_text(json.dumps({"lyricclip": {"pid": pid, "vid": vid}, "duration": L.get("dur"), "scenes": [], "texts": [], "speech": [],
                                                "audio": {"kind": "music"}, "pace": {}, "rhythm": {}, "story": story}, ensure_ascii=False, indent=1))
    (d / "story.json").write_text(json.dumps(story, ensure_ascii=False, indent=1))
    for f in ("approved.json", "gate.json", "cover.jpg", "publish.json"):   # bản mới: duyệt lại từ đầu, Bộ đăng viết lại theo lời mới
        (d / f).unlink(missing_ok=True)
    shutil.copy2(d_of(pid, vid) / "out.mp4", d / f"{key}_clone.mp4")
    cover(key, L)
    studio.set_status(key, "done", 1, "Clip karaoke đã xuất")
    acc = f"lyric:{pid}"; now = int(time.time())
    a_ = {"platform": "lyric", "handle": pid, "url": "", "followers": 0, "name": "Clip karaoke", "metric_name": "views", "scanned": 0, "updated": now}
    seg = f" ({int(c.get('start') or 0) // 60}:{int(c.get('start') or 0) % 60:02d})"
    v_ = {"id": vid, "url": f"https://www.youtube.com/watch?v={yt}", "caption": f"{song} · karaoke{seg}" + (f" · Credit: {cr}" if cr else ""), "ts": now, "views": 0, "likes": None, "comments": None,
          "shares": None, "duration": L.get("dur") or 0, "thumb": f"clone/{key}/cover.jpg", "pinned": False, "metric": 0, "outlier": 0, "metric_name": "views", "key": key,
          "platform": "lyric", "account": acc, "handle": "clip-karaoke", "top": True, "first_seen": now, "updated": now}
    def fn(db):
        db["accounts"].setdefault(acc, a_)
        db["videos"].setdefault(key, v_).update(updated=now, caption=v_["caption"], thumb=v_["thumb"])
    radar.update_db(fn)
    return key


def cover(key: str, L: dict) -> None:
    """Ảnh bìa cho thẻ ở Video ngắn (23/11/2026: thẻ clip karaoke đen trơn): khung lúc câu đầu đang hát dở, có đủ video + chữ."""
    import studio
    d = studio.cdir(key); ln = (L.get("lines") or [{}])[0]
    t = min(max(0.5, (ln.get("start", 0) + ln.get("end", 0)) / 2), max(0.5, (L.get("dur") or 2) - 0.5))
    _sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", str(d / f"{key}_clone.mp4"), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", str(d / "cover.jpg")])


# ---------------------------------------------------------------- dựng
def hd(vid: str, d: Path):
    """Tải 1 lần bản ≤1080p (ưu tiên h264) vào data/lyricclip/<pid>/_src/ (dùng chung cho mọi clip cắt từ cùng MV):
    khung video trên clip rộng 1080px, bản 360p ở media/ phóng lên bị mờ."""
    old = d / "src.mp4"
    d = d.parent / "_src"; d.mkdir(parents=True, exist_ok=True)
    dest = d / f"{vid}.mp4"
    if old.exists() and not dest.exists():   # clip làm trước khi có _src: chuyển bản đã tải sang chỗ chung
        old.replace(dest)
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    import yt_dlp
    fmt = "bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b"
    try:
        with yt_dlp.YoutubeDL({"outtmpl": str(d / f"{vid}.%(ext)s"), "format": fmt, "merge_output_format": "mp4", "max_filesize": 1500 * 2**20,
                               "quiet": True, "no_warnings": True, "noprogress": True, "remote_components": ["ejs:github"], **radar.yt_auth()}) as ydl:   # 24/12/2026: thiếu bộ giải n-challenge thì YouTube trả 403
            ydl.download([f"https://www.youtube.com/watch?v={vid}"])
    except Exception:
        return None
    if not dest.exists() and (d / "src.mp4").exists():
        (d / "src.mp4").replace(dest)
    return dest if dest.exists() else None


def run(pid: str, cid: str) -> None:
    import lyricclip_vi
    if lyricclip_vi.is_vi(pid):
        return lyricclip_vi.run(pid, cid)
    vid = cid   # tên cũ trong hàm: vid = id clip; yt = id YouTube của MV
    c = get(pid, vid); d = d_of(pid, vid); yt = yt_of(c, cid)
    step = lambda s, p=None: put(pid, vid, state="running", step=s, error=None, **({"prog": p} if p is not None else {}))
    try:
        step("Đang tải video gốc…", 0.05)
        src = _src_of(pid, yt, c.get("handle") or "")   # bản HD dùng chung (bản ở media/ chỉ 360p); lỗi thì dùng tạm 360p
        full = _dur(src)
        a = max(0.0, float(c.get("start") or 0)); b = float(c.get("end") or 0) or full
        b = min(b, full)
        if b - a < 2:
            raise RuntimeError(f"Đoạn cắt quá ngắn ({a:.1f}–{b:.1f}s)")
        step("Đang cắt đoạn + tách tiếng…", 0.12)
        seg, wav = d / "seg.mp4", d / "seg.wav"
        _sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", str(src), "-c:v", "libx264", "-preset", "fast", "-crf", "17",
             "-c:a", "aac", "-b:a", "192k", str(seg)])
        _sh(["ffmpeg", "-v", "error", "-y", "-i", str(seg), "-ac", "1", "-ar", "16000", str(wav)])
        dur = _dur(seg)
        sg = song_get(pid, yt)
        if sg.get("state") == "done" and sg.get("lines"):   # đã nghe cả bài: cắt lời ra, không nghe lại
            lines = _slice(sg, a, b)
        else:
            step("Whisper đang nghe lời bài hát…", 0.2)
            lines = _split(hear(wav))
        if not lines:
            raise RuntimeError("Whisper không nghe ra lời tiếng Trung nào trong đoạn này")
        step(f"Claude đang soát lời + dịch tiếng Anh ({len(lines)} dòng)…", 0.4)
        song, lyr = polish(pid, lines, c.get("title") or "")
        from pypinyin import Style, pinyin
        sp = " ".join(p[0] for p in pinyin(song, style=Style.TONE)).title() if song else ""
        (d / "lyrics.json").write_text(json.dumps({"dur": dur, "song": song, "song_py": sp, "lines": lyr}, ensure_ascii=False, indent=1))
        render(pid, vid, step)
        step("Đưa vào Video ngắn · Chờ duyệt…", 0.98)
        key = publish(pid, vid)
        put(pid, vid, state="done", step="", prog=1, error=None, done_at=time.time(), key=key)
    except BaseException as e:  # noqa: BLE001
        put(pid, vid, state="error", step="", error=f"{type(e).__name__}: {str(e)[:300]}")


def _rules(pid: str) -> str:
    """Góp ý chung anh đã tick "Áp dụng cho mọi video sau" (projects/<pid>/skills/gop-y-chung.md): áp cho cả clip karaoke."""
    try:
        import learned
        r = learned.rules(pid)
        return ("\nGÓP Ý CHUNG CỦA ANH (luôn làm theo):\n" + "\n".join("- " + x["text"] for x in r) + "\n") if r else ""
    except Exception:
        return ""


def _build(lines: list[dict], old: list[dict]) -> list[dict]:
    """Dòng Claude trả (start, end, han, en, words) → dòng lyrics.json: giữ mốc từng chữ của dòng cũ trùng chữ, chữ mới chia đều; pinyin máy ghép."""
    import difflib
    from pypinyin import Style, pinyin
    out = []
    for x in lines:
        h = re.sub(r"[^\u3400-\u9fff]", "", x.get("han") or "")
        if not h:
            continue
        a, b = float(x.get("start") or 0), float(x.get("end") or 0)
        if b <= a:
            b = a + 0.45 * len(h)
        ref = max(old, key=lambda l: difflib.SequenceMatcher(None, "".join(c["h"] for c in l["chars"]), h).ratio()
                  - (0 if abs(l["start"] - a) < 1.5 else 1), default=None)
        if ref and "".join(c["h"] for c in ref["chars"]) == h and abs(ref["start"] - a) < 0.3 and abs(ref["end"] - b) < 0.3:
            cs = [[c["h"], c["s"], c["e"]] for c in ref["chars"]]   # dòng không đổi: giữ nguyên mốc từng chữ
        else:
            st = (b - a) / len(h); cs = [[c, round(a + k * st, 3), round(a + (k + 1) * st, 3)] for k, c in enumerate(h)]
        py = [p[0] for p in pinyin(h, style=Style.TONE, heteronym=False)]
        words, pos = [], 0
        for w in x.get("words") or []:
            ww = re.sub(r"[^\u3400-\u9fff]", "", str(w[0] if isinstance(w, list) else ""))
            if ww and h[pos:pos + len(ww)] == ww:
                words.append({"a": pos, "b": pos + len(ww), "en": str(w[1]).strip()}); pos += len(ww)
        out.append({"start": cs[0][1], "end": cs[-1][2], "en": (x.get("en") or "").strip(), "words": words,
                    "chars": [{"h": c[0], "p": py[n] if n < len(py) else "", "s": c[1], "e": c[2]} for n, c in enumerate(cs)]})
    return sorted(out, key=lambda l: l["start"])


def feedback_fix(key: str, text: str) -> bool:
    """03/12/2026 (anh): góp ý ở Duyệt & sửa cho clip karaoke → Claude sửa ĐÚNG theo góp ý (lời, tiếng Anh, nghĩa từ, mốc hiện chữ,
    bỏ / thêm dòng, đổi đoạn cắt) → vẽ + ghép lại → về Chờ duyệt. Bản trước giữ ở lyrics.prev.json + out.prev.mp4."""
    import studio
    meta = json.loads((studio.cdir(key) / "content.json").read_text()).get("lyricclip") or {}
    pid, vid = meta["pid"], meta["vid"]
    import lyricclip_vi
    if lyricclip_vi.is_vi(pid):
        return lyricclip_vi.feedback_fix(key, pid, vid, text)
    c = get(pid, vid); d = d_of(pid, vid)
    st = lambda m, p: studio.set_status(key, "fix", p, m)
    L = json.loads((d / "lyrics.json").read_text())
    a0 = float(c.get("start") or 0); b0 = float(c.get("end") or 0) or a0 + float(L.get("dur") or 0)
    cur = [{"i": i, "start": round(l["start"], 2), "end": round(l["end"], 2), "han": "".join(ch["h"] for ch in l["chars"]), "en": l.get("en") or "",
            "words": [["".join(ch["h"] for ch in l["chars"][w["a"]:w["b"]]), w["en"]] for w in l.get("words") or []]} for i, l in enumerate(L["lines"])]
    sg = song_get(pid, yt_of(c, vid))
    song = [{"s": round(l["s"], 1), "e": round(l["e"], 1), "han": l["han"]} for l in sg.get("lines") or []]
    hist = d / "feedback.json"
    H = json.loads(hist.read_text()) if hist.exists() else []
    prompt = ("Em sửa 1 clip karaoke 9:16 (MV + lời chữ Hán / pinyin / tiếng Anh) cho người nói tiếng Anh học tiếng Trung HSK 1.\n"
              "Chủ kênh vừa góp ý. Làm ĐÚNG VÀ ĐỦ từng ý trong góp ý, không sửa gì ngoài góp ý (dòng không bị nhắc thì giữ nguyên y hệt).\n"
              "Mốc [m:ss] trong góp ý là giờ TRONG CLIP (0:00 = đầu clip), cùng hệ với start/end của các dòng.\n"
              f"Clip đang cắt từ giây {a0:.1f} tới {b0:.1f} của bài (dài {b0 - a0:.1f}s). Tên bài: {L.get('song') or c.get('title') or ''}.\n"
              "Trả về DUY NHẤT 1 object JSON:\n"
              "{\"clip\": null hoặc {\"start\": giây trong BÀI, \"end\": giây trong BÀI} (CHỈ khi góp ý đòi đổi đoạn cắt / dài ngắn),\n"
              " \"lines\": [TOÀN BỘ dòng sau khi sửa, theo thứ tự: {\"start\": giây trong clip, \"end\": giây, \"han\": \"chữ Hán giản thể, ≤ 7 chữ, không dấu câu\","
              " \"en\": \"câu tiếng Anh A2 ≤ ~8 từ, viết hoa chữ đầu, không chấm cuối\", \"words\": [[\"từ\", \"nghĩa 1–2 từ\"], ...] (ghép các từ lại đúng bằng han)}],\n"
              " \"done\": \"1–2 câu tiếng Việt: đã sửa gì\"}\n"
              "Nếu đổi đoạn cắt thì lines tính theo clip MỚI (lấy lời trong LỜI CẢ BÀI, trừ giây bắt đầu mới).\n"
              + _rules(pid) +
              ("\nGÓP Ý CÁC LẦN TRƯỚC (đã làm, đừng làm hỏng lại):\n" + "\n".join("- " + h["text"] for h in H[-5:]) + "\n" if H else "") +
              "\nDÒNG HIỆN TẠI:\n" + json.dumps(cur, ensure_ascii=False) +
              "\n\nLỜI CẢ BÀI (máy nghe + đọc chữ in sẵn trong MV, mốc theo giây trong BÀI):\n" + json.dumps(song, ensure_ascii=False) +
              "\n\nGÓP Ý CỦA ANH:\n" + text)
    st("Claude đang sửa theo góp ý…", 0.1)
    r = llm.ask("claude", prompt, ROOT, [ROOT], timeout=600)
    m = re.search(r"\{.*\}", r.stdout or "", re.S)
    try:
        out = json.loads(m.group(0)) if m else None
    except Exception:
        out = None
    if not out or not out.get("lines"):
        studio.set_status(key, "error", 1, "Claude không trả bản sửa hợp lệ, thử gửi lại góp ý"); return False
    shutil.copy2(d / "lyrics.json", d / "lyrics.prev.json")
    if (d / "out.mp4").exists():
        shutil.copy2(d / "out.mp4", d / "out.prev.mp4")
    cl = out.get("clip") or None
    if cl and (abs(float(cl.get("start", a0)) - a0) > 0.05 or abs(float(cl.get("end", b0)) - b0) > 0.05):
        na, nb = max(0.0, float(cl.get("start", a0))), float(cl.get("end", b0))
        put(pid, vid, start=round(na, 2), end=round(nb, 2))
        st("Đang cắt lại đoạn mới…", 0.3)
        src = _src_of(pid, yt_of(c, vid), c.get("handle") or "")
        _sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{na:.3f}", "-to", f"{nb:.3f}", "-i", str(src), "-c:v", "libx264", "-preset", "fast", "-crf", "17",
             "-c:a", "aac", "-b:a", "192k", str(d / "seg.mp4")])
        L["dur"] = _dur(d / "seg.mp4")
    elif not (d / "seg.mp4").exists():   # đoạn cắt đã bị dọn: cắt lại đúng đoạn cũ
        src = _src_of(pid, yt_of(c, vid), c.get("handle") or "")
        _sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{a0:.3f}", "-to", f"{b0:.3f}", "-i", str(src), "-c:v", "libx264", "-preset", "fast", "-crf", "17",
             "-c:a", "aac", "-b:a", "192k", str(d / "seg.mp4")])
    L["lines"] = _build(out["lines"], L["lines"])
    (d / "lyrics.json").write_text(json.dumps(L, ensure_ascii=False, indent=1))
    H.append({"t": time.time(), "text": text, "done": out.get("done") or ""}); hist.write_text(json.dumps(H, ensure_ascii=False, indent=1))
    render(pid, vid, lambda m, p=None: st(m, 0.3 + 0.6 * (p or 0)))
    publish(pid, vid)
    put(pid, vid, state="done", step="", prog=1, error=None, done_at=time.time(), key=key)
    studio.set_status(key, "done", 1, "Đã sửa theo góp ý: " + (out.get("done") or "xong")[:160])
    return True


def render(pid: str, vid: str, step=lambda *a, **k: None) -> Path:
    """Vẽ nửa dưới karaoke (canvas, thuần hàm theo thời gian) rồi ghép video lên trên. Sửa lyrics.json tay xong gọi lại hàm này."""
    import lyricclip_vi
    if lyricclip_vi.is_vi(pid):
        return lyricclip_vi.render(pid, vid, step)
    c = get(pid, vid); d = d_of(pid, vid)
    L = json.loads((d / "lyrics.json").read_text()); dur = L["dur"]
    L["credit"] = credit_of(c)
    film = d / "panel.html"
    logo = ROOT / "projects" / pid / "brand" / "avatar_1080.png"   # watermark góc dưới trái: avatar kênh nếu có
    film.write_text((TOOLS / "lyricclip.html").read_text().replace("/*__LYR__*/null", json.dumps(L, ensure_ascii=False))
                    .replace('/*__WM__*/""', json.dumps(PRJ.load(pid).get("channel") or "", ensure_ascii=False))
                    .replace("/*__LOGO__*/", logo.as_uri() if logo.exists() else ""))
    frames = d / "frames"; shutil.rmtree(frames, ignore_errors=True)
    step("Đang vẽ phần lời karaoke…", 0.55)
    _sh(["node", str(TOOLS / "shots.cjs"), str(film), str(frames), "all", f"{dur:.3f}"], timeout=3600)
    step("Đang ghép video 9:16…", 0.9)
    cut = c.get("crop", "cut") == "cut"
    k = float(c.get("cut") or CUT_DEFAULT)
    # cut: bỏ k phần đáy, cắt 2 bên cho đúng 16:9 rồi phóng lên khung 1080×608; keep: thu nguyên khung
    vf = (f"crop=iw*(1-{k}):ih*(1-{k}):iw*{k}/2:0," if cut else "") + f"scale=1080:{TOP_H}:force_original_aspect_ratio=increase,crop=1080:{TOP_H},setsar=1"
    out = d / "out.mp4"
    _sh(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", str(frames / "f%05d.jpg"), "-i", str(d / "seg.mp4"),
         "-filter_complex", f"[1:v]{vf}[top];[0:v][top]overlay=0:{TOP_Y}:shortest=1,format=yuv420p[v]",
         "-map", "[v]", "-map", "1:a?", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "192k",
         "-movflags", "+faststart", "-shortest", str(out)], timeout=3600)
    shutil.rmtree(frames, ignore_errors=True)
    return out


if __name__ == "__main__":   # python tools/lyricclip.py <pid> <vid> [render]
    if len(sys.argv) > 3 and sys.argv[3] == "render":
        print(render(sys.argv[1], sys.argv[2]))
    else:
        run(sys.argv[1], sys.argv[2]); print(json.dumps(get(sys.argv[1], sys.argv[2]), ensure_ascii=False))

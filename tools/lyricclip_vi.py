"""Clip karaoke 9:16 tiếng Việt: "học tiếng Việt qua bài hát" cho người nói tiếng Anh.

Dùng chung với tools/lyricclip.py: bàn cắt, lưu clip, tải MV, cắt lời theo đoạn (_slice), điệp khúc (_chorus), đưa vào Video ngắn (publish).
Phần RIÊNG tiếng Việt ở đây:
  - Whisper nghe tiếng Việt, đơn vị là ÂM TIẾT (thay cho chữ Hán); không pinyin, không OCR chữ Hán.
  - Claude soát lời + chia cụm từ ("cà phê" = 1 cụm 2 âm tiết) + nghĩa tiếng Anh từng cụm + câu tiếng Anh A2.
  - Khuôn vẽ thẻ viền đen: tools/lyricclip-vi.html (lib-xc.js), video nằm trong thẻ viền đen.
Dự án bật bằng project.json → "lyric_lang": "vi". lyricclip.py tự chuyển sang module này (run, song_run, render, feedback_fix).
Dữ liệu giống bản tiếng Trung: lines[].chars[] = {h: âm tiết, p: "", s, e}; words[] = {a, b, en} theo chỉ số âm tiết.
"""
from __future__ import annotations

import difflib
import json
import re
import shutil
import tempfile
import time
from pathlib import Path

import lyricclip as LC
import llm
import project as PRJ

ROOT, TOOLS = LC.ROOT, LC.TOOLS
VX, VY, VW, VH = 60, 250, 960, 540   # ô video trong khung 1080×1920 (khớp tools/lyricclip-vi.html)
MAXN = 10                            # tối đa 10 âm tiết một dòng hiện (1 câu hát trọn, đỡ nháy chữ)
COLORS = ["yel", "mint", "pink", "purple"]
SYL = re.compile(r"[^\W\d_]+")       # 1 âm tiết = 1 chuỗi chữ cái (giữ dấu tiếng Việt)


def is_vi(pid: str) -> bool:
    try:
        return json.loads((ROOT / "projects" / pid / "project.json").read_text()).get("lyric_lang") == "vi"
    except Exception:
        return False


def toks(s: str) -> list[str]:
    return SYL.findall(s or "")


def text_of(cs) -> str:
    return " ".join((c[0] if isinstance(c, (list, tuple)) else c["h"]) for c in cs)


# ---------------------------------------------------------------- nghe
def hear(wav: Path) -> list[dict]:
    """Whisper (mlx, large-v3-turbo) nghe tiếng Việt: [{chars: [[âm tiết, đầu, cuối]]}] theo câu Whisper chia."""
    exe = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    with tempfile.TemporaryDirectory() as td:
        LC._sh([exe, str(wav), "--model", "mlx-community/whisper-large-v3-turbo", "--language", "vi", "--word-timestamps", "True",
                "--output-format", "json", "--output-dir", td, "--output-name", "w", "--condition-on-previous-text", "False",
                "--initial-prompt", "Lời bài hát tiếng Việt."], timeout=1800)
        segs = json.loads((Path(td) / "w.json").read_text()).get("segments", [])
    out = []
    for s in segs:
        cs = []
        for w in s.get("words") or []:
            ts = toks(w["word"])
            if not ts:
                continue
            a, b = float(w["start"]), float(w["end"]); st = (b - a) / len(ts)
            cs += [[t, round(a + i * st, 3), round(a + (i + 1) * st, 3)] for i, t in enumerate(ts)]
        if cs:
            out.append({"chars": cs})
    return out


HALLU = re.compile(r"(?i)subscribe|đăng ký kênh|cảm ơn các bạn đã xem|hẹn gặp lại|ghiền mì gõ|like và share")


def _title_of(pid: str, yt: str) -> str:
    for f in (LC.DATA / pid).glob("*/clip.json"):
        try:
            c = json.loads(f.read_text())
        except Exception:
            continue
        if LC.yt_of(c, f.parent.name) == yt and c.get("title"):
            return c["title"]
    return ""


def ref_lines(pid: str, yt: str, heard: list[list]) -> tuple[list[dict], dict]:
    """Lời CHUẨN (tools/lyricref.py): file anh dán _src/<yt>.ref.txt (lời thô hoặc 1 link hopamchuan) → không có thì tự tìm trên Hợp Âm Chuẩn.
    Chữ lấy từ lời chuẩn, Whisper chỉ canh giờ. Trả ([], {}) khi không tìm được."""
    import lyricref as R
    LC._song_put(pid, yt, step="Đang lấy lời chuẩn (Hợp Âm Chuẩn) + khớp giờ…")
    title = _title_of(pid, yt)
    f = LC.DATA / pid / "_src" / f"{yt}.ref.txt"
    best = {}
    if f.exists():
        txt = f.read_text().strip()
        if re.match(r"https?://", txt):
            name, ph = R.hac_page(txt.split()[0]); src = txt.split()[0]
        else:
            name, ph, src = title, R.parse_text(txt.splitlines()), "ref.txt"
        lines, r = R.align(heard, ph)
        best = {"url": src, "name": name, "lines": lines, "match": r}
    elif title:
        best = R.best_ref(title, heard)
    if not best.get("lines"):
        return [], {}
    LC._song_put(pid, yt, step="Claude soát lỗi gõ của trang lời…")
    ask = lambda p: llm.ask("claude", p, ROOT, [ROOT], timeout=300).stdout or ""
    lines = R.fix_typos(best["lines"], best.get("name") or title, ask)
    return lines, {"url": best["url"], "name": best.get("name") or "", "match": best["match"]}


def song_run(pid: str, yt: str, handle: str = "") -> None:
    """Nghe lời cả bài 1 lần (làn lời + điệp khúc cho bàn cắt), giống lyricclip.song_run nhưng tiếng Việt."""
    try:
        LC._song_put(pid, yt, state="running", step="Đang tải MV…", error=None)
        src = LC._src_of(pid, yt, handle)
        LC._song_put(pid, yt, step="Whisper đang nghe cả bài (tiếng Việt)…")
        with tempfile.TemporaryDirectory() as td:
            wav = Path(td) / "a.wav"
            LC._sh(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", str(wav)])
            raw = LC._split(hear(wav), 16)
        dd = []   # Whisper lặp 1 câu liền nhau / câu bịa kiểu "đăng ký kênh": bỏ
        for ln in raw:
            h = text_of(ln["chars"])
            if HALLU.search(h) or (dd and h == text_of(dd[-1]["chars"]) and ln["chars"][0][1] - dd[-1]["chars"][0][1] < 10):
                continue
            dd.append(ln)
        heard = [c for ln in dd for c in ln["chars"]]
        lines, ref = ref_lines(pid, yt, heard)
        if not lines:   # không có lời chuẩn: dùng lời máy nghe (Claude soát sau), bàn cắt báo cần soát
            lines = [{"s": ln["chars"][0][1], "e": ln["chars"][-1][2], "han": text_of(ln["chars"]), "py": "", "chars": ln["chars"]} for ln in dd]
        LC._chorus(lines)
        LC._song_put(pid, yt, state="done", step="", lines=lines, dur=LC._dur(src), t=time.time(), lang="vi", heard=heard, ref=ref,
                     warn="" if ref else "Không tìm thấy lời chuẩn trên Hợp Âm Chuẩn: lời do máy nghe, cần soát. Dán lời vào _src/" + yt + ".ref.txt rồi nghe lại.")
    except BaseException as e:  # noqa: BLE001
        LC._song_put(pid, yt, state="error", step="", error=f"{type(e).__name__}: {str(e)[:300]}")


# ---------------------------------------------------------------- soát + dịch
def _align(cs: list[list], new: list[str]) -> list[list]:
    """Khớp lời đã sửa (danh sách âm tiết) vào mốc Whisper: âm tiết trùng giữ mốc, âm tiết mới chia đều khoảng giữa."""
    old = [c[0].lower() for c in cs]
    t = [None] * len(new)
    for blk in difflib.SequenceMatcher(None, old, [x.lower() for x in new], autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            t[blk.b + k] = (cs[blk.a + k][1], cs[blk.a + k][2])
    a0, b0 = cs[0][1], cs[-1][2]; i = 0
    while i < len(new):
        if t[i] is not None:
            i += 1; continue
        j = i
        while j < len(new) and t[j] is None:
            j += 1
        lo = t[i - 1][1] if i > 0 else a0
        hi = t[j][0] if j < len(new) else b0
        if hi <= lo:
            hi = lo + 0.25 * (j - i)
        st = (hi - lo) / (j - i)
        for k in range(i, j):
            t[k] = (round(lo + (k - i) * st, 3), round(lo + (k - i + 1) * st, 3))
        i = j
    return [[h, a, b] for h, (a, b) in zip(new, t)]


def _words(syl: list[str], ws) -> list[dict]:
    """[["cà phê", "coffee"], …] → [{a, b, en}] theo chỉ số âm tiết; cụm không khớp thì bỏ nghĩa cụm đó."""
    out, pos = [], 0
    for w in ws or []:
        if not isinstance(w, list) or len(w) < 2:
            continue
        tw = toks(str(w[0]))
        if tw and [x.lower() for x in syl[pos:pos + len(tw)]] == [x.lower() for x in tw]:
            out.append({"a": pos, "b": pos + len(tw), "en": str(w[1]).strip()}); pos += len(tw)
        elif tw:
            k = next((p for p in range(pos, len(syl) - len(tw) + 1) if [x.lower() for x in syl[p:p + len(tw)]] == [x.lower() for x in tw]), None)
            if k is not None:
                out.append({"a": k, "b": k + len(tw), "en": str(w[1]).strip()}); pos = k + len(tw)
    return out


ASK = ("Người xem: NGƯỜI NÓI TIẾNG ANH mới học tiếng Việt. Mỗi dòng trả:\n"
       "- vi: lời ĐÚNG, đủ dấu, đúng chính tả, không dấu câu. Biết bài thì dùng đúng lời gốc (Whisper hay nghe nhầm dấu, nhầm anh/em,"
       " nhầm từ gần âm); không biết thì chỉ sửa chữ vô nghĩa rõ ràng. Số âm tiết được khác dòng gốc một chút (máy tự khớp mốc giờ).\n"
       "- Giữ TRỌN 1 câu hát trong 1 phần tử (người xem cần đọc kịp, đừng chia vụn: \"Vậy thì hãy cứ bước đi xa nơi này\" là 1 phần tử). Chỉ tách khi câu dài hơn 10 âm tiết, thành nhiều phần tử CÙNG số i, ngắt ở ranh giới cụm từ / nhịp hát.\n"
       "- words: tách vi thành CỤM TỪ theo nghĩa (\"cà phê\", \"người yêu\", \"xa dần\" là 1 cụm), ghép các cụm lại phải đúng bằng vi;"
       " nghĩa = 1–3 từ tiếng Anh dễ, đúng nghĩa trong câu (anh: I / you tuỳ ngữ cảnh, em: I / you, ơi: hey, rồi: already).\n"
       "- en: câu tiếng Anh đơn giản trình độ A2, tối đa ~8 từ, đúng chủ ngữ theo ngữ cảnh bài; ẩn dụ dịch nghĩa đen; viết hoa chữ đầu, không chấm cuối.\n")


def merge_short(lines: list[dict], maxn: int = MAXN, gap: float = 0.45) -> list[dict]:
    """Whisper hay chia 1 câu hát thành 2 mẩu ngắn ("Vậy thì hãy cứ bước đi" / "xa nơi này") → chữ nháy liên tục.
    Gộp 2 dòng liền nhau khi cách nhau < 0,45 s và gộp lại vẫn ≤ 10 âm tiết, hoặc dòng sau chỉ 1–3 âm tiết."""
    out = []
    for ln in lines:
        cs = ln["chars"]
        if out:
            pv = out[-1]["chars"]
            if cs[0][1] - pv[-1][2] < gap and (len(pv) + len(cs) <= maxn or (len(cs) <= 3 and len(pv) + len(cs) <= maxn + 3)):
                out[-1] = {"chars": pv + cs}; continue
        out.append({"chars": list(cs)})
    return out


REF_NOTE = ("LỜI NÀY ĐÃ CHUẨN (lấy từ lời gốc, đã khớp giờ): giữ ĐÚNG TỪNG CHỮ, không sửa, không thêm bớt; ghép các phần tử cùng i phải ra đúng"
            " nguyên văn dòng gốc. Việc của em chỉ là tách dòng dài, chia cụm từ, nghĩa tiếng Anh.\n")


def polish(pid: str, lines: list[dict], title: str, ref: bool = False) -> tuple[str, list[dict]]:
    lines = merge_short(lines)
    src = [{"i": i, "vi": text_of(ln["chars"])} for i, ln in enumerate(lines)]
    prompt = (("Đây là lời CHUẨN một bài hát tiếng Việt, từng dòng. Tiêu đề video: " + title + "\n" + REF_NOTE if ref else
               "Đây là lời một bài hát tiếng Việt do máy nghe (Whisper) chép lại, từng dòng. Tiêu đề video: " + title + "\n") + ASK +
              "Trả về DUY NHẤT một object JSON: {\"song\": \"tên bài (tiếng Việt, đủ dấu)\", \"lines\": [{\"i\": số dòng gốc, \"vi\": \"...\","
              " \"words\": [[\"cụm\", \"nghĩa\"], ...], \"en\": \"...\"}]}\n" + LC._rules(pid) + "Dữ liệu:\n" + json.dumps(src, ensure_ascii=False))
    song, by = "", {}
    try:
        r = llm.ask("claude", prompt, ROOT, [ROOT], timeout=600)
        m = re.search(r"\{.*\}", r.stdout, re.S)
        d = json.loads(m.group(0)) if m else {}
        song = (d.get("song") or "").strip()
        for x in d.get("lines") or []:
            by.setdefault(int(x["i"]), []).append(x)
    except Exception:
        pass
    out = []
    for i, ln in enumerate(lines):
        cs = [list(c) for c in ln["chars"]]
        parts = [dict(x, syl=toks(x.get("vi") or "")) for x in by.get(i, [])]
        parts = [x for x in parts if x["syl"]]
        full = [s for x in parts for s in x["syl"]]
        if not full and by and any(j > i for j in by) and any(j < i for j in by):   # Claude bỏ dòng này (rác / trùng): bỏ theo
            continue
        if ref and full != [c[0] for c in cs]:   # lời chuẩn: Claude đổi chữ → không nhận, giữ nguyên văn, chỉ lấy câu tiếng Anh
            en = " ".join((x.get("en") or "").strip() for x in parts).strip() if len(parts) == 1 else ""
            parts = [{"syl": [c[0] for c in cs[k:k + MAXN]], "en": en if len(cs) <= MAXN else "", "words": parts[0].get("words") if len(parts) == 1 else []}
                     for k in range(0, len(cs), MAXN)]
            full = [c[0] for c in cs]
        elif not full or abs(len(full) - len(cs)) > max(3, len(cs) // 2):   # Claude lỗi / lệch nhiều: giữ bản nghe, chia máy ≤ 8 âm tiết
            parts = [{"syl": [c[0] for c in cs[k:k + MAXN]], "en": "", "words": []} for k in range(0, len(cs), MAXN)]
        else:
            cs = _align(cs, full)
        k = 0
        for x in parts:
            seg = cs[k:k + len(x["syl"])]; k += len(x["syl"])
            if seg:
                out.append({"start": seg[0][1], "end": seg[-1][2], "en": (x.get("en") or "").strip(), "words": _words(x["syl"], x.get("words")),
                            "chars": [{"h": c[0], "p": "", "s": c[1], "e": c[2]} for c in seg]})
    return song, fill_en(out)


def fill_en(out: list[dict]) -> list[dict]:
    """Dòng chưa có tiếng Anh: bỏ nếu là rác Whisper, còn lại hỏi Claude dịch riêng. Không dòng nào lên hình thiếu tiếng Anh."""
    out = [l for l in out if l.get("en") or (len(l["chars"]) >= 2 and not HALLU.search(text_of(l["chars"])))]
    miss = [i for i, l in enumerate(out) if not l.get("en")]
    if miss:
        prompt = ("Dịch từng dòng lời bài hát tiếng Việt sau.\n" + ASK + "Trả về DUY NHẤT JSON: {\"lines\": [{\"i\": số, \"en\": \"...\", \"words\": [[\"cụm\", \"nghĩa\"], ...]}]}"
                  " (KHÔNG sửa lời; dòng vô nghĩa do máy nghe nhầm thì en = \"-\").\nDữ liệu:\n" + json.dumps([{"i": i, "vi": text_of(out[i]["chars"])} for i in miss], ensure_ascii=False))
        try:
            r = llm.ask("claude", prompt, ROOT, [ROOT], timeout=300)
            m = re.search(r"\{.*\}", r.stdout, re.S)
            for x in (json.loads(m.group(0)) if m else {}).get("lines") or []:
                i = int(x["i"]); en = (x.get("en") or "").strip()
                if i in miss and en:
                    out[i]["en"] = en; out[i]["words"] = _words([c["h"] for c in out[i]["chars"]], x.get("words"))
        except Exception:
            pass
    return [l for l in out if l.get("en") and l["en"] != "-"]


# ---------------------------------------------------------------- xuất
def run(pid: str, cid: str) -> None:
    vid = cid; c = LC.get(pid, vid); d = LC.d_of(pid, vid); yt = LC.yt_of(c, cid)
    step = lambda s, p=None: LC.put(pid, vid, state="running", step=s, error=None, **({"prog": p} if p is not None else {}))
    try:
        step("Đang tải video gốc…", 0.05)
        src = LC._src_of(pid, yt, c.get("handle") or "")
        full = LC._dur(src)
        a = max(0.0, float(c.get("start") or 0)); b = min(float(c.get("end") or 0) or full, full)
        if b - a < 2:
            raise RuntimeError(f"Đoạn cắt quá ngắn ({a:.1f}–{b:.1f}s)")
        step("Đang cắt đoạn + tách tiếng…", 0.12)
        seg, wav = d / "seg.mp4", d / "seg.wav"
        LC._sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", str(src), "-c:v", "libx264", "-preset", "fast", "-crf", "17",
                "-c:a", "aac", "-b:a", "192k", str(seg)])
        LC._sh(["ffmpeg", "-v", "error", "-y", "-i", str(seg), "-ac", "1", "-ar", "16000", str(wav)])
        dur = LC._dur(seg)
        sg = LC.song_get(pid, yt)
        if sg.get("state") == "done" and sg.get("lines") and sg.get("lang") == "vi":
            lines = LC._slice(sg, a, b)
        else:
            step("Whisper đang nghe lời bài hát…", 0.2)
            lines = LC._split(hear(wav), 16)
        while lines and len(lines[0]["chars"]) < 2 and lines[0]["chars"][0][2] < 0.8:   # mẩu đuôi câu trước sót ở đầu clip
            lines = lines[1:]
        if not lines:
            raise RuntimeError("Whisper không nghe ra lời tiếng Việt nào trong đoạn này")
        step(f"Claude đang soát lời + dịch tiếng Anh ({len(lines)} dòng)…", 0.4)
        song, lyr = polish(pid, lines, c.get("title") or "", ref=bool(sg.get("ref")) and sg.get("lang") == "vi")
        if sg.get("ref", {}).get("name") and not song:
            song = sg["ref"]["name"]
        (d / "lyrics.json").write_text(json.dumps({"dur": dur, "song": song, "song_py": "", "lang": "vi", "lines": lyr}, ensure_ascii=False, indent=1))
        render(pid, vid, step)
        step("Đưa vào Video ngắn · Chờ duyệt…", 0.98)
        key = LC.publish(pid, vid)
        LC.put(pid, vid, state="done", step="", prog=1, error=None, done_at=time.time(), key=key)
    except BaseException as e:  # noqa: BLE001
        LC.put(pid, vid, state="error", step="", error=f"{type(e).__name__}: {str(e)[:300]}")


def render(pid: str, vid: str, step=lambda *a, **k: None) -> Path:
    """Vẽ khung karaoke (canvas, thuần hàm theo thời gian) rồi ghép video vào thẻ viền đen."""
    c = LC.get(pid, vid); d = LC.d_of(pid, vid)
    L = json.loads((d / "lyrics.json").read_text()); dur = L["dur"]
    L["credit"] = LC.credit_of(c)
    L["kenh"] = PRJ.load(pid).get("channel") or ""
    L["color"] = c.get("color") or COLORS[sum(map(ord, LC.yt_of(c, vid))) % len(COLORS)]   # mỗi MV 1 màu nhấn cố định
    film = d / "panel.html"
    film.write_text((TOOLS / "lyricclip-vi.html").read_text().replace("/*__LYR__*/null", json.dumps(L, ensure_ascii=False)))
    frames = d / "frames"; shutil.rmtree(frames, ignore_errors=True)
    step("Đang vẽ khung karaoke…", 0.55)
    LC._sh(["node", str(TOOLS / "shots.cjs"), str(film), str(frames), "all", f"{dur:.3f}"], timeout=3600)
    step("Đang ghép video 9:16…", 0.9)
    k = float(c.get("cut") or LC.CUT_DEFAULT)
    vf = (f"crop=iw*(1-{k}):ih*(1-{k}):iw*{k}/2:0," if c.get("crop", "cut") == "cut" else "") + f"scale={VW}:{VH}:force_original_aspect_ratio=increase,crop={VW}:{VH},setsar=1"
    out = d / "out.mp4"
    LC._sh(["ffmpeg", "-v", "error", "-y", "-framerate", str(LC.FPS), "-i", str(frames / "f%05d.jpg"), "-i", str(d / "seg.mp4"),
            "-filter_complex", f"[1:v]{vf}[top];[0:v][top]overlay={VX}:{VY}:shortest=1,format=yuv420p[v]",
            "-map", "[v]", "-map", "1:a?", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "192k",
            "-movflags", "+faststart", "-shortest", str(out)], timeout=3600)
    shutil.rmtree(frames, ignore_errors=True)
    return out


def _build(lines: list[dict], old: list[dict]) -> list[dict]:
    """Dòng Claude trả khi sửa theo góp ý ({start, end, vi, en, words}) → dòng lyrics.json; dòng không đổi giữ mốc từng âm tiết."""
    out = []
    for x in lines:
        syl = toks(x.get("vi") or "")
        if not syl:
            continue
        a, b = float(x.get("start") or 0), float(x.get("end") or 0)
        if b <= a:
            b = a + 0.4 * len(syl)
        ref = next((l for l in old if [c["h"] for c in l["chars"]] == syl and abs(l["start"] - a) < 0.3 and abs(l["end"] - b) < 0.3), None)
        cs = [[c["h"], c["s"], c["e"]] for c in ref["chars"]] if ref else [[s, round(a + k * (b - a) / len(syl), 3), round(a + (k + 1) * (b - a) / len(syl), 3)] for k, s in enumerate(syl)]
        out.append({"start": cs[0][1], "end": cs[-1][2], "en": (x.get("en") or "").strip(), "words": _words(syl, x.get("words")),
                    "chars": [{"h": c[0], "p": "", "s": c[1], "e": c[2]} for c in cs]})
    return sorted(out, key=lambda l: l["start"])


def feedback_fix(key: str, pid: str, vid: str, text: str) -> bool:
    """Góp ý ở Duyệt & sửa cho clip karaoke tiếng Việt: Claude sửa đúng góp ý → vẽ + ghép lại → về Chờ duyệt."""
    import studio
    c = LC.get(pid, vid); d = LC.d_of(pid, vid)
    st = lambda m, p: studio.set_status(key, "fix", p, m)
    L = json.loads((d / "lyrics.json").read_text())
    cur = [{"i": i, "start": round(l["start"], 2), "end": round(l["end"], 2), "vi": text_of(l["chars"]), "en": l.get("en") or "",
            "words": [[text_of(l["chars"][w["a"]:w["b"]]), w["en"]] for w in l.get("words") or []]} for i, l in enumerate(L["lines"])]
    hist = d / "feedback.json"; H = json.loads(hist.read_text()) if hist.exists() else []
    prompt = ("Em sửa 1 clip karaoke 9:16 (MV + lời tiếng Việt / nghĩa từng cụm / câu tiếng Anh) cho người nói tiếng Anh học tiếng Việt.\n"
              "Chủ kênh vừa góp ý. Làm ĐÚNG VÀ ĐỦ từng ý, không sửa gì ngoài góp ý (dòng không bị nhắc thì giữ nguyên y hệt).\n"
              "Mốc [m:ss] trong góp ý là giờ TRONG CLIP. Tên bài: " + (L.get("song") or c.get("title") or "") + "\n" + ASK +
              "Trả về DUY NHẤT JSON: {\"lines\": [TOÀN BỘ dòng sau khi sửa: {\"start\": giây, \"end\": giây, \"vi\": \"...\", \"en\": \"...\", \"words\": [[\"cụm\", \"nghĩa\"], ...]}],"
              " \"song\": \"tên bài nếu góp ý sửa tên, không thì null\", \"done\": \"1–2 câu tiếng Việt: đã sửa gì\"}\n" + LC._rules(pid) +
              ("\nGÓP Ý CÁC LẦN TRƯỚC (đã làm, đừng làm hỏng lại):\n" + "\n".join("- " + h["text"] for h in H[-5:]) + "\n" if H else "") +
              "\nDÒNG HIỆN TẠI:\n" + json.dumps(cur, ensure_ascii=False) + "\n\nGÓP Ý CỦA ANH:\n" + text)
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
    if not (d / "seg.mp4").exists():   # đoạn cắt đã bị dọn: cắt lại đúng đoạn cũ
        a0 = float(c.get("start") or 0); b0 = float(c.get("end") or 0) or a0 + float(L.get("dur") or 0)
        src = LC._src_of(pid, LC.yt_of(c, vid), c.get("handle") or "")
        LC._sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{a0:.3f}", "-to", f"{b0:.3f}", "-i", str(src), "-c:v", "libx264", "-preset", "fast", "-crf", "17",
                "-c:a", "aac", "-b:a", "192k", str(d / "seg.mp4")])
    L["lines"] = _build(out["lines"], L["lines"])
    if out.get("song"):
        L["song"] = out["song"]
    (d / "lyrics.json").write_text(json.dumps(L, ensure_ascii=False, indent=1))
    H.append({"t": time.time(), "text": text, "done": out.get("done") or ""}); hist.write_text(json.dumps(H, ensure_ascii=False, indent=1))
    render(pid, vid, lambda m, p=None: st(m, 0.3 + 0.6 * (p or 0)))
    LC.publish(pid, vid)
    LC.put(pid, vid, state="done", step="", prog=1, error=None, done_at=time.time(), key=key)
    studio.set_status(key, "done", 1, "Đã sửa theo góp ý: " + (out.get("done") or "xong")[:160])
    return True

"""Soát CHỮ của bài dạy tiếng Trung, không gọi LLM: pinyin trên hình có đúng với chữ Hán không (pypinyin),
nghĩa tiếng Anh có khớp từ điển không (CC-CEDICT), có đoạn nào đọc lẻ trợ từ không.

    .venv/bin/python tools/zh_check.py <thư mục clone>      # in các điểm cần xem
    .venv/bin/python tools/zh_check.py <thư mục clone> --fix # bài read-along: sửa luôn pinyin sai rõ ràng trong khối lesson

Dữ liệu: resources/zh/cedict_ts.u8 (CC-CEDICT, CC BY-SA 4.0, mdbg.net).
Mức báo: "sai" = pinyin không phải cách đọc nào của chữ đó · "nghi" = nghĩa không thấy trong từ điển (người duyệt xem lại).
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import readalong  # noqa: E402

HAN = re.compile(r"[一-鿿]")
PARTICLE = readalong.PARTICLE
NEUTRAL_OK = PARTICLE | set("子头儿个上下里边面们么")   # chữ hay mang thanh nhẹ khi đứng cuối từ
STOP = set("a an the to of be is are it sb sth sb's one's for in on at and or with by as that this not no do does very so".split())
_CE: dict | None = None
_CEPY: dict | None = None


def strip_tone(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s.lower().replace("ü", "v")) if not unicodedata.combining(c)).replace("v", "ü")


def readings(ch: str) -> set[str]:
    from pypinyin import Style, pinyin
    out = {x.lower() for x in pinyin(ch, heteronym=True, style=Style.TONE)[0]}
    if ch == "不":
        out.add("bú")
    if ch == "一":
        out |= {"yí", "yì"}
    return out


def suggest(han: str) -> list[str]:
    from pypinyin import Style, pinyin
    return [x[0] for x in pinyin(han, style=Style.TONE)]


def check_pinyin(han: str, py: str) -> list[dict]:
    """So từng âm tiết pinyin với các cách đọc hợp lệ của chữ. Trả [] nếu ổn."""
    chars = HAN.findall(han)
    syl = [s for s in re.split(r"[\s'’]+", py.strip()) if re.search(r"[A-Za-zÀ-ɏǍ-ǜ]", s)]
    syl = [re.sub(r"[^A-Za-zÀ-ɏǍ-ǜ]", "", s) for s in syl]
    if not chars:
        return []
    if len(syl) != len(chars):
        return [{"loai": "pinyin", "muc": "sai", "han": han, "co": py, "nen": " ".join(suggest("".join(chars))),
                 "msg": f"{han}: pinyin \"{py}\" có {len(syl)} âm tiết cho {len(chars)} chữ (viết tách từng âm tiết bằng dấu cách)"}]
    bad = []
    sug = suggest("".join(chars))
    fixed = list(syl)
    for i, (c, s) in enumerate(zip(chars, syl)):
        s = s.lower()
        rd = readings(c)
        ok = s in rd
        if ok and c == "不" and s == "bú":   # 不 chỉ đọc bú khi đứng trước thanh 4 (不对 bú duì, 不客气 bú kè), còn lại là bù (不好 bù hǎo)
            nxt = syl[i + 1].lower() if i + 1 < len(syl) else ""
            ok = bool(re.search("[àèìòùǜ]", nxt))
        if not ok and c in "来去" and i > 0 and chars[i - 1] in "出进回上下过起开" and strip_tone(s) == s and s in {strip_tone(r) for r in rd}:
            ok = True   # bổ ngữ xu hướng 出去 chū qu, 回来 huí lai: đọc nhẹ
        if not ok and strip_tone(s) == s and s in {strip_tone(r) for r in rd}:  # không dấu: chỉ nhận là thanh nhẹ ở cuối từ / trợ từ
            if c == "一" and 0 < i < len(chars) - 1 and chars[i - 1] == chars[i + 1]:   # 听一听 tīng yi tīng: 一 giữa động từ lặp đọc nhẹ
                ok = True
            elif "".join(chars) in cedict_py() and c not in PARTICLE:   # từ có trong từ điển: thanh nhẹ chỉ hợp lệ nếu từ điển ghi số 5 (中国 zhōng guo → sai)
                ok = neutral_in_dict(chars, i, s)
            else:   # cụm không có trong từ điển: luật cũ (cuối từ / trợ từ / chữ lặp) hoặc một từ con trong từ điển ghi thanh nhẹ
                ok = (i > 0 and (c in NEUTRAL_OK or chars[i - 1] == c or len(chars) == 2)) or c in PARTICLE or c == "个" or neutral_in_dict(chars, i, s)
        if not ok and i + 1 < len(chars) and c != "不":  # biến thanh viết thẳng ra (不 đã xét riêng ở trên) (nǐ hǎo → ní hǎo): thanh 3 trước thanh 3 ghi thành thanh 2
            if strip_tone(s) in {strip_tone(r) for r in rd} and re.search("[áéíóúǘ]", s) and any(re.search("[ǎěǐǒǔǚ]", r) for r in rd):
                ok = True
        if not ok:
            bad.append((c, s, sug[i]))
            fixed[i] = sug[i]
    if not bad:
        return []
    return [{"loai": "pinyin", "muc": "sai", "han": han, "co": py, "nen": " ".join(fixed),
             "msg": f"{han}: pinyin \"{py}\" sai ở " + ", ".join(f"{c} (ghi \"{s}\", đúng là \"{g}\")" for c, s, g in bad)}]


def cedict() -> dict:
    """{từ giản thể: chuỗi mọi nghĩa tiếng Anh}"""
    global _CE
    if _CE is None:
        _CE = {}
        f = ROOT / "resources/zh/cedict_ts.u8"
        if f.exists():
            for ln in f.read_text(encoding="utf-8").splitlines():
                if ln.startswith("#"):
                    continue
                m = re.match(r"\S+ (\S+) \[[^\]]*\] /(.*)/", ln)
                if m:
                    _CE[m.group(1)] = _CE.get(m.group(1), "") + " / " + m.group(2).lower()
    return _CE


def cedict_py() -> dict:
    """{từ giản thể: [[âm tiết có số thanh, …], …]} từ CC-CEDICT, vd 对不起 → [["dui4", "bu5", "qi3"]]. Số 5 = thanh nhẹ."""
    global _CEPY
    if _CEPY is None:
        _CEPY = {}
        f = ROOT / "resources/zh/cedict_ts.u8"
        if f.exists():
            for ln in f.read_text(encoding="utf-8").splitlines():
                m = re.match(r"\S+ (\S+) \[([^\]]*)\]", ln)
                if m and not ln.startswith("#"):
                    _CEPY.setdefault(m.group(1), []).append(m.group(2).lower().replace("u:", "ü").split())
    return _CEPY


def neutral_in_dict(chars: list[str], i: int, s: str) -> bool:
    """Âm thứ i viết không dấu (s) có phải thanh nhẹ mà từ điển ghi cho một từ chứa nó không (对不起 dui4 bu5 qi3, 没关系 … xi5)."""
    py = cedict_py()
    for L in (4, 3, 2):
        for a in range(max(0, i - L + 1), min(i, len(chars) - L) + 1):
            for rd in py.get("".join(chars[a:a + L]), []):
                if len(rd) == L and rd[i - a].endswith("5") and rd[i - a][:-1] == s:
                    return True
    return False


def _toks(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-z]+", s.lower()) if w not in STOP and len(w) > 1}


def check_gloss(han: str, en: str) -> list[dict]:
    """Nghĩa tiếng Anh ghi cho 1 từ phải có ít nhất 1 chữ chung (hoặc chung gốc 4 chữ cái) với nghĩa trong CC-CEDICT."""
    if len(re.sub(r"[^A-Za-z]", "", en)) < 4:   # "don" (cắt từ "don't"), "go"…: quá ngắn để so, bỏ qua
        return []
    h = "".join(HAN.findall(han))
    defs = cedict().get(h)
    g = _toks(en)
    if not defs or not g:
        return []
    d = _toks(defs)
    if g & d or any(a[:4] == b[:4] for a in g for b in d if len(a) >= 4 and len(b) >= 4):
        return []
    short = "; ".join(x.strip() for x in defs.split("/") if x.strip())[:140]
    return [{"loai": "nghia", "muc": "nghi", "han": han, "co": en, "nen": short,
             "msg": f"{han}: nghĩa \"{en}\" không thấy trong từ điển (CC-CEDICT ghi: {short})"}]


TONES = "āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ"


def looks_pinyin(han: str, s: str) -> bool:
    """Chuỗi có phải pinyin của chữ Hán này không. Có dấu thanh → phải. Không dấu (Listen, Read along, xie) → chỉ coi là pinyin
    nếu âm đầu khớp một cách đọc của chữ đầu (bỏ dấu), để nhãn tiếng Anh như ['听', 'Listen'] không bị soát như pinyin."""
    if not re.search(r"[a-zA-Z" + TONES + "]", s):
        return False
    if re.search("[" + TONES + "]", s.lower()):
        return True
    ch = HAN.findall(han)
    first = re.split(r"[\s'’]+", s.strip().lower())[0]
    return bool(ch) and first in {strip_tone(r) for r in readings(ch[0])}


def pairs(src: str) -> tuple[list[tuple[str, str]], list[tuple[str, str]]]:
    """→ ([(chữ Hán, pinyin)], [(từ, nghĩa tiếng Anh)]) lấy từ film.html."""
    py, gl = [], []
    if readalong.is_ra(src):
        L = readalong.lesson_of(src)
        py.append((L["title"]["han"], L["title"].get("py", "")))
        for it in L["items"]:
            # các ô chữ Hán liền nhau soát CHUNG thành 1 cụm (谢 xiè + 谢 xie → 谢谢 "xiè xie"): đứng lẻ thì máy không biết âm sau là thanh nhẹ
            run_h, run_p = [], []
            for p in list(it["parts"]) + [[""]]:
                if len(p) > 1 and HAN.search(str(p[0])) and str(p[1]).strip():
                    run_h.append(str(p[0])); run_p.append(str(p[1]).strip())
                elif run_h:
                    py.append(("".join(run_h), " ".join(run_p))); run_h, run_p = [], []
            for w in it.get("words") or []:
                if isinstance(w, list) and len(w) >= 2:
                    py.append((str(w[0]), str(w[1])))
                    if len(w) > 2 and w[2]:
                        gl.append((str(w[0]), str(w[2])))
        return py, gl
    q = r"""(['"`])([^'"`\n]*?)\1"""
    # mảng cặp [chữ, pinyin] liền nhau (parts: [['明','míng'], ['白','bai'], …]) soát CHUNG thành 1 cụm, rồi bỏ qua từng cặp lẻ bên trong
    pair = r"""\[\s*(['"`])([^'"`\n]{1,4})\1\s*,\s*(['"`])([^'"`\n]{0,12})\3\s*(?:,(?:[^\[\]]|\[[^\[\]]*\])*)?\]"""   # cho phép ô phụ: ['谢','xie',[1]]
    skip: list[tuple[int, int]] = []
    for g in re.finditer(r"\[\s*" + pair + r"(?:\s*,\s*" + pair + r")+\s*,?\s*\]", src):
        run_h, run_p = [], []
        for m in list(re.finditer(pair, g.group(0))) + [None]:
            if m and HAN.fullmatch(m.group(2)[:1]) and len(HAN.findall(m.group(2))) == len(m.group(2)) and looks_pinyin(m.group(2), m.group(4)):
                run_h.append(m.group(2)); run_p.append(m.group(4).strip())
            elif run_h:
                py.append(("".join(run_h), " ".join(run_p))); run_h, run_p = [], []
        skip.append(g.span())
    for m in re.finditer(q + r"\s*,\s*" + q + r"(?:\s*,\s*" + q + ")?", src):
        a, b, c = m.group(2), m.group(4), m.group(6)
        inrun = any(a0 <= m.start() < a1 for a0, a1 in skip)   # pinyin đã soát theo cụm ở trên; nghĩa (ô thứ 3) vẫn soát
        if HAN.search(a) and not re.search(r"[A-Za-z]", a) and looks_pinyin(a, b) and not HAN.search(b) and len(b) < 80:
            if not inrun:
                py.append((a, b))
            if c and re.fullmatch(r"[A-Za-z ,;'()/?!.·-]{2,60}", c) and len(HAN.findall(a)) <= 4:
                gl.append((a, c))
    return py, gl


def check(d: Path) -> dict:
    out: list[dict] = []
    film = d / "film.html"
    if film.exists():
        try:
            py, gl = pairs(film.read_text())
        except ValueError as e:
            py, gl = [], []
            out.append({"loai": "lesson", "muc": "sai", "msg": str(e)})
        seen = set()
        for h, p in py:
            if (h, p) not in seen and p.strip():
                seen.add((h, p))
                out += check_pinyin(h, p)
        for h, e in dict.fromkeys(gl):
            out += check_gloss(h, e)
    vj = d / "voice.json"
    if vj.exists():
        try:
            for i, s in enumerate(json.loads(vj.read_text()).get("voice") or [], 1):
                t = str(s.get("text", "")).strip()
                h = HAN.findall(t)
                if len(h) == 1 and h[0] in PARTICLE and not re.search(r"[A-Za-z]", t):
                    out.append({"loai": "tro-tu", "muc": "sai", "han": t, "cau": i,
                                "msg": f"Đoạn đọc {i} chỉ có trợ từ \"{t}\" đọc lẻ: gộp vào cụm đứng trước (trợ từ là thanh nhẹ, đọc riêng sẽ sai)"})
        except Exception:
            pass
    res = {"ok": not out, "issues": out}
    (d / "zh_check.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    return res


def fix_lesson(d: Path) -> int:
    """Bài read-along: pinyin nào KHÔNG phải cách đọc hợp lệ của chữ thì thay bằng pinyin máy sinh. Trả số chỗ đã sửa."""
    film = d / "film.html"
    src = film.read_text()
    if not readalong.is_ra(src):
        return 0
    L = readalong.lesson_of(src)
    n = 0

    def fx(row: list) -> None:
        nonlocal n
        if len(row) > 1 and HAN.search(str(row[0])):
            r = check_pinyin(str(row[0]), str(row[1]))
            if r:
                row[1] = r[0]["nen"]
                n += 1
    for it in L["items"]:
        for p in it["parts"]:
            fx(p)
        for w in it.get("words") or []:
            if isinstance(w, list):
                fx(w)
    t = [L["title"]["han"], L["title"].get("py", "")]
    fx(t)
    L["title"]["py"] = t[1]
    if n:
        m = readalong.LESSON_RE.search(src)
        film.write_text(src[:m.start(2)] + "\n" + json.dumps(L, ensure_ascii=False, indent=1) + "\n" + src[m.end(2):])
    return n


if __name__ == "__main__":
    dd = Path(sys.argv[1])
    if "--fix" in sys.argv:
        print("đã sửa", fix_lesson(dd), "chỗ pinyin")
    r_ = check(dd)
    print("ĐẠT" if r_["ok"] else f"{len(r_['issues'])} điểm cần xem")
    for x in r_["issues"]:
        print(" -", x["muc"], "·", x["msg"])

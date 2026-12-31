"""Lời CHUẨN cho karaoke tiếng Việt (05/12/2026, anh dặn: lời phải đúng 100%, Whisper nghe tiếng Việt sai nhiều).

Cách làm: chữ lấy từ lời gốc (Hợp Âm Chuẩn, hoặc anh tự dán vào _src/<yt>.ref.txt), Whisper CHỈ dùng để canh giờ.
  1. ref_for(title)  : tìm bài trên hopamchuan.com, bỏ hợp âm / ghi chú / tiếng ngân (Ehhh, Uhhh) / lời bè trong ngoặc,
                       chia câu theo dấu câu + dòng viết hoa.
  2. align(heard, ref): xếp hàng âm tiết lời chuẩn với âm tiết Whisper nghe (Needleman–Wunsch, so không dấu, cho phép gần giống),
                       âm tiết khớp lấy mốc giờ Whisper, âm tiết không khớp chia đều giữa 2 mốc gần nhất.
                       Câu khớp < 40% = bản thu này không hát câu đó → bỏ.
  3. fix_typos(): Claude chỉ sửa lỗi gõ của chính trang lời ("Nh em" → "Nhìn em", sai dấu). Máy kiểm: số âm tiết giữ nguyên,
                  chữ mới phải là chữ cũ viết đủ (chữ cũ là đầu của chữ mới) hoặc chỉ khác dấu. Sửa kiểu khác bị từ chối.
"""
from __future__ import annotations

import difflib
import html as H
import json
import re
import unicodedata
import urllib.parse
import urllib.request

SYL = re.compile(r"[^\W\d_]+")
UA = {"User-Agent": "Mozilla/5.0 (Macintosh) lyric-ref"}
VOC = {"oh", "ah", "uh", "ooh", "yeah", "woah", "hmm", "ehh", "uhh", "huh"}


def plain(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower()).replace("đ", "d")
    return "".join(c for c in s if not unicodedata.combining(c))


def _voc(t: str) -> bool:   # tiếng ngân: Ehhhh, Chuuuu, Uhhh…
    return t.lower() in VOC or bool(re.search(r"(.)\1\1", t.lower()))


def _get(url: str) -> str:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
        return r.read().decode("utf-8", "replace")


# ---------------------------------------------------------------- lời gốc
def parse_text(lines: list[str]) -> list[list[str]]:
    """Dòng lời thô → các câu (mảng âm tiết). Ngắt ở dấu câu; dòng mới viết hoa cũng là câu mới."""
    out, cur = [], []
    def flush():
        nonlocal cur
        if cur:
            out.append(cur)
        cur = []
    for raw in lines:
        s = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", raw)
        s = re.sub(r"(?i)^\s*(đk|dk|điệp khúc|verse\s*\d*|intro|outro|bridge|rap|chorus|pre-?chorus|\*+)\s*\d*\s*[:.\-]\s*", "", s).strip()
        if not s or re.match(r"(?i)^(tone|vòng hợp âm|capo|nhịp|điệu|sáng tác|ca sĩ)\b", s):
            continue
        first = SYL.search(s)
        if first and first.group(0)[0].isupper():
            flush()
        for m in re.finditer(r"[^\W\d_]+|[.,?!;:…]+", s):
            t = m.group(0)
            if not SYL.fullmatch(t):
                flush(); continue
            if not _voc(t):
                cur.append(t)
    flush()
    return [p for p in out if p]


def hac_page(url: str) -> tuple[str, list[list[str]]]:
    page = _get(url)
    m = re.search(r'id="song-lyric"(.*?)(?:<div id="chord-list-show-all"|$)', page, re.S)
    body = m.group(1) if m else ""
    body = re.sub(r'<div class="song-lyric-note">.*?</div></div>', "", body, flags=re.S)
    body = re.sub(r'<span class="hopamchuan_chord_inline">.*?<i>\]</i></span>', "", body, flags=re.S)
    lines = []
    for cls, inner in re.findall(r'<div class="chord_lyric_line([^"]*)">(.*?)</div>', body, re.S):
        if "empty_line" in cls:
            continue
        lines.append(H.unescape(re.sub(r"<[^>]+>", "", inner)).replace("\xa0", " "))
    t = re.search(r'<h1 id="song-title">(.*?)</h1>', page, re.S)
    return (H.unescape(re.sub(r"<[^>]+>", "", t.group(1))).strip() if t else ""), parse_text(lines)


def hac_search(q: str, n: int = 3) -> list[str]:
    page = _get("https://hopamchuan.com/search?q=" + urllib.parse.quote(q))
    seen, out = set(), []
    for sid, slug in re.findall(r'href="https://hopamchuan.com/song/(\d+)/([^/"?]+)/', page):
        if sid not in seen:
            seen.add(sid); out.append(f"https://hopamchuan.com/song/{sid}/{slug}/")
        if len(out) >= n:
            break
    return out


def queries(title: str) -> list[str]:
    t = re.sub(r"(?i)[\[(【「][^\])】」]*[\])】」]|\b(official|mv|m/v|lyrics?|lyric video|audio|karaoke|music video|4k|hd|vietsub)\b", " ", title)
    parts = [p.strip(" -|·:\"'") for p in re.split(r"\s[-|–—·]\s|\|", t) if p.strip(" -|·:\"'")]
    qs = [" ".join(parts)] + parts
    return list(dict.fromkeys(q for q in qs if len(q) >= 3))


# ---------------------------------------------------------------- xếp hàng
def align(heard: list[list], phrases: list[list[str]]) -> tuple[list[dict], float]:
    """heard: [[âm tiết, đầu, cuối]] cả bài (Whisper) · phrases: câu lời chuẩn. Trả (dòng có mốc giờ, tỉ lệ khớp)."""
    R = [(t, k) for k, p in enumerate(phrases) for t in p]
    a, b = [plain(h[0]) for h in heard], [plain(t) for t, _ in R]
    n, m = len(a), len(b)
    if not n or not m:
        return [], 0.0
    cache = {}
    def sc(x, y):
        if x == y:
            return 2.0
        k = (x, y)
        if k not in cache:
            cache[k] = 1.0 if difflib.SequenceMatcher(None, x, y).ratio() >= 0.66 else -1.0
        return cache[k]
    G = -0.6
    S = [[0.0] * (m + 1) for _ in range(n + 1)]   # đầu / cuối được bỏ qua miễn phí (semi-global)
    P = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        Si, Sp, Pi, ai = S[i], S[i - 1], P[i], a[i - 1]
        Pi[0] = 1
        for j in range(1, m + 1):
            d = Sp[j - 1] + sc(ai, b[j - 1]); u = Sp[j] + G; l = Si[j - 1] + G
            if d >= u and d >= l:
                Si[j], Pi[j] = d, 0
            elif u >= l:
                Si[j], Pi[j] = u, 1
            else:
                Si[j], Pi[j] = l, 2
    for j in range(1, m + 1):
        P[0][j] = 2
    bi, bj = max(((i, m) for i in range(n + 1)), key=lambda x: S[x[0]][x[1]])
    if S[bi][bj] < max(S[n][j] for j in range(m + 1)):
        bi, bj = max(((n, j) for j in range(m + 1)), key=lambda x: S[x[0]][x[1]])
    T = [None] * m
    i, j = bi, bj
    while i > 0 and j > 0:
        p = P[i][j]
        if p == 0:
            if sc(a[i - 1], b[j - 1]) > 0:
                T[j - 1] = (heard[i - 1][1], heard[i - 1][2])
            i, j = i - 1, j - 1
        elif p == 1:
            i -= 1
        else:
            j -= 1
    keep = set()
    for k, p in enumerate(phrases):
        idx = [j for j, (_, kk) in enumerate(R) if kk == k]
        if sum(T[j] is not None for j in idx) >= 0.4 * len(idx):
            keep.add(k)
    J = [j for j, (_, k) in enumerate(R) if k in keep]
    anc = [j for j in J if T[j] is not None]
    for q, j in enumerate(J):   # âm tiết không khớp: chia đều giữa 2 mốc gần nhất
        if T[j] is not None:
            continue
        lo = max((x for x in anc if x < j), default=None); hi = min((x for x in anc if x > j), default=None)
        if lo is not None and hi is not None:
            run = [x for x in J if lo < x < hi]; k = run.index(j); t0, t1 = T[lo][1], T[hi][0]
            if t1 <= t0:
                t1 = t0 + 0.2 * len(run)
            st = (t1 - t0) / len(run); T[j] = (round(t0 + k * st, 3), round(t0 + (k + 1) * st, 3))
        elif lo is not None:
            run = [x for x in J if x > lo]; k = run.index(j); t0 = T[lo][1]; T[j] = (round(t0 + k * 0.3, 3), round(t0 + (k + 1) * 0.3, 3))
        elif hi is not None:
            run = [x for x in J if x < hi]; k = len(run) - run.index(j); t1 = T[hi][0]; T[j] = (round(t1 - k * 0.3, 3), round(t1 - (k - 1) * 0.3, 3))
    lines = []
    for k in sorted(keep):
        idx = [j for j, (_, kk) in enumerate(R) if kk == k]
        if any(T[j] is None for j in idx):
            continue
        cs = [[R[j][0], T[j][0], T[j][1]] for j in idx]
        ok = round(sum(1 for j in idx if j in anc) / len(idx), 2)
        lines.append({"s": cs[0][1], "e": cs[-1][2], "han": " ".join(c[0] for c in cs), "py": "", "chars": cs, "ok": ok})
    lines.sort(key=lambda l: l["s"])
    lines = [_best_variant(l, heard, phrases) for l in lines]
    lines = [l for l in lines if l["e"] - l["s"] >= 0.12 * len(l["chars"])]   # câu bị nén còn vài phần mười giây = khớp sai
    return lines, round(len(anc) / max(1, m), 3)


def _retime(win: list[list], toks: list[str]) -> list[list]:
    """Gắn mốc giờ cho câu lời chuẩn trong 1 khoảng Whisper: âm tiết trùng (không dấu) giữ mốc, còn lại chia đều."""
    a, b = [plain(w[0]) for w in win], [plain(t) for t in toks]
    T = [None] * len(toks)
    for bl in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(bl.size):
            T[bl.b + k] = (win[bl.a + k][1], win[bl.a + k][2])
    t0, t1 = win[0][1], win[-1][2]; i = 0
    while i < len(toks):
        if T[i]:
            i += 1; continue
        j = i
        while j < len(toks) and not T[j]:
            j += 1
        lo = T[i - 1][1] if i else t0; hi = T[j][0] if j < len(toks) else t1
        if hi <= lo:
            hi = lo + 0.2 * (j - i)
        st = (hi - lo) / (j - i)
        for k in range(i, j):
            T[k] = (round(lo + (k - i) * st, 3), round(lo + (k - i + 1) * st, 3))
        i = j
    return [[t, x, y] for t, (x, y) in zip(toks, T)]


def _best_variant(l: dict, heard: list[list], phrases: list[list[str]]) -> dict:
    """Ca sĩ hát điệp khúc khác thứ tự bản trên trang (\"Ánh bình minh\" / \"Những lời yêu\"): so tiếng hát trong khoảng giờ của câu
    với MỌI câu lời chuẩn, câu nào giống hơn rõ (≥ 0,1) thì đổi sang câu đó."""
    win = [h for h in heard if h[1] >= l["s"] - 0.15 and h[2] <= l["e"] + 0.15]
    if len(win) < 2:
        return l
    wp = [plain(h[0]) for h in win]
    def rt(toks):   # giống nhau theo âm tiết, chữ Whisper nghe gần đúng ("hinh" ≈ "binh") tính là trùng
        pp = [plain(t) for t in toks]
        ww = [w if w in pp else next((q for q in pp if difflib.SequenceMatcher(None, w, q).ratio() >= 0.66), w) for w in wp]
        return difflib.SequenceMatcher(None, ww, pp, autojunk=False).ratio()
    cur = [c[0] for c in l["chars"]]; r0 = rt(cur); best, rb = None, r0
    for p in {tuple(p) for p in phrases}:
        if len(cur) >= 4 and abs(len(p) - len(cur)) <= 1 and list(p) != cur:
            r = rt(p)
            if r > rb:
                best, rb = list(p), r
    if best and rb >= r0 + 0.1:
        cs = _retime(win, best)
        return dict(l, s=cs[0][1], e=cs[-1][2], han=" ".join(best), chars=cs, ok=round(rb, 2), swap=True)
    return l


def best_ref(title: str, heard: list[list]) -> dict:
    """Thử các kết quả tìm trên Hợp Âm Chuẩn, chọn bản khớp với tiếng hát nhiều nhất (≥ 35% âm tiết)."""
    best = {}
    tried = set()
    for q in queries(title)[:3]:
        try:
            urls = hac_search(q)
        except Exception:
            continue
        for u in urls:
            if u in tried:
                continue
            tried.add(u)
            try:
                name, ph = hac_page(u)
            except Exception:
                continue
            if len(ph) < 3:
                continue
            lines, r = align(heard, ph)
            cover = sum(len(l["chars"]) for l in lines) / max(1, len(heard))   # phần tiếng hát được lời chuẩn phủ
            score = r * 0.5 + min(1.0, cover) * 0.5
            if score > best.get("score", 0):
                best = {"url": u, "name": name, "phrases": ph, "lines": lines, "match": r, "score": round(score, 3)}
        if best.get("score", 0) >= 0.6:
            break
    return best if best.get("match", 0) >= 0.35 else {}


# ---------------------------------------------------------------- sửa lỗi gõ của trang lời (có kiểm)
def _ok_fix(old: str, new: str) -> bool:
    po, pn = plain(old), plain(new)
    return old == new or po == pn or (len(po) <= 2 and pn.startswith(po) and len(pn) > len(po))


def fix_typos(lines: list[dict], title: str, ask) -> list[dict]:
    src = [{"i": i, "vi": l["han"]} for i, l in enumerate(lines)]
    prompt = ("Đây là lời bài hát tiếng Việt lấy từ trang Hợp Âm Chuẩn (bài: " + title + "). Trang do người dùng gõ nên đôi khi có LỖI GÕ:"
              " chữ bị cụt (\"Nh em\" là \"Nhìn em\", \"C phải\" là \"Chẳng phải\"), sai dấu thanh, sai chính tả.\n"
              "CHỈ sửa lỗi gõ kiểu đó. TUYỆT ĐỐI không đổi từ, không thay từ đồng nghĩa, không thêm / bớt chữ: số chữ mỗi dòng phải GIỮ NGUYÊN.\n"
              "Trả về DUY NHẤT JSON: {\"lines\": [{\"i\": số, \"vi\": \"...\"}]} chỉ gồm các dòng có sửa (không sửa thì lines rỗng).\n"
              "Dữ liệu:\n" + json.dumps(src, ensure_ascii=False))
    try:
        r = ask(prompt)
        m = re.search(r"\{.*\}", r, re.S)
        fx = (json.loads(m.group(0)) if m else {}).get("lines") or []
    except Exception:
        return lines
    for x in fx:
        try:
            i = int(x["i"]); new = SYL.findall(x.get("vi") or "")
        except Exception:
            continue
        if not (0 <= i < len(lines)):
            continue
        cs = lines[i]["chars"]
        if len(new) != len(cs):
            continue
        if all(_ok_fix(c[0], t) for c, t in zip(cs, new)):
            for c, t in zip(cs, new):
                c[0] = t
            lines[i]["han"] = " ".join(c[0] for c in cs)
    return lines

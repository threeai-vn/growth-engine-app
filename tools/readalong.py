"""Dạng "Read-along 3 lượt": dòng thời gian xếp THEO GIỌNG ĐỌC THẬT, không để LLM đoán giây. Không gọi LLM.

film.html của dạng này chỉ chứa BÀI HỌC (<script id="lesson" type="application/json">) + hình minh hoạ scene();
bộ vẽ lib-ra.js lo phần chữ, 3 lượt, khoảng lặng. File này:
  1. đọc bài học → danh sách đoạn đọc (voice.json), đánh dấu đoạn đọc chậm;
  2. có độ dài thật từng đoạn (voice_tts --gen-only) → xếp dòng thời gian theo luật khoảng lặng;
  3. ghi dòng thời gian vào film.html (<script id="ra-timing">const DUR…; const RA_T…) và mốc bắt đầu vào voice.json;
  4. xuất phụ đề .srt (chữ Hán + pinyin).

Luật khoảng lặng (để người xem kịp đọc theo):
  Lượt 1 nghe:        giọng thường, nghỉ max(1,0 s; 0,6 × độ dài câu)
  Lượt 2 chậm:        giọng chậm 0,75×, rồi lặng max(2 s; 1,5 × độ dài) cho người xem đọc theo; nếu có tách từ: từng từ đọc chậm + lặng
  Lượt 3 tự đọc:      hiện chữ Hán + nghĩa, lặng max(2 s; 1,5 × độ dài) cho người xem TỰ ĐỌC TRƯỚC, rồi mới hiện pinyin + giọng, nghỉ max(1,2 s; 1 × độ dài)
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HAN = re.compile(r"[一-鿿]")
SLOW = 0.75
# trợ từ / hậu tố thanh nhẹ: KHÔNG đọc tách riêng (đọc lẻ thì máy đọc thành thanh nặng, người học bắt chước sai)
PARTICLE = set("吗呢吧啊呀了的得地着过们么嘛啦哦")
CARD = {"r2": {"han": "慢慢读，跟我读", "py": "màn màn dú , gēn wǒ dú", "en": "Round 2 of 3: slow. Say every line with me."},
        "r3": {"han": "这次你先读", "py": "zhè cì nǐ xiān dú", "en": "Round 3 of 3: say it before I do."},
        "end": {"han": "谢谢你，下次见", "py": "xiè xie nǐ , xià cì jiàn", "en": "Thank you. See you next time!"},
        "again": {"han": "再听一遍", "py": "zài tīng yí biàn", "en": "Now the whole story. No stops."},
        "lend": {"han": "你都听懂了吗？", "py": "nǐ dōu tīng dǒng le ma ?", "en": "Did you catch every line? Follow for daily listening 🎧"}}
# "story" (20/12/2026): truyện liền mạch, lượt 3 đọc rồi mới lặng, pinyin luôn hiện; thẻ dẫn do thầy Vương (lib-room.js)
STORY = {"r2": [("现在，我们慢慢读。", "xiàn zài wǒ men màn màn dú", "Now, let's read slowly."),
                ("听我读，然后跟我一起读。", "tīng wǒ dú rán hòu gēn wǒ yì qǐ dú", "Listen to me, then read with me."),
                ("准备好了吗？", "zhǔn bèi hǎo le ma", "Are you ready?")],
         "r3": [("现在，让我们一起读吧！", "xiàn zài ràng wǒ men yì qǐ dú ba", "Now, let's read together!")],
         "end": [("谢谢你和我一起读。", "xiè xie nǐ hé wǒ yì qǐ dú", "Thanks for reading with me."),
                 ("我们下次见！", "wǒ men xià cì jiàn", "See you next time!")]}
LESSON_RE = re.compile(r'(<script[^>]*id="lesson"[^>]*>)(.*?)(</script>)', re.S)
TIMING_RE = re.compile(r'<script id="ra-timing">.*?</script>\n?', re.S)


def is_ra(src: str) -> bool:
    return bool(LESSON_RE.search(src))


def lesson_of(src: str) -> dict:
    m = LESSON_RE.search(src)
    if not m:
        raise ValueError("film.html không có khối <script id=\"lesson\">")
    try:
        L = json.loads(m.group(2))
    except json.JSONDecodeError as e:
        raise ValueError(f"Khối lesson không phải JSON chuẩn: {e}") from None
    if not (L.get("items") and L.get("title", {}).get("han")):
        raise ValueError("Khối lesson thiếu title.han hoặc items")
    for n, it in enumerate(L["items"], 1):
        if not it.get("parts") or not all(isinstance(p, list) and p for p in it["parts"]) or not HAN.search(han_of(it)):
            raise ValueError(f"Câu {n}: parts phải là [[chữ Hán, pinyin], …]")
    return L


def han_of(it: dict) -> str:
    return "".join(str(p[0]) for p in it["parts"])


def py_of(it: dict) -> str:
    return " ".join(str(p[1]) for p in it["parts"] if len(p) > 1 and p[1])


def est(text: str, slow: float = 0) -> float:
    """Ước lượng độ dài khi chưa có giọng (để xem thử ngay sau khi dựng)."""
    n = len(HAN.findall(text))
    g = (0.55 + n * 0.27) if n > 1 else 0.7
    return round(g / slow if slow else g, 2)


def _words(it: dict) -> list[dict]:
    """Tách từ của câu (nếu bài có dạy nghĩa từng từ): vị trí chữ trong câu để tô đúng chỗ; trợ từ thì không đọc riêng."""
    ws = [w for w in it.get("words") or [] if isinstance(w, list) and len(w) >= 2 and HAN.search(str(w[0]))]
    if len(ws) < 2:
        return []
    chars = "".join(HAN.findall(han_of(it)))
    out, pos = [], 0
    for w in ws:
        h = "".join(HAN.findall(str(w[0])))
        k = chars.find(h, pos)
        if k < 0:
            k = chars.find(h)
        c0 = k if k >= 0 else pos
        pos = c0 + len(h)
        out.append({"han": str(w[0]), "py": str(w[1]), "en": str(w[2]) if len(w) > 2 else "", "c0": c0, "c1": c0 + len(h),
                    "mute": len(h) == 1 and h in PARTICLE})
    return out


def plan(L: dict, lens: list[float] | None = None) -> tuple[list[dict], list[dict], float]:
    """→ (đoạn đọc cho voice.json, các màn cho lib-ra.js, tổng thời lượng). lens = độ dài thật theo thứ tự đoạn đọc; None = ước lượng."""
    segs: list[dict] = []
    scr: list[dict] = []
    t = 0.0

    def say(text: str, slow: float = 0, py: str = "") -> tuple[int, float]:
        i = len(segs)
        g = lens[i] if lens and i < len(lens) else est(text, slow)
        segs.append({"text": text, **({"slow": slow} if slow else {}), **({"py": py} if py and len(HAN.findall(text)) <= 2 else {})})
        return i, float(g)

    def put(i: int, v0: float, g: float) -> None:
        segs[i].update(start=round(v0, 2), end=round(v0 + g, 2))

    def card(cid: str, c: dict, r: int, silent: bool = False, **kw) -> None:
        nonlocal t
        if silent:   # thẻ không đọc (đoạn 2 trở đi của video dài): chỉ báo lượt, 1,6 giây
            scr.append({"k": "card", "id": cid, "r": r, "t0": round(t, 2), "t1": round(t + 1.6, 2), "v0": round(t + 0.3, 2), "vl": 0, **c, **kw})
            t += 1.6
            return
        i, g = say(c["han"])
        v0 = t + 0.7
        t1 = max(v0 + g + 1.0, t + 3.0)
        put(i, v0, g)
        scr.append({"k": "card", "id": cid, "r": r, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(v0, 2), "vl": round(g, 2), **c, **kw})
        t = t1

    items = L["items"]
    if L.get("mode") == "listen":   # 🎧 Luyện nghe 30s (03/12/2026, mẫu ZIM ~1M view): mỗi câu đọc 1 lần tốc độ thường, nghỉ ngắn, không lượt chậm
        for n, it in enumerate(items):
            i, g = say(han_of(it), 0, py_of(it))
            v0 = t + (0.3 if n == 0 else 0.35)
            t1 = v0 + g + max(0.6, 0.35 * g)
            if n == 0:
                t1 = max(t1, 3.0)   # đủ đọc thẻ chủ đề dưới câu 1
            put(i, v0, g)
            scr.append({"k": "item", "r": 1, "i": n, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(v0, 2), "vl": round(g, 2), **({"intro": 1} if n == 0 else {})})
            t = t1
        card("lend", CARD["lend"], 1, silent=True)
        scr[-1]["t1"] = round(t + 1.4, 2); t += 1.4   # thẻ kết không đọc: 3 giây
        return segs, scr, round(t + 0.3, 2)
    if L.get("mode") == "story":
        def lead(key: str, r: int, them: float = 0.0) -> None:
            nonlocal t
            for k, (h, p, e) in enumerate(STORY[key]):
                i, g = say(h, 0, p)
                v0 = t + 0.4
                put(i, v0, g)
                t1 = v0 + g + 0.5 + (them if k == len(STORY[key]) - 1 else 0)
                scr.append({"k": "card", "id": key, "n": k, "r": r, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(v0, 2), "vl": round(g, 2), "han": h, "py": p, "en": e})
                t = t1
        for r in (1, 2, 3):
            if r > 1:
                lead(f"r{r}", r)
            for n, it in enumerate(items):
                i, g = say(han_of(it), SLOW if r == 2 else 0, py_of(it))
                v0 = t + (0.3 if r == 1 and n == 0 else 0.5)
                gap = max(1.0, 0.6 * g) if r == 1 else max(2.0, 1.2 * g) if r == 2 else max(1.8, 1.3 * g)
                t1 = v0 + g + gap
                if r == 1 and n == 0:
                    t1 = max(t1, 3.2)
                put(i, v0, g)
                scr.append({"k": "item", "r": r, "i": n, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(v0, 2), "vl": round(g, 2)})
                t = t1
        lead("end", 3, 3.0)
        return segs, scr, round(t, 2)
    if L.get("blocks"):   # video dài (26/11/2026): 3 lượt theo TỪNG ĐOẠN, rồi nghe lại cả truyện, rồi thẻ tóm mẫu câu
        return _blocks(L, lens)
    # Không còn thẻ tiêu đề có đọc (23/11/2026): câu 1 vào ngay từ giây 0,3; chủ đề + lời hứa "3 rounds" hiện ở thẻ nhỏ dưới câu 1 (lib-ra.js raIntro).
    # Số liệu kênh: mở bằng thẻ tiêu đề chữ Hán (打招呼) còn 81% người xem ở giây 3, thấp nhất kênh.
    for n, it in enumerate(items):  # LƯỢT 1 · nghe
        i, g = say(han_of(it), 0, py_of(it))
        v0 = t + (0.3 if n == 0 else 0.5)
        t1 = v0 + g + max(1.0, 0.6 * g)
        if n == 0:
            t1 = max(t1, 4.0)   # đủ thời gian đọc thẻ chủ đề + lời hứa
        put(i, v0, g)
        scr.append({"k": "item", "r": 1, "i": n, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(v0, 2), "vl": round(g, 2),
                    **({"intro": 1} if n == 0 else {})})
        t = t1
    card("r2", CARD["r2"], 2)
    for n, it in enumerate(items):  # LƯỢT 2 · chậm, đọc theo
        t0 = t
        i, g = say(han_of(it), SLOW, py_of(it))
        v0 = t + 0.5
        put(i, v0, g)
        gap = max(2.0, 1.5 * g)
        gaps = [[round(v0 + g + 0.15, 2), round(v0 + g + gap, 2)]]
        t = v0 + g + gap
        ws = _words(it)
        for w in ws:
            w["t0"] = round(t, 2)
            if w["mute"]:
                w.update(v0=None, vl=0)
                t += 2.2
            else:
                j, gw = say(w["han"], SLOW, w["py"])
                wv = t + 0.4
                put(j, wv, gw)
                wg = max(1.5, 1.5 * gw)
                w.update(v0=round(wv, 2), vl=round(gw, 2))
                gaps.append([round(wv + gw + 0.15, 2), round(wv + gw + wg, 2)])
                t = wv + gw + wg
            w["t1"] = round(t, 2)
        t += 0.3
        scr.append({"k": "item", "r": 2, "i": n, "t0": round(t0, 2), "t1": round(t, 2), "v0": round(v0, 2), "vl": round(g, 2), "gaps": gaps,
                    **({"words": ws} if ws else {})})
    card("r3", CARD["r3"], 3)
    for n, it in enumerate(items):  # LƯỢT 3 · người xem tự đọc trước, rồi mới nghe đáp án
        i, g = say(han_of(it), 0, py_of(it))
        cue = t + 0.6 + max(2.0, 1.5 * g)
        t1 = cue + g + max(1.2, 1.0 * g)
        put(i, cue, g)
        scr.append({"k": "item", "r": 3, "i": n, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(cue, 2), "vl": round(g, 2), "cue": round(cue, 2),
                    "gaps": [[round(t + 0.6, 2), round(cue, 2)], [round(cue + g + 0.15, 2), round(t1 - 0.2, 2)]]})
        t = t1
    card("end", CARD["end"], 3)
    return segs, scr, round(t + 0.5, 2)


def blocks_of(L: dict) -> list[list[int]]:
    """lesson.blocks = [3, 3, 3, 3] (số câu mỗi đoạn) → [[0,1,2], [3,4,5], …]. Câu thừa dồn vào đoạn cuối."""
    n, out, k = len(L["items"]), [], 0
    for c in L.get("blocks") or []:
        c = max(1, int(c))
        if k >= n:
            break
        out.append(list(range(k, min(n, k + c))))
        k += c
    if k < n:
        (out[-1] if out else out.append([]) or out[-1]).extend(range(k, n))
    return out


def _blocks(L: dict, lens: list[float] | None) -> tuple[list[dict], list[dict], float]:
    """Dòng thời gian video dài: mỗi đoạn 3 lượt (nghe → chậm đọc theo → tự đọc trước), thẻ lượt chỉ ĐỌC ở đoạn 1 (đoạn sau thẻ im 1,6 s);
    hết các đoạn: thẻ "再听一遍" + nghe lại cả truyện không dừng (lượt 4) → thẻ tóm mẫu câu (lesson.recap) → thẻ chào.
    Vì sao theo đoạn: số liệu kênh (reel Read-along) rơi từ 19% xuống 9% người xem lúc lượt 2 quay lại từ ĐẦU bài."""
    segs: list[dict] = []
    scr: list[dict] = []
    st = {"t": 0.0}

    def say(text, slow=0, py=""):
        i = len(segs)
        g = lens[i] if lens and i < len(lens) else est(text, slow)
        segs.append({"text": text, **({"slow": slow} if slow else {}), **({"py": py} if py and len(HAN.findall(text)) <= 2 else {})})
        return i, float(g)

    def put(i, v0, g):
        segs[i].update(start=round(v0, 2), end=round(v0 + g, 2))

    def card(cid, c, r, silent=False, dur=1.6, **kw):
        t = st["t"]
        if silent:
            scr.append({"k": "card", "id": cid, "r": r, "t0": round(t, 2), "t1": round(t + dur, 2), "v0": round(t + 0.3, 2), "vl": 0, **c, **kw})
            st["t"] = t + dur
            return
        i, g = say(c["han"])
        v0 = t + 0.7
        t1 = max(v0 + g + 1.2, t + 3.0)
        put(i, v0, g)
        scr.append({"k": "card", "id": cid, "r": r, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(v0, 2), "vl": round(g, 2), **c, **kw})
        st["t"] = t1

    items, B = L["items"], blocks_of(L)
    nb = len(B)
    for b, ids in enumerate(B):
        if b:   # đoạn mới: thẻ im "Part b+1" + ≤ 4 từ mới của đoạn (học trước từ rồi mới nghe: nguyên tắc 4 cụm, 26/11/2026)
            nw = [{"han": w["han"], "py": w["py"], "en": w["en"]} for n in ids for w in _words(items[n]) if not w["mute"]][:4]
            card("part", {"han": "", "py": "", "en": f"Part {b + 1} of {nb}"}, 1, True, 1.6 + 0.9 * len(nw), b=b, **({"new": nw} if nw else {}))
        for n in ids:   # LƯỢT 1 · nghe
            t = st["t"]
            i, g = say(han_of(items[n]), 0, py_of(items[n]))
            v0 = t + (0.3 if n == 0 else 0.5)
            t1 = v0 + g + max(1.0, 0.6 * g)
            if n == 0:
                t1 = max(t1, 4.5)
            put(i, v0, g)
            scr.append({"k": "item", "r": 1, "b": b, "i": n, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(v0, 2), "vl": round(g, 2), **({"intro": 1} if n == 0 else {})})
            st["t"] = t1
        card("r2", CARD["r2"], 2, b > 0, b=b)
        for n in ids:   # LƯỢT 2 · chậm + từ mới
            t = st["t"]
            t0 = t
            i, g = say(han_of(items[n]), SLOW, py_of(items[n]))
            v0 = t + 0.5
            put(i, v0, g)
            gap = min(max(2.0, 1.5 * g), 6.0)   # câu chậm dài: chỗ trống đọc theo tối đa 6 s, không để im lâu
            gaps = [[round(v0 + g + 0.15, 2), round(v0 + g + gap, 2)]]
            t = v0 + g + gap
            ws = _words(items[n])
            for w in ws:
                w["t0"] = round(t, 2)
                if w["mute"]:
                    w.update(v0=None, vl=0)
                    t += 2.2
                else:
                    j, gw = say(w["han"], SLOW, w["py"])
                    wv = t + 0.4
                    put(j, wv, gw)
                    wg = max(1.5, 1.5 * gw)
                    w.update(v0=round(wv, 2), vl=round(gw, 2))
                    gaps.append([round(wv + gw + 0.15, 2), round(wv + gw + wg, 2)])
                    t = wv + gw + wg
                w["t1"] = round(t, 2)
            t += 0.3
            scr.append({"k": "item", "r": 2, "b": b, "i": n, "t0": round(t0, 2), "t1": round(t, 2), "v0": round(v0, 2), "vl": round(g, 2), "gaps": gaps, **({"words": ws} if ws else {})})
            st["t"] = t
        card("r3", CARD["r3"], 3, b > 0, b=b)
        for n in ids:   # LƯỢT 3 · tự đọc trước
            t = st["t"]
            i, g = say(han_of(items[n]), 0, py_of(items[n]))
            cue = t + 0.6 + max(2.0, 1.5 * g)
            t1 = cue + g + max(1.2, 1.0 * g)
            put(i, cue, g)
            scr.append({"k": "item", "r": 3, "b": b, "i": n, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(cue, 2), "vl": round(g, 2), "cue": round(cue, 2),
                        "gaps": [[round(t + 0.6, 2), round(cue, 2)], [round(cue + g + 0.15, 2), round(t1 - 0.2, 2)]]})
            st["t"] = t1
    card("again", CARD["again"], 4)
    for n in range(len(items)):   # LƯỢT 4 · nghe lại cả truyện, không dừng
        t = st["t"]
        i, g = say(han_of(items[n]), 0, py_of(items[n]))
        v0 = t + 0.35
        t1 = v0 + g + 0.6
        put(i, v0, g)
        scr.append({"k": "item", "r": 4, "b": -1, "i": n, "t0": round(t, 2), "t1": round(t1, 2), "v0": round(v0, 2), "vl": round(g, 2)})
        st["t"] = t1
    rc = L.get("recap") or {}
    if rc.get("han"):
        card("recap", {"han": rc["han"], "py": rc.get("py", ""), "en": rc.get("en", "")}, 4)
        scr[-1]["t1"] = round(scr[-1]["t1"] + 4.0, 2)   # thẻ tóm đứng thêm 4 giây để chụp màn hình
        st["t"] = scr[-1]["t1"]
    card("end", CARD["end"], 4)
    return segs, scr, round(st["t"] + 0.5, 2)


_HSK: dict | None = None


def hsk_table() -> dict:
    """{từ: cấp HSK 3.0 (1–9)}; rút gọn 1 lần từ resources/zh/hsk.json (complete-hsk-vocabulary, MIT)."""
    global _HSK
    if _HSK is None:
        small, big = ROOT / "resources/zh/hsk_levels.json", ROOT / "resources/zh/hsk.json"
        if not small.exists() and big.exists():
            out = {}
            for w in json.loads(big.read_text()):
                lv = sorted(int(x.split("-")[1].rstrip("+")) for x in w.get("level") or [] if x.startswith("new-")) or \
                     sorted(int(x.split("-")[1]) for x in w.get("level") or [] if x.startswith("old-"))
                if lv:
                    out[w["simplified"]] = lv[0]
            small.write_text(json.dumps(out, ensure_ascii=False))
        _HSK = json.loads(small.read_text()) if small.exists() else {}
    return _HSK


def hsk_label(L: dict) -> str:
    """Cấp HSK của bài, tính từ bảng từ (không để LLM đoán): cấp thấp nhất – cấp phủ 85% số từ."""
    tb = hsk_table()
    lv = sorted(tb[h] for it in L["items"] for p in it["parts"] for h in ["".join(HAN.findall(str(p[0])))] if h in tb)
    if len(lv) < 6:  # bài quá ít từ thì một từ hiếm kéo lệch cả nhãn: không gắn
        return ""
    lo, hi = lv[0], lv[min(int(len(lv) * 0.85), len(lv) - 1)]
    return f"HSK {lo}" if lo == hi else f"HSK {lo}–{hi}"


def sync(d: Path, real: bool | None = None) -> float | None:
    """Xếp lại dòng thời gian của bài read-along trong thư mục d. Ghi voice.json + khối ra-timing trong film.html.
    real=True: bắt buộc dùng độ dài giọng thật (voice_report.json) · None: có giọng khớp bài thì dùng, không thì ước lượng · False: ước lượng.
    Trả thời lượng; None nếu film không phải dạng read-along."""
    film = d / "film.html"
    if not film.exists():
        return None
    src = film.read_text()
    if not is_ra(src):
        return None
    L = lesson_of(src)
    lens = None
    segs0, _, _ = plan(L)
    if real is not False:
        try:
            rp = json.loads((d / "voice_report.json").read_text())["segments"]
        except Exception:
            rp = []
        fit = len(rp) == len(segs0) and all(a["text"] == b["text"].strip() for a, b in zip(rp, segs0))
        if fit:
            lens = [float(x["len"]) for x in rp]
        elif real:
            raise RuntimeError("Giọng đọc không khớp bài học hiện tại (bài vừa đổi): đọc lại giọng")
    real = lens is not None
    segs, scr, dur = plan(L, lens)
    tim = {"dur": dur, "est": not real, "hsk": hsk_label(L), "screens": scr}
    block = f'<script id="ra-timing">const DUR = {dur}; const RA_T = {json.dumps(tim, ensure_ascii=False, separators=(",", ":"))};</script>\n'
    src2 = TIMING_RE.sub("", src)
    m = LESSON_RE.search(src2)
    src2 = src2[:m.start()] + block + src2[m.start():]
    if src2 != src:
        film.write_text(src2)
    vj = d / "voice.json"
    new = {"src": "film", "layout": "readalong", "voice": segs}
    try:
        same = json.loads(vj.read_text()) == new
    except Exception:
        same = False
    if not same:  # chỉ ghi khi đổi: voice.json mới hơn voice.wav thì máy sẽ đọc lại
        vj.write_text(json.dumps(new, ensure_ascii=False, indent=1))
    return dur


def srt(d: Path, out: Path) -> int:
    """Phụ đề cho YouTube / người xem: mỗi đoạn đọc 1 dòng chữ Hán + 1 dòng pinyin, đúng mốc giọng đọc."""
    src = (d / "film.html").read_text()
    L = lesson_of(src)
    pin = {han_of(it): " ".join(str(p[1]) for p in it["parts"] if len(p) > 1 and p[1]) for it in L["items"]}
    for it in L["items"]:
        for w in it.get("words") or []:
            if isinstance(w, list) and len(w) >= 2:
                pin.setdefault(str(w[0]), str(w[1]))
    pin[L["title"]["han"]] = L["title"].get("py", "")
    pin.update({c["han"]: c["py"] for c in CARD.values()})
    pin.update({h: p for v in STORY.values() for h, p, _ in v})
    if (L.get("recap") or {}).get("han"):
        pin[L["recap"]["han"]] = L["recap"].get("py", "")
    rp = json.loads((d / "voice_report.json").read_text())["segments"]
    ts = lambda x: f"{int(x // 3600):02d}:{int(x % 3600 // 60):02d}:{int(x % 60):02d},{int(round(x % 1 * 1000)) % 1000:03d}"
    rows = []
    for n, r in enumerate(rp):
        a = float(r["at"])
        b = a + float(r["len"]) + 0.8
        if n + 1 < len(rp):
            b = min(b, float(rp[n + 1]["at"]) - 0.05)
        rows.append(f"{n + 1}\n{ts(a)} --> {ts(b)}\n{r['text']}\n{pin.get(r['text'], '')}".rstrip() + "\n")
    out.write_text("\n".join(rows), encoding="utf-8")
    return len(rows)


if __name__ == "__main__":
    import sys
    dd = Path(sys.argv[1])
    print("thời lượng:", sync(dd, real="--real" in sys.argv))

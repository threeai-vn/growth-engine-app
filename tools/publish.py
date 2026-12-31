"""Bộ đăng cho 1 reel đã render: tiêu đề, mô tả, tag Facebook (hashtag, nằm trong tiêu đề) và tag YouTube (không #, cách nhau dấu phẩy).

Luật: 10 tag đứng đầu Pattern Viral của dự án (từ khoá của các reel nhiều view nhất) PHẢI có mặt đủ 100% ở cả 2 nơi; máy chỉ viết thêm
tag riêng của bài. Dự án chưa có số liệu view (chưa quét đối thủ) thì lấy từ khoá trong Kế hoạch nội dung. Lưu ở clone/<key>/publish.json.
"""
from __future__ import annotations

import json
import re
import time
import unicodedata

import llm as LLM
import project as PRJ
import studio


def top_tags(pid: str, n: int = 10) -> tuple[list[str], str]:
    import planner
    import server  # noqa: WPS433
    out, src = [], ""
    try:
        kws = [k for k in server.patterns(pid).get("keywords") or [] if k.get("views")]
        out = [k["kw"] for k in kws[:n]]
        src = "Pattern Viral (từ khoá của reel đối thủ nhiều view nhất)" if out else ""
    except Exception:
        pass
    if len(out) < n:  # chưa đủ số liệu: bù bằng từ khoá của Kế hoạch nội dung
        pl = planner.load(pid)
        extra = list(pl.get("keywords") or []) + [k for t in pl.get("tuyen") or [] for k in t.get("keywords") or []]
        for k in extra:
            k = k.strip().lower()
            if k and k not in out and len(out) < n:
                out.append(k)
        src = (src + " + " if src else "") + "từ khoá trong Kế hoạch nội dung (dự án chưa đủ số liệu view)"
    return out, src


ACR = {"ai", "llm", "rag", "gpt", "hsk", "seo", "sme", "crm", "kpi", "vn", "fb", "yt"}


def hashtag(s: str) -> str:
    s = unicodedata.normalize("NFD", s.replace("đ", "d").replace("Đ", "D"))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    words = re.findall(r"[A-Za-z0-9]+", s)
    return "#" + "".join(w.upper() if w.lower() in ACR or (w.isupper() and len(w) <= 4) else w[:1].upper() + w[1:] for w in words) if words else ""


def strategy(pid: str) -> dict:
    """Chiến lược tag riêng của dự án (project.json → tag_strategy). Có thì thay luật 10 tag chung."""
    try:
        s = PRJ.load(pid).get("tag_strategy") or {}
    except Exception:
        return {}
    return s if s.get("fixed") and s.get("pillars") else {}


def strategy_rule(s: dict) -> str:
    pil = "\n".join(f'  - "{p["id"]}": {p["name"]}' for p in s["pillars"])
    br = "\n".join(f'  - "{b["tag"]}": {b.get("when", "")}' for b in s.get("broad") or [])
    return ("\n\nCHIẾN LƯỢC TAG CỦA DỰ ÁN (thắng mọi dòng về tag ở trên; hệ thống tự gắn 2 tag cố định "
            + ", ".join(f["tag"] for f in s["fixed"]) + "):\n"
            "THÊM vào JSON:\n- \"pillar\": đúng 1 id trụ cột khớp nhất với điều bài dạy/kể:\n" + pil +
            ("\n- \"broad\": đúng 1 tag lớn khớp nhất (chép nguyên chữ):\n" + br if br else "") +
            "\n- \"tags\": 5–8 cụm người xem thật sự gõ tìm trên YouTube cho ĐÚNG bài này (chữ thường, có dấu, 2–5 chữ). "
            "Không tag lạc đề, không tên công cụ/nền tảng không xuất hiện trong bài, không lặp tag cố định/trụ cột/tag lớn.")


def _build(pid: str, title: str, desc: str, extra: list[str], pillar: str = "", broad: str = "") -> dict:
    s = strategy(pid)
    if s:
        return _build_strategy(pid, s, title, desc, extra, pillar, broad)
    top, src = top_tags(pid)
    seen, yt = set(), []
    for t in top + [e.strip().lower() for e in extra]:
        t = t.replace(",", " ").replace("#", "").strip()
        if t and t not in seen and len(", ".join(yt + [t])) <= 480:  # YouTube giới hạn 500 ký tự cho ô Tags
            yt.append(t); seen.add(t)
    fb = []
    for t in top + [e for e in extra][:3]:
        h = hashtag(t)
        if h and h.lower() not in {x.lower() for x in fb}:
            fb.append(h)
    title = re.sub(r"\s*#\S+", "", title).strip()
    miss = [t for t in top if t not in yt]
    return {"title": title, "description": desc.strip(), "fb_tags": fb, "fb_title": (title + " " + " ".join(fb)).strip(), "yt_tags": yt,
            "yt_tags_text": ", ".join(yt), "top": top, "top_source": src, "matched": len(top) - len(miss), "missing": miss,
            "extra": [e.strip().lower() for e in extra], "t": int(time.time())}


def _build_strategy(pid: str, s: dict, title: str, desc: str, extra: list[str], pillar: str, broad: str) -> dict:
    """hashtag = tag cố định + 1 trụ cột (+ 1 tag lớn nếu có) + tag thương hiệu cuối (18/12: 6 tag); tag YouTube = 4 cụm đó + cụm riêng của bài."""
    pils = {p["id"]: p for p in s["pillars"]}
    p = pils.get(pillar) or pils.get(s["pillars"][0]["id"])
    brs = {b["tag"].lower(): b for b in s.get("broad") or []}
    b = brs.get((broad or "").strip().lower()) or (s.get("broad") or [None])[0]
    fx = list(s["fixed"])   # 18/12: tag thương hiệu ("cuoi": true) đứng cuối, sau tag ngách
    core = [x for x in fx if not x.get("cuoi")] + [p] + ([b] if b else []) + [x for x in fx if x.get("cuoi")]
    fb = [c["tag"] for c in core][: int(s.get("fb_max") or 4)]
    seen, yt = set(), []
    for t in [c["yt"] for c in core] + [e.strip().lower() for e in extra]:
        t = t.replace(",", " ").replace("#", "").strip()
        if t and t not in seen and len(yt) < int(s.get("yt_max") or 14) and len(", ".join(yt + [t])) <= 480:
            yt.append(t); seen.add(t)
    title = re.sub(r"\s*#\S+", "", title).strip()
    desc = re.sub(r"(?:\s*#\S+)+\s*$", "", desc.strip()).strip()
    return {"title": title, "description": desc, "fb_tags": fb, "fb_title": (title + " " + " ".join(fb)).strip(), "yt_tags": yt,
            "yt_tags_text": ", ".join(yt), "yt_description": (desc + "\n\n" + " ".join(fb[:3])).strip(),
            "top": fb, "top_source": "Chiến lược tag của dự án (project.json → tag_strategy)", "matched": len(fb), "missing": [],
            "pillar": p["id"], "broad": b["tag"] if b else "", "extra": [e.strip().lower() for e in extra], "t": int(time.time())}


def get(key: str) -> dict:
    f = studio.CLONE / key / "publish.json"
    try:
        return json.loads(f.read_text())
    except Exception:
        return {}


# ---------------------------------------------------------------- dạng video (23/11/2026)
# Mỗi dự án có thể khai báo các DẠNG video (projects/<pid>/video_formats.json, id trùng dạng dựng ở project.json → formats): mỗi dạng 1 khuôn tiêu đề / mô tả / tag / dòng series,
# để mọi video cùng dạng đăng ra giống nhau. Mọi đường đăng (Bộ đăng, Đăng hàng loạt, Hẹn giờ Facebook, Phiên YouTube) đều qua make().
def formats(pid: str) -> dict:
    try:
        return json.loads((PRJ.load(pid)["dir"] / "video_formats.json").read_text())
    except Exception:
        return {}


def _txt(d, *names) -> str:
    out = ""
    for n in names:
        try:
            out += (d / n).read_text()[:20000] + "\n"
        except Exception:
            pass
    return out


def format_of(key: str) -> str:
    """Nhận dạng dạng video của 1 reel (id trong video_formats.json; "" nếu dự án không khai báo)."""
    pid = studio.pid_of(key)
    ids = [f["id"] for f in formats(pid).get("formats") or []]
    if not ids:
        return ""
    d = studio.CLONE / key
    if key.startswith("lyric_") and "song" in ids:
        return "song"
    chosen = studio.format_of(key)   # dạng đã chọn lúc dựng (format.txt, cùng id với project.json → formats)
    if chosen in ids:
        return chosen
    film = _txt(d, "film.html")
    title = (get(key).get("title") or "").lower()
    meta = (_txt(d, "story.json", "content.md") + title).lower()
    has = lambda i: i in ids
    if has("read-along") and re.search(r"read[- ]along", title):
        return "read-along"
    if has("song") and re.search(r"\bsongs?\b|sing[- ]along|lyrics|歌", title or meta):
        return "song"
    if has("read-along") and ("ra-timing" in film or "lib-ra" in film):
        return "read-along"
    if has("phrases") and re.match(r"\d+ ", title):   # "8 everyday Chinese phrases…": danh sách, không phải bài 1 từ
        return "phrases"
    if has("word") and "today's word" in (film + meta).lower():
        return "word"
    return "phrases" if "phrases" in ids else ids[-1]


def _fmt_rule(pid: str, fid: str) -> str:
    F = formats(pid); f = next((x for x in F.get("formats") or [] if x["id"] == fid), None)
    if not f:
        return ""
    return ("\n\nDẠNG VIDEO CỦA BÀI NÀY: " + f["name"] + " (" + f.get("what", "") + "). BẮT BUỘC theo khuôn để mọi video cùng dạng đồng bộ:\n"
            "- title: " + f["title"] + "\n- description (mỗi ý 1 dòng, đúng thứ tự):\n  " + "\n  ".join(f["description"]) +
            "\n  (<series> = \"" + f.get("series", "") + "\")\n- tags phải có: " + ", ".join(f.get("tags") or []) +
            "\nLuật chung: " + " ".join(F.get("common") or []) + "\nLuật này THẮNG các dòng về mô tả ở trên (được dùng emoji 👇 và dòng series).")


def _song_kit(key: str) -> tuple[str, str, list[str]]:
    """Clip karaoke (tools/lyricclip.py): viết tiêu đề / mô tả / tag bằng máy theo khuôn dạng Bài hát, không gọi Claude:
    tên bài, pinyin, nghĩa từng từ và credit đều có sẵn trong lyrics.json."""
    import lyricclip
    c = json.loads((studio.CLONE / key / "content.json").read_text())["lyricclip"]
    pid, vid = c["pid"], c["vid"]
    L = json.loads((lyricclip.d_of(pid, vid) / "lyrics.json").read_text())
    clip = lyricclip.get(pid, vid); cr = lyricclip.credit_of(clip)
    song, spy = L.get("song") or "", L.get("song_py") or ""
    try:   # cấp HSK (resources/zh/hsk_levels.json): người xem học HSK 1 → ưu tiên từ cấp thấp
        lv = json.loads((PRJ.ROOT / "resources" / "zh" / "hsk_levels.json").read_text())
    except Exception:
        lv = {}
    words, seen = [], set()
    for ln in L.get("lines") or []:   # từ có nghĩa thật (bỏ trợ từ ghi "(…)"), không trùng, không nằm trong tên bài
        for w in ln.get("words") or []:
            h = "".join(ch["h"] for ch in ln["chars"][w["a"]:w["b"]]); en = (w.get("en") or "").strip()
            if not en or en.startswith("(") or h in seen or (song and h in song) or len(en) > 18:
                continue
            seen.add(h)
            words.append((len(h) < 2, lv.get(h) or 9, h, " ".join(ch["p"] for ch in ln["chars"][w["a"]:w["b"]]), en))
    words = [w[2:] for w in sorted(words, key=lambda w: w[:2])][:3]
    F = next((x for x in formats(pid).get("formats") or [] if x["id"] == "song"), {})
    name = song or (clip.get("title") or "")[:20]
    title = f"Chinese song {name}: sing along and learn {words[0][0]} ({words[0][2]})" if words else ""
    if not title or len(title) > 60:
        title = f"Chinese song {name}: sing along with pinyin"
    desc = [f"Sing along to {name}" + (f" ({spy})" if spy else "") + ", line by line with pinyin and English."]
    if words:
        desc.append("Words in this clip: " + " · ".join(f"{h} {p} = {e}" for h, p, e in words))
    desc += ["Which Chinese song should we do next? 👇", F.get("series") or "Follow for more songs 🎵"]
    if cr:
        desc.append(f"Credit: {cr}")
    import unicodedata as U
    plain = "".join(ch for ch in U.normalize("NFD", spy) if U.category(ch) != "Mn").lower()
    tags = [t for t in (F.get("tags") or []) if not t.startswith("<")] + [x for x in (song, plain) if x]
    return title, "\n".join(desc), tags


def make(key: str) -> dict:
    d = studio.cdir(key)
    pid = studio.pid_of(key)
    strat = strategy(pid)
    top = [] if strat else top_tags(pid)[0]
    fid = format_of(key)
    js = {}
    if fid == "song" and key.startswith("lyric_"):
        title, desc, tags = _song_kit(key)
    else:
        top_txt = "(dự án dùng chiến lược tag riêng, xem cuối lời nhắc)" if strat else (", ".join(top) or "(chưa có)")
        r = LLM.ask(PRJ.llm_cli(pid), PRJ.prompt("publish", pid, dir=d, top=top_txt) + _fmt_rule(pid, fid) + SHORT_RULE
                    + (strategy_rule(strat) if strat else "") + inline(d), d, [d], timeout=240)
        m = re.search(r"\{.*\}", r.stdout or "", re.S)
        if not m:
            raise RuntimeError(f"Máy không trả JSON: {(r.stdout or r.stderr)[:200]}")
        js = json.loads(m.group(0))
        title, desc, tags = str(js.get("title") or ""), str(js.get("description") or ""), [str(x) for x in js.get("tags") or []][:12]
    out = _build(pid, title, desc, tags, str(js.get("pillar") or ""), str(js.get("broad") or ""))
    if not (fid == "song" and key.startswith("lyric_")):
        out["short"] = " ".join(str(js.get("short") or "").split())[:220]
    out["film_md5"] = studio._hash(d / "film.html")
    if fid:
        f = next((x for x in formats(pid).get("formats") or [] if x["id"] == fid), {})
        out |= {"format": fid, "format_name": f.get("name", fid)}
    _write(d, out)
    return out


def _write(d, out: dict) -> None:
    f = d / "publish.json"   # ghi file tạm rồi thay: thư mục đồng bộ iCloud, ghi đè thẳng có lúc lỗi
    tmp = f.with_name(f"publish.{time.time_ns()}.tmp")
    tmp.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    tmp.replace(f)


SHORT_RULE = ('\n\nTHÊM 1 khoá vào JSON: "short": 1 câu ≤ 150 ký tự cho TikTok và Instagram, cùng ngôn ngữ với title, đọc là hiểu ngay bài nói gì, '
              'không hashtag, không link, không nhắc tên nền tảng nào (Facebook, fanpage, YouTube…).')


def inline(d) -> str:
    """Chép sẵn nội dung bài vào lời nhắc để máy khỏi mở từng file (đo 25/11/2026: 23 giây còn 13–17 giây)."""
    out = [f"--- {n}\n{t[:c]}" for n, c in (("caption.txt", 3000), ("content.md", 5000), ("story.json", 3000), ("ideas.json", 3000), ("voice.json", 4000)) if (t := _txt(d, n).strip())]
    seen: list[str] = []
    for _, x in re.findall(r"""(["'`])((?:(?!\1)[^\\\n]|\\.){4,160})\1""", _txt2(d / "film.html")):
        if x not in seen and (" " in x or re.search(r"[\u4e00-\u9fff]", x)) and re.search(r"[A-Za-zÀ-ỹ\u4e00-\u9fff]{2,}", x) and not re.search(r"[{};=]|rgba|px|#[0-9a-f]{3}", x):
            seen.append(x)
    if seen:
        out.append("--- chữ trong film.html\n" + "\n".join(seen)[:5000])
    return "\n\nNỘI DUNG CÁC FILE (đã chép sẵn, trả JSON ngay; chỉ mở file khi thiếu ý):\n" + "\n".join(out) if out else ""


def _txt2(f) -> str:
    try:
        return f.read_text()
    except Exception:
        return ""


def need(key: str) -> bool:
    """Cần viết Bộ đăng: chưa có, hoặc film đã đổi sau lần viết (chữ anh tự sửa thì giữ)."""
    pub = get(key)
    if not pub.get("title"):
        return True
    return bool(pub.get("film_md5") and not pub.get("edited") and pub["film_md5"] != studio._hash(studio.CLONE / key / "film.html"))


def auto(key: str) -> bool:
    """Duyệt xong thì xếp việc viết Bộ đăng ngầm, để lúc đăng không phải chờ."""
    import jobs
    if not need(key) or making(key):
        return False
    (studio.CLONE / key / "publish.err").unlink(missing_ok=True)
    jobs.ensure_worker()
    jobs.enqueue("pubkit", "kit:" + key, pid=studio.pid_of(key), line="Viết Bộ đăng")
    return True


def making(key: str) -> bool:
    import jobs
    return "kit:" + key in jobs.active_keys()


def ensure(key: str) -> dict:
    """Có Bộ đăng dùng ngay; đang viết ngầm thì chờ, không viết lần hai."""
    end = time.time() + 120
    while need(key) and making(key) and time.time() < end:
        time.sleep(0.7)
    return make(key) if need(key) else get(key)


def save(key: str, title: str, desc: str) -> dict:
    cur = get(key)
    out = _build(studio.pid_of(key), title, desc, cur.get("extra") or [], cur.get("pillar") or "", cur.get("broad") or "")
    out |= {k: cur[k] for k in ("format", "format_name", "short", "film_md5") if k in cur} | {"edited": True}
    _write(studio.cdir(key), out)
    return out


def export(key: str, reveal: bool = True) -> dict:
    """Chép MP4 + caption.txt (Facebook + YouTube) của 1 reel ra ~/Downloads/<kênh>/Reels/<tiêu đề>/ rồi mở thư mục trong Finder.
    Chưa có Bộ đăng thì cho máy viết trước. Trả kèm caption Facebook để giao diện chép vào clipboard."""
    import shutil
    import subprocess
    from pathlib import Path

    mp4 = studio.CLONE / key / f"{key}_clone.mp4"
    if not mp4.exists():
        raise ValueError("Bài này chưa có MP4")
    pub = ensure(key)
    pid = studio.pid_of(key)
    c = PRJ.load(pid)
    clean = lambda x: re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", x)).strip()[:70]
    name = clean(pub.get("title") or key) or key
    out = Path.home() / "Downloads" / (clean(c.get("channel") or c.get("name") or pid) or pid) / "Reels" / name
    out.mkdir(parents=True, exist_ok=True)
    clone_file(mp4, out / f"{name}.mp4")
    if mp4.with_suffix(".srt").exists():  # phụ đề chữ Hán + pinyin (bài read-along): tải lên YouTube cùng video
        shutil.copy2(mp4.with_suffix(".srt"), out / f"{name}.srt")
    fb = (pub.get("fb_title") or pub.get("title") or "") + ("\n\n" + pub["description"] if pub.get("description") else "")
    (out / "caption.txt").write_text("=== FACEBOOK ===\n" + fb + "\n\n=== YOUTUBE ===\nTiêu đề: " + (pub.get("title") or "") + "\n\nMô tả:\n" + (pub.get("description") or "")
                                     + "\n\nTags: " + (pub.get("yt_tags_text") or ", ".join(pub.get("yt_tags") or [])) + "\n")
    import dist
    import platforms
    with open(out / "caption.txt", "a") as fh:
        for p in platforms.DIST:
            fh.write(f"\n=== {platforms.PLATFORMS[p]['name'].upper()} ===\n" + dist.caption(pid, {"id": "v:" + key, "kind": "video", "key": key}, p) + "\n")
    if reveal:
        import posts
        posts.reveal_selected(out, "mp4")   # dùng lại 1 cửa sổ Finder, file chọn sẵn để kéo
    return {"dir": str(out), "fb": fb, "title": pub.get("title") or ""}


def clone_file(src, dst) -> None:
    """Chép tức thì, không tốn thêm dung lượng (APFS clone); bản chép độc lập với bản gốc."""
    import shutil
    import subprocess
    dst.unlink(missing_ok=True)
    if subprocess.run(["cp", "-c", str(src), str(dst)], capture_output=True).returncode != 0:
        shutil.copy2(src, dst)


BULK_MAX = 50  # số video mỗi lượt: con số từ nguồn ngoài, Meta không công bố giới hạn


def _bulk_fields(pub: dict) -> dict:
    """2 ô của form hàng loạt. Tiêu đề kèm hashtag nếu vừa 200 ký tự (mức nguồn ngoài ghi cho ô Tiêu đề);
    dài hơn thì Tiêu đề để trơn, hashtag dời xuống cuối Mô tả để không bị cắt mất."""
    ft, d = pub.get("fb_title") or pub["title"], pub.get("description") or ""
    if len(ft) <= 200:
        return {"t": ft, "d": d, "moved": False}
    tags = ft[len(pub["title"]):].strip() if ft.startswith(pub["title"]) else " ".join(w for w in ft.split() if w.startswith("#"))
    return {"t": pub["title"], "d": (d + "\n\n" + tags).strip() if tags and tags not in d else d, "moved": True}


def bulk(pid: str, keys: list[str], reveal: bool = True) -> dict:
    """Gói đăng hàng loạt: chép MP4 của nhiều reel vào MỘT thư mục, đánh số theo thứ tự (01 - tiêu đề.mp4 …) để kéo cả loạt
    vào "Tải lên hàng loạt" của Facebook; kèm captions.txt. Reel chưa có Bộ đăng thì máy viết (tối đa 4 bài cùng lúc)."""
    import shutil
    import subprocess
    from concurrent.futures import ThreadPoolExecutor
    from pathlib import Path

    keys = [k for k in keys if (studio.CLONE / k / f"{k}_clone.mp4").exists()][:BULK_MAX]
    if not keys:
        raise ValueError("Không có reel nào có MP4 để gói")

    def kit(k):
        try:
            return get(k) if get(k).get("title") else make(k)
        except Exception as e:
            return {"error": str(e)[:200]}

    with ThreadPoolExecutor(4) as ex:
        kits = list(ex.map(kit, keys))
    c = PRJ.load(pid)
    clean = lambda x: re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", x)).strip()[:70]
    out = Path.home() / "Downloads" / (clean(c.get("channel") or c.get("name") or pid) or pid) / ("Hàng loạt " + time.strftime("%d-%m %Hh%M"))
    out.mkdir(parents=True, exist_ok=True)
    items, txt = [], []
    for k, pub in zip(keys, kits):
        if pub.get("error") or not pub.get("title"):
            items.append({"key": k, "error": pub.get("error") or "Không viết được Bộ đăng"})
            continue
        n = sum("file" in i for i in items) + 1
        name = f"{n:02d} - {clean(pub['title'])}.mp4"
        shutil.copy2(studio.CLONE / k / f"{k}_clone.mp4", out / name)
        fb = (pub.get("fb_title") or pub["title"]) + ("\n\n" + pub["description"] if pub.get("description") else "")
        # Form "Tải thước phim lên hàng loạt" của Meta có 2 ô cho mỗi video: Tiêu đề và Mô tả (xem skills/facebook-bulk.md)
        items.append({"key": k, "n": n, "file": name, "title": pub["title"], "fb": fb, **_bulk_fields(pub)})
        txt.append(f"===== {name} =====\nTIÊU ĐỀ:\n{items[-1]['t']}\n\nMÔ TẢ:\n{items[-1]['d']}\n")
    (out / "captions.txt").write_text("\n".join(txt))
    if reveal:
        subprocess.run(["open", str(out)], capture_output=True)
    return {"dir": str(out), "items": items}


def bulk_last(pid: str, max_age: int = 24 * 3600) -> dict:
    """Dựng lại bảng của gói hàng loạt MỚI NHẤT còn trong Downloads (không chép lại file): khớp từng MP4 trong gói với reel theo tiêu đề.
    Dùng khi trang bị tải lại giữa chừng. Bỏ qua reel đã đánh dấu đăng."""
    from pathlib import Path

    c = PRJ.load(pid)
    clean = lambda x: re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\n]+', " ", x)).strip()[:70]
    root = Path.home() / "Downloads" / (clean(c.get("channel") or c.get("name") or pid) or pid)
    nfc = lambda x: unicodedata.normalize("NFC", x)   # tên thư mục có dấu: so sau khi chuẩn hoá, glob không khớp được
    packs = sorted((d for d in (root.iterdir() if root.is_dir() else []) if d.is_dir() and nfc(d.name).startswith(nfc("Hàng loạt "))), key=lambda d: d.stat().st_mtime, reverse=True)
    if not packs or time.time() - packs[0].stat().st_mtime > max_age:
        return {}
    by = {}
    for d in studio.CLONE.glob("*"):
        k = d.name
        if (d / f"{k}_clone.mp4").exists() and studio.owner(k) == pid and not (d / "used.json").exists():
            pub = get(k)
            if pub.get("title"):
                by[unicodedata.normalize("NFC", clean(pub["title"]))] = (k, pub)
    items = []
    for f in sorted(packs[0].glob("*.mp4")):
        m = re.match(r"(\d+) - (.+)\.mp4$", unicodedata.normalize("NFC", f.name))
        hit = by.get(m.group(2)) if m else None
        if hit:
            k, pub = hit
            fb = (pub.get("fb_title") or pub["title"]) + ("\n\n" + pub["description"] if pub.get("description") else "")
            items.append({"key": k, "n": int(m.group(1)), "file": f.name, "title": pub["title"], "fb": fb, **_bulk_fields(pub)})
    return {"dir": str(packs[0]), "items": items, "restored": True} if items else {}

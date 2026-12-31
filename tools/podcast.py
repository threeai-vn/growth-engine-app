"""Podcast Studio (06/12/2026): duyệt + sửa + render video dạng podcast (1 cảnh, câu giữa khung, giọng đọc chậm).

Mỗi tập: data/podcast/<pid>/<ep>/
  ep.json      {id, title, aspect "16:9"|"9:16", state, scene{img,prompt,seed,v}, music{file,vol}, voice{speaker,instruct},
                lead, gap, tail, layout{tx,ty,glow}, brand, caption, lines[{id,han,pin,en,gap?}], notes[], versions[], log[], job{}, posted{}}
  lines/<id>.wav + <id>.json   giọng từng câu (chỉ đọc lại câu đổi chữ / đổi giọng), Whisper nghe lại
  voice.wav · data.js · film.html · lib-zh.js · scene.jpg · out/v<n>.mp4
Vòng duyệt (giống tools/vreview.py): góp ý theo giây + gắn vào tài nguyên (câu / cảnh / nhạc / giọng / cả tập)
  open → (Claude sửa: job podfix) fixed → anh xem lại → ok. Hết góp ý mở mới "Duyệt & xuất MP4" (job podrender) → Kênh đăng + thư mục thành phẩm.
Trạng thái: draft (chưa có giọng / có câu chưa đọc) · review · approved · rendering · done · error
"""
from __future__ import annotations

import fcntl
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
import uuid
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import project as PRJ  # noqa: E402

DIR = ROOT / "data" / "podcast"
MUSIC = DIR / "_music"
TTS = ROOT / ".venv-tts" / "bin" / "python"
MFLUX = Path.home() / ".local/bin/mflux-generate-z-image-turbo"
DESK = PRJ.XUAT / "Podcast Studio"
VOICE_V = "p1"   # đổi cách đọc → tăng số này để mọi câu được đọc lại
FPS = 30
STOCK = DIR / "_stock"   # kho clip nền dùng chung mọi tập: <mã pin>.mp4 + .jpg + .json (07/12/2026, kiểu "早安电台" có stock video)
CUT = 3.2                # giây mỗi cảnh nền
DEF_INS = "平静、治愈的语气，像讲睡前故事一样，慢慢地、温柔地说。Calm, healing, gentle storytelling voice."
HAN = re.compile(r"[一-鿿]")


# ------------------------------------------------------------------ đọc / ghi
def _dir(pid: str, ep: str) -> Path:
    if not re.fullmatch(r"[\w-]{1,60}", pid or "") or not re.fullmatch(r"[\w-]{1,60}", ep or ""):
        raise ValueError("Mã không hợp lệ")
    return DIR / pid / ep


def _read(pid: str, ep: str) -> dict:
    f = _dir(pid, ep) / "ep.json"
    if not f.is_file():
        raise ValueError("Không có tập này")
    return json.loads(f.read_text())


def _edit(pid: str, ep: str, fn):
    d = _dir(pid, ep)
    d.mkdir(parents=True, exist_ok=True)
    with open(d / ".lock", "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        e = json.loads((d / "ep.json").read_text()) if (d / "ep.json").is_file() else {}
        out = fn(e)
        e["updated"] = int(time.time())
        tmp = d / "ep.tmp"
        tmp.write_text(json.dumps(e, ensure_ascii=False, indent=1))
        tmp.replace(d / "ep.json")
        return out


def _log(e: dict, kind: str, msg: str) -> None:
    e.setdefault("log", []).append({"at": int(time.time()), "kind": kind, "msg": msg})
    e["log"] = e["log"][-300:]


def _nid() -> str:
    return uuid.uuid4().hex[:8]


# ------------------------------------------------------------------ pinyin + HSK
NEUTRAL = {"休息": "xiū xi", "关系": "guān xi", "时候": "shí hou", "朋友": "péng you", "喜欢": "xǐ huan", "知道": "zhī dao", "明白": "míng bai", "舒服": "shū fu",
           "事情": "shì qing", "告诉": "gào su", "东西": "dōng xi", "衣服": "yī fu", "认识": "rèn shi", "晚上": "wǎn shang", "早上": "zǎo shang", "觉得": "jué de",
           "记得": "jì de", "地方": "dì fang", "意思": "yì si", "名字": "míng zi", "眼睛": "yǎn jing", "孩子": "hái zi", "日子": "rì zi", "妈妈": "mā ma", "爸爸": "bà ba",
           "谢谢": "xiè xie", "看看": "kàn kan", "想想": "xiǎng xiang", "走走": "zǒu zou", "聊聊": "liáo liao", "笑笑": "xiào xiao", "暖和": "nuǎn huo", "漂亮": "piào liang",
           "被子": "bèi zi", "窗户": "chuāng hu", "力气": "lì qi", "什么": "shén me", "怎么": "zěn me", "我们": "wǒ men", "你们": "nǐ men", "他们": "tā men",
           "起来": "qi lai", "下来": "xia lai", "出来": "chū lai", "回来": "huí lai", "过来": "guò lai", "下去": "xia qu"}


def auto_pin(han: str) -> str:
    """Pinyin có dấu, tách âm tiết bằng dấu cách, giữ dấu câu; tự đổi thanh của 一 / 不 (biến điệu)."""
    from pypinyin import Style, pinyin
    syl = [x[0] for x in pinyin(han, style=Style.TONE, errors=lambda s: list(s))]
    ch = [c for c in han]
    if len(syl) == len(ch):   # từ thanh nhẹ hay gặp (pypinyin hay để nguyên thanh): 休息 xiū xi, 朋友 péng you, 停下来 tíng xia lai
        for w, ps in NEUTRAL.items():
            for m in re.finditer(w, han):
                if w in ("起来", "下来", "出来", "回来", "过来", "下去") and (m.start() == 0 or not HAN.match(han[m.start() - 1])):
                    continue
                for k, q in enumerate(ps.split()):
                    syl[m.start() + k] = q
    out, T4 = [], "àèìòùǜ"
    for i, (c, p) in enumerate(zip(ch, syl)):
        nxt = next((syl[j] for j in range(i + 1, len(syl)) if HAN.match(ch[j])), "")
        n4 = any(x in nxt for x in T4)
        if c == "不" and n4:
            p = "bú"
        if c == "地" and p == "dì" and 0 < i < len(ch) - 1 and HAN.match(ch[i - 1]) and HAN.match(ch[i + 1]) \
                and han[i - 1:i + 1] not in ("土地", "草地", "天地", "在地", "当地") and han[i:i + 2] not in ("地方", "地上", "地下", "地铁", "地图", "地球", "地点"):
            p = "de"   # trợ từ trạng ngữ: 安心地睡 ān xīn de shuì
        if c == "得" and p == "dé" and i > 0 and HAN.match(ch[i - 1]) and (i + 1 >= len(ch) or ch[i + 1] not in "到出了"):
            p = "de"   # bổ ngữ: 做得很好 zuò de hěn hǎo (pypinyin hay đọc thành dé)
        if c == "一" and nxt and HAN.match(ch[i + 1] if i + 1 < len(ch) else "") and (i == 0 or ch[i - 1] not in "第十"):
            p = "yí" if n4 else "yì"
        out.append(p)
    s = ""
    for c, p in zip(ch, out):
        if HAN.match(c):
            s += (" " if s and not s.endswith(" ") else "") + p
        elif c in "，,":
            s += ","
        elif c in "。.":
            s += "."
        elif c in "？?":
            s += "?"
        elif c in "！!":
            s += "!"
        elif c.strip() and c not in '"“”「」『』\'':   # dấu ngoặc kép không đưa vào pinyin
            s += c
    return re.sub(r"\s+", " ", s).strip()


_HSK = None


def hsk(han: str) -> dict:
    """Tách từ tham lam theo bảng HSK (resources/zh/hsk_levels.json, 1–7; 7 = HSK 7–9). Trả từ + cấp, cấp cao nhất."""
    global _HSK
    if _HSK is None:
        _HSK = json.loads((ROOT / "resources" / "zh" / "hsk_levels.json").read_text())
        for w in ("早安", "晚安", "午安"):   # lời chào mở tập kiểu 早安电台: không tính là từ khó
            _HSK.setdefault(w, 1)
    words = []
    for run in re.findall(r"[一-鿿]+", han):   # chia đoạn sao cho cấp cao nhất thấp nhất, hoà thì ít từ hơn (慢慢来 = 慢慢 + 来, không lấy thành ngữ cấp 7)
        n = len(run)
        best = [(0, 0, [])] + [None] * n
        for j in range(1, n + 1):
            for k in range(max(0, j - 4), j):
                w = run[k:j]
                if best[k] is None or (len(w) > 1 and w not in _HSK):
                    continue
                lv = _HSK.get(w) or 9
                c = (max(best[k][0], lv), best[k][1] + 1, best[k][2] + [[w, _HSK.get(w)]])
                if best[j] is None or c[:2] < best[j][:2]:
                    best[j] = c
        words += best[n][2]
    lv = [x[1] for x in words if x[1]]
    return {"words": words, "max": max(lv) if lv else None, "out": [w for w, l in words if l is None]}


# ------------------------------------------------------------------ tạo / danh sách
def listing(pid: str) -> list[dict]:
    out = []
    for f in sorted((DIR / pid).glob("*/ep.json")) if re.fullmatch(r"[\w-]{1,60}", pid) else []:
        try:
            e = json.loads(f.read_text())
        except Exception:
            continue
        nn = [n for n in e.get("notes") or [] if n.get("st") in ("open", "fixed")]
        out.append({"id": e["id"], "title": e.get("title") or e["id"], "aspect": e.get("aspect"), "state": state(e, f.parent), "lines": len(e.get("lines") or []),
                    "dur": e.get("dur"), "notes": len(nn), "versions": len(e.get("versions") or []), "created": e.get("created"), "updated": e.get("updated"),
                    "posted": bool(e.get("posted", {}).get("url")), "clips": (e.get("bg") or {}).get("clips") or [], "scene": f"/podcast/{pid}/{e['id']}/scene.jpg?v={(e.get('scene') or {}).get('v', 0)}" if (f.parent / "scene.jpg").is_file() else _clip_thumb(e)})
    return sorted(out, key=lambda x: -(x.get("updated") or 0))


def parse_script(txt: str) -> list[dict]:
    """Mỗi dòng: 中文 | pinyin | English   (pinyin có thể bỏ trống: 中文 || English, hoặc 2 cột 中文 | English)."""
    L = []
    for raw in (txt or "").splitlines():
        if not raw.strip() or not HAN.search(raw):
            continue
        p = [x.strip() for x in raw.split("|")]
        han = p[0]
        pin, en = (p[1], p[2]) if len(p) >= 3 else ("", p[1] if len(p) == 2 else "")
        L.append({"id": _nid(), "han": han, "pin": pin or auto_pin(han), "en": en})
    return L


NUM = "零一二三四五六七八九十"
WD_ZH = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期天"]
WD_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
MON_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
GREET = {"morning": ("早安。", "Good morning."), "evening": ("晚安。", "Good night."), "noon": ("午安。", "Good afternoon.")}


def _cn(n: int) -> str:
    """1–31 → chữ số Hán (12 → 十二, 20 → 二十, 31 → 三十一): pinyin đọc đúng, không lẫn chữ số Ả Rập."""
    if n <= 10:
        return NUM[n]
    a, b = divmod(n, 10)
    return ("" if a == 1 else NUM[a]) + "十" + (NUM[b] if b else "")


def date_line(iso: str, greet: str = "morning") -> dict:
    """Câu mở theo ngày kiểu 早安电台: 早安。今天是十二月八号，星期二。"""
    import datetime as _dt
    d = _dt.date.fromisoformat(iso)
    g = GREET.get(greet) or GREET["morning"]
    han = f"{g[0]}今天是{_cn(d.month)}月{_cn(d.day)}号，{WD_ZH[d.weekday()]}。"
    return {"id": _nid(), "han": han, "pin": auto_pin(han), "en": f"{g[1]} Today is {WD_EN[d.weekday()]}, {MON_EN[d.month - 1]} {d.day}.", "date": True}


def datecard(e: dict) -> dict | None:
    """Thẻ ngày to trên hình trong câu mở (12 / 08 · 星期二 · Tuesday)."""
    import datetime as _dt
    iso = (e.get("date") or {}).get("iso")
    if not iso:
        return None
    try:
        d = _dt.date.fromisoformat(iso)
    except ValueError:
        return None
    return {"md": f"{d.month} / {d.day:02d}", "wd": f"{WD_ZH[d.weekday()]}  ·  {WD_EN[d.weekday()]}"}


def create(pid: str, title: str, aspect: str = "16:9", script: str = "", copy_scene: str = "", date: str = "", greet: str = "", clips: list | None = None) -> dict:
    if pid not in PRJ.ids():
        raise ValueError("Không có dự án này")
    base = re.sub(r"[^a-z0-9]+", "-", title.lower().encode("ascii", "ignore").decode()).strip("-")[:30] or "tap"
    ep = f"{time.strftime('%m%d')}-{base}"
    while (DIR / pid / ep).exists():
        ep += "-2"
    lines = parse_script(script)
    if date and greet:
        lines = [date_line(date, greet)] + lines
    prj = PRJ.load(pid)
    brand = ((prj.get("podcast") or {}).get("brand")) or "Mai's Notebook  ·  Slow Chinese Stories"
    if clips:   # kiểu radio: tên trang mờ giữa khung như reel mẫu
        brand = ((prj.get("podcast") or {}).get("brand_radio")) or ((prj.get("publish") or {}).get("fb_page_name")) or brand

    def fn(e):
        e.update({"id": ep, "title": title.strip() or ep, "aspect": "9:16" if aspect == "9:16" else "16:9", "created": int(time.time()),
                  "scene": {"img": "", "prompt": "", "seed": 7, "v": 0}, "music": {"file": "lofi.wav" if (MUSIC / "lofi.wav").is_file() else "", "vol": 0.09},
                  "voice": {"speaker": "serena", "instruct": DEF_INS}, "lead": 1.0, "gap": 1.0, "tail": 2.0,
                  "layout": {"style": "radio"} if clips else {}, "brand": brand, "caption": "", "lines": lines, "notes": [], "versions": [], "posted": {},
                  "date": {"iso": date, "greet": greet} if date and greet else {}, "bg": {"clips": [c for c in (clips or []) if (STOCK / f"{c}.mp4").is_file()], "cut": CUT}})
        _log(e, "create", f"Tạo tập · {len(lines)} câu")
    _edit(pid, ep, fn)
    if copy_scene:
        src = _dir(pid, copy_scene) / "scene.jpg"
        if src.is_file():
            shutil.copy2(src, _dir(pid, ep) / "scene.jpg")
            set_scene(pid, ep, {"prompt": (_read(pid, copy_scene).get("scene") or {}).get("prompt", ""), "layout": _read(pid, copy_scene).get("layout") or {}}, note="Chép cảnh từ tập " + copy_scene)
    return get(pid, ep)


# ------------------------------------------------------------------ dòng thời gian
def _sig(e: dict, ln: dict) -> str:
    v = e.get("voice") or {}
    return hashlib.sha1(f"{ln['han']}|{v.get('speaker')}|{v.get('instruct')}|{VOICE_V}".encode()).hexdigest()[:12]


def _meta(d: Path, lid: str) -> dict:
    try:
        return json.loads((d / "lines" / f"{lid}.json").read_text())
    except Exception:
        return {}


def timeline(e: dict, d: Path) -> dict:
    """Mốc từng câu theo độ dài giọng thật (câu chưa đọc: ước 0,28 giây/chữ). Trả {seg, dur, stale}."""
    t, seg, stale = float(e.get("lead", 1.0)), [], []
    for ln in e.get("lines") or []:
        m = _meta(d, ln["id"])
        ok = m.get("sig") == _sig(e, ln) and (d / "lines" / f"{ln['id']}.wav").is_file()
        ln_len = float(m["len"]) if ok else max(1.0, 0.28 * len(HAN.findall(ln["han"])) + 0.4)
        if not ok:
            stale.append(ln["id"])
        seg.append({"id": ln["id"], "s": round(t, 3), "d": round(ln_len, 3), "h": ln["han"], "p": ln.get("pin") or "", "e": ln.get("en") or "",
                    "ok": ok, "heard": m.get("heard") if ok else None, "zh": m.get("zh") if ok else None})
        t += ln_len + float(ln.get("gap") if ln.get("gap") not in (None, "") else e.get("gap", 1.0))
    return {"seg": seg, "dur": round(t - float(e.get("gap", 1.0)) + float(e.get("tail", 2.0)), 2) if seg else 5.0, "stale": stale}


def state(e: dict, d: Path) -> str:
    st = e.get("state") or "draft"
    if st in ("rendering", "approved", "done", "error"):
        return st
    if not e.get("lines") or timeline(e, d)["stale"]:
        return "draft"
    return "review"


def get(pid: str, ep: str) -> dict:
    d = _dir(pid, ep)
    e = _read(pid, ep)
    tl = timeline(e, d)
    rms = []
    try:
        rms = json.loads((d / "rms.json").read_text())
    except Exception:
        pass
    for s in tl["seg"]:
        s["hsk"] = hsk(s["h"])
    base = f"/podcast/{pid}/{ep}/"
    sc = e.get("scene") or {}
    W, H = (1080, 1920) if e.get("aspect") == "9:16" else (1920, 1080)
    v_ok = (d / "voice.wav").is_file() and not tl["stale"]
    return {**e, "state": state(e, d), "seg": tl["seg"], "dur": tl["dur"], "stale": tl["stale"], "rms": rms, "W": W, "H": H,
            "url": {"film": base + "film.html#live", "voice": base + f"voice.wav?v={e.get('voice_v', 0)}" if v_ok else "",
                    "scene": base + f"scene.jpg?v={sc.get('v', 0)}" if (d / "scene.jpg").is_file() else "",
                    "music": f"/podcast/_music/{(e.get('music') or {}).get('file')}" if (e.get("music") or {}).get("file") else ""},
            "musics": sorted(f.name for f in MUSIC.glob("*") if f.suffix.lower() in (".wav", ".mp3", ".m4a")) if MUSIC.is_dir() else [],
            "page": (PRJ.load(pid).get("name") or pid), "running": _running(pid, ep), "desk": str(DESK),
            "bg": {"clips": [c for c in (e.get("bg") or {}).get("clips") or []], "cut": (e.get("bg") or {}).get("cut") or CUT},
            "bgv": f"bg.mp4?v={(e.get('bg') or {}).get('sig', '')}" if (d / "bg.mp4").is_file() and (e.get("bg") or {}).get("clips") else "",
            "datecard": datecard(e), "has_scene": (d / "scene.jpg").is_file() or bool((e.get("bg") or {}).get("clips"))}


# ------------------------------------------------------------------ sửa
def save(pid: str, ep: str, body: dict) -> dict:
    """Lưu thay đổi của trang: lines (cả danh sách), title, caption, gap/lead/tail, voice, music, layout, brand. Ghi nhật ký những gì đổi."""
    def fn(e):
        what = []
        if "lines" in body:
            old = {x["id"]: x for x in e.get("lines") or []}
            new = []
            for x in body["lines"]:
                han = str(x.get("han") or "").strip()
                if not han:
                    continue
                o = old.get(x.get("id")) or {}
                pin = str(x.get("pin") or "").strip()
                if han != o.get("han") and (not pin or pin == o.get("pin")):
                    pin = auto_pin(han)   # đổi chữ mà không tự sửa pinyin → pinyin mới theo chữ
                ln = {"id": x.get("id") or _nid(), "han": han, "pin": pin or auto_pin(han), "en": str(x.get("en") or "").strip()}
                if x.get("gap") not in (None, ""):
                    ln["gap"] = round(float(x["gap"]), 2)
                new.append(ln)
                if not o:
                    what.append(f"thêm câu «{han}»")
                elif o.get("han") != han:
                    what.append(f"sửa chữ «{o.get('han')}» → «{han}»")
                elif o.get("en") != ln["en"] or o.get("pin") != ln["pin"]:
                    what.append(f"sửa dịch/pinyin «{han}»")
            gone = [o["han"] for k, o in old.items() if k not in {x["id"] for x in new}]
            what += [f"xoá câu «{h}»" for h in gone]
            if [x["id"] for x in new] != [x["id"] for x in e.get("lines") or []] and not gone and len(new) == len(old):
                what.append("đổi thứ tự câu")
            e["lines"] = new
        for k in ("title", "caption", "brand"):
            if k in body and body[k] != e.get(k):
                e[k] = str(body[k]); what.append(f"sửa {k}")
        for k in ("gap", "lead", "tail"):
            if k in body and body[k] not in (None, "") and float(body[k]) != e.get(k):
                e[k] = round(float(body[k]), 2); what.append(f"{k} = {e[k]}s")
        if "voice" in body:
            v = {"speaker": str(body["voice"].get("speaker") or "serena"), "instruct": str(body["voice"].get("instruct") or "")}
            if v != e.get("voice"):
                e["voice"] = v; what.append("đổi giọng đọc (mọi câu đọc lại)")
        if "music" in body:
            m = {"file": str(body["music"].get("file") or ""), "vol": round(float(body["music"].get("vol") or 0), 3)}
            if m["file"] and not (MUSIC / m["file"]).is_file():
                raise ValueError("Không có file nhạc này")
            if m != e.get("music"):
                e["music"] = m; what.append(f"nhạc {m['file'] or 'tắt'} · {round(m['vol'] * 100)}%")
        if "bg" in body:
            b = body["bg"] or {}
            clips = [str(c) for c in b.get("clips") or [] if re.fullmatch(r"\d{6,25}", str(c)) and (STOCK / f"{c}.mp4").is_file()]
            nb = {**(e.get("bg") or {}), "clips": clips, "cut": round(min(8.0, max(1.5, float(b.get("cut") or CUT))), 2)}
            if (nb["clips"], nb["cut"]) != ((e.get("bg") or {}).get("clips"), (e.get("bg") or {}).get("cut")):
                e["bg"] = nb; what.append(f"nền video {len(clips)} clip · {nb['cut']}s/cảnh")
                if clips and not (e.get("layout") or {}).get("style") and "layout" not in body:
                    e["layout"] = {**(e.get("layout") or {}), "style": "radio"}
        if "layout" in body:
            if body["layout"] != e.get("layout"):
                e["layout"] = body["layout"]; what.append("đổi vị trí chữ")
        if e.get("state") in ("approved", "done", "error") and what:
            e["state"] = "review"; what.append("mở lại để duyệt")
        if what:
            _log(e, "edit", "; ".join(what)[:400])
        return what
    what = _edit(pid, ep, fn)
    if any(w.startswith("nền video") for w in what) and not _running(pid, ep):
        try:
            bg_build(pid, ep)
        except Exception as ex:   # ghép nền lỗi không chặn việc lưu chữ
            what.append("ghép nền lỗi: " + str(ex)[:120])
    return {**get(pid, ep), "changed": what}


def set_scene(pid: str, ep: str, body: dict, note: str = "") -> dict:
    def fn(e):
        sc = e.setdefault("scene", {})
        if "prompt" in body:
            sc["prompt"] = str(body["prompt"])
        if "seed" in body:
            sc["seed"] = int(body["seed"])
        if body.get("layout"):
            e["layout"] = body["layout"]
        if (_dir(pid, ep) / "scene.jpg").is_file():
            sc["v"] = int(sc.get("v", 0)) + (1 if note else 0)
        if note:
            _log(e, "scene", note)
            if e.get("state") in ("approved", "done", "error"):
                e["state"] = "review"
    _edit(pid, ep, fn)
    return get(pid, ep)


def upload_scene(pid: str, ep: str, data: bytes) -> dict:
    d = _dir(pid, ep)
    _keep_scene(d)
    tmp = d / "upload.bin"
    tmp.write_bytes(data)
    W, H = (1080, 1920) if _read(pid, ep).get("aspect") == "9:16" else (1920, 1080)
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-vf", f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}", "-frames:v", "1", "-q:v", "2", str(d / "scene.jpg")], capture_output=True, text=True)
    tmp.unlink(missing_ok=True)
    if r.returncode:
        raise ValueError("Không đọc được ảnh: " + r.stderr[-200:])
    return set_scene(pid, ep, {}, note="Tải ảnh cảnh lên")


def _keep_scene(d: Path) -> None:
    if (d / "scene.jpg").is_file():
        (d / "scenes").mkdir(exist_ok=True)
        shutil.copy2(d / "scene.jpg", d / "scenes" / f"{int(time.time())}.jpg")


def scenes(pid: str, ep: str) -> list[str]:
    d = _dir(pid, ep) / "scenes"
    return [f"/podcast/{pid}/{ep}/scenes/{f.name}" for f in sorted(d.glob("*.jpg"), reverse=True)] if d.is_dir() else []


def restore_scene(pid: str, ep: str, name: str) -> dict:
    d = _dir(pid, ep)
    f = d / "scenes" / Path(name).name
    if not f.is_file():
        raise ValueError("Không có ảnh này")
    _keep_scene(d)
    shutil.copy2(f, d / "scene.jpg")
    return set_scene(pid, ep, {}, note="Dùng lại cảnh cũ " + f.stem)


# ------------------------------------------------------------------ góp ý
def note_add(pid: str, ep: str, t, target: str, text: str) -> dict:
    if not text.strip():
        raise ValueError("Góp ý trống")

    def fn(e):
        e.setdefault("notes", []).append({"id": _nid(), "t": None if t in (None, "") else round(float(t), 2), "target": target or "all", "text": text.strip(),
                                         "st": "open", "reply": "", "at": int(time.time())})
        if e.get("state") in ("approved", "done", "error"):
            e["state"] = "review"
        _log(e, "note", f"Góp ý mới ({target or 'cả tập'}): {text.strip()[:120]}")
    _edit(pid, ep, fn)
    return get(pid, ep)


def note_set(pid: str, ep: str, nid: str, st: str, reply: str | None = None) -> dict:
    if st not in ("open", "fixed", "ok", "del"):
        raise ValueError("Trạng thái lạ")

    def fn(e):
        n = next((x for x in e.get("notes") or [] if x["id"] == nid), None)
        if not n:
            raise ValueError("Không thấy góp ý")
        if st == "del":
            e["notes"].remove(n); return
        n["st"] = st
        if reply is not None:
            n["reply"] = reply
        if st == "fixed":
            n["fixed_at"] = int(time.time())
        _log(e, "note", {"ok": "Xác nhận đã ổn", "open": "Mở lại góp ý", "fixed": "Đã sửa góp ý"}[st] + f": {n['text'][:80]}")
    _edit(pid, ep, fn)
    return get(pid, ep)


# ------------------------------------------------------------------ việc nền (thợ chạy)
def _running(pid: str, ep: str) -> dict | None:
    try:
        import jobs
        for j in jobs.all_jobs():
            if j.get("key", "").startswith(f"pod_{pid}_{ep}"):
                return {"kind": j["kind"], "status": j["status"], "line": (j.get("args") or {}).get("line", "")}
    except Exception:
        pass
    return None


def enqueue(pid: str, ep: str, kind: str, **kw) -> dict:
    import jobs
    _read(pid, ep)
    if _running(pid, ep):
        raise ValueError("Tập này đang có việc chạy, chờ xong đã")
    names = {"podvoice": "Đọc giọng", "podscene": "Vẽ cảnh", "podrender": "Xuất MP4", "podfix": "Claude sửa theo góp ý"}
    if kind not in names:
        raise ValueError("Việc lạ")
    if kind == "podrender":
        def fn(e):
            e["state"] = "rendering"; _log(e, "approve", "Duyệt & xuất MP4")
        _edit(pid, ep, fn)
    _job(pid, ep, kind=kind, msg="Chờ lượt…", prog=0, error=None)
    jobs.enqueue(kind, f"pod_{pid}_{ep}", pid=pid, ep=ep, line=f"{names[kind]}: {_read(pid, ep).get('title')}", **kw)
    jobs.ensure_worker()
    return get(pid, ep)


def _job(pid: str, ep: str, **kw) -> None:
    def fn(e):
        e["job"] = {**(e.get("job") or {}), **kw, "t": int(time.time())}
    _edit(pid, ep, fn)


def voice(pid: str, ep: str) -> None:
    """Đọc các câu đổi, rồi ghép voice.wav + rms.json theo dòng thời gian."""
    d = _dir(pid, ep)
    e = _read(pid, ep)
    todo = [{"id": ln["id"], "han": ln["han"], "sig": _sig(e, ln)} for ln in e.get("lines") or [] if ln["id"] in timeline(e, d)["stale"]]
    (d / "todo.json").write_text(json.dumps({**(e.get("voice") or {}), "lines": todo}, ensure_ascii=False))
    _job(pid, ep, kind="podvoice", msg=f"Đọc {len(todo)} câu…", prog=0)
    if todo:
        p = subprocess.Popen([str(TTS), str(ROOT / "tools" / "podcast_voice.py"), str(d)], cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        tail = []
        for line in p.stdout:
            tail = (tail + [line])[-20:]
            if m := re.match(r"PROGRESS (\d+)/(\d+) (.*)", line):
                _job(pid, ep, msg=f"{m[3]} {m[1]}/{m[2]}", prog=round(int(m[1]) / int(m[2]), 3))
        if p.wait():
            raise RuntimeError("Đọc giọng lỗi: " + "".join(tail)[-400:])
    build_voice(pid, ep)
    e = _read(pid, ep)
    bad = [s for s in timeline(e, d)["seg"] if s["zh"] is not None and s["zh"] < 0.9]

    def fn(x):
        x["voice_v"] = int(time.time())
        _log(x, "voice", f"Đọc giọng {len(todo)} câu" + (f" · Whisper nghe lệch {len(bad)} câu" if bad else " · Whisper khớp"))
    _edit(pid, ep, fn)
    _job(pid, ep, kind="", msg="", prog=1)


def build_voice(pid: str, ep: str) -> None:
    import numpy as np
    d = _dir(pid, ep)
    e = _read(pid, ep)
    tl = timeline(e, d)
    sr = None
    parts = []
    for s in tl["seg"]:
        with wave.open(str(d / "lines" / f"{s['id']}.wav")) as w:
            sr = sr or w.getframerate()
            parts.append((s["s"], np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768))
    sr = sr or 24000
    a = np.zeros(int((tl["dur"] + 0.5) * sr), dtype=np.float32)
    for s0, x in parts:
        i = int(s0 * sr)
        a[i:i + len(x)] += x[: max(0, len(a) - i)]
    with wave.open(str(d / "voice.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())
    hop = sr // FPS
    rms = [float(np.sqrt((a[i * hop:(i + 1) * hop] ** 2).mean())) for i in range(len(a) // hop)]
    m = max(rms) or 1
    (d / "rms.json").write_text(json.dumps([round(min(1, r / m * 1.3), 3) for r in rms]))


def scene(pid: str, ep: str) -> None:
    d = _dir(pid, ep)
    e = _read(pid, ep)
    sc = e.get("scene") or {}
    if not sc.get("prompt"):
        raise RuntimeError("Chưa có mô tả cảnh")
    W, H = (1088, 1920) if e.get("aspect") == "9:16" else (1920, 1088)
    _job(pid, ep, kind="podscene", msg="Vẽ cảnh bằng Z-Image (local)…", prog=0.1)
    tmp = d / "scene_new.png"
    r = subprocess.run([str(MFLUX), "--model", "mflux-community/z-image-turbo-mflux-q4", "--prompt", sc["prompt"] + ", no people, no text, no watermark",
                        "--width", str(W), "--height", str(H), "--steps", "9", "--seed", str(sc.get("seed", 7)), "--output", str(tmp)], capture_output=True, text=True, timeout=1800)
    if r.returncode or not tmp.is_file():
        raise RuntimeError("Vẽ cảnh lỗi: " + (r.stderr or r.stdout)[-300:])
    _keep_scene(d)
    w, h = (1080, 1920) if e.get("aspect") == "9:16" else (1920, 1080)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-vf", f"crop={w}:{h}", "-q:v", "2", str(d / "scene.jpg")], check=True)
    tmp.unlink(missing_ok=True)
    set_scene(pid, ep, {}, note=f"Vẽ cảnh mới (seed {sc.get('seed', 7)})")
    _job(pid, ep, kind="", msg="", prog=1)


def _film(pid: str, ep: str) -> Path:
    """Chép khuôn + lib-zh.js + data.js vào thư mục tập (dùng cho cả xem trực tiếp lẫn render)."""
    d = _dir(pid, ep)
    g = get(pid, ep)
    src = ROOT / "projects" / pid / "lib-zh.js"
    shutil.copy2(src if src.is_file() else ROOT / "resources/ve/lib-zh.js", d / "lib-zh.js")
    (d / "film.html").write_text((ROOT / "tools" / "podcast_film.html").read_text().replace("__W__", str(g["W"])).replace("__H__", str(g["H"])))
    if g["bg"]["clips"]:
        bg_build(pid, ep)
        g = get(pid, ep)
    ep0 = {"seg": [{k: s[k] for k in ("s", "d", "h", "p", "e")} for s in g["seg"]], "rms": g["rms"], "dur": g["dur"], "layout": g.get("layout") or {},
           "brand": g.get("brand") or "", "scene": f"scene.jpg?v={(g.get('scene') or {}).get('v', 0)}" if (d / "scene.jpg").is_file() else "",
           "bgv": g.get("bgv") or "", "date": g.get("datecard")}
    (d / "data.js").write_text("window.EP0=" + json.dumps(ep0, ensure_ascii=False) + ";")
    return d


def render(pid: str, ep: str) -> None:
    d = _film(pid, ep)
    g = get(pid, ep)
    if g["stale"] or not (d / "voice.wav").is_file():
        raise RuntimeError("Còn câu chưa đọc giọng")
    use_bg = bool(g["bg"]["clips"]) and (d / "bg.mp4").is_file()
    if not use_bg and not (d / "scene.jpg").is_file():
        raise RuntimeError("Chưa có cảnh (ảnh hoặc nền video)")
    fr = d / "frames"
    shutil.rmtree(fr, ignore_errors=True)
    _job(pid, ep, kind="podrender", msg="Vẽ khung hình…", prog=0.05)
    n = int(g["dur"] * FPS)
    env = {**__import__("os").environ, **({"RR_HASH": "alpha", "RR_PNG": "1"} if use_bg else {})}   # nền video: vẽ chữ lên khung trong suốt rồi ffmpeg chồng lên bg.mp4
    p = subprocess.Popen(["node", str(ROOT / "tools" / "shots.cjs"), str(d / "film.html"), str(fr), "all", str(g["dur"])], cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    t0 = time.time()
    while p.poll() is None:
        time.sleep(3)
        k = len(list(fr.glob("*.png" if use_bg else "*.jpg"))) if fr.is_dir() else 0
        _job(pid, ep, msg=f"Vẽ khung {k}/{n}", prog=round(0.05 + 0.75 * k / max(n, 1), 3))
    if p.returncode:
        raise RuntimeError("Vẽ khung lỗi: " + p.stdout.read()[-400:])
    _job(pid, ep, msg="Ghép tiếng + mã hoá MP4…", prog=0.85)
    vn = len(g.get("versions") or []) + 1
    out = d / "out" / f"v{vn}.mp4"
    out.parent.mkdir(exist_ok=True)
    mu = g.get("music") or {}
    dur = g["dur"]
    if use_bg:   # 0 = nền video, 1 = chữ trong suốt, 2 = giọng, 3 = nhạc
        cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(d / "bg.mp4"), "-framerate", str(FPS), "-i", str(fr / "f%05d.png"), "-i", str(d / "voice.wav")]
        vf = f"[0:v]fade=t=out:st={max(0, dur - 1.2)}:d=1.2[b];[b][1:v]overlay=format=auto,format=yuv420p[v]"
        vo, mi = 2, 3
    else:
        cmd = ["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", str(fr / "f%05d.jpg"), "-i", str(d / "voice.wav")]
        vf, vo, mi = "", 1, 2
    if mu.get("file") and (MUSIC / mu["file"]).is_file() and float(mu.get("vol") or 0) > 0:
        cmd += ["-stream_loop", "-1", "-i", str(MUSIC / mu["file"]), "-filter_complex", (vf + ";" if vf else "") +
                f"[{mi}:a]volume={mu['vol']},afade=t=in:d=2,afade=t=out:st={max(0, dur - 3)}:d=3,atrim=0:{dur}[m];[{vo}:a]aresample=48000,apad,atrim=0:{dur}[vo];[vo][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[a]"]
    else:
        cmd += ["-filter_complex", (vf + ";" if vf else "") + f"[{vo}:a]aresample=48000,apad,atrim=0:{dur},loudnorm=I=-16:TP=-1.5:LRA=11[a]"]
    cmd += ["-map", "[v]" if use_bg else "0:v", "-map", "[a]", "-t", str(dur), "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)]
    # 07/12/2026: 1 lần ffmpeg treo 5 tiếng ở 0% CPU (tập 1207, file ra dở) và chặn cả hàng chờ podrender (chỉ chạy 1 việc 1 lúc).
    # Tập ~30 s mã hoá chưa tới 1 phút → quá hạn thì giết và chạy lại 1 lần, vẫn treo thì báo lỗi để hàng chờ đi tiếp.
    for lan in (1, 2):
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=max(300, dur * 12))
            break
        except subprocess.TimeoutExpired:
            out.unlink(missing_ok=True)
            if lan == 2:
                raise RuntimeError("ffmpeg treo quá hạn 2 lần, bấm Thử lại")
            _job(pid, ep, msg="ffmpeg treo, chạy lại…", prog=0.85)
    if r.returncode:
        raise RuntimeError("ffmpeg lỗi: " + r.stderr[-400:])
    shutil.rmtree(fr, ignore_errors=True)
    DESK.mkdir(parents=True, exist_ok=True)
    nice = re.sub(r'[\\/:*?"<>|]', "", g.get("title") or ep)[:80]
    desk = DESK / f"{nice} · v{vn}.mp4"
    shutil.copy2(out, desk)
    # ảnh bìa cho Kênh đăng: khung ở giây thứ 3
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(min(3, dur / 2)), "-i", str(out), "-frames:v", "1", "-vf", "scale=640:-1", str(d / "out" / f"v{vn}.jpg")], capture_output=True)

    def fn(e):
        e.setdefault("versions", []).append({"n": vn, "at": int(time.time()), "file": f"out/v{vn}.mp4", "dur": dur, "desk": str(desk),
                                             "lines": len(e.get("lines") or []), "took": round(time.time() - t0)})
        e["state"] = "done"
        _log(e, "render", f"Xuất v{vn} ({round(dur)}s) · đã chép ra {PRJ.XUAT / 'Podcast Studio'}")
    _edit(pid, ep, fn)
    _job(pid, ep, kind="", msg="", prog=1)


# ------------------------------------------------------------------ nền video (kho clip Pinterest + ghép cảnh)
def _probe(f: Path) -> dict:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", str(f)], capture_output=True, text=True)
    j = json.loads(r.stdout or "{}")
    st = (j.get("streams") or [{}])[0]
    return {"w": st.get("width") or 0, "h": st.get("height") or 0, "dur": round(float((j.get("format") or {}).get("duration") or 0), 2)}


def stock_list() -> list[dict]:
    out = []
    for j in STOCK.glob("*.json") if STOCK.is_dir() else []:
        try:
            m = json.loads(j.read_text())
        except Exception:
            continue
        if (STOCK / f"{m['id']}.mp4").is_file():
            out.append({**m, "thumb": f"/podcast/_stock/{m['id']}.jpg", "src": f"/podcast/_stock/{m['id']}.mp4"})
    return sorted(out, key=lambda m: -(m.get("added") or 0))


def _clip_thumb(e: dict) -> str:
    c = ((e.get("bg") or {}).get("clips") or [None])[0]
    return f"/podcast/_stock/{c}.jpg" if c and (STOCK / f"{c}.jpg").is_file() else ""


def stock_add(text: str) -> dict:
    """Dán link Pinterest (mỗi dòng / dấu cách 1 link, pin.it cũng được) → tải bản gốc vào kho nền dùng chung."""
    import requests
    import pinstock
    STOCK.mkdir(parents=True, exist_ok=True)
    added, errs = [], []
    for x in [t for t in re.split(r"[\s,]+", text or "") if t]:
        try:
            if "pin.it/" in x:   # link rút gọn của app Pinterest
                x = requests.get(x if x.startswith("http") else "https://" + x, headers={"User-Agent": pinstock.UA}, timeout=20, allow_redirects=True).url
            pin = pinstock.pin_id(x)
            if not pin:
                raise RuntimeError("không đọc được mã pin")
            if (STOCK / f"{pin}.mp4").is_file():
                added.append(pin); continue
            it = pinstock.info(pin)
            if it.get("noVideo"):
                raise RuntimeError("pin này là ảnh, không có video")
            src = pinstock.preview(pin)
            shutil.copy2(src, STOCK / f"{pin}.mp4")
            m = _probe(STOCK / f"{pin}.mp4")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(min(1.0, m["dur"] / 3)), "-i", str(STOCK / f"{pin}.mp4"), "-frames:v", "1", "-vf", "scale=360:-1", str(STOCK / f"{pin}.jpg")], capture_output=True)
            (STOCK / f"{pin}.json").write_text(json.dumps({"id": pin, "title": it.get("title") or "", "by": it.get("by") or "", "url": f"https://www.pinterest.com/pin/{pin}/",
                                                         **m, "added": int(time.time())}, ensure_ascii=False))
            added.append(pin)
        except Exception as ex:
            errs.append(f"{x[:60]}: {str(ex)[:120]}")
    return {"stock": stock_list(), "added": added, "errors": errs}


def stock_del(pin: str) -> dict:
    pin = re.sub(r"\D", "", str(pin))
    for ext in (".mp4", ".jpg", ".json"):
        (STOCK / f"{pin}{ext}").unlink(missing_ok=True)
    return {"stock": stock_list()}


def _plan(clips: list[str], dur: float, cut: float) -> list[tuple[str, float, float]]:
    """Chia dur thành các cảnh ~cut giây, xoay vòng clip; clip dùng lại thì lấy đoạn sau của nó (đỡ lặp hình)."""
    n = max(1, round(dur / cut))
    lens = [dur / n] * n
    use, out = {}, []
    meta = {c: _probe(STOCK / f"{c}.mp4") for c in set(clips)}
    for i, ln in enumerate(lens):
        c = clips[i % len(clips)]
        k = use.get(c, 0); use[c] = k + 1
        cd = meta[c]["dur"] or ln
        room = max(0.0, cd - ln - 0.3)
        st = 0.3 + (k * (ln + 0.5)) % room if room > 0.3 else 0.0
        out.append((c, round(st, 2), round(ln, 3)))
    return out


def bg_build(pid: str, ep: str) -> None:
    """Ghép các clip trong kho thành bg.mp4 đúng khổ + đúng độ dài tập (chỉ ghép lại khi clip / nhịp / độ dài đổi)."""
    d = _dir(pid, ep)
    e = _read(pid, ep)
    b = e.get("bg") or {}
    clips = [c for c in b.get("clips") or [] if (STOCK / f"{c}.mp4").is_file()]
    if not clips:
        return
    dur = timeline(e, d)["dur"]
    W, H = (1080, 1920) if e.get("aspect") == "9:16" else (1920, 1080)
    cut = float(b.get("cut") or CUT)
    sig = hashlib.sha1(json.dumps([clips, cut, round(dur, 2), W, H, 2]).encode()).hexdigest()[:10]
    if b.get("sig") == sig and (d / "bg.mp4").is_file():
        return
    tmp = d / "bgparts"
    shutil.rmtree(tmp, ignore_errors=True); tmp.mkdir()
    vf = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps={FPS},eq=saturation=0.9"
    parts = []
    for i, (c, st, ln) in enumerate(_plan(clips, dur, cut)):
        out = tmp / f"{i:03d}.mp4"
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-stream_loop", "-1", "-ss", str(st), "-i", str(STOCK / f"{c}.mp4"), "-an", "-vf", vf,
                            "-frames:v", str(max(1, round(ln * FPS))), "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", str(out)], capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(f"Cắt clip {c} lỗi: " + r.stderr[-200:])
        parts.append(out)
    (tmp / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in parts))
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(tmp / "list.txt"), "-c", "copy", "-movflags", "+faststart", str(d / "bg.mp4")], capture_output=True, text=True)
    shutil.rmtree(tmp, ignore_errors=True)
    if r.returncode:
        raise RuntimeError("Ghép nền lỗi: " + r.stderr[-200:])

    def fn(x):
        x.setdefault("bg", {})["sig"] = sig
    _edit(pid, ep, fn)


# ------------------------------------------------------------------ Claude sửa theo góp ý
FIX_PROMPT = """Bạn là biên tập viên podcast học tiếng Trung chậm, chữa lành, cho người nói tiếng Anh (trình độ HSK 1–3).
Tập: "%s". Đây là danh sách câu hiện tại (JSON, mỗi câu có id, han = chữ Hán, pin = pinyin có dấu tách âm tiết, en = tiếng Anh, gap = giây nghỉ sau câu nếu khác mặc định):
%s

Mô tả cảnh hiện tại: %s
Góp ý của chủ kênh cần xử lý (t = giây trong video, target = câu id / scene / music / voice / all):
%s

Luật viết: câu ngắn ≤ 12 chữ, từ HSK 1–3, giọng nói chuyện với "你", tự nhiên như người bản xứ nói (không dịch từng chữ từ tiếng Anh), tiếng Anh tự nhiên ngắn gọn.
Pinyin phải đúng biến điệu 一/不 và thanh nhẹ (东西 dōng xi, 时候 shí hou). Câu chào đầu tập giữ lại.
Chỉ sửa đúng chỗ góp ý yêu cầu (và chỗ sai rõ ràng liên quan). Không đổi id của câu giữ lại; câu mới để id rỗng.

Trả về DUY NHẤT một khối JSON:
{"lines": [ ...TOÀN BỘ danh sách câu sau khi sửa, cùng định dạng... ], "scene_prompt": "<mô tả cảnh mới bằng tiếng Anh, hoặc rỗng nếu không đổi>",
 "music_vol": <số 0–0.3 hoặc null>, "replies": {"<id góp ý>": "<1 câu tiếng Việt: đã sửa gì>"}}
"""


def fix(pid: str, ep: str) -> None:
    import llm
    e = _read(pid, ep)
    open_ = [n for n in e.get("notes") or [] if n.get("st") == "open"]
    if not open_:
        raise RuntimeError("Không có góp ý mở")
    _job(pid, ep, kind="podfix", msg=f"Claude đọc {len(open_)} góp ý…", prog=0.2)
    prompt = FIX_PROMPT % (e.get("title"), json.dumps(e.get("lines") or [], ensure_ascii=False, indent=0), (e.get("scene") or {}).get("prompt") or "(ảnh tải lên)",
                           json.dumps([{k: n.get(k) for k in ("id", "t", "target", "text")} for n in open_], ensure_ascii=False, indent=0))
    r = llm.ask(PRJ.llm_cli(pid), prompt, _dir(pid, ep), [], timeout=900)
    m = re.search(r"\{.*\}", r.stdout or "", re.S)
    if not m:
        raise RuntimeError("Claude không trả JSON: " + (r.stdout or r.stderr or "")[-300:])
    out = json.loads(m.group(0))
    if out.get("lines"):
        save(pid, ep, {"lines": out["lines"]})
    if out.get("scene_prompt"):
        set_scene(pid, ep, {"prompt": out["scene_prompt"]})
    if out.get("music_vol") is not None:
        save(pid, ep, {"music": {**(_read(pid, ep).get("music") or {}), "vol": float(out["music_vol"])}})
    for n in open_:
        note_set(pid, ep, n["id"], "fixed", (out.get("replies") or {}).get(n["id"]) or "Đã sửa")

    def fn(x):
        _log(x, "fix", f"Claude sửa {len(open_)} góp ý — anh xem lại rồi bấm Ổn")
    _edit(pid, ep, fn)
    _job(pid, ep, kind="", msg="", prog=1)
    if timeline(_read(pid, ep), _dir(pid, ep))["stale"]:
        voice(pid, ep)   # câu đổi chữ → đọc lại luôn để anh nghe được ngay
    if out.get("scene_prompt"):
        scene(pid, ep)


def run(kind: str, pid: str, ep: str) -> None:
    try:
        {"podvoice": voice, "podscene": scene, "podrender": render, "podfix": fix}[kind](pid, ep)
        if kind in ("podvoice", "podscene", "podfix"):
            _film(pid, ep)
    except Exception as ex:
        err = str(ex)

        def fn(e):
            if kind == "podrender":
                e["state"] = "error"
            _log(e, "error", f"{kind}: {err[:300]}")
        _edit(pid, ep, fn)
        _job(pid, ep, kind="", msg="Lỗi: " + err[:200], prog=0, error=err[:400])
        raise


def posted(pid: str, ep: str, body: dict) -> dict:
    def fn(e):
        e["posted"] = {**(e.get("posted") or {}), **{k: body[k] for k in ("url", "views", "reach", "avg_watch", "shares", "comments", "note") if k in body}, "at": int(time.time())}
        _log(e, "posted", "Cập nhật số sau đăng" + (f": {body.get('url')}" if body.get("url") else ""))
    _edit(pid, ep, fn)
    return get(pid, ep)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] in ("podvoice", "podscene", "podrender", "podfix"):
        run(a[0], a[1], a[2])
    elif a and a[0] == "film":
        print(_film(a[1], a[2]))
    else:
        print(__doc__)

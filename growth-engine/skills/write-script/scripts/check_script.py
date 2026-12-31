#!/usr/bin/env python3
"""Check a talking-head script: python3 check_script.py FILE [FILE ...] [--cta Discord] [--wpm 165] [--short]
✗ = fix, ? = your call. Exit code 1 when any ✗ remains. Layout: references/script-format.md"""
import argparse, re, sys, unicodedata
from pathlib import Path

FILL = re.compile(r"\[(?:ĐIỀN|FILL)[^\]]*\]")
OPEN = re.compile(r"mở bài|opening", re.I)
BRIDGE = re.compile(r"câu nối|bridge", re.I)
TAKE = re.compile(r"câu chốt|takeaway", re.I)
END = re.compile(r"chốt \+|kết|close|lời mời|invite", re.I)
NOTES = re.compile(r"ghi chú|chuẩn bị|production|before filming|sources?$|nguồn", re.I)
STORY = re.compile(r"ví dụ|chuyện|tình huống|chạy một lượt|story|example", re.I)
WEAK = re.compile(r"^(vì sao|tại sao|đừng|dừng|sai lầm|why|stop|never|mistakes?)\b", re.I)

def clean(s): return re.sub(r"[*_`⏸]", "", FILL.sub("", s))
def words(s): return len(re.findall(r"[^\W_]+(?:[.,’'-][^\W_]+)*", clean(s)))
def mmss(s): return f"{int(s) // 60}:{int(s) % 60:02d}"

def parse(t):
    head, secs, sec, beat = {}, [], None, None
    for raw in t.splitlines():
        l = raw.strip()
        if m := re.match(r"\*\*(.+?):\*\*\s*(.*)", l):
            if not secs: head[m[1].lower()] = m[2]
        if l.startswith("## "):
            sec = {"t": l[3:], "beats": []}; secs.append(sec); beat = None
        elif l.startswith("### ") and sec:
            beat = {"t": l[4:], "lines": [], "title": ""}; sec["beats"].append(beat)
        elif l.startswith(">") and sec:
            if not beat: beat = {"t": "", "lines": [], "title": ""}; sec["beats"].append(beat)
            if l[1:].strip(): beat["lines"].append(l[1:].strip())
        elif beat and (m := re.match(r"\[(?:Tiêu đề khớp|Title):\s*(.+?)(?:\s*·\s*(?:Bìa|Thumbnail):.*)?\]$", l, re.I)):
            beat["title"] = m[1].strip()
    return head, [s for s in secs if not NOTES.search(s["t"])]

def check(path, cta, wpm, short=False):
    t = unicodedata.normalize("NFC", Path(path).read_text(encoding="utf-8")); head, S = parse(t); R = []
    add = lambda ok, a, b="", soft=False: R.append(("✓" if ok else "?" if soft else "✗", a, "" if ok else b))
    get = lambda *k: next((v for h, v in head.items() if any(h.startswith(x) for x in k)), "")
    sec = lambda b: sum(words(l) for l in b["lines"]) / wpm * 60
    take = get("câu chốt", "takeaway"); n = words(take)
    add(0 < n <= 15, f"Takeaway: {n} words", "Write one sentence of 15 words or fewer")
    add(bool(get("khuôn", "format")), "Format named", "Add the format and why you chose it")
    op = next((s for s in S if OPEN.search(s["t"])), None)
    alts = [b for b in op["beats"] if not BRIDGE.search(b["t"])] if op else []
    br = [b for b in op["beats"] if BRIDGE.search(b["t"])] if op else []
    spoken = [b for b in alts if b["lines"]]
    add(len(spoken) >= 3, f"Openings: {len(spoken)}", "Write 3 openings that end at the same bridge")
    add(bool(br and br[0]["lines"]), "Bridge", "Add one bridge shared by all openings")
    o = max([sec(b) for b in spoken] or [0]) + sum(map(sec, br))
    cap = 12 if short else 60
    add(0 < o <= cap, f"Opening lasts {o:.0f}s", f"Keep opening plus bridge within {cap} seconds")
    if short:
        far = [b["t"] for b in spoken if words(b["lines"][0]) > 18]
        add(not far, "First sentence stands alone", "18 words or fewer: " + ", ".join(far))
    for b in spoken:
        if not b["title"]: add(False, f"Title for “{b['t']}”", "Add [Tiêu đề khớp: … · Bìa: …]"); continue
        k = len(b["title"])
        add(k <= 65, f"Title {k} characters: {b['title']}", "Keep titles to 65 characters")
        if k < 36: add(False, f"Title is short ({k}): {b['title']}", "36 to 65 is the usual range", True)
        if WEAK.search(b["title"]): add(False, f"Title opener: {b['title']}", "why / stop / mistake titles did worse (0.72x)")
    add(any(re.search(r"\d", " ".join(b["lines"])) for b in spoken), "Real number in an opening", "Add one if you have a true number", True)
    body = [s for s in S if s is not op and any(b["lines"] for b in s["beats"])]; end = next((s for s in reversed(body) if END.search(s["t"]) and s is not body[0]), body[-1] if body else None)
    tk = next((s for s in body if TAKE.search(s["t"])), None)
    add(bool(tk), "Takeaway block", "Add a block named Câu chốt / Takeaway")
    clock, at, inv = o, None, []
    for s in body:
        if s is tk: at = clock
        for b in s["beats"]:
            if cta and cta.lower() in " ".join(b["lines"]).lower(): inv.append(clock)
            clock += sec(b)
    if tk: add(at <= (30 if short else 180), f"Takeaway at {mmss(at)}", "Move it before " + ("0:30" if short else "3:00"))
    add(any(STORY.search(s["t"] + " " + " ".join(b["t"] for b in s["beats"])) for s in body), "Story or example", "Add a beat named Chuyện, Ví dụ, Story or Example")
    last = " ".join(l for b in end["beats"] for l in b["lines"]) if end else ""
    add(bool(end and END.search(end["t"]) and last), "Spoken close", "End with a Chốt + lời mời / Close + invite block")
    if cta:
        add(cta.lower() in last.lower(), f"Close invites to {cta}", f"Say {cta} in the last block")
        if clock > 360: add(any(x < clock * .6 for x in inv), "Invitation mid-video", "Over 6 minutes: also invite around 3:00")
    else: add(False, "Call to action not checked", 'Run again with --cta "<destination>"', True)
    if short: add(clock <= 75, f"Runs {clock:.0f}s", "Cut to about 60 seconds; 75 at most")
    everything = [(s, b) for s in S for b in s["beats"]]
    long = [l for _, b in everything for l in b["lines"] if words(l) > 16]
    add(not long, f"Lines over 16 words: {len(long)}", " | ".join(clean(x).strip() for x in long[:3]))
    seen, crowd = set(), []
    for s, b in everything:
        k = {x.lower().strip() for x in re.findall(r"\*\*(.+?)\*\*", " ".join(b["lines"]))}
        if len(k - seen) > 4: crowd.append(b["t"])
        seen |= k
    add(not crowd, "At most 4 new key terms per beat", ", ".join(crowd))
    odd = [b["t"] for _, b in everything if re.search(r"\d[.,]\d+x|%|[()]", b["t"])]
    add(not odd, "Clean beat names", ", ".join(odd))
    empty = [b["t"] for _, b in everything if not b["lines"]]
    add(not empty, "Every beat has spoken lines", ", ".join(empty))
    f = FILL.findall(t)
    print(f"\n== {path}\nAbout {clock / 60:.1f} min at {wpm} words/min · {len(f)} facts to fill")
    for a, b, c in R: print(a, b, f"— {c}" if c else "")
    for x in f: print("  ", x)
    return any(r[0] == "✗" for r in R)

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("files", nargs="+"); p.add_argument("--cta", default=""); p.add_argument("--wpm", type=int, default=165); p.add_argument("--short", action="store_true")
    a = p.parse_args(); sys.exit(1 if any([check(f, a.cta, a.wpm, a.short) for f in a.files]) else 0)

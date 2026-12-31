#!/usr/bin/env python3
"""Check a caption: python3 check_caption.py FILE [FILE ...] --platform facebook|linkedin|youtube|short [--link URL] [--tags N]
✗ = fix, ? = your call. Exit code 1 when any ✗ remains."""
import argparse, re, sys, unicodedata
from pathlib import Path

STALE = r"không chỉ .{3,80}? mà còn|trong thời đại|trong kỷ nguyên|hãy cùng khám phá|đừng bỏ lỡ|nâng tầm|bứt phá|not only .{3,80}? but also|in today's (?:fast|digital)|game.?changer|unlock the|dive into"

def check(path, a):
    t = unicodedata.normalize("NFC", Path(path).read_text(encoding="utf-8")).strip(); R = []
    add = lambda ok, name, fix="", soft=False: R.append(("✓" if ok else "?" if soft else "✗", name, "" if ok else fix))
    lines = [l.strip() for l in t.splitlines() if l.strip()]
    tags = re.findall(r"(?<!\S)#[^\W\d_]\w*", t)
    prose = [l for l in lines if not l.startswith("#") and not re.match(r"\d+:\d\d", l)]
    first, body = (prose or [""])[0], "\n".join(prose)
    add(bool(t), "Not empty", "Write something")
    if a.platform == "short":
        add(len(body) <= 150, f"Length {len(body)}", "Keep to 150 characters before hashtags")
    else:
        lim = 160 if a.platform == "youtube" else 110
        add(len(first) <= lim, f"First line {len(first)} characters", f"Keep it to {lim} so it shows before the fold")
        if a.platform != "youtube": add("?" in body, "Asks a question", "End with one question about the reader")
    if a.platform in ("facebook", "linkedin", "short"):
        md = re.findall(r"\*\*|__|^\s*[-*] |^#{1,4} |\]\(http", t, re.M)
        add(not md, "No Markdown", "This platform shows the symbols; use • or 1.")
    if a.platform == "youtube":
        ch = [m[0] for m in re.finditer(r"^(?:\d+:)?\d?\d:\d\d(?=\s)", t, re.M)]
        sec = [sum(int(x) * 60 ** i for i, x in enumerate(reversed(c.split(":")))) for c in ch]
        if "[TIME]" in t: add(False, "Chapters wait for real times", "Fill [TIME] after the edit", True)
        elif ch:
            add(sec[0] == 0, "Chapters start at 0:00", "Make the first chapter 0:00")
            add(len(sec) >= 3 and all(y - x >= 10 for x, y in zip(sec, sec[1:])), f"Chapters: {len(sec)}", "YouTube needs 3 or more, in order, 10 seconds apart")
        else: add(False, "Chapters", "Add them if you have real times", True)
        add(len(t) <= 5000, f"Length {len(t)}", "YouTube allows 5,000 characters")
    if a.link: add(a.link in t, "Link present", f"Add {a.link}")
    want = a.tags
    if want is not None: add(len(tags) == want, f"Hashtags: {len(tags)}", f"The brand uses {want}")
    else: add(len(tags) <= 7, f"Hashtags: {len(tags)}", "Use 7 or fewer")
    add(len({x.lower() for x in tags}) == len(tags), "No repeated hashtag", "Remove duplicates")
    sents = [s for s in re.split(r"(?<=[.!?:])\s+|\n", re.sub(r"https?://\S+", "", body)) if s]
    long = [s for s in sents if len(s.split()) > 30]
    add(not long, f"Sentences over 30 words: {len(long)}", " | ".join(s[:70] + "…" for s in long[:2]))
    st = re.findall(STALE, body, re.I)
    add(not st, "No stock phrases", ", ".join(st))
    left = re.findall(r"\[[A-ZĐÀ-Ỹ][^\]\n]{0,40}\]|\bTODO\b", t)
    add(not left, "Nothing left to fill", ", ".join(left), True)
    print(f"\n== {path} ({a.platform})")
    for x, y, z in R: print(x, y, f"— {z}" if z else "")
    return any(r[0] == "✗" for r in R)

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("files", nargs="+"); p.add_argument("--platform", required=True, choices=["facebook", "linkedin", "youtube", "short"])
    p.add_argument("--link", default=""); p.add_argument("--tags", type=int)
    a = p.parse_args(); sys.exit(1 if any([check(f, a) for f in a.files]) else 0)

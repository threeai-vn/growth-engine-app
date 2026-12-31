#!/usr/bin/env python3
"""Check YouTube titles: python3 check_titles.py "title" ["title" ...]   ✗ = fix, ? = your call."""
import re, sys, unicodedata

WEAK = re.compile(r"^(vì sao|tại sao|đừng|dừng|ngừng|sai lầm|why|stop|never|don['’]t|mistakes?)\b", re.I)

def check(t):
    t = unicodedata.normalize("NFC", t.strip()); n = len(t); out = []
    if n > 65: out.append(f"✗ {n} characters, keep it to 65")
    elif n < 36: out.append(f"? {n} characters, 36 to 65 is the usual range")
    if WEAK.search(t): out.append("✗ opens with why / stop / never / mistake (0.72x on sample channels)")
    if t.isupper(): out.append("✗ all caps")
    if not re.search(r"\d", t): out.append("? no number (1.09x with, 0.92x without); add one only if it is real")
    return out

def main():
    titles = [t for t in sys.argv[1:] if t.strip()]
    if not titles: print(__doc__); return 2
    bad = 0
    for i, t in enumerate(titles, 1):
        r = check(t); bad += any(x[0] == "✗" for x in r)
        print(f"{i}. {t} [{len(unicodedata.normalize('NFC', t.strip()))}]"); print("\n".join("   " + x for x in r or ["✓"]))
    low = [unicodedata.normalize("NFC", t.strip()).lower() for t in titles]
    if len(set(low)) < len(low): print("✗ duplicate titles"); bad += 1
    return 1 if bad else 0

if __name__ == "__main__": sys.exit(main())

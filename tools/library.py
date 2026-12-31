"""KHO NỘI DUNG: đọc library/*.md (ngách, xu hướng, công thức kể chuyện, thị trường, nguồn, dây chuyền, luật, định dạng) cho tab Kho nội dung ở trang Dự án.

Quy ước file: "# Tên bộ" · đoạn mở đầu · mỗi "## Nhóm" có 1 bảng (dòng đầu là tên cột, cột đầu là tên mục).
Gán mục cho dự án: data/library_picks.json → {"<bộ>|<tên mục>": {"pid": "...", "t": giây}}
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "library"
PICKS = ROOT / "data" / "library_picks.json"


def parse(f: Path) -> dict:
    title, intro, groups, cur = f.stem, [], [], None
    for ln in f.read_text().splitlines():
        s = ln.strip()
        if s.startswith("# "):
            title = s[2:].strip()
        elif s.startswith("## "):
            cur = {"name": s[3:].strip(), "cols": [], "rows": []}
            groups.append(cur)
        elif s.startswith("|") and cur is not None:
            c = [x.strip() for x in s.strip("|").split("|")]
            if all(re.fullmatch(r":?-+:?", x) for x in c):
                continue
            if not cur["cols"]:
                cur["cols"] = c
            else:
                cur["rows"].append(c + [""] * (len(cur["cols"]) - len(c)))
        elif s and cur is None:
            intro.append(s)
    groups = [g for g in groups if g["rows"]]
    return {"id": re.sub(r"^\d+-", "", f.stem), "file": f"library/{f.name}", "title": title, "intro": intro, "groups": groups,
            "n": sum(len(g["rows"]) for g in groups), "mtime": int(f.stat().st_mtime)}


def listing() -> list[dict]:
    return [parse(f) for f in sorted(DIR.glob("*.md"))] if DIR.is_dir() else []


def picks() -> dict:
    try:
        return json.loads(PICKS.read_text())
    except Exception:
        return {}


def pick(key: str, pid: str) -> dict:
    d = picks()
    if pid:
        d[key] = {"pid": pid, "t": int(time.time())}
    else:
        d.pop(key, None)
    tmp = PICKS.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1))
    tmp.replace(PICKS)
    return d

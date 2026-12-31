"""GIAI ĐOẠN của dự án (26/11/2026): anh tải 1 file .md mô tả giai đoạn hiện tại (mục tiêu, phễu, tỉ lệ, chủ đề ưu tiên…)
ở thanh bên. File đang dùng được nạp vào lời nhắc khi máy LÊN PLAN và VIẾT KỊCH BẢN, đứng trên định hướng chung.

    projects/<pid>/giai-doan/<slug>.md   các file đã tải
    project.json → "giai_doan": "<slug>"   file đang dùng ("" = không dùng)
"""
from __future__ import annotations

import json
import re
import time
import unicodedata

import project as PRJ

USE_IN = {"plan", "plan_idea"}   # lời nhắc nào nhận giai đoạn
MAX = 12000


def _dir(pid: str):
    d = PRJ.load(pid)["dir"] / "giai-doan"
    d.mkdir(exist_ok=True)
    return d


def slug(name: str) -> str:
    s = unicodedata.normalize("NFD", name.rsplit(".", 1)[0].replace("đ", "d").replace("Đ", "D"))
    s = re.sub(r"[^a-z0-9]+", "-", "".join(c for c in s if not unicodedata.combining(c)).lower()).strip("-")
    return s[:60] or "giai-doan"


def _title(text: str, fallback: str) -> str:
    m = re.search(r"^#\s+(.+)$", text, re.M)
    return (m.group(1).strip() if m else fallback)[:80]


def active(pid: str) -> str:
    a = PRJ.load(pid).get("giai_doan") or ""
    return a if a and (_dir(pid) / f"{a}.md").exists() else ""


def items(pid: str) -> list[dict]:
    a = active(pid)
    out = []
    for f in sorted(_dir(pid).glob("*.md"), key=lambda f: -f.stat().st_mtime):
        t = f.read_text(errors="replace")
        out.append({"id": f.stem, "name": _title(t, f.stem), "chars": len(t), "t": int(f.stat().st_mtime), "on": f.stem == a})
    return out


def read(pid: str, sid: str) -> str:
    f = _dir(pid) / f"{slug(sid)}.md"
    return f.read_text(errors="replace") if f.exists() else ""


def _set(pid: str, sid: str) -> None:
    pf = PRJ.load(pid)["dir"] / "project.json"
    c = json.loads(pf.read_text())
    c["giai_doan"] = sid
    tmp = pf.with_suffix(".tmp"); tmp.write_text(json.dumps(c, ensure_ascii=False, indent=1)); tmp.replace(pf)


def save(pid: str, name: str, text: str, use: bool = True) -> str:
    text = (text or "").strip()
    if not text:
        raise ValueError("File trống")
    if len(text) > MAX * 4:
        raise ValueError("File dài quá (tối đa ~48.000 ký tự)")
    sid = slug(name or "giai-doan-" + time.strftime("%d-%m"))
    (_dir(pid) / f"{sid}.md").write_text(text + "\n")
    if use:
        _set(pid, sid)
    return sid


def use(pid: str, sid: str) -> None:
    sid = slug(sid) if sid else ""
    if sid and not (_dir(pid) / f"{sid}.md").exists():
        raise ValueError("Không có file giai đoạn này")
    _set(pid, sid)


def delete(pid: str, sid: str) -> None:
    f = _dir(pid) / f"{slug(sid)}.md"
    if f.exists():
        f.unlink()
    if PRJ.load(pid).get("giai_doan") == slug(sid):
        _set(pid, "")


def note(pid: str | None, name: str) -> str:
    """Đoạn chèn vào cuối lời nhắc plan / plan_idea."""
    if not pid or name not in USE_IN:
        return ""
    a = active(pid)
    if not a:
        return ""
    t = read(pid, a)[:MAX]
    return ("\n\nGIAI ĐOẠN HIỆN TẠI CỦA DỰ ÁN (anh tải lên, ưu tiên trên định hướng chung; chỗ nào hai bên lệch nhau thì theo giai đoạn này, "
            "trừ luật đúng bản chất và luật không bịa):\n<<<GIAI_DOAN\n" + t + "\nGIAI_DOAN>>>\n")

"""Góp ý chung của dự án: góp ý anh tick "Áp dụng cho mọi video sau" → projects/<pid>/skills/gop-y-chung.md.

Mọi lần dựng / sửa sau của dự án (prompt clone, clone_auto, remix, fix, qa) đều được chèn nguyên văn danh sách này.
CỐ Ý không đưa vào skills_build: thêm một luật học được không làm mọi video cũ bị coi là "Dựng theo luật cũ".
Mỗi luật là 1 dòng "- [dd/mm/yyyy] nội dung" để anh mở file sửa tay cũng được.
"""
from __future__ import annotations

import json
import re
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import project as PRJ  # noqa: E402

HEAD = "# Góp ý chung của dự án\n\nAnh đã tick \"Áp dụng cho mọi video sau\" cho các góp ý này. Mọi lần dựng / sửa đều phải làm theo.\n\n"
LINE = re.compile(r"^- \[(\d{1,2}/\d{1,2}/\d{4})\] (.+)$")
DEFAULT_CHIPS = ["Chữ lọt vùng bị che, dời vào giữa khung", "Lời quá dày, bớt chữ cho đọc chậm lại", "Chữ to hơn, dễ đọc trên điện thoại",
                 "Bỏ hiệu ứng rung / lắc chữ", "Cảnh đầu chưa đủ cuốn, làm mạnh hơn 3 giây đầu"]


def path(pid: str) -> Path:
    return PRJ.load(pid)["dir"] / "skills" / "gop-y-chung.md"


def rules(pid: str) -> list[dict]:
    f = path(pid)
    if not f.exists():
        return []
    out = []
    for ln in f.read_text().splitlines():
        m = LINE.match(ln.strip())
        if m:
            out.append({"i": len(out), "date": m.group(1), "text": m.group(2)})
    return out


def _write(pid: str, L: list[dict]) -> None:
    f = path(pid)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(HEAD + "".join(f"- [{x['date']}] {x['text']}\n" for x in L))


def add(pid: str, text: str) -> list[dict]:
    text = " ".join((text or "").split())[:500]
    text = re.sub(r"\[\d+:\d{2}\]\s*", "", text).strip()   # mốc giờ chỉ đúng cho 1 video, bỏ đi
    L = rules(pid)
    if text and text.lower() not in {x["text"].lower() for x in L}:
        L.append({"date": time.strftime("%d/%m/%Y"), "text": text})
        _write(pid, L)
    return rules(pid)


def delete(pid: str, i: int) -> list[dict]:
    L = rules(pid)
    if 0 <= i < len(L):
        L.pop(i)
        _write(pid, L)
    return rules(pid)


def note(pid: str | None) -> str:
    """Đoạn chèn vào prompt dựng / sửa."""
    L = rules(pid) if pid else []
    if not L:
        return ""
    return "\n\nGÓP Ý CHUNG ANH ĐÃ DẶN CHO MỌI VIDEO CỦA DỰ ÁN (bắt buộc làm theo, THẮNG cả file dạng video và concept; chỉ góp ý lần này được nói khác):\n" + "\n".join(f"- {x['text']}" for x in L) + "\n"


def chips(pid: str, n: int = 6) -> list[str]:
    """Câu góp ý anh hay gõ nhất trong dự án (gom từ feedback.json mọi video), thiếu thì bù câu mẫu."""
    import studio
    cnt, first = Counter(), {}
    for f in studio.CLONE.glob("*/feedback.json"):
        if studio.owner(f.parent.name) != pid:
            continue
        try:
            hist = json.loads(f.read_text())
        except Exception:
            continue
        for h in hist:
            if str(h.get("text", "")).startswith("Máy soát tự động"):
                continue
            for ln in re.split(r"[\n;]+", str(h.get("text", ""))):
                s = re.sub(r"^[-•\s]*(\[\d+:\d{2}\]\s*)?", "", ln).strip(" .")
                if 8 <= len(s) <= 90:
                    k = re.sub(r"\W+", " ", s.lower()).strip()
                    cnt[k] += 1
                    first.setdefault(k, s)
    top = [first[k] for k, c in cnt.most_common() if c >= 2][:n]
    return top + [x for x in DEFAULT_CHIPS if x not in top][: max(0, n - len(top))]

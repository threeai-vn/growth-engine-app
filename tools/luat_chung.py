"""Luật chung cho MỌI dự án (26/11/2026): resources/luat-chung/*.md, nạp vào lời nhắc của máy viết theo từng chặng.

Mỗi file chia mục bằng tiêu đề "## [lap-ke-hoach] …", "## [dung] …", "## [soat] …"; chặng nào chỉ nhận mục của chặng đó.
Gọi từ project.prompt (Video ngắn, Kế hoạch) và educate._tpl (Bài giảng 3 phút), nên dự án mới tự có, không phải chép luật vào từng dự án.
Cố ý KHÔNG nằm trong skills_build: thêm luật chung không làm mọi video cũ bị coi là "Dựng theo luật cũ" (giống learned.py).
"""
from __future__ import annotations

import re
from pathlib import Path

DIR = Path(__file__).resolve().parent.parent / "resources" / "luat-chung"

# tên lời nhắc → chặng
STAGE = {
    "plan": "lap-ke-hoach", "plan_idea": "lap-ke-hoach", "ideas": "lap-ke-hoach", "story": "lap-ke-hoach",
    "educate_script": "lap-ke-hoach", "educate_brief": "lap-ke-hoach",
    "clone": "dung", "clone_auto": "dung", "remix": "dung", "fix": "dung", "voice": "dung", "voice_film": "dung", "educate_beats": "dung",
    "qa": "soat", "educate_review": "soat",
}


def _sections(text: str) -> dict[str, str]:
    out, cur = {}, None
    for line in text.splitlines():
        m = re.match(r"##\s*\[([a-z-]+)\]", line)
        if m:
            cur = m.group(1); out[cur] = line + "\n"; continue
        if line.startswith("## "):
            cur = None
        elif cur:
            out[cur] += line + "\n"
    return out


def note(name: str) -> str:
    st = STAGE.get(name)
    if not st or not DIR.exists():
        return ""
    parts = []
    for f in sorted(DIR.glob("*.md")):
        sec = _sections(f.read_text()).get(st)
        if sec:
            title = f.read_text().splitlines()[0].lstrip("# ").strip()
            parts.append(f"### {title}\n{sec.strip()}")
    if not parts:
        return ""
    return "\n\nLUẬT CHUNG CỦA MỌI DỰ ÁN (bắt buộc, áp dụng cùng luật riêng của dự án). Luật riêng nói khác về VỎ (hình, màu, giọng, nhân vật, ngôn ngữ, câu mời cuối) thì theo luật riêng; còn KHUNG 1 VIDEO = 1 Ý, 7 nhịp, 4 thông tin và lời đọc khớp hình thì LUẬT CHUNG THẮNG:\n" + "\n\n".join(parts) + "\n"


if __name__ == "__main__":
    import sys
    print(note(sys.argv[1] if len(sys.argv) > 1 else "qa"))

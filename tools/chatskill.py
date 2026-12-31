"""Gõ / trong khung chat để dùng skill làm content (29/12/2026).

Menu chia nhóm ở tools/chatskill.json: [tên skill, tên hiện, câu gợi ý]. Skill nằm ở growth-engine/skills hoặc ~/.claude/skills; tên nào không còn trên máy thì tự ẩn,
skill Growth Engine mới chưa xếp nhóm thì tự vào nhóm "Mới".
Claude chỉ nhận lệnh / khi nó đứng ĐẦU tin, nên mọi thứ máy chủ chèn thêm (bối cảnh trang, phần làm cùng AI khác) phải đi qua ghep().
"""
import json
import re
from pathlib import Path

GE = Path(__file__).resolve().parent.parent / "growth-engine"
CU = Path.home() / ".claude/skills"
MENU = Path(__file__).with_name("chatskill.json")
LENH = re.compile(r"\s*/(?:growth-engine:)?([a-z][a-z0-9-]*)(?=\s|$)")


def _file(n: str) -> Path | None:
    return next((f for f in (GE / "skills" / n / "SKILL.md", CU / n / "SKILL.md") if f.exists()), None)


def ds() -> list:
    try:
        g = json.loads(MENU.read_text())
    except (OSError, ValueError):
        g = []
    L = [{"name": n, "vi": vi, "hint": hint, "nhom": x["nhom"], "ge": GE in _file(n).parents} for x in g for n, vi, hint in x["skill"] if _file(n)]
    co = {x["name"] for x in L}
    return L + [{"name": n, "vi": n.replace("-", " ").capitalize(), "hint": "", "nhom": "Mới", "ge": True} for n in sorted(p.parent.name for p in GE.glob("skills/*/SKILL.md")) if n not in co]


def growth() -> dict:
    """Trang /app/growth: danh sách skill + hồ sơ kênh (brand/brand.md) của từng dự án còn thiếu mục nào."""
    import project as PRJ
    L = []
    for i in PRJ.ids():
        f = PRJ.PROJECTS / i / "brand" / "brand.md"
        t = f.read_text() if f.exists() else ""
        L.append({"id": i, "name": PRJ.load(i).get("name") or i, "co": bool(t), "todo": [m[1] for m in re.finditer(r"^- \*\*(.+?):\*\*.*TODO", t, re.M)]})
    return {"list": ds(), "brand": sorted(L, key=lambda x: not x["co"])}


def tach(text: str) -> tuple:
    """(tên skill, phần còn lại), không phải lệnh skill thì ("", text)."""
    m = LENH.match(text or "")
    if m and _file(m[1]):
        return m[1], text[m.end():].strip()
    return "", text


def ghep(truoc: str, text: str, ai: str = "claude") -> str:
    """Nối phần máy chủ chèn thêm với tin của anh. Có lệnh skill thì lệnh lên đầu; GPT, Gemini không có lệnh / nên chỉ thẳng tới file."""
    n, con = tach(text)
    if not n:
        return truoc + text
    f = _file(n)
    if ai == "claude":
        return f"/{'growth-engine:' if GE in f.parents else ''}{n} {con}".rstrip() + (f"\n\n{truoc.strip()}" if truoc.strip() else "")
    return (f"{truoc}Làm theo skill {n}: đọc {f} rồi làm đúng từng bước. ${{CLAUDE_PLUGIN_ROOT}} trong đó là {GE}, ${{CLAUDE_SKILL_DIR}} là {f.parent}.\n\n"
            + (f"Việc của anh: {con}" if con else "Anh chưa ghi thêm gì."))

"""Bản đồ mọi dự án cho Claude trong trang chat (16/12/2026): data/chat/ban-do.md, tự viết lại trước mỗi lượt nếu cũ hơn 2 phút.
Chỉ ghi cái gì nằm ở đâu + trạng thái, nội dung thì Claude tự mở file đọc. Chạy tay: python3 tools/project_map.py"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data/chat/ban-do.md"
DESK = PRJ.XUAT


def _j(f: Path):
    try:
        return json.loads(f.read_text())
    except Exception:  # noqa: BLE001
        return {}


def _one(s, n=160) -> str:
    return " ".join(str(s or "").split())[:n]


def _head(f: Path) -> str:
    try:
        with open(f, errors="replace") as h:
            for _, ln in zip(range(15), h):
                if ln.startswith("#"):
                    return _one(ln.strip("# \n"), 90)
    except OSError:
        pass
    return ""


def _ls(d: Path) -> list[Path]:
    try:
        return sorted(p for p in d.iterdir() if not p.name.startswith("."))
    except OSError:
        return []


def _proj(d: Path) -> list[str]:
    c = _j(d / "project.json")
    L = [f"\n## {c.get('name') or d.name} · mã `{d.name}`", f"Thư mục: {d}"]
    if c.get("desc"):
        L.append(_one(c["desc"], 300))
    L.append("\nTệp và thư mục:")
    for p in _ls(d):
        if p.is_dir():
            fs = [x for x in _ls(p)]
            L.append(f"- {p.name}/ ({len(fs)} mục)" + ("" if p.name in ("talking-head", "skills", "giai-doan") else ": " + ", ".join(x.name for x in fs[:6]) + (" …" if len(fs) > 6 else "")))
            if p.name in ("talking-head", "skills", "giai-doan"):
                L += [f"  - {x.name}" + ("/" if x.is_dir() else f" · {_head(x)}" if x.suffix == ".md" else "") for x in fs[:60]]
        elif not re.search(r"\.(prev|before|bak|lock)", p.name):
            L.append(f"- {p.name}" + (f" · {_head(p)}" if p.suffix == ".md" else ""))
    ep = (c.get("vlog") or {}).get("episodes") or []
    if ep:
        L.append("\nTập video (project.json → vlog.episodes):")
        for e in ep:
            L.append(f"- `{e.get('id')}` {_one(e.get('name'), 90)} · {_one(e.get('status'), 110)}" + (f" · Remotion {e['comp']}" if e.get("comp") else "") + (f" · thành phẩm: {e['final']}" if e.get("final") else ""))
    return L


def _cat() -> list[str]:
    import project as PRJ
    return PRJ.hidden()


def build() -> str:
    L = ["# Bản đồ Growth Engine", f"Máy tự viết lúc {time.strftime('%H:%M %d/%m/%Y')}. Trạng thái tập lấy nguyên văn từ project.json, có thể chậm hơn thực tế: cần chắc thì mở thư mục thành phẩm kiểm lại.",
         "\n## Chung", f"- Khung thư mục chuẩn của 1 dự án: khai ở {ROOT}/tools/khung.py (talking-head, quay, tai-nguyen, brand, giai-doan, research, skills, prompts, thanh-pham)", f"- Mã nguồn app: {ROOT}/tools (máy chủ), {ROOT}/web/src (giao diện), {ROOT}/remotion (dựng video)",
         f"- Luật chung mọi dự án: {ROOT}/resources/luat-chung",
         f"- Duyệt video và góp ý: {ROOT}/data/review/<mã dự án>/<tập>.json · Lần quay Phòng tập nói: {ROOT}/data/practice/<mã>/meta.json · Video quay trong chat: {ROOT}/data/chat/takes/<mã>/loi.md",
         f"- Bài ảnh: {ROOT}/data/posts/<mã dự án> · Ảnh bìa: {ROOT}/data/thumbs/<mã dự án> · Reel: {ROOT}/data/clone",
         f"- Dự án anh cất khỏi thanh bên (thư mục vẫn ở chỗ cũ): {', '.join(_cat()) or 'không có'}"]
    for d in _ls(ROOT / "projects"):
        if d.is_dir() and not d.name.startswith("_"):
            L += _proj(d)
    L.append("\n## Thành phẩm ngoài dự án")
    for p in _ls(DESK):
        if p.is_dir() and p.name != "growth-engine":
            fs = _ls(p)
            L.append(f"- {p.name}/ ({len(fs)} mục)")
            if re.match(r"\d", p.name):
                L += [f"  - {x.name}" + ("/" if x.is_dir() else "") for x in fs[:30]]
    import chatten   # tên phiên theo việc, giống danh sách ở trang Chat
    cs = [c for c in (_j(f) for f in (ROOT / "data/chat").glob("*.json")) if isinstance(c, dict) and c.get("msgs")]
    cs.sort(key=lambda c: -c["msgs"][-1].get("t", 0))
    L.append("\n## Phiên chat gần đây (data/chat/<mã>.json)")
    L += [f"- `{c['id']}` {time.strftime('%d/%m %H:%M', time.localtime(c['msgs'][-1]['t']))} · {_one(chatten.ten(c), 70)}" for c in cs[:15]]
    return "\n".join(L) + "\n"


def refresh(age: int = 120) -> Path:
    if not OUT.is_file() or time.time() - OUT.stat().st_mtime > age:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        t = OUT.with_suffix(".tmp"); t.write_text(build()); t.replace(OUT)
    return OUT


if __name__ == "__main__":
    print(refresh(0))

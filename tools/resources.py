"""TÀI NGUYÊN: đọc các file resources/*.md (danh mục thư viện, công cụ anh lưu để dùng sau) thành dữ liệu cho tab Tài nguyên ở trang Dự án.

Quy ước file: dòng "# Tên bộ" · đoạn mở đầu · mỗi "## Nhóm" có bảng "| Tên | Dùng để | Link |" thì thành nhóm thẻ; "## …" không có bảng thì thành ghi chú.
"""
from __future__ import annotations

import re
from pathlib import Path

DIR = Path(__file__).resolve().parent.parent / "resources"


def parse(f: Path) -> dict:
    title, intro, groups, notes, cur = f.stem, [], [], [], None
    for ln in f.read_text().splitlines():
        s = ln.strip()
        if s.startswith("# "):
            title = s[2:].strip()
        elif s.startswith("## "):
            cur = {"name": s[3:].strip(), "items": [], "text": []}
            groups.append(cur)
        elif s.startswith("|"):
            c = [x.strip() for x in s.strip("|").split("|")]
            if cur is not None and len(c) >= 3 and re.match(r"https?://", c[2]):
                cur["items"].append({"name": c[0], "use": c[1], "url": c[2]})
        elif s:
            (cur["text"] if cur is not None else intro).append(s)
    for g in groups:
        if not g["items"]:
            notes.append({"name": g["name"], "text": g["text"]})
    groups = [{"name": g["name"], "items": g["items"]} for g in groups if g["items"]]
    return {"id": f.stem, "file": f"resources/{f.name}", "title": title, "intro": intro, "groups": groups, "notes": notes,
            "n": sum(len(g["items"]) for g in groups), "mtime": int(f.stat().st_mtime)}


def listing() -> list[dict]:
    return [parse(f) for f in sorted(DIR.glob("*.md"))] if DIR.is_dir() else []


# ------------------------------------------------------------------ tab Công nghệ của TỪNG dự án
ROOT = DIR.parent
ENGINE = {"qwen": "Qwen3-TTS (local, .venv-tts)", "omnivoice": "OmniVoice (local, .venv-vi)", "elevenlabs": "ElevenLabs (trên mây, tốn credit)"}
SCRIPT = {"vi": "tiếng Việt", "en": "tiếng Anh", "en+zh": "tiếng Anh + tiếng Trung", "keep": "giữ ngôn ngữ của bài gốc"}
MODE = {"reels": "Reels", "plan": "Kế hoạch nội dung", "posts": "Bài đăng Facebook", "long": "Long form"}


def _head(f: Path) -> str:
    """Dòng tiêu đề đầu tiên của 1 file .md (để biết skill đó nói về gì)."""
    try:
        for ln in f.read_text().splitlines():
            if ln.strip().startswith("#"):
                return ln.strip().lstrip("# ").strip()[:120]
    except Exception:
        pass
    return ""


def project_tech(pid: str) -> dict:
    """Công nghệ của 1 dự án, gồm 3 phần:
    auto   = cấu hình ĐANG CHẠY, đọc thẳng từ projects/<id>/project.json (không bao giờ lệch thực tế);
    own    = ghi chú riêng của dự án, file projects/<id>/cong-nghe.md (cùng quy ước bảng Tên | Dùng để | Link);
    common = sổ công nghệ chung resources/cong-nghe.md, bỏ các nhóm không liên quan tới dự án này."""
    import json
    import project as PRJ
    c = PRJ.load(pid)
    pd = Path(c["dir"])
    v, f, r = c.get("voice") or {}, c.get("film") or {}, c.get("render") or {}
    zh = "zh" in (v.get("script") or "") or "zh" in str(c.get("ocr_langs") or "")
    row = lambda name, use, src: {"name": name, "use": str(use), "src": src}
    who = {"qwen": v.get("speaker"), "omnivoice": v.get("ov_voice"), "elevenlabs": v.get("el_voice")}.get(v.get("engine") or "qwen") or ""
    auto = [{"name": "Giọng đọc", "items": [
        row("Máy đọc", ENGINE.get(v.get("engine") or "qwen", v.get("engine")), "voice.engine"),
        row("Giọng", who or "(mặc định)", "voice.speaker"),
        row("Ngôn ngữ lời đọc", SCRIPT.get(v.get("script") or "keep", v.get("script")), "voice.script"),
        *([row("Lời dặn cách đọc", v["instruct"], "voice.instruct")] if v.get("instruct") else []),
        row("Nhạc nền dưới giọng", f"{float(v.get('music', 0.07)) * 100:.0f}% âm lượng", "voice.music")]}]
    libs = [x for x in dict.fromkeys(["lib.js", f.get("lib") or "lib.js", *(f.get("libs") or [])])]
    size = f.get("size") or [1080, 1920]
    auto.append({"name": "Dựng hình và render", "items": [
        row("Máy viết bài (LLM)", f"{(c.get('llm') or {}).get('cli') or 'claude'} CLI", "llm.cli"),
        row("Bộ vẽ", ", ".join(libs), "film.lib, film.libs"),
        row("Khung hình", f"{size[0]}×{size[1]}, {f.get('fps') or 30} hình/giây", "film.size, film.fps"),
        row("Thu khung an toàn", f"{float(r.get('safe', 0.88)) * 100:.0f}%" + (" (không thu)" if float(r.get("safe", 0.88)) >= 1 else ""), "render.safe"),
        row("Âm thanh mặc định", {"voice": "giọng đọc + nhạc code nhỏ", "code": "nhạc tạo bằng code", "orig": "âm thanh reel gốc", "none": "chỉ tiếng động"}.get(r.get("music_default"), r.get("music_default") or "nhạc tạo bằng code"), "render.music_default"),
        row("Âm lượng chuẩn", f"{r.get('lufs', -14)} LUFS · nhịp {r.get('bpm', 96)} BPM", "render.lufs, render.bpm")]})
    sc = c.get("scan") or {}
    auto.append({"name": "Lấy và bóc nội dung", "items": [
        row("Ngôn ngữ đọc chữ trên hình (OCR)", c.get("ocr_langs") or "en-US, vi-VN (mặc định)", "ocr_langs"),
        row("Quét đối thủ", f"{sc.get('n', 150)} video mỗi kênh, lấy {sc.get('top', 15)} bài đầu", "scan"),
        *([row("Video dài", f"quét {c['long'].get('scan')} video, tải tối đa {c['long'].get('height')}p", "long")] if (c.get("long") or {}).get("on") else [])]})
    fm = c.get("formats") or []
    auto.append({"name": "Loại nội dung", "items": [
        row("Luồng đang bật", ", ".join(MODE.get(m, m) for m in (c.get("modes") or ["reels"])), "modes"),
        *[row("Dạng video: " + x.get("name", x.get("id", "")), "theo " + x.get("skill", "") + (" · lời đọc lấy từ bài dựng" if x.get("voice") == "film" else ""), "formats") for x in fm]]})
    sk = [row(s.split("/")[-1], _head(pd / s) or "(không đọc được tiêu đề)", "skills") for s in dict.fromkeys([*(c.get("skills") or []), *(c.get("skills_build") or []), *[x.get("skill", "") for x in fm if x.get("skill")]])]
    extra = sorted(p.name for p in (pd / "skills").glob("*.md")) if (pd / "skills").is_dir() else []
    sk += [row(n, _head(pd / "skills" / n), "thư mục skills/ (chưa khai trong project.json)") for n in extra if n not in {x["name"] for x in sk}]
    if sk:
        auto.append({"name": "Luật và skill của dự án", "items": sk})
    own_f = pd / "cong-nghe.md"
    own = parse(own_f) if own_f.exists() else None
    if own:
        own["file"] = f"projects/{pid}/cong-nghe.md"
    cf = DIR / "cong-nghe.md"
    common = parse(cf) if cf.exists() else None
    if common:
        skip = lambda name: (not zh and "tiếng Trung" in name) or ("Read-along" in name and "lib-ra.js" not in libs)
        common["groups"] = [g for g in common["groups"] if not skip(g["name"])]
        common["notes"] = [n for n in common["notes"] if not skip(n["name"])]
        common["n"] = sum(len(g["items"]) for g in common["groups"])
    return {"id": pid, "name": c.get("name") or pid, "desc": c.get("desc") or "", "auto": auto, "own": own, "own_path": f"projects/{pid}/cong-nghe.md",
            "common": common, "config": f"projects/{pid}/project.json"}

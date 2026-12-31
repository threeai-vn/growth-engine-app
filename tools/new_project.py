"""Tạo dự án mới theo ĐỊNH DẠNG nội dung (tools/formats.py): 1 thư mục có đủ khung (tools/khung.py), kèm prompt và file quy trình của định dạng đã chọn.

    .venv/bin/python tools/new_project.py <id> "Tên dự án" "Mô tả ngắn"

Sau đó sửa projects/<id>/project.json (kênh, concept, luật vẽ), spec.md, prompts/*.md và thêm skills/*.md.
"""
from __future__ import annotations

import json
import re
import shutil
import sys

import project as PRJ


def create(pid: str, name: str, desc: str = "", modes: list[str] | None = None, concept_from: str | None = None) -> str:
    import formats
    modes = [m for m in formats.ORDER if m in (modes or ["reels"])] or ["reels"]
    if not re.fullmatch(r"[a-z0-9-]{2,30}", pid):
        raise ValueError("Mã dự án chỉ gồm a-z, 0-9, dấu gạch ngang (2–30 ký tự)")
    dst = PRJ.PROJECTS / pid
    src = PRJ.PROJECTS / PRJ.DEFAULT   # dự án mẫu đi kèm app
    if dst.exists():
        try:
            owner = json.loads((dst / "project.json").read_text()).get("name") or pid
        except Exception:
            owner = pid
        raise ValueError(f'Mã "{pid}" đang được dự án "{owner}" dùng (đổi tên dự án không đổi mã). Hãy đặt mã khác, ví dụ {pid[:27]}-2')
    dst.mkdir(parents=True)
    reel = "reels" in modes or "plan" in modes   # Kế hoạch nội dung dựng qua luồng Reels nên cần cùng bộ prompt
    (dst / "prompts").mkdir()
    for f in sorted((src / "prompts").glob("*.md")):   # dự án không làm reel chỉ cần prompt Bộ đăng
        if reel or f.name == "publish.md":
            shutil.copy2(f, dst / "prompts" / f.name)
    (dst / "spec.md").write_text(f"# Luật nội dung · {name}\n\nTODO: viết riêng cho dự án này.\n\n- Người xem là ai:\n- Họ được gì sau mỗi bài:\n- Giọng nói chuyện:\n- Không làm:\n")
    (dst / "skills").mkdir()
    shutil.copy2(src / "skills" / "dang-facebook-youtube.md", dst / "skills" / "dang-facebook-youtube.md")  # luật chung: lề an toàn, Bộ đăng FB + YouTube
    (dst / "competitors.txt").write_text("")
    cfg = json.loads((src / "project.json").read_text())
    cfg.update({"id": pid, "name": name, "desc": desc, "channel": name, "home": f"{formats.FORMATS[modes[0]]['pages'][0]}?p={pid}",
                "competitors": f"projects/{pid}/competitors.txt", "skills": ["skills/dang-facebook-youtube.md"], "modes": modes,
                "concept": "TODO: mô tả nhân vật / phong cách hình của dự án này."})
    # Thứ RIÊNG của dự án làm khuôn, chép sang là sai kênh (publish.fb_page_id sẽ hẹn bài lên nhầm Trang)
    for k in ("mine", "publish", "vlog", "long", "formats", "giai_doan", "first_comment", "tag_strategy", "links", "notes", "market", "brand_mode", "reel_cover", "icp"):
        cfg.pop(k, None)
    cfg["voice"] = {k: v for k, v in (cfg.get("voice") or {}).items() if k not in ("end_line", "note")}
    if "long" in modes:
        cfg["long"] = {"on": True, "download": 0}
    if not reel:   # không làm reel: bỏ luật khung dọc và bộ vẽ để khỏi hiểu nhầm
        cfg["film"].update({"rules": "TODO: luật khung hình của dự án này.", "lib_doc": "TODO"})
        cfg["skills_build"] = []
    took = []
    if concept_from and concept_from != pid and (PRJ.PROJECTS / concept_from / "project.json").exists():   # mượn concept hình của một dự án đang có: chữ concept, luật khung, bộ vẽ, file concept, style.json
        cs = PRJ.PROJECTS / concept_from; cc = json.loads((cs / "project.json").read_text())
        cfg["concept"] = cc.get("concept") or cfg["concept"]; cfg["concept_from"] = concept_from
        if reel or "film" in cc:
            cfg["film"] = cc.get("film") or cfg["film"]
        for k in ("language", "render", "voice"):
            if k in cc:
                cfg[k] = cc[k]
        lib = (cc.get("film") or {}).get("lib") or ""
        for rel in [lib] + [x for x in (cc.get("skills") or []) if "concept" in x] + ["skills/concept.md", "style.json"]:
            if rel and rel != "lib.js" and (cs / rel).is_file() and not (dst / rel).exists():
                (dst / rel).parent.mkdir(parents=True, exist_ok=True); shutil.copy2(cs / rel, dst / rel); took.append(rel)
        cfg["skills"] += [x for x in took if x.startswith("skills/")]
    (dst / "project.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2))
    formats.install(pid, modes)
    todo = {"reels": "sửa project.json (concept, luật vẽ film.html), spec.md, prompts/*.md", "plan": "viết gtm.md", "posts": "viết skills/facebook-post.md và khuôn post/post.html",
            "long": "thêm kênh tham chiếu ở hộp Đối thủ",
            "vlog": "khai project.json → vlog.episodes, tạo composition của tập trong remotion/src/ (xem trang Remotion Studio)",
            "educate": "viết skills/educate-*.md (cách dạy, cách duyệt) rồi tạo bài đầu ở trang Bài giảng"}
    import khung
    khung.ensure(pid)
    (dst / "README.md").write_text(f"# {name}\n\n{desc}\n\n## Cái gì để ở đâu\n{khung.table(pid)}\n\n## Việc cần làm lúc đầu\nĐịnh dạng: {', '.join(modes)}. Quy ước thư mục: projects/README.md. Quy trình từng định dạng: skills/quy-trinh-<mã>.md.\n\n"
                                   + "".join(f"- {m}: {todo[m]}\n" for m in modes) + (f"- concept hình mượn từ dự án {concept_from} ({', '.join(took) or 'chỉ phần chữ'}): sửa lại cho đúng kênh này\n" if concept_from else "- thêm skills/concept.md\n"))
    return pid


def main(pid: str, name: str, desc: str = "") -> None:
    try:
        create(pid, name, desc)
    except ValueError as e:
        sys.exit(str(e))
    print(f"Đã tạo projects/{pid}/")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(*sys.argv[1:4])

"""Định dạng nội dung ("kiểu dự án") của Growth Engine: MỘT nơi khai mỗi định dạng gồm những mục thanh bên nào và quy trình mấy bước.

Dự án khai định dạng mình dùng ở project.json → "modes": ["reels", "posts", …]. Chưa khai thì suy ra như trước đây
(reels + plan + posts; long theo long.on), nên dự án cũ không hỏng.
Quy trình dạng chữ của từng định dạng: tools/workflows/<mã>.md (khuôn gốc) → chép sang projects/<pid>/skills/quy-trinh-<mã>.md.
Danh sách bước ở đây phải khớp bảng "Thứ tự bước" trong file đó.
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

import project as PRJ

WF = Path(__file__).resolve().parent / "workflows"

# bước: (mã, tên, ra cái gì, ai chốt, trang làm bước đó)
FORMATS: dict[str, dict] = {
    "reels": {"name": "Video ngắn theo mẫu", "desc": "Làm video ngắn theo mẫu hoặc biến tấu từ video đối thủ", "icon": "🎬", "nav": ["reels", "pat", "tag"], "pages": ["index.html", "patterns.html", "hashtag.html"], "steps": [
        # 4 chặng khớp màn hình Video ngắn (tab ① ② ③ ④). Trang có thể kèm ?stat= để mở thẳng tab đó.
        ("pick", "Chọn mẫu", "1 video đối thủ làm mẫu (máy quét sẵn, xếp theo mức viral)", "anh chọn", "index.html?stat=mau"),
        ("build", "Dựng", "bản của mình theo mẫu hoặc biến tấu, có giọng đọc", "máy dựng", "index.html?stat=clone"),
        ("review", "Duyệt", "video đã qua máy soát; anh nghe, góp ý hoặc duyệt", "anh duyệt", "index.html?stat=review"),
        ("publish", "Đăng", "video + caption + bộ đăng FB/YouTube; anh đăng tay rồi đánh dấu", "anh đăng", "index.html?stat=mp4")]},
    "educate": {"name": "Bài giảng 3 phút", "desc": "1 bài = 1 khái niệm: anh đứng nói + đoạn minh hoạ giải nghĩa, cắt ra clip dọc", "icon": "🎓", "nav": ["edu"], "pages": ["educate.html"], "steps": [
        ("concept", "Chọn khái niệm", "1 khái niệm, 1 câu hỏi của người xem, 1 ví dụ đời thường", "anh", "educate.html"),
        ("script", "Script", "lời đọc chia đoạn MẶT / MINH HOẠ, không từ khó", "máy viết, anh sửa", "educate.html"),
        ("ok", "Duyệt", "script đã duyệt, đủ giờ, đánh dấu điểm cắt clip", "anh", "educate.html"),
        ("shot", "Quay", "anh đứng nói theo bản đọc", "anh", "educate.html"),
        ("edited", "Dựng", "chèn minh hoạ + cắt 4–5 clip dọc", "máy + anh xem", "remotion.html"),
        ("posted", "Đăng", "video chính + clip, anh đăng tay", "anh", "educate.html")]},
    "posts": {"name": "Bài đăng Facebook", "desc": "Làm bài đăng ảnh Facebook theo mẫu đối thủ", "icon": "🖼", "nav": ["posts"], "pages": ["posts.html"], "steps": [
        ("scan", "Quét bài đối thủ", "bài ảnh kèm số tương tác", "máy", "posts.html"),
        ("pick", "Chọn bài", "1 bài mẫu", "anh", "posts.html"),
        ("clone", "Clone", "bộ ảnh + caption theo phong cách dự án", "máy", "posts.html"),
        ("fix", "Sửa theo góp ý", "bản đã sửa", "anh duyệt", "posts.html"),
        ("export", "Tải + chép caption", "thư mục ảnh trong Downloads", "anh", "posts.html"),
        ("posted", "Đăng + đánh dấu", "bài đã đăng (đăng tay)", "anh", "posts.html")]},
    "long": {"name": "Video dài tham chiếu", "desc": "Phân tích video dài tham chiếu, ra nháp kịch bản", "icon": "📺", "nav": ["long"], "pages": ["long.html"], "steps": [
        ("scan", "Quét kênh", "top video, video mới của kênh tham chiếu", "máy", "long.html"),
        ("pick", "Chọn video", "1 video tham chiếu mỗi tháng", "anh", "long.html"),
        ("download", "Tải bản thấp", "file chất lượng thấp để mổ xẻ", "máy", "long.html"),
        ("teardown", "Mổ xẻ", "cấu trúc, kỹ thuật dựng, ảnh bìa", "máy", "long.html"),
        ("draft", "Nháp kịch bản", "bản nháp tiếng Việt có ô [KIỂM] [ĐIỀN]", "anh sửa", "long.html"),
        ("shoot", "Quay + dựng", "video của anh (ngoài tool)", "anh", "long.html")]},
    "vlog": {"name": "Vlog quay · dựng Remotion", "desc": "Video anh tự quay: cắt bằng ffmpeg, chữ + hoạt hình + intro/outro vẽ bằng Remotion", "icon": "🎞", "nav": ["remo"], "pages": ["remotion.html"], "steps": [
        ("clips", "Lấy clip", "clip quay hôm đó + quay màn hình", "anh", "remotion.html"),
        ("transcript", "Chép lời", "transcript từng clip, mốc từng chữ", "máy", "remotion.html"),
        ("edl", "Chọn đoạn", "bảng EDL + phụ đề để duyệt", "anh duyệt", "remotion.html"),
        ("compose", "Dựng chữ + hoạt hình", "composition trong Remotion Studio", "anh xem", "remotion.html"),
        ("render", "Render + ghép", "final.mp4", "máy", "remotion.html"),
        ("publish", "Soát + đăng", "khung soát, LUFS, anh đăng tay", "anh", "remotion.html")]},
}
ORDER = list(FORMATS)


def detected(pid: str, cfg: dict | None = None) -> dict[str, str]:
    """Định dạng suy ra từ DỮ LIỆU THẬT của dự án (có gì hiện đó), kèm lý do. Đọc file trên đĩa, không gọi mạng."""
    cfg = cfg or PRJ.load(pid)
    d = cfg["dir"] if "dir" in cfg else PRJ.PROJECTS / pid
    out = {}
    comp = PRJ.ROOT / (cfg.get("competitors") or f"projects/{pid}/competitors.txt")
    if comp.exists() and any(l.strip() and not l.lstrip().startswith("#") for l in comp.read_text().splitlines()):
        out["reels"] = "có kênh đối thủ (video ngắn quét về)"
    if (cfg.get("long") or {}).get("on"):
        out["long"] = "đang quét video dài (long.on)"
    try:
        import posts
        if any((posts.POSTS / pid).glob("*/post.json")):
            out["posts"] = "có bài đăng ảnh"
    except Exception:
        pass
    if (d / "post-competitors.txt").exists() and (d / "post-competitors.txt").read_text().strip():
        out.setdefault("posts", "có kênh mẫu bài ảnh")
    if cfg.get("vlog"):
        out["vlog"] = "có danh sách tập vlog"
    return out


def modes(pid: str) -> list[str]:
    """Định dạng đang hiện = định dạng dự án khai (project.json → modes) + định dạng có dữ liệu thật (detected),
    trừ định dạng anh đã tự tắt trong ⚙ (modes_off). Video dài đi theo cờ long.on (tắt/bật ở ⚙ hay hộp Đối thủ đều đổi cờ này)."""
    cfg = PRJ.load(pid)
    m = cfg.get("modes")
    if isinstance(m, list):
        base = set(m)
    else:   # dự án cũ chưa khai
        base = {"reels", "posts"}
    off = set(cfg.get("modes_off") or [])
    auto = detected(pid, cfg)
    on = base | {k for k in auto if k not in off or k == "long"}
    if (cfg.get("long") or {}).get("on") is False:
        on.discard("long")
    return [k for k in ORDER if k in on]


def set_modes(pid: str, want: list[str]) -> list[str]:
    want = [k for k in want if k != "plan"]   # Kế hoạch nội dung đã gỡ 25/12/2026, project.json cũ còn khai
    bad = [k for k in want if k not in FORMATS]
    if bad:
        raise ValueError("Không có định dạng: " + ", ".join(bad))
    f = PRJ.PROJECTS / pid / "project.json"
    cfg = json.loads(f.read_text())
    cfg["modes"] = [k for k in ORDER if k in want]
    cfg["modes_off"] = [k for k in ORDER if k not in want and k in detected(pid, cfg | {"dir": PRJ.PROJECTS / pid})]   # có dữ liệu nhưng anh tự tắt: giữ tắt
    if "long" in cfg["modes"] or "long" in cfg:   # cờ cũ của Long form đi cùng
        cfg.setdefault("long", {})["on"] = "long" in cfg["modes"]
    f.write_text(json.dumps(cfg, ensure_ascii=False, indent=2))
    install(pid, cfg["modes"])
    return cfg["modes"]


def install(pid: str, ms: list[str]) -> list[str]:
    """Chép file quy trình của các định dạng vào skills/ của dự án (đã có thì giữ bản của dự án) và ghi vào danh sách skills."""
    d = PRJ.PROJECTS / pid
    (d / "skills").mkdir(exist_ok=True)
    f = d / "project.json"
    cfg = json.loads(f.read_text())
    sk, made = list(cfg.get("skills") or []), []
    for k in ms:
        rel = f"skills/quy-trinh-{k}.md"
        if not (d / rel).exists() and (WF / f"{k}.md").exists():
            shutil.copy2(WF / f"{k}.md", d / rel)
            made.append(rel)
        if (d / rel).exists() and rel not in sk:
            sk.insert(0, rel)
    if "long" in ms:   # video dài nào cũng kèm luật 5 giây đầu khớp ảnh bìa
        rel = "skills/mo-dau-khop-bia.md"
        if not (d / rel).exists() and (WF / "mo-dau-khop-bia.md").exists():
            shutil.copy2(WF / "mo-dau-khop-bia.md", d / rel)
            made.append(rel)
        if (d / rel).exists() and rel not in sk:
            sk.append(rel)
    if sk != (cfg.get("skills") or []):
        cfg["skills"] = sk
        f.write_text(json.dumps(cfg, ensure_ascii=False, indent=2))
    return made


def info(pid: str) -> dict:
    ms = modes(pid)
    flows = {}
    for k in ms:
        F = FORMATS[k]
        flows[k] = {"name": F["name"], "icon": F["icon"], "nav": F["nav"], "pages": F["pages"], "skill": f"skills/quy-trinh-{k}.md",
                    "steps": [dict(zip(("id", "name", "out", "who", "page"), s)) for s in F["steps"]]}
    return {"modes": ms, "all": [{"id": k, "name": FORMATS[k]["name"], "desc": FORMATS[k].get("desc", ""), "icon": FORMATS[k]["icon"], "nav": FORMATS[k]["nav"]} for k in ORDER], "flows": flows}

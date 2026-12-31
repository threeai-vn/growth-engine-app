"""KHUNG THƯ MỤC chung của mọi dự án.
Một nơi khai cây thư mục; new_project.py dùng lúc tạo, chat.py nhắc Claude đặt file đúng chỗ, thanh bên có nút mở thư mục.

    python3 tools/khung.py <mã dự án>      # bù thư mục còn thiếu, không đụng thứ đang có
    python3 tools/khung.py --tat-ca
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import project as PRJ

ROOT = PRJ.ROOT
# thư mục, để gì, mục tương ứng trên thanh bên
TREE = [("talking-head", "kịch bản quay, mỗi bài 1 file .md; ý chờ làm ở backlog.md", "Kịch bản"),
        ("quay", "clip gốc vừa quay, mỗi buổi 1 thư mục", ""),
        ("tai-nguyen", "ảnh, logo, tài liệu, file nguồn dùng để làm bài", ""),
        ("brand", "logo, màu, phông, ảnh bìa kênh", "Bộ nhận diện"),
        ("giai-doan", "kế hoạch từng giai đoạn (.md)", "Kế hoạch"),
        ("research", "nghiên cứu khách, thị trường, đối thủ", "Thị trường & ICP"),
        ("skills", "cách làm từng loại nội dung (máy đọc)", ""),
        ("prompts", "lời nhắc cho máy viết và máy dựng", ""),
        ("thanh-pham", "mọi thứ đã làm xong", "")]
OUT = [("video-ngan", "video dọc 9:16", "Video ngắn"), ("video-dai", "video ngang 16:9", "Video dài")]
LINK = [("bai-anh", "posts", "bài ảnh (lối tắt tới kho bài của app)", "Bài đăng"), ("anh-bia", "thumbs", "ảnh bìa (lối tắt tới kho ảnh bìa của app)", "Thử ảnh bìa")]

def _link(at: Path, to: Path) -> bool:
    if at.is_symlink() or at.exists():
        return False
    at.symlink_to(to, target_is_directory=True)
    return True


def ensure(pid: str) -> list[str]:
    """Tạo thư mục còn thiếu, trả danh sách vừa tạo. Không ghi đè, không dời gì."""
    d, made = PRJ.PROJECTS / pid, []
    if not (d / "project.json").is_file():
        raise ValueError("Không có dự án này")
    for rel in [x[0] for x in TREE] + [f"thanh-pham/{x[0]}" for x in OUT]:
        if not (d / rel).exists():
            (d / rel).mkdir(parents=True); made.append(rel + "/")
    for name, kho, *_ in LINK:
        to = ROOT / "data" / kho / pid
        to.mkdir(parents=True, exist_ok=True)
        if _link(d / "thanh-pham" / name, to):
            made.append(f"thanh-pham/{name} → data/{kho}/{pid}")
    bl = d / "talking-head" / "backlog.md"
    if "talking-head/" in made:
        bl.write_text("# Backlog kịch bản\n")
    return made


def table(pid: str) -> str:
    """Bảng cây thư mục cho README của dự án."""
    L = ["| Thư mục | Để gì vào | Mục trên thanh bên |", "|---|---|---|"]
    for n, what, nav in TREE:
        L.append(f"| `{n}/` | {what} | {nav} |")
    L += [f"| `thanh-pham/{n}/` | {what} | {nav} |" for n, what, nav in OUT]
    L += [f"| `thanh-pham/{n}/` | {what} | {nav} |" for n, _, what, nav in LINK]
    return "\n".join(L)


def out_dir(pid: str, doc: bool) -> Path | None:
    """Chỗ xuất video của dự án. None = việc không gắn dự án nào."""
    if not pid or pid not in PRJ.ids():
        return None
    return PRJ.PROJECTS / pid / "thanh-pham" / ("video-ngan" if doc else "video-dai")


def note(pid: str) -> str:
    """Nhắc Claude trong trang Chat đặt file đúng chỗ."""
    if pid not in PRJ.ids():
        return ""
    d = PRJ.PROJECTS / pid
    tp = f"{d}/thanh-pham/video-ngan hoặc video-dai (không để rải ra ngoài)"
    return ("\n- Mọi thứ của dự án nằm trong 1 thư mục: " + str(d) + ". Đặt file mới đúng ngăn: " + "; ".join(f"{n}/ = {w}" for n, w, _ in TREE if n != "thanh-pham")
            + f". Video làm xong: {tp}. Không tạo file lẻ ở gốc thư mục dự án.")


def open_dir(pid: str) -> dict:
    if pid not in PRJ.ids():
        raise ValueError("Không có dự án này")
    subprocess.run(["open", str(PRJ.PROJECTS / pid)], check=False)
    return {"ok": True}


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    for p in (PRJ.ids() if a[0] == "--tat-ca" else a[:1]):
        print(p, ensure(p) or "đủ rồi")

"""Hồ sơ dự án còn thiếu gì (29/12/2026): người xem, giọng nói, lời mời, logo, màu, kênh đăng, giọng đọc, kênh tham khảo.

Dùng ở 2 chỗ: lời dặn mỗi lượt chat (chat.py) và dòng "Còn thiếu" ở màn hình chat mới (/api/hoso). Cách cư xử khi thiếu viết ở CLAUDE.md, ở đây chỉ kiểm.

    .venv/bin/python tools/hoso.py <mã dự án>
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

import project as PRJ

ROOT = PRJ.ROOT
NGUOI = Path(os.environ.get("RR_NGUOI") or ROOT / "data/nguoi-dung.json")   # RR_NGUOI: thử như một người dùng khác
SO_TAY = ROOT / "CLAUDE.md"


def nguoi() -> dict:
    """Người đang dùng máy này. giong = tiền tố các giọng clone của chính họ trong voices/."""
    try:
        d = json.loads(NGUOI.read_text())
    except (OSError, ValueError):
        d = {}
    d = d if isinstance(d, dict) else {}
    return {"co": bool(d.get("ten")), "ten": str(d.get("ten") or ""), "goi": str(d.get("goi") or "bạn"), "xung": str(d.get("xung") or "mình"), "giong": str(d.get("giong") or "")}


def dan_nguoi() -> str:
    n = nguoi()
    if n["co"]:
        return f'Người dùng tên {n["ten"]}. Gọi "{n["goi"]}", xưng "{n["xung"]}", trả lời tiếng Việt, trừ khi họ muốn khác. Chữ "anh" trong lời dặn này là chỉ người dùng này.'
    return ('Chưa biết tên người dùng. Gọi "bạn", xưng "mình", trả lời bằng ngôn ngữ của họ. Chữ "anh", "em" trong lời dặn này là chỉ người dùng và bạn. '
            f'Cuối câu trả lời đầu tiên của phiên hỏi 1 câu: tên gì, muốn được gọi thế nào; họ trả lời thì ghi {NGUOI} dạng {{"ten": "", "goi": "", "xung": ""}}.')


def _brand(d: Path) -> dict:
    """Các dòng '- **Tên:** giá trị' của brand.md; dòng còn TODO coi như trống."""
    f = next((x for x in (d / "brand/brand.md", d / "brand.md") if x.is_file()), None)
    if not f:
        return {}
    return {m[1]: ("" if "TODO" in m[2] else m[2].strip()) for m in re.finditer(r"^- \*\*(.+?):\*\*[ \t]*(.*)$", f.read_text(), re.M)}


def _json(f: Path) -> dict:
    try:
        d = json.loads(f.read_text())
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def moi(pid: str) -> dict:
    """Lời mời của dự án, lấy từ brand.md (Call to action, Link): cảnh kết video, thẻ live. Chưa điền thì để trống, không bịa."""
    if pid not in PRJ.ids():
        return {"ten": "", "chu": "", "link": ""}
    b = _brand(PRJ.PROJECTS / pid)
    return {"ten": PRJ.load(pid).get("name") or pid, "chu": b.get("Call to action", ""), "link": b.get("Link", "")}


def kiem(pid: str) -> dict:
    """{id, name, muc: [{k, ten, du, can, note, hoi | url}]}; can = nên có trước khi làm bài đầu tiên."""
    if pid not in PRJ.ids():
        raise ValueError("Không có dự án này")
    c = PRJ.load(pid)
    d, ten = PRJ.PROJECTS / pid, c.get("name") or pid
    b, I, pub = _brand(d), _json(d / "brand/identity.json"), c.get("publish") or {}
    n = nguoi()
    viet = f"projects/{pid}/brand/brand.md"
    mau = "" if b else " Chưa có file thì tạo theo mẫu growth-engine/templates/brand.md."
    icp = (d / "icp.json").is_file() or (d / "research/icp.md").is_file()
    cap = f"Đọc những gì dự án {ten} đang có, rồi giúp mình "
    M = []

    def them(k, t, du, can, note="", hoi="", url=""):
        M.append({"k": k, "ten": t, "du": bool(du), "can": can, "note": note, "hoi": hoi, "url": url})

    them("nguoi-xem", "Người xem", b.get("Audience") or icp, True, "chưa ghi kênh nói với ai",
         cap + f"xác định người xem của kênh. Hỏi mình tối đa 3 câu, mỗi câu kèm gợi ý, xong ghi vào {viet}.{mau}")
    them("giong", "Giọng nói", b.get("Voice"), True, "chưa ghi giọng và chữ cấm",
         cap + f"chốt giọng nói của kênh: xưng hô, 3 luật giọng, 1 câu mẫu, chữ không dùng. Viết nháp cho mình sửa, xong ghi vào {viet}.{mau}")
    moi = [x for x, k in (("nơi mời về", "Call to action"), ("link", "Link")) if not b.get(k)]
    them("loi-moi", "Lời mời", not moi, True, "chưa có " + " và ".join(moi),
         cap + f"chốt lời mời cuối bài: mời người xem về một nơi nào, link là gì. Ghi vào {viet}.{mau}")
    bd = d / "brand"
    logo = I.get("logo") or (bd.is_dir() and any(f.suffix.lower() in (".png", ".svg", ".jpg", ".webp") and re.search(r"logo|avatar", f.name, re.I) for f in bd.iterdir()))
    nd = "posts?p=" + pid + "&v=brand"
    them("logo", "Logo", logo, True, "chưa có file logo", url=nd)
    # Dự án có sẵn bộ vẽ hoặc bản mô tả hình viết tay thì màu đã nằm trong đó
    lib, cf = (c.get("film") or {}).get("lib") or "lib.js", d / "skills/concept.md"
    them("mau", "Màu, phông", [x for x in I.get("palette") or [] if x.get("hex")] or lib != "lib.js" or cf.is_file() and "TODO" not in cf.read_text(), True, "chưa có bảng màu", url=nd)
    import platforms
    noi = [f"{x['label']}{': ' + x['name'] if x['name'] else ''}" for x in platforms.channels(pid).values() if x["account"]]
    them("kenh", "Kênh đăng", noi or b.get("YouTube account alias"), False, "chưa gắn Trang hay kênh nào", url="connect")
    v = c.get("voice") or {}
    if v.get("engine") == "omnivoice":
        g = str(v.get("ov_voice") or "")
        cua = (ROOT / "voices" / g).is_dir() and g != "" and g.startswith(n["giong"] or "\0")
        them("giong-doc", "Giọng đọc", cua, False, "đang dùng giọng mẫu, không phải giọng của người dùng",
             "Hướng dẫn mình tạo giọng đọc bằng giọng của chính mình cho dự án " + ten + ", theo voices/README.md. Nói rõ cần thu gì, thu bao lâu.")
    ts = d / "competitors.txt"
    them("doi-thu", "Kênh tham khảo", (ts.is_file() and ts.read_text().strip()) or (c.get("long") or {}).get("channels"), False, "chưa có kênh nào để so",
         f"Tìm giúp mình 5 kênh cùng mảng với dự án {ten} để tham khảo, kèm link và lý do. Mình chọn xong thì ghi vào projects/{pid}/competitors.txt.")
    return {"id": pid, "name": ten, "muc": M}


def note(pid: str) -> str:
    """1 đoạn trong lời dặn: đủ gì, thiếu gì. Lỗi ở đây không được làm hỏng lượt chat."""
    if not pid:
        return ""
    try:
        M = kiem(pid)["muc"]
    except Exception:
        return ""
    du, L = [m["ten"] for m in M if m["du"]], []
    for m in (m for m in M if not m["du"]):
        L.append(f"{m['ten']} ({m['note']}{'; bổ sung ở trang ' + ('Kết nối' if m['url'] == 'connect' else 'Bộ nhận diện') if m['url'] else ''}{', CẦN TRƯỚC' if m['can'] else ''})")
    return ("\n- HỒ SƠ DỰ ÁN (máy vừa kiểm). Đã có: " + (", ".join(du) or "chưa có gì") + ". "
            + ("Còn thiếu: " + "; ".join(L) + ". Cư xử theo mục 3 của sổ tay: làm việc được nhờ trước, chỉ hỏi thứ ảnh hưởng đúng việc đang làm, nhắc tối đa 1 lần mỗi phiên, không bịa để lấp." if L else "Không thiếu gì."))


def so_tay() -> str:
    try:
        return "\n\n" + SO_TAY.read_text().strip() + "\n"
    except OSError:
        return ""


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for m in kiem(sys.argv[1])["muc"]:
        print("✓" if m["du"] else "✗" if m["can"] else "?", m["ten"], "" if m["du"] else "· " + m["note"])

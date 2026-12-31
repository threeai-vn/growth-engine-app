"""Soát caption có gần gũi, dễ hiểu không.
    .venv/bin/python tools/de_doc.py <file.txt>… | <mã phiên> [bài…]
Luật viết: resources/luat-chung/caption-gan-gui.md. Máy chỉ bắt được chữ nghề, câu dài, đoạn dày, số dồn; nghe có thật hay không thì phải đọc thành tiếng."""
import json, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
# chữ nghề → nói sao cho người bán hàng, người mới nghe hiểu liền. Thêm chữ mới vào đây, mọi nơi soát dùng chung.
NGHE = {"founder": "người sáng lập", "beta user": "người dùng thử", "insight": "điều khách nghĩ", "workflow": "quy trình", "automation": "tự động", "prompt": "câu nhờ AI", "ai agents?": "trợ lý AI",
        "feedback": "góp ý", "deadline": "hạn chót", "comment": "bình luận", "content": "bài đăng", "team": "đội / tụi mình", "output": "kết quả", "input": "thông tin đưa vào", "crm": "sổ khách hàng", "kpi": "mục tiêu",
        "roi": "lời được bao nhiêu", "lead": "khách hỏi", "leads": "khách hỏi", "mvp": "bản đầu tiên", "saas": "phần mềm", "startup": "công ty mới mở", "freelancer": "người làm tự do", "task": "việc", "case study": "chuyện thật", "data": "thông tin",
        "target": "nhắm tới", "scale": "làm lớn hơn", "marketing automation": "gửi tin tự động", "onboarding": "chỉ việc cho người mới", "landing page": "trang giới thiệu",
        "tối ưu": "nói rõ nhanh hơn, rẻ hơn hay đỡ việc gì", "giải pháp": "cách làm", "chuyển đổi số": "đưa việc lên máy", "hệ sinh thái": "bỏ", "đột phá": "bỏ", "nâng tầm": "bỏ", "toàn diện": "bỏ", "đầu ra": "kết quả mình muốn", "bối cảnh": "chuyện của shop",
        "phản biện": "bắt lỗi", "triển khai": "làm", "vận hành": "chạy việc", "giá trị cốt lõi": "bỏ", "nhân sự": "người làm", "hiệu suất": "làm được bao nhiêu", "tối đa hoá": "bỏ", "nguồn lực": "người và tiền", "định hướng": "hướng đi", "tiếp cận": "người thấy bài", "phân khúc": "nhóm khách"}
# mùi AI (21/12/2026): các cụm hay gặp trong bài do máy viết. Gặp cụm mới thì thêm vào đây.
MUI = {r"không chỉ[^.?!\n]{1,60}mà còn": "nói thẳng 1 ý", r"trong (thế giới|thời đại|kỷ nguyên)[^.?!\n]{0,20}(ngày nay|số|hiện nay|AI)": "vào thẳng chuyện", r"hãy cùng (khám phá|tìm hiểu)": "bỏ", r"điều quan trọng (cần|là)": "nói luôn điều đó", r"đáng chú ý là": "bỏ", r"nhìn chung": "bỏ",
       r"có thể nói rằng": "bỏ", r"một mặt[^.?!\n]*mặt khác": "chọn 1 bên", r"tuyệt vời|mạnh mẽ|vượt trội": "thay bằng chi tiết thật", r"theo dõi trang để (không|ko|khỏi) (bỏ )?lỡ": "nêu món cụ thể người đọc nhận được", r"bạn trả lời giúp|hỏi thật": "hỏi thẳng"}
_MUI = {re.compile(rf"(?<!\w)(?:{k})(?!\w)", re.I): v for k, v in MUI.items()}
KHONG_MA = re.compile(r"không phải[^.?!\n]{1,60}mà là", re.I)   # 1 lần / bài thì được
GIU: list[str] = []   # tên riêng không tính là từ khó
_RX = {re.compile(rf"(?<![\w#]){k}(?!\w)", re.I): v for k, v in NGHE.items()}


def than(cap: str) -> str:
    """Phần người đọc thật sự đọc: bỏ nguồn, lời mời, hashtag và câu mẫu trong ngoặc kép (câu mẫu là để chép)"""
    L = [x for x in cap.strip().split("\n") if not re.match(r"(Nguồn:|#)", x)]
    s = re.sub(r"https?://\S+", "", "\n".join(L)).strip()
    for g in GIU: s = s.replace(g, "")
    return re.sub(r'["“][^"”]{60,}["”]', "câu mẫu.", s)


def soat(cap: str) -> list[str]:
    E, s = [], than(cap)
    if not s: return E
    for rx, v in _RX.items():
        m = rx.search(s)
        if m: E.append(f'chữ nghề "{m.group()}": ' + ("bỏ, nói thẳng việc" if v == "bỏ" else f"thử nói “{v}”"))
    for rx, v in _MUI.items():
        m = rx.search(s)
        if m: E.append(f'mùi AI "{m.group()[:40]}": {v}')
    if len(KHONG_MA.findall(s)) > 1: E.append('mùi AI "không phải… mà là" lặp: giữ tối đa 1 lần')
    for x in re.findall(r"(?<![\w])[A-Z]{3,}(?!\w)", s):
        if x not in ("OTP", "USD", "PDF", "GPT") and f"({x})" not in s: E.append(f'viết tắt "{x}" chưa giải nghĩa')
    doan = [d for d in s.split("\n\n") if d.strip()]
    for d in doan:
        if any(re.match(r"(• |\d+\. )", x) for x in d.split("\n")): continue
        cau = [c for c in re.split(r"(?<=[.?!…])\s+|\n", d) if c.strip()]
        for c in cau:
            n = len(re.findall(r"\w+", c))
            if n > 30: E.append(f"câu dài {n} chữ, tách đôi: {c[:38]}…")
        if len(cau) > 4: E.append(f"đoạn {len(cau)} câu, xuống dòng bớt: {d[:30]}…")
        so = re.findall(r"\d[\d.,]*(?:\s?%)", d)
        if len(so) > 2: E.append(f"{len(so)} con số % trong 1 đoạn: giữ 1–2 số, còn lại để hình nói")
        if re.search(r"\d,\d+\s?%", d): E.append("số lẻ sau dấu phẩy: làm tròn hoặc nói “gần một nửa”, “cứ 10 người thì 6”")
    n = len(re.findall(r"\w+", s))
    if n > 130: E.append(f"caption {n} chữ, nên ≤ 130")
    if "?" not in doan[-1] and "?" not in doan[0]: E.append("đoạn cuối chưa hỏi người đọc câu nào")
    return list(dict.fromkeys(E))


if __name__ == "__main__":
    a, loi = sys.argv[1:], 0
    if a and not a[0].endswith(".txt"):
        B = json.loads((ROOT / f"data/chat/kit/{a[0]}.json").read_text())["bai"]; J = [(x["id"], x.get("cap", "")) for x in B if not a[1:] or x["id"] in a[1:]]
    else: J = [(f, Path(f).read_text()) for f in a]
    for n, c in J:
        e = soat(c); loi += bool(e); print(("✗ " + n + ": " + " · ".join(e)) if e else "✓ " + n)
    sys.exit(bool(loi))

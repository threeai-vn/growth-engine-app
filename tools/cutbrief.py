"""Ô đề bài lúc gửi video sang Remotion (16/12/2026): anh gõ concept + đầu ra cần có → Pydantic AI (bộ não Claude Code, tools/nao.py)
đọc kèm lời trong các bản quay, trả về Brief đúng kiểu → trang tự tick việc, anh xem lại rồi mới gửi. Brief lưu trong cuts.json và đi kèm việc giao Claude."""
from __future__ import annotations

import os
os.environ.setdefault("PYDANTIC_AI_NO_BANNER", "1")
from typing import Literal, Optional

from pydantic import BaseModel, Field
from pydantic_ai import Agent
from pydantic_ai.models.function import FunctionModel

import nao


class Brief(BaseModel):
    """Đề bài dựng video."""
    concept: str = Field(max_length=220, description="1 câu: video này là gì, kể theo lối nào")
    nguoi_xem: str = Field(max_length=120, description="ai xem, họ được gì")
    khung: Literal["doc", "ngang", "ca-hai"] = Field(description="doc = 9:16 cho reel/short/TikTok, ngang = 16:9 cho YouTube")
    dai_giay: Optional[int] = Field(None, ge=10, le=1800, description="độ dài mong muốn; anh không nói và không suy ra được từ đầu ra thì để null")
    mo_bang: str = Field("", max_length=200, description="câu nên đặt ở đầu, chép ĐÚNG từ lời trong bản quay; không có câu nào hơn hẳn thì để trống")
    giu: list[str] = Field(default_factory=list, max_length=4, description="ý bắt buộc giữ, ngắn")
    bo: list[str] = Field(default_factory=list, max_length=4, description="ý / kiểu nên bỏ, ngắn")
    tieu_de: str = Field("", max_length=60, description="≤ 8 chữ, đúng ý chính; không câu view")
    style: Literal["phim", "khoi", "r1p"] = Field(description="r1p = reel nhanh khoảng 1 phút, tin mới + góc nhìn (concept Reel 1p): mặt anh chỉ ở câu mở, còn lại cảnh giải nghĩa toàn màn hình; anh nói reel 60s / 1 phút / 1p thì chọn kiểu này, trừ khi là bài kể chuyện đời thật · phim = chữ trắng nhấn vàng trên hình tối, hợp kể chuyện, tâm sự · khoi = khối chữ đậm nhấn xanh chanh, hợp bài dạy, hướng dẫn")
    phu_de: bool = True
    chinh_mau: bool = True
    nhac: Literal["", "piano", "piano-sang", "lofi"] = Field(description='"" = không nhạc · piano trầm hợp kể chuyện · lofi hợp bài dạy')
    man_ket: bool = Field(description="màn kết có lời mời + mã QR của dự án: khoi và r1p luôn có; phim chỉ khi anh nói cần hoặc bài có mời")
    viec: list[Literal["lap", "chu", "the", "bia"]] = Field(description="lap = lọc câu nói lặp · chu = soát phụ đề + đặt tiêu đề · the = thẻ minh hoạ (chỉ khi lời có danh sách, con số, so sánh hoặc anh đòi; style r1p thì LUÔN có) · bia = viết mô tả + gợi ý ảnh bìa (khi anh định đăng)")
    chua_co: list[str] = Field(default_factory=list, max_length=3, description="điều anh đòi mà công cụ này chưa làm được (cảnh phụ, hoạt hình, hiệu ứng riêng, lồng giọng…) hoặc lời quay còn thiếu. Nói thẳng, ngắn")


INSTR = """Bạn là người dựng video của người dùng (dưới đây gọi là "anh"). Đọc yêu cầu của anh và lời trong các bản quay, trả về Brief. Không có công cụ nào khác, trả kết quả ngay.
Chỉ dựa vào lời anh đã nói trong bản quay, không bịa ý hay số liệu. Anh nói rõ điều gì thì theo đúng điều đó, phần anh không nói thì chọn hợp lý nhất.
Công cụ dựng làm được: cắt, đổi thứ tự đoạn, phụ đề, tiêu đề đầu bài, thẻ chữ minh hoạ, chỉnh màu nhẹ, nhạc nền, màn kết có lời mời, khung ngang và dọc. Ngoài các thứ đó thì ghi vào chua_co.
Viết tiếng Việt đời thường, ngắn, ghi "chủ kênh" khi nhắc người quay."""

agent = Agent(FunctionModel(nao.brain, model_name="claude-code"), output_type=Brief, instructions=INSTR, retries=2)


def read(text: str, takes: list[str], cid: str = "") -> dict:
    import chatcut
    import chattake
    text = (text or "").strip()[:4000]
    if not text:
        raise ValueError("Bạn chưa ghi muốn dựng thế nào")
    L = []
    old = chatcut._read().get(cid) or {}
    ids = [c["take"] for c in old.get("clips") or []]
    for t in [*ids, *[x for x in takes if x not in ids]][:40]:
        m = chattake.meta(t)
        if m:
            L.append(f"Bản quay {len(L) + 1} · {m.get('dur') or 0:.0f} giây:\n" + "\n".join(s for _, s in m.get("sents") or []))
    r = agent.run_sync(f"Yêu cầu dựng:\n{text}\n\nLời trong các bản quay:\n\n" + "\n\n".join(L)[:24000])
    return {"text": text, **r.output.model_dump()}


def to_text(b: dict) -> str:
    """Đề bài đi kèm việc giao Claude trong phiên."""
    L = [f"Anh muốn: {b.get('text', '')}"]
    if b.get("concept"):
        L += [f"- Concept: {b['concept']}", f"- Người xem: {b.get('nguoi_xem', '')}",
              f"- Đầu ra: {dict(doc='dọc 9:16', ngang='ngang 16:9').get(b.get('khung'), 'cả ngang và dọc')}" + (f", khoảng {b['dai_giay']} giây (tính cả màn cuối, cắt cho gần mức này nhưng không cụt ý)" if b.get("dai_giay") else "")]
        L += [f"- {n}: {v}" for n, v in (("Mở bằng câu", b.get("mo_bang")), ("Giữ", "; ".join(b.get("giu") or [])), ("Bỏ", "; ".join(b.get("bo") or [])), ("Tiêu đề gợi ý", b.get("tieu_de"))) if v]
    return "\n".join(L)

Reel này KHÔNG có lời nói gốc (bài dựng từ kế hoạch nội dung, hoặc reel mẫu chỉ có nhạc). Đọc {{dir}}/film.html (reel đã dựng: mỗi cảnh, mốc giây, chữ trên màn hình, phụ đề), {{dir}}/ideas.json và {{dir}}/caption.txt nếu có.
Kênh: "{{channel}}". {{market}}
Việc: VIẾT lời đọc cho reel ({{voice_note}}), khớp từng cảnh của film.html.
Ngôn ngữ lời đọc: {{lang_rule}}
- Mỗi cảnh 1 câu (cảnh dài trên 8 giây có thể 2 câu). "start" = giây cảnh đó bắt đầu trong film.html (câu đầu tiên start 0.3), "end" = giây cảnh kết thúc.
- Câu phải đọc kịp trong cảnh: tiếng Việt khoảng 4 âm tiết mỗi giây, tiếng Anh khoảng 2,5 từ mỗi giây; trừ hao 0,5 giây. Thà ngắn hơn chứ không tràn sang cảnh sau.
- Lời nói như kể cho một người bạn, bổ sung cho chữ trên hình chứ không đọc lại nguyên văn từng chữ; nếu film có dòng phụ đề (sub) thì lời đọc bám sát ý phụ đề đó. Câu đầu là hook, câu cuối là câu chốt hoặc câu hỏi mở. Không thêm ý, số liệu hay lời hứa mà film không có.
- Viết để máy đọc đúng: số viết bằng chữ; không emoji, không ngoặc, không viết tắt; mỗi đoạn là 1 câu trọn vẹn.
Tuân thủ luật nội dung của dự án (spec, điều cấm trong định hướng nếu có).
Trả về DUY NHẤT 1 khối JSON (không giải thích, không markdown):
{"voice": [{"start": giây bắt đầu, "end": giây kết thúc, "text": "câu đọc"}], "sua": []}
Chỉ đọc file. Không ghi file.

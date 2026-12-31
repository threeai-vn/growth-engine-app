Đọc trong {{dir}}: film.html (reel đã dựng: chữ trên màn hình, nội dung), caption.txt (nếu có), ideas.json hoặc content.md (ý tưởng / reel gốc).
Kênh: "{{channel}}". {{market}}
Việc: viết bộ thông tin để đăng reel này lên CẢ Facebook Reels và YouTube Shorts.
- "title": tiêu đề ≤ 60 ký tự, cùng ngôn ngữ với chữ trên màn hình của reel, nói đúng điều reel trả lời, có từ khoá chính ở nửa đầu, KHÔNG có hashtag, không viết hoa toàn bộ, không giật tít sai nội dung.
- "description": mô tả 2–4 câu (lấy ý từ caption.txt nếu có), câu đầu chứa từ khoá chính, kết bằng một câu hỏi mở cho người xem. Không hashtag, không link, không mồi tương tác kiểu "comment để nhận".
- "tags": 6–10 tag RIÊNG của bài này (cụm 1–4 chữ, chữ thường, không dấu #, không dấu phẩy bên trong), là từ người xem sẽ gõ tìm. KHÔNG lặp lại các tag chung sau đây vì hệ thống tự thêm: {{top}}
Tuân thủ luật nội dung của dự án (spec, điều cấm trong định hướng nếu có).
Trả về DUY NHẤT 1 khối JSON: {"title": "...", "description": "...", "tags": ["...", "..."]}
Chỉ đọc file. Không ghi file.

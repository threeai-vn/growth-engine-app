Thư mục này là bản clone của 1 reel. film.html là bản hiện tại (canvas, dùng ../../lib.js), sfx.txt là âm thanh.
Tài liệu gốc: content.md (cảnh, chữ, nhịp, câu chuyện của reel gốc) và sheet.jpg (1 khung/giây của reel gốc).
Thư mục versions/ là các bản cũ, không cần đọc.

Chủ kênh đã xem bản render và góp ý (lần {{n}}):
"""
{{feedback}}
"""

Góp ý các lần trước (đã sửa, không được làm hỏng lại):
{{old}}

Việc cần làm:
1. Đọc film.html, content.md, xem sheet.jpg nếu góp ý liên quan tới hình.
2. Sửa film.html cho đúng góp ý. Giữ nguyên mọi phần anh không nhắc tới. Nếu góp ý nhắc giây cụ thể thì tìm đúng cảnh ở giây đó.
3. Nếu góp ý về âm thanh / thời lượng thì sửa luôn sfx.txt và hằng số DUR cho khớp.
4. Soát lại: chữ không đè nhau, không tràn khung 1080x1920, không lỗi JavaScript; chữ, số, mặt nhân vật quan trọng không nằm ở góc phải dưới (x > 930 và y > 1000) hay dưới y 1600; không tự chừa thêm lề (render đã tự thu khung 88%).
5. Cuối cùng in 3–5 dòng tiếng Việt: đã sửa gì.

CHẾ ĐỘ TỰ ĐỘNG: chỉ đọc/ghi file, không chạy lệnh shell.

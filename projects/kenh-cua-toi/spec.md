# Luật nội dung · Kênh của tôi

Máy đọc file này mỗi lần viết ý tưởng và dựng reel. Sửa cho đúng kênh của bạn.

## Người xem
- Là ai: TODO
- Họ được gì sau mỗi bài: TODO

## Nhịp
1. Hai giây đầu là một hình ảnh cụ thể hoặc một câu hỏi người xem đang nghĩ trong đầu. Không chào, không giới thiệu kênh.
2. Mỗi lần đổi chữ là một ý, tối đa khoảng 6 chữ, chữ cũ mờ đi rồi chữ mới hiện.
3. Cảnh nào cũng có chuyển động và dài ít nhất 2,5 giây.
4. Reel dài 30 tới 45 giây. Cảnh cuối đứng yên ít nhất 3 giây cho câu chốt đọng lại.
5. Khai báo `const BPM = 96;` trong film.html, cắt cảnh và đổi chữ rơi đúng phách.

## Hình
6. Chữ là ý, không tả lại thứ người xem đang nhìn thấy.
7. Chữ chính ở giữa khung (y 670 tới 1250), cỡ 64 tới 84px. Không chữ nào sát mép dưới 60px.
8. Nhân vật và đồ vật chính chiếm ít nhất một phần ba chiều cao khung.

## Không làm
- Không chép câu chữ, bố cục, hình ẩn dụ của reel mẫu: chỉ học cấu trúc và nhịp.
- Không bịa số liệu, trích dẫn hay chuyện cá nhân. Chỗ cần chuyện thật ghi `[ĐIỀN: …]`.
- Không để watermark hay tên kênh khác trong hình.

Lề an toàn: khi render MP4 máy tự thu khung về 88% vào giữa, nên cứ vẽ kín khung 1080×1920. Nội dung quan trọng nằm trên y 1600 và tránh góc phải dưới (x > 930, y > 1000).

# Đăng 2 nơi: Facebook Reels + YouTube Shorts (chuẩn chung của Growth Engine)

Một reel dựng một lần, đăng được cả hai nơi. File này là luật chung cho mọi dự án; luật riêng của dự án (concept, spec, định hướng) vẫn thắng khi nói cụ thể hơn.

## 1. Lề an toàn (tự động khi render MP4)
- Số đo trên iPhone màn 393×852, quy về khung 1080×1920:
  - App phóng video 9:16 cho kín chiều cao nên cắt khoảng 60px mỗi mép trái, phải.
  - y < 225: thanh trên của app đè (chữ "Reels", nút quay lại, tìm kiếm).
  - y > 1650: tên kênh, nút Theo dõi / Đăng ký, caption đè.
  - Cột phải x > 885 từ y 1050 trở xuống: nút thích, bình luận, chia sẻ, lưu.
- Cách xử lý đã chốt: KHÔNG chừa lề trong film.html. Lúc ghép MP4 máy tự thu cả khung về 88% vào giữa, đẩy xuống dưới thanh trên của app, phần hở lấp bằng chính khung hình làm nhoè (`tools/studio.py` → `render`, chỉnh ở `project.json → render.safe`, 0 = tắt).
- Việc của người viết film.html:
  - Vẽ kín khung 1080×1920 theo bố cục của dự án, không tự thu nhỏ hay chừa thêm lề.
  - Chữ, số, mặt nhân vật quan trọng không đặt ở góc phải dưới (x > 930 và y > 1000) và không đặt dưới y 1600. Nền, mặt đất, hình trang trí thì được.
  - Phụ đề nằm dưới, y ≤ 1560, canh giữa.
- Kiểm tra: mở reel ở "view lướt", chọn Facebook hoặc YouTube, bật "📐 Vùng an toàn" (chỗ tô đỏ là bị app che). "👁 Ẩn giao diện" để xem trọn khung.
- Bản xem HTML (chưa render) chưa có lề; chỉ MP4 mới có.

## 2. Bộ đăng (tab "📤 Bộ đăng" ở reel đã có MP4)
- Tiêu đề: ≤ 60 ký tự, từ khoá chính ở nửa đầu, không hashtag, không giật tít sai nội dung.
- Mô tả: 2–4 câu, câu đầu chứa từ khoá chính, kết bằng một câu hỏi mở. Không link, không mồi tương tác.
- Tag: 10 tag đứng đầu Pattern Viral của dự án BẮT BUỘC có đủ ở cả hai nơi (code tự chèn, không phụ thuộc máy viết); máy chỉ viết thêm 6–10 tag riêng của bài. Dự án chưa có số liệu view thì lấy từ khoá trong Kế hoạch nội dung.
  - Facebook: hashtag nằm ngay trong tiêu đề (10 tag đứng đầu + tối đa 3 tag riêng), viết liền không dấu.
  - YouTube: tiêu đề không hashtag; tag dán vào ô Tags, không có #, cách nhau dấu phẩy, tổng ≤ 480 ký tự.
- `caption.txt` của reel vẫn KHÔNG có hashtag; hashtag chỉ nằm ở tiêu đề Facebook do Bộ đăng ghép.
- Lưu ở `data/clone/<key>/publish.json`. Sửa tiêu đề hoặc mô tả thì hai nơi tự cập nhật.

## 3. Âm thanh và giọng đọc theo thứ reel đang có
- Có video mẫu, có lời nói gốc: soát lời gốc rồi máy đọc lại (prompt `voice.md`).
- Không có lời gốc (bài từ Kế hoạch nội dung, hoặc reel mẫu chỉ có nhạc): máy tự viết lời theo film.html, mỗi cảnh một câu, đọc kịp trong cảnh (prompt `voice_film.md`).
- Không có tiếng gốc thì không có lựa chọn "100% audio reel gốc". Nhạc của kênh khác thường có bản quyền: đăng thật nên dùng nhạc code hoặc nhạc trong thư viện của nền tảng.
- Mỗi câu máy đọc đều được Whisper chấm lại; câu bị gắn cờ phải nghe lại trước khi đăng.

## 4. Trước khi bấm đăng
1. Xem ở cả hai chế độ Facebook và YouTube, bật Vùng an toàn: không chữ nào dưới vùng đỏ.
2. Nghe hết một lượt có tiếng.
3. Bộ đăng báo "Khớp 10/10 tag đứng đầu".
4. Không watermark, không tên kênh nguồn; nội dung đã viết lại, không chép chữ và hình của reel mẫu.
5. Đăng xong bấm "✓ Đã set-up lên fanpage" để khỏi đăng trùng.

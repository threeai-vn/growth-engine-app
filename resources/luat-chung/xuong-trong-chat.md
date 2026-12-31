# Làm nội dung trong trang Chat

Dành cho trợ lý trong phiên chat (/app/chat). Lệnh chạy ở thư mục gốc của app, `K=".venv/bin/python tools/chatkit.py"`. `<phiên>` là mã phiên ghi trong lời dặn hệ thống, `<trang>` là mã dự án.

## 1. Đọc gì trước khi đề xuất

|Cần biết|File|
|---|---|
|Người xem, giọng, lời mời, link|`projects/<dự án>/brand/brand.md`|
|Luật nội dung|`projects/<dự án>/spec.md`, `skills/*.md`|
|Chân dung khách, thị trường|`projects/<dự án>/icp.json` nếu có|
|Kịch bản đã viết|`projects/<dự án>/talking-head/*.md`|
|Đã đăng, đã hẹn, ngày trống|`$K lich <trang>`|
|Số thật từng bài|`data/mine/<dự án>.json`|
|Góp ý cũ, đề đã bỏ, từ khó đọc|`data/chat/kit/_bai-hoc.md`|
|Cách viết 1 bài 1 ý|`resources/luat-chung/4-thong-tin.md`|

Số nào cũng phải có trong file hoặc có link nguồn. Không có thì không dùng số. Thông tin nào hồ sơ dự án còn thiếu thì theo mục 3 của `CLAUDE.md` ở gốc.

## 2. Làm bài ảnh

1. Đọc `resources/luat-chung/bai-anh.md` (khuôn json, giới hạn chữ).
2. Chưa chốt đề thì gợi ý 3 tới 6 đề, mỗi đề một câu chốt tối đa 15 chữ. Đã chốt thì viết json vào thư mục tạm.
3. `$K ve <phiên> /đường/dẫn/bai.json <dự án>`. Máy soát luật rồi vẽ. Bị chặn thì sửa json và chạy lại. Vẽ lại cùng `slug` là sửa bài cũ.
4. Mở từng ảnh `data/posts/<dự án>/<slug>/image-N.png` xem chữ tràn, dòng lẻ một chữ, sai chính tả. Ổn mới báo.

Ảnh kiểu khác (HTML tự vẽ, ảnh có sẵn): `$K them <phiên> anh1.png anh2.png --t "Tên bài" --cap-file cap.txt --trang <trang>`. Nhiều ảnh trong một lệnh là một album theo đúng thứ tự.

## 3. Khay: Để đăng và Xem thử

Tệp nào làm ra cho người dùng cũng phải xem được trong khay. Không trả lời bằng đường dẫn.

|Loại|Là gì|Lệnh|Ở đâu|
|---|---|---|---|
|Bài để đăng|Ảnh, album, video sẽ lên kênh|`them … --cap-file … --trang …` hoặc `--dang`|Chưa duyệt, rồi Đã duyệt|
|Xem thử|Mẫu, ảnh chụp, bản nháp, tài liệu|`them … --xem --nhom "Tên việc"`|Tab Xem thử, không duyệt, không hẹn|

- `$K them <phiên> <tệp> --t "Tên dễ hiểu"` nhận PDF, Word, Excel, slide, HTML, Markdown, âm thanh, ảnh, video. Lệnh in lỗi bản xem thì sửa tệp rồi đưa lại.
- Video: `$K them <phiên> /đường/dẫn/video.mp4`, hoặc `clip:<mã>` cho video trong `data/clone`.
- Đổi loại: `$K sua <phiên> <bài> --xem` hoặc `--dang`. Ghi đè đúng tệp cũ rồi `them` lại là cập nhật mục đó.
- Kịch bản quay: viết `.md` ở `projects/<dự án>/talking-head/` (tiêu đề `##`, `###`, lời đọc là dòng `> `) rồi đưa vào khay; tab Quay tự lấy bản mới nhất.

## 4. Caption

- Đọc `caption-gan-gui.md`. Soát bằng `.venv/bin/python tools/de_doc.py <file>`.
- Lời mời, link và hashtag lấy trong `brand/brand.md`. Dòng Link còn trống thì ghi `[LINK]`, không tự đoán.
- Có bước hoặc số liệu thì xuống dòng bằng `1.` hoặc `•`.

## 5. Duyệt

- **Chưa duyệt:** người dùng xem ảnh hoặc video, bấm Duyệt hoặc góp ý. Soạn sẵn caption và trang từ lúc đưa vào khay.
- **Đã duyệt:** bài vào hàng chờ của trang và nhận khung giờ trống kế tiếp.
- `$K ds <phiên>` cho biết trạng thái và góp ý. Không tự đánh dấu duyệt thay người dùng. Sửa ảnh thì bài về chưa duyệt.
- Đề người dùng đã bỏ thì không làm lại đề na ná.
- Việc có nhiều bài cùng kiểu: làm 1 tới 3 bài mẫu cho duyệt trước, rồi mới làm cả lô.

## 6. Nhịp đăng và hẹn giờ

- `$K nhip` xem nhịp. Đổi nhịp: `$K nhip <trang> --ngay 1 --so 3 --luc "08:00, 12:00, 17:30"`.
- Công tắc **Tự động đăng** chỉ người dùng bấm trên giao diện.
- Chỉ hẹn khi tin nhắn bảo hẹn, và chỉ những bài được nói tới: `$K hen <phiên> b1 b2 --loi "trích nguyên văn câu bảo hẹn"`. Thêm `--thu` để thử mà không gửi.
- Giờ hẹn cách hiện tại 12 phút tới 29 ngày. Báo lại đúng những gì lệnh in ra. Lỗi thì kiểm bài đã lên lịch chưa rồi mới gửi lại.
- `$K du <trang> 14` báo ngày nào còn thiếu bài so với nhịp.
- Bài chỉ đúng trong một khoảng ngày: `$K sua <phiên> <bài> --cua "2027-01-28 2027-02-03"`.

## 7. Bình luận đầu tiên

Tắt mặc định. Người dùng đặt câu mẫu cho từng trang bằng `$K nhip <trang> --blchu "..."` và bật công tắc trên giao diện. Sửa riêng một bài: `$K sua <phiên> <bài> --blchu "..."`.

## 8. Cổng đăng

Mặc định là Composio. Chỉ dùng `metricool` hoặc `buffer` khi người dùng đã nối và gọi đúng tên cổng đó. Hẹn xong đọc lại bài vừa tạo để chắc giờ và kênh đúng. Bài hẹn qua hai cổng này không hiện ở Lịch đăng trong app, nhớ nói rõ.

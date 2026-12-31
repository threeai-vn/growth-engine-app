# Quy trình · Long form tham chiếu

Khuôn chung của Growth Engine cho định dạng `long`. Dự án sửa bản riêng trong `skills/quy-trinh-long.md`; khuôn gốc ở `tools/workflows/long.md`. Các bước dưới đây khớp thanh bước trên tool (`tools/formats.py`).

Mỗi tháng chọn một video dài của kênh tham chiếu, mổ xẻ cấu trúc và kỹ thuật, ra bản nháp kịch bản để anh quay.

## 1 · Cố định
- Chỉ tải bản chất lượng thấp, đủ để mổ xẻ.
- Mổ xẻ chỉ rút cấu trúc và kỹ thuật, không chép lời hay hình.
- Bản nháp kể lại nội dung video tham chiếu bằng tiếng Việt; trải nghiệm, kết quả, thu nhập của tác giả gốc không kể như của chủ kênh mình; chỗ cần kiểm đánh dấu `[KIỂM: …]`, chỗ anh điền đánh dấu `[ĐIỀN: …]`.
- Không tìm cách vượt kiểm tra bot của YouTube.
- Kịch bản theo `skills/killer-script.md`.
- 5 giây đầu phải khớp ảnh bìa (cùng bố cục, cụm chủ thể, chữ, ô tròn chi tiết): `skills/mo-dau-khop-bia.md`. Bìa và mở đầu là một cặp, duyệt cùng nhau.

## 2 · Đổi theo từng sản phẩm
- Video tham chiếu của tháng.
- Góc của anh, ví dụ và số liệu của chính anh.
- Ảnh bìa, tiêu đề.

## 3 · Thứ tự bước
| # | Bước | Ra cái gì | Ai chốt | Trang |
|---|---|---|---|---|
| 1 | Quét kênh | top video, video mới của kênh tham chiếu | máy | `long.html` |
| 2 | Chọn video | 1 video tham chiếu mỗi tháng | anh | `long.html` |
| 3 | Tải bản thấp | file chất lượng thấp để mổ xẻ | máy | `long.html` |
| 4 | Mổ xẻ | cấu trúc, kỹ thuật dựng, ảnh bìa | máy | `long.html` |
| 5 | Nháp kịch bản | bản nháp tiếng Việt có ô [KIỂM] [ĐIỀN] | anh sửa | `long.html` |
| 6 | Quay + dựng | video của anh (ngoài tool) | anh | `long.html` |

## 4 · Bài học
- Quét dày thì YouTube đòi đăng nhập; tool đọc cookie Chrome khi anh đã cho phép (`data/yt_login.json`).

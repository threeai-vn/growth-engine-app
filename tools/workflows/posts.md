# Quy trình · Bài ảnh Facebook

Khuôn chung của Growth Engine cho định dạng `posts`. Dự án sửa bản riêng trong `skills/quy-trinh-posts.md`; khuôn gốc ở `tools/workflows/posts.md`. Các bước dưới đây khớp thanh bước trên tool (`tools/formats.py`).

Lấy bài ảnh đối thủ đang nhiều tương tác làm mẫu loại bài, viết lại cùng chủ đề theo phong cách hình của dự án, tải về và đăng tay.

## 1 · Cố định
- Không chép tên, logo, lời giới thiệu, link của đối thủ.
- Bài tối đa 4 ảnh; caption theo khuôn trong `skills/facebook-post.md`.
- Đăng lên Facebook là thao tác tay; tool chỉ xuất thư mục ảnh + caption và ghi trạng thái đã đăng.
- Bài đối thủ đã xoá thì lần quét sau không đưa lại.

## 2 · Đổi theo từng sản phẩm
- Bài mẫu và loại bài (tài liệu nhiều trang, từ của ngày, đố, danh sách).
- Nội dung từng trang.
- Góp ý sửa của anh cho bài đã clone.

## 3 · Thứ tự bước
| # | Bước | Ra cái gì | Ai chốt | Trang |
|---|---|---|---|---|
| 1 | Quét bài đối thủ | bài ảnh kèm số tương tác | máy | `posts.html` |
| 2 | Chọn bài | 1 bài mẫu | anh | `posts.html` |
| 3 | Clone | bộ ảnh + caption theo phong cách dự án | máy | `posts.html` |
| 4 | Sửa theo góp ý | bản đã sửa | anh duyệt | `posts.html` |
| 5 | Tải + chép caption | thư mục ảnh trong Downloads | anh | `posts.html` |
| 6 | Đăng + đánh dấu | bài đã đăng (đăng tay) | anh | `posts.html` |

## 4 · Bài học
- Tải lên hàng loạt của Meta chỉ dành cho reel, một Trang, không cho Instagram (xem `skills/facebook-bulk.md`).

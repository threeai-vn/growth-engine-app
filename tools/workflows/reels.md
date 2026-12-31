# Quy trình · Video ngắn theo mẫu

Khuôn chung của Growth Engine cho định dạng `reels`. Dự án sửa bản riêng trong `skills/quy-trinh-reels.md`; khuôn gốc ở `tools/workflows/reels.md`. Các bước dưới đây khớp thanh bước trên tool (`tools/formats.py`).

Lấy reel đối thủ đang vượt trội làm mẫu cấu trúc, viết lại theo concept của dự án, dựng bằng code, đăng tay.

## 1 · Cố định
- Mỗi link reel mẫu = một video riêng, không gộp.
- Chỉ lấy câu hỏi và cấu trúc của reel gốc; không chép câu chữ, bố cục, hình, tên kênh, watermark, lời kêu gọi "Follow".
- Hình vẽ bằng code theo thư viện vẽ của dự án (`film.lib` trong project.json), khung dọc 9:16, lề an toàn theo `skills/dang-facebook-youtube.md`.
- Xếp hạng reel theo lượt xem ÷ trung vị của chính kênh đó, không theo lượt xem thô.
- Âm lượng −14 LUFS.

- Dự án có `brand/identity.json` (rút ở trang Bộ nhận diện) thì concept hình, giọng điệu, điều tránh và bảng màu trong đó được tự đưa vào prompt lên ý tưởng và prompt dựng. Bảng màu là bắt buộc với dự án dùng bộ vẽ chung `lib.js`; dự án có bộ vẽ riêng thì bộ vẽ quyết định màu.

## 2 · Đổi theo từng sản phẩm
- Reel mẫu và lý do nó vượt trội.
- Chủ đề, lời, ví dụ: viết mới theo concept của dự án (`skills/concept.md` hoặc `project.json → concept`).
- Giọng đọc, nhạc: theo `project.json → voice`, `render`.

## 3 · Thứ tự bước
| # | Bước | Ra cái gì | Ai chốt | Trang |
|---|---|---|---|---|
| 1 | Chọn mẫu | 1 video đối thủ làm mẫu (máy quét sẵn, xếp theo mức viral) | anh chọn | Video ngắn · tab ① Mẫu chưa dựng |
| 2 | Dựng | bản của mình theo mẫu hoặc biến tấu, có giọng đọc (máy tự đọc mẫu, viết lại theo concept, dựng, xuất video) | máy dựng | Video ngắn · tab ② Đã dựng |
| 3 | Duyệt | video đã qua máy soát lề, chữ, giọng, âm lượng; anh nghe, góp ý hoặc duyệt | anh duyệt | Video ngắn · tab ③ Chờ duyệt |
| 4 | Đăng | video + caption + bộ đăng FB/YouTube; anh đăng tay rồi đánh dấu đã đăng | anh đăng | Video ngắn · tab ④ Chờ đăng |

## 4 · Bài học
- Reel đối thủ đã xoá thì lần quét sau không đưa lại.
- Video đối thủ chỉ tải cho dự án cần bóc nội dung để clone; không tải bản dài chất lượng cao.
- Meta giảm phân phối bản chép và bản sửa nhẹ; YouTube không bật kiếm tiền cho nội dung dùng lại không biến đổi đáng kể.

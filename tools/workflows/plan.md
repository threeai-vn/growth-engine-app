# Quy trình · Kế hoạch nội dung

Khuôn chung của Growth Engine cho định dạng `plan`. Dự án sửa bản riêng trong `skills/quy-trinh-plan.md`; khuôn gốc ở `tools/workflows/plan.md`. Các bước dưới đây khớp thanh bước trên tool (`tools/formats.py`).

Đi từ GTM và trụ cột nội dung ra ý tưởng, chọn và xếp lịch, rồi dựng nhanh qua luồng Reels.

## 1 · Cố định
- Mọi ý tưởng thuộc một trụ cột có trong `gtm.md`; tỉ lệ trụ cột theo GTM.
- Người duyệt ở ba điểm: đề tài, kịch bản, bản dựng cuối.
- Giọng điệu, điều cấm, CTA theo bản GTM mới nhất; tài liệu vênh nhau thì ưu tiên bản mới nhất và ghi rõ.

- Dự án có `brand/identity.json` (rút ở trang Bộ nhận diện) thì concept hình, giọng điệu, điều tránh và bảng màu trong đó được tự đưa vào prompt lên ý tưởng và prompt dựng. Bảng màu là bắt buộc với dự án dùng bộ vẽ chung `lib.js`; dự án có bộ vẽ riêng thì bộ vẽ quyết định màu.

- Trang Kế hoạch chia 3 lớp: **Định hướng** (nội dung, `gtm.md`), **Định dạng bài** (cấu trúc kể, khai ở `project.json → formats`, dự án mượn concept thì mượn luôn định dạng của dự án gốc), **Nhận diện** (màu, phông, nhân vật của riêng dự án). Mỗi bài gắn một định dạng (`dinh_dang`); khi dựng, máy giữ cấu trúc của định dạng và thay vỏ theo nhận diện. Dự án có bộ vẽ riêng chọn được "Màu theo bộ vẽ" hay "Màu theo bộ nhận diện" (`project.json → brand_mode`).
- Định hướng chỉ là một đường link thì máy không đọc được gì: trang sẽ cảnh báo.

## 2 · Đổi theo từng sản phẩm
- Giai đoạn GTM hiện tại và mục tiêu tuần.
- Danh sách ý, thứ tự đăng.
- Số liệu kênh của mình tuần trước (trang Kênh của mình).

## 3 · Thứ tự bước
| # | Bước | Ra cái gì | Ai chốt | Trang |
|---|---|---|---|---|
| 1 | GTM + trụ cột | gtm.md: khách, vấn đề, trụ cột nội dung | anh | `plan.html` |
| 2 | Ý tưởng | danh sách ý theo trụ cột | máy đề xuất | `plan.html` |
| 3 | Chọn + xếp lịch | plan.json | anh | `plan.html` |
| 4 | Dựng nhanh | reel từ ý tưởng (chuyển sang luồng Reels) | máy | `index.html` |
| 5 | Xem lại số | ý nào chạy, ý nào bỏ | anh | `mine.html` |

## 4 · Bài học
- Chưa chốt giá thì không nêu giá trong nội dung.
- Không dùng mồi tương tác kiểu "bình luận chữ X" nếu GTM cấm.

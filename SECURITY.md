# Bảo mật

## Báo lỗ hổng

**Đừng mở issue công khai.** Gửi qua [biểu mẫu báo cáo riêng tư](https://github.com/threeai-vn/growth-engine-app/security/advisories/new); chỉ người quản trị repo đọc được. Reports in English are welcome.

Nên có: phiên bản (`git rev-parse --short HEAD`), các bước làm lại, và kẻ tấn công làm được gì. Che khoá API, cookie và dữ liệu riêng trước khi gửi.

Chúng tôi trao đổi trong chính báo cáo đó, sửa xong mới công bố, và ghi tên bạn nếu bạn muốn. Hiện chưa có tiền thưởng.

## Phiên bản được hỗ trợ

Chỉ bản mới nhất trên nhánh `main`. Cập nhật bằng `git pull` trước khi báo.

## Phạm vi

App chạy trên máy người dùng, nghe ở `127.0.0.1:8765`, và Claude trong app được sửa file, chạy lệnh mà không hỏi từng lần. Đó là thiết kế, đã nói trong [README](README.md#dữ-liệu-và-quyền-trên-máy).

Thuộc phạm vi, ví dụ:

- Trang web lạ hoặc máy khác trong mạng gọi được máy chủ của app.
- Đọc, ghi file ngoài chỗ cho phép qua API của app.
- Lộ khoá, cookie, phiên đăng nhập hoặc dữ liệu trong `data/`.
- Nội dung app tự tải về (trang, video, bình luận) khiến Claude chạy lệnh ngoài ý người dùng.
- Bài tự đăng lên kênh khi chưa duyệt.

Không thuộc phạm vi: người dùng tự dán lệnh độc vào chat, máy đã bị chiếm quyền, lỗ hổng trong dịch vụ của bên khác (báo thẳng cho họ).

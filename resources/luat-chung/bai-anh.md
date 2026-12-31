# Bài ảnh

Máy vẽ ảnh 1080×1350 từ một file json. Màu và logo lấy từ `projects/<dự án>/brand/`, chưa có thì dùng màu mặc định.

```json
{"slug": "ten-bai-khong-dau", "title": "Tên hiện trong khay", "series": "Tên chuyên mục (không bắt buộc)",
 "caption": "Chữ đi kèm bài đăng",
 "slides": [
  {"type": "cover", "kicker": "Mẹo nhỏ", "head": "Ba việc làm *trước khi quay*", "sub": "Mất chừng năm phút"},
  {"type": "list", "head": "Chuẩn bị", "items": [{"t": "Dọn nền", "d": "Bỏ thứ kéo mắt khỏi mặt bạn"}, {"t": "Thử tiếng", "d": "Thu 10 giây rồi nghe lại"}]},
  {"type": "cta", "head": "Lưu lại cho lần quay tới", "btn": "Lưu bài này"}
 ]}
```

|Trang|Dùng khi|Cần|
|---|---|---|
|`cover`|Mở album|`head`, có thể thêm `kicker`, `sub`|
|`text`|Giải thích một ý|`head`, `body` (danh sách đoạn), có thể thêm `big`|
|`list`|2 tới 4 việc hoặc ý|`items`: `t`, `d`|
|`stat`|So sánh số|`items`: `t`, `v` là số; `unit`; bắt buộc `src`|
|`quote`|Một câu đứng riêng|`head`, `sub`|
|`cta`|Trang cuối|`head`, `btn`|

- Một bài một ý. Một ảnh là một trang; album tối đa 10 trang, trang 1 là `cover`.
- `*chữ*` là chỗ nhấn, mỗi trang một chỗ.
- Tối đa: `head` 14 chữ, `sub` 20, `take` 18, tên mục 7, mô tả mục 14, thân 45. Phần giải thích để ở caption.
- Vẽ lại cùng `slug` là sửa bài cũ. Vẽ xong mở từng ảnh xem lại rồi mới báo.

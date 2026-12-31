# Cổng soát bản cắt · mọi video nói

Chưa qua cổng thì không gửi người dùng xem, không render, không đưa vào Chờ đăng, không hẹn giờ.

```bash
.venv/bin/python tools/soat_cat.py <data.json>             # bản dài
.venv/bin/python tools/soat_cat.py <data.json> --reel 2    # từng reel
.venv/bin/python tools/soat_cat.py <clip.mp4> --noi 12.4,30.1   # clip đã cắt, chưa phủ hình; --noi là giây các mối nối
```

Chạy lại sau mỗi lần sửa bảng cắt. ✗ là phải sửa. ? là phải tự nhìn khung và nghe lại, để nguyên thì ghi lý do.

|Lỗi|Cách tìm|Cách sửa|
|---|---|---|
|Cụp mặt, tay che miệng, nhắm mắt lâu, liếc đi rồi ngưng|máy quét mặt và tay|bỏ khoảng đó, vào ngay trước tiếng đầu của câu|
|Cười hoặc nhắm mắt lúc không nói|máy quét mọi quãng lặng|như trên|
|Khựng giữa câu từ 0,9 giây|máy|chừa 0,15 tới 0,35 giây|
|Nói lặp, nói lại|máy: chữ bị kéo dài bất thường|bỏ lần 1, giữ lần sau trôi hơn|
|Mẩu chữ của đoạn khác dính ở mối nối|đọc lời quanh từng mối nối|mép đoạn trùng nhát cắt của bản dài|
|Câu mất vế|đọc liền lời cả bài|đưa vế trước vào, hoặc bỏ cả câu|
|Hai khuôn mặt mờ chồng|nhìn ảnh mối nối|cắt thẳng, mờ chéo chỉ dùng cho thẻ chữ|
|Thẻ trống đứng chờ|xem 1 khung mỗi 3 giây|mục chưa nói tới hiện mờ, nói tới thì rõ|
|Giọng chỉ nghe ở một tai|`tools/mic.py kiem <video>`|`tools/mic.py sua <bản thu gốc>` rồi dựng lại|

Bản chép lời trông sạch không có nghĩa là sạch: Whisper tự gộp hai lần nói vấp thành một câu và bỏ ậm ừ. Dấu hiệu là một chữ dài hơn 1 giây.

Sửa ở bảng cắt của bản dài để mọi reel cắt từ nó cùng hết lỗi. Một lỗi được báo thì soát lại cả bài với đúng loại lỗi đó. Phát hiện lỗi ở bản đã hẹn đăng thì kiểm lịch thật trên nền tảng và báo người dùng ngay.

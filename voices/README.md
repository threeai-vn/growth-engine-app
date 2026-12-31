# Giọng clone cho máy đọc OmniVoice (local)

Mỗi giọng là 1 thư mục `voices/<mã>/`:
- `name.txt`: tên hiện trong ⚙ Quản lý.
- `ref.wav` + `ref.txt`: mẫu gốc (10–20 giây, 1 người nói, sạch tiếng ồn; ref.txt đúng nguyên văn lời trong ref.wav). Dùng khi chưa có mẫu thu nào.
- `cau-nen-thu.md`: các câu nên thu (câu có chữ tiếng Anh máy đọc sai) và cách thu.
- `thu-am/`: THẢ FILE THU ÂM VÀO ĐÂY. Máy tự nạp ở lần đọc kế tiếp.
- `mau/`: máy tự tạo từ `thu-am/` (wav 24 kHz đã cắt lặng, cân âm lượng + file .txt lời). Sửa lời sai thì sửa file .txt ở đây.

Cách máy dùng mẫu: mỗi câu cần đọc được ghép với mẫu có nhiều chữ trùng nhất (để chữ khó như "AI Agent", "sổ tay shop", số đếm được đọc theo đúng cách bạn đọc); câu không trùng mẫu nào dùng mẫu chính `00…` (không trộn với `ref.wav`: hai bản thu khác micro nghe như hai giọng); chưa có mẫu thu nào mới dùng `ref.wav`. Đây là clone theo mẫu, không huấn luyện lại mô hình.

`voices/cach-doc.txt`: bảng "chữ = cách viết để máy đọc đúng" (vd `LLM = L L M`), áp dụng cho mọi giọng; thêm `voices/<mã>/cach-doc.txt` nếu cần riêng.

Kiểm tra mẫu: `.venv/bin/python tools/voice_samples.py <mã>`.
Chỉ thêm giọng của chính bạn hoặc của người đã đồng ý cho dùng giọng.

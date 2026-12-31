# Khung thư mục một dự án

Mỗi kênh là một thư mục `projects/<mã>/`. Tạo bằng nút **+** ở thanh bên của app, hoặc:

```
.venv/bin/python tools/new_project.py <mã> "<tên>" "<mô tả ngắn>"
```

| File, thư mục | Để gì |
|---|---|
| `project.json` | Tên, loại nội dung, giọng đọc, Trang Facebook và kênh YouTube đã nối |
| `spec.md`, `README.md` | Kênh làm gì, cho ai, chỗ để từng thứ |
| `brand/` | Hồ sơ kênh `brand.md`, logo, màu, phông |
| `competitors.txt` | Kênh tham khảo, mỗi dòng một link |
| `talking-head/` | Kịch bản quay, mỗi bài một file `.md`; ý chờ làm ở `backlog.md` |
| `skills/`, `prompts/` | Cách làm riêng của kênh, lời nhắc cho máy viết và máy dựng |
| `research/`, `giai-doan/` | Nghiên cứu người xem, kế hoạch từng giai đoạn |
| `quay/`, `tai-nguyen/` | Clip gốc, ảnh và tài liệu nguồn. `quay/` không lên git |
| `thanh-pham/` | Mọi thứ đã làm xong. Không lên git |

Cây thư mục khai ở `tools/khung.py`. Thiếu ngăn nào thì chạy `python3 tools/khung.py <mã>` để bù.

`kenh-cua-toi/` là dự án mặc định và là khuôn cho dự án mới, nên app không cho cất.

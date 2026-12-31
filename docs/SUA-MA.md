# Dành cho người sửa mã Growth Engine

```
./
├── Cài Growth Engine.command   bộ cài bấm đúp
├── radar, radar.py             lệnh chạy, bộ quét kênh
├── web/                        giao diện React: src/pages (1 file = 1 trang), src/shell, src/lib
├── tools/                      máy chủ, phiên chat, khay bài, máy dựng, giọng, soát, đăng
├── growth-engine/              các skill đi kèm app, đóng gói kiểu plugin Claude Code
├── projects/<mã>/              luật và nội dung từng dự án
├── resources/                  luật chung, từ điển, phông, nhạc, danh sách gói cài (goi/)
├── remotion/                   mã dựng video
├── voices/ library/            mẫu giọng, tài liệu ngách
├── docs/                       hướng dẫn, ảnh README
└── data/                       dữ liệu sinh ra, KHÔNG lên git
```

Có hai đường chạy, đều qua máy chủ Python ở cổng 8765, đều tách khỏi máy chủ nên khởi động lại không mất việc:

- **Phiên chat:** `tools/chat.py` chạy Claude Code, Claude gọi các công cụ trong `tools/`, thành phẩm vào khay qua `tools/chatkit.py`.
- **Nút bấm trên trang:** ghi việc vào `data/.queue/`, thợ `tools/worker.py` làm lần lượt.

| Muốn sửa | Ở đâu | Sau khi sửa |
|---|---|---|
| Giao diện | `web/src` | Không cần gì, tự nạp lại |
| Thêm trang | `web/src/pages/<tên>.jsx`, `ready.json`, `lib/terms.js` | Không cần gì |
| Màu | token `--v-*` trong `web/src/theme.css` | Không viết mã màu cứng trong trang |
| Máy chủ | `tools/*.py` | `launchctl kickstart -k gui/$(id -u)/com.growthengine.serve` |
| Thợ, hàng chờ | `worker.py`, `jobs.py` | Không cần gì, thợ tự nạp lại |
| Menu `/`: nhóm, tên hiện, câu gợi ý | `tools/chatskill.json` | Không cần gì |
| Skill đi kèm app | `growth-engine/skills/<tên>/SKILL.md` | `claude plugin validate growth-engine` |
| Claude của người dùng biết gì về app, cư xử sao khi dự án thiếu hồ sơ | `CLAUDE.md` ở gốc | Không cần gì, mỗi lượt chat đọc lại |
| Mục nào tính là thiếu trong hồ sơ dự án | `kiem()` trong `tools/hoso.py` | `launchctl kickstart …` như trên |
| Bộ cài | mục `GOI` trong `tools/caidat.py` | Mở `/app/batdau?thu=1` để xem như máy mới |
| Khung thư mục dự án | `tools/khung.py` | `python3 tools/khung.py <mã>` để bù thư mục thiếu |
| AI được dùng | `SHOW` trong `tools/aiconnect.py` | Hiện chỉ bật Claude. GPT và Gemini đang ẩn |

**Không có trên GitHub:** thư mục `data/`, clip quay, video thành phẩm, phần lớn ảnh trong dự án và mẫu giọng. Muốn giữ thì sao lưu riêng.

## Tài liệu khác

- [Khung thư mục một dự án](../projects/README.md) · [Luật làm nội dung trong chat](../resources/luat-chung/xuong-trong-chat.md)
- [Thêm hoặc sửa skill](../growth-engine/CONTRIBUTING.md)

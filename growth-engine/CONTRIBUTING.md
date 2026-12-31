# Thêm hoặc sửa skill

```
growth-engine/
├── .claude-plugin/          plugin.json (tên, phiên bản), marketplace.json
├── skills/<tên>/
│   ├── SKILL.md             hướng dẫn Claude đọc
│   ├── scripts/             máy soát, máy lấy số
│   └── references/          khuôn chi tiết, chỉ mở khi cần
├── references/benchmarks.md số liệu chung, gom từ dữ liệu công khai
└── templates/brand.md       mẫu hồ sơ kênh
```

**Đặt tên**
- Skill: `động-từ-kết-quả` bằng tiếng Anh, chữ thường, 2 tới 3 từ. Không đưa tên kênh, tên người, phiên bản hay tên phương pháp vào.
- Chuỗi gọi nhiều skill: mở đầu bằng `run-` hoặc `study-`.
- Thứ gì riêng của một kênh thì vào `brand.md`, không viết vào skill.

**Thêm một skill**
1. Tạo `skills/<tên>/SKILL.md`. Phần `description` ghi cả câu người dùng hay nói, tiếng Việt và tiếng Anh, vì Claude dựa vào đó để chọn skill.
2. Việc nào đếm được thì viết thành script soát, đừng để AI tự chấm.
3. Tăng `version` trong `plugin.json`, chạy `claude plugin validate .`
4. Thêm tên tiếng Việt và nhóm vào `tools/chatskill.json`. Quên bước này thì skill vẫn hiện, nằm ở nhóm "Mới".

**Menu `/` trong chat:** `tools/chatskill.py` đổi `/pick-topic` thành `/growth-engine:pick-topic` và luôn đặt lệnh ở đầu tin, vì Claude chỉ nhận lệnh ở vị trí đó. Trang giải nghĩa nằm ở `web/src/pages/growth.jsx`. Đổi cách chạy thì sửa cả trang đó lẫn file này.

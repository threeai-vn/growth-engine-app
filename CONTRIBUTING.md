# Đóng góp cho Growth Engine

Cảm ơn bạn đã muốn giúp. Issues and pull requests in English are welcome too.

## Chọn đúng chỗ

| Bạn có | Đi đâu |
|---|---|
| Câu hỏi cách dùng, ý tưởng còn mơ hồ | [Discussions](https://github.com/threeai-vn/growth-engine-app/discussions) |
| Lỗi làm lại được, đề xuất rõ ràng | [Issue](https://github.com/threeai-vn/growth-engine-app/issues/new/choose) |
| Lỗ hổng bảo mật | [Báo riêng](SECURITY.md), đừng mở issue |
| Nhu cầu dùng thương mại | [Issue xin phép](https://github.com/threeai-vn/growth-engine-app/issues/new?template=commercial-license.yml) |

Sửa lỗi nhỏ, lỗi chính tả thì gửi thẳng pull request. Tính năng mới hoặc thay đổi lớn thì mở issue trước, để không ai mất công làm thứ không gộp được.

## Sửa mã

1. Fork repo, tạo nhánh từ `main`.
2. Cài app theo [README](README.md#cài-đặt), rồi đọc [docs/SUA-MA.md](docs/SUA-MA.md) để biết phần nào nằm ở đâu. Thêm skill thì đọc [growth-engine/CONTRIBUTING.md](growth-engine/CONTRIBUTING.md).
3. Mỗi pull request làm một việc.
4. Chạy phần kiểm ứng với chỗ bạn sửa. CI chạy lại đúng các lệnh này:

| Sửa ở | Lệnh |
|---|---|
| `web/` | `npm ci --prefix web && npm ci --prefix remotion && npm run build --prefix web` |
| `remotion/` | `npm ci --prefix remotion && npm run lint --prefix remotion` |
| `radar.py`, `tools/`, `growth-engine/` | `uvx ruff@0.14.10 check --select E9,F63,F7,F82 radar.py tools growth-engine` |
| `Cài Growth Engine.command` | `zsh -n "Cài Growth Engine.command"` |
| Skill | `claude plugin validate growth-engine` |

Tiêu đề pull request theo [Conventional Commits](https://www.conventionalcommits.org/), bằng tiếng Anh: `feat: ...`, `fix: ...`, `docs: ...`. Pull request được gộp kiểu squash, nên tiêu đề này thành commit trên `main`.

## Không đưa lên repo

- Khoá API, cookie, phiên đăng nhập, dữ liệu trong `data/`.
- Giọng, mặt, clip của người khác khi họ chưa đồng ý.
- Phông, nhạc, ảnh, mã không rõ giấy phép. Thêm thứ của bên khác thì ghi nguồn và giấy phép vào [THIRD_PARTY.md](THIRD_PARTY.md).
- File chạy đã biên dịch mà không có mã nguồn đi kèm.

## Giấy phép của phần bạn đóng góp

Growth Engine là phần mềm *source-available*, không phải open source theo định nghĩa của OSI: ai cũng dùng cá nhân miễn phí, còn dùng thương mại thì ThreeAI cấp phép riêng.

Khi gửi pull request, bạn xác nhận:

1. Bạn là tác giả, hoặc có quyền gửi phần đóng góp đó.
2. Phần đóng góp được phát hành theo [giấy phép của repo](LICENSE).
3. Bạn cho ThreeAI quyền không độc quyền, vĩnh viễn, toàn cầu, miễn phí để dùng, sửa, phân phối và cấp phép lại phần đóng góp đó, kể cả trong giấy phép thương mại.

Bạn vẫn giữ bản quyền phần mình viết. Không đồng ý điểm 3 thì đừng gửi mã; báo lỗi và góp ý vẫn rất quý.

## Dành cho người duy trì

- Issue mới có nhãn `needs-triage`. Đọc xong thì gỡ nhãn, gắn loại phù hợp hoặc đóng kèm lý do.
- Gắn nhãn cho pull request trước khi gộp: ghi chú phát hành chia mục theo nhãn (`.github/release.yml`).
- Phát hành: `gh release create vX.Y.Z --generate-notes`, đánh số theo [SemVer](https://semver.org/lang/vi/).

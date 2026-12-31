<div align="center">

# Growth Engine

**Giao một câu, AI làm nội dung, bạn duyệt rồi mới đăng.**

Tìm ý, viết kịch bản, lồng tiếng, dựng video, làm ảnh, hẹn giờ và đọc số.<br>
Tất cả trong một khung chat, chạy trên máy Mac của bạn.

[![CI](https://github.com/threeai-vn/growth-engine-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/threeai-vn/growth-engine-app/actions/workflows/ci.yml)
![macOS](https://img.shields.io/badge/macOS-Apple%20Silicon-111?logo=apple)
![Claude Code](https://img.shields.io/badge/AI-Claude%20Code-d97757)
[![License](https://img.shields.io/badge/license-ch%E1%BB%89%20d%C3%B9ng%20c%C3%A1%20nh%C3%A2n-4527d9)](LICENSE)

<img src="docs/media/chat.jpg" width="100%" alt="Phiên chat bên trái, bài ảnh vừa làm xong nằm trong khay bên phải chờ duyệt">

</div>

> [!IMPORTANT]
> **Chỉ dùng cho cá nhân, phi thương mại.** Bạn được xem mã, cài, sửa và chia sẻ miễn phí cho mục đích học hỏi, sở thích, nghiên cứu.
> Dùng cho công ty, bán hàng hay làm cho khách thì cần xin phép riêng. Xem [Giấy phép](#giấy-phép).

**Mục lục:**
[Làm được gì](#làm-được-gì) ·
[Cần có gì](#cần-có-gì) ·
[Cài đặt](#cài-đặt) ·
[Mười phút đầu tiên](#mười-phút-đầu-tiên) ·
[Dùng hằng ngày](#dùng-hằng-ngày) ·
[Skill](#skill-gõ--trong-chat) ·
[Dữ liệu và quyền](#dữ-liệu-và-quyền-trên-máy) ·
[Cập nhật, tắt, gỡ](#cập-nhật-tắt-gỡ) ·
[Khi gặp lỗi](#khi-gặp-lỗi) ·
[Đóng góp](#đóng-góp) ·
[Giấy phép](#giấy-phép)

## Làm được gì

| Bạn muốn | Đi đường nào |
|---|---|
| Làm bài ảnh, video giọng AI | **Chat mới** → giao việc → duyệt trong khay |
| Quay video nói trước máy | **Kịch bản** → **Phòng tập nói**, hoặc quay ngay trong phiên chat rồi nhờ dựng |
| Học từ video đang nhiều người xem | Trong dự án: **Hồ sơ kênh** → Đối thủ, thêm kênh rồi quét |
| Phát trực tiếp YouTube, Facebook | **Bàn live**. Phần này cài riêng khi mở lần đầu |
| Làm podcast, clip karaoke dạy tiếng Trung | Trong dự án: **Thêm → Podcast**, hoặc **Video dài** |
| Xem bài đã đăng, đã hẹn, ngày còn trống | Trong dự án: **Lịch** |

Không có bài nào tự lên kênh khi bạn chưa duyệt.

<img src="docs/media/duyet.jpg" width="100%" alt="Trang Duyệt bài đăng: xem từng ảnh, đọc caption, góp ý hoặc duyệt bằng phím">

## Cần có gì

- **Máy Mac chip Apple**, M1 trở lên. Chưa chạy được trên Mac Intel, Windows, Linux.
- **Tài khoản Claude dùng được Claude Code.** Phần viết và suy nghĩ tính vào hạn mức tài khoản này.
- **Khoảng 18 GB tải về** nếu cài đủ, và chừa thêm chỗ cho video. Thiếu chỗ thì bỏ bớt phần chưa cần.
- **Tài khoản Composio**, chỉ khi bạn muốn đăng bài và đọc số từ trong app.

## Cài đặt

### Bước 1. Tải về

Mở ứng dụng **Terminal**, dán dòng này rồi Enter:

```bash
git clone https://github.com/threeai-vn/growth-engine-app.git ~/growth-engine
```

Lần đầu dùng `git`, macOS có thể hỏi cài *Command Line Tools*. Bấm **Cài đặt**, đợi xong rồi chạy lại dòng trên.

App chạy thẳng từ thư mục này. Muốn để chỗ khác thì đổi đường dẫn ngay lúc tải, đừng chuyển thư mục sau khi cài.

### Bước 2. Chạy bộ cài

```bash
open ~/growth-engine/"Cài Growth Engine.command"
```

Hoặc mở thư mục `growth-engine` trong Finder và bấm đúp **`Cài Growth Engine.command`**. Bộ cài thêm Homebrew, Chrome và các công cụ nền nếu máy chưa có, rồi bật app. Nếu phải cài Homebrew, máy hỏi mật khẩu Mac một lần.

<details>
<summary><b>Tải bằng file ZIP và bị macOS chặn?</b></summary>

File tải qua trình duyệt bị macOS đánh dấu, nên lần đầu có thể không mở được. Vào **Cài đặt hệ thống → Quyền riêng tư & Bảo mật**, kéo xuống và bấm **Vẫn mở**. Bản ZIP cũng không cập nhật được bằng `git pull`, nên dùng `git clone` thì tiện hơn.

</details>

### Bước 3. Để trang Bắt đầu làm nốt

Trang **Bắt đầu** tự mở trong trình duyệt. Đăng nhập Claude khi được hỏi, phần còn lại máy tự tải và chạy thử. Phần nào lỗi thì bấm **Chạy lại phần lỗi**.

<img src="docs/media/batdau.jpg" width="100%" alt="Trang Bắt đầu: bấm một lần, máy tự cài từng phần">

| Phần được cài | Dùng để | Tải về |
|---|---|---|
| Composio | Đăng bài và đọc số từ Facebook, YouTube, Instagram | 0,1 GB |
| Whisper | Chép lời, phụ đề, cắt lời thừa | 2,6 GB |
| OmniVoice | Giọng tiếng Việt, nhân bản giọng của bạn | 4,3 GB |
| Qwen3-TTS | Giọng tiếng Anh, tiếng Trung | 3,3 GB |
| Remotion | Dựng video | 1,0 GB |
| Z-Image Turbo | Vẽ cảnh nền cho podcast, cần RAM 16 GB | 6,6 GB |

Cài xong, app tự chạy cùng máy. Mở ở **<http://127.0.0.1:8765>**, chỉ máy bạn vào được.

## Mười phút đầu tiên

**1. Tạo dự án.** Mỗi kênh là một dự án. Ở thanh bên, bấm **+** cạnh chữ *Dự án*, điền tên, làm về gì, cho ai, rồi chọn loại nội dung. App có sẵn một dự án trống tên *Kênh của tôi* để bạn thử.

**2. Giao việc đầu tiên.** Bấm **Chat mới**, chọn dự án, rồi nói bạn muốn gì:

```text
Làm giúp mình 1 bài ảnh 5 trang: 5 loại rau dễ trồng ở ban công cho người mới.
Người xem là người ở chung cư chưa trồng cây bao giờ. Xưng mình, gọi bạn.
```

Ảnh ở đầu trang này là kết quả thật của đúng câu đó. Muốn hỏi ý trước khi làm thì gõ `/`, chọn **Chọn đề**:

```text
/pick-topic 3 lỗi mình gặp khi trồng rau ở ban công
```

Bạn nhận lại lời khuyên nên quay, đổi góc hay bỏ, kèm 10 tiêu đề và 3 ý ảnh bìa.

**3. Tạo hồ sơ kênh.** Mở **Dùng chung → Hướng dẫn**, tìm dự án của bạn, bấm **Nhờ Claude tạo** rồi gửi. Claude hỏi những chỗ chưa biết: bạn nói với ai, xưng hô thế nào, chữ nào không dùng, mời người xem về đâu. Làm một lần, các bài sau viết đúng giọng của bạn hơn.

**4. Nối kênh, khi đã sẵn sàng đăng.** Vào **Dùng chung → Kết nối**. Chưa nối thì vẫn viết và dựng bình thường.

## Dùng hằng ngày

1. **Giao việc.** Gõ, nói, hoặc kéo ảnh, file vào ô chat. Claude đang làm mà bạn nhắn thêm thì tin tự xếp hàng.
2. **Xem trong khay.** Bài làm xong nằm ngay trong phiên chat, không phải đi tìm file.
3. **Duyệt.** Trang **Duyệt bài đăng** gom bài của mọi phiên.
4. **Lên lịch.** Bài đã duyệt vào hàng chờ. Máy chỉ đăng khi bạn nhắn hẹn giờ, hoặc khi bạn tự bật **Tự động đăng** cho trang đó.
5. **Lần sau tốt hơn.** Góp ý và đề bị bỏ được ghi lại, Claude đọc trước khi làm lô mới.

Nói càng cụ thể thì càng ít phải sửa: làm gì, cho ai, đăng ở đâu, có chuyện thật hay con số nào.

| Phím | Để làm gì |
|---|---|
| `⌘K` | Tìm trang, tìm video |
| `⌘B` | Thu gọn thanh bên |
| `⌘,` | Cài đặt |
| `?` | Phím tắt của trang đang mở |
| `A` `F` `X` `Z` | Ở trang Duyệt: duyệt, góp ý, bỏ đề, hoàn tác |

## Skill: gõ / trong chat

Skill là một việc đã viết sẵn cách làm và cách tự soát. Năm skill đi kèm nối thành một vòng, từ lúc có ý tới lúc đọc số:

```mermaid
flowchart LR
  A["Chọn đề<br>/pick-topic"] --> B["Viết kịch bản<br>/write-script<br>/write-short-script"]
  B --> C["Quay, dựng"]
  C --> D["Viết caption<br>/write-caption"]
  D --> E["Duyệt, đăng"]
  E --> F["Soát số<br>/review-performance"]
  F --> A
```

| Trong menu | Gõ | Bạn nhận |
|---|---|---|
| Chọn đề, đặt tiêu đề | `/pick-topic` | Nên quay hay không, 10 tiêu đề, 3 ý ảnh bìa |
| Kịch bản video dài | `/write-script` | Kịch bản có 3 bản mở bài |
| Kịch bản reel 1 phút | `/write-short-script` | Kịch bản một ý, khoảng 60 giây |
| Caption, mô tả, hashtag | `/write-caption` | Chữ dán được cho từng nơi đăng |
| Soát video đã đăng | `/review-performance` | Khâu yếu nhất và một việc nên sửa |

Việc chưa có skill thì cứ nói bằng lời, như "cắt lời thừa trong clip này". Hướng dẫn từng skill: [docs/SKILL.md](docs/SKILL.md).

## Dữ liệu và quyền trên máy

> [!WARNING]
> Claude trong app **được sửa file và chạy lệnh trên máy bạn** mà không hỏi từng lần. Đừng dán lệnh hay tài liệu từ nguồn bạn không tin vào ô chat.

- **Chạy trên máy bạn:** giọng đọc, chép lời, vẽ ảnh, dựng video.
- **Gửi qua mạng:** nội dung chat và những file Claude cần đọc được gửi tới Claude. Đăng bài và đọc số đi qua Composio.
- **Nằm ở đâu:** bài, lịch sử chat trong `data/`, dự án trong `projects/`, giọng mẫu trong `voices/`, video xuất ra trong `~/Movies/Growth Engine`. Git bỏ qua dữ liệu trong các thư mục này, trừ dự án mẫu *Kênh của tôi*.
- **Không tự sao lưu.** Muốn giữ thì tự chép các thư mục trên ra ổ khác.
- **Quét kênh người khác** có thể trái điều khoản của nền tảng. Quét chậm và tự chịu trách nhiệm.
- **Chỉ nhân bản giọng của chính bạn**, hoặc của người đã đồng ý.

## Cập nhật, tắt, gỡ

Cập nhật bản mới rồi khởi động lại:

```bash
cd ~/growth-engine && git pull
launchctl kickstart -k gui/$(id -u)/com.growthengine.serve
```

Tắt app, bấm đúp lại bộ cài khi muốn bật:

```bash
launchctl bootout gui/$(id -u)/com.growthengine.serve
```

Gỡ hẳn: tắt app, xoá `~/Library/LaunchAgents/com.growthengine.serve.plist`, chép `data/` và `projects/` ra nơi khác nếu cần giữ, rồi xoá thư mục `growth-engine`.

## Khi gặp lỗi

| Gặp | Làm |
|---|---|
| Không mở được trang | Bấm đúp lại **`Cài Growth Engine.command`**. Phần đã có thì máy bỏ qua |
| Một phần cài bị lỗi | Trang **Bắt đầu** → **Chạy lại phần lỗi** |
| Claude báo chưa đăng nhập hoặc hết lượt | **Cài đặt → Tài khoản AI**. Hết lượt thì chờ tới giờ làm mới |
| Bài không lên kênh | Xem trang đã nối ở **Dùng chung → Kết nối**, và bài đã có giờ chưa |
| Máy chậm khi dựng video | Để máy làm xong từng việc. Dựng video và đọc giọng dùng nhiều sức máy |
| Lỗi khác | Chụp màn hình, kéo vào chat và hỏi Claude, hoặc [mở issue](https://github.com/threeai-vn/growth-engine-app/issues) |

Nhật ký nằm ở `~/Library/Logs/growth-engine-serve.log`. Trước khi gửi nhật ký hay ảnh chụp lên issue, che thông tin riêng của bạn.

## Đóng góp

Hỏi cách dùng ở [Discussions](https://github.com/threeai-vn/growth-engine-app/discussions), báo lỗi và đề xuất ở [Issues](https://github.com/threeai-vn/growth-engine-app/issues/new/choose), báo lỗ hổng theo [SECURITY.md](SECURITY.md). Gửi mã thì đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước; mọi người cư xử theo [quy tắc ứng xử](CODE_OF_CONDUCT.md).

Máy chủ là Python (`radar.py`, `tools/`), giao diện là React và Vite (`web/`), video dựng bằng Remotion (`remotion/`). Bắt đầu từ [docs/SUA-MA.md](docs/SUA-MA.md).

## Giấy phép

Growth Engine phát hành theo **[Growth Engine Personal Use License 1.0](LICENSE)**. Đây là giấy phép *source-available*: mã công khai, nhưng không phải "open source" theo định nghĩa của OSI vì có giới hạn thương mại.

| Được | Cần xin phép riêng |
|---|---|
| Cài và dùng cho việc cá nhân | Dùng trong công việc của công ty, tổ chức |
| Đọc và sửa mã để học, để hợp ý mình | Làm nội dung để bán hàng, quảng cáo |
| Chia sẻ miễn phí, giữ nguyên giấy phép | Làm dịch vụ cho khách, bán lại, cho thuê |

Nội dung bạn tạo ra là của bạn. Cần dùng thương mại thì [gửi yêu cầu](https://github.com/threeai-vn/growth-engine-app/issues/new?template=commercial-license.yml) cho ThreeAI. Bảng trên chỉ tóm tắt; bản đầy đủ trong [LICENSE](LICENSE) mới có hiệu lực.

Thư viện, phông, model AI và dịch vụ của bên khác theo giấy phép riêng của họ: [THIRD_PARTY.md](THIRD_PARTY.md).

<div align="center"><br>Built by <b>ThreeAI</b></div>

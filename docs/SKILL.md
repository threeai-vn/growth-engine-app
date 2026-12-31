# Hướng dẫn từng skill

Skill là một việc đã viết sẵn cách làm và cách tự soát. Năm skill dưới đây đưa một ý thành video có người xem. Đăng xong, số liệu quay lại giúp chọn ý kế tiếp. Gõ tiếng Việt hay tiếng Anh đều được.

Trong Growth Engine, gõ `/` ở ô chat là thấy. Bản có hình nằm ở **Dùng chung → Hướng dẫn**. Cài app thì xem [README](../README.md).

- [Một vòng làm nội dung](#một-vòng-làm-nội-dung)
- [Dùng ở đâu](#dùng-ở-đâu)
- [Hồ sơ kênh: brand.md](#hồ-sơ-kênh-brandmd)
- [Năm skill](#năm-skill)
- [Ví dụ: một đề đi trọn vòng](#ví-dụ-một-đề-đi-trọn-vòng)
- [Bên trong một lần gọi](#bên-trong-một-lần-gọi)
- [Giới hạn](#giới-hạn)

## Một vòng làm nội dung

```mermaid
flowchart LR
  A["1 · Chọn đề<br/>pick-topic"] --> B["2 · Viết kịch bản<br/>write-script<br/>write-short-script"]
  B --> C["3 · Quay, dựng<br/>bạn quay"]
  C --> D["4 · Viết caption<br/>write-caption"]
  D --> E["5 · Duyệt, đăng<br/>bạn bấm"]
  E --> F["6 · Soát số<br/>review-performance"]
  F -. "bài học cho đề kế tiếp" .-> A
```

Bốn chặng 1, 2, 4, 6 do skill làm. Chặng 3 và 5 là của bạn: chưa có skill dựng video dùng chung, và skill không tự đăng bài. Bạn vào vòng ở chặng nào cũng được, không bắt buộc đi từ đầu.

## Dùng ở đâu

Trong Growth Engine: có sẵn, không cần cài gì thêm.

Muốn gọi skill ngay trong Claude Code, ngoài app, thì cần Python 3 và chạy:

```
claude plugin marketplace add <đường dẫn hoặc repo>
claude plugin install growth-engine@growth-engine
```

Riêng `review-performance` cần thêm:

| Công cụ | Để làm gì | Không có thì sao |
|---|---|---|
| `composio`, đã nối kênh YouTube | Tự lấy lượt xem, người đăng ký, đường giữ chân | Bạn dán số từ YouTube Studio |
| `yt-dlp` | Lấy tiêu đề, thời lượng khi YouTube hết hạn mức | Chờ hạn mức làm mới |

## Hồ sơ kênh: brand.md

Skill dùng chung cho mọi kênh. Mọi thứ riêng của bạn nằm trong một file `brand.md`: nói với ai, xưng hô thế nào, chữ nào cấm, mời về đâu, lưu kịch bản ở đâu.

1. Chép `growth-engine/templates/brand.md` vào thư mục dự án, hoặc vào thư mục con `brand/`.
2. Điền từng dòng. Chưa biết thì để `TODO`.
3. Mở Claude Code tại thư mục đó.

Chưa có file này, skill sẽ hỏi bạn vài câu rồi mới làm. Ba dòng nên điền trước là **Audience**, **Voice** và **Call to action**, vì chúng đổi bài viết nhiều nhất. Dòng **Link** còn trống thì caption để `[LINK]`, máy không tự đoán link.

## Năm skill

| Bạn nói | Lệnh | Bạn nhận |
|---|---|---|
| "Đề này có nên quay không?" | `/growth-engine:pick-topic` | Kết luận, 10 tiêu đề, 3 ý ảnh bìa |
| "Viết kịch bản đề này" | `/growth-engine:write-script` | Kịch bản có 3 bản mở, đã qua máy soát |
| "Viết reel 1 phút từ ý này" | `/growth-engine:write-short-script` | Kịch bản một ý, khoảng 60 giây |
| "Viết caption, mô tả" | `/growth-engine:write-caption` | Chữ dán được, riêng cho từng nơi đăng |
| "Video này sao rồi?" | `/growth-engine:review-performance` | Một khâu yếu nhất và một việc sửa |

Nói bằng lời cũng được, nhưng gõ lệnh thì chắc chắn đúng skill. Trong ô chat của app, bỏ phần `growth-engine:` cũng được, ví dụ `/pick-topic`.

### pick-topic: chọn đề

Đề phải qua ba cổng:

| Cổng | Đạt khi |
|---|---|
| Nhu cầu | Đề đạt từ 1,0x trong bảng số liệu, hoặc có 3 video tương tự vượt hẳn mức thường của kênh họ |
| Hợp người xem | Người xem làm được một việc có ích ngay sau khi xem |
| Bằng chứng | Bạn đã làm thật và cho xem được |

Kết luận là **Quay**, **Đổi góc** hoặc **Bỏ**. Ký hiệu `x` là lượt xem so với một video bình thường của cùng kênh, 1,0x là bình thường.

### write-script: kịch bản video dài

- Một câu chốt, tối đa 15 chữ. Cần hai câu mới nói hết nghĩa là có hai video.
- Ba bản mở bài, cùng dẫn về một câu nối. Bạn quay cả ba rồi chọn.
- Mỗi bước đi theo nhịp: chuyện thật, luật rút ra, việc nhỏ làm trong tuần.
- Câu chốt và một bước dùng được phải tới trước phút thứ 3.
- Chỉ dòng bắt đầu bằng `>` là lời nói, nên máy nhắc chữ đọc được luôn.

### write-short-script: kịch bản reel

Một ý, một lời mời, khoảng 60 giây. Ba dạng: một mẹo, một chuyện thật, hoặc tin mới kèm góc nhìn. Tách được kịch bản dài thành nhiều reel, mỗi reel có câu mở riêng.

### write-caption: chữ đi kèm bài

Bài Facebook, LinkedIn viết theo bốn nhịp: chạm, vì sao, làm gì, hỏi. YouTube có mô tả, mốc thời gian và bình luận ghim. Mốc thời gian lấy từ bản dựng thật, chưa có thì để `[TIME]`.

### review-performance: soát video đã đăng

Dành cho video dài trên YouTube, xem lúc 2, 7 và 28 ngày. Video được so với các video khác của chính kênh ở cùng số ngày tuổi, rồi chỉ ra **một** khâu yếu nhất:

| Khâu yếu | Sửa ngay | Bài sau |
|---|---|---|
| Ít người bấm | Đổi tiêu đề hoặc ảnh bìa, mỗi lần một thứ, chờ 48 giờ | Chốt tiêu đề trước khi quay |
| Rời đi trước 0:30 | Kiểm tiêu đề và câu mở có hứa cùng một điều | Cho thấy kết quả trong 10 giây đầu |
| Rời đi trước 3:00 | Thêm mốc thời gian | Đưa một bước dùng được lên trước phút 3 |
| Xem nhưng không đăng ký | Ghim bình luận kèm món phù hợp | Mời ngay sau bước khó nhất |
| Mọi thứ ổn, ít lượt xem | Để yên | Chọn đề rộng hơn |

## Ví dụ: một đề đi trọn vòng

Giả sử bạn có kênh về trồng rau ban công. Ví dụ này để minh hoạ cách dùng, không phải kết quả thật.

1. **Chọn đề**
   ```
   /pick-topic 3 lỗi mình gặp khi trồng rau ban công lần đầu
   ```
   Skill cho biết nên quay, đổi góc hay bỏ, rồi hỏi những gì bạn cần có trước khi quay, như ảnh thật và số ngày từ lúc gieo.
2. **Viết kịch bản**
   ```
   /write-script Đề trên. Chuyện thật: mình tưới mỗi ngày 2 lần, 10 ngày sau úng cả khay
   ```
   Bạn nhận file kịch bản có 3 bản mở. Chỗ nào còn `[ĐIỀN: …]` thì bạn trả lời.
3. **Quay, rồi dựng** bằng công cụ bạn quen, hoặc nhờ ngay trong chat của app.
4. **Viết chữ đi kèm**
   ```
   /write-caption Kịch bản vừa rồi, đăng YouTube và Facebook
   ```
5. **Đăng**, chờ ít nhất 2 ngày.
6. **Soát số**
   ```
   /review-performance <link video>, tỷ lệ bấm 4,2%
   ```
   Bạn nhận một khâu yếu nhất và một việc sửa. Bài học đó dùng cho đề kế tiếp.

## Bên trong một lần gọi

```mermaid
sequenceDiagram
  participant B as Bạn
  participant G as App
  participant C as Claude
  participant S as Máy soát
  B->>G: /pick-topic đề của bạn
  G->>C: /growth-engine:pick-topic, kèm bối cảnh trang và tệp
  C->>C: Đọc SKILL.md, brand.md, benchmarks.md
  C->>S: Bản nháp
  S-->>C: ✓ đạt, ✗ phải sửa, ? tuỳ bạn
  C->>S: Bản đã sửa
  C-->>B: Kết quả và những chỗ cần bạn điền
```

Dùng thẳng trong Claude Code thì bỏ qua bước App.

Ba nguồn máy dựa vào:

- **`SKILL.md`** của từng skill: các bước phải làm và luật.
- **`brand.md`** của bạn: phần riêng của kênh.
- **`growth-engine/references/benchmarks.md`**: số liệu chung về đề, tiêu đề, dạng bài, kèm cỡ mẫu.

**Máy soát** là các đoạn Python đếm chữ, đếm giây và kiểm cấu trúc, không phải AI tự chấm bài mình. Chạy tay được:

```
python3 growth-engine/skills/pick-topic/scripts/check_titles.py "tiêu đề 1" "tiêu đề 2"
python3 growth-engine/skills/write-script/scripts/check_script.py bai.md --cta "theo dõi"
python3 growth-engine/skills/write-script/scripts/check_script.py reel.md --short --cta "theo dõi"
python3 growth-engine/skills/write-caption/scripts/check_caption.py bai.txt --platform facebook
```

## Giới hạn

- **Không bịa.** Thiếu chuyện, số, tên, ngày thì kịch bản để `[ĐIỀN: câu hỏi]`.
- **Không đăng và không hẹn giờ.** Skill chỉ viết ra chữ.
- **Số liệu đề chỉ gom từ YouTube tiếng Việt về AI**: 1.561 video, 18 kênh, lấy ngày 20/12/2026. Mảng khác thì máy phải đi xem vài kênh cùng mảng, hoặc ghi rõ là chưa kiểm.
- **Số liệu cho biết thứ hay đi cùng nhau**, không chứng minh nguyên nhân. Nhóm dưới 20 video chỉ là gợi ý.
- **Tỷ lệ bấm của YouTube không lấy tự động được.** Bạn chép từ YouTube Studio.
- **Kênh nhỏ thì nhiễu nhiều.** Dưới 100 lượt xem, máy báo còn sớm. Dưới 2.000, máy không kết luận về tỷ lệ đăng ký.
- **Chưa có skill dựng video và làm ảnh.** Hai việc đó vẫn cần công cụ khác.

Muốn thêm hoặc sửa skill: [CONTRIBUTING.md](../growth-engine/CONTRIBUTING.md).

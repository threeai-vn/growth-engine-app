# Mở đầu khớp ảnh bìa (long form)

Khuôn chung cho mọi video dài (định dạng `long`). Ví dụ dưới đây là một video dạy trồng rau ban công, ảnh bìa ghi "ĐỪNG TƯỚI.". Khuôn gốc ở `tools/workflows/mo-dau-khop-bia.md`; mỗi dự án giữ một bản trong `skills/mo-dau-khop-bia.md` và sửa phần riêng ở mục 4.

## 1 · Concept
Người xem bấm vào vì cái ảnh bìa. Trong **5 giây đầu** họ phải thấy lại đúng thứ đó, nếu không họ nghĩ mình vào nhầm video và thoát ra. Vì vậy cú máy đầu tiên là **ảnh bìa đang chuyển động**, chưa phải phần kể chuyện.

- Ảnh bìa hứa điều gì thì 5 giây đầu trả lời điều đó. Lời kể và tiêu đề vẫn chạy song song từ giây 0, không phải chờ.
- Hết 5 giây thì chớp trắng hoặc cắt sang mạch kể bình thường (bối cảnh, nhân vật).
- Đây là lời hứa được giữ, không phải tiết lộ kết cục. Ảnh bìa không lộ kết cục con người thì 5 giây đầu cũng không lộ.

## 2 · Bốn thứ phải khớp với ảnh bìa
| # | Trên ảnh bìa | Trong 5 giây đầu | Ví dụ |
|---|---|---|---|
| 1 | Bố cục: dải giữa + hai khối khung | cùng góc nhìn (từ trên xuống / 3/4), cùng hướng dải giữa | dãy chậu xanh giữa lan can và tường |
| 2 | Cụm chủ thể | cụm đó ở cùng nửa khung | bình tưới đỏ nửa phải |
| 3 | Chữ 2 từ có dấu chấm | băng tên lớn góc trên trái, cùng chữ (được thêm mạo từ) | "ĐỪNG TƯỚI." → băng `ĐỪNG TƯỚI VỘI` |
| 4 | Ô tròn viền đỏ phóng to chi tiết mấu chốt | cùng ô tròn, **cùng ảnh** trong ô, vạch đỏ nối tới vòng đỏ đúng chỗ chi tiết | ô tròn lỗ thoát nước bị bít, nối tới đáy chậu |

Không cần giống từng điểm ảnh: hình trong phim là hình của máy dựng (3D, bản đồ, cảnh quay), ảnh bìa là tranh vẽ. Chỉ cần nheo mắt thấy cùng một bức.

## 3 · Nhịp 5 giây
| Giây | Hình | Chữ |
|---|---|---|
| 0 – 0,1 | vào thẳng cảnh, không màn đen, không logo | băng tên trượt vào |
| 0,1 – 5 | máy đẩy vào chậm (đổi góc ≤ 10°, lại gần ~15%) | băng tên + dòng phụ: ngày · nơi · nước |
| 0,9 – 5 | ô tròn bật ra (phóng từ 60% lên 100% trong 0,4 giây) | nhãn nhỏ dưới ô: tên chi tiết, ghi "minh hoạ" nếu là hình vẽ |
| ~5,2 | chớp trắng sang cảnh kể tiếp | phụ đề lời kể vẫn liền mạch |

Luật trung thực vẫn giữ: nhãn "minh hoạ", chân khung nguồn để nguyên.

## 4 · Cách làm theo loại dự án

### a · Dựng bằng code (Remotion)
1. Tạo một cảnh mở đầu riêng dài 5 tới 6 giây, bố cục chép theo ảnh bìa. Thử vài góc, đặt cạnh ảnh bìa, chọn góc có cụm chủ thể đúng nửa khung và không bị băng tên che.
2. Dùng lại đúng ảnh trong ô tròn của bìa. Vạch nối phải bám theo chi tiết khi máy di chuyển.
3. Giữ nguyên tổng thời lượng các mốc phía sau để giọng và nhạc vẫn khớp, không phải trộn lại.
4. Soát: xuất khung giây 0,3 · 2,5 · 4,9 đặt cạnh ảnh bìa, xuất riêng đoạn mở đầu cho người dùng xem, rồi mới dựng cả tập.

### b · Video tự quay
- Cảnh 0–5 giây là đúng khung hình trên bìa: cùng góc máy, cùng biểu cảnh hoặc cùng đồ vật/màn hình đang cầm. Chụp ảnh bìa từ chính cảnh quay đó là cách chắc nhất.
- Chữ trên bìa hiện lại thành title lớn ở cùng góc, cùng màu chữ nhấn.
- Câu nói đầu tiên nhắc đúng lời hứa của bìa và tiêu đề, không chào hỏi, không giới thiệu kênh.
- Có chi tiết khoanh đỏ trên bìa thì 5 giây đầu cũng khoanh/phóng to đúng chi tiết đó.

## 5 · Soát trước khi chốt
- Đặt khung giây 2,5 cạnh ảnh bìa ở cỡ 168 px: nhìn ra cùng một bức không?
- Băng tên và ô tròn có che cụm chủ thể hay chi tiết mấu chốt không?
- Vòng đỏ nhỏ có nằm đúng trên chi tiết suốt 5 giây không (máy di chuyển thì `to` phải đi theo)?
- Lời kể và phụ đề phía sau còn khớp không (tổng thời lượng hook không đổi)?
- Đổi ảnh bìa thì phải làm lại 5 giây đầu. Bìa và mở đầu là một cặp, duyệt cùng nhau.

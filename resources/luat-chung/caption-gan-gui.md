# Viết caption gần gũi, dễ hiểu
Áp cho mọi caption. Lời mời, link, hashtag theo `brand/brand.md` của dự án.

## Bài đi theo 4 nhịp
1. **Chạm**: 1 câu về chuyện người đọc đang gặp, đọc riêng vẫn hiểu.
2. **Vì sao**: 1–3 câu, kể cảnh thật hoặc ví dụ, không định nghĩa.
3. **Làm gì**: đúng 1 việc làm được hôm nay, hoặc 1 danh sách 2–5 dòng.
4. **Hỏi**: 1 câu trả lời được trong 5 giây, hỏi về chuyện của họ.
Bài câu hỏi thì nhịp 4 lên đầu. Bài kể chuyện thì nhịp 2 dài hơn. Câu sau phải nối được vào câu trước; xoá 1 câu mà bài không đổi nghĩa thì xoá.

## Viết như đang nói
- Viết cho 1 người: một người bán hàng hay người mới tập làm riêng, đang đọc trên điện thoại.
- Đủ chủ ngữ và chữ nối. Không viết kiểu ghi chú: "Sàn là 28,5%" → "Còn lại mới tới sàn và mạng xã hội".
- Số quy ra chuyện dễ hình dung: "82%" → "cứ 10 người thì 8 người". Mỗi đoạn 1 số, số chính xác để trên hình. Không làm tròn quá mức thật.
- Chữ nghề thì đổi ra việc cụ thể. Bắt buộc phải dùng thì giải nghĩa ngay câu đó ("Xác minh 2 bước nghĩa là người lạ có biết mật khẩu cũng chưa vô được"). Bảng đổi chữ: `NGHE` trong tools/de_doc.py, gặp chữ mới thì thêm vào đó.
- "nha", "thôi", "luôn" mỗi bài tối đa 1–2 lần. Nhiều quá thành giả.
- Không mùi AI: không "không chỉ… mà còn", không "không phải X mà là Y" quá 1 lần, không liệt kê 3 ý tròn trịa, không tính từ rỗng. Câu đặt vào bài nào cũng được thì xoá. Danh sách máy soát: `MUI` trong tools/de_doc.py.
- Không bịa chuyện cho gần gũi. Không có chuyện thật thì dùng "ví dụ".

## Trước khi đưa vào khay
1. `.venv/bin/python tools/de_doc.py <file | mã phiên>`: chữ nghề, viết tắt, câu > 30 chữ, đoạn > 4 câu, số dồn, thiếu câu hỏi.
2. Đọc thành tiếng một lượt. Chỗ nào phải lấy hơi, ngượng miệng, hay phải đọc lại thì viết lại. Máy không bắt được chỗ này.
3. Che hình đi, caption vẫn phải hiểu.

## Ví dụ
Trước: "Hơn 50% nhà bán nói cửa hàng mang về doanh thu tốt nhất. Sàn là 28,5%, mạng xã hội 15,5%."
Sau: "Hỏi khoảng 15.000 người bán, hơn một nửa nói vậy. Còn lại mới tới sàn và mạng xã hội."

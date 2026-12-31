# Dây chuyền tự động không lộ mặt

Từ đề tài tới video đã đăng, ghép từ những gì Growth Engine đã có và bộ 20 thư viện ở tab Tài nguyên. Cột "Trạng thái" nói thật cái gì đã chạy, cái gì chưa xây. Nguyên tắc: máy làm phần lặp lại, người duyệt ở ba chỗ (đề tài, kịch bản, bản dựng cuối), vì cả YouTube và Facebook đều phạt kênh sản xuất hàng loạt theo khuôn.

## Các bước

| Bước | Máy làm gì | Công cụ | Người duyệt | Trạng thái |
|---|---|---|---|---|
| 1. Chọn đề tài | Quét đối thủ, xếp video vượt trội, gợi ý đề tài | Growth Engine · Đối thủ, Pattern Viral; tab Kho nội dung | Chọn 1 đề tài, gán cho dự án | Đã có |
| 2. Tra cứu | Gom 2–3 nguồn, rút dữ kiện kèm link | Claude CLI; kho nguồn ở mục Nguồn câu chuyện | Xem danh sách dữ kiện | Chưa xây thành nút |
| 3. Dàn ý và kịch bản | Viết theo khung truyện đã chọn, đánh dấu chỗ cần kiểm | Growth Engine · Kế hoạch nội dung, mổ xẻ Long form, cẩm nang killer-script | Duyệt và góp ý từng đoạn | Đã có cho reel và video dài |
| 4. Kiểm chứng | Đối chiếu từng mốc, con số với nguồn | Dấu [KIỂM] trong bản nháp | Xoá hết dấu [KIỂM] trước khi dựng | Làm tay |
| 5. Giọng đọc | Đọc kịch bản, lưu từng câu | Qwen3, OmniVoice, ElevenLabs trong Growth Engine | Nghe thử 1 đoạn | Đã có |
| 6. Hình | Vẽ cảnh bằng code theo phong cách dự án | lib.js của dự án; GSAP, anime.js, Vivus, three.js, matter.js | Xem bản xem trước | Đã có cho reel; video dài chưa |
| 7. Dựng và render | Ghép hình, giọng, nhạc, hiệu ứng thành MP4 | Bộ render của Growth Engine; có thể thêm Remotion, HyperFrames, Motion Canvas | Xem bản cuối | Đã có cho reel 9:16 |
| 8. Tiêu đề, ảnh bìa, mô tả | Viết 3 phương án, khớp tag | Growth Engine · Bộ đăng; skill thumbnail | Chọn 1 | Đã có cho reel |
| 9. Đăng | Xuất file và nội dung để đăng | Tải hàng loạt qua Meta Business Suite; YouTube tải riêng tư trước | Bấm đăng | Đăng tay |
| 10. Đo | Đọc số kênh mình mỗi ngày | Growth Engine · Kênh của mình | Xem tuần một lần, bỏ khuôn yếu | Đã có |

## Phong cách hình không lộ mặt

| Phong cách | Trông thế nào | Thư viện | Hợp ngách | Độ khó |
|---|---|---|---|---|
| Bản đồ động | Lãnh thổ, tuyến đường, mũi tên, năm chạy | GSAP hoặc anime.js + SVG; PixiJS khi nhiều điểm | Lịch sử, địa lý, thám hiểm | Vừa |
| Người que | Nhân vật nét đơn, ít màu, biểu cảm bằng dáng | tools/lib.js; GSAP | Triết, tâm lý, đời thường xưa | Đã có |
| Vở ô ly, nét vẽ tay | Giấy kẻ, chữ viết, nét vẽ hiện dần | Vivus, Paper.js | Ngoại ngữ, giải thích | Đã có |
| Chữ động | Chữ lớn bật theo giọng đọc | GSAP, Typed.js, mo.js | Trích dẫn, danh sách, bài hát | Dễ |
| Hồ sơ lưu trữ | Trang tài liệu, ảnh cũ, dấu đóng, bôi đen | Canvas 2D, PixiJS; ảnh từ kho công cộng | Vụ án, giải mật, lịch sử | Vừa |
| Cắt giấy, rối bóng | Lớp giấy xếp chồng, chuyển động trượt | GSAP, Paper.js | Thần thoại, truyện dân gian | Vừa |
| 3D tối giản | Hành tinh, công trình, vật thể xoay | three.js | Vũ trụ, kỹ thuật, nơi bỏ hoang | Khó |
| Vật lý và hạt | Vật rơi, va chạm, bụi, sương, lửa | matter.js, tsParticles | Mô phỏng "nếu", kinh dị | Vừa |
| Biểu đồ kể chuyện | Cột, đường chạy theo năm | GSAP + SVG | Chuyện công ty, kinh tế | Dễ |
| Dòng thời gian | Trục thời gian cuộn, mốc bật ra | GSAP, Theatre.js để chỉnh tay | Tiểu sử, đế chế | Dễ |

## Luật để tự động mà không thành hàng loạt

| Luật | Làm gì | Vì sao |
|---|---|---|
| Mỗi video một câu chuyện riêng | Không đổi vài chữ trên cùng một khuôn | YouTube nêu "nội dung trông như làm từ khuôn mẫu", "khác biệt tối thiểu giữa các video" là không được kiếm tiền |
| Khuôn hình được lặp, nội dung thì không | Giữ intro, outro, nhân vật; thay toàn bộ phần thân | YouTube cho phép cùng intro/outro và series cùng nhân vật |
| Có lời kể và góc nhìn | Không làm slideshow ảnh hay chữ cuộn không lời dẫn | Bị nêu đích danh là không được kiếm tiền |
| Người duyệt ba chỗ | Đề tài, kịch bản, bản cuối | Giữ chất lượng và sự thật |
| Tần suất vừa sức | Ít video nhưng mỗi video đủ sâu | Kênh bị xét theo cả mẫu hình đăng tải |
| Không đóng vai chuyên gia | Không dùng nhân vật AI khuyên về sức khoẻ, tài chính, pháp lý, chính trị | YouTube cấm kiếm tiền với loại này |

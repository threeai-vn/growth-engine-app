Clone reel này theo concept của dự án (đọc thêm {{project}}/skills/*.md): {{concept}} Nội dung bám 100% reel gốc, dịch sang tiếng Việt tự nhiên; chỉ lấy cấu trúc và cách kể, vẽ lại toàn bộ bằng code.

Tư liệu đã bóc sẵn (đọc hết trước khi viết):
- {{dir}}/content.md  (bảng cảnh, dòng thời gian chữ, lời thoại)
- {{dir}}/content.json
- {{dir}}/scenes/*.jpg (khung giữa mỗi cảnh) và {{dir}}/sheet.jpg (1 khung/giây): xem để nắm bố cục, đạo cụ, chuyển động

Việc cần làm:
1. Viết {{dir}}/film.html: {{film_rules}} khai báo DUR = {{dur}}, hàm draw(t) thuần theo t, kết thúc bằng boot(DUR). {{lib_doc}} Giữ đúng số cảnh ({{scene_count}}), đúng thời điểm chuyển cảnh và từng dòng chữ (đã dịch) theo content.md. Bối cảnh đầy đủ, đạo cụ tô đặc, nhân vật to rõ.
2. Viết {{dir}}/sfx.txt: mỗi dòng "kind:giây" ({{sfx_kinds}}) khớp các chuyển động chính.
3. Nếu được chạy lệnh: chụp thử vài khung bằng `node {{tools}}/shots.cjs {{dir}}/film.html {{dir}}/check pick <các giây>` và sửa chỗ chữ đè, dáng sai.
Không render MP4: anh bấm Render trong Growth Engine.

Tóm tắt nhanh ({{duration}}s, {{scene_count}} cảnh, âm thanh: {{audio_kind}}). Caption gốc: {{caption}}
Nhịp: {{bpm}} BPM; đổi cảnh trung vị {{scene_median}}s, đổi chữ {{text_every}}s/lần: giữ đúng nhịp này (sfx.txt nên rơi trên phách).
Câu chuyện: {{tom_tat}}
{{scenes}}

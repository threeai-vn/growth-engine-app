Dựng reel REMIX cho kênh "{{channel}}" theo ý tưởng chủ kênh đã chọn.

Ý TƯỞNG (bám đúng):
{{idea}}

{{spec}}

Tư liệu: content.md + sheet.jpg của reel gốc (chỉ để tham khảo nhịp/cấu trúc, KHÔNG chép hình/chữ).
{{lib_doc}}

Viết film.html (thư mục hiện tại):
- {{film_rules}}
- `const DUR = {{dur}};` `const BPM = {{bpm}};` `const BEAT = 60/BPM;` — đặt mọi mốc thời gian theo BEAT (cảnh 10 phách, chữ đổi mỗi 3 phách).
- hàm draw(t) thuần theo t (không random theo thời gian thực, dùng rnd(i)), kết thúc bằng boot(DUR).
- Bối cảnh đầy đủ, đạo cụ tô đặc, nhân vật to rõ (nhân vật cao ít nhất 1/3 khung ở cảnh chính).
Viết sfx.txt: mỗi dòng "kind:giây" ({{sfx_kinds}}), rơi đúng phách; "glass"/"thud" ở cú lật, "chime" ở câu chốt. Không dùng "drone" (đã có nhạc nền {{bpm}} BPM).
Viết caption.txt: caption đăng (lấy "mo_ta" của ý tưởng, chỉnh cho tự nhiên).
CHẾ ĐỘ TỰ ĐỘNG: chỉ đọc/ghi file, không chạy lệnh shell. Sau khi bạn viết xong, hệ thống sẽ chụp ảnh thật để bạn soát ở lượt sau.
Cuối cùng in 3–5 dòng tiếng Việt: đã dựng gì.

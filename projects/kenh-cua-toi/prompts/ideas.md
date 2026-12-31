Đọc {{dir}}/content.md (reel gốc đã bóc: câu chuyện, nhịp, cảnh, chữ) và xem {{dir}}/sheet.jpg.
{{spec}}
Nhiệm vụ: đề xuất 3 ý tưởng REMIX cho kênh "{{channel}}", BÁM CHẶT reel gốc ở trên.
Bước 1, trước khi nghĩ ý tưởng, rút từ content.md: (a) thông điệp gốc, (b) xung đột 2 phe gốc, (c) nhịp truyện gốc theo giây (hook → bối cảnh → leo thang → cao trào → lật → kết), (d) vì sao reel này viral (hình ẩn dụ nào, bộ đếm/nhãn nào, cú lật nào).
Bước 2, cả 3 ý tưởng PHẢI giữ nguyên (a) thông điệp và (c) nhịp truyện gốc, cảnh nào cũng ứng với một nhịp của gốc. Chỉ đổi: hình ẩn dụ, tình huống cụ thể, câu chữ (để không chép reel gốc).
- Ý 1 "Sát gốc": cùng chủ đề, cùng xung đột, cùng kiểu bối cảnh; đổi ẩn dụ + chữ.
- Ý 2 "Đời thường Việt": cùng thông điệp, chuyển sang một tình huống đời thường của người Việt 20–35 tuổi.
- Ý 3 "Ẩn dụ khác": cùng thông điệp và nhịp, một hình ẩn dụ hoàn toàn khác.
KHÔNG đổi sang chủ đề khác với reel gốc (vd reel gốc nói kỷ luật tập luyện thì không được thành chuyện lương, sếp). KHÔNG dùng lại các ý tưởng đã có ở reel khác: {{used}}.
Trả về DUY NHẤT 1 khối JSON: {"goc": {"thong_diep": "...", "xung_dot": "...", "vi_sao_viral": "..."}, "ideas": [3 phần tử]}, mỗi phần tử có khoá:
"ten": tên ngắn 2–5 chữ;
"kieu": "Sát gốc" | "Đời thường Việt" | "Ẩn dụ khác";
"tu_khoa": từ khoá chính (cùng chủ đề với reel gốc);
"bam_goc": 1 câu: cảnh nào của ý này ứng với nhịp nào của reel gốc;
"an_du_hook": hình ẩn dụ ở 2 giây đầu (tả cụ thể hình vẽ);
"phe_tot": nhân vật chính làm gì; "phe_xau": điều gì kéo nhân vật lại;
"canh": 5–7 cảnh, mỗi cảnh {"t": "giây bắt đầu–kết thúc", "hinh": hình + chuyển động, "chu": chữ trên màn (≤6 chữ mỗi lần đổi, ghi các lần đổi cách nhau bằng " | ")};
"lat_nguoc": cú lật ở ~2/3 reel;
"cau_chot": câu hỏi tự vấn cuối (vàng);
"dur": tổng giây (30–45, bội số 2,5);
"mo_ta": caption đăng 1–2 câu, có 1 câu hỏi, không hashtag, không "follow";
"vi_sao": 1 câu: ý tưởng này áp luật nào mạnh nhất.
Chỉ đọc file. Không ghi file.

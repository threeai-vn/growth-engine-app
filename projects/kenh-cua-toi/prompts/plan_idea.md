Đọc {{project}}/prompts/ideas.md, {{project}}/spec.md và các file trong {{project}}/skills/. File ideas.md mô tả khuôn JSON của MỘT ý tưởng reel của dự án (các khoá "ten", "kieu", "tu_khoa", "an_du_hook", "canh", "cau_chot", "dur", "mo_ta"…) và luật nội dung.
Concept hình: {{concept}}
{{market}}

Lần này KHÔNG có reel gốc. Hãy viết MỘT ý tưởng đầy đủ theo đúng khuôn đó cho bài sau trong kế hoạch nội dung:
{{row}}
Tuyến nội dung của bài: {{tuyen}}
Định hướng của kênh (rút gọn): 
{{direction}}

Yêu cầu:
- Giữ đúng câu hỏi, câu hook, kiểu hook và khung kể đã ghi trong bài; "dur" đúng số giây đã ghi.
- "bam_goc" ghi: "bài tự lên plan, không có reel gốc". "kieu" ghi tên tuyến nội dung.
- Các cảnh tả cụ thể: màu nền / bối cảnh, hình chính và chuyển động, chữ trên màn hình. Đủ nhịp theo spec của dự án.
- Đúng kiến thức, không bịa số liệu, không hứa quá.
Trả về DUY NHẤT 1 khối JSON là ý tưởng đó (một object, không bọc trong mảng, không markdown).
Chỉ đọc file. Không ghi file.

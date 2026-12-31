Đọc {{dir}}/content.md (mục "Lời thoại" là bản máy chép lại giọng nói của reel gốc, có thể sai chữ; mục "Dòng thời gian chữ" và "Cảnh" là chữ trên màn hình) và xem {{dir}}/sheet.jpg nếu cần.
Đọc thêm {{dir}}/speech.json (bản chép thô, đủ mọi đoạn "segments"): bước lọc tự động đôi khi bỏ sót câu ngắn. Đoạn nào có trong speech.json mà thiếu ở mục "Lời thoại", nếu khớp với chữ trên màn hình hoặc với câu đứng ngay sau nó thì PHẢI đưa lại vào đúng mốc thời gian; đoạn vô nghĩa (máy bịa) thì bỏ.
Việc: soạn lời để máy đọc lại bằng giọng mới ({{voice_note}}).
Ngôn ngữ lời đọc: {{lang_rule}}
Giữ ý và thứ tự từng câu; KHÔNG thêm bớt câu: mọi câu trong mục "Lời thoại" đều phải có mặt trong kết quả.
Sửa các lỗi máy chép: từ nghe nhầm, tên riêng, chữ Hán đồng âm sai (đối chiếu chữ trên màn hình và chủ đề bài), từ tiếng Trung bị chép thành phiên âm la-tinh thì viết lại bằng chữ Hán.
Quy tắc viết để máy đọc đúng: số viết bằng chữ; từ tiếng Trung viết chữ Hán giản thể (không pinyin); không emoji, không ngoặc; mỗi đoạn là 1 câu trọn vẹn, tối đa khoảng 12 giây, gộp hoặc tách đoạn máy chép nếu cần nhưng giữ đúng mốc "start" của câu đầu tiên trong đoạn.
Trả về DUY NHẤT 1 khối JSON (không giải thích, không markdown):
{"voice": [{"start": giây bắt đầu, "end": giây kết thúc, "text": "câu đã soát"}], "sua": ["chỗ đã sửa: cũ → mới", ...]}
Chỉ đọc file. Không ghi file.

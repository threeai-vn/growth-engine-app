# Công nghệ của Growth Engine

Sổ công nghệ chung cho mọi dự án trong Growth Engine: đang dùng thư viện, mã nguồn mở, model nào, cài ở đâu, và quy trình chạy ra sao. Cập nhật 17/11/2026.
Quy ước: thêm công cụ mới thì thêm một dòng vào bảng đúng nhóm (Tên | Dùng để | Link); đổi quy trình thì sửa mục ghi chú bên dưới. Thứ chưa cài, mới chỉ tham khảo, để ở nhóm "Đã xem, chưa dùng".

## Lấy và bóc nội dung reel gốc

| Tên | Dùng để | Link |
|---|---|---|
| yt-dlp | Tải video Facebook / YouTube / TikTok / Instagram về để bóc; cài trong .venv | https://github.com/yt-dlp/yt-dlp |
| ffmpeg | Cắt cảnh, trích khung hình, trích âm thanh, đo âm lượng, ghép MP4; dùng ở gần như mọi bước | https://ffmpeg.org |
| Apple Vision (VNRecognizeTextRequest) | Đọc chữ trên khung hình (tools/ocr.swift, biên dịch thành tools/ocr). Ngôn ngữ theo dự án: project.json "ocr_langs", ví dụ "zh-Hans,en-US" | https://developer.apple.com/documentation/vision/vnrecognizetextrequest |
| mlx-whisper (whisper-large-v3-turbo) | Chép lời reel gốc và nghe lại giọng máy đọc để chấm; cài bằng uv tool, nằm ở ~/.local/bin/mlx_whisper | https://github.com/ml-explore/mlx-examples/tree/main/whisper |

## Viết bài và dựng hình

| Tên | Dùng để | Link |
|---|---|---|
| Claude Code CLI | Viết film.html, soát hình, sửa theo góp ý, viết Bộ đăng. Đổi sang gemini hoặc codex ở project.json "llm.cli" (lệnh ở tools/llm.py) | https://docs.claude.com/en/docs/claude-code/overview |
| Canvas 2D + bộ vẽ riêng | Phim là hàm của thời gian vẽ trên canvas 1080×1920: tools/lib.js (nền tảng) và projects/<dự án>/lib-*.js (bộ vẽ từng dự án) | https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API |
| Playwright + Google Chrome | Chụp từng khung hình của film.html (tools/shots.cjs) để soát hình và render | https://github.com/microsoft/playwright |

## Giọng đọc

| Tên | Dùng để | Link |
|---|---|---|
| Qwen3-TTS 1.7B CustomVoice (bản MLX 8-bit) | Máy đọc local tiếng Anh + tiếng Trung, giọng Serena; chạy trong .venv-tts | https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit |
| mlx-audio | Thư viện chạy Qwen3-TTS trên Apple Silicon | https://github.com/Blaizzy/mlx-audio |
| OmniVoice (k2-fsa) | Máy đọc local có tiếng Việt, giọng theo mẫu thu; chạy trong .venv-vi (tools/vi_tts.py) | https://github.com/k2-fsa/OmniVoice |
| ElevenLabs | Máy đọc trên mây (tốn credit), dùng khi cần giọng riêng; khoá API nhập ở Quản lý → Giọng đọc | https://elevenlabs.io |
| Rubber Band | Kéo dài tiếng mà giữ cao độ, cho lượt đọc chậm; cài bằng brew install rubberband | https://github.com/breakfastquay/rubberband |

## Kiểm chất lượng bài dạy tiếng Trung

| Tên | Dùng để | Link |
|---|---|---|
| Parselmouth (Praat) | Đo đường cao độ để chấm thanh điệu giọng máy đọc (tools/zh_tone.py); cài trong .venv-tts | https://github.com/YannickJadoul/Parselmouth |
| pypinyin | Sinh pinyin chuẩn từ chữ Hán: soát pinyin trên hình (tools/zh_check.py) và lấy thanh đúng để chấm; cài ở .venv và .venv-tts | https://github.com/mozillazg/python-pinyin |
| CC-CEDICT | Từ điển Trung–Anh để soát nghĩa từ; file ở resources/zh/cedict_ts.u8; giấy phép CC BY-SA 4.0 | https://www.mdbg.net/chinese/dictionary?page=cc-cedict |
| complete-hsk-vocabulary | Bảng từ theo cấp HSK để gắn nhãn HSK cho bài; file ở resources/zh/hsk.json; giấy phép MIT | https://github.com/drkameleon/complete-hsk-vocabulary |

## Ảnh bìa và nhạc

| Tên | Dùng để | Link |
|---|---|---|
| mflux + Z-Image Turbo | Vẽ cảnh nền podcast trên máy (chi tiết ở trang "Máy vẽ ảnh chạy trên máy") | https://github.com/filipstrand/mflux |
| Nhạc và tiếng động bằng code | tools/music.py tạo nhạc theo BPM, studio.py tạo tiếng động bằng bộ lọc ffmpeg; không dùng file nhạc ngoài | https://ffmpeg.org/ffmpeg-filters.html |

## Đã xem, chưa dùng

| Tên | Dùng để | Link |
|---|---|---|
| Hanzi Writer | Hoạt hình viết chữ Hán đúng thứ tự nét, thay hiệu ứng lộ chữ trong ô mễ | https://github.com/chanind/hanzi-writer |
| stable-ts | Mốc thời gian từng chữ từ Whisper, để tô chữ khớp giọng thật | https://github.com/jianfch/stable-ts |
| FunASR (Paraformer / SenseVoice) | Nhận dạng tiếng Trung, thử thay Whisper khi nghe lại giọng | https://github.com/modelscope/FunASR |
| genanki | Xuất bộ thẻ Anki theo từng bài làm quà cho người xem | https://github.com/kerrickstaley/genanki |
| jieba | Tách từ tiếng Trung tự động | https://github.com/fxsjy/jieba |

## Quy trình chung một reel

Quét kênh đối thủ → Bóc nội dung (cắt cảnh, OCR, chép lời, tóm tắt) → Dựng (Clone sát gốc hoặc Remix theo ý tưởng; Claude viết film.html rồi tự xem ảnh chụp để soát) → Render (giọng đọc, chụp khung, nhạc, ghép MP4) → Cổng soát tự động (gate.json) → Chờ duyệt (nghe, góp ý, sửa) → Chờ đăng (Bộ đăng Facebook / YouTube, đăng lẻ hoặc gói hàng loạt) → Đã đăng.

## Quy trình riêng dạng Read-along

1. Claude chỉ viết bài học (khối lesson trong film.html: câu, pinyin, nghĩa, tách từ) và hình minh hoạ scene().
2. Máy sửa pinyin sai rõ ràng, soát nghĩa với từ điển, gắn cấp HSK (tools/zh_check.py, tools/readalong.py).
3. Máy đọc từng câu; đoạn 1–2 chữ được đo đường cao độ và cho Whisper nghe riêng, sai thì đọc lại (tối đa 8 lần cho âm đơn).
4. Bản chậm là chính bản thường kéo dài 1,33 lần; âm đơn tối thiểu 0,8 giây.
5. Dòng thời gian xếp theo độ dài giọng thật: lượt 1 nghe, lượt 2 chậm rồi lặng để đọc theo, lượt 3 giấu pinyin cho người xem tự đọc trước. Không bao giờ ép giọng nhanh.
6. Bộ vẽ riêng của dự án (lib-ra.js) dựng hình; render kèm phụ đề .srt (chữ Hán + pinyin).

## Hạ tầng chạy

Máy chủ tools/server.py chạy bằng launchd (com.growthengine.serve, cổng 8765). Việc nặng đi qua hàng chờ data/.queue, mỗi việc chạy trong một tiến trình riêng của tools/worker.py nên sửa code không cần khởi động lại thợ; khởi động lại máy chủ không mất việc. Tối đa 2 bài render cùng lúc; khoá hàng chờ nằm ở ~/Library/Caches/growth-engine/locks (ngoài iCloud).

## Ba môi trường Python

.venv: máy chủ, bóc nội dung, cổng soát (yt-dlp, playwright, pypinyin, numpy). .venv-tts: Qwen3-TTS, parselmouth, pypinyin. .venv-vi: OmniVoice. Cài thêm gói bằng `uv pip install --python <môi trường>/bin/python <gói>`.

## Giới hạn đã biết

Chấm thanh điệu chỉ chắc ở âm tiết đơn; từ 2 chữ chỉ ở mức nghi, câu dài không chấm. Chữ tô chạy theo giọng chia đều theo thời gian, chưa khớp từng chữ.

# Máy vẽ ảnh chạy trên máy (local, mã nguồn mở)

Tra ngày 15/11/2026 để chọn máy vẽ ảnh nền thumbnail cho máy Mac M4 16 GB. Đang dùng: Z-Image Turbo qua mflux.
Số liệu tốc độ và bộ nhớ ở dòng đầu là đo trên máy đó; các dòng khác lấy từ trang của model hoặc bài tổng hợp bên thứ ba, chưa chạy thử.

## Đang dùng

| Tên | Dùng để | Link |
|---|---|---|
| mflux | Chạy model ảnh trên Apple Silicon bằng MLX, gọi từ dòng lệnh; giấy phép MIT. Đã cài bằng `uv tool install mflux` | https://github.com/filipstrand/mflux |
| Z-Image Turbo 6B | Model vẽ ảnh nền thumbnail; Apache 2.0; 9 bước. Trên máy đó: khoảng 2,5 phút một ảnh 1280×720, đỉnh bộ nhớ 8,8 GB | https://huggingface.co/Tongyi-MAI/Z-Image-Turbo |
| Z-Image Turbo bản 4-bit cho mflux | Bản đã lượng tử, 5,9 GB trên đĩa, là bản đang cài | https://huggingface.co/mflux-community/z-image-turbo-mflux-q4 |

## Phương án khác

| Tên | Dùng để | Link |
|---|---|---|
| Open Generative AI | Là giao diện studio (Electron); mặc định gọi API trả tiền Muapi. Phần chạy local chỉ có trong app desktop, dùng sd.cpp (Z-Image, SDXL, SD 1.5); video local cần GPU NVIDIA/AMD, không chạy trên Mac. MIT | https://github.com/anil-matcha/open-generative-ai |
| FLUX.2 klein 4B | Nhẹ và nhanh hơn (4 bước), Apache 2.0; trang model tự ghi chữ vẽ ra có thể sai. Có bản mflux 4-bit | https://huggingface.co/black-forest-labs/FLUX.2-klein-4B |
| Z-Image Turbo bản 8-bit cho mflux | Nét hơn bản 4-bit, 11 GB; máy 16 GB sẽ sát giới hạn | https://huggingface.co/mflux-community/z-image-turbo-mflux-q8 |
| Qwen-Image | Vẽ chữ tốt nhất nhóm, nhưng 20B tham số, quá nặng cho máy 16 GB | https://github.com/QwenLM/Qwen-Image |
| Draw Things | App Mac có giao diện, chạy cùng các model này; hợp khi muốn tự vẽ tay ngoài app | https://drawthings.ai |

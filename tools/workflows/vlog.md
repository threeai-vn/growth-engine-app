# Quy trình · Vlog quay · dựng Remotion

Khuôn chung của Growth Engine cho định dạng `vlog`. Dự án sửa bản riêng trong `skills/quy-trinh-vlog.md`; khuôn gốc ở `tools/workflows/vlog.md`. Các bước dưới đây khớp thanh bước trên tool (`tools/formats.py`).

Video anh tự quay (talking-head, quay màn hình) được cắt bằng ffmpeg; chữ, phụ đề chạy chữ, hoạt hình, intro/outro vẽ bằng Remotion (`remotion/` trong repo, Studio luôn chạy ở cổng 3030, mở bằng nút 🎞 Remotion Studio trên thanh bên).

## 1 · Cố định
- Remotion chỉ vẽ lớp chữ / hoạt hình (ProRes 4444 trong suốt hoặc mp4 đặc); video quay luôn do ffmpeg cắt ghép. Remotion không giải mã nổi clip HEVC 10-bit.
- Mỗi tập là 1 thư mục `remotion/src/<mã tập>/` + `remotion/public/<mã tập>/` (clip H.264 30fps để xem trước), đăng ký composition trong `remotion/src/Root.tsx`.
- Clip gốc, transcript, script ffmpeg, bản xuất: thư mục raw của tập (khai ở `project.json → vlog.episodes[].raw`).
- Cắt từ đệm đầu câu và chỗ khựng; phụ đề chạy theo chữ; loudnorm −14 LUFS.

## 2 · Đổi theo từng sản phẩm
- Clip quay của tập, chủ đề, số tập, ngày.
- Hint mở đầu, hoạt hình minh hoạ của tập.
- Nhạc nền.

## 3 · Thứ tự bước
| # | Bước | Ra cái gì | Ai chốt | Trang |
|---|---|---|---|---|
| 1 | Lấy clip | clip quay hôm đó + quay màn hình | anh | `remotion.html` |
| 2 | Chép lời | transcript từng clip (mlx_whisper, mốc từng chữ) | máy | `remotion.html` |
| 3 | Chọn đoạn | bảng EDL + phụ đề để duyệt | anh duyệt | `remotion.html` |
| 4 | Dựng chữ + hoạt hình | composition trong Remotion Studio | anh xem | `remotion.html` |
| 5 | Render + ghép | file final.mp4 (ffmpeg + lớp Remotion) | máy | `remotion.html` |
| 6 | Soát + đăng | khung soát, đo LUFS, anh đăng tay | anh | `remotion.html` |

## 4 · Bài học
- Ghi vào `skills/` của dự án.

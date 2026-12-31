// Báo kết quả nút "Đọc lịch mới" (24/12/2026), dùng chung ở Nội dung và lịch + Bài đăng ở đâu.
// Vài kênh đọc hụt thì các kênh kia vẫn mới, nên nói rõ kênh nào giữ số cũ chứ không báo lỗi chung chung.
import { toast } from "./toast.js";
export function baoLich(r, doc) {
  const e = Object.entries(r.errors || {});
  if (!e.length) return toast("Đã đọc lịch mới của mọi kênh");
  const het = e.some(([, v]) => /hạn mức/.test(v));
  toast(`Đã đọc lịch mới, trừ ${e.map(x => x[0]).join(", ")}. Kênh này tạm giữ số lần đọc trước.` + (het ? " YouTube đang hết hạn mức, đợi một lúc rồi đọc lại." : ""), { ms: 15000, action: ["Đọc lại", doc] });
}

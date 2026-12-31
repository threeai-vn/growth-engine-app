// Mũi tên biểu đồ lên / xuống so với kỳ trước (21/12/2026). Xanh là tăng, hồng là giảm, không đổi hoặc chưa có số thì không vẽ.
import "./trend.css";

const nf = n => Number(n).toLocaleString("vi-VN");
// Kỳ trước quá nhỏ thì phần trăm phình vô nghĩa (15 → 1.442 là +9.513%), nên từ gấp 3 trở lên nói "gấp N lần"
const say = (now, old) => { const r = now / old, p = Math.round(Math.abs(r - 1) * 100); return r >= 3 ? `gấp ${nf(Math.round(r))} lần` : p < 1 ? "dưới 1%" : p + "%"; };

export default function Trend({ now, old, text, tail = "", title }) {
  if (now == null || old == null || now === old) return null;
  const up = now > old, t = text || (old > 0 ? say(now, old) : "mới có");
  return <span className={"trd " + (up ? "up" : "dn")} title={title || `7 ngày trước đó ${nf(old)}`}>
    <svg viewBox="0 0 24 24" role="img" aria-label={up ? "Tăng" : "Giảm"}>{up ? <path d="m3 17 6-6 4 4 8-8M15 7h6v6" /> : <path d="m3 7 6 6 4-4 8 8M15 17h6v-6" />}</svg>{t}{tail && <i>{tail}</i>}</span>;
}

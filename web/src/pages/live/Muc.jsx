// Ô nhập âm lượng 0–100 (23/12/2026, anh chốt: nhập số, không kéo). 0 = im hẳn; 1–100 trải đều theo dB trong khoảng an toàn của từng nguồn, nên để 100 cũng không vỡ tiếng quá mức.
// Gõ xong Enter hoặc bấm ra ngoài mới đổi: gõ "70" không bị nhảy qua mức 7 giữa buổi live.
import { useEffect, useState } from "react";
import { NHAC } from "./obs.js";

// [dB ở mức 1, dB ở mức 100, mức chuẩn]. Micro cho đẩy thêm 10 dB vì mic nhỏ; màn hình tối đa bằng tiếng gốc, chuẩn thấp hơn giọng; nhạc chuẩn nằm hẳn dưới giọng
export const KHOANG = { mic: [-20, 10, 67], man: [-30, 0, 80], [NHAC]: [-40, -5, 50] };
export const raDb = (m, [lo, hi]) => m <= 0 ? -100 : lo + (hi - lo) * (Math.min(100, m) - 1) / 99;
export const raMuc = (db, [lo, hi]) => db <= -99 ? 0 : Math.max(1, Math.min(100, Math.round(1 + (db - lo) / (hi - lo) * 99)));
export default function Muc({ k, db, ten, dat }) {
  const K = KHOANG[k], m = raMuc(db, K), [t, setT] = useState(String(m));
  useEffect(() => setT(String(m)), [m]);
  const di = v => { const n = Math.max(0, Math.min(100, Math.round(v))); setT(String(n)); if (n !== m) dat(raDb(n, K)); }, chot = () => t.trim() === "" || !isFinite(+t) ? setT(String(m)) : di(+t);
  return <span className="muc" role="group" aria-label={"Âm lượng " + ten}>
    <button type="button" aria-label={"Nhỏ bớt " + ten} disabled={m <= 0} onClick={() => di(m - 5)}>−</button>
    <input type="text" inputMode="numeric" role="spinbutton" aria-label={`Âm lượng ${ten}, 0 đến 100`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={m} title="Gõ 0 đến 100 rồi Enter. 0 là im hẳn." value={t} maxLength={3}
      onFocus={e => e.target.select()} onChange={e => setT(e.target.value.replace(/\D/g, ""))} onBlur={chot}
      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); chot(); e.target.select(); } else if (e.key === "Escape") { setT(String(m)); } else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); di((+t || 0) + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1)); } }} />
    <button type="button" aria-label={"To thêm " + ten} disabled={m >= 100} onClick={() => di(m + 5)}>+</button>
    <button type="button" className="chuan" disabled={m === K[2]} title={`Mức nên để cho ${ten}`} onClick={() => di(K[2])}>Chuẩn {K[2]}</button></span>;
}

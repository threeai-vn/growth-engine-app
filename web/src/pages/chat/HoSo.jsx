// Dự án còn thiếu gì, ngay dưới ô chat mới (29/12/2026). Máy kiểm ở tools/hoso.py. Bấm một mục: soạn sẵn lời nhờ (không tự gửi) hoặc mở đúng trang bổ sung.
// Đủ các mục cần trước thì không hiện gì.
import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { pageUrl } from "../../lib/terms.js";
import Go from "../../shell/Go.jsx";

export default function HoSo({ pid, onHoi }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let on = true; setD(null);
    const f = () => pid && api("/api/hoso?p=" + encodeURIComponent(pid)).then(r => on && setD(r && r.muc ? r : null));
    f(); addEventListener("focus", f);
    return () => { on = false; removeEventListener("focus", f); };
  }, [pid]);
  const thieu = d && d.id === pid ? d.muc.filter(m => !m.du) : [];
  if (!thieu.some(m => m.can)) return null;
  const co = d.muc.length - thieu.length;
  return <section className="hoso" aria-label="Hồ sơ dự án">
    <p><b>{d.name}</b> đã có {co}/{d.muc.length} mục hồ sơ. Bổ sung để bài viết đúng kênh hơn:</p>
    <div>{thieu.map(m => { const c = (m.can ? "can" : ""); return m.url
      ? <Go key={m.k} className={c} title={m.note} to={m.url === "connect" ? pageUrl("connect", "") : pageUrl("posts", pid, "v=brand")}>+ {m.ten}</Go>
      : <button key={m.k} type="button" className={c} title={m.note} onClick={() => onHoi(m.hoi)}>+ {m.ten}</button>; })}</div>
  </section>;
}

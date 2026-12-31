// Hộp "Dán link video mẫu": thêm reel (tải về + đọc mẫu) rồi tuỳ chọn cho Claude dựng luôn ở nền.
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { useV } from "./ctx.js";

export default function AddDialog({ onClose }) {
  const { pid, loadAll, openPhone, refresh } = useV();
  const [url, setUrl] = useState(""), [msg, setMsg] = useState("");
  const inp = useRef(null);
  useEffect(() => { setTimeout(() => inp.current && inp.current.focus(), 30); }, []);
  const go = action => async () => {
    const u = url.trim(); if (!u) return inp.current.focus();
    setMsg("Đang tải video…");
    const r = await api(`/api/add?url=${encodeURIComponent(u)}&p=${encodeURIComponent(pid)}`, true);
    if (r.error) return setMsg(r.error);
    await api(`/api/${action}?key=${encodeURIComponent(r.key)}`, true);
    // bản cũ tải lại cả trang rồi mở video vừa thêm; giờ tải lại dữ liệu tại chỗ
    await loadAll(); refresh(); onClose(); setTimeout(() => openPhone(r.key), 0);
  };
  return (
    <div className="dlg open add" onClick={e => { if (e.target === e.currentTarget) onClose(); }}><div className="dlgb">
      <button className="x2" aria-label="Đóng" onClick={onClose}>×</button>
      <h3>Thêm video mẫu</h3>
      <input ref={inp} type="url" id="addurl" value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => { if (e.key === "Enter") go("extract")(); }} aria-label="Link video" placeholder="Dán link reel Facebook, TikTok, Instagram hoặc Shorts" />
      <div className="row">
        <button className="btn" onClick={go("extract")}>Thêm</button>
        <button className="btn ghost" onClick={go("auto")}>Thêm và dựng luôn</button>
        <span className="meta" id="addmsg">{msg}</span>
      </div>
      <div className="hint">Máy tải video và đọc nội dung. “Dựng luôn” thì Claude làm tiếp bản của mình, mất khoảng 5 phút.</div>
    </div></div>
  );
}

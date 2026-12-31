// Khay trong Chat nhanh (21/12/2026): tệp Claude làm ra xem ngay tại chỗ. PDF, HTML, slide, ảnh mở to hết màn hình; loại khác mở ở trang Chat lớn.
import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { anhCua, BiaTep, Phong } from "../pages/chat/Tep.jsx";
import "../pages/chat.css";

export default function KhayNho({ cid, moc, mo }) {
  const [L, setL] = useState([]), [xem, setXem] = useState(null), [k, setK] = useState(0);
  const cho = L.some(b => b.xem && b.xem.k === "cho");
  useEffect(() => {
    let song = true;
    const lay = () => api("/api/chat_kit?c=" + encodeURIComponent(cid)).then(r => song && setL(r.bai || []));
    lay();
    const t = cho ? setInterval(lay, 2000) : 0;
    return () => { song = false; clearInterval(t); };
  }, [cid, moc, cho]);
  if (!L.length) return null;
  const b = L.find(x => x.id === xem), anh = b && b.loai !== "video" ? anhCua(b) : [];
  return <section className="rk-kh" aria-label="Khay của cuộc trò chuyện">
    <header><b>Khay</b><button type="button" onClick={mo}>Duyệt, góp ý ở trang Chat</button></header>
    {[...L].reverse().slice(0, 6).map(x => <button key={x.id} type="button" className="rk-ki" onClick={() => { if (x.loai !== "video" && anhCua(x).length) { setK(0); setXem(x.id); } else mo(); }}>
      <span>{x.loai === "tep" ? <BiaTep b={x} /> : x.loai === "video" ? <video src={x.media[0] + "#t=0.01"} muted playsInline preload="metadata" /> : <img src={x.media[0]} alt="" loading="lazy" />}</span>
      <b>{x.t}</b><small>{x.kt ? "Xem thử · " : x.st === "cho" ? "Chờ duyệt · " : ""}{x.loai === "tep" ? (x.xem ? x.xem.k === "cho" ? "Đang dựng bản xem" : x.xem.duoi : "Mất tệp") : x.loai === "video" ? "Video" : "Ảnh"}</small></button>)}
    {L.length > 6 && <button type="button" className="rk-kt" onClick={mo}>Xem cả {L.length} mục</button>}
    {anh.length > 0 && <Phong L={anh} k={Math.min(k, anh.length - 1)} setK={setK} ten={b.t} nhan={b.xem && b.xem.nhan} dong={() => setXem(null)} />}
  </section>;
}

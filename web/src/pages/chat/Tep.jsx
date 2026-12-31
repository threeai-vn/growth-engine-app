// Tệp trong khay (21/12/2026): PDF, slide, HTML xem từng trang như ảnh; Word, Excel, chữ đọc tại chỗ; âm thanh nghe được. Bản xem do tools/xemtep.py dựng.
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";

// Kịch bản .md trong khay: bấm là mở tab Quay, kịch bản nằm ngay trên camera (22/12/2026)
const quayTheo = async b => { const c = ((b.media[0] || "").match(/\/chatkit\/([^/]+)\//) || [])[1]; if (!c) return;
  const r = await api("/api/take_kichban", { cid: c, bai: b.id }); if (r.error) return toast(r.error, { err: true });
  dispatchEvent(new Event("rr-kb")); dispatchEvent(new Event("rr-quay")); };

export const anhCua = b => b.loai !== "tep" ? b.media : b.xem && b.xem.k === "trang" ? b.xem.f : [];

export function BiaTep({ b }) {
  const x = b.xem || {}, u = x.bia || (x.k === "trang" && x.f[0]);
  if (u) return <img src={u} alt="" loading="lazy" />;
  if (x.k === "phim") return <video src={x.f[0] + "#t=0.3"} muted playsInline preload="metadata" />;
  return <span className="kdu">{x.duoi || "TỆP"}</span>;
}

export default function Tep({ b, k, setK, mo }) {
  const x = b.xem, L = anhCua(b), i = Math.min(k, Math.max(L.length - 1, 0)), to = useRef(null);
  if (!x) return <div className="km"><p>Tệp này không còn trên máy.</p></div>;
  return <div className="ktp">
    {x.k === "trang" ? <div className="km"><img src={L[i]} className="kto" alt={`${b.t}, ${x.nhan ? x.nhan[i] : "trang " + (i + 1)}`} title="Bấm để phóng to" onClick={() => to.current.mo()} /></div>
      : x.k === "khung" ? <iframe className="kif" sandbox="" src={x.f[0]} title={"Nội dung " + x.ten} />
      : x.k === "tieng" ? <div className="kau">{x.bia && <img src={x.bia} alt="" />}<audio src={x.f[0]} controls preload="metadata" /></div>
      : x.k === "phim" ? <div className="km vd"><video src={x.f[0] + "#t=0.1"} controls playsInline preload="metadata" /></div>
      : x.k === "cho" ? <p className="none" role="status">Đang dựng bản xem trước…</p>
      : <p className="none">{x.loi}. Bạn mở tệp gốc để xem.</p>}
    {x.nhan ? <div className="kc" role="group" aria-label="Khổ màn hình">{x.nhan.map((n, j) => <button key={n} type="button" aria-pressed={j === i} onClick={() => setK(j)}>{n}</button>)}</div>
      : L.length > 1 && <div className="ktr"><button type="button" aria-label="Trang trước" disabled={!i} onClick={() => setK(i - 1)}>←</button><span>Trang {i + 1}/{L.length}</span><button type="button" aria-label="Trang sau" disabled={i >= L.length - 1} onClick={() => setK(i + 1)}>→</button></div>}
    <div className="kte"><span>{x.ten}{x.ghi ? ` · ${x.ghi}` : ""}</span>{x.duoi === "MD" && <button type="button" className="kqk" onClick={() => quayTheo(b)}>Quay theo kịch bản</button>}<a href={b.media[0]} download={x.ten}>Tải về</a><button type="button" className="tx" onClick={mo}>Mở trong Finder</button></div>
    <PhongMo ref_={to} L={L} k={i} setK={setK} ten={b.t} nhan={x.nhan} />
  </div>;
}

function PhongMo({ ref_, ...p }) {
  const d = useRef(null);
  ref_.current = { mo: () => d.current && d.current.showModal() };
  return <Hop d={d} {...p} />;
}
export function Phong({ dong, ...p }) {
  const d = useRef(null);
  useEffect(() => { d.current.showModal(); }, []);
  return <Hop d={d} dong={dong} {...p} />;
}
/* xem to hết màn hình: mở ra thấy trọn trang, bấm vào trang để phóng lớn / thu lại, ← → lật trang, Esc đóng */
function Hop({ d, L, k, setK, ten, nhan, dong }) {
  const than = useRef(null), [lon, setLon] = useState(false), di = n => { const m = Math.min(L.length - 1, Math.max(0, k + n)); if (m !== k) { setK(m); if (than.current) than.current.scrollTop = 0; } };
  return <dialog ref={d} className="kph" aria-label={"Xem to " + ten} onClose={() => { setLon(false); if (dong) dong(); }}
    onKeyDown={e => { if (e.metaKey || e.ctrlKey || e.altKey) return; e.stopPropagation(); if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); di(e.key === "ArrowRight" ? 1 : -1); } }}>
    <header><b>{ten}</b>{L.length > 1 && <span><button type="button" aria-label="Trước" disabled={!k} onClick={() => di(-1)}>←</button>{nhan ? nhan[k] : `${k + 1}/${L.length}`}<button type="button" aria-label="Sau" disabled={k >= L.length - 1} onClick={() => di(1)}>→</button></span>}
      <button type="button" aria-pressed={lon} onClick={() => setLon(!lon)}>{lon ? "Thu lại" : "Phóng lớn"}</button><button type="button" autoFocus onClick={() => d.current.close()}>Đóng</button></header>
    <div ref={than} onClick={e => { if (e.target === e.currentTarget) d.current.close(); }}>{L[k] && <img className={lon ? "lon" : ""} src={L[k]} alt={`${ten}, ${k + 1}`} onClick={() => setLon(!lon)} />}</div>
  </dialog>;
}

// Chữ để đăng trong tab Đã xuất (16/12): mỗi ô chữ có nút Chép riêng, nút chính dưới đáy làm việc anh cần nhất (lấy video + chép chữ đầu tiên). Dữ liệu: tools/chatpub.py state()
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { ask, toast } from "../../lib/toast.js";
import { pageUrl } from "../../lib/terms.js";
import Go from "../../shell/Go.jsx";

// Báo "Đã chép" ngay trên nút vừa bấm: thông báo nổi ở góc che mất nút chính
const useChep = () => { const [ok, setOk] = useState(false), T = useRef(0); useEffect(() => () => clearTimeout(T.current), []);
  return [ok, t => navigator.clipboard.writeText(t).then(() => { setOk(true); clearTimeout(T.current); T.current = setTimeout(() => setOk(false), 2200); }, () => toast("Không chép được", { err: true }))]; };
const gui = async (u, cid, b, put, ok) => { const r = await api("/api/dang_" + u, { cid, ...b }); if (r.error) { toast(r.error, { err: true }); return false; } put(r); toast(ok); return true; };
function O({ l, t }) { const [ok, copy] = useChep(); return <div className="oc"><div><span>{l}</span><button type="button" aria-live="polite" className={ok ? "ok" : ""} onClick={() => copy(t)}>{ok ? "Đã chép" : "Chép"}</button></div><p>{t}</p></div>; }

export default function Dang({ cid, doc, D, put }) {
  const [busy, setBusy] = useState(false), [ed, setEd] = useState(null), x = doc ? D.doc : D.ngang;
  const go = async (...a) => { setBusy(true); const r = await gui(a[0], cid, a[1], put, a[2]); setBusy(false); return r; };
  const open = () => setEd({ title: (x && x.title) || D.title, description: (x && x.description) || D.description });
  const name = p => (D.kenh.find(k => k[0] === p) || [p, p])[1], st = D.on && x ? x.st : "Chưa vào Chờ đăng", cap = x && (doc ? x.cap : x.description);
  return <div className="dg">
    <div className="dh"><em className={st === "Chờ đăng" ? "" : st === "Đã đăng" ? "done" : "thieu"}>{st}</em>
      <select aria-label="Đăng ở kênh" value={D.pid} disabled={busy} onChange={e => go("xep", { pid: e.target.value }, "Đã chuyển sang " + name(e.target.value))}>{D.kenh.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <span className="sp" />{D.on && x && !ed && cap && <button type="button" className="tx" onClick={open}>Sửa chữ</button>}</div>
    {!D.on || !x ? null : ed ? <div className="de"><label>Tiêu đề<input autoFocus value={ed.title} maxLength={200} onChange={e => setEd({ ...ed, title: e.target.value })} /></label>
      <label>Mô tả, kèm hashtag<textarea rows={9} value={ed.description} onChange={e => setEd({ ...ed, description: e.target.value })} /></label>
      <div className="da"><button type="button" onClick={() => setEd(null)}>Thôi</button><button type="button" className="luu" disabled={busy || !ed.title.trim() || !ed.description.trim()} onClick={async () => { if (await go("chu", ed, "Đã lưu cho cả bản dọc và bản ngang")) setEd(null); }}>Lưu</button></div></div>
      : cap ? doc ? <O l="Caption" t={cap} /> : <><O l="Tiêu đề" t={x.title} /><O l="Mô tả" t={cap} />{x.tags && <O l="Tag" t={x.tags} />}</>
        : <p className="dw">{x.viet ? "Máy đang viết caption…" : <>Chưa có caption. <button type="button" className="tx" onClick={open}>Viết caption</button></>}</p>}
    {D.on && x && x.st !== "Đã đăng" && <button type="button" className="tx rut" disabled={busy} onClick={async () => { if (await ask({ title: "Rút video này khỏi Chờ đăng?", html: "<p>Rút cả bản dọc và bản ngang của phiên. File đã xuất vẫn còn ở đây và trong thư mục thành phẩm.</p>", yes: "Rút ra" })) go("rut", {}, "Đã rút khỏi Chờ đăng"); }}>Rút khỏi Chờ đăng</button>}
  </div>;
}
export function Chinh({ cid, doc, D, put, file, name }) {
  const [ok, copy] = useChep(), [busy, setBusy] = useState(false), x = doc ? D.doc : D.ngang;
  if (!D.on || !x) return <div className="of"><button type="button" className="pri" disabled={busy} onClick={async () => { setBusy(true); await gui("xep", cid, { pid: D.pid }, put, "Đã vào Chờ đăng"); setBusy(false); }}>{busy ? "Đang đưa vào…" : "Đưa vào Chờ đăng"}</button></div>;
  const t = doc ? x.cap : x.title, l = doc ? "caption" : "tiêu đề";
  const lay = () => { const a = document.createElement("a"); a.href = file; a.download = name; a.click(); if (t) copy(t); };
  return <div className="of"><Go className="sec" to={doc ? pageUrl("videos", D.pid, "stat=mp4") + "#p=" + encodeURIComponent(x.key) : pageUrl("longreview", D.pid, "e=" + x.ep)}>{doc ? "Mở ở Video ngắn" : "Mở ở Đăng video dài"}</Go>
    <button type="button" className="pri" aria-live="polite" onClick={lay}>{ok ? `Đã chép ${l}, đang tải video` : t ? `Tải video + chép ${l}` : "Tải video"}</button></div>;
}

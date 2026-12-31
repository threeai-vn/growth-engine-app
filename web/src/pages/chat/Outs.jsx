// Tab Đã xuất (xếp lại 16/12): chọn khổ ở trên → xem video → chữ để đăng → 1 nút chính dưới đáy. Dữ liệu: tools/chatcut.py outs()
import { useState } from "react";
import { api } from "../../lib/api.js";
import Trong from "./Trong.jsx";
import { ask, toast } from "../../lib/toast.js";
import { Ic } from "./Bar.jsx";
import Dang, { Chinh } from "./Dang.jsx";

const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`, MB = n => (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + " MB";
const when = t => { const d = new Date(t * 1000), h = d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? h : `${d.getDate()}/${d.getMonth() + 1} ${h}`; };
export default function Outs({ cid, data, setData, onPlay }) {
  const [sel, setSel] = useState(""), L = (data && data.list) || [], R = (data && data.render) || {}, D = data && data.dang;
  const x = L.find(o => o.id === sel) || L.find(o => o.doc) || L[0], url = o => `/chatout/${cid}/${o.id}.mp4`;
  const same = x ? L.filter(o => o.doc === x.doc) : [], moi = x === same[0], put = d => setData(v => ({ ...v, dang: d }));
  const del = async o => {
    if (!await ask({ title: `Xoá "${o.name}"?`, html: "<p>File được đưa vào Thùng rác của máy. Bản dựng vẫn còn, bạn xuất lại được.</p>", yes: "Xoá", danger: true })) return;
    const r = await api("/api/out_del", { cid, id: o.id }); if (r.error) toast(r.error, { err: true }); else { setSel(""); setData(r); } };
  const finder = async () => { const r = await api("/api/out_open", { cid, id: x.id }); if (r.error) toast(r.error, { err: true }); };
  return <section className="rec outs" aria-label="Video đã xuất" tabIndex={-1}>
    {R.st === "run" && <div className="prg" role="status"><div><b>{R.msg || "Đang xuất"}</b><span>{R.pct || 0}%</span></div><progress max="100" value={R.pct || 0} /></div>}
    {R.st === "err" && <p className="rbad" role="alert">{R.msg}</p>}
    {x ? <>
      <div className="osc">
        <div className="ot">
          <div className="bk" role="group" aria-label="Khổ video">{[[true, "Dọc 9:16"], [false, "Ngang 16:9"]].map(([d, l]) => { const o = L.find(y => y.doc === d); return <button key={l} type="button" aria-pressed={x.doc === d} disabled={!o} title={o ? l : "Chưa xuất khổ này"} onClick={() => setSel(o.id)}>{l}</button>; })}</div>
          <span className="sp" />
          <button type="button" className="ib" aria-label="Mở trong Finder" title="Mở trong Finder" onClick={finder}><Ic k="dir" /></button>
          <a className="ib" href={url(x)} download={x.name} aria-label="Tải video" title="Tải video"><Ic k="out" /></a>
          <button type="button" className="ib del" aria-label="Xoá bản này" title="Xoá bản này" onClick={() => del(x)}><Ic k="bin" /></button>
        </div>
        <div className={"ov" + (x.doc ? " up" : "")}><video key={x.id + (x.bia || "")} src={url(x) + (x.bia ? "?v=" + x.bia : "") + "#t=0.01"} controls playsInline preload="metadata" /></div>
        <div className="om"><span>{[mmss(x.dur), MB(x.size), "xuất " + when(x.t), x.bia ? "có ảnh bìa" : "chưa có ảnh bìa"].join(" · ")}</span>
          {same.length > 1 && <select aria-label="Chọn bản đã xuất" value={x.id} onChange={e => setSel(e.target.value)}>{same.map((o, i) => <option key={o.id} value={o.id}>{i ? "Bản cũ" : "Bản mới nhất"} · {when(o.t)}</option>)}</select>}</div>
        {x.old && <p className="old">Bản dựng đã sửa sau lần xuất này. Muốn có chỗ sửa mới thì xuất lại.</p>}
        {D && moi && <Dang key={x.doc} cid={cid} doc={x.doc} D={D} put={put} />}
      </div>
      {D && moi && <Chinh cid={cid} doc={x.doc} D={D} put={put} file={url(x)} name={x.name} />}
    </> : R.st !== "run" && data && <Trong k="out" h="Chưa xuất video nào" p="Xem bản dựng, ưng thì bấm Xuất video. File sẽ nằm ở đây." nut={[["Mở Bản dựng", onPlay]]} />}
  </section>;
}

// Tab Ảnh bìa của reel 1 phút: title hook + mặt anh. Mỗi dòng hook 1 bìa, chọn 1 bìa thì máy dán vào khung đầu video. Máy vẽ: tools/bia1p.py
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import BiaYt from "./BiaYt.jsx";
import Trong from "./Trong.jsx";
import { toast } from "../../lib/toast.js";
import { Ic } from "./Bar.jsx";

const src = x => `/bia1p.jpg?t=${encodeURIComponent(x.title)}&m=${x.mat}&n=${x.mau}`, plain = t => t.replace(/\s*\/\s*/g, " ").replace(/[[\]]/g, "");
// Phiên có bộ bìa YouTube thì tab mở thẳng YouTube, bấm "Reel dọc" để về bìa reel như cũ
export default function Bia({ pid, ...o }) {
  const [bo, setBo] = useState(null), [yt, setYt] = useState(true);
  useEffect(() => { let on = true; api("/api/thumbstudio?p=" + encodeURIComponent(pid || "")).then(r => on && setBo((r.list || []).filter(b => b.chat === o.cid))); return () => { on = false; }; }, [pid, o.cid]);
  if (!bo) return <section className="rec bia"><p className="none">Đang mở…</p></section>;
  if (!bo.length) return <Reel {...o} />;
  const nut = <div className="bk" role="group" aria-label="Loại bìa">{[[true, "YouTube"], [false, "Reel dọc"]].map(([v, l]) => <button key={l} type="button" aria-pressed={yt === v} onClick={() => setYt(v)}>{l}</button>)}</div>;
  return yt ? <section className="rec bia" aria-label="Ảnh bìa" tabIndex={-1}>{nut}<BiaYt pid={pid} bo={bo} /></section> : <Reel {...o} nut={nut} />;
}
function Reel({ cid, onAsk, onPicked, nut }) {
  const [D, setD] = useState(null), [sel, setSel] = useState(""), [txt, setTxt] = useState(""), [busy, setBusy] = useState(""), [ttl, setTtl] = useState(""), [ng, setNg] = useState(false), seq = useRef(0);
  const L = (D && D.list) || [], x = L.find(o => o.id === sel) || L.find(o => o.id === (D && D.pick)) || L[0];
  const take = r => { if (r.error) toast(r.error, { err: true }); else setD(r); return !r.error; };
  useEffect(() => { let on = true; const f = async () => { const n = seq.current, r = await api("/api/bia?c=" + cid); if (on && n === seq.current && r.list) setD(r); }; f(); const t = setInterval(f, 4000); return () => { on = false; clearInterval(t); }; }, [cid]);
  useEffect(() => { setTtl(x ? x.title : ""); }, [x && x.id, x && x.title]);
  const post = async (u, b) => { seq.current++; const r = await api(u, { cid, ...b }); seq.current++; return r; };
  const add = async () => { const titles = txt.split("\n").map(s => s.trim()).filter(Boolean); if (!titles.length) return; setBusy("add"); const r = await post("/api/bia_them", { titles }); setBusy(""); if (take(r)) { setTxt(""); setSel(r.list[r.list.length - titles.length].id); } };
  const edit = b => post("/api/bia_sua", { id: x.id, ...b }).then(take);
  const pick = async () => { setBusy("pick"); const r = await post("/api/bia_chon", { id: x.id }); setBusy(""); if (take(r)) { onPicked(); toast(r.video.length ? `Đã dán bìa vào khung đầu video ${r.video.join(" và ")}` : "Đã chọn. Lúc xuất video máy sẽ tự dán bìa này"); } };
  const save = async () => { const r = await post("/api/bia_luu", {}); r.error ? toast(r.error, { err: true }) : toast(`Đã lưu ${r.n} bìa (dọc + ngang) vào thư mục "${r.dir}" trong thư mục thành phẩm`); };
  if (!D) return <section className="rec bia"><p className="none">Đang mở…</p></section>;
  return <section className="rec bia" aria-label="Ảnh bìa" tabIndex={-1}>
    {nut}{!x && <Trong k="bia" h="Chưa có ảnh bìa" p="Gõ hook ở ô dưới, mỗi dòng ra một bìa để mình chọn." />}
    {x && <div className="bk" role="group" aria-label="Khổ bìa">{[[false, "Dọc 9:16"], [true, "Ngang 16:9"]].map(([v, l]) => <button key={l} type="button" aria-pressed={ng === v} onClick={() => setNg(v)}>{l}</button>)}</div>}
    {x && <div className={"bx" + (ng ? " ng" : "")}>
      <img key={x.id + ng} className={ng ? "ngang" : ""} src={src(x) + (ng ? "&k=ngang" : "")} alt={"Bìa: " + plain(x.title)} />
      <div className="bc">
        <label htmlFor="bia-t">Title hook</label>
        <input id="bia-t" value={ttl} maxLength={90} onChange={e => setTtl(e.target.value)} onBlur={() => ttl.trim() && ttl !== x.title && edit({ title: ttl })} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        <small>Dấu / để xuống dòng, [ngoặc vuông] để tô khối</small>
        <b>Mặt</b><div className="bm">{D.mat.map(([k, l]) => <button key={k} type="button" aria-pressed={x.mat === k} aria-label={l} title={l} onClick={() => edit({ mat: k })}><img src={src({ title: "·", mat: k, mau: x.mau })} alt="" loading="lazy" /></button>)}</div>
      </div></div>}
    {x && <div className="pva"><a href={src(x) + (ng ? "&k=ngang" : "")} download={plain(x.title) + (ng ? " 16x9" : " 9x16") + ".jpg"}><Ic k="out" />Tải ảnh {ng ? "ngang" : "dọc"}</a><button type="button" className="pri" disabled={!!busy || D.pick === x.id} onClick={pick}>{busy === "pick" ? "Đang dán vào video…" : D.pick === x.id ? "✓ Đang dùng bìa này" : "Dùng bìa này"}</button></div>}
    {L.length > 0 && <div className="bl">{L.map(o => <div key={o.id} className={o === x ? "on" : ""}><button type="button" aria-pressed={o === x} aria-label={plain(o.title)} onClick={() => setSel(o.id)}><img src={src(o)} alt="" loading="lazy" />{D.pick === o.id && <i>Đang dùng</i>}</button>
      <button type="button" className="bd" aria-label="Bỏ bìa này" title="Bỏ bìa này" onClick={() => post("/api/bia_sua", { id: o.id, xoa: true }).then(take)}><Ic k="x" /></button></div>)}</div>}
    <div className="ba"><textarea rows={3} value={txt} onChange={e => setTxt(e.target.value)} placeholder={"Mỗi dòng một hook, mỗi hook ra một bìa\nCó AI rồi khỏi thuê người?"} aria-label="Danh sách hook" onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); add(); } }} />
      <div><button type="button" className="sec" onClick={onAsk}>Nhờ Claude viết hook</button>{L.length > 1 && <button type="button" className="sec" onClick={save}>Lưu {L.length} bìa, cả 2 khổ</button>}<button type="button" className="pri" disabled={!txt.trim() || !!busy} onClick={add}>Tạo bìa</button></div></div>
  </section>;
}

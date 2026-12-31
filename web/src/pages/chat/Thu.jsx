// Nghe thử giọng ngay trong phiên chat (20/12/2026): mỗi câu đọc bằng mọi giọng, đặt cạnh nhau để nghe so, chọn 1 giọng. Máy chủ: tools/chatvo.py (thu, thu_set)
import { useEffect, useRef, useState } from "react";
import { api, usePoll } from "../../lib/api.js";
import Trong from "./Trong.jsx";
import { toast } from "../../lib/toast.js";

export default function Thu({ cid, onAsk }) {
  const [d, setD] = useState(null), [bad, setBad] = useState(""), [text, setText] = useState(""), [busy, setBusy] = useState(false), [on, setOn] = useState(""), [pct, setPct] = useState(0);
  const a = useRef(null), alive = useRef(true);
  const load = async () => { const r = await api("/api/chat_thu?c=" + cid); if (alive.current) r.error ? setBad(r.error) : (setBad(""), setD(r)); };
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false; a.current && a.current.pause(); }; }, []);
  const wait = !!d && !d.err && d.c.some(c => d.v.some(v => !c.a[v.id]));
  usePoll(load, 2000, wait);
  const post = async b => { const r = await api("/api/vo_thu", { cid, ...b }); if (!alive.current) return false; if (r.error) { toast(r.error, { err: true }); return false; } setD(r); return true; };
  const play = (k, url) => { const x = a.current; if (on === k) { x.pause(); return setOn(""); }
    x.src = url; setPct(0); setOn(k); x.play().catch(e => { if (e.name !== "AbortError") { setOn(""); toast("Không phát được câu này", { err: true }); } }); };
  const add = async e => { e.preventDefault(); if (!text.trim() || busy) return; setBusy(true); const ok = await post({ text }); if (!alive.current) return; setBusy(false); if (ok) setText(""); };
  const pick = d && d.v.find(v => v.id === d.pick);
  return <section className="rec th" aria-label="Nghe thử giọng">
    <audio ref={a} onEnded={() => setOn("")} onTimeUpdate={e => setPct(e.target.duration ? e.target.currentTime / e.target.duration * 100 : 0)} />
    <form onSubmit={add}><input aria-label="Câu muốn nghe thử" maxLength={300} value={text} onChange={e => setText(e.target.value)} placeholder="Gõ câu bạn muốn nghe thử" /><button type="submit" className="pri" disabled={!text.trim() || busy}>Đọc thử</button></form>
    {(bad || (d && d.err)) && <p className="er" role="alert">{bad || d.err}<button type="button" className="txt" onClick={() => bad ? load() : post({ lai: true })}>Thử lại</button></p>}
    <div className="ls">{d && (d.c.length ? d.c.map(c => <article key={c.id}><small>{c.nhan}</small><p>{c.t}</p>
      <div className="vv">{d.v.map(v => { const k = c.id + v.id, run = on === k, u = c.a[v.id]; return <button key={v.id} type="button" className={run ? "run" : ""} disabled={!u} aria-label={u ? `${run ? "Dừng" : "Nghe"} ${v.t}` : `${v.t} chưa đọc xong`} onClick={() => play(k, u)}>
        {u && <svg viewBox="0 0 24 24" aria-hidden="true"><path d={run ? "M8.500 5v14M15.500 5v14" : "M7.500 5v14l11.500-7z"} /></svg>}{u ? v.t : d.err ? `${v.t}: lỗi` : `${v.t}: đang đọc`}{run && <i style={{ width: pct + "%" }} />}</button>; })}</div></article>)
      : <Trong k="thu" h="Chưa có câu nào" p="Gõ một câu ở trên, máy đọc bằng từng giọng để bạn nghe so." />)}</div>
    {d && d.c.length > 0 && <><div className="ck"><span id="th-ck">{pick ? "Giọng bạn chọn" : "Nghe xong, chọn 1 giọng"}</span><div className="vv" role="radiogroup" aria-labelledby="th-ck">{d.v.map(v => <button key={v.id} type="button" role="radio" aria-checked={d.pick === v.id} onClick={() => post({ pick: d.pick === v.id ? "" : v.id })}>{v.t}</button>)}</div></div>
      <div className="foot"><span /><button type="button" className="pri" disabled={!pick} onClick={() => onAsk(`Bạn chọn ${pick.t} (${pick.id}). Dùng giọng này đọc lại giúp mình.`)}>Nhờ Claude đọc lại bằng giọng này</button></div></>}
  </section>;
}

// Bảng cắt cạnh Remotion Studio cho video gửi từ phiên chat (16/12/2026, tools/chatcut.py). Bấm câu = bỏ / lấy lại câu đó, Studio tự cập nhật.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, usePoll } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { Brief, Look, Todo, useBrief } from "./Tasks.jsx";
import "../chat.css";

const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
export default function CutPanel({ cid, comp, setComp }) {
  const [d, setD] = useState(null), [err, setErr] = useState(""), nav = useNavigate(), busy = useRef(false);
  const load = async () => { if (busy.current) return; const r = await api("/api/chat_cut?c=" + cid); if (busy.current) return; if (r.error) setErr(r.error); else { setErr(""); setD(r); } };
  usePoll(load, 4000);   // Claude cũng cắt được từ bên chat
  useEffect(() => { if (d && !comp.startsWith(d.comp)) setComp(d.comp + (d.look.style === "r1p" ? "-Doc" : "")); }, [d && d.comp, comp]);
  const act = async (clip, act, ...v) => { if (busy.current) return; busy.current = true; const r = await api("/api/cut_act", { cid, clip, act, v }); busy.current = false; if (r.error) toast(r.error, { err: true }); else setD(r); };
  const doc = comp.endsWith("-Doc"), [todo, setTodo] = useState([]), [ti, setTi] = useState(null);
  const call = async (u, b) => { const r = await api("/api/" + u, { cid, ...b }); if (r.error) toast(r.error, { err: true }); else if (r.clips) setD(r); return !r.error; };
  const B = useBrief(cid, () => [], b => { look({ style: b.style, cap: b.phu_de, grade: b.chinh_mau, music: b.nhac, end: b.man_ket, title: b.tieu_de }); setTodo(b.viec); });
  const look = v => call("cut_look", { look: v }), R = (d && d.render) || {};
  return <aside className="rv cut" aria-label="Cắt video">
    <div className="rv-h"><h2>Cắt video{d ? " · " + mmss(d.dur) : ""}</h2><button type="button" className="rv-b ghost" onClick={() => nav("/chat?c=" + cid)}>← Về phiên quay</button>{d && d.chat && <button type="button" className="rv-b ghost" onClick={() => nav("/chat?c=" + d.chat)}>Mở phiên dựng</button>}</div>
    {err && <p className="mute">{err}</p>}
    {d && <div className="rv-comps">{[["", "Ngang 16:9"], ["-Doc", "Dọc 9:16"]].map(([s, l]) => <button key={s} type="button" className={doc === !!s ? "on" : ""} onClick={() => setComp(d.comp + s)}>{l}</button>)}</div>}
    {d && <section className="cl"><b>Dựng</b>
      <label className="ti">Tiêu đề <input type="text" maxLength={80} placeholder="Hiện 4 giây đầu, để trống là không có" value={ti ?? (d.look.title || "")} onChange={e => setTi(e.target.value)} onKeyDown={e => e.key === "Enter" && e.target.blur()} onBlur={async () => { if (ti !== null) { await look({ title: ti }); setTi(null); } }} /></label>
      <Look v={d.look} set={look} /></section>}
    {d && <section className="cl"><b>Nhờ Claude dựng tiếp</b>{d.brief && !B.text && <p className="mute">Đề bài trước: {d.brief.concept || d.brief.text}</p>}<Brief B={B} /><Todo v={todo} set={setTodo} />
      <button type="button" className="rv-b" disabled={B.busy || (!todo.length && !B.brief)} onClick={async () => { if (await call("cut_ask", { todo, brief: B.brief })) { setTodo([]); B.reset(); toast("Đã giao Claude ở phiên dựng"); } }}>Giao Claude</button></section>}
    {d && <p className="mute">Bấm vào câu để bỏ, bấm lại để lấy về.</p>}
    {d && d.clips.map((c, i) => <section key={c.id} className="cl">
      <div className="ch"><b>Đoạn {i + 1} · {mmss(c.segs.reduce((x, [a, b]) => x + b - a, 0))}</b><span />
        <button type="button" aria-label="Đưa lên trước" title="Đưa lên trước" disabled={!i} onClick={() => act(c.id, "move", i)}>↑</button>
        <button type="button" aria-label="Đưa xuống sau" title="Đưa xuống sau" disabled={i === d.clips.length - 1} onClick={() => act(c.id, "move", i + 2)}>↓</button>
        <button type="button" title="Gỡ khỏi bản dựng, video gốc vẫn còn trong phiên" onClick={() => act(c.id, "del")}>Gỡ</button></div>
      <div className="co">{c.cams.length > 1 && <select aria-label="Máy quay" value={c.k} onChange={e => act(c.id, "cam", e.target.value)}>{c.cams.map((k, j) => <option key={k} value={k}>{c.camn[j]}</option>)}</select>}
        <label><input type="checkbox" checked={!c.raw} onChange={e => act(c.id, "raw", e.target.checked ? 0 : 1)} />Tự bỏ ừm à, chỗ im</label></div>
      {doc && <label className="fx">Khung dọc <input type="range" min="0" max="1" step=".01" key={c.k + (c.fx || {})[c.k]} defaultValue={(c.fx || {})[c.k] ?? .5} aria-label="Vị trí khung dọc, trái sang phải"
        onPointerUp={e => act(c.id, "fx", +e.target.value)} onKeyUp={e => act(c.id, "fx", +e.target.value)} /></label>}
      {c.sents.map((s, j) => <button key={j} type="button" className={"st" + (s.off ? " off" : "")} aria-pressed={!s.off} onClick={() => act(c.id, s.off ? "on" : "off", j + 1)}><i>{mmss(s.a)}</i><span>{s.t}</span></button>)}
      {!c.sents.length && <p className="mute">Đoạn này không có lời nói.</p>}
      {c.x.length > 0 && <p className="mute">Claude cắt thêm {c.x.length} chỗ. <button type="button" className="lk" onClick={() => act(c.id, "uncut")}>Lấy lại</button></p>}
    </section>)}
    {d && d.clips.length > 0 && <div className="out">
      {R.st === "run" ? <p className="mute" role="status">{R.msg}{R.pct ? ` · ${R.pct}%` : "…"}</p> : R.st === "err" ? <p className="bad" role="alert">{R.msg}</p>
        : R.st === "ok" ? <p className="mute">✓ {R.msg} <button type="button" className="lk" onClick={() => call("cut_open", {})}>Mở trong Finder</button></p> : null}
      <button type="button" className="rv-b pri big" disabled={R.st === "run"} onClick={() => call("cut_render", { doc })}>{R.st === "run" ? "Đang xuất…" : `Xuất video ${doc ? "dọc 9:16" : "ngang 16:9"}`}</button></div>}
    {d && !d.clips.length && <p className="mute">Bản dựng đang trống. Về phiên chat chọn video để gửi sang.</p>}
  </aside>;
}

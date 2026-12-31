// Thu tiếng lồng giọng ngay trong phiên chat (19/12/2026): lời đọc ở trên, nút thu ở giữa, các bản đã thu ở dưới. Máy chủ: tools/chatvo.py
// Micro mở thô (không lọc ồn, không tự chỉnh âm lượng) để giữ giọng thật, Claude xử lý tiếng lúc lồng.
import { useEffect, useRef, useState } from "react";
import { api, mem, usePoll } from "../../lib/api.js";
import Trong from "./Trong.jsx";
import { ask, toast } from "../../lib/toast.js";
import { Wave, mmss } from "./Rec.jsx";
import { micNen } from "../../lib/mic.js";

const short = l => (l || "Micro").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "");
const lines = s => s.split("\n").map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^\[(.+?)\]\s*(.*)$/); return m ? [m[1], m[2]] : ["", x]; });
const hhmm = t => new Date(t * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

function Take({ m, cid, on, onPlay, reload }) {
  const a = useRef(null), [t, setT] = useState(0), [run, setRun] = useState(false), pk = m.peaks || [];
  useEffect(() => { if (!on && a.current) a.current.pause(); }, [on]);
  const toggle = () => { const x = a.current; if (run) return x.pause(); onPlay(m.id); x.play().catch(() => toast("Không phát được bản này", { err: true })); };
  const star = async () => { const r = await api("/api/vo_star", { cid, id: m.id, on: !m.star }); if (r.error) toast(r.error, { err: true }); reload(); };
  const del = async () => {
    if (!await ask({ title: `Xoá bản thu ${hhmm(m.t)} · ${mmss(m.dur)}?`, yes: "Xoá", danger: true })) return;
    const r = await api("/api/vo_del", { cid, id: m.id }); if (r.error) toast(r.error, { err: true }); reload(); };
  return <article className={m.star ? "on" : ""}>
    <audio ref={a} src={m.url} preload="metadata" onPlay={() => setRun(true)} onPause={() => setRun(false)} onEnded={() => { setRun(false); setT(0); }} onTimeUpdate={e => setT(e.target.currentTime)} />
    <div className="row"><button type="button" className="ib" aria-label={run ? "Dừng nghe" : "Nghe bản này"} title={run ? "Dừng nghe" : "Nghe bản này"} onClick={toggle}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={run ? "M8.5 5v14M15.500 5v14" : "M7.500 5v14l11.500-7z"} /></svg></button>
      <button type="button" className="pk" aria-label="Sóng giọng, bấm để nhảy tới" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); a.current.currentTime = (e.clientX - r.left) / r.width * m.dur; if (!run) toggle(); }}>
        <svg viewBox={`0 0 ${pk.length || 1} 100`} preserveAspectRatio="none" aria-hidden="true">{pk.map((v, i) => { const h = Math.max(4, Math.pow(v, .6) * 100); return <rect key={i} x={i} y={50 - h / 2} width=".7" height={h} fill={i / pk.length * m.dur < t ? "#D4FF4F" : "#6f7685"} />; })}</svg></button>
      <time>{mmss(t || m.dur)}</time>
      <button type="button" className="star" aria-pressed={!!m.star} aria-label={m.star ? "Bỏ chọn bản này" : "Chọn bản này để lồng"} title={m.star ? "Đã chọn, bấm để bỏ" : "Chọn bản này để lồng"} onClick={star}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.100-4.500-4.200 6.100-.8z" /></svg></button>
      <button type="button" className="ib del" aria-label="Xoá bản thu" title="Xoá bản thu" onClick={del}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 12.500h9l1-12.500M10.200 10.500v5.500M13.800 10.500v5.500" /></svg></button></div>
    <small className={m.db > -0.3 || m.err ? "warn" : ""}>{hhmm(m.t)} · {m.db > -0.3 ? "Tiếng bị rè vì quá to, ngồi xa micro hơn một chút · " : ""}{m.status === "dang" ? "đang chép lời…" : m.err || m.text}</small>
  </article>;
}

export default function Vo({ cid, onBusy, onAsk }) {
  const [d, setD] = useState(null), [edit, setEdit] = useState(null), [mics, setMics] = useState([]), [mic, setMic] = useState(() => mem("rr-take-mic") || mem("prac-mic") || "");
  const [s, setS] = useState(null), [bad, setBad] = useState(""), [on, setOn] = useState(false), [saving, setSaving] = useState(false), [sec, setSec] = useState(0), [quiet, setQuiet] = useState(false), [lost, setLost] = useState(null), [playing, setPlaying] = useState("");
  const root = useRef(null), rec = useRef(null), alive = useRef(true), t0 = useRef(0), chon = useRef(false);
  const load = async () => { const r = await api("/api/chat_vo?c=" + cid); if (!alive.current) return; r.error ? setBad(r.error) : setD(r); };
  useEffect(() => { alive.current = true; load(); root.current.focus(); return () => { alive.current = false; rec.current && rec.current.state !== "inactive" && rec.current.stop(); }; }, []);
  usePoll(load, 1500, !!(d && d.list.some(m => m.status === "dang")));
  useEffect(() => {
    let dead = false, st = null; setS(null); setBad("");
    const get = id => navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    get(mic).catch(e => { if (e.name === "NotAllowedError" || !mic) throw e; return get(""); }).then(async x => {
      if (dead) return x.getTracks().forEach(t => t.stop()); st = x; setS(x);
      x.getTracks()[0].onended = () => { if (rec.current && rec.current.state !== "inactive") rec.current.stop(); setBad("Micro bị ngắt, chọn lại micro"); };
      const l = (await navigator.mediaDevices.enumerateDevices()).filter(v => v.kind === "audioinput" && v.deviceId && !["default", "communications"].includes(v.deviceId)); if (!dead) { setMics(l); const n = micNen(l); if (!chon.current && n && n !== mic) setMic(n); }   // mic không dây luôn được ưu tiên
    }).catch(e => !dead && setBad(e.name === "NotAllowedError" ? "Chrome chưa được phép dùng micro. Bấm biểu tượng cạnh địa chỉ trang để bật" : "Không mở được micro"));
    return () => { dead = true; st && st.getTracks().forEach(t => t.stop()); };
  }, [mic]);
  useEffect(() => { onBusy(on || saving || !!lost); return () => onBusy(false); }, [on, saving, lost]);
  useEffect(() => { if (!on && !saving && !lost) return; const f = e => e.preventDefault(); addEventListener("beforeunload", f); return () => removeEventListener("beforeunload", f); }, [on, saving, lost]);
  useEffect(() => { if (!on) return; const t = setInterval(() => { const x = (Date.now() - t0.current) / 1000; setSec(x); if (x > 900) stop(); }, 200); return () => clearInterval(t); }, [on]);
  const send = async b => { setSaving(true); setLost(null); const r = await api("/api/vo_add?c=" + cid, b); if (!alive.current) return; setSaving(false); if (r.error) { setLost(b); return toast(r.error, { err: true }); } load(); };
  const start = () => {
    if (!s || on || saving || lost) return; setPlaying("");
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t)), L = [], r = rec.current = new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 256e3 });
    r.ondataavailable = e => e.data.size && L.push(e.data); r.onstop = () => { if (alive.current) setOn(false); send(new Blob(L, { type: r.mimeType })); };
    r.start(1000); t0.current = Date.now(); setSec(0); setOn(true);
  };
  const stop = () => rec.current && rec.current.state !== "inactive" && rec.current.stop();
  const K = useRef(null); K.current = e => {   // phím cách chỉ thu khi đang đứng ở ngăn này, không ở ô chữ hay nút khác
    const f = e.target.closest && e.target.closest("input,textarea,select,button,a,[contenteditable]");
    if (e.isComposing || e.code !== "Space" || !root.current || !root.current.contains(e.target) || (f && !f.classList.contains("rb"))) return;
    e.preventDefault(); e.stopPropagation(); if (!e.repeat) on ? stop() : start(); };
  useEffect(() => { const f = e => K.current(e); document.addEventListener("keydown", f, true); return () => document.removeEventListener("keydown", f, true); }, []);
  const save = async () => { const r = await api("/api/vo_script", { cid, text: edit }); if (r.error) return toast(r.error, { err: true }); setD(x => ({ ...x, script: edit })); setEdit(null); };
  const L = d ? lines(d.script) : [], pick = d && d.list.find(m => m.star);
  return <section className="rec vo" aria-label="Thu tiếng" ref={root} tabIndex={-1}>
    {edit !== null ? <div className="vs"><textarea aria-label="Lời đọc" autoFocus value={edit} onChange={e => setEdit(e.target.value)} placeholder="Mỗi câu một dòng. Muốn ghi hình đang hiện thì để trong ngoặc vuông ở đầu dòng: [Hình 3 anh em] Tấm hình này…" />
      <div className="act"><button type="button" className="txt" onClick={() => setEdit(null)}>Thôi</button><button type="button" className="pri" onClick={save}>Lưu lời đọc</button></div></div>
      : d && <div className="vs">{L.length ? <ol>{L.map(([h, x], i) => <li key={i}>{h && <small>{h}</small>}{x}</li>)}</ol> : <Trong k="vo" h="Chưa có lời đọc" p="Có lời ở đây thì bạn vừa nhìn vừa thu." nut={[["Nhờ viết lời đọc", () => onAsk("Viết lời đọc cho mình thu tiếng, ghi vào tab Thu tiếng của phiên này. Nội dung: ")], ["Tự gõ", () => setEdit("")]]} />}
        {!on && L.length > 0 && <button type="button" className="txt" onClick={() => setEdit(d.script)}>Sửa lời đọc</button>}</div>}
    <div className="snd"><Wave stream={s} on={on} onQuiet={setQuiet} />
      <select aria-label="Micro" value={mics.some(m => m.deviceId === mic) ? mic : ""} disabled={on || saving} onChange={e => { chon.current = true; mem("rr-take-mic", e.target.value); setMic(e.target.value); }}><option value="">Micro mặc định</option>{mics.map(m => <option key={m.deviceId} value={m.deviceId}>{short(m.label)}</option>)}</select></div>
    <div className="ctl"><span className="tm">{on ? mmss(sec) : ""}</span>
      {lost ? <button type="button" className="rb" onClick={() => send(lost)}>Lưu lại bản vừa thu</button> : <button type="button" className={"rb" + (on ? " on" : "")} disabled={!on && (!s || saving)} onClick={on ? stop : start}><i />{saving ? "Đang lưu…" : on ? "Dừng" : "Thu"}</button>}
      <span className={"hint" + (bad || lost || quiet ? " warn" : "")}>{lost ? <button type="button" className="txt" onClick={() => setLost(null)}>Bỏ bản này</button> : bad || (quiet && s ? "Chưa nghe thấy giọng, bạn kiểm micro" : "Phím cách để thu / dừng")}</span></div>
    <div className="tk">{d && d.list.map(m => <Take key={m.id} m={m} cid={cid} on={playing === m.id} onPlay={setPlaying} reload={load} />)}</div>
    {d && d.list.length > 0 && <div className="foot"><span>{pick ? "" : "Bấm ☆ để chọn bản cần lồng"}</span>
      <button type="button" className="pri" disabled={!pick || on || saving} onClick={() => onAsk(`Lồng bản thu mình đã chọn ★ (${hhmm(pick.t)}, ${Math.round(pick.dur)} giây) vào video giúp mình.`)}>Nhờ Claude lồng vào</button></div>}
  </section>;
}

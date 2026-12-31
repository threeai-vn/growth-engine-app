// Hộp Cài đặt (21/12/2026): hiệu suất máy, nhật ký đỉnh từng tác vụ, dịch vụ nền (cả Remotion), tài khoản AI.
// Mở bằng nút ở cuối thanh bên hoặc ⌘, · mở đúng mục bằng openSettings("ai"). Dữ liệu: /api/perf (tools/perf.py).
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, usePoll } from "../lib/api.js";
import { useAi } from "../lib/ai.jsx";
import { toast } from "../lib/toast.js";
import AiCards, { LOGO } from "./AiCards.jsx";
import Icon from "./icons.jsx";
import "./settings.css";

let setG = () => {};
export const openSettings = (tab = "perf") => setG(tab);
const TABS = [["perf", "Hiệu suất"], ["log", "Nhật ký tác vụ"], ["svc", "Dịch vụ"], ["ai", "Tài khoản AI"]];
const GB = 1024 ** 3;
const num = (x, d = 1) => x.toLocaleString("vi-VN", { maximumFractionDigits: d, minimumFractionDigits: 0 });
const mem = b => b >= GB * .95 ? num(b / GB) + " GB" : Math.round(b / 1024 ** 2) + " MB";
const dur = s => s < 60 ? Math.round(s) + " giây" : s < 3600 ? Math.round(s / 60) + " phút" : `${Math.floor(s / 3600)} giờ ${Math.round(s % 3600 / 60)} phút`;
const hm = t => new Date(t * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
const when = t => { const d = new Date(t * 1000); return d.toDateString() === new Date().toDateString() ? hm(t) : `${d.getDate()}/${d.getMonth() + 1} ${hm(t)}`; };
const tok = n => n >= 1e6 ? num(n / 1e6) + " triệu" : n >= 1e3 ? Math.round(n / 1e3) + " nghìn" : String(n);

const Meter = ({ v, lv, label }) => <div className={"st-m " + (lv || "")} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)}><i style={{ width: Math.min(100, Math.max(v, 1)) + "%" }} /></div>;
const Tile = ({ label, value, sub, v, lv }) => <div className="st-t"><span>{label}</span><b>{value}</b><Meter v={v} lv={lv} label={label} /><small>{sub}</small></div>;

const CH = [["ram", "RAM"], ["cpu", "CPU"]];
function Chart({ day, total }) {
  const [k, setK] = useState("ram"), [at, setAt] = useState(null), box = useRef(null), [w, setW] = useState(760);
  useEffect(() => { const o = new ResizeObserver(e => setW(Math.max(280, e[0].contentRect.width))); o.observe(box.current); return () => o.disconnect(); }, []);
  const H = 170, L = 46, R = 12, T = 22, B = 24, max = k === "ram" ? Math.ceil(total / GB) : 100;
  const val = p => k === "ram" ? p.ram / GB : p.cpu, say = v => k === "ram" ? num(v) + " GB" : Math.round(v) + "%";
  const t1 = day[day.length - 1].t, t0 = Math.min(day[0].t, t1 - 1800), X = t => L + (t - t0) / (t1 - t0) * (w - L - R), Y = v => T + (1 - v / max) * (H - T - B);
  const { path, peak } = useMemo(() => {
    let d = "", prev = 0, pk = day[0];
    for (const p of day) { d += (prev && p.t - prev <= 180 ? "L" : "M") + X(p.t).toFixed(1) + " " + Y(val(p)).toFixed(1); prev = p.t; if (val(p) > val(pk)) pk = p; }   // máy ngủ thì để hở, không nối
    return { path: d, peak: pk };
  }, [day, k, w, max]);
  const move = x => { const t = t0 + (x - L) / (w - L - R) * (t1 - t0); setAt(day.reduce((a, p) => Math.abs(p.t - t) < Math.abs(a.t - t) ? p : a)); };
  const ticks = []; const step = t1 - t0 > 6 * 3600 ? 4 * 3600 : t1 - t0 > 7200 ? 3600 : 900; const off = new Date().getTimezoneOffset() * 60;
  for (let t = Math.ceil((t0 - off) / step) * step + off; t <= t1; t += step) ticks.push(t);
  const px = X(peak.t), h = at || null;
  return <section>
    <div className="st-h"><h3>24 giờ qua</h3><div className="st-seg">{CH.map(([v, l]) => <button key={v} type="button" aria-pressed={k === v} onClick={() => setK(v)}>{l}</button>)}</div></div>
    <div className="st-ch" ref={box}>
      <svg width={w} height={H} role="img" tabIndex={0} aria-label={`${k === "ram" ? "RAM" : "CPU"} 24 giờ qua, cao nhất ${say(val(peak))} lúc ${hm(peak.t)}`}
        onPointerMove={e => move(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return; e.preventDefault(); setAt(a => day[Math.min(day.length - 1, Math.max(0, (a ? day.indexOf(a) : day.length - 1) + d))]); }}>
        {[0, max / 2, max].map(v => <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} className="gr" /><text x={L - 8} y={Y(v) + 4} textAnchor="end">{k === "ram" ? num(v) + " GB" : v + "%"}</text></g>)}
        {ticks.map(t => <text key={t} x={X(t)} y={H - 6} textAnchor={X(t) > w - R - 18 ? "end" : "middle"}>{hm(t)}</text>)}
        <path d={path} className="ln" />
        <circle cx={px} cy={Y(val(peak))} r="4.5" className="dt" />
        <text className="pk" x={Math.min(w - R, Math.max(L, px))} y={Y(val(peak)) - 9} textAnchor={px > w - 110 ? "end" : px < L + 60 ? "start" : "middle"}>Đỉnh {say(val(peak))}</text>
        {h && <><line x1={X(h.t)} x2={X(h.t)} y1={T} y2={H - B} className="cx" /><circle cx={X(h.t)} cy={Y(val(h))} r="4.5" className="dt" /></>}
      </svg>
      {h && <div className="st-tip" style={{ left: Math.min(w - 220, Math.max(0, X(h.t) + (X(h.t) > w / 2 ? -226 : 12))) }}><b>{say(val(h))}</b><span>{hm(h.t)} · Studio {mem(h.st)}</span>{h.top && <span>{h.top}</span>}</div>}
    </div>
    {day.length < 30 && <p className="st-n">Bắt đầu ghi từ {hm(day[0].t)}, mỗi phút 1 điểm.</p>}
  </section>;
}

const Bars = ({ list }) => { const m = Math.max(...list.map(x => x[1]), 1); return <ul className="st-b">{list.map(([n, v, hi]) => <li key={n} className={hi ? "hi" : ""}><span>{n}</span><div><i style={{ width: v / m * 100 + "%" }} /></div><b>{mem(v)}</b></li>)}</ul>; };

function Usage({ list }) {
  return <section><h3>Mức dùng AI</h3><ul className="st-u">{list.map(x => <li key={x.id}>
    <img src={LOGO[x.id]} alt="" /><div><b>{x.name}</b><small>{!x.on ? "Chưa kết nối" : x.today.n ? `Hôm nay ${x.today.n} lượt chat, viết ${tok(x.today.out)} token` : "Hôm nay chưa chat lượt nào"}</small></div>
    <div className="q">{x.quota ? x.quota.w.map(w => <div key={w.k}><span>Hạn mức {w.k}: <b>{w.pct}%</b></span><Meter v={w.pct} lv={w.pct >= 90 ? "bad" : w.pct >= 75 ? "warn" : ""} label={`Hạn mức ${w.k} của ${x.name}`} />
      <small>{w.reset ? `làm mới ${when(w.reset)}` : ""}{Date.now() / 1000 - x.quota.t > 3600 ? ` · đo lúc ${when(x.quota.t)}` : ""}</small></div>)
      : x.on && <small>{x.id === "gemini" ? "Google không báo hạn mức qua khoá API" : "Có số sau lượt chat đầu tiên"}</small>}</div></li>)}</ul></section>;
}

function Perf({ D }) {
  const r = D.ram, dk = D.disk, lv = { 2: "warn", 4: "bad" }[r.level] || "", dl = dk.free < 5 * GB ? "bad" : dk.free < 15 * GB ? "warn" : "", sd = D.studio_disk || {};
  return <>
    <p className={"st-v " + D.verdict.lv} role="status"><i aria-hidden="true">{D.verdict.lv === "ok" ? "✓" : "!"}</i>{D.verdict.say}</p>
    <div className="st-ts">
      <Tile label="RAM" value={`${num(r.used / GB)} / ${num(r.total / GB, 0)} GB`} v={r.used / r.total * 100} lv={lv} sub={r.swap > GB / 4 ? `${mem(r.swap)} đang phải ghi tạm ra ổ` : "Chưa phải ghi tạm ra ổ"} />
      <Tile label="CPU" value={D.cpu + "%"} v={D.cpu} lv={D.cpu >= 90 ? "warn" : ""} sub={`${D.ncpu} nhân`} />
      <Tile label="GPU" value={D.gpu == null ? "Không đo được" : D.gpu + "%"} v={D.gpu || 0} sub="Giọng đọc, làm ảnh dùng nhiều" />
      <Tile label="Ổ cứng còn trống" value={num(dk.free / GB, 0) + " GB"} v={(1 - dk.free / dk.total) * 100} lv={dl} sub={`trên ${num(dk.total / GB, 0)} GB`} />
    </div>
    {D.day.length > 0 && <Chart day={D.day} total={r.total} />}
    <div className="st-2">
      <section><h3>Đang giữ RAM</h3><Bars list={[["Growth Engine", D.studio, 1], ...D.apps.filter(a => a[1] > GB / 5)].sort((a, b) => b[1] - a[1])} /></section>
      <section><h3>Growth Engine trên ổ cứng{sd.total ? `: ${mem(sd.total)}` : ""}</h3>{sd.parts ? <Bars list={sd.parts} /> : <p className="st-n">Đang đo lần đầu…</p>}</section>
    </div>
    <Usage list={D.usage} />
  </>;
}

function Log({ D }) {
  const [by, setBy] = useState("t0");
  const L = by === "t0" ? D.log : [...D.log].sort((a, b) => b[by] - a[by]);
  return <>
    <section><h3>Đang chạy</h3>{D.tasks.length ? <ul className="st-r">{D.tasks.map((a, i) => <li key={i}><div><b>{a.kind}</b><span>{a.name}</span></div><small>{dur(D.t - a.t0)} · RAM {mem(a.now)}, đỉnh {mem(a.ram)} · CPU {a.cpunow}%</small></li>)}</ul> : <p className="st-n">Không có tác vụ nào.</p>}</section>
    <section><div className="st-h"><h3>Đã xong</h3><div className="st-seg">{[["t0", "Mới nhất"], ["ram", "Nặng RAM nhất"], ["cpu", "Nặng CPU nhất"]].map(([v, l]) => <button key={v} type="button" aria-pressed={by === v} onClick={() => setBy(v)}>{l}</button>)}</div></div>
      {L.length ? <div className="st-tb"><table><thead><tr><th>Tác vụ</th><th>Lúc</th><th>Chạy trong</th><th>RAM đỉnh</th><th>CPU đỉnh</th></tr></thead>
        <tbody>{L.slice(0, 100).map((a, i) => <tr key={a.t0 + "-" + i}><td><b>{a.kind}</b><span title={a.name}>{a.name}</span></td><td>{when(a.t0)}</td><td>{dur(a.secs)}</td><td>{mem(a.ram)}</td><td>{a.cpu}%</td></tr>)}</tbody></table></div>
        : <p className="st-n">Chưa có tác vụ nào xong từ lúc bắt đầu ghi. Lượt chat, xuất video, quét kênh chạy từ 5 giây trở lên sẽ hiện ở đây.</p>}
      <p className="st-n">CPU tính trên cả {D.ncpu} nhân. RAM gồm cả tiến trình con của tác vụ.</p></section>
  </>;
}

function Services({ D, reload, close }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const remo = async on => { setBusy(true); const r = await api("/api/remotion_" + (on ? "start" : "stop"), true); setBusy(false); if (r.error) toast(r.error, { err: true }); reload(); };
  const Row = s => <li key={s.id}><i className={s.ok ? "ok" : s.off || s.starting ? "idle" : "bad"} aria-hidden="true">{s.ok ? "✓" : s.off ? "–" : s.starting ? "…" : "!"}</i><div><b>{s.name}</b><small>{s.for}</small></div>
    <span>{s.starting ? "Đang bật" : s.off ? "Đã tắt" : !s.ok ? (s.tool ? "Chưa cài" : "Không chạy") : s.ram ? mem(s.ram) : s.tool ? "Sẵn sàng" : "Đang chạy"}</span>
    {s.id === "remotion" && <button type="button" className="ai-b g" disabled={busy || s.starting} onClick={() => remo(!s.ok)}>{s.ok ? "Tắt" : "Bật"}</button>}</li>;
  const P = D.services;
  return <><section><h3>Chạy nền</h3><ul className="st-s">{P.filter(s => !s.tool).map(Row)}</ul></section>
    <section><div className="st-h"><h3>Công cụ trên máy</h3><button type="button" className="ai-b g" onClick={() => { close(); nav("/batdau"); }}>Cài và chạy thử</button></div><ul className="st-s">{P.filter(s => s.tool).map(Row)}</ul></section></>;
}

export default function Settings() {
  const [tab, setTab] = useState(""), [D, setD] = useState(null), dlg = useRef(null);
  const { ai, load } = useAi();
  setG = setTab;
  const get = async () => { const r = await api("/api/perf"); if (r.ram) setD(r); };
  usePoll(get, 3000, !!tab && tab !== "ai");
  useEffect(() => { const d = dlg.current; if (tab && !d.open) d.showModal(); if (!tab && d.open) d.close(); if (tab === "ai") load(true); }, [tab]);
  useEffect(() => { const k = e => { if ((e.metaKey || e.ctrlKey) && e.key === ",") { e.preventDefault(); setTab(t => t ? "" : "perf"); } }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  return <dialog id="st" ref={dlg} aria-label="Cài đặt" onClose={() => setTab("")} onClick={e => { if (e.target === dlg.current) setTab(""); }} onKeyDown={e => { if (!(e.metaKey || e.ctrlKey)) e.stopPropagation(); }}>
    <div className="st-w">
      <header><h2>Cài đặt</h2><nav tabIndex={-1}>{TABS.map(([k, l]) => <button key={k} type="button" aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>{l}</button>)}</nav><button type="button" className="st-x" aria-label="Đóng" onClick={() => setTab("")}>×</button></header>
      <div className="st-c" key={tab}>{tab === "ai" ? <><AiCards />{ai && ai.list.length > 1 && <p className="st-n">Việc tự động như viết kịch bản, làm theo mẫu cần Claude. AI khác hiện chỉ dùng để chat.</p>}</> : !tab ? null : !D ? <p className="st-n">Đang đo máy…</p> : tab === "perf" ? <Perf D={D} /> : tab === "log" ? <Log D={D} /> : <Services D={D} reload={get} close={() => setTab("")} />}</div>
    </div>
  </dialog>;
}

// Nút ở cuối thanh bên (24/12/2026): 3 số RAM, CPU, hạn mức AI; chấm trên icon khi máy cần để ý (RAM căng, ổ gần đầy). Bấm = mở Cài đặt
export function PerfButton({ onOpen }) {
  const [v, setV] = useState(null);
  usePoll(() => api("/api/perf?brief=1").then(r => { if (r.lv) setV(r); }), 10000);
  const a = v && v.ai, bad = v && v.lv !== "ok";
  const N = [["RAM", v && v.ram, v && v.ramlv], ["CPU", v && v.cpu, v && v.cpu >= 90 ? "warn" : ""], [a ? a.name : "AI", a && a.pct, a ? (a.pct >= 90 ? "bad" : a.pct >= 75 ? "warn" : "") : ""]];
  const tip = ["Cài đặt (⌘,)", bad && v.say, a && `Hạn mức ${a.name}: ` + a.w.map(w => `${w.k} ${w.pct}%${w.reset ? `, làm mới ${when(w.reset)}` : ""}`).join(" · ")].filter(Boolean).join("\n");
  return <button type="button" className="rr-btn" id="rr-set" title={tip} aria-label={"Cài đặt. " + N.map(([l, n]) => `${l} ${n == null ? "chưa có số" : n + "%"}`).join(", ") + (bad ? ". " + v.say : "")} onClick={onOpen}>
    <span className="gi"><Icon k="gear" />{bad && <b className={v.lv} />}</span>
    {N.map(([l, n, lv]) => <span key={l} className={"nb " + (lv || "")}><small>{l}</small><em>{n == null ? "–" : n + "%"}</em></span>)}
  </button>;
}

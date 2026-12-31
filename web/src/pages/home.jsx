// Trang chủ (21/12/2026): gõ việc cần làm là mở phiên chat · tổng quan số của mọi dự án, bấm 1 dòng là vào làm đúng dự án đó, mũi tên lên / xuống so với 7 ngày trước đó. Kết nối AI nằm ở Cài đặt → Tài khoản AI; chưa nối AI nào thì trang khoá (Locked.jsx) tự hiện.
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, mem } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import { pageUrl } from "../lib/terms.js";
import { toast } from "../lib/toast.js";
import ModelSelect from "../shell/ModelSelect.jsx";
import Trend from "../shell/Trend.jsx";
import "../shell/ai.css";
import Go from "../shell/Go.jsx";
import Av from "../shell/Av.jsx";
import { openNewProject } from "../shell/ProjectDlg.jsx";
import { enterUrl, thuocBai } from "../shell/focus.js";
import "./home.css";

const nf = n => Number(n).toLocaleString("vi-VN");
const dm = s => s ? s.slice(8, 10) + "/" + s.slice(5, 7) : "";

// Việc chờ duyệt của 1 dự án, tách theo loại để bấm là tới đúng trang duyệt. Tổng = waitOf + bài trong khay
const viecOf = (id, s, bai) => [
  [bai, "bài đăng", pageUrl("duyetnhanh", "", "pj=" + id)],
  [s.review, "video ngắn", pageUrl("videos", id, "stat=review")],
  [(s.ep || {}).review, "bản dựng", pageUrl("remotion", id)],
  [(s.vlong || {}).review, "bản dài", pageUrl("longreview", id)],
  [s.bia, "ảnh bìa", pageUrl("thumbs", id)],
].filter(x => x[0] > 0);

// Bảng chỉ có dự án có số hoặc có việc, còn lại gập ở dòng cuối (thanh bên vẫn đủ).
function Overview() {
  const { projects } = useApp(), [N, setN] = useState(null), [K, setK] = useState(null), [mo, setMo] = useState(false);
  useEffect(() => {
    const f = () => { api("/api/nha").then(r => setN(r.du_an || {})); api("/api/chat_kit?c=*").then(r => setK(r.ngay ? r : {})); };
    f(); const t = setInterval(() => { if (!document.hidden) f(); }, 60000);
    addEventListener("rr-bai", f); return () => { clearInterval(t); removeEventListener("rr-bai", f); };
  }, []);
  if (!projects) return <p className="ai-sub">Đang tải dự án…</p>;
  const all = projects.map(p => {
    const x = (N || {})[p.id] || {}, s = p.stats || {};
    const day = K && K.ngay && K.ngay[p.id] ? Object.values(K.ngay[p.id]).slice(0, 7) : null;
    const bai = ((K && K.bai) || []).filter(b => thuocBai(b, "", p.id) && b.st !== "sua" && !b.qua).length;
    return { p, x, viec: viecOf(p.id, s, bai), dang: s.ready || 0, lich: day && day.reduce((a, b) => a + b, 0) };
  });
  const hien = r => r.x.xem != null || r.x.fb != null || r.x.yt != null || r.viec.length > 0 || r.dang > 0 || r.lich > 0;
  const co = all.filter(hien), rows = co.length ? co : all, khac = co.length ? all.filter(r => !hien(r)) : [];
  const has = rows.filter(r => r.x.xem != null), sum = f => has.reduce((a, r) => a + (f(r) || 0), 0);
  const xem = sum(r => r.x.xem), fb7 = sum(r => r.x.fb7), upto = has.map(r => r.x.ngay).sort().at(-1);
  const wait = !N || !K, v = n => wait ? "…" : n == null ? "–" : nf(n), dau = n => (n > 0 ? "+" : "") + nf(n);
  return <section className="hm">
    <div className="hm-hd"><h2>7 ngày qua</h2>{upto && <p>
      <span><b>{nf(xem)}</b> lượt xem Facebook <Trend now={xem} old={sum(r => r.x.truoc)} /></span>
      <span><b>{dau(fb7)}</b> theo dõi <Trend now={fb7} old={sum(r => r.x.fb7t)} /></span>
      <span className="to">tính tới {dm(upto)}</span></p>}</div>
    <div className="hm-t" role="table" aria-label="Số của từng dự án">
      <div className="hm-r h" role="row">{["Dự án", "Chờ bạn duyệt", "Lượt xem", "Theo dõi", "Lịch 7 ngày tới"].map(x => <span role="columnheader" key={x}>{x}</span>)}</div>
      {rows.map(({ p, x, viec, dang, lich }) => { const yt = x.fb == null && x.yt != null; return <div className="hm-r" role="row" key={p.id}>
        <span role="cell" className="nm"><Av id={p.id} name={p.name} /><Go to={enterUrl(p.id)} title={"Vào làm " + p.name}>{p.name}</Go></span>
        <span role="cell" className={"vc" + (viec.length ? "" : " z")}>{viec.length ? viec.map(([n, l, to]) => <Go key={l} to={to} title={`Mở ${n} ${l} đang chờ duyệt của ${p.name}`}><b>{nf(n)}</b> {l}</Go>) : wait ? "…" : "Không có"}</span>
        <span role="cell" data-l="Lượt xem" className={x.xem == null ? "z" : ""}><b>{v(x.xem)}</b><small>{x.xem != null && <Trend now={x.xem} old={x.truoc} />}</small></span>
        <span role="cell" data-l="Theo dõi" className={x.fb == null && !yt ? "z" : ""}><b>{v(yt ? x.yt : x.fb)}</b><small>{yt ? "YouTube" : x.fb7 ? <Trend now={x.fb7} old={0} text={dau(x.fb7)} title="Theo dõi Facebook tăng giảm trong 7 ngày" /> : ""}</small></span>
        <span role="cell" data-l="Lịch 7 ngày tới" className={lich ? "" : "z"}><b>{v(lich)}</b><small>{dang > 0 && nf(dang) + " video chờ đăng"}</small></span>
      </div>; })}
    </div>
    <div className="hm-ft">
      {!wait && khac.length > 0 && <button type="button" aria-expanded={mo} onClick={() => setMo(!mo)}>{mo ? "Ẩn bớt" : `${khac.length} dự án chưa có số`}</button>}
      {!wait && mo && khac.map(({ p }) => <Go key={p.id} to={enterUrl(p.id)}>{p.name}</Go>)}
      <button type="button" className="new" onClick={openNewProject}>Tạo dự án</button>
    </div>
  </section>;
}

export default function Home() {
  useTitle("Trang chủ", { noProject: true });
  const nav = useNavigate(), [sp] = useSearchParams();
  const [text, setText] = useState(() => sp.get("viec") || ""), [busy, setBusy] = useState(false);
  const [model, setModel] = useState(() => mem("rr-chatp-model") || "");
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    const r = await api("/api/chat_send", { id: "", text, pid: "", model, files: [], takes: [], adopt: [] });
    if (r.id) return nav(pageUrl("chat", "", "pj=&c=" + r.id).slice(4));
    setBusy(false); toast(r.error || "Chưa gửi được", { err: true });
  };
  return <main className="ai-home">
    <h1>Hôm nay bạn muốn làm gì?</h1>
    <div className="ai-ask">
      <textarea rows={2} autoFocus aria-label="Việc cần làm" value={text} placeholder="Ví dụ: làm cho mình 1 bài ảnh về cách tính tiền lãi"
        onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
      <div className="ai-bar"><ModelSelect value={model} onChange={v => { setModel(v); mem("rr-chatp-model", v); }} /><button type="button" className="ai-b" disabled={busy || !text.trim()} onClick={send}>{busy ? "Đang mở…" : "Bắt đầu chat"}</button></div>
    </div>
    <Overview />
  </main>;
}

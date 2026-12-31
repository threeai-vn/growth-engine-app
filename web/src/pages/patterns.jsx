// Công thức viral: mây từ khoá + bảng xếp hạng BPM / nhịp cảnh / hook / khung kể của video đối thủ đã đọc mẫu.
// Chuyển từ tools/patterns.html sang React (22/11/2026). Dữ liệu: GET /api/patterns?p=.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import { pageUrl } from "../lib/terms.js";
import { restartServer } from "../lib/toast.js";
import Go from "../shell/Go.jsx";
import "./patterns.css";

const num = n => n == null ? "–" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : String(Math.round(n));
const PAL = ["#ffd84d", "#ff9f43", "#ff6a3d", "#f8f1d4", "#7bdff2", "#b8f28b"];
// ảnh trong dữ liệu là đường dẫn tương đối kiểu "media/x.jpg": ở /app/... phải thêm "/" đầu
const abs = u => !u || /^(https?:|data:|\/)/.test(u) ? u : "/" + u;

function Table({ rows, label, first, onPick }) {
  if (!rows.length) return <div className="sub">Chưa có dữ liệu.</div>;
  const mx = Math.max(...rows.map(r => r.avg_views)) || 1;
  return (
    <table className="rank"><tbody><tr><th>#</th><th>{label}</th><th className="num">Video</th><th>View TB</th><th className="num">Tổng view</th><th className="num">Viral x TB</th></tr>
      {rows.map((r, i) => { const w = Math.max(4, 70 * r.avg_views / mx), t = r.label ?? r.kw;
        return <tr key={i} onClick={() => onPick(t, r.keys)}><td>{i + 1}</td><td className="kw">{t}{i === 0 && first && <span className="best">CAO NHẤT</span>}</td>
          <td className="num">{r.n}</td><td className="barc"><i style={{ width: w + "%" }} /><span style={{ position: "relative", marginLeft: w + 4 + "%" }}>{num(r.avg_views)}</span></td>
          <td className="num">{num(r.views)}</td><td className="num">{r.avg_viral}x</td></tr>; })}
    </tbody></table>
  );
}

function Cloud({ rows, pick, onPick }) {
  if (!rows.length) return <div className="sub">Chưa có từ khoá: bấm "Bóc nội dung" để Claude đọc câu chuyện từng video.</div>;
  const top = rows.slice(0, 60), mx = Math.max(...top.map(r => r.views)) || 1, mn = Math.min(...top.map(r => r.views));
  const sz = v => 13 + 34 * Math.sqrt((v - mn) / Math.max(1, mx - mn));
  // trộn thứ tự cố định (không ngẫu nhiên) cho mây trông đều
  const order = top.map((r, i) => ({ ...r, i })).sort((a, b) => (a.kw.length * 7 + a.i) % 11 - (b.kw.length * 7 + b.i) % 11);
  return (
    <div className="cloud">{order.map(r => (
      <span key={r.i} className={pick && pick.title === r.kw ? "on" : ""} onClick={() => onPick(r.kw, r.keys)} title={`${r.kw}: ${r.n} video · ${num(r.views)} view · viral ${r.avg_viral}x`}
          style={{ fontSize: sz(r.views).toFixed(1) + "px", color: PAL[r.i % PAL.length], opacity: (0.55 + 0.45 * (r.views - mn) / Math.max(1, mx - mn)).toFixed(2) }}>{r.kw}</span>))}
    </div>
  );
}

export default function Patterns() {
  const { pid } = useApp();
  useTitle("Công thức viral");
  const [P, setP] = useState(null), [err, setErr] = useState(false);
  const [pick, setPick] = useState(null);   // {title, keys}
  const [redo, setRedo] = useState(null);   // chữ tiến độ bóc lại
  const vidsEl = useRef(null), scrollNext = useRef(false);
  const load = useCallback(() => api(`/api/patterns?p=${encodeURIComponent(pid)}`).then(d => { if (d.error || !d.videos) setErr(true); else { setErr(false); setP(d); } }), [pid]);
  useEffect(() => { setP(null); setPick(null); load(); }, [load]);
  useEffect(() => { const f = () => load(); addEventListener("rr-changed", f); return () => removeEventListener("rr-changed", f); }, [load]);
  useEffect(() => { if (scrollNext.current && vidsEl.current) { scrollNext.current = false; vidsEl.current.scrollIntoView({ behavior: "smooth", block: "center" }); } }, [pick]);

  const onPick = (title, keys) => { scrollNext.current = true; setPick({ title, keys }); };
  // Bóc lại lần lượt các video bóc bằng bản cũ: gọi /api/extract rồi chờ /api/state hết chạy
  const doRedo = async () => {
    const ks = P.outdated_keys || [];
    for (let i = 0; i < ks.length; i++) {
      setRedo(`Đang bóc ${i + 1}/${ks.length}…`);
      await api(`/api/extract?key=${encodeURIComponent(ks[i])}`, true);
      let run = true;
      while (run) { await new Promise(r => setTimeout(r, 2500)); const st = await api(`/api/state?key=${encodeURIComponent(ks[i])}`); run = (st[ks[i]] || {}).running; }
    }
    setRedo(null); load();
  };
  const markOpen = key => { try { sessionStorage.setItem("rr-open", key); } catch {} };

  let body;
  if (!P) body = err ? <div className="empty">Chưa kết nối được máy chủ của app. <button className="btn" type="button" onClick={restartServer}>Khởi động lại</button></div> : <div className="empty">Đang tải…</div>;
  else if (!P.videos.length) body = <div className="empty">Chưa có video nào được bóc nội dung. Về trang video, bấm "Bóc nội dung tất cả video đang hiện".</div>;
  else {
    const shown = pick ? P.videos.filter(v => pick.keys.includes(v.key)) : P.videos.slice(0, 12);
    body = <>
      {P.outdated > 0 && <div className="note">{P.outdated} video được bóc bằng bản cũ nên chưa có BPM / câu chuyện / từ khoá.{" "}
        <button disabled={!!redo} onClick={doRedo} style={{ marginLeft: 8, background: "var(--v-lime)", border: 0, borderRadius: 7, padding: "5px 10px", fontWeight: 700, cursor: "pointer" }}>Bóc lại {P.outdated} video (~40s/video)</button> <span>{redo}</span></div>}
      <section className="box w12"><h2>Từ khoá chủ đề</h2><div className="sub">Chữ càng to = tổng lượt xem của các video có từ khoá đó càng cao. Bấm vào một từ để xem video.</div><Cloud rows={P.keywords} pick={pick} onPick={onPick} /></section>
      <section className="box w6"><h2>Nhịp nhạc (BPM)</h2><div className="sub">Xếp theo lượt xem trung bình của video trong mỗi khoảng BPM.</div><Table rows={P.bpm} label="BPM" first onPick={onPick} /></section>
      <section className="box w6"><h2>Tốc độ đổi cảnh</h2><div className="sub">Trung vị số giây mỗi cảnh, xếp theo lượt xem trung bình.</div><Table rows={P.pace} label="Giây / cảnh" first onPick={onPick} /></section>
      <section className="box w6"><h2>Từ khoá theo lượt xem</h2><div className="sub">Thứ tự theo tổng lượt xem.</div><Table rows={P.keywords.slice(0, 25)} label="Từ khoá" first onPick={onPick} /></section>
      <section className="box w6"><h2>Chủ đề theo lượt xem</h2><div className="sub">Chủ đề chính Claude rút ra từ mỗi video.</div><Table rows={P.topics.slice(0, 15)} label="Chủ đề" first onPick={onPick} />
        <h2 style={{ marginTop: 18 }}>Tốc độ đổi chữ</h2><div className="sub">Trung vị số giây giữa 2 lần chữ trên màn hình đổi.</div><Table rows={P.text_pace} label="Giây / lần đổi chữ" first onPick={onPick} /></section>
      <section className="box w6"><h2>Kiểu hook 2 giây đầu</h2><div className="sub">&nbsp;</div><Table rows={P.hooks.slice(0, 12)} label="Hook" first onPick={onPick} /></section>
      <section className="box w6"><h2>Khung kể chuyện</h2><div className="sub">&nbsp;</div><Table rows={P.structures.slice(0, 12)} label="Khung kể" first onPick={onPick} /></section>
      <section className="box w12"><h2>{pick ? `Video: ${pick.title}` : "Video nhiều view nhất"}{pick && <span className="filter" onClick={() => setPick(null)}>× bỏ lọc</span>}</h2><div className="sub">Bấm để mở trong trang video.</div>
        <div className="vids" ref={vidsEl}>{shown.map(v => (
          <Go key={v.key} className="vd" to={pageUrl("videos", pid)} onClick={() => markOpen(v.key)}><div className="im" style={v.thumb ? { backgroundImage: `url('${abs(v.thumb)}')` } : undefined} />
            <div className="t"><b>{num(v.views)} view · {v.viral}x</b><span>{v.bpm ? v.bpm + " BPM" : "– BPM"} · {v.scene_s ?? "–"}s/cảnh</span><span>{v.topic || "chưa phân tích"}</span></div></Go>))}</div></section>
    </>;
  }

  return (
    <div className="pg-patterns">
      <header><h1>☁ Công thức viral</h1>{/* link ← Dự án của bản cũ luôn bị ẩn (hidden), giữ nguyên: thanh bên đã có */}
        <span className="meta">{P && `${P.videos.length} video đã bóc · ${num(P.videos.reduce((a, v) => a + v.views, 0))} lượt xem`}</span></header>
      <main id="main">{body}</main>
    </div>
  );
}

// ③ Đăng: hẹn giờ (nếu có) + Bộ đăng 4 nền tảng dùng chung với Bài đăng (lib/PubKit.jsx).
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { useV } from "./ctx.js";
import PubKit from "../../lib/PubKit.jsx";
import { dt, fmtAt, postJSON } from "./util.js";

const PN = { fb: "Facebook", yt: "YouTube" };
export default function PubPane({ k, s, busy, goTab, pk, setPk, pkp, setPkp, kitApi, onClosed }) {
  const { pid, reelUsed, refreshState, refresh } = useV();
  if (!s.rendered) return <div className="meta">Chưa có video để đăng. Bấm Xuất video ở bước <a href="#" onClick={e => { e.preventDefault(); goTab("act"); }}>Làm bài</a> trước.</div>;
  const sc = s.sched;
  const schClr = async () => { const r = await postJSON(`/api/sched_clear?p=${encodeURIComponent(pid)}`, { key: k });
    await refreshState([k]); refresh(); toast(r.ok ? "Đã đưa phần lỗi về Chờ đăng · mở ⏰ Hẹn giờ đăng hàng loạt để chọn giờ mới" : "Không có phần lỗi để hẹn lại"); };
  return <>
    {sc && <section className="blk schbox"><div className="bh"><span className="n">⏰</span><b>{sc.state === "queued" || sc.state === "running" ? "Đang tải lên để hẹn giờ…" : sc.state === "redo" ? "Chờ hẹn lại phần lỗi" : sc.live ? "Đã tới giờ đăng" : "Đã hẹn giờ"} · {fmtAt(sc.at)}</b>{sc.dry && <span className="meta">(chạy thử)</span>}</div>
      {(sc.plats || []).map(p => { const x = sc[p] || {}; return <div key={p} className="row">{x.ok ? "✓" : x.err ? "✗" : "…"} <b>{PN[p]}</b> {x.ok ? <>{x.page || x.channel || ""}{x.url && <> · <a href={x.url} target="_blank" rel="noopener">mở</a></>}{x.studio && <> · <a href={x.studio} target="_blank" rel="noopener">Studio</a></>}</> : x.err ? <span className="meta" style={{ color: "#ff9b8f" }}>{x.err}</span> : <span className="meta">đang chờ</span>}</div>; })}
      {sc.state === "redo" ? <div className="meta">Mở <b>⏰ Hẹn giờ đăng hàng loạt</b> để chọn giờ mới; máy chỉ tải lại phần lỗi.</div>
        : sc.state === "error" || sc.state === "partial" ? <div className="row"><button className="btn ghost" onClick={schClr}>↻ Hẹn lại phần lỗi</button><span className="meta">đưa video về Chờ đăng để chọn giờ mới (phần đã hẹn xong giữ nguyên)</span></div>
        : <div className="meta">Đổi giờ / huỷ: vào Meta Business Suite hoặc YouTube Studio.</div>}</section>}
    {s.used && <div className="row"><span className="usedtag">✓ Đã đăng · {dt(s.used.t)}{s.used.version ? ` · v${s.used.version}` : ""}</span><a href="#" className="meta" onClick={e => { e.preventDefault(); if (window.confirm("Bỏ đánh dấu đã đăng? Reel quay lại Chờ đăng.")) reelUsed(k, false); }}>bỏ đánh dấu</a></div>}
    {!s.approved && !s.used && <div className="meta">Chưa duyệt: xem trước được, duyệt xong máy tự viết và mới đánh dấu được.</div>}
    <PubKit key={k + (s.used ? 1 : 0)} pid={pid} id={"v:" + k} plat={pkp} setPlat={setPkp} canMark={!!(s.approved || s.used) && !busy} autoMake={!!s.approved && !s.used} apiRef={kitApi} onKit={setPk}
      exportFile={() => api(`/api/reel_export?key=${encodeURIComponent(k)}`, true)} onChange={async () => { await refreshState([k]); refresh(); }} onClosed={onClosed} />
    {pk && pk.base && (pk.base.top || []).length > 0 && <details className="pk-edit"><summary>{pk.base.pillar ? "Chiến lược tag · 2 cố định + trụ cột + tag lớn" : `10 tag đứng đầu · khớp ${pk.base.matched}/${pk.base.top.length}`}</summary><div className="pk-chips">{pk.base.top.map((t, i) => <span key={i} className={"pk-chip " + ((pk.base.yt_tags || []).includes(t) ? "ok" : "no")}>{i + 1}. {t}</span>)}</div></details>}
  </>;
}

// Trang Kênh của mình: số liệu công khai kênh YouTube / Trang Facebook của anh + hồ sơ định hướng kênh (GET /api/mine?p=).
// Chuyển từ tools/mine.html (22/11/2026). Máy tự quét mỗi ngày một lần; nút "Cập nhật số liệu" gọi POST /api/mine_scan.
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, mem as memRaw } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import { ask, toast } from "../lib/toast.js";
import "./mine.css";
import Growth from "./mine/Growth.jsx";
import "./mine/Growth.css";

const pq = pid => "p=" + encodeURIComponent(pid);
const num = n => n == null ? "–" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " tr" : n >= 1e4 ? Math.round(n / 1e3) + "k" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(".0", "").replace(".", ",") + "k" : String(n);
const full = n => n == null ? "–" : Number(n).toLocaleString("vi-VN");
const xf = o => (o >= 10 ? Math.round(o) : String(o).replace(".", ",")) + "x";
const dur = s => !s ? "" : s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const day = ts => ts ? new Date(ts * 1000).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
const F = ["about", "audience", "pillars", "goal", "goal_n", "goal_date", "notes"], KN = { video: "Video dài", short: "Shorts", reel: "Reels", post: "Bài đăng" }, K1 = { video: "Dài", short: "Short", reel: "Reel", post: "Bài" };
const SUB = { link: "dẫn link", photo: "ảnh", video: "video", text: "chữ" };
const metric = v => v.kind === "post" ? (v.eng || 0) : (v.views || 0);
const gain = v => { const p = v.kind === "post" ? v.prev_eng : v.prev_views; return p == null ? null : metric(v) - p; };
const Delta = ({ a, b, as: T = "em" }) => a == null || b == null || a === b ? null : <T className={a > b ? "up" : "dn"}>{a > b ? "+" : "−"}{num(Math.abs(a - b))}</T>;
const chansOf = D => Object.values(D.channels || {}).map(c => ({ ...c, key: c.key || c.handle, fb: c.platform === "facebook" }));
const histOf = D => D.history || [];
const lastOf = (D, k) => { const h = histOf(D); return [(h[h.length - 1] || {})[k] || {}, (h[h.length - 2] || {})[k] || {}]; };
const filledOf = info => ["about", "audience", "pillars", "goal"].filter(k => (info[k] || "").trim()).length;
const formOf = info => Object.fromEntries(F.map(k => [k, info[k] || ""]));

function Spark({ D, k, field, color }) {
  const rows = histOf(D).filter(x => (x[k] || {})[field] != null), pts = rows.map(x => x[k][field]); if (pts.length < 2) return null;
  const mn = Math.min(...pts), mx = Math.max(...pts), W = 600, H = 110, y = v => H - 12 - (mx === mn ? .5 : (v - mn) / (mx - mn)) * (H - 26), xy = pts.map((v, i) => `${(i / (pts.length - 1) * W).toFixed(1)},${y(v).toFixed(1)}`);
  return <>
    <svg className="sp" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"><polygon fill={color} opacity=".12" points={`0,${H} ${xy.join(" ")} ${W},${H}`} /><polyline fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" points={xy.join(" ")} /></svg>
    <div className="meta" style={{ display: "flex", justifyContent: "space-between" }}><span>{rows[0].date.split("-").reverse().join("/")} · {num(pts[0])}</span><span>{rows[rows.length - 1].date.split("-").reverse().join("/")} · {num(pts[pts.length - 1])}</span></div>
  </>;
}
function insights(c) {
  const out = [], vs = c.videos, posts = vs.filter(v => v.kind === "post");
  const fr = vs.filter(v => v.follows != null && v.views);   // Trang đọc qua Insights: biết reel nào kéo follow
  if (fr.length) {
    const tf = fr.reduce((a, b) => (b.follows > a.follows ? b : a));
    out.push(["➕", <>Kéo follow nhiều nhất: <b>{(tf.title || "Reel " + tf.id).slice(0, 60)}</b> (+{full(tf.follows)} follow từ {num(tf.views)} lượt phát{tf.duration ? `, dài ${dur(tf.duration)}` : ""}).</>]);
    const B = [["≤ 30 giây", v => v.duration <= 30], ["31–90 giây", v => v.duration > 30 && v.duration <= 90], ["> 90 giây", v => v.duration > 90]]
      .map(([n, f]) => { const g = fr.filter(v => v.duration && f(v)), pl = g.reduce((a, v) => a + v.views, 0), fo = g.reduce((a, v) => a + v.follows, 0); return g.length ? `${n}: ${g.length} reel, ${num(pl)} lượt phát, ${pl ? (fo / pl * 1000).toFixed(1) : 0} follow / 1.000 lượt phát` : ""; }).filter(Boolean);
    if (B.length) out.push(["⏱", B.join(" · ")]);
  }
  const top = [...vs].filter(v => v.outlier >= 1.5).sort((a, b) => b.outlier - a.outlier)[0];
  if (top) out.push(["🔥", <>Vượt trội nhất: <b>{(top.title || "Reel " + top.id).slice(0, 70)}</b>, gấp {xf(top.outlier).replace("x", "")} lần trung vị ({num(metric(top))} {top.kind === "post" ? "tương tác" : "lượt xem"}).</>]);
  const g = vs.map(gain).filter(x => x != null);
  if (g.length) { const s = g.reduce((a, b) => a + b, 0); out.push(["📈", s > 0 ? <>So với lần quét của ngày trước: <b className="up">+{full(s)}</b> {c.main === "post" ? "tương tác" : "lượt xem"} trên {g.filter(x => x > 0).length} mục.</> : "So với lần quét của ngày trước: chưa có mục nào tăng."]); }
  const ts = Math.max(0, ...vs.map(v => v.ts || 0));
  if (ts) { const d = Math.floor((Date.now() / 1000 - ts) / 86400); out.push([d > 14 ? "⏰" : "🗓", <>Bài gần nhất đăng {day(ts)}, cách đây <b className={d > 14 ? "dn" : ""}>{d} ngày</b>.</>]); }
  if (posts.length) { const l = posts.filter(v => v.sub === "link").length, z = posts.filter(v => !v.eng).length;
    if (l / posts.length >= .5) out.push(["🔗", `${l}/${posts.length} bài đăng là bài dẫn link ra ngoài.`]);
    if (z / posts.length >= .5) out.push(["💤", `${z}/${posts.length} bài đăng chưa có lượt thích, bình luận hay chia sẻ nào.`]); }
  const lg = vs.filter(v => v.kind === "video"), sh = vs.filter(v => v.kind === "short");
  if (lg.length) { const hi = lg.filter(v => v.outlier >= 2).length; if (hi) out.push(["🎯", `${hi}/${lg.length} video dài đạt từ 2 lần trung vị (${num(c.medians?.video)} lượt xem) trở lên.`]); }
  if (lg.length && sh.length) out.push(["🎬", `${lg.length} video dài (trung vị ${num(c.medians?.video)}) và ${sh.length} Shorts (trung vị ${num(c.medians?.short)}).`]);
  if (c.followers == null) out.push(["ℹ️", `${c.fb ? "Facebook" : "YouTube"} không hiện số người ${c.fb ? "theo dõi" : "đăng ký"} của kênh này ở chế độ công khai.`]);
  return out;
}
function Item({ v }) {
  const g = gain(v), o = v.outlier;
  const sub = [v.ts ? day(v.ts) : "", v.kind === "post" ? SUB[v.sub] || "" : "", v.link_title ? "→ " + v.link_title : "", v.duration ? dur(v.duration) : "", v.stale ? "không còn thấy ở lần quét mới nhất" : ""].filter(Boolean).join(" · ");
  return (
    <a className="it" href={v.url} target="_blank" rel="noopener">
      <div className="im" style={v.thumb ? { backgroundImage: `url('/${String(v.thumb).replace(/^\//, "")}')` } : undefined}>{v.thumb ? "" : (v.kind === "post" ? "📝" : "▶")}</div>
      <div><div className="tt">{v.title || (v.kind === "reel" ? "Reel " + v.id : "(không có chữ)")}</div><div className="sb"><span className={"k " + v.kind}>{K1[v.kind]}</span>{sub}</div></div>
      <div className="n">{v.kind === "post" ? "–" : num(v.views)}</div>
      <div className="n c4" title={v.follows != null ? `Follow kéo về từ reel này · chia sẻ · bình luận${v.avg_watch ? ` · xem trung bình ${v.avg_watch}s` : ""}` : ""}>{v.kind === "post" ? `👍 ${num(v.reactions || 0)} · 💬 ${num(v.comments || 0)} · ↗ ${num(v.shares || 0)}`
        : v.follows != null ? <><b className="up">+{num(v.follows)}</b> follow · ↗ {num(v.shares || 0)} · 💬 {num(v.comments || 0)}</> : "–"}</div>
      <div className="n c5">{g == null ? "–" : g > 0 ? <span className="up">+{num(g)}</span> : "0"}</div>
      <div className={"n c6 " + (o >= 2 ? "hot" : "")}>{o == null ? "–" : <><span className="ob"><i style={{ width: Math.min(100, o / 3 * 100) + "%" }} /></span>{xf(o)}</>}</div>
    </a>
  );
}

function Stats({ D, UI, set, busy, go, form, onField }) {
  const cs = chansOf(D);
  if (!D.info.links.length) return (
    <div className="card empty" style={{ padding: "56px 16px" }}><div style={{ fontSize: 34 }}>📡</div><h2 style={{ margin: "10px 0 6px", fontSize: 17, color: "var(--text)" }}>Chưa theo dõi kênh nào</h2>
      Thêm kênh YouTube hoặc Trang Facebook của bạn, máy sẽ đọc số liệu công khai và ghi lại mỗi ngày.<br /><br /><button className="btn" onClick={() => go("prof")}>+ Thêm kênh của mình</button></div>);
  if (!cs.length) return (
    <div className="card empty">{busy ? <><span className="spin">⟳</span> Đang đọc kênh lần đầu, Trang Facebook mất khoảng 1 phút…</> : "Chưa có số liệu. Bấm “↻ Cập nhật số liệu” ở góc trên."}
      {(D.bad || []).length > 0 && <><br /><br />Không đọc được: {D.bad.join(", ")}</>}</div>);
  const c = cs.find(x => x.key === UI.ch) || cs[0];
  const [s, p] = lastOf(D, c.key), col = c.fb ? "#2d7ff9" : "#e5383b", who = c.fb ? "người theo dõi" : "người đăng ký";
  const kinds = Object.keys(KN).filter(k => c.videos.some(v => v.kind === k));
  const kind = UI.kind !== "all" && !kinds.includes(UI.kind) ? "all" : UI.kind;
  const q = UI.q.trim().toLowerCase();
  let vs = c.videos.filter(v => (kind === "all" || v.kind === kind) && (!q || ((v.title || "") + " " + (v.link_title || "")).toLowerCase().includes(q)));
  const order = { video: 0, short: 1, reel: 2, post: 3 };
  vs = [...vs].sort(UI.sort === "top" ? (a, b) => metric(b) - metric(a) : UI.sort === "gain" ? (a, b) => (gain(b) || 0) - (gain(a) || 0) : UI.sort === "out" ? (a, b) => (b.outlier || 0) - (a.outlier || 0)
    : (a, b) => (a.ts || b.ts) ? (b.ts || 0) - (a.ts || 0) : order[a.kind] - order[b.kind] || a.pos - b.pos);
  const tops = [...c.videos].filter(v => metric(v) > 0).sort((a, b) => (b.outlier || 0) - (a.outlier || 0)).slice(0, 3), ins = insights(c);
  const gn = parseInt(String(D.info.goal_n).replace(/\D/g, "")) || 0, main = cs[0], sub = main.followers;
  const yts = cs.filter(x => !x.fb), rv = (D.rivals || []), mx = Math.max(1, ...rv.map(r => r.median || 0), ...yts.map(r => r.median || 0));
  const postsOnly = c.main === "post";
  const chans = <div className="chans">{cs.map(x => { const [a, b] = lastOf(D, x.key); return (
      <button key={x.key} className={"chan " + (x.key === c.key ? "on" : "")} onClick={() => set({ ch: x.key, kind: "all" }, "ch")}><span className={"pf " + (x.fb ? "fb" : "yt")}>{x.fb ? "Facebook" : "YouTube"}</span>
        {(D.bad || []).includes(x.link) && <span className="warn">⚠ lần này không đọc được</span>}<div className="nm">{x.name}</div><div className="big">{num(x.followers)}<Delta a={a.subs} b={b.subs} as="small" /></div><div className="meta">{x.fb ? "người theo dõi" : "người đăng ký"} · {x.videos.length} mục</div></button>); })}
      <button className="chan add" onClick={() => go("prof")}>+ Thêm kênh</button></div>;
  // Trang Facebook đọc qua Insights (Composio): trang tăng trưởng mới (23/11/2026)
  if (c.source === "insights") return <>
    <div className="g-chs">{cs.map(x => <button key={x.key} className={x.key === c.key ? "on" : ""} onClick={() => set({ ch: x.key, kind: "all" }, "ch")}>
      <span className={"pf " + (x.fb ? "fb" : "yt")}>{x.fb ? "FB" : "YT"}</span>{x.name} <b>{num(x.followers)}</b></button>)}
      <button onClick={() => go("prof")}>+ Thêm kênh</button></div>
    <Growth c={c} form={form} onField={onField} /></>;
  return <>
    {chans}
    {gn > 0 && sub != null && <div className="card goal"><div style={{ flex: "none" }}><h3 style={{ margin: 0 }}>Mục tiêu · {main.name}</h3><b style={{ fontSize: 16 }}>{full(sub)} / {full(gn)}</b> <span className="meta">{main.fb ? "người theo dõi" : "người đăng ký"}{D.info.goal_date ? " · hạn " + D.info.goal_date.split("-").reverse().join("/") : ""}</span></div>
      <div className="bar"><i style={{ width: Math.min(100, sub / gn * 100).toFixed(1) + "%" }} /></div><b>{Math.min(100, Math.round(sub / gn * 100))}%</b></div>}
    <div className="card"><div className="hrow" style={{ marginBottom: 12 }}><h2><a href={c.base} target="_blank" rel="noopener" style={{ color: "inherit", textDecoration: "none" }}>{c.name} ↗</a></h2><span className="meta">cập nhật {new Date((c.updated || 0) * 1000).toLocaleString("vi-VN")}</span></div>
      <div className="tiles"><div className="tile"><b>{num(c.followers)}<Delta a={s.subs} b={p.subs} /></b><span>{who}</span></div>
        <div className="tile"><b>{c.videos.length}<Delta a={s.n} b={p.n} /></b><span>{kinds.length === 1 ? KN[kinds[0]].toLowerCase() + " đã đọc" : kinds.map(k => `${c.videos.filter(v => v.kind === k).length} ${KN[k].toLowerCase()}`).join(" · ") || "nội dung"}</span></div>
        {postsOnly ? <div className="tile"><b>{num(s.eng ?? c.videos.reduce((a, v) => a + (v.eng || 0), 0))}<Delta a={s.eng} b={p.eng} /></b><span>tổng tương tác (thích + bình luận + chia sẻ)</span></div>
          : <div className="tile"><b>{num(s.views ?? c.videos.reduce((a, v) => a + (v.views || 0), 0))}<Delta a={s.views} b={p.views} /></b><span>tổng lượt xem các mục đã đọc</span></div>}
        <div className="tile"><b>{num(c.median)}<Delta a={s.median} b={p.median} /></b><span>trung vị {postsOnly ? "tương tác" : "lượt xem"} / {K1[c.main || "video"].toLowerCase()}</span></div></div>
      <div className="cols"><div><h3>{who} theo ngày</h3>{Spark({ D, k: c.key, field: "subs", color: col }) || <div className="meta" style={{ padding: "26px 0" }}>Biểu đồ hiện khi có từ 2 ngày số liệu (hiện có {histOf(D).length} ngày). Máy tự quét mỗi ngày một lần.</div>}</div>
        {Spark({ D, k: c.key, field: "day_views", color: col }) && <div><h3>Lượt xem nội dung mỗi ngày <span className="meta">(Insights)</span></h3>{Spark({ D, k: c.key, field: "day_views", color: col })}</div>}
        <div><h3>Nhận xét nhanh</h3>{ins.length ? <ul className="ins">{ins.map((x, i) => <li key={i}><i>{x[0]}</i><span>{x[1]}</span></li>)}</ul> : <div className="meta">Chưa đủ số liệu để nhận xét.</div>}</div></div>
    </div>
    {tops.length > 0 && <div className="card" style={{ marginTop: 18 }}><h3>Nổi bật nhất của kênh</h3><div className="tops">{tops.map(v => (
      <a key={v.id} className="top" href={v.url} target="_blank" rel="noopener"><div className="im" style={v.thumb ? { backgroundImage: `url('/${String(v.thumb).replace(/^\//, "")}')` } : undefined}>{v.outlier ? <span className="x">{xf(v.outlier)}</span> : null}</div>
        <div className="tt">{v.title || "Reel " + v.id}</div><div className="mm">{num(metric(v))} {v.kind === "post" ? "tương tác" : "lượt xem"} · {K1[v.kind]}</div></a>))}</div></div>}
    <div className="card" style={{ marginTop: 18 }}><h3>Nội dung đã đăng</h3>
      <div className="tool"><button className={"chip " + (kind === "all" ? "on" : "")} onClick={() => set({ kind: "all" })}>Tất cả<b>{c.videos.length}</b></button>
        {kinds.length > 1 && kinds.map(k => <button key={k} className={"chip " + (kind === k ? "on" : "")} onClick={() => set({ kind: k })}>{KN[k]}<b>{c.videos.filter(v => v.kind === k).length}</b></button>)}
        <span style={{ flex: 1 }} /><input id="q" placeholder="Tìm theo tiêu đề…" value={UI.q} onChange={e => set({ q: e.target.value })} />
        <select id="sort" value={UI.sort} onChange={e => set({ sort: e.target.value })}>{[["new", "Mới nhất"], ["top", postsOnly ? "Nhiều tương tác" : "Nhiều lượt xem"], ["out", "Vượt trội nhất"], ["gain", "Tăng nhiều nhất"]].map(x => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></div>
      <div className="list"><div className="it h"><span /><span>Nội dung</span><span className="n">Lượt xem</span><span className="n c4">Tương tác</span><span className="n c5">Tăng</span><span className="n c6">So trung vị</span></div>
        {vs.length ? vs.slice(0, 80).map(v => <Item key={v.kind + v.id} v={v} />) : <div className="empty">Không có mục nào khớp.</div>}</div>
      {vs.length > 80 && <div className="meta" style={{ marginTop: 8 }}>Đang hiện 80 / {vs.length} mục.</div>}
      <div className="meta" style={{ marginTop: 10 }}>{c.fb ? "Facebook: chỉ đọc được phần Trang cho xem khi chưa đăng nhập (reel và các bài gần đây). Bài đăng không có lượt xem công khai nên đo bằng tương tác." : "YouTube: đọc danh sách công khai nên chưa có ngày đăng, lượt thích và bình luận từng video; “Mới nhất” xếp theo thứ tự trên kênh."}</div></div>
    {!c.fb && rv.length > 0 && <div className="card" style={{ marginTop: 18 }}><h3>So với đối thủ YouTube của dự án · trung vị lượt xem video dài</h3>
      {[...yts.map(x => ({ ...x, me: 1 })), ...rv].sort((a, b) => (b.median || 0) - (a.median || 0)).map((r, i) => (
        <div key={i} className={"rv " + (r.me ? "me" : "")}><span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}{r.me ? " (mình)" : ""}</span><div className="b"><i style={{ width: Math.max(.6, (r.median || 0) / mx * 100).toFixed(1) + "%" }} /></div><span className="n" style={{ textAlign: "right" }}>{num(r.median)}</span></div>))}
      <div className="meta" style={{ marginTop: 8 }}>Trung vị = lượt xem của video đứng giữa, đỡ bị một video đột biến kéo lệch. Số đối thủ lấy từ lần quét Long form gần nhất.</div></div>}
  </>;
}

export default function Mine() {
  const { pid } = useApp();
  useTitle("Kênh của mình");
  const [qs] = useSearchParams();
  // nhớ tab / kênh đang xem theo dự án (giữ khoá cũ rr-mine-<pid>-<k>)
  const mem = (k, v) => memRaw("rr-mine-" + pid + "-" + k, v);
  const [D, setD] = useState(null);
  const [fail, setFail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [UI, setUI] = useState(() => ({ tab: qs.get("tab") || mem("tab") || "stats", ch: qs.get("ch") || mem("ch") || "", kind: "all", sort: "new", q: "", plat: "youtube" }));
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState("");
  const [link, setLink] = useState("");
  const linkRef = useRef(null), saveT = useRef(0), busyRef = useRef(false), formRef = useRef(null), DRef = useRef(null);
  formRef.current = form; DRef.current = D;

  useEffect(() => {
    setD(null); setFail(false); setForm(null);
    setUI(u => ({ ...u, tab: qs.get("tab") || mem("tab") || "stats", ch: qs.get("ch") || mem("ch") || "" }));
    api("/api/mine?" + pq(pid)).then(d => {
      if (d.error || !d.info) return setFail(true);
      setD(d); setForm(formOf(d.info));
      if (!d.info.links.length) setUI(u => ({ ...u, tab: "prof" }));
    });
    return () => clearTimeout(saveT.current);
  }, [pid]);   // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch, keep) => { setUI(u => ({ ...u, ...patch })); if (keep) mem(keep, patch[keep]); };
  const go = t => { set({ tab: t }, "tab"); if (t === "prof") setTimeout(() => linkRef.current && linkRef.current.focus(), 30); };

  const body = () => { const d = { youtube: DRef.current.info.youtube, facebook: DRef.current.info.facebook }; F.forEach(k => d[k] = formRef.current ? formRef.current[k] : DRef.current.info[k]); return d; };
  const save = async d => {
    const r = await api("/api/mine_save?" + pq(pid), d || body());
    if (r.error) { toast(r.error, { err: true }); return false; }
    setD(r); setSaved("Đã lưu ✓ " + new Date().toLocaleTimeString("vi-VN")); return true;
  };
  // Tự lưu 0,7 giây sau khi ngừng gõ
  const onField = (k, v) => { setForm(f => ({ ...f, [k]: v })); setSaved("Đang lưu…"); clearTimeout(saveT.current); saveT.current = setTimeout(() => save(), 700); };

  const scan = async quiet => {
    if (busyRef.current) return; busyRef.current = true; setBusy(true);
    const r = await api("/api/mine_scan?" + pq(pid), true);
    if (r.error) toast(r.error, { err: true });
    else if (r.info) { setD(r); if (quiet !== true) toast((r.bad || []).length ? "Đã cập nhật, có kênh không đọc được" : "Đã cập nhật số liệu"); }
    busyRef.current = false; setBusy(false);
  };
  const add = async () => {
    const v = link.trim(); if (!v) return linkRef.current && linkRef.current.focus();
    const yt = /youtube\.com\/(@|channel\/|c\/|user\/)/.test(v), fb = /(facebook|fb)\.com\//.test(v);
    if (!yt && !fb) return toast("Link chưa đúng: cần link kênh YouTube (youtube.com/@…) hoặc Trang Facebook (facebook.com/…)");
    if (D.info.links.includes(v)) return toast("Kênh này đã có trong danh sách");
    const d = body(); d[yt ? "youtube" : "facebook"] = [...d[yt ? "youtube" : "facebook"], v];
    if (await save(d)) { setLink(""); toast("Đã thêm kênh · đang đọc số liệu"); scan(); }
  };
  const rm = async l => {
    if (!await ask({ title: "Bỏ theo dõi kênh này?", html: "<p>Số liệu đã ghi của kênh sẽ không hiện nữa.</p>", yes: "Bỏ theo dõi", danger: true })) return;
    const d = body(); d.youtube = d.youtube.filter(x => x !== l); d.facebook = d.facebook.filter(x => x !== l);
    if (await save(d)) { await scan(true); toast("Đã bỏ kênh"); }
  };

  const shell = (inner, meta = "") => (
    <div className="pg-mine">
      <header>
        <div className="hrow"><h1>📈 Kênh của mình</h1><span className="meta">{meta}</span><span style={{ flex: 1 }} />
          <button className="btn ghost" disabled={busy || !D} onClick={() => scan()}>{busy ? <><span className="spin">⟳</span> Đang đọc kênh…</> : "↻ Cập nhật số liệu"}</button></div>
        <div className="tabs"><button className={"tab " + (UI.tab === "stats" ? "on" : "")} onClick={() => go("stats")}>Số liệu</button>
          <button className={"tab " + (UI.tab === "prof" ? "on" : "")} onClick={() => go("prof")}>Hồ sơ kênh{D && !(filledOf(D.info) >= 4 && D.info.links.length > 0) && <span className="dot" />}</button></div>
      </header>
      <main id="main">{inner}</main>
    </div>
  );
  if (fail) return shell(<div className="card empty">Trang này cần máy chủ Growth Engine đang chạy.</div>);
  if (!D || !form) return shell(null);

  const cs = chansOf(D);
  const meta = cs.length ? `${cs.length} kênh · ${histOf(D).length} ngày có số liệu · cập nhật ${new Date((D.updated || 0) * 1000).toLocaleString("vi-VN")}` : "";
  if (UI.tab !== "prof") return shell(<Stats D={D} UI={UI} set={set} busy={busy} go={go} form={form} onField={onField} />, meta);

  const by = Object.fromEntries(cs.map(c => [c.key, c])), pills = (D.info.pillars || "").split("\n").map(x => x.trim()).filter(Boolean);
  const ta = (k, rows, ph) => <textarea id={k} rows={rows} placeholder={ph} value={form[k]} onChange={e => onField(k, e.target.value)} />;
  return shell(
    <div className="prof"><div className="card"><h2>Kênh đang theo dõi</h2><p className="hint">Dán link kênh của chính bạn. Máy chỉ đọc số liệu công khai, không cần đăng nhập.</p>
      {D.info.links.length ? D.info.links.map(l => { const fb = /facebook\.com|fb\.com/.test(l), c = by[(D.keys || {})[l]], bad = (D.bad || []).includes(l), short = l.replace(/^https?:\/\/(www\.)?/, "");
        return <div key={l} className="crow"><span className={"pf " + (fb ? "fb" : "yt")}>{fb ? "FB" : "YT"}</span><div className="g"><b>{c ? c.name : short}</b>
          <small>{bad && <><span className="dn">⚠ Lần quét gần nhất không đọc được</span> · </>}{c ? `${num(c.followers)} ${fb ? "theo dõi" : "đăng ký"} · ${c.videos.length} mục · ` : busy ? "đang đọc… · " : "chưa có số liệu · "}{short}</small></div>
          <button className="xb" title="Bỏ theo dõi kênh này" onClick={() => rm(l)}>×</button></div>; })
        : <div className="meta" style={{ padding: "8px 0" }}>Chưa có kênh nào.</div>}
      <div className="addrow"><div className="seg">{[["youtube", "YouTube"], ["facebook", "Trang Facebook"]].map(x => <button key={x[0]} className={UI.plat === x[0] ? "on" : ""} onClick={() => { set({ plat: x[0] }); linkRef.current && linkRef.current.focus(); }}>{x[1]}</button>)}</div>
        <input ref={linkRef} className="in" id="newlink" style={{ flex: 1, minWidth: 200 }} placeholder={UI.plat === "youtube" ? "https://www.youtube.com/@tênkênh" : "https://www.facebook.com/tên-trang"} value={link} onChange={e => setLink(e.target.value)} onKeyDown={e => { if (e.key === "Enter") add(); }} />
        <button className="btn" onClick={add}>Thêm</button></div>
      <div className="meta" style={{ marginTop: 10 }}>{UI.plat === "youtube" ? "Đọc tab Videos và Shorts: lượt xem từng video, số người đăng ký." : "Đọc tab Reels và bài đăng trên Trang: lượt xem reel, lượt thích, bình luận, chia sẻ từng bài, số người theo dõi."}</div></div>
    <div className="card"><div className="hrow"><h2>Định hướng nội dung</h2><span style={{ flex: 1 }} /><span className="meta" id="saved">{saved || `${filledOf(D.info)}/4 mục chính đã điền`}</span></div>
      <p className="hint">Tự lưu khi bạn gõ xong. Claude trong khung chat đọc phần này để hiểu kênh của bạn.</p>
      <label htmlFor="about">Kênh nói về gì <span>· định vị trong 1–3 câu</span></label>{ta("about", 3, "Ví dụ: Kênh chỉ người không biết code tự làm sản phẩm bằng AI, mỗi tháng 1 video dài.")}
      <label htmlFor="audience">Người xem là ai</label>{ta("audience", 2, "Ví dụ: dân văn phòng 25–35 tuổi, tò mò AI, chưa biết lập trình.")}
      <label htmlFor="pillars">Trụ cột nội dung <span>· mỗi dòng 1 chủ đề</span></label>{ta("pillars", 3, "Build with me\nReview công cụ AI\nKinh nghiệm làm sản phẩm một mình")}
      <div id="pills">{pills.map((x, i) => <span key={i} className="pill">{x}</span>)}</div>
      <label htmlFor="goal">Mục tiêu <span>· viết bằng lời</span></label>{ta("goal", 2, "Ví dụ: mỗi tháng 1 video dài chất lượng top, 10.000 người đăng ký trước giữa 2027.")}
      <div className="two"><div><label htmlFor="goal_n">Số người theo dõi muốn đạt <span>· kênh đầu tiên</span></label><input className="in" id="goal_n" inputMode="numeric" placeholder="10000" value={form.goal_n} onChange={e => onField("goal_n", e.target.value)} /></div>
        <div><label htmlFor="goal_date">Hạn</label><input className="in" id="goal_date" type="date" value={form.goal_date} onChange={e => onField("goal_date", e.target.value)} /></div></div>
      <label htmlFor="notes">Ghi chú khác <span>· giọng điệu, điều không làm, video sắp tới…</span></label>{ta("notes", 3)}</div></div>,
    meta);
}

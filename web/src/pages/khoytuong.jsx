// Kho ý tưởng (21/12/2026): 2 tab Kho nội dung (library/*.md) và Tài nguyên (resources/*.md), tách từ trang Dự án cũ khi bỏ trang đó.
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import { toast } from "../lib/toast.js";
import "../shell/projects.css";

export default function KhoYTuong() {
  useTitle("Kho ý tưởng", { noProject: true });
  const { projects } = useApp(), loc = useLocation(), nav = useNavigate();
  const res = loc.hash === "#tai-nguyen", [libN, setLibN] = useState(0), [resN, setResN] = useState(0);
  const go = h => nav({ pathname: loc.pathname, hash: h }, { replace: true });
  return <div className="pg-projects">
    <header className="px-hd"><h1>Kho ý tưởng</h1><nav className="nav">
      <button className={res ? "" : "on"} onClick={() => go("")}>Kho nội dung<i>{libN}</i></button>
      <button className={res ? "on" : ""} onClick={() => go("#tai-nguyen")}>Tài nguyên<i>{resN}</i></button></nav></header>
    <Library show={!res} PROJECTS={projects || []} initSet={loc.hash.startsWith("#kho") ? loc.hash.split("=")[1] || "" : ""} onCount={setLibN} />
    <Resources show={res} onCount={setResN} />
  </div>;
}

// ---- kho nội dung (library/*.md)
const isUrl = x => /^https?:\/\/\S+$/.test(x), short = u => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 46);
const escH = x => String(x == null ? "" : x).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// ô chữ của kho: link trần → link ngắn, [chữ](link) → link, "; " → xuống dòng (chuỗi đã escape nên dùng innerHTML được)
const cellHtml = x => isUrl(x) ? `<a href="${escH(x)}" target="_blank" rel="noopener">${escH(short(x))} ↗</a>` : escH(x).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/; /g, "<br>");

function Library({ show, PROJECTS, initSet, onCount }) {
  const [LIB, setLIB] = useState(null), [PICKS, setPICKS] = useState({});
  const [LSET, setLSET] = useState(initSet), [LPID, setLPID] = useState("");
  const [qIn, setQIn] = useState(""), [LQ, setLQ] = useState("");
  useEffect(() => { api("/api/library").then(d => { const L = d.list || []; setLIB(L); setPICKS(d.picks || {}); onCount(L.reduce((a, r) => a + r.n, 0)); }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => setLQ(qIn), 220); return () => clearTimeout(t); }, [qIn]);
  const top = () => window.scrollTo(0, 0);
  if (!show) return <div id="lib" hidden />;
  const wrap = x => <div id="lib"><div className="lead" style={{ padding: "4px 0 16px" }}><h2>Kho nội dung</h2><p>Ngách, xu hướng, công thức kể chuyện, thị trường, nguồn tư liệu và luật kiếm tiền cho kênh không lộ mặt trên YouTube và Facebook. Thấy mục nào hợp thì gán cho dự án ngay trên thẻ.</p></div><div id="lib-body">{x}</div></div>;
  if (!LIB) return wrap(<div className="meta">Đang tải…</div>);
  if (!LIB.length) return wrap(<div className="meta">Chưa có bộ nào trong thư mục library/.</div>);
  const q = LQ.trim().toLowerCase(), all = q || LPID, sets = all ? LIB : [LIB.find(x => x.id === LSET) || LIB[0]];
  const curSet = all ? LSET : sets[0].id;
  const np = Object.keys(PICKS).length, byP = {}; Object.values(PICKS).forEach(v => byP[v.pid] = (byP[v.pid] || 0) + 1);
  let shown = 0;
  const pick = async (k, p) => { const r = await api(`/api/library_pick?k=${encodeURIComponent(k)}&p=${encodeURIComponent(p)}`, true); if (r.error) return toast(r.error, { err: true }); setPICKS(r.picks); };
  const body = sets.map(r => {
    const gs = r.groups.map(g => ({ ...g, rows: g.rows.filter(c => { const pk = PICKS[r.id + "|" + c[0]];
      return (!q || c.join(" ").toLowerCase().includes(q)) && (!LPID || (LPID === "*" ? pk : pk && pk.pid === LPID)); }) })).filter(g => g.rows.length);
    if (!gs.length) return null; shown += gs.reduce((a, g) => a + g.rows.length, 0);
    return <div key={r.id}>
      {all ? <h2 style={{ margin: "26px 0 0", fontSize: 16 }}>{r.title}</h2> : r.intro.map((x, i) => <div key={i} className="meta" style={{ marginBottom: 4, maxWidth: 900 }}>{x}</div>)}
      {gs.map(g => <div className="rg" key={g.name}><h3>{g.name} · {g.rows.length}</h3><div className="lgrid">{g.rows.map(c => { const k = r.id + "|" + c[0], pk = PICKS[k], link = c.find(isUrl);
        return <div className={"lc" + (pk ? " pk" : "")} key={k}>
          <h4>{link ? <a href={link} target="_blank" rel="noopener">{c[0]} ↗</a> : c[0]}</h4>{c[1] && !isUrl(c[1]) && <p>{c[1]}</p>}
          <dl>{g.cols.slice(2).map((h, i) => c[i + 2] ? <span key={h} style={{ display: "contents" }}><dt>{h}</dt><dd className={/^RPM/.test(h) ? "rpm" : ""} dangerouslySetInnerHTML={{ __html: cellHtml(c[i + 2]) }} /></span> : null)}</dl>
          <div className="ft"><select className={pk ? "set" : ""} value={pk ? pk.pid : ""} onChange={e => pick(k, e.target.value)}><option value="">＋ Gán cho dự án…</option>
            {PROJECTS.map(p => <option key={p.id} value={p.id}>{pk && pk.pid === p.id ? "★ " : ""}{p.name}</option>)}</select></div></div>; })}</div></div>)}
    </div>;
  });
  return wrap(<div className="lwrap"><div className="lnav">
      {LIB.map(x => <button key={x.id} className={!all && x.id === curSet ? "on" : ""} onClick={() => { setLSET(x.id); setQIn(""); setLQ(""); setLPID(""); top(); }}>{x.title.split(":")[0]}<i>{x.n}</i></button>)}
      <hr /><button className={LPID === "*" ? "on" : ""} onClick={() => { setLPID(v => v === "*" ? "" : "*"); setQIn(""); setLQ(""); top(); }}>★ Đã gán<i>{np}</i></button>
      {PROJECTS.filter(p => byP[p.id]).map(p => <button key={p.id} className={LPID === p.id ? "on" : ""} style={{ paddingLeft: 24 }} onClick={() => { setLPID(v => v === p.id ? "" : p.id); setQIn(""); setLQ(""); top(); }}>{p.name}<i>{byP[p.id]}</i></button>)}</div>
    <div><div className="rbar"><input id="lq" placeholder="Tìm trong cả kho… (vd: bản đồ, kinh dị, Facebook, tiếng Đức)" value={qIn} onChange={e => setQIn(e.target.value)} style={{ maxWidth: 520 }} />
        {all && <><span className="meta">{shown} mục khớp</span><button className="rchip" id="lclear" onClick={() => { setQIn(""); setLQ(""); setLPID(""); }}>Bỏ lọc</button></>}</div>
      {shown ? body : <div className="meta" style={{ marginTop: 22 }}>{LPID ? "Chưa gán mục nào. Mở một bộ bên trái, chọn dự án ở cuối thẻ để gán." : `Không có mục nào khớp “${LQ}”.`}</div>}
      {!all && <div className="meta" style={{ marginTop: 18 }}>File gốc: {sets[0].file} · sửa file này là trang đổi theo.</div>}</div></div>);
}

// ---- tài nguyên (resources/*.md)
function CopyBtn({ url }) {
  const [t, setT] = useState("Chép link");
  return <button className="cp" onClick={async e => { e.preventDefault(); e.stopPropagation(); try { await navigator.clipboard.writeText(url); setT("Đã chép ✓"); } catch { setT("Không chép được"); } setTimeout(() => setT("Chép link"), 1400); }}>{t}</button>;
}
function Resources({ show, onCount }) {
  const [RES, setRES] = useState(null), [RSET, setRSET] = useState(""), [qIn, setQIn] = useState(""), [RQ, setRQ] = useState("");
  useEffect(() => { api("/api/resources").then(d => { const L = d.list || []; setRES(L); onCount(L.reduce((a, r) => a + r.n, 0)); }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => setRQ(qIn), 200); return () => clearTimeout(t); }, [qIn]);
  if (!show) return <div id="res" hidden />;
  const wrap = x => <div id="res"><div className="lead" style={{ padding: "4px 0 14px" }}><h2>Tài nguyên</h2><p>Các bộ thư viện, công cụ bạn lưu để dùng sau. Nguồn là các file trong thư mục <code>resources/</code> của tool.</p></div><div id="res-body">{x}</div></div>;
  if (!RES) return wrap(<div className="meta">Đang tải…</div>);
  if (!RES.length) return wrap(<div className="meta">Chưa có bộ tài nguyên nào. Thêm file .md vào thư mục resources/ (mỗi nhóm một bảng: Tên | Dùng để | Link).</div>);
  const r = RES.find(x => x.id === RSET) || RES[0], q = RQ.trim().toLowerCase();
  const groups = r.groups.map(g => ({ ...g, items: g.items.filter(i => !q || (i.name + " " + i.use + " " + g.name).toLowerCase().includes(q)) })).filter(g => g.items.length);
  // ghi chú: dòng "- " là gạch đầu dòng, dòng khác là đoạn chữ (giống bản cũ)
  const note = t => { const out = []; let ul = [];
    const flush = () => { if (ul.length) out.push(<ul key={out.length}>{ul}</ul>); ul = []; };
    t.forEach((x, i) => { if (x.startsWith("- ")) ul.push(<li key={i}>{x.slice(2)}</li>); else { flush(); out.push(<p key={"p" + i}>{x}</p>); } }); flush(); return out; };
  return wrap(<>
    <div className="rbar">{RES.length > 1 ? RES.map(x => <button key={x.id} className={"rchip" + (x.id === r.id ? " on" : "")} onClick={() => setRSET(x.id)}>{x.title} · {x.n}</button>) : <><b style={{ fontSize: 15 }}>{r.title}</b><span className="meta">{r.n} mục</span></>}
      <span style={{ flex: 1 }} /><input id="rq" placeholder="Tìm theo tên hoặc công dụng… (vd: 3D, chữ, video)" value={qIn} onChange={e => setQIn(e.target.value)} /></div>
    {r.intro.map((x, i) => <div key={i} className="meta" style={{ marginTop: 4 }}>{x}</div>)}
    {groups.length ? groups.map(g => <div className="rg" key={g.name}><h3>{g.name} · {g.items.length}</h3><div className="rgrid">{g.items.map(i =>
      <a className="rc" key={i.url + i.name} href={i.url} target="_blank" rel="noopener"><b>{i.name}</b><span>{i.use}</span><small>{i.url.replace(/^https?:\/\//, "")} ↗</small><CopyBtn url={i.url} /></a>)}</div></div>)
      : <div className="meta" style={{ marginTop: 22 }}>Không có mục nào khớp “{RQ}”.</div>}
    {!q && r.notes.map(n => <div className="rnote" key={n.name}><h4>{n.name}</h4>{note(n.text)}</div>)}
    <div className="meta" style={{ marginTop: 16 }}>File gốc: {r.file} · sửa file này là trang đổi theo.</div>
  </>);
}

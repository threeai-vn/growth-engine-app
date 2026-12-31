// Tìm theo hashtag: cuộn 1 hashtag trên Facebook, gom các Page đăng reel dùng hashtag đó, tick Page hợp để thêm vào đối thủ.
// Chuyển từ tools/hashtag.html sang React (22/11/2026). API: /api/fb (trạng thái + log việc), /api/hashtags, /api/hashtag, /api/competitor, /api/fblogin.
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import { pageUrl } from "../lib/terms.js";
import { ask, toast } from "../lib/toast.js";
import Go from "../shell/Go.jsx";
import "./hashtag.css";

const num = n => n == null ? "–" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : String(n);

export default function Hashtag() {
  const { pid, refresh } = useApp();
  useTitle("Tìm theo hashtag");
  const loc = useLocation(), nav = useNavigate();
  const [fb, setFb] = useState(null);        // {logged_in, job}
  const [hist, setHist] = useState([]);
  const [goi, setGoi] = useState([]);        // tag ngách của dự án, bấm là quét
  const [CUR, setCUR] = useState(null);
  const [tab, setTab] = useState("pages");
  const [sel, setSel] = useState(() => new Set());
  const [tag, setTag] = useState(""), [n, setN] = useState("120");
  const [note, setNote] = useState(null);    // dòng báo sau khi thêm Page (thay ô log tới lần chạy sau)
  const wasRunning = useRef(false), pendingTag = useRef(null), alive = useRef(true), logEl = useRef(null), tagEl = useRef(null), timer = useRef(0);
  const [, tick] = useState(0);               // vẽ lại đồng hồ "Đang chạy · Ns"
  const search = useRef(loc.search); search.current = loc.search;

  const loadHist = useCallback(() => api("/api/hashtags?p=" + encodeURIComponent(pid)).then(r => { const l = r.list || []; setHist(l); setGoi(r.goi || []); return l; }), [pid]);
  const load = useCallback(async t => {
    const r = await api(`/api/hashtag?tag=${encodeURIComponent(t)}`);
    if (r.error) return;
    setCUR(r); setSel(new Set());
    nav({ search: search.current, hash: t }, { replace: true });   // nhớ hashtag đang xem trên URL như bản cũ (#tag)
  }, [nav]);
  const status = useCallback(async () => {
    const r = await api("/api/fb");
    if (!alive.current || r.error) return r;
    setFb(r); tick(x => x + 1);
    const j = r.job || { lines: [] };
    if (j.running || (j.lines || []).length) setNote(null);
    clearTimeout(timer.current);
    if (j.running) { wasRunning.current = true; timer.current = setTimeout(status, 1500); }
    else if (wasRunning.current) { wasRunning.current = false; await loadHist(); if (j.ok && pendingTag.current) load(pendingTag.current); }
    return r;
  }, [load, loadHist]);

  useEffect(() => {
    alive.current = true;
    (async () => {
      await status();
      const l = await loadHist();
      const want = decodeURIComponent(loc.hash.slice(1));
      if (want) load(want); else if (l.length) load(l[0].tag);
    })();
    return () => { alive.current = false; clearTimeout(timer.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (logEl.current) logEl.current.scrollTop = logEl.current.scrollHeight; });

  const scan = async t => {
    t = t.trim().replace(/^#/, ""); if (!t) return tagEl.current && tagEl.current.focus();
    const s = await status();
    if (!s.logged_in) { toast("Cần đăng nhập Facebook cho Growth Engine trước (nút Đăng nhập Facebook).", { err: true }); return; }
    const r = await api(`/api/hashtag?tag=${encodeURIComponent(t)}&n=${n}`, true);
    if (r.error) return toast(r.error, { err: true });
    pendingTag.current = t.toLowerCase(); wasRunning.current = true; setTimeout(status, 600);
  };
  const login = async () => {
    if (!(await ask({ title: "Đăng nhập Facebook", html: "Mở 1 cửa sổ Chrome riêng của Growth Engine để bạn đăng nhập Facebook (nên dùng nick phụ). Phiên đăng nhập chỉ lưu trên máy này. Mở?", yes: "Mở" }))) return;
    await api("/api/fblogin", true); wasRunning.current = true; setTimeout(status, 600);
  };
  const add = async (urls, noscan) => {
    if (!urls.length) return;
    if (!noscan && urls.length > 5 && !(await ask({ title: "Quét nhiều Page?", html: `Quét ${urls.length} Page liền một lượt sẽ mất vài phút. Tiếp tục?`, yes: "Tiếp tục" }))) return;
    const q = urls.map(u => "url=" + encodeURIComponent(u)).join("&") + (noscan ? "&noscan=1" : "") + "&p=" + encodeURIComponent(pid);
    const r = await api(`/api/competitor?${q}`, true);
    if (r.error) return toast(r.error, { err: true });
    setSel(new Set()); await load(CUR.tag); refresh();
    setNote(noscan ? <><b>Đã thêm {urls.length} Page vào danh sách đối thủ.</b> Quét lại ở trang video (↻ Quét lại tất cả) khi tiện.</>
      : <><b>Đã thêm {urls.length} Page và đang quét video của họ.</b> Theo dõi tiến độ ở <Go to={pageUrl("videos", pid)} style={{ color: "var(--v-lime)" }}>trang Video ngắn</Go>.</>);
  };

  const j = (fb && fb.job) || { lines: [] }, lines = j.lines || [];
  const running = !!j.running, showLog = !!note || running || lines.length > 0;
  const pick = (u, on) => setSel(s => { const x = new Set(s); on ? x.add(u) : x.delete(u); return x; });

  let main = <div className="empty">Nhập 1 hashtag. Growth Engine sẽ cuộn hashtag đó trên Facebook, gom mọi Page đang đăng reel dùng hashtag, xếp theo số reel. Tick Page nào hợp thì thêm vào danh sách đối thủ.</div>;
  if (CUR) {
    const c = CUR, ago = Math.round((Date.now() / 1000 - c.fetched) / 3600), pages = c.pages || [], reels = c.reels || [], nNew = pages.filter(p => !p.is_competitor).length;
    main = <>
      <div className="bar"><h2>#{c.tag}</h2><span className="meta">{reels.length} video · {pages.length} Page · {nNew} Page chưa theo dõi · quét {ago < 1 ? "vừa xong" : ago + " giờ trước"}</span>
        <div className="tabs"><button className={tab === "pages" ? "on" : ""} onClick={() => setTab("pages")}>Page ({pages.length})</button><button className={tab === "reels" ? "on" : ""} onClick={() => setTab("reels")}>Video ({reels.length})</button></div>
        <button className="btn ghost" onClick={() => scan(c.tag)}>↻ Quét lại</button></div>
      {tab === "pages" ? (pages.length ? <div className="pages">{pages.map(p => (
        <div key={p.url} className={`pg ${p.is_competitor ? "done" : ""} ${sel.has(p.url) ? "sel" : ""}`}>
          <div className="pgh">{!p.is_competitor && <input type="checkbox" checked={sel.has(p.url)} onChange={e => pick(p.url, e.target.checked)} />}
            <div className="nm"><a href={p.url} target="_blank" rel="noreferrer">{p.name || "@" + p.handle}</a><span className="meta">@{p.handle}</span></div>
            {p.is_competitor ? <span className="tag">Đã theo dõi</span> : <button className="btn ghost" onClick={() => add([p.url], true)}>+ Thêm</button>}</div>
          <div className="thumbs">{[0, 1, 2, 3].map(k => <div key={k} style={(p.thumbs || [])[k] ? { backgroundImage: `url('${p.thumbs[k]}')` } : undefined} />)}</div>
          <div className="stat"><span><b>{p.reels}</b> reel dùng #{c.tag}</span><span><b>{num(p.views || null)}</b> lượt xem thấy được</span></div>
        </div>))}</div>
        : <div className="empty">Không tìm được Page nào. Có thể Facebook đổi giao diện hoặc phiên đăng nhập hết hạn: xem ô log phía trên.</div>)
        : <div className="reels">{reels.map((r, i) => (
          <a key={r.url || i} className="rl" href={r.url} target="_blank" rel="noreferrer"><div className="im" style={r.thumb ? { backgroundImage: `url('${r.thumb}')` } : undefined} />
            <div className="tx"><b>{r.page ? "@" + r.page : "Chưa rõ Page"}</b>{r.views != null && <span>{num(r.views)} lượt xem</span>}<span>{r.caption}</span></div></a>))}</div>}
      <div className={"sticky " + (sel.size ? "on" : "")}><div><span>Đã chọn <b>{sel.size}</b> Page</span>
        <button className="btn" onClick={() => add([...sel], false)}>Thêm vào đối thủ &amp; quét</button><button className="btn ghost" onClick={() => add([...sel], true)}>Chỉ thêm, quét sau</button>
        <button className="btn ghost" onClick={() => { if (sel.size === nNew) setSel(new Set()); else setSel(new Set(pages.filter(p => !p.is_competitor).map(p => p.url))); }}>{sel.size === nNew ? "Bỏ chọn" : "Chọn tất cả " + nNew}</button></div></div>
    </>;
  }

  return (
    <div className="pg-hashtag">
      <header>
        <div className="top"><h1># Tìm theo hashtag</h1>
          <span className={"pill " + (fb ? (fb.logged_in ? "ok" : "bad") : "")}>{fb ? (fb.logged_in ? "Facebook: đã đăng nhập" : "Facebook: chưa đăng nhập") : "Facebook: …"}</span>
          {fb && !fb.logged_in && <button className="btn ghost" disabled={running} onClick={login}>Đăng nhập Facebook</button>}</div>
        <div className="row">
          <input id="tag" ref={tagEl} value={tag} onChange={e => setTag(e.target.value)} onKeyDown={e => { if (e.key === "Enter") scan(tag); }} placeholder="#animation, #discipline, #history…" autoComplete="off" />
          <select value={n} onChange={e => setN(e.target.value)}><option value="60">Quét ~60 video</option><option value="120">~120 video</option><option value="250">~250 video (lâu)</option></select>
          <button className="btn" disabled={running} onClick={() => scan(tag)}>Tìm Page dùng hashtag</button>
        </div>
        <div className="chips">{hist.map(h => <span key={h.tag} className={"chip " + (CUR && CUR.tag === h.tag ? "on" : "")} onClick={() => load(h.tag)}>#{h.tag}</span>)}
          {goi.filter(t => !hist.some(h => h.tag === t)).map(t => <button type="button" key={"g" + t} className="chip goi" disabled={running} title="Tag ngách của dự án này, bấm để quét" onClick={() => { setTag(t); scan(t); }}>+ #{t}</button>)}</div>
        <div ref={logEl} className={"log " + (showLog ? "on" : "")}>{note || (showLog && <>
          {running ? <b>Đang chạy {j.label} · {Math.round(Date.now() / 1000 - j.t)}s</b> : j.ok ? <b>Xong {j.label}</b> : <b style={{ color: "var(--v-bad)" }}>{j.label} chưa xong</b>}
          {"\n" + lines.join("\n")}</>)}</div>
      </header>
      <main id="main">{main}</main>
    </div>
  );
}

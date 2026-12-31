// Hộp Đối thủ dùng chung (mở từ thanh bên ở mọi trang). Chuyển từ tools/sidebar.js.
// 25/12/2026 làm lại: dán link → thấy ngay máy nhận ra kênh nào → Thêm. 1 danh sách cho reel, video dài, bài ảnh (bỏ hộp riêng ở trang Bài đăng). Công tắc quét gập ở đáy.
// Quét xong thì bắn sự kiện "rr-changed" để trang đang mở tự tải lại dữ liệu (không tải lại cả trang).
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useApp } from "../lib/app.jsx";
import { api } from "../lib/api.js";
import { ask, toast } from "../lib/toast.js";
import { pageUrl } from "../lib/terms.js";
import Go from "./Go.jsx";
import Icon from "./icons.jsx";
import { chanName } from "./Bar.jsx";

let setOpenG = () => {};
export const openComp = () => setOpenG(true);
window.rrComp = { open: openComp, close: () => setOpenG(false) };

const PLB = { facebook: ["FB", "Facebook"], youtube: ["YT", "YouTube"], tiktok: ["TT", "TikTok"], instagram: ["IG", "Instagram"] };
const ago = t => { if (!t) return "Chưa quét"; const h = (Date.now() / 1000 - t) / 3600; return h < 1 ? "Vừa quét" : h < 48 ? `${Math.round(h)} giờ trước` : `${Math.round(h / 24)} ngày trước`; };
const num = n => !n ? "" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " tr" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n);
const cst = c => { const ps = c.post_scan && c.post_scan.state !== "error" ? c.post_scan : null, all = [c.scan, c.long_scan, ps].filter(Boolean), pick = s => all.find(x => x.state === s);
  return pick("running") || pick("queued") || pick("error") || all.find(x => x.state === "done" && Date.now() / 1000 - (x.t || 0) < 900) || null; };
const split = t => t.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
// Đoán kênh ngay lúc dán, cùng luật với radar.parse_target (máy chủ vẫn kiểm lại)
export function readLink(s) {
  let m;
  if (/instagram\.com/.test(s)) return (m = s.match(/instagram\.com\/([A-Za-z0-9._]+)/)) && !["reel", "p", "reels", "stories"].includes(m[1]) ? { pf: "instagram", h: m[1] } : { video: !!m };
  if (/facebook\.com|fb\.com|fb\.watch/.test(s)) {
    if ((m = s.match(/profile\.php\?id=(\d+)/))) return { pf: "facebook", h: m[1] };
    m = s.match(/(?:facebook|fb)\.com\/(?:pg\/)?([A-Za-z0-9.-]+)/);
    return m && !["reel", "watch", "share", "groups", "people"].includes(m[1]) ? { pf: "facebook", h: m[1] } : { video: /reel|watch/.test(s) };
  }
  if (/tiktok\.com/.test(s)) return (m = s.match(/tiktok\.com\/@([A-Za-z0-9._-]+)/)) ? { pf: "tiktok", h: m[1] } : {};
  if (/youtube\.com|youtu\.be/.test(s)) return (m = s.match(/youtube\.com\/(@[^/?#\s]+|channel\/[A-Za-z0-9_-]+|c\/[^/?#\s]+|user\/[^/?#\s]+)/)) ? { pf: "youtube", h: m[1].replace(/^@/, "") } : { video: true };
  return {};
}

export default function Competitors() {
  const { pid, project, setCounts } = useApp();
  const { search } = useLocation();
  const [open, setOpen] = useState(() => new URLSearchParams(search).get("comp") === "1");
  const [L, setL] = useState([]), [opt, setOpt] = useState({});
  const [scan, setScan] = useState({ running: 0, queued: 0 });
  const [pf, setPf] = useState(""), [q, setQ] = useState("");
  const [was, setWas] = useState(false), [urls, setUrls] = useState(""), [anh, setAnh] = useState(false), [adding, setAdding] = useState(false);
  const inp = useRef(null), back = useRef(null), box = useRef(null), PQ = "p=" + encodeURIComponent(pid);
  setOpenG = setOpen;

  const load = async () => {
    const r = await api("/api/competitors?" + PQ); if (r.error || !r.list) return;
    setL(r.list); setOpt({ long: !!r.long, posts: !!r.has_posts, download: r.download !== false }); const sc = r.scan || { running: 0, queued: 0 }; setScan(sc);
    const busy = sc.running + sc.queued; setCounts(x => ({ ...x, comp: busy ? "⟳ " + busy : r.list.length }));
    return busy;
  };
  useEffect(() => { setL([]); setUrls(""); setQ(""); setPf(""); load(); }, [pid]);
  useEffect(() => {
    if (open) { back.current = document.activeElement; load(); setTimeout(() => inp.current && inp.current.focus(), 30); }
    else if (back.current) { back.current.isConnected && back.current.focus(); back.current = null; }
  }, [open]);
  const busy = scan.running + scan.queued;
  useEffect(() => {
    if (!busy) { if (was) { setWas(false); dispatchEvent(new CustomEvent("rr-changed")); } return; }
    if (open) setWas(true);
    const t = setTimeout(load, open ? 2000 : 8000); return () => clearTimeout(t);
  }, [busy, open, L]);
  useEffect(() => {
    if (!open) return;
    const k = e => {
      if (document.querySelector(".rr-ask, #rr-ask, dialog[open]")) return;   // đang có hộp hỏi lại phía trên
      if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
      if (e.key === "Tab" && box.current) { const F = [...box.current.querySelectorAll("button:not(:disabled),a[href],input,textarea,summary")].filter(x => x.offsetParent); if (!F.length) return;
        const i = F.indexOf(document.activeElement); if (i < 0 || (e.shiftKey ? i === 0 : i === F.length - 1)) { e.preventDefault(); F[e.shiftKey ? F.length - 1 : 0].focus(); } }
    };
    document.addEventListener("keydown", k, true); return () => document.removeEventListener("keydown", k, true);
  }, [open]);

  const start = async path => { const r = await api(path, true); if (r.error) { toast(r.error, { err: true }); return null; } setWas(true); setTimeout(load, 600); return r; };
  // link vừa dán → kênh nhận ra được, kênh đã có, link sai
  const R = split(urls).map(u => { const t = readLink(u); return { u, ...t, dup: t.pf && L.some(c => c.platform === t.pf && c.handle.toLowerCase() === t.h.toLowerCase()) }; });
  const moi = R.filter((x, i) => x.pf && !x.dup && R.findIndex(y => y.pf === x.pf && y.h === x.h) === i), fb = moi.filter(x => x.pf === "facebook");
  const add = async () => {
    if (!moi.length) return inp.current.focus();
    const u = a => a.map(x => "url=" + encodeURIComponent(x.u)).join("&");
    setAdding(true); const r = await start(`/api/competitor?${u(moi)}&${PQ}`);
    if (r && anh && !opt.posts && fb.length) await start(`/api/post_competitor?${u(fb)}&${PQ}`);
    setAdding(false); if (!r) return;
    const bad = R.filter(x => !x.pf).map(x => x.u); setUrls(bad.join("\n")); setPf(""); setQ("");
    toast(`Đã thêm ${moi.length} kênh, đang quét`);
  };
  const drop = async c => {
    if (!await ask({ title: `Bỏ ${chanName(c)}?`, html: "<p>Kênh thôi được quét. Video và bài đã lấy về vẫn giữ.</p>", yes: "Bỏ kênh", danger: true })) return;
    const r = await api(`/api/uncompetitor?line=${encodeURIComponent(c.line)}&${PQ}`, true); if (r.error) return toast(r.error, { err: true });
    load(); dispatchEvent(new CustomEvent("rr-changed"));
  };

  if (!open) return null;
  const nErr = L.filter(c => (cst(c) || {}).state === "error").length, pfs = Object.keys(PLB).filter(p => L.some(c => c.platform === p)), qq = q.trim().toLowerCase();
  const order = { running: 0, queued: 1, error: 2 }, key = c => order[(cst(c) || {}).state] ?? 3;
  const show = L.filter(c => (pf === "err" ? key(c) === 2 : !pf || c.platform === pf) && (!qq || (chanName(c) + " " + c.handle).toLowerCase().includes(qq)))
    .map((c, i) => [c, i]).sort((x, y) => key(x[0]) - key(y[0]) || x[1] - y[1]).map(x => x[0]);
  return (
    <div id="rc" className="open" onMouseDown={e => { if (e.target.id === "rc") setOpen(false); }}>
      <div className="rc-b" ref={box} role="dialog" aria-modal="true" aria-labelledby="rc-t">
        <div className="rc-h"><h3 id="rc-t">Đối thủ{project && project.name ? <small>{project.name}</small> : null}</h3>
          <button className="rc-i" aria-label="Đóng" title="Đóng (Esc)" onClick={() => setOpen(false)}><Icon k="x" /></button></div>

        <div className="rc-add"><textarea ref={inp} rows={1} value={urls} onChange={e => setUrls(e.target.value)} aria-label="Link kênh đối thủ" placeholder="Dán link kênh Facebook, YouTube, TikTok, Instagram"
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} />
          <button className="rc-btn main" disabled={!moi.length || adding} onClick={add}>{adding ? "Đang thêm…" : moi.length > 1 ? `Thêm ${moi.length} kênh` : "Thêm"}</button></div>
        {R.length > 0 && <ul className="rc-see">{R.map((x, i) => <li key={i} className={x.pf ? x.dup ? "dup" : "" : "bad"}>
          {x.pf ? <><span className={"rc-pf " + x.pf}>{PLB[x.pf][0]}</span><b>{chanName({ handle: x.h })}</b>{x.dup ? " đã có trong danh sách" : ""}</> : <><b>{x.u.length > 46 ? x.u.slice(0, 46) + "…" : x.u}</b>{x.video ? " là link 1 video. Thêm ở nút Thêm video của trang Video." : " chưa đúng link kênh"}</>}</li>)}</ul>}
        {fb.length > 0 && !opt.posts && <label className="rc-k"><input type="checkbox" checked={anh} onChange={e => setAnh(e.target.checked)} />Lấy cả bài ảnh của Trang Facebook</label>}

        <div className="rc-bar">
          {(pfs.length > 1 || nErr > 0) && <div className="rc-seg" role="group" aria-label="Lọc kênh">{[["", "Tất cả", L.length], ...(pfs.length > 1 ? pfs.map(p => [p, PLB[p][1], L.filter(c => c.platform === p).length]) : []), ...(nErr ? [["err", "Lỗi", nErr]] : [])].map(([k, l, n]) =>
            <button key={k} aria-pressed={pf === k} className={k === "err" ? "err" : ""} onClick={() => setPf(k)}>{l} <i>{n}</i></button>)}</div>}
          {L.length > 8 && <input type="search" aria-label="Tìm kênh" placeholder="Tìm kênh" value={q} onChange={e => setQ(e.target.value)} />}
          <span className="gap" />
          {busy ? <Go className="rc-live" to={pageUrl("workers", "")} onClick={() => setOpen(false)}>Đang quét {scan.running}, chờ {scan.queued}</Go>
            : L.length > 0 && <button className="rc-btn" onClick={() => start("/api/scan?" + PQ)}>Quét lại tất cả</button>}
        </div>

        <div className="rc-list">
          {show.length === 0 ? <div className="rc-none">{L.length ? "Không có kênh nào khớp." : "Chưa có đối thủ nào. Dán link kênh vào ô trên."}</div> :
            show.map(c => { const st = cst(c), s = (st || {}).state, name = chanName(c);
              const so = [c.top ? `${c.top} ${c.platform === "youtube" ? "shorts" : "reel"}` : "", c.long ? `${c.long} video dài` : "", c.posts ? `${c.posts} bài ảnh` : ""].filter(Boolean).join(" · ");
              return <div key={c.line} className="rc-r"><span className={"rc-pf " + c.platform}>{PLB[c.platform][0]}</span>
                <div className="rc-n"><a href={c.url} target="_blank" rel="noopener" title={`Mở ${name}`}>{name}</a>
                  <span>{[c.followers ? num(c.followers) + " theo dõi" : "", so || "Chưa có video"].filter(Boolean).join(" · ")}</span>
                  {s === "error" && st.line ? <span className="rc-e" title={st.line}>{st.line.replace(/^[^\p{L}\d]+/u, "")}</span> : null}</div>
                <span className={"rc-t " + (s || "")}>{{ running: "Đang quét", queued: "Chờ quét", error: "Quét lỗi", done: "Quét xong" }[s] || ago(Math.max(c.updated || 0, c.long_updated || 0))}</span>
                <button className="rc-i" title="Quét lại kênh này" aria-label={`Quét lại ${name}`} disabled={s === "running" || s === "queued"} onClick={() => start(`/api/scan_line?line=${encodeURIComponent(c.line)}&${PQ}`)}><Icon k="redo" /></button>
                <button className="rc-i rm" title="Bỏ kênh này" aria-label={`Bỏ ${name}`} onClick={() => drop(c)}><Icon k="trash" /></button>
              </div>; })}
        </div>
        <Settings {...{ pid, PQ, opt, setOpt, load, setWas }} yt={L.some(c => c.platform === "youtube")} />
      </div>
    </div>
  );
}

// Công tắc quét: 1 dòng nói đang bật gì, bấm mở ra mới đổi
function Settings({ PQ, opt, setOpt, load, setWas, yt }) {
  const [A, setA] = useState(null), [busy, setBusy] = useState(false);
  const loadA = () => api("/api/autoscan").then(a => { if (!a.error) setA(a); });
  useEffect(() => { loadA(); }, []);
  const at = A && A.t ? new Date(A.t * 1000).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";
  const daily = !A || A.on !== false;
  const setDaily = async on => { const r = await api("/api/autoscan?on=" + (on ? 1 : 0)); if (r.error) return toast(r.error, { err: true }); setA(a => ({ ...a, on })); };
  const setDl = async on => { const r = await api(`/api/scan_opt?download=${on ? 1 : 0}&${PQ}`, true); if (r.error) return toast(r.error, { err: true }); setOpt(o => ({ ...o, download: on })); };
  const setLong = async on => { const r = await api(`/api/long_opt?on=${on ? 1 : 0}&${PQ}`, true); if (r.error) return toast(r.error, { err: true }); if (r.queued) setWas(true); load(); dispatchEvent(new CustomEvent("rr-changed")); };
  return <details className="rc-set"><summary><Icon k="chev" />Cách quét<span>{[daily ? "Tự quét mỗi ngày" : "Không tự quét", opt.download ? "tải video về máy" : "chỉ lấy số liệu"].join(", ")}</span></summary>
    <label className="rc-k"><input type="checkbox" checked={!!opt.download} onChange={e => setDl(e.target.checked)} /><span>Tải video về máy<small>Tắt thì vẫn cập nhật lượt xem và ảnh bìa, không tốn ổ cứng</small></span></label>
    {(yt || opt.long) && <label className="rc-k"><input type="checkbox" checked={!!opt.long} onChange={e => setLong(e.target.checked)} /><span>Lấy video dài của kênh YouTube<small>Xem ở trang Video dài</small></span></label>}
    <div className="rc-kr"><label className="rc-k"><input type="checkbox" checked={daily} onChange={e => setDaily(e.target.checked)} /><span>Tự quét mỗi ngày, mọi dự án<small>{at ? `Lần gần nhất ${at}` : "Chưa quét lần nào"}</small></span></label>
      <button className="rc-btn" disabled={busy} onClick={async () => { setBusy(true); const r = await api("/api/autoscan?run=1"); setBusy(false); if (r.error) return toast(r.error, { err: true }); toast("Đã xếp việc quét mọi dự án"); loadA(); }}>Quét mọi dự án</button></div>
  </details>;
}

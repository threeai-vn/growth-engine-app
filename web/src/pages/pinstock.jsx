// Kho stock Pinterest (01/12/2026): tìm video Pinterest ngay trong Growth Engine, rê chuột xem trước, bấm một cái là tải về máy.
// Ô nhập nhận từ khoá HOẶC link 1 pin (pinterest.com/pin/<mã>): link pin → thẻ thông tin pin + các reel liên quan.
// Máy chủ: tools/pinstock.py (GET /api/pin_status|pin_search|pin_saved|pin_info, POST /api/pin_parse|pin_dl|pin_reveal).
// Tìm và "liên quan" cần đăng nhập → đi qua tiện ích Chrome tools/pin-ext (phiên Pinterest trong Chrome anh đang dùng).
// File về thư mục thành phẩm/Pinterest Stock/<từ khoá hoặc pin-<mã>>/<mã pin>.mp4.
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, mem, usePoll } from "../lib/api.js";
import { useTitle } from "../lib/app.jsx";
import { toast } from "../lib/toast.js";
import "./pinstock.css";
import Review from "./pinstock/Review.jsx";

const SHAPES = [["all", "Mọi khung"], ["v", "Dọc 9:16"], ["sq", "Vuông"], ["h", "Ngang"]];
const LENS = [["all", "Mọi độ dài"], ["s", "Dưới 15 giây"], ["m", "15 – 30 giây"], ["l", "Trên 30 giây"]];
const SORTS = [["pin", "Pinterest xếp"], ["saves", "Lưu nhiều nhất"], ["new", "Mới nhất"], ["short", "Ngắn nhất"], ["long", "Dài nhất"]];
const shapeOf = it => { const w = it.w || it.tw || 1, h = it.h || it.th || 1, r = h / w; return r > 1.25 ? "v" : r < 0.8 ? "h" : "sq"; };
const lenOf = d => !d ? "" : d < 15 ? "s" : d <= 30 ? "m" : "l";
const mmss = s => s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "";
const kN = n => !n ? "0" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "tr" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k" : String(n);
const pinIdOf = t => { const m = String(t || "").match(/pin\/(\d+)/) || String(t || "").trim().match(/^(\d{8,})$/); return m ? m[1] : ""; };

// ── tiện ích Chrome ──
let _seq = 0;
const extCall = url => new Promise(res => {
  const id = ++_seq; const t = setTimeout(() => { removeEventListener("message", h); res({ status: -1, body: "" }); }, url === "ping" ? 800 : 30000);
  function h(e) { if (e.source === window && e.data && e.data.__pin === "res" && e.data.id === id) { clearTimeout(t); removeEventListener("message", h); res(e.data); } }
  addEventListener("message", h); window.postMessage({ __pin: "req", id, url }, location.origin);
});
const R = (ep, src, opt) => `https://www.pinterest.com/resource/${ep}/get/?` + new URLSearchParams({ source_url: src, data: JSON.stringify({ options: opt, context: {} }) });
const searchUrl = (q, b) => { const src = `/search/videos/?q=${encodeURIComponent(q)}&rs=typed`;
  return R("BaseSearchResource", src, { query: q, scope: "videos", page_size: 50, rs: "typed", source_url: src, bookmarks: b ? [b] : [], redux_normalize_feed: true, auto_correction_disabled: false, appliedProductFilters: "---" }); };
const relUrl = (id, b) => R("RelatedModulesResource", `/pin/${id}/`, { pin_id: id, context_pin_ids: [], page_size: 50, bookmarks: b ? [b] : [], search_query: "", source: "deep_linking", top_level_source: "deep_linking", top_level_source_depth: 1, is_pdp: false });

// ── xem trước: mp4 phát thẳng; pin chỉ có HLS thì phát bản mp4 máy chủ chép ra (/api/pin_prev) ──
function Preview({ it, controls }) {
  const v = useRef(null);
  useEffect(() => {
    const el = v.current; if (!el) return;
    el.src = it.preview || (it.hls ? `/api/pin_prev?id=${it.id}` : it.src);   // HLS: máy chủ chép sang mp4 (Chrome không phát m3u8 ổn định)
  }, [it.id]);   // eslint-disable-line
  return <video ref={v} autoPlay muted loop playsInline controls={controls} poster={controls ? it.thumb : undefined} />;
}

// ＋ Nền podcast (07/12/2026): đưa pin video vào kho nền chung của Podcast Studio (data/podcast/_stock), kiểu reel 早安电台
async function toPodBg(it, e) {
  e && e.stopPropagation();
  const p = new URLSearchParams(location.search).get("p") || "kenh-cua-toi";
  toast("Đang tải vào kho nền podcast…");
  const r = await api("/api/pod_stock_add?p=" + encodeURIComponent(p), { links: String(it.id) });
  if (r.error || (r.errors || []).length) { toast("Không thêm được: " + (r.error || r.errors.join(" · ")), { err: 1 }); return false; }
  toast(`Đã vào kho nền podcast (${(r.stock || []).length} clip). Mở Podcast Studio → Cảnh · nền video để chọn.`);
  return true;
}
// Thẻ video (07/12/2026, làm lại): bấm vào thẻ = XEM (mở trình duyệt lớn), không tải ngay. Thao tác là nút thật dưới thẻ, đủ to để bấm.
// onTap: bấm thẻ làm gì (tab Tìm = xem; tab Đã tải = chọn / mở thư mục). bg: pin đã có trong kho nền podcast.
function Card({ it, st, onTap, onPick, onOpen, onRel, onBg, bg }) {
  const [hot, setHot] = useState(false);
  const ratio = (it.th && it.tw) ? it.th / it.tw : (it.h && it.w ? it.h / it.w : 16 / 9);
  const s = st || (it.saved ? "ok" : "");
  const stop = f => e => { e.stopPropagation(); f(); };
  return <figure className={"pc" + (s ? " " + s : "")} onMouseEnter={() => setHot(true)} onMouseLeave={() => setHot(false)}>
    <div className="pc-m" style={{ paddingTop: (ratio * 100).toFixed(1) + "%" }} onClick={() => onTap(it)} title="Bấm để xem lớn">
      {it.thumb && <img src={it.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      {hot && (it.preview || it.src) && <Preview it={it} />}
      {it.dur > 0 && <span className="pc-d">{mmss(it.dur)}</span>}
      {it.ad && <span className="pc-ad">Quảng cáo</span>}
      {s && <span className={"pc-st " + s}>{s === "ok" ? "✓ Đã tải" : s === "dl" ? "Đang tải…" : s === "err" ? "Lỗi tải" : s === "skip" ? "✕ Bỏ qua" : s === "gone" ? "Đã xoá file" : ""}</span>}
      {bg && <span className="pc-bg">🎙 Trong nền</span>}
      <span className="pc-play">▶ Xem</span>
    </div>
    <div className="pc-t"><span>{it.title || it.desc || it.by || "Không tiêu đề"}</span>{it.saves > 0 && <em title="Lượt lưu trên Pinterest">♥ {kN(it.saves)}</em>}</div>
    <div className="pc-a">
      {onPick && <button type="button" className={"pa get" + (s ? " s-" + s : "")} onClick={stop(() => onPick(it))} title={s === "ok" ? "Đã tải: mở trong Finder" : "Tải về thư mục thành phẩm/Pinterest Stock"}>{s === "ok" ? "📂 Mở" : s === "dl" ? "Đang tải…" : s === "err" ? "↻ Tải lại" : "⤓ Tải"}</button>}
      {onBg && <button type="button" className={"pa bg" + (bg ? " on" : "")} onClick={stop(() => onBg(it))} title="Đưa vào kho nền video của Podcast Studio">{bg ? "🎙 ✓" : "🎙 Nền"}</button>}
      {onRel && <button type="button" className="pa ic" onClick={stop(() => onRel(it))} title="Xem các reel giống pin này">≈</button>}
      <a className="pa ic" href={`https://www.pinterest.com/pin/${it.id}/`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} title="Mở trên Pinterest">↗</a>
      {s === "ok" && onOpen && !onPick && <button type="button" className="pa ic" onClick={stop(() => onOpen(it))} title="Mở trong Finder">📂</button>}
    </div>
  </figure>;
}

function PinHead({ p, st, onPick, col }) {
  const s = st || (p.saved ? "ok" : "");
  return <div className="ph">
    <div className="ph-v" style={{ aspectRatio: `${p.w || p.tw || 9} / ${p.h || p.th || 16}` }}>
      {p.src ? <Preview it={p} controls /> : p.thumb && <img src={p.thumb} alt="" referrerPolicy="no-referrer" />}
    </div>
    <div className="ph-b">
      <span className="eye">Pin {p.id}</span>
      <h2>{p.title || p.desc || "Không tiêu đề"}</h2>
      {p.desc && p.desc !== p.title && <p className="ph-d">{p.desc}</p>}
      <dl>
        <dt>Người đăng</dt><dd>{p.by || "—"}{p.user && <a href={`https://www.pinterest.com/${p.user}/`} target="_blank" rel="noopener noreferrer"> @{p.user} ↗</a>}</dd>
        {p.board && <><dt>Bảng</dt><dd>{p.board}</dd></>}
        <dt>Lượt lưu</dt><dd>{(p.saves || 0).toLocaleString("vi-VN")}</dd>
        <dt>Ngày đăng</dt><dd>{p.created || "—"}</dd>
        {!p.noVideo && <><dt>Video</dt><dd>{p.w}×{p.h} · {mmss(p.dur) || "?"} · {p.hls ? "HLS (tải bằng ffmpeg)" : "mp4"}</dd></>}
        {p.link && <><dt>Nguồn</dt><dd><a href={p.link} target="_blank" rel="noopener noreferrer">{p.link.replace(/^https?:\/\//, "").slice(0, 60)} ↗</a></dd></>}
      </dl>
      <div className="ph-a">
        {p.noVideo ? <span className="err">Pin này là ảnh, không có video.</span>
          : <button type="button" className={"big " + s} onClick={() => onPick(p)}>{s === "ok" ? "✓ Đã tải · mở thư mục" : s === "dl" ? "Đang tải…" : s === "err" ? "Lỗi, bấm lại" : "⤓ Tải video này"}</button>}
        {!p.noVideo && !col && <button type="button" className="big" onClick={() => toPodBg(p)}>🎙 ＋ Nền podcast</button>}
        <a href={`https://www.pinterest.com/pin/${p.id}/`} target="_blank" rel="noopener noreferrer">Mở trên Pinterest ↗</a>
      </div>
    </div>
  </div>;
}

// Tab Dự án: video đã tải cho từng dự án video (Pinterest Stock/3 · Dự án/<tên>). Bấm thẻ = mở trong Finder để kéo vào dựng.
function ProjTab({ name, projs, onPick, onNew, onRel }) {
  const [items, setItems] = useState(null);
  useEffect(() => { if (!name) return setItems([]); setItems(null); api("/api/pin_saved?proj=" + encodeURIComponent(name)).then(r => setItems(r.error ? [] : r.items)); }, [name]);
  const reveal = it => api("/api/pin_reveal", { id: it.id });
  return <>
    <div className="mk">
      {projs.length ? projs.map(p => <button type="button" key={p.name} className={p.name === name ? "go" : ""} onClick={() => onPick(p.name)}>🎬 {p.name} <small>{p.n}</small></button>) : <span className="hint">Chưa có dự án nào.</span>}
      <button type="button" onClick={onNew}>＋ Dự án</button>
      <span className="sp" />
      {name && <button type="button" onClick={() => api("/api/pin_reveal", { id: "proj:" + name })}>📂 Mở thư mục</button>}
    </div>
    {!name ? <p className="emp">Tạo một dự án, chọn nó ở mục “Tải cho” phía trên, rồi tìm và bấm Tải: video vào thẳng thư mục của dự án.</p>
      : items === null ? <p className="emp">Đang tải…</p>
      : !items.length ? <p className="emp">Dự án “{name}” chưa có video. Chọn nó ở mục “Tải cho”, rồi tìm và bấm Tải.</p>
      : <div className="grid done">{items.map((it, i) => <div key={it.id + i} className="sw"><span className="no">{String(i + 1).padStart(2, "0")}</span>
          <Card it={{ ...it, saved: true }} st="ok" onTap={reveal} onOpen={reveal} onRel={onRel} /></div>)}</div>}
  </>;
}

export default function PinStock() {
  useTitle("Kho stock Pinterest");
  const [sp, setSp] = useSearchParams();
  const q = sp.get("q") || "", pin = sp.get("pin") || "";
  const tab = sp.get("t") || "tim";
  const [text, setText] = useState(pin ? `https://www.pinterest.com/pin/${pin}/` : q);
  const [st, setSt] = useState(null);
  const [items, setItems] = useState([]), [bm, setBm] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [head, setHead] = useState(null);
  const [shape, setShape] = useState("all"), [len, setLen] = useState("all"), [hideAd, setHideAd] = useState(true), [hideDone, setHideDone] = useState(() => mem("pin-hide-done") !== "0"), [sort, setSort] = useState(sp.get("s") || "pin");
  const [dl, setDl] = useState({}), [msg, setMsg] = useState("");
  const [saved, setSaved] = useState(null);
  const more = useRef(null);
  const [ext, setExt] = useState(null);
  const [rv, setRv] = useState(null);   // đang duyệt kiểu điện thoại: chỉ số bắt đầu
  const [bgIds, setBgIds] = useState(() => new Set());   // pin đã có trong kho nền podcast
  useEffect(() => { api(`/api/podcast?p=${encodeURIComponent(sp.get("p") || "kenh-cua-toi")}&stock=1`).then(r => { if (!r.error) setBgIds(new Set((r.stock || []).map(m => m.id))); }); }, []);   // eslint-disable-line
  const addBg = async it => { if (bgIds.has(String(it.id))) return toast("Clip này đã có trong kho nền podcast"); if (await toPodBg(it)) setBgIds(o => new Set([...o, String(it.id)])); };
  // Tải cho (07/12/2026): "" = Facebook (1 · Chờ đăng) · tên dự án = Pinterest Stock/3 · Dự án/<tên>/ (vd stock cho video "Từ bỏ giấc mơ")
  const [col, setColS] = useState(() => mem("pin-col") || "");
  const setCol = v => { setColS(v); mem("pin-col", v); };
  const [projs, setProjs] = useState([]);
  const loadProjs = () => api("/api/pin_saved").then(r => !r.error && setProjs(r.projects || []));
  useEffect(() => { loadProjs(); }, []);   // eslint-disable-line
  const newProj = async () => {
    const n = prompt("Tên dự án (thư mục Pinterest Stock/3 · Dự án/<tên>):", ""); if (!n || !n.trim()) return;
    const r = await api("/api/pin_proj_new", { name: n });
    if (r.error) return toast("Lỗi: " + r.error, { err: 1 });
    setProjs(r.projects || []); setCol(r.name); setDl({}); toast(`Từ giờ bấm Tải là vào dự án “${r.name}”`);
  };
  const [skipped, setSkipped] = useState(() => { try { return new Set(JSON.parse(mem("pin-skip") || "[]")); } catch { return new Set(); } });
  const skip = it => setSkipped(o => { const n = new Set(o); n.has(it.id) ? n.delete(it.id) : n.add(it.id); mem("pin-skip", JSON.stringify([...n].slice(-3000))); return n; });
  useEffect(() => { extCall("ping").then(r => setExt(r.status === 200)); }, []);
  usePoll(() => api("/api/pin_status").then(r => !r.error && setSt(r)), 30000);
  const ready = ext || (st && st.logged_in);
  const folder = pin ? `pin-${pin}` : q;

  const run = async (b = "") => {
    if (!q && !pin) return;
    if (!ready) return;
    setBusy(true); if (!b) setErr("");
    let r;
    if (ext) {
      const x = await extCall(pin ? relUrl(pin, b) : searchUrl(q, b));
      r = x.status === 200 ? await api("/api/pin_parse", { raw: x.body })
        : { error: x.status === 401 || x.status === 403 || x.status === 412 ? "Chrome chưa đăng nhập Pinterest: mở pinterest.com, đăng nhập rồi thử lại." : x.status === -1 ? "Tiện ích không trả lời, tải lại trang (⌘R)." : `Pinterest trả ${x.status}: ${String(x.body).slice(0, 140)}` };
      if (!r.error && !b && r.raw === 0) r = { ...r, error: pin ? "Pinterest không trả reel liên quan cho pin này." : "Pinterest trả 0 kết quả. Nếu từ khoá nào cũng vậy thì Chrome chưa đăng nhập pinterest.com." };
    } else r = await api(`/api/pin_search?q=${encodeURIComponent(q)}${b ? "&b=" + encodeURIComponent(b) : ""}`);
    setBusy(false);
    if (r.error && !(r.items || []).length) { setErr(r.error); return; }
    setItems(x => { const seen = new Set(b ? x.map(i => i.id) : [pin]); return [...(b ? x : []), ...r.items.filter(i => !seen.has(i.id) && seen.add(i.id))]; });
    setBm(r.bookmark || "");
    if (!b) api("/api/pin_warm", { ids: r.items.filter(i => i.hls && !i.saved).slice(0, 3).map(i => i.id) });   // chuyển sẵn vài video đầu (bản nhẹ)
  };
  useEffect(() => {
    setItems([]); setBm(""); setErr(""); setHead(null);
    if (pin) { setText(`https://www.pinterest.com/pin/${pin}/`); api(`/api/pin_info?id=${pin}`).then(r => r.error ? setErr(r.error) : setHead(r)); }
    else setText(q);
    if ((q || pin) && ready) run();
  }, [q, pin, ready]);   // eslint-disable-line
  useEffect(() => { if (tab === "da-tai") api("/api/pin_saved").then(r => !r.error && setSaved(r)); }, [tab, msg]);
  useEffect(() => {
    const el = more.current; if (!el || !bm) return;
    const ob = new IntersectionObserver(e => { if (e[0].isIntersecting && !busy) run(bm); }, { rootMargin: "800px" });
    ob.observe(el); return () => ob.disconnect();
  }, [bm, busy]);   // eslint-disable-line

  const shown = useMemo(() => {
    // đã tải từ trước (it.saved) thì ẩn; tải trong phiên này (dl) vẫn giữ để lưới / máy không nhảy. Tắt ẩn thì dồn xuống cuối.
    const old = it => it.saved && !dl[it.id];
    let a = items.filter(it => (shape === "all" || shapeOf(it) === shape) && (len === "all" || lenOf(it.dur) === len) && !(hideAd && it.ad) && !(hideDone && old(it)));
    const by = { saves: (x, y) => (y.saves || 0) - (x.saves || 0), new: (x, y) => (y.created || "").localeCompare(x.created || ""), short: (x, y) => (x.dur || 1e9) - (y.dur || 1e9), long: (x, y) => (y.dur || 0) - (x.dur || 0) }[sort];
    if (by) a = [...a].sort(by);
    if (!hideDone) a = [...a.filter(x => !old(x)), ...a.filter(old)];
    return a;
  }, [items, shape, len, hideAd, hideDone, sort]);   // eslint-disable-line
  const nOld = items.filter(it => it.saved && !dl[it.id]).length;

  const go = e => { e.preventDefault(); const t = text.trim(); if (!t) return; const id = pinIdOf(t); setSp(id ? { pin: id } : { q: t }); };
  const pick = async it => {
    if (dl[it.id] === "dl") return;
    if (dl[it.id] === "ok" || (!col && it.saved && !dl[it.id])) { api("/api/pin_reveal", { id: it.id }); return; }
    setDl(d => ({ ...d, [it.id]: "dl" }));
    const r = await api("/api/pin_dl", { id: it.id, q: folder, col });
    setDl(d => ({ ...d, [it.id]: r.error ? "err" : "ok" }));
    setMsg(r.error ? "Lỗi: " + r.error : r.copied ? `Video này tải từ trước, đã chép thêm 1 bản vào dự án “${r.col}”`
      : r.already ? (r.status === "project" ? `Video này đã có trong dự án “${r.col}”` : r.status === "scheduled" ? "Video này đã tải và đã lên lịch trước đó, không tải lại" : "Video này đã có trong Chờ đăng, không tải lại")
      : col ? `Đã lưu vào dự án “${col}”` : "Đã lưu vào 1 · Chờ đăng");
    if (col) loadProjs();
    api("/api/pin_status").then(x => !x.error && setSt(x));
  };
  const reveal = it => api("/api/pin_reveal", { id: it.id });
  const rel = it => { const keep = rv !== null; setRv(null); setSp(keep ? { pin: it.id, rv: "1" } : { pin: it.id }); scrollTo(0, 0); };
  const view = it => { const i = shown.findIndex(x => x.id === it.id); setRv(i < 0 ? 0 : i); };
  useEffect(() => { if (sp.get("rv") && shown.length && rv === null) setRv(0); }, [shown.length]);   // eslint-disable-line
  useEffect(() => {   // V = mở duyệt kiểu điện thoại
    const h = e => { if (rv !== null || e.metaKey || e.ctrlKey || e.altKey) return; const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if (e.key.toLowerCase() === "v" && shown.length) { e.preventDefault(); setRv(0); } };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  }, [rv, shown.length]);
  const nDone = Object.values(dl).filter(x => x === "ok").length;
  const C = (st && st.counts) || {};
  const [sel, setSel] = useState(() => new Set());
  const markIds = async (ids, on = true) => {
    if (!ids.length) return;
    const r = await api("/api/pin_mark", { ids, on });
    if (r.error) return setMsg("Lỗi: " + r.error);
    setSel(new Set()); setSt(o => ({ ...o, counts: r.counts }));
    setMsg(on ? `Đã chuyển ${r.n} video sang “2 · Đã lên lịch/${r.folder}”. Thư mục Chờ đăng còn ${r.counts.wait} video.` : `Đã trả ${r.n} video về Chờ đăng.`);
  };
  const delIds = async (ids, label) => {
    if (!ids.length || !confirm(`Xoá file ${ids.length} video ${label}?\n\nFile chuyển vào Thùng rác (lấy lại được). Máy vẫn nhớ các pin này đã tải: lần sau tìm vẫn ẩn, không tải trùng.`)) return;
    const r = await api("/api/pin_delete", { ids });
    if (r.error) return setMsg("Lỗi: " + r.error);
    setSt(o => ({ ...o, counts: r.counts })); setMsg(`Đã chuyển ${r.n} file vào Thùng rác. Máy vẫn nhớ ${r.n} pin này đã tải.`);
  };
  const batchBar = <div className="batch">
    <button type="button" onClick={() => api("/api/pin_reveal", { id: "wait" })} title="Thư mục chỉ chứa video chưa đăng: lấy video ở đây để đăng"><b>📂 Chờ đăng</b> {C.wait || 0}</button>
    <button type="button" onClick={() => api("/api/pin_reveal", { id: "scheduled" })} title="Video đã lên lịch / đã đăng Facebook">✓ Đã lên lịch {C.scheduled || 0}</button>
    <button type="button" className="nx" onClick={() => setSp({ t: "da-tai" })}>Đánh dấu đã lên lịch →</button>
  </div>;

  if (!st || ext === null) return <div className="pg-pin"><p className="emp">Đang tải…</p></div>;

  return <div className="pg-pin">
    <header className="hd">
      <div className="hd-t"><h1>Kho stock Pinterest</h1><span>Gõ từ khoá hoặc dán link pin · rê chuột xem nhanh · <b>bấm vào video để xem lớn</b>, chọn xong mới bấm Tải hoặc 🎙 Nền</span></div>
      <div className="col" role="radiogroup" aria-label="Tải cho">
        <span className="col-l">Tải cho</span>
        <button type="button" role="radio" aria-checked={!col} className={!col ? "on" : ""} onClick={() => { setCol(""); setDl({}); }} title="Video đăng lại Facebook: vào 1 · Chờ đăng">📘 Facebook · Chờ đăng</button>
        {projs.map(p => <button type="button" role="radio" aria-checked={col === p.name} key={p.name} className={col === p.name ? "on pj" : "pj"} onClick={() => { setCol(p.name); setDl({}); }} title={`Tải vào Pinterest Stock/3 · Dự án/${p.name}`}>🎬 {p.name} <small>{p.n}</small></button>)}
        <button type="button" className="add" onClick={newProj}>＋ Dự án</button>
      </div>
      {col ? <div className="batch"><button type="button" onClick={() => api("/api/pin_reveal", { id: "proj:" + col })}><b>📂 {col}</b> {(projs.find(p => p.name === col) || {}).n || 0}</button>
        <button type="button" className="nx" onClick={() => setSp({ t: "du-an", proj: col })}>Xem video của dự án →</button></div> : batchBar}
      <div className="tabs">
        <button type="button" className={tab === "tim" ? "on" : ""} onClick={() => setSp(pin ? { pin } : q ? { q } : {})}>Tìm</button>
        <button type="button" className={tab === "da-tai" ? "on" : ""} onClick={() => setSp({ t: "da-tai" })}>Đã tải · Facebook</button>
        <button type="button" className={tab === "du-an" ? "on" : ""} onClick={() => setSp({ t: "du-an", proj: col || (projs[0] || {}).name || "" })}>Dự án</button>
      </div>
    </header>

    {tab === "tim" && <>
      <form className="bar" onSubmit={go}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Từ khoá (no title video stock…) hoặc link pin https://www.pinterest.com/pin/…" autoFocus={!q && !pin} onKeyDown={e => e.key === "Escape" && e.currentTarget.blur()} />
        <button type="submit">{pinIdOf(text) ? "Mở pin" : "Tìm"}</button>
      </form>

      {head && <PinHead p={head} st={dl[head.id]} onPick={pick} col={col} />}

      {!ready && <div className="login">
        <b>Cài tiện ích “Growth Engine · Pinterest” vào Chrome (một lần, 1 phút)</b>
        <p>{pin ? "Thông tin pin xem được ngay, còn danh sách reel liên quan" : "Kết quả tìm"} Pinterest chỉ trả cho người đã đăng nhập. Tiện ích nhỏ này chạy trong chính Chrome bạn đang dùng (đã đăng nhập Pinterest), chỉ gọi pinterest.com khi trang này hỏi, không gửi mật khẩu hay cookie đi đâu.</p>
        <ol>
          <li>Gõ <code>chrome://extensions</code> vào thanh địa chỉ Chrome.</li>
          <li>Bật <b>Chế độ dành cho nhà phát triển</b> (góc trên bên phải).</li>
          <li>Bấm <b>Tải tiện ích đã giải nén</b>, chọn thư mục <code>tools/pin-ext</code> trong thư mục Growth Engine.</li>
          <li>Quay lại đây, tải lại trang (⌘R).</li>
        </ol>
        <button type="button" onClick={() => api("/api/pin_reveal", { id: "ext" })}>Mở thư mục tiện ích</button>
      </div>}

      {ready && (q || pin) && <>
        {pin && <h3 className="sec-t">Reel liên quan</h3>}
        <div className="flt">
          {SHAPES.map(([k, l]) => <button type="button" key={k} className={shape === k ? "on" : ""} onClick={() => setShape(k)}>{l}</button>)}
          <i />
          {LENS.map(([k, l]) => <button type="button" key={k} className={len === k ? "on" : ""} onClick={() => setLen(k)}>{l}</button>)}
          <i />
          <label>Xếp <select value={sort} onChange={e => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label><input type="checkbox" checked={hideAd} onChange={e => setHideAd(e.target.checked)} /> Ẩn quảng cáo</label>
          <label title="Video đã tải từ trước (đang chờ đăng hoặc đã lên lịch). Tắt thì hiện lại, xếp xuống cuối"><input type="checkbox" checked={hideDone} onChange={e => { setHideDone(e.target.checked); mem("pin-hide-done", e.target.checked ? "1" : "0"); }} /> Ẩn đã tải{nOld ? ` (${nOld})` : ""}</label>
          <button type="button" className="rvbtn" disabled={!shown.length} onClick={() => setRv(0)} title="Lướt từng video như trên Facebook Reels, phím tắt để tải / bỏ qua">📱 Duyệt kiểu Facebook Reels <kbd>V</kbd></button>
          <span className="cnt">{items.length ? `${shown.length}/${items.length} video` : ""}{nDone ? ` · đã tải ${nDone}` : ""}</span>
        </div>
      </>}
      {msg && <p className="msg">{msg} <button type="button" onClick={() => api("/api/pin_reveal", {})}>Mở thư mục</button></p>}
      {err && <p className="err">{err}</p>}
      {!q && !pin && ready && <p className="emp">Gõ từ khoá rồi bấm Tìm, hoặc dán link một pin để xem pin đó và các reel giống nó. Kết quả chỉ giữ pin có video.</p>}
      <div className="grid">{shown.map(it => <Card key={it.id} it={{ ...it, saved: col ? false : it.saved, skip: skipped.has(it.id) }} st={dl[it.id] || (skipped.has(it.id) && !it.saved ? "skip" : "")} onTap={view} onPick={pick} onOpen={reveal} onRel={rel} onBg={col ? null : addBg} bg={bgIds.has(String(it.id))} />)}</div>
      {ready && (q || pin) && !busy && items.length === 0 && !err && <p className="emp">Không thấy video nào.</p>}
      <div ref={more} className="more">{busy ? "Đang tải…" : bm ? "" : items.length ? "Hết kết quả" : ""}</div>
    </>}

    {tab === "da-tai" && (!saved ? <p className="emp">Đang tải…</p> : saved.items.every(x => x.status === "deleted") ? <p className="emp">Không còn video nào trong máy. Các pin đã tải vẫn được nhớ để lần tìm sau ẩn đi.</p> : (() => {
      const W = saved.items.filter(x => x.status === "wait").sort((a, b) => (a.no || 0) - (b.no || 0));
      const S = saved.items.filter(x => x.status === "scheduled").sort((a, b) => (b.sched_at || "").localeCompare(a.sched_at || "") || (a.no || 0) - (b.no || 0));
      const groups = [...new Set(S.map(x => x.sched_at || ""))];
      const tog = it => setSel(o => { const n = new Set(o); n.has(it.id) ? n.delete(it.id) : n.add(it.id); return n; });
      return <>
        <div className="mk">
          <b>1 · Chờ đăng <small>{W.length} video</small></b>
          <span className="hint">Đăng / lên lịch xong trên Facebook thì chọn đúng các video đó (bấm vào thẻ) rồi bấm “Đã lên lịch”: file chuyển sang thư mục 2 · Đã lên lịch, Chờ đăng chỉ còn video chưa đăng.</span>
          <span className="sp" />
          <button type="button" onClick={() => setSel(sel.size === W.length ? new Set() : new Set(W.map(x => x.id)))}>{sel.size === W.length && W.length ? "Bỏ chọn" : "Chọn tất cả"}</button>
          <button type="button" className="go" disabled={!sel.size} onClick={() => markIds([...sel])}>✓ Đã lên lịch {sel.size ? `(${sel.size})` : ""}</button>
          <button type="button" onClick={() => api("/api/pin_reveal", { id: "wait" })}>📂 Mở thư mục</button>
        </div>
        {W.length === 0 ? <p className="emp">Không còn video nào chờ đăng.</p> :
          <div className="grid sel">{W.map(it => <div key={it.id} className={"sw" + (sel.has(it.id) ? " on" : "")}><span className="no">{String(it.no || "").padStart(2, "0")}</span>
            <Card it={{ ...it, saved: it.exists }} st={it.exists ? "" : "err"} onTap={tog} onOpen={reveal} onRel={rel} onBg={addBg} bg={bgIds.has(String(it.id))} /></div>)}</div>}
        {S.length > 0 && <div className="mk"><span className="sp" /><button type="button" className="del" onClick={() => delIds(S.map(x => x.id), "đã lên lịch (tất cả)")}>🗑 Xoá file tất cả {S.length} video đã lên lịch</button></div>}
        {groups.map(g => { const xs = S.filter(x => (x.sched_at || "") === g); return <div key={g} className="bgrp">
          <div className="mk"><b>✓ Đã lên lịch {g && <small>lúc {g}</small>} <small>{xs.length} video</small></b><span className="sp" />
            <button type="button" className="del" onClick={() => delIds(xs.map(x => x.id), "đã lên lịch lúc " + g)} title="Chuyển file vào Thùng rác, máy vẫn nhớ pin đã tải">🗑 Xoá file nhóm này</button>
            <button type="button" onClick={() => markIds(xs.map(x => x.id), false)} title="Đánh dấu nhầm: trả cả nhóm về Chờ đăng">↩ Trả về Chờ đăng</button></div>
          <div className="grid done">{xs.map(it => <div key={it.id} className="sw"><span className="no">{String(it.no || "").padStart(2, "0")}</span>
            <Card it={{ ...it, saved: it.exists }} st={it.exists ? "ok" : "err"} onTap={reveal} onOpen={reveal} onRel={rel} onBg={addBg} bg={bgIds.has(String(it.id))} /></div>)}</div>
        </div>; })}
      </>; })())}
    {tab === "du-an" && <ProjTab name={sp.get("proj") || ""} projs={projs} onPick={n => { setCol(n); setSp({ t: "du-an", proj: n }); }} onNew={newProj} onRel={rel} />}
    {rv !== null && shown.length > 0 && <Review items={shown} start={Math.min(rv, shown.length - 1)} st={dl} skipped={skipped} onPick={pick} onBg={col ? null : addBg} bgIds={bgIds} onSkip={skip} onRel={rel} onReveal={reveal} counts={C} onMark={it => markIds([it.id])}
      onClose={() => { setRv(null); if (sp.get("rv")) { const n = new URLSearchParams(sp); n.delete("rv"); setSp(n, { replace: true }); } }}
      more={bm && !busy ? () => run(bm) : null} title={pin ? (head ? `Reel giống pin của ${head.by || pin}` : `Reel giống pin ${pin}`) : `“${q}”`} />}
  </div>;
}

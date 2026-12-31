// Trang Bài đăng Facebook (bài của mình + bài đối thủ + phiên đăng tay) và chế độ Bộ nhận diện (?v=brand).
// Chuyển từ tools/posts.html + tools/brand_src.js (22/11/2026). Dữ liệu: GET /api/posts?p=, /api/brandkit?p=.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, mem } from "../lib/api.js";
import { useApp, useKeys, useTitle } from "../lib/app.jsx";
import { ask, toast } from "../lib/toast.js";
import { openComp } from "../shell/Competitors.jsx";
import Icon from "../shell/icons.jsx";
import { Bar, Btn, Find, Loc, Sel, Seg } from "../shell/Bar.jsx";
import PubKit from "../lib/PubKit.jsx";
import Phone, { Checks } from "./posts/Phone.jsx";
import FirstComment from "./posts/FirstComment.jsx";
import "./posts.css";

const pq = pid => "p=" + encodeURIComponent(pid);
// Ảnh máy chủ trả về là đường dẫn tương đối ("posts/<pid>/…"); trang nằm dưới /app/ nên thêm "/" đầu
const abs = u => !u || /^(https?:|\/|data:|blob:)/.test(u) ? u || "" : "/" + u;
const fmt = n => n == null ? "–" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);
const KIND = { sheet: "Tài liệu", word: "Từ của ngày", quiz: "Đố nhanh", list: "Danh sách", educate: "Educate", founder: "Founder" };   // loại bài ảnh
const KINDS = [["", "Tất cả"], ["educate", "Educate (thông tin)"], ["founder", "Founder (cá nhân)"], ["sheet", "Tài liệu nhiều trang"], ["word", "Từ của ngày"], ["quiz", "Đố nhanh"], ["list", "Danh sách"], ["src:clone", "Làm theo đối thủ"], ["src:mau", "Bài mẫu"]];
const nImg = p => (p.images || []).length;
const fmtOk = (p, f) => !f || (f === "one" ? nImg(p) === 1 : nImg(p) > 1);
const titleOf = p => (Array.isArray(p.title) && p.title.join(" ")) || (p.han ? `${p.han} · ${p.meaning || ""}` : "") || (Array.isArray(p.question) && p.question.join(" ")) || p.id;
const isMau = p => p.status === "mẫu";
// 3 chặng của bài ảnh, khớp Video ngắn: Chờ duyệt → Chờ đăng → Đã đăng. Bài chưa có ảnh (đang clone / lỗi) tính vào Chờ duyệt.
const postStage = p => (p.posted || p.fb_sched_at || p.manual_at) ? "posted" : p.approved_at ? "pub" : "rev";   // đã hẹn giờ trên Facebook = tính Đã đăng
const when = p => { const m = (p.date || "").match(/(\d{1,2}) (\w+) (\d{4})(?: at (\d{1,2}:\d\d))?/); const t = m ? Date.parse(`${m[1]} ${m[2]} ${m[3]} ${m[4] || "00:00"}`) : NaN; return isNaN(t) ? 0 : t; };
const dm = ts => { const d = new Date(ts * 1000); return `${d.getDate()}/${d.getMonth() + 1}`; };
const WDN = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const whenOf = at => { const d = new Date(at * 1000); return `${WDN[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} · ${d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`; };
const cloned = p => p.clone === "clone" || p.clone === "đang clone";
const typing = x => x && (x.isContentEditable || /TEXTAREA|SELECT/.test(x.tagName) || (x.tagName === "INPUT" && !/^(range|checkbox|radio|button)$/i.test(x.type || "")));
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {
    const a = document.createElement("textarea"); a.value = t; a.style.position = "fixed"; a.style.opacity = 0; document.body.appendChild(a); a.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {} a.remove(); return ok;
  }
}
const UI0 = { mode: "mine", st: "todo", kind: "", fmt: "", sort: "new", q: "", page: "", cl: "todo", isort: "out", iq: "" };

function mineList(D, UI) {
  const q = UI.q.trim().toLowerCase();
  const a = D.posts.filter(p => (UI.st === "all" || UI.st === postStage(p))
    && (!UI.kind || (UI.kind === "src:clone" ? !!p.source : UI.kind === "src:mau" ? isMau(p) : p.kind === UI.kind)) && fmtOk(p, UI.fmt)
    && (!q || (titleOf(p) + " " + (p.caption || "")).toLowerCase().includes(q)));
  const by = { new: (x, y) => (y.created || 0) - (x.created || 0), old: (x, y) => (x.created || 0) - (y.created || 0), share: (x, y) => ((y.source || {}).shares || 0) - ((x.source || {}).shares || 0) }[UI.sort] || (() => 0);
  return a.sort((x, y) => (isMau(x) - isMau(y)) || by(x, y));
}
function inspoList(D, UI) {
  const q = UI.iq.trim().toLowerCase();
  const a = D.inspo.filter(p => (!UI.page || p.page_url === UI.page) && (UI.cl === "all" || (UI.cl === "done") === cloned(p)) && (!q || (p.caption || "").toLowerCase().includes(q)));
  const by = { out: (x, y) => (y.outlier || 0) - (x.outlier || 0) || (y.reactions || 0) - (x.reactions || 0), share: (x, y) => (y.shares || 0) - (x.shares || 0), like: (x, y) => (y.reactions || 0) - (x.reactions || 0), new: (x, y) => when(y) - when(x) }[UI.isort];
  return a.sort(by);
}

// ---------- Ô nhập NGUỒN để rút bộ nhận diện (thay tools/brand_src.js): link, file (kéo thả / chọn), chữ dán.
// Trang Dự án cũng dùng bộ này; khi chuyển xong nên đưa vào phần chung.
function BrandSrc({ init, api: out }) {
  const [urls, setUrls] = useState(() => (init.urls || []).join("\n"));
  const [note, setNote] = useState(() => init.note || "");
  const [files, setFiles] = useState([]);
  const [old, setOld] = useState(() => init.files || []);
  const [gone, setGone] = useState([]);
  const [over, setOver] = useState(false);
  const inp = useRef(null);
  const add = fs => setFiles(cur => { const n = [...cur]; for (const f of fs) if (!n.some(x => x.name === f.name && x.size === f.size)) n.push(f); return n; });
  const list = () => urls.split(/\s+/).map(x => x.trim()).filter(Boolean);
  out.current = {
    has: () => list().length > 0 || files.length > 0 || old.length > 0 || note.trim().length > 0,
    async send(pid, extract, onStep) {
      const P = "?p=" + encodeURIComponent(pid), j = r => r.json().catch(() => ({ error: "Máy chủ không trả lời" }));
      try {
        for (const n of gone) await fetch(`/api/brand_src_del${P}&name=${encodeURIComponent(n)}`, { method: "POST" });
        // gửi thẳng nội dung file (api() của lib chỉ gửi JSON nên dùng fetch)
        for (const [i, f] of files.entries()) { onStep && onStep(`Đang tải lên ${i + 1}/${files.length}: ${f.name}`);
          const r = await j(await fetch(`/api/brand_src${P}&name=${encodeURIComponent(f.name)}`, { method: "POST", body: f })); if (r.error) return { error: `${f.name}: ${r.error}` }; }
      } catch { return { error: "Không gọi được máy chủ" }; }
      const m = await api("/api/brand_meta" + P, { urls: list(), note }); if (m.error) return m;
      if (extract) { const r = await api("/api/brand_extract" + P, true); if (r.error) return r; }
      return { ok: true };
    },
  };
  return (
    <div className="bs">
      <div><label>Đường link (mỗi dòng một link: website, trang kênh, trang Facebook…)<textarea className="bs-url" placeholder={"https://tenmien.com\nhttps://youtube.com/@kenh"} spellCheck="false" value={urls} onChange={e => setUrls(e.target.value)} /></label></div>
      <div><label>File<div className={"drop" + (over ? " over" : "")} tabIndex={0} role="button" onClick={e => { e.preventDefault(); inp.current.click(); }}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.current.click(); } }}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
        <span>Kéo thả hoặc bấm để chọn file<small>logo, ảnh, PDF brand guideline, Word, Markdown, văn bản, SVG, CSS · tối đa 40 MB mỗi file</small></span></div></label>
        <input ref={inp} type="file" multiple hidden onChange={e => { add(e.target.files); e.target.value = ""; }} /></div>
      <div className="full"><ul className="bs-list">
        {old.map(f => <li key={"o" + f.name} title="đã có trên máy"><span>{f.name}</span><i>{kb(f.size)}</i><button aria-label={`Bỏ file ${f.name}`} onClick={() => { setGone(g => [...g, f.name]); setOld(o => o.filter(x => x.name !== f.name)); }}>×</button></li>)}
        {files.map((f, i) => <li key={"n" + i + f.name}><span>{f.name}</span><i>{kb(f.size)}{f.size > 40 * 1048576 ? " · quá lớn" : ""}</i><button aria-label={`Bỏ file ${f.name}`} onClick={() => setFiles(fs => fs.filter((_, k) => k !== i))}>×</button></li>)}
      </ul></div>
      <div className="full"><label>Dán chữ hoặc Markdown (mô tả thương hiệu, brief, ghi chú màu và phông…)<textarea className="bs-note" placeholder="Vd: Màu chính xanh navy #0b1f3a, chữ Lexend, giọng thân thiện xưng mình – bạn…" value={note} onChange={e => setNote(e.target.value)} /></label></div>
    </div>
  );
}

// ---- Bộ nhận diện rút từ nguồn (link, file, chữ dán): tools/brandkit.py
function BrandKit({ pid, onDone }) {
  const [BK, setBK] = useState(null);
  const [ver, setVer] = useState(0);
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);
  const src = useRef(null), t = useRef(0), forced = useRef(false);
  const get = useCallback(async () => {
    const d = await api("/api/brandkit?" + pq(pid)); setBK(d);
    const st = d.status || {}, busy = st.step && !st.done && !st.error;
    clearTimeout(t.current);
    if (busy) t.current = setTimeout(get, 4000); else if (st.done && forced.current) { forced.current = false; onDone && onDone(); }
  }, [pid]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { get(); return () => clearTimeout(t.current); }, [get]);
  if (!BK) return null;
  if (BK.error) return <div className="bk"><div className="err">{BK.error}</div></div>;
  const I = BK.identity, st = BK.status || {}, busy = st.step && !st.done && !st.error, li = a => (a || []).map((x, i) => <li key={i}>{x}</li>);
  const go = async () => {
    if (!src.current || !src.current.has()) return setMsg("Cần ít nhất một link, một file hoặc chữ dán");
    setSending(true);
    const r = await src.current.send(pid, true, setMsg); setSending(false);
    if (r.error) return setMsg(r.error);
    forced.current = true; setMsg(""); setVer(v => v + 1); get();
  };
  const skipped = [...((I && I.sources || {}).skipped || []), ...((I && I.sources || {}).web_errors || [])];
  return (
    <div className="bk">
      <div className="bkh"><b>Bộ nhận diện rút từ nguồn</b><span className="meta">{I ? "rút lúc " + new Date(I.extracted_at * 1000).toLocaleString("vi-VN") : "chưa rút"}</span>{busy && <span className="badge y">⟳ {st.step}</span>}{st.error && <span className="badge r">{st.error}</span>}</div>
      {I && <div className="bkg">
        <div><h4>{I.name || ""}</h4>{I.tagline && <div className="tag">{I.tagline}</div>}<p>{I.summary || ""}</p>
          <h5>Bảng màu</h5><div className="sw">{(I.palette || []).map((c, i) => <button key={i} title={`Bấm để chép ${c.hex}`} onClick={() => navigator.clipboard && navigator.clipboard.writeText(c.hex).then(() => setMsg("Đã chép " + c.hex))}><i style={{ background: c.hex }} /><b>{c.name || ""}</b><code>{c.hex}{c.measured ? "" : " ⚠"}</code><small>{c.use || ""}</small></button>)}</div>
          {(I.palette || []).some(c => !c.measured) && <div className="meta">⚠ = mã màu không khớp số đo từ nguồn, cần bạn kiểm.</div>}
          <h5>Chữ</h5><ul>{(I.fonts || []).map((f, i) => <li key={i}><b>{f.role || ""}</b>: {f.name || "chưa rõ tên phông"}{f.look ? " · " + f.look : ""}</li>)}</ul>
          {I.logo && I.logo.desc && <><h5>Logo</h5><p>{I.logo.desc}{I.logo.file && <> <code>{I.logo.file}</code></>}</p></>}</div>
        <div><h5>Concept hình</h5><p>{I.concept || ""}</p><h5>Giọng điệu</h5><ul>{li(I.tone)}</ul><h5>Kiểu hình</h5><ul>{li(I.imagery)}</ul>
          {(I.dont || []).length > 0 && <><h5>Tránh</h5><ul>{li(I.dont)}</ul></>}{(I.unsure || []).length > 0 && <><h5>Chưa chắc</h5><ul className="un">{li(I.unsure)}</ul></>}
          {skipped.length > 0 && <><h5>Nguồn không đọc được</h5><ul className="un">{li(skipped)}</ul></>}</div></div>}
      <details open={!I}><summary>Nguồn ({BK.urls.length} link · {BK.files.length} file{BK.note ? " · có chữ dán" : ""}): thêm, bỏ, rút lại</summary>
        <div id="bk-src"><BrandSrc key={ver} init={BK} api={src} /></div>
        <div className="row" style={{ marginTop: 10 }}><button className="btn" disabled={busy || sending} onClick={go}>{I ? "Lưu nguồn và rút lại" : "Rút bộ nhận diện"}</button>
          <span className="meta" id="bk-msg">{msg || "Kết quả ghi vào brand/identity.json và skills/concept.md (không ghi đè concept bạn tự viết). Máy lên kế hoạch và máy dựng reel đọc bộ nhận diện này từ lần chạy kế tiếp."}</span></div></details>
    </div>
  );
}

// ---------- PHIÊN ĐĂNG TAY: tải nhiều bài 1 lần → anh tự đăng / hẹn giờ trong Meta Business Suite (app KHÔNG đăng gì)
function Session({ pid, D, onClose, load }) {
  const [SS, setSS] = useState(null);       // {items, left, cfg, done:Set, slots, n, skip, dl}
  const [view, setView] = useState({ v: "load" });   // load | err | list | step(i, ok) | end
  const [res, setRes] = useState(null);
  const [dl, setDl] = useState(0);           // 0 chưa · 1 đang tải · 2 đã tải
  const [fbOpen, setFbOpen] = useState(() => mem("rr-sess-fb") !== "0");
  const [form, setForm] = useState({ n: "", slots: "" });
  const cur = useRef(); cur.current = { SS, view };

  const sessLoad = async prev => {
    const q = new URLSearchParams({ p: pid }); if (prev && prev.slots) q.set("slots", prev.slots); if (prev && prev.n) q.set("n", prev.n); (prev && prev.skip || []).forEach(s => q.append("skip", s));
    const r = await api("/api/post_session?" + q);
    if (r.error) { setView({ v: "err", msg: r.error }); return null; }
    const n = { ...(prev || {}), ...r, done: new Set(), slots: (r.cfg.post_slots || []).join(", "), n: r.cfg.post_n, skip: (prev && prev.skip) || [] };
    setSS(n); setForm({ n: n.n, slots: n.slots }); setView({ v: "list" }); return n;
  };
  useEffect(() => { sessLoad(null); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const step = async i => {
    const S = cur.current.SS, x = S.items[i];
    if (!x) { load(); return setView({ v: "end" }); }
    const ok = await copyText(x.caption || "");
    if (fbOpen && D.composer) window.open(D.composer, "rr-fb-composer");
    api(`/api/post_session_prep?${pq(pid)}&id=${encodeURIComponent(x.id)}`, true);
    setView({ v: "step", i, ok });
  };
  const next = async () => {
    const { SS: S, view: V } = cur.current; if (V.v !== "step") return; const x = S.items[V.i];
    await api(`/api/post_session_mark?${pq(pid)}&id=${encodeURIComponent(x.id)}&at=${x.at}`, true);
    S.done.add(x.id); step(V.i + 1);
  };
  const verify = async () => { setRes({ wait: true }); const r = await api(`/api/post_session_verify?${pq(pid)}`, true); setRes(r); load(); };
  const download = async () => {
    setDl(1);
    const r = await api(`/api/post_session_download?${pq(pid)}`, { items: SS.items.map(x => ({ id: x.id, at: x.at })) });
    setDl(2); if (r.error) return toast(r.error, { err: true }); toast(`Đã tải ${r.posts} bài · ${r.images} ảnh vào Downloads, Finder đã mở thư mục`);
  };
  const applyCfg = async () => {
    const n = +form.n || 9, slots = String(form.slots).replace(/\s/g, "");
    await api(`/api/post_session_cfg?${pq(pid)}&n=${n}&slots=${encodeURIComponent(slots)}`, true); await sessLoad({ ...SS, n, slots });
  };

  // Esc: đang làm từng bài thì về danh sách, không thì đóng · Enter: Xong, sang bài kế
  useEffect(() => {
    const k = e => {
      const { SS: S, view: V } = cur.current; if (!S) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); return V.v === "step" ? setView({ v: "list" }) : onClose(); }
      if (e.key === "Enter" && V.v === "step" && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || "")) { e.preventDefault(); next(); }
    };
    addEventListener("keydown", k, true); return () => removeEventListener("keydown", k, true);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const Res = () => !res ? <div id="ss-res" className="ss-res" /> : <div id="ss-res" className="ss-res">
    {res.wait ? <p className="meta">Đang đọc lịch hẹn trên Trang…</p> : res.error ? <p className="bad">{res.error}</p>
      : (res.ok.length + res.off.length + res.miss.length) ? <>
        {res.ok.map((x, i) => <div key={"k" + i} className="ok">✓ {whenOf(x.fb_at)} · {x.title}</div>)}
        {res.off.map((x, i) => <div key={"o" + i} className="bad">⚠ Lệch giờ: trên Trang {whenOf(x.fb_at)}, dự định {whenOf(x.at)} · {x.title}</div>)}
        {res.miss.map((x, i) => <div key={"m" + i} className="bad">✗ Chưa thấy trên Trang · {x.title} (dự định {whenOf(x.at)})</div>)}</>
      : <p className="meta">Chưa có bài nào được đánh dấu Xong.</p>}</div>;

  let body;
  if (view.v === "load") body = <p className="meta">Đang chọn bài và xếp giờ…</p>;
  else if (view.v === "err") body = <p className="meta">{view.msg}</p>;
  else if (view.v === "list") {
    const I = SS.items, n = I.length;
    body = <>
      <div className="ss-h"><b>📅 Phiên đăng tay</b><span className="meta">{n ? `${n} bài · ${whenOf(I[0].at).split(" · ")[0]} → ${whenOf(I[n - 1].at).split(" · ")[0]} · còn ${SS.left} bài chờ cho phiên sau` : "Không còn bài nào chờ đăng"}</span><button className="btn ghost" style={{ marginLeft: "auto" }} onClick={onClose}>Đóng</button></div>
      <div className="meta">App chỉ <b>tải ảnh + chép caption</b> và xếp sẵn giờ. Bạn tự đăng / hẹn giờ trên Facebook. Giờ đã né các bài đang hẹn sẵn trên Trang.</div>
      <div className="ss-set">Mỗi phiên <input type="number" min="1" max="30" value={form.n} style={{ width: 56 }} onChange={e => setForm(f => ({ ...f, n: e.target.value }))} /> bài · giờ đăng <input value={form.slots} style={{ width: 170 }} title="Giờ Việt Nam, cách nhau dấu phẩy" onChange={e => setForm(f => ({ ...f, slots: e.target.value }))} /> <button className="btn ghost" onClick={applyCfg}>Áp dụng</button></div>
      <div>{I.map((x, k) => <div key={x.id} className={"ss-it " + (SS.done.has(x.id) ? "done" : "")}><span className="k">{k + 1}</span><span className="w">{whenOf(x.at)}</span><img src={abs(x.thumb)} alt="" /><div className="tt"><b>{x.title}</b><small>{x.n} ảnh{x.approved ? "" : " · chưa duyệt (Xong sẽ tự duyệt)"}</small></div>
        <button title="Bỏ bài này, lấy bài khác" onClick={() => sessLoad({ ...SS, skip: [...SS.skip, x.id] })}>×</button></div>)}</div>
      <div className="ss-act"><button className="btn" disabled={!n || dl === 1} onClick={download}>{dl === 1 ? "Đang tải…" : dl === 2 ? "⬇ Tải lại cả phiên" : `⬇ Tải cả phiên (${n} bài)`}</button><button className="btn okb" disabled={!n} onClick={() => step(0)}>▶ Làm từng bài</button>
        <button className="btn ghost" title="Đọc lịch hẹn trên Trang (chỉ đọc) xem bạn đã hẹn đủ chưa" onClick={verify}>🔍 Kiểm trên Trang</button></div><Res />
    </>;
  } else if (view.v === "step") {
    const i = view.i, x = SS.items[i], n = SS.items.length;
    body = <>
      <div className="ss-h"><b>Bài {i + 1}/{n}</b><span className="meta">{x.title}</span><button className="btn ghost" style={{ marginLeft: "auto" }} onClick={() => setView({ v: "list" })}>← Danh sách</button></div>
      <div className="ss-step"><img className="big" src={abs(x.thumb)} alt="" /><div>
        <div className="meta">Hẹn đăng lúc</div><div className="ss-when">{whenOf(x.at)}</div>
        <div className="ss-ck">{view.ok ? <span>Caption đã chép</span> : <i className="meta">Chưa chép được caption: bấm "Chép lại"</i>}<span>Finder đã mở thư mục bài, {x.n} ảnh chọn sẵn</span>{fbOpen && D.composer && <span>Lịch nội dung Facebook đã mở</span>}</div>
        <div className="ss-do">1. Tạo bài trên Facebook, kéo {x.n} ảnh từ Finder vào<br />2. ⌘V dán caption<br />3. Lên lịch → <b>{whenOf(x.at)}</b></div>
        {D.composer && <label className="meta" style={{ display: "block", marginTop: 10 }}><input type="checkbox" checked={fbOpen} onChange={e => { setFbOpen(e.target.checked); mem("rr-sess-fb", e.target.checked ? "1" : "0"); }} /> Tự mở Facebook mỗi bài</label>}
      </div></div>
      <div className="ss-act"><button className="btn okb" onClick={next}>✓ Xong, sang bài {i + 2 <= n ? i + 2 : "cuối"} <kbd>Enter</kbd></button>
        <button className="btn ghost" onClick={async () => toast((await copyText(x.caption || "")) ? "Đã chép caption" : "Không chép được")}>Chép lại caption</button>
        <button className="btn ghost" onClick={() => step(i + 1)}>Bỏ qua bài này</button>{i > 0 && <button className="btn ghost" onClick={() => step(i - 1)}>← Bài trước</button>}</div>
    </>;
  } else body = <>
    <div className="ss-h"><b>🎉 Xong phiên: {SS.done.size}/{SS.items.length} bài</b><button className="btn ghost" style={{ marginLeft: "auto" }} onClick={onClose}>Đóng</button></div>
    <div className="meta">Bấm Kiểm để app đọc lịch hẹn trên Trang (chỉ đọc) và đối chiếu từng bài theo dòng đầu caption.</div>
    <div className="ss-act"><button className="btn okb" onClick={verify}>🔍 Kiểm trên Trang</button><button className="btn ghost" onClick={() => setView({ v: "list" })}>Xem danh sách</button></div><Res />
  </>;
  return <div className="dlg" id="sess" style={{ display: "flex" }} onClick={e => { if (e.target.id === "sess") onClose(); }}><div className="box" style={{ width: "min(820px,100%)", maxHeight: "86vh" }}><div id="sessb">{body}</div></div></div>;
}

// ---------- Xem nhanh 1 bài
function Pins({ p, act }) {
  const pins = p.pins || [], cp = async (t, v) => toast((await copyText(v)) ? "Đã chép " + t : "Không chép được");
  return <div className="fbx pins"><b>📌 Pinterest{pins.length ? ` · ${pins.length} ghim` : ""}</b>
    {p.pin_status === "đang làm" ? <div className="sm">⏳ Máy đang viết chữ và vẽ ghim 2:3…</div> : p.pin_error ? <div className="sm" style={{ color: "var(--v-bad)" }}>{p.pin_error}</div> : null}
    {pins.map((x, k) => <div className="pinr" key={k}><div className="pinim">{x.files.map(f => <img key={f} src={abs(`posts/${p.pid}/${p.id}/pins/${f}?t=${p.pin_at || 0}`)} alt="" loading="lazy" />)}</div>
      <b>{x.title}</b><div className="sm">{x.desc}</div><div className="sm">Bảng: <b>{x.board}</b>{x.files.length > 1 ? ` · carousel ${x.files.length} ảnh` : " · ảnh đơn"}{x.done_at ? <b style={{ color: "var(--ok)" }}> · ✓ Đã ghim</b> : ""}</div>
      <div className="row"><button className="btn ghost" onClick={() => act("pinget", { ...p, k })}>⬇ Tải ghim</button><button className="btn ghost" onClick={() => cp("tiêu đề", x.title)}>Tiêu đề</button><button className="btn ghost" onClick={() => cp("mô tả", x.desc)}>Mô tả</button><button className="btn ghost" onClick={() => cp("link", x.link)}>Link</button><button className="btn ghost" onClick={() => cp("alt", x.alt)}>Alt</button>
        <button className="btn ghost" onClick={() => act("pindone", { ...p, k, on: !x.done_at })}>{x.done_at ? "↩ Bỏ dấu" : "✓ Đã ghim"}</button></div></div>)}
    {p.pin_status !== "đang làm" && p.kind !== "quiz" && <button className="btn ghost" onClick={() => act("pin", p)}>{pins.length ? "↻ Làm lại ghim" : "Làm ghim Pinterest"}</button>}</div>;
}

function Preview({ p, pos, total, pg, setPg, mine, act, onClose, goMine, draft, setDraft, fbRef, kitApi, composer, onKitChange, onKitClosed, pid, list, page, onPick, view, setView, fcCfg }) {
  const [plat, setPlat] = useState("fb");
  const [texts, setTexts] = useState({});   // chữ đăng từng nền tảng (Bộ đăng) để khung điện thoại hiện đúng chữ sẽ đăng
  useEffect(() => setTexts({}), [p.id]);
  const onKit = kit => setTexts(kit && kit.plats ? Object.fromEntries(Object.entries(kit.plats).map(([k, v]) => [k, ((v.fields || [])[0] || {}).text || ""])) : {});
  const phone = mine && view === "phone" && !!p.image;
  const imgs = (p.images && p.images.length ? p.images : [(p.source || {}).image]).filter(Boolean);
  const k = Math.max(0, Math.min(pg, imgs.length - 1));
  const n = imgs.length;
  const posTxt = <span className="sm">{pos + 1}/{total}</span>;
  // 08/12: mỗi giai đoạn chỉ hiện thứ cần cho việc lúc đó (4 thông tin · Mạch lạc). Chờ duyệt = quyết duyệt hay không;
  // phần đăng (nền tảng, caption, File + chép, bình luận đầu) gập lại tới khi bài sang Chờ đăng.
  const stage = postStage(p);
  const vm = mine && p.image && <div className="vmode">{[["phone", "📱 Điện thoại"], ["img", "🖼 Ảnh gốc"]].map(([v, l]) => <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{l}</button>)}<span className="sm" style={{ alignSelf: "center", marginLeft: 6 }}><kbd>V</kbd> đổi · <kbd>Q</kbd> nền tảng</span></div>;
  return (
    <div id="pv" style={{ display: "block" }} onClick={e => { const c = e.target.classList; if (e.target.id === "pv" || c.contains("in") || c.contains("big") || c.contains("l")) onClose(); }}>
      <button className="x" title="Đóng (Esc)" onClick={onClose}>×</button>
      <div className={"in" + (phone ? " phv" : "")}>
        <div className="l">{mine && p.image && !phone && <div className="vmode">{[["phone", "📱 Điện thoại"], ["img", "🖼 Ảnh gốc"]].map(([v, l]) => <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{l}</button>)}<span className="sm" style={{ alignSelf: "center", marginLeft: 6 }}><kbd>V</kbd> đổi · <kbd>Q</kbd> nền tảng</span></div>}
          {phone ? <Phone p={p} list={list} page={page} plat={plat} texts={texts} pg={k} setPg={setPg} onPick={onPick} /> : <>
          <div className="big" id="pv-big">{n > 0 && <img src={abs(imgs[k])} alt="" />}
          {n > 1 && <><button className="nav p" onClick={() => setPg((k - 1 + n) % n)}>‹</button><button className="nav n" onClick={() => setPg((k + 1) % n)}>›</button></>}</div>
          <div className="th" id="pv-th">{n > 1 && imgs.map((u, j) => <img key={j} src={abs(u)} className={j === k ? "on" : ""} alt="" onClick={() => setPg(j)} />)}</div></>}</div>
        <div className="r" id="pv-r">{mine ? <>
          {phone && vm}
          <div className="sm">{p.format === "album" ? "Album" : KIND[p.kind] || p.kind}{n > 1 ? ` · ${n} trang` : ""}{p.posted && <> · <b style={{ color: "var(--ok)" }}>✓ Đã đăng {p.posted_at ? dm(p.posted_at) : ""}</b></>} · {posTxt}</div>
          <h2>{titleOf(p)}</h2>
          {p.image && !isMau(p) && <Checks p={p} extra={fcCfg && fcCfg.on ? [/https?:\/\/|discord|zalo|theo dõi|follow/i.test(p.caption || "") ? { t: "Caption có lời mời", lv: "ok", why: "Có dòng mời người đọc" } : { t: "Caption có lời mời", lv: "bad", why: "Thiếu lời mời ở cuối caption" }] : []} />}
          {p.source && <div className="sm">Clone từ <a href={p.source.url} target="_blank" rel="noopener">{p.source.page}</a>{p.source.reactions ? ` · gốc 👍 ${fmt(p.source.reactions)} ↗ ${fmt(p.source.shares)}` : ""}</div>}
          {p.error && <div className="sm" style={{ color: "var(--v-bad)" }}>{p.error}</div>}
          {(!p.image || isMau(p)) && <div className="cap">{p.caption || (p.status === "đang viết" ? "Máy đang viết và vẽ bài…" : p.status === "đang clone" ? "Máy đang đọc ảnh gốc và viết lại bằng tiếng Anh…" : "(chưa có caption)")}</div>}
          {p.re_review && !p.approved_at && !p.posted && <div className="sm" style={{ border: "1px solid var(--v-warn)", background: "color-mix(in srgb, var(--v-warn) 10%, transparent)", borderRadius: 8, padding: "6px 10px" }}>🔁 <b>Bản mới, cần duyệt lại.</b> Bài đã được sửa sau khi bạn duyệt.</div>}
          {p.image && !p.posted && !isMau(p) && p.status !== "đang sửa" && p.status !== "đang clone" && p.status !== "đang viết" && (p.approved_at
            ? <div className="sm"><b style={{ color: "var(--ok)" }}>✓ Đã duyệt {dm(p.approved_at)}</b> · <a href="#" onClick={e => { e.preventDefault(); act("unok", p); }}>bỏ duyệt</a></div>
            : <button className="btn okb wide" onClick={() => act("ok", p)}>👍 Duyệt · sang Chờ đăng <kbd>A</kbd></button>)}
          {p.image && !isMau(p) && (stage === "rev"
            ? <details className="more"><summary>Phần đăng bài · caption, nền tảng <span className="sm">(mở khi đã duyệt)</span></summary><PubKit key={p.id + (p.posted ? 1 : 0)} pid={pid} id={"p:" + p.id} plat={plat} setPlat={setPlat} canMark={!!(p.approved_at || p.posted)} apiRef={kitApi} onKit={onKit}
            openUrl={x => x === "fb" ? composer : ""} exportFile={() => api(`/api/post_export?${pq(pid)}&id=${encodeURIComponent(p.id)}`, true)} onChange={onKitChange} onClosed={onKitClosed} /></details>
            : <PubKit key={p.id + (p.posted ? 1 : 0)} pid={pid} id={"p:" + p.id} plat={plat} setPlat={setPlat} canMark={!!(p.approved_at || p.posted)} apiRef={kitApi} onKit={onKit}
            openUrl={x => x === "fb" ? composer : ""} exportFile={() => api(`/api/post_export?${pq(pid)}&id=${encodeURIComponent(p.id)}`, true)} onChange={onKitChange} onClosed={onKitClosed} />)}
          {p.image && !isMau(p) && stage !== "rev" && <FirstComment p={p} pid={pid} cfg={fcCfg} onChange={onKitChange} />}
          <div className="row">{p.posted && <button className="btn ghost" onClick={() => act("posted", p)}>↩ Bỏ đã đăng</button>}
            {p.source && p.status !== "đang clone" && <button className="btn ghost" style={{ flex: "0 0 auto" }} onClick={() => act("del", p)}>Xoá</button>}</div>
          {(p.kind === "sheet" || p.spec) && p.image && !p.posted && !isMau(p) && (p.status === "đang sửa" ? <div className="fbx"><b>⏳ Máy đang sửa theo góp ý</b><div className="sm">{p.fixing || ""}</div></div>
            : <div className="fbx"><b>✎ Chưa ưng? Góp ý để máy làm lại</b>
              <textarea ref={fbRef} id="pv-fb" rows={3} placeholder="Ví dụ: trang 2 bỏ 3 câu cuối, thêm 5 câu về gọi món; tiêu đề ngắn lại; caption bớt hashtag…" value={draft} onChange={e => setDraft(e.target.value)} />
              <div className="row"><button className="btn" style={{ flex: "0 0 auto" }} onClick={() => act("fix", p)}>Làm lại theo góp ý</button><span className="sm">khoảng 1 phút · bản cũ giữ lại trong thư mục bài</span></div>
              {(p.feedback || []).length > 0 && <details className="sm"><summary>Đã góp ý {p.feedback.length} lần</summary>{p.feedback.slice().reverse().map((f, i) => <div key={i}>• {f.fb}</div>)}</details>}</div>)}
          {p.can_pin && p.image && !isMau(p) && <Pins p={p} act={act} />}
          <details className="keys"><summary>⌨ Phím tắt</summary><kbd>A</kbd> duyệt · <kbd>F</kbd> góp ý · <kbd>T</kbd> lấy ảnh + chép + mở trang · <kbd>P</kbd> đã đăng nơi này · <kbd>C</kbd> chép ô kế · <kbd>Q</kbd> đổi nền tảng · <kbd>D</kbd> xoá · <kbd>←</kbd><kbd>→</kbd> trang · <kbd>↑</kbd><kbd>↓</kbd> bài · <kbd>Esc</kbd> đóng</details>
        </> : <>
          <div className="sm">{p.page} · {(p.date || "").replace(/ at .*/, "")} · {posTxt}</div>
          <h2>👍 {fmt(p.reactions)} · ↗ {fmt(p.shares)} · 💬 {fmt(p.comments)}{p.outlier ? <span className="sm"> · {p.outlier}x mức thường</span> : null}</h2>
          <div className="sm">{p.n_images} ảnh trong bài gốc{p.n_images > p.images.length ? `, đã tải ${p.images.length} ảnh đầu` : ""}</div>
          <div className="cap">{p.caption || "(không có caption)"}</div>
          {p.clone === "đang clone" ? <button className="btn wide" disabled>⏳ Đang clone…</button> : p.clone === "clone" ? <button className="btn okb wide" onClick={goMine}>✓ Đã clone · xem bài của mình</button>
            : <button className="btn wide" onClick={() => act("clone", p)}>Làm theo mẫu{p.clone === "lỗi" ? " (thử lại)" : ""}</button>}
          <div className="row"><button className="btn ghost" onClick={() => act("open", p)}>Mở bài gốc</button><button className="btn ghost" style={{ flex: "0 0 auto" }} title="Xoá bài này · lần quét sau không đưa lại" onClick={() => act("idel", p)}>🗑 Xoá</button><button className="btn ghost" onClick={() => act("copy", p)}>Chép caption gốc</button></div>
          <div className="keys"><kbd>Enter</kbd> clone · <kbd>O</kbd> mở bài gốc · <kbd>←</kbd><kbd>→</kbd> ảnh · <kbd>↑</kbd><kbd>↓</kbd> bài · <kbd>Esc</kbd> đóng</div>
        </>}</div>
      </div>
    </div>
  );
}

function CardMine({ p, got, onOpen, act, pick }) {
  const st = p.status === "đang viết" ? <span className="bdg s run">Đang viết</span> : p.status === "đang clone" ? <span className="bdg s run">Đang clone</span> : p.status === "đang sửa" ? <span className="bdg s run">Đang sửa</span> : p.status === "lỗi" ? <span className="bdg s err">Clone lỗi</span>
    : p.posted ? <span className="bdg s ok">✓ Đã đăng {p.posted_at ? dm(p.posted_at) : ""}</span> : (p.fb_sched_at || p.manual_at) ? <span className="bdg s ok" title="Đã hẹn giờ trên Facebook">✓ Đã đăng · hẹn {whenOf(p.fb_sched_at || p.manual_at)}</span> : isMau(p) ? <span className="bdg s mau">mẫu</span> : null;
  const img = p.image || (p.source || {}).image || "";
  const stop = (e, a) => { e.stopPropagation(); act(a, p); };
  return (
    <div className={"card " + (p.posted ? "posted" : "") + (pick && pick.on ? " pickable" : "") + (pick && pick.on && pick.has ? " picked" : "")} onClick={pick && pick.on ? pick.toggle : onOpen}><div className="ph">{pick && pick.on && <span className="pickbox">{pick.has ? "✓" : ""}</span>}{img && <img src={abs(img)} alt="" loading="lazy" style={p.image ? undefined : { opacity: .3 }} />}{st}{(p.images || []).length > 1 && <span className="bdg n">{p.images.length} trang</span>}
      {p.status === "lỗi" && <button className="trash" title="Bỏ bài lỗi này" aria-label="Bỏ bài lỗi" onClick={e => stop(e, "delerr")}><Icon k="trash" /></button>}
      {p.image && <div className="quick"><button onClick={e => stop(e, "get")}>Tải + chép</button><button className="g" title={p.posted ? "Bỏ đánh dấu đã đăng" : "Đánh dấu đã đăng"} onClick={e => stop(e, "posted")}>{p.posted ? "↩" : "✓"}</button></div>}</div>
      <div className="cb"><div className="t">{titleOf(p)}</div><div className="s">{p.kind === "educate" || p.kind === "founder" ? `${KIND[p.kind]} · ${nImg(p) > 1 ? nImg(p) + " ảnh" : "1 ảnh"}` : p.format === "album" ? "Album" : KIND[p.kind] || p.kind}{p.source && <> · từ {p.source.page}</>}{p.source && p.source.shares ? <> · gốc ↗ <b>{fmt(p.source.shares)}</b></> : null}</div></div></div>
  );
}
function CardInspo({ p, onOpen, act }) {
  const st = p.clone === "đang clone" ? <span className="bdg s run">Đang clone</span> : p.clone === "clone" ? <span className="bdg s ok">✓ Đã clone</span> : p.clone === "lỗi" ? <span className="bdg s err">Clone lỗi</span> : null;
  const stop = (e, a) => { e.stopPropagation(); act(a, p); };
  return (
    <div className="card" onClick={onOpen}><div className="ph"><img src={abs(p.images[0])} alt="" loading="lazy" />{st}{p.outlier >= 1.5 && <span className="bdg o" title="So với mức thường thấy của Trang">{String(p.outlier).replace(".", ",")}x</span>}{p.n_images > 1 && <span className="bdg n">{p.n_images} ảnh</span>}
      {p.clone === "lỗi" && <button className="trash" title="Bỏ bài lỗi này" aria-label="Bỏ bài lỗi" onClick={e => stop(e, "delerr")}><Icon k="trash" /></button>}
      <div className="quick">{cloned(p) ? <span style={{ flex: 1 }} /> : <button onClick={e => stop(e, "clone")}>Làm theo</button>}<button className="g" title="Xoá bài này · lần quét sau không đưa lại" aria-label="Xoá bài" onClick={e => stop(e, "idel")}><Icon k="trash" /></button></div></div>
      <div className="cb"><div className="t">{p.caption || "(không có caption)"}</div><div className="s"><b>{fmt(p.reactions)}</b> thích · <b>{fmt(p.shares)}</b> chia sẻ · {p.page}</div></div></div>
  );
}

export default function Posts() {
  const { pid, refresh } = useApp();
  const [qs] = useSearchParams();
  const BRAND = qs.get("v") === "brand";
  useTitle(BRAND ? "Bộ nhận diện" : "Bài đăng");
  useKeys("Khung bài đăng (bấm vào 1 bài)", [["J / ↓", "Bài kế tiếp"], ["K / ↑", "Bài trước"], ["← / →", "Ảnh trước / sau trong bài"], ["C", "Chép caption"], ["F", "Gõ góp ý"], ["V", "Đổi khung: điện thoại ↔ ảnh gốc (bài của mình)"],
    ["A", "Duyệt / bỏ duyệt (bài của mình)"], ["T", "Lấy ảnh + chép chữ + mở trang đăng (bài của mình)"], ["P", "Đã đăng nền tảng này, tự sang nền tảng kế"], ["Q", "Đổi nền tảng: Facebook → Instagram → TikTok"], ["D", "Xoá bài clone (hỏi lại)"], ["Enter", "Làm theo mẫu (bài đối thủ)"], ["O", "Mở bài gốc (bài đối thủ)"], ["Esc", "Đóng"]]);

  // lựa chọn lọc / sắp xếp (nhớ theo dự án, giữ khoá cũ rr-postui-<pid>)
  const UIKEY = "rr-postui-" + pid;
  const readUI = () => { let u = { ...UI0 }; try { Object.assign(u, JSON.parse(mem(UIKEY) || "{}")); } catch {} if (qs.get("m")) u.mode = qs.get("m"); if (!["rev", "pub", "posted", "all"].includes(u.st)) u.st = "rev"; return u; };   // "Chưa đăng" cũ → Chờ duyệt
  const [UI, setUI] = useState(readUI);
  const upd = patch => setUI(u => { const n = { ...u, ...patch }; mem(UIKEY, JSON.stringify(n)); return n; });
  const [D, setD] = useState(null);
  const [got, setGot] = useState(() => new Set());      // bài đã bấm "Tải về" trong phiên này
  const [pv, setPv] = useState(null);                   // {id, i, pg}
  const [view, setViewS] = useState(() => mem("rr-post-view") || "phone");   // khung trái: điện thoại (mặc định) / ảnh gốc
  const setView = v => { setViewS(v); mem("rr-post-view", v); };
  const [drafts, setDrafts] = useState({});             // góp ý đang gõ dở, theo mã bài
  const [sess, setSess] = useState(false);
  const skipFb = mem("rr-post-nofb") === "1";            // anh tự mở Meta Business Suite thì tắt việc mở tab
  const timer = useRef(0), fbRef = useRef(null), kitApi = useRef(null), opened = useRef(false);

  useEffect(() => { setUI(readUI()); setD(null); setPv(null); opened.current = false; }, [pid]);   // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    const d = await api("/api/posts?" + pq(pid));
    if (!d || d.error || !d.posts) return;
    d.posts.forEach(p => { p.can_pin = d.can_pin; p.pid = pid; if (typeof p.source !== "object") p.source = null; });
    setD(d);
    const busy = d.competitors.some(c => c.scan && ["queued", "running"].includes(c.scan.state)) || d.posts.some(p => p.status === "đang clone" || p.status === "đang viết" || p.pin_status === "đang làm" || p.status === "đang sửa");
    clearTimeout(timer.current); if (busy) timer.current = setTimeout(load, 4000);
  }, [pid]);
  useEffect(() => { load(); return () => clearTimeout(timer.current); }, [load]);
  useEffect(() => { const f = () => load(); addEventListener("rr-changed", f); return () => removeEventListener("rr-changed", f); }, [load]);

  const mine = UI.mode === "mine";
  // Duyệt hàng loạt (07/12/2026): chọn nhiều bài có ảnh, chưa duyệt, chưa đăng → duyệt một lần, có hoàn tác
  const [picking, setPicking] = useState(false), [pick, setPick] = useState(() => new Set()), [bulkBusy, setBulkBusy] = useState(false);
  const canApprove = p => !!p.image && !p.approved_at && !p.posted && !isMau(p) && !/^đang/.test(p.status || "");
  const canPick = p => !!p.image && !isMau(p) && !/^đang/.test(p.status || "");   // 08/12: chọn được cả bài đã hẹn/đã đăng (để bật bình luận đầu); Duyệt chỉ lấy bài chưa duyệt
  const bulkFc = async () => {   // bật bình luận đầu cho cả lô (chưa gọi Composio; bài lên Trang là máy tự bình luận)
    const ids = [...pick]; if (!ids.length) return;
    const r = await api(`/api/post_fc?${pq(pid)}&op=queue&${ids.map(i => "id=" + encodeURIComponent(i)).join("&")}`, true);
    if (r.error) toast(r.error, { err: true }); else toast(`Đã bật bình luận đầu cho ${r.queued} bài · lên Trang là máy tự bình luận`);
    load();
  };
  const bulkApprove = async (ids = [...pick].filter(i => { const x = D.posts.find(p => p.id === i); return x && canApprove(x); }), on = true) => {
    setBulkBusy(true); let ok = 0; const fail = [];
    for (const id of ids) {
      const r = await api(`/api/post_status?${pq(pid)}&id=${encodeURIComponent(id)}&approved=${on ? 1 : 0}`, true);
      if (r.error) fail.push(id); else { ok++; patch("posts", id, { approved_at: on ? Math.floor(Date.now() / 1000) : 0, re_review: false }); }
    }
    setBulkBusy(false); setPick(new Set()); refresh();
    toast(`${on ? "Đã duyệt" : "Đã bỏ duyệt"} ${ok} bài${fail.length ? ` · ${fail.length} bài lỗi` : ""}`, { err: !!fail.length, action: on && ok ? ["Hoàn tác", () => bulkApprove(ids.filter(x => !fail.includes(x)), false)] : undefined, ms: 10000 });
  };
  useEffect(() => { setPicking(false); setPick(new Set()); }, [pid, UI.mode]);
  const LIST = useMemo(() => !D || BRAND ? [] : mine ? mineList(D, UI) : inspoList(D, UI), [D, UI, mine, BRAND]);

  // ?open=<mã bài>: mở sẵn bài đó lần tải đầu
  useEffect(() => { if (!D || opened.current) return; opened.current = true; const o = qs.get("open"); if (o) { const i = LIST.findIndex(p => p.id === o); if (i >= 0) setPv({ id: o, i, pg: 0 }); } }, [D, LIST, qs]);
  // Bài đang xem rời khỏi danh sách (vừa duyệt / đổi chặng / xoá): sang bài ở cùng vị trí như bản cũ, hết bài thì đóng
  useEffect(() => {
    if (!pv) return;
    const j = LIST.findIndex(p => p.id === pv.id);
    if (j >= 0) { if (j !== pv.i) setPv(v => ({ ...v, i: j })); return; }
    if (!LIST.length) return setPv(null);
    const i = Math.min(pv.i, LIST.length - 1); setPv({ id: LIST[i].id, i, pg: 0 });
  }, [LIST, pv]);
  const cur = pv ? LIST.find(p => p.id === pv.id) : null;

  // sửa 1 bài ngay trên giao diện (lỗi thì hoàn lại)
  const patch = (key, id, f) => setD(d => ({ ...d, [key]: d[key].map(x => x.id === id ? { ...x, ...f } : x) }));
  const act = async (a, p) => {
    if (!p) return;
    if (a === "get") {
      // 1 lần bấm: chép caption + mở khung soạn bài của Trang (dùng lại 1 tab) + Finder mở sẵn thư mục, ảnh đã chọn sẵn → kéo thả vào khung soạn, ⌘V caption
      const ok = await copyText(p.caption || "");
      const tab = D.composer && !skipFb ? window.open(D.composer, "rr-fb-composer") : null;
      const r = await api(`/api/post_export?${pq(pid)}&id=${encodeURIComponent(p.id)}`, true);
      if (r.error) return toast(r.error, { err: true });
      setGot(g => new Set(g).add(p.id)); toast(`${ok ? "Caption đã chép" : "Chưa chép được caption"} · ${r.n} ảnh đã chọn sẵn trong Finder${tab ? ", kéo vào bài rồi ⌘V" : ""}`);
    } else if (a === "copy") toast((await copyText(p.caption || "")) ? "Đã chép caption" : "Không chép được caption");
    else if (a === "answer") toast((await copyText(p.answer || "")) ? "Đã chép bình luận đầu" : "Không chép được");
    else if (a === "ok" || a === "unok") {
      const on = a === "ok", old = { approved_at: p.approved_at || 0, re_review: p.re_review };
      patch("posts", p.id, on ? { approved_at: Math.floor(Date.now() / 1000), re_review: false } : { approved_at: 0 });
      const r = await api(`/api/post_status?${pq(pid)}&id=${encodeURIComponent(p.id)}&approved=${on ? 1 : 0}`, true);
      if (r.error) { patch("posts", p.id, old); toast(r.error, { err: true }); }
      else { toast(on ? "Đã duyệt · bài sang Chờ đăng" : "Đã bỏ duyệt · bài về Chờ duyệt", { action: ["Hoàn tác", () => act(on ? "unok" : "ok", { ...p, approved_at: on ? 1 : 0 })], ms: 10000 }); refresh(); }
    } else if (a === "posted") {
      const on = !p.posted;   // đổi ngay, lỗi thì hoàn lại
      patch("posts", p.id, { posted: on, posted_at: on ? Math.floor(Date.now() / 1000) : 0 });
      const r = await api(`/api/post_status?${pq(pid)}&id=${encodeURIComponent(p.id)}&posted=${on ? 1 : 0}`, true);
      if (r.error) { patch("posts", p.id, { posted: !on, posted_at: p.posted_at }); toast(r.error, { err: true }); } else { toast(on ? "Đã đánh dấu đã đăng" : "Đã bỏ đánh dấu"); refresh(); }
    } else if (a === "pin") {
      const r = await api(`/api/post_pin?${pq(pid)}&id=${encodeURIComponent(p.id)}`, true);
      if (r.error) toast(r.error, { err: true }); else toast("Đã xếp việc làm ghim, khoảng 1–2 phút"); load();
    } else if (a === "pinget") {
      const r = await api(`/api/post_pin_export?${pq(pid)}&id=${encodeURIComponent(p.id)}&k=${p.k}`, true);
      if (r.error) toast(r.error, { err: true }); else toast(`${r.n} ảnh ghim đã chọn sẵn trong Finder, kèm pin.txt`);
    } else if (a === "pindone") {
      const r = await api(`/api/post_pin_done?${pq(pid)}&id=${encodeURIComponent(p.id)}&k=${p.k}&on=${p.on ? 1 : 0}`, true);
      if (r.error) toast(r.error, { err: true }); load();
    } else if (a === "clone") {
      patch("inspo", p.id, { clone: "đang clone" });
      const r = await api(`/api/post_clone?${pq(pid)}&id=${encodeURIComponent(p.id)}`, true);
      if (r.error) toast(r.error, { err: true }); else toast("Đã xếp việc clone · xem ở “Bài của mình”");
      load(); refresh();
    } else if (a === "idel") {   // xoá bài đối thủ + chặn quét lại (bài mình đã clone từ nó vẫn giữ)
      const r = await api(`/api/post_inspo_del?${pq(pid)}&id=${encodeURIComponent(p.id)}`, true);
      if (r && r.error) return toast(r.error, { err: true });
      setD(d => ({ ...d, inspo: d.inspo.filter(x => x.id !== p.id) }));
      toast("Đã xoá · lần quét sau không đưa lại");
    } else if (a === "fix") {
      const t = (drafts[p.id] || "").trim(); if (!t) return fbRef.current && fbRef.current.focus();
      const r = await api(`/api/post_fix?${pq(pid)}&id=${encodeURIComponent(p.id)}&fb=${encodeURIComponent(t)}`, true);
      if (r.error) return toast(r.error, { err: true });
      setDrafts(d => { const n = { ...d }; delete n[p.id]; return n; }); patch("posts", p.id, { status: "đang sửa", fixing: t });
      toast("Đã xếp việc sửa · ảnh mới hiện sau khoảng 1 phút"); load();
    } else if (a === "delerr") {   // bỏ bản clone lỗi: không có gì để mất nên không hỏi lại
      const id = p.status === "lỗi" ? p.id : "cl-" + String(p.id).slice(-14);
      const r = await api(`/api/post_del?${pq(pid)}&id=${encodeURIComponent(id)}`, true);
      if (r && r.error) return toast(r.error, { err: true });
      setPv(null); toast("Đã bỏ bài clone lỗi"); load(); refresh();
    } else if (a === "del") {
      if (!await ask({ title: "Xoá bài này?", yes: "Xoá", danger: true })) return;
      await api(`/api/post_del?${pq(pid)}&id=${encodeURIComponent(p.id)}`, true); setPv(null); toast("Đã xoá"); load(); refresh();
    } else if (a === "open") window.open(p.url, "_blank", "noopener");
  };
  const goMine = () => { setPv(null); upd({ mode: "mine", st: "rev", kind: "" }); };

  // Phím trong khung xem nhanh
  const ref = useRef(); ref.current = { pv, cur, LIST, mine, act };
  useEffect(() => {
    const k = e => {
      const { pv, cur: p, LIST, mine, act } = ref.current;
      if (!pv || !p || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const key = e.key.toLowerCase(), n = ((p.images || []).length) || 1;
      const go = d => { const j = pv.i + d; if (j >= 0 && j < LIST.length) setPv({ id: LIST[j].id, i: j, pg: 0 }); };
      if (key === "escape") setPv(null);
      else if (key === "arrowright") setPv(v => ({ ...v, pg: (v.pg + 1) % n }));
      else if (key === "arrowleft") setPv(v => ({ ...v, pg: (v.pg - 1 + n) % n }));
      else if (key === "arrowdown" || key === "j") go(1);
      else if (key === "arrowup" || key === "k") go(-1);
      else if (mine && kitApi.current && (key === "c" || key === "q" || key === "t")) kitApi.current[{ c: "copy", q: "next", t: "get" }[key]]();
      else if (mine && kitApi.current && key === "p" && !p.posted) p.approved_at ? kitApi.current.mark() : toast("Duyệt bài trước (A)");
      else if (key === "c") act("copy", p);
      else if (key === "f" && fbRef.current) fbRef.current.focus();
      else if (mine && key === "v") setView(mem("rr-post-view") === "img" ? "phone" : "img");
      else if (mine && key === "t" && p.image) act("get", p);
      else if (mine && key === "a" && p.image && !p.posted && !isMau(p)) act(p.approved_at ? "unok" : "ok", p);
      else if (mine && key === "d" && p.source && p.status !== "đang clone") act("del", p);
      else if (mine && key === "p" && p.image) act("posted", p);
      else if (!mine && key === "enter" && !cloned(p)) act("clone", p);
      else if (!mine && key === "o") act("open", p);
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  const nInspo = D ? D.inspo.length : 0, FL = mine ? ["kind", "fmt"] : ["page"];
  const chips = BRAND || !D ? [] : mine ? [UI.kind && { label: (KINDS.find(x => x[0] === UI.kind) || [])[1], clear: () => upd({ kind: "" }) }, UI.fmt && { label: UI.fmt === "one" ? "1 ảnh" : "Nhiều ảnh", clear: () => upd({ fmt: "" }) }].filter(Boolean)
    : [UI.page && { label: ((D.competitors.find(c => c.url === UI.page)) || {}).title || "1 Trang", clear: () => upd({ page: "" }) }].filter(Boolean);
  const chon = [...pick].filter(i => { const x = D && D.posts.find(p => p.id === i); return x && canApprove(x); }).length, loc = LIST.filter(canPick).length;
  const header = (
    <Bar chips={chips} strip={!picking ? null : <>
      <span>Đã chọn {pick.size}</span>
      <Btn onClick={() => setPick(pick.size ? new Set() : new Set(LIST.filter(canPick).map(p => p.id)))}>{pick.size ? "Bỏ chọn" : `Chọn cả ${loc} bài`}</Btn>
      <Btn main disabled={!chon || bulkBusy} onClick={() => bulkApprove()}>{bulkBusy ? "Đang duyệt…" : `Duyệt ${chon} bài`}</Btn>
      {D.fc_cfg && D.fc_cfg.on && <Btn disabled={!pick.size} title="Bài lên Trang là máy tự bình luận lời mời" onClick={bulkFc}>Bật bình luận đầu</Btn>}</>}>
      {BRAND ? <h1 className="gb-h">Bộ nhận diện</h1> : <Seg label="Bài đăng" value={mine ? UI.st : "inspo"} onChange={k => { setPv(null); upd(k === "inspo" ? { mode: "inspo" } : { mode: "mine", st: k }); }}
        items={[...[["rev", "Chờ duyệt"], ["pub", "Chờ đăng"], ["posted", "Đã đăng"], ["all", "Tất cả"]].map(([v, l]) => [v, l, D ? v === "all" ? D.posts.length : D.posts.filter(p => postStage(p) === v).length : null, v === "rev"]), ["inspo", "Bài đối thủ", D ? nInspo : null]]} />}
      {!BRAND && D && <>
        {mine ? <Find value={UI.q} onChange={q => upd({ q })} placeholder="Tìm bài" /> : <Find value={UI.iq} onChange={iq => upd({ iq })} placeholder="Tìm bài" />}
        <Loc on={chips.length > 0} onReset={() => upd(Object.fromEntries(FL.map(k => [k, ""])))}>
          {mine ? <><Sel label="Loại" value={UI.kind} onChange={kind => upd({ kind })} options={KINDS} />
            <Sel label="Số ảnh" value={UI.fmt} onChange={fmt => upd({ fmt })} options={[["", "Tất cả"], ["one", "1 ảnh"], ["many", "Nhiều ảnh"]]} />
            <Sel label="Sắp xếp" value={UI.sort} onChange={sort => upd({ sort })} options={[["new", "Mới nhất"], ["old", "Cũ nhất"], ["share", "Bài gốc nhiều chia sẻ"]]} /></>
          : <><Sel label="Trang" value={UI.page} onChange={page => upd({ page })} options={[["", `Tất cả (${D.competitors.length})`], ...D.competitors.map(c => [c.url, `${c.title || c.name} · ${c.count || 0} bài`])]} />
            <Sel label="Tình trạng" value={UI.cl} onChange={cl => upd({ cl })} options={[["todo", "Chưa làm theo"], ["done", "Đã làm theo"], ["all", "Tất cả"]]} />
            <Sel label="Sắp xếp" value={UI.isort} onChange={isort => upd({ isort })} options={[["out", "Vượt trội nhất"], ["share", "Nhiều chia sẻ"], ["like", "Nhiều thích"], ["new", "Mới nhất"]]} /></>}
        </Loc>
        {mine ? <Btn aria-pressed={picking} onClick={() => { setPicking(x => !x); setPick(new Set()); }}>{picking ? "Thôi chọn" : "Chọn nhiều"}</Btn>
          : <Btn k="comp" onClick={openComp}>Đối thủ <i>{D.competitors.length || ""}</i></Btn>}
        {mine && <Btn main={UI.st === "pub"} title="Tải nhiều bài một lần rồi đăng từng bài trong Meta Business Suite" onClick={() => setSess(true)}>Phiên đăng tay</Btn>}</>}
    </Bar>
  );

  let main = null;
  if (D && BRAND) main = <main>
    <div id="note"><BrandKit pid={pid} onDone={load} /></div>
    <div className="grid brand" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))" }}>
      {D.brand.length ? D.brand.map(b => <div key={b.name} className="card" style={{ cursor: "default" }}><div className="ph"><img src={abs(b.url)} alt="" /></div><div className="cb"><div className="t">{b.name}</div><div className="s" style={{ marginTop: 8 }}><a className="btn" href={abs(b.url)} download={b.name}>Tải ảnh</a></div></div></div>)
        : <div className="empty">Dự án này chưa có bộ nhận diện (thư mục <code>projects/{pid}/brand/</code>).</div>}
    </div></main>;
  else if (D) {
    const busy = D.competitors.some(c => c.scan && ["queued", "running"].includes(c.scan.state));
    main = <main>
      <div id="note">{mine && D.concept && <details className="note"><summary>Concept bài đăng của dự án này</summary><pre>{D.concept}</pre></details>}</div>
      <div className="grid">{LIST.length ? LIST.map((p, i) => mine
        ? <CardMine key={p.id} p={p} got={got} onOpen={() => setPv({ id: p.id, i, pg: 0 })} act={act}
            pick={{ on: picking && canPick(p), has: pick.has(p.id), toggle: () => setPick(s => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; }) }} />
        : <CardInspo key={p.id} p={p} onOpen={() => setPv({ id: p.id, i, pg: 0 })} act={act} />)
        : <div className="empty" style={{ gridColumn: "1/-1" }}>{mine ? (D.posts.length ? "Không có bài nào khớp bộ lọc." : D.has_template ? "Chưa có bài đăng nào. Sang “Bài đối thủ” rồi bấm Làm theo." : "Dự án này chưa có concept bài đăng Facebook.")
          : busy ? "Đang quét đối thủ…" : D.inspo.length ? "Không có bài nào khớp bộ lọc." : D.competitors.length ? "Chưa quét được bài ảnh nào. Bấm “Đối thủ” để xem tình trạng quét." : "Chưa có bài đối thủ. Bấm “Đối thủ”, dán link Trang Facebook và chọn lấy cả bài ảnh."}</div>}</div>
    </main>;
  } else main = <main />;

  return (
    <div className="pg-posts">
      {header}{main}
      {cur && !BRAND && <Preview p={cur} pos={pv.i} total={LIST.length} pg={pv.pg} setPg={pg => setPv(v => ({ ...v, pg }))} mine={mine} act={act} kitApi={kitApi} pid={pid} composer={(D && D.composer) || ""} fcCfg={D && D.fc_cfg} onKitChange={() => { load(); refresh(); }} onKitClosed={() => { load(); refresh(); }} onClose={() => setPv(null)} goMine={goMine}
        list={LIST} page={(D && D.page) || { name: "", avatar: "", handle: "" }} view={view} setView={setView} onPick={id => { const i = LIST.findIndex(x => x.id === id); if (i >= 0) setPv({ id, i, pg: 0 }); }}
        draft={drafts[cur.id] || ""} setDraft={t => setDrafts(d => ({ ...d, [cur.id]: t }))} fbRef={fbRef} />}
      {sess && D && <Session pid={pid} D={D} load={load} onClose={() => { setSess(false); load(); }} />}
    </div>
  );
}

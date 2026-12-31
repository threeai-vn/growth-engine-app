// Hộp "⏰ Hẹn giờ đăng hàng loạt" (tools/schedule.py) + mục phụ "📦 Tự đăng tay: gói file cho Meta Business Suite".
// Mọi video Chờ đăng: chọn nơi đăng → tần suất / giờ → ngày bắt đầu → lịch (kéo đổi thứ tự, bỏ qua) → Hẹn giờ.
import { useEffect, useRef, useState } from "react";
import { api, esc } from "../../lib/api.js";
import { pageUrl } from "../../lib/terms.js";
import { toast } from "../../lib/toast.js";
import { useNavigate } from "react-router-dom";
import { askV } from "./Ask.jsx";
import { useV } from "./ctx.js";
import { dmOf, fmtAt, hm, postJSON } from "./util.js";

const TIP = { "19:00": "⭐ giờ bài viral nhất", "07:00": "sáng Đông Nam Á", "12:00": "trưa châu Á" };
const nyOf = s => { const [h, m] = s.split(":").map(Number), d = new Date(); d.setUTCHours(h - 7, m, 0, 0);
  return d.toLocaleTimeString("vi-VN", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" }); };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const SCH = { tgt: null, order: null, off: new Set(), start: "" };   // nhớ trong phiên (như bản cũ): mở lại hộp vẫn giữ thứ tự / video bỏ qua

export default function SchedDialog({ onClose }) {
  const { pid, bulkKeys, setStat, refreshState, refresh } = useV();
  const nav = useNavigate();
  const [cfg, setCfg] = useState(null), [freqs, setFreqs] = useState({}), [dry, setDry] = useState(false), [today, setToday] = useState("");
  const [tgt, setTgt] = useState(SCH.tgt);
  const [order, setOrder] = useState(SCH.order), [off, setOff] = useState(SCH.off), [start, setStart] = useState(SCH.start);
  const [plan, setPlan] = useState({ plan: [], busy: [] });
  const [going, setGoing] = useState(false);
  const drag = useRef(null);
  const [rc, setRc] = useState(null);   // 03/12: bìa reel (tools/reel_cover.py): reel chưa chốt bìa thì khung đầu đang là bìa
  useEffect(() => { api(`/api/reelcover?${P_}`).then(r => setRc(r && r.on ? r.list : null)); }, []);
  const P_ = "p=" + encodeURIComponent(pid);
  useEffect(() => { Object.assign(SCH, { tgt, order, off, start }); }, [tgt, order, off, start]);

  // đọc cấu hình + Trang Facebook / kênh YouTube đã kết nối
  useEffect(() => { (async () => {
    const [c, tg] = await Promise.all([api(`/api/sched_cfg?${P_}`), SCH.tgt || api(`/api/sched_targets?${P_}`).then(r => r.error ? { fb: [], yt: [], errors: ["Không gọi được máy chủ"] } : r)]);
    setCfg(c.cfg || { slots: ["19:00"], plats: ["fb", "yt"] }); setFreqs(c.freqs || {}); setDry(!!c.dry); setToday(c.today || ""); setTgt(tg);
  })(); }, [pid]);
  const save = async d => { const r = await postJSON(`/api/sched_cfg?${P_}`, d); if (r.cfg) setCfg(r.cfg); };

  // thứ tự video: giữ thứ tự anh đã kéo, video mới vào cuối
  const ord = (order || []).filter(k => bulkKeys.includes(k)).concat(bulkKeys.filter(k => !(order || []).includes(k)));
  const keys = ord.filter(k => !off.has(k));
  const planSig = JSON.stringify([keys, start, cfg && cfg.slots, cfg && cfg.every, cfg && cfg.weekdays]);
  useEffect(() => { if (!cfg) return; let dead = false;
    postJSON(`/api/sched_plan?${P_}`, { keys, start, slots: cfg.slots, every: cfg.every || 1, weekdays: cfg.weekdays || [] }).then(r => { if (!dead) setPlan({ plan: r.plan || [], busy: r.busy || [] }); });
    return () => { dead = true; };
  }, [planSig]);

  if (!cfg) return <Shell onClose={onClose}><p className="meta" style={{ padding: 20 }}>Đang đọc Trang Facebook và kênh YouTube đã kết nối…</p></Shell>;
  const c = cfg, tg = tgt || { fb: [], yt: [] }, pl = c.plats || [], P = plan.plan, n = P.length, F = freqs;
  const fbOk = !pl.includes("fb") || c.fb_page_id, ytOk = !pl.includes("yt") || c.yt_account;
  const ytErr = (tg.errors || []).find(e => /^YouTube/.test(e)), fbErr = (tg.errors || []).find(e => /^Facebook/.test(e));
  const long = P.filter(x => x.dur > 90).length;
  // lịch: nhóm theo ngày (kèm bài đã hẹn sẵn trên Trang để không xếp trùng giờ)
  const days = [], lastAt = n ? P[n - 1].at : 0;
  [...P.map((x, i) => ({ ...x, i })), ...(pl.includes("fb") ? (plan.busy || []).filter(b => b.at <= lastAt + 86400).map(b => ({ ...b, ghost: true })) : [])].sort((a, b) => a.at - b.at)
    .forEach(x => { const d = new Date(x.at * 1000), k = d.toDateString(); let g = days.find(y => y.k === k); if (!g) days.push(g = { k, d, it: [] }); g.it.push(x); });
  days.sort((a, b) => a.d - b.d);
  const titleOf = k => { const x = P.find(y => y.key === k); return (x && x.title) || k; };
  const togglePlat = async (p, on) => { const s = new Set(pl); on ? s.add(p) : s.delete(p); await save({ plats: ["fb", "yt"].filter(x => s.has(x)) }); };
  const tile = (p, name, on, sel, err) => <div className={["sc-pf", on ? "on" : "", on && err ? "warn" : ""].join(" ")} data-pf={p}>
    <label className="sc-pfh"><input type="checkbox" checked={on} onChange={e => togglePlat(p, e.target.checked)} /><span className={"ic " + p}>{p === "fb" ? "f" : "▶"}</span><b>{name}</b>
      {on ? (err ? <span className="dot warn" title={err}>!</span> : (p === "fb" ? fbOk : ytOk) ? <span className="dot ok">✓</span> : null) : null}</label>
    {on ? sel : <div className="meta">Không đăng</div>}
    {on && err && <details className="sc-err"><summary>{/hạn mức/.test(err) ? "Hết hạn mức API hôm nay · thử lại sau 14:00" : "Có lỗi kết nối"}</summary><div>{err}</div></details>}</div>;
  const wd = c.weekdays || [], ev = c.every || 1, mode = wd.length ? "wd" : ev > 1 ? "ev" : "d";
  // 03/12 (anh): xáo ngẫu nhiên thứ tự, giữ tần suất / khung giờ; 2 clip cắt từ cùng 1 video (lyric_<dự án>_<mv>-2…) không đứng liền nhau
  const shuffle = () => {
    const src = k => k.replace(/-\d+$/, ""), left = {};
    ord.forEach(k => (left[src(k)] = left[src(k)] || []).push(k));
    Object.values(left).forEach(a => a.sort(() => Math.random() - 0.5));
    const out = []; let prev = null;
    while (out.length < ord.length) {
      const gs = Object.keys(left).filter(g => left[g].length);
      const ok = gs.filter(g => g !== prev), pool = ok.length ? ok : gs;
      const rem = ord.length - out.length;
      // nhóm nào còn nhiều hơn tổng các nhóm khác thì bắt buộc xếp trước (không thì cuối danh sách dồn 2 bài cùng nguồn), còn lại bốc ngẫu nhiên theo số bài còn
      const must = pool.find(g => left[g].length > rem - left[g].length);
      let g = must;
      if (!g) { let r = Math.random() * pool.reduce((x, q) => x + left[q].length, 0); g = pool.find(q => (r -= left[q].length) < 0) || pool[0]; }
      out.push(left[g].pop()); prev = g;
    }
    setOrder(out);
  };
  const drop = to => { const d = drag.current; if (!d || d === to) return; const o = ord.filter(k => k !== d); o.splice(o.indexOf(to) + (ord.indexOf(d) < ord.indexOf(to) ? 1 : 0), 0, d); setOrder(o); };

  const go = async () => {
    const names = [pl.includes("fb") ? `Facebook · ${c.fb_page_name || c.fb_page_id}` : "", pl.includes("yt") ? `YouTube · ${c.yt_channel || c.yt_account}` : ""].filter(Boolean);
    const ok = await askV({ title: `Hẹn giờ đăng ${n} video?`, yes: "Hẹn giờ",
      html: `<p><b>${esc(names.join(" và "))}</b> · ${esc((F[c.freq] || {}).label || "tuỳ chỉnh")}</p><ul>${P.slice(0, 6).map(x => `<li>${esc(fmtAt(x.at))} · ${esc(x.title.slice(0, 60))}</li>`).join("")}${n > 6 ? `<li>… và ${n - 6} video nữa, tới ${esc(fmtAt(P[n - 1].at))}</li>` : ""}</ul>`,
      note: "Video được tải lên ngay và tự đăng đúng giờ. Đổi giờ / huỷ sau khi hẹn: Meta Business Suite hoặc YouTube Studio." });
    if (!ok) return;
    setGoing(true);
    const r = await postJSON(`/api/sched_go?${P_}`, { items: P.map(x => ({ key: x.key, at: x.at })), plats: pl });
    if (r.error) { setGoing(false); return toast(r.error, { err: true }); }
    await refreshState(P.map(x => x.key)); setOrder(null); setOff(new Set()); refresh();
    onClose(); setStat("sched");
    toast(`Đã xếp ${r.n} video vào hàng hẹn giờ · đang tải lên nền`, { action: ["Xem việc", () => { const u = pageUrl("workers", pid); u.startsWith("/app/") ? nav(u.slice(4)) : (location.href = u); }] });
  };

  return (
    <Shell onClose={onClose}>
      {dry && <div className="restale">🧪 Chế độ thử (RR_SCHED_DRY=1): không đăng thật.</div>}
      <div className="sch2">
        <aside className="sc-set">
          <section><h4><span>1</span>Đăng lên đâu <a href={pageUrl("connect", pid)} target="_blank" rel="noopener" className="sc-lk">Kết nối ↗</a></h4>
            {tile("fb", "Facebook", pl.includes("fb"), <select id="sc-fb" value={c.fb_page_id || ""} onChange={e => save({ fb_page_id: e.target.value, fb_page_name: e.target.selectedOptions[0] ? e.target.selectedOptions[0].textContent : "" })}>
              <option value="">Chọn Trang…</option>{(tg.fb || []).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>, fbErr)}
            {tile("yt", "YouTube", pl.includes("yt"), <select id="sc-yt" value={c.yt_account || ""} onChange={e => { const o = e.target.selectedOptions[0]; save({ yt_account: e.target.value, yt_channel: (o && o.dataset.name) || "" }); }}>
              <option value="">Chọn kênh…</option>{(tg.yt || []).map(x => <option key={x.account} value={x.account} data-name={x.name}>{x.name}</option>)}</select>, ytErr)}
          </section>
          <section><h4><span>2</span>Tần suất</h4>
            <div className="sc-freq">{Object.entries(F).map(([k, f]) => <button key={k} className={c.freq === k ? "on" : ""} onClick={() => save({ freq: k })}>{f.label}</button>)}
              <button className={c.freq === "custom" ? "on" : ""} onClick={() => save({ freq: "custom" })}>✎ Tuỳ chỉnh</button></div>
            {c.freq === "custom" && <div className="sc-cust">
              <div className="sc-mode">{[["d", "Mỗi ngày"], ["ev", "Cách ngày"], ["wd", "Chọn thứ"]].map(([k, l]) => <button key={k} className={mode === k ? "on" : ""}
                onClick={() => save({ freq: "custom", every: k === "ev" ? Math.max(2, c.every || 2) : 1, weekdays: k === "wd" ? ((c.weekdays || []).length ? c.weekdays : [0, 2, 4]) : [] })}>{l}</button>)}</div>
              {mode === "ev" && <label className="sc-ev">Đăng 1 ngày, nghỉ <input type="number" id="sc-every" min="1" max="6" defaultValue={ev - 1} onChange={e => save({ freq: "custom", every: Math.max(1, Math.min(6, +e.target.value || 1)) + 1, weekdays: [] })} /> ngày</label>}
              {mode === "wd" && <div className="sc-wd">{["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((l, i) => <button key={l} className={wd.includes(i) ? "on" : ""} onClick={() => {
                const w = new Set(wd); w.has(i) ? w.delete(i) : w.add(i); if (!w.size) return toast("Chọn ít nhất 1 thứ"); save({ freq: "custom", weekdays: [...w], every: 1 }); }}>{l}</button>)}</div>}
            </div>}
            <div className="sc-times">{(c.slots || []).map(s => <div key={s} className="sc-t" title="Bấm vào giờ để đổi">
              <input type="time" step="300" defaultValue={s} onChange={e => { if (e.target.value) save({ freq: "custom", slots: (c.slots || []).map(x => x === s ? e.target.value : x) }); }} />
              <small>{nyOf(s)} New York</small>{TIP[s] && <em>{TIP[s]}</em>}{(c.slots || []).length > 1 && <button title="Bỏ giờ này" onClick={() => save({ freq: "custom", slots: (c.slots || []).filter(x => x !== s) })}>×</button>}</div>)}
              <label className="sc-add" title="Thêm giờ đăng"><input type="time" id="sc-addt" step="300" onChange={e => { if (e.target.value) save({ freq: "custom", slots: [...(c.slots || []), e.target.value] }); }} /><span>+ giờ</span></label></div>
            <div className="meta">Giờ Việt Nam. Người xem chính của kênh ở Mỹ và Đông Nam Á: 19:00 VN là 7 giờ sáng New York, tối ở châu Á.</div>
          </section>
          <section><h4><span>3</span>Bắt đầu từ</h4>
            <div className="sc-start"><input type="date" id="sc-start" value={start || today} min={today} onChange={e => setStart(e.target.value)} />
              {[["Hôm nay", 0], ["Ngày mai", 1], ["Thứ 2 tới", ((8 - new Date().getDay()) % 7) || 7]].map(([l, d]) => <button key={l} onClick={() => { const x = new Date(); x.setDate(x.getDate() + d); setStart(ymd(x)); }}>{l}</button>)}</div>
          </section>
          <details className="pack"><summary>📦 Tự đăng tay: gói file cho Meta Business Suite</summary><BulkPack onDone={onClose} /></details>
        </aside>
        <main className="sc-cal">
          <div className="sc-calh"><b>Lịch đăng</b><span className="meta">{n ? `${n} video · ${dmOf(P[0].at)} → ${dmOf(P[n - 1].at)}` : "chưa có video"} · kéo ⋮⋮ để đổi thứ tự</span>
            {n > 2 && <button type="button" className="btn ghost sc-shuf" title="Đổi ngẫu nhiên thứ tự video (giữ tần suất + giờ). Clip cắt từ cùng 1 video không đăng liền nhau. Bấm lại để xáo kiểu khác." onClick={shuffle}>🔀 Xáo ngẫu nhiên</button>}</div>
          {rc && (() => { const no = keys.filter(k => { const x = rc.find(y => y.key === k); return x && x.st !== "ok"; }); return no.length > 0 && <div className="sc-note">🖼 {no.length} reel chưa chốt ảnh bìa: nền tảng sẽ lấy khung đầu video làm bìa. <a href={pageUrl("thumbs", pid, "e=" + (rc.find(x => x.key === no[0]) || {}).slug)}>Chốt bìa trong Xưởng</a> (máy tự dán vào video, vài giây mỗi reel).</div>; })()}
          {long > 0 && pl.includes("fb") && <div className="sc-note">ℹ {long} video dài hơn 90 giây: Facebook không nhận dạng Reels qua API, máy đăng thành <b>video thường</b> của Trang (vẫn hẹn giờ được, Facebook có thể vẫn đẩy lên tab Reels).</div>}
          <div className="sc-days">{days.map(g => <div key={g.k} className="sc-day"><div className="sc-dl">{g.d.toLocaleDateString("vi-VN", { weekday: "short" })}<b>{g.d.getDate()}/{g.d.getMonth() + 1}</b></div>
            <div className="sc-dit">{g.it.map((x, j) => x.ghost
              ? <div key={"g" + j} className="sc-it ghost" title="Bài đã hẹn sẵn trên Trang (Meta Business Suite): máy không xếp video vào giờ này"><span className="hd" /><span className="tm">{hm(x.at)}</span><span className="gico">📌</span><div className="tt"><b>{x.title || "Bài đã hẹn"}</b><small>đã hẹn sẵn trên Trang</small></div></div>
              : <SchedItem key={x.key} x={x} fbLong={x.dur > 90 && pl.includes("fb")} drag={drag} drop={drop} skip={() => setOff(new Set([...off, x.key]))} />)}</div></div>)}</div>
          {off.size > 0 && <details className="sc-off"><summary>Đã bỏ qua {off.size} video</summary>{[...off].map(k => <div key={k} className="sc-it off"><div className="tt"><b>{titleOf(k)}</b></div><button onClick={() => { const s = new Set(off); s.delete(k); setOff(s); }}>↩ Đưa lại</button></div>)}</details>}
        </main>
      </div>
      <footer className="sc-ft"><span className="meta">{!pl.length ? "Chọn ít nhất 1 nơi đăng" : !fbOk ? "Chọn Trang Facebook" : !ytOk ? "Chọn kênh YouTube" : n ? `Máy tải lên ngay, ${pl.map(p => p === "fb" ? "Facebook" : "YouTube").join(" + ")} tự đăng đúng giờ, máy bạn không cần bật.` : ""}</span>
        <button className="btn go" id="sc-go" disabled={going || !n || !pl.length || !fbOk || !ytOk} onClick={go}>⏰ Hẹn giờ {n} video</button></footer>
    </Shell>
  );
}

// kéo thả: thả video lên video khác → video kéo chiếm chỗ đó (giờ của các khe giữ nguyên, video dời theo)
function SchedItem({ x, fbLong, drag, drop, skip }) {
  const [dg, setDg] = useState(false), [ov, setOv] = useState(false);
  return <div className={["sc-it", dg ? "dg" : "", ov ? "ov" : ""].join(" ")} draggable data-k={x.key}
    onDragStart={e => { drag.current = x.key; setDg(true); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDg(false)}
    onDragOver={e => { e.preventDefault(); setOv(true); }} onDragLeave={() => setOv(false)} onDrop={e => { e.preventDefault(); setOv(false); drop(x.key); }}>
    <span className="hd" title="Kéo để đổi thứ tự">⋮⋮</span><span className="tm">{hm(x.at)}</span>
    <img src={x.thumb ? "/" + x.thumb.replace(/^\//, "") : ""} alt="" loading="lazy" /><div className="tt"><b>{x.title}</b><small>{Math.floor(x.dur / 60)}:{String(Math.round(x.dur % 60)).padStart(2, "0")}{fbLong && <> · <i className="lg">FB: video thường</i></>}</small></div>
    <button className="sk" title="Bỏ qua video này" onClick={skip}>×</button></div>;
}

function Shell({ onClose, children }) {
  return <div className="dlg open" onClick={e => { if (e.target === e.currentTarget) onClose(); }}><div className="dlgb schdlg" style={{ width: "min(1080px,100%)" }}>
    <button className="x2" onClick={onClose}>×</button><h3>⏰ Hẹn giờ đăng hàng loạt</h3><div id="schedbody">{children}</div></div></div>;
}

// ---------- Đăng hàng loạt tay: gói mọi reel "Chờ đăng" thành 1 thư mục đánh số → kéo vào "Tải lên hàng loạt" của Facebook → chép caption từng dòng → đánh dấu cả loạt
const bulkLoad = () => { try { return JSON.parse(sessionStorage.getItem("rr-bulk") || "null"); } catch { return null; } };
const bulkSave = b => { try { b ? sessionStorage.setItem("rr-bulk", JSON.stringify(b)) : sessionStorage.removeItem("rr-bulk"); } catch {} };
function BulkPack({ onDone }) {
  const { pid, bulkKeys, DATA, refreshState, refresh } = useV();
  const [B, setB] = useState(bulkLoad), [sel, setSel] = useState(() => new Set(bulkKeys)), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const P_ = "p=" + encodeURIComponent(pid);
  // có gói dở trong Downloads thì mở lại bảng đó
  useEffect(() => { if (!B) api(`/api/reel_bulk_last?${P_}`, true).then(r => { if (r && r.items) setB(r); }); }, []);
  const set = b => { setB(b); bulkSave(b); };
  if (!B) return <>
    <p className="meta" style={{ margin: "0 0 10px" }}>Có <b style={{ color: "var(--text)" }}>{bulkKeys.length} reel đang Chờ đăng</b>. Máy sẽ chép MP4 vào một thư mục trong Downloads, đánh số 01, 02… theo thứ tự, rồi mở thư mục đó (tối đa 50 reel mỗi lượt). Reel chưa có Bộ đăng thì máy viết trước (khoảng 30 giây mỗi bài, chạy 4 bài một lúc).</p>
    <div className="blist">{bulkKeys.map(k => { const v = DATA.videos.find(x => x.key === k) || {}; return <label key={k} className="brow"><input type="checkbox" checked={sel.has(k)} onChange={e => { const s = new Set(sel); e.target.checked ? s.add(k) : s.delete(k); setSel(s); }} /><span className="bt">{(v.caption || k).slice(0, 90)}</span><span className="meta">@{v.handle || ""}</span></label>; })}</div>
    <div className="row" style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "center" }}><button className="btn" id="bulkgo" disabled={busy} onClick={async () => {
      const ks = bulkKeys.filter(k => sel.has(k)); if (!ks.length) return;
      setBusy(true); setMsg("Đang gói… (đừng đóng hộp này)");
      const r = await api(`/api/reel_bulk?${P_}&` + ks.map(k => "key=" + encodeURIComponent(k)).join("&"), true);
      setBusy(false); if (r.error) return setMsg("Lỗi: " + r.error);
      setMsg(""); set(r); }}>📦 Tạo gói &amp; mở thư mục</button><span className="meta">{msg}</span></div>
  </>;
  const ok = B.items.filter(i => i.file), bad = B.items.filter(i => !i.file), done = B.done || {};
  const LB = { t: "Tiêu đề", d: "Mô tả", all: "Cả 2" };
  const copy = async (i, f) => { let good = true; try { await navigator.clipboard.writeText(f === "all" ? i.t + "\n\n" + i.d : i[f]); } catch { good = false; }
    if (good) set({ ...B, done: { ...done, [i.key + f]: 1 } }); else toast("Không chép được"); };
  return <>
    <ol className="bsteps"><li>Mở <b>Meta Business Suite</b> của Trang → <b>Tải lên hàng loạt</b> (trong "Lên lịch đăng bài", hoặc Trang chủ → Xem thêm → Tải thước phim lên hàng loạt). Kéo {ok.length} file MP4 từ thư mục <b>{B.dir.split("/").slice(-1)[0]}</b> vừa mở vào đó. <button className="btn ghost" id="bulkopen" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => api(`/api/bulk_open?${P_}`, true)}>📂 Mở lại thư mục</button><br /><span className="meta">{B.dir.replace(/^\/Users\/[^/]+/, "~")}</span></li>
      <li>Mỗi video có 2 ô: <b>Tiêu đề</b> và <b>Mô tả</b>. Tìm video theo số ở đầu tên file, bấm chép từng ô ở dòng tương ứng rồi dán đè lên.</li>
      <li>Ở <b>Lựa chọn lịch đăng</b> chọn Lên lịch (hoặc Lưu làm bản nháp), bấm Đăng. Xong thì bấm nút xanh ở cuối.</li></ol>
    <div className="meta" style={{ margin: "-4px 0 10px" }}>{ok.some(i => i.moved) ? "Tiêu đề kèm hashtag dài quá 200 ký tự nên hashtag đã dời xuống cuối Mô tả. " : ""}Tải hàng loạt chỉ đăng lên <b>một Trang Facebook</b>, không sang Instagram; bài ảnh không có tải hàng loạt.</div>
    <div className="blist">{ok.map((i, j) => { const d = f => !!done[i.key + f], cp = d("all") || (d("t") && d("d"));
      return <div key={j} className={"brow" + (cp ? " cp" : "")}><b className="bn">{String(i.n).padStart(2, "0")}</b><span className="bt" title={i.t + "\n\n" + i.d}>{i.title}</span>
        <button className="btn" title="Tiêu đề + dòng trống + Mô tả" onClick={() => copy(i, "all")}>{d("all") ? "✓ " + LB.all : "Chép cả 2"}</button>
        <button className="btn ghost" onClick={() => copy(i, "t")}>{d("t") ? "✓ " + LB.t : "Tiêu đề"}</button>
        <button className="btn ghost" onClick={() => copy(i, "d")}>{d("d") ? "✓ " + LB.d : "Mô tả"}</button></div>; })}</div>
    {bad.length > 0 && <div className="meta" style={{ color: "var(--v-bad)", marginTop: 8 }}>{bad.length} reel không gói được (không viết được Bộ đăng), vẫn ở Chờ đăng.</div>}
    <div className="row" style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button className="btn" id="bulkdone" style={{ background: "var(--v-ok-s)", color: "#fff" }} onClick={async () => {
        const r = await api("/api/used_bulk?" + ok.map(i => "key=" + encodeURIComponent(i.key)).join("&"), true);
        if (r.error) return toast("Lỗi: " + r.error, { err: true });
        await refreshState(ok.map(i => i.key)); set(null); refresh(); onDone(); toast(`Đã đánh dấu ${r.n} reel đã đăng`); }}>✓ Đánh dấu {ok.length} reel đã đăng</button>
      <button className="btn ghost" id="bulkre" onClick={() => set(null)}>Làm gói khác</button><span className="meta">Caption cũng nằm trong captions.txt cùng thư mục.</span></div>
  </>;
}

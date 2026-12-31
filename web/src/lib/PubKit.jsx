// Bộ đăng dùng chung cho Video ngắn và Bài đăng (25/11/2026): 1 khung, 4 nền tảng, 2 phím mỗi nền tảng.
// T = lấy file (1 lần) + chép chữ + mở trang đăng · C = chép ô kế · P = đã đăng nơi này, tự sang nơi kế · Q = đổi nền tảng.
// id: "v:<mã video>" | "p:<mã bài>". apiRef nhận {get, copy, mark, next} để trang gắn phím.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, mem } from "./api.js";
import { toast } from "./toast.js";
import { PIC } from "./platIcons.jsx";
import "./pubkit.css";

const DONE = ["posted", "manual"], WAIT = ["due", "sending", "inbox"];
const STATE = { posted: "đã đăng", manual: "đã đăng", due: "đã hẹn giờ", sending: "đang gửi", inbox: "trong hộp nháp", unsure: "chưa chắc đã lên", error: "lỗi", missed: "lỡ giờ" };
const put = async t => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
export const kitPost = (path, pid, body) => api(`/api/${path}?p=${encodeURIComponent(pid)}`, body);

export default function PubKit({ pid, id, plat, setPlat, canMark, autoMake, openUrl, exportFile, onKit, onClosed, onChange, apiRef }) {
  const [kit, setKit] = useState(null), [busy, setBusy] = useState(""), [cp, setCp] = useState(""), [got, setGot] = useState(false), [edit, setEdit] = useState(null);
  const [auto, setAuto] = useState(() => mem("rr-pub-open") !== "0");
  const R = useRef({}), first = useRef(true), copied = useRef(0);
  const key = id.startsWith("v:") ? id.slice(2) : "";
  const load = useCallback(async () => { const r = await api(`/api/kit?p=${encodeURIComponent(pid)}&id=${encodeURIComponent(id)}`);
    if (R.current.id !== id) return; if (!r || r.error || !r.plats) return setKit({ error: (r && r.error) || "Máy chủ chưa nạp bản mới" }); setKit(r); onKit && onKit(r); return r; }, [pid, id]);
  useEffect(() => { R.current.id = id; first.current = true; R.current.asked = false; setKit(null); setGot(false); setEdit(null); copied.current = 0; load(); return () => { R.current.id = ""; onKit && onKit(null); }; }, [load]);
  // đang viết ngầm: hỏi lại tới khi xong
  useEffect(() => { if (!kit || !kit.making) return; const t = setInterval(load, 1500); return () => clearInterval(t); }, [kit && kit.making, load]);
  // đã duyệt từ trước mà chưa có chữ: tự xếp việc viết, khỏi bấm
  useEffect(() => { if (autoMake && kit && key && !kit.error && !kit.err && (!kit.has || kit.stale) && !kit.making && !R.current.asked) { R.current.asked = true;
    api(`/api/kit_auto?key=${encodeURIComponent(key)}`, true).then(load); } }, [kit, autoMake]);
  const brief = { fb: "Facebook", yt: "YouTube", ig: "Insta", tt: "TikTok" };
  const P = (kit && kit.plats) || {}, order = Object.keys(P), cur = P[plat] ? plat : order[0], c = P[cur];
  const open = p => P[p] && P[p].ok && !DONE.includes(P[p].state) && !WAIT.includes(P[p].state);
  const todo = [...((kit && kit.on) || []), ...order].filter((p, i, a) => a.indexOf(p) === i && open(p));
  // mở món mới: đứng sẵn ở nền tảng đầu tiên còn phải đăng
  useEffect(() => { if (!kit || kit.error || !first.current) return; first.current = false; const n = ((kit.on || []).length ? kit.on : order).find(open); if (n && n !== plat) setPlat(n); }, [kit]);
  useEffect(() => { copied.current = 0; setEdit(null); }, [cur]);
  useEffect(() => { if (kit && kit.has && R.current.pending) { const f = R.current.pending; R.current.pending = null; R.current.api[f] && R.current.api[f](); } }, [kit]);

  const fields = (c && c.fields) || [];
  const copyAt = async i => { const f = fields[i]; if (!f) return false; const ok = await put(f.text); setCp(ok ? f.id : ""); setTimeout(() => setCp(""), 1600); copied.current = i + 1; return ok; };
  const copy = async () => { if (!fields.length || !kit.has) return; const i = copied.current % fields.length; toast((await copyAt(i)) ? `Đã chép ${fields[i].label.toLowerCase()} · ${c.name}${fields.length > 1 ? ` (${i + 1}/${fields.length}, C chép ô kế)` : ""}` : "Không chép được, bấm vào trang rồi thử lại", {}); };
  const get = async () => {
    if (!kit || busy) return; if (!kit.has) { R.current.pending = "get"; return toast(kit.making ? "Máy đang viết chữ, xong sẽ tự lấy" : "Chưa có chữ để đăng"); }
    if (!c.ok) return toast(c.why, { err: true });
    const ok = await copyAt(0);   // chép TRƯỚC, còn trong lượt bấm phím
    if (auto) window.open((openUrl && openUrl(cur)) || c.open, "rr-pub-" + cur);
    if (!got) { setBusy("get"); const r = await exportFile(); setBusy(""); if (r.error) return toast(r.error, { err: true }); setGot(true); }
    toast(`${ok ? `Đã chép ${fields[0].label.toLowerCase()} ${c.name}` : "Chưa chép được chữ, bấm C"} · file chọn sẵn trong Finder${fields.length > 1 ? " · C chép ô kế" : ""}`);
  };
  const mark = async (on = true, p = cur) => {
    if (!canMark || busy || !P[p]) return; if (on && DONE.includes(P[p].state)) return toast(`${P[p].name} đã đánh dấu rồi`);
    if (on && !P[p].ok) return toast(P[p].why, { err: true });
    setBusy("mark"); const r = await kitPost("dist_mark", pid, { id, plat: p, on }); setBusy("");
    if (r.error) return toast(r.error, { err: true });
    await load(); onChange && onChange();
    const undo = { action: ["Hoàn tác", () => R.current.api && R.current.api.markOf(false, p, id)], ms: 8000 };
    if (!on) return toast(`Đã bỏ dấu ${P[p].name}`);
    if (r.closed) { toast("Đủ nền tảng · đã đăng xong", undo); return onClosed && onClosed(); }
    const n = (r.left || [])[0]; if (n) setPlat(n);
    toast(`✓ ${P[p].name}${n ? ` · tới ${P[n].name}` : ""}`, undo);
  };
  const markOf = async (on, p, i) => { const r = await kitPost("dist_mark", pid, { id: i, plat: p, on }); if (r.error) return toast(r.error, { err: true }); load(); onChange && onChange(); };
  const next = () => { if (order.length) setPlat(order[(order.indexOf(cur) + 1) % order.length]); };
  R.current.api = { get, copy, mark, next, markOf };
  useEffect(() => { if (apiRef) apiRef.current = { get: () => R.current.api.get(), copy: () => R.current.api.copy(), mark: () => R.current.api.mark(), next: () => R.current.api.next(), later: f => { R.current.pending = f; } };
    return () => { if (apiRef) apiRef.current = null; }; }, []);

  if (!kit) return <div className="pk4"><div className="pk4-m">Đang mở Bộ đăng…</div></div>;
  if (kit.error) return <div className="pk4"><div className="pk4-e">{kit.error}</div></div>;
  const made = async () => { setBusy("make"); const r = await api(`/api/publish?key=${encodeURIComponent(key)}`, true); setBusy(""); if (r.error) toast(r.error, { err: true }); load(); };
  const turn = async on => { const r = await kitPost("dist_channel", pid, { plat: cur, on }); if (r.error) return toast(r.error, { err: true }); load(); };
  const own = cur === "ig" || cur === "tt", nDone = order.filter(p => DONE.includes(P[p].state)).length;
  const saveText = async text => { const r = await kitPost("dist_caption", pid, { id, plat: cur, text }); if (r.error) return toast(r.error, { err: true }); setEdit(null); load(); toast(text === null ? "Đã về chữ máy soạn" : `Đã lưu chữ ${c.name}`); };
  const saveBase = async () => { const r = await api(`/api/publish_save?key=${encodeURIComponent(key)}`, { title: edit.title, description: edit.description }); if (r.error) return toast(r.error, { err: true }); setEdit(null); load(); toast("Đã lưu chữ gốc, mọi nền tảng cập nhật theo"); };
  return <div className="pk4">
    <div className="pk4-tabs" role="tablist">{order.map(p => { const I = PIC[p], x = P[p], d = DONE.includes(x.state), w = WAIT.includes(x.state);
      return <button key={p} role="tab" aria-selected={p === cur} className={[p === cur ? "on" : "", x.on ? "" : "off", d ? "ok" : w ? "wait" : "", x.ok ? "" : "no"].join(" ")} title={x.ok ? `${x.name}${x.state ? " · " + (STATE[x.state] || x.state) : ""}` : x.why} onClick={() => setPlat(p)}>
        <I /><span>{d || w ? brief[p] : x.name}</span>{d ? <b>✓</b> : w ? <b>⏰</b> : null}</button>; })}</div>
    {key && !kit.has ? <div className="pk4-mk">{kit.making ? <>⏳ Máy đang viết chữ cho cả 4 nền tảng, khoảng 20 giây…</> : <>{kit.err && <div className="pk4-e">{kit.err}</div>}
      <button className="btn" disabled={!!busy} onClick={made}>{busy === "make" ? "⏳ Đang viết…" : "✨ Tạo Bộ đăng 4 nền tảng"}</button></>}</div> : <>
      {!c.ok && <div className="pk4-e">{c.why}</div>}
      {kit.stale && <div className="pk4-w">Video đã sửa sau khi viết chữ này.{kit.making ? " Máy đang viết lại…" : ""}</div>}
      {c.ok && <div className="pk4-act">
        <button className="btn pk4-go" disabled={!!busy} onClick={get}>{busy === "get" ? "⏳ Đang lấy file…" : <>{got ? "Chép chữ" : "⬇ File + chép"}{auto ? " + mở trang" : ""} <kbd>T</kbd></>}</button>
        {canMark && (DONE.includes(c.state) ? <button className="btn ghost" disabled={!!busy} onClick={() => mark(false)}>↩ Bỏ dấu {c.name}</button>
          : <button className="btn pk4-done" disabled={!!busy} onClick={() => mark()}>✓ Đã đăng <kbd>P</kbd></button>)}</div>}
      {c.state && !DONE.includes(c.state) && <div className={WAIT.includes(c.state) ? "pk4-w" : "pk4-e"}>{c.name}: {STATE[c.state] || c.state}</div>}
      {c.ok && fields.map((f, i) => <div className="pk4-f" key={cur + f.id}><div className="pk4-l"><span>{f.label} <em className={f.text.length > f.max ? "bad" : ""}>{f.text.length}/{f.max}</em></span><button className="btn ghost" onClick={() => copyAt(i)}>{cp === f.id ? "✓ Đã chép" : "Chép"}</button></div>
        {edit && own && f.id === "text" ? <textarea rows={8} value={edit.text} autoFocus onChange={e => setEdit({ text: e.target.value })} /> : <div className="pk4-v">{f.text}</div>}</div>)}
      {(c.check || []).concat(c.warn || []).filter(Boolean).map((t, i) => <div className="pk4-w" key={i}>{t}</div>)}
      {edit && !own && <div className="pk4-f"><div className="pk4-l">Chữ gốc, dùng chung mọi nền tảng</div><input maxLength={100} value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} /><textarea rows={6} value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} /></div>}
      <div className="pk4-r">
        {edit ? <><button className="btn" onClick={() => own ? saveText(edit.text) : saveBase()}>Lưu</button><button className="btn ghost" onClick={() => setEdit(null)}>Thôi</button></>
          : <>{own && c.ok && <button className="btn ghost" onClick={() => setEdit({ text: fields[0].text })}>Sửa chữ {c.name}</button>}
            {own && c.own && <button className="btn ghost" onClick={() => saveText(null)}>Về chữ máy soạn</button>}
            {!own && key && <button className="btn ghost" onClick={() => setEdit({ title: (kit.base || {}).title || "", description: (kit.base || {}).description || "" })}>Sửa chữ gốc</button>}
            {key && <button className="btn ghost" disabled={!!busy || kit.making} onClick={made}>{busy === "make" ? "⏳ Đang viết…" : "↻ Viết lại"}</button>}</>}
      </div></>}
    <div className="pk4-o"><label><input type="checkbox" checked={auto} onChange={e => { setAuto(e.target.checked); mem("rr-pub-open", e.target.checked ? "1" : "0"); }} /> Tự mở trang đăng</label>
      {c.ok && <label><input type="checkbox" checked={c.on} onChange={e => turn(e.target.checked)} /> Dự án này đăng {c.name}</label>}
      <span>{nDone}/{order.length} nơi</span></div>
    {!kit.on.length && <div className="pk4-w">Dự án chưa chọn nơi đăng nên đăng 1 nơi là tính xong. Tick "Dự án này đăng" ở từng nền tảng cần đăng.</div>}
    <div className="pk4-m">{c.how}</div>
  </div>;
}

// Bảng "Duyệt bản dựng" cạnh Remotion Studio (02/12/2026, tools/vreview.py).
// Vòng: anh ghi góp ý theo phút:giây → Claude sửa, đánh "đã sửa" kèm lời trả → anh xem lại, bấm "Ổn" (hoặc "Chưa ổn")
// → hết góp ý thì "Duyệt & render" → thợ render (eprender) → video + ảnh bìa vào Kênh đăng.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, usePoll } from "../lib/api.js";
import { pageUrl } from "../lib/terms.js";
import { ask, toast } from "../lib/toast.js";
import Go from "../shell/Go.jsx";

const ST = { review: ["Đang duyệt", "wait"], rendering: ["Đang render", "wait"], done: ["Đã render", "ok"], error: ["Render lỗi", "bad"], approved: ["Đã duyệt", "ok"] };
const mmss = t => t == null ? "" : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const toSec = s => { const m = String(s || "").trim().match(/^(?:(\d+):)?(\d{1,2})(?:[.,](\d))?$/); return m ? (+(m[1] || 0)) * 60 + +m[2] + (m[3] ? +m[3] / 10 : 0) : null; };

export default function ReviewPanel({ pid, comp, setComp, onChat }) {
  const [L, setL] = useState(null), [ep, setEp] = useState(""), [R, setR] = useState(null);
  const [t, setT] = useState(""), [txt, setTxt] = useState(""), [busy, setBusy] = useState(false), [all, setAll] = useState(false);
  const PQ = "p=" + encodeURIComponent(pid);

  useEffect(() => { api("/api/vreview?" + PQ).then(r => { if (r.error) return; setL(r.list); setEp(e => e || (r.list.slice(-1)[0] || {}).ep || ""); }); }, [pid]);
  const load = useCallback(async () => { if (!ep) return; const r = await api(`/api/vreview?${PQ}&e=${encodeURIComponent(ep)}`); if (!r.error) setR(r); }, [ep, pid]);
  useEffect(() => { setR(null); load(); }, [load]);
  usePoll(load, R && (R.state === "rendering" || (R.chat && (R.chat.busy || R.chat.queued))) ? 2500 : 8000);
  const box = useRef(null);
  const chatKey = R && R.chat ? `${R.chat.busy}|${R.chat.queued}|${(R.chat.live || []).join("|")}` : "";
  useEffect(() => { if (onChat && R) onChat(R.chat); }, [chatKey]);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [R && R.chat && R.chat.msgs.length, R && R.chat && (R.chat.live || []).join("|")]);
  // vào tập lần đầu: mở composition đầu của tập nếu Studio đang mở thứ khác
  useEffect(() => { if (R && R.comps.length && !R.comps.some(c => c.id === comp) && !(R.covers || []).some(c => c.id === comp)) setComp(R.comps[0].id); }, [R && R.ep, comp]);

  // điều hướng nhanh (03/12): hàng 1 = bản (dài · reel 1–4 · bìa), hàng 2 = xem như (gốc / 4 nền tảng); đổi reel giữ nền tảng đang xem
  const C = (R && R.comps) || [], cur = C.find(c => c.id === comp) || C[0] || {};
  const bases = C.filter(c => !c.view);
  // ảnh bìa (03/12): không duyệt trước render; render xong thanh bên báo "Ảnh bìa chờ duyệt" → duyệt ở đây bằng ảnh thật đã xuất

  const views = cur.kind === "reel" ? C.filter(c => c.base === cur.base) : [];
  const goBase = b => { const v = cur.view || "", hit = C.find(c => c.base === b.base && c.view === v); setComp((hit || b).id); };
  const VL = { "": "Gốc", ig: "Instagram", tt: "TikTok", fb: "Facebook", yt: "YouTube" };
  useEffect(() => {
    const k = e => {
      const tg = e.target; if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT")) return;
      if (!C.length || e.metaKey || e.ctrlKey || e.altKey) return;
      const nav = bases, bi = Math.max(0, nav.findIndex(b => b.base === cur.base));
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); goBase(nav[(bi + (e.key === "ArrowRight" ? 1 : nav.length - 1)) % nav.length]); }
      else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && views.length) { e.preventDefault(); const vi = views.findIndex(v => v.id === cur.id); setComp(views[(vi + (e.key === "ArrowDown" ? 1 : views.length - 1)) % views.length].id); }
      else if (/^[1-5]$/.test(e.key) && views.length) { const v = views[+e.key - 1]; if (v) setComp(v.id); }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });
  const post = async (a, b) => { setBusy(true); const r = await api(`/api/${a}?${PQ}`, { ep, ...b }); setBusy(false); if (r.error) { toast(r.error, { err: true }); return null; } setR(r); return r; };
  // 15/12 chat liên tục: gửi là vào thẳng phiên Claude của tập (đang bận thì xếp hàng, xong tự gửi)
  const chat = async () => { if (!txt.trim()) return; const r = await post("vreview_chat", { comp, t: toSec(t), text: txt }); if (r) { setTxt(""); setT(""); } };
  const stopChat = async () => { if (await ask({ title: "Dừng lượt Claude đang sửa?", yes: "Dừng", html: "<p>Claude dừng giữa chừng, file có thể đang sửa dở. Tin đang chờ vẫn giữ.</p>" })) post("vreview_chat_stop", {}); };
  const send = async () => { if (!txt.trim()) return; const r = await post("vreview_add", { comp, t: toSec(t), text: txt }); if (r) { setTxt(""); setT(""); toast("Đã ghi góp ý. Nhắn Claude “sửa theo góp ý” để máy sửa."); } };
  const approve = async () => {
    if (!(await ask({ title: "Duyệt và render tập này?", yes: "Duyệt & render", html: "<p>Máy render bản dài + các reel + ảnh bìa (mỗi reel ~2 phút, bản dài ~10 phút), xong bản dài sang Đăng video dài để làm bìa và tiêu đề, reel sang Video ngắn. Có góp ý mới thì tập quay lại vòng duyệt.</p>" }))) return;
    if (await post("vreview_approve", {})) toast("Đã xếp việc render");
  };

  if (!L) return <aside className="rv"><p className="mute">Đang đọc…</p></aside>;
  if (!L.length) return <aside className="rv"><h2>Duyệt bản dựng</h2><p className="mute">Dự án chưa có tập nào dựng bằng Remotion.</p></aside>;
  const baseOf = id => ((R && R.comps.find(c => c.id === id)) || {}).base || id;
  const notes = R ? R.notes.filter(n => all || baseOf(n.comp) === baseOf(comp)) : [];
  const left = R ? R.notes.filter(n => n.st !== "ok").length : 0;
  const s = R && (ST[R.state] || ST.review);
  const cl = (R && R.comps.find(c => c.id === comp) || {}).l || comp;   // góp ý trên bản điện thoại vẫn hiện ở reel gốc
  return <aside className="rv">
    <div className="rv-h"><h2>Duyệt bản dựng</h2>
      {L.length > 1 && <select aria-label="Tập" value={ep} onChange={e => setEp(e.target.value)}>{L.map(x => <option key={x.ep} value={x.ep}>{x.name}</option>)}</select>}
      {R && <div className="rv-name">{R.name}</div>}
      {s && <span className={"rv-st " + s[1]}>{s[0]}{R.state === "rendering" && R.render.msg ? " · " + R.render.msg : ""}</span>}
      {R && R.state === "error" && R.render.msg && <span className="bad">{R.render.msg}</span>}
    </div>

    {R && <div className="rv-nav">
      <div className="rv-comps" role="tablist" aria-label="Bản">{bases.map(c => { const n = R.notes.filter(x => (C.find(y => y.id === x.comp) || {}).base === c.base && x.st !== "ok").length;
        return <button key={c.id} type="button" role="tab" aria-selected={cur.base === c.base} className={cur.base === c.base ? "on" : ""} onClick={() => goBase(c)}>{c.l}{n ? <i>{n}</i> : null}</button>; })}
</div>
      {views.length > 1 && <div className="rv-comps sub" role="tablist" aria-label="Xem như">{views.map((c, i) => <button key={c.id} type="button" role="tab" aria-selected={c.id === comp} className={c.id === comp ? "on" : ""} onClick={() => setComp(c.id)} title={`Phím ${i + 1}`}>{VL[c.view]}</button>)}</div>}
      <div className="rv-keys">← → đổi bản{views.length > 1 ? " · ↑ ↓ hoặc 1–5 đổi nền tảng" : ""} (bấm ra ngoài khung Studio trước)</div>
    </div>}

    {R && <div className="rv-chat">
      <div className="rv-lh"><b>Chat sửa với Claude</b>{R.chat.busy ? <span className="rv-st wait">Đang sửa…</span> : R.chat.queued ? <span className="rv-st wait">{R.chat.queued} tin chờ</span> : null}
        {R.chat.busy && <button type="button" className="rv-b ghost" onClick={stopChat}>Dừng</button>}</div>
      <div className="rv-msgs" ref={box}>
        {!R.chat.msgs.length && <p className="mute">Gõ góp ý kèm phút:giây, Enter là gửi thẳng cho Claude sửa. Đang sửa mà gửi tiếp thì tin xếp hàng, xong lượt trước tự gửi. Không render, bạn xem lại ngay trong Studio.</p>}
        {R.chat.msgs.map((m, i) => <div key={i} className={"m " + m.role}><p>{m.role === "user" ? m.text.replace(/^[\s\S]*?\n- \[[0-9a-f]+\] /, "").split("\n\n")[0].slice(0, 600) : m.text}</p>
          {m.secs ? <i>{Math.round(m.secs / 60) || "<1"} phút</i> : null}</div>)}
        {R.chat.busy && <div className="m live">{(R.chat.live || []).map((x, i) => <span key={i}>{x}</span>)}</div>}
      </div>
      <div className="rv-add">
        <div className="rv-row"><input aria-label="Phút:giây" className="rv-t" placeholder="0:30" value={t} onChange={e => setT(e.target.value)} />
          <span className="mute">ở <b>{cl}</b></span></div>
        <textarea aria-label="Nhắn Claude" rows={2} placeholder="Ví dụ: 2:10 lặp cụm chia đội AI, cắt bớt" value={txt} onChange={e => setTxt(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); chat(); } }} />
        <div className="rv-row"><button type="button" className="rv-b pri" disabled={busy || !txt.trim()} onClick={chat}>{R.chat.busy ? "Gửi (xếp hàng)" : "Gửi Claude sửa"} <kbd>⏎</kbd></button>
          <button type="button" className="rv-b ghost" disabled={busy || !txt.trim()} onClick={send} title="Chỉ ghi vào sổ góp ý, không gửi Claude">Chỉ ghi</button></div>
      </div>
    </div>}

    <div className="rv-lh"><b>Góp ý</b><label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Cả tập</label></div>
    <ol className="rv-list">{notes.slice().reverse().map(n => <li key={n.id} className={"n-" + n.st}>
      <div className="rv-nh">{n.t != null && <button type="button" className="tm" title="Mở composition này" onClick={() => setComp(n.comp)}>{mmss(n.t)}</button>}
        {all && <span className="mute">{(R.comps.find(c => c.id === n.comp) || {}).l || n.comp}</span>}
        <span className={"pill " + n.st}>{n.st === "open" ? "Chờ Claude sửa" : n.st === "fixed" ? "Đã sửa · bạn xem lại" : "Xong"}</span></div>
      <p>{n.text}</p>
      {n.reply && <p className="rp">↳ {n.reply}</p>}
      <div className="rv-na">
        {n.st === "fixed" && <><button type="button" className="rv-b ok" disabled={busy} onClick={() => post("vreview_set", { id: n.id, st: "ok" })}>Ổn rồi</button>
          <button type="button" className="rv-b" disabled={busy} onClick={() => post("vreview_set", { id: n.id, st: "open" })}>Chưa ổn</button></>}
        {n.st === "ok" && <button type="button" className="rv-b ghost" disabled={busy} onClick={() => post("vreview_set", { id: n.id, st: "open" })}>Mở lại</button>}
        {n.st === "open" && <button type="button" className="rv-b ghost" disabled={busy} onClick={() => post("vreview_set", { id: n.id, st: "del" })}>Xoá</button>}
      </div>
    </li>)}</ol>
    {R && !notes.length && <p className="mute">Chưa có góp ý {all ? "cho tập này" : "cho phần này"}.</p>}

    {R && R.covers.length > 0 && <div className={"rv-cov" + (R.covers_state === "pending" ? " now" : "")}>
      <div className="rv-lh"><b>Ảnh bìa {R.covers_state === "ok" ? "· đã duyệt" : R.covers_state === "pending" ? "· chờ bạn duyệt" : ""}</b></div>
      <span className="mute">Bìa làm và duyệt ở trang riêng (chọn khung mặt, tiêu đề, xem thử lưới Facebook 3 cột).</span>
      <Go className="rv-b" to={pageUrl("thumbs", pid, "e=rc-" + R.ep)}>Mở trang Ảnh bìa →</Go>
    </div>}

    {R && <div className="rv-foot">
      {R.state === "done" ? <Go className="rv-b pri" to={pageUrl("longreview", pid)}>Đăng video dài →</Go>
        : <button type="button" className="rv-b pri big" disabled={busy || left > 0 || R.state === "rendering" || !R.can_render} onClick={approve}>
          {R.state === "rendering" ? "Đang render…" : left ? `Còn ${left} góp ý chưa xong` : "Duyệt & render"}</button>}
      {R.state === "done" && <button type="button" className="rv-b ghost" disabled={busy || left > 0} onClick={approve}>Render lại</button>}
    </div>}
  </aside>;
}

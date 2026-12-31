// Ruột khung chat nhanh (22/12/2026): cùng cách hiện tin, ô soạn, gắn tệp, nói thay gõ, nhắn thêm lúc Claude đang làm như trang Chat lớn.
// Khác trang lớn: Claude biết anh đang xem trang nào (page + chatCtx), lời có thẻ "Làm luôn", và khung hẹp ~460px.
// Tải lười từ shell/Chat.jsx nên không làm nặng lúc mở app.
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { api, esc, mem, usePoll } from "../lib/api.js";
import { fileOf, labelOf } from "../lib/terms.js";
import { ask, toast } from "../lib/toast.js";
import { Acts, Again, Blocks, Files, Msg, OpenTake } from "../pages/chat/Msg.jsx";
import { Ic } from "../pages/chat/Bar.jsx";
import { Mic, VoiceBar, useVoice } from "../pages/chat/Voice.jsx";
import { SlashMenu, useSlash } from "../pages/chat/Slash.jsx";
import Icon from "./icons.jsx";
import "../pages/chat.css";

const Khay = lazy(() => import("./KhayNho.jsx"));
const KDO = { fix: "🛠 Sửa theo góp ý & xuất lại", render: "▶ Xuất lại video", approve: "👍 Duyệt video", scan: "🔄 Quét lại đối thủ" };
const TIPS = { mine: ["Tuần này nên làm gì để tăng follow nhanh nhất?", "Reel nào nên làm phiên bản 2, vì sao?", "Người xem đang xin gì trong bình luận?"], long: ["Trong các video dài đã quét, video nào đáng mổ xẻ nhất và vì sao?", "Tóm tắt bản chấm kịch bản gốc của video đã mổ xẻ trong 5 dòng"], videos: ["Trong các reel đã lấy, 5 hook nào đang chạy tốt nhất?", "Kênh đối thủ nào đang có reel vượt trội nhiều nhất?"],
  posts: ["Loại bài ảnh nào của đối thủ được chia sẻ nhiều nhất?"] };
const RE = /\[\[LÀM:\s*(fix|render|approve|scan)\s*(?:\|\s*([^|\]]*?))?\s*(?:\|\s*((?:(?!\]\]).)*?))?\s*\]\]/g;
const actsOf = t => [...String(t || "").matchAll(RE)].map(m => ({ act: m[1], key: (m[2] || "").trim(), fb: (m[3] || "").trim() }));

export default function ChatBody({ pid, slug, reg, refresh, open, close, toBig, bind }) {
  const [id, setId] = useState(() => mem("rr-chat-" + pid) || "");
  const [conv, setConv] = useState(null), [list, setList] = useState([]);
  const [text, setText] = useState(() => mem("rr-chat-draft") || ""), [files, setFiles] = useState([]), [sending, setSending] = useState(false), [drag, setDrag] = useState(false), [far, setFar] = useState(false);
  const [, bump] = useState(0), [menu, setMenu] = useState(false);
  const ta = useRef(null), box = useRef(null), pick = useRef(null), stick = useRef(true), cur = useRef(id), convR = useRef(null), dragN = useRef(0), upN = useRef(0);
  cur.current = id; convR.current = conv;
  const C = conv && conv.id === id ? conv : null, busy = !!(C && C.busy);

  useEffect(() => { setId(mem("rr-chat-" + pid) || ""); }, [pid]);
  const pickId = v => { setId(v); mem("rr-chat-" + pid, v); stick.current = true; setFiles([]); };
  const loadList = useCallback(async () => { const r = await api("/api/chat?p=" + encodeURIComponent(pid)); setList(r.list || []); }, [pid]);
  // Chỉ hỏi phần tin mới, ghép vào phần đã có (như trang lớn)
  const load = useCallback(async () => {
    const c = cur.current; if (!c) return setConv(null);
    const old = convR.current && convR.current.id === c ? convR.current : null, n = old ? old.msgs.length : 0;
    const r = await api(`/api/chat_one?id=${c}&from=${n}`);
    if (cur.current !== c) return;
    if (r.error) { if (!old) { pickId(""); setConv(null); } return; }
    setConv(p => { const have = p && p.id === c ? p.msgs : []; return { ...r, msgs: have.length === r.from ? [...have, ...r.msgs] : r.from === 0 ? r.msgs : have }; });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open || menu) loadList(); }, [open, menu, loadList]);
  useEffect(() => { stick.current = true; setFar(false); if (open) load(); }, [open, id, load]);
  usePoll(load, busy ? 700 : 5000, open && !!id);
  const was = useRef(false); useEffect(() => { if (was.current !== busy) loadList(); was.current = busy; }, [busy]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) setTimeout(() => ta.current && ta.current.focus(), 30); }, [open]);
  useEffect(() => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [conv, files.length]);
  useEffect(() => { const e = ta.current; if (e) { e.style.height = "auto"; e.style.height = Math.min(220, e.scrollHeight) + "px"; } }, [text, open]);

  const type = v => { setText(v); mem("rr-chat-draft", v); };
  const add = async fl => {
    const at = cur.current;
    for (const f of [...fl].slice(0, 20)) {
      const key = ++upN.current, name = f.name || "anh.png";
      setFiles(x => [...x, { key, name, size: f.size, up: true }]);
      const r = await api("/api/chat_upload?name=" + encodeURIComponent(name), f);
      if (cur.current !== at) return;
      if (r.error) { setFiles(x => x.filter(y => y.key !== key)); toast(`${name}: ${r.error}`, { err: true }); }
      else setFiles(x => x.map(y => y.key === key ? { ...r, key } : y));
    }
    ta.current && ta.current.focus();
  };
  const up = files.some(f => f.up), can = (text.trim() || files.length) && !up && !sending;
  const send = async t0 => {
    const t = (t0 ?? text).trim(); if (!(t || (t0 == null && files.length)) || up || sending) return;
    setSending(true); stick.current = true;
    let ctx = null; try { ctx = reg.current.chatCtx ? reg.current.chatCtx() : null; } catch { /* trang không có bối cảnh */ }
    const r = await api("/api/chat?p=" + encodeURIComponent(pid), { id, text: t, page: fileOf(slug), ctx, files: t0 == null ? files.filter(f => f.id).map(f => f.id) : [] });
    setSending(false);
    if (r.error) return toast(r.error, { err: true });
    if (t0 == null) { type(""); setFiles([]); }
    if (r.queued) toast("Claude đang làm dở, xong lượt này sẽ đọc tin của bạn");
    if (r.id !== id) { pickId(r.id); loadList(); } else load();
  };
  const stop = async () => { await api("/api/chat_stop?id=" + encodeURIComponent(id), true); load(); };
  const unq = async q => { await api("/api/chat_edit", { id, unqueue: q }); load(); };
  const prefill = t => { type(text.trim() ? text + "\n" + t : t); setTimeout(() => ta.current && ta.current.focus(), 50); };
  bind.current = { setText: type, send: t => busy || sending ? (type(t), toast("Claude đang làm dở, câu góp ý đã để sẵn trong ô chat")) : send(t) };

  const textR = useRef(""); textR.current = text;
  const V = useVoice(t => { const x = textR.current.trimEnd(); type(x ? x + " " + t : t); setTimeout(() => { const e = ta.current; if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } }, 50); }, false);

  const doAct = async (a, key, fb, did) => {
    if (!await ask({ title: KDO[a] + "?", yes: "Làm luôn", html: key ? `<p>Video: <b>${esc(key)}</b></p>${fb ? `<p>${esc(fb)}</p>` : ""}` : "<p>Quét lại mọi kênh đối thủ của dự án (chạy nền vài phút).</p>" })) return;
    const P = "p=" + encodeURIComponent(pid);
    const url = a === "scan" ? "/api/scan?" + P : a === "approve" ? `/api/approve?key=${encodeURIComponent(key)}&v=1` : `/api/${a}?key=${encodeURIComponent(key)}${a === "fix" && fb ? "&fb=" + encodeURIComponent(fb) : ""}`;
    const r = await api(url, true);
    if (r && r.error) return toast(r.error, { err: true });
    mem("rr-chat-do-" + did, "1"); bump(x => x + 1); refresh();
    dispatchEvent(new CustomEvent("rr-changed"));
    toast(a === "scan" ? "Đã xếp việc quét đối thủ" : "Đã gửi việc · xem tiến độ ở video đó");
  };
  const acts = m => { const L = actsOf(m.text); if (!L.length) return null;
    return <div className="rkacts">{L.map((p, i) => { const did = `${id}-${m.t}-${p.act}-${p.key}`, done = mem("rr-chat-do-" + did) === "1";
      return <div key={i} className="rk-do"><button type="button" disabled={done} onClick={() => doAct(p.act, p.key, p.fb, did)}>{done ? "✓ Đã gửi" : KDO[p.act]}</button>{p.key && <small>{p.key.slice(-24)}</small>}{p.fb && <em>{p.fb}</em>}</div>; })}</div>; };

  const live = (C && C.live) || { blocks: [], partial: "" }, msgs = (C && C.msgs) || [];
  const dragOn = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  const title = C ? C.title.replace(/^\[[^\]]*\]\s*/, "") : id ? "" : "Phiên mới";

  const S = useSlash(text, type, ta);
  const composer = <div className="comp">
    {C && C.queue.length > 0 && <div className="queue">{C.queue.map(x => <div key={x.id}><span>Chờ gửi</span><b>{x.text || x.files.map(f => f.name).join(", ")}</b><button type="button" aria-label="Bỏ tin chờ" onClick={() => unq(x.id)}>×</button></div>)}</div>}
    {far && <button type="button" className="toend" aria-label="Về tin mới nhất" title="Về tin mới nhất" onClick={() => { stick.current = true; const b = box.current; b.scrollTo({ top: b.scrollHeight, behavior: "smooth" }); }}><Ic k="down" /></button>}
    <div className="box">
      <SlashMenu s={S} />
      {files.length > 0 && <Files list={files} onDel={f => setFiles(x => x.filter(y => y.key !== f.key))} />}
      <textarea ref={ta} rows={1} value={text} aria-label="Tin nhắn" placeholder={busy ? "Nhắn thêm, Claude xong lượt này sẽ đọc" : "Hỏi, nhờ làm, hoặc kéo ảnh vào đây"}
        onChange={e => type(e.target.value)}
        onPaste={e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } }}
        {...S.aria} onBlur={S.blur} onFocus={S.focus}
        onKeyDown={e => { if (S.key(e)) return; if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } e.stopPropagation(); }} />
      {V.st && V.st !== "mo" ? <VoiceBar v={V} /> : <div className="bar">
        <button type="button" className="att" title="Gắn ảnh hoặc file" aria-label="Gắn ảnh hoặc file" onClick={() => pick.current.click()}><Icon k="plus" /></button>
        <button type="button" className="att sl" title="Chọn skill (gõ /)" aria-label="Chọn skill" onMouseDown={e => e.preventDefault()} onClick={S.open}>/</button>
        <input ref={pick} type="file" multiple hidden onChange={e => { add(e.target.files); e.target.value = ""; }} />
        <span className="rkpg" title="Claude biết bạn đang xem trang này">{labelOf(slug)}</span>
        <span className="sp" />
        <Mic v={V} lock={false} />
        {busy && <button type="button" className="stop" onClick={stop}>■ Dừng</button>}
        <button type="button" className="go" disabled={!can} title="Gửi (Enter)" aria-label="Gửi" onClick={() => send()}>↑</button>
      </div>}
    </div>
  </div>;

  return <Acts.Provider value={acts}><Again.Provider value={prefill}><OpenTake.Provider value={toBig}>
    <div className="pg-chat rkc"
      onDragEnter={e => { if (dragOn(e)) { e.preventDefault(); dragN.current++; setDrag(true); } }}
      onDragOver={e => { if (dragOn(e)) e.preventDefault(); }}
      onDragLeave={e => { if (dragOn(e) && --dragN.current <= 0) { dragN.current = 0; setDrag(false); } }}
      onDrop={e => { if (dragOn(e)) { e.preventDefault(); dragN.current = 0; setDrag(false); add(e.dataTransfer.files); } }}>
      <div className="rkh">
        <button type="button" className="rkt" aria-haspopup="menu" aria-expanded={menu} title="Đổi phiên chat" onClick={() => setMenu(m => !m)}><b>{busy && <span className="spin" />}<span>{title}</span></b><i aria-hidden="true">▾</i></button>
        <button type="button" title="Phiên mới" aria-label="Phiên mới" onClick={() => { pickId(""); setConv(null); setMenu(false); ta.current && ta.current.focus(); }}><Icon k="plus" /></button>
        <button type="button" title="Mở ở trang Chat lớn" aria-label="Mở ở trang Chat lớn" onClick={() => toBig()}>⤢</button>
        <button type="button" title="Đóng (Esc)" aria-label="Đóng" onClick={close}>×</button>
        {menu && <><div className="rkmx" onClick={() => setMenu(false)} /><div className="rkpop" role="menu" onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setMenu(false); } }}>
          <button type="button" role="menuitem" onClick={() => { pickId(""); setConv(null); setMenu(false); }}><Icon k="plus" />Phiên mới</button>
          {list.map(c => <button key={c.id} type="button" role="menuitem" aria-current={c.id === id} onClick={() => { pickId(c.id); setMenu(false); }}><span>{c.title}</span></button>)}
          {!list.length && <p>Dự án này chưa có phiên nào khác.</p>}</div></>}
      </div>
      {!id ? <div className="hello"><h2>Bạn cần làm gì?</h2>{composer}<div className="goi">{(TIPS[slug] || ["Dự án này đang có những gì, tóm tắt giúp mình?"]).map(x => <button key={x} type="button" onClick={() => send(x)}>{x}</button>)}</div></div> : <>
        <div className="log" ref={box} onScroll={e => { const b = e.currentTarget, d = b.scrollHeight - b.scrollTop - b.clientHeight; stick.current = d < 80; setFar(d > 400); }}>
          <div className="col">
            {msgs.map((m, i) => <Msg key={i} m={m} />)}
            {open && msgs.length > 0 && <Suspense fallback={null}><Khay key={id} cid={id} moc={msgs.length + (busy ? "b" : "")} mo={() => toBig()} /></Suspense>}
            {busy && <div className="msg ai"><Blocks blocks={live.blocks} partial={live.partial} live />
              {!live.partial && (live.blocks[live.blocks.length - 1] || {}).k !== "tool" && <div className="wait"><span className="spin" />Claude đang đọc…</div>}</div>}
          </div>
        </div>
        {composer}</>}
      {drag && <div className="drop">Thả vào để gắn vào tin nhắn</div>}
    </div>
  </OpenTake.Provider></Again.Provider></Acts.Provider>;
}

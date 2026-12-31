// Trang Chat với Claude (16/12/2026): khung chat lớn đặt trên phiên Claude Code. Máy chủ: tools/chatroom.py + tools/chat.py.
// ?c=<mã phiên> = đang mở phiên đó; không có c = phiên mới. Danh sách phiên bên trái, tệp kéo thả / dán / chọn vào ô soạn.
import { useCallback, useEffect, useRef, useState, lazy, Suspense } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useApp, useKeys, useTitle } from "../lib/app.jsx";
import { api, mem, usePoll } from "../lib/api.js";
import { toast } from "../lib/toast.js";
import ModelSelect, { NAME, aiOf } from "../shell/ModelSelect.jsx";
import ProjectSelect from "../shell/ProjectSelect.jsx";
import { getFocus } from "../shell/focus.js";
import Av from "../shell/Av.jsx";
import Icon from "../shell/icons.jsx";
import { pageUrl } from "../lib/terms.js";
import { canAnh, moiDay } from "../lib/phien.js";
import RecPanel from "./chat/Rec.jsx";
import { Again, Blocks, Files, Msg, OpenTake, clean, copy, day, hhmm, secs } from "./chat/Msg.jsx";
import Kit from "./chat/Kit.jsx";
import Bar, { Ic, TABS, tabOf } from "./chat/Bar.jsx";
import Thu from "./chat/Thu.jsx";
import Vo from "./chat/Vo.jsx";
import Outs from "./chat/Outs.jsx";
import Bia from "./chat/Bia.jsx";
import Trong from "./chat/Trong.jsx";
import HoSo from "./chat/HoSo.jsx";
import { Mic, VoiceBar, useVoice } from "./chat/Voice.jsx";
import { SlashMenu, useSlash } from "./chat/Slash.jsx";
import "./chat.css";
const PlayPanel = lazy(() => import("./chat/Player.jsx"));   // chỉ tải bộ phát Remotion khi mở bản dựng

// Việc hay làm ở Xưởng Sản Xuất: bấm thì chữ vào ô soạn, anh sửa rồi gửi
const GOI = [["Làm bài ảnh", "Làm cho mình 1 bài ảnh về: "], ["Nghĩ đề từ ICP", "Đọc ICP và hướng nội dung, gợi ý 5 đề bài ảnh cho dự án này, mỗi đề 1 câu chốt và lý do khách cần."],
  ["Lấp lịch đang trống", "Xem lịch 14 ngày tới, trang nào trống ngày nào, đề xuất bài lấp từ kho đang có và đưa vào khay cho mình xem."]];

export default function ChatPage() {
  const { projects } = useApp();
  const [sp] = useSearchParams(), nav = useNavigate(), loc = useLocation();
  const id = sp.get("c") || "";
  const [list, setList] = useState(null), [q, setQ] = useState(""), [tab, setTab] = useState("me");
  const [conv, setConv] = useState(null), [err, setErr] = useState("");
  const [text, setText] = useState(""), [files, setFiles] = useState([]), [sending, setSending] = useState(false), [drag, setDrag] = useState(false);
  const [proj, setProj] = useState(() => mem("rr-chatp-pid") || ""), [model, setModel] = useState(() => mem("rr-chatp-model") || "");
  const [menu, setMenu] = useState(false), [side, setSide] = useState(false), [ren, setRen] = useState(null);
  const [far, setFar] = useState(false);   // đang xem phía trên → hiện nút về cuối
  const [pane, setPane] = useState(null), [recBusy, setRecBusy] = useState(false);   // ngăn quay + danh sách video: {cam: có bật camera không, id: video đang mở}
  // Lọc theo dự án (21/12/2026): thanh bên mở ?pj=<mã> = phiên của dự án đó, pj rỗng = mọi dự án. Đang ở 1 dự án thì ô soạn không hỏi lại dự án, tin tự vào dự án đó
  const pjUrl = sp.get("pj"), [pjs, setPjs] = useState(() => pjUrl ?? getFocus());
  useEffect(() => { if (pjUrl == null) return; setPjs(pjUrl); mem("rr-chatp-pj", pjUrl); if (pjUrl) { setProj(pjUrl); mem("rr-chatp-pid", pjUrl); } }, [pjUrl]);
  const made = useRef([]);   // quay lúc chưa có phiên: gửi tin đầu thì vào phiên đó
  const openTake = useCallback(t => setPane(p => ({ cam: !!(p && p.cam), id: t })), []);
  const ta = useRef(null), box = useRef(null), pick = useRef(null), stick = useRef(true), cur = useRef(id), convR = useRef(null), dragN = useRef(0), upN = useRef(0);
  cur.current = id; convR.current = conv;
  const C = conv && conv.id === id ? conv : null;
  useTitle(C ? (C.busy ? "● " : "") + C.title : "Chat", { noProject: true });
  useKeys("Chat", [["Enter", "Gửi"], ["Shift + Enter", "Xuống dòng"], ["/", "Chọn skill"], ["⌥V", "Nói thay gõ"], ["⌥1–6", "Quay · Video đã quay · Bản dựng · Ảnh bìa · Đã xuất · Bài đăng"], ["Esc", "Đóng menu, đóng ngăn đang mở"]]);

  const loadList = useCallback(async () => { const r = await api(`/api/chat_sessions?q=${encodeURIComponent(q)}&arch=${tab === "arch" ? 1 : 0}`); if (r.list) setList(r.list); }, [q, tab]);
  useEffect(() => { const t = setTimeout(loadList, q ? 250 : 0); return () => clearTimeout(t); }, [loadList]);
  // Chỉ hỏi phần tin mới, ghép vào phần đã có
  const load = useCallback(async () => {
    const c = cur.current; if (!c) return;
    const old = convR.current && convR.current.id === c ? convR.current : null, n = old ? old.msgs.length : 0;
    const r = await api(`/api/chat_one?id=${c}&from=${n}`);
    if (cur.current !== c) return;
    if (r.error) { if (!old) setErr(r.error); return; }
    setErr("");
    setConv(p => { const have = p && p.id === c ? p.msgs : []; return { ...r, msgs: have.length === r.from ? [...have, ...r.msgs] : r.from === 0 ? r.msgs : have }; });
  }, []);
  useEffect(() => { setErr(""); setFar(false); stick.current = true; if (id) { mem("rr-chatp-last", id); load(); } }, [id, load]);
  // nhớ phiên mở gần nhất của từng dự án; vào dự án (?auto=1) thì tự mở phiên đó, không còn thì phiên mới nhất của dự án, chưa có phiên nào thì để ô chat mới
  useEffect(() => { if (C && C.pid) mem("rr-chatp-last-" + C.pid, C.id); }, [C && C.id, C && C.pid]);
  const autoPj = sp.get("auto") === "1";
  useEffect(() => {
    if (!autoPj || !list) return;
    const pj = pjUrl || "", mine = list.filter(s => !pj || s.pid === pj), last = mem("rr-chatp-last-" + pj);
    const pickS = mine.find(s => s.id === last) || [...mine].sort((a, b) => (b.t || 0) - (a.t || 0))[0];
    nav("/chat?pj=" + encodeURIComponent(pj) + (pickS ? "&c=" + pickS.id : ""), { replace: true });
  }, [autoPj, list, pjUrl]);
  usePoll(load, C && C.busy ? 700 : 5000, !!id);
  usePoll(loadList, 4000);
  const busy = !!(C && C.busy), was = useRef(false);
  useEffect(() => { if (was.current !== busy) loadList(); was.current = busy; }, [busy]);

  // Bản nháp giữ riêng từng phiên
  useEffect(() => { setText(mem("rr-chatp-d-" + id) || ""); setFiles([]); setPane(p => p && (p.cam || p.play || p.out || p.bia || p.bai || p.vo) ? { vo: p.vo, cam: p.cam, play: p.play, out: p.out, bia: p.bia, bai: p.bai } : null); setMenu(false); setRen(null); setSide(false); }, [id]);
  useEffect(() => { if (matchMedia("(pointer:fine)").matches && ta.current) ta.current.focus(); }, [id, loc.key]);
  const type = v => { setText(v); mem("rr-chatp-d-" + id, v); };
  useEffect(() => { const e = ta.current; if (e) { e.style.height = "auto"; e.style.height = Math.min(260, e.scrollHeight) + "px"; } }, [text]);
  useEffect(() => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [conv, files.length]);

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
  const attach = m => { setFiles(x => x.some(f => f.take === m.id) ? x : [...x, { key: m.id, take: m.id, name: "Video vừa quay", dur: m.dur, cams: m.cams, size: 0 }]); setTimeout(() => ta.current && ta.current.focus(), 50); };
  const prefill = t => { if (matchMedia("(max-width:1000px)").matches) setPane(null); type(text.trim() ? text + "\n" + t : t); setTimeout(() => ta.current && ta.current.focus(), 50); };
  const textR = useRef(""); textR.current = text;
  const V = useVoice(t => { const x = textR.current.trimEnd(); type(x ? x + (x.includes("\n") ? "\n" : " ") + t : t); setTimeout(() => { const e = ta.current; if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } }, 50); }, recBusy);
  const vR = useRef(null); vR.current = V;
  const up = files.some(f => f.up), can = (text.trim() || files.length) && !up && !sending;
  const send = async () => {
    if (!can) return;
    setSending(true); stick.current = true;
    const r = await api("/api/chat_send", { id, text, pid: pjs || proj, model, files: files.filter(f => f.id).map(f => f.id), takes: files.filter(f => f.take).map(f => f.take), adopt: id ? [] : made.current });
    setSending(false);
    if (r.error) return toast(r.error, { err: true });
    type(""); setFiles([]); if (!id) made.current = [];
    if (r.id !== id) nav("/chat?c=" + r.id); else load();
    loadList();
  };
  const stop = async () => { const r = await api("/api/chat_stop?id=" + id, true); if (r.error) toast(r.error, { err: true }); load(); };
  const edit = async d => { const r = await api("/api/chat_edit", { id, ...d }); if (r.error) return toast(r.error, { err: true }); setConv(c => c && ({ ...c, ...d })); loadList(); load(); };
  const dragOn = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files");

  // Dòng phụ của phiên (21/12/2026): nói việc cần anh thay cho số tin. Nhớ trên máy này đã đọc tới đâu, tin mới hơn mốc đó là "Có trả lời mới"
  const [seen, setSeen] = useState(() => { try { const x = JSON.parse(mem("rr-chatp-seen") || ""); if (x.base) return x; } catch { /* lần đầu */ } const x = { base: Date.now() / 1000, m: {} }; mem("rr-chatp-seen", JSON.stringify(x)); return x; });
  const docToi = ((list || []).find(s => s.id === id) || {}).t || 0;
  useEffect(() => { if (id && docToi) setSeen(x => { if ((x.m[id] || 0) >= docToi) return x; const y = { ...x, m: { ...x.m, [id]: docToi } }; mem("rr-chatp-seen", JSON.stringify(y)); return y; }); }, [id, docToi]);
  const viec = s => s.busy ? "" : s.cho ? `${s.cho} bài chờ duyệt` : s.id !== id && s.t > (seen.m[s.id] || seen.base) ? (s.err ? "Bị dừng, cần xem" : "Có trả lời mới") : "";
  // Trong 1 dự án: "Dự án này | Mọi dự án" chỉ đổi danh sách, thanh bên đứng yên. Mở phiên của dự án khác thì cả thanh bên chuyển theo dự án đó
  const [moi, setMoi] = useState(false), loc1 = moi ? "" : pjs;
  useEffect(() => { setMoi(false); }, [pjs]);
  const moPhien = s => { nav("/chat?" + (pjs ? "pj=" + encodeURIComponent(s.pid || pjs) + "&" : "") + "c=" + s.id); setSide(false); };
  useEffect(() => { if (C && pjs && C.pid && C.pid !== pjs && (projects || []).some(p => p.id === C.pid)) nav("/chat?pj=" + encodeURIComponent(C.pid) + "&c=" + C.id, { replace: true }); }, [C && C.id, C && C.pid, pjs, projects]);
  const inPj = (list || []).filter(s => !loc1 || s.pid === loc1), auto = inPj.filter(s => s.src === "auto"), shown = inPj.filter(s => tab === "arch" || q || (s.src === "auto") === (tab === "auto"));
  // Nhóm theo việc cần anh (24/12/2026): Cần anh → Đang làm → Đã ghim → Gần đây (hôm nay, hôm qua, tối thiểu 8 dòng) → Trước đó (gập). Tìm kiếm và Lưu trữ vẫn xếp theo ngày.
  // "Cần anh" chỉ lấy phiên trong 2 ngày. Phiên đang mở giữ nguyên nhóm cũ để danh sách không nhảy ngay lúc anh bấm vào.
  const [cu, setCu] = useState(false), nhomR = useRef({}), theoNgay = tab === "arch" || !!q, ngay = Date.now() / 1000 - 86400;
  const nhom = s => { let g = s.busy ? "lam" : canAnh(s) || (moiDay(s) && !s.xong && viec(s)) ? "can" : s.pin ? "ghim" : s.t > ngay - 6 * 86400 ? "gan" : "cu"; if (s.id !== id) nhomR.current[s.id] = g; else if (g !== "lam" && s.t > ngay && nhomR.current[s.id] === "can") g = "can"; return g; };
  const groups = [];
  if (theoNgay) for (const s of shown) { const g = s.pin ? "Đã ghim" : day(s.t), l = groups[groups.length - 1]; if (l && l[1] === g) l[2].push(s); else groups.push([g, g, [s]]); }
  else { const o = { can: [], lam: [], ghim: [], gan: [], cu: [] }; for (const s of shown) o[nhom(s)].push(s); const giu = Math.max(8, o.gan.filter(s => ["Hôm nay", "Hôm qua"].includes(day(s.t))).length); o.cu = [...o.gan.splice(giu), ...o.cu]; for (const [k, l] of [["can", "Cần bạn"], ["lam", "Đang làm"], ["ghim", "Đã ghim"], ["gan", "Gần đây"], ["cu", "Trước đó"]]) if (o[k].length) groups.push([k, l, o[k]]); }
  const xong = async s => { nhomR.current[s.id] = "gan"; setList(l => l && l.map(x => x.id === s.id ? { ...x, can: "", xong: true } : x)); setSeen(x => { const y = { ...x, m: { ...x.m, [s.id]: s.t } }; mem("rr-chatp-seen", JSON.stringify(y)); return y; }); const r = await api("/api/chat_edit", { id: s.id, xong: 1 }); if (r.error) toast(r.error, { err: true }); loadList(); dispatchEvent(new Event("rr-phien")); };
  const dongPhu = (s, k) => s.hit || (s.busy ? s.viec || "Đang trả lời" : k === "can" ? <em>{s.can || viec(s)}</em> : viec(s) ? <><em>{viec(s)}</em>{s.viec && " · " + s.viec}</> : s.viec || `${s.n} tin`);
  const pname = p => ((projects || []).find(x => x.id === p) || {}).name || p;
  const live = (C && C.live) || { blocks: [], partial: "" };
  // Thanh làm việc + các bản đã xuất của phiên
  const cut = (C && C.cut) || "", [outs, setOuts] = useState(null), cutR = useRef(cut); cutR.current = cut;
  const loadOuts = useCallback(async () => { const c = cutR.current; if (!c) return; const r = await api("/api/chat_out?c=" + c); if (c === cutR.current && r.list) setOuts(r); }, []);
  const running = !!(outs && outs.render.st === "run"), ran = useRef("");
  useEffect(() => { setOuts(null); ran.current = ""; loadOuts(); }, [cut]);
  usePoll(loadOuts, running ? 1500 : 5000, !!cut);
  useEffect(() => { if (running) ran.current = cut; else if (ran.current === cut && outs && cut) { ran.current = ""; outs.render.st === "ok" ? toast("Xuất xong, video đã vào Chờ đăng") : toast(outs.render.msg || "Xuất lỗi", { err: true }); } }, [running, outs]);
  // Claude vừa đưa bài vào khay thì mở sẵn tab Bài đăng (không cướp chỗ khi anh đang mở tab khác)
  const kn = useRef(null), kitN = C && C.kit ? C.kit.n : 0;
  useEffect(() => { const k = kn.current; if (C && k && k.id === C.id && kitN > k.n && !pane && matchMedia("(min-width:1001px)").matches) setPane({ bai: true }); kn.current = C ? { id: C.id, n: kitN } : null; }, [C && C.id, kitN]);
  const tab2 = tabOf(pane);
  const bar = top => <Bar top={top} pane={pane} setPane={setPane} cut={cut} has={!!C} lock={recBusy} outs={outs} kit={C && C.kit} onStudio={() => nav("/remotion?chat=" + cut)} />;
  // Ngăn chưa dùng được vẫn mở, và nói rõ bước kế tiếp thay vì khoá nút (21/12/2026)
  const veChat = () => { if (matchMedia("(max-width:1000px)").matches) setPane(null); setTimeout(() => ta.current && ta.current.focus(), 50); };
  const quay = () => setPane({ cam: false });
  useEffect(() => { const f = () => setPane({ cam: true }); addEventListener("rr-quay", f); return () => removeEventListener("rr-quay", f); }, []);   // khay: Quay theo kịch bản
  const trong = !pane ? null : ["bia", "bai", "thu", "vo"].includes(tab2) && !C ? (id ? { h: "Đang mở phiên…" } : { h: "Chưa có phiên chat", p: `${TABS.find(t => t[0] === tab2)[1]} được lưu theo từng phiên. Gửi tin đầu tiên là dùng được.`, nut: [["Gõ tin đầu tiên", veChat]] })
    : ["play", "out"].includes(tab2) && !cut ? (id && !C ? { h: "Đang mở phiên…" } : { h: tab2 === "play" ? "Chưa có bản dựng" : "Chưa xuất video nào", p: "Chọn ☆ video đã quay rồi gửi vào Remotion. " + (tab2 === "play" ? "Bản dựng sẽ hiện ở đây để bạn xem và góp ý." : "Dựng xong, xuất ra thì file nằm ở đây."), nut: [["Mở Video đã quay", quay]] }) : null;
  const keyR = useRef(null); keyR.current = e => { if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || recBusy) return; if (e.code === "KeyV") { e.preventDefault(); if (!e.repeat) vR.current.toggle(); return; } const i = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8"].indexOf(e.code); if (i < 0) return; e.preventDefault(); setPane(TABS[i][2]); };
  // Esc đóng ngăn đang mở, nhưng là nấc cuối: menu, hộp thoại, bài đang mở trong khay, ô đang gõ trong ngăn được nhận Esc trước. Đang thu thì không đóng.
  // Nghe ở window (sau mọi nút nghe ở document); lớp phủ phải ghi nhận từ lúc phím vừa xuống vì tới đây nó đã tự đóng rồi.
  const escR = useRef(null); escR.current = e => {
    if (!pane || recBusy || V.st || e.defaultPrevented || e.isComposing || e.repeat || document.fullscreenElement) return;
    const g = e.target.closest && e.target.closest(".wk :is(input,textarea,select,[contenteditable])");
    if (g) return g.blur();
    setPane(null);
  };
  useEffect(() => {
    let phu = false;
    const xuong = e => { if (e.key === "Escape") phu = !!document.querySelector("dialog[open],[role=dialog],[role=menu],#rc.open,#rr-side.open"); };
    const f = e => { if (e.key === "Escape" && !phu) setTimeout(() => escR.current(e)); };   // chờ khay bài (Kit.jsx, cũng nghe ở window) nhận phím xong
    addEventListener("keydown", xuong, true); addEventListener("keydown", f);
    return () => { removeEventListener("keydown", xuong, true); removeEventListener("keydown", f); };
  }, []);
  useEffect(() => { const f = e => keyR.current(e); document.addEventListener("keydown", f); return () => document.removeEventListener("keydown", f); }, []);

  const S = useSlash(text, type, ta);
  const composer = <div className="comp">
    {C && C.queue.length > 0 && <div className="queue">{C.queue.map(x => <div key={x.id}><span>Chờ gửi</span><b>{x.text || x.files.map(f => f.name).join(", ")}</b><button type="button" aria-label="Bỏ tin chờ" onClick={() => edit({ unqueue: x.id })}>×</button></div>)}</div>}
    {far && <button type="button" className="toend" aria-label="Về tin mới nhất" title="Về tin mới nhất" onClick={() => { stick.current = true; const b = box.current; b.scrollTo({ top: b.scrollHeight, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); }}><Ic k="down" /></button>}
    <div className="box">
      <SlashMenu s={S} />
      {files.length > 0 && <Files list={files} onDel={f => setFiles(x => x.filter(y => y.key !== f.key))} />}
      <textarea ref={ta} rows={1} value={text} aria-label="Tin nhắn" placeholder={busy ? `Nhắn thêm, ${NAME[aiOf(C.model)]} xong lượt này sẽ đọc` : "Gõ, nói, hoặc kéo ảnh vào đây"}
        onChange={e => type(e.target.value)}
        onPaste={e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } }}
        {...S.aria} onBlur={S.blur} onFocus={S.focus}
        onKeyDown={e => { if (S.key(e)) return; if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
      {V.st && V.st !== "mo" ? <VoiceBar v={V} /> : <div className="bar">
        <button type="button" className="att" title="Gắn ảnh hoặc file" aria-label="Gắn ảnh hoặc file" onClick={() => pick.current.click()}><Icon k="plus" /></button>
        <button type="button" className="att sl" title="Chọn skill (gõ /)" aria-label="Chọn skill" onMouseDown={e => e.preventDefault()} onClick={S.open}>/</button>
        <input ref={pick} type="file" multiple hidden onChange={e => { add(e.target.files); e.target.value = ""; }} />
        {!id ? !pjs && <ProjectSelect value={proj} onChange={v => { setProj(v); mem("rr-chatp-pid", v); }} />
          : C && C.pid && C.pid !== pjs ? <span className="pj" title="Dự án của phiên này"><Av id={C.pid} name={pname(C.pid)} /><span>{pname(C.pid)}</span></span> : null}
        <ModelSelect value={id ? (C ? C.model : "") : model} onChange={v => { if (id) edit({ model: v }); else { setModel(v); mem("rr-chatp-model", v); } }} />
        <span className="sp" />
        <Mic v={V} lock={recBusy} />
        {busy && <button type="button" className="stop" onClick={stop}>■ Dừng</button>}
        <button type="button" className="go" disabled={!can} title="Gửi (Enter)" aria-label="Gửi" onClick={send}>↑</button>
      </div>}
    </div>
  </div>;

  return <Again.Provider value={prefill}><OpenTake.Provider value={openTake}><div className={"pg-chat" + (side ? " side" : "") + (pane ? " wp" : "")}
    onDragEnter={e => { if (dragOn(e)) { e.preventDefault(); dragN.current++; setDrag(true); } }}
    onDragOver={e => { if (dragOn(e)) e.preventDefault(); }}
    onDragLeave={e => { if (dragOn(e) && --dragN.current <= 0) { dragN.current = 0; setDrag(false); } }}
    onDrop={e => { if (dragOn(e)) { e.preventDefault(); dragN.current = 0; setDrag(false); add(e.dataTransfer.files); } }}>
    <aside className="ses">
      <button type="button" className="new" onClick={() => nav("/chat")}><Icon k="plus" />New session chat</button>
      <input type="search" value={q} aria-label="Tìm trong các phiên" placeholder="Tìm trong các phiên" onChange={e => setQ(e.target.value)} />
      {pjs && <div className="tabs pv" role="group" aria-label="Phạm vi">{[[false, "Dự án này"], [true, "Mọi dự án"]].map(([k, l]) => <button key={l} type="button" aria-pressed={moi === k} onClick={() => setMoi(k)}>{l}</button>)}</div>}
      <div className="ls">
        {groups.map(([k, l, it]) => <section key={k + l} className={"g-" + k}>{k === "cu" ? <h3><button type="button" aria-expanded={cu} onClick={() => setCu(!cu)}>{l} ({it.length})<Ic k="down" /></button></h3> : <h3>{l}{k === "can" && ` (${it.length})`}</h3>}
          {(k !== "cu" || cu || it.some(s => s.id === id)) && it.map(s => <div key={s.id} className={"s" + (s.id === id ? " on" : "")}>
            <button type="button" className="mo" aria-current={s.id === id || undefined} title={s.title} onClick={() => moPhien(s)}>
              <b>{s.busy && <span className="spin" />}{!loc1 && (s.pid ? <Av id={s.pid} name={pname(s.pid)} /> : <span className="rr-av kg" title="Chưa có dự án">–</span>)}<span>{s.title.replace(/^\[[^\]]*\]\s*/, "").replace(/^[[\-\s]+/, "")}</span><time>{hhmm(s.t).split(" ")[0]}</time></b>
              <small>{dongPhu(s, k)}</small></button>
            {k === "can" && <button type="button" className="xg" title="Xong rồi, đưa ra khỏi Cần bạn" aria-label={"Xong: " + s.title} onClick={() => xong(s)}>✓</button>}</div>)}</section>)}
        {list && !shown.length && <p className="none">{q ? "Không có phiên nào khớp." : tab === "arch" ? "Chưa lưu trữ phiên nào." : tab === "auto" ? "Chưa có phiên sửa video nào." : loc1 ? "Dự án này chưa có phiên nào. Gõ ở khung bên phải để mở phiên đầu tiên." : "Chưa có phiên nào."}</p>}
      </div>
      <div className="tabs duoi">{[["me", "Của bạn"], ["auto", "Sửa video"], ["arch", "Lưu trữ"]].map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{k === "auto" && auto.some(s => s.busy) ? " ●" : ""}</button>)}</div>
    </aside>
    <div className="dim" onClick={() => setSide(false)} />
    <main>
      <header>
        <button type="button" className="mb" aria-label="Danh sách phiên" onClick={() => setSide(true)}><Icon k="menu" /></button>
        {C ? ren != null ? <input autoFocus className="ren" aria-label="Tên phiên" value={ren} onChange={e => setRen(e.target.value)} onBlur={() => { if (ren.trim() && ren !== C.title) edit({ title: ren.trim() }); setRen(null); }} onKeyDown={e => { if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") { e.stopPropagation(); setRen(null); } }} />
          : <h1 title={`${C.pid ? pname(C.pid) : "Chưa có dự án"} · ${C.title}\nBấm đúp để đổi tên`} onDoubleClick={() => setRen(C.title)}><i>{C.pid ? pname(C.pid) : "Chưa có dự án"}</i>{C.title}</h1> : <h1>{id ? "" : "Phiên mới"}</h1>}
        {bar(true)}
        <button type="button" className="hb" aria-label="Làm cấu trúc dự án" title="Nhờ AI làm cấu trúc dự án" onClick={() => prefill(`Đọc toàn bộ ${(C ? C.pid : pjs || proj) ? `dự án ${pname(C ? C.pid : pjs || proj)}` : "các dự án"} rồi làm cấu trúc dự án cho mình: đang có gì, nằm ở đâu, tới bước nào, chỗ nào trùng hoặc thiếu, và cây thư mục em đề xuất.`)}><Ic k="dir" /></button>
        {C && <div className="mn" onKeyDown={e => { if (e.key === "Escape" && menu) { e.stopPropagation(); setMenu(false); } }}><button type="button" aria-label="Tuỳ chọn phiên" title="Đổi tên, ghim, lưu trữ" aria-expanded={menu} onClick={() => setMenu(m => !m)}>⋯</button>
          {menu && <><div className="mx" onClick={() => setMenu(false)} /><div className="pop" onClick={() => setMenu(false)}>
            <button type="button" onClick={() => setRen(C.title)}><Ic k="ten" />Đổi tên</button>
            <button type="button" onClick={() => edit({ pin: !C.pin })}><Ic k="ghim" />{C.pin ? "Bỏ ghim" : "Ghim lên đầu"}</button>
            {C.claude && <button type="button" onClick={() => copy(`cd '${C.cwd}' && claude --resume ${C.sid}`, "Đã chép lệnh, dán vào Terminal để mở tiếp phiên này")} title="Chép lệnh mở tiếp phiên này trong Terminal"><Ic k="lenh" />Chép lệnh Terminal</button>}
            <button type="button" onClick={() => edit({ arch: !C.arch })}><Ic k="kho" />{C.arch ? "Bỏ lưu trữ" : "Lưu trữ"}</button>
          </div></>}</div>}
      </header>
      {!id ? <div className="hello"><h2>Bạn cần làm gì?</h2>{composer}<HoSo pid={pjs || proj} onHoi={prefill} /><div className="goi">{GOI.map(([l, t]) => <button key={l} type="button" onClick={() => prefill(t)}>{l}</button>)}</div></div> : <>
        <div className="log" ref={box} onScroll={e => { const b = e.currentTarget, d = b.scrollHeight - b.scrollTop - b.clientHeight; stick.current = d < 80; setFar(d > 400); }}>
          <div className="col">
            {err && <p className="none">{err}</p>}
            {C && C.msgs.map((m, i) => <Msg key={i} m={m} />)}
            {busy && <div className="msg ai"><Blocks blocks={live.blocks} partial={live.partial} live />
              {!live.partial && (live.blocks[live.blocks.length - 1] || {}).k !== "tool" && <div className="wait"><span className="spin" />{NAME[aiOf(C.model)]} đang nghĩ…</div>}</div>}
          </div>
        </div>
        {composer}</>}
      {drag && <div className="drop">Thả vào để gắn vào tin nhắn</div>}
    </main>
    {pane && <aside className="wk">{bar(false)}
    {trong && <section className="rec" tabIndex={-1}><Trong k={tab2} {...trong} /></section>}
    {tab2 === "play" && !trong && <Suspense fallback={<section className="rec pv"><p className="none">Đang mở bản dựng…</p></section>}><PlayPanel key={cut} cid={cut} onQuay={quay} onExport={() => { loadOuts(); setPane({ out: true }); }}
      onNote={t => { type((text.trim() ? text.trimEnd() + "\n" : "") + t); setTimeout(() => { const e = ta.current; if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } }, 30); }} /></Suspense>}
    {tab2 === "bia" && C && <Bia key={cut || C.id} pid={C.pid} cid={cut || C.id} onPicked={loadOuts}
      onAsk={() => prefill(`Viết 5 title hook cho ảnh bìa reel 1 phút của phiên này (đúng điều reel trả lời, tối đa 7 chữ, 2–3 dòng), chọn mặt hợp cảm xúc từng câu, rồi thêm vào tab Ảnh bìa bằng lệnh: .venv-vi/bin/python tools/bia1p.py them ${cut || C.id} "DÒNG 1 / [CỤM NHẤN]" <mặt>. Chạy tools/bia1p.py ds để xem tên mặt. Không tự chọn bìa, để mình chọn.`)} />}
    {tab2 === "bai" && C && <Kit key={C.id} cid={C.id} kit={C.kit} busy={busy} onSent={load} onAsk={prefill} />}
    {tab2 === "thu" && C && <Thu key={C.id} cid={C.id} onAsk={prefill} />}
    {tab2 === "vo" && C && <Vo key={C.id} cid={C.id} onBusy={setRecBusy} onAsk={prefill} />}
    {tab2 === "out" && !trong && <Outs key={cut} cid={cut} data={outs} setData={setOuts} onPlay={() => setPane({ play: true })} />}
    {(tab2 === "cam" || tab2 === "vid") && <RecPanel cid={id} cam={pane.cam} openId={pane.id} attached={files.filter(f => f.take).map(f => f.take)} onBusy={setRecBusy} onCam={() => setPane({ cam: true })} onClose={() => setPane(null)}
      onSent={(c, open) => { if (open) nav("/remotion?chat=" + c); else { made.current = []; nav("/chat?c=" + c); loadList(); } }} onMade={t => { if (!cur.current) made.current.push(t); }} onAttach={attach} onGone={t => setFiles(x => x.filter(f => f.take !== t))} />}</aside>}
  </div></OpenTake.Provider></Again.Provider>;
}

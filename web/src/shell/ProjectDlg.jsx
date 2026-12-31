// Quản lý dự án ngay trên thanh bên (21/12/2026, thay trang /app/projects): hộp Dự án mới, hộp Cài đặt, hộp Đã cất / đã xoá, và menu ⋯ của từng dự án.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { api, mem } from "../lib/api.js";
import { useApp } from "../lib/app.jsx";
import { NAV, pageUrl } from "../lib/terms.js";
import { toast, ask } from "../lib/toast.js";
import { enterUrl } from "./focus.js";
import Icon from "./icons.jsx";
import "./projects.css";

export const MAIN = "kenh-cua-toi";   // dự án mặc định của máy chủ (tools/project.py DEFAULT): không cất, không xoá
let openG = () => {};
export const openNewProject = () => openG({ v: "new" });
export const openProjectCfg = id => openG({ v: "cfg", id });
export const openProjectBin = () => openG({ v: "bin" });

const slugify = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30).replace(/-$/, "");
// định dạng nội dung: khai ở tools/formats.py; tên ngắn lấy theo thanh bên (NAV)
const MODES0 = { reels: ["🎬", "Video ngắn", ""], posts: ["🖼", "Bài đăng", ""], long: ["📺", "Video dài", ""] };
const DEF_PLACEHOLDER = "dán khoá API vào đây (xi-api-key)";

// đi tới một đường dẫn của pageUrl: trang React đi trong app, trang cũ tải trang
function useGoto() {
  const nav = useNavigate();
  return url => url.startsWith("/app/") ? nav(url.slice(4)) : (location.href = url);
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const post = path => api(path, true);
// dự án đang mở mà bị cất / xoá: về Trang chủ, nhớ dự án mặc định
const leave = id => { let last = ""; try { last = localStorage.getItem("rr-last-p") || ""; } catch { /* bỏ qua */ }
  if (new URLSearchParams(location.search).get("p") === id || last === id) { mem("rr-last-p", MAIN); goHome(); } };
let goHome = () => {};

export async function hideProject(p, refresh) {
  if (!(await ask({ title: `Cất dự án ${p.name}?`, html: "<p>Dự án ẩn khỏi thanh bên và ngừng quét đối thủ. Thư mục, video, lịch đăng giữ nguyên.</p>", yes: "Cất" }))) return false;
  const r = await post("/api/project_hide?on=1&p=" + encodeURIComponent(p.id));
  if (r.error) { toast(r.error, { err: true }); return false; }
  leave(p.id); refresh();
  toast(`Đã cất ${p.name}`, { action: ["Mở lại", async () => { await post("/api/project_hide?on=0&p=" + encodeURIComponent(p.id)); refresh(); }] });
  return true;
}
export async function removeProject(p, refresh) {
  const v = await ask({ title: `Xoá dự án ${p.name}?`, html: `<p>Cả thư mục dự án chuyển vào thùng rác, khôi phục được ở mục Đã cất, đã xoá.</p><p>Gõ <b>${esc(p.id)}</b> để xác nhận.</p>`, input: "", placeholder: p.id, yes: "Xoá", danger: true });
  if (v === null || v === undefined || v === false) return false;
  if (String(v).trim() !== p.id) { toast("Mã chưa khớp, dự án vẫn còn nguyên"); return false; }
  const r = await post("/api/project_del?p=" + encodeURIComponent(p.id));
  if (r.error) { toast(r.error, { err: true }); return false; }
  leave(p.id); refresh(); toast(`Đã xoá ${p.name}, khôi phục được ở Đã cất, đã xoá`);
  return true;
}

// nút ⋯ cạnh tên dự án
// p = dự án (Trang chủ: không có). more = lệnh của thanh bên ghép cuối menu: [icon, chữ, phím, hàm]
export function ProjectMenu({ p, more = [] }) {
  const { refresh } = useApp(), [at, setAt] = useState(null), btn = useRef(null), box = useRef(null);
  const close = back => { setAt(null); if (back && btn.current) btn.current.focus(); };
  useEffect(() => {
    if (!at) return;
    const first = box.current && box.current.querySelector("button"); if (first) first.focus();
    const k = e => { if (e.key === "Escape") { e.stopPropagation(); close(true); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const L = [...box.current.querySelectorAll("button:not(:disabled)")], i = L.indexOf(document.activeElement); L[(i + (e.key === "ArrowDown" ? 1 : -1) + L.length) % L.length].focus(); } };
    const sc = () => close();
    document.addEventListener("keydown", k, true); addEventListener("resize", sc);
    return () => { document.removeEventListener("keydown", k, true); removeEventListener("resize", sc); };
  }, [at]);
  const show = () => { const r = btn.current.getBoundingClientRect(); setAt({ left: Math.max(8, Math.min(r.left, innerWidth - 218)), top: r.bottom + 214 > innerHeight ? r.top - 210 : r.bottom + 4 }); };
  const run = f => () => { close(); f(); };
  const folder = async () => { const r = await post("/api/folder_open?p=" + encodeURIComponent(p.id)); if (r.error) toast(r.error, { err: true }); };
  const logo = () => { const i = document.createElement("input"); i.type = "file"; i.accept = "image/png,image/jpeg,image/webp";
    i.onchange = async () => { const f = i.files[0]; if (!f) return; const r = await api("/api/logo_set?p=" + encodeURIComponent(p.id), f); if (r.error) return toast(r.error, { err: true }); refresh(); toast("Đã đổi logo " + p.name); };
    i.click(); };
  const main = !!p && p.id === MAIN, why = main ? "Dự án mặc định, không cất hay xoá được" : undefined;
  const say = more.length ? "Tuỳ chọn" : "Quản lý " + p.name;
  return <>
    <button ref={btn} type="button" className={"rr-pjf" + (at ? " on" : "")} title={say} aria-label={say} aria-haspopup="menu" aria-expanded={!!at} onClick={() => at ? close() : show()}><Icon k="more" /></button>
    {at && createPortal(<><div className="rr-pmx" onClick={() => close()} />
      <div ref={box} className="rr-pm" role="menu" aria-label={say} style={at}>
        {p && <>
        <button type="button" role="menuitem" onClick={run(folder)}><Icon k="folder" />Mở thư mục</button>
        <button type="button" role="menuitem" onClick={run(() => openProjectCfg(p.id))}><Icon k="gear" />Đổi tên, cài đặt</button>
        <button type="button" role="menuitem" onClick={run(logo)}><Icon k="posts" />{p.logo ? "Đổi logo" : "Thêm logo"}</button>
        <button type="button" role="menuitem" disabled={main} title={why} onClick={run(() => hideProject(p, refresh))}><Icon k="box" />Cất dự án</button>
        <button type="button" role="menuitem" className="bad" disabled={main} title={why} onClick={run(() => removeProject(p, refresh))}><Icon k="trash" />Xoá dự án</button>
        </>}
        {p && more.length > 0 && <hr />}
        {more.map(([ic, l, kb, f]) => <button key={l} type="button" role="menuitem" onClick={run(f)}><Icon k={ic} />{l}<kbd>{kb}</kbd></button>)}
      </div></>, document.body)}
  </>;
}

// các hộp dùng chung, gắn 1 lần ở Layout
export default function ProjectDialogs() {
  const { projects, flows, refresh } = useApp(), nav = useNavigate();
  const [o, setO] = useState(null), PROJECTS = projects || [];
  openG = x => setO({ ...x, seq: Date.now() }); goHome = () => nav("/home");
  const close = useCallback(() => setO(null), []);
  if (!o) return null;
  const MODES = flows && flows.all ? Object.fromEntries(flows.all.map(x => [x.id, [x.icon, (NAV[(x.nav || [])[0]] || [])[1] || x.name, x.desc || x.name]])) : MODES0;
  return createPortal(<div className="pg-projects pj-host">
    {o.v === "new" && <NewDlg PROJECTS={PROJECTS} onClose={close} refresh={refresh} />}
    {o.v === "cfg" && <CfgDlg key={o.seq} pid={o.id} PROJECTS={PROJECTS} MODES={MODES} refresh={refresh} onClose={close} />}
    {o.v === "bin" && <BinDlg refresh={refresh} onClose={close} />}
  </div>, document.body);
}

// dự án đã cất + đã xoá: mở lại / khôi phục
function BinDlg({ refresh, onClose }) {
  const { pjOff } = useApp(), [busy, setBusy] = useState("");
  useEffect(() => { const k = e => { if (e.key === "Escape") onClose(); }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [onClose]);
  const act = async (id, path, say) => { setBusy(id); const r = await post(path); setBusy(""); if (r.error) return toast(r.error, { err: true }); toast(say); refresh(); };
  const { cat = [], trash = [] } = pjOff || {};
  return <div className="dlg open" onClick={e => { if (e.target === e.currentTarget) onClose(); }}><div className="box" role="dialog" aria-label="Dự án đã cất, đã xoá">
    <h2>Đã cất, đã xoá <button className="x" aria-label="Đóng" onClick={onClose}>×</button></h2>
    {!cat.length && !trash.length && <div className="meta">Chưa cất hay xoá dự án nào.</div>}
    {cat.length > 0 && <div className="bin"><h3>Đã cất</h3>{cat.map(p => <div key={p.id}><span>{p.name}</span><button className="btn ghost" disabled={!!busy} onClick={() => act(p.id, "/api/project_hide?on=0&p=" + encodeURIComponent(p.id), "Đã mở lại " + p.name)}>Mở lại</button></div>)}</div>}
    {trash.length > 0 && <div className="bin"><h3>Đã xoá</h3>{trash.map(p => <div key={p.f}><span>{p.name}<small>{p.t ? "xoá ngày " + new Date(p.t * 1000).toLocaleDateString("vi-VN") : ""}</small></span><button className="btn ghost" disabled={!!busy} onClick={() => act(p.f, "/api/project_restore?f=" + encodeURIComponent(p.f), "Đã khôi phục " + p.name)}>Khôi phục</button></div>)}</div>}
  </div></div>;
}

// ---- tạo dự án (25/12/2026 làm lại: bản cũ 10 ô nhập, lưới hình vỡ vì trùng class .pick của shell/pick.css).
// Chỉ hỏi thứ cần để có dự án. Bộ nhận diện nạp ở trang Bộ nhận diện, định dạng ít dùng bật ở Cài đặt.
const KIND = [["reels", "Video ngắn"], ["posts", "Bài ảnh"], ["long", "Video dài"], ["talk", "Nói trước máy"]];   // mã định dạng: tools/formats.py
function NewDlg({ PROJECTS, onClose, refresh }) {
  const goto = useGoto(), { pjOff } = useApp();
  const [name, setName] = useState(""), [desc, setDesc] = useState(""), [modes, setModes] = useState(["reels", "posts"]), [concept, setConcept] = useState("");
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { const k = e => { if (e.key === "Escape" && !busy) onClose(); }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [onClose, busy]);
  // mã thư mục tự sinh từ tên; tính cả dự án đã cất, đã xoá để không trùng và khôi phục được
  const used = new Set([...PROJECTS, ...((pjOff || {}).cat || []), ...((pjOff || {}).trash || [])].map(p => p.id));
  let id = slugify(name); if (id.length < 2) id = "du-an" + (id && "-" + id);
  const base = id.slice(0, 26).replace(/-$/, ""); for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  const ok = async e => {
    e.preventDefault(); if (busy || !name.trim()) return;
    if (!modes.length) return setErr("Chọn ít nhất một loại nội dung");
    setBusy(true); setErr("");
    const r = await api("/api/project_new", { name: name.trim(), id, desc: desc.trim(), modes, concept_from: concept });
    if (r.error || !r.id) { setBusy(false); return setErr(r.error || "Máy chủ chưa tạo được dự án, thử lại"); }
    refresh(); onClose(); goto(enterUrl(r.id));
    toast("Đã tạo " + name.trim(), { action: ["Thêm bộ nhận diện", () => goto(pageUrl("posts", r.id, "v=brand"))] });
  };
  return <div className="dlg open" onMouseDown={e => { if (e.target === e.currentTarget && !busy && !name && !desc) onClose(); }}><form className="box pjn" role="dialog" aria-modal="true" aria-labelledby="pjn-h" onSubmit={ok}>
    <h2 id="pjn-h">Dự án mới <button type="button" className="x" aria-label="Đóng" disabled={busy} onClick={onClose}>×</button></h2>
    <label>Tên dự án<input autoFocus maxLength={60} placeholder="Vd: Tài chính 1 phút" value={name} onChange={e => { setName(e.target.value); setErr(""); }} />
      {name.trim() && <small>Thư mục: {id}</small>}</label>
    <label>Làm về gì, cho ai (không bắt buộc)<input placeholder="Vd: Giải thích tiền bạc cho người mới đi làm" value={desc} onChange={e => setDesc(e.target.value)} /></label>
    <fieldset><legend>Loại nội dung</legend><div className="pjn-k">{KIND.map(([k, l]) => { const on = modes.includes(k);
      return <button type="button" key={k} aria-pressed={on} onClick={() => { setErr(""); setModes(on ? modes.filter(x => x !== k) : [...modes, k]); }}>{l}</button>; })}</div></fieldset>
    <label>Phong cách hình<select value={concept} onChange={e => setConcept(e.target.value)}>
      <option value="">Làm mới từ đầu</option>{(PROJECTS || []).map(p => <option key={p.id} value={p.id}>Giống {p.name}</option>)}</select></label>
    {err && <div className="err" role="alert">{err}</div>}
    <div className="pjn-f"><button type="button" className="btn ghost" disabled={busy} onClick={onClose}>Huỷ</button><button className="btn" disabled={busy || !name.trim()}>{busy ? "Đang tạo…" : "Tạo dự án"}</button></div>
  </form></div>;
}

// ---- quản lý dự án: Thông tin · Luật, Prompt, Skill · Xoá
const grp = f => f.startsWith("prompts/") ? "Prompt từng bước" : f.startsWith("skills/") ? "Skills" : "Chung";
function CfgDlg({ pid, PROJECTS, MODES, refresh, onClose }) {
  const [c, setC] = useState(null);
  const [tab, setTab] = useState("info");
  const [F, setF] = useState({});
  const [cmodes, setCmodes] = useState([]);
  const [err, setErr] = useState(""), [msg, setMsg] = useState("");
  const [hasKey, setHasKey] = useState(false), [keyPh, setKeyPh] = useState(DEF_PLACEHOLDER);
  const [tts, setTts] = useState(null);          // chữ riêng ở dòng nghe thử (đang đọc / lỗi); null = gợi ý theo máy đọc
  const [testing, setTesting] = useState(false), [audio, setAudio] = useState("");
  const [file, setFile] = useState(null), [ftext, setFtext] = useState(""), [fmsg, setFmsg] = useState(""), [fsave, setFsave] = useState(false);
  const dirty = useRef(false), audRef = useRef(null);

  useEffect(() => { loadCfg(); }, [pid]);   // eslint-disable-line react-hooks/exhaustive-deps
  useAutoPlay(audRef, audio);
  // nạp (lại) dự án vào hộp; then: việc làm tiếp sau khi nạp (vd mở lại file skill vừa tạo)
  function loadCfg(then) {
    return api(`/api/project?p=${encodeURIComponent(pid)}`).then(c => {
      if (c.error) { toast(c.error, { err: true }); return onClose(); }
      const vc = c.voice || {}, vo = c.voices || {};
      setC(c); setHasKey(!!c.el_key); setKeyPh(c.el_key ? `đã lưu (${c.el_key}) · gõ khoá mới để thay` : DEF_PLACEHOLDER);
      setCmodes((PROJECTS.find(p => p.id === c.id) || {}).modes || c.modes || []);
      setF({ name: c.name || "", channel: c.channel || "", desc: c.desc || "", concept: c.concept || "", bpm: c.bpm || 96, scan_n: c.scan_n || 40, scan_top: c.scan_top || 10, safe: c.safe || 100,
        market: c.market || "", music_default: c.music_default || "code", speaker: vc.speaker || "serena", instruct: vc.instruct || "", music: vc.music ?? 0.07,
        engine: ["elevenlabs", "omnivoice"].includes(vc.engine) ? vc.engine : "qwen", script: vc.script || "keep", el_voice: vc.el_voice || "", el_model: vc.el_model || "eleven_v3", el_key: "",
        ov_voice: vc.ov_voice || "female, young adult", elpick: (vo.elevenlabs_vi || []).some(x => x[0] === vc.el_voice) ? vc.el_voice : "", llm: c.llm });
      setFile(null); setFtext(""); setFmsg(""); setFsave(false); dirty.current = false;
      if (then) then();
    });
  }

  const close = useCallback(async () => {
    if (dirty.current && !(await ask({ title: "Đóng luôn?", html: "File đang sửa chưa lưu. Đóng luôn?", yes: "Đóng", danger: true }))) return;
    dirty.current = false; onClose();
  }, [onClose]);
  // Esc đóng hộp (trừ khi file đang sửa chưa lưu, như bản cũ); ⌘S lưu file đang mở
  const saveRef = useRef(null);
  useEffect(() => {
    const k = e => {
      if (e.key === "Escape" && !dirty.current && !document.querySelector(".rr-ask")) onClose();
      if ((e.metaKey || e.ctrlKey) && e.key === "s" && saveRef.current) { e.preventDefault(); saveRef.current(); }
    };
    document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k);
  }, [onClose]);

  if (!c) return null;
  const vo = c.voices || {}, set = k => e => setF(f => ({ ...f, [k]: e.target.value }));
  const setV = (k, v) => setF(f => ({ ...f, [k]: v }));
  // máy đọc: cảnh báo thiếu cài / thiếu khoá, gợi ý chi phí
  const e_ = F.engine, key = hasKey || F.el_key, vi = F.script === "vi";
  const warn = e_ === "elevenlabs" ? (key ? "" : "Chưa có khoá API: dán khoá rồi bấm Lưu.")
    : e_ === "omnivoice" ? (vo.has_omni ? "" : "Máy này chưa cài OmniVoice: chọn máy đọc khác.")
    : !vo.has_qwen ? "Máy này chưa cài Qwen3: chọn máy đọc khác." : vi ? "Qwen3 không đọc được tiếng Việt: đổi máy đọc sang OmniVoice hoặc ElevenLabs." : "";
  const hint = warn || (e_ === "elevenlabs" ? "Mỗi câu đọc mới tốn credit ElevenLabs; câu đã đọc được lưu lại, render lại không tính thêm. Giọng thư viện phải được thêm vào My Voices trong ElevenLabs trước."
    : e_ === "omnivoice" ? "Miễn phí, chạy trên máy này. Giọng clone đọc chậm hơn (khoảng 20 giây mỗi câu)." : "Miễn phí, chạy trên máy này. Đổi giọng rồi render lại là máy đọc lại.");
  const engSet = k => e => { setTts(null); set(k)(e); };

  const saveModes = async ms => {
    setCmodes(ms);
    const r = await api("/api/project_modes", { id: c.id, modes: ms });
    setMsg(r.error ? r.error : "Đã lưu định dạng"); try { localStorage.removeItem("rr-modes2-" + c.id); } catch {}
    refresh();
  };
  const body = () => ({ name: F.name, channel: F.channel, desc: F.desc, concept: F.concept, llm: F.llm, bpm: F.bpm, scan_n: F.scan_n, scan_top: F.scan_top, safe: F.safe, market: F.market, music_default: F.music_default, el_key: F.el_key,
    voice: { engine: F.engine, script: F.script, speaker: F.speaker, ov_voice: F.ov_voice, instruct: F.instruct, music: F.music, el_voice: F.el_voice.trim(), el_model: F.el_model.trim() || "eleven_v3" } });
  async function saveCfg() {
    const r = await api(`/api/project_save?p=${encodeURIComponent(c.id)}`, body());
    if (r.error) { setErr(r.error); return false; }
    if (F.el_key) { setHasKey(true); setV("el_key", ""); setKeyPh("đã lưu · gõ khoá mới để thay"); }
    setErr(""); setMsg("✓ đã lưu"); setC(x => ({ ...x, name: F.name })); setTts(null); refresh(); return true;
  }
  const test = async () => {
    if (!(await saveCfg())) return;
    setTesting(true); setTts({ text: "Đang đọc thử… (máy local mất 20–40 giây)" });
    const r = await api(`/api/voice_test?p=${encodeURIComponent(c.id)}`, {});
    setTesting(false);
    if (r.error) return setTts({ text: r.error, color: "var(--v-bad)" });
    setTts({ text: "✓ Đọc thử xong" }); setAudio(r.file + "?t=" + Date.now());
  };
  async function openFile(f, isNew) {
    if (dirty.current && !(await ask({ title: "Bỏ thay đổi?", html: "File đang sửa chưa lưu. Bỏ thay đổi?", yes: "Bỏ thay đổi", danger: true }))) return;
    setFile(f); dirty.current = !!isNew; setFmsg(isNew ? "file mới" : "");
    setFtext(isNew ? `# ${f.replace(/^skills\/|\.md$/g, "")}\n\n` : (await api(`/api/project_file?p=${encodeURIComponent(pid)}&f=${encodeURIComponent(f)}`)).text || "");
    setFsave(!!isNew);
  }
  const saveFile = async () => {
    const r = await api(`/api/project_file?p=${encodeURIComponent(c.id)}&f=${encodeURIComponent(file)}`, ftext);
    if (r.error) return setFmsg(r.error);
    dirty.current = false; setFsave(false); setFmsg("✓ đã lưu");
    if (!c.files.includes(file)) { const f = file; loadCfg(() => { setTab("files"); openFile(f); }); }   // skill mới: nạp lại danh sách file rồi mở lại đúng file
  };
  saveRef.current = fsave ? saveFile : null;
  const del = () => removeProject(c, refresh).then(ok => ok && onClose());
  const cat = () => hideProject(c, refresh).then(ok => ok && onClose());

  let last = "";
  return <div className="dlg open" id="dlg-cfg"><div className="box wide">
    <h2><span id="c-title">{c.name}</span> <span className="meta" id="c-id">{c.id}</span><button className="x" onClick={close}>×</button></h2>
    <div className="tabs" id="c-tabs">{[["info", "Thông tin"], ["files", "Luật · Prompt · Skill"], ["danger", "Cất · Xoá"]].map(([t, l]) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{l}</button>)}</div>
    <div className="pane" id="c-info" hidden={tab !== "info"} style={{ overflow: "auto", paddingRight: 6 }}>
      <div className="sec"><h3>1 · Dự án</h3>
        <div className="row"><label>Tên dự án<input value={F.name} onChange={set("name")} /></label><label>Tên kênh (hiện trên khung điện thoại)<input value={F.channel} onChange={set("channel")} /></label></div>
        <label>Mô tả ngắn<input value={F.desc} onChange={set("desc")} /></label>
        <div className="meta" style={{ marginTop: 8 }}>Định dạng nội dung (quyết định tab nào hiện ở thanh bên; bấm là lưu ngay)</div>
        <div className="modes" id="c-modes">{Object.entries(MODES).map(([k, m]) => <label key={k} title={m[2]}><input type="checkbox" checked={cmodes.includes(k)} onChange={e => saveModes(Object.keys(MODES).filter(x => x === k ? e.target.checked : cmodes.includes(x)))} /> {m[0]} {m[1]}</label>)}</div>
        <div className="row"><label>Quét đối thủ: số reel mới nhất xem mỗi kênh (10–300)<input type="number" min="10" max="300" step="10" value={F.scan_n} onChange={set("scan_n")} /></label>
          <label>Giữ lại và tải về mấy reel tốt nhất mỗi kênh (3–60)<input type="number" min="3" max="60" step="1" value={F.scan_top} onChange={set("scan_top")} /></label></div>
        <div className="hint">Mặc định 40 và 10. Số lớn hơn bắt được reel viral cũ nhưng quét lâu hơn và dễ bị Facebook chặn tạm.</div></div>
      <div className="sec"><h3>2 · Nội dung <span>máy đọc 2 ô này mỗi lần dựng reel</span></h3>
        <label>Phong cách hình / nhân vật<textarea rows={3} value={F.concept} onChange={set("concept")} /></label>
        <label>Người xem và ngôn ngữ trên hình (để trống = tiếng Việt)<textarea rows={2} value={F.market} onChange={set("market")} /></label></div>
      <div className="sec"><h3>3 · Âm thanh khi render</h3>
        <div className="row"><label>Mặc định<select value={F.music_default} onChange={set("music_default")}><option value="code">Nhạc nền + hiệu ứng (không giọng)</option><option value="voice">Có giọng đọc + nhạc nền nhỏ</option><option value="orig">Dùng lại âm thanh reel gốc</option><option value="none">Chỉ hiệu ứng, không nhạc</option></select></label>
          <label>Nhịp nhạc (BPM)<input type="number" min="60" max="160" step="1" value={F.bpm} onChange={set("bpm")} /></label>
          <label>Lề an toàn: thu khung còn bao nhiêu % (60–100, 100 = tắt)<input type="number" min="60" max="100" step="1" value={F.safe} onChange={set("safe")} /></label>
          <label>Độ to nhạc dưới giọng (0–0,5)<input type="number" min="0" max="0.5" step="0.01" value={F.music} onChange={set("music")} /></label></div></div>
      <div className="sec"><h3>4 · Giọng đọc <span>dùng khi render "Có giọng đọc"</span></h3>
        <div className="row"><label>Máy đọc<select value={F.engine} onChange={engSet("engine")}><option value="qwen">Qwen3 · chạy trên máy này · miễn phí · tiếng Anh, tiếng Trung</option><option value="omnivoice">OmniVoice · chạy trên máy này · miễn phí · tiếng Việt (và Anh, Trung)</option><option value="elevenlabs">ElevenLabs · trên mạng · tốn credit · tiếng Việt hay nhất</option></select></label>
          <label>Ngôn ngữ lời đọc<select value={F.script} onChange={engSet("script")}><option value="keep">Giữ nguyên như reel gốc</option><option value="vi">Tiếng Việt</option><option value="en">Tiếng Anh</option><option value="en+vi">Giảng tiếng Anh + câu tiếng Việt (dạy tiếng Việt)</option><option value="en+zh">Tiếng Anh giảng + tiếng Trung</option></select></label></div>
        <div className="row" id="v-qwen" hidden={F.engine !== "qwen"}><label>Giọng<select value={F.speaker} onChange={set("speaker")}><option value="serena">Serena · nữ · Trung + Anh</option><option value="vivian">Vivian · nữ · Trung + Anh</option><option value="uncle_fu">Uncle Fu · nam · Trung</option><option value="dylan">Dylan · nam · giọng Bắc Kinh</option><option value="ryan">Ryan · nam · Anh</option><option value="aiden">Aiden · nam · Anh</option></select></label>
          <label>Cách đọc (tuỳ chọn, viết tiếng Anh, vd "speak slowly and clearly")<input value={F.instruct} onChange={set("instruct")} /></label></div>
        <div className="row" id="v-omni" hidden={F.engine !== "omnivoice"}><label>Giọng<select value={F.ov_voice} onChange={set("ov_voice")}>{(vo.omnivoice || []).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>
        <div id="v-el" hidden={F.engine !== "elevenlabs"}>
          <div className="row"><label>Chọn nhanh giọng tiếng Việt (tự điền Voice ID bên dưới)<select value={F.elpick} onChange={e => { const v = e.target.value; setF(f => ({ ...f, elpick: v, el_voice: v || f.el_voice })); }}>
            <option value="">— giọng khác: tự dán Voice ID —</option>{(vo.elevenlabs_vi || []).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>
          <div className="row"><label>Khoá API ElevenLabs (dùng chung mọi dự án, chỉ lưu trên máy này)<input type="password" autoComplete="off" placeholder={keyPh} value={F.el_key} onChange={engSet("el_key")} /></label></div>
          <div className="row"><label>Voice ID (mã giọng trong ElevenLabs)<input placeholder="chép từ trang Voices của ElevenLabs" value={F.el_voice} onChange={e => { const v = e.target.value; setF(f => ({ ...f, el_voice: v, elpick: (vo.elevenlabs_vi || []).some(x => x[0] === v.trim()) ? v.trim() : "" })); }} /></label>
            <label>Model<input list="el-models" value={F.el_model} onChange={set("el_model")} /><datalist id="el-models"><option value="eleven_v3" /><option value="eleven_multilingual_v2" /><option value="eleven_turbo_v2_5" /><option value="eleven_flash_v2_5" /></datalist></label></div></div>
        <div className="row"><button className="btn ghost" id="c-test" disabled={testing} onClick={test}>▶ Lưu và nghe thử</button>
          <audio ref={audRef} controls hidden={!audio} src={audio || undefined} style={{ height: 32 }} />
          <span className="meta" id="c-tts" style={{ color: tts ? tts.color || "" : warn ? "var(--v-warn)" : "" }}>{tts ? tts.text : hint}</span></div></div>
      <div className="sec"><h3>5 · Máy viết reel</h3>
        <div className="row"><label>Công cụ AI viết film.html<select value={F.llm} onChange={set("llm")}>{(c.clis || []).map(x => <option key={x}>{x}</option>)}</select></label></div>
        <div className="meta">Thư mục: projects/<span>{c.id}</span>/ · bộ vẽ: <span>{c.lib || "lib.js"}</span> · luật chi tiết và prompt ở tab "Luật · Prompt · Skill"</div></div>
      <div className="err" id="c-err">{err}</div>
      <div className="row" style={{ position: "sticky", bottom: 0, background: "var(--panel,var(--v-panel))", padding: "8px 0" }}><button className="btn" id="c-save" onClick={saveCfg}>Lưu</button><span className="meta" id="c-msg">{msg}</span></div>
    </div>
    <div className="pane" id="c-files" hidden={tab !== "files"}>
      <div className="ed">
        <div className="flist" id="f-list">
          {(c.files || []).map(f => { const g = grp(f), h = g !== last; last = g;
            return <span key={f} style={{ display: "contents" }}>{h && <div className="grp">{g}</div>}<button className={file === f ? "on" : ""} onClick={() => openFile(f)}>{f.replace(/^(prompts|skills)\//, "")}</button></span>; })}
          <div className="grp">Thêm</div><button onClick={async () => { const n = await ask({ title: "Skill mới", input: "", placeholder: "vd: phong-cach-hinh", yes: "Tạo" }); if (n) openFile(`skills/${slugify(n) || "skill"}.md`, true); }}>+ Skill mới</button>
        </div>
        <div className="edw">
          <div className="row"><b id="f-name">{file || ""}</b><span className="meta" id="f-msg">{fmsg}</span><span style={{ flex: 1 }} /><button className="btn" id="f-save" disabled={!fsave} onClick={saveFile}>Lưu file</button></div>
          <textarea id="f-text" spellCheck={false} placeholder="Chọn 1 file bên trái" value={ftext} onChange={e => { setFtext(e.target.value); if (!file) return; dirty.current = true; setFsave(true); setFmsg("chưa lưu"); }} />
        </div>
      </div>
      <div className="meta">{"Biến dạng {{tên}} trong prompts do hệ thống điền (thư mục reel, luật, ý tưởng…). Sửa ở đây có hiệu lực từ lần chạy tiếp theo, không cần restart."}</div>
    </div>
    <div className="pane" id="c-danger" hidden={tab !== "danger"}>
      <div>Cất dự án: ẩn khỏi thanh bên và ngừng quét đối thủ. Thư mục, video, lịch đăng giữ nguyên, mở lại lúc nào cũng được.</div>
      <div className="row"><button className="btn ghost" disabled={c.id === MAIN} onClick={cat}>Cất dự án {c.name}</button></div>
      <div>Xoá dự án sẽ chuyển thư mục <code>projects/{c.id}/</code> vào <code>projects/.trash/</code>, khôi phục được ở mục "Đã cất, đã xoá" cuối danh sách dự án. Video, bài ảnh đã làm nằm ngoài thư mục đó nên vẫn còn trên máy.</div>
      <div className="row"><button className="btn bad" id="c-del" disabled={c.id === MAIN} onClick={del}>Xoá dự án {c.id}</button><span className="meta">{c.id === MAIN ? "Dự án mặc định, không cất hay xoá được." : ""}</span></div>
    </div>
  </div></div>;
}
// phát thử ngay khi có file đọc thử mới
function useAutoPlay(ref, src) { useEffect(() => { if (src && ref.current) ref.current.play().catch(() => {}); }, [src, ref]); }

// Phím tắt dùng chung: ? = bảng phím tắt, ⌘K = ô lệnh (đi tới trang, dự án, video…). Chuyển từ tools/keys.js.
// Trang khai thêm phím / nguồn tìm bằng useKeys / useKeySource (lib/app.jsx).
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../lib/app.jsx";
import { NAV, pageUrl } from "../lib/terms.js";
import { openComp } from "./Competitors.jsx";
import { enterUrl } from "./focus.js";
import { openNewProject, openProjectBin } from "./ProjectDlg.jsx";

let setG = () => {};
export const openPalette = () => setG("pal");
export const openHelp = () => setG("help");
const typing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || (a.tagName === "INPUT" && !/^(range|checkbox|radio|button|submit|reset|color|file)$/i.test(a.type || ""))); };
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
const GLOBAL = [["⌘K", "Ô lệnh: đi tới trang, tìm video, mở Đối thủ…"], ["?", "Bảng phím tắt này"], ["⌘B", "Thu gọn thanh bên"], ["⌘,", "Cài đặt, hiệu suất máy"], ["Esc", "Đóng hộp / khung đang mở"]];
const Kb = ({ s }) => s.split(" / ").map((x, i) => <kbd key={i}>{x}</kbd>);

export default function Keys() {
  const { pid, focus, projects, reg, modes } = useApp();
  const nav = useNavigate();
  const [mode, setMode] = useState("");
  const [q, setQ] = useState(""); const [sel, setSel] = useState(0);
  const inp = useRef(null), list = useRef(null);
  setG = m => { setMode(m); setQ(""); setSel(0); };
  const go = url => url.startsWith("/app/") ? nav(url.slice(4)) : (location.href = url);

  useEffect(() => {
    const k = e => {
      if (mode && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); return setMode(""); }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); e.stopImmediatePropagation(); return mode === "pal" ? setMode("") : setG("pal"); }
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !typing()) { e.preventDefault(); e.stopImmediatePropagation(); return mode === "help" ? setMode("") : setG("help"); }
      if (mode && !typing()) e.stopImmediatePropagation();
    };
    addEventListener("keydown", k, true); return () => removeEventListener("keydown", k, true);
  }, [mode]);
  useEffect(() => { if (mode === "pal") setTimeout(() => inp.current && inp.current.focus(), 10); }, [mode]);

  let res = [];
  if (mode === "pal") {
    const gated = modes && modes.map ? new Set(Object.values(modes.map).flat()) : new Set(), on = modes && modes.map ? new Set(modes.modes.flatMap(m => modes.map[m] || [])) : new Set();
    const base = Object.entries(NAV).filter(([k]) => !gated.has(k) || on.has(k)).map(([k, v]) => ({ icon: v[0], label: v[1], sub: "Trang", run: () => k === "comp" ? openComp() : go(k === "brand" ? pageUrl("posts", pid, "v=brand") : pageUrl(v[2], pid)) }));
    base.unshift({ icon: "🏠", label: "Trang chủ, tổng quan", sub: "Trang", run: () => go(pageUrl("home", "")) });
    base.push({ icon: "➕", label: "Tạo dự án mới", sub: "Dự án", run: openNewProject }, { icon: "🗂", label: "Dự án đã cất, đã xoá", sub: "Dự án", run: openProjectBin }, { icon: "📚", label: "Kho ý tưởng", sub: "Trang", run: () => go(pageUrl("khoytuong", "")) }, { icon: "⏳", label: "Việc đang chạy", sub: "Trang", run: () => go(pageUrl("workers", "")) },
      { icon: "💬", label: "Chat với Claude", sub: "Trang", run: () => go(pageUrl("chat", "", "pj=" + encodeURIComponent(focus || ""))) }, { icon: "🔀", label: "Hướng dẫn", sub: "Trang", run: () => go(pageUrl("growth", "")) }, { icon: "⌨️", label: "Bảng phím tắt", sub: "?", run: () => setG("help") });
    (projects || []).forEach(p => base.push({ icon: "📁", label: p.name, sub: "Dự án", run: () => go(enterUrl(p.id)) }));
    const nq = norm(q.trim());
    res = base.filter(x => !nq || norm(x.label + " " + x.sub).includes(nq));
    if (nq) reg.current.src.forEach(f => { try { res = res.concat(f(nq, norm) || []); } catch {} });
    res = res.slice(0, 40);
  }
  const pick = i => { const x = res[i]; if (!x) return; setMode(""); x.run(); };
  useEffect(() => { const el = list.current && list.current.children[sel]; if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" }); }, [sel]);

  return <>
    <div className={"rkx" + (mode === "help" ? " open" : "")} onClick={e => { if (e.target === e.currentTarget) setMode(""); }}>
      {mode === "help" && <div className="bx" role="dialog" aria-label="Phím tắt"><h3>⌨️ Phím tắt<small>Esc để đóng</small></h3><div className="sc">
        <div className="g">Mọi trang</div>{GLOBAL.map(([k, d]) => <div key={k} className="r"><b><Kb s={k} /></b>{d}</div>)}
        {reg.current.keys.map(([t, L]) => <div key={t}><div className="g">{t}</div>{L.map(([k, d]) => <div key={k + d} className="r"><b><Kb s={k} /></b>{d}</div>)}</div>)}
      </div></div>}
    </div>
    <div className={"rkx" + (mode === "pal" ? " open" : "")} onClick={e => { if (e.target === e.currentTarget) setMode(""); }}>
      {mode === "pal" && <div className="bx" role="dialog" aria-label="Ô lệnh">
        <input ref={inp} value={q} placeholder="Gõ tên trang, tên video, dự án hoặc việc (đối thủ, chat…)" autoComplete="off" onChange={e => { setQ(e.target.value); setSel(0); }}
          onKeyDown={e => { if (e.key === "ArrowDown") { e.preventDefault(); setSel(s => Math.min(s + 1, res.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setSel(s => Math.max(s - 1, 0)); } else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); pick(sel); } }} />
        <div className="sc" ref={list} style={{ padding: "6px 0" }}>
          {res.length ? res.map((x, i) => <div key={i} className={"it" + (i === sel ? " on" : "")} onClick={() => pick(i)} onMouseMove={() => sel !== i && setSel(i)}><span>{x.icon || "•"}</span>{x.label}<em>{x.sub || ""}</em></div>) : <div className="none">Không thấy gì khớp.</div>}
        </div>
        <div className="ft"><span><kbd>↑</kbd><kbd>↓</kbd> chọn</span><span><kbd>Enter</kbd> mở</span><span><kbd>Esc</kbd> đóng</span></div>
      </div>}
    </div>
  </>;
}

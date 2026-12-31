// Trạng thái dùng chung của cả app (khung + mọi trang): dự án đang mở, danh sách dự án, định dạng, số đếm, việc đang chạy,
// và các "móc" để trang khai thêm cho khung: ngữ cảnh chat, phím tắt, nguồn tìm ⌘K, trạng thái thanh bước.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, mem, usePid, usePoll } from "./api.js";
import { APP, labelOf } from "./terms.js";
import { focusOf, getFocus, setFocus } from "../shell/focus.js";

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const pid = usePid();
  const { pathname, search } = useLocation();
  const slug = pathname.replace(/^\/(app\/?)?/, "").split("/")[0] || "home";
  const [projects, setProjects] = useState(() => { try { return JSON.parse(mem("rr-projects") || "null"); } catch { return null; } });   // bản lần trước hiện ngay, máy chủ trả lời thì thay
  const [pjOff, setPjOff] = useState({ cat: [], trash: [] });   // dự án đã cất / đã xoá, mở lại ở thanh bên
  const [modes, setModes] = useState(() => { try { return JSON.parse(mem("rr-modes2-" + pid) || "null"); } catch { return null; } });
  const [flows, setFlows] = useState(null);
  const [jobs, setJobs] = useState(0);
  const [counts, setCounts] = useState({});
  // Trang tự báo số đếm từng chặng cho thanh bước. Gắn kèm slug trang lúc báo: sang trang khác thì tự hết hiệu lực
  // (không xoá bằng effect ở đây, vì effect của trang con chạy TRƯỚC effect của khung và sẽ bị xoá mất).
  const [flowRaw, setFlowRaw] = useState(null);
  const reg = useRef({ chatCtx: null, keys: [], src: [] });

  const loadProjects = useCallback(() => api("/api/projects").then(d => { if (d.list) { setProjects(d.list); setPjOff({ cat: d.cat || [], trash: d.trash || [] }); window.RR_PROJECTS = d.list; mem("rr-projects", JSON.stringify(d.list));
    if (getFocus() && !d.list.some(x => x.id === getFocus())) setFocus("");
    // 09/12: dự án mở gần nhất không còn → về dự án đầu danh sách thay vì trang trống
    try { const last = localStorage.getItem("rr-last-p"); if (last && d.list.length && !d.list.some(x => x.id === last)) { localStorage.setItem("rr-last-p", d.list[0].id); if (!new URLSearchParams(location.search).get("p")) location.reload(); } } catch {} } }), []);
  const loadModes = useCallback(() => api("/api/project_modes?p=" + encodeURIComponent(pid)).then(d => {
    if (!d.modes) return;
    const c = { modes: d.modes, map: Object.fromEntries((d.all || []).map(x => [x.id, x.nav || []])) };
    setModes(c); setFlows(d); mem("rr-modes2-" + pid, JSON.stringify(c));
    // Xưởng ảnh bìa (23/11/2026): dự án có bìa trong data/thumbs/<pid>/*/concepts.json thì hiện mục Ảnh bìa dù không có tập phim
    api("/api/thumbstudio?p=" + encodeURIComponent(pid)).then(t => setCounts(x => ({ ...x, thumbX: (t.list || []).length })));
    if (d.modes.includes("long")) api("/api/long?p=" + encodeURIComponent(pid)).then(l => { if (l.on) setCounts(x => ({ ...x, long: (l.videos || []).length })); });
  }), [pid]);
  const loadPosts = useCallback(() => api("/api/posts?p=" + encodeURIComponent(pid)).then(d => setCounts(x => ({ ...x, posts: (d.posts || []).length, brand: (d.brand || []).length || "" }))), [pid]);
  // Trang gọi refresh() sau khi duyệt / dựng / xoá để số đếm trên thanh bên đúng ngay
  const refresh = useCallback(() => { loadProjects(); loadModes(); loadPosts(); }, [loadProjects, loadModes, loadPosts]);

  useEffect(() => { refresh(); }, [refresh]);
  usePoll(() => api("/api/jobs").then(d => { if (d.jobs) setJobs(d.jobs.length); }), 8000);
  const setFlowState = useCallback(st => setFlowRaw(st ? { ...st, _page: slug } : null), [slug]);
  const flowState = flowRaw && flowRaw._page === slug ? flowRaw : null;

  const focus = focusOf(slug, search, pid);   // "" = Home, còn lại = dự án đang tập trung
  useEffect(() => { setFocus(focus); }, [focus]);
  const project = (projects || []).find(p => p.id === pid) || null;
  const name = project ? project.name : mem("rr-pname-" + pid) || "";
  useEffect(() => { if (project) mem("rr-pname-" + pid, project.name); }, [project, pid]);

  const value = useMemo(() => ({ pid, focus, slug, projects, pjOff, project, name, modes, flows, jobs, counts, refresh, flowState, setFlowState, reg, setCounts }),
    [pid, focus, slug, projects, pjOff, project, name, modes, flows, jobs, counts, refresh, flowState]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// Tiêu đề tab: Trang · Dự án · Growth Engine
export function useTitle(label, opts = {}) {
  const { name, slug } = useApp();
  useEffect(() => { document.title = [label || labelOf(slug), opts.noProject ? "" : name, APP].filter(Boolean).join(" · "); }, [label, name, slug, opts.noProject]);
}
// Trang báo cho chat biết đang xem gì: useChatCtx(() => ({video: key}))
export function useChatCtx(fn) { const { reg } = useApp(); useEffect(() => { reg.current.chatCtx = fn; return () => { if (reg.current.chatCtx === fn) reg.current.chatCtx = null; }; }); }
// Phím riêng của trang hiện trong bảng "?": useKeys("Khung video", [["J / ↓", "Video kế tiếp"], …])
export function useKeys(title, list) {
  const { reg } = useApp();
  useEffect(() => { const k = reg.current.keys; const it = [title, list]; k.push(it); return () => { const i = k.indexOf(it); if (i >= 0) k.splice(i, 1); }; }, [title, JSON.stringify(list)]);
}
// Nguồn tìm thêm cho ô lệnh ⌘K: useKeySource((q, norm) => [{icon, label, sub, run}])
export function useKeySource(fn) {
  const { reg } = useApp(); const f = useRef(fn); f.current = fn;
  useEffect(() => { const w = (q, n) => f.current(q, n); reg.current.src.push(w); return () => { const s = reg.current.src; const i = s.indexOf(w); if (i >= 0) s.splice(i, 1); }; }, []);
}

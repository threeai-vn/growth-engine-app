// Thanh bên (chuyển từ tools/sidebar.js sang React 22/11/2026). Đi giữa các trang React không tải lại trang.
import logoGE from "../assets/growth-engine.svg";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { useApp } from "../lib/app.jsx";
import { api, mem, usePoll } from "../lib/api.js";
import { toast } from "../lib/toast.js";
import { NAV, GLOBAL_PAGES, pageUrl } from "../lib/terms.js";
import Go from "./Go.jsx";
import Av from "./Av.jsx";
import Icon from "./icons.jsx";
import { canAnh } from "../lib/phien.js";
import { openComp } from "./Competitors.jsx";
import { ProjectMenu, openNewProject, openProjectBin } from "./ProjectDlg.jsx";
import { CORE, enterUrl, thuocBai, urlOf, waitOf } from "./focus.js";
import { groupsOf, LIVE, TAP, TULIEU, tabOn } from "./Tabs.jsx";
import { openSettings, PerfButton } from "./Settings.jsx";
import { openPalette, openHelp } from "./Keys.jsx";

// Cấu trúc thanh bên (21/12/2026 tối, anh: "tập trung 1 dự án 1 lúc, hoặc về Home để overview thông số"): 2 trạng thái, khai ở focus.js.
//   Home = việc gộp mọi dự án + danh sách dự án + đồ nghề. Vào 1 dự án = chỉ còn dự án đó: tên (bấm để đổi), CÙNG 1 bộ mục CORE ở mọi dự án, mục riêng trong Thêm, đồ nghề sản xuất trong Công cụ.
//   Trang cùng loại gom thành cụm (Video, Hồ sơ kênh), chuyển bằng tab đầu trang: khai ở Tabs.jsx.
// Thư mục trên máy (tools/khung.py) khớp với bộ mục này. Hashtag, Công nghệ, Quy trình chỉ hiện dòng khi đang mở (vào bằng link cũ và ⌘K).
// Số chỉ hiện khi là việc cần làm (chờ duyệt, chờ đăng, đang chạy), không hiện số tổng.

// Row và Sec phải nằm ngoài Sidebar: khai trong thân Sidebar thì mỗi lần vẽ lại là 1 loại mới, React gỡ ra gắn lại cả nhóm.
const Row = ({ k, ic, to, label, title, emoji, on, n, onClick, cls }) => (
  <Go to={to} className={"rr-i" + (on ? " on" : "") + (cls ? " " + cls : "")} data-k={k} title={title || label} aria-current={on ? "page" : undefined} onClick={onClick}>
    <Icon k={ic || k} emoji={emoji} /><span className="t">{label}</span><i>{n || ""}</i>
  </Go>
);
// Nhóm: tiêu đề + các dòng. fold = gấp được, nhớ trạng thái; nhóm có trang đang mở thì tự mở (vẫn bấm gấp lại được). n = số việc chờ, hiện khi nhóm đang gấp.
function Sec({ id, label, ic, fold, hasOn, n, children }) {
  const [saved, setSaved] = useState(() => mem("rr-grp-" + id) === "1");
  const [tmp, setTmp] = useState(null);   // bấm gấp / mở trong lúc trang đang mở nằm trong nhóm
  useEffect(() => { setTmp(null); }, [hasOn]);
  if (!fold) return <div className="rr-sec"><div className="rr-h static">{label}</div><div className="rr-g">{children}</div></div>;
  const isOpen = hasOn ? tmp !== false : saved;
  const tog = () => { if (hasOn) return setTmp(!isOpen); mem("rr-grp-" + id, isOpen ? "0" : "1"); setSaved(!isOpen); };
  return <div className="rr-sec">
    <button type="button" className={"rr-h fold" + (hasOn && !isOpen ? " has" : "")} aria-expanded={isOpen} title={label} onClick={tog}>{ic && <Icon k={ic} />}<span className="t">{label}</span>{!isOpen && n ? <i title={n + " việc chờ"}>{n}</i> : null}<span className="cv"><Icon k="chev" /></span></button>
    <div className={"rr-g" + (isOpen ? "" : " shut")}>{children}</div>
  </div>;
}

// Duyệt nhanh bài đăng (20/12/2026): bài chưa duyệt của mọi phiên chat, /app/duyetnhanh
function BaiRow({ on, t, pj }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const f = () => api("/api/chat_kit?c=*").then(r => { if (r.bai) setN(r.bai.filter(b => b.st !== "sua" && !b.qua && thuocBai(b, t, pj)).length); });
    f(); const iv = setInterval(() => { if (!document.hidden) f(); }, 60000);
    addEventListener("rr-bai", f); return () => { clearInterval(iv); removeEventListener("rr-bai", f); };
  }, [t, pj]);
  return <Go to={pageUrl("duyetnhanh", "", pj ? "pj=" + encodeURIComponent(pj) : t ? "t=" + t : "")} className={"rr-i" + (n ? " lime" : "") + (on ? " on" : "")} title={t || pj ? "Duyệt bài đăng của dự án này" : "Duyệt nhanh bài đăng của mọi phiên chat"}><Icon k="okbai" /><span className="t">Duyệt bài đăng</span><i>{n || ""}</i></Go>;
}

// Bàn live (22/12/2026): luôn hiện ở Trang chủ (cuối nhóm trên) lẫn trong dự án (cạnh Công cụ), thứ tự anh chốt 24/12. Đang phát thì dòng Bàn live có chấm đỏ + đồng hồ
function LiveRow({ on }) {
  const [x, setX] = useState(null), [, ve] = useState(0);
  useEffect(() => { const f = () => { if (!document.hidden) api("/api/live_buoi", {}).then(r => { if (!r.error) setX(r); }); };
    f(); const iv = setInterval(f, 10000); addEventListener("focus", f); return () => { clearInterval(iv); removeEventListener("focus", f); }; }, []);
  const live = !!(x && x.live);
  useEffect(() => { if (!live) return; const iv = setInterval(() => ve(n => n + 1), 1000); return () => clearInterval(iv); }, [live]);
  const s = live ? Math.max(0, Math.floor(Date.now() / 1000 - x.since)) : 0, p = n => String(n).padStart(2, "0");
  return <Go to={pageUrl("live", "")} className={"rr-i" + (on ? " on" : "") + (live ? " rr-live" : "")} data-k="live" title={live ? "Đang phát, bấm để về bàn" : "Bàn live"} aria-current={on ? "page" : undefined}><Icon k="live" /><span className="t">Bàn live</span><i>{live ? (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + p(Math.floor(s / 60) % 60) + ":" + p(s % 60) : ""}</i></Go>;
}

const ICON = { script: "phase" };   // icon riêng của thanh bên (khác mã trang)
const SHORT = { cal: "Lịch", script: "Kịch bản" };   // chữ ngắn trên thanh bên, tên đầy đủ nằm ở title
export default function Sidebar() {
  const { pid, focus, slug, name, projects, pjOff, project, modes, jobs, counts, refresh } = useApp();
  const { search } = useLocation();
  const q = new URLSearchParams(search);
  const GLOBAL = GLOBAL_PAGES.includes(slug) || (slug === "remotion" && !q.get("p"));
  const here = slug === "posts" && q.get("v") === "brand" ? "brand" : (Object.entries(NAV).find(([, v]) => v[2] === slug) || [])[0];
  const [mini, setMini] = useState(() => mem("rr-mini") === "1");
  const [drawer, setDrawer] = useState(false);

  // Thu gọn chỉ có nghĩa ở màn rộng; dưới 860 px thanh bên là ngăn kéo, luôn hiện đủ chữ
  useEffect(() => { mem("rr-mini", mini ? "1" : "0"); const mq = matchMedia("(max-width:860px)"), f = () => document.body.classList.toggle("rr-mini", mini && !mq.matches);
    f(); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [mini]);
  useEffect(() => {
    const k = e => { if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "b") { const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return; e.preventDefault(); setMini(m => !m); }
      if (e.key === "Escape") setDrawer(false); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  useEffect(() => { setDrawer(false); }, [slug, search]);
  // Mục đang mở luôn nằm trong tầm nhìn khi đổi trang / đổi dự án
  const pjReady = !!projects;
  useEffect(() => { const e = document.querySelector("#rr-side .rr-pjf1 .rr-i.on"); if (e) e.scrollIntoView({ block: "nearest" }); }, [slug, search, pjReady]);
  // Đếm lượt mở từng mục (localStorage rr-visits): dữ liệu để soát lại chính / phụ
  useEffect(() => { const k = here || slug; if (!k) return; try { const v = JSON.parse(mem("rr-visits") || "{}"); v[k] = { n: ((v[k] || {}).n || 0) + 1, t: Date.now() }; mem("rr-visits", JSON.stringify(v)); api("/api/visits", v); } catch { /* bỏ qua */ } }, [here, slug]);

  useEffect(() => { if (focus && !GLOBAL && CORE.includes(here)) mem("rr-at-" + pid, here); }, [focus, here, pid]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Mục nào hiện do định dạng của dự án quyết định (project.json → modes, tools/formats.py → nav)
  const shown = k => { if (k === "pod") return !!((project && project.stats) || {}).podcast || k === here;   // Podcast: chỉ dự án đã có tập
    if (k === "icp") return true;
    if (["flow", "tag", "tech"].includes(k)) return k === here;   // 21/12/2026: Quy trình, Hashtag, Công nghệ chỉ hiện khi đang mở   // 09/12/2026: trang Thị trường & ICP ở mọi dự án
    if (k === "thumb" && counts.thumbX) return true; if (!modes || !modes.map) return true; const gated = new Set(Object.values(modes.map).flat()); if (!gated.has(k)) return true; return k === here || modes.modes.some(m => (modes.map[m] || []).includes(k)); };
  const href = k => k === "brand" ? pageUrl("posts", pid, "v=brand") : pageUrl(NAV[k][2], pid);
  const st = (project && project.stats) || {};
  const nk = k => (shown(k) ? item(k) : null);
  const item = k => {
    if (!shown(k)) return null;
    const v = NAV[k];
    if (k === "comp") return <Row key={k} k={k} to="#doi-thu" label={v[1]} emoji={v[0]} onClick={e => { e.preventDefault(); setDrawer(false); openComp(); }} />;
    const n = k === "reels" ? (st.ready ? `${st.ready} chờ` : "") : k === "pod" ? (st.podcast || {}).review : ["long", "posts", "brand"].includes(k) ? "" : counts[k];
    return <Row key={k} k={k} ic={ICON[k]} to={href(k)} label={SHORT[k] || v[1]} title={v[1]} emoji={v[0]} on={at && k === here} n={n} />;
  };
  const jobRow = (jobs > 0 || slug === "workers") && <Go to={pageUrl("workers", "")} className={"rr-i" + (slug === "workers" ? " on" : "")} id="rr-job" title="Việc đang chạy / chờ (cả app)"><Icon k="jobs" /><span className="t">Đang chạy</span><i>{jobs || ""}</i></Go>;

  const sh = (k, ic, l, s, title) => <Row key={k} k={k} ic={ic} to={pageUrl(s, "")} label={l} title={title} on={slug === s} />;
  const links = project && (project.links || []);
  const E = st.ep;
  const at = !GLOBAL;   // đang đứng ở 1 trang của dự án
  // Bộ mục giống nhau ở mọi dự án: không ẩn theo định dạng, để dự án nào cũng tìm đúng một chỗ
  const core = (k, label, n) => <Row key={k} k={k} ic={ICON[k]} to={href(k)} label={label || SHORT[k] || NAV[k][1]} title={NAV[k][1]} on={at && k === here && !(k === "long" && q.get("desk") === "1")} n={n} />;
  const moreOn = at && ["pod", "flow", "edu", "assets", "tech"].includes(here);
  const grp = id => { const g = groupsOf(pid, st).find(x => x.id === id); const w = g.tabs.filter(t => t.n), n = w.reduce((a, t) => a + t.n, 0);
      return <Row key={g.id} k={g.id} ic={g.ic} to={g.tabs[0].to} label={g.label} title={w.length ? "Đang chờ: " + w.map(t => `${t.n} ${t.label.toLowerCase()}`).join(" · ") : g.tabs.map(t => t.label).join(" · ")}
        on={at && g.tabs.some(t => tabOn(t, slug, q))} n={g.id === "video" && E && E.rendering ? "render…" : n} />; };
  const dau = l => <div className="rr-h static rr-dau"><span>{l}</span></div>;   // nhãn nhóm trong dự án (24/12/2026): nhìn là biết đang ở bước nào
  const items = <>
    <PjChatRow pid={pid} name={name} on={slug === "chat"} />
    {dau("Làm nội dung")}
    {core("script")}
    {grp("video")}
    {core("posts")}
    {dau("Đăng")}
    <BaiRow pj={pid} on={slug === "duyetnhanh"} />
    {core("cal", "Lịch")}
    {dau("Kênh")}
    {grp("hoso")}
    <Sec id="pj-them" ic="more" label="Thêm" fold hasOn={moreOn}>
      {project && <Phases pid={pid} list={project.phases || []} refresh={refresh} />}
      {nk("pod")}{nk("assets")}{grp("cachlam")}
      {links && links.length > 0 && <LinkRow links={links} />}
    </Sec>
  </>;
  const nOff = pjOff.cat.length + pjOff.trash.length;
  const list = projects || [];
  // đang ở dự án A mà đổi sang B: ở lại đúng mục đang xem, không thì về mục B làm lần trước
  const swTo = p => at && CORE.includes(here) ? urlOf(here, p) : enterUrl(p);
  const cum = (g, n) => <Row key={g.id} k={g.id} ic={g.ic} to={g.tabs[0].to} label={g.label} title={g.tabs.map(t => t.label).join(" · ")} on={g.tabs.some(t => t.slug === slug)} n={n} />;
  const tools = <>
    {cum(TAP)}
    {cum(TULIEU)}
    <Row k="growth" ic="flow" to={pageUrl("growth", "")} label="Hướng dẫn" title="Cách dùng, từ một ý tới bài đã đăng" on={slug === "growth"} />
  </>;
  const TOOL = ["practice", "snap", "voice", "pinstock", "khoytuong", "growth"];
  const live = <LiveRow on={LIVE.tabs.some(t => t.slug === slug)} />;   // chuẩn bị buổi, buổi đã live, cắt clip là tab đầu trang (Tabs.jsx)
  const nav = focus ? <div className="rr-pjf1">
    {items}
    <hr />
    {live}
    <Sec id="g-cc" ic="app" label="Công cụ" fold hasOn={TOOL.includes(slug)}>{tools}</Sec>
    {jobRow}
  </div> : <>
    <div className="rr-flow" id="rr-today">
      <Row k="home" to={pageUrl("home", "")} label="Trang chủ" on={slug === "home"} />
      <ChatRow on={slug === "chat" && !!q.get("c")} />
      <BaiRow on={slug === "duyetnhanh"} />
      {live}
      {jobRow}
    </div>
    <div className="rr-sec rr-pjs" id="rr-pjs">
      <div className="rr-h static"><span>Dự án</span><button type="button" className="rr-pjadd" title="Tạo dự án mới, kèm 1 thư mục đủ ngăn" aria-label="Tạo dự án mới" onClick={() => { setDrawer(false); openNewProject(); }}><Icon k="plus" /></button></div>
      {list.map(p => { const n = waitOf(p.stats || {});
        return <div key={p.id} className="rr-pj">
          <ProjectMenu p={p} />
          <Go className="rr-pjh" title={"Vào làm " + p.name} to={enterUrl(p.id)}><Av id={p.id} name={p.name} /><span className="t">{p.name}</span>{n > 0 ? <i title={n + " việc chờ bạn duyệt"}>{n}</i> : null}</Go>
        </div>; })}
      {nOff > 0 && <button type="button" className="rr-pjoff" title="Mở lại dự án đã cất, khôi phục dự án đã xoá" onClick={() => { setDrawer(false); openProjectBin(); }}><Icon k="box" /><span className="t">Đã cất, đã xoá</span><i>{nOff}</i></button>}
    </div>
    <Sec id="g-chung" ic="app" label="Dùng chung" fold hasOn={[...TOOL, "connect"].includes(slug)}>
      {tools}
      {sh("conn", "conn", "Kết nối", "connect", "Kết nối tài khoản")}
    </Sec>
  </>;

  // Thanh dưới điện thoại: tối đa 5 ô
  const bottom = [["home", "Trang chủ", pageUrl("home", ""), slug === "home"], ["chat", "Chat", pageUrl("chat", "", "pj=" + encodeURIComponent(focus)), slug === "chat"],
    ...(focus ? [["phase", "Kịch bản", pageUrl("scripts", pid), slug === "scripts"], ["cal", "Lịch", pageUrl("calendar", pid), slug === "calendar"]]
      : focus ? [] : [["review", "Duyệt", pageUrl("duyetnhanh", ""), slug === "duyetnhanh"]])];

  // ⋯ đầu thanh bên: quản lý dự án (khi ở trong dự án) + Phím tắt + Thu gọn. Đang thu gọn thì chỗ đó là nút mở rộng, 1 cú bấm
  const wide = matchMedia("(min-width:861px)").matches;
  // 24/12/2026 anh: "không search nhiều lắm" → ô tìm thu thành nút kính lúp cạnh ⋯, ⌘K như cũ
  const menu = <>
    <button type="button" className="rr-kinh" id="rr-find" title="Tìm nhanh trang, video, lệnh (⌘K)" aria-label="Tìm nhanh" onClick={() => { setDrawer(false); openPalette(); }}><Icon k="search" /></button>
    <ProjectMenu p={focus ? project : null} more={[...(wide ? [["side", "Thu gọn thanh bên", "⌘B", () => setMini(true)]] : []), ["keys", "Phím tắt", "?", () => { setDrawer(false); openHelp(); }]]} />
    <button type="button" className="rr-open" title="Mở rộng thanh bên (⌘B)" aria-label="Mở rộng thanh bên" onClick={() => setMini(false)}><Icon k="side" /></button>
  </>;

  return <>
    <aside id="rr-side" className={drawer ? "open" : ""}>
      {focus ? <>
        <div className="rr-bk"><Go className="rr-back" to={pageUrl("home", "")} title="Về Trang chủ, xem tổng quan mọi dự án"><Icon k="home" /><span className="t">Trang chủ</span></Go>{menu}</div>
        <Switcher list={list} pid={pid} project={project} name={name} to={swTo} />
      </> : <div className="rr-top">
        <Go className="rr-sw" id="rr-name" to={pageUrl("home", "")} title="Trang chủ"><span className="rr-av img" aria-hidden="true"><img src={logoGE} alt="" /></span><span className="rr-nm"><b className="rr-name">Growth Engine</b></span></Go>
        {menu}
      </div>}
      <Go className={"rr-chatb rr-new" + (slug === "chat" && !q.get("c") ? " on" : "")} id="rr-newchat" to={pageUrl("chat", "", "pj=" + encodeURIComponent(focus))} title={focus ? "Mở phiên chat mới trong " + name : "Mở phiên chat mới"}><Icon k="plus" /><span className="t">Chat mới</span></Go>
      <nav aria-label="Điều hướng" style={{ display: "contents" }}>{nav}</nav>
      <div className="rr-sp" />
      <div className="rr-tools"><PerfButton onOpen={() => { setDrawer(false); openSettings(); }} /></div>
    </aside>
    <nav id="rr-bot" aria-label="Điều hướng nhanh">
      {bottom.map(([k, l, to, on, n]) => <Go key={k} data-k={k} to={to} className={on ? "on" : ""}><Icon k={k} />{n ? <b className="dot">{n}</b> : null}<em>{l}</em></Go>)}
      <button type="button" id="rr-menu" onClick={() => setDrawer(d => !d)}><Icon k="menu" /><em>Menu</em></button>
    </nav>
    <div id="rr-dim" className={drawer ? "open" : ""} onClick={() => setDrawer(false)} />
  </>;
}

// Tên dự án đang tập trung: bấm để đổi sang dự án khác mà không phải về Home
function Switcher({ list, pid, project, name, to }) {
  const [at, setAt] = useState(null), btn = useRef(null), box = useRef(null);
  const close = back => { setAt(null); if (back && btn.current) btn.current.focus(); };
  useEffect(() => {
    if (!at) return;
    const f = box.current && box.current.querySelector("a,button"); if (f) f.focus();
    const k = e => { if (e.key === "Escape") { e.stopPropagation(); close(true); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const L = [...box.current.querySelectorAll("a,button")], i = L.indexOf(document.activeElement); L[(i + (e.key === "ArrowDown" ? 1 : -1) + L.length) % L.length].focus(); } };
    const rs = () => close();
    document.addEventListener("keydown", k, true); addEventListener("resize", rs);
    return () => { document.removeEventListener("keydown", k, true); removeEventListener("resize", rs); };
  }, [at]);
  useEffect(() => { setAt(null); }, [pid]);
  const show = () => { const r = btn.current.getBoundingClientRect(); setAt({ left: Math.max(8, r.left), top: r.bottom + 4, width: Math.max(216, r.width) }); };
  const n0 = (project && project.name) || name || "…";
  return <div className="rr-fc">
    <button ref={btn} type="button" className="rr-sw" aria-haspopup="menu" aria-expanded={!!at} title={n0 + ", bấm để đổi dự án"} onClick={() => at ? close() : show()}><Av id={pid} name={n0} /><b className="rr-fn">{n0}</b><Icon k="chev" /></button>
    {at && createPortal(<><div className="rr-pmx" onClick={() => close()} />
      <div ref={box} className="rr-pm rr-pms" role="menu" aria-label="Đổi dự án" style={at}>
        {list.filter(p => p.id !== pid).map(p => { const n = waitOf(p.stats || {}); return <Go key={p.id} role="menuitem" to={to(p.id)} onClick={() => close()}><Av id={p.id} name={p.name} /><span>{p.name}</span>{n > 0 && <i>{n}</i>}</Go>; })}
      </div></>, document.body)}
  </div>;
}

// Số ở dòng phiên chat = phiên đang chờ anh trả lời (24/12/2026), cùng luật với nhóm "Cần anh" trong danh sách phiên. pid rỗng = mọi dự án.
function useCan(pid) {
  const [n, setN] = useState(0);
  const f = () => api("/api/chat_sessions").then(r => { if (r.list) setN(r.list.filter(s => s.src !== "auto" && canAnh(s) && (!pid || s.pid === pid)).length); });
  usePoll(f, 10000);
  useEffect(() => { f(); addEventListener("rr-phien", f); return () => removeEventListener("rr-phien", f); }, [pid]);   // eslint-disable-line react-hooks/exhaustive-deps
  return n;
}
const nhac = n => n ? n + " phiên đang chờ bạn trả lời" : undefined;
function PjChatRow({ pid, name, on }) {
  const n = useCan(pid);
  return <Go className={"rr-i" + (n ? " lime" : "") + (on ? " on" : "")} to={pageUrl("chat", "", "pj=" + encodeURIComponent(pid) + "&auto=1")} title={nhac(n) || "Phiên chat của " + name} aria-current={on ? "page" : undefined}><Icon k="chat" /><span className="t">Phiên chat</span><i>{n || ""}</i></Go>;
}
function ChatRow({ on }) {
  const n = useCan(""), last = mem("rr-chatp-last");
  return <Go className={"rr-i" + (n ? " lime" : "") + (on ? " on" : "")} to={pageUrl("chat", "", "pj=" + (last ? "&c=" + last : ""))} title={nhac(n) || "Phiên chat của mọi dự án"}><Icon k="chat" /><span className="t">Mọi phiên chat</span><i>{n || ""}</i></Go>;
}

// 15/12/2026: nhiều link dự án gom 1 dòng "Link (N)", bấm mở danh sách, bấm từng link để chép (⌘ + bấm để mở)
function LinkRow({ links }) {
  const [o, setO] = useState(false);
  return <>
    <a href="#" role="button" className="rr-i" aria-expanded={o} title="Link của dự án" onClick={e => { e.preventDefault(); setO(!o); }}><Icon k="link" /><span className="t">Link dự án</span><i>{links.length}</i></a>
    <div className={"rr-g" + (o ? "" : " shut")}>{links.map(x => <a key={x.url} className="rr-i rr-ph" href={x.url} target="_blank" rel="noopener noreferrer" title={`${x.url} · bấm để chép, ⌘ + bấm để mở`}
      onClick={async e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); try { await navigator.clipboard.writeText(x.url); toast(`Đã chép ${x.name}`); } catch { toast("Không chép được, ⌘ + bấm để mở link"); } }}>
      <b className="rr-phd" /><span className="t">{x.name}</span><i>chép</i></a>)}</div>
  </>;
}

function Phases({ pid, list, refresh }) {
  const inp = useRef(null);
  const [view, setView] = useState(null);   // {id, name, on, text}
  const call = (a, body) => api(`/api/plan_phase_${a}?p=${encodeURIComponent(pid)}`, body);
  const onFile = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = "";
    if (!f) return;
    if (!/\.(md|markdown|txt)$/i.test(f.name)) return toast("Chỉ nhận file .md", { err: true });
    const r = await call("save", { name: f.name, text: await f.text(), use: true });
    if (r.error) return toast(r.error, { err: true });
    toast(`Đã tải "${f.name}" và đặt làm giai đoạn đang dùng`); refresh();
  };
  const open = async x => { const r = await call("get", { id: x.id }); if (r.error) return toast(r.error, { err: true }); setView({ ...x, text: r.text }); };
  const act = async (a, id, msg) => { const r = await call(a, { id }); if (r.error) return toast(r.error, { err: true }); toast(msg); setView(null); refresh(); };
  const on = list.find(x => x.on);
  const [exp, setExp] = useState(() => mem("rr-grp-phase") === "1");
  const tog = () => { mem("rr-grp-phase", exp ? "0" : "1"); setExp(!exp); };
  return <>
    <a href="#" role="button" className="rr-i rr-ph use" aria-expanded={exp} title="Giai đoạn đang dùng: máy lên plan và viết kịch bản theo file này. Bấm để xem / đổi."
      onClick={e => { e.preventDefault(); tog(); }}><b className="rr-phd" /><span className="t">{on ? on.name : "Giai đoạn: chưa chọn"}</span><i>{list.length > 1 ? list.length : ""}</i></a>
    <div className={"rr-g" + (exp ? "" : " shut")}>
      {list.map(x => <a key={x.id} href="#" role="button" className={"rr-i rr-ph" + (x.on ? " use" : "")} title={x.name + (x.on ? " · đang dùng cho plan + kịch bản" : " · bấm để xem / dùng")}
        onClick={e => { e.preventDefault(); open(x); }}><b className="rr-phd" /><span className="t">{x.name}</span><i>{x.on ? "✓" : ""}</i></a>)}
      <a href="#" role="button" className="rr-i rr-ph add" title="Tải file .md mô tả giai đoạn (mục tiêu, phễu, tỉ lệ, chủ đề ưu tiên)"
        onClick={e => { e.preventDefault(); inp.current && inp.current.click(); }}><Icon k="plus" /><span className="t">{list.length ? "Tải file .md khác" : "Tải file .md giai đoạn"}</span><i /></a>
      {list.length > 0 && !on && <div className="rr-phn">Chưa dùng file nào: máy theo định hướng chung</div>}
      <input ref={inp} type="file" accept=".md,.markdown,.txt,text/markdown" hidden onChange={onFile} />
    </div>
    {view && createPortal(<div className="rr-phm" onClick={e => { if (e.target === e.currentTarget) setView(null); }}>
      <div className="box" role="dialog" aria-label={view.name}>
        <header><b>{view.name}</b>{view.on && <span className="pill">đang dùng</span>}<button type="button" onClick={() => setView(null)} aria-label="Đóng">×</button></header>
        <pre>{view.text}</pre>
        <footer>
          {view.on ? <button type="button" onClick={() => act("use", "", "Đã bỏ dùng giai đoạn: máy theo định hướng chung")}>Bỏ dùng</button>
            : <button type="button" className="pri" onClick={() => act("use", view.id, `Đang dùng "${view.name}" cho plan + kịch bản`)}>Dùng giai đoạn này</button>}
          <button type="button" className="del" onClick={() => { if (confirm(`Xoá file "${view.name}"?`)) act("del", view.id, "Đã xoá file giai đoạn"); }}>Xoá</button>
        </footer>
      </div>
    </div>, document.body)}
  </>;
}

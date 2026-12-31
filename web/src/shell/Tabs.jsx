// Cụm trang (21/12/2026, anh: "kênh đăng, lịch, kế hoạch… làm gọn hơn"): các trang cùng loại chung 1 dòng trên thanh bên,
// vào trong thì chuyển bằng hàng tab đầu trang. Khai cụm ở MỘT chỗ này, Sidebar và hàng tab cùng đọc.
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useApp } from "../lib/app.jsx";
import { pageUrl } from "../lib/terms.js";
import Go from "./Go.jsx";
import { openComp } from "./Competitors.jsx";

// tab: [mã trang, chữ, query thêm]. n = số việc đang chờ của tab đó
export function groupsOf(pid, st = {}) {
  const T = (slug, label, n, extra = "") => ({ slug, label, extra, n: n || 0, to: pageUrl(slug, pid, extra) });
  const ep = st.ep || {};
  return [
    { id: "video", ic: "reels", label: "Video", tabs: [T("videos", "Video ngắn", st.ready), T("long", "Video dài"),
      ...(st.karaoke ? [T("long", "Bàn cắt karaoke", st.karaoke.todo, "desk=1")] : []),
      T("remotion", "Bản dựng", ep.review), T("longreview", "Duyệt bản dài", (st.vlong || {}).review), T("thumbs", "Ảnh bìa", st.bia)] },
    { id: "hoso", ic: "icp", label: "Hồ sơ kênh", comp: true, tabs: [T("icp", "Thị trường & ICP"), T("posts", "Bộ nhận diện", 0, "v=brand"), T("mine", "Số liệu kênh"), T("patterns", "Công thức viral"), T("hashtag", "Tìm theo hashtag")] },
    { id: "cachlam", ic: "flow", label: "Quy trình & công nghệ", tabs: [T("quy-trinh", "Quy trình"), T("tech", "Công nghệ")] },
  ];
}
// Livestream: chung mọi dự án. Bàn đang mở thì hàng tab tự ẩn cho hình to (live.css)
export const LIVE = { id: "live", label: "Livestream", tabs: [["live", "Bàn live"], ["livesoan", "Chuẩn bị buổi"], ["livebuoi", "Buổi đã live"], ["thucchien", "Cắt clip"]].map(([slug, label]) => ({ slug, label, extra: "", n: 0, to: pageUrl(slug, "") })) };
// Gộp trang ít mở (24/12/2026, anh: "gộp thay vì cất"): xếp theo lượt mở thật ở data/visits.json, trang nào cũng còn, chỉ bớt dòng trên thanh bên
const chung = (id, ic, label, L) => ({ id, ic, label, tabs: L.map(([slug, l]) => ({ slug, label: l, extra: "", n: 0, to: pageUrl(slug, "") })) });
export const TAP = chung("tap", "mic", "Tập nói", [["practice", "Phòng tập nói"], ["voice", "Giọng đọc"]]);
export const TULIEU = chung("tulieu", "folder", "Kho tư liệu", [["khoytuong", "Kho ý tưởng"], ["pinstock", "Stock Pinterest"], ["snap", "Chụp hình"]]);
export function tabOn(t, slug, q) {
  if (t.slug !== slug) return false;
  if (slug === "posts") return q.get("v") === "brand";
  if (slug === "long") return (q.get("desk") === "1") === (t.extra === "desk=1");
  return !(slug === "remotion" && !q.get("p"));   // remotion?chat=… là trang của phiên chat, không thuộc dự án
}

export default function Tabs() {
  const { pid, slug, project } = useApp(), { search } = useLocation(), q = new URLSearchParams(search);
  const g = [LIVE, TAP, TULIEU].find(x => x.tabs.some(t => t.slug === slug)) || groupsOf(pid, (project && project.stats) || {}).find(g => g.tabs.some(t => tabOn(t, slug, q)));
  useEffect(() => { document.body.classList.toggle("rr-hastabs", !!g); return () => document.body.classList.remove("rr-hastabs"); }, [!!g]);
  useEffect(() => { const e = document.querySelector("#rr-tabs .on"); if (e) e.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [slug, search]);
  if (!g) return null;
  return <nav id="rr-tabs" aria-label={g.label}>
    {g.tabs.map(t => { const on = tabOn(t, slug, q); return <Go key={t.label} to={t.to} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>{t.label}{t.n ? <i>{t.n}</i> : null}</Go>; })}
    {g.comp && <button type="button" onClick={openComp}>Đối thủ</button>}
  </nav>;
}

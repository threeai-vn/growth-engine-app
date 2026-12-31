// Tập trung 1 dự án 1 lúc. Thanh bên có 2 trạng thái: Home (mọi dự án) hoặc đúng 1 dự án.
// Trạng thái suy từ trang đang mở, đồ nghề chung (Phòng tập nói, Chụp hình…) thì giữ nguyên trạng thái trước đó.
import { GLOBAL_PAGES, NAV, pageUrl } from "../lib/terms.js";

const KEY = "rr-focus";   // riêng từng tab trình duyệt: 2 tab làm 2 dự án không giẫm nhau
export const getFocus = () => { try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; } };
export const setFocus = id => { try { sessionStorage.setItem(KEY, id || ""); } catch { /* bỏ qua */ } };

const HOME = ["home", "batdau", "links"];   // trang gộp mọi dự án: mở là về trạng thái Home

// Bài thuộc bộ lọc: t = theo Trang (mã Trang = mã dự án đã nối) · pj = theo dự án, gồm cả bài của phiên trong dự án chưa gắn Trang nào
export const thuocBai = (b, t, pj) => pj ? b.trang === pj || (!b.trang && b.pid === pj) : !t || b.trang === t;

export function focusOf(slug, search, pid) {
  const q = new URLSearchParams(search);
  if (HOME.includes(slug)) return "";
  if (slug === "chat") return q.has("pj") ? q.get("pj") : getFocus();
  if (slug === "duyetnhanh") return q.get("pj") || "";
  if (GLOBAL_PAGES.includes(slug) || (slug === "remotion" && !q.get("p"))) return getFocus();
  return pid;
}

// việc đang chờ duyệt của 1 dự án (cùng nguồn số với các tab Video)
export const waitOf = s => (s.review || 0) + ((s.ep || {}).review || 0) + ((s.vlong || {}).review || 0) + (s.bia || 0);

// Mục có ở mọi dự án: đổi dự án thì ở lại đúng mục đó
export const CORE = ["script", "posts", "reels", "long", "remo", "vlong", "thumb", "cal", "icp", "brand", "mine", "pat"];
export const urlOf = (k, p) => k === "brand" ? pageUrl("posts", p, "v=brand") : pageUrl(NAV[k][2], p);
// vào 1 dự án (Home, thanh bên, ⌘K): mở Phiên chat của dự án, trang Chat tự chọn phiên gần nhất (auto=1)
export const enterUrl = p => pageUrl("chat", "", "pj=" + encodeURIComponent(p) + "&auto=1");

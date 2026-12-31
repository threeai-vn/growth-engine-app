// Gọi API máy chủ Python. Lỗi mạng / lỗi máy chủ đều trả {error} để trang hiện thông báo, không văng.
// api("/api/x?p=..")            → GET
// api("/api/x?..", body)        → POST, body = object (gửi JSON) | true (POST rỗng) | File/Blob/FormData (gửi nguyên)
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

export async function api(path, body) {
  try {
    const opt = body === undefined ? { cache: "no-store" } : { method: "POST", ...(body === true ? {} : { body: typeof body === "string" || body instanceof Blob || body instanceof FormData ? body : JSON.stringify(body) }) };
    const r = await fetch(path, opt);
    const tx = await r.text();
    try { return JSON.parse(tx); } catch { return r.ok ? { text: tx } : { error: `Máy chủ trả lỗi ${r.status}` }; }
  } catch {
    return { error: "Không gọi được máy chủ" };
  }
}

// Dự án đang mở: ?p= trên URL, không có thì dự án mở gần nhất (giống rrPid cũ, mặc định dự án mẫu). Đổi theo URL.
export function usePid() {
  const { search, pathname } = useLocation(), q = new URLSearchParams(search);
  const p = q.get("p") || (/\/chat$/.test(pathname) && q.get("pj"));   // phiên chat của 1 dự án cũng là đang ở dự án đó
  if (p) { try { localStorage.setItem("rr-last-p", p); } catch {} return p; }
  try { return sessionStorage.getItem("rr-focus") || localStorage.getItem("rr-last-p") || "kenh-cua-toi"; } catch { return "kenh-cua-toi"; }
}
export const pq = pid => "p=" + encodeURIComponent(pid);

// Gọi lại fn mỗi ms (bỏ qua khi tab ẩn). fn lấy bản mới nhất mỗi lần, không cần khai deps.
export function usePoll(fn, ms, on = true, luon = false) {   // luon: chạy cả khi tab bị che (cửa sổ nổi Bàn live)
  const f = useRef(fn); f.current = fn;
  useEffect(() => {
    if (!on) return;
    const tick = () => { if (luon || !document.hidden) f.current(); };
    tick(); const t = setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [ms, on, luon]);
}

// localStorage an toàn (riêng tư / bị chặn vẫn chạy)
export const mem = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
export const esc = x => String(x == null ? "" : x).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

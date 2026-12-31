import { getRemotionEnvironment } from "remotion";

// Growth Engine (cổng 8765) nhúng Studio trong khung: bảng Duyệt bản dựng gửi {rr: "goto", id} để chuyển composition ngay trong Studio,
// không tải lại trang (Studio nghe popstate). Chỉ nhận tin từ Growth Engine trên máy này.
if (typeof window !== "undefined" && getRemotionEnvironment().isStudio && !(window as unknown as { __rrGoto?: boolean }).__rrGoto) {
  (window as unknown as { __rrGoto?: boolean }).__rrGoto = true;
  window.addEventListener("message", (e) => {
    if (!/^http:\/\/(127\.0\.0\.1|localhost):8765$/.test(e.origin)) return;
    const d = e.data as { rr?: string; id?: string };
    if (d?.rr !== "goto" || !d.id || !/^[\w-]+$/.test(d.id) || window.location.pathname === "/" + d.id) return;
    window.history.pushState({}, "", "/" + d.id);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}
import { MyComposition } from "./Composition";
import { ChatCutComps } from "./chatcut/ChatCut";

export const RemotionRoot: React.FC = () => (
  <>
    <MyComposition />
    <ChatCutComps />
  </>
);

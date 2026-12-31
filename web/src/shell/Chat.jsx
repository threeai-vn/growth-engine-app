// Khung chat với Claude (FULL QUYỀN: sửa file, chạy lệnh). Chuyển từ tools/sidebar.js. 24/12/2026: bỏ nút Chat nhanh và ⌘J; khung chỉ mở từ nút trong trang (Nhờ Claude sửa, Hỏi Claude…).
// Khung nằm ngoài vùng trang nên chuyển trang không mất cuộc trò chuyện đang chạy.
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../lib/app.jsx";
import { mem } from "../lib/api.js";

const Body = lazy(() => import("./ChatBody.jsx"));   // 22/12/2026: ruột khung dùng chung cách hiện với trang Chat lớn
let setOpenG = () => {};
let openG = false, setTextG = () => {};
export const openChat = () => setOpenG(true);
// Mở chat và soạn sẵn câu hỏi (anh sửa rồi bấm Gửi, không tự gửi). Trang Kênh của mình dùng cho "💬 Hỏi Claude".
export const askChat = t => { setTextG(t); mem("rr-chat-draft", t); setOpenG(true); };
// Mở chat và GỬI luôn (05/12, góp ý tô chữ ở Kịch bản quay). Đang bận thì để sẵn trong ô soạn.
let sendG = () => false;
export const sendChat = t => { setOpenG(true); const thu = n => sendG(t) || (n > 0 ? setTimeout(() => thu(n - 1), 150) : setTextG(t)); setTimeout(() => thu(20), 60); };
export const closeChat = () => setOpenG(false);
window.rrChat = { open: openChat, close: closeChat, ask: t => askChat(t) };

export { md } from "../lib/md.js";
export default function Chat() {
  const { pid, slug, reg, refresh } = useApp();
  const nav = useNavigate();
  const [open0, setOpen] = useState(false);
  const open = open0 && slug !== "chat";   // 16/12/2026: đang ở trang chat lớn thì khung nhanh nhường chỗ
  const [ever, setEver] = useState(open);   // chỉ tải ruột khung lần đầu mở
  const bind = useRef({});
  setOpenG = setOpen; openG = open;
  setTextG = t => bind.current.setText ? bind.current.setText(t) : mem("rr-chat-draft", t);
  sendG = t => bind.current.send ? (bind.current.send(t), true) : false;
  useEffect(() => { if (open) setEver(true); document.body.classList.toggle("rr-chat", open); const t = setTimeout(() => dispatchEvent(new Event("resize")), 260); return () => clearTimeout(t); }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = e => { if (e.key === "Escape" && openG && !document.querySelector("#rc.open,dialog[open],[role=dialog],#rk .sl-m")) { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("keydown", k, true); return () => document.removeEventListener("keydown", k, true);
  }, []);
  const toBig = () => { const id = mem("rr-chat-" + pid) || ""; setOpen(false); nav("/chat" + (id ? "?c=" + id : "")); };
  return <div id="rk" className={open ? "open" : ""} aria-hidden={!open}>
    {ever && <Suspense fallback={<p className="rk-load">Đang mở khung chat…</p>}><Body pid={pid} slug={slug} reg={reg} refresh={refresh} open={open} close={() => setOpen(false)} toBig={toBig} bind={bind} /></Suspense>}
  </div>;
}

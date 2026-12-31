// Khung app: thanh bên + thanh bước + vùng trang + chat + hộp Đối thủ + phím tắt. Chuyển trang chỉ thay vùng <Outlet />, khung đứng yên.
import { Outlet } from "react-router-dom";
import { AiProvider, useAi } from "../lib/ai.jsx";
import { AppProvider } from "../lib/app.jsx";
import Sidebar from "./Sidebar.jsx";
import Chat from "./Chat.jsx";
import Competitors from "./Competitors.jsx";
import Keys from "./Keys.jsx";
import FlowBar from "./FlowBar.jsx";
import Tabs from "./Tabs.jsx";
import ProjectDialogs from "./ProjectDlg.jsx";
import Settings from "./Settings.jsx";
import Locked from "./Locked.jsx";
import "./shell.css";
import "../lib/toast.js";

// Chưa nối AI nào: không dựng khung app, không trang nào chạy (21/12/2026). Máy chủ cũng chặn API lúc khoá.
export default function Layout() {
  return <AiProvider><Gate /></AiProvider>;
}

function Gate() {
  const { ai } = useAi();
  if (!ai || !ai.open) return <Locked />;
  return (
    <AppProvider>
      <Sidebar />
      <div id="rr-page">
        <Tabs />
        <FlowBar />
        <Outlet />
      </div>
      <Chat />
      <Competitors />
      <Keys />
      <ProjectDialogs />
      <Settings />
    </AppProvider>
  );
}

import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import "./theme.css";
import Layout from "./shell/Layout.jsx";
import NotFound from "./NotFound.jsx";
import Boundary from "./shell/Boundary.jsx";

// Định tuyến TỰ ĐỘNG: mỗi file src/pages/<slug>.jsx là trang /app/<slug>.
const PAGES = import.meta.glob("./pages/*.jsx");
const routes = Object.entries(PAGES).map(([f, load]) => {
  const slug = f.slice("./pages/".length, -".jsx".length);
  return { slug, C: lazy(load) };
});

// Trang đã gỡ 25/12/2026: link cũ (chat, tin nhắn, dấu trang) đi tới chỗ thay thế, giữ dự án đang mở
const GONE = { dist: "/calendar", plan: "/scripts", duyetlich: "/duyetnhanh" };
function Moved({ to }) { const p = new URLSearchParams(useLocation().search).get("p"); return <Navigate to={p && !to.includes("?") ? `${to}?p=${encodeURIComponent(p)}` : to} replace />; }

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter basename="/app">
      <Routes>
        <Route element={<Layout />}>
          {routes.map(({ slug, C }) => (
            <Route key={slug} path={"/" + slug} element={<Boundary key={slug}><Suspense fallback={null}><C /></Suspense></Boundary>} />
          ))}
          <Route path="/" element={<Navigate to="/home" replace />} />   {/* 21/12/2026: mở app là vào Trang chủ */}
          <Route path="/projects" element={<Navigate to="/home" replace />} />   {/* 21/12/2026: bỏ trang Dự án, quản lý trên thanh bên */}
          {Object.entries(GONE).map(([k, to]) => <Route key={k} path={"/" + k} element={<Moved to={to} />} />)}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>
);

// Xưởng ảnh bìa · bộ vẽ DUY NHẤT (24/11/2026): cùng một đoạn code vẽ khung sửa trực tiếp trong trang, 3 thẻ concept
// và bản chụp PNG (tools/xuong_render.html → Chrome headless trong tools/thumb_make.py), nên ảnh đăng = đúng cái anh thấy.
// Hai kiểu (tpl):
//   "flat" (mặc định) — chép từ raea/edu12/thumb.tsx: nền phẳng, mặt viền trắng kiểu sticker, quầng sáng sau mặt, ô icon Lucide.
//   "v3"  (24/11/2026, anh chọn) — chép từ raea/edu12/thumb_v2.tsx (Var, VARS v3): 3 lớp nền → VẬT CHÍNH (thẻ chat…) có quầng
//          chanh → mặt chỉnh màu viền sáng chanh → chữ (từ khoá trong hộp chanh).
// Ô của concept: tx ty fs (chữ) · faceX (tâm 0–1) faceY (dời dọc px) faceH (thân cao × khung) flip faceStyle ("sticker"|"glow")
//   vien, light, txt (25/11/2026): xem vienOf / lightOf / txtOf · bg ("purple"|"navy"|"lav"|"purple-r"|"room" + bgImg, shade) · màu chữ "" | lime | pink | box · obj {kind chat|versus|split|none, x, y, rot, scale, data}
//   xuongHTML(c, faces, base) · mountXuong(el, c, faces, base, w) → k · xuongLayout(c, faces) · xuongBoxes(c, faces, el?)
(() => {
  const W = 1280, H = 720;
  const NAVY = "#14112B", LIME = "#D4FF4F", PURPLE = "#4327D9", PINK = "#FE86A9", LAV = "#F6F4FB", WHITE = "#FFFFFF", MUTE = "#6B6590";
  const COL = { lime: LIME, pink: PINK, purple: PURPLE, navy: NAVY, lav: LAV, "": WHITE };
  // Lucide 0.460 (ISC), chép từ raea/edu12/icons.ts
  const ICONS = {"arrow-right":[["path",{"d":"M5 12h14"}],["path",{"d":"m12 5 7 7-7 7"}]],"arrow-left-right":[["path",{"d":"M8 3 4 7l4 4"}],["path",{"d":"M4 7h16"}],["path",{"d":"m16 21 4-4-4-4"}],["path",{"d":"M20 17H4"}]],"book-open":[["path",{"d":"M12 7v14"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"}]],"bot":[["path",{"d":"M12 8V4H8"}],["rect",{"width":"16","height":"12","x":"4","y":"8","rx":"2"}],["path",{"d":"M2 14h2"}],["path",{"d":"M20 14h2"}],["path",{"d":"M15 13v2"}],["path",{"d":"M9 13v2"}]],"calendar-days":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 14h.01"}],["path",{"d":"M12 14h.01"}],["path",{"d":"M16 14h.01"}],["path",{"d":"M8 18h.01"}],["path",{"d":"M12 18h.01"}],["path",{"d":"M16 18h.01"}]],"check":[["path",{"d":"M20 6 9 17l-5-5"}]],"circle-check":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]],"circle-help":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"}],["path",{"d":"M12 17h.01"}]],"clock":[["circle",{"cx":"12","cy":"12","r":"10"}],["polyline",{"points":"12 6 12 12 16 14"}]],"cloud-rain":[["path",{"d":"M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"}],["path",{"d":"M16 14v6"}],["path",{"d":"M8 14v6"}],["path",{"d":"M12 16v6"}]],"coins":[["circle",{"cx":"8","cy":"8","r":"6"}],["path",{"d":"M18.09 10.37A6 6 0 1 1 10.34 18"}],["path",{"d":"M7 6h1v4"}],["path",{"d":"m16.71 13.88.7.71-2.82 2.82"}]],"droplets":[["path",{"d":"M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z"}],["path",{"d":"M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"}]],"gauge":[["path",{"d":"m12 14 4-4"}],["path",{"d":"M3.34 19a10 10 0 1 1 17.32 0"}]],"hand":[["path",{"d":"M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"}],["path",{"d":"M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"}],["path",{"d":"M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"}],["path",{"d":"M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"}]],"handshake":[["path",{"d":"m11 17 2 2a1 1 0 1 0 3-3"}],["path",{"d":"m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"}],["path",{"d":"m21 3 1 11h-2"}],["path",{"d":"M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"}],["path",{"d":"M3 4h8"}]],"hourglass":[["path",{"d":"M5 22h14"}],["path",{"d":"M5 2h14"}],["path",{"d":"M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"}],["path",{"d":"M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"}]],"lock":[["rect",{"width":"18","height":"11","x":"3","y":"11","rx":"2","ry":"2"}],["path",{"d":"M7 11V7a5 5 0 0 1 10 0v4"}]],"message-circle":[["path",{"d":"M7.9 20A9 9 0 1 0 4 16.1L2 22Z"}]],"mountain":[["path",{"d":"m8 3 4 8 5-5 5 15H2L8 3z"}]],"phone":[["path",{"d":"M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"}]],"repeat":[["path",{"d":"m17 2 4 4-4 4"}],["path",{"d":"M3 11v-1a4 4 0 0 1 4-4h14"}],["path",{"d":"m7 22-4-4 4-4"}],["path",{"d":"M21 13v1a4 4 0 0 1-4 4H3"}]],"send":[["path",{"d":"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"}],["path",{"d":"m21.854 2.147-10.94 10.939"}]],"shield-check":[["path",{"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"}],["path",{"d":"m9 12 2 2 4-4"}]],"sprout":[["path",{"d":"M7 20h10"}],["path",{"d":"M10 20c5.5-2.5.8-6.4 3-10"}],["path",{"d":"M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"}],["path",{"d":"M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"}]],"star":[["path",{"d":"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"}]],"store":[["path",{"d":"m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"}],["path",{"d":"M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"}],["path",{"d":"M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"}],["path",{"d":"M2 7h20"}],["path",{"d":"M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"}]],"sun":[["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M12 2v2"}],["path",{"d":"M12 20v2"}],["path",{"d":"m4.93 4.93 1.41 1.41"}],["path",{"d":"m17.66 17.66 1.41 1.41"}],["path",{"d":"M2 12h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"m6.34 17.66-1.41 1.41"}],["path",{"d":"m19.07 4.93-1.41 1.41"}]],"tag":[["path",{"d":"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"}],["circle",{"cx":"7.5","cy":"7.5","r":".5","fill":"currentColor"}]],"target":[["circle",{"cx":"12","cy":"12","r":"10"}],["circle",{"cx":"12","cy":"12","r":"6"}],["circle",{"cx":"12","cy":"12","r":"2"}]],"timer":[["line",{"x1":"10","x2":"14","y1":"2","y2":"2"}],["line",{"x1":"12","x2":"15","y1":"14","y2":"11"}],["circle",{"cx":"12","cy":"14","r":"8"}]],"toggle-left":[["rect",{"width":"20","height":"12","x":"2","y":"6","rx":"6","ry":"6"}],["circle",{"cx":"8","cy":"12","r":"2"}]],"toggle-right":[["rect",{"width":"20","height":"12","x":"2","y":"6","rx":"6","ry":"6"}],["circle",{"cx":"16","cy":"12","r":"2"}]],"tractor":[["path",{"d":"m10 11 11 .9a1 1 0 0 1 .8 1.1l-.665 4.158a1 1 0 0 1-.988.842H20"}],["path",{"d":"M16 18h-5"}],["path",{"d":"M18 5a1 1 0 0 0-1 1v5.573"}],["path",{"d":"M3 4h8.129a1 1 0 0 1 .99.863L13 11.246"}],["path",{"d":"M4 11V4"}],["path",{"d":"M7 15h.01"}],["path",{"d":"M8 10.1V4"}],["circle",{"cx":"18","cy":"18","r":"2"}],["circle",{"cx":"7","cy":"15","r":"5"}]],"truck":[["path",{"d":"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"}],["path",{"d":"M15 18H9"}],["path",{"d":"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"}],["circle",{"cx":"17","cy":"18","r":"2"}],["circle",{"cx":"7","cy":"18","r":"2"}]],"user-round":[["circle",{"cx":"12","cy":"8","r":"5"}],["path",{"d":"M20 21a8 8 0 0 0-16 0"}]],"users-round":[["path",{"d":"M18 21a8 8 0 0 0-16 0"}],["circle",{"cx":"10","cy":"8","r":"5"}],["path",{"d":"M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3"}]],"wheat":[["path",{"d":"M2 22 16 8"}],["path",{"d":"M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"}],["path",{"d":"M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"}],["path",{"d":"M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"}],["path",{"d":"M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4Z"}],["path",{"d":"M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z"}],["path",{"d":"M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z"}],["path",{"d":"M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z"}]],"waves":[["path",{"d":"M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"}],["path",{"d":"M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"}],["path",{"d":"M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"}]],"zap":[["path",{"d":"M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"}]],"lightbulb":[["path",{"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"}],["path",{"d":"M9 18h6"}],["path",{"d":"M10 22h4"}]]};
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const FAM = "XuongLexend";   // tên riêng để không đụng Lexend của giao diện (có thể là bản khác)
  if (typeof document !== "undefined" && !document.getElementById("xuong-font")) {
    const st = document.createElement("style"); st.id = "xuong-font";
    st.textContent = "@font-face{font-family:'" + FAM + "';src:url('/fonts/Lexend.ttf');font-weight:100 900;font-display:block}";
    document.head.appendChild(st);
  }
  const LX = "font-family:'" + FAM + "';font-weight:900;letter-spacing:-0.04em;";
  const icon = (n, size, color = NAVY, sw = 2.6) => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="' + sw +
    '" stroke-linecap="round" stroke-linejoin="round" style="display:block;flex-shrink:0">' +
    (ICONS[n] || []).map(([t, a]) => "<" + t + Object.entries(a).map(([k, v]) => " " + k + '="' + esc(v) + '"').join("") + "/>").join("") + "</svg>";

  // 25/11/2026 · khuôn "st" (studio đen / trắng): mặt thật đã đánh đèn (tools/thumb_bomat.py) có 2 bản theo phông, chữ sạch không hộp viền, logo AI kéo thả
  const stK = c => c.tpl === "thp" ? "den" : c.bg === "st-trang" || c.bg === "st-tim" || (c.tpl === "st" && !["st-den", "navy", "room"].includes(c.bg)) ? "trang" : "den";   // st-tim (25/11, anh chọn vì nổi giữa feed): nền tím + mặt đánh đèn bản trắng
  const faceOf = (c, faces) => { const f = (faces || []).find(f => f.id === c.face) || (faces || [])[0] || null; return f && f.var ? { ...f, ...(f.var[stK(c)] || f.var.trang || f.var.den) } : f; };
  const logoSrc = (g, c, lite) => { const s = c.tpl === "st" && (c.bg === "st-trang" || c.bg === "lav") ? g.trang : g.den || g.src; if (/^\//.test(String(s))) return s; return "/ai-logos/" + (lite ? "nho/" + String(s).replace(".png", ".webp") : s); };
  const logoCss = g => "left:" + num(g.x, 60) + "px;top:" + num(g.y, 470) + "px;width:" + num(g.w, g.s, 150) + "px;height:" + num(g.s, 150) + "px;transform:rotate(" + num(g.rot, 0) + "deg);";   // g.w (28/11): logo chữ ngang rộng hơn cao
  // 28/11/2026: g.tile = ô bo góc nền trắng sau logo (logo chữ tối như Whimsical, FireGroup đứng trên nền đen)
  const logosHTML = (c, lite) => (c.logos || []).map((g, i) => '<img data-lg="' + i + '" alt="" draggable="false" src="' + esc(logoSrc(g, c, lite)) + '" style="position:absolute;max-width:none;object-fit:contain;box-sizing:border-box;' + logoCss(g) +
    (g.r ? "border-radius:" + num(g.r) + "px;" : "") + (g.tile ? "background:#FFFFFF;border-radius:" + Math.round(num(g.s, 150) * .22) + "px;padding:" + Math.round(num(g.s, 150) * .14) + "px;" : "") + (c.tpl === "thp" && !lite ? "filter:drop-shadow(0 10px 22px rgba(0,0,0,.55));" : "") + '">').join("");
  const stBg = (c, L) => { const x = Math.round(L.faceX * 100) + "%"; return '<div data-x="stbg" style="position:absolute;inset:0;background:' + stGrad(c, x) + '"></div>' + lightHTML(c, L); };
  // 25/11/2026 · nền, viền, đèn, bóng chữ là 4 ô RIÊNG (trước đây dồn vào tpl nên bấm cái này đổi cái kia). Ô trống = vẽ y như bìa cũ.
  //   vien "none"|"sticker"|"glow" · light {on, x, y (0–1 khung; trống = theo mặt), color, p đậm 0–1, s cỡ} · txt "hard"|"clean"
  const vienOf = (c, L) => c.vien || (L.v4 ? "none" : L.st ? (c.bg === "st-tim" && c.faceStyle !== "none" ? "sticker" : "none") : c.faceStyle || (L.v3 ? "glow" : "sticker"));
  const txtOf = (c, L) => c.txt || (L.v4 || (L.st && !L.tim) ? "clean" : "hard");
  const LIGHT0 = (c, L) => L.v4 ? { on: true, y: .472, color: "#A087FF", p: .85, s: .72 }
    : L.st && c.bg === "st-tim" ? { on: true, y: .46, color: "#6446F2", p: 1, s: 1 } : L.st && c.bg === "st-den" ? { on: true, y: .46, color: "#6B7078", p: .3, s: 1 }
    : L.st && c.bg === "st-trang" ? { on: true, y: .46, color: "#FFFFFF", p: .8, s: 1 } : L.v3 ? { on: false, y: .46, color: "#A087FF", p: .8, s: .85 } : { on: true, y: .64, color: "#FFFFFF", p: .28, s: .57 };
  const lightOf = (c, L) => { const d = LIGHT0(c, L), l = c.light || {}; return { on: typeof l.on === "boolean" ? l.on : d.on, x: num(l.x, L.faceX), y: num(l.y, d.y), color: /^#[0-9a-f]{6}$/i.test(l.color || "") ? l.color : d.color, p: num(l.p, d.p), s: num(l.s, d.s), follow: l.x === undefined || l.x === null, own: !!c.light }; };
  const lightBg = l => { const r = [1, 3, 5].map(i => parseInt(l.color.slice(i, i + 2), 16)).join(","), R = Math.round(680 * l.s);
    return "radial-gradient(circle " + R + "px at " + Math.round(l.x * W) + "px " + Math.round(l.y * H) + "px,rgba(" + r + "," + l.p + ") 0%,rgba(" + r + "," + (l.p * .47).toFixed(3) + ") 48%,rgba(" + r + ",0) 100%)"; };
  const lightHTML = (c, L) => { if (!c.light) return ""; const l = lightOf(c, L); return l.on ? '<div data-x="light" style="position:absolute;inset:0;background:' + lightBg(l) + '"></div>' : ""; };
  const stGrad = (c, x) => c.light ? (c.bg === "st-tim" ? PURPLE : stK(c) === "trang" ? "#AEB1B5" : "#0A0B0C") : c.bg === "st-tim" ? "radial-gradient(ellipse 58% 86% at " + x + " 46%,#6446F2 0%,#4B2EE0 50%,#4327D9 100%)" : stK(c) === "trang" ? "radial-gradient(ellipse 62% 92% at " + x + " 46%,#EDEEF0 0%,#D6D8DB 45%,#AEB1B5 100%)" : "radial-gradient(ellipse 60% 90% at " + x + " 46%,#26282A 0%,#17181A 48%,#0A0B0C 100%)";
  const stCol = (c, col) => stK(c) === "trang" ? { lime: PURPLE, pink: "#E5246C", "": "#0F1013" }[col || ""] || "#0F1013" : { lime: LIME, pink: PINK, "": WHITE }[col || ""] || WHITE;
  const num = (...a) => { for (const v of a) if (v !== undefined && v !== null && v !== "" && !Number.isNaN(+v)) return +v; return 0; };
  // mặt: ảnh 1920×1080 đã tách nền; thân cao h × khung, tâm thân ở x, chạm đáy (+ dời dọc y); flip = lật gương
  const place = (f, h, x, y, flip, pad) => {
    // 23/11/2026: ảnh chụp (faces/photos.json) có kích thước riêng f.w × f.h; khung video mặc định 1920×1080
    const IW = f.w || 1920, IH = f.h || 1080;
    const [bx, by, bw, bh] = f.body || [0.2, 0.1, 0.6, 0.9], s = (H * h) / (bh * IH), w = IW * s;
    const cx = flip ? 1 - (bx + bw / 2) : bx + bw / 2;
    const left = x * W - cx * w, top = H - (by + bh) * IH * s + pad + y, b = f.box || [0.35, 0.3, 0.25, 0.4];
    return { s, w, h: IH * s, left, top, flip, headL: left + (flip ? 1 - b[0] - b[2] : b[0]) * w };
  };
  // cỡ chữ vừa khoảng trống bên trái mặt (Lexend 900 hoa ≈ 0,7em mỗi ký tự, khoảng cách từ 0,155em)
  const fitFs = (lines, room) => Math.min(168, ...(lines || []).map(ln => room / (ln.reduce((a, [w]) => a + String(w || "").length * 0.7, 0) + (ln.length - 1) * 0.155)));
  const OBJ0 = { img: { x: 60, y: 300, rot: -4 }, chat: { x: 54, y: 318, rot: -4 }, versus: { x: 60, y: 360, rot: 0 }, split: { x: 40, y: 330, rot: 0 } };
  const layout = (c, faces) => {
    const a = c.auto || {}, f = faceOf(c, faces), v4 = c.tpl === "v4", st = c.tpl === "st", tim = st && !["st-den", "st-trang", "lav"].includes(c.bg), thp = c.tpl === "thp", v3 = c.tpl === "v3" || v4 || st || thp;
    const faceX = num(a.faceX, c.faceX, v3 ? 0.79 : 0.72), faceH = num(a.faceH, c.faceH, v3 ? 0.95 : 1.1), faceY = num(a.faceY, c.faceY, 0);
    const tx = num(a.tx, c.tx, v3 ? 52 : 56), ty = num(a.ty, c.ty, v3 ? 34 : 52);
    const p = f ? place(f, faceH, faceX, faceY, !!c.flip, v3 ? 4 : 6) : null;
    const fit = fitFs(c.lines, (p ? p.headL : W * 0.6) - tx - 30);
    const fs = Math.max(20, Math.round(num(a.fs, c.fs, Number.isFinite(fit) && fit > 0 ? fit : 120)));
    const o = c.obj && c.obj.kind && c.obj.kind !== "none" ? c.obj : null, o0 = o ? OBJ0[o.kind] || OBJ0.chat : null;
    const obj = o ? { kind: o.kind, x: num(o.x, o0.x), y: num(o.y, o0.y), rot: num(o.rot, o0.rot), scale: num(o.scale, 1) || 1, data: o.data || {} } : null;
    return { f, p, faceX, faceH, faceY, tx, ty, fs, obj, v3, v4, st, tim, thp, glow: (c.faceStyle || (v3 ? "glow" : "sticker")) === "glow", dark: c.bg === "navy" };
  };

  // ---- nền ----
  const bgHTML = (c, base) => {
    if (c.bg === "purple-r") return '<div style="position:absolute;inset:0;background:radial-gradient(circle at 70% 45%, #6A4DF0 0%, ' + PURPLE + ' 45%, #2A178F 100%)"></div>';
    if (c.bg === "navy-r") return '<div style="position:absolute;inset:0;background:radial-gradient(circle at 70% 45%, #2C2470 0%, ' + NAVY + ' 60%)"></div>';
    if (c.bg === "room" && c.bgImg) { const sh = num(c.shade, 0.25);
      return '<img alt="" src="' + esc((base || "") + c.bgImg) + '" style="position:absolute;inset:0;width:' + W + "px;height:" + H + 'px;object-fit:cover' + (c.tpl === "v4" ? ";filter:blur(9px) saturate(.6);transform:scale(1.06)" : "") + '">' +
        '<div style="position:absolute;inset:0;background:linear-gradient(90deg, rgba(20,17,43,' + sh + ') 0%, rgba(20,17,43,' + sh * 0.4 + ') 55%, rgba(20,17,43,0) 100%)"></div>'; }
    return "";
  };
  const BGCOL = c => c.bg === "room" || c.bg === "purple-r" || c.bg === "navy-r" ? NAVY : COL[c.bg] || PURPLE;

  // ---- vật chính (chép ChatCard / Bubble / Versus / Split của thumb_v2.tsx) ----
  const bubble = (who, s) => '<div style="align-self:' + (who === "k" ? "flex-start" : "flex-end") + ';max-width:430px"><div style="' + LX +
    "font-size:27px;line-height:1.2;padding:14px 20px;border-radius:22px;background:" + (who === "k" ? "#EEEBF8" : PURPLE) + ";color:" + (who === "k" ? NAVY : WHITE) + '">' + esc(s) + "</div></div>";
  const chat = d => '<div style="width:520px;background:' + WHITE + ";border-radius:30px;border:4px solid " + NAVY + ";box-shadow:0 16px 0 " + NAVY + ';overflow:hidden;box-sizing:border-box">' +
    '<div style="display:flex;align-items:center;gap:14px;padding:16px 20px;border-bottom:3px solid #E4E0F5">' +
      '<div style="width:50px;height:50px;border-radius:99px;background:' + LIME + ";border:3px solid " + NAVY + ';display:flex;align-items:center;justify-content:center;box-sizing:border-box">' + icon("store", 26) + "</div>" +
      '<div style="' + LX + "font-size:25px;color:" + NAVY + ';flex:1">' + esc(d.shop ?? "Tiệm của mình") + "</div>" +
      '<div style="display:flex;align-items:center;gap:6px;background:' + PURPLE + ";color:" + WHITE + ";" + LX + 'font-size:18px;padding:7px 12px;border-radius:99px">' + icon("bot", 20, WHITE, 2.8) + "AI trực</div></div>" +
    '<div style="display:flex;flex-direction:column;gap:12px;padding:18px 20px 20px">' +
      bubble("k", d.ask ?? "Lấy sỉ 100 cái thì giá sao?") + bubble("ai", d.answer ?? "Dạ, giá sỉ để chủ tiệm báo mình nha") +
      '<div style="align-self:center;display:flex;align-items:center;gap:8px;background:' + PINK + ";color:" + NAVY + ";" + LX + "font-size:22px;padding:8px 18px;border-radius:99px;border:3px solid " + NAVY + '">' +
        icon("hand", 24, NAVY, 3) + esc(d.handoff ?? "Chuyển cho chủ tiệm") + "</div></div></div>";
  const versus = () => { const T = (n, bg, label) => '<div style="display:flex;flex-direction:column;align-items:center;gap:10px"><div style="width:170px;height:170px;border-radius:40px;background:' + bg +
      ";border:5px solid " + NAVY + ";box-shadow:0 14px 0 " + NAVY + ';display:flex;align-items:center;justify-content:center;box-sizing:border-box">' + icon(n, 104, NAVY, 2.4) + '</div><div style="' + LX + "font-size:30px;color:" + WHITE + ";text-shadow:0 4px 0 " + NAVY + '">' + esc(label) + "</div></div>";
    return '<div style="display:flex;align-items:center;gap:26px">' + T("bot", LAV, "AI") + '<div style="' + LX + "font-size:110px;color:" + LIME + ";text-shadow:0 8px 0 " + NAVY + ';margin-top:-40px">?</div>' + T("user-round", LIME, "Bạn") + "</div>"; };
  const split = () => {
    const row = (n, s, col) => '<div style="display:flex;align-items:center;gap:12px"><div style="width:44px;height:44px;border-radius:12px;background:' + col + ";border:3px solid " + NAVY + ';display:flex;align-items:center;justify-content:center;box-sizing:border-box">' + icon(n, 24, NAVY, 3) + '</div><div style="' + LX + "font-size:26px;color:" + NAVY + '">' + esc(s) + "</div></div>";
    const card = (head, hc, rows, rot) => '<div style="width:300px;flex:none;box-sizing:border-box;background:' + WHITE + ";border-radius:26px;border:4px solid " + NAVY + ";box-shadow:0 14px 0 " + NAVY + ";transform:rotate(" + rot + 'deg);padding:16px 18px 20px;display:flex;flex-direction:column;gap:12px">' +
      '<div style="' + LX + "font-size:30px;color:" + NAVY + ";background:" + hc + ';align-self:flex-start;padding:4px 14px;border-radius:12px">' + esc(head) + "</div>" + rows.map(r => row(...r, hc)).join("") + "</div>";
    return '<div style="display:flex;align-items:flex-start">' + card("AI làm", LAV, [["message-circle", "Trả lời khách"], ["clock", "Trực 24/7"], ["repeat", "Việc lặp lại"]], -5) +
      card("Mình giữ", LIME, [["handshake", "Chốt giá sỉ"], ["target", "Quyết định"], ["users-round", "Quan hệ"]], 4) + "</div>";
  };
  const itemImg = (d, base) => '<img alt="" draggable="false" src="' + esc((base || "") + "items/" + (d.src || "")) + '" style="display:block;width:420px;height:420px;object-fit:contain;filter:drop-shadow(0 24px 30px rgba(8,4,40,.55))">';
  // vật: đặt góc trên trái ở (x, y), xoay quanh tâm của nó, phóng quanh góc trên trái (như thumb_v2.tsx)
  const objCss = o => "left:" + o.x + "px;top:" + o.y + "px;transform:scale(" + o.scale + ") translate(50%,50%) rotate(" + o.rot + "deg) translate(-50%,-50%);";
  const glowObjCss = o => "left:" + (o.x + 260 - 320) + "px;top:" + (o.y + 170 - 320) + "px;";

  // ---- chữ ----
  const word = (s, col, i, j, L, c) => L.st && !L.tim
    ? '<span data-w="' + i + "-" + j + '" style="' + (col === "box" ? "color:" + (stK(c) === "trang" ? WHITE : "#0F1013") + ";background:" + (stK(c) === "trang" ? PURPLE : LIME) + ";padding:.0em .16em .2em;border-radius:.12em;display:inline-block" + (c.txt === "hard" ? ";text-shadow:none" : "") : "color:" + stCol(c, col)) + '">' + esc(s) + "</span>"
    : col === "box" && txtOf(c, L) === "clean"
    ? '<span data-w="' + i + "-" + j + '" style="color:' + NAVY + ";background:" + LIME + ';padding:.02em .16em .08em;border-radius:.16em;display:inline-block;text-shadow:none">' + esc(s) + "</span>"
    : col === "box"
    ? '<span data-w="' + i + "-" + j + '" style="color:' + NAVY + ";background:" + LIME + ";padding:.04em .12em .1em;border-radius:.12em;box-shadow:0 .08em 0 " + NAVY + ';transform:rotate(-2deg);display:inline-block;text-shadow:none">' + esc(s) + "</span>"
    : '<span data-w="' + i + "-" + j + '" style="color:' + (COL[col || ""] || WHITE) + '">' + esc(s) + "</span>";

  const html = (c, faces, base, w) => {
    const lite = w && w < 220;   // thẻ nhỏ: ảnh nhỏ, không hiệu ứng (25/11: 13 thẻ vẽ ảnh 4K + filter làm lag máy)
    if (c.tpl === "anh") return '<img alt="" src="' + esc((base || "") + ((w && w <= 420 && c.anhNho) || c.anh || "")) + '" style="display:block;width:' + W + "px;height:" + H + 'px;object-fit:cover">';   // 28/12/2026: bìa làm sẵn (tools/thumb_anh.py), chỉ xem thử + kiểm + chốt
    if (c.tpl === "thp") return thpHTML(c, layout(c, faces), base, lite);
    if (c.tpl === "frame") return frameHTML(c, faces, base, lite);
    const L = layout(c, faces), sh = c.txt === "hard" ? "0 .08em 0 " + NAVY : c.txt === "clean" ? (L.st && !L.tim ? "none" : "0 .03em .18em rgba(12,6,48,.55)") : L.tim ? "0 .07em 0 " + NAVY : L.st ? "none" : L.v4 ? "0 .03em .18em rgba(12,6,48,.55)" : L.v3 ? "0 .08em 0 " + NAVY : "0 13px 0 " + (L.dark ? "#000" : NAVY);
    const lines = (c.lines || []).map((ln, i) => '<div style="display:flex;gap:' + (L.v3 ? "0.2em" : "0.155em") + ';align-items:center;line-height:1">' +
      ln.map(([s, col], j) => word(s, col, i, j, L, c)).join("") + "</div>").join("");
    const tiles = c.tiles && c.tiles.length ? '<div data-x="tiles" style="display:flex;align-items:center;gap:18px;margin-top:26px;font-size:16px">' + c.tiles.map(t => t.bg === "none"
      ? icon(t.icon, 86, WHITE, 3.2)
      : '<div style="width:132px;height:132px;border-radius:30px;background:' + (COL[t.bg] || LIME) + ';display:flex;align-items:center;justify-content:center;box-shadow:0 12px 0 ' + NAVY + '">' + icon(t.icon, 84, NAVY, 2.6) + "</div>").join("") + "</div>" : "";
    const ring = [[0, 7], [7, 0], [0, -7], [-7, 0], [5, 5], [-5, 5], [5, -5], [-5, -5]].map(([x, y]) => "drop-shadow(" + x + "px " + y + "px 0 " + WHITE + ")").join(" ");
    const ringT = [...Array(12)].map((_, i) => { const g = i * Math.PI / 6; return "drop-shadow(" + (Math.cos(g) * 3.1).toFixed(1) + "px " + (Math.sin(g) * 3.1).toFixed(1) + "px .6px " + WHITE + ")"; }).join(" ");
    const vi = c.vien;
    const stk = vi ? L.f && L.f.vien && vi === "sticker" : L.f && L.f.vien && !L.v4 && !L.glow && (!L.st || L.tim) && c.faceStyle !== "none";   // viền trắng in sẵn trong ảnh
    const fsrc = L.f && (stk ? (lite ? L.f.vnho : L.f.vien) : (lite && L.f.nho) || L.f.cut || L.f.img);
    const ff = stk || lite ? "none" : vi === "sticker" ? (L.st ? ringT + " drop-shadow(0 12px 0 " + NAVY + ")" : ring + " drop-shadow(0 14px 0 " + NAVY + ")")
      : vi === "glow" ? "contrast(1.08) saturate(0.88) brightness(1.04) drop-shadow(0 0 3px " + LIME + ") drop-shadow(0 0 26px rgba(212,255,79,.55))"
      : vi === "none" && !L.v4 && !L.tim ? (L.st ? "none" : "drop-shadow(0 14px 34px rgba(16,8,70,.5))") : L.tim ? ((vi || c.faceStyle) === "none" ? "drop-shadow(0 0 34px rgba(16,8,70,.5))" : ringT + " drop-shadow(0 12px 0 " + NAVY + ")") : L.st ? "none" : L.v4 ? "contrast(1.07) saturate(0.82) brightness(1.02) drop-shadow(0 0 22px rgba(150,120,255,.45)) drop-shadow(0 28px 50px rgba(8,4,40,.6))" : L.glow ? "contrast(1.08) saturate(0.88) brightness(1.04) drop-shadow(0 0 3px " + LIME + ") drop-shadow(0 0 26px rgba(212,255,79,.55))" : ring + " drop-shadow(0 14px 0 " + NAVY + ")";
    const o = L.obj;
    return '<div class="xu-frame" style="position:relative;width:' + W + "px;height:" + H + "px;overflow:hidden;background:" + BGCOL(c) + '">' + (L.st && /^st-/.test(c.bg || "") ? stBg(c, L) : bgHTML(c, base) + (L.v4 ? "" : lightHTML(c, L))) +
      (L.v4 ? studioBg(c, L) : "") + (L.v3 || c.light ? "" : '<div data-x="glow" style="position:absolute;left:' + (L.faceX * W - 420) + "px;top:40px;width:840px;height:840px;border-radius:50%;background:radial-gradient(circle, " +
        (L.dark ? "rgba(67,39,217,.75)" : "rgba(255,255,255,.28)") + ' 0%, rgba(0,0,0,0) 65%)"></div>') +
      (o && !L.v4 ? '<div data-x="oglow" style="position:absolute;' + glowObjCss(o) + 'width:640px;height:640px;border-radius:50%;background:radial-gradient(circle, rgba(212,255,79,.32) 0%, rgba(0,0,0,0) 68%)"></div>' : "") +
      (o ? '<div data-x="obj" style="position:absolute;transform-origin:0 0;' + objCss(o) + '">' + (o.kind === "img" ? itemImg(o.data, base) : o.kind === "versus" ? versus() : o.kind === "split" ? split() : chat(o.data)) + "</div>" : "") +
      (L.f ? '<img data-x="face" alt="" draggable="false" src="' + esc((base || "") + "faces/" + fsrc) + '" style="position:absolute;max-width:none;' + faceCss(L) + "filter:" + ff + '">' : "") +
      logosHTML(c, lite) +
      (L.v4 ? '<div style="position:absolute;inset:0;background:linear-gradient(to top, rgba(16,8,60,.62) 0%, rgba(16,8,60,0) 30%)"></div>' : "") +
      '<div data-x="text" style="position:absolute;left:' + L.tx + "px;top:" + L.ty + "px;font-size:" + L.fs + "px;display:flex;flex-direction:column;gap:" + (L.v3 ? 10 : 6) + "px;" + LX + "white-space:nowrap;text-shadow:" + sh + '">' +
        lines + tiles + "</div></div>";
  };
  // 23/11/2026 · khuôn v4 "Studio" (rút từ 56 thumbnail đối thủ: không viền người, nền có chiều sâu, chữ sạch, tím để nổi bật)
  // hạt nhiễu vẽ 1 lần bằng canvas (data URL không có dấu nháy, nhét được vào style="...")
  let GRAIN_URL = "";
  const grain = () => { if (GRAIN_URL || typeof document === "undefined") return GRAIN_URL;
    const cv = document.createElement("canvas"); cv.width = cv.height = 200; const x = cv.getContext("2d"), im = x.createImageData(200, 200);
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0); return (GRAIN_URL = cv.toDataURL("image/png")); };
  const studioBg = (c, L) => (c.bg === "room" && c.bgImg ? "" : '<div style="position:absolute;inset:0;background:' + (c.bg === "purple" ? PURPLE : c.bg === "navy" ? "linear-gradient(160deg,#2B2070 0%,#14112B 60%,#08061A 100%)" : c.bg === "lav" ? "linear-gradient(160deg,#FFFFFF 0%,#F1EEFB 55%,#DCD5F5 100%)" : "linear-gradient(160deg,#3A22C9 0%,#2A168F 55%,#170B5C 100%)") + '"></div>') +
    (c.bg === "room" && c.bgImg ? '<div style="position:absolute;inset:0;background:rgba(40,20,140,.55);mix-blend-mode:multiply"></div>' : "") +
    (c.light ? lightHTML(c, L) : '<div data-x="key" style="position:absolute;left:' + (L.faceX * W - 520) + 'px;top:-180px;width:1040px;height:1040px;border-radius:50%;background:radial-gradient(circle, rgba(160,135,255,.85) 0%, rgba(110,80,245,.4) 32%, rgba(0,0,0,0) 66%)"></div>') +
    '<div style="position:absolute;inset:0;background:radial-gradient(ellipse 85% 85% at 55% 45%, rgba(0,0,0,0) 50%, rgba(8,3,36,.7) 100%)"></div>' +
    (grain() ? '<div style="position:absolute;inset:0;background-image:url(' + grain() + ');opacity:.06;mix-blend-mode:overlay"></div>' : "");
  // ---- 28/11/2026 · khuôn "thp": nền đen + 1 màu cam #FF5000, viền cam,
  //      mặt studio bên phải, 2–4 chữ trắng bên trái, 1 chữ trên khối cam, logo thật (resources/ai-logos), mũi tên tay nối logo ↔ chữ/mặt.
  //      bg: "thp" (đen, viền cam) · "thp-tron" (đen, không viền) · màu chữ: "" trắng · "or" cam · "box" khối cam chữ trắng
  //      arrow {x1,y1,x2,y2,bend (px, + cong lên), w nét, color} · logo {.., tile} · ô trống = như mặc định
  const OR = "#FF5000";
  const arrowHTML = a => { if (!a) return "";
    const x1 = num(a.x1), y1 = num(a.y1), x2 = num(a.x2), y2 = num(a.y2), bd = num(a.bend, 60), sw = num(a.w, 13), col = a.color || WHITE;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, L0 = Math.hypot(dx, dy) || 1, cx = mx - dy / L0 * bd, cy = my + dx / L0 * bd;
    const ang = Math.atan2(y2 - cy, x2 - cx), hl = sw * 3.1, h1 = [x2 - hl * Math.cos(ang - .5), y2 - hl * Math.sin(ang - .5)], h2 = [x2 - hl * Math.cos(ang + .5), y2 - hl * Math.sin(ang + .5)];
    const P = "M" + x1 + " " + y1 + " Q" + cx.toFixed(1) + " " + cy.toFixed(1) + " " + x2 + " " + y2 + " M" + h1[0].toFixed(1) + " " + h1[1].toFixed(1) + " L" + x2 + " " + y2 + " L" + h2[0].toFixed(1) + " " + h2[1].toFixed(1);
    return '<svg data-x="arrow" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" style="position:absolute;left:0;top:0;overflow:visible;filter:drop-shadow(0 6px 10px rgba(0,0,0,.6))"><path d="' + P + '" fill="none" stroke="' + col + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
  // 29/11/2026: c.accent (màu nhấn thay cam) + c.accentInk (màu chữ trên khối)
  const thpWord = (s, col, i, j, c) => col === "box"
    ? '<span data-w="' + i + "-" + j + '" style="color:' + ((c && c.accentInk) || WHITE) + ";background:" + ((c && c.accent) || OR) + ';padding:.02em .16em .1em;border-radius:.1em;display:inline-block;text-shadow:none;box-shadow:0 .06em .2em rgba(0,0,0,.45)">' + esc(s) + "</span>"
    : '<span data-w="' + i + "-" + j + '" style="color:' + (col === "or" ? ((c && c.accent) || OR) : WHITE) + '">' + esc(s) + "</span>";
  const thpHTML = (c, L, base, lite) => {
    const vien = c.bg !== "thp-tron", x = Math.round(L.faceX * 100) + "%";
    // 29/11/2026: thp + bgImg = ảnh thật làm nền (tối + mờ nhẹ, phủ đen bên trái cho chữ); không bgImg thì như cũ
    const bg = (c.bgImg ? '<img alt="" src="' + esc((base || "") + c.bgImg) + '" style="position:absolute;inset:0;width:' + W + 'px;height:' + H + 'px;object-fit:cover;filter:brightness(' + num(c.shade, 0.5) + ') saturate(.8) blur(2px);transform:scale(1.03)">' +
      '<div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(9,9,9,.88) 0%,rgba(9,9,9,.55) 42%,rgba(9,9,9,.12) 72%,rgba(9,9,9,.3) 100%)"></div>'
      : '<div style="position:absolute;inset:0;background:radial-gradient(ellipse 52% 80% at ' + x + ' 42%,#2A2522 0%,#151313 46%,#090909 100%)"></div>') +
      (c.accent ? "" : '<div data-x="glow" style="position:absolute;left:' + (L.faceX * W - 430) + 'px;top:-60px;width:860px;height:860px;border-radius:50%;background:radial-gradient(circle, rgba(255,80,0,.26) 0%, rgba(255,80,0,.08) 40%, rgba(0,0,0,0) 66%)"></div>') +
      (grain() && !lite ? '<div style="position:absolute;inset:0;background-image:url(' + grain() + ');opacity:.05;mix-blend-mode:overlay"></div>' : "");
    const fsrc = L.f && ((lite && L.f.nho) || L.f.cut || L.f.img);
    const lines = (c.lines || []).map((ln, i) => '<div style="display:flex;gap:0.2em;align-items:center;line-height:1">' + ln.map(([s, col], j) => thpWord(s, col, i, j, c)).join("") + "</div>").join("");
    return '<div class="xu-frame" style="position:relative;width:' + W + "px;height:" + H + 'px;overflow:hidden;background:#090909">' + bg +
      (L.f ? '<img data-x="face" alt="" draggable="false" src="' + esc((base || "") + "faces/" + fsrc) + '" style="position:absolute;max-width:none;' + faceCss(L) + "filter:" + (lite ? "none" : (c.accent ? "contrast(1.04) brightness(1.03) drop-shadow(0 24px 40px rgba(0,0,0,.6))" : "contrast(1.04) brightness(1.03) drop-shadow(0 0 30px rgba(255,80,0,.22)) drop-shadow(0 24px 40px rgba(0,0,0,.6))")) + '">' : "") +
      '<div style="position:absolute;inset:0;background:linear-gradient(to top, rgba(0,0,0,.45) 0%, rgba(0,0,0,0) 26%)"></div>' +
      logosHTML(c, lite) + arrowHTML(c.arrow) +
      '<div data-x="text" style="position:absolute;left:' + L.tx + "px;top:" + L.ty + "px;font-size:" + L.fs + "px;display:flex;flex-direction:column;gap:" + Math.round(L.fs * .16) + "px;" + LX + "white-space:nowrap;text-shadow:0 .04em .14em rgba(0,0,0,.65)" + '">' + lines + "</div>" +
      (vien ? '<div data-x="vien" style="position:absolute;inset:14px;border-radius:20px;box-shadow:0 0 0 60px ' + OR + ';pointer-events:none"></div>' : "") + "</div>";
  };
  // ---- 03/12/2026 · khuôn "frame": KHUNG HÌNH THẬT trong video (không tách nền), cho cả bìa 16:9 và bìa reel 9:16 (c.fmt = "9:16").
  //   mặt = 1 khung video {img, w, h, box [x, y từ trên, rộng, cao] 0–1, kind "frame"} · faceH = độ phóng (≤ 1,25 cho khỏi vỡ nét)
  //   faceX = tâm mặt theo bề ngang khung bìa (0–1) · faceY = dời dọc px · chữ: reel căn giữa từ y 320 (vùng an toàn lưới 3:4), 16:9 bên trái
  const dims = c => c && c.fmt === "9:16" ? [1080, 1920] : [W, H];
  // 03/12/2026 · bìa reel KHÔNG có mặt (tools/reel_cover.py): c.theme = màu của bìa, luật 60/30/10 — nền 60 % · chữ + thẻ hình 30 % · khối nhấn 10 %.
  //   "mặt" lúc này = 1 khung trong chính reel, chỉ lấy vùng hình minh hoạ (f.box) đặt thành thẻ bo góc dưới tiêu đề.
  const RC_THEMES = { purple: { bg: PURPLE, fg: WHITE, hb: LIME, hf: NAVY, dark: 1, n: "Tím" }, ink: { bg: NAVY, fg: WHITE, hb: LIME, hf: NAVY, dark: 1, n: "Mực" },
    lime: { bg: LIME, fg: NAVY, hb: PURPLE, hf: WHITE, n: "Chanh" }, lav: { bg: LAV, fg: NAVY, hb: PURPLE, hf: WHITE, n: "Oải hương" } };   // 03/12 anh chốt 4 màu: tím, mực, chanh, oải hương
  const themeOf = c => c && c.theme && RC_THEMES[c.theme] || null;
  const FR_TXT = "color:#fff;text-shadow:0 .05em 0 " + NAVY + ";";
  // 11/12/2026: c.accent / c.accentInk thay khối chanh; không ghi thì như cũ
  const frWord = (s, col, i, j, c) => col === "box"
    ? '<span data-w="' + i + "-" + j + '" style="color:' + ((c && c.accentInk) || NAVY) + ";background:" + ((c && c.accent) || LIME) + ";padding:.04em .14em .1em;border-radius:.1em;box-shadow:0 .06em 0 " + NAVY + ';text-shadow:none;display:inline-block">' + esc(s) + "</span>"
    : '<span data-w="' + i + "-" + j + '" style="' + (col && COL[col] ? "color:" + COL[col] + ";" : "") + '">' + esc(s) + "</span>";
  const emOf = lines => Math.max(1, ...(lines || []).map(ln => ln.reduce((a, [w]) => a + String(w || "").length * 0.7, 0) + (ln.length - 1) * 0.22 + (ln.some(x => x[1] === "box") ? 0.3 : 0)));
  const frLayout = (c, faces) => {
    const a = c.auto || {}, [FWx, FHx] = dims(c), tall = FHx > FWx, f = faceOf(c, faces);
    const IW = (f && f.w) || 1920, IH = (f && f.h) || 1080, b = (f && f.box) || [0.4, 0.3, 0.2, 0.4];
    const th = tall && themeOf(c);
    if (th) {   // bìa reel không mặt: thẻ hình rộng 880 × độ phóng, tâm theo faceX, đỉnh y 1010 + faceY; chữ căn giữa từ y 420 (lưới 3:4 + ô vuông đều thấy)
      const k = num(a.faceH, c.faceH, 1), faceX = num(a.faceX, c.faceX, 0.5), faceY = num(a.faceY, c.faceY, 0);
      const cw = 880 * k, s = cw / (b[2] * IW), ch = b[3] * IH * s, cl = faceX * FWx - cw / 2, ct = 1010 + faceY;
      const fs = Math.max(20, Math.round(num(a.fs, c.fs, 130)));
      const tx = num(a.tx, c.tx, (FWx - emOf(c.lines) * fs) / 2), ty = num(a.ty, c.ty, 420);
      const p = f ? { s, w: IW * s, h: IH * s, left: cl - b[0] * IW * s, top: ct - b[1] * IH * s, flip: false, headL: cl, card: [cl, ct, cw, ch] } : null;
      return { f, p, faceX, faceH: k, faceY, tx, ty, fs, obj: null, frame: true, tall, center: c.align !== "left", W: FWx, H: FHx, th };
    }
    const k = num(a.faceH, c.faceH, 1.05), faceX = num(a.faceX, c.faceX, tall ? 0.5 : 0.73), faceY = num(a.faceY, c.faceY, 0);   // 03/12 anh chốt: phóng mặt mặc định 1,05 (tối đa 1,25)
    const sc = tall ? k : (FWx / IW) * k, w = IW * sc, h = IH * sc, fcx = (b[0] + b[2] / 2) * w;
    let left = faceX * FWx - fcx;
    if (!tall && c.free === false) left = Math.max(FWx - w, Math.min(0, left));   // 16:9: ảnh phủ kín khung, không hở mép
    // 15/12: mặc định dời tự do cho mọi bìa 16:9 (c.free === false mới khoá); mép trái chỉ mờ khi ảnh hở mép. 11/12: c.free = cho mặt dịch hẳn sang phải (anh ngồi giữa khung quay), mép trái ảnh mờ dần vào nền tối — chỗ trống cho chữ to
    const top = tall ? 790 + faceY : FHx - h + faceY;
    const n = (c.lines || []).length;
    const fs = Math.max(20, Math.round(num(a.fs, c.fs, tall ? 140 : 130)));   // cỡ tối đa; centerText đo chữ thật rồi co lại cho vừa
    const tx = num(a.tx, c.tx, tall ? (FWx - emOf(c.lines) * fs) / 2 : 60);
    const ty = num(a.ty, c.ty, tall ? 320 : Math.round((FHx - n * fs * 1.12) / 2));
    const p = f ? { s: sc, w, h, left, top, flip: false, headL: left + b[0] * w } : null;
    return { f, p, faceX, faceH: k, faceY, tx, ty, fs, obj: null, frame: true, tall, center: tall && c.align !== "left", W: FWx, H: FHx };
  };
  const themedHTML = (c, L, base, lite) => {
    const T = L.th, f = L.f, src = f && (lite && f.nho || f.img), p = L.p;
    const word = (s, col, i, j) => col === "box"
      ? '<span data-w="' + i + "-" + j + '" style="color:' + T.hf + ";background:" + T.hb + ";padding:.04em .14em .1em;border-radius:.1em;box-shadow:0 .06em 0 " + (T.dark ? "rgba(0,0,0,.45)" : NAVY) + ';text-shadow:none;display:inline-block">' + esc(s) + "</span>"
      : '<span data-w="' + i + "-" + j + '">' + esc(s) + "</span>";
    const lines = (c.lines || []).map((ln, i) => '<div style="display:flex;gap:.22em;align-items:center;line-height:1">' + ln.map(([s, col], j) => word(s, col, i, j)).join("") + "</div>").join("");
    const edge = T.dark ? "rgba(255,255,255,.9)" : NAVY;
    const card = p ? '<div style="position:absolute;left:' + p.card[0] + "px;top:" + p.card[1] + "px;width:" + p.card[2] + "px;height:" + p.card[3] + "px;border-radius:44px;overflow:hidden;border:6px solid " + edge + ";box-shadow:0 18px 0 " + (T.dark ? "rgba(0,0,0,.4)" : NAVY) + ';box-sizing:border-box">' +
      '<img data-x="face" alt="" draggable="false" src="' + esc((base || "") + "faces/" + src) + '" style="position:absolute;max-width:none;left:' + (p.left - p.card[0] - 6) + "px;top:" + (p.top - p.card[1] - 6) + "px;width:" + p.w + "px;height:" + p.h + 'px"></div>' : "";
    return '<div class="xu-frame" style="position:relative;width:' + L.W + "px;height:" + L.H + "px;overflow:hidden;background:" + T.bg + '">' + card +
      '<div data-x="text" style="position:absolute;left:' + L.tx + "px;top:" + L.ty + "px;font-size:" + L.fs + "px;display:flex;flex-direction:column;align-items:" + (L.center ? "center" : "flex-start") + ";gap:.12em;" + LX + "white-space:nowrap;color:" + T.fg + ";" +
      (T.dark ? "text-shadow:0 .05em 0 rgba(0,0,0,.35);" : "") + '">' + lines + "</div></div>";
  };
  const frameHTML = (c, faces, base, lite) => {
    const L = frLayout(c, faces), f = L.f, src = f && (lite && f.nho || f.img);
    if (L.th) return themedHTML(c, L, base, lite);
    const lines = (c.lines || []).map((ln, i) => '<div style="display:flex;gap:.22em;align-items:center;line-height:1">' + ln.map(([s, col], j) => frWord(s, col, i, j, c)).join("") + "</div>").join("");
    const img = f ? '<img data-x="face" alt="" draggable="false" src="' + esc((base || "") + "faces/" + src) + '" style="position:absolute;max-width:none;' + faceCss(L) +
      "filter:contrast(1.07) saturate(1.1) sepia(.07) brightness(1.02);" + (!L.tall && c.free !== false && L.p && L.p.left > 1 ? "-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 260px);mask-image:linear-gradient(90deg,transparent 0,#000 260px);" : "") + (L.tall ? "-webkit-mask-image:linear-gradient(180deg,transparent 0,#000 260px);mask-image:linear-gradient(180deg,transparent 0,#000 260px);" : "") + '">' : "";
    const bg = L.tall ? "radial-gradient(ellipse 80% 45% at 50% 30%,#23212c 0%,#0f0e15 100%)" : "#0c0b12";
    const shade = L.tall ? "linear-gradient(180deg,rgba(10,8,25,.55) 0%,rgba(10,8,25,.25) 40%,rgba(10,8,25,0) 55%)" : "linear-gradient(90deg,rgba(10,8,25,.85) 0%,rgba(10,8,25,.55) 42%,rgba(10,8,25,0) 70%)";
    return '<div class="xu-frame" style="position:relative;width:' + L.W + "px;height:" + L.H + "px;overflow:hidden;background:" + bg + '">' + img +
      '<div style="position:absolute;inset:0;background:' + shade + '"></div>' + (L.tall ? "" : logosHTML(c, lite) + arrowHTML(c.arrow)) +   // 11/12: bìa 16:9 khung video có thêm 1 vật (logo / icon app) + mũi tên như khuôn thp
      '<div data-x="text" style="position:absolute;left:' + L.tx + "px;top:" + L.ty + "px;font-size:" + L.fs + "px;display:flex;flex-direction:column;align-items:" + (L.center ? "center" : "flex-start") + ";gap:.12em;" + LX + "white-space:nowrap;" + FR_TXT + '">' + lines + "</div></div>";
  };
  // đo chữ thật (Lexend 900 rộng hơn ước lượng 0,7em/ký tự): cỡ đã ghi = cỡ tối đa, chữ dài thì tự co cho vừa chỗ trống
  //   reel: rộng ≤ 940, căn giữa · 16:9: tới trước mép trái mặt 40 px, căn giữa theo chiều dọc. Anh đặt tay (pin text) thì giữ nguyên.
  const centerText = (el, c, faces) => {
    const L = frLayout(c, faces), t = el.querySelector('[data-x="text"]'); if (!t) return;
    const pinned = (c.pin || []).includes("text") && c.fs != null;
    let fs = L.fs; t.style.fontSize = fs + "px";
    if (!pinned) {
      const b = L.f && L.f.box, room = L.tall ? 940 : Math.max(360, Math.min(700, (L.p && b ? L.p.left + b[0] * L.p.w : 760) - L.tx - 40));
      if (t.offsetWidth > room) { fs = Math.max(20, Math.floor(fs * room / t.offsetWidth)); t.style.fontSize = fs + "px"; }
      if (!L.tall && c.ty == null && !(c.auto || {}).ty) t.style.top = Math.round((L.H - t.offsetHeight) / 2) + "px";
    }
    t.dataset.fs = fs;
    if (L.center && !((c.pin || []).includes("text") && c.tx != null)) t.style.left = Math.round((L.W - t.offsetWidth) / 2) + "px";
  };
  const faceCss = L => L.p ? "left:" + L.p.left + "px;top:" + L.p.top + "px;width:" + L.p.w + "px;height:" + L.p.h + "px;transform:" + (L.p.flip ? "scaleX(-1)" : "none") + ";" : "display:none;";
  window.RC_THEMES = RC_THEMES;
  window.xuongLayout = (c, faces) => c && c.tpl === "frame" ? frLayout(c, faces) : layout(c, faces);
  window.xuongDims = c => c && c.tpl === "frame" ? dims(c) : [W, H];
  window.xuongHTML = html;
  window.mountXuong = (el, c, faces, base, w) => {
    const [DW, DH] = c && c.tpl === "frame" ? dims(c) : [W, H], k = w / DW;
    el.style.width = w + "px"; el.style.height = Math.round(DH * k) + "px"; el.style.overflow = "hidden"; el.style.position = "relative"; el.style.flex = "none";
    if (c && c.tpl === "anh") { const ak = "anh|" + (base || "") + c.anh + "|" + (w <= 420); if (el._xk !== ak) { el.innerHTML = '<div style="transform-origin:0 0;width:' + DW + "px;height:" + DH + 'px">' + html(c, faces, base, w) + "</div>"; el._xk = ak; } el.firstElementChild.style.transform = "scale(" + k + ")"; return k; }
    // đổi chữ / mặt / nền / vật / kiểu thì vẽ lại cả khung; chỉ dời vị trí thì sửa style (kéo thả mượt, ảnh không nạp lại)
    const o = c.obj || {}, key = JSON.stringify([c.face, c.bg, c.bgImg, c.shade, c.tpl, c.faceStyle, c.vien, c.txt, !!c.light, c.light && lightOf(c, layout(c, faces)).on, c.lines, c.tiles, base, (faceOf(c, faces) || {}).cut, o.kind, o.data, (c.logos || []).map(g => g.id + (g.tile ? "+" : "") + (g.den || "")), c.arrow, w < 220, c.fmt, c.align,
      c.theme ? [c.theme, c.faceX, c.faceY, c.faceH, (c.auto || {}).faceX, (c.auto || {}).faceY, (c.auto || {}).faceH] : 0]);   // bìa có theme: thẻ hình nằm trong khung bo góc → dời / phóng thì vẽ lại cả khung
    let inner = el.firstElementChild;
    if (!inner || el._xk !== key || themeOf(c)) {   // bìa có theme: ảnh nằm trong thẻ bo góc, toạ độ khác khung mặt → luôn vẽ lại (khung đơn giản, nhẹ)
      el.innerHTML = '<div style="transform:scale(' + k + ');transform-origin:0 0;width:' + DW + "px;height:" + DH + 'px">' + html(c, faces, base, w) + "</div>";
      el._xk = key; inner = el.firstElementChild;
      if (c.tpl === "frame") centerText(inner, c, faces);
    } else if (c.tpl === "frame") {   // kéo thả: chỉ dời ảnh + chữ
      inner.style.transform = "scale(" + k + ")";
      const L = frLayout(c, faces), fi = inner.querySelector('[data-x="face"]'), t = inner.querySelector('[data-x="text"]');
      if (fi && L.p) Object.assign(fi.style, { left: L.p.left + "px", top: L.p.top + "px", width: L.p.w + "px", height: L.p.h + "px" })
      if (fi && L.p && !L.tall) { const m = c.free !== false && L.p.left > 1 ? "linear-gradient(90deg,transparent 0,#000 260px)" : "none"; fi.style.maskImage = m; fi.style.webkitMaskImage = m; }   // dời qua phải hở mép trái: mờ dần vào nền
      if (t) Object.assign(t.style, { left: L.tx + "px", top: L.ty + "px", fontSize: L.fs + "px" });
      centerText(inner, c, faces);
    } else {
      inner.style.transform = "scale(" + k + ")";
      const L = layout(c, faces), q = s => inner.querySelector('[data-x="' + s + '"]');
      const g = q("glow"); if (g) g.style.left = (L.faceX * W - 420) + "px";
      const ky = q("key"); if (ky) ky.style.left = (L.faceX * W - 520) + "px";
      const li = q("light"); if (li) li.style.background = lightBg(lightOf(c, L));
      const sg = q("stbg"); if (sg) sg.style.background = stGrad(c, Math.round(L.faceX * 100) + "%");
      inner.querySelectorAll("[data-lg]").forEach(im => { const g = (c.logos || [])[+im.dataset.lg]; if (g) Object.assign(im.style, { left: num(g.x, 60) + "px", top: num(g.y, 470) + "px", width: num(g.w, g.s, 150) + "px", height: num(g.s, 150) + "px", transform: "rotate(" + num(g.rot, 0) + "deg)" }); });
      const fi = q("face");
      if (fi && L.p) Object.assign(fi.style, { left: L.p.left + "px", top: L.p.top + "px", width: L.p.w + "px", height: L.p.h + "px", transform: L.p.flip ? "scaleX(-1)" : "none" });
      Object.assign(q("text").style, { left: L.tx + "px", top: L.ty + "px", fontSize: L.fs + "px" });
      const ob = q("obj"), og = q("oglow");
      if (ob && L.obj) { ob.style.left = L.obj.x + "px"; ob.style.top = L.obj.y + "px"; ob.style.transform = "scale(" + L.obj.scale + ") translate(50%,50%) rotate(" + L.obj.rot + "deg) translate(-50%,-50%)"; }
      if (og && L.obj) { og.style.left = (L.obj.x - 60) + "px"; og.style.top = (L.obj.y - 150) + "px"; }
    }
    return k;
  };
  // hộp trên khung 1280×720: [x, y, rộng, cao]
  window.xuongBoxes = (c, faces, el) => {
    if (c && c.tpl === "frame") {
      const L = frLayout(c, faces), t = el && el.querySelector('[data-x="text"]');
      const tx = t && t.style.left ? parseFloat(t.style.left) : L.tx, ty = t && t.style.top ? parseFloat(t.style.top) : L.ty, fs = t && t.dataset.fs ? +t.dataset.fs : L.fs, ls = c.lines || [];
      const text = t && t.offsetWidth ? [tx, ty, t.offsetWidth, t.offsetHeight] : [tx, ty, emOf(ls) * fs * 1.2, ls.length * fs * 1.12];
      const words = []; if (t) t.querySelectorAll("[data-w]").forEach(s => words.push({ k: s.dataset.w, b: [tx + s.offsetLeft, ty + s.offsetTop, s.offsetWidth, s.offsetHeight] }));
      const b = L.f && L.f.box, face = L.p && b ? [L.p.left + b[0] * L.p.w, L.p.top + b[1] * L.p.h, b[2] * L.p.w, b[3] * L.p.h] : null;
      return { text, words, tiles: null, obj: null, light: null, vien: "none", txt: "clean", logos: [], face, body: L.p ? [L.p.left, L.p.top, L.p.w, L.p.h] : null, img: L.p ? [L.p.left, L.p.top, L.p.w, L.p.h] : null, fs, L: { ...L, tx, ty, fs } };
    }
    if (c && c.tpl === "anh") return { text: [-99, -99, 0, 0], words: [], tiles: null, obj: null, light: null, vien: "none", txt: "clean", logos: [], face: null, body: null, img: null, fs: num(c.fs, 120), L: { ...layout(c, []), fs: num(c.fs, 120) } };
    const L = layout(c, faces);
    let text;
    const t = el && el.querySelector('[data-x="text"]');
    if (t && t.offsetWidth) text = [L.tx, L.ty, t.offsetWidth, t.offsetHeight];
    else {
      const ls = c.lines || [], wd = Math.max(0, ...ls.map(ln => (ln.reduce((a, [w]) => a + String(w || "").length * 0.7, 0) + (ln.length - 1) * 0.155) * L.fs));
      text = [L.tx, L.ty, wd, ls.length * L.fs + Math.max(0, ls.length - 1) * 6 + (c.tiles && c.tiles.length ? 26 + 132 + 6 : 0)];
    }
    const words = [];
    if (t) t.querySelectorAll("[data-w]").forEach(s => words.push({ k: s.dataset.w, b: [L.tx + s.offsetLeft, L.ty + s.offsetTop, s.offsetWidth, s.offsetHeight] }));
    const ti = t && t.querySelector('[data-x="tiles"]'), tiles = ti ? [L.tx + ti.offsetLeft, L.ty + ti.offsetTop, ti.offsetWidth, ti.offsetHeight] : null;
    // hộp khuôn mặt / thân trong ảnh nguồn → khung bìa (lật gương thì đảo trục ngang)
    const map = b => L.p && b ? [L.p.left + (L.p.flip ? 1 - b[0] - b[2] : b[0]) * L.p.w, L.p.top + b[1] * L.p.h, b[2] * L.p.w, b[3] * L.p.h] : null;
    // vật: 4 góc sau khi xoay quanh tâm + phóng quanh góc trên trái → hộp bao
    let obj = null; const ob = el && el.querySelector('[data-x="obj"]');
    if (L.obj) {
      const w = ob ? ob.offsetWidth : 520, h = ob ? ob.offsetHeight : 380, r = L.obj.rot * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
      const pts = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => { const dx = x - w / 2, dy = y - h / 2; return [L.obj.x + L.obj.scale * (w / 2 + dx * cs - dy * sn), L.obj.y + L.obj.scale * (h / 2 + dx * sn + dy * cs)]; });
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      obj = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    }
    return { text, words, tiles, obj, light: lightOf(c, L), vien: vienOf(c, L), txt: txtOf(c, L), logos: (c.logos || []).map(g => [num(g.x, 60), num(g.y, 470), num(g.w, g.s, 150), num(g.s, 150)]), face: map(L.f && L.f.box), body: map(L.f && L.f.body), img: L.p ? [L.p.left, L.p.top, L.p.w, L.p.h] : null, fs: L.fs, L };
  };
})();

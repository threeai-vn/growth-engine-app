// Nhiều góc máy (09/12/2026): mở nhiều camera cùng lúc (webcam, iPhone Continuity Camera, DJI cắm USB làm webcam,
// capture card…), mỗi ô nguồn = 1 góc máy (A–E). Ô "ảo" cắt khung (zoom + tâm) từ một máy thật: 1 máy 4K
// vẫn có 2–3 góc. Hình PROGRAM vẽ lên canvas 1920×1080 → ghi lại = bản đã cắt góc; từng máy thật ghi riêng (ISO).
import { useEffect, useRef, useState } from "react";
import { ANGLES, ORDER } from "./angles.js";

export const PW = 1920, PH = 1080;

// Vùng cắt trong hình gốc: lấy khung 16:9 lớn nhất (máy 4:3, điện thoại dọc cũng ra 16:9), rồi zoom quanh tâm (cx, cy)
export function cropOf(vw, vh, z = 1, cx = 0.5, cy = 0.5) {
  const bw = Math.min(vw, vh * 16 / 9), bh = bw * 9 / 16;
  const sw = bw / Math.max(1, z), sh = bh / Math.max(1, z);
  const sx = Math.max(0, Math.min(vw - sw, cx * vw - sw / 2)), sy = Math.max(0, Math.min(vh - sh, cy * vh - sh / 2));
  return { sx, sy, sw, sh, bw, bh };
}

export function drawSlot(ctx, video, slot, W, H) {
  if (!video || !video.videoWidth) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); return false; }
  const { sx, sy, sw, sh } = cropOf(video.videoWidth, video.videoHeight, slot.z, slot.cx, slot.cy);
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
  return true;
}

// Máy thật mà ô dùng (ô ảo lấy máy của ô nguồn)
export const devOf = (slots, s) => (s.src ? (slots.find(x => x.k === s.src) || {}).dev ?? "" : s.dev);
export const isReal = s => !s.src;

// Mở các camera cần dùng, mỗi máy 1 luồng + 1 thẻ <video> ẩn để vẽ lên canvas
export function useCams(devs) {
  const M = useRef(new Map());   // dev → { stream, video, err }
  const [ver, setVer] = useState(0);
  const key = [...new Set(devs)].sort().join("|");
  useEffect(() => {
    let dead = false;
    const want = new Set(key.split("|"));
    for (const [d, o] of M.current) if (!want.has(d)) { o.stream && o.stream.getTracks().forEach(t => t.stop()); o.video && o.video.remove(); M.current.delete(d); }
    (async () => {
      for (const d of want) {
        if (M.current.has(d) && M.current.get(d).stream) continue;
        const o = { stream: null, video: null, err: "" };
        M.current.set(d, o);
        try {
          o.stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: d ? { exact: d } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
          if (dead) { o.stream.getTracks().forEach(t => t.stop()); return; }
          const v = document.createElement("video");
          v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = o.stream;
          v.style.cssText = "position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none";   // trong màn hình để Chrome không tạm dừng
          document.body.appendChild(v); v.play().catch(() => {});
          o.video = v;
        } catch (e) {
          o.err = e.name === "NotAllowedError" ? "Chrome chưa cho dùng camera: bấm biểu tượng camera trên thanh địa chỉ → Cho phép."
            : e.name === "NotReadableError" ? "Máy này đang bị app khác dùng (Zoom, Meet, OBS…) hoặc cổng USB không đủ băng thông cho thêm 1 máy."
            : e.name === "OverconstrainedError" || e.name === "NotFoundError" ? "Không thấy máy này nữa. Cắm lại hoặc chọn máy khác."
            : (e.name || "Lỗi") + ": " + (e.message || "");
        }
        if (!dead) setVer(x => x + 1);
      }
    })();
    return () => { dead = true; };
  }, [key]);
  useEffect(() => () => { for (const o of M.current.values()) { o.stream && o.stream.getTracks().forEach(t => t.stop()); o.video && o.video.remove(); } M.current.clear(); }, []);
  return { get: d => M.current.get(d) || {}, ver };
}

// Danh sách camera + micro (tên chỉ có sau khi đã cho phép)
export function useDevices(dep) {
  const [cams, setCams] = useState([]), [mics, setMics] = useState([]);
  useEffect(() => {
    const ls = async () => { try { const ds = await navigator.mediaDevices.enumerateDevices(); setCams(ds.filter(d => d.kind === "videoinput" && d.deviceId)); setMics(ds.filter(d => d.kind === "audioinput" && d.deviceId)); } catch { /* */ } };
    ls(); navigator.mediaDevices.addEventListener("devicechange", ls);
    return () => navigator.mediaDevices.removeEventListener("devicechange", ls);
  }, [dep]);
  return { cams, mics };
}

export const camName = (cams, d) => d ? ((cams.find(c => c.deviceId === d) || {}).label || "Camera").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "") : "Camera mặc định";

// Tự cắt: đổi góc ở chỗ ngắt câu. Trung (B) là nhà; góc phụ giữ ngắn hơn, rồi về nhà.
export function nextAuto(slots, cur) {
  const on = slots.filter(s => s.auto !== false);
  if (on.length < 2) return null;
  const home = on.find(s => s.angle === "B") || on[0];
  if (cur !== home.k) return home.k;
  const others = on.filter(s => s.k !== home.k && s.angle !== home.angle);
  if (!others.length) return null;
  nextAuto.i = ((nextAuto.i ?? -1) + 1) % others.length;
  return others[nextAuto.i].k;
}

// Sơ đồ nhìn từ trên xuống: người nói ở giữa, mỗi ô nguồn là 1 máy đặt theo góc của nó (ô ảo vẽ nét đứt cạnh máy thật)
export function FloorPlan({ slots, pg }) {
  const W = 260, H = 170, ox = W / 2, oy = 38;
  return <svg className="plan" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sơ đồ đặt máy nhìn từ trên xuống">
    <line x1={ox} y1={oy} x2={ox} y2={H - 6} className="axis" />
    <rect x={ox - 46} y={oy + 14} width="92" height="16" rx="4" className="desk" />
    <circle cx={ox} cy={oy} r="11" className="me" /><text x={ox} y={oy - 16} className="lbl">Bạn</text>
    {ORDER.map(a => {
      const ss = slots.filter(s => s.angle === a); if (!ss.length) return null;
      const A = ANGLES[a], r = 40 + A.dist * 90, rad = A.deg * Math.PI / 180;
      const x = ox + Math.sin(rad) * r, y = oy + Math.cos(rad) * r, rot = -A.deg;   // nón ống kính quay về phía người nói
      const virt = ss.every(s => s.src), live = ss.some(s => s.k === pg);
      return <g key={a} transform={`translate(${x},${y}) rotate(${rot})`} className={live ? "live" : ""}>
        <path d="M0,0 L-16,-34 L16,-34 Z" fill={A.c} opacity=".13" />
        <rect x="-9" y="-6" width="18" height="12" rx="2" fill={virt ? "none" : A.c} stroke={A.c} strokeDasharray={virt ? "3 2" : ""} />
        <text transform={`rotate(${-rot})`} y="22" className="lbl" fill={A.c}>{ss.map(s => s.k).join("·")} {a}</text>
      </g>;
    })}
  </svg>;
}

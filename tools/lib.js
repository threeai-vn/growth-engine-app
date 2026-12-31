const C = document.getElementById('c'), X = C.getContext('2d');
const W = (c => c && c.width > 0 ? c.width : 1080)(document.getElementById('c')), H = (c => c && c.height > 0 ? c.height : 1920)(document.getElementById('c'));   // 26/11/2026: khung ngang (video dài 16:9) thì canvas 1920×1080
const RED = '#ff4a3d', GOLD = '#ffc94a', WHITE = '#f4f2ee', BLUE = '#5a96ff';
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ss = (a, b, t) => { const x = cl((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const io = (t, a, b, c, d) => ss(a, b, t) * (1 - ss(c, d, t));
function rnd(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

// ---------- text
function text(s, x, y, size, col, alpha = 1, opt = {}) {
  if (alpha <= 0) return;
  X.save(); X.globalAlpha = alpha; X.fillStyle = col; X.textAlign = opt.align || 'center'; X.textBaseline = 'alphabetic';
  X.font = `${opt.italic ? 'italic ' : ''}${opt.w || 900} ${size}px ${opt.w === 800 ? 'BVPX' : 'BVP'}`;
  if (opt.glow) { X.shadowColor = opt.glow; X.shadowBlur = 30; }
  X.translate(x, y + (1 - alpha) * 18); X.fillText(s, 0, 0); X.restore();
}
// two-tone line: parts [[str,col],...]
function text2(parts, x, y, size, alpha) {
  if (alpha <= 0) return;
  X.save(); X.font = `900 ${size}px BVP`; X.globalAlpha = alpha;
  const tw = parts.reduce((a, p) => a + X.measureText(p[0]).width, 0); let cx = x - tw / 2;
  X.textAlign = 'left'; X.translate(0, (1 - alpha) * 18);
  for (const [s, c] of parts) { X.fillStyle = c; X.fillText(s, cx, y); cx += X.measureText(s).width; }
  X.restore();
}

// ---------- Minh (người que A1.2)
function pose(name, ph = 0) {
  const P = { head: [0, -212], sh: [0, -176], hip: [0, -84] };
  const s = Math.sin(ph * Math.PI * 2), c = Math.cos(ph * Math.PI * 2);
  if (name === 'stand') Object.assign(P, { eL: [-14, -134], hL: [-26, -96], eR: [14, -134], hR: [26, -96], kL: [-12, -42], fL: [-22, 0], kR: [12, -42], fR: [22, 0] });
  if (name === 'walk' || name === 'climb') {
    const up = name === 'climb' ? 18 : 0;
    Object.assign(P, { eL: [-16 * s, -134], hL: [-30 * s, -98], eR: [16 * s, -134], hR: [30 * s, -98],
      kL: [10 + 18 * s, -44 - up * Math.max(0, s)], fL: [30 * s, -Math.max(0, s) * up], kR: [10 - 18 * s, -44 - up * Math.max(0, -s)], fR: [-30 * s, -Math.max(0, -s) * up] });
  }
  if (name === 'afraid') Object.assign(P, { head: [-6, -206], sh: [-4, -172], eL: [-40, -196], hL: [-22, -232], eR: [34, -196], hR: [14, -234], kL: [-18, -40], fL: [-26, 0], kR: [8, -42], fR: [16, 0] });
  if (name === 'sit') Object.assign(P, { head: [6, -132], sh: [4, -104], hip: [-14, -20], eL: [22, -70], hL: [36, -48], eR: [30, -72], hR: [44, -50], kL: [30, -66], fL: [40, 0], kR: [36, -62], fR: [48, 0] });
  if (name === 'fall') Object.assign(P, { eL: [-44, -186], hL: [-70, -214], eR: [44, -186], hR: [72, -210], kL: [-30, -54], fL: [-52, -18], kR: [30, -50], fR: [56, -14] });
  if (name === 'post') Object.assign(P, { eL: [-16, -134], hL: [-26, -96], eR: [34, -214], hR: [40, -262], kL: [-12, -42], fL: [-22, 0], kR: [12, -42], fR: [22, 0] });
  if (name === 'press') { const r = ph, hy = lerp(-170, -270, r), ex = lerp(70, 54, r), ey = lerp(-142, -224, r), dip = (1 - r) * 6;
    Object.assign(P, { head: [0, -212 + dip], sh: [0, -176 + dip], hip: [0, -84 + dip], eL: [-ex, ey], hL: [-48, hy], eR: [ex, ey], hR: [48, hy], kL: [-16, -42 + dip * 0.5], fL: [-26, 0], kR: [16, -42 + dip * 0.5], fR: [26, 0] }); }
  if (name === 'dance') { const w = Math.sin(ph * Math.PI * 2);
    Object.assign(P, { eL: [-44, -214], hL: [-66, -262 + 12 * w], eR: [46, -150], hR: [76, -192 - 10 * w], kL: [-14, -42], fL: [-26, 0], kR: [26, -60 - 12 * w], fR: [34, -22 - 10 * w] }); }
  if (name === 'run') { const w = Math.sin(ph * Math.PI * 2);
    Object.assign(P, { eL: [-34 * w, -140], hL: [-44 * w + 14, -110], eR: [34 * w, -140], hR: [44 * w + 14, -110],
      kL: [22 + 34 * w, -52], fL: [-6 + 66 * w, -Math.max(0, -w) * 46], kR: [22 - 34 * w, -52], fR: [-6 - 66 * w, -Math.max(0, w) * 46] }); }
  if (name === 'type') Object.assign(P, { head: [6, -214], sh: [4, -178], hip: [0, -90], eL: [40, -132], hL: [92, -140 + 4 * Math.sin(ph * 40)], eR: [46, -128], hR: [98, -136 - 4 * Math.sin(ph * 40)], kL: [62, -92], fL: [62, 0], kR: [68, -90], fR: [68, 0] });
  if (name === 'read') Object.assign(P, { head: [4, -214], sh: [2, -178], hip: [0, -90], eL: [34, -124], hL: [58, -164], eR: [40, -120], hR: [64, -160], kL: [62, -92], fL: [62, 0], kR: [68, -90], fR: [68, 0] });
  if (name === 'toast') { const w = Math.sin(ph * Math.PI * 2);
    Object.assign(P, { head: [-4, -214], sh: [-2, -178], hip: [0, -90], eL: [40, -132], hL: [84, -140], eR: [-30, -218], hR: [-36, -266 + 8 * w], kL: [62, -92], fL: [62, 0], kR: [68, -90], fR: [68, 0] }); }
  if (name === 'strap') Object.assign(P, { head: [-8, -206], sh: [-2, -174], eL: [-16, -132], hL: [-20, -94], eR: [20, -222], hR: [24, -270], kL: [-12, -42], fL: [-22, 0], kR: [12, -42], fR: [22, 0] });
  if (name === 'liephone') Object.assign(P, { eL: [-10, -134], hL: [-14, -96], eR: [58, -186], hR: [92, -206], kL: [-8, -42], fL: [-12, 0], kR: [8, -42], fR: [12, 0] });
  if (name === 'cheer') Object.assign(P, { eL: [-40, -214], hL: [-50, -262], eR: [40, -214], hR: [50, -262], kL: [-12, -42], fL: [-22, 0], kR: [12, -42], fR: [22, 0] });
  return P;
}
function minh(x, y, sc, name, ph = 0, rot = 0, opt = {}) {
  const P = pose(name, ph);
  X.save(); X.translate(x, y); X.rotate(rot); X.scale(sc, sc);
  if (opt.halo) { const g = X.createRadialGradient(0, -120, 10, 0, -120, 260); g.addColorStop(0, `rgba(255,201,74,${0.55 * opt.halo})`); g.addColorStop(1, 'rgba(255,201,74,0)'); X.fillStyle = g; X.fillRect(-300, -420, 600, 560); }
  const col = opt.col || WHITE;
  X.lineCap = 'round'; X.lineJoin = 'round';
  const L = (...pts) => { X.beginPath(); X.moveTo(...pts[0]); for (const p of pts.slice(1)) X.lineTo(...p); X.stroke(); };
  const body = (c, lw, hr) => { X.strokeStyle = c; X.fillStyle = c; X.lineWidth = lw;
    L(P.sh, P.hip); L(P.sh, P.eL, P.hL); L(P.sh, P.eR, P.hR); L(P.hip, P.kL, P.fL); L(P.hip, P.kR, P.fR);
    X.beginPath(); X.arc(P.head[0], P.head[1], hr, 0, 7); X.fill(); };
  if (opt.rim) { X.save(); X.shadowColor = opt.rim; X.shadowBlur = 34; body(opt.rim, 24, 32); X.restore(); }
  if (opt.glow) { X.shadowColor = `rgba(255,190,70,${opt.glow})`; X.shadowBlur = 40; }
  body(col, 16, 28); X.shadowBlur = 0;
  if (opt.phone) { // phone in right hand
    const [px, py] = P.hR; const gl = opt.phone; const col = opt.gold ? GOLD : BLUE;
    const g = X.createRadialGradient(px, py, 2, px, py, 90); g.addColorStop(0, col + 'cc'); g.addColorStop(1, col + '00');
    X.globalAlpha = gl; X.fillStyle = g; X.fillRect(px - 90, py - 90, 180, 180); X.globalAlpha = 1;
    X.fillStyle = col; X.fillRect(px - 9, py - 16, 18, 30);
  }
  X.restore();
}

// ---------- Mắt trời (kiểu Gai)
const SMOKE = Array.from({ length: 22 }, (_, i) => ({ x: rnd(i) * 1.0 - 0.5, y: rnd(i + 50) * 0.6 - 0.3, r: 140 + rnd(i + 90) * 160, sp: 0.2 + rnd(i + 7) * 0.5, ph: rnd(i + 3) * 6 }));
function smoke(cx, cy, spread, alpha, t, gather = 1) {
  if (alpha <= 0) return;
  for (const s of SMOKE) {
    const k = lerp(2.2, 1, gather);
    const x = cx + s.x * spread * k + Math.sin(t * s.sp + s.ph) * 40, y = cy + s.y * spread * k + Math.cos(t * s.sp * 0.8 + s.ph) * 30;
    const g = X.createRadialGradient(x, y, 0, x, y, s.r); g.addColorStop(0, `rgba(150,14,10,${0.32 * alpha})`); g.addColorStop(1, 'rgba(60,0,0,0)');
    X.fillStyle = g; X.fillRect(x - s.r, y - s.r, s.r * 2, s.r * 2);
  }
}
function eye(cx, cy, w, h, ang, a, look, open, squint, t) {
  if (a <= 0 || open <= 0.02) return;
  const hh = h * open * (1 - 0.35 * squint);
  X.save(); X.translate(cx, cy); X.rotate(ang); X.globalAlpha = a;
  X.beginPath(); X.moveTo(-w / 2, 0); X.quadraticCurveTo(0, -hh * 1.25, w / 2, 0); X.quadraticCurveTo(0, hh * 1.25, -w / 2, 0); X.closePath();
  X.save(); X.shadowColor = '#ff2a1a'; X.shadowBlur = 50; X.fillStyle = '#1a0000'; X.fill(); X.restore();
  X.save(); X.clip();
  const ix = look[0] * w * 0.18, iy = look[1] * hh * 0.3, ir = h * 0.62;
  const g = X.createRadialGradient(ix, iy, 2, ix, iy, ir); g.addColorStop(0, '#ffb0a0'); g.addColorStop(0.35, '#ff3b22'); g.addColorStop(1, '#5a0000');
  X.fillStyle = g; X.beginPath(); X.arc(ix, iy, ir, 0, 7); X.fill();
  X.strokeStyle = 'rgba(80,0,0,.55)'; X.lineWidth = 2; // vân tròng
  for (let i = 0; i < 18; i++) { const q = i / 18 * Math.PI * 2; X.beginPath(); X.moveTo(ix + Math.cos(q) * ir * 0.3, iy + Math.sin(q) * ir * 0.3); X.lineTo(ix + Math.cos(q) * ir, iy + Math.sin(q) * ir); X.stroke(); }
  X.fillStyle = '#050000'; X.beginPath(); X.ellipse(ix, iy, h * (0.1 + 0.05 * Math.sin(t * 2)), h * 0.5, 0, 0, 7); X.fill();
  X.restore();
  X.strokeStyle = '#f3e6c8'; X.lineWidth = 6; X.stroke();
  X.fillStyle = '#f3e6c8'; // gai
  for (let i = 1; i < 7; i++) { const u = i / 7, px = -w / 2 + u * w, py = -hh * 1.25 * 2 * u * (1 - u) * 1.0; X.beginPath(); X.moveTo(px - 7, py); X.lineTo(px + 2, py - 16 - 6 * rnd(i)); X.lineTo(px + 7, py); X.fill(); }
  X.restore();
}
// eyes state & draw
function eyes(t, o) {
  const { a, cy = 520, w = 230, h = 100, gap = 210, sq = 0, shrink = 1, gather = 1, smokeA = a, lookX = 0 } = o;
  smoke(540, cy, 520, smokeA, t, gather);
  const bl = (t % 4.7) < 0.14 ? 1 - Math.sin((t % 4.7) / 0.14 * Math.PI) : 1;
  const look = [lookX + 0.3 * Math.sin(Math.floor(t / 1.3) * 2.1), 0.2];
  eye(540 - gap * shrink, cy, w * shrink, h * shrink, 0.36, a, look, bl, sq, t);
  eye(540 + gap * shrink, cy, w * shrink, h * shrink, -0.36, a, look, bl, sq, t);
}
function whisper(s, t, t0, y = 780, size = 70) {
  const a = io(t, t0, t0 + 0.35, t0 + 1.25, t0 + 1.6);
  text(s, 540, y, size, RED, a, { italic: true, w: 800, glow: 'rgba(255,40,20,.7)' });
}

// ---------- shatter
const SHARDS = (() => { const out = []; for (let e = 0; e < 2; e++) for (let i = 0; i < 77; i++) {
  const cx = rnd(i * 3 + e * 999) - 0.5, cy = rnd(i * 5 + e * 77) - 0.5; out.push({ e, cx, cy, vx: (cx + (rnd(i + e) - 0.5) * 0.6) * 520, vy: -200 - rnd(i * 7 + e) * 400, vr: (rnd(i * 11 + e) - 0.5) * 8, s: 0.1 + rnd(i * 13 + e) * 0.08 }); } return out; })();

// ---------- ground helpers
function line(x1, y1, x2, y2, w = 3, col = WHITE, a = 1) { X.save(); X.globalAlpha = a; X.strokeStyle = col; X.lineWidth = w; X.lineCap = 'round'; X.beginPath(); X.moveTo(x1, y1); X.lineTo(x2, y2); X.stroke(); X.restore(); }
function poly(pts, w = 3, col = WHITE, a = 1) { X.save(); X.globalAlpha = a; X.strokeStyle = col; X.lineWidth = w; X.lineJoin = 'round'; X.beginPath(); X.moveTo(...pts[0]); for (const p of pts.slice(1)) X.lineTo(...p); X.stroke(); X.restore(); }
function fadeScene(t, a, b) { return ss(a, a + 0.4, t) * (1 - ss(b - 0.4, b, t)); }


function vignette(){ const v = X.createRadialGradient(540, 960, 500, 540, 960, 1250); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)'); X.fillStyle = v; X.fillRect(0, 0, W, H); }
function clear(){ X.setTransform(1,0,0,1,0,0); X.globalAlpha=1; X.fillStyle='#050506'; X.fillRect(0,0,W,H); }
function boot(DUR){ window.drawAt = t => draw(t); if (!location.hash.includes('render')) { const t0 = performance.now(); (function loop(){ draw(((performance.now()-t0)/1000)%DUR); requestAnimationFrame(loop); })(); } }
function rect(x,y,w,h,col,a=1,fill=false,lw=3){ X.save(); X.globalAlpha=a; if(fill){X.fillStyle=col;X.fillRect(x,y,w,h);} else {X.strokeStyle=col;X.lineWidth=lw;X.strokeRect(x,y,w,h);} X.restore(); }
function glowDot(x,y,r,col,a){ if(a<=0)return; const g=X.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,col); g.addColorStop(1,'rgba(0,0,0,0)'); X.save(); X.globalAlpha=a; X.fillStyle=g; X.fillRect(x-r,y-r,2*r,2*r); X.restore(); }

// Phản diện: người que đen đặc viền đỏ, cùng nét với Minh, quầng đỏ + tàn lửa, nét rung 8 hình/s
const VCOL = '#0a0607';
function vil(x, y, sc, name = 'stand', ph = 0, rot = 0, a = 1, t = 0) {
  if (a <= 0) return;
  X.save(); X.globalAlpha *= a;
  glowDot(x, y - 130 * sc, 300 * sc * (window.VIL_AURA ?? 1), 'rgba(200,20,10,.55)', 1);
  for (let i = 0; i < 9; i++) { const k = (t * 0.55 + rnd(i * 3)) % 1; glowDot(x + (rnd(i + 5) - 0.5) * 170 * sc, y - k * 380 * sc, 6 * sc + 4, 'rgba(255,90,40,.95)', (1 - k) * 0.9); }
  const j = Math.floor(t * 8) % 3;
  minh(x + (j - 1) * 1.5, y, sc, name, ph, rot, { col: VCOL, rim: '#ff3b2a' });
  X.restore();
}

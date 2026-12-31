// lib-xc.js · bộ hình khối viền đen, bóng cứng cho reel 9:16. Nạp SAU lib.js (dùng lại X, W, H, ss, lerp, cl, rnd, line).
// Gom từ các hình máy dựng tự vẽ để mọi bài dùng CHUNG một bộ: neo-brutalism, viền đen dày, bóng cứng, avatar pixel 12×12.
// Mọi tên có tiền tố x/XC để không đụng lib-zh.js, lib-ra.js.
const XC = { K: '#1a1a1a', CREAM: '#f4f4f0', WH: '#ffffff', YEL: '#ffc62f', FLAG: '#da251d', MINT: '#86efac', PINK: '#ff90e8', PURPLE: '#c084fc', GREY: '#555555' };

// ---------- chuyển động
const xap = (t, t0, d = 0.3) => ss(t0, t0 + d, t);                                  // mờ dần hiện 1 lần
function xpop(t, t0, d = 0.35) { if (t < t0) return 0; const k = cl((t - t0) / d), c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); }   // nảy vào
const xstamp = (t, t0) => (t < t0 ? 0 : lerp(1.5, 1, ss(t0, t0 + 0.22, t)));        // dập 1 lần
const xstep = (v, n = 8) => Math.round(v * n) / n;                                  // lượng tử hoá cho chất pixel (giật 8 nấc)

// ---------- nền + chữ
function xbg(col = XC.CREAM) { X.save(); X.fillStyle = col; X.fillRect(-120, -120, 1400, 2240); X.restore(); }
function xtx(s, x, y, size, col = XC.K, a = 1, o = {}) { if (a <= 0) return; X.save(); X.globalAlpha *= a;
  const f = z => `${o.it ? 'italic ' : ''}900 ${z}px BVP`; X.font = f(size); const w = X.measureText(s).width, mw = o.maxW || 940; if (w > mw) { size *= mw / w; X.font = f(size); }
  X.fillStyle = col; X.textAlign = o.align || 'center'; X.textBaseline = 'alphabetic'; X.fillText(s, x, y + (1 - a) * 16); X.restore(); }
// xsegs: một dòng nhiều mảnh [[chữ, màu, 'hl' tô xanh bạc hà | 'ul' gạch chân đỏ]]
function xsegs(parts, x, y, size, a = 1, o = {}) { if (a <= 0) return; X.save(); X.globalAlpha *= a;
  const f = z => `${o.it ? 'italic ' : ''}900 ${z}px BVP`; X.font = f(size); let tw = parts.reduce((p, q) => p + X.measureText(q[0]).width, 0); const mw = o.maxW || 920;
  if (tw > mw) { size *= mw / tw; X.font = f(size); tw = parts.reduce((p, q) => p + X.measureText(q[0]).width, 0); }
  let cx = x - tw / 2; const yy = y + (1 - a) * 16; X.textAlign = 'left'; X.textBaseline = 'alphabetic';
  for (const [s, col, fl] of parts) { const w = X.measureText(s).width;
    if (fl === 'hl') { X.fillStyle = o.hlc || XC.MINT; X.fillRect(cx - size * 0.07, yy - size * 0.84, w + size * 0.14, size * 1.1); }
    if (fl === 'ul') { X.fillStyle = XC.FLAG; X.fillRect(cx, yy + size * 0.13, w, size * 0.1); }
    X.fillStyle = col || XC.K; X.fillText(s, cx, yy); cx += w; }
  X.restore(); }

// ---------- khối: viền đen dày + bóng cứng. x,y là TÂM. o{a, sc, rot, r, sh, lw, draw: hàm vẽ nội dung (toạ độ so với tâm)}
function xbox(x, y, w, h, fill = XC.WH, o = {}) { const { a = 1, sc = 1, rot = 0, r = 18, sh = 12, lw = 8, draw } = o; if (a <= 0 || sc <= 0) return;
  X.save(); X.globalAlpha *= a; X.translate(x, y); X.rotate(rot); X.scale(sc, sc); X.lineJoin = 'round';
  if (sh) { X.fillStyle = XC.K; X.beginPath(); X.roundRect(-w / 2 + sh, -h / 2 + sh, w, h, r); X.fill(); }
  X.fillStyle = fill; X.strokeStyle = XC.K; X.lineWidth = lw; X.beginPath(); X.roundRect(-w / 2, -h / 2, w, h, r); X.fill(); X.stroke();
  if (draw) draw(); X.restore(); }
// xpill: nhãn viên thuốc nghiêng có chữ
function xpill(s, x, y, o = {}) { const { fill = XC.PINK, size = 46, w = 660, h = 96, rot = -0.05, sc = 1, a = 1 } = o; xbox(x, y, w, h, fill, { rot, r: h / 2, sh: 10, sc, a, draw: () => xtx(s, 0, size * 0.37, size, XC.K, 1, { it: true, maxW: w - 80 }) }); }
// xbubble: bong bóng thoại. o{tail:[x,y] đầu nhọn so với tâm, bx chân đuôi, dash:true viền đứt (ý nghĩ), fill, draw}
function xbubble(x, y, w, h, o = {}) { const { sc = 1, a = 1, fill = XC.WH, lw = 8, sh = 12, tail, bx = 0, dash, draw } = o; if (a <= 0 || sc <= 0) return;
  X.save(); X.globalAlpha *= a; X.translate(x, y); X.scale(sc, sc); X.lineJoin = 'round'; const r = Math.min(h * 0.42, 70);
  const body = () => { X.beginPath(); X.roundRect(-w / 2, -h / 2, w, h, r); }, tl = () => { X.beginPath(); X.moveTo(bx - 24, h / 2 - 2); X.lineTo(tail[0], tail[1]); X.lineTo(bx + 24, h / 2 - 2); X.closePath(); };
  X.strokeStyle = XC.K; X.lineWidth = lw;
  if (sh && !dash) { X.save(); X.translate(sh, sh); X.fillStyle = XC.K; body(); X.fill(); X.stroke(); if (tail) { tl(); X.fill(); X.stroke(); } X.restore(); }
  X.fillStyle = fill; if (dash) X.setLineDash([22, 16]);
  if (tail) { tl(); X.fill(); X.stroke(); }
  body(); X.fill(); X.stroke(); X.setLineDash([]);
  if (tail) X.fillRect(bx - 24 + lw / 2 + 1, h / 2 - lw / 2 - 1, 48 - lw - 2, lw + 2);
  if (draw) draw(); X.restore(); }
// xtick: huy hiệu tích xanh (đúng) · xcross: huy hiệu gạch đỏ (sai)
function xtick(x, y, r = 40, sc = 1, a = 1) { if (a <= 0 || sc <= 0) return; X.save(); X.globalAlpha *= a; X.translate(x, y); X.scale(sc, sc); X.lineCap = 'round'; X.lineJoin = 'round';
  X.fillStyle = XC.K; X.beginPath(); X.arc(r * 0.13, r * 0.13, r, 0, 7); X.fill();
  X.fillStyle = XC.MINT; X.strokeStyle = XC.K; X.lineWidth = Math.max(4, r * 0.13); X.beginPath(); X.arc(0, 0, r, 0, 7); X.fill(); X.stroke();
  X.lineWidth = r * 0.22; X.beginPath(); X.moveTo(-0.45 * r, 0.04 * r); X.lineTo(-0.12 * r, 0.36 * r); X.lineTo(0.48 * r, -0.3 * r); X.stroke(); X.restore(); }
function xcross(x, y, r = 40, sc = 1, a = 1) { if (a <= 0 || sc <= 0) return; X.save(); X.globalAlpha *= a; X.translate(x, y); X.scale(sc, sc); X.lineCap = 'round';
  X.fillStyle = XC.K; X.beginPath(); X.arc(r * 0.13, r * 0.13, r, 0, 7); X.fill();
  X.fillStyle = XC.FLAG; X.strokeStyle = XC.K; X.lineWidth = Math.max(4, r * 0.13); X.beginPath(); X.arc(0, 0, r, 0, 7); X.fill(); X.stroke();
  X.strokeStyle = XC.WH; X.lineWidth = r * 0.22; X.beginPath(); X.moveTo(-0.36 * r, -0.36 * r); X.lineTo(0.36 * r, 0.36 * r); X.moveTo(0.36 * r, -0.36 * r); X.lineTo(-0.36 * r, 0.36 * r); X.stroke(); X.restore(); }

// ---------- vẽ sprite pixel: rows = mảng chuỗi cùng độ dài, pal = {ký tự: màu}; '.' = trống. Vẽ quanh tâm (0,0), ô cạnh c.
function _xspr(rows, pal, c) { const n = rows[0].length, x0 = -n * c / 2, y0 = -rows.length * c / 2;
  rows.forEach((row, j) => { for (let i = 0; i < n; i++) { const ch = row[i]; if (ch === '.') continue; X.fillStyle = pal[ch] || XC.K; X.fillRect(x0 + i * c - 0.5, y0 + j * c - 0.5, c + 1, c + 1); } }); }

// ---------- xava: NHÂN VẬT · avatar pixel-art 12×12 trong vòng tròn viền đen. kind: mai (người học, áo đỏ) · grab (tài xế mũ xanh) · chi (chị bán hàng nón lá) · em (em nhỏ mũ vàng) · thay (thầy tóc bạc, kính)
// xava(kind, x, y, bán kính, màu nền vòng, {a, sc, tilt, t (để chớp mắt), mood:'n'|'happy'|'wow', bob:true nhún theo t})
const _XSPR = {
  mai:  ['....HHHH....', '..HHHHHHHH..', '.HHHHHHHHHH.', '.HHSSSSSSHH.', '.HSSSSSSSSH.', '.HSSeSSeSSH.', '.HSSSSSSSSH.', '.HHSSmmSSHH.', '.HH.SSSS.HH.', '.H...SS...H.', '..CCCCCCCC..', '.CCCCCCCCCC.'],
  grab: ['...GGGGGG...', '..GGGGGGGG..', '.GGGGGGGGGG.', '.GSSSSSSSSG.', '..SSSSSSSS..', '..SSeSSeSS..', '..SSSSSSSS..', '..kSSmmSSk..', '...kSSSSk...', '.....SS.....', '..GGGGGGGG..', '.GGGGGGGGGG.'],
  chi:  ['.....LL.....', '...LLLLLL...', '.LLLLLLLLLL.', 'LLLLLLLLLLLL', '..HSSSSSSH..', '..HSeSSeSH..', '..HSSSSSSH..', '..HSSmmSSH..', '..H.SSSS.H..', '.....SS.....', '..CCCCCCCC..', '.CCCCCCCCCC.'],
  em:   ['............', '...YYYYYY...', '..YYYYYYYY..', '..YYYYYYYYYY', '..HSSSSSSH..', '..SSeSSeSS..', '..SSSSSSSS..', '..SSSmmSSS..', '...SSSSSS...', '.....SS.....', '..CCCCCCCC..', '.CCCCCCCCCC.'],
  thay: ['....HHHH....', '..HHHHHHHH..', '..HHHHHHHH..', '..HSSSSSSH..', '..SSSSSSSS..', '..SSeSSeSS..', '..SSSSSSSS..', '..SSSmmSSS..', '...SSSSSS...', '.....SS.....', '..CCCCCCCC..', '.CCCCCCCCCC.'],
};
const _XPAL = {
  mai:  { H: '#c9822b', S: '#ffd9b3', C: XC.FLAG, m: '#b5462f' }, grab: { G: '#15803d', S: '#e8b88a', k: XC.K, m: '#9c3f2a' },
  chi:  { L: '#f2d58a', H: XC.K, S: '#f1c59a', C: XC.WH, m: '#c0392b' }, em: { Y: XC.YEL, H: XC.K, S: '#f1c59a', C: XC.WH, m: '#c0392b' },
  thay: { H: '#8d8d8d', S: '#eec39a', C: '#2b4c9b', m: '#9c3f2a' },
};
function xava(kind, x, y, r = 110, col = XC.YEL, o = {}) { const { a = 1, sc = 1, tilt = 0, t = 0, mood = 'n', bob } = o; if (a <= 0 || sc <= 0) return;
  const rows = _XSPR[kind] || _XSPR.mai, pal = _XPAL[kind] || _XPAL.mai;
  X.save(); X.globalAlpha *= a; X.translate(x, y + (bob ? -xstep(Math.abs(Math.sin(t * 5)), 4) * r * 0.08 : 0)); X.scale(sc, sc);
  X.fillStyle = XC.K; X.beginPath(); X.arc(r * 0.09, r * 0.09, r, 0, 7); X.fill();
  X.fillStyle = col; X.beginPath(); X.arc(0, 0, r, 0, 7); X.fill();
  X.save(); X.beginPath(); X.arc(0, 0, r, 0, 7); X.clip(); X.rotate(tilt);
  const c = r * 2 / 12 * 0.93, x0 = -6 * c, y0 = r * 1.02 - 12 * c, blink = ((t + rnd(kind.length * 7) * 3) % 3.1) > 2.95;
  rows.forEach((row, j) => { for (let i = 0; i < 12; i++) { const ch = row[i]; if (ch === '.') continue; const px = x0 + i * c, pyy = y0 + j * c;
    if (ch === 'e') { X.fillStyle = pal.S; X.fillRect(px - 0.5, pyy - 0.5, c + 1, c + 1); X.fillStyle = XC.K;
      if (blink || mood === 'happy') X.fillRect(px, pyy + c * 0.55, c, c * 0.45); else if (mood === 'wow') X.fillRect(px - c * 0.1, pyy - c * 0.25, c * 1.2, c * 1.3); else X.fillRect(px, pyy, c, c); continue; }
    if (ch === 'm' && mood !== 'n') { X.fillStyle = pal.S; X.fillRect(px - 0.5, pyy - 0.5, c + 1, c + 1); X.fillStyle = pal.m;
      if (mood === 'happy') X.fillRect(px - 0.5, pyy + c * 0.1, c + 1, c * 1.1); else X.fillRect(px + c * 0.15, pyy - c * 0.2, c * 0.75, c * 1.4); continue; }
    X.fillStyle = pal[ch] || XC.K; X.fillRect(px - 0.5, pyy - 0.5, c + 1, c + 1); } });
  if (kind === 'thay') { X.strokeStyle = XC.K; X.lineWidth = c * 0.4; for (const i of [4, 7]) X.strokeRect(x0 + (i - 0.6) * c, y0 + 4.4 * c, 2.2 * c, 2.2 * c); X.beginPath(); X.moveTo(x0 + 5.6 * c, y0 + 5.5 * c); X.lineTo(x0 + 6.4 * c, y0 + 5.5 * c); X.stroke(); }
  X.restore();
  X.strokeStyle = XC.K; X.lineWidth = Math.max(6, r * 0.075); X.beginPath(); X.arc(0, 0, r, 0, 7); X.stroke(); X.restore(); }

// ---------- xtay: BÀN TAY PIXEL găng trắng, cổ tay vàng, lơ lửng cạnh xava(). Chuyển động giật nấc kiểu pixel.
// kieu: 'wave' vẫy chào · 'like' giơ ngón cái (nảy) · 'point' chỉ sang PHẢI (thọc tới) · 'clap' vỗ (2 tay)
// xtay(kieu, x, y, size, a, {t, rot, flip:true lật ngang (chỉ sang trái / tay bên kia), sc, cuff})
const _XHAND = {
  wave: ['..K.K.K.K...', '.KWKWKWKWK..', '.KWKWKWKWK..', '.KWKWKWKWK..', '.KWKWKWKWKK.', '.KWWWWWWWKWK', '.KWWWWWWWWWK', '.KWWWWWWWWK.', '..KWWWWWWK..', '..KKKKKKKK..', '..KYYYYYYK..', '..KKKKKKKK..'],
  like: ['.....KK.....', '....KWWK....', '....KWWK....', '....KWWKKKK.', '.KKKKWWWWWWK', '.KYYKWWWWKK.', '.KYYKWWWWWWK', '.KYYKWWWWKK.', '.KYYKWWWWWWK', '.KYYKWWWWKK.', '.KKKKWWWWWK.', '....KKKKKK..'],
  point: ['............', '............', '...KKKK.....', '..KWWWWKKKK.', '.KKWWWWWWWWK', '.KYKWWWWKKK.', '.KYKWWWWWK..', '.KYKWWWWWK..', '.KYKWWWWWK..', '.KKKWWWWK...', '...KKKKK....', '............'],
};
function xtay(kieu, x, y, size = 170, a = 1, o = {}) { const sc = o.sc ?? 1; if (a <= 0 || sc <= 0) return; const t = o.t || 0, c = size / 12;
  if (kieu === 'clap') { const k = xstep(Math.abs(Math.sin(t * 7)), 3), g = size * (0.3 + 0.3 * k); xtay('wave', x - g, y, size, a, { ...o, rot: 0.25 }); xtay('wave', x + g, y, size, a, { ...o, rot: -0.25, flip: true }); return; }
  let rot = o.rot || 0, dx = 0, dy = 0;
  if (kieu === 'wave') rot += xstep(Math.sin(t * 9), 2) * 0.28;
  if (kieu === 'like') dy = -xstep(Math.abs(Math.sin(t * 5)), 3) * c * 1.5;
  if (kieu === 'point') dx = xstep(Math.max(0, Math.sin(t * 6)), 3) * c * 1.5;
  const pal = { K: XC.K, W: o.col || XC.WH, Y: o.cuff || XC.YEL };
  X.save(); X.globalAlpha *= a; X.translate(x, y); X.scale(sc * (o.flip ? -1 : 1), sc); X.translate(0, size * 0.42); X.rotate(rot); X.translate(dx, dy - size * 0.42);
  X.save(); X.translate(c * 0.8, c * 0.8); _xspr((_XHAND[kieu] || _XHAND.wave).map(r => r.replace(/[WY]/g, 'K')), pal, c); X.restore();   // bóng cứng
  _xspr(_XHAND[kieu] || _XHAND.wave, pal, c); X.restore(); }

// ---------- xfooter: chân khung · đường kẻ đen + n ô tiến độ (ô thứ i đang chạy tô vàng). Không có chữ.
function xfooter(i, t = 0, n = 5) { line(60, 1440, 1020, 1440, 10, XC.K);
  for (let j = 0; j < n; j++) { const s = 40 * (j === i ? 1 + 0.14 * Math.exp(-((t * 1.5) % 1) * 5) : 1), cx = 540 + (j - (n - 1) / 2) * 76;
    X.save(); X.fillStyle = j === i ? XC.YEL : j < i ? XC.K : XC.WH; X.strokeStyle = XC.K; X.lineWidth = 6; X.beginPath(); X.rect(cx - s / 2, 1500 - s / 2, s, s); X.fill(); X.stroke(); X.restore(); } }
// ---------- xsay: thẻ "SAY THIS" · câu tiếng Việt to (mảnh nhấn tô xanh), nghĩa tiếng Anh, ghi chú. x,y là TÂM. parts như xsegs.
function xsay(parts, en, note, x, y, o = {}) { const { w = 880, h = 520, sc = 1, a = 1, tag = 'SAY THIS' } = o;
  xbox(x, y, w, h, XC.WH, { sc, a, r: 26, sh: 14, draw: () => { xbox(-w / 2 + 130, -h / 2 + 70, 190, 56, XC.YEL, { r: 28, sh: 0, lw: 6, draw: () => xtx(tag, 0, 12, 30, XC.K, 1, { it: true }) });
    xsegs(parts, 0, 10, 150, 1, { maxW: w - 100 }); xtx(en, 0, 110, 60, XC.K, 1, { maxW: w - 100 }); if (note) xtx(note, 0, 180, 38, XC.GREY, 1, { maxW: w - 100 }); } }); }

// lib-zh.js · bộ vẽ "Vở ô ly" cho nội dung dạy tiếng Trung (Podcast và film.html). Nạp SAU lib.js (dùng lại X, W, H, ss, io, lerp, cl, rnd, pose, text, line, poly, rect, boot).
// Nền giấy kem, nét mực, chữ Hán trong ô mễ, pinyin tô màu theo thanh điệu. KHÔNG có phản diện.
const PAPER = '#F5EEDC', INK = '#1E1B18', SOFT = '#6F675C', MUTED = '#A79F90', SEAL = '#D9412F', HL = '#FFE066', GRIDC = '#E3B7A8';
const TONE = { 1: '#E0463C', 2: '#E8912D', 3: '#2F9A5B', 4: '#2F6FDB', 5: '#8A8478' };
const HZ = '"Kaiti SC","STKaiti","KaiTi","Songti SC","PingFang SC",serif', HZB = '"PingFang SC","Heiti SC","Noto Sans SC",sans-serif';
const _T = { 1: 'āēīōūǖĀĒĪŌŪ', 2: 'áéíóúǘÁÉÍÓÚ', 3: 'ǎěǐǒǔǚǍĚǏǑǓ', 4: 'àèìòùǜÀÈÌÒÙ' };
function toneOf(syl) { for (const k in _T) for (const ch of syl) if (_T[k].includes(ch)) return +k; return 5; }

// ---------- LỀ AN TOÀN (Facebook Reels / YouTube Shorts)
// Lúc render MP4, studio.py thu khung về 80% vào giữa (render.safe 0.8): canvas x → 108 + 0.8x, canvas y → 192 + 0.8y.
// App che: MP4 y < 225, y > 1650, và cột nút x > 885 từ y 1050 trở xuống  ⇒  theo toạ độ CANVAS: y < 41, y > 1822, và x > 971 khi y > 1072.
// Thu khung quanh tâm không cứu được cột nút (nội dung vẽ tới x 1020 vẫn rơi vào cột), nên paper() co nhẹ và dời MỌI nét vẽ sau nó sang trái:
// film x 40..1040 → canvas x 10..968 (x' = 0.958x − 28.3; y' = 0.958y + 40.3). Film cứ vẽ trong lề 60px (x 60..1020) là không chạm cột nút.
// Nền giấy và vignette vẫn phủ kín khung. Đổi render.safe trong project.json thì phải tính lại 3 số này.
const SAFE_K = W > H ? 1 : 0.958, SAFE_DX = W > H ? 0 : 10 - 40 * SAFE_K, SAFE_DY = W > H ? 0 : 960 * (1 - SAFE_K);   // khung ngang (video dài YouTube): không co

// ---------- nền
function clear() { X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = 1; X.fillStyle = PAPER; X.fillRect(0, 0, W, H); }
// paper(): giấy kem + dòng kẻ ngang mờ + lề đỏ trái + sợi giấy. Gọi đầu mỗi khung thay cho clear(). BẮT BUỘC gọi: nó bật phép dời lề an toàn.
function paper(rule = true) {
  clear();
  X.save();
  for (let i = 0; i < 260; i++) { X.globalAlpha = 0.05 + rnd(i) * 0.05; X.fillStyle = i % 3 ? '#B9A98A' : '#FFFFFF'; X.fillRect(rnd(i + 11) * W, rnd(i + 23) * H, 2 + rnd(i + 5) * 14, 1.5); }
  if (rule) { X.globalAlpha = 0.5; X.strokeStyle = '#D9CDB4'; X.lineWidth = 2; for (let y = 240; y < H - 120; y += 120) { X.beginPath(); X.moveTo(0, y); X.lineTo(W, y); X.stroke(); }
    X.globalAlpha = 0.55; X.strokeStyle = GRIDC; X.lineWidth = 3; X.beginPath(); X.moveTo(64, 0); X.lineTo(64, H); X.stroke(); }
  X.restore();
  X.setTransform(SAFE_K, 0, 0, SAFE_K, SAFE_DX, SAFE_DY);   // lề an toàn: mọi nét vẽ sau paper() nằm trong vùng không bị app che (xem đầu file)
}
function vignette() { X.save(); X.setTransform(1, 0, 0, 1, 0, 0); const v = X.createRadialGradient(540, 960, 620, 540, 960, 1300); v.addColorStop(0, 'rgba(120,90,40,0)'); v.addColorStop(1, 'rgba(120,90,40,0.16)'); X.fillStyle = v; X.fillRect(0, 0, W, H); X.restore(); }

// ---------- ô mễ (米字格): ô tập viết, tâm (x,y), cạnh s
function mige(x, y, s, a = 1) {
  if (a <= 0) return; const h = s / 2;
  X.save(); X.globalAlpha = a; X.fillStyle = '#FFFBF0'; X.fillRect(x - h, y - h, s, s);
  X.strokeStyle = SEAL; X.lineWidth = Math.max(4, s * 0.016); X.strokeRect(x - h, y - h, s, s);
  X.globalAlpha = a * 0.45; X.lineWidth = 2; X.setLineDash([10, 10]); X.strokeStyle = GRIDC.replace('E3B7A8', 'D98C7A');
  X.beginPath(); X.moveTo(x - h, y); X.lineTo(x + h, y); X.moveTo(x, y - h); X.lineTo(x, y + h);
  X.moveTo(x - h, y - h); X.lineTo(x + h, y + h); X.moveTo(x + h, y - h); X.lineTo(x - h, y + h); X.stroke(); X.restore();
}
// hz(): chữ Hán nét bút (Kaiti). opt{font:'b' = PingFang đậm, align, col2}
function hz(s, x, y, size, col = INK, a = 1, opt = {}) {
  if (a <= 0) return; X.save(); X.globalAlpha = a; X.fillStyle = col; X.textAlign = opt.align || 'center'; X.textBaseline = 'alphabetic';
  X.font = `${opt.font === 'b' ? 800 : 700} ${size}px ${opt.font === 'b' ? HZB : HZ}`; X.fillText(s, x, y + (1 - a) * 14); X.restore();
}
// py(): pinyin CÓ DẤU, các âm tiết cách nhau bằng dấu cách ("dǎ sǎo"); mỗi âm tô màu theo thanh (1 đỏ · 2 cam · 3 lục · 4 lam · nhẹ xám)
function py(s, x, y, size, a = 1, opt = {}) {
  if (a <= 0) return; const syl = s.trim().split(/\s+/);
  X.save(); X.globalAlpha = a; X.font = `800 ${size}px BVPX`; X.textBaseline = 'alphabetic'; X.textAlign = 'left';
  const gap = size * (opt.gap ?? 0.22), ws = syl.map(q => X.measureText(q).width), tw = ws.reduce((p, q) => p + q, 0) + gap * (syl.length - 1);
  let cx = opt.align === 'left' ? x : x - tw / 2;
  syl.forEach((q, i) => { X.fillStyle = opt.col || TONE[toneOf(q)]; X.fillText(q, cx, y + (1 - a) * 10); cx += ws[i] + gap; }); X.restore(); return tw;
}
// marker(): vệt bút dạ quang quét từ trái sang, k = 0..1
function marker(x, y, w, h, k = 1, col = HL, a = 0.85) { if (k <= 0) return; X.save(); X.globalAlpha = a; X.fillStyle = col; X.beginPath(); X.roundRect(x, y, w * cl(k), h, h * 0.3); X.fill(); X.restore(); }

// tu(): TỪ ĐANG DẠY. Mỗi chữ 1 ô mễ, pinyin màu thanh phía trên, nghĩa phía dưới. k = 0..1 độ "viết ra" của chữ.
function tu(han, pin, nghia, x, y, s = 300, a = 1, k = 1) {
  if (a <= 0) return; const ch = [...han], n = ch.length, sy = pin.trim().split(/\s+/), x0 = x - (n - 1) * s / 2;
  ch.forEach((c, i) => { const kk = cl(k * n - i); mige(x0 + i * s, y, s * 0.94, a);
    X.save(); X.beginPath(); X.rect(x0 + i * s - s / 2, y - s / 2, s, s * kk); X.clip(); hz(c, x0 + i * s, y + s * 0.3, s * 0.8, INK, a); X.restore();
    if (sy[i]) py(sy[i], x0 + i * s, y - s / 2 - s * 0.1, s * 0.24, a * ss(0.5, 1, kk + 0.01)); });
  if (nghia) text(nghia, x, y + s / 2 + s * 0.3, Math.min(s * 0.24, 76), INK, a * ss(0.8, 1, k), { w: 900 });
}
// cau(): CÂU VÍ DỤ 3 tầng. parts = [[chữ Hán, 'pinyin có cách', nhấn?], ...]; pinyin nằm trên từng cụm; nghĩa tiếng Việt bên dưới. Tự co cho vừa maxW.
function cau(parts, nghia, x, y, size = 92, a = 1, opt = {}) {
  if (a <= 0) return; const maxW = opt.maxW || 940; X.save(); X.font = `700 ${size}px ${HZ}`;
  let ws = parts.map(p => Math.max(X.measureText(p[0]).width, p[1] ? p[1].length * size * 0.2 : 0) + size * 0.14), tw = ws.reduce((p, q) => p + q, 0);
  X.restore(); const sc = Math.min(1, maxW / tw); size *= sc; ws = ws.map(w => w * sc); tw *= sc;
  let cx = x - tw / 2;
  parts.forEach((p, i) => { const mx = cx + ws[i] / 2;
    if (p[2]) marker(cx + 4, y - size * 0.82, ws[i] - 8, size * 1.0, opt.hk ?? 1);
    hz(p[0], mx, y, size, INK, a); if (p[1]) py(p[1], mx, y - size * 1.02, size * 0.36, a); cx += ws[i]; });
  if (nghia) text(nghia, x, y + size * 0.78, Math.min(size * 0.5, 50), SOFT, a, { w: 800 });
}
// seal(): con dấu đỏ (vd 'HSK3', '例', '新'), hơi nghiêng
function seal(s, x, y, size = 110, a = 1, rot = -0.08) {
  if (a <= 0) return; X.save(); X.globalAlpha = a * 0.92; X.translate(x, y); X.rotate(rot); const k = 1 + (1 - a) * 0.5; X.scale(k, k);
  X.strokeStyle = SEAL; X.lineWidth = size * 0.07; X.beginPath(); X.roundRect(-size / 2, -size / 2, size, size, size * 0.12); X.stroke();
  X.fillStyle = SEAL; X.textAlign = 'center'; X.textBaseline = 'middle';
  const han = /[一-鿿]/.test(s); X.font = han ? `700 ${size * 0.62}px ${HZ}` : `900 ${size * (s.length > 3 ? 0.3 : 0.4)}px BVP`; X.fillText(s, 0, han ? 2 : 4); X.restore();
}
// the(): thẻ giấy bo góc có bóng (để đặt câu/ghi chú lên). Trả về không gì.
function the(x, y, w, h, a = 1, col = '#FFFBF0') { if (a <= 0) return; X.save(); X.globalAlpha = a; X.shadowColor = 'rgba(80,60,30,.22)'; X.shadowBlur = 26; X.shadowOffsetY = 10; X.fillStyle = col; X.beginPath(); X.roundRect(x - w / 2, y - h / 2, w, h, 28); X.fill(); X.shadowColor = 'transparent'; X.strokeStyle = INK; X.lineWidth = 5; X.stroke(); X.restore(); }
// bong(): bong bóng thoại nét mực; tail = toạ độ miệng nhân vật [tx,ty]. Chữ Hán/chữ Việt đều được (opt.hz = true dùng nét bút)
function bong(s, x, y, size, a = 1, opt = {}) {
  if (a <= 0) return; X.save(); X.font = opt.hz ? `700 ${size}px ${HZ}` : `900 ${size}px BVP`; const w = X.measureText(s).width + size * 1.1, h = size * 1.9; X.restore();
  X.save(); X.globalAlpha = a; X.fillStyle = '#FFFBF0'; X.strokeStyle = INK; X.lineWidth = 6; X.lineJoin = 'round';
  X.beginPath(); X.roundRect(x - w / 2, y - h / 2, w, h, h * 0.42); X.fill(); X.stroke();
  if (opt.tail) { const [tx, ty] = opt.tail, bx = cl(tx, x - w / 2 + 50, x + w / 2 - 50), by = ty > y ? y + h / 2 : y - h / 2;
    X.beginPath(); X.moveTo(bx - 22, by - (ty > y ? 3 : -3)); X.lineTo(lerp(bx, tx, 0.55), lerp(by, ty, 0.55)); X.lineTo(bx + 22, by - (ty > y ? 3 : -3)); X.fill(); X.stroke();
    X.fillRect(bx - 19, by - (ty > y ? 9 : -3), 38, 7); }
  X.restore(); if (opt.hz) hz(s, x, y + size * 0.34, size, opt.col || INK, a); else text(s, x, y + size * 0.36, size, opt.col || INK, a);
}
function muiten(x1, y1, x2, y2, col = INK, a = 1, w = 7) { if (a <= 0) return; const an = Math.atan2(y2 - y1, x2 - x1); line(x1, y1, x2, y2, w, col, a); poly([[x2 - 30 * Math.cos(an - 0.5), y2 - 30 * Math.sin(an - 0.5)], [x2, y2], [x2 - 30 * Math.cos(an + 0.5), y2 - 30 * Math.sin(an + 0.5)]], w, col, a); }
function dat(y = 1500, a = 1) { line(90, y, 990, y, 6, INK, a); }

// ---------- nhân vật (khung xương pose() của lib.js: stand, walk, run, sit, read, type, cheer, post, dance, afraid, fall, climb, press, strap, liephone, toast)
function _body(P, col, lw) { X.strokeStyle = col; X.lineWidth = lw; X.lineCap = 'round'; X.lineJoin = 'round';
  const L = (...p) => { X.beginPath(); X.moveTo(...p[0]); for (const q of p.slice(1)) X.lineTo(...q); X.stroke(); };
  L(P.sh, P.hip); L(P.sh, P.eL, P.hL); L(P.sh, P.eR, P.hR); L(P.hip, P.kL, P.fL); L(P.hip, P.kR, P.fR); }
function _face(hx, hy, r, mood, look = 0, t = 0) {
  X.fillStyle = '#FFFBF0'; X.strokeStyle = INK; X.lineWidth = 9; X.beginPath(); X.arc(hx, hy, r, 0, 7); X.fill(); X.stroke();
  const ex = look * 6, blink = (t % 3.7) > 3.55; X.fillStyle = INK; X.lineWidth = 5; X.lineCap = 'round';
  for (const s of [-1, 1]) { if (blink || mood === 'happy') { X.beginPath(); X.arc(hx + s * 11 + ex, hy - 2, 5, Math.PI * 1.1, Math.PI * 1.9); X.stroke(); }
    else { X.beginPath(); X.arc(hx + s * 11 + ex, hy - 3, mood === 'wow' ? 5.5 : 4, 0, 7); X.fill(); } }
  X.beginPath();
  if (mood === 'wow') { X.arc(hx + ex, hy + 13, 5, 0, 7); X.fill(); }
  else if (mood === 'sad' || mood === 'confused') { X.arc(hx + ex, hy + 19, 8, Math.PI * 1.2, Math.PI * 1.8); X.stroke(); }
  else if (mood === 'think') { X.moveTo(hx - 6 + ex, hy + 13); X.lineTo(hx + 8 + ex, hy + 11); X.stroke(); }
  else { X.arc(hx + ex, hy + 8, 9, Math.PI * 0.15, Math.PI * 0.85); X.stroke(); }
  if (mood === 'confused') { X.font = '900 34px BVP'; X.fillStyle = SEAL; X.textAlign = 'center'; X.fillText('?', hx + r + 16, hy - r + 4); }
}
// mai(): NHÂN VẬT CHÍNH · bạn Mai, người Việt tự học tiếng Trung. Nét mực, mặt tròn, KHĂN QUÀNG ĐỎ (dấu nhận diện), tóc 2 chỏm.
// opt{mood:'smile'|'happy'|'wow'|'think'|'sad'|'confused', look:-1..1, t (giây, để chớp mắt/khăn bay), book:true (cầm vở tay phải), pen:true}
function mai(x, y, sc, name = 'stand', ph = 0, rot = 0, opt = {}) {
  const P = pose(name, ph), t = opt.t || 0, [hx, hy] = P.head;
  X.save(); X.translate(x, y); X.rotate(rot); X.scale(sc, sc);
  _body(P, INK, 15);
  X.fillStyle = INK; for (const s of [-1, 1]) { X.beginPath(); X.arc(hx + s * 27, hy - 24, 12, 0, 7); X.fill(); }   // 2 chỏm tóc
  _face(hx, hy, 31, opt.mood || 'smile', opt.look || 0, t);
  X.strokeStyle = INK; X.lineWidth = 9; X.beginPath(); X.arc(hx, hy, 31, Math.PI * 1.08, Math.PI * 1.92); X.stroke();   // mái tóc
  const fl = Math.sin(t * 3 + ph * 6) * 8;                                                                             // khăn quàng đỏ
  X.strokeStyle = SEAL; X.lineWidth = 17; X.lineCap = 'round'; X.beginPath(); X.moveTo(P.sh[0] - 17, P.sh[1] - 3); X.lineTo(P.sh[0] + 17, P.sh[1] - 3); X.stroke();
  X.lineWidth = 13; X.beginPath(); X.moveTo(P.sh[0] - 12, P.sh[1] + 2); X.quadraticCurveTo(P.sh[0] - 30, P.sh[1] + 26, P.sh[0] - 40 + fl, P.sh[1] + 46); X.stroke();
  if (opt.book) { const [bx, by] = P.hR; X.save(); X.translate(bx, by); X.rotate(-0.2); X.fillStyle = '#FFFBF0'; X.strokeStyle = INK; X.lineWidth = 6; X.beginPath(); X.rect(-30, -24, 60, 44); X.fill(); X.stroke(); X.beginPath(); X.moveTo(0, -24); X.lineTo(0, 20); X.stroke(); X.restore(); }
  if (opt.pen) { const [bx, by] = P.hR; X.strokeStyle = SEAL; X.lineWidth = 8; X.beginPath(); X.moveTo(bx - 4, by + 6); X.lineTo(bx + 16, by - 34); X.stroke(); }
  X.restore();
}
// thay(): NHÂN VẬT PHỤ · thầy Vương (王老师), người bản xứ. Kính tròn, râu bạc, que chỉ. opt{mood, look, t, point:[x,y] điểm que chỉ tới (toạ độ màn hình)}
function thay(x, y, sc, name = 'stand', ph = 0, rot = 0, opt = {}) {
  const P = pose(name, ph), [hx, hy] = P.head;
  X.save(); X.translate(x, y); X.rotate(rot); X.scale(sc, sc);
  if (opt.point) { const tx = (opt.point[0] - x) / sc, ty = (opt.point[1] - y) / sc; P.eR = [lerp(P.sh[0], tx, 0.12), lerp(P.sh[1], ty, 0.12) - 6]; const d = Math.hypot(tx - P.sh[0], ty - P.sh[1]) || 1; P.hR = [P.sh[0] + (tx - P.sh[0]) / d * 74, P.sh[1] + (ty - P.sh[1]) / d * 74];
    X.strokeStyle = '#9A6B3C'; X.lineWidth = 7; X.lineCap = 'round'; X.beginPath(); X.moveTo(...P.hR); X.lineTo(P.hR[0] + (tx - P.sh[0]) / d * Math.min(170, d - 80), P.hR[1] + (ty - P.sh[1]) / d * Math.min(170, d - 80)); X.stroke(); }
  _body(P, INK, 15);
  _face(hx, hy, 31, opt.mood || 'smile', opt.look || 0, opt.t || 0);
  X.strokeStyle = INK; X.lineWidth = 5; X.fillStyle = 'rgba(255,251,240,.6)'; for (const s of [-1, 1]) { X.beginPath(); X.arc(hx + s * 12 + (opt.look || 0) * 6, hy - 3, 10, 0, 7); X.fill(); X.stroke(); }
  X.fillStyle = INK; for (const s of [-1, 1]) { X.beginPath(); X.arc(hx + s * 12 + (opt.look || 0) * 6, hy - 3, 3, 0, 7); X.fill(); }
  X.fillStyle = '#FFFFFF'; X.strokeStyle = INK; X.lineWidth = 5; X.beginPath(); X.moveTo(hx - 15, hy + 22); X.lineTo(hx, hy + 58); X.lineTo(hx + 15, hy + 22); X.closePath(); X.fill(); X.stroke();   // râu
  X.lineWidth = 9; X.beginPath(); X.arc(hx, hy, 31, Math.PI * 1.25, Math.PI * 1.75); X.stroke();
  X.restore();
}
// meo(): NHÂN VẬT PHỤ · mèo Māo (猫), không nói, chỉ phản ứng (gây cười nhẹ, minh hoạ nghĩa). mood: 'sit'|'happy'|'wow'|'sleep'; ph để vẫy đuôi
function meo(x, y, sc = 1, mood = 'sit', ph = 0, flip = false) {
  X.save(); X.translate(x, y); X.scale(flip ? -sc : sc, sc); X.lineJoin = 'round'; X.lineCap = 'round'; X.strokeStyle = INK; X.lineWidth = 8; X.fillStyle = '#F2A54A';
  const w = Math.sin(ph * Math.PI * 2);
  X.beginPath(); X.moveTo(-58, -14); X.quadraticCurveTo(-120, -30 - w * 26, -104, -92 - w * 14); X.stroke();   // đuôi
  X.beginPath(); X.ellipse(0, -52, 62, 54, 0, 0, 7); X.fill(); X.stroke();                                    // thân
  X.beginPath(); X.moveTo(-6, -150); X.lineTo(8, -196); X.lineTo(36, -160); X.closePath(); X.fill(); X.stroke(); X.beginPath(); X.moveTo(62, -160); X.lineTo(92, -194); X.lineTo(102, -148); X.closePath(); X.fill(); X.stroke();
  X.beginPath(); X.arc(48, -124, 54, 0, 7); X.fill(); X.stroke();                                              // đầu
  X.fillStyle = INK; X.lineWidth = 5;
  for (const ex of [30, 68]) { X.beginPath(); if (mood === 'happy' || mood === 'sleep') { X.arc(ex, -126, 8, Math.PI * (mood === 'sleep' ? 0.1 : 1.1), Math.PI * (mood === 'sleep' ? 0.9 : 1.9)); X.stroke(); } else { X.arc(ex, -128, mood === 'wow' ? 8 : 5.5, 0, 7); X.fill(); } }
  X.beginPath(); X.moveTo(44, -112); X.lineTo(54, -112); X.lineTo(49, -105); X.closePath(); X.fill();
  X.beginPath(); X.moveTo(49, -105); X.quadraticCurveTo(42, -94, 34, -100); X.moveTo(49, -105); X.quadraticCurveTo(56, -94, 64, -100); X.stroke();
  X.lineWidth = 3; for (const s of [-1, 1]) { X.beginPath(); X.moveTo(49 + s * 30, -108); X.lineTo(49 + s * 70, -114); X.moveTo(49 + s * 30, -102); X.lineTo(49 + s * 70, -98); X.stroke(); }
  if (mood === 'sleep') { X.font = '900 40px BVP'; X.fillStyle = SOFT; X.fillText('z', 110, -190); X.font = '900 28px BVP'; X.fillText('z', 138, -224); }
  X.restore();
}

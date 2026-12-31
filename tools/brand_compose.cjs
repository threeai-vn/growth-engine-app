// Bộ nhận diện kênh YouTube: ghép ảnh gốc (brand/raw/*.png, model local vẽ) với chữ và logo do code đè.
//   node tools/brand_compose.cjs <pid>
// Ra projects/<pid>/brand/: avatar_<x>.png 800², banner_<x>.png 2560×1440 (chữ nằm trong vùng an toàn 1546×423), watermark.png 150², sheet.png (tờ xem cả bộ)
const { chromium } = require("./pw.cjs"); const fs = require('fs'), path = require('path');
const pid = process.argv[2], D = path.join(__dirname, '..', 'projects', pid, 'brand'), B = JSON.parse(fs.readFileSync(path.join(D, 'brand.json'))), S = JSON.parse(fs.readFileSync(path.join(D, '..', 'style.json')));
const uri = f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }), pg = await b.newPage(); pg.on('pageerror', e => console.log('PAGEERR', e.message));
  const raw = {}; for (const a of B.art) { const f = path.join(D, 'raw', a.id + '.png'); if (fs.existsSync(f)) raw[a.id] = uri(f); }
  const out = await pg.evaluate(async ({ raw, B, pal }) => {
    const C = { paper: '#F3E9D2', ink: '#1B1E28', red: '#E5352B', gold: '#F2B21B', teal: '#0E7C86', pencil: '#8C8778' }, F = "'Barlow Condensed','Arial Narrow',sans-serif";
    const img = {}; for (const k in raw) { img[k] = new Image(); img[k].src = raw[k]; await img[k].decode(); }
    const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }, res = {};
    const cover = (g, im, x, y, w, h, fx = .5, fy = .5, zoom = 1) => { const s = Math.max(w / im.width, h / im.height) * zoom, sw = w / s, sh = h / s; g.imageSmoothingQuality = 'high'; g.drawImage(im, (im.width - sw) * fx, (im.height - sh) * fy, sw, sh, x, y, w, h); };
    const pennant = (g, x, y, s) => { g.save(); g.translate(x, y); g.scale(s, s); g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = C.ink; g.lineWidth = 9; g.beginPath(); g.moveTo(0, -100); g.lineTo(0, 100); g.stroke(); g.fillStyle = C.red; g.beginPath(); g.moveTo(0, -96); g.lineTo(96, -70); g.lineTo(58, -44); g.lineTo(96, -14); g.lineTo(0, 6); g.closePath(); g.fill(); g.lineWidth = 7; g.stroke(); g.restore(); };
    const fog = (g, x, y, w, h) => { g.save(); g.fillStyle = C.paper; g.strokeStyle = C.ink; g.lineWidth = 7; g.beginPath(); const n = 5; g.moveTo(x, y + h); for (let i = 0; i < n; i++) { const cx = x + w * (i + .5) / n; g.arc(cx, y + h * .55, w / n * .5, Math.PI, 0); } g.lineTo(x + w, y + h); g.closePath(); g.fill(); g.stroke(); g.restore(); };
    // avatar 800²: ảnh vẽ, cắt vuông, viền mực; YouTube tự cắt tròn nên chủ thể phải ở giữa
    for (const k of Object.keys(img).filter(k => k.startsWith('avatar'))) { const [c, g] = cv(800, 800); cover(g, img[k], 0, 0, 800, 800, .5, .5, (B.crop || {})[k] || 1); res[k] = c.toDataURL('image/png'); }
    // avatar vẽ hoàn toàn bằng code (dự phòng, sắc nét ở cỡ nhỏ): cờ đỏ nhô lên khỏi sương
    { const [c, g] = cv(800, 800); g.fillStyle = C.teal; g.fillRect(0, 0, 800, 800); pennant(g, 372, 372, 2.5); g.save(); g.translate(0, 40); fog(g, -60, 420, 920, 300); g.fillStyle = C.paper; g.fillRect(0, 600, 800, 200); g.restore(); res.avatar_code = c.toDataURL('image/png'); }
    // hình mờ góc video 150², nền trong
    { const [c, g] = cv(150, 150); g.beginPath(); g.arc(75, 75, 70, 0, 6.3); g.fillStyle = C.paper; g.fill(); g.lineWidth = 6; g.strokeStyle = C.ink; g.stroke(); g.save(); g.beginPath(); g.arc(75, 75, 67, 0, 6.3); g.clip(); pennant(g, 66, 70, .5); g.translate(0, 8); fog(g, 0, 78, 150, 60); g.restore(); res.watermark = c.toDataURL('image/png'); }
    // banner 2560×1440, vùng an toàn 1546×423 ở giữa (điện thoại chỉ thấy vùng này)
    const word = (g, cx, cy, size, light) => { g.textAlign = 'center'; g.lineJoin = 'round'; g.font = `800 ${size}px ${F}`; try { g.letterSpacing = Math.round(size * .05) + 'px'; } catch (e) {} g.lineWidth = size * .16; g.strokeStyle = light ? C.ink : C.paper; g.strokeText(B.name.toUpperCase(), cx, cy); g.fillStyle = light ? C.paper : C.ink; g.fillText(B.name.toUpperCase(), cx, cy); };
    for (const k of Object.keys(img).filter(k => k.startsWith('banner'))) { const [c, g] = cv(2560, 1440); cover(g, img[k], 0, 0, 2560, 1440);
      const o = (B.banner || {})[k] || {}; if (o.veil !== 0) { const gr = g.createRadialGradient(1280, 720, 100, 1280, 720, 900); gr.addColorStop(0, 'rgba(243,233,210,' + (o.veil ?? .78) + ')'); gr.addColorStop(1, 'rgba(243,233,210,0)'); g.save(); g.scale(1, .42); g.translate(0, 720 / .42 - 720); g.fillStyle = gr; g.fillRect(0, -2000, 2560, 6000); g.restore(); }
      { let size = 190; g.font = `800 ${size}px ${F}`; try { g.letterSpacing = Math.round(size * .05) + 'px'; } catch (e) {} const lim = 1300 - 150; let tw = g.measureText(B.name.toUpperCase()).width; if (tw > lim) { size = Math.floor(size * lim / tw); g.font = `800 ${size}px ${F}`; try { g.letterSpacing = Math.round(size * .05) + 'px'; } catch (e) {} tw = g.measureText(B.name.toUpperCase()).width; }
        const x0 = 1280 - (tw + 150) / 2; pennant(g, x0 + 30, 690, size / 190 * .95); word(g, x0 + 150 + tw / 2, 740, size, false); }
      g.textAlign = 'center'; g.font = `800 46px ${F}`; try { g.letterSpacing = '5px'; } catch (e) {} g.fillStyle = C.red; g.fillRect(1280 - 420, 792, 840, 6); g.fillStyle = C.ink; g.fillText(B.tagline.toUpperCase(), 1280, 862);
      res[k] = c.toDataURL('image/png');
      const [c2, g2] = cv(1280, 720); g2.drawImage(c, 0, 0, 1280, 720); g2.strokeStyle = '#fff'; g2.setLineDash([10, 8]); g2.lineWidth = 3; g2.strokeRect((2560 - 1546) / 4, (1440 - 423) / 4, 773, 211.5); g2.strokeStyle = '#ff0'; g2.strokeRect(0, (1440 - 423) / 4, 1280, 211.5); res[k + '_safe'] = c2.toDataURL('image/jpeg', .9); }
    // tờ xem cả bộ
    { const av = Object.keys(res).filter(k => k.startsWith('avatar')), bn = Object.keys(res).filter(k => k.startsWith('banner') && !k.endsWith('_safe')), [c, g] = cv(1600, 420 + bn.length * 330 + 260); g.fillStyle = '#e9e4d8'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = C.ink; g.font = `800 34px ${F}`; g.fillText(B.name.toUpperCase() + ' · YOUTUBE BRAND KIT', 40, 54);
      const ld = async u => { const i = new Image(); i.src = u; await i.decode(); return i; }; let x = 40;
      for (const k of av) { const i = await ld(res[k]); for (const [s, dy] of [[220, 0], [98, 240], [48, 240]]) { const xx = s === 48 ? x + 120 : x, yy = 90 + dy; g.save(); g.beginPath(); g.arc(xx + s / 2, yy + s / 2, s / 2, 0, 6.3); g.clip(); g.drawImage(i, xx, yy, s, s); g.restore(); } g.font = `800 20px ${F}`; g.fillText(k, x + 180, 400); x += 270; }
      { const i = await ld(res.watermark); g.fillStyle = '#333'; g.fillRect(x, 90, 190, 190); g.drawImage(i, x + 20, 110); g.fillStyle = C.ink; g.fillText('watermark 150', x, 310); }
      let y = 430; for (const k of bn) { const i = await ld(res[k + '_safe']); g.drawImage(i, 40, y, 533, 300); g.drawImage(await ld(res[k]), (2560 - 1546) / 2, (1440 - 423) / 2, 1546, 423, 600, y + 20, 960, 263); g.fillText(k + ' · trái: TV (khung trắng = điện thoại, vàng = máy tính) · phải: đúng cái điện thoại thấy', 40, y + 322); y += 330; }
      pal.forEach((p, i) => { g.fillStyle = p.hex; g.fillRect(40 + i * 152, y + 30, 140, 90); g.strokeStyle = C.ink; g.lineWidth = 2; g.strokeRect(40 + i * 152, y + 30, 140, 90); g.fillStyle = C.ink; g.font = `800 18px ${F}`; g.fillText(p.hex, 40 + i * 152, y + 142); });
      g.font = `800 40px ${F}`; g.fillText('BARLOW CONDENSED 800 · IBM PLEX MONO 600 · Source Serif 4 Italic', 40, y + 210); res.sheet = c.toDataURL('image/jpeg', .9); }
    return res; }, { raw, B, pal: S.palette });
  for (const k in out) { const jpg = out[k].startsWith('data:image/jpeg'); fs.writeFileSync(path.join(D, k + (jpg ? '.jpg' : '.png')), Buffer.from(out[k].split(',')[1], 'base64')); }
  console.log(Object.keys(out).join(' ')); await b.close(); })();

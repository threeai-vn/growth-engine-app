const { chromium } = require("./pw.cjs");
const fs = require('fs');
const [,, html, out, mode, ...rest] = process.argv;
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--allow-file-access-from-files'] });
  const pg = await b.newPage({ viewport: { width: 1080, height: 1920 } }); pg.on('pageerror', e => console.log('PAGEERR', e.message)); pg.on('console', m => m.type()==='error' && console.log('CONSOLE', m.text()));
  await pg.goto('file://' + html + '#render' + (process.env.RR_HASH ? '&' + process.env.RR_HASH : ''));   // RR_HASH=fit: bộ vẽ vào chế độ đo bố cục (tools/captions.py) await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate(async () => { await document.fonts.load('900 40px BVP'); await document.fonts.load('italic 800 40px BVPX'); await Promise.all([...document.fonts].map(f => f.load().catch(() => 0))); });
  fs.mkdirSync(out, { recursive: true });
  const times = mode === 'all' ? Array.from({ length: Math.round(+rest[0] * 30) }, (_, i) => i / 30) : rest.map(Number);
  let i = 0;
  for (const t of times) {
    const png = !!process.env.RR_PNG;   // RR_PNG=1: khung PNG giữ kênh trong suốt (Podcast Studio chồng chữ lên nền video)
    const d = await pg.evaluate(([t, png]) => { drawAt(t); return document.getElementById('c').toDataURL(png ? 'image/png' : 'image/jpeg', 0.92); }, [t, png]);
    fs.writeFileSync(`${out}/${mode === 'all' ? 'f' + String(i).padStart(5, '0') : 't' + t.toFixed(2)}.${png ? 'png' : 'jpg'}`, Buffer.from(d.split(',')[1], 'base64')); i++;
  }
  await b.close(); console.log('frames', i);
})();

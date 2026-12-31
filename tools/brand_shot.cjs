// Chụp một trang web (1280×1600, phần đầu trang) để model nhìn bố cục và kiểu hình khi rút bộ nhận diện.  node tools/brand_shot.cjs <url> <out.png>
const { chromium } = require("./pw.cjs");
(async () => { const [, , url, out] = process.argv; const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  try { const pg = await b.newPage({ viewport: { width: 1280, height: 1600 } }); await pg.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }); await pg.waitForTimeout(3500); await pg.screenshot({ path: out, type: 'png' }); } finally { await b.close(); } })().catch(e => { console.error(String(e).slice(0, 200)); process.exit(1); });

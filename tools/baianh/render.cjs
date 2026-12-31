// node tools/baianh/render.cjs <viec.json>: {bai, kenh, out} → out/image-1.png… Chữ tràn khung thì in lý do và thoát mã 2.
const { chromium } = require("../pw.cjs"), fs = require("fs"), path = require("path"), { pathToFileURL } = require("url");
(async () => {
  const V = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  if (V.kenh.logo) V.kenh.logo = pathToFileURL(V.kenh.logo).href;
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const pg = await b.newPage({ viewport: { width: 1200, height: 1500 } });
    await pg.goto(pathToFileURL(path.join(__dirname, "kit.html")).href);
    const loi = await pg.evaluate(([B, K]) => window.ve(B, K), [V.bai, V.kenh]);
    if (loi.length) { console.log(JSON.stringify(loi)); process.exitCode = 2; return; }
    const P = await pg.$$(".page");
    for (let i = 0; i < P.length; i++) await P[i].screenshot({ path: path.join(V.out, `image-${i + 1}.png`) });
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });

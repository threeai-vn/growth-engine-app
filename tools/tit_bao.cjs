// Chụp tít thật của bài báo gốc (20/12/2026): chỉ lấy tít, ngày, không lấy ảnh trong bài.
// node tools/tit_bao.cjs <thư mục ra> <tên>=<url>…  → <tên>.png (tít, nền trắng) + <tên>.txt (url, ngày, toàn bài để đối chiếu số)
const {chromium}=require("./pw.cjs"),fs=require('fs');
const [ra,...L]=process.argv.slice(2);fs.mkdirSync(ra,{recursive:true});
(async()=>{const b=await chromium.launch({channel:'chrome'});
for(const x of L){const i=x.indexOf('='),t=x.slice(0,i),u=x.slice(i+1),p=await b.newPage({viewport:{width:900,height:1200},deviceScaleFactor:2,userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140 Safari/537.36'});
try{await p.goto(u,{waitUntil:'domcontentloaded',timeout:40000});await p.waitForTimeout(2500);
const d=await p.evaluate(()=>{const H=[...document.querySelectorAll('h1')].filter(h=>h.innerText.trim().length>20&&h.getBoundingClientRect().height>0),w=s=>new Set(s.toLowerCase().split(/[^\p{L}\d]+/u)),T=w(document.title),h=H.sort((a,b)=>[...w(b.innerText)].filter(x=>T.has(x)).length-[...w(a.innerText)].filter(x=>T.has(x)).length)[0];if(!h)return null;
const m=n=>{const e=document.querySelector(`meta[property="${n}"],meta[name="${n}"]`);return e?e.content:''};const tit=h.innerText.trim(),cs=getComputedStyle(h);
const r={tit,ff:cs.fontFamily,fw:cs.fontWeight,ngay:m('article:published_time')||m('pubdate')||((document.querySelector('time')||{}).innerText||''),ten:m('og:site_name'),bai:document.body.innerText};
h.setAttribute('data-tit','1');h.style.cssText+=';background:#fff!important;color:#14112B!important;padding:14px 6px!important;margin:0!important;max-width:820px;font-size:44px!important;line-height:1.28!important';
document.querySelectorAll('body *').forEach(e=>{const c=getComputedStyle(e);if(/fixed|sticky/.test(c.position)&&!e.contains(h))e.style.setProperty('display','none','important')});return r});
if(!d){console.log('✗',t,'không thấy tít',await p.title());continue}
await p.waitForTimeout(400);await p.locator('[data-tit]').screenshot({path:`${ra}/${t}.png`});
fs.writeFileSync(`${ra}/${t}.txt`,`${u}\n${d.ten} · ${d.ngay}\n${d.tit}\n\n${d.bai}`);console.log('✓',t,d.ten,d.ngay,'|',d.tit)}
catch(e){console.log('✗',t,e.message.slice(0,120))}await p.close()}process.exit(0)})()

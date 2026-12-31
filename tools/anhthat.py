#!/usr/bin/env python3
"""Ảnh thật cho Reel 1 phút (16/12/2026): tít báo, đoạn báo, chân dung, logo. Ảnh phải là của CHÍNH tin đang nói, không B-roll, không ảnh minh hoạ chung.

  python3 tools/anhthat.py bao <phiên> <mã> <url> --tit "cụm chữ cần tô trong tít"          # chụp tít báo thật → ảnh <mã>
  python3 tools/anhthat.py bao <phiên> <mã> <url> --doan "cụm chữ cần tô trong bài"         # chụp đoạn có câu đó → ảnh <mã>
  python3 tools/anhthat.py anh <phiên> <mã> <url ảnh | file> --nguon "trang lấy ảnh"        # chân dung, ảnh sự kiện, ảnh sản phẩm
  python3 tools/anhthat.py ds <phiên>                                                       # ảnh đã có + nguồn
Đoạn bị trang che (thu phí) thì công cụ từ chối: tìm báo khác đăng công khai. Cụm chữ tô phải chép nguyên văn từ trang. Ảnh nằm ở remotion/public/chatcut/_anh/<phiên>/, sổ nguồn nguon.json cùng thư mục.
Logo: gọi bằng mã logo trong cảnh, danh sách ở resources/ai-logos/logos.json.
"""
import argparse, json, re, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / "remotion/public/chatcut/_anh"
JS = f"const {{chromium}}=require({json.dumps(str(ROOT / 'tools/pw.cjs'))});" + r""";
const [,,url,need,kind,out]=process.argv;
(async()=>{const b=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{const p=await b.newPage({viewport:{width:kind=='tit'?440:500,height:1100},deviceScaleFactor:3});
const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:60000});await p.waitForTimeout(5000);
if(r.status()>=400)throw Error('Trang trả mã '+r.status()+', không chụp');
const m=await p.evaluate(([need,kind])=>{
  const norm=s=>s.replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/\s/g,' ').toLowerCase(), q=norm(need);
  const els=[...document.querySelectorAll(kind=='tit'?'h1':'p,li,blockquote')].filter(e=>norm(e.textContent).includes(q)&&e.getBoundingClientRect().height>8);
  const el=els[els.length-1]; if(!el) return null;
  if(kind!='tit'&&el.closest('[class*=paywall i],[id*=paywall i]'))return 'che';
  for(let e=el;e;e=e.parentElement){const c=getComputedStyle(e);if(/blur/.test(c.filter)||+c.opacity<.5)return 'che'}
  const w=document.createTreeWalker(el,4),ns=[];let t='';while(w.nextNode()){ns.push([w.currentNode,t.length]);t+=w.currentNode.data}
  const i=norm(t).indexOf(q),at=k=>{const n=[...ns].reverse().find(x=>x[1]<=k);return [n[0],k-n[1]]};
  // che mọi thứ dính màn hình (quảng cáo, thanh nổi) không chứa phần cần chụp
  for(const e of document.querySelectorAll('body *')){const s=getComputedStyle(e).position;if((s=='fixed'||s=='sticky')&&!e.contains(el))e.style.setProperty('display','none','important')}
  el.scrollIntoView({block:'center'});
  const R=document.createRange();R.setStart(...at(i));R.setEnd(...at(i+q.length-1));R.setEnd(R.endContainer,R.endOffset+1);
  const L=[];for(const c of R.getClientRects()){if(c.width<3)continue;const o=L.find(x=>Math.abs(x.y-c.y)<6);if(o){const x2=Math.max(o.x+o.w,c.right);o.x=Math.min(o.x,c.x);o.w=x2-o.x}else L.push({x:c.x,y:c.y,w:c.width,h:c.height})}
  const mid=L[0],top=document.elementFromPoint(mid.x+mid.w/2,mid.y+mid.h/2);
  for(const e of [el,...el.querySelectorAll('*'),top].filter(Boolean)){const c=getComputedStyle(e);if(/blur/.test(c.filter+c.backdropFilter+(c.webkitBackdropFilter||''))||/rgba\(.*, 0\)/.test(c.color)||(c.textShadow!='none'&&e!=top))return 'che'}
  if(top&&!el.contains(top)&&!top.contains(el))return 'che';
  const B=el.getBoundingClientRect(),lh=parseFloat(getComputedStyle(el).lineHeight)||28;let y0=B.y,y1=B.bottom;
  if(kind!='tit'){y0=Math.max(B.y,B.y+Math.floor((L[0].y-B.y)/lh-1)*lh);y1=Math.min(B.bottom,B.y+Math.ceil((L[L.length-1].y+L[L.length-1].h-B.y)/lh+1)*lh)}
  const pad=kind=='tit'?14:5,px=kind=='tit'?14:7;return {x:Math.max(0,B.x-px),y:y0-pad,w:Math.min(innerWidth,B.width+px*2),h:y1-y0+pad*2,L,title:document.title}
},[need,kind]);
if(m=='che')throw Error('Trang đang che đoạn này với người chưa đăng ký. Không gỡ lớp che, tìm trang khác đăng công khai cùng số liệu');
if(!m)throw Error('Không thấy cụm chữ đó trên trang');
await p.waitForTimeout(1500);   // nhiều trang chỉ phủ lớp che sau khi cuộn tới
if(await p.evaluate(([x,y,w,h])=>{const t=document.elementFromPoint(x+w/2,y+h/2);if(!t||t.tagName=='IFRAME')return true;return [...document.querySelectorAll('body *')].some(e=>{const c=getComputedStyle(e),m=/blur\(([\d.]+)/.exec(c.filter+c.backdropFilter);if(!m||+m[1]<=0)return false;const r=e.getBoundingClientRect();return r.x<x+w&&r.right>x&&r.y<y+h&&r.bottom>y})},[m.x,m.y,m.w,m.h]))throw Error('Trang đang che đoạn này. Không gỡ lớp che, tìm trang khác đăng công khai cùng số liệu');
await p.screenshot({path:out,clip:{x:m.x,y:m.y,width:m.w,height:m.h}});
console.log(JSON.stringify({w:Math.round(m.w*3),h:Math.round(m.h*3),marks:m.L.map(c=>[(c.x-m.x)/m.w,(c.y-m.y)/m.h,c.w/m.w,c.h/m.h].map(v=>+v.toFixed(4))),title:m.title}));
}finally{await b.close()}})().catch(e=>{console.error(e.message);process.exit(1)})
"""


def book(cid: str) -> dict:
    f = A / cid / "nguon.json"
    return json.loads(f.read_text()) if f.exists() else {}


def save(cid: str, k: str, e: dict) -> dict:
    B = book(cid); B[k] = {**e, "ngay": time.strftime("%Y-%m-%d")}
    (A / cid / "nguon.json").write_text(json.dumps(B, ensure_ascii=False, indent=1))
    return B[k]


def main() -> None:
    P = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    P.add_argument("do", choices=["bao", "anh", "ds"]); P.add_argument("cid"); P.add_argument("ma", nargs="?"); P.add_argument("src", nargs="?")
    P.add_argument("--tit"); P.add_argument("--doan"); P.add_argument("--nguon")
    a = P.parse_args()
    if not re.fullmatch(r"[0-9a-f]{6,20}", a.cid):
        sys.exit("Mã phiên không đúng")
    if a.do == "ds":
        for k, e in book(a.cid).items():
            print(k, "·", f"{e['w']}×{e['h']}", "·", e["src"])
        return
    if not re.fullmatch(r"[a-z0-9-]{2,30}", a.ma or "") or not a.src:
        sys.exit("Cần mã ảnh (chữ thường, số, gạch nối) và nguồn")
    d = A / a.cid; d.mkdir(parents=True, exist_ok=True)
    if a.do == "bao":
        if bool(a.tit) == bool(a.doan):
            sys.exit("Chọn 1 trong 2: --tit hoặc --doan")
        with tempfile.TemporaryDirectory() as td:
            (Path(td) / "c.cjs").write_text(JS)
            r = subprocess.run(["node", td + "/c.cjs", a.src, a.tit or a.doan, "tit" if a.tit else "doan", str(d / f"{a.ma}.png")], capture_output=True, text=True)
        if r.returncode:
            sys.exit("Không chụp được: " + r.stderr.strip()[-300:])
        m = json.loads(r.stdout)
        e = save(a.cid, a.ma, {"file": f"chatcut/_anh/{a.cid}/{a.ma}.png", "w": m["w"], "h": m["h"], "marks": m["marks"], "src": a.src, "title": m["title"], "to": a.tit or a.doan})
    else:
        if not a.nguon:
            sys.exit("Ảnh phải ghi --nguon (trang đã lấy)")
        ext = (re.search(r"\.(png|jpe?g|webp)(?:$|\?)", a.src, re.I) or [0, "jpg"])[1].lower()
        f = d / f"{a.ma}.{ext}"
        if a.src.startswith("http"):
            with urllib.request.urlopen(urllib.request.Request(a.src, headers={"User-Agent": "growth-engine/1.0"}), timeout=40) as r:
                f.write_bytes(r.read())
        else:
            f.write_bytes(Path(a.src).read_bytes())
        w, h = map(int, subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", str(f)], capture_output=True, text=True, check=True).stdout.strip().split("x")[:2])
        e = save(a.cid, a.ma, {"file": f"chatcut/_anh/{a.cid}/{f.name}", "w": w, "h": h, "src": a.nguon})
    print("✓", a.ma, json.dumps(e, ensure_ascii=False))


if __name__ == "__main__":
    main()

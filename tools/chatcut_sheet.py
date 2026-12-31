"""Chụp 1 khung cuối mỗi cảnh của bản dựng Reel 1 phút → 1 ảnh để soát: python3 tools/chatcut_sheet.py <phiên> <thư mục tạm> (ra sheet.png). Không phải render."""
import sys,json,subprocess,os,shutil
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent)); import chatcut
K,out=sys.argv[1],os.path.abspath(sys.argv[2]); os.makedirs(out,exist_ok=True); R=chatcut.ROOT; d=chatcut._read()[K]
segs=[];at=0
for c in d['clips']:
    for a,b in c['segs']: segs.append((c['id'],a,b,at)); at+=round((b-a)*30)/30
def T(c,s):
    L=[x for x in segs if x[0]==c]; h=next((x for x in L if s<x[2]),L[-1]); return h[3]+max(0,min(h[2]-h[1],s-h[1]))
S=sorted(T(c['clip'],c['s']) for c in d['scenes']); E=S[1:]+[at+1]
print('mặt tới',round(S[0],1),'· các cảnh',[round(b-a,1) for a,b in zip(S,E)],'· tổng',round(at+1,1))
fr=[30]+[int((b-.35)*30) for b in E[:-1]]+[int((at-1)*30)]
pub=out+'/pub'; shutil.rmtree(pub,ignore_errors=True)
for x in ['chatcut/'+c['take'] for c in d['clips']]+['chatcut/_anh/'+K]*os.path.exists(f'{R}/remotion/public/chatcut/_anh/{K}'):
    os.makedirs(os.path.dirname(f'{pub}/{x}'),exist_ok=True); subprocess.run(['cp','-cR',f'{R}/remotion/public/{x}',f'{pub}/{x}'],check=True)
subprocess.run(['lockf','-t','600',str(R/'data/.queue/remotion-render.lock'),'npx','remotion','bundle','src/index.ts','--out-dir',out+'/b','--public-dir',pub,'--log=error'],cwd=R/'remotion',check=True)
doc=sys.argv[3] if len(sys.argv)>3 else '-Doc'; fs=[]
for i,f in enumerate(fr):
    p=f'{out}/s{i:02}.png'; subprocess.run(['npx','remotion','still',out+'/b',f'ChatCut-{K}{doc}',p,f'--frame={f}','--scale=0.36' if doc else '--scale=0.3','--log=error','--timeout=120000'],cwd=R/'remotion',check=True); fs.append(p)
a=[]
for p in fs: a+=['-i',p]
n=len(fs); subprocess.run(['ffmpeg','-v','error','-y',*a,'-filter_complex',''.join(f'[{i}]' for i in range(n))+f'concat=n={n}:v=1,tile={(n+1)//2 if doc else 4}x{2 if doc else 3}','-frames:v','1',out+'/sheet.png'],check=True)
shutil.rmtree(pub); shutil.rmtree(out+'/b')
for p in fs: os.remove(p)
print(out+'/sheet.png')

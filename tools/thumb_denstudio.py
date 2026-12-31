"""phông + đèn studio dựng bằng code quanh ảnh thật (không vẽ lại mặt).  studio_that.py <cut.png> <ra.png> <scale> <dx> <dy> [xam|toi]"""
import sys,json,subprocess,numpy as np
from pathlib import Path
from PIL import Image,ImageFilter
R=Path(__file__).resolve().parent.parent;cut,out,sc,dx,dy=sys.argv[1],sys.argv[2],*map(float,sys.argv[3:6]);st=(sys.argv[6:]+['toi'])[0]
W,H=1280,720;k=2                                   # dựng gấp đôi rồi thu nhỏ cho mịn
c=Image.open(cut).convert('RGBA');c=c.resize((int(W*k*sc),int(H*k*sc)),Image.LANCZOS)
L=Image.new('RGBA',(W*k,H*k));L.paste(c,(int(dx*k),int(dy*k)))
C=np.asarray(L).astype(np.float32);rgb=C[...,:3];a=Image.fromarray(C[...,3].astype('u1'))
bl=lambda x,r:np.asarray(Image.fromarray(np.clip(x,0,255).astype('u1')).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)
# mép: co vào 3px rồi mềm, màu mép lấy từ bên trong (hết viền sáng của cửa sổ)
a1=np.clip((bl(np.asarray(a.filter(ImageFilter.MinFilter(5))),2.2)/255-.1)/.85,0,1)
core=(np.asarray(a.filter(ImageFilter.MinFilter(9)))>250).astype(np.float32)
num=np.stack([bl(rgb[...,i]*core,7) for i in range(3)],-1);den=bl(core*255,7)/255
inn=np.where(den[...,None]>.02,num/np.maximum(den,.02)[...,None],rgb);rgb=rgb*core[...,None]+inn*(1-core[...,None])
# mặt
t=Image.new('RGB',(W*k,H*k),'#555');t.paste(L,(0,0),L);t=t.resize((W,H));tp=out.replace('.png','_tam.png');t.save(tp)
f=json.loads(subprocess.run([str(R/'tools/thumb_vision'),'faceimg',tp],capture_output=True,text=True).stdout.splitlines()[0])['faces'][0];b=f[0] if isinstance(f[0],list) else f;Path(tp).unlink()
x0,y0,x1,y1=b[0]*W*k,b[1]*H*k,(b[0]+b[2])*W*k,(b[1]+b[3])*H*k;cx,cy,fw,fh=(x0+x1)/2,(y0+y1)/2,x1-x0,y1-y0
yy,xx=np.mgrid[0:H*k,0:W*k].astype(np.float32)
# vệt xanh trên kính: chỗ xanh hơn đỏ trong nửa trên mặt → về màu trung tính, hạ sáng
eye=np.exp(-(((xx-cx)/(fw*.48))**4+((yy-(y0+fh*.36))/(fh*.2))**4))
gr=np.clip((rgb[...,1]-np.maximum(rgb[...,0],rgb[...,2]*.96))/14,0,1);gr=bl(gr*255,3)/255*eye
lum=rgb@np.array([.299,.587,.114],np.float32);neu=np.minimum(lum,rgb[...,0])[...,None]*np.array([1.0,.93,.88],np.float32)*.92
rgb=rgb*(1-gr[...,None])+neu*gr[...,None]
# chỉnh màu: cân trắng ấm nhẹ, tương phản
rgb=rgb*np.array([1.02,1.0,.965],np.float32);lz=(rgb@np.array([.299,.587,.114],np.float32))[...,None];dk=np.clip((105-lz)/60,0,1);rgb=rgb*(1-dk*.8)+lz*dk*.8;v=rgb/255
# đèn softbox chếch trái trên + fill phải
d=((xx-cx)*-.80+(yy-cy)*-.60)/fw
key=1+.17*np.tanh(d*1.1);key*=1-.16*np.clip((yy-y1)/(H*k-y1+1),0,1)
v=np.clip(v*.93*key[...,None],0,1.4);v=v/(1+np.maximum(v-.82,0)*.75)
s=v*v*(3-2*np.clip(v,0,1));v=v*.72+s*.28
l=(v@np.array([.299,.587,.114],np.float32))[...,None];v=l+(v-l)*1.10
# nét nhẹ
u=np.stack([bl(v[...,i]*255,3.2)/255 for i in range(3)],-1);v=v+(v-u)*.18
# phông
gx,gy=cx,cy+fh*.2;r=np.sqrt(((xx-gx)/(W*k*.50))**2+((yy-gy)/(H*k*.72))**2);g=np.exp(-(r**2)*1.15)
lo,hi=((.36,.80) if st=='xam' else (.045,.34));bg=(lo+(hi-lo)*g)[...,None]*np.array([1,1.0,1.015],np.float32)
bg=bg+np.random.default_rng(3).normal(0,.006,bg.shape[:2])[...,None]
# viền sáng tóc/vai: dải mép phía trong, mạnh hai bên, không đụng mặt
ins=np.clip(bl(a1*255,9)/255,0,1);rim=np.clip(a1-ins,0,1)*2;side=np.clip(np.abs(xx-cx)/(fw*.62)-.55,0,1);hair=np.clip((y0+fh*.10-yy)/(fh*.35),0,1);rim=rim*np.maximum(side*(yy>y1-fh*.05),hair)*(.12 if st=='toi' else .04)
v=v+rim[...,None]*np.array([1,1,1.0],np.float32)
O=bg*(1-a1[...,None])+v*a1[...,None]
Image.fromarray((np.clip(O,0,1)*255).astype('u1')).resize((W,H),Image.LANCZOS).save(out);print(Path(out).name,'mặt',int(fw/k),'px')

"""Xưởng ảnh bìa · tách người khỏi phông studio trắng bằng phép TRỪ PHÔNG (25/11/2026): tóc, vai hết viền xám, tròng kính / kẽ tay trong suốt. tach(khung.jpg, ra.png)"""
import sys,subprocess,json,numpy as np
from pathlib import Path
from PIL import Image,ImageFilter
F_=ImageFilter
def bl(a,r): return np.asarray(Image.fromarray(np.clip(a*255,0,255).astype('u1')).filter(F_.GaussianBlur(r))).astype(np.float32)/255
def mx(a,n): return np.asarray(Image.fromarray((a*255).astype('u1')).filter(F_.MaxFilter(n))).astype(np.float32)/255
def mn(a,n): return np.asarray(Image.fromarray((a*255).astype('u1')).filter(F_.MinFilter(n))).astype(np.float32)/255
def tach(khung,out):
    O=np.asarray(Image.open(khung).convert('RGB')).astype(np.float32);H,W=O.shape[:2]
    tmp=str(out)+'.v.png';subprocess.run([str(Path(__file__).resolve().parent/'thumb_vision'),'cutout',str(khung),tmp],capture_output=True);v=np.asarray(Image.open(tmp).getchannel('A')).astype(np.float32)/255;Path(tmp).unlink()
    if v.shape!=(H,W): v=np.asarray(Image.fromarray((v*255).astype('u1')).resize((W,H))).astype(np.float32)/255
    vb=(v>.5).astype(np.float32);ngoai=mx(vb,41)<.5;core=mn(vb,33)>.5;near=mx(vb,13)>.5
    # phông: đa thức bậc 4 khớp trên vùng chắc chắn là phông
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32);X=xx/W*2-1;Y=yy/H*2-1;T=np.stack([X**i*Y**j for i in range(5) for j in range(5-i)],-1)
    idx=np.where(ngoai.ravel())[0];idx=idx[::max(1,len(idx)//40000)];bg=np.zeros_like(O)
    for c in range(3): k,*_=np.linalg.lstsq(T.reshape(-1,T.shape[-1])[idx],O[...,c].ravel()[idx],rcond=None);bg[...,c]=T@k
    # sai số phông cục bộ (bóng mờ quanh người)
    w=bl(ngoai.astype(np.float32),18);res=np.stack([bl(np.where(ngoai,(O[...,c]-bg[...,c])/255+.5,0),18) for c in range(3)],-1)
    bg=bg+np.where((w>.02)[...,None],(res/np.maximum(w,.02)[...,None]-.5)*255,0)
    L=np.array([.299,.587,.114],np.float32);lo,lb=O@L,bg@L
    toi=np.clip((1-lo/np.maximum(lb,1)-.10)/.60,0,1)                         # tóc, áo, gọng
    cr=lambda z:np.stack([z[...,0]-z[...,1],z[...,1]-z[...,2]],-1);da=np.clip((np.sqrt(((cr(O)-cr(bg))**2).sum(-1))-7)/22,0,1)   # da (ấm) so với phông xám
    a=np.maximum(toi,da)*near;a=np.maximum(a,core.astype(np.float32))
    # chỗ Vision chắc là người và có khác phông dù nhẹ (vùng da sáng, móng tay) → lấp, trừ chỗ gần như trùng phông (tròng kính, kẽ tay)
    khac=np.clip((np.abs(O-bg).max(-1)-9)/14,0,1);a=np.maximum(a,mn(vb,7)*khac)
    a=np.clip((a-.14)/.72,0,1)                                                # bỏ bụi mờ ngoài mép
    k=(a>.3);g=bl(mx(mn(k.astype(np.float32),5),9),1.5)>.3;a=np.where(g,a,0);a=bl(a,.6)                                                # hạt lẻ không dính vào người → bỏ
    fg=np.clip((O-(1-a[...,None])*bg)/np.maximum(a,.1)[...,None],0,255);lf=(fg@L)[...,None]
    fg=lf+(fg-lf)*np.clip(a*1.3-.3,0,1)[...,None];fg=np.where((a>.98)[...,None],O,np.minimum(fg,O+6))
    Image.fromarray(np.dstack([fg,a*255]).round().astype('u1'),'RGBA').save(out);return a

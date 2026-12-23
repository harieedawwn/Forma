# python3 tools/silk.py : dệt nền lụa (src/assets/silk-*.webp) từ mặt vải tính bằng công thức. Cần numpy, opencv.
import numpy as np, cv2, os
W,H=1920,1200; O=os.path.join(os.path.dirname(__file__),'../src/assets'); os.makedirs(O,exist_ok=True)
y,x=np.mgrid[0:H,0:W].astype(np.float32); x=x/H; y=y/H
def noise(seed,n):
    g=np.random.default_rng(seed).normal(0,1,(n+3,int(n*W/H)+3)).astype(np.float32)
    return cv2.resize(g,(W,H),interpolation=cv2.INTER_CUBIC)
def cloth(seed,ang,freq):
    c,s=np.cos(ang),np.sin(ang); u=x*c+y*s; v=-x*s+y*c; r=np.random.default_rng(seed); h=np.zeros_like(u)
    # mọi nếp chảy theo một dòng uốn chung, mỗi nếp lệch pha rất chậm nên có chỗ chụm, chỗ xoè
    flow=.17*np.sin(v*1.9+seed)+.07*np.sin(v*3.7+u*1.1+seed*2)+.03*noise(seed,2)
    for k,a in ((1,1.),(1.62,.62),(2.7,.34),(4.4,.17),(7.1,.06)):
        ph=r.uniform(0,6.28)+1.1*np.sin(v*r.uniform(.9,1.8)+r.uniform(0,6.28)); w=np.sin((u+flow)*freq*k*2*np.pi+ph)
        h+=a/k*(1-np.abs(w)**1.5*np.sign(w)*-1)*(.55+.45*np.sin(v*r.uniform(1,2.4)+u*.8+r.uniform(0,6.28)))
    return cv2.GaussianBlur(h.astype(np.float32),(0,0),7)
def shade(h,rel,lx,ly):
    gx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3); gy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3); k=rel/np.std(np.hypot(gx,gy)); gx*=k; gy*=k
    n=1/np.sqrt(gx*gx+gy*gy+1); L=np.array([lx,ly,.8]);L/=np.linalg.norm(L)
    d=np.clip((-gx*L[0]-gy*L[1]+L[2])*n,0,1); Hf=L+np.array([0,0,1]);Hf/=np.linalg.norm(Hf)
    s=np.clip((-gx*Hf[0]-gy*Hf[1]+Hf[2])*n,0,1); return d,s
def ramp(t,stops):
    t=np.clip(t,0,1); ps=[p for p,_ in stops]; return np.dstack([np.interp(t,ps,[int(c[i:i+2],16) for _,c in stops]) for i in(5,3,1)])
def save(n,im,q):
    im=im[16:-16,16:-16]
    im=im+np.random.default_rng(1).normal(0,1.5,im.shape[:2])[...,None]; cv2.imwrite(f'{O}/{n}.webp',im.clip(0,255).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,q]); print(n,os.path.getsize(f'{O}/{n}.webp')//1024,'KB')
h=cloth(4,.72,1.0); d,s=shade(h,.55,-.6,-.45)
save('silk-light',ramp(.08+.66*d+.30*s**14,[(0,'#bfd6ca'),(.4,'#d2e3d9'),(.7,'#e3eee8'),(.92,'#f3f9f5'),(1.05,'#ffffff')]),93)
h=cloth(9,.72,1.0); d,s=shade(h,.62,-.6,-.45)
save('silk-dark',ramp(.02+.50*d**1.4+.40*s**12,[(0,'#081510'),(.3,'#0e261e'),(.6,'#153c31'),(.85,'#225a49'),(1,'#33745f')]),93)

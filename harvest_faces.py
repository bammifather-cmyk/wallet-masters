import urllib.request, json, time, os, sys, concurrent.futures, glob, threading
import cv2, numpy as np
UA={'User-Agent':'Mozilla/5.0','Referer':'https://this-person-does-not-exist.com/en'}
D='/tmp/wm-live/sim_faces'
face = cv2.dnn.readNetFromTensorflow('/tmp/models/opencv_face_detector_uint8.pb','/tmp/models/opencv_face_detector.pbtxt')
AGES=['19-25','26-35','35-50']
QUOTA={('m','dark'):118,('f','dark'):118,('m','medium'):560,('f','medium'):560,('m','light'):640,('f','light'):640}
have={k:len(glob.glob(f'{D}/{k[0]}_{k[1]}_*.jpg')) for k in QUOTA}
def tone(im):
    h,w=im.shape[:2]
    face.setInput(cv2.dnn.blobFromImage(cv2.resize(im,(300,300)),1.0,(300,300),(104,117,123),swapRB=False))
    det=face.forward(); best=None; bs=0
    for i in range(det.shape[2]):
        c=float(det[0,0,i,2])
        if c>bs: bs=c; best=det[0,0,i,3:7]
    if best is None or bs<0.35: return None
    x1,y1,x2,y2=[int(v) for v in (best[0]*w,best[1]*h,best[2]*w,best[3]*h)]
    fw,fh=x2-x1,y2-y1
    p=im[max(0,y1+int(.58*fh)):max(1,y2-int(.05*fh)), max(0,x1+int(.20*fw)):max(1,x2-int(.20*fw))].astype(int)
    if p.size<60: return None
    R,G,B=p[:,:,2],p[:,:,1],p[:,:,0]; mx=p.max(axis=2); mn=p.min(axis=2)
    skin=(R>40)&((mx-mn)>6)&(R>=G-5)&(R>=B)
    if skin.sum()<30: return None
    return float(np.median((0.299*R+0.587*G+0.114*B)[skin]))
lock=threading.Lock(); st={'kept':0,'err':0}
def one(seed):
    g='m' if seed%2==0 else 'f'
    try:
        u=f'https://this-person-does-not-exist.com/new?time={int(time.time()*1000)}{seed}&gender={"male" if g=="m" else "female"}&age={AGES[seed%3]}'
        j=json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=15))
        src=j.get('src')
        if not src: return 0
        data=urllib.request.urlopen(urllib.request.Request('https://this-person-does-not-exist.com'+src,headers=UA),timeout=15).read()
        im=cv2.imdecode(np.frombuffer(data,np.uint8),cv2.IMREAD_COLOR)
        if im is None: return 0
        t=tone(im)
        if t is None: return 0
        b='dark' if t<100 else 'medium' if t<145 else 'light'
        key=(g,b)
        with lock:
            if have.get(key,0)>=QUOTA[key]: return 0
            have[key]+=1; n=have[key]; st['kept']+=1
        h,w=im.shape[:2]; s=min(h,w); y0=(h-s)//2; x0=(w-s)//2
        small=cv2.resize(im[y0:y0+s,x0:x0+s],(96,96),interpolation=cv2.INTER_AREA)
        cv2.imwrite(f'{D}/{g}_{b}_{n:04d}.jpg', small, [cv2.IMWRITE_JPEG_QUALITY,72])
        return 1
    except Exception:
        with lock: st['err']+=1
        return 0
budget=float(sys.argv[1]) if len(sys.argv)>1 else 250
t0=time.time(); seed=int(time.time())%100000
while time.time()-t0<budget and not all(have[k]>=QUOTA[k] for k in QUOTA):
    batch=list(range(seed,seed+40)); seed+=40
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex: list(ex.map(one,batch))
print('kept %d in %.0fs | now %s | total %d'%(st['kept'],time.time()-t0,{f'{k[0]}_{k[1]}':have[k] for k in sorted(QUOTA)},sum(have.values())))

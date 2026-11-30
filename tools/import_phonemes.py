import subprocess, numpy as np, soundfile as sf, os, tempfile
# python3 tools/import_phonemes.py <path to learn-letters/audio>  -> audio/phonemes/*.mp3
import sys
SRC=sys.argv[1]; OUT=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'audio','phonemes'); SR=24000
def load(name):
    t=tempfile.mktemp(suffix='.wav')
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',f'{SRC}/{name}.mp3','-ac','1','-ar',str(SR),t],check=True)
    a,_=sf.read(t); return a
def trim(a, thr_db=-45):
    w=int(0.005*SR); n=len(a)//w
    e=20*np.log10(np.sqrt((a[:n*w].reshape(n,w)**2).mean(1))+1e-9)
    idx=np.where(e>thr_db+20*np.log10(np.abs(a).max()+1e-9))[0] if False else np.where(e>e.max()-40)[0]
    s=max(0,idx[0]-1)*w; t=min(len(a),(idx[-1]+2)*w)
    x=a[s:t].copy(); f=int(0.004*SR); g=int(0.015*SR)
    x[:f]*=np.linspace(0,1,f); x[-g:]*=np.linspace(1,0,g); return x
def norm(x, target=-20.0):
    r=20*np.log10(np.sqrt(np.mean(x**2))+1e-9); x=x*10**((target-r)/20)
    pk=np.abs(x).max(); return x*(0.89/pk) if pk>0.89 else x
MAP={'a':'a','ai':'ai','air':'air','ar':'ar','b':'b','k':'c','ch':'ch-chair','d':'d','e':'e','eer':'ear','ee':'ee','f':'f','g':'g',
 'h':'h','i':'i','igh':'igh','j':'j','l':'l','m':'m','n':'n','ng':'ng','o':'o','oa':'oa','oi':'oi','oo_s':'oo-book','oo_l':'oo-moon',
 'or':'or','ow':'ow-how','p':'p','r':'r','s':'s','sh':'sh','t':'t','dh':'th-that','th':'th-thing','u':'u','ur':'ur','oor':'ure',
 'v':'v','w':'w','y':'y','z':'z','zh':'zh'}
COMP={'ks':['k','s'],'gz':['g','z'],'kw':['k','w'],'ngk':['ng','k'],'ul':['u','l'],'chu':['ch','u'],'yoo':['y','oo_l'],'yoor':['y','oor']}
clips={k:trim(load(v)) for k,v in MAP.items()}
for k,parts in COMP.items(): clips[k]=np.concatenate([clips[p] for p in parts])
pad=np.zeros(int(0.02*SR))
for k,x in clips.items():
    t=tempfile.mktemp(suffix='.wav'); sf.write(t,norm(np.concatenate([pad,x,pad])),SR)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',t,'-ac','1','-b:a','48k',f'{OUT}/{k}.mp3'],check=True)
    print(f'{k}:{len(x)/SR*1000:.0f}ms', end='  ')
print('\n', len(clips))

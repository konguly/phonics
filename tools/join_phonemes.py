# usage: python3 tools/join_phonemes.py <learn-letters/audio> audio/phonemes   (run after import_phonemes.py)
# Composite phonemes from the learn-letters recordings, joined as ONE sound:
# keep only the core of the first sound (k burst, ch hiss, y glide) and cross-fade into the second.
import numpy as np, soundfile as sf, subprocess, tempfile, os, sys
import atexit, itertools, shutil
_TMPDIR = tempfile.mkdtemp(); atexit.register(shutil.rmtree, _TMPDIR, True)   # temp files go here and are removed at exit
_tmpn = itertools.count()
def _tmpwav(): return os.path.join(_TMPDIR, f'{next(_tmpn)}.wav')
SRC = sys.argv[1]; OUT = sys.argv[2]; SR = 24000
def load(n):
    t = _tmpwav()
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',f'{SRC}/{n}.mp3','-ac','1','-ar',str(SR),t], check=True)
    return sf.read(t)[0]
def env(a, w=240):
    n = len(a)//w; f = a[:n*w].reshape(n, w)
    r = 20*np.log10(np.sqrt((f**2).mean(1))+1e-9); return r - r.max()
def trim(a, db=-35):
    r = env(a); idx = np.where(r > db)[0]; return a[idx[0]*240:(idx[-1]+1)*240]
def head(a, ms):  # first `ms` of the sound, after its onset
    a = trim(a); return a[:int(ms/1000*SR)]
def tail_from(a, ms):
    a = trim(a); return a[int(ms/1000*SR):]
def xjoin(x, y, ms):
    n = int(ms/1000*SR); n = min(n, len(x)//2, len(y)//2)
    t = np.linspace(0, np.pi/2, n); fo, fi = np.cos(t), np.sin(t)      # equal-power
    return np.concatenate([x[:-n], x[-n:]*fo + y[:n]*fi, y[n:]])
def edge(a, fin=0.004, fout=0.03):
    a = a.copy(); i = int(fin*SR); o = int(fout*SR); a[:i] *= np.linspace(0,1,i); a[-o:] *= np.linspace(1,0,o); return a
def norm(x, target=-20.0):
    r = 20*np.log10(np.sqrt(np.mean(x**2))+1e-9); x = x*10**((target-r)/20)
    pk = np.abs(x).max(); return x*(0.89/pk) if pk > 0.89 else x
k = head(load('c'), 45); ch = head(load('ch-chair'), 150); g = head(load('g'), 80)
y = head(load('y'), 110); u = head(load('u'), 130)
J = {
  'kw':  xjoin(k, trim(load('w')), 12),
  'ks':  xjoin(k, trim(load('s')), 10),
  'gz':  xjoin(g, trim(load('z')), 15),
  'ngk': xjoin(head(load('ng'), 300), k, 12),
  'ul':  xjoin(u, trim(load('l')), 60),
  'chu': xjoin(ch, trim(load('u')), 25),
  'yoo': xjoin(y, trim(load('oo-moon')), 70),
}
pad = np.zeros(int(0.02*SR))
for name, x in J.items():
    t = _tmpwav(); sf.write(t, norm(np.concatenate([pad, edge(x), pad])), SR)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',t,'-ac','1','-b:a','48k',os.path.join(OUT, name+'.mp3')], check=True)
    print(f'{name}: {len(x)/SR*1000:.0f} ms')

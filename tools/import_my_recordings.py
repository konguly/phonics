# python3 tools/import_my_recordings.py <folder of the owner's own recordings>  -> audio/phonemes/*.mp3
# Trims the silence around each recording and evens out the loudness; the sound itself is untouched.
import os, sys, shutil, subprocess, tempfile, numpy as np, soundfile as sf
SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'audio', 'phonemes')
SR = 24000
MAP = {  # file -> clip id used by the site
 'a':'a', 'ai_01':'ai', 'o':'o', 'air_01':'air', 'ar_01':'ar', 'b_01':'b', 'ch_01':'ch', 'chuh':'chu', 'd':'d', 'e':'e', 'ee_01':'ee',
 'eer_01':'eer', 'er_01':'ur', 'f_01':'f', 'g-1':'g', 'gz':'gz', 'h':'h', 'i':'i', 'igh_01':'igh', 'j_01':'j',
 'k':'k', 'ks_01':'ks', 'kw_01':'kw', 'l_01':'l', 'long-oo_01':'oo_l', 'm':'m', 'n':'n', 'ng_01':'ng', 'ngk':'ngk',
 'oa_01':'oa', 'oor':'oor', 'oi_01':'oi', 'or_01':'or', 'ou_01':'ow', 'p':'p', 'r':'r', 's':'s', 'sh_01':'sh',
 'short-oo_01':'oo_s', 't':'t', 'th_voiced':'dh', 'th':'th', 'u':'u', 'uh_01':'uh', 'ul_01_01':'ul',
 'v_01':'v', 'w_01':'w', 'y_01':'y', 'yoo_01':'yoo', 'z_01':'z', 'zh_01':'zh',
}
TMP = tempfile.mkdtemp()          # removed at the end
def load(p):
    t = os.path.join(TMP, 'in.wav'); subprocess.run(['ffmpeg','-loglevel','error','-y','-i',p,'-ac','1','-ar',str(SR),t], check=True)
    return sf.read(t)[0]
def trim(a, rel_db=-35, margin=0.015):
    w = 120; n = len(a)//w
    e = 20*np.log10(np.sqrt((a[:n*w].reshape(n, w)**2).mean(1))+1e-9)
    idx = np.where(e > e.max() + rel_db)[0]
    m = int(margin*SR)
    x = a[max(0, idx[0]*w - m):min(len(a), (idx[-1]+1)*w + m)].copy()
    i, o = int(0.005*SR), int(0.025*SR)
    x[:i] *= np.linspace(0, 1, i); x[-o:] *= np.linspace(1, 0, o)
    return x
def norm(x, target=-20.0):
    r = 20*np.log10(np.sqrt(np.mean(x**2))+1e-9); x = x*10**((target-r)/20)
    pk = np.abs(x).max(); return x*(0.89/pk) if pk > 0.89 else x
pad = np.zeros(int(0.02*SR))
for f, cid in MAP.items():
    p = os.path.join(SRC, f + '.mp3')
    if not os.path.exists(p): print('missing', f); continue
    x = trim(load(p))
    t = os.path.join(TMP, 'out.wav'); sf.write(t, norm(np.concatenate([pad, x, pad])), SR)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',t,'-ac','1','-b:a','64k',os.path.join(OUT, cid + '.mp3')], check=True)
    print(f'{cid:5} {len(x)/SR*1000:4.0f} ms  <- {f}.mp3')
shutil.rmtree(TMP, ignore_errors=True)

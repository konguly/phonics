# /kw/ /ul/ /chu/ said as ONE gesture: cut from natural words (queen, bottle, picture)
# spoken by the word voice, instead of joining two separate recordings.
# python3 tools/gen_coarticulated.py   (VOICE env = the word voice)
import os, sys, subprocess, tempfile, numpy as np, soundfile as sf
import atexit, itertools, shutil
_TMPDIR = tempfile.mkdtemp(); atexit.register(shutil.rmtree, _TMPDIR, True)   # temp files go here and are removed at exit
_tmpn = itertools.count()
def _tmpwav(): return os.path.join(_TMPDIR, f'{next(_tmpn)}.wav')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kokoro_dur import synth
from cutter import classes, runs, fade, SR, H
from gen_phonemes import norm
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'audio', 'phonemes')
SPEED = 0.7

def frames_of(d, i): return d[1 + i] * 2.5          # duration of token i, in 10 ms frames

def kw():   # "a queen so": closure of /k/, release, the /w/ glide, a breath of the vowel
    ph = 'ə kwˈiːn sˈəʊ'; a, d, t = synth(ph, speed=SPEED); pat, _ = classes(a)
    v0 = runs(pat, '#', 5)[0][1]                    # end of the throw-away "ə"
    k = v0
    while k < len(pat) and pat[k] in '.+': k += 1   # end of the /k/ closure = release
    wi = [c for c in ph if c != ' '].index('w')
    end = k + int(frames_of(d, wi)) + 7
    return a[(k - 2) * H:end * H]

def ul():   # "is bottle so": from the /t/ release to the start of "so"
    a, d, t = synth('ˈɪs bˈɒtəl sˈəʊ', speed=SPEED); pat, _ = classes(a)
    r = runs(pat, 'S', 2)
    return a[r[-2][1] * H:r[-1][0] * H]

def chu():  # "is picture so": from the /t/ closure before /ʃ/ to the start of "so"
    a, d, t = synth('ˈɪs pˈɪktʃə sˈəʊ', speed=SPEED); pat, _ = classes(a)
    r = runs(pat, 'S', 3)
    s = r[-2][0]
    while s > 0 and pat[s - 1] in '.+': s -= 1
    return a[max(0, r[-2][0] - 3) * H if r[-2][0] - s > 3 else s * H:r[-1][0] * H]

for name, fn in [('kw', kw), ('ul', ul), ('chu', chu)]:
    x = fade(fn(), 0.004, 0.05)
    pad = np.zeros(int(0.02 * SR))
    t = _tmpwav(); sf.write(t, norm(np.concatenate([pad, x, pad])), SR)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', t, '-ac', '1', '-b:a', '48k', os.path.join(OUT, name + '.mp3')], check=True)
    print(f'{name}: {len(x)/SR*1000:.0f} ms  {classes(x)[0]}')

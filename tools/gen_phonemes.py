# Phoneme clips cut from Kokoro bf_emma, using signal-based cutting (see cutter.py).
# python3 tools/gen_phonemes.py  -> audio/phonemes/*.mp3
import os, sys, subprocess, tempfile, numpy as np, soundfile as sf
import atexit, itertools, shutil
_TMPDIR = tempfile.mkdtemp(); atexit.register(shutil.rmtree, _TMPDIR, True)   # temp files go here and are removed at exit
_tmpn = itertools.count()
def _tmpwav(): return os.path.join(_TMPDIR, f'{next(_tmpn)}.wav')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kokoro_dur import synth
from cutter import classes, runs, speech_end, fade, token_end, nearest_run, SR, H

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'audio', 'phonemes')
SPEED = 0.85

def n_tok(ph): return len([c for c in ph if c not in ' '])

def fric_final(C):            # s f θ ʃ : the last hiss run of "ʌC"
    a, d, _ = synth('ˈʌ' + C, speed=SPEED); pat, rms = classes(a)
    r = runs(pat, 'S', 3)[-1]
    return a[(r[0]) * H:(r[1] + 1) * H]

def cont_final(C, vowel='ˈʌ'):  # m n l ŋ v z ð ʒ : the end of "ʌC"
    ph = vowel + C; a, d, _ = synth(ph, speed=SPEED); pat, rms = classes(a)
    e = speech_end(rms)
    r = [x for x in runs(pat, 'S', 3) if x[1] >= e - 6]
    if r and C in ('v', 'z', 'ð', 'ʒ'):
        s = r[-1][0] - 4                          # voiced part just before the hiss
    else:
        s = e - int(d[-2] * 2.5) + 3              # duration of C (reliable near the end), minus vowel transition
    return a[s * H:e * H]

def intervocalic(C, v1='ˈʌ', v2='ə'):  # v z ð ʒ : the hiss/dip between two vowels (fully voiced there)
    a, d, _ = synth(v1 + C + v2, speed=SPEED); pat, rms = classes(a)
    mid = token_end(d, 1)
    r = nearest_run(runs(pat, 'S', 2), mid + 3)
    return a[(r[0] - 1) * H:(r[1] + 1) * H]

def after_s(C, extra=8):       # w y r : right after the /s/ of "is C-ʌ"
    ph = 'ˈɪs ' + C + 'ˈʌ'; a, d, _ = synth(ph, speed=SPEED); pat, rms = classes(a)
    r = nearest_run(runs(pat, 'S', 3), token_end(d, 2))
    cl = int(sum(d[1 + 4:1 + 4 + len(C)]) * 2.5)
    return a[r[1] * H:(r[1] + cl + extra) * H]

def stop(C, tail=5):           # p b t d k g ch j : release after the closure in "is C-ʌ"
    ph = 'ˈɪs ' + C + 'ˈʌ'; a, d, _ = synth(ph, speed=SPEED); pat, rms = classes(a)
    r = nearest_run(runs(pat, 'S', 3), token_end(d, 2))
    s_end = r[1]; start = s_end
    for g0, g1 in runs(pat[s_end:s_end + 20], '.', 2):
        start = s_end + g1 - 1; break
    seg = pat[start:]
    if C in ('p', 't', 'k', 'tʃ'):            # voiceless: burst/aspiration hiss, then a hint of vowel
        rr = runs(seg, 'S', 1)
        burst_end = start + (rr[0][1] if rr and rr[0][0] < 6 else 3)
        end = burst_end + tail
    else:
        end = start + int(sum(d[1 + 4:1 + 4 + len(C)]) * 2.5) + tail
    return a[start * H:end * H]

def h_clip():
    a, d, _ = synth('ˈɪs hˈʌ', speed=SPEED); pat, rms = classes(a)
    r = nearest_run(runs(pat, 'S', 3), token_end(d, 3))
    hl = max(5, int(d[1 + 4] * 2.5))
    return a[(r[1] - hl) * H:(r[1] + 5) * H]

def vowel(V):                  # vowel after /s/, at the end of "sV"
    a, d, _ = synth('s' + V, speed=SPEED); pat, rms = classes(a)
    r = nearest_run(runs(pat, 'S', 3), token_end(d, 0))
    return a[r[1] * H:speech_end(rms) * H]

def schwa_l():                 # /ul/ as in bottle: the end of "bɒtəl" after the /t/
    a, d, _ = synth('bˈɒtəl', speed=SPEED); pat, rms = classes(a)
    r = [x for x in runs(pat, 'S', 1)]
    return a[(r[-1][1]) * H:speech_end(rms) * H]

CLIPS = {
    's': lambda: fric_final('s'), 'f': lambda: fric_final('f'), 'th': lambda: fric_final('θ'), 'sh': lambda: fric_final('ʃ'),
    'm': lambda: cont_final('m'), 'n': lambda: cont_final('n'), 'l': lambda: cont_final('l'), 'ng': lambda: cont_final('ŋ', 'ˈɪ'),
    'v': lambda: intervocalic('v'), 'z': lambda: intervocalic('z'), 'dh': lambda: intervocalic('ð'), 'zh': lambda: intervocalic('ʒ', 'ˈɛ'),
    'w': lambda: after_s('w'), 'y': lambda: after_s('j'), 'r': lambda: after_s('ɹ'),
    'p': lambda: stop('p'), 'b': lambda: stop('b'), 't': lambda: stop('t'), 'd': lambda: stop('d'),
    'k': lambda: stop('k'), 'g': lambda: stop('ɡ'), 'ch': lambda: stop('tʃ', 3), 'j': lambda: stop('dʒ', 3), 'h': h_clip,
    'a': lambda: vowel('ˈa'), 'e': lambda: vowel('ˈɛ'), 'i': lambda: vowel('ˈɪ'), 'o': lambda: vowel('ˈɒ'), 'u': lambda: vowel('ˈʌ'),
    'ai': lambda: vowel('ˈeɪ'), 'ee': lambda: vowel('ˈiː'), 'igh': lambda: vowel('ˈaɪ'), 'oa': lambda: vowel('ˈəʊ'),
    'oo_s': lambda: vowel('ˈʊ'), 'oo_l': lambda: vowel('ˈuː'), 'ar': lambda: vowel('ˈɑː'), 'or': lambda: vowel('ˈɔː'),
    'ur': lambda: vowel('ˈɜː'), 'ow': lambda: vowel('ˈaʊ'), 'oi': lambda: vowel('ˈɔɪ'), 'eer': lambda: vowel('ˈɪə'),
    'air': lambda: vowel('ˈeə'), 'oor': lambda: vowel('ˈʊə'), 'ul': schwa_l,
}
BARE = {'k': lambda: stop('k', 1), 'g': lambda: stop('ɡ', 1), 'ch': lambda: stop('tʃ', 1)}
COMPOSE = {'ks': ['k*', 's'], 'gz': ['g*', 'z'], 'kw': ['k*', 'w'], 'ngk': ['ng', 'k*'], 'chu': ['ch*', 'u'],
           'yoo': ['y', 'oo_l'], 'yoor': ['y', 'oor']}
STRETCH = {'s', 'f', 'th', 'sh', 'm', 'n', 'l', 'ng', 'v', 'z', 'dh', 'zh'}

def norm(x, target=-20.0):
    rms = 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
    x = x * 10 ** ((target - rms) / 20)
    pk = np.abs(x).max()
    return x * (0.89 / pk) if pk > 0.89 else x

def encode(x, dst, tempo=1.0):
    tmp = _tmpwav(); sf.write(tmp, x, SR)
    af = []
    while tempo < 0.999:
        step = max(0.5, tempo); af.append(f'atempo={step:.3f}'); tempo /= step
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp] + (['-af', ','.join(af)] if af else [])
                   + ['-ac', '1', '-b:a', '48k', dst], check=True)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    got = {}
    for cid, fn in CLIPS.items():
        x = fade(fn()); got[cid] = x
    bare = {k + '*': fade(fn()) for k, fn in BARE.items()}
    for cid, parts in COMPOSE.items():
        got[cid] = np.concatenate([bare.get(p, got.get(p)) for p in parts])
    for cid, x in got.items():
        dur = len(x) / SR
        tempo = max(0.34, min(1.0, dur / 0.3)) if cid in STRETCH else 1.0
        pad = np.zeros(int(0.02 * SR))
        encode(norm(np.concatenate([pad, x, pad])), os.path.join(OUT, cid + '.mp3'), tempo)
        print(f'{cid:5} {dur*1000:4.0f} ms -> {dur/tempo*1000:4.0f} ms  {classes(x)[0]}')

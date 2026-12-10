"""Re-record or repair single word / syllable recordings (Kokoro bf_alice), the methods settled while
checking the 100 % syllable list (Dec 2026). Run from tools/:  KOKORO_MODELS=... VOICE=bf_alice python3 ...

  from fixaudio import *
  x = genB('ɹɪvˈiːl')          # word ending in a voiced sound or a vowel: not phrase-final, no creaky tail
  x = genT2('ɪskˈeɪp', 0.8)     # word / syllable ending in a stop (t k p, also g): cut right after the release
  x = theH('hjˈuːs')           # h start: 'the' prefix, h fades in (otherwise it sounds like t)
  x = wtrim(load(f))           # w start: cut the drawn-out w ('do' sound), 50 ms
  x = hiss_end(load(f))        # final s/sh/f with a voiced tail after it: cut where the hiss ends
  x = tailfade(load(f))        # keep a recording, only fade out its creaky end
  compare([(old, new), ...], 'name')   # beep, old, new ... -> /tmp/gymv/name.mp3 for listening
  enc(x, '../audio/words/w.mp3')

Syllables are written with a stress mark before their vowel (stress('tɹast') -> 'tɹˈast'); a syllable that
ends in a lone schwa is synthesised as 'ˈəə'.
"""
import os, re, sys, subprocess
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cutter
from cutter import synth, classes, token_end, fade, H, runs, nearest_run
from gen_phonemes import norm
from kokoro_dur import V as KV

sr = 24000
VOW = 'ɑɒæeɛəɜɪiʊuʌoɔɐa'
LEAD, TAIL = 480, 1200          # 20 ms before, 50 ms after every recording

def pad(x):
    return np.concatenate([np.zeros(LEAD, np.float32), np.asarray(x, np.float32), np.zeros(TAIL, np.float32)])

def load(path):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-'],
                       capture_output=True).stdout
    return np.frombuffer(r, np.float32).copy()

def enc(x, dst):
    """write the site's mp3 (40 kbit/s)"""
    sf.write('/tmp/_enc.wav', np.asarray(x, np.float32), sr)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/_enc.wav', '-b:a', '40k', dst], check=True)

def stress(k):
    i = next((j for j, c in enumerate(k) if c in VOW), 0)
    if k[i:] == 'ə': return k[:i] + 'ˈəə'
    return k[:i] + 'ˈ' + k[i:]

# ---------- synthesis with a clean start ----------
def start_of(ph, follow, sp, vpre='ˈɪz '):
    """synthesise prefix + word + follow; return (audio, durations, text, pattern, start frame)"""
    fu = cutter.first_unit(ph); first = ph.lstrip('ˈˌ')[:1]
    if first in VOW:                                   # vowel start: 'is', then skip the whole z hiss
        txt = vpre + ph; a, d, t = synth(txt + follow, speed=sp); pat, rms = classes(a)
        r = nearest_run(runs(pat, 'S', 2), token_end(d, 2)); s = r[1] if r else token_end(d, 2)
        while s < len(pat) and pat[s] in 'S+': s += 1
    elif fu in cutter.HISS_START:                      # s f sh th z v ch j: 'uh' before, as cutter does
        txt = 'ə ' + ph; a, d, t = synth(txt + follow, speed=sp); pat, rms = classes(a)
        s = cutter.after_prefix_vowel(pat, rms, fu)
    else:
        txt = 'ˈɪs ' + ph; a, d, t = synth(txt + follow, speed=sp); pat, rms = classes(a)
        r = nearest_run(runs(pat, 'S', 3), token_end(d, 2)); s = r[1] if r else 0
        if fu == 'h': s = max(r[0] if r else 0, s - max(4, int(d[1 + 4] * 2.5)))
        elif fu in cutter.STOPS:
            for g0, g1 in runs(pat[s:s + 18], '.', 2): s = s + max(g0, g1 - 4); break
    return a, d, txt, pat, s

def genB(ph, sp=0.9, vpre='ˈɪz '):
    """not phrase-final: synthesised as 'word. pa', cut where the p's silent closure begins (no creak, d not
    heard as t). A weak first /u/ (ɐ ə) is only breath when synthesised, so a fuller ʌ is used."""
    if ph[0] in 'ɐə': ph = 'ʌ' + ph[1:]
    a, d, txt, pat, s = start_of(ph, '. pˈɑː', sp, vpre)
    kl = len([c for c in txt if c in KV]) - 1; te = token_end(d, kl)
    g = [r for r in runs(pat, '.', 2) if r[0] >= te - 6]
    e = g[0][0] + 1 if g and g[0][0] <= te + 8 else min(len(pat), te + 3)
    return pad(norm(fade(a[s * H:e * H], 0.008, 0.06)))

def genT2(ph, sp=0.9, vpre='ˈɪz '):
    """final stop (t k p): followed by 'pa'; Kokoro voices a little 'uh' after the release, so cut where
    voicing comes back after the word's (longest) last vowel"""
    if ph[0] in 'ɐə': ph = 'ʌ' + ph[1:]
    a, d, txt, pat, s = start_of(ph, '. pˈɑː', sp, vpre)
    kl = len([c for c in txt if c in KV]) - 1; te = token_end(d, kl)
    vr = [r for r in runs(pat, '#', 4) if r[0] >= s and r[0] < te]
    v_end = max(vr, key=lambda r: r[1] - r[0])[1] if vr else s
    m = re.search(r'#{3,}', pat[v_end + 2:]); e = (v_end + 2 + m.start()) if m else te + 2
    if e > te + 10: e = te + 2
    return pad(norm(fade(a[s * H:e * H], 0.008, 0.012)))

def theH(ph, sp=0.9, fade_in=0.035):
    """h start: 'the' prefix (an 'is' prefix leaves a t-like click), the h fades in, word not phrase-final"""
    a, d, t = synth('ðə ' + ph + '. pˈɑː', speed=sp); pat, rms = classes(a)
    te = token_end(d, 1); lo = max(1, te - 6); s = lo + int(np.argmin(rms[lo:te + 8]))
    kl = len([c for c in 'ðə ' + ph if c in KV]) - 1; te2 = token_end(d, kl)
    g = [r for r in runs(pat, '.', 2) if r[0] >= te2 - 6]
    e = g[0][0] + 1 if g and g[0][0] <= te2 + 8 else te2 + 3
    x = a[s * H:e * H].copy(); on = int(np.argmax(np.abs(x) > 0.01)); x = x[on:]
    n = int(fade_in * sr); x[:n] *= np.linspace(0, 1, n) ** 1.5
    return pad(norm(fade(x, 0.001, 0.04)))

def theTH(ph, sp=0.8):
    """final voiced th (brother, mother): 'the' prefix, cut at the end of the th (Kokoro adds an 'uh')"""
    a, d, t = synth('ðə ' + ph, speed=sp); pat, rms = classes(a)
    te = token_end(d, 1); lo = max(1, te - 6); s = lo + int(np.argmin(rms[lo:te + 8]))
    idx = np.where(rms > -55)[0]; e = min(len(rms), int(idx[-1]) + 7)
    a = a[s * H:e * H]; pa, _ = classes(a); m = list(re.finditer(r'[S+]{2,}', pa)); e = m[-1].end() if m else len(pa)
    return pad(norm(fade(a[:min(len(a), (e + 1) * H)], 0.006, 0.03)))

# ---------- repairs that keep the recording ----------
def wtrim(x, ms=50):
    """w start: the w is drawn out and sounds like 'do' - cut its first 50 ms"""
    on = int(np.argmax(np.abs(x) > 0.01)); y = x[on + int(ms / 1000 * sr):].copy(); y[:120] *= np.linspace(0, 1, 120)
    return np.concatenate([np.zeros(LEAD, np.float32), y])

def trim_start(x, ms):
    """cut a click or a leftover of the prefix before the word"""
    on = int(np.argmax(np.abs(x) > 0.01)); y = x[on + int(ms / 1000 * sr):].copy(); y[:48] *= np.linspace(0, 1, 48)
    return np.concatenate([np.zeros(LEAD, np.float32), y])

def hiss_end(x):
    """final s / sh / f followed by a voiced tail: cut where the hiss ends (not for th or ts endings)"""
    p, _ = classes(x); e = p.rfind('S') + 1; w = x[:e * H].copy(); n = int(0.03 * sr); w[-n:] *= np.linspace(1, 0, n)
    return np.concatenate([w, np.zeros(TAIL, np.float32)])

def tailfade(x):
    """keep the recording, replace its creaky end with a slow fade"""
    p, _ = classes(x); e = p.rfind('#') + 1; w = x[:e * H].copy(); n = min(int(0.09 * sr), len(w) // 3)
    w[-n:] *= np.linspace(1, 0, n) ** 1.6
    return np.concatenate([w, np.zeros(TAIL, np.float32)])

def stop_short(x, keep_ms=25):
    """a final stop's release too long or noisy (/ɒk/): keep only its first 25 ms"""
    p, _ = classes(x); m = list(re.finditer(r'\.+([^.])', p.rstrip('.')))
    if not m: return x
    s = m[-1].start(1) * H; w = x[:s + int(keep_ms / 1000 * sr)].copy(); n = int(0.008 * sr); w[-n:] *= np.linspace(1, 0, n)
    return np.concatenate([w, np.zeros(TAIL, np.float32)])

# ---------- listening files ----------
def compare(groups, name, repeat=1, out='/tmp/gymv'):
    """groups: list of lists of recordings; each group starts with a beep, versions 0.6 s apart.
    Usual use: [[old, new], ...] ('each word old then new'), or [[v1, v2, v3]] with repeat=2."""
    os.makedirs(out, exist_ok=True)
    t = np.arange(int(sr * 0.06)) / sr; beep = (0.12 * np.sin(2 * np.pi * 1200 * t) * np.hanning(len(t))).astype(np.float32)
    z = lambda s: np.zeros(int(sr * s), np.float32); seq = []
    for g in groups:
        for _ in range(repeat):
            seq += [beep, z(0.3)]
            for i, v in enumerate(g): seq += [np.asarray(v, np.float32), z(0.6 if i < len(g) - 1 else 1.0)]
    sf.write('/tmp/_cmp.wav', np.concatenate(seq), sr)
    dst = f'{out}/{name}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/_cmp.wav', '-b:a', '96k', dst], check=True)
    return dst

# Clean cutting of Kokoro audio.
# Kokoro adds a short "uh"/breath at the start of every utterance, and its duration
# outputs drift by up to ~150 ms near the start, so cuts are made from the signal:
#   frames of 10 ms are classed as  '.' silence, '+' weak, '#' voiced/loud, 'S' hiss (fricative/burst)
import numpy as np
from kokoro_dur import synth

SR = 24000; H = 240  # 10 ms
VOICELESS_FRIC = {'s', 'f', 'θ', 'ʃ', 'h'}

def classes(a):
    n = len(a) // H; fr = a[:n * H].reshape(n, H)
    rms = 20 * np.log10(np.sqrt((fr ** 2).mean(1)) + 1e-9)
    hf = np.array([(np.diff(f) ** 2).sum() / ((f ** 2).sum() + 1e-12) for f in fr])
    c = np.where((hf > 1.0) & (rms > -60), 'S', np.where(rms > -35, '#', np.where(rms > -55, '+', '.')))
    return ''.join(c), rms

def runs(pat, ch, minlen=1):
    out = []; i = 0
    while i < len(pat):
        if pat[i] == ch:
            j = i
            while j < len(pat) and pat[j] == ch: j += 1
            if j - i >= minlen: out.append((i, j))
            i = j
        else: i += 1
    return out

def speech_end(rms):
    idx = np.where(rms > -50)[0]
    return int(idx[-1]) + 1 if len(idx) else len(rms)

def fade(seg, fin=0.006, fout=0.02):
    seg = seg.copy(); a = int(fin * SR); b = int(fout * SR)
    if len(seg) > a + b:
        seg[:a] *= np.linspace(0, 1, a); seg[-b:] *= np.linspace(1, 0, b)
    return seg

def first_unit(ph):
    s = ph.replace('ˈ', '').replace('ˌ', '')
    return s[:2] if s[:2] in ('tʃ', 'dʒ') else s[:1]

STOPS = {'p', 'b', 't', 'd', 'k', 'ɡ', 'tʃ', 'dʒ'}

def token_end(d, k):
    """end of token k (0-based, excluding pad) in 10 ms frames, from Kokoro durations"""
    return int(np.cumsum(d)[k + 1] * 2.5)

def nearest_run(r, pred):
    return min(r, key=lambda x: abs(x[1] - pred)) if r else None

def word_audio(ph, speed=0.9):
    """ph = Kokoro phoneme string of one word. Returns float32 audio without the onset artefact."""
    fu = first_unit(ph)
    if fu in VOICELESS_FRIC - {'h'}:
        a, d, toks = synth('ə ' + ph, speed=speed)
        pat, rms = classes(a)
        r = nearest_run(runs(pat, 'S', 3), token_end(d, 2))   # the word's first fricative
        start = r[0] - 1 if r else 0
    else:
        a, d, toks = synth('ˈɪs ' + ph, speed=speed)       # prefix absorbs the onset artefact
        pat, rms = classes(a)
        r = nearest_run(runs(pat, 'S', 3), token_end(d, 2))   # the /s/ of "is" (+ /h/ if any)
        s_end = r[1] if r else 0
        if fu == 'h':
            h_len = max(4, int(d[1 + 4] * 2.5))                # h duration in 10 ms frames
            start = max(r[0] if r else 0, s_end - h_len)
        elif fu in STOPS:
            start = s_end
            for g0, g1 in runs(pat[s_end:s_end + 18], '.', 2):  # stop closure after the /s/
                start = s_end + g1 - 2
                break
        else:
            start = s_end
    end = min(len(rms), speech_end(rms) + 6)
    return fade(a[start * H:end * H], 0.004, 0.03)

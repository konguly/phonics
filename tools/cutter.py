# Clean cutting of Kokoro audio.
# Kokoro adds a short "uh"/breath at the start of every utterance, and its duration
# outputs drift by up to ~150 ms near the start, so cuts are made from the signal:
#   frames of 10 ms are classed as  '.' silence, '+' weak, '#' voiced/loud, 'S' hiss (fricative/burst)
import numpy as np
from kokoro_dur import synth

SR = 24000; H = 240  # 10 ms
VOICELESS_FRIC = {'s', 'f', 'θ', 'ʃ', 'h'}
# first sounds that would merge with the /s/ of an "is" prefix -> use an "ə" prefix and cut at their hiss
HISS_START = {'s', 'f', 'θ', 'ʃ', 'z', 'ʒ', 'v', 'ð', 'tʃ', 'dʒ'}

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

def after_prefix_vowel(pat, rms, fu):
    """first frame of the word after the throw-away 'ə': its hiss (s f th sh), or the dip in level (v z dh zh ch j)"""
    v = runs(pat, '#', 5)
    v0 = v[0][0] if v else 0
    p = v0 + int(np.argmax(rms[v0:v0 + 15]))
    for i in range(p + 1, len(rms)):
        if pat[i] == 'S' or rms[i] < rms[p] - 8:
            if fu in ('s', 'f', 'θ', 'ʃ'):
                j = next((k for k in range(i, min(len(pat), i + 6)) if pat[k] == 'S'), i)
                return max(0, j - 1)
            return max(0, i - 1)
    return v0

FRIC_END = {'s', 'z', 'ʃ', 'ʒ', 'f', 'v', 'θ', 'ð', 'tʃ', 'dʒ'}

def last_unit(ph):
    s = ph.replace('ˈ', '').replace('ˌ', '').replace('ː', '')
    return s[-2:] if s[-2:] in ('tʃ', 'dʒ') else s[-1:]

def suffix_for(ph):
    # a throw-away word after the target, so the voice ends the word cleanly (no trailing "uh")
    return ' pˈɒt' if last_unit(ph) in FRIC_END else ' sˈəʊ'

def suffix_start(pat, ph):
    """frame where the throw-away suffix begins"""
    v = runs(pat, '#', 8)
    last_v = v[-1][0] if v else len(pat)
    if last_unit(ph) in FRIC_END:            # ... word-final hiss, then the closure of /p/
        gaps = [g for g in runs(pat[:last_v], '.', 2)]
        return gaps[-1][0] + 1 if gaps else last_v
    r = [x for x in runs(pat[:last_v], 'S', 4)]  # the /s/ of "so"
    if not r: return last_v
    # a final stop releases into that /s/: keep 30 ms of it (faded out) so the burst survives
    return r[-1][0] + (3 if last_unit(ph) in STOPS else 0)

def word_audio(ph, speed=0.9):
    """ph = Kokoro phoneme string of one word. Returns float32 audio without the onset artefact."""
    fu = first_unit(ph)
    if fu in HISS_START:
        a, d, toks = synth('ə ' + ph + suffix_for(ph), speed=speed)
        pat, rms = classes(a)
        start = after_prefix_vowel(pat, rms, fu)
    else:
        a, d, toks = synth('ˈɪs ' + ph + suffix_for(ph), speed=speed)  # prefix absorbs the onset artefact
        pat, rms = classes(a)
        r = nearest_run(runs(pat, 'S', 3), token_end(d, 2))   # the /s/ of "is" (+ /h/ if any)
        s_end = r[1] if r else 0
        if fu == 'h':
            h_len = max(4, int(d[1 + 4] * 2.5))                # h duration in 10 ms frames
            start = max(r[0] if r else 0, s_end - h_len)
        elif fu in STOPS:
            start = s_end
            for g0, g1 in runs(pat[s_end:s_end + 18], '.', 2):  # stop closure after the /s/: keep part of it
                start = s_end + max(g0, g1 - 4)
                break
        else:
            start = s_end
    end = suffix_start(pat, ph)
    if end <= start + 8:                       # suffix not found where expected: fall back to the energy
        end = min(len(rms), speech_end(rms) + 6)
    # a gentle release, so the word does not sound cut off (a stop keeps its burst, so a shorter fade)
    return fade(a[start * H:end * H], 0.004, 0.035 if last_unit(ph) in STOPS else 0.07)


def the_schwa(pat, d):
    """the voiced run of the "ə" in "the <word>". Usually the first long voiced run; but when the ð of "the" is
    itself voiced (a run of its own right at the onset, then a short break), the ə is the run after it (sundae, fine)"""
    v3 = runs(pat, '#', 3)
    f0 = next((k for k in range(len(pat)) if pat[k] != '.'), 0)
    if len(v3) > 1 and v3[0][0] - f0 <= 3 and v3[0][1] - v3[0][0] <= 10 and v3[1][0] - v3[0][1] <= 4 \
            and v3[1][0] < token_end(d, 1) + 2:
        return v3[1]
    v = runs(pat, '#', 5)
    return v[0] if v else None

KEEP_VOWEL_ONSET = False  # vowel + stop starts (attain): don't jump past the stop closure
AT_PREFIX = False   # "at <syllable>" for vowel starts; kept for single re-records

def at_start(ph, speed):
    """synth "at <ph>"; the frame where <ph>'s vowel starts (just past the t burst), or None"""
    a, d, toks = synth('ˈæt ' + ph, speed=speed)
    pat, rms = classes(a)
    v = runs(pat, '#', 5)
    if not v: return None
    k = v[0][1]
    while k < len(pat) and pat[k] != 'S' and k < v[0][1] + 6: k += 1
    if k >= len(pat) or pat[k] != 'S': return None
    while k < len(pat) and pat[k] == 'S': k += 1
    if k >= len(pat) - 3: return None
    return a, pat, rms, k

def _word_audio_natural(ph, speed=0.9, end_db=-55, end_pad=6, fout=0.04):
    """Like word_audio, but the word is the end of the utterance, so it ends with its own natural release
    and decay (no throw-away suffix). Only the onset artefact is removed (by the prefix); the end keeps
    everything above -55 dB plus 60 ms, and fades only over the last 40 ms."""
    fu = first_unit(ph)
    if fu == 'ɹ':
        # r: said as "the <syllable>", cut at the quietest point where the durations put the word's start
        # (owner's ear test 2026-12-04: ra, ri, res, rest and 12 samples all better this way)
        a, d, toks = synth('ðə ' + ph, speed=speed)
        pat, rms = classes(a)
        te = token_end(d, 1); lo = max(1, te - 6)
        start = lo + int(np.argmin(rms[lo:te + 8]))
        idx = np.where(rms > end_db)[0]
        end = min(len(rms), (int(idx[-1]) + 1 if len(idx) else len(rms)) + end_pad + 1)
        return fade(a[start * H:end * H], 0.006, max(fout, 0.05))
    if fu in HISS_START:
        # said as "the <word>" (j and the vowel stay joined); j- at speed 1.0, else its hiss is long and
        # the j sounds cut off from the vowel (gym, jam: owner's ear test 2026-12-02)
        a, d, toks = synth('ðə ' + ph, speed=1.0 if fu == 'dʒ' else speed)
        pat, rms = classes(a)
        # Kokoro often carries the "ə" on through the space ("the-uh sea"), so look for the word's first break
        # (its hiss, or the dip of a voiced fricative / closure) near where the durations put the word's start
        te = token_end(d, 1)
        i = next((k for k in range(max(1, te - 6), min(len(pat), te + 11)) if pat[k] in '+S.' and pat[k - 1] == '#'), None)
        if i is None:   # no break at all (ðə və): the word starts at the level dip of its voiced fricative
            lo, hi = max(1, te - 6), min(len(pat), te + 11)
            if hi - lo > 3:
                k = lo + int(np.argmin(rms[lo:hi]))
                if rms[k] < max(rms[lo:k + 1]) - 6: i = k
        if i is None:
            r = the_schwa(pat, d)
            v0 = r[0] if r else 0
            i = next((k for k in range(v0 + min(5, max(1, r[1] - r[0] - 1) if r else 5), len(pat)) if pat[k] in '+S.'), None)
        if i is None:
            start = after_prefix_vowel(pat, rms, fu)
        else:   # one frame before the hiss if it follows within 3 frames (keeps the closure), else right at the break
            s = next((k for k in range(i, min(i + 4, len(pat))) if pat[k] == 'S'), None)
            start = s - 1 if s is not None and s - 1 >= i else i
    # (not for a-: after the a of "at" those came out wrong, an, ab, igh, ou…; owner kept the "is" ones)
    # off by default: in the owner's ear test (2026-12-04) the "is" recordings won for most vowel starts
    elif AT_PREFIX and ph.lstrip('ˈˌ')[:1] in 'ɑɒæeɛəɜɪiʊuʌoɔ' and (st := at_start(ph, speed)) is not None:
        # a vowel start: said as "at <syllable>"; the t's burst cleanly marks where the vowel begins,
        # so none of the vowel is lost (with "is" the two i's ran together: ics; owner's pick 2026-12-03)
        a, pat, rms, start = st
        idx = np.where(rms > end_db)[0]
        end = min(len(rms), (int(idx[-1]) + 1 if len(idx) else len(rms)) + end_pad)
        return fade(a[start * H:end * H], 0.012, fout)
    else:
        a, d, toks = synth('ˈɪs ' + ph, speed=speed)
        pat, rms = classes(a)
        r = nearest_run(runs(pat, 'S', 3), token_end(d, 2))
        s_end = r[1] if r else 0
        if fu == 'h':
            h_len = max(4, int(d[1 + 4] * 2.5))
            start = max(r[0] if r else 0, s_end - h_len)
        elif fu in STOPS:
            start = s_end
            for g0, g1 in runs(pat[s_end:s_end + 18], '.', 2):
                start = s_end + max(g0, g1 - 4)
                break
        else:
            start = s_end
    if fu not in HISS_START and fu not in STOPS and fu != 'h':
        while start < len(pat) - 1 and pat[start] == 'S': start += 1     # no leftover /s/ of the "is" before l-, r-, w-, vowels
        win = rms[start:start + 25]                                      # a scrap of the "is", then a gap or dip: start after it
        # the last quiet frame (< -45 dB) that is followed by the word's body (3 frames > -30 dB)
        low = [i for i in range(len(win) - 3) if win[i] < -45 and all(x > -30 for x in win[i + 1:i + 4]) or
               (win[i] < -45 and i + 1 < len(win) and win[i + 1] > -45 and all(x > -30 for x in win[i + 2:i + 5]))]
        win = win[:8]
        if ph.lstrip('ˈˌ')[:1] in 'ɑɒæeɛəɜɪiʊuʌoɔɐa' and 'toks' in dir():
            # vowel start: never jump past the word's first vowel (attain, attack lost their a; 2026-12-04)
            kv = next(k for k in range(4, len(toks)) if toks[k] in 'ɑɒæeɛəɜɪiʊuʌoɔɐa')
            lim = token_end(d, kv) - 3 - start
            low = [i for i in low if i + 1 <= lim]
            if KEEP_VOWEL_ONSET: low = []; win = win[:0]
            else: win = win[:max(0, min(len(win), lim))]
        if low: start += low[-1] + 1
        elif len(win) > 2:
            k = int(np.argmin(win))
            if k > 0 and win[k] < win[0] - 6: start += k
        a_hf = lambda k: (np.diff(a[k * H:(k + 1) * H]) ** 2).sum() / ((a[k * H:(k + 1) * H] ** 2).sum() + 1e-12)
        i = start
        while i < len(rms) and rms[i] <= -45: i += 1
        j = i
        while j < i + 8 and j < len(rms) and a_hf(j) > 0.25: j += 1     # hissy frames before the voiced start
        if i < j < i + 8: start = j
    idx = np.where(rms > end_db)[0]
    end = min(len(rms), (int(idx[-1]) + 1 if len(idx) else len(rms)) + end_pad)
    return fade(a[start * H:end * H], 0.006, fout)


def word_audio_natural(ph, speed=0.9, end_db=-55, end_pad=None, fout=None):
    """_word_audio_natural, with the ending kept whole for a final t, k or p (its release and breath were cut: interest,
    test, help), and for -st, where Kokoro often swallows the t, said with a full stop and any "uh" after the t cut off
    (honest, interest; owner's ear test 2026-12-04)"""
    import re
    stop = bool(re.search(r'[tkp]$', ph)) and not ph.endswith('tʃ')
    if end_pad is None: end_pad = 15 if stop else 6
    if fout is None: fout = 0.015 if stop else 0.04
    if not ph.endswith('st'):
        return _word_audio_natural(ph, speed, end_db, end_pad, fout)
    x = None
    for cand in (ph, ph + '.'):
        x = _word_audio_natural(cand, speed, end_db, end_pad, fout)
        p, _ = classes(x)
        m = re.search(r'S{3,}(\.{1,8})([+S]{1,4})(#*)', p.rstrip('.'))
        if not m: continue
        if not m.group(3): return x
        e = m.end(2) + 2; y = x[:e * H].copy(); k = int(24000 * 0.015); y[-k:] *= np.linspace(1, 0, k)
        return y
    return x

# python3 tools/gen_words.py  -> audio/words/<word>.mp3 (Kokoro bf_emma, same voice as phoneme clips)
import sys, os, subprocess, numpy as np, soundfile as sf, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from kokoro_dur import synth
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'audio', 'words'); os.makedirs(OUT, exist_ok=True)
SPEED = 0.9; HOP = 600; SR = 24000
rows = [l.split('\t') for l in open(os.path.join(ROOT, 'tools', 'words_ph.tsv'), encoding='utf8').read().splitlines() if l]
tmp = tempfile.mkdtemp()
if os.environ.get('REV'): rows = rows[::-1]
for n, (w, ph) in enumerate(rows):
    dst = os.path.join(OUT, w + '.mp3')
    if os.path.exists(dst): continue
    a, d, _ = synth(ph, speed=SPEED)
    s = max(0, int(d[0]) * HOP - 1200); e = min(len(a), int(d[:-1].sum()) * HOP + 2400)
    seg = a[s:e]; f = int(0.01 * SR); seg[:f] *= np.linspace(0, 1, f); seg[-f:] *= np.linspace(1, 0, f)
    wav = os.path.join(tmp, 'x.wav'); sf.write(wav, seg, SR)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-af', 'volume=1.6', '-ac', '1', '-b:a', '40k', dst], check=True)
    if n % 200 == 0: print(n, w, flush=True)
print('DONE')

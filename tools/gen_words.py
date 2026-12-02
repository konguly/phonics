# VOICE=bf_alice python3 tools/gen_words.py  -> audio/words/<word>.mp3
# The word ends the utterance, so it keeps its natural ending; only the onset artefact is removed.
import sys, os, subprocess, numpy as np, soundfile as sf, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from cutter import word_audio_natural as word_audio
from gen_phonemes import norm
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get('WORDS_OUT', os.path.join(ROOT, 'audio', 'words')); os.makedirs(OUT, exist_ok=True)
SPEED = 0.9; HOP = 600; SR = 24000
rows = [l.split('\t') for l in open(os.path.join(ROOT, 'tools', 'words_ph.tsv'), encoding='utf8').read().splitlines() if l]
tmp = tempfile.mkdtemp()
part = int(os.environ.get('PART', '0')); parts = int(os.environ.get('PARTS', '1'))
rows = rows[part::parts]
for n, (w, ph) in enumerate(rows):
    dst = os.path.join(OUT, w + '.mp3')
    if os.path.exists(dst) and not os.environ.get('FORCE'): continue   # FORCE=1 re-records existing files
    try:
        seg = word_audio(ph, speed=SPEED)
        if len(seg) < SR * 0.12: raise ValueError('too short')
        seg = norm(seg)
    except Exception as e:
        print('FAILED', w, ph, e, flush=True); continue
    seg = np.concatenate([np.zeros(int(0.02 * SR)), seg, np.zeros(int(0.05 * SR))])
    wav = os.path.join(tmp, 'x.wav'); sf.write(wav, seg, SR)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1', '-b:a', '40k', dst], check=True)
    if n % 200 == 0: print(n, w, flush=True)
print('DONE')

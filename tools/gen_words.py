# VOICE=bf_alice python3 tools/gen_words.py  -> audio/words/<word>.mp3
# The word ends the utterance, so it keeps its natural ending; only the onset artefact is removed.
# tools/words_audio.tsv records the phonemes each mp3 was made from: a word is made again when its
# phonemes have changed (or FORCE=1), not only when its mp3 is missing.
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
MANIFEST = os.path.join(ROOT, 'tools', 'words_audio.tsv')
made = dict(l.split('\t', 1) for l in open(MANIFEST, encoding='utf8').read().splitlines() if '\t' in l) if os.path.exists(MANIFEST) else {}
force = os.environ.get('FORCE') == '1'
def record(w, ph):   # one line per word; parts running in parallel each rewrite only after their own words
    made[w] = ph
    with open(MANIFEST, 'w', encoding='utf8') as f: f.write(''.join(f'{k}\t{v}\n' for k, v in sorted(made.items())))
for n, (w, ph) in enumerate(rows):
    dst = os.path.join(OUT, w + '.mp3')
    if os.path.exists(dst) and made.get(w) == ph and not force: continue
    try:
        seg = word_audio(ph, speed=SPEED)
        if len(seg) < SR * 0.12: raise ValueError('too short')
        seg = norm(seg)
    except Exception as e:
        print('FAILED', w, ph, e, flush=True); continue
    seg = np.concatenate([np.zeros(int(0.02 * SR)), seg, np.zeros(int(0.05 * SR))])
    wav = os.path.join(tmp, 'x.wav'); sf.write(wav, seg, SR)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1', '-b:a', '40k', dst], check=True)
    if parts == 1: record(w, ph)
    else: print('MADE', w, ph, sep='\t', flush=True)   # with PARTS>1, collect these lines into words_audio.tsv afterwards
    if n % 200 == 0: print(n, w, flush=True)
print('DONE')

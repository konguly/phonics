# python3 tools/gen_syl.py /tmp/syl.tsv  -> audio/syl/<id>.mp3 : each syllable said on its own (bf_alice)
import os, sys, subprocess, numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(__file__))
from cutter import word_audio_natural
from gen_phonemes import norm
OUT = os.environ.get('SYL_OUT', os.path.join(os.path.dirname(__file__), '..', 'audio', 'syl'))
os.makedirs(OUT, exist_ok=True)
V = 'aɑɒæeɛəɜɪiʊuʌoɔ'
rows = [l.rstrip('\n').split('\t') for l in open(sys.argv[1]) if l.strip()]
part, parts = int(os.environ.get('PART', 0)), int(os.environ.get('PARTS', 1))
for n, (sid, ipa) in enumerate(rows):
    if n % parts != part: continue
    dst = os.path.join(OUT, sid + '.mp3')
    if os.path.exists(dst) and not os.environ.get('FORCE'): continue   # FORCE=1 re-records existing files
    ph = ipa
    i = next((k for k, c in enumerate(ph) if c in V), None)
    if i is not None and ph[i] != 'ə': ph = ph[:i] + 'ˈ' + ph[i:]       # a syllable said alone carries the stress
    elif i == len(ph) - 1:   # ends in its only vowel, a schwa (vour, ter, ba): said alone it dies too soon, so stress it
        ph = ph[:i] + 'ˈəə'  # and say it twice for a full "uh" ending (owner's pick, 2026-12-02)
    try:
        seg = norm(word_audio_natural(ph))
        seg = np.concatenate([np.zeros(480), seg, np.zeros(1200)])
        tmp = f'/tmp/syl_{part}.wav'; sf.write(tmp, seg, 24000)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-b:a', '40k', dst], check=True)
    except Exception as e:
        print('FAILED', sid, ipa, e, flush=True)
print('DONE')

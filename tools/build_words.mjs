// node tools/build_words.mjs wordlist.txt > data/words.json  (also writes tools/words_ph.tsv)
import fs from 'fs';
import { phonemize } from 'phonemizer';
import { align } from '../js/align.js';
import { kokoroPhonemes } from '../js/kphon.js';
const words = [...new Set(fs.readFileSync(process.argv[2], 'utf8').split(/\s+/).map(w => w.trim().toLowerCase()).filter(w => /^[a-z]+$/.test(w)))];
const out = {}; const tsv = []; let bad = 0;
for (const w of words) {
  const ph = await kokoroPhonemes(phonemize, w);
  const r = align(w, ph);
  if (!r) { bad++; continue; }
  // compact: [[text, label, clips, splitIndex|null, start], ...]
  out[w] = { p: ph, s: r.segments.map(s => [s.text, s.label, s.clips, s.split, s.start]), c: r.confident ? 1 : 0, t: r.tricky ? 1 : 0 };
  tsv.push(`${w}\t${ph}`);
}
fs.writeFileSync(new URL('./words_ph.tsv', import.meta.url), tsv.join('\n'));
process.stdout.write(JSON.stringify(out));
console.error(`words ${words.length}, failed ${bad}, low-confidence ${Object.values(out).filter(v => !v.c).length}`);

// node tools/build_shards.mjs biglist.txt  -> data/w/<first two letters>.json  (split only, no recordings)
import fs from 'fs';
import { phonemize } from 'phonemizer';
import { align } from '../js/align.js';
import { kokoroPhonemes } from '../js/kphon.js';
const main = JSON.parse(fs.readFileSync(new URL('../data/words.json', import.meta.url)));
const words = [...new Set(fs.readFileSync(process.argv[2], 'utf8').split(/\s+/).map(w => w.trim().toLowerCase()).filter(w => /^[a-z]+$/.test(w)))];
const shards = {}; let n = 0, bad = 0;
for (const w of words) {
  if (main[w]) continue;                       // already in the main list (with a recording)
  const ph = await kokoroPhonemes(phonemize, w);
  const r = align(w, ph);
  if (!r) { bad++; continue; }
  (shards[w.slice(0, 2)] ||= {})[w] = { p: ph, s: r.segments.map(s => [s.text, s.label, s.clips, s.split, s.start]), c: r.confident ? 1 : 0, t: r.tricky ? 1 : 0 };
  n++;
}
fs.mkdirSync(new URL('../data/w/', import.meta.url), { recursive: true });
for (const [k, v] of Object.entries(shards)) fs.writeFileSync(new URL(`../data/w/${k}.json`, import.meta.url), JSON.stringify(v));
console.error(`shard words ${n}, failed ${bad}`);

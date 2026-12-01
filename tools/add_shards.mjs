// node tools/add_shards.mjs newwords.txt [cmu.json]  -> adds words to data/w/<first two letters>.json (keeps existing entries)
import fs from 'fs';
import { phonemize } from 'phonemizer';
import { align } from '../js/align.js';
import { kokoroPhonemes } from '../js/kphon.js';
const dir = new URL('../data/w/', import.meta.url);
const main = JSON.parse(fs.readFileSync(new URL('../data/words.json', import.meta.url)));
const cmu = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3])) : {};
const shards = {};
for (const f of fs.readdirSync(dir)) shards[f.slice(0, -5)] = JSON.parse(fs.readFileSync(new URL(f, dir)));
const words = fs.readFileSync(process.argv[2], 'utf8').split(/\s+/).filter(w => /^[a-z]+$/.test(w));
let n = 0, bad = 0;
for (const w of words) {
  const k = w.slice(0, 2);
  if (main[w] || shards[k]?.[w]) continue;
  let ph = await kokoroPhonemes(phonemize, w);
  // the n of con-/en-/in-/un- before c/g: /n/, not /ng/ (as the CMU dictionary has it)
  if (cmu[w] && ph.includes('ŋ') && !cmu[w].includes('NG')) ph = ph.replace(/ŋ/g, 'n');
  const r = align(w, ph);
  if (!r) { bad++; continue; }
  (shards[k] ||= {})[w] = { p: ph, s: r.segments.map(s => [s.text, s.label, s.clips, s.split, s.start]), c: r.confident ? 1 : 0, t: r.tricky ? 1 : 0 };
  if (++n % 10000 === 0) console.error(n);
}
for (const [k, v] of Object.entries(shards)) fs.writeFileSync(new URL(`${k}.json`, dir), JSON.stringify(v));
console.error(`added ${n}, failed ${bad}`);

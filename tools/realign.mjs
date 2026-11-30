// node tools/realign.mjs [--write]  re-run the aligner on stored phonemes; report / save changes
import fs from 'fs';
import { align } from '../js/align.js';
const write = process.argv.includes('--write');
const files = ['data/words.json', ...fs.readdirSync('data/w').map(f => 'data/w/' + f)];
let changed = 0; const samples = [];
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f)); let dirty = false;
  for (const [w, e] of Object.entries(d)) {
    if (e.t) continue;
    const r = align(w, e.p); if (!r) continue;
    const s = r.segments.map(s => [s.text, s.label, s.clips, s.split, s.start]);
    const c = r.confident ? 1 : 0;
    if (c !== e.c && JSON.stringify(s) === JSON.stringify(e.s)) { e.c = c; dirty = true; }
    if (JSON.stringify(s) !== JSON.stringify(e.s)) {
      changed++; if (samples.length < 40) samples.push(w + ': ' + e.s.map(x => x[0]).join('|') + ' -> ' + s.map(x => x[0] + x[1]).join('|'));
      e.s = s; e.c = r.confident ? 1 : 0; dirty = true;
    }
  }
  if (write && dirty) fs.writeFileSync(f, JSON.stringify(d));
}
console.log(changed, 'changed'); console.log(samples.join('\n'));

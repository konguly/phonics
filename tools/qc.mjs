// node tools/qc.mjs [--full]   — checks to run before every deploy (exit code 1 if anything is wrong)
//   · every dictionary word has its recording; every phoneme / syllable sound used exists
//   · the shards are filed under the right two letters and do not repeat dictionary words
//   · js/align.js still gives the stored splits (all dictionary words; shards: every 10th word, or all with --full)
//   · every syllable the page can show in a dictionary word has a recording
//   · the two charts: key-word recordings and sounds exist, and they agree with each other
//   · no file carries a fixed ?v= number (everything must follow version.txt)
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = p => path.join(ROOT, p);
const { align, ipaToUnits } = await import(pathToFileURL(rel('js/align.js')));
const { syllablesOf } = await import(pathToFileURL(rel('js/syl.js')));
const full = process.argv.includes('--full');

const errors = [], warnings = [];
const err = (what, list) => { if (list.length) errors.push(`${what} (${list.length}): ${list.slice(0, 12).join(', ')}${list.length > 12 ? ' …' : ''}`); };
const warn = (what, list) => { if (list.length) warnings.push(`${what} (${list.length}): ${list.slice(0, 12).join(', ')}${list.length > 12 ? ' …' : ''}`); };
const names = dir => new Set(fs.readdirSync(rel(dir)).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4)));
const json = p => JSON.parse(fs.readFileSync(rel(p), 'utf8'));

const D = json('data/words.json'), SYL = json('data/syl.json');
const phon = names('audio/phonemes'), words = names('audio/words'), syl = names('audio/syl');
const segsOf = d => d.s.map(([text, label, clips, split, start]) => ({ text, label, clips, split, start }));
const fmt = segs => segs.map(s => `${s.text}:${s.clips.join('+')}${s.split != null ? '^' + s.split : ''}`).join(' ');

// ---- dictionary
err('dictionary words without a recording', Object.keys(D).filter(w => !words.has(w)));
const badClip = new Set(), badText = [], realign = [], noSyl = new Set();
function checkEntry(w, d, src) {
  for (const [text, , clips, split, start] of d.s) {
    for (const c of clips) if (!phon.has(c)) badClip.add(`${c} (${w})`);
    if (split == null && w.slice(start, start + text.length) !== text) badText.push(`${src}:${w}`);
  }
}
for (const [w, d] of Object.entries(D)) {
  checkEntry(w, d, 'dict');
  const r = align(w, d.p);
  const segs = segsOf(d);
  if (!r || fmt(r.segments) !== fmt(segs)) { realign.push(w); continue; }
  const { syl: parts } = syllablesOf(w, segs, r, d.p, ipaToUnits);
  if (parts.length > 1) for (const p of parts) if (SYL[p.ipa] == null) noSyl.add(`${p.ipa} (${w})`);
}
err('dictionary words that js/align.js now splits differently (rebuild data/words.json)', realign);
err('syllables without a recording (tools/gen_syl.py)', [...noSyl]);
err('syllable ids without a file', Object.values(SYL).filter(id => !syl.has(id)));

// ---- shards
let n = 0; const badKey = [], dup = [], shardRealign = [];
for (const f of fs.readdirSync(rel('data/w'))) {
  const key = f.replace('.json', ''), S = json('data/w/' + f);
  for (const [w, d] of Object.entries(S)) {
    n++;
    if (w.slice(0, 2) !== key) badKey.push(`${f}:${w}`);
    if (D[w]) dup.push(w);
    checkEntry(w, d, f);
    if (full || n % 10 === 0) { const r = align(w, d.p); if (!r || fmt(r.segments) !== fmt(segsOf(d))) shardRealign.push(w); }
  }
}
err('shard words filed under the wrong letters', badKey);
err('shard words that are also in the dictionary', dup);
err('shard words that js/align.js now splits differently', shardRealign);
err('phoneme clips that do not exist', [...badClip]);
err('grapheme text that does not match the word', badText);

// ---- charts (js/sounds.js and js/alphabetic.js)
function arrayIn(file, name) {               // the data array at the top of a chart script
  const src = fs.readFileSync(rel(file), 'utf8'), head = `const ${name} = `;
  const i = src.indexOf(head) + head.length, line = src.slice(i, src.indexOf('\n', i)).trimEnd();
  const text = line.endsWith(';') ? line.slice(0, -1) : src.slice(i, src.indexOf('\n];', i) + 2);
  return Function(`return ${text}`)();
}
const cards = [
  ...arrayIn('js/sounds.js', 'G').flatMap(([, , items]) => items.map(([gr, id, , kw]) => ({ page: '音素表', gr, id, kw }))),
  ...arrayIn('js/alphabetic.js', 'C').flat().flatMap(([, id, , items]) => [{ page: '字母編碼表', id }, ...items.map(([gr, , kw, own]) => ({ page: '字母編碼表', gr: gr.replace(/^-|-$/g, ''), id: own || id, kw }))]),
];
err('chart key words without a recording', cards.filter(c => c.kw && !words.has(c.kw.replace(/-/g, ''))).map(c => `${c.page} ${c.kw}`));
err('chart sounds without a file', cards.flatMap(c => c.id.split('+').filter(p => p.startsWith('syl:') ? !syl.has(p.slice(4)) : !phon.has(p)).map(p => `${c.page} ${p}`)));
const byKw = new Map();
for (const c of cards) if (c.kw) { const k = `${c.gr}|${c.kw}`; (byKw.get(k) || byKw.set(k, new Set()).get(k)).add(c.id); }
err('the two charts play different sounds for the same spelling and key word', [...byKw].filter(([, ids]) => ids.size > 1).map(([k, ids]) => `${k} → ${[...ids].join(' / ')}`));
const seen = new Map();
for (const c of cards.filter(c => c.page === '音素表')) { const k = `${c.gr}|${c.id}|${c.kw}`; seen.set(k, (seen.get(k) || 0) + 1); }
warn('cards shown more than once on 音素表 (fine in the Stage 5 review)', [...seen].filter(([, n]) => n > 1).map(([k]) => k));

// ---- versions: everything follows version.txt
const fixed = [];
for (const f of ['index.html', 'sounds.html', 'alphabetic.html', ...fs.readdirSync(rel('js')).map(f => 'js/' + f)]) {
  const src = fs.readFileSync(rel(f), 'utf8');
  for (const m of src.matchAll(/\?v=\d+/g)) fixed.push(`${f}: ${m[0]}`);
}
err('fixed ?v= numbers (use the version from version.txt instead)', fixed);
if (!/^\d+\s*$/.test(fs.readFileSync(rel('version.txt'), 'utf8'))) errors.push('version.txt must hold a single number');

console.log(`${Object.keys(D).length} dictionary words, ${n} shard words, ${phon.size} phonemes, ${syl.size} syllables, ${cards.length} chart cards`);
for (const w of warnings) console.log('⚠ ' + w);
for (const e of errors) console.log('✗ ' + e);
console.log(errors.length ? `${errors.length} problem(s)` : '✓ all checks passed');
process.exit(errors.length ? 1 : 0);

// node tools/fullcmp.mjs /tmp/chk/cmu.json > report.tsv
// Whole-word comparison of our splits with splits derived from the CMU dictionary (American),
// with the known British/American differences filtered out.
import fs from 'fs';
import { align } from '../js/align.js';
const cmu = JSON.parse(fs.readFileSync(process.argv[2]));
const V = { AA:'ɒ',AO:'ɔː',AE:'a',AW:'aʊ',AY:'aɪ',EH:'ɛ',EY:'eɪ',IH:'ɪ',OW:'əʊ',OY:'ɔɪ',UH:'ʊ',UW:'uː' };
const C = { B:'b',CH:'tʃ',D:'d',DH:'ð',F:'f',G:'ɡ',HH:'h',JH:'dʒ',K:'k',L:'l',M:'m',N:'n',NG:'ŋ',P:'p',R:'ɹ',S:'s',SH:'ʃ',T:'t',TH:'θ',V:'v',W:'w',Y:'j',Z:'z',ZH:'ʒ' };
function ipa(ph) {
  let s = '';
  for (const p of ph) {
    const m = p.match(/^([A-Z]+)(\d)?$/); const b = m[1], st = m[2]; let v;
    if (b === 'AH') v = st === '0' ? 'ə' : 'ʌ'; else if (b === 'ER') v = st === '0' ? 'ə' : 'ɜː';
    else if (b === 'IY') v = st === '0' ? 'i' : 'iː'; else v = V[b];
    s += v ? (st === '1' ? 'ˈ' : st === '2' ? 'ˌ' : '') + v : (C[b] || '');
  }
  return s;
}
// British/American (and weak-vowel) differences that are not errors
const SAME = [
  ['/ar/', '/a/'], ['/ar/', '/o/'], ['/o/', '/or/'], ['/o/', '/u/'], ['/o/', '/oa/'],
  ['/u/', '/i/'], ['/i/', '/ee/'], ['/u/', '/e/'], ['/i/', '/e/'], ['/u/', '/o/'], ['/u/', '/a/'], ['/u/', '/oa/'], ['/u/', '/oo/'],
  ['/yoo/', '/oo/'], ['/ul/', '/l/'], ['/u/', '/ur/'], ['/ar/', '/or/'], ['/air/', '/a/'], ['/air/', '/e/'],
  ['/oo/', '/u/'], ['/t/', '/d/'], ['/sh/', '/s/'], ['/zh/', '/z/'], ['/y/', '/ee/'], ['/i/', '/igh/'], ['/ee/', '/igh/'],
];
const same = (a, b) => a === b || SAME.some(([x, y]) => (a === x && b === y) || (a === y && b === x)) ||
  a.replace(/\+.*/, '') === b.replace(/\+.*/, '');
const files = ['data/words.json', ...fs.readdirSync('data/w').map(f => 'data/w/' + f)];
const rows = [];
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f)), prerec = f === 'data/words.json';
  for (const [w, e] of Object.entries(d)) {
    if (!cmu[w] || e.t) continue;
    const r = align(w, ipa(cmu[w])); if (!r) continue;
    const ours = e.s.map(s => s[0] + s[1]).join(' '), theirs = r.segments.map(s => s.text + s.label).join(' ');
    const issues = [];
    let rOnly = true;
    for (const s of e.s) {
      const o = r.segments.find(x => x.start === s[4] && x.text === s[0]);
      if (!o) { if (!/r/.test(w.slice(Math.max(0, s[4] - 1), s[4] + s[0].length + 2))) { issues.push(`${s[0]}: split differently`); rOnly = false; } continue; }
      if (!same(s[1], o.label)) { issues.push(`${s[0]}: ours ${s[1]} / CMU ${o.label}`); rOnly = false; }
    }
    if (issues.length && !rOnly) rows.push([prerec ? 1 : 0, w, issues.join('; '), ours, theirs, e.p, cmu[w].join(' ')]);
  }
}
rows.sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]));
console.log(['prerec', 'word', 'differences', 'ours', 'CMU-based', 'our IPA', 'CMU'].join('\t'));
for (const r of rows) console.log(r.join('\t'));
console.error('suspects', rows.length, 'prerec', rows.filter(r => r[0]).length);

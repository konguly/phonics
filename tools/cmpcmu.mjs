// node tools/cmpcmu.mjs /tmp/chk/cmu.json "ou,ea,gh"  -> compare our splits with CMU-derived ones
import fs from 'fs';
import { align } from '../js/align.js';
const cmu = JSON.parse(fs.readFileSync(process.argv[2]));
const pats = process.argv[3].split(',');
const V = { AA:'ɒ',AO:'ɔː',AE:'a',AW:'aʊ',AY:'aɪ',EH:'ɛ',EY:'eɪ',IH:'ɪ',OW:'əʊ',OY:'ɔɪ',UH:'ʊ',UW:'uː' };
const C = { B:'b',CH:'tʃ',D:'d',DH:'ð',F:'f',G:'ɡ',HH:'h',JH:'dʒ',K:'k',L:'l',M:'m',N:'n',NG:'ŋ',P:'p',R:'ɹ',S:'s',SH:'ʃ',T:'t',TH:'θ',V:'v',W:'w',Y:'j',Z:'z',ZH:'ʒ' };
function ipa(ph) {
  let s = '';
  for (const p of ph) {
    const m = p.match(/^([A-Z]+)(\d)?$/); const b = m[1], st = m[2];
    let v;
    if (b === 'AH') v = st === '0' ? 'ə' : 'ʌ';
    else if (b === 'ER') v = st === '0' ? 'ə' : 'ɜː';
    else if (b === 'IY') v = st === '0' ? 'i' : 'iː';
    else v = V[b];
    if (v) s += (st === '1' ? 'ˈ' : st === '2' ? 'ˌ' : '') + v; else s += C[b] || '';
  }
  return s;
}
const files = ['data/words.json', ...fs.readdirSync('data/w').map(f => 'data/w/' + f)];
const pairs = {}, ex = {};
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f));
  for (const [w, e] of Object.entries(d)) {
    if (!cmu[w] || e.t) continue;
    if (!pats.some(p => w.includes(p))) continue;
    const r = align(w, ipa(cmu[w])); if (!r) continue;
    for (const s of e.s) {
      if (!pats.some(p => s[0].includes(p))) continue;
      const o = r.segments.find(x => x.start === s[4] && x.text === s[0]);
      const theirs = o ? o.label : '(split differently)';
      if (theirs === s[1]) continue;
      const key = `${s[0]}  ours ${s[1]}  cmu ${theirs}`;
      pairs[key] = (pairs[key] || 0) + 1;
      (ex[key] ||= []).push(w + (f === 'data/words.json' ? '*' : ''));
    }
  }
}
for (const [k, n] of Object.entries(pairs).sort((a, b) => b[1] - a[1])) console.log(n, k, '|', ex[k].slice(0, 12).join(' '));

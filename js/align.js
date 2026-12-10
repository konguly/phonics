// Floppy's Phonics (Systematic Synthetic Phonics) grapheme–phoneme aligner.
// Input: a word + its British IPA (espeak-ng en-gb, as used by Kokoro).
// Output: graphemes, each with the sound label used in Floppy's Phonics
// (e.g. /ai/, /oo/, /igh/) and the id of the phoneme audio clip.

// ---------- 1. IPA -> phoneme units ----------
const IPA_UNITS = [
  // multi-char first (longest match)
  ['tʃ', 'tʃ'], ['dʒ', 'dʒ'], ['eɪ', 'eɪ'], ['aɪ', 'aɪ'], ['ɔɪ', 'ɔɪ'], ['əʊ', 'əʊ'], ['oʊ', 'əʊ'],
  ['aʊ', 'aʊ'], ['eə', 'eə'], ['ɛə', 'eə'], ['ɛː', 'eə'], ['ʊə', 'ʊə'],
  ['iː', 'iː'], ['iə', 'ɪə'], ['ɪə', 'ɪə'], ['uə', 'ʊə'], ['uː', 'uː'], ['ɑː', 'ɑː'], ['ɔː', 'ɔː'], ['ɜː', 'ɜː'], ['oː', 'ɔː'],
  ['a', 'a'], ['æ', 'a'], ['ɛ', 'ɛ'], ['e', 'ɛ'], ['ɪ', 'ɪ'], ['ᵻ', 'ɪ'], ['ɨ', 'ɪ'], ['i', 'i'],
  ['ɒ', 'ɒ'], ['ʌ', 'ʌ'], ['ʊ', 'ʊ'], ['ə', 'ə'], ['ɐ', 'ə'], ['ɚ', 'ə'], ['ᵊ', 'ə'], ['u', 'uː'], ['o', 'əʊ'], ['ɑ', 'ɑː'], ['ɔ', 'ɔː'], ['ɜ', 'ɜː'],
  ['p', 'p'], ['b', 'b'], ['t', 't'], ['d', 'd'], ['k', 'k'], ['ɡ', 'ɡ'], ['g', 'ɡ'], ['f', 'f'], ['v', 'v'],
  ['θ', 'θ'], ['ð', 'ð'], ['s', 's'], ['z', 'z'], ['ʃ', 'ʃ'], ['ʒ', 'ʒ'], ['h', 'h'], ['m', 'm'], ['n', 'n'],
  ['ŋ', 'ŋ'], ['l', 'l'], ['ɹ', 'ɹ'], ['r', 'ɹ'], ['j', 'j'], ['w', 'w'], ['x', 'k'], ['ɾ', 't'], ['ʔ', 't'],
];
export function ipaToUnits(ipa) {
  const s = ipa.replace(/[ˈˌ\s̩͡.]/g, '').replace(/ʲ/g, 'j');
  const out = [];
  let i = 0;
  while (i < s.length) {
    let hit = null;
    for (const [k, v] of IPA_UNITS) {
      if (!s.startsWith(k, i)) continue;
      if ((k === 'iə' || k === 'ɪə') && s[i + 2] === 'ʊ') continue; // video: ɪ + əʊ
      hit = [k, v]; break;
    }
    if (!hit) { i++; continue; } // ignore length marks / unknown
    if (hit[1] === 'ɪə') { out.push('ɪ', 'ə'); i += hit[0].length; if (s[i] === 'ː') i++; continue; }
    out.push(hit[1]);
    i += hit[0].length;
    if (s[i] === 'ː') i++;
  }
  return out;
}

// ---------- 2. sound labels & clip ids ----------
// unit (or unit sequence joined by +) -> [clipId, label]
export const SOUNDS = {
  p: ['p', '/p/'], b: ['b', '/b/'], t: ['t', '/t/'], d: ['d', '/d/'], k: ['k', '/k/'], 'ɡ': ['g', '/g/'],
  f: ['f', '/f/'], v: ['v', '/v/'], 'θ': ['th', '/th/'], 'ð': ['dh', '/th/'], s: ['s', '/s/'], z: ['z', '/z/'],
  'ʃ': ['sh', '/sh/'], 'ʒ': ['zh', '/zh/'], h: ['h', '/h/'], m: ['m', '/m/'], n: ['n', '/n/'], 'ŋ': ['ng', '/ng/'],
  l: ['l', '/l/'], 'ɹ': ['r', '/r/'], j: ['y', '/y/'], w: ['w', '/w/'], 'tʃ': ['ch', '/ch/'], 'dʒ': ['j', '/j/'],
  a: ['a', '/a/'], 'ɛ': ['e', '/e/'], 'ɪ': ['i', '/i/'], 'ɒ': ['o', '/o/'], 'ʌ': ['u', '/u/'], 'ə': ['uh', '/u/'],
  'eɪ': ['ai', '/ai/'], 'iː': ['ee', '/ee/'], i: ['ee', '/ee/'], 'aɪ': ['igh', '/igh/'], 'əʊ': ['oa', '/oa/'],
  'ʊ': ['oo_s', '/oo/'], 'uː': ['oo_l', '/oo/'], 'ɑː': ['ar', '/ar/'], 'ɔː': ['or', '/or/'], 'ɜː': ['ur', '/ur/'],
  'aʊ': ['ow', '/ou/'], 'ɔɪ': ['oi', '/oi/'], 'ɪ+ə': ['eer', '/eer/'], 'i+ə': ['eer', '/eer/'], 'j+ʊ': ['yoo', '/yoo/'], 'eə': ['air', '/air/'], 'ʊə': ['oor', '/oor/'],
  'k+s': ['ks', '/ks/'], 'ɡ+z': ['gz', '/gz/'], 'k+w': ['kw', '/kw/'], 'ŋ+k': ['ngk', '/ngk/'],
  'ə+l': ['ul', '/ul/'], 'tʃ+ə': ['chu', '/chu/'], 'j+uː': ['yoo', '/yoo/'], 'j+ʊə': ['yoor', '/yoor/'],
  'j+ə': ['yoor', '/yoor/'], 'aʊ+ə': ['ow', '/ou/'], 'aɪ+ə': ['igh', '/igh/'],
};

// ---------- 3. grapheme rules: grapheme -> list of "units[,cost]" ----------
// units separated by '+'; cost default 1. Conditions: '$' = word-final only; 'xy>ab' = only before a or b.
const R = {
  // consonants
  b: 'b', bb: 'b', 'bu>iy': 'b,1.1', c: 'k|s|ʃ,2', cc: 'k', ck: 'k', 'cks$': 'k+s,0.9', 'ks$': 'k+s,0.9', ch: 'tʃ|k,1.2|ʃ,1.3', tch: 'tʃ',
  d: 'd|t,2|dʒ,1.6', di: 'dʒ,1.5', dd: 'd', ed$: 'd|t', dge: 'dʒ', dg: 'dʒ', f: 'f', ff: 'f', ph: 'f', gh: 'f,1.3|ɡ,1.3',
  g: 'ɡ|dʒ|ʒ,2', gg: 'ɡ', gu: 'ɡ,1.2', gue: 'ɡ', ge$: 'dʒ|ʒ', h: 'h', j: 'dʒ', k: 'k', kn: 'n,1.1',
  l: 'l', ll: 'l', le: 'ə+l', el$: 'ə+l,1.2', il$: 'ə+l,1.3', al$: 'ə+l,1.3', al: 'ɔː,1.2|ɑː,1.4', m: 'm|ə+m,1.4', mm: 'm', mb: 'm', bt: 't,1.1', mn: 'm',
  n: 'n|ŋ,1.3', nn: 'n', gn: 'n', ng: 'ŋ', nk: 'ŋ+k', p: 'p', pp: 'p', qu: 'k+w|k,1.3', que$: 'k', 'que>u': 'k,0.8',
  r: 'ɹ', rr: 'ɹ', wr: 'ɹ', rh: 'ɹ', s: 's|z|ʒ,1.5|ʃ,1.8', ss: 's|ʃ,1.5', se$: 's|z', sc: 's,1.2', st: 's,1.5',
  si: 'ʒ,1.2|ʃ,1.3', ssi: 'ʃ', sch: 'ʃ', sci: 'ʃ', ti: 'ʃ|tʃ,1.3|ʃ+ɪ,1.3|ʃ+i,1.3|ʒ,1.5', ci: 'ʃ,1.2|ʃ+ɪ,1.3|ʃ+i,1.3', t: 't|tʃ,1.6', tt: 't|tʃ,1.6', th: 'θ|ð', ture: 'tʃ+ə',
  v: 'v', ve: 'v,1.2', w: 'w', wh: 'w|h,1.3', x: 'k+s|ɡ+z|z,2|k+ʃ,1.5|ɡ+ʒ,1.5', y: 'j|i|aɪ|ɪ,1.2', z: 'z', zz: 'z|t+s,1.2', ze$: 'z',
  ce$: 's', ce: 's,1.4',
  // vowels
  a: 'a|eɪ,1.5|ɒ,1.4|ɔː,1.5|ɑː,1.5|ə,1.2|ɪ,1.6|eə,1.6|ɛ,1.6', ai: 'eɪ|ɛ,2|ɪ,1.4|ə,1.4', ay: 'eɪ', ea: 'iː|ɛ|eɪ,1.3|ɪ+ə,1.4', eigh: 'eɪ|aɪ,1.1|iː,1.3', ey: 'eɪ|iː|i',
  ei: 'eɪ,1.2|iː,1.2|ɪ+ə,1.3|aɪ,1.5', aigh: 'eɪ', ae: 'eɪ,1.3|iː,1.3',
  e: 'ɛ|iː,1.5|i,1.5|ɪ,1.3|ə,1.2|ɪ+ə,1.6', ee: 'iː', ie: 'iː,1.2|aɪ|i,1.2|ɛ,1.6', igh: 'aɪ', i: 'ɪ|aɪ,1.5|aɪ+ə,1.6|iː,1.5|i,1.5|ə,1.3|j,1.6', ye$: 'aɪ',
  o: 'ɒ|əʊ,1.5|ʌ,1.3|uː,1.5|ʊ,1.5|ə,1.2|ɪ,1.8|ɔː,1.6|w+ʌ,2', oa: 'əʊ|ɔː,1.4', ow: 'əʊ|aʊ', oe: 'əʊ|uː,1.3', ough: 'əʊ|ɔː|aʊ|uː|ə,1.2',
  oo: 'ʊ|uː|ʌ,1.6', ou: 'aʊ|uː,1.2|ʌ,1.2|əʊ,1.4|ʊ,1.4|ɒ,1.6|ə,1.2|j+uː,1.5', oul: 'ʊ,1.2', oi: 'ɔɪ|w+ɑː,1.5', oy: 'ɔɪ',
  u: 'ʌ|ʊ,1.2|j+uː,1.5|uː,1.5|ə,1.2|ɪ,2|ɛ,2|j+ʊ,1.5|j+ʊə,1.5|ʊə,1.5|j+ə,1.6|w,1.6', ue: 'uː|j+uː', ew: 'uː|j+uː', ui: 'uː,1.2|ɪ,2.2', eu: 'j+uː|uː,1.3|j+ʊə,1.2', one: 'w+ʌ+n,1.5|w+ɒ+n,1.5',
  ar: 'ɑː|ɔː,1.2|ə,1.2', or: 'ɔː|ɜː,1.3|ə,1.2', ore: 'ɔː', oar: 'ɔː', oor: 'ɔː|ʊə', our: 'ɔː|ə,1.2|aʊ+ə,1.3|ʊə,1.4|ɜː,1.3', eau: 'əʊ|uː,1.4|j+uː,1.2', et$: 'eɪ,1.4',
  aw: 'ɔː', au: 'ɔː|ɒ,1.4', augh: 'ɔː|ɑː,1.5', war: 'w', quar: 'k',
  ur: 'ɜː|ə,1.3', ir: 'ɜː', er: 'ɜː|ə', ear: 'ɪ+ə|ɜː|eə|ɑː,1.3', eer: 'ɪ+ə', ere: 'ɪ+ə|eə|ɜː,1.3', ier: 'ɪ+ə', eir: 'eə',
  air: 'eə', are: 'eə', re: 'ə,1.2', ure: 'j+ʊə|ʊə|ə,1.2|j+ə,1.2', ire: 'aɪ+ə', oo_: 'x',
};
// "war"/"quar" are handled by normal rules (w + ar, qu + ar); drop helper keys
delete R.war; delete R.quar; delete R.oo_;
// linking r: r-controlled graphemes followed by a sounded /r/ (story, wearing)
for (const g of ['ar','or','ur','ir','er','ear','air','are','ere','eer','ore','oar','oor','our','ure']) if (R[g]) R[g] += R[g].split('|').map(a => '|' + a.split(',')[0] + '+ɹ,' + ((+a.split(',')[1] || 1) + 0.1)).join('');
// ...but not when that r starts a stressed syllable: a-r-ound, pa-pa-r-azzi, ca-r-eer

const RULES = []; // {g, units:[...], cost, final}
for (const [key, spec] of Object.entries(R)) {
  const [k0, next] = key.split('>');                 // 'bu>iy': only before i or y (build, buy)
  const final = k0.endsWith('$');
  const g = final ? k0.slice(0, -1) : k0;
  for (const alt of spec.split('|')) {
    const [u, c] = alt.split(',');
    RULES.push({ g, units: u.split('+'), cost: c ? +c : 1, final, next });
  }
}
const RULES_BY_FIRST = {};
for (const r of RULES) (RULES_BY_FIRST[r.g[0]] ||= []).push(r);

const SPLIT = { a: ['eɪ'], e: ['iː'], i: ['aɪ', 'iː'], o: ['əʊ'], u: ['uː', 'j+uː'] };   // move: m-o-ve, not o-e
const VOWEL = /[aeiouy]/;

// ---------- 4. tricky words (manual) ----------
// format: grapheme:unit-key  (unit-key as in SOUNDS); split digraph written V-e
export const TRICKY = {
  the: 'th:ð e:ə', a: 'a:ə', i: 'i:aɪ', to: 't:t o:uː', do: 'd:d o:uː', no: 'n:n o:əʊ', go: 'g:ɡ o:əʊ', so: 's:s o:əʊ',
  said: 's:s ai:ɛ d:d', says: 's:s ay:ɛ s:z', was: 'w:w a:ɒ s:z', one: 'o:w+ʌ ne:n', once: 'o:w+ʌ n:n ce:s',
  of: 'o:ɒ f:v', who: 'wh:h o:uː', are: 'are:ɑː', their: 'th:ð eir:eə', there: 'th:ð ere:eə', where: 'wh:w ere:eə',
  were: 'w:w ere:ɜː', have: 'h:h a:a ve:v', come: 'c:k o:ʌ me:m', some: 's:s o:ʌ me:m', done: 'd:d o:ʌ ne:n',
  could: 'c:k oul:ʊ d:d', would: 'w:w oul:ʊ d:d', should: 'sh:ʃ oul:ʊ d:d', you: 'y:j ou:uː', your: 'y:j our:ɔː',
  two: 't:t wo:uː', any: 'a:ɛ n:n y:i', many: 'm:m a:ɛ n:n y:i', friend: 'f:f r:ɹ ie:ɛ n:n d:d', people: 'p:p eo:iː p:p le:ə+l',
  does: 'd:d oe:ʌ s:z', eye: 'eye:aɪ', love: 'l:l o:ʌ ve:v', give: 'g:ɡ i:ɪ ve:v', live: 'l:l i:ɪ ve:v',
  laugh: 'l:l augh:ɑː', vehicle: 'v:v e:iː hi:ə c:k le:ə+l', vehicles: 'v:v e:iː hi:ə c:k le:ə+l s:z',
  choir: 'ch:k oi:w+aɪ r:ə', colonel: 'c:k olo:ɜː n:n e:ə l:l', sergeant: 's:s er:ɑː g:dʒ ea:ə n:n t:t', because: 'b:b e:ɪ c:k au:ɒ se:z', water: 'w:w a:ɔː t:t er:ə', again: 'a:ə g:ɡ ai:ɛ n:n',
};

// ---------- 5. DP alignment ----------
function letterFallback(ch) { return VOWEL.test(ch) ? 3 : 4; }

export function align(word, ipa) {
  const w = word.toLowerCase().replace(/[^a-z']/g, '').replace(/'/g, '');
  if (!w) return null;
  if (TRICKY[w]) return trickySegments(w);
  const U = ipaToUnits(ipa);
  const L = w.length, N = U.length;
  const onsetR = new Set();                       // indices of /r/ units that begin a stressed syllable
  for (const m of ipa.matchAll(/ɹ(?=[ˈˌ])/g)) onsetR.add(ipaToUnits(ipa.slice(0, m.index)).length);
  const memo = new Map();
  // state: i (letter), j (unit), pend (index of split 'e' or -1)
  function best(i, j, pend) {
    if (i === L) return j === N && pend < 0 ? { cost: 0, path: [] } : { cost: Infinity };
    const key = (i * 1000 + j) * 1000 + (pend + 1);   // room for words of any real length
    if (memo.has(key)) return memo.get(key);
    let res = { cost: Infinity };
    const tryMove = (cost, seg, ni, nj, np) => {
      if (cost === Infinity) return;
      const sub = best(ni, nj, np);
      if (sub.cost + cost < res.cost) res = { cost: sub.cost + cost, path: [seg, ...sub.path] };
    };
    if (i === pend) { // the silent 'e' of a split digraph
      tryMove(0, { g: 'e', units: [], splitEnd: true, i }, i + 1, j, -1);
      memo.set(key, res); return res;
    }
    for (const r of RULES_BY_FIRST[w[i]] || []) {
      const gl = r.g.length;
      if (!w.startsWith(r.g, i)) continue;
      if (pend >= 0 && i + gl > pend) continue; // can't swallow the split e
      if (r.final && i + gl !== L && !(r.g !== 'ed' && w.slice(i + gl) === 's')) continue;
      if (r.next && !r.next.includes(w[i + gl] || '')) continue;
      const n = r.units.length;
      if (U.slice(j, j + n).join('+') !== r.units.join('+')) continue;
      if (n > 1 && r.units[n - 1] === 'ɹ' && onsetR.has(j + n - 1)) continue;
      tryMove(r.cost, { g: r.g, units: r.units, i }, i + gl, j + n, pend);
    }
    // split digraph: V + consonant grapheme(s) + e
    if (pend < 0 && SPLIT[w[i]]) {
      for (const k of [i + 2, i + 3]) {
        if (k >= L || w[k] !== 'e') continue;
        const mid = w.slice(i + 1, k);
        if (VOWEL.test(mid) || (k === i + 3 && !/^(th|ch|sh|ng|ck|dg|ph|wh|st)$/.test(mid))) continue;
        const after = w.slice(k + 1);
        // a word ending, or (compounds: life·style, hope·ful·ly, home·work) a new part starting with a consonant
        const compound = after.length >= 3 && /^[bcdfghjklmnpqrstvwxz]/.test(after);
        if (!/^(|s|d|r|ly|ful|ment|ness|less|ry|n)$/.test(after) && !compound) continue;
        for (const v of SPLIT[w[i]]) {
          const us = v.split('+');
          if (U.slice(j, j + us.length).join('+') !== us.join('+')) continue;
          tryMove(compound && !/^(|s|d|r|ly|ful|ment|ness|less|ry|n)$/.test(after) ? 1.1 : 0.9, { g: w[i] + '-e', units: us, split: k, i }, i + 1, j + us.length, k);
        }
      }
    }
    // silent letter (attach later) and generic consonant+silent e
    tryMove(letterFallback(w[i]) + 1.5, { g: w[i], units: [], silent: true, i }, i + 1, j, pend);
    // mismatch fallback: letter -> any single unit
    if (j < N) tryMove(6, { g: w[i], units: [U[j]], i, guess: true }, i + 1, j + 1, pend);
    memo.set(key, res);
    return res;
  }
  const r = best(0, 0, -1);
  if (r.cost === Infinity) return null;
  return finalize(w, r.path, r.cost);
}

function finalize(w, path, cost) {
  // merge silent letters into a neighbouring grapheme (prefer previous consonant grapheme)
  const segs = [];
  for (const p of path) {
    if (p.silent) {
      const prev = segs[segs.length - 1];
      if (prev && !prev.split) { prev.g += p.g; prev.end = p.i + 1; continue; }
      segs.push({ g: p.g, units: [], start: p.i, end: p.i + 1, pendingSilent: true });
      continue;
    }
    if (p.splitEnd) continue;
    const prev = segs[segs.length - 1];
    if (prev && prev.pendingSilent) { prev.g += p.g; prev.units = p.units; prev.end = p.i + p.g.replace('-e', '').length; prev.pendingSilent = false; if (p.split) prev.split = p.split; continue; }
    segs.push({ g: p.g, units: p.units, start: p.i, end: p.i + (p.split ? 1 : p.g.length), split: p.split, guess: p.guess });
  }
  const out = segs.map(s => {
    const key = s.units.join('+');
    const [clips, label] = soundFor(s.units);
    return {
      text: s.split != null ? s.g : w.slice(s.start, s.end),
      start: s.start, end: s.end, split: s.split ?? null,
      clips, label, units: s.units, guess: !!s.guess,
    };
  });
  return { word: w, segments: softCG(out), cost, confident: !out.some(s => s.guess) };
}

// soft c and g, as the Alphabetic Code chart writes them (ci circle, cy cycle, ge gentleman, gi giraffe, gy gym):
// c /s/ or g /j/ is joined with a one-letter e, i or y after it into one group; both sounds are still said.
// A longer vowel spelling stays its own group: g·ee (refugee), c·ei (receive), c·ea (cease)
function softCG(segs) {
  const out = [];
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k], n = segs[k + 1];
    const soft = (s.text === 'c' && s.units.join('+') === 's') || (s.text === 'g' && s.units.join('+') === 'dʒ');
    if (soft && n && n.split == null && /^[eiy]$/.test(n.text) && n.units.length && n.start === s.end) {
      const units = [...s.units, ...n.units];
      out.push({ text: s.text + n.text, start: s.start, end: n.end, split: null,
                 clips: [...s.clips, ...n.clips], label: s.label + '+' + n.label, units, guess: s.guess || n.guess });
      k++;
    } else out.push(s);
  }
  return out;
}

function trickySegments(w) {
  let pos = 0; const segs = [];
  for (const part of TRICKY[w].split(' ')) {
    const [g, u] = part.split(':');
    const units = u.split('+');
    const [clips, label] = soundFor(units);
    const start = w.indexOf(g, pos);
    segs.push({ text: g, start, end: start + g.length, split: null, clips, label, units, guess: false });
    pos = start + g.length;
  }
  return { word: w, segments: segs, cost: 0, confident: true, tricky: true };
}

function soundFor(units) {
  if (!units.length) return [[], ''];
  if (units.length > 1 && units[units.length - 1] === 'ɹ' && SOUNDS[units.slice(0, -1).join('+')]) {
    const v = SOUNDS[units.slice(0, -1).join('+')]; return [[v[0]], v[1]];   // one grapheme, one sound: the linking r is not sounded separately
  }
  // zz is taught as /z/ (buzz), also in pizza and paparazzi
  // one, once: the owner's /w/ recording already glides into /u/
  const combo = { 't+s': [['z'], '/z/'], 'w+ʌ': [['w'], '/w/+/u/'] }[units.join('+')];
  if (combo) return combo;
  const whole = SOUNDS[units.join('+')];
  if (whole) return [[whole[0]], whole[1]];
  const parts = units.map(u => SOUNDS[u]).filter(Boolean);
  return [parts.map(p => p[0]), parts.map(p => p[1]).join('+')];
}

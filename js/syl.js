// Syllables (an optional display): boundaries are placed only between graphemes, never inside one.
// Pure functions, shared by the page (app.js) and the checks (tools/qc.mjs).
// (no imports: a static import could not carry the version number; align.js's ipaToUnits is passed in)

const V_CLIPS = new Set(['a','e','i','o','u','uh','ai','ee','igh','oa','oo_s','oo_l','ar','or','ur','ow','oi','eer','air','yoo','yoor','oor','ul','chu']);
const SHORT = new Set(['a','e','i','o','u']);
const ONSETS = new Set(['bl','br','cl','cr','dr','fl','fr','gl','gr','pl','pr','sc','sk','sl','sm','sn','sp','st','sw','tr','tw','thr','str','spl','spr','scr','squ','shr','sq','sch','chr','phr','wh','qu','dw','tw','kn','gn','wr']);
const VOWEL_UNITS = new Set(['a','ɛ','ɪ','ɒ','ʌ','ə','i','eɪ','iː','aɪ','əʊ','ʊ','uː','ɑː','ɔː','ɜː','aʊ','ɔɪ','eə','ʊə']);
// which segments carry a stressed vowel (a stress mark of the IPA stands between it and the vowel before);
// null when the units cannot be matched (tricky words)
export function segStress(al, ipa, ipaToUnits) {
  if (!al || !ipa || !ipaToUnits) return null;
  const units = ipaToUnits(ipa);
  if (al.segments.reduce((n, s) => n + s.units.length, 0) !== units.length) return null;
  const marks = new Set();
  for (const m of ipa.matchAll(/[ˈˌ]/g)) marks.add(ipaToUnits(ipa.slice(0, m.index)).length);
  const st = new Array(units.length).fill(false);
  let mark = false;
  for (let u = 0; u < units.length; u++) { if (marks.has(u)) mark = true; if (VOWEL_UNITS.has(units[u])) { st[u] = mark; mark = false; } }
  let u = 0;
  return al.segments.map(s => { const r = s.units.some((_, i) => st[u + i]); u += s.units.length; return r; });
}
export function syllableStarts(segs, chunks, stress) {
  const entry = { segs };
  const kind = ch => { const s = entry.segs[ch.k]; if (!s || !s.clips.length || (ch.split && ch.start !== s.start)) return 'S'; return s.clips.some(c => V_CLIPS.has(c)) ? 'V' : 'C'; };
  const ks = chunks.map(kind), starts = new Set();
  const vs = ks.map((k, i) => k === 'V' ? i : -1).filter(i => i >= 0);
  for (let n = 0; n + 1 < vs.length; n++) {
    const a = vs[n], b = vs[n + 1];
    const cons = []; for (let i = a + 1; i < b; i++) if (ks[i] === 'C') cons.push(i);
    let first;
    const sa = entry.segs[chunks[a].k], short = sa.clips.length === 1 && SHORT.has(sa.clips[0]) && sa.split == null;
    // before one consonant, a short vowel keeps it only when stressed: lem-on, but el-e-phant, de-cide
    const keeps = short && stress?.[chunks[a].k] !== false;
    const toNext = i => /^(ti|si|ci|ssi|sci|ssu|ture|tu|su)$/.test(entry.segs[chunks[i].k].text);   // -tion, -sion, -ture start a syllable
    if (!cons.length) first = b;
    else if (toNext(cons[cons.length - 1]) && cons.length === 1) first = cons[0];
    else if (cons.length === 1) {
      first = keeps || entry.segs[chunks[cons[0]].k].text === 'x' ? b : cons[0];   // lem-on, butt-er, ex-am, but ro-bot, ta-ble, el-e-phant
      if (keeps) for (let i = cons[0] + 1; i < b; i++) if (ks[i] === 'S') { first = i + 1; }
    } else {
      let j = 1;
      for (let t = 2; t <= cons.length - (short ? 1 : 0); t++) {      // after a short vowel, one consonant stays: mis-take, fan-tas-tic
        const letters = cons.slice(-t).map(i => entry.segs[chunks[i].k].text).join('');
        if (ONSETS.has(letters)) j = t;
      }
      first = cons[cons.length - j];                   // rain-bow, fan-tas-tic, but ex-tra
    }
    starts.add(chunks[first].start);
  }
  return starts;
}


// chunks: every non-split grapheme (contiguous letters, underlined) and the vowel of a split digraph;
// a split digraph's 'e' is its own chunk unless it is shared with a preceding c/g (…a-e n ge)
export function chunksOf(w, segs) {
  const covered = new Array(w.length).fill(false);
  const chunks = [];
  segs.forEach((s, k) => {
    if (s.split != null) { chunks.push({ k, start: s.start, end: s.start + 1, split: true }); covered[s.start] = true; }
    else { chunks.push({ k, start: s.start, end: s.start + s.text.length }); for (let i = s.start; i < s.start + s.text.length; i++) covered[i] = true; }
  });
  segs.forEach((s, k) => { if (s.split != null && !covered[s.split]) { chunks.push({ k, start: s.split, end: s.split + 1, split: true }); covered[s.split] = true; } });
  for (let i = 0; i < w.length; i++) if (!covered[i]) chunks.push({ k: -1, start: i, end: i + 1 });
  return chunks.sort((x, y) => x.start - y.start);
}
// syllables of a word: [{a, b, ks, ipa}] (letter range, its segments, its sound from the aligner's units)
export function syllablesOf(w, segs, al, ipa, ipaToUnits) {
  const starts = syllableStarts(segs, chunksOf(w, segs), segStress(al, ipa, ipaToUnits));
  const bounds = [0, ...[...starts].sort((x, y) => x - y), w.length];
  const out = [];
  for (let i = 0; i + 1 < bounds.length; i++) {
    const a = bounds[i], b = bounds[i + 1];
    const ks = segs.map((sg, k) => sg.start >= a && sg.start < b ? k : -1).filter(k => k >= 0);
    const sip = al ? al.segments.filter(sg => sg.start >= a && sg.start < b).flatMap(sg => sg.units).join('') : '';
    out.push({ a, b, ks, ipa: sip });
  }
  return { starts, syl: out };
}

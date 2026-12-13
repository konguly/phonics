// shared syllable logic (same rules as js/app.js syllableStarts), for building syllable recordings
import { align } from '../js/align.js';
const V_CLIPS = new Set(['a','e','i','o','u','uh','ai','ee','igh','oa','oo_s','oo_l','ar','or','ur','ow','oi','eer','air','yoo','yoor','oor','ul','chu']);
const SHORT = new Set(['a','e','i','o','u']);
const KEEP1_OLD = new Set(['baboon','mankind','hippopotamus','edinburgh','courageous','ecology','curriculum','calligraphy','collage','guerrilla','pineapple','opportunity','opportunities','morality']);
const ONSETS = new Set(['bl','br','cl','cr','dr','fl','fr','gl','gr','pl','pr','sc','sk','sl','sm','sn','sp','st','sw','tr','tw','thr','str','spl','spr','scr','squ','shr','sq','sch','chr','phr','wh','qu','kn','gn','wr']);
// stress of each vowel nucleus, in order, from the phoneme string (ˈ or ˌ just before the vowel)
function vowelStress(ipa) {
  const V = 'aeiouɑɒɔəɛɜɪʊʌæɐ', out = [];
  let i = 0;
  while (i < ipa.length) {
    if (V.includes(ipa[i])) {
      let j = i + 1; while (j < ipa.length && (V.includes(ipa[j]) || ipa[j] === 'ː') && ipa[j - 1] !== 'ː') j++;   // a long vowel ends its nucleus: uː·ə (ri-tu-al)
      out.push(i > 0 && 'ˈˌ'.includes(ipa[i - 1])); i = j;
    } else i++;
  }
  return out;
}
const SYL_FIX = { outofdate: 'out|of|date', washingup: 'wash|ing|up', wornout: 'worn|out', cyberaddict: 'cy|ber|add|ict', cyberschool: 'cy|ber|school', cybercafe: 'cy|ber|ca|fe', thunderstorm: 'thun|der|storm', snowstorm: 'snow|storm', sculpture: 'sculp|ture', sculptures: 'sculp|tures', interview: 'in|ter|view', interviews: 'in|ter|views', interviewed: 'in|ter|viewed', lifelong: 'life|long', outward: 'out|ward', outwards: 'out|wards', penguin: 'pen|guin', penguins: 'pen|guins', pipeline: 'pipe|line', pipelines: 'pipe|lines', restroom: 'rest|room', restrooms: 'rest|rooms', salesman: 'sales|man', salesmen: 'sales|men', teenage: 'teen|age', understood: 'un|der|stood', understand: 'un|der|stand', understanding: 'un|der|stand|ing', infrastructure: 'in|fra|struc|ture',
  doorstep: 'door|step', granddaughter: 'grand|daugh|ter', hairstyle: 'hair|style', hereafter: 'here|af|ter', thereafter: 'there|af|ter', moreover: 'more|o|ver', nickname: 'nick|name', outrage: 'out|rage', outright: 'out|right', overall: 'o|ver|all', overeat: 'o|ver|eat', oversleep: 'o|ver|sleep', pineapple: 'pine|app|le', preview: 'pre|view', priceless: 'price|less', software: 'soft|ware', sportsman: 'sports|man', sportswoman: 'sports|wo|man', statesman: 'states|man', underestimate: 'un|der|es|ti|mate', wardrobe: 'ward|robe', weekend: 'week|end', without: 'with|out', understandable: 'un|der|stan|da|ble', skyscraper: 'sky|scra|per', skyscrapers: 'sky|scra|pers', microscope: 'mi|cro|scope', microscopes: 'mi|cro|scopes' };
export let OLD_RULE = false; export function setOld(v) { OLD_RULE = v; }
export function syllables(word, ipa) {
  const r = align(word, ipa); if (!r) return null;
  const segs = r.segments;
  const chunks = [];
  const covered = new Array(word.length).fill(false);
  segs.forEach((s, k) => {
    if (s.split != null) { chunks.push({ k, start: s.start, split: true }); covered[s.start] = true; }
    else { chunks.push({ k, start: s.start }); for (let i = s.start; i < s.start + s.text.length; i++) covered[i] = true; }
  });
  segs.forEach((s, k) => { if (s.split != null && !covered[s.split]) { chunks.push({ k, start: s.split, split: true }); covered[s.split] = true; } });
  chunks.sort((x, y) => x.start - y.start);
  const kind = ch => { const s = segs[ch.k]; if (!s || !s.clips.length || (ch.split && ch.start !== s.start)) return 'S'; return s.clips.some(c => V_CLIPS.has(c)) ? 'V' : 'C'; };
  const ks = chunks.map(kind);
  const vs = ks.map((k, i) => k === 'V' ? i : -1).filter(i => i >= 0);
  const st = ipa ? vowelStress(ipa) : [];
  const stressed = n => st.length === vs.length ? st[n] : true;   // unknown: treat as stressed (old rule)
  let starts = [0];
  for (let n = 0; n + 1 < vs.length; n++) {
    const a = vs[n], b = vs[n + 1];
    const cons = []; for (let i = a + 1; i < b; i++) if (ks[i] === 'C') cons.push(i);
    const sa = segs[chunks[a].k], short = sa.clips.length === 1 && SHORT.has(sa.clips[0]) && sa.split == null;
    const toNext = i => (/^(ti|si|ci|ssi|sci|ssu|ture|tu|su)$/.test(segs[chunks[i].k].text) || /^(zh|sh)$/.test(segs[chunks[i].k].clips?.[0] || ''));
    let first;
    if (!cons.length) first = b;
    else if (!OLD_RULE && /^(j|s|k)$/.test(segs[chunks[b].k].clips[0])) first = b;   // ge = /j/+/i/ brings its own consonant: chang-es
    else if (toNext(cons[cons.length - 1]) && cons.length === 1) first = cons[0];
    else if (cons.length === 1 && /^x/.test(segs[chunks[cons[0]].k].text)) first = b;   // x (/ks/) stays with the vowel before it: gal-ax-y
    else if (cons.length === 1) { const keep1 = short && (OLD_RULE || stressed(n) || (!KEEP1_OLD.has(word) && !/^[ɪəɐi]/.test(sa.units?.[0] || ''))); first = keep1 ? b : cons[0]; if (keep1) for (let i = cons[0] + 1; i < b; i++) if (ks[i] === 'S') first = i + 1; }   // el-e-phant: only a stressed short vowel keeps it
    else { const keep = short && (OLD_RULE || stressed(n) || !/^[ɪəɐi]/.test(sa.units?.[0] || '')); let j = 1; for (let t = 2; t <= cons.length - (keep ? 1 : 0); t++) { const letters = cons.slice(-t).map(i => segs[chunks[i].k].text).join(''); if (ONSETS.has(letters) && (OLD_RULE || !/^(gn|kn|wr)$/.test(letters)) && (keep || t < cons.length || letters[0] !== 's') && (OLD_RULE || !(letters.endsWith('l') && b === chunks.length - 1 && segs[chunks[b].k].text === 'y' && segs[chunks[b].k].clips[0] !== 'igh'))) j = t; } first = cons[cons.length - j]; }   // an unstressed short vowel lets the whole onset go: re-treat, be-tray (but mis-take, dis-tri-bute)
    starts.push(chunks[first].start);
  }
  // syllable = letters [start, next start); its sound = units of the segments that begin inside it
  const out = [];
  const fix = SYL_FIX[word]; if (fix) { starts = [0]; let p = 0; for (const part of fix.split('|').slice(0, -1)) { p += part.length; starts.push(p); } }
  for (let i = 0; i < starts.length; i++) {
    const a = starts[i], b = i + 1 < starts.length ? starts[i + 1] : word.length;
    const units = segs.filter(s => s.start >= a && s.start < b).flatMap(s => s.units);
    out.push({ text: word.slice(a, b), start: a, ipa: units.join('') });
  }
  return out;
}

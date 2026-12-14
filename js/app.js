import { align } from './align.js?v=25';
import { BY_CLIP, BY_LABEL } from './levels.js?v=7';
import { unmuteIOS, unmuteReady } from './unmute.js?v=5';
import { kokoroPhonemes } from './kphon.js?v=4';
// config.js with the app version in its URL: a cached copy can never hold back new recordings
const { AUDIO_V = '0', PHON_V = AUDIO_V } = window.CFG || {};   // loaded by index.html before this module (no top-level await)

const $ = s => document.querySelector(s);
const AV = window.APPV || (() => { try { return localStorage.getItem('appv'); } catch { return null; } })() || '0';   // = version.txt (set by index.html)
const VOICE = 'bf_alice';
const SPEED = 0.9;
const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

let DICT = null;
const dictReady = fetch(`data/words.json?v=${AV}`).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(d => (DICT = d)).catch(e => { console.error(e); return DICT || {}; });

// ---------------- audio ----------------
// iOS: the AudioContext must be created/resumed synchronously inside a tap, and
// Web Audio is silenced by the ring/silent switch unless the session is "playback".
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
let ctx;
const bufCache = new Map();
function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

// iPhone: after the screen has been locked the old AudioContext can stay "interrupted" and play nothing.
// Drop it when the page comes back (or when a tap finds it stuck); the next tap makes a fresh one.
function resetAudio() { try { ctx?.close(); } catch {} ctx = null; bufCache.clear(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) resetAudio(); });   // even a "running" context can be mute after a lock
window.addEventListener('pageshow', e => { if (e.persisted) resetAudio(); });
let hiddenAt = 0;                                  // last resort after a long screen lock, as on the charts
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 20000) location.reload();
});
// switching pages: release this page's audio, or iPad runs out of audio contexts after a few round trips
window.addEventListener('pagehide', () => { try { speechSynthesis.cancel(); } catch {} resetAudio(); });
let speechUnlocked = false;
function unlockAudio() {           // call at the very start of every tap handler
  unmuteIOS();
  if (!speechUnlocked && 'speechSynthesis' in window) {
    speechUnlocked = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); lastSpeech = Date.now(); speechSynthesis.getVoices(); } catch {}
  }
  if (ctx && ctx.state === 'interrupted') resetAudio();
  const c = audioCtx();
  if (c.state !== 'running') c.resume();
  const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource();
  s.buffer = b; s.connect(c.destination); s.start(0);
}
const decodeBuf = b => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('decode timeout')), 3000);
  audioCtx().decodeAudioData(b, x => { clearTimeout(t); res(x); }, e => { clearTimeout(t); rej(e); });
});
async function loadBuffer(url) {
  if (bufCache.has(url)) return bufCache.get(url);
  const p = fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); })
    .then(b => decodeBuf(b.slice(0)).catch(e => { if (ctx && ctx.state === 'running') throw e; resetAudio(); audioCtx().resume(); return decodeBuf(b); }));   // only a stuck context is started over; a bad file just fails
  bufCache.set(url, p);
  p.catch(() => bufCache.delete(url));
  return p;
}
const phonemeBuffer = id => loadBuffer(`audio/phonemes/${id}.mp3?v=${PHON_V}`);
let current = null; // currently playing source
// iPhone turns other sound down for a few seconds whenever its speech voice has been used;
const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let lastSpeech = 0, booster = null;
function outNode(c) { return c.destination; }
// the first sound waits (once, at most ~0.5 s) until the page's audio is really on
async function audioReady() {
  await unmuteReady();
  const c = audioCtx();
  if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise(r => setTimeout(r, 450))]);
  if (ctx && ctx.state === 'interrupted') resetAudio();
}
// iPhone (iOS 15+) starts page sound only from a real tap, not from pressing and sliding: if the first thing done
// is a slide, the sound stays off. Say so once, instead of leaving the word lit and silent.
let hintShown = false;
function slideHint() {
  if (hintShown || !IS_IOS) return;
  setTimeout(() => { if (!hintShown && ctx && ctx.state !== 'running') { hintShown = true; setStatus('iPhone 要先「點一下」才會出聲：請先點一個字母或按「發音」，之後就可以按著滑動。'); } }, 500);
}
async function playBuffer(buf) {
  if (drag) slideHint();
  await audioReady();
  if (hintShown === true && ctx && ctx.state === 'running') { hintShown = 'done'; setStatus(''); }   // sound is on now: the hint has done its job
  return new Promise(res => {
    const c = audioCtx();
    if (c.state !== 'running') c.resume();
    const src = c.createBufferSource();
    src.buffer = buf; src.connect(outNode(c));
    let done = false; const fin = () => { if (!done) { done = true; res(); } };
    src.onended = fin; current = src; src.start();
    setTimeout(fin, buf.duration * 1000 + 400);   // never hang if onended doesn't fire
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- in-browser TTS for words that are not pre-generated ----------
let ttsPromise = null, phonemizePromise = null;
function getPhonemize() {
  phonemizePromise ||= import('../vendor/phonemizer.js').then(m => m.phonemize);
  return phonemizePromise;
}
function getTTS() {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      const { KokoroTTS } = await import('../vendor/kokoro.web.js');
      const files = {};
      const tts = await KokoroTTS.from_pretrained(MODEL_ID, {
        dtype: 'q8', device: 'wasm',
        progress_callback: p => {
          if (p.status === 'progress' && p.total) {
            files[p.file] = [p.loaded, p.total];
            const [l, t] = Object.values(files).reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
            setStatus(`第一次使用即時語音，正在下載語音模型… ${Math.round(l / t * 100)}%`, l / t);
          }
        },
      });
      return tts;
    })();
    ttsPromise.catch(() => { ttsPromise = null; });
  }
  return ttsPromise;
}
// Kokoro adds a short "uh"/breath at the start of every utterance. We synthesize the word
// after a throw-away prefix ("is …", or "a …" for words starting with s/f/th/sh) and cut the
// word out right after the prefix, exactly like tools/cutter.py does for the pre-made files.
const FRIC = new Set(['s', 'f', 'θ', 'ʃ', 'z', 'ʒ', 'v', 'ð', 'tʃ', 'dʒ']);
const STOPS = new Set(['p', 'b', 't', 'd', 'k', 'ɡ', 'tʃ', 'dʒ']);
const FRIC_END = new Set(['s', 'z', 'ʃ', 'ʒ', 'f', 'v', 'θ', 'ð', 'tʃ', 'dʒ']);
function lastUnit(ph) { const s = ph.replace(/[ˈˌː]/g, ''); return ['tʃ', 'dʒ'].includes(s.slice(-2)) ? s.slice(-2) : s.slice(-1); }
// throw-away word after the target, so the voice ends the word cleanly (no trailing "uh")
function suffixFor(ph) { return FRIC_END.has(lastUnit(ph)) ? ' pˈɒt' : ' sˈəʊ'; }
function suffixStart(pat, lu) {
  const v = runsOf(pat, '#', 8); const lastV = v.length ? v[v.length - 1][0] : pat.length;
  if (FRIC_END.has(lu)) { const g = runsOf(pat.slice(0, lastV), '\\.', 2); return g.length ? g[g.length - 1][0] + 1 : lastV; }
  const r = runsOf(pat.slice(0, lastV), 'S', 4);
  if (!r.length) return lastV;
  return r[r.length - 1][0] + (STOPS.has(lu) ? 3 : 0);
}
function firstUnit(ph) { const s = ph.replace(/[ˈˌ]/g, ''); return ['tʃ', 'dʒ'].includes(s.slice(0, 2)) ? s.slice(0, 2) : s[0]; }
function frameClasses(a, H) {
  const n = Math.floor(a.length / H); let pat = ''; const rms = [];
  for (let i = 0; i < n; i++) {
    let e = 0, dd = 0;
    for (let j = i * H; j < (i + 1) * H; j++) { e += a[j] * a[j]; if (j > i * H) { const x = a[j] - a[j - 1]; dd += x * x; } }
    const r = 10 * Math.log10(e / H + 1e-18), hf = dd / (e + 1e-12);
    rms.push(r);
    pat += hf > 1.0 && r > -60 ? 'S' : r > -35 ? '#' : r > -55 ? '+' : '.';
  }
  return { pat, rms };
}
function runsOf(pat, ch, min) { const out = []; const re = new RegExp(`${ch}{${min},}`, 'g'); let m; while ((m = re.exec(pat))) out.push([m.index, m.index + m[0].length]); return out; }
function cutWord(a, sr, fu, lu) {
  const H = Math.round(sr / 100), { pat, rms } = frameClasses(a, H);
  const voicedStart = (runsOf(pat, '#', 5)[0] || [0, 0])[0];
  if (FRIC.has(fu)) {                       // after the throw-away "ə": where its steady vowel first breaks
    let st = voicedStart;
    for (let i = voicedStart + 5; i < pat.length; i++) if ('+S.'.includes(pat[i])) { st = Math.max(0, i - 2); break; }
    return finishCut(a, sr, H, rms, st, -1, lu);
  }
  const sRuns = runsOf(pat, 'S', FRIC.has(fu) ? 2 : 4).filter(r => r[0] > voicedStart);
  let start = 0;
  if (sRuns.length) {
    const sEnd = sRuns[0][1]; start = sEnd;
    if (fu === 'h') start = Math.max(sRuns[0][0], sEnd - 6);
    else if (STOPS.has(fu)) { const g = runsOf(pat.slice(sEnd, sEnd + 18), '\\.', 2)[0]; if (g) start = sEnd + Math.max(g[0], g[1] - 4); }
  }
  return finishCut(a, sr, H, rms, start, -1, lu);
}
function finishCut(a, sr, H, rms, start, end, lu) {
  // the word ends the utterance: keep its natural release and decay (everything above -55 dB, plus 60 ms)
  if (!(end > start + 5)) { end = rms.length; while (end > start && rms[end - 1] < -55) end--; end = Math.min(rms.length, end + 6); }
  const out = a.slice(start * H, end * H);
  const fi = Math.round(sr * 0.004), fo = Math.round(sr * 0.04);
  for (let i = 0; i < fi && i < out.length; i++) out[i] *= i / fi;
  for (let i = 0; i < fo && i < out.length; i++) out[out.length - 1 - i] *= i / fo;
  let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v));
  const g = peak > 0 ? Math.min(4, 0.89 / peak) : 1;
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}
async function synthWord(phonemes) {
  const tts = await getTTS();
  setStatus('正在產生單字發音…');
  const fu = firstUnit(phonemes);
  const lu = lastUnit(phonemes);
  const prefixed = (FRIC.has(fu) ? 'ə ' : 'ˈɪs ') + phonemes;
  const { input_ids } = tts.tokenizer(prefixed, { truncation: true });
  const raw = await tts.generate_from_ids(input_ids, { voice: VOICE, speed: SPEED });
  setStatus('');
  const data = cutWord(raw.audio, raw.sampling_rate, fu, lu);
  const c = audioCtx();
  const buf = c.createBuffer(1, data.length, raw.sampling_rate);
  buf.copyToChannel(data, 0);
  return buf;
}

// ---------------- state & rendering ----------------
let entry = null; // { word, segs:[{text,label,clips,split,start}], phonemes, prerec, confident, tricky }
let wordBuf = null;
let playing = false;

function setStatus(msg, frac) {
  const el = $('#status');
  el.innerHTML = '';
  if (!msg) return;
  el.append(msg);
  if (frac != null) { const b = document.createElement('span'); b.className = 'bar'; b.innerHTML = `<i style="width:${Math.round(frac * 100)}%"></i>`; el.append(b); }
}

function fromCompact(w, d) {
  return {
    word: w, phonemes: d.p, prerec: true, confident: !!d.c, tricky: !!d.t,
    segs: d.s.map(([text, label, clips, split, start]) => ({ text, label, clips, split, start })),
  };
}

// splits of ~215,000 more words (no recordings), in small files by their first two letters
const shardCache = new Map();
async function shardEntry(w) {
  const key = w.slice(0, 2);
  if (!shardCache.has(key)) shardCache.set(key, fetch(`data/w/${key}.json?v=${AV}`).then(r => r.ok ? r.json() : {}).catch(() => ({})));
  return (await shardCache.get(key))[w] || null;
}
function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

let lookupSeq = 0;
async function lookup(raw) {
  const w = raw.toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // fiancé -> fiance, café -> cafe
    .replace(/[’']/g, '').replace(/[^a-z]/g, '');
  if (!w) return;
  const my = ++lookupSeq;                          // a newer lookup wins; an older, slower one is dropped
  stop();
  setStatus('');
  const shardP = shardEntry(w).catch(() => null);  // fetched at the same time as the word list
  await dictReady;
  if (my !== lookupSeq) return;
  wordBuf = null;
  const shardHit = DICT?.[w] ? null : await shardP;
  if (my !== lookupSeq) return;
  if (DICT?.[w]) {
    entry = fromCompact(w, DICT[w]);
  } else if (shardHit) {
    entry = fromCompact(w, shardHit); entry.prerec = false;
  } else {
    setStatus('分析發音中…');
    let ph;
    try {
      const phonemize = await withTimeout(getPhonemize(), 8000);
      ph = await withTimeout(kokoroPhonemes(phonemize, w), 8000);
    } catch (e) {
      console.error(e);
      if (my !== lookupSeq) return;
      setStatus('這個字不在字庫裡，而這個裝置無法即時分析，請換一個字試試。'); $('#card').hidden = true; return;
    }
    if (my !== lookupSeq) return;
    const r = align(w, ph);
    setStatus('');
    if (!r) { setStatus('抱歉，這個字無法拆解，請確認拼字。'); $('#card').hidden = true; return; }
    entry = { word: w, phonemes: ph, prerec: false, confident: r.confident, tricky: !!r.tricky,
      segs: r.segments.map(s => ({ text: s.text, label: s.label, clips: s.clips, split: s.split, start: s.start })) };
  }
  render();
  history.replaceState(null, '', `#${w}`);
  // warm up audio
  entry.segs.forEach(s => s.clips.forEach(c => phonemeBuffer(c).catch(() => {})));
  if (entry.prerec && useKokoro()) loadBuffer(`audio/words/${w}.mp3?v=${AUDIO_V}`).catch(() => {});
}

// ---- syllables (optional display): boundaries are placed only between graphemes, never inside one ----
const V_CLIPS = new Set(['a','e','i','o','u','uh','ai','ee','igh','oa','oo_s','oo_l','ar','or','ur','ow','oi','eer','air','yoo','yoor','oor','ul','chu']);
const SHORT = new Set(['a','e','i','o','u']);
// words where the full-short-vowel rule (when-ev-er) splits worse than the old one (ba-boon, mo-ral-i-ty)
const KEEP1_OLD = new Set(['baboon','mankind','hippopotamus','edinburgh','courageous','ecology','curriculum','calligraphy','collage','guerrilla','pineapple','opportunity','opportunities','morality']);
const ONSETS = new Set(['bl','br','cl','cr','dr','fl','fr','gl','gr','pl','pr','sc','sk','sl','sm','sn','sp','st','sw','tr','tw','thr','str','spl','spr','scr','squ','shr','sq','sch','chr','phr','wh','qu','tw','kn','gn','wr']);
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
  doorstep: 'door|step', granddaughter: 'grand|daugh|ter', hairstyle: 'hair|style', hereafter: 'here|af|ter', thereafter: 'there|af|ter', moreover: 'more|o|ver', nickname: 'nick|name', outrage: 'out|rage', outright: 'out|right', overall: 'o|ver|all', overeat: 'o|ver|eat', oversleep: 'o|ver|sleep', pineapple: 'pine|app|le', preview: 'pre|view', priceless: 'price|less', software: 'soft|ware', sportsman: 'sports|man', sportswoman: 'sports|wo|man', statesman: 'states|man', underestimate: 'un|der|es|ti|mate', wardrobe: 'ward|robe', weekend: 'week|end', without: 'with|out', understandable: 'un|der|stan|da|ble', skyscraper: 'sky|scra|per', skyscrapers: 'sky|scra|pers', microscope: 'mi|cro|scope', microscopes: 'mi|cro|scopes' };   // hand-set where the rules split badly
function syllableStarts(chunks) {
  const fix = SYL_FIX[entry.word];
  if (fix) { const pos = []; let p = 0; for (const part of fix.split('|').slice(0, -1)) { p += part.length; pos.push(p); } return new Set(pos); }   // letter positions, like the rule below
  const kind = ch => { const s = entry.segs[ch.k]; if (!s || !s.clips.length || (ch.split && ch.start !== s.start)) return 'S'; return s.clips.some(c => V_CLIPS.has(c)) ? 'V' : 'C'; };
  const ks = chunks.map(kind), starts = new Set();
  const vs = ks.map((k, i) => k === 'V' ? i : -1).filter(i => i >= 0);
  const st = entry.phonemes ? vowelStress(entry.phonemes) : [];
  const stressed = n => st.length === vs.length ? st[n] : true;   // unknown: treat as stressed (old rule)
  let al = null; try { al = entry.phonemes ? align(entry.word, entry.phonemes) : null; } catch {}
  const unitsAt = start => al?.segments.find(g => g.start === start)?.units || [];   // the aligner's IPA for a segment
  for (let n = 0; n + 1 < vs.length; n++) {
    const a = vs[n], b = vs[n + 1];
    const cons = []; for (let i = a + 1; i < b; i++) if (ks[i] === 'C') cons.push(i);
    let first;
    const sa = entry.segs[chunks[a].k], short = sa.clips.length === 1 && SHORT.has(sa.clips[0]) && sa.split == null;
    const toNext = i => (/^(ti|si|ci|ssi|sci|ssu|ture|tu|su)$/.test(entry.segs[chunks[i].k].text) || /^(zh|sh)$/.test(entry.segs[chunks[i].k].clips?.[0] || ''));   // -tion, -sion, -ture start a syllable, as does any lone /zh/ or /sh/ (trea·sure, o·cean)
    if (!cons.length) first = b;
    else if (/^(j|s|k)$/.test(entry.segs[chunks[b].k].clips[0])) first = b;   // the next vowel brings its own consonant (ge = /j/+/i/): chang-es, or-ang-es
    else if (toNext(cons[cons.length - 1]) && cons.length === 1) first = cons[0];
    else if (cons.length === 1 && /^x/.test(entry.segs[chunks[cons[0]].k].text)) first = b;   // x (/ks/) never starts a syllable inside a word: gal-ax-y, tax-i, ex-it
    else if (cons.length === 1) {
      const keep1 = short && (stressed(n) || (!KEEP1_OLD.has(entry.word) && !/^[ɪəɐi]/.test(unitsAt(sa.start)[0] || '')));   // a full short vowel keeps it too: when-ev-er
      first = keep1 ? b : cons[0];   // el-e-phant, tel-e-vi-sion: only a stressed short vowel keeps it                     // lem-on, butt-er, but ro-bot, ta-ble
      if (keep1) for (let i = cons[0] + 1; i < b; i++) if (ks[i] === 'S') { first = i + 1; }
    } else {
      // after a stressed or full short vowel, one consonant stays: mis-take, fan-tas-tic, mag-net-ic;
      // an unstressed reduced one (ɪ ə) lets the whole onset go: re-treat, de-cline, di-plo-ma (but dis-tri-bute, pub-lic-ly)
      const keep = short && (stressed(n) || !/^[ɪəɐi]/.test(unitsAt(sa.start)[0] || ''));
      let j = 1;
      for (let t = 2; t <= cons.length - (keep ? 1 : 0); t++) {
        const letters = cons.slice(-t).map(i => entry.segs[chunks[i].k].text).join('');
        if (ONSETS.has(letters) && !/^(gn|kn|wr)$/.test(letters) && (keep || t < cons.length || letters[0] !== 's')
            && !(letters.endsWith('l') && b === chunks.length - 1 && entry.segs[chunks[b].k].text === 'y' && entry.segs[chunks[b].k].clips[0] !== 'igh')) j = t;
      }
      first = cons[cons.length - j];                   // rain-bow, fan-tas-tic, but ex-tra
    }
    starts.add(chunks[first].start);
  }
  return starts;
}

// the Level (Floppy's Phonics stage colour) of a grapheme with its sound, as on the Alphabetic Code chart
function levelOf(sg) {
  const g = sg.split != null && !sg.text.includes('-') ? sg.text + '-e' : sg.text;
  if (/^[cg][eiy]/.test(g) && sg.clips.length > 1) return 'Y';   // soft c / g groups: ci, cy, ge, gi, gy (Level 5)
  return BY_CLIP[g + '|' + sg.clips.join('+')] || BY_LABEL[g + '|' + sg.label] || '';
}

function render() {
  const w = entry.word;
  const box = $('#word');
  box.innerHTML = '';
  // chunks: every non-split grapheme (contiguous letters, underlined) and the vowel of a split digraph;
  // a split digraph's 'e' is its own chunk unless it is shared with a preceding c/g (…a-e n ge)
  const covered = new Array(w.length).fill(false);
  const chunks = [];
  entry.segs.forEach((s, k) => {
    if (s.split != null) { chunks.push({ k, start: s.start, end: s.start + 1, split: true }); covered[s.start] = true; }
    else { chunks.push({ k, start: s.start, end: s.start + s.text.length }); for (let i = s.start; i < s.start + s.text.length; i++) covered[i] = true; }
  });
  entry.segs.forEach((s, k) => { if (s.split != null && !covered[s.split]) { chunks.push({ k, start: s.split, end: s.split + 1, split: true }); covered[s.split] = true; } });
  for (let i = 0; i < w.length; i++) if (!covered[i]) chunks.push({ k: -1, start: i, end: i + 1 });
  chunks.sort((x, y) => x.start - y.start);

  let sylStarts = new Set();
  try { sylStarts = syllableStarts(chunks); } catch {}
  // syllables: letter ranges, their segments and their sound (IPA from the aligner's units)
  entry.syl = [];
  try {
    const bounds = [0, ...[...sylStarts].sort((a, b) => a - b), w.length];
    const al = entry.phonemes ? align(w, entry.phonemes) : null;
    for (let i = 0; i + 1 < bounds.length; i++) {
      const a = bounds[i], b = bounds[i + 1];
      const ks = entry.segs.map((sg, k) => sg.start >= a && sg.start < b ? k : -1).filter(k => k >= 0);
      const ipa = al ? al.segments.filter(sg => sg.start >= a && sg.start < b).flatMap(sg => sg.units).join('') : '';
      entry.syl.push({ a, b, ks, ipa });
    }
  } catch { entry.syl = []; }
  const letterEl = new Array(w.length);
  const segEls = entry.segs.map(() => []);
  for (const ch of chunks) {
    const s = entry.segs[ch.k];
    const el = document.createElement('span');
    const lv = s ? levelOf(s) : '';
    el.className = 'chunk' + (ch.split ? ' split' : '') + (s && !s.clips.length ? ' silent' : '') + (sylStarts.has(ch.start) ? ' syl' : '') + (lv ? ' lv-' + lv : '');
    el.dataset.seg = ch.k;
    el.innerHTML = '<span class="letters"></span><span class="bar"></span><span class="lab"></span>';
    const L = el.querySelector('.letters');
    for (let i = ch.start; i < ch.end; i++) { const sp = document.createElement('span'); sp.className = 'l'; sp.textContent = w[i]; L.append(sp); letterEl[i] = sp; }
    if (s) {
      if (!ch.split || ch.start === s.start) el.querySelector('.lab').textContent = s.split != null ? `${s.text} ${s.label}` : s.label;
      segEls[ch.k].push(el);
    }
    box.append(el);
  }
  // the shared 'e' of a split digraph lights as a single letter
  entry.segs.forEach((s, k) => {
    if (s.split != null && !segEls[k].some(el => el.contains(letterEl[s.split]))) segEls[k].push(letterEl[s.split]);
  });
  entry.segEls = segEls;
  entry.letterEl = letterEl;
  // arcs for split digraphs
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('arcs');
  box.append(svg);
  entry.arcEls = entry.segs.map(() => null);
  requestAnimationFrame(layoutWord);
  $('#card').hidden = false;
  $('#help').hidden = true;
  const note = [];
  if (entry.tricky) note.push('<span class="tag">Tricky word</span>常用但拼法特殊的字，需特別記住');
  if (!entry.confident) note.push('<span class="warn">⚠ 這個字的拆法可能不完全符合規則，僅供參考</span>');
  if (useKokoro() && !entry.prerec) note.push(IS_MOBILE ? '此字的整字發音使用裝置內建的英式語音' : '此字的整字發音由瀏覽器即時產生');
  $('#note').innerHTML = note.join('　');
}

// top of the visible glyph (not of the font box), measured with the same font
const _cv = document.createElement('canvas').getContext('2d');
function glyphTop(span) {
  // the baseline, measured exactly with a zero-size probe placed on it
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  span.append(probe);
  const baseline = probe.getBoundingClientRect().top;
  probe.remove();
  const cs = getComputedStyle(span);
  _cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const m = _cv.measureText(span.textContent || 'x');
  return baseline - (m.actualBoundingBoxAscent ?? parseFloat(cs.fontSize) * 0.5);
}
// long words: shrink the letters until the whole word fits the card (no cut-off, no scrolling)
function fitWord() {
  const box = $('#word'), stage = $('#stage'); if (!box || !stage) return;
  box.style.fontSize = '';
  const avail = stage.clientWidth - 12, need = box.scrollWidth;
  if (need > avail) {
    const fs = parseFloat(getComputedStyle(box).fontSize);
    box.style.fontSize = Math.max(24, Math.floor(fs * avail / need)) + 'px';
  }
}
function layoutWord() { fitWord(); const svg = document.querySelector('svg.arcs'); if (svg && entry) drawArcs(svg); }

function drawArcs(svg) {
  const box = $('#word');
  const br = box.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${br.width} ${br.height}`);
  svg.innerHTML = '';
  const fs = parseFloat(getComputedStyle(box).fontSize);
  entry.segs.forEach((s, k) => {
    if (s.split == null) return;
    const A = entry.letterEl[s.start], B = entry.letterEl[s.split];
    const a = A.getBoundingClientRect(), b = B.getBoundingClientRect();
    const x1 = a.left + a.width / 2 - br.left, x2 = b.left + b.width / 2 - br.left;
    // ends just above the two letters; the top just clears the tallest letter in between
    const endY = Math.min(glyphTop(A), glyphTop(B)) - br.top - fs * 0.11;
    let tallest = endY + fs * 0.11;
    for (let i = s.start + 1; i < s.split; i++) tallest = Math.min(tallest, glyphTop(entry.letterEl[i]) - br.top);
    const peakY = Math.min(endY - fs * 0.3, tallest - fs * 0.12);
    const h = (endY - peakY) / 0.75;                  // a cubic with both controls at y-h peaks at y-0.75h
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', `M ${x1} ${endY} C ${x1} ${endY - h}, ${x2} ${endY - h}, ${x2} ${endY}`);
    p.setAttribute('stroke-width', Math.max(4, fs * 0.06));
    const lv = levelOf(s); if (lv) p.classList.add('lv-' + lv);
    svg.append(p);
    entry.arcEls[k] = p;
  });
}
window.addEventListener('resize', () => { if (entry) layoutWord(); });
// the arcs follow the letters' real shapes, so draw them again once the web font has loaded
document.fonts?.ready.then(() => { if (entry) layoutWord(); });
document.fonts?.addEventListener?.('loadingdone', () => { if (entry) layoutWord(); });

function light(k, on) {
  (entry.segEls[k] || []).forEach(e => e.classList.toggle('lit', on));
  entry.arcEls?.[k]?.classList.toggle('lit', on);
}
function lightAll(on) { entry.segs.forEach((_, k) => light(k, on)); }

// iPhone/iPad (and other phones) cannot run the 90 MB voice model: use the device's own British voice there
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const SPEECH = { speech: true };
// The whole word is spoken by the device's own British female voice (chosen in Settings, remembered).
// 'kokoro' = the pre-recorded / in-browser AI voice, kept as an option.
const FEMALE_GB = ['Serena', 'Kate', 'Stephanie', 'Martha', 'Sonia', 'Libby', 'Maisie', 'Abbi', 'Bella', 'Hollie', 'Olivia', 'Mia', 'Hazel', 'Susan', 'Google UK English Female', 'Fiona'];
// iPhone Safari offers only these novelty voices besides Daniel; usable but robotic
const ROBOT_F = ['Shelley', 'Sandy', 'Flo', 'Grandma'], ROBOT_M = ['Rocko', 'Eddy', 'Reed', 'Grandpa'];
const has = (list, v) => list.some(n => v.name.includes(n));
const MALE_GB = ['Daniel', 'Arthur', 'Oliver', 'Jamie', 'George', 'Ryan', 'Thomas', 'Alfie', 'Elliot', 'Ethan', 'Noah', 'Google UK English Male'];
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } }
// Only female voices are offered (never a male voice, even if nothing extra was downloaded):
// British female voices first; if a device has none, a female English voice of another accent.
const OTHER_F = ['Moira', 'Karen', 'Tessa', 'Samantha', 'Catherine', 'Veena', 'Zira', 'Aria', 'Jenny', 'Ava', 'Allison', 'Victoria', 'Google US English'];
function gbVoices() {
  if (!('speechSynthesis' in window)) return [];
  let all = []; try { all = speechSynthesis.getVoices() || []; } catch {}
  const rank = v => {
    const f = FEMALE_GB.findIndex(n => v.name.includes(n));
    const quality = /Enhanced|Premium|Natural|Online|高品質|增強/i.test(v.name + ' ' + v.voiceURI) ? 0 : 1;
    return (f >= 0 ? 0 : 1) * 100 + quality * 50 + (f >= 0 ? f : 40);
  };
  const gb = all.filter(v => /^en[-_]GB/i.test(v.lang) && (has(FEMALE_GB, v) || has(ROBOT_F, v))).sort((a, b) => rank(a) - rank(b));
  if (gb.length) return gb;
  const other = all.filter(v => /^en/i.test(v.lang) && has(OTHER_F, v));
  if (other.length) return other;
  // Android names its voices "English United Kingdom" and the like: use a British voice not known to be male
  return all.filter(v => /^en[-_]GB/i.test(v.lang) && !has(MALE_GB, v) && !has(ROBOT_M, v));
}
function chosenVoice() {
  const vs = gbVoices(), want = store('wordVoice');
  return vs.find(v => v.voiceURI === want) || vs[0] || null;
}
// no natural British female voice here (e.g. iPhone Safari, which does not hand Kate/Serena to web pages):
// default to the recorded Kokoro voice
const goodFemale = () => gbVoices().some(v => has(FEMALE_GB, v) && /^en[-_]GB/i.test(v.lang));
const useKokoro = () => { const w = store('wordVoice'); return w === 'kokoro' || (!w && !goodFemale()); };
async function getWordBuffer() {
  if (wordBuf) return wordBuf;
  // no British voice on this device: use the recording where there is one, rather than an American voice
  if (!useKokoro() && gbVoices().length) wordBuf = SPEECH;
  else if (entry.prerec) wordBuf = await loadBuffer(`audio/words/${entry.word}.mp3?v=${AUDIO_V}`);
  else if (IS_MOBILE || !entry.phonemes) wordBuf = SPEECH;
  else {
    try { wordBuf = await withTimeout(synthWord(entry.phonemes), 120000); }
    catch (e) { console.error(e); setStatus(''); wordBuf = SPEECH; }
  }
  return wordBuf;
}
// iPhone loads its voice list late; without a voice set it falls back to its default British voice (Daniel, male)
function voicesReady(ms = 1500) {
  return new Promise(res => {
    if (speechSynthesis.getVoices().length) return res();
    const t = setTimeout(res, ms);
    speechSynthesis.addEventListener?.('voiceschanged', () => { clearTimeout(t); res(); }, { once: true });
  });
}
async function speakWord(word) {
  if (!('speechSynthesis' in window)) return;
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  speechSynthesis.cancel();
  await voicesReady();
  if (busy) await new Promise(r => setTimeout(r, 60));   // Safari drops the chosen voice when speaking right after cancel
  return new Promise(res => {
    const u = new SpeechSynthesisUtterance(word);
    const v = chosenVoice();
    if (!v) return res();   // no female voice on this device: stay silent rather than use a male one
    u.voice = v; u.lang = v.lang;
    u.rate = 0.85;
    showVoice(v);
    let done = false; const fin = () => { lastSpeech = Date.now(); if (!done) { done = true; res(); } };
    u.onend = fin; u.onerror = fin;
    lastSpeech = Date.now(); speechSynthesis.speak(u);
    setTimeout(fin, 4000);
  });
}
function showVoice(v) {
  const n = $('#voiceNote'); if (!n || useKokoro()) return;
  n.textContent = v ? `目前使用：${v.name}｜找到的英國腔語音：${gbVoices().map(x => x.name + (/enhanced|premium/i.test(x.voiceURI) ? '★' : '')).join('、')}` : '找不到英國腔語音，正在用系統預設聲音。';
}
// Settings: the voice menu
function fillVoiceMenu() {
  const sel = $('#voice'); if (!sel) return;
  const vs = gbVoices(), want = store('wordVoice');
  sel.innerHTML = '';
  for (const v of vs) {
    const named = has(FEMALE_GB, v) || has(ROBOT_F, v) || has(OTHER_F, v);
    const tag = has(ROBOT_F, v) ? '（女聲・機器音）' : !named ? '（英國腔）' : /^en[-_]GB/i.test(v.lang) ? '（英國女聲）' : '（女聲・非英國腔）';
    const o = new Option(v.name + tag, v.voiceURI);
    sel.append(o);
  }
  sel.append(new Option('AI 英國女聲 Kokoro（常用字預錄）', 'kokoro'));
  const cur = useKokoro() ? 'kokoro' : (chosenVoice()?.voiceURI || 'kokoro');
  sel.value = cur;
  if (!('speechSynthesis' in window)) $('#voiceNote').textContent = '常用字用錄好的英國女聲。這個瀏覽器沒有系統語音，字庫外的字沒有整字聲音；用 Chrome 開啟就有。';
  else if (useKokoro()) $('#voiceNote').textContent = '常用字用錄好的英國女聲；字庫外的字改用：' + (chosenVoice()?.name || '系統預設聲音');
  else if (vs.length) showVoice(chosenVoice());
  else $('#voiceNote').textContent = '這個裝置沒有可用的英文女聲，字庫外的字會沒有整字聲音。可在系統設定中下載：iPhone：設定 → 輔助使用 → 語音內容 → 聲音 → 英文；Android：設定 → 系統 → 語言 → 文字轉語音 → 安裝語音資料 → 英文（英國）。';
}
// always fill it: in-app browsers (LINE, Facebook…) on Android may have no speechSynthesis, and the menu was left empty
function safeFill() { try { fillVoiceMenu(); } catch (e) { console.error(e); const sel = $('#voice'); if (sel && !sel.options.length) { sel.append(new Option('AI 英國女聲 Kokoro（常用字預錄）', 'kokoro')); sel.value = 'kokoro'; } } }
safeFill();
try { if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', safeFill); } catch {}
function playWord(wb) { return wb === SPEECH ? speakWord(entry.word) : playBuffer(wb); }

let runId = 0;
function stop() {
  runId++;
  try { current?.stop(); } catch {}
  try { if ('speechSynthesis' in window && speechSynthesis.speaking) speechSynthesis.cancel(); } catch {}
  current = null;
  if (entry?.segEls) lightAll(false);
  playing = false; $('#play').disabled = false;
}

async function playAll() {
  unlockAudio();
  if (!entry) return;
  stop();
  const my = ++runId;
  playing = true; $('#play').disabled = true;
  const gap = +$('#gap').value;
  try {
    const wordP = getWordBuffer().catch(e => { console.error(e); return null; }); // may download model
    const bufs = await Promise.all(entry.segs.map(s => Promise.all(s.clips.map(phonemeBuffer))));
    if (my !== runId) return;
    await sleep(150);
    if (my !== runId) return;
    for (let k = 0; k < entry.segs.length; k++) {
      if (!bufs[k].length) continue; // silent letters
      light(k, true);
      for (const b of bufs[k]) { await playBuffer(b); if (my !== runId) return; }
      await sleep(Math.min(250, gap / 2));
      if (my !== runId) return;
      light(k, false);
      await sleep(gap - Math.min(250, gap / 2));
      if (my !== runId) return;
    }
    const wb = await wordP;
    if (my !== runId) return;
    if (!wb) { setStatus('整字發音產生失敗（此裝置可能無法執行語音模型），音素發音仍可使用。'); return; }
    lightAll(true);
    await playWord(wb);
    await sleep(500);
    if (my === runId) lightAll(false);
  } catch (e) {
    console.error(e); setStatus('發音載入失敗，請檢查網路後再試一次。');
  } finally {
    if (my === runId) { playing = false; $('#play').disabled = false; }
  }
}

// a syllable said on its own (recorded with the same British voice); otherwise its phonemes run together
let sylMap = null;
const getSylMap = () => (sylMap ||= fetch(`data/syl.json?v=${AV}`).then(r => r.json()).catch(() => ({})));
async function playSyllable(i) {
  unlockAudio();
  const sy = entry.syl[i]; if (!sy) return;
  stop(); const my = ++runId; playing = true;
  sy.ks.forEach(k => light(k, true));
  try {
    const id = (await getSylMap())[sy.ipa];
    if (id != null) await playBuffer(await loadBuffer(`audio/syl/${id}.mp3?v=${AUDIO_V}`));
    else for (const k of sy.ks) for (const c of entry.segs[k].clips) { if (my !== runId) return; await playBuffer(await phonemeBuffer(c)); }
    await sleep(250);
  } catch (e) { console.error(e); }
  finally { if (my === runId) { lightAll(false); playing = false; } }
}

async function playSegment(k) {
  unlockAudio();
  const s = entry.segs[k];
  if (!s.clips.length) return;
  stop();
  const my = ++runId;
  light(k, true);
  try {
    const bufs = await Promise.all(s.clips.map(phonemeBuffer));
    for (const b of bufs) { if (my !== runId) return; await playBuffer(b); }
    await sleep(150);
  } catch (e) { console.error(e); }
  finally { if (my === runId) light(k, false); }
}

async function playWordOnly(keepLit) {
  unlockAudio();
  if (!entry) return;
  stop(); const my = ++runId; playing = true;
  if (keepLit === true) lightAll(true);             // after a swipe: stay lit until the word has been said
  try {
    // after a swipe (not a tap for iPhone) the system voice is not allowed to start: use the recording if there is one
    let b = await getWordBuffer();
    if (b === SPEECH && keepLit === true && IS_IOS && entry.prerec) b = await loadBuffer(`audio/words/${entry.word}.mp3?v=${AUDIO_V}`);
    lightAll(true);
    if (sylTestOn()) setStatus(b === SPEECH ? '整字：系統語音（沒有錄音檔）' : entry.prerec ? `整字錄音檔：words/${entry.word}.mp3` : '整字：瀏覽器即時合成（沒有錄音檔）');
    await playWord(b); await sleep(300);
  }
  catch (e) { console.error(e); setStatus('發音載入失敗，請再試一次。'); }
  finally { if (my === runId) { lightAll(false); playing = false; } }
}

// ---------------- UI wiring ----------------
$('#search').addEventListener('submit', e => {
  e.preventDefault(); unlockAudio(); lookup($('#q').value);
  $('#q').select();                       // stay in the box: typing the next word replaces this one
});
// tapping / clicking the box clears it, ready for the next word (the word shown below stays)
$('#q').addEventListener('pointerdown', () => { $('#q').value = ''; });   // every tap / click clears the box (wanted by the owner)
$('#play').addEventListener('click', playAll);
$('#playWord').addEventListener('click', playWordOnly);
$('#gap').addEventListener('input', e => { $('#gapv').textContent = (e.target.value / 1000).toFixed(2) + ' 秒'; });
$('#voice')?.addEventListener('change', e => { store('wordVoice', e.target.value); wordBuf = null; unlockAudio(); if (entry) playWordOnly(); });
$('#showLabels').addEventListener('change', e => $('#word').classList.toggle('hide-labels', !e.target.checked));
// Level colours (as on the phoneme chart): off by default, remembered
{ const on = store('colorLv') === '1'; $('#colorLv').checked = on; $('#card').classList.toggle('color-lv', on); }
$('#colorLv').addEventListener('change', e => { store('colorLv', e.target.checked ? '1' : '0'); $('#card').classList.toggle('color-lv', e.target.checked); });
// syllable marks: off by default, remembered
{ const on = store('showSyl') === '1'; $('#showSyl').checked = on; $('#word').classList.toggle('show-syl', on); }
$('#showSyl').addEventListener('change', e => { store('showSyl', e.target.checked ? '1' : '0'); $('#word').classList.toggle('show-syl', e.target.checked); if (entry) requestAnimationFrame(layoutWord); });
// syllable test mode (for checking the syllable recordings): only offered while the syllable marks are on
const sylTestOn = () => $('#showSyl').checked && $('#sylTest').checked;
{ $('#sylTest').checked = store('sylTest') === '1'; $('#sylTestRow').hidden = !$('#showSyl').checked; }
$('#showSyl').addEventListener('change', e => { $('#sylTestRow').hidden = !e.target.checked; });
$('#sylTest').addEventListener('change', e => store('sylTest', e.target.checked ? '1' : '0'));
document.addEventListener('keydown', e => {
  const q = $('#q'), inBox = document.activeElement === q;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;                              // settings: space ticks a box, letters pick from a list
  const onBtn = t instanceof Element && t.closest('button, summary') && (/^[a-zA-Z]$/.test(e.key) || e.key === 'Backspace');
  // a pressed button (發音 / 只念整字) or the 設定 header keeps focus, but letters still start the next word
  if (!inBox && !onBtn && t instanceof Element && t.closest('input, select, textarea, button, summary, details.opts, a')) return;
  // space plays the word (in the box too, while it still holds the word just looked up)
  if (e.key === ' ' && entry && (!inBox || q.value.trim().toLowerCase() === entry.word)) { e.preventDefault(); playAll(); return; }
  if (inBox) return;
  if (/^[a-zA-Z]$/.test(e.key)) {          // typing anywhere starts a new word in the box
    e.preventDefault(); q.value = e.key; q.focus(); q.setSelectionRange(1, 1);
  } else if (e.key === 'Backspace' || e.key === 'Enter') { q.focus(); q.select(); if (e.key === 'Backspace') e.preventDefault(); }
});

// ---------------- pointing with a finger ----------------
// touch / press on a letter group plays its sound; sliding slowly plays each group in turn;
// a quick swipe across the word plays the whole word when the finger lifts.
const FAST_MS = 130;
let drag = null;
function segAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('.chunk');
  if (!el || !$('#word').contains(el)) return null;
  const k = +el.dataset.seg; return k >= 0 ? k : null;
}
function onPoint(e) {
  if (!drag || !entry) return;
  const k = segAt(e.clientX, e.clientY);
  if (k == null || k === drag.last) return;
  const now = performance.now();
  if (drag.last != null && now - drag.lastT < FAST_MS) drag.fast = true;
  clearTimeout(drag.timer); drag.pending = null;
  drag.last = k; drag.lastT = now; drag.seen.add(k);
  if (drag.fast) {                                  // a swipe: no single sounds; the groups passed stay lit
    if (!drag.swiping) { drag.swiping = true; stop(); drag.seen.forEach(j => light(j, true)); }
    light(k, true); return;
  }
  stop(); lightAll(false); light(k, true);          // the light follows the finger at once
  // wait a moment before sounding it: if the finger is already on the next group, it is a swipe
  drag.pending = k;
  drag.timer = setTimeout(() => { if (drag && drag.pending === k && !drag.fast) { drag.pending = null; playSegment(k); } }, FAST_MS);
}
const wordBox = $('#word');
wordBox.addEventListener('pointerdown', e => {
  if (!entry) return;
  unlockAudio();
  if (sylTestOn() && entry.syl?.length) {           // test mode: one tap plays the whole syllable under the finger
    const k = segAt(e.clientX, e.clientY); if (k == null) return;
    const i = entry.syl.findIndex(sy => sy.ks.includes(k)); if (i < 0) return;
    drag = null; playSyllable(i);
    getSylMap().then(m => { $('#status').textContent = `音節 ${i + 1}：/${entry.syl[i].ipa}/ · 錄音檔 ${m[entry.syl[i].ipa] ?? '（無，改念音素）'}`; });
    return;
  }
  drag = { last: null, lastT: 0, fast: false, seen: new Set(), timer: 0, pending: null };
  try { wordBox.setPointerCapture(e.pointerId); } catch {}
  onPoint(e);
});
wordBox.addEventListener('pointermove', onPoint);
// iOS 14 lets sound (above all the system voice) start only inside touchend, not pointerup: a finger's
// action is kept here and run from touchend (or a moment later if touchend does not come)
let afterTouch = null;
const runAfterTouch = () => { const f = afterTouch; afterTouch = null; if (f) { clearTimeout(f.t); unlockAudio(); f(); } };
function endPoint(e) {
  if (!drag) return;
  if (e && e.pointerType === 'touch' && !afterTouch) {
    const go = () => endPoint0(); afterTouch = go; go.t = setTimeout(runAfterTouch, 350); return;
  }
  endPoint0();
}
function endPoint0() {
  if (!drag) return;
  if (drag.fast || drag.seen.size > 1) slideHint();
  const d = drag; drag = null;
  clearTimeout(d.timer);
  const groups = entry.segs.filter(s => s.clips.length).length;
  // with syllable marks on: a swipe over one syllable says that syllable; over two or more, the whole word
  if (d.fast && wordBox.classList.contains('show-syl') && entry.syl?.length > 1) {
    const touched = new Set([...d.seen].map(k => entry.syl.findIndex(sy => sy.ks.includes(k))).filter(i => i >= 0));
    if (touched.size === 1) { playSyllable([...touched][0]); return; }
    if (touched.size > 1) { playWordOnly(true); return; }
  }
  if (d.fast && d.seen.size >= Math.max(2, Math.ceil(groups * 0.5))) playWordOnly(true);
  else if (d.fast) lightAll(false);
  else if (d.pending != null) playSegment(d.pending);   // a quick tap: sound it now
}
wordBox.addEventListener('pointerup', endPoint);
wordBox.addEventListener('pointercancel', endPoint);
// iOS 14: pointer events do not count as a tap for starting sound, touchend does; after a swipe the word
// would otherwise wait on a paused audio context and stay silent
wordBox.addEventListener('touchend', () => { if (afterTouch) runAfterTouch(); else unlockAudio(); }, { passive: true });
wordBox.addEventListener('touchcancel', () => runAfterTouch(), { passive: true });

const hashWord = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };
window.addEventListener('hashchange', () => { const h = hashWord(); if (h && h !== entry?.word) { $('#q').value = h; lookup(h); } });
const initial = hashWord();
if (initial) { $('#q').value = initial; lookup(initial); }
window.APP_READY = true;

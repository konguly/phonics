import { align } from './align.js';
import { kokoroPhonemes } from './kphon.js';

const $ = s => document.querySelector(s);
const VOICE = 'bf_emma';
const SPEED = 0.9;
const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

let DICT = null;
const dictReady = fetch('data/words.json').then(r => r.json()).then(d => (DICT = d));

// ---------------- audio ----------------
let ctx;
const bufCache = new Map();
function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
async function loadBuffer(url) {
  if (bufCache.has(url)) return bufCache.get(url);
  const p = fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); })
    .then(b => audioCtx().decodeAudioData(b));
  bufCache.set(url, p);
  p.catch(() => bufCache.delete(url));
  return p;
}
const phonemeBuffer = id => loadBuffer(`audio/phonemes/${id}.mp3`);
let current = null; // currently playing source
function playBuffer(buf) {
  return new Promise(res => {
    const c = audioCtx();
    const src = c.createBufferSource();
    src.buffer = buf; src.connect(c.destination);
    src.onended = res; current = src; src.start();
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
async function synthWord(phonemes) {
  const tts = await getTTS();
  setStatus('正在產生單字發音…');
  const { input_ids } = tts.tokenizer(phonemes, { truncation: true });
  const raw = await tts.generate_from_ids(input_ids, { voice: VOICE, speed: SPEED });
  setStatus('');
  const data = trimSilence(raw.audio, raw.sampling_rate);
  const c = audioCtx();
  const buf = c.createBuffer(1, data.length, raw.sampling_rate);
  buf.copyToChannel(data, 0);
  return buf;
}
function trimSilence(a, sr) {
  const thr = 0.01; let s = 0, e = a.length - 1;
  while (s < a.length && Math.abs(a[s]) < thr) s++;
  while (e > s && Math.abs(a[e]) < thr) e--;
  s = Math.max(0, s - Math.round(sr * 0.04)); e = Math.min(a.length, e + Math.round(sr * 0.08));
  const out = a.slice(s, e);
  let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v));
  const g = peak > 0 ? Math.min(3, 0.9 / peak) : 1;
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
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

async function lookup(raw) {
  const w = raw.toLowerCase().trim().replace(/[’']/g, '').replace(/[^a-z]/g, '');
  if (!w) return;
  stop();
  setStatus('');
  await dictReady;
  wordBuf = null;
  if (DICT[w]) {
    entry = fromCompact(w, DICT[w]);
  } else {
    setStatus('分析發音中…');
    const phonemize = await getPhonemize();
    const ph = await kokoroPhonemes(phonemize, w);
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
  if (entry.prerec) loadBuffer(`audio/words/${w}.mp3`).catch(() => {});
}

function render() {
  const w = entry.word;
  const box = $('#word');
  box.innerHTML = '';
  // letter -> segment index
  const owner = new Array(w.length).fill(-1);
  entry.segs.forEach((s, k) => {
    if (s.split != null) { owner[s.start] = k; owner[s.split] = k; }
    else for (let i = s.start; i < s.start + s.text.length; i++) owner[i] = k;
  });
  // chunks = runs of letters with the same owner
  const chunks = [];
  for (let i = 0; i < w.length; i++) {
    const last = chunks[chunks.length - 1];
    if (last && last.seg === owner[i] && entry.segs[owner[i]]?.split == null) last.text += w[i];
    else chunks.push({ seg: owner[i], text: w[i], pos: i });
  }
  const segEls = entry.segs.map(() => []);
  for (const ch of chunks) {
    const s = entry.segs[ch.seg];
    const el = document.createElement('span');
    el.className = 'chunk';
    el.innerHTML = `<span class="letters"></span><span class="bar"></span><span class="lab"></span>`;
    el.querySelector('.letters').textContent = ch.text;
    if (s) {
      if (s.split != null) el.classList.add('split');
      if (!s.clips.length) el.classList.add('silent');
      const isLabelHolder = s.split == null || ch.pos === s.start;
      if (isLabelHolder) el.querySelector('.lab').textContent = s.split != null ? `${s.text} ${s.label}` : s.label;
      el.addEventListener('click', () => playSegment(ch.seg));
      segEls[ch.seg].push(el);
    }
    box.append(el);
  }
  entry.segEls = segEls;
  // arcs for split digraphs
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('arcs');
  box.append(svg);
  entry.arcEls = entry.segs.map(() => null);
  requestAnimationFrame(() => drawArcs(svg));
  $('#card').hidden = false;
  $('#help').hidden = true;
  const note = [];
  if (entry.tricky) note.push('<span class="tag">Tricky word</span>常用但拼法特殊的字，需特別記住');
  if (!entry.confident) note.push('<span class="warn">⚠ 這個字的拆法可能不完全符合規則，僅供參考</span>');
  if (!entry.prerec) note.push('此字的整字發音由瀏覽器即時產生');
  $('#note').innerHTML = note.join('　');
}

function drawArcs(svg) {
  const box = $('#word');
  const br = box.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${br.width} ${br.height}`);
  svg.innerHTML = '';
  entry.segs.forEach((s, k) => {
    if (s.split == null) return;
    const [a, b] = entry.segEls[k].map(e => e.querySelector('.letters').getBoundingClientRect());
    if (!a || !b) return;
    const x1 = a.left + a.width / 2 - br.left, x2 = b.left + b.width / 2 - br.left;
    const y = a.top - br.top - a.height * 0.02;
    const h = Math.max(br.height * 0.16, (x2 - x1) * 0.28);
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', `M ${x1} ${y} C ${x1} ${y - h}, ${x2} ${y - h}, ${x2} ${y}`);
    p.setAttribute('stroke-width', Math.max(4, br.height * 0.03));
    svg.append(p);
    entry.arcEls[k] = p;
  });
}
window.addEventListener('resize', () => { const svg = document.querySelector('svg.arcs'); if (svg && entry) drawArcs(svg); });

function light(k, on) {
  (entry.segEls[k] || []).forEach(e => e.classList.toggle('lit', on));
  entry.arcEls?.[k]?.classList.toggle('lit', on);
}
function lightAll(on) { entry.segs.forEach((_, k) => light(k, on)); }

async function getWordBuffer() {
  if (wordBuf) return wordBuf;
  wordBuf = entry.prerec ? await loadBuffer(`audio/words/${entry.word}.mp3`) : await synthWord(entry.phonemes);
  return wordBuf;
}

let runId = 0;
function stop() {
  runId++;
  try { current?.stop(); } catch {}
  if (entry?.segEls) lightAll(false);
  playing = false; $('#play').disabled = false;
}

async function playAll() {
  if (!entry) return;
  stop();
  const my = ++runId;
  playing = true; $('#play').disabled = true;
  const gap = +$('#gap').value;
  try {
    const wordP = getWordBuffer(); // prepare in parallel (may download model)
    const bufs = await Promise.all(entry.segs.map(s => Promise.all(s.clips.map(phonemeBuffer))));
    const wb = await wordP;
    if (my !== runId) return;
    await sleep(150);
    for (let k = 0; k < entry.segs.length; k++) {
      if (!bufs[k].length) continue; // silent letters
      light(k, true);
      for (const b of bufs[k]) { await playBuffer(b); if (my !== runId) return; }
      await sleep(Math.min(250, gap / 2));
      light(k, false);
      await sleep(gap - Math.min(250, gap / 2));
      if (my !== runId) return;
    }
    lightAll(true);
    await playBuffer(wb);
    await sleep(500);
    if (my === runId) lightAll(false);
  } catch (e) {
    console.error(e); setStatus('發音載入失敗，請檢查網路後再試一次。');
  } finally {
    if (my === runId) { playing = false; $('#play').disabled = false; }
  }
}

async function playSegment(k) {
  if (playing) return;
  const s = entry.segs[k];
  if (!s.clips.length) return;
  light(k, true);
  for (const c of s.clips) await playBuffer(await phonemeBuffer(c));
  await sleep(150); light(k, false);
}

async function playWordOnly() {
  if (!entry || playing) return;
  stop(); const my = ++runId; playing = true;
  try { const b = await getWordBuffer(); lightAll(true); await playBuffer(b); await sleep(300); }
  catch (e) { console.error(e); setStatus('發音載入失敗，請再試一次。'); }
  finally { if (my === runId) { lightAll(false); playing = false; } }
}

// ---------------- UI wiring ----------------
$('#search').addEventListener('submit', e => { e.preventDefault(); audioCtx(); lookup($('#q').value); $('#q').blur(); });
$('#play').addEventListener('click', playAll);
$('#playWord').addEventListener('click', playWordOnly);
$('#gap').addEventListener('input', e => { $('#gapv').textContent = (e.target.value / 1000).toFixed(2) + ' 秒'; });
$('#showLabels').addEventListener('change', e => $('#word').classList.toggle('hide-labels', !e.target.checked));
document.addEventListener('keydown', e => { if (e.key === ' ' && document.activeElement !== $('#q') && entry) { e.preventDefault(); playAll(); } });

window.addEventListener('hashchange', () => { const h = decodeURIComponent(location.hash.slice(1)); if (h && h !== entry?.word) { $('#q').value = h; lookup(h); } });
const initial = decodeURIComponent(location.hash.slice(1));
if (initial) { $('#q').value = initial; lookup(initial); }

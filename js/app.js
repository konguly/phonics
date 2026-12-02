// Every module is loaded with the same ?v= as this file (= version.txt), so one version bump updates them all.
const AV = new URL(import.meta.url).searchParams.get('v') || '0';
const [{ align, ipaToUnits }, { BY_CLIP, BY_LABEL }, { kokoroPhonemes }, { chunksOf, syllablesOf }, A] = await Promise.all([
  import(`./align.js?v=${AV}`), import(`./levels.js?v=${AV}`), import(`./kphon.js?v=${AV}`), import(`./syl.js?v=${AV}`), import(`./audio.js?v=${AV}`),
]);

const $ = s => document.querySelector(s);
const VOICE = 'bf_alice';
const SPEED = 0.9;
const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const { sleep, store, IS_MOBILE } = A;

// the dictionary of ~9,100 words with recordings; if it fails to load, lookups still work from the
// shards and the in-browser analysis, and the next lookup tries the dictionary again
let DICT = null, dictP = null;
function loadDict() {
  return (dictP ||= fetch(`data/words.json?v=${AV}`)
    .then(r => { if (!r.ok) throw new Error(`words.json ${r.status}`); return r.json(); })
    .then(d => (DICT = d))
    .catch(e => { console.error(e); dictP = null; return null; }));
}
loadDict();

const phonemeBuffer = id => A.loadBuffer(`audio/phonemes/${id}.mp3?v=${AV}`);
const wordUrl = w => `audio/words/${w}.mp3?v=${AV}`;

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
function lastUnit(ph) { const s = ph.replace(/[ˈˌː]/g, ''); return ['tʃ', 'dʒ'].includes(s.slice(-2)) ? s.slice(-2) : s.slice(-1); }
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
  const c = A.audioCtx();
  const buf = c.createBuffer(1, data.length, raw.sampling_rate);
  buf.copyToChannel(data, 0);
  return buf;
}
// ---------------- state & rendering ----------------
let entry = null; // { word, segs:[{text,label,clips,split,start}], phonemes, prerec, confident, tricky }
let wordBuf = null;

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
  if (!shardCache.has(key)) {
    const p = fetch(`data/w/${key}.json?v=${AV}`).then(r => r.ok ? r.json() : {});
    shardCache.set(key, p);
    p.catch(() => shardCache.delete(key));          // offline for a moment: try again next time
  }
  try { return (await shardCache.get(key))[w] || null; } catch { return null; }
}
function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

let lookupId = 0;   // a newer lookup wins, even if an older one finishes later
async function lookup(raw) {
  const w = raw.toLowerCase().trim().replace(/[’']/g, '').replace(/[^a-z]/g, '');
  if (!w) return;
  const my = ++lookupId;
  stop();
  setStatus('');
  const dict = await loadDict();
  if (my !== lookupId) return;
  const hit = dict?.[w];
  const shardHit = hit ? null : await shardEntry(w);
  if (my !== lookupId) return;
  let next;
  if (hit) {
    next = fromCompact(w, hit);
  } else if (shardHit) {
    next = fromCompact(w, shardHit); next.prerec = false;
  } else {
    setStatus('分析發音中…');
    let ph;
    try {
      const phonemize = await withTimeout(getPhonemize(), 8000);
      ph = await withTimeout(kokoroPhonemes(phonemize, w), 8000);
    } catch (e) {
      console.error(e);
      if (my !== lookupId) return;
      setStatus(dict ? '這個字不在字庫裡，而這個裝置無法即時分析，請換一個字試試。' : '字庫載入失敗，請檢查網路後再試一次。');
      $('#card').hidden = true; entry = null; return;
    }
    if (my !== lookupId) return;
    const r = align(w, ph);
    setStatus('');
    if (!r) { setStatus('抱歉，這個字無法拆解，請確認拼字。'); $('#card').hidden = true; entry = null; return; }
    next = { word: w, phonemes: ph, prerec: false, confident: r.confident, tricky: !!r.tricky,
      segs: r.segments.map(s => ({ text: s.text, label: s.label, clips: s.clips, split: s.split, start: s.start })) };
  }
  stop();
  entry = next; wordBuf = null;
  render();
  history.replaceState(null, '', `#${w}`);
  // warm up audio
  entry.segs.forEach(s => s.clips.forEach(c => phonemeBuffer(c).catch(() => {})));
  if (entry.prerec && A.useKokoro()) A.loadBuffer(wordUrl(w)).catch(() => {});
}

// the Level (Floppy's Phonics stage colour) of a grapheme with its sound, as on the Alphabetic Code chart
function levelOf(sg) {
  const g = sg.split != null && !sg.text.includes('-') ? sg.text + '-e' : sg.text;
  return BY_CLIP[g + '|' + sg.clips.join('+')] || BY_LABEL[g + '|' + sg.label] || '';
}

function render() {
  const w = entry.word;
  const box = $('#word');
  box.innerHTML = '';
  const chunks = chunksOf(w, entry.segs);
  const al = entry.phonemes ? align(w, entry.phonemes) : null;
  let sylStarts = new Set();
  entry.syl = [];
  try { ({ starts: sylStarts, syl: entry.syl } = syllablesOf(w, entry.segs, al, entry.phonemes, ipaToUnits)); } catch (e) { console.error(e); }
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
  if (A.useKokoro() && !entry.prerec) note.push(IS_MOBILE ? '此字的整字發音使用裝置內建的英式語音' : '此字的整字發音由瀏覽器即時產生');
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
    const A_ = entry.letterEl[s.start], B_ = entry.letterEl[s.split];
    const a = A_.getBoundingClientRect(), b = B_.getBoundingClientRect();
    const x1 = a.left + a.width / 2 - br.left, x2 = b.left + b.width / 2 - br.left;
    // ends just above the two letters; the top just clears the tallest letter in between
    const endY = Math.min(glyphTop(A_), glyphTop(B_)) - br.top - fs * 0.11;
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

// ---------------- the whole word ----------------
// The whole word is spoken by the device's own British female voice (chosen in Settings, remembered).
// 'kokoro' = the pre-recorded / in-browser AI voice, kept as an option.
// iPhone/iPad (and other phones) cannot run the 90 MB voice model: they use the device's voice for unrecorded words.
const SPEECH = { speech: true };
async function getWordBuffer() {
  if (wordBuf) return wordBuf;
  const w = entry;
  let b;
  // a device voice that was chosen (or found) is used; otherwise the recording where there is one, rather than an American voice
  if (!A.useKokoro() && A.chosenVoice()) b = SPEECH;
  else if (w.prerec) b = await A.loadBuffer(wordUrl(w.word));
  else if (IS_MOBILE || !w.phonemes) b = SPEECH;
  else {
    try { b = await withTimeout(synthWord(w.phonemes), 120000); }
    catch (e) { console.error(e); setStatus(''); b = SPEECH; }
  }
  if (w === entry) wordBuf = b;
  return b;
}
function showVoice(v) {
  const n = $('#voiceNote'); if (!n || A.useKokoro()) return;
  n.textContent = v ? `目前使用：${v.name}｜找到的英國腔語音：${A.gbVoices().map(x => x.name + (/enhanced|premium/i.test(x.voiceURI) ? '★' : '')).join('、')}` : '找不到英國腔語音，正在用系統預設聲音。';
}
const NO_VOICE = '這台裝置找不到可用的英國女聲，這個字無法唸出整字。可在「設定 → 整字聲音」選擇裝置上的其他語音。';
// plays the whole word; false when it could not be said
async function playWord(wb) {
  if (wb !== SPEECH) { await A.playBuffer(wb); return true; }
  const v = await A.speak(entry.word);
  if (v) { showVoice(v); if ($('#status').textContent === NO_VOICE) setStatus(''); } else setStatus(NO_VOICE);
  return !!v;
}
// Settings: the voice menu
function fillVoiceMenu() {
  const sel = $('#voice'); if (!sel) return;
  const vs = A.gbVoices(), unk = A.unknownGbVoices();
  sel.innerHTML = '';
  for (const v of vs) {
    const tag = A.isRobot(v) ? '（女聲・機器音）' : /^en[-_]GB/i.test(v.lang) ? '（英國女聲）' : '（女聲・非英國腔）';
    sel.append(new Option(v.name + tag, v.voiceURI));
  }
  for (const v of unk) sel.append(new Option(v.name + '（英國腔・裝置未標示男女聲）', v.voiceURI));
  sel.append(new Option('AI 英國女聲 Kokoro（常用字預錄）', 'kokoro'));
  sel.value = A.useKokoro() ? 'kokoro' : (A.chosenVoice()?.voiceURI || 'kokoro');
  if (A.useKokoro()) $('#voiceNote').textContent = '常用字用錄好的英國女聲；字庫外的字改用：' + (A.chosenVoice()?.name || '（無可用的女聲：' + A.NO_VOICE_HELP + '）');
  else if (vs.length || unk.length) showVoice(A.chosenVoice());
  else $('#voiceNote').textContent = '這個裝置沒有英國腔語音。' + A.NO_VOICE_HELP;
}
if ('speechSynthesis' in window) { fillVoiceMenu(); speechSynthesis.addEventListener?.('voiceschanged', fillVoiceMenu); }

let runId = 0;
function stop() {
  runId++;
  A.stopSound();
  if (entry?.segEls) lightAll(false);
  $('#play').disabled = false;
}

async function playAll() {
  A.unlockAudio();
  if (!entry) return;
  stop();
  const my = ++runId;
  $('#play').disabled = true;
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
      for (const b of bufs[k]) { await A.playBuffer(b); if (my !== runId) return; }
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
    if (my === runId) $('#play').disabled = false;
  }
}

// a syllable said on its own (recorded with the same British voice); otherwise its phonemes run together
let sylMap = null;
const getSylMap = () => (sylMap ||= fetch(`data/syl.json?v=${AV}`).then(r => r.json()).catch(() => { sylMap = null; return {}; }));
async function playSyllable(i) {
  A.unlockAudio();
  const sy = entry.syl[i]; if (!sy) return;
  stop(); const my = ++runId;
  sy.ks.forEach(k => light(k, true));
  try {
    const id = (await getSylMap())[sy.ipa];
    if (id != null) await A.playBuffer(await A.loadBuffer(`audio/syl/${id}.mp3?v=${AV}`));
    else for (const k of sy.ks) for (const c of entry.segs[k].clips) { if (my !== runId) return; await A.playBuffer(await phonemeBuffer(c)); }
    await sleep(250);
  } catch (e) { console.error(e); }
  finally { if (my === runId) lightAll(false); }
}

async function playSegment(k) {
  A.unlockAudio();
  const s = entry.segs[k];
  if (!s.clips.length) return;
  stop();
  const my = ++runId;
  light(k, true);
  try {
    const bufs = await Promise.all(s.clips.map(phonemeBuffer));
    for (const b of bufs) { if (my !== runId) return; await A.playBuffer(b); }
    await sleep(150);
  } catch (e) { console.error(e); setStatus('發音載入失敗，請再試一次。'); }
  finally { if (my === runId) light(k, false); }
}

async function playWordOnly(keepLit) {
  A.unlockAudio();
  if (!entry) return;
  stop(); const my = ++runId;
  if (keepLit === true) lightAll(true);             // after a swipe: stay lit until the word has been said
  try { const b = await getWordBuffer(); if (my !== runId) return; lightAll(true); await playWord(b); await sleep(300); }
  catch (e) { console.error(e); setStatus('發音載入失敗，請再試一次。'); }
  finally { if (my === runId) lightAll(false); }
}

// ---------------- UI wiring ----------------
const q = $('#q');
$('#search').addEventListener('submit', e => {
  e.preventDefault(); A.unlockAudio(); lookup(q.value);
  q.select();                             // stay in the box: typing the next word replaces this one
});
// a finger tap on the box clears it, ready for the next word (the word shown below stays);
// a mouse click only places the cursor, so a typo can be corrected
q.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') q.value = ''; });
$('#play').addEventListener('click', playAll);
$('#playWord').addEventListener('click', playWordOnly);
$('#gap').addEventListener('input', e => { $('#gapv').textContent = (e.target.value / 1000).toFixed(2) + ' 秒'; });
$('#voice')?.addEventListener('change', e => { store('wordVoice', e.target.value); wordBuf = null; A.unlockAudio(); fillVoiceMenu(); if (entry) playWordOnly(); });
$('#showLabels').addEventListener('change', e => $('#word').classList.toggle('hide-labels', !e.target.checked));
// Level colours (as on the phoneme chart): off by default, remembered
{ const on = store('colorLv') === '1'; $('#colorLv').checked = on; $('#card').classList.toggle('color-lv', on); }
$('#colorLv').addEventListener('change', e => { store('colorLv', e.target.checked ? '1' : '0'); $('#card').classList.toggle('color-lv', e.target.checked); });
// syllable marks: off by default, remembered
{ const on = store('showSyl') === '1'; $('#showSyl').checked = on; $('#word').classList.toggle('show-syl', on); }
$('#showSyl').addEventListener('change', e => { store('showSyl', e.target.checked ? '1' : '0'); $('#word').classList.toggle('show-syl', e.target.checked); if (entry) requestAnimationFrame(layoutWord); });
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target, inBox = t === q;
  // the settings (checkboxes, slider, voice menu, "設定") keep their own keys
  if (!inBox && t.closest?.('input, select, textarea, summary, [contenteditable]')) return;
  const onButton = !inBox && !!t.closest?.('button');
  // space plays the word (in the box too, while it still holds the word just looked up); on a button it presses the button
  if (e.key === ' ' && entry && !onButton && (!inBox || q.value.trim().toLowerCase() === entry.word)) { e.preventDefault(); playAll(); return; }
  if (inBox) return;
  if (/^[a-zA-Z]$/.test(e.key)) {          // typing anywhere starts a new word in the box
    e.preventDefault(); q.value = e.key; q.focus(); q.setSelectionRange(1, 1);
  } else if (e.key === 'Backspace' || (e.key === 'Enter' && !onButton)) { q.focus(); q.select(); if (e.key === 'Backspace') e.preventDefault(); }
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
  A.unlockAudio();
  drag = { last: null, lastT: 0, fast: false, seen: new Set(), timer: 0, pending: null };
  try { wordBox.setPointerCapture(e.pointerId); } catch {}
  onPoint(e);
});
wordBox.addEventListener('pointermove', onPoint);
function endPoint() {
  if (!drag) return;
  const d = drag; drag = null;
  clearTimeout(d.timer);
  if (!entry) return;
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

// the word in the address (…/phonics/#knight); a malformed address is ignored rather than stopping the page
function hashWord() { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } }
window.addEventListener('hashchange', () => { const h = hashWord(); if (h && h !== entry?.word) { q.value = h; lookup(h); } });
const initial = hashWord();
if (initial) { q.value = initial; lookup(initial); }

// Sound for every page: phoneme / word recordings through Web Audio, and the device's British female voice.
// One copy, imported by app.js, sounds.js and alphabetic.js.

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } }

export const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const IS_ANDROID = /Android/i.test(navigator.userAgent);

// ---------------- iPhone / iPad: keep the page on the media channel ----------------
// iPhone/iPad play Web Audio (our phoneme clips) only through the "ambient" channel, which the
// silent / mute setting turns off, while speech and <audio> elements still play. Keeping a silent
// <audio> element playing moves the page to the media channel, so the phonemes are heard too.
// After the screen has been locked, the old element and audio session can stay dead: make new ones.
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
let silentEl = null;
function freshSilent() {
  const a = document.createElement('audio');
  a.src = 'audio/silence.wav'; a.loop = true; a.preload = 'auto';
  a.setAttribute('playsinline', ''); a.setAttribute('x-webkit-airplay', 'deny');
  return a;
}
function unmuteIOS() {
  try {
    if (navigator.audioSession) { navigator.audioSession.type = 'auto'; navigator.audioSession.type = 'playback'; }
    if (!silentEl || silentEl.paused) { try { silentEl?.pause(); } catch {} silentEl = freshSilent(); }
    silentEl.play().catch(() => {});
  } catch {}
}

// ---------------- Web Audio ----------------
// iOS: the AudioContext must be created/resumed synchronously inside a tap.
let ctx = null, current = null;
const bufCache = new Map();
export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}
// iPhone: after the screen has been locked the old AudioContext can stay "interrupted" and play nothing.
// Drop it when the page comes back (or when a tap finds it stuck); the next tap makes a fresh one.
export function resetAudio() { try { ctx?.close(); } catch {} ctx = null; current = null; bufCache.clear(); }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { try { silentEl?.pause(); } catch {} silentEl = null; }
  else if (ctx) resetAudio();                     // even a "running" context can be mute after a lock
});
window.addEventListener('pageshow', e => { if (e.persisted) { silentEl = null; resetAudio(); } });
// switching pages: release this page's audio, or iPad runs out of audio contexts after a few round trips
window.addEventListener('pagehide', () => {
  try { speechSynthesis.cancel(); } catch {}
  try { silentEl?.pause(); silentEl?.removeAttribute('src'); silentEl?.load(); } catch {}
  silentEl = null; resetAudio();
});

let speechUnlocked = false;
export function unlockAudio() {          // call at the very start of every tap handler
  unmuteIOS();
  if (!speechUnlocked && 'speechSynthesis' in window) {
    speechUnlocked = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); speechSynthesis.getVoices(); } catch {}
  }
  if (ctx && ctx.state === 'interrupted') resetAudio();
  const c = audioCtx();
  if (c.state !== 'running') c.resume();
  const s = c.createBufferSource();
  s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0);
}

const decodeBuf = b => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('decode timeout')), 3000);
  audioCtx().decodeAudioData(b, x => { clearTimeout(t); res(x); }, e => { clearTimeout(t); rej(e || new Error('decode failed')); });
});
export function loadBuffer(url) {
  if (bufCache.has(url)) return bufCache.get(url);
  const p = fetch(url).then(r => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.arrayBuffer(); })
    .then(b => decodeBuf(b.slice(0)).catch(e => {
      // only a decode that hangs means a stuck context: start over once. A broken file just fails,
      // without closing the context that may be playing the other sounds of this word.
      if (e?.message !== 'decode timeout') throw e;
      resetAudio(); audioCtx().resume(); return decodeBuf(b);
    }));
  bufCache.set(url, p);
  p.catch(() => { if (bufCache.get(url) === p) bufCache.delete(url); });
  return p;
}
export function playBuffer(buf) {
  return new Promise(res => {
    const c = audioCtx();
    if (c.state !== 'running') c.resume();
    const src = c.createBufferSource();
    src.buffer = buf; src.connect(c.destination);
    let done = false; const fin = () => { if (!done) { done = true; res(); } };
    src.onended = fin; current = src; src.start();
    setTimeout(fin, buf.duration * 1000 + 400);   // never hang if onended doesn't fire
  });
}
export function stopSound() {
  try { current?.stop(); } catch {}
  current = null;
  try { if ('speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel(); } catch {}
}

// last resort, the same as switching pages: back from a screen lock of 20 s or more, reload the page (keeps its scroll)
export function reloadAfterLongLock() {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 20000) { try { sessionStorage.setItem('reloadY:' + location.pathname, String(scrollY)); } catch {} location.reload(); }
  });
  try { const k = 'reloadY:' + location.pathname, y = sessionStorage.getItem(k); if (y) { sessionStorage.removeItem(k); requestAnimationFrame(() => scrollTo(0, +y)); } } catch {}
}

// ---------------- the device's voice for whole words ----------------
// Only female voices are chosen automatically (never a male voice): British female voices first;
// if a device has none, a female English voice of another accent.
// Voices whose gender the device does not say (Android: "English United Kingdom") are listed in
// Settings so they can be picked by hand, but are never chosen on their own.
const FEMALE_GB = ['Serena', 'Kate', 'Stephanie', 'Martha', 'Sonia', 'Libby', 'Maisie', 'Abbi', 'Bella', 'Hollie', 'Olivia', 'Mia', 'Hazel', 'Susan', 'Google UK English Female', 'Fiona'];
// iPhone Safari offers only these novelty voices besides Daniel; usable but robotic
const ROBOT_F = ['Shelley', 'Sandy', 'Flo', 'Grandma'];
const MALE = ['Daniel', 'Arthur', 'Oliver', 'Jamie', 'George', 'Ryan', 'Thomas', 'Alfie', 'Elliot', 'Ethan', 'Noah', 'Google UK English Male',
  'Rocko', 'Eddy', 'Reed', 'Grandpa', 'Fred', 'Albert', 'Ralph', 'Junior', 'Rishi', 'Aaron', 'Gordon', 'Lee', 'Alex', 'Tom', 'Guy', 'David', 'Mark', 'James', 'Brian'];
const OTHER_F = ['Moira', 'Karen', 'Tessa', 'Samantha', 'Catherine', 'Veena', 'Zira', 'Aria', 'Jenny', 'Ava', 'Allison', 'Victoria', 'Google US English'];
const has = (list, v) => list.some(n => v.name.includes(n));
const isGB = v => /^en[-_]GB/i.test(v.lang);
const allVoices = () => ('speechSynthesis' in window ? speechSynthesis.getVoices() : []);
export const isRobot = v => has(ROBOT_F, v);

// voices that may be chosen automatically, best first
export function gbVoices() {
  const all = allVoices();
  const rank = v => {
    const f = FEMALE_GB.findIndex(n => v.name.includes(n));
    const quality = /Enhanced|Premium|Natural|Online|高品質|增強/i.test(v.name + ' ' + v.voiceURI) ? 0 : 1;
    return (f >= 0 ? 0 : 1) * 100 + quality * 50 + (f >= 0 ? f : 40);
  };
  const gb = all.filter(v => isGB(v) && (has(FEMALE_GB, v) || has(ROBOT_F, v))).sort((a, b) => rank(a) - rank(b));
  if (gb.length) return gb;
  return all.filter(v => /^en/i.test(v.lang) && has(OTHER_F, v));
}
// British voices whose gender is not known (offered in Settings only)
export function unknownGbVoices() {
  return allVoices().filter(v => isGB(v) && !has(FEMALE_GB, v) && !has(ROBOT_F, v) && !has(MALE, v));
}
export function chosenVoice() {
  const auto = gbVoices(), want = store('wordVoice');
  return [...auto, ...unknownGbVoices()].find(v => v.voiceURI === want) || auto[0] || null;
}
// no natural British female voice here (e.g. iPhone Safari, which does not hand Kate/Serena to web pages):
// default to the recorded Kokoro voice
const goodFemale = () => gbVoices().some(v => has(FEMALE_GB, v) && isGB(v));
export function useKokoro() { const w = store('wordVoice'); return w === 'kokoro' || (!w && !goodFemale()); }

// iPhone loads its voice list late; without a voice set it falls back to its default British voice (Daniel, male)
function voicesReady(ms = 1500) {
  return new Promise(res => {
    if (allVoices().length) return res();
    const t = setTimeout(res, ms);
    speechSynthesis.addEventListener?.('voiceschanged', () => { clearTimeout(t); res(); }, { once: true });
  });
}
// says the text with the chosen voice; resolves to the voice used, or null when there is no voice to use
export async function speak(text) {
  if (!('speechSynthesis' in window)) return null;
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  speechSynthesis.cancel();
  await voicesReady();
  if (busy) await sleep(60);   // Safari drops the chosen voice when speaking right after cancel
  return new Promise(res => {
    const v = chosenVoice();
    if (!v) return res(null);   // no female voice on this device: stay silent rather than use a male one
    const u = new SpeechSynthesisUtterance(text);
    u.voice = v; u.lang = v.lang; u.rate = 0.85;
    let done = false; const fin = () => { if (!done) { done = true; res(v); } };
    u.onend = fin; u.onerror = fin;
    speechSynthesis.speak(u);
    setTimeout(fin, 4000);
  });
}
export const NO_VOICE_HELP = IS_ANDROID
  ? 'Android：到系統「設定」搜尋「文字轉語音」，安裝英文（英國）語音資料後重新開啟此頁，再到「設定 → 整字聲音」選擇。'
  : IS_MOBILE
    ? 'iPhone／iPad：設定 → 輔助使用 → 語音內容 → 聲音 → 英文，下載英國腔女聲。'
    : '請在電腦的語音設定中安裝英文（英國）女聲，例如 Windows 的 Hazel、Mac 的 Serena 或 Kate；Chrome 另有 Google UK English Female。';

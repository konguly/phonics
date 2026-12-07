// iPhone/iPad play Web Audio (our phoneme clips) only through the "ambient" channel, which the
// silent / mute setting turns off, while speech and <audio> elements still play. Keeping a silent
// <audio> element playing moves the page to the media channel, so the phonemes are heard too.
// After the screen has been locked, the old element and audio session can stay dead: make new ones.
let el = null;
function fresh() {
  const a = document.createElement('audio');
  a.src = 'audio/silence.wav'; a.loop = true; a.preload = 'auto';
  a.setAttribute('playsinline', ''); a.setAttribute('x-webkit-airplay', 'deny');
  return a;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { try { el?.pause(); } catch {} el = null; }
});
window.addEventListener('pageshow', e => { if (e.persisted) el = null; });
window.addEventListener('pagehide', () => { try { el?.pause(); el?.removeAttribute('src'); el?.load(); } catch {} el = null; });
// the silent element must already be playing when a sound starts, or (silent switch on) that sound is lost:
// the first swipe or tap after opening the page was silent. Load it at once, and let sounds wait for it.
const IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (IOS) try { el = fresh(); el.load(); } catch {}
export function unmuteReady(ms = 450) {
  if (!IOS || !el) return Promise.resolve();
  if (!el.paused && el.currentTime > 0) return Promise.resolve();
  return new Promise(r => { const t = setTimeout(r, ms); el.addEventListener('playing', () => { clearTimeout(t); setTimeout(r, 60); }, { once: true }); });
}
export function unmuteIOS() {
  try {
    if (navigator.audioSession) { navigator.audioSession.type = 'auto'; navigator.audioSession.type = 'playback'; }
    if (!el) el = fresh();
    else if (el.paused && el.currentTime > 0) { try { el.pause(); } catch {} el = fresh(); }   // stopped after playing: a new one
    el.play().catch(() => {});
  } catch {}
}

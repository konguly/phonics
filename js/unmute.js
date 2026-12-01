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
export function unmuteIOS() {
  try {
    if (navigator.audioSession) { navigator.audioSession.type = 'auto'; navigator.audioSession.type = 'playback'; }
    if (!el || el.paused) { try { el?.pause(); } catch {} el = fresh(); }
    el.play().catch(() => {});
  } catch {}
}

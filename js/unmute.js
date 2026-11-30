// iPhone/iPad play Web Audio (our phoneme clips) only through the "ambient" channel, which the
// silent / mute setting turns off, while speech and <audio> elements still play. Keeping a silent
// <audio> element playing moves the page to the media channel, so the phonemes are heard too.
let el = null;
export function unmuteIOS() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    if (!el) {
      el = document.createElement('audio');
      el.src = 'audio/silence.wav'; el.loop = true; el.preload = 'auto';
      el.setAttribute('playsinline', ''); el.setAttribute('x-webkit-airplay', 'deny');
      document.addEventListener('visibilitychange', () => { if (document.hidden) el.pause(); });
    }
    if (el.paused) el.play().catch(() => {});
  } catch {}
}

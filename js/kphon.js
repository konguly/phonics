// Same phoneme post-processing that kokoro-js applies for British ("b") voices,
// so pre-generated audio and in-browser audio come from identical phoneme strings.
export async function kokoroPhonemes(phonemize, text) {
  const raw = (await phonemize(text, 'en')).join(' ');
  return raw
    .replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l')
    .trim();
}

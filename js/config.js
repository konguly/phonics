// One version for all recordings (audio/phonemes, audio/words, audio/syl), shared by every page.
// Bump it whenever any recording changes; the browser then fetches the new files once and keeps them.
export const AUDIO_V = '133';
// The phoneme recordings (audio/phonemes) change rarely: their own version, so a new syllable or word
// recording does not make every page fetch all the phonemes again. Bump it only when a phoneme changes.
export const PHON_V = '122';

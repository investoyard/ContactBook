// Helpers so the card / invitation parsers also work on Gujarati and Hindi text.

/** ૦-૯ (Gujarati) and ०-९ (Devanagari) → 0-9 */
export function asciiDigits(s: string) {
  return s.replace(/[૦-૯]/g, (d) => String(d.charCodeAt(0) - 0x0ae6)).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
}

/** Like \b(...)\b, but treats Gujarati / Hindi letters and vowel signs as word characters too. */
export function words(src: string) {
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])(?:${src})(?![\\p{L}\\p{M}\\p{N}_])`, 'iu');
}

/** A line has some letter or digit in any script. */
export const hasText = (s: string) => /[\p{L}\p{N}]/u.test(s);

/** Trims stray symbols at the ends of a line without eating Gujarati / Hindi letters or vowel signs. */
export const trimEdges = (s: string, keepStart = '', keepEnd = '') =>
  s.replace(new RegExp(`^[^\\p{L}\\p{M}\\p{N}${keepStart}]+`, 'u'), '').replace(new RegExp(`[^\\p{L}\\p{M}\\p{N}${keepEnd}]+$`, 'u'), '');

export const isIndic = (s: string) => /[ऀ-ॿ઀-૿]/.test(s);

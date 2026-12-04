// Korean wraps between words (어절), not between any two syllables. Browsers do this with
// `word-break: keep-all` (theme.ts keepWords); Android's text layout has no such switch in
// React Native, so the display text gets an invisible WORD JOINER (U+2060) wherever a line
// must not break: between two letters of one word when one of them is Hangul. Spaces stay
// break points. A word wider than the line is still broken by Android itself.
// Display only: speech, search and stored data keep the original text.

const JOINER = '⁠';
const HANGUL = /[ᄀ-ᇿ㄰-㆏ꥠ-꥿가-힯ힰ-퟿]/;
const LETTER = /[\p{L}\p{N}]/u;

/** Adds word joiners inside Korean words so a line breaks only between words. */
export function joinKoreanWords(text: string): string {
  if (!HANGUL.test(text)) return text;
  let out = '';
  let prev = '';
  for (const ch of text) {
    if (prev !== '' && LETTER.test(prev) && LETTER.test(ch) && (HANGUL.test(prev) || HANGUL.test(ch))) out += JOINER;
    out += ch;
    prev = ch;
  }
  return out;
}

/** joinKoreanWords on Android; elsewhere the text as it is (the web uses keep-all). */
export function koreanWrap(text: string, os: string): string {
  return os === 'android' ? joinKoreanWords(text) : text;
}

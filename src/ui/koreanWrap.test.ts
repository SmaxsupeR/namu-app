import { describe, expect, it } from 'vitest';
import { joinKoreanWords, koreanWrap } from './koreanWrap';

const J = '⁠';

describe('joinKoreanWords', () => {
  it('joins the syllables of each word and keeps spaces as break points', () => {
    expect(joinKoreanWords('맛있는 찌개')).toBe(`맛${J}있${J}는 찌${J}개`);
  });

  it('keeps punctuation as it is', () => {
    expect(joinKoreanWords('주셨다.')).toBe(`주${J}셨${J}다.`);
    expect(joinKoreanWords('(-ㅂ니다/습니다)')).toBe(`(-ㅂ${J}니${J}다/습${J}니${J}다)`);
  });

  it('joins a Latin letter written onto a Korean word', () => {
    expect(joinKoreanWords('N이에요')).toBe(`N${J}이${J}에${J}요`);
  });

  it('leaves text without Hangul untouched', () => {
    expect(joinKoreanWords('Настоящее, вежливо')).toBe('Настоящее, вежливо');
  });

  it('removing the joiners gives the original text back', () => {
    const s = '어머니는 묵은 김치로 맛있는 찌개를 끓여 주셨다.';
    expect(joinKoreanWords(s).replaceAll(J, '')).toBe(s);
  });
});

describe('koreanWrap', () => {
  it('only changes the text on Android', () => {
    expect(koreanWrap('김치', 'android')).toBe(`김${J}치`);
    expect(koreanWrap('김치', 'web')).toBe('김치');
    expect(koreanWrap('김치', 'ios')).toBe('김치');
  });
});

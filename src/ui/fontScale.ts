// Line limits that follow the system font size. Compact lists clip long text at a few lines;
// with large system fonts (130% and up) the same text needs about twice the lines, or the
// end of a hint or a button label is lost.
import { useWindowDimensions } from 'react-native';

/** From this system font scale on, clipped text gets twice the lines. */
export const LARGE_FONT_SCALE = 1.3;

/** Line limit for text that is clipped at `base` lines at the normal font size. */
export function lineLimit(base: number, fontScale: number): number {
  return fontScale >= LARGE_FONT_SCALE ? base * 2 : base;
}

/** lineLimit for the current system font scale. */
export function useLineLimit(base: number): number {
  return lineLimit(base, useWindowDimensions().fontScale);
}

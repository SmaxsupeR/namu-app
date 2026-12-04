import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ useWindowDimensions: () => ({ fontScale: 1 }) }));

const { lineLimit, LARGE_FONT_SCALE } = await import('./fontScale');

describe('lineLimit', () => {
  it('keeps the limit at normal and slightly larger fonts', () => {
    expect(lineLimit(2, 1)).toBe(2);
    expect(lineLimit(1, 1.15)).toBe(1);
  });

  it('doubles the limit from the large font scale on', () => {
    expect(lineLimit(2, LARGE_FONT_SCALE)).toBe(4);
    expect(lineLimit(1, 2)).toBe(2);
  });
});

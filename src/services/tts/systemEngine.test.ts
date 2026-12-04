import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Options = { onStart?: () => void; onDone?: () => void; onStopped?: () => void; onError?: (e: unknown) => void; rate?: number; language?: string };
let lastOptions: Options = {};
const speak = vi.fn((_text: string, options: Options) => {
  lastOptions = options;
});

vi.mock('expo-speech', () => ({
  speak: (text: string, options: Options) => speak(text, options),
  stop: vi.fn(async () => {}),
  getAvailableVoicesAsync: vi.fn(async () => []),
}));

const { systemEngine, START_TIMEOUT_MS } = await import('./systemEngine');

const play = () => systemEngine.play({ text: '김치', rate: 1, isCurrent: () => true });

describe('systemEngine.play', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    speak.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('speaks Korean at 0.9 of the phone speed', async () => {
    const p = play();
    lastOptions.onStart?.();
    await p;
    expect(speak).toHaveBeenCalledWith('김치', expect.objectContaining({ language: 'ko-KR', rate: 0.9 }));
  });

  it('resolves when speech starts', async () => {
    const p = play();
    lastOptions.onStart?.();
    await expect(p).resolves.toBeUndefined();
  });

  it('rejects when the engine reports an error, so the caller can tell the user', async () => {
    const p = play();
    lastOptions.onError?.(new Error('synthesis failed'));
    await expect(p).rejects.toThrow('synthesis failed');
  });

  it('turns a non-Error failure into an Error', async () => {
    const p = play();
    lastOptions.onError?.('network');
    await expect(p).rejects.toThrow('network');
  });

  it('resolves when stopped by a newer call', async () => {
    const p = play();
    lastOptions.onStopped?.();
    await expect(p).resolves.toBeUndefined();
  });

  it('assumes the voice speaks when it neither starts nor fails in time', async () => {
    const p = play();
    vi.advanceTimersByTime(START_TIMEOUT_MS);
    await expect(p).resolves.toBeUndefined();
  });

  it('ignores an error that arrives after speech started', async () => {
    const p = play();
    lastOptions.onStart?.();
    lastOptions.onError?.(new Error('late'));
    await expect(p).resolves.toBeUndefined();
  });
});

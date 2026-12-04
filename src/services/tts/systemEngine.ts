// The phone's own text-to-speech (Android TTS). Kept as the fallback voice.
import * as Speech from 'expo-speech';
import type { TtsEngine } from './types';

let koreanVoice: boolean | null = null;

/**
 * How long play() waits for the phone voice to start or fail. Google's voice reports a
 * failed synthesis after about a second; a voice that takes longer is assumed to be speaking.
 */
export const START_TIMEOUT_MS = 5000;

/** Whether the device's text-to-speech engine has a Korean voice installed. */
export async function hasKoreanVoice(): Promise<boolean> {
  // A missing voice is checked again next time: the user may install one meanwhile.
  if (koreanVoice === true) return true;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    koreanVoice = voices.some((v) => v.language?.toLowerCase().startsWith('ko'));
  } catch {
    koreanVoice = false;
  }
  return koreanVoice;
}

/**
 * Speaks and resolves once speech has started (or finished, or was stopped). Rejects when the
 * engine reports an error: the voice list may name a Korean voice that needs the internet
 * (Google lists one), and offline it fails silently unless the error reaches the caller,
 * which then tries the next voice or tells the user.
 */
function speakAndWait(text: string, rate: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => settle(resolve), START_TIMEOUT_MS);
    Speech.speak(text, {
      language: 'ko-KR',
      rate,
      onStart: () => settle(resolve),
      onDone: () => settle(resolve),
      onStopped: () => settle(resolve),
      onError: (e) => settle(() => reject(e instanceof Error ? e : new Error(String(e)))),
    });
  });
}

export const systemEngine: TtsEngine = {
  id: 'system',
  isReady: hasKoreanVoice,
  async play({ text, rate }) {
    // Phone voices speak a little fast for learners: 0.9 of their own speed is "normal" here.
    await speakAndWait(text, 0.9 * rate);
  },
  async stop() {
    await Speech.stop();
  },
};

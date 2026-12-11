import { burst, context, tone } from '../president/sounds';

export { isMuted, playDeal, playFanfare, playPass, playShuffle, playSweep, playThrow, playTurn, setMuted } from '../president/sounds';

export function playKnock(times = 2): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  for (let i = 0; i < times; i++) {
    const start = at + i * 0.16;
    tone(audio, start, 190, 0.12, 0.3, 'sine', 0.55);
    burst(audio, start, { duration: 0.05, gain: 0.22, type: 'lowpass', frequency: 900 });
  }
}

export function playBid(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  tone(audio, at, 660, 0.16, 0.05, 'triangle');
  tone(audio, at + 0.07, 990, 0.2, 0.04, 'triangle');
}

export function playBelote(second: boolean): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  const notes = second ? [783.99, 987.77, 1174.66] : [659.25, 783.99];
  for (const [index, frequency] of notes.entries()) tone(audio, at + index * 0.09, frequency, 0.38, 0.06, 'triangle');
}

export function playFail(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  tone(audio, at, 392, 0.3, 0.06, 'triangle', 0.9);
  tone(audio, at + 0.18, 311.13, 0.5, 0.06, 'triangle', 0.85);
}

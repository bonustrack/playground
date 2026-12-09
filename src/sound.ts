const JOIN_CHIME_NOTES = [
  { frequency: 659.25, delay: 0 },
  { frequency: 987.77, delay: 0.1 },
] as const;
const LEAVE_CHIME_NOTES = [
  { frequency: 659.25, delay: 0 },
  { frequency: 493.88, delay: 0.1 },
] as const;
const TIMER_CHIME_NOTES = [
  { frequency: 880, delay: 0 },
  { frequency: 880, delay: 0.22 },
  { frequency: 1174.66, delay: 0.44 },
] as const;
const HIGH_FIVE_NOTES = [
  { frequency: 1318.51, delay: 0 },
  { frequency: 1760, delay: 0.06 },
] as const;
const NOTE_DURATION = 0.32;
const NOTE_PEAK_GAIN = 0.12;
const USER_GESTURE_EVENTS = ['pointerup', 'keydown'] as const;

let audioContext: AudioContext | null = null;

export function onUserGesture(handler: () => void): () => void {
  for (const type of USER_GESTURE_EVENTS) window.addEventListener(type, handler, true);
  return () => {
    for (const type of USER_GESTURE_EVENTS) window.removeEventListener(type, handler, true);
  };
}

onUserGesture(() => {
  if (typeof AudioContext === 'undefined') return;
  audioContext ??= new AudioContext();
  if (audioContext.state !== 'running') void audioContext.resume().catch(() => undefined);
});

export function runningAudio(): AudioContext | null {
  return audioContext?.state === 'running' ? audioContext : null;
}

function playChime(notes: readonly { frequency: number; delay: number }[]): void {
  const context = audioContext;
  if (!context || context.state !== 'running') return;
  for (const note of notes) {
    const startAt = context.currentTime + note.delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = note.frequency;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(NOTE_PEAK_GAIN, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + NOTE_DURATION);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + NOTE_DURATION);
  }
}

export function playJoinSound(): void {
  playChime(JOIN_CHIME_NOTES);
}

export function playLeaveSound(): void {
  playChime(LEAVE_CHIME_NOTES);
}

export function playTimerSound(): void {
  playChime(TIMER_CHIME_NOTES);
}

export function playHighFiveSound(): void {
  playChime(HIGH_FIVE_NOTES);
}

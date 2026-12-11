import { runningAudio } from '../sound';

export type FourSound = 'drop' | 'win' | 'lose' | 'draw' | 'start' | 'notify' | 'tick';

const MUTE_KEY = 'fourrow.muted';

let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    return;
  }
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

function ready(): AudioContext | null {
  if (muted) return null;
  const audio = runningAudio();
  if (!audio) return null;
  if (audio !== context) {
    context = audio;
    master = audio.createGain();
    master.gain.value = 0.85;
    const compressor = audio.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.ratio.value = 4;
    master.connect(compressor).connect(audio.destination);
    noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.4), audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
  }
  return audio;
}

const jitter = (amount: number): number => 1 + (Math.random() * 2 - 1) * amount;

function knock(audio: AudioContext, at: number, pitch: number, volume: number): void {
  if (!master || !noise) return;
  const source = audio.createBufferSource();
  source.buffer = noise;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1500 * jitter(0.1);
  filter.Q.value = 1.2;
  const clickGain = audio.createGain();
  clickGain.gain.setValueAtTime(volume * 0.7, at);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.02);
  source.connect(filter).connect(clickGain).connect(master);
  source.start(at, Math.random() * 0.3, 0.04);
  for (const [ratio, share, decay] of [
    [1, 1, 0.09],
    [2.4, 0.4, 0.05],
    [5.1, 0.12, 0.025],
  ] as const) {
    const oscillator = audio.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(pitch * ratio * jitter(0.03), at);
    oscillator.frequency.exponentialRampToValueAtTime(pitch * ratio * 0.94, at + decay * 2);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume * share, at + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay * 3);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + decay * 3 + 0.02);
  }
}

function marimba(audio: AudioContext, at: number, frequency: number, volume: number): void {
  if (!master) return;
  for (const [ratio, share, decay] of [
    [1, 1, 0.8],
    [4, 0.22, 0.14],
    [10, 0.05, 0.05],
  ] as const) {
    const oscillator = audio.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency * ratio;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume * share, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + decay + 0.05);
  }
}

export function playSound(sound: FourSound, row = 0): void {
  const audio = ready();
  if (!audio) return;
  const now = audio.currentTime + 0.005;
  switch (sound) {
    case 'drop': {
      const pitch = 300 + row * 22;
      knock(audio, now, pitch, 0.55);
      knock(audio, now + 0.085, pitch * 1.04, 0.16);
      return;
    }
    case 'win':
      [523.25, 659.25, 783.99, 1046.5].forEach((note, index) => {
        marimba(audio, now + index * 0.11, note, 0.15);
      });
      return;
    case 'lose':
      [659.25, 523.25, 440].forEach((note, index) => {
        marimba(audio, now + index * 0.14, note, 0.13);
      });
      return;
    case 'draw':
      marimba(audio, now, 587.33, 0.13);
      marimba(audio, now + 0.16, 587.33, 0.11);
      return;
    case 'start':
      marimba(audio, now, 659.25, 0.14);
      marimba(audio, now + 0.12, 987.77, 0.14);
      return;
    case 'notify':
      marimba(audio, now, 880, 0.11);
      marimba(audio, now + 0.09, 1318.5, 0.11);
      return;
    case 'tick':
      knock(audio, now, 1200, 0.08);
      return;
  }
}

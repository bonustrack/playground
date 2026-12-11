import { runningAudio } from '../sound';

export type GammonSound = 'roll' | 'move' | 'hit' | 'off' | 'double' | 'win' | 'lose' | 'start' | 'notify' | 'pass';

const MUTE_KEY = 'backgammon.muted';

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
    master.gain.value = 0.9;
    const compressor = audio.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.ratio.value = 4;
    master.connect(compressor).connect(audio.destination);
    noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.5), audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
  }
  return audio;
}

const jitter = (amount: number): number => 1 + (Math.random() * 2 - 1) * amount;

function burst(audio: AudioContext, at: number, frequency: number, q: number, volume: number, length: number): void {
  if (!master || !noise) return;
  const source = audio.createBufferSource();
  source.buffer = noise;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(master);
  source.start(at, Math.random() * 0.4, length + 0.02);
}

function tone(audio: AudioContext, at: number, frequency: number, volume: number, decay: number, drop = 0.94): void {
  if (!master) return;
  const oscillator = audio.createOscillator();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, at);
  oscillator.frequency.exponentialRampToValueAtTime(frequency * drop, at + decay);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  oscillator.connect(gain).connect(master);
  oscillator.start(at);
  oscillator.stop(at + decay + 0.02);
}

function clack(audio: AudioContext, at: number, pitch: number, volume: number): void {
  burst(audio, at, 2600 * jitter(0.15), 2.2, volume * 0.8, 0.025);
  tone(audio, at, pitch * jitter(0.04), volume * 0.7, 0.07);
  tone(audio, at, pitch * 2.7 * jitter(0.04), volume * 0.25, 0.04);
}

function marimba(audio: AudioContext, at: number, frequency: number, volume: number): void {
  for (const [ratio, share, decay] of [
    [1, 1, 0.8],
    [4, 0.22, 0.14],
    [10, 0.05, 0.05],
  ] as const)
    tone(audio, at, frequency * ratio, volume * share, decay, 1);
}

export function playSound(sound: GammonSound): void {
  const audio = ready();
  if (!audio) return;
  const now = audio.currentTime + 0.005;
  switch (sound) {
    case 'roll': {
      let at = now;
      for (let index = 0; index < 7; index++) {
        clack(audio, at, 900 + Math.random() * 700, 0.22 - index * 0.022);
        at += 0.035 + Math.random() * 0.06 + index * 0.012;
      }
      burst(audio, now, 900, 0.7, 0.06, 0.38);
      return;
    }
    case 'move':
      tone(audio, now, 180 * jitter(0.05), 0.4, 0.09, 0.8);
      clack(audio, now, 520, 0.32);
      return;
    case 'hit':
      clack(audio, now, 760, 0.5);
      clack(audio, now + 0.05, 980, 0.32);
      tone(audio, now, 150, 0.4, 0.12, 0.7);
      return;
    case 'off':
      burst(audio, now, 1400, 0.9, 0.12, 0.12);
      tone(audio, now + 0.06, 240, 0.35, 0.12, 0.75);
      marimba(audio, now + 0.08, 1318.5, 0.05);
      return;
    case 'double':
      clack(audio, now, 420, 0.4);
      clack(audio, now + 0.12, 420, 0.3);
      marimba(audio, now + 0.05, 659.25, 0.1);
      return;
    case 'pass':
      marimba(audio, now, 392, 0.08);
      return;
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
    case 'start':
      marimba(audio, now, 659.25, 0.14);
      marimba(audio, now + 0.12, 987.77, 0.14);
      return;
    case 'notify':
      marimba(audio, now, 880, 0.11);
      marimba(audio, now + 0.09, 1318.5, 0.11);
      return;
  }
}

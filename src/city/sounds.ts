import { runningAudio } from '../sound';

export type CitySound = 'pistol' | 'rifle' | 'hit' | 'hurt' | 'ko' | 'pickup' | 'jump' | 'respawn' | 'door' | 'crash' | 'bump' | 'switch';

export interface CitySounds {
  play: (sound: CitySound, volume?: number) => void;
  engine: (speed: number | null) => void;
  setMuted: (muted: boolean) => void;
  stop: () => void;
}

const EFFECTS_VOLUME = 0.45;

export function createCitySounds(): CitySounds {
  let context: AudioContext | null = null;
  let effects: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let motor: { gain: GainNode; low: OscillatorNode; high: OscillatorNode; filter: BiquadFilterNode } | null = null;
  let muted = false;

  const ready = (): AudioContext | null => {
    const audio = runningAudio();
    if (!audio) return null;
    if (audio !== context) {
      context = audio;
      motor = null;
      effects = audio.createGain();
      effects.gain.value = muted ? 0 : EFFECTS_VOLUME;
      effects.connect(audio.destination);
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
    }
    return audio;
  };

  const tone = (at: number, duration: number, from: number, to: number, volume: number, wave: OscillatorType = 'sine'): void => {
    if (!context || !effects) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + duration);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(gain).connect(effects);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
  };

  const hiss = (at: number, duration: number, from: number, to: number, volume: number): void => {
    if (!context || !effects || !noise) return;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), at + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(Math.max(0.0002, volume), at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter).connect(gain).connect(effects);
    source.start(at, Math.random() * 0.5, duration + 0.05);
  };

  return {
    play: (sound, volume = 1) => {
      const audio = ready();
      if (!audio || volume < 0.02) return;
      const at = audio.currentTime;
      const v = volume;
      if (sound === 'pistol') {
        tone(at, 0.14, 1500, 260, 0.45 * v, 'square');
        hiss(at, 0.09, 3200, 900, 0.5 * v);
      } else if (sound === 'rifle') {
        tone(at, 0.08, 1900, 420, 0.32 * v, 'square');
        hiss(at, 0.06, 4200, 1400, 0.4 * v);
      } else if (sound === 'hit') {
        tone(at, 0.07, 1800, 1800, 0.25 * v, 'triangle');
        tone(at + 0.04, 0.08, 2400, 2400, 0.2 * v, 'triangle');
      } else if (sound === 'hurt') {
        tone(at, 0.18, 300, 120, 0.5 * v, 'triangle');
        hiss(at, 0.1, 1200, 400, 0.4 * v);
      } else if (sound === 'ko') {
        tone(at, 0.7, 700, 90, 0.4 * v, 'triangle');
        tone(at + 0.05, 0.6, 1050, 140, 0.2 * v);
      } else if (sound === 'pickup') {
        tone(at, 0.1, 660, 660, 0.35 * v, 'square');
        tone(at + 0.08, 0.16, 990, 990, 0.35 * v, 'square');
      } else if (sound === 'jump') tone(at, 0.15, 320, 680, 0.35 * v);
      else if (sound === 'respawn') {
        tone(at, 0.14, 600, 1200, 0.35 * v);
        tone(at + 0.1, 0.18, 900, 1600, 0.25 * v);
      } else if (sound === 'door') {
        tone(at, 0.08, 220, 140, 0.4 * v, 'square');
        hiss(at, 0.06, 900, 400, 0.3 * v);
      } else if (sound === 'crash') {
        hiss(at, 0.35, 1600, 200, 0.8 * v);
        tone(at, 0.22, 140, 45, 0.6 * v);
      } else if (sound === 'bump') {
        tone(at, 0.3, 500, 160, 0.5 * v, 'triangle');
        hiss(at, 0.12, 1400, 500, 0.4 * v);
      } else tone(at, 0.06, 900, 1300, 0.25 * v, 'square');
    },
    engine: (speed) => {
      const audio = ready();
      if (!audio || !effects) return;
      if (speed === null) {
        motor?.gain.gain.setTargetAtTime(0.0001, audio.currentTime, 0.12);
        return;
      }
      if (!motor) {
        const gain = audio.createGain();
        gain.gain.value = 0.0001;
        const filter = audio.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        const low = audio.createOscillator();
        low.type = 'sawtooth';
        const high = audio.createOscillator();
        high.type = 'square';
        low.connect(filter);
        high.connect(filter);
        filter.connect(gain).connect(effects);
        low.start();
        high.start();
        motor = { gain, low, high, filter };
      }
      const pace = Math.min(1, Math.abs(speed) / 26);
      motor.low.frequency.setTargetAtTime(42 + pace * 95, audio.currentTime, 0.08);
      motor.high.frequency.setTargetAtTime(63 + pace * 140, audio.currentTime, 0.08);
      motor.filter.frequency.setTargetAtTime(380 + pace * 900, audio.currentTime, 0.08);
      motor.gain.gain.setTargetAtTime(0.12 + pace * 0.1, audio.currentTime, 0.1);
    },
    setMuted: (next) => {
      muted = next;
      const audio = ready();
      if (!audio) return;
      effects?.gain.setTargetAtTime(next ? 0 : EFFECTS_VOLUME, audio.currentTime, 0.05);
    },
    stop: () => {
      if (motor) {
        motor.low.stop();
        motor.high.stop();
        motor.gain.disconnect();
      }
      motor = null;
      effects?.disconnect();
    },
  };
}

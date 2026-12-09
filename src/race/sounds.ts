import { runningAudio } from '../sound';

export type RaceSound =
  'jump' | 'land' | 'dive' | 'bonk' | 'boing' | 'fall' | 'respawn' | 'checkpoint' | 'beep' | 'go' | 'finish' | 'crack' | 'smash' | 'cheer';

export interface RaceSounds {
  play: (sound: RaceSound) => void;
  setMuted: (muted: boolean) => void;
  stop: () => void;
}

const EFFECTS_VOLUME = 0.5;

function frequencyOf(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

export function createRaceSounds(): RaceSounds {
  let context: AudioContext | null = null;
  let effects: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = false;

  const ready = (): AudioContext | null => {
    const audio = runningAudio();
    if (!audio) return null;
    if (audio !== context) {
      context = audio;
      effects = audio.createGain();
      effects.gain.value = muted ? 0 : EFFECTS_VOLUME;
      effects.connect(audio.destination);
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
    }
    return audio;
  };

  const tone = (
    output: GainNode,
    at: number,
    duration: number,
    from: number,
    to: number,
    volume: number,
    wave: OscillatorType = 'sine',
  ): void => {
    if (!context) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + duration);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(gain).connect(output);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
  };

  const hiss = (output: GainNode, at: number, duration: number, from: number, to: number, volume: number): void => {
    if (!context || !noise) return;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), at + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter).connect(gain).connect(output);
    source.start(at, Math.random() * 0.5, duration + 0.05);
  };

  return {
    play: (sound) => {
      const audio = ready();
      if (!audio || !effects) return;
      const at = audio.currentTime;
      if (sound === 'jump') tone(effects, at, 0.16, 320, 720, 0.5);
      else if (sound === 'land') {
        tone(effects, at, 0.1, 150, 60, 0.6);
        hiss(effects, at, 0.06, 900, 300, 0.25);
      } else if (sound === 'dive') hiss(effects, at, 0.3, 2400, 400, 0.6);
      else if (sound === 'bonk') {
        tone(effects, at, 0.22, 260, 90, 0.7, 'triangle');
        hiss(effects, at, 0.08, 1500, 500, 0.5);
      } else if (sound === 'boing') {
        tone(effects, at, 0.35, 520, 180, 0.55);
        tone(effects, at + 0.05, 0.3, 780, 260, 0.25);
      } else if (sound === 'fall') tone(effects, at, 0.9, 900, 160, 0.4, 'triangle');
      else if (sound === 'respawn') tone(effects, at, 0.14, 600, 1100, 0.4);
      else if (sound === 'checkpoint') {
        tone(effects, at, 0.18, 880, 880, 0.35);
        tone(effects, at + 0.09, 0.3, 1318.5, 1318.5, 0.35);
      } else if (sound === 'beep') tone(effects, at, 0.18, 660, 660, 0.45, 'square');
      else if (sound === 'go') {
        tone(effects, at, 0.5, 880, 880, 0.4, 'square');
        tone(effects, at, 0.5, 1318.5, 1318.5, 0.3, 'square');
      } else if (sound === 'finish') {
        for (const [index, note] of [72, 76, 79, 84].entries())
          tone(effects, at + index * 0.11, 0.35, frequencyOf(note), frequencyOf(note), 0.4, 'triangle');
        hiss(effects, at + 0.4, 0.5, 6000, 2000, 0.3);
      } else if (sound === 'crack') {
        hiss(effects, at, 0.12, 3000, 1200, 0.45);
        tone(effects, at, 0.12, 200, 120, 0.3, 'square');
      } else if (sound === 'smash') {
        hiss(effects, at, 0.35, 1800, 200, 0.8);
        tone(effects, at, 0.2, 140, 50, 0.6);
      } else {
        tone(effects, at, 0.25, 987.8, 987.8, 0.25);
        tone(effects, at + 0.08, 0.3, 1318.5, 1318.5, 0.25);
      }
    },
    setMuted: (next) => {
      muted = next;
      const audio = ready();
      if (!audio) return;
      effects?.gain.setTargetAtTime(next ? 0 : EFFECTS_VOLUME, audio.currentTime, 0.05);
    },
    stop: () => {
      effects?.disconnect();
    },
  };
}

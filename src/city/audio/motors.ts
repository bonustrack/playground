import type { Vec3 } from '../core/types';
import type { Library } from './library';
import type { BusName, Chain, Mixer } from './mixer';
import { type EngineKind, ENGINES } from './recipes/vehicles';

export interface VoiceInput {
  gain: number;
  cutoff: number;
  send: number;
  position: Vec3 | null;
  doppler: number;
  dt: number;
  tau?: number;
}

export interface EngineInput extends VoiceInput {
  speed: number;
  throttle: number | null;
}

export interface EngineVoice {
  readonly kind: EngineKind;
  readonly rpm: number;
  readonly gear: number;
  update: (input: EngineInput) => void;
  stop: () => void;
}

export interface LoopVoice {
  update: (input: VoiceInput & { rate?: number }) => void;
  stop: () => void;
}

export function engineKindOf(model: string | undefined): EngineKind {
  if (model === 'coupe' || model === 'sport') return 'sport';
  if (model === 'suv') return 'suv';
  if (model === 'van' || model === 'truck' || model === 'bus') return 'diesel';
  if (model === 'police') return 'v8';
  return 'sedan';
}

function safeStop(source: AudioScheduledSourceNode, at: number): void {
  try {
    source.stop(at);
  } catch {
    source.disconnect();
  }
}

export function createEngineVoice(
  mixer: Mixer,
  library: Library,
  kind: EngineKind,
  positional: boolean,
  delay: number,
): EngineVoice | null {
  const buffers: AudioBuffer[] = [];
  for (let index = 0; index < 4; index++) {
    const buffer = library.get(`engine.${kind}:${index}`);
    if (!buffer) return null;
    buffers.push(buffer);
  }
  const profile = ENGINES[kind];
  const context = mixer.context;
  const chain = mixer.chain('sfx', positional);
  const tone = context.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 1500;
  tone.Q.value = 0.7;
  tone.connect(chain.input);
  const start = context.currentTime + delay;
  const layers = buffers.map((buffer) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(tone);
    source.start(start, Math.random() * buffer.duration);
    return { source, gain };
  });
  const roadBuffer = library.get('road');
  const roadGain = context.createGain();
  roadGain.gain.value = 0;
  roadGain.connect(chain.input);
  const roadSource = roadBuffer ? context.createBufferSource() : null;
  if (roadSource && roadBuffer) {
    roadSource.buffer = roadBuffer;
    roadSource.loop = true;
    roadSource.connect(roadGain);
    roadSource.start(start, Math.random() * roadBuffer.duration);
  }
  let gear = 0;
  let rpm = profile.idle;
  let load = 0;
  let lastSpeed = 0;
  let shiftUntil = 0;
  let stopped = false;
  const voice: EngineVoice = {
    kind,
    get rpm() {
      return rpm;
    },
    get gear() {
      return gear;
    },
    update: (input) => {
      if (stopped) return;
      const dt = Math.max(0.001, Math.min(0.1, input.dt));
      const speed = Math.abs(input.speed);
      const accel = (speed - lastSpeed) / dt;
      lastSpeed = speed;
      const wanted =
        input.throttle === null ? Math.max(0, Math.min(1, accel / 5 + (speed > 2 ? 0.25 : 0.05))) : accel > -2 ? input.throttle : 0;
      load += (wanted - load) * Math.min(1, dt * 6);
      const time = context.currentTime;
      const reverse = input.speed < -0.4;
      const span = profile.redline - profile.idle;
      let target: number;
      if (speed < 1.4 && !reverse) {
        gear = 0;
        target = profile.idle + load * 0.32 * span + (speed / (profile.gears[0] ?? 8)) * profile.redline * 0.5;
      } else {
        const ratio = (index: number): number => (speed / (profile.gears[index] ?? 30)) * profile.redline;
        if (!reverse && time > shiftUntil) {
          if (ratio(gear) > profile.redline * (0.5 + 0.38 * load) && gear < profile.gears.length - 1) {
            gear += 1;
            shiftUntil = time + 0.24;
          } else if (ratio(gear) < profile.redline * (0.27 + 0.12 * load) && gear > 0) {
            gear -= 1;
            shiftUntil = time + 0.18;
          }
        }
        target = Math.max(profile.idle * 0.95, Math.min(profile.redline * (reverse ? 0.6 : 1.02), ratio(reverse ? 0 : gear)));
      }
      const shifting = time < shiftUntil;
      rpm += (target - rpm) * Math.min(1, dt * (shifting ? 10 : 5));
      const effort = shifting ? load * 0.2 : load;
      const rpms = profile.rpms;
      let lower = 0;
      while (lower < rpms.length - 2 && rpm > (rpms[lower + 1] ?? Infinity)) lower += 1;
      const from = rpms[lower] ?? profile.idle;
      const to = rpms[lower + 1] ?? profile.redline;
      const blend = Math.max(0, Math.min(1, Math.log(Math.max(from, rpm) / from) / Math.log(to / from)));
      for (const [index, layer] of layers.entries()) {
        const weight = index === lower ? Math.cos((blend * Math.PI) / 2) : index === lower + 1 ? Math.sin((blend * Math.PI) / 2) : 0;
        layer.gain.gain.setTargetAtTime(weight, time, 0.03);
        layer.source.playbackRate.setTargetAtTime(Math.max(0.3, Math.min(3, (rpm / (rpms[index] ?? rpm)) * input.doppler)), time, 0.03);
      }
      const revs = (rpm - profile.idle) / span;
      tone.frequency.setTargetAtTime(700 + 5200 * (0.28 + 0.72 * effort) * Math.sqrt(Math.max(0.05, rpm / profile.redline)), time, 0.05);
      const level = 0.45 + 0.35 * effort + 0.25 * Math.max(0, revs);
      const pace = Math.min(1, speed / 30);
      roadGain.gain.setTargetAtTime(pace ** 1.4 * 1.1, time, 0.08);
      if (roadSource) roadSource.playbackRate.setTargetAtTime((0.7 + speed / 40) * input.doppler, time, 0.08);
      chain.set({ gain: input.gain * level, cutoff: input.cutoff, send: input.send, position: input.position, tau: 0.05 });
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      chain.dispose(0.35);
      const at = context.currentTime + 0.6;
      for (const layer of layers) safeStop(layer.source, at);
      if (roadSource) safeStop(roadSource, at);
      window.setTimeout(() => {
        tone.disconnect();
        roadGain.disconnect();
        for (const layer of layers) layer.gain.disconnect();
      }, 900);
    },
  };
  return voice;
}

export function createLoopVoice(mixer: Mixer, buffer: AudioBuffer, bus: BusName, positional: boolean): LoopVoice {
  const context = mixer.context;
  const chain: Chain = mixer.chain(bus, positional);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(chain.input);
  source.start(context.currentTime, Math.random() * buffer.duration);
  let stopped = false;
  return {
    update: (input) => {
      if (stopped) return;
      const rate = (input.rate ?? 1) * input.doppler;
      source.playbackRate.setTargetAtTime(Math.max(0.25, Math.min(3, rate)), context.currentTime, 0.05);
      chain.set({ gain: input.gain, cutoff: input.cutoff, send: input.send, position: input.position, tau: input.tau ?? 0.08 });
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      chain.dispose(0.4);
      safeStop(source, context.currentTime + 0.6);
    },
  };
}

function rampWave(context: BaseAudioContext, rise: number): PeriodicWave {
  const size = 64;
  const samples = 256;
  const real = new Float32Array(size);
  const imag = new Float32Array(size);
  for (let harmonic = 1; harmonic < size; harmonic++) {
    let a = 0;
    let b = 0;
    for (let index = 0; index < samples; index++) {
      const t = index / samples;
      const value = t < rise ? -1 + 2 * (t / rise) ** 0.85 : 1 - 2 * ((t - rise) / (1 - rise)) ** 1.15;
      a += value * Math.cos(2 * Math.PI * harmonic * t);
      b += value * Math.sin(2 * Math.PI * harmonic * t);
    }
    real[harmonic] = (2 * a) / samples;
    imag[harmonic] = (2 * b) / samples;
  }
  return context.createPeriodicWave(real, imag);
}

function hornWave(context: BaseAudioContext): PeriodicWave {
  const size = 40;
  const real = new Float32Array(size);
  const imag = new Float32Array(size);
  for (let harmonic = 1; harmonic < size; harmonic++) imag[harmonic] = harmonic % 2 === 1 ? 1 / harmonic ** 1.15 : 0.12 / harmonic ** 1.5;
  return context.createPeriodicWave(real, imag);
}

function softClip(amount: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(1024);
  for (let index = 0; index < curve.length; index++) {
    const x = (index / (curve.length - 1)) * 2 - 1;
    curve[index] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

export type SirenKind = 'police' | 'alarm';

export function createSirenVoice(mixer: Mixer, kind: SirenKind, positional: boolean): LoopVoice {
  const context = mixer.context;
  const chain = mixer.chain('sfx', positional);
  const tone = context.createOscillator();
  tone.setPeriodicWave(hornWave(context));
  const sweep = context.createOscillator();
  const depth = context.createGain();
  const shaper = context.createWaveShaper();
  shaper.curve = softClip(1.8);
  const horn = context.createBiquadFilter();
  horn.type = 'peaking';
  horn.frequency.value = 1900;
  horn.Q.value = 0.9;
  horn.gain.value = 6;
  const floor = context.createBiquadFilter();
  floor.type = 'highpass';
  floor.frequency.value = 380;
  const gate = context.createGain();
  const chop = context.createOscillator();
  const chopDepth = context.createGain();
  chop.type = 'square';
  chopDepth.gain.value = 0;
  gate.gain.value = 1;
  chop.connect(chopDepth);
  chopDepth.connect(gate.gain);
  sweep.connect(depth);
  depth.connect(tone.frequency);
  tone.connect(shaper);
  shaper.connect(horn);
  horn.connect(floor);
  floor.connect(gate);
  gate.connect(chain.input);
  const wail = rampWave(context, 0.42);
  const start = context.currentTime + Math.random() * 0.05;
  let mode = -1;
  let nextMode = 0;
  const applyMode = (next: number): void => {
    mode = next;
    const at = context.currentTime;
    if (kind === 'police') {
      if (next === 0) {
        sweep.setPeriodicWave(wail);
        sweep.frequency.setTargetAtTime(0.23, at, 0.02);
        tone.frequency.setTargetAtTime(1000, at, 0.05);
        depth.gain.setTargetAtTime(390, at, 0.05);
      } else {
        sweep.setPeriodicWave(wail);
        sweep.frequency.setTargetAtTime(3.4, at, 0.02);
        tone.frequency.setTargetAtTime(1060, at, 0.05);
        depth.gain.setTargetAtTime(330, at, 0.05);
      }
      chopDepth.gain.setTargetAtTime(0, at, 0.02);
    } else if (next === 0) {
      sweep.type = 'sine';
      sweep.frequency.setTargetAtTime(4.2, at, 0.01);
      tone.frequency.setTargetAtTime(900, at, 0.02);
      depth.gain.setTargetAtTime(380, at, 0.02);
      chopDepth.gain.setTargetAtTime(0, at, 0.01);
    } else if (next === 1) {
      sweep.type = 'square';
      sweep.frequency.setTargetAtTime(5.5, at, 0.01);
      tone.frequency.setTargetAtTime(1150, at, 0.02);
      depth.gain.setTargetAtTime(170, at, 0.02);
      chopDepth.gain.setTargetAtTime(0, at, 0.01);
    } else {
      sweep.type = 'sine';
      sweep.frequency.setTargetAtTime(0.5, at, 0.01);
      tone.frequency.setTargetAtTime(1250, at, 0.02);
      depth.gain.setTargetAtTime(0, at, 0.02);
      chop.frequency.setTargetAtTime(2.6, at, 0.01);
      chopDepth.gain.setTargetAtTime(0.5, at, 0.01);
      gate.gain.setTargetAtTime(0.5, at, 0.01);
    }
    if (kind === 'alarm' && next !== 2) gate.gain.setTargetAtTime(1, at, 0.01);
  };
  applyMode(0);
  sweep.start(start);
  tone.start(start);
  chop.start(start);
  let stopped = false;
  return {
    update: (input) => {
      if (stopped) return;
      const time = context.currentTime;
      if (time >= nextMode) {
        const choices = kind === 'police' ? 2 : 3;
        applyMode((mode + 1) % choices);
        nextMode = time + (kind === 'police' ? (mode === 0 ? 5 + Math.random() * 5 : 2.5 + Math.random() * 2) : 2.8 + Math.random() * 0.6);
      }
      tone.detune.setTargetAtTime(1200 * Math.log2(Math.max(0.7, Math.min(1.4, input.doppler))), time, 0.05);
      chain.set({ gain: input.gain * 0.5, cutoff: input.cutoff, send: input.send, position: input.position, tau: 0.08 });
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      chain.dispose(0.3);
      const at = context.currentTime + 0.5;
      safeStop(tone, at);
      safeStop(sweep, at);
      safeStop(chop, at);
      window.setTimeout(() => {
        for (const node of [depth, shaper, horn, floor, gate, chopDepth]) node.disconnect();
      }, 800);
    },
  };
}

import type { Vec3 } from '../core/math';

export type BusName = 'sfx' | 'amb' | 'room' | 'ui';

export interface PlayOptions {
  buffer: AudioBuffer;
  gain: number;
  bus?: BusName;
  rate?: number;
  delay?: number;
  position?: Vec3 | null;
  cutoff?: number;
  send?: number;
  priority?: number;
  group?: string;
  offset?: number;
}

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  filter: BiquadFilterNode | null;
  panner: PannerNode | null;
  send: GainNode | null;
  priority: number;
  group: string;
  level: number;
  startsAt: number;
  endsAt: number;
  done: boolean;
}

export interface ChainParams {
  gain: number;
  cutoff?: number;
  send?: number;
  position?: Vec3 | null;
  tau?: number;
}

export interface Chain {
  readonly input: GainNode;
  set: (params: ChainParams) => void;
  dispose: (fade?: number) => void;
}

export interface MixerStats {
  voices: number;
  peakVoices: number;
  played: number;
  stolen: number;
  rejected: number;
  chains: number;
  space: string;
}

export interface Mixer {
  readonly context: AudioContext;
  play: (options: PlayOptions) => boolean;
  chain: (bus: BusName, positional: boolean) => Chain;
  setListener: (position: Vec3, forward: Vec3, up: Vec3) => void;
  setSpace: (space: string, impulse: AudioBuffer | null, wet: number) => boolean;
  setEcho: (left: number, right: number, feedback: number, level: number) => void;
  setLevels: (master: number, ambience: number) => void;
  setOutdoor: (gain: number, cutoff: number) => void;
  muffle: (cutoff: number, tau: number) => void;
  duck: (amount: number, hold: number) => void;
  setSpatial: (hrtf: boolean) => void;
  meter: () => { peak: number; rms: number };
  stats: () => MixerStats;
  dispose: () => void;
}

const GROUP_CAPS: Record<string, [number, number]> = {
  step: [6, 3],
  impact: [6, 4],
  gun: [12, 6],
  mech: [6, 3],
  critter: [3, 2],
  ui: [4, 3],
  boom: [4, 3],
};

const MASTER_TRIM = 0.6;

function setPosition(panner: PannerNode, position: Vec3): void {
  if (panner.positionX) {
    panner.positionX.value = position.x;
    panner.positionY.value = position.y;
    panner.positionZ.value = position.z;
  } else panner.setPosition(position.x, position.y, position.z);
}

export function createMixer(context: AudioContext, compact: boolean): Mixer {
  const maxVoices = compact ? 18 : 32;
  let spatial = false;
  const now = (): number => context.currentTime;

  const master = context.createGain();
  master.gain.value = 0;
  const glue = context.createDynamicsCompressor();
  glue.threshold.value = -12;
  glue.knee.value = 10;
  glue.ratio.value = 2;
  glue.attack.value = 0.005;
  glue.release.value = 0.25;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -2;
  limiter.knee.value = 1;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.12;
  const output = context.createGain();
  output.gain.value = 1;
  master.connect(glue);
  glue.connect(limiter);
  limiter.connect(output);
  output.connect(context.destination);
  const analyser = import.meta.env.DEV ? context.createAnalyser() : null;
  if (analyser) {
    analyser.fftSize = 32768;
    output.connect(analyser);
  }

  const muffler = context.createBiquadFilter();
  muffler.type = 'lowpass';
  muffler.frequency.value = 20000;
  muffler.Q.value = 0.6;
  muffler.connect(master);

  const sfx = context.createGain();
  sfx.connect(muffler);
  const ambience = context.createGain();
  const ducker = context.createGain();
  ambience.connect(ducker);
  ducker.connect(muffler);
  const outdoor = context.createGain();
  const outdoorFilter = context.createBiquadFilter();
  outdoorFilter.type = 'lowpass';
  outdoorFilter.frequency.value = 20000;
  const outdoorGain = context.createGain();
  outdoor.connect(outdoorFilter);
  outdoorFilter.connect(outdoorGain);
  outdoorGain.connect(ambience);
  const room = context.createGain();
  room.connect(ambience);
  const ui = context.createGain();
  ui.connect(master);
  const buses: Record<BusName, GainNode> = { sfx, amb: outdoor, room, ui };

  const reverbIn = context.createGain();
  const diffuseIn = context.createGain();
  const reverbOut = context.createGain();
  reverbOut.connect(muffler);
  const convolvers: [ConvolverNode | null, ConvolverNode | null] = [null, null];
  const wets = [context.createGain(), context.createGain()] as const;
  for (const wet of wets) {
    wet.gain.value = 0;
    wet.connect(reverbOut);
  }
  let active: 0 | 1 = 0;
  let space = '';

  const echoIn = context.createGain();
  echoIn.gain.value = 0;
  reverbIn.connect(echoIn);
  const makeEcho = (pan: number): { delay: DelayNode; feedback: GainNode } => {
    const delay = context.createDelay(0.3);
    delay.delayTime.value = 0.12;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;
    const feedback = context.createGain();
    feedback.gain.value = 0.25;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    echoIn.connect(delay);
    delay.connect(filter);
    filter.connect(feedback);
    feedback.connect(delay);
    filter.connect(panner);
    panner.connect(reverbOut);
    return { delay, feedback };
  };
  const echoes = [makeEcho(-0.75), makeEcho(0.75)] as const;

  const voices: Voice[] = [];
  const chains = new Set<Chain>();
  let peakVoices = 0;
  let played = 0;
  let stolen = 0;
  let rejected = 0;

  const release = (voice: Voice): void => {
    voice.done = true;
    voice.source.onended = null;
    voice.source.disconnect();
    voice.source.buffer = null;
    voice.gain.disconnect();
    voice.filter?.disconnect();
    voice.panner?.disconnect();
    voice.send?.disconnect();
    const index = voices.indexOf(voice);
    if (index >= 0) voices.splice(index, 1);
  };

  const silence = (voice: Voice): void => {
    if (voice.done) return;
    voice.done = true;
    stolen += 1;
    const at = now();
    voice.gain.gain.cancelScheduledValues(at);
    voice.gain.gain.setTargetAtTime(0, at, 0.005);
    try {
      voice.source.stop(at + 0.03);
    } catch {
      release(voice);
    }
  };

  const remaining = (voice: Voice, at: number): number =>
    voice.level * Math.max(0, Math.min(1, (voice.endsAt - at) / Math.max(0.05, voice.endsAt - voice.startsAt)));

  const pickVictim = (group: string | null): Voice | null => {
    const at = now();
    let victim: Voice | null = null;
    let worst = Infinity;
    for (const voice of voices) {
      if (voice.done || (group !== null && voice.group !== group)) continue;
      const score = voice.priority * 10 + remaining(voice, at);
      if (score < worst) {
        worst = score;
        victim = voice;
      }
    }
    return victim;
  };

  const makePanner = (): PannerNode => {
    const panner = context.createPanner();
    panner.panningModel = spatial ? 'HRTF' : 'equalpower';
    panner.distanceModel = 'linear';
    panner.rolloffFactor = 0;
    panner.refDistance = 1;
    panner.maxDistance = 100000;
    return panner;
  };

  const mixer: Mixer = {
    context,
    play: (options) => {
      const priority = options.priority ?? 5;
      const group = options.group ?? 'misc';
      const caps = GROUP_CAPS[group];
      const live = voices.filter((voice) => !voice.done);
      if (caps) {
        const count = live.reduce((total, voice) => total + (voice.group === group ? 1 : 0), 0);
        if (count >= (compact ? caps[1] : caps[0])) {
          const victim = pickVictim(group);
          if (!victim || victim.level > options.gain * 1.2) {
            rejected += 1;
            return false;
          }
          silence(victim);
        }
      }
      if (live.length >= maxVoices) {
        const victim = pickVictim(null);
        if (!victim || victim.priority > priority) {
          rejected += 1;
          return false;
        }
        silence(victim);
      }
      const source = context.createBufferSource();
      source.buffer = options.buffer;
      const rate = options.rate ?? 1;
      source.playbackRate.value = rate;
      const gain = context.createGain();
      gain.gain.value = options.gain;
      source.connect(gain);
      let tail: AudioNode = gain;
      let filter: BiquadFilterNode | null = null;
      if (options.cutoff !== undefined && options.cutoff < 16000) {
        filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = Math.max(80, options.cutoff);
        filter.Q.value = 0.5;
        tail.connect(filter);
        tail = filter;
      }
      let panner: PannerNode | null = null;
      const bus = buses[options.bus ?? 'sfx'];
      if (options.position) {
        panner = makePanner();
        setPosition(panner, options.position);
        tail.connect(panner);
        panner.connect(bus);
      } else tail.connect(bus);
      let send: GainNode | null = null;
      if (options.send && options.send > 0.002) {
        send = context.createGain();
        send.gain.value = options.send;
        tail.connect(send);
        send.connect(reverbIn);
      }
      const startsAt = now() + Math.max(0, options.delay ?? 0);
      const offset = Math.max(0, options.offset ?? 0);
      const voice: Voice = {
        source,
        gain,
        filter,
        panner,
        send,
        priority,
        group,
        level: options.gain,
        startsAt,
        endsAt: startsAt + (options.buffer.duration - offset) / rate,
        done: false,
      };
      source.onended = () => {
        release(voice);
      };
      source.start(startsAt, offset);
      voices.push(voice);
      played += 1;
      peakVoices = Math.max(peakVoices, voices.length);
      return true;
    },
    chain: (busName, positional) => {
      const input = context.createGain();
      const level = context.createGain();
      level.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 20000;
      filter.Q.value = 0.5;
      const send = context.createGain();
      send.gain.value = 0;
      input.connect(level);
      level.connect(filter);
      const panner = positional ? makePanner() : null;
      if (panner) {
        filter.connect(panner);
        panner.connect(buses[busName]);
      } else filter.connect(buses[busName]);
      filter.connect(send);
      send.connect(diffuseIn);
      let disposed = false;
      const chain: Chain = {
        input,
        set: (params) => {
          if (disposed) return;
          const at = now();
          const tau = params.tau ?? 0.06;
          level.gain.setTargetAtTime(params.gain, at, tau);
          filter.frequency.setTargetAtTime(Math.max(80, Math.min(20000, params.cutoff ?? 20000)), at, tau);
          send.gain.setTargetAtTime(params.send ?? 0, at, tau);
          if (panner && params.position) {
            panner.panningModel = spatial ? 'HRTF' : 'equalpower';
            setPosition(panner, params.position);
          }
        },
        dispose: (fade = 0.12) => {
          if (disposed) return;
          disposed = true;
          chains.delete(chain);
          const at = now();
          level.gain.cancelScheduledValues(at);
          level.gain.setTargetAtTime(0, at, fade / 3);
          window.setTimeout(
            () => {
              input.disconnect();
              level.disconnect();
              filter.disconnect();
              panner?.disconnect();
              send.disconnect();
            },
            fade * 1000 + 120,
          );
        },
      };
      chains.add(chain);
      return chain;
    },
    setListener: (position, forward, up) => {
      const listener = context.listener;
      if (listener.positionX) {
        listener.positionX.value = position.x;
        listener.positionY.value = position.y;
        listener.positionZ.value = position.z;
        listener.forwardX.value = forward.x;
        listener.forwardY.value = forward.y;
        listener.forwardZ.value = forward.z;
        listener.upX.value = up.x;
        listener.upY.value = up.y;
        listener.upZ.value = up.z;
      } else {
        listener.setPosition(position.x, position.y, position.z);
        listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
    },
    setSpace: (next, impulse, wet) => {
      const at = now();
      const current = wets[active === 0 ? 0 : 1];
      if (next !== space && impulse) {
        if (impulse.sampleRate !== context.sampleRate) return false;
        const target = active === 0 ? 1 : 0;
        const convolver = context.createConvolver();
        convolver.normalize = false;
        try {
          convolver.buffer = impulse;
        } catch {
          return false;
        }
        const previous = convolvers[target];
        if (previous) {
          reverbIn.disconnect(previous);
          diffuseIn.disconnect(previous);
          previous.disconnect();
        }
        reverbIn.connect(convolver);
        diffuseIn.connect(convolver);
        convolver.connect(wets[target]);
        convolvers[target] = convolver;
        wets[target].gain.cancelScheduledValues(at);
        wets[target].gain.setValueAtTime(0, at);
        wets[target].gain.setTargetAtTime(wet, at, 0.25);
        current.gain.setTargetAtTime(0, at, 0.25);
        active = target;
        space = next;
        return true;
      }
      if (next === space) current.gain.setTargetAtTime(wet, at, 0.3);
      return false;
    },
    setEcho: (left, right, feedback, level) => {
      const at = now();
      echoes[0].delay.delayTime.setTargetAtTime(Math.max(0.02, Math.min(0.9, left)), at, 0.4);
      echoes[1].delay.delayTime.setTargetAtTime(Math.max(0.02, Math.min(0.9, right)), at, 0.4);
      echoes[0].feedback.gain.setTargetAtTime(feedback, at, 0.3);
      echoes[1].feedback.gain.setTargetAtTime(feedback, at, 0.3);
      echoIn.gain.setTargetAtTime(level, at, 0.3);
    },
    setLevels: (volume, ambienceLevel) => {
      const at = now();
      master.gain.setTargetAtTime(volume * MASTER_TRIM, at, 0.05);
      ambience.gain.setTargetAtTime(ambienceLevel, at, 0.1);
    },
    setOutdoor: (gain, cutoff) => {
      const at = now();
      outdoorGain.gain.setTargetAtTime(gain, at, 0.35);
      outdoorFilter.frequency.setTargetAtTime(Math.max(200, Math.min(20000, cutoff)), at, 0.35);
    },
    muffle: (cutoff, tau) => {
      muffler.frequency.setTargetAtTime(Math.max(200, Math.min(20000, cutoff)), now(), tau);
    },
    duck: (amount, hold) => {
      const at = now();
      ducker.gain.cancelScheduledValues(at);
      ducker.gain.setTargetAtTime(Math.max(0.05, 1 - amount), at, 0.02);
      ducker.gain.setTargetAtTime(1, at + hold, 0.8);
    },
    setSpatial: (hrtf) => {
      spatial = hrtf;
    },
    meter: () => {
      if (!analyser) return { peak: 0, rms: 0 };
      const data = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(data);
      let peak = 0;
      let sum = 0;
      for (const value of data) {
        peak = Math.max(peak, Math.abs(value));
        sum += value * value;
      }
      return { peak, rms: Math.sqrt(sum / data.length) };
    },
    stats: () => ({
      voices: voices.filter((voice) => !voice.done).length,
      peakVoices,
      played,
      stolen,
      rejected,
      chains: chains.size,
      space,
    }),
    dispose: () => {
      for (const voice of [...voices]) {
        try {
          voice.source.stop();
        } catch {
          voice.done = true;
        }
        release(voice);
      }
      for (const chain of [...chains]) chain.dispose(0.03);
      output.gain.setTargetAtTime(0, now(), 0.02);
      window.setTimeout(() => {
        reverbIn.disconnect();
        diffuseIn.disconnect();
        echoIn.disconnect();
        for (const echo of echoes) {
          echo.feedback.disconnect();
          echo.delay.disconnect();
        }
        for (const convolver of convolvers) convolver?.disconnect();
        convolvers.fill(null);
        output.disconnect();
      }, 120);
    },
  };
  return mixer;
}

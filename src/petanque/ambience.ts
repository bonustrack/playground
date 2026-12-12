export function squareAudio(audio: AudioContext, dry: GainNode, output: AudioNode): () => void {
  const sources: AudioScheduledSourceNode[] = [];
  const timers: number[] = [];
  const start = audio.currentTime;
  const random = (low: number, high: number): number => low + Math.random() * (high - low);
  const impulse = audio.createBuffer(2, Math.floor(audio.sampleRate * 0.87), audio.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = impulse.getChannelData(side);
    for (let i = Math.round(0.052 * audio.sampleRate); i < data.length; i++) {
      data[i] = random(-1, 1) * 0.017 * Math.exp((-8 * i) / audio.sampleRate);
    }
    for (const time of [0.032, 0.051, 0.078, 0.102, 0.143]) {
      data[Math.floor((time + random(-0.004, 0.004)) * audio.sampleRate)] = random(0.19, 0.53) * Math.exp(-5 * time);
    }
  }
  const reflections = audio.createConvolver();
  reflections.normalize = false;
  reflections.buffer = impulse;
  const wet = audio.createGain();
  wet.gain.value = 0.24;
  dry.connect(reflections).connect(wet).connect(output);
  const bed = audio.createGain();
  bed.gain.setValueAtTime(0, start);
  bed.gain.linearRampToValueAtTime(1, start + 1.35);
  bed.connect(dry);
  const air = audio.createBuffer(1, Math.round(audio.sampleRate * 3.7), audio.sampleRate);
  const samples = air.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = random(-1, 1);
  const modulate = (param: AudioParam, hz: number, depth: number): void => {
    const wave = audio.createOscillator();
    wave.frequency.value = hz;
    const gain = audio.createGain();
    gain.gain.value = depth;
    wave.connect(gain).connect(param);
    wave.start();
    sources.push(wave);
  };
  const band = (hz: number, q: number, level: number, pan: number): GainNode => {
    const noise = audio.createBufferSource();
    noise.buffer = air;
    noise.playbackRate.value = random(0.81, 1.23);
    noise.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = q;
    const gain = audio.createGain();
    gain.gain.value = level;
    const position = audio.createStereoPanner();
    position.pan.value = pan;
    noise.connect(filter).connect(gain).connect(position).connect(bed);
    noise.start(start, random(0, 3));
    sources.push(noise);
    modulate(filter.frequency, random(0.067, 0.19), hz * 0.067);
    modulate(gain.gain, random(0.087, 0.26), level * 0.42);
    return gain;
  };
  const cicadas = band(5420, 9, 0.012, -0.44);
  modulate(cicadas.gain, 43, 0.0045);
  modulate(cicadas.gain, 5.34, 0.002);
  const far = band(4200, 14, 0.007, 0.62);
  modulate(far.gain, 36, 0.0033);
  const leaves = band(1150, 0.55, 0.014, -0.1);
  modulate(leaves.gain, 0.059, 0.006);
  band(2920, 1.4, 0.013, 0.55);
  band(530, 0.82, 0.011, 0.51);
  for (const hz of [201, 327, 607, 986]) {
    const voices = band(hz, 3.2, hz > 500 ? 0.009 : 0.023, -0.64);
    modulate(voices.gain, random(2.8, 4.3), voices.gain.value * 0.3);
  }
  const sing = (when: number, from: number, to: number, duration: number, volume: number, pan: number): void => {
    const note = audio.createOscillator();
    note.frequency.setValueAtTime(from, when);
    note.frequency.exponentialRampToValueAtTime(to, when + duration * 0.76);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.00001, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + duration * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.00001, when + duration);
    const position = audio.createStereoPanner();
    position.pan.value = pan;
    note.connect(gain).connect(position).connect(bed);
    note.start(when);
    note.stop(when + duration);
  };
  const phrase = (): void => {
    const pan = random(-0.85, 0.85);
    const pitch = random(1850, 2840);
    for (let i = 0; i < 4; i++) {
      sing(
        audio.currentTime + i * 0.142,
        pitch * random(0.81, 1.32),
        pitch * (i % 2 ? 0.85 : 1.43),
        random(0.103, 0.211),
        random(0.004, 0.009),
        pan,
      );
    }
    timers[0] = window.setTimeout(phrase, random(6400, 18300));
  };
  const trickle = (): void => {
    for (let i = 0; i < 7; i++) {
      const pitch = random(740, 2170);
      sing(audio.currentTime + random(0.01, 1.27), pitch, pitch * 1.49, 0.064, random(0.0007, 0.0036), 0.58);
    }
    timers[1] = window.setTimeout(trickle, 1250);
  };
  timers[0] = window.setTimeout(phrase, random(2000, 5900));
  trickle();
  return () => {
    for (const id of timers) window.clearTimeout(id);
    for (const node of sources) {
      node.stop();
      node.disconnect();
    }
    reflections.disconnect();
    wet.disconnect();
    bed.disconnect();
  };
}

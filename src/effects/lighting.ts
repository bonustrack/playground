import type { Pose } from './face';

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const patches = [[50, 205, 116], [280, 425, 345], [151, 108, 337], [6, 197, 4]];
const median = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1] ?? 0;

export interface Lighting {
  gain: [number, number, number];
  cheek: [number, number, number];
  side: number;
  top: number;
  softness: number;
  beard: number;
}

export function createLighting() {
  const probe = document.createElement('canvas');
  probe.width = 160;
  probe.height = 144;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  const state: Lighting = { gain: [1, 1, 1], cheek: [0.775, 0.56, 0.416], side: 0, top: 0, softness: 0.35, beard: 0.035 };
  let last = -Infinity;
  const sample = (frame: HTMLCanvasElement, pose: Pose | null, now: number): void => {
    if (!ctx || now - last < 190) return;
    const rate = 1 - Math.exp((last - now) / 320);
    last = now;
    const w = probe.width;
    const h = probe.height;
    ctx.drawImage(frame, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const levels: number[] = [];
    let red = 0;
    let blue = 0;
    let neutrals = 0;
    let detail = 0;
    let count = 0;
    const skin = [0, 0, 0];
    let skinCount = 0;
    const patch = (x: number, y: number): number => {
      let sum = 0;
      let hits = 0;
      for (let j = y - 2; j <= y + 2; j++) {
        for (let i = x - 2; i <= x + 2; i++) {
          if (i < 1 || j < 0 || i >= w || j >= h) continue;
          const k = (j * w + i) * 4;
          const r = pixels[k] ?? 0;
          const g = pixels[k + 1] ?? 0;
          const b = pixels[k + 2] ?? 0;
          const l = 0.299 * r + 0.587 * g + 0.114 * b;
          if (l < 14 || Math.max(r, g, b) > 248) continue;
          if (Math.max(r, g, b) - Math.min(r, g, b) < l * 0.21 && l > 90) {
            red += r / l - 1;
            blue += b / l - 1;
            neutrals++;
          }
          if (pose && r >= g && r >= b && l > 28 && l < 232) {
            skin[0] = (skin[0] ?? 0) + r;
            skin[1] = (skin[1] ?? 0) + g;
            skin[2] = (skin[2] ?? 0) + b;
            skinCount++;
          }
          detail += Math.abs(g - (pixels[k - 3] ?? g));
          count++;
          sum += l;
          hits++;
        }
      }
      return hits >= 8 ? sum / hits : 0;
    };
    const read = (id: number, offset = 0): number => {
      const x = (pose?.points[id * 3] ?? frame.width / 2) + (pose?.scale ?? 0) * offset * (pose?.rotation[1] ?? 0);
      const y = (pose?.points[id * 3 + 1] ?? frame.height / 2) + (pose?.scale ?? frame.height) * offset * (pose?.rotation[4] ?? 1);
      return patch(Math.round(x * w / frame.width), Math.round(y * h / frame.height));
    };
    const groups = patches.map((ids, k) => {
      const local = ids.map((id, i) => pose ? read(id) : patch(65 + i * 15, 44 + k * 12)).filter(Boolean);
      levels.push(...local);
      return median(local);
    });
    if (levels.length < 5) return;
    const level = median(levels);
    const left = groups[0] || level;
    const right = groups[1] || level;
    const top = groups[2] || level;
    const reference = 0.6 * level + 0.4 * (levels[Math.floor(levels.length * 0.8)] ?? level);
    const exposure = clamp((reference / 152) ** 0.38, 0.7, 1.18);
    const ease = (a: number, b: number): number => a + rate * (b - a);
    const balance = (value: number): number => clamp(1 + value * 0.65 / Math.max(20, neutrals), 0.92, 1.08);
    state.gain[0] = ease(state.gain[0], exposure * balance(red));
    state.gain[1] = ease(state.gain[1], exposure);
    state.gain[2] = ease(state.gain[2], exposure * balance(blue));
    state.side = ease(state.side, clamp((right - left) / level, -0.38, 0.38));
    state.top = ease(state.top, clamp((top - level) / level, -0.22, 0.32));
    state.softness = ease(state.softness, clamp(0.72 - detail / Math.max(1, count) * 0.055, 0.18, 0.65));
    if (pose && skinCount >= 25) {
      for (let channel = 0; channel < 3; channel++) state.cheek[channel] = ease(state.cheek[channel] ?? 0, (skin[channel] ?? 0) / (255 * skinCount));
    }
    if (pose) {
      const chin = read(152, -0.1);
      let extent = 0.035;
      if (chin > 0 && chin < level * 0.73) {
        for (const distance of [0.08, 0.15, 0.22]) {
          if (Math.abs(read(152, distance) - chin) > 0.16 * level) break;
          extent = distance;
        }
      }
      state.beard = ease(state.beard, extent);
    }
  };
  return { state, sample };
}

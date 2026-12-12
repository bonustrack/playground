import type { Vec3 } from './assets';

export function createFingerLight() {
  const gain: [number, number, number] = [1, 1, 1];
  return (cheek: Vec3, tone: Vec3): Vec3 => {
    for (const channel of [0, 1, 2] as const) gain[channel] = Math.min(1.5, Math.max(0.45, cheek[channel] / tone[channel]));
    return gain;
  };
}

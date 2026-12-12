import type { Vec3 } from './assets';
import { project, type Pose } from './face';

const CHEEK: readonly [number, number, number] = [0.72, 0.6, 0.1];
const PATCH = 3;
const TONE_EVERY = 8;
const TONE_RATE = 0.3;
const GAIN_RANGE = [0.45, 1.5] as const;

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

export function createFingerLight() {
  const probe = document.createElement('canvas');
  probe.width = PATCH * 2;
  probe.height = PATCH * 2;
  const context = probe.getContext('2d', { willReadFrequently: true });
  const point = new Float64Array(3);
  const gain: [number, number, number] = [1, 1, 1];
  let toned = false;
  let frames = 0;

  const sampleTone = (pose: Pose, tone: Vec3, frame: HTMLCanvasElement): void => {
    if (!context) return;
    project(pose, CHEEK[0], CHEEK[1], CHEEK[2], point);
    const x = Math.round(at(point, 0));
    const y = Math.round(at(point, 1));
    if (x < PATCH || y < PATCH || x >= frame.width - PATCH || y >= frame.height - PATCH) return;
    context.drawImage(frame, x - PATCH, y - PATCH, PATCH * 2, PATCH * 2, 0, 0, PATCH * 2, PATCH * 2);
    const data = context.getImageData(0, 0, PATCH * 2, PATCH * 2).data;
    const sum = [0, 0, 0];
    for (let index = 0; index < data.length; index += 4) for (let channel = 0; channel < 3; channel++) sum[channel] = at(sum, channel) + at(data, index + channel);
    const pixels = data.length / 4;
    for (let channel = 0; channel < 3; channel++) {
      const target = Math.min(GAIN_RANGE[1], Math.max(GAIN_RANGE[0], at(sum, channel) / pixels / 255 / Math.max(0.05, at(tone, channel))));
      gain[channel] = toned ? at(gain, channel) + (target - at(gain, channel)) * TONE_RATE : target;
    }
    toned = true;
  };

  return (pose: Pose, tone: Vec3, frame: HTMLCanvasElement): Vec3 | null => {
    if (frames++ % TONE_EVERY === 0) sampleTone(pose, tone, frame);
    return toned ? gain : null;
  };
}

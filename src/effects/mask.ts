const CORE = 0.8;
const FALLBACK_CORE = 0.5;
const SOFT_FROM = 0.35;
const SOFT_TO = 0.7;
const KEEP_SHARE = 0.25;
const MIN_SHARE = 0.004;
const LIKELY = 0.6;
const FAR_REACH = 0.08;
const NEAR_REACH = 0.02;
const UNSEEN = 255;

export interface MaskScratch {
  labels: Int32Array;
  queue: Int32Array;
  reach: Uint8Array;
  alpha: Float32Array;
  spare: Float32Array;
}

export function maskScratch(count: number): MaskScratch {
  return {
    labels: new Int32Array(count),
    queue: new Int32Array(count),
    reach: new Uint8Array(count),
    alpha: new Float32Array(count),
    spare: new Float32Array(count),
  };
}

const smoothstep = (value: number): number => {
  const t = Math.min(1, Math.max(0, (value - SOFT_FROM) / (SOFT_TO - SOFT_FROM)));
  return t * t * (3 - 2 * t);
};

function labelCores(confidence: Float32Array, width: number, threshold: number, scratch: MaskScratch): number[] {
  const { labels, queue } = scratch;
  const count = confidence.length;
  labels.fill(0);
  const areas = [0];
  for (let start = 0; start < count; start++) {
    if (labels[start] !== 0 || (confidence[start] ?? 0) <= threshold) continue;
    const label = areas.length;
    let area = 0;
    let top = 0;
    labels[start] = label;
    queue[top++] = start;
    while (top > 0) {
      const index = queue[--top] ?? 0;
      area += 1;
      const x = index % width;
      const left = index - 1;
      if (x > 0 && labels[left] === 0 && !((confidence[left] ?? 0) <= threshold)) {
        labels[left] = label;
        queue[top++] = left;
      }
      const right = index + 1;
      if (x < width - 1 && right < count && labels[right] === 0 && !((confidence[right] ?? 0) <= threshold)) {
        labels[right] = label;
        queue[top++] = right;
      }
      const up = index - width;
      if (up >= 0 && labels[up] === 0 && !((confidence[up] ?? 0) <= threshold)) {
        labels[up] = label;
        queue[top++] = up;
      }
      const down = index + width;
      if (down < count && labels[down] === 0 && !((confidence[down] ?? 0) <= threshold)) {
        labels[down] = label;
        queue[top++] = down;
      }
    }
    areas.push(area);
  }
  return areas;
}

function grow(confidence: Float32Array, width: number, threshold: number, share: number, scratch: MaskScratch): void {
  const { queue, reach } = scratch;
  const count = confidence.length;
  const limit = Math.max(2, Math.round(width * share));
  let head = 0;
  let tail = 0;
  for (let index = 0; index < count; index++) {
    if (reach[index] === UNSEEN) continue;
    reach[index] = 0;
    queue[tail++] = index;
  }
  while (head < tail) {
    const index = queue[head++] ?? 0;
    const step = (reach[index] ?? 0) + 1;
    if (step > limit) continue;
    const x = index % width;
    const left = index - 1;
    if (x > 0 && reach[left] === UNSEEN && !((confidence[left] ?? 0) <= threshold)) {
      reach[left] = step;
      queue[tail++] = left;
    }
    const right = index + 1;
    if (x < width - 1 && right < count && reach[right] === UNSEEN && !((confidence[right] ?? 0) <= threshold)) {
      reach[right] = step;
      queue[tail++] = right;
    }
    const up = index - width;
    if (up >= 0 && reach[up] === UNSEEN && !((confidence[up] ?? 0) <= threshold)) {
      reach[up] = step;
      queue[tail++] = up;
    }
    const down = index + width;
    if (down < count && reach[down] === UNSEEN && !((confidence[down] ?? 0) <= threshold)) {
      reach[down] = step;
      queue[tail++] = down;
    }
  }
}

function blurPass(source: Float32Array, target: Float32Array, width: number, height: number): void {
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      target[row + x] =
        ((source[row + Math.max(0, x - 1)] ?? 0) + (source[row + x] ?? 0) + (source[row + Math.min(width - 1, x + 1)] ?? 0)) / 3;
    }
  }
  for (let y = 0; y < height; y++) {
    const up = Math.max(0, y - 1) * width;
    const down = Math.min(height - 1, y + 1) * width;
    for (let x = 0; x < width; x++)
      source[y * width + x] = ((target[up + x] ?? 0) + (target[y * width + x] ?? 0) + (target[down + x] ?? 0)) / 3;
  }
}

export function refineMask(confidence: Float32Array, width: number, height: number, scratch: MaskScratch, out: Uint8ClampedArray): void {
  const minimum = confidence.length * MIN_SHARE;
  let areas = labelCores(confidence, width, CORE, scratch);
  if (Math.max(...areas) < minimum) areas = labelCores(confidence, width, FALLBACK_CORE, scratch);
  const largest = Math.max(...areas);
  const floor = Math.max(largest * KEEP_SHARE, minimum);
  const keep = areas.map((area, label) => label !== 0 && (area >= floor || area === largest));
  const { labels, reach, alpha, spare } = scratch;
  for (let index = 0; index < confidence.length; index++) reach[index] = keep[labels[index] ?? 0] ? 0 : UNSEEN;
  grow(confidence, width, LIKELY, FAR_REACH, scratch);
  grow(confidence, width, SOFT_FROM, NEAR_REACH, scratch);
  for (let index = 0; index < confidence.length; index++) alpha[index] = reach[index] === UNSEEN ? 0 : smoothstep(confidence[index] ?? 0);
  blurPass(alpha, spare, width, height);
  blurPass(alpha, spare, width, height);
  for (let index = 0; index < confidence.length; index++) out[index * 4 + 3] = (alpha[index] ?? 0) * 255;
}

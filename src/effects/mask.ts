const PERSON = 0.5;
const CORE = 0.85;
const CORE_SHARE = 0.2;
const SOFT_FROM = 0.45;
const SOFT_TO = 0.85;
const KEEP_SHARE = 0.25;
const MIN_SHARE = 0.004;
const GROW = 3;

export interface MaskScratch {
  labels: Int32Array;
  stack: Int32Array;
  kept: Uint8Array;
  grown: Uint8Array;
  alpha: Float32Array;
  blurred: Float32Array;
}

export function maskScratch(count: number): MaskScratch {
  return {
    labels: new Int32Array(count),
    stack: new Int32Array(count),
    kept: new Uint8Array(count),
    grown: new Uint8Array(count),
    alpha: new Float32Array(count),
    blurred: new Float32Array(count),
  };
}

const smoothstep = (value: number): number => {
  const t = Math.min(1, Math.max(0, (value - SOFT_FROM) / (SOFT_TO - SOFT_FROM)));
  return t * t * (3 - 2 * t);
};

function keepPeople(confidence: Float32Array, width: number, scratch: MaskScratch): void {
  const { labels, stack, kept } = scratch;
  labels.fill(0);
  const areas = [0];
  const cores = [0];
  for (let start = 0; start < confidence.length; start++) {
    if (labels[start] !== 0 || (confidence[start] ?? 0) <= PERSON) continue;
    const label = areas.length;
    let area = 0;
    let core = 0;
    let top = 0;
    stack[top++] = start;
    labels[start] = label;
    const visit = (next: number): void => {
      if (next < 0 || next >= confidence.length || labels[next] !== 0 || (confidence[next] ?? 0) <= PERSON) return;
      labels[next] = label;
      stack[top++] = next;
    };
    while (top > 0) {
      const index = stack[--top] ?? 0;
      area += 1;
      if ((confidence[index] ?? 0) > CORE) core += 1;
      const x = index % width;
      if (x > 0) visit(index - 1);
      if (x < width - 1) visit(index + 1);
      visit(index - width);
      visit(index + width);
    }
    areas.push(area);
    cores.push(core);
  }
  const largest = Math.max(...areas);
  const floor = Math.max(largest * KEEP_SHARE, confidence.length * MIN_SHARE);
  const surest = cores.indexOf(Math.max(...cores));
  const keep = areas.map(
    (area, label) =>
      label !== 0 && ((area >= floor && (cores[label] ?? 0) >= area * CORE_SHARE) || label === (surest > 0 ? surest : areas.indexOf(largest))),
  );
  for (let index = 0; index < confidence.length; index++) kept[index] = keep[labels[index] ?? 0] === true ? 1 : 0;
}

function grow(source: Uint8Array, target: Uint8Array, width: number, height: number, radius: number): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let on = 0;
      for (let dx = -radius; dx <= radius && on === 0; dx++) {
        const nx = x + dx;
        if (nx >= 0 && nx < width) on = source[y * width + nx] ?? 0;
      }
      target[y * width + x] = on;
    }
  }
  source.set(target);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let on = 0;
      for (let dy = -radius; dy <= radius && on === 0; dy++) {
        const ny = y + dy;
        if (ny >= 0 && ny < height) on = source[ny * width + x] ?? 0;
      }
      target[y * width + x] = on;
    }
  }
}

function boxBlur(source: Float32Array, target: Float32Array, width: number, height: number): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const left = source[y * width + Math.max(0, x - 1)] ?? 0;
      const right = source[y * width + Math.min(width - 1, x + 1)] ?? 0;
      target[y * width + x] = (left + (source[y * width + x] ?? 0) + right) / 3;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const up = target[Math.max(0, y - 1) * width + x] ?? 0;
      const down = target[Math.min(height - 1, y + 1) * width + x] ?? 0;
      source[y * width + x] = (up + (target[y * width + x] ?? 0) + down) / 3;
    }
  }
}

export function refineMask(confidence: Float32Array, width: number, height: number, scratch: MaskScratch, out: Uint8ClampedArray): void {
  keepPeople(confidence, width, scratch);
  grow(scratch.kept, scratch.grown, width, height, GROW);
  const { grown, alpha, blurred } = scratch;
  for (let index = 0; index < confidence.length; index++) alpha[index] = grown[index] ? smoothstep(confidence[index] ?? 0) : 0;
  boxBlur(alpha, blurred, width, height);
  for (let index = 0; index < confidence.length; index++) out[index * 4 + 3] = (alpha[index] ?? 0) * 255;
}

import { callCache } from '../history';

const CELLS = 8;
const MAX_KNOWN = 256;

interface Blockie {
  background: string;
  color: string;
  spot: string;
  colorCells: string;
  spotCells: string;
  url: string;
}

const known = callCache(new Map<string, { blockie: Blockie; warm: HTMLImageElement | null }>());

function seeded(seed: string): () => number {
  const state = new Int32Array(4);
  for (let index = 0; index < seed.length; index++) {
    const value = state[index % 4] ?? 0;
    state[index % 4] = (value << 5) - value + seed.charCodeAt(index);
  }
  return () => {
    const first = state[0] ?? 0;
    const last = state[3] ?? 0;
    const mixed = first ^ (first << 11);
    state.copyWithin(0, 1);
    state[3] = last ^ (last >> 19) ^ mixed ^ (mixed >> 8);
    return (state[3] >>> 0) / 2 ** 31;
  };
}

export function blockie(address: string): Blockie {
  const seed = address.toLowerCase();
  const cached = known.get(seed);
  if (cached) return cached.blockie;
  const random = seeded(seed);
  const color = (): string => {
    const hue = Math.floor(random() * 360) % 360;
    const saturation = Math.min(100, random() * 60 + 40);
    const lightness = Math.min(100, (random() + random() + random() + random()) * 25);
    return `hsl(${hue},${saturation}%,${lightness}%)`;
  };
  const [front, background, spot] = [color(), color(), color()];
  let colorCells = '';
  let spotCells = '';
  for (let y = 0; y < CELLS; y++) {
    const half = Array.from({ length: CELLS / 2 }, () => Math.floor(random() * 2.3));
    half.concat([...half].reverse()).forEach((cell, x) => {
      if (cell === 1) colorCells += `M${x} ${y}h1v1h-1z`;
      else if (cell > 1) spotCells += `M${x} ${y}h1v1h-1z`;
    });
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 ${CELLS} ${CELLS}" shape-rendering="crispEdges">` +
    `<path fill="${background}" d="M0 0h${CELLS}v${CELLS}H0z"/><path fill="${front}" d="${colorCells}"/><path fill="${spot}" d="${spotCells}"/></svg>`;
  const made: Blockie = { background, color: front, spot, colorCells, spotCells, url: `data:image/svg+xml,${encodeURIComponent(svg)}` };
  const warm = typeof Image === 'function' ? new Image() : null;
  if (warm) warm.src = made.url;
  if (known.size >= MAX_KNOWN) known.clear();
  known.set(seed, { blockie: made, warm });
  return made;
}

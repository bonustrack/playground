import type { BackgroundId, FilterId } from './settings';

export interface Point {
  x: number;
  y: number;
}

export interface Face {
  eyeL: Point;
  eyeR: Point;
  brow: Point;
  nose: Point;
  underNose: Point;
  lipTop: Point;
  lipBottom: Point;
  top: Point;
  cheekL: Point;
  cheekR: Point;
  width: number;
  angle: number;
  open: number;
}

type Ctx = CanvasRenderingContext2D;
type Landmark = { x: number; y: number };

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const gap = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function faceFromLandmarks(marks: readonly Landmark[], width: number, height: number): Face | null {
  if (marks.length < 468) return null;
  const at = (index: number): Point => ({ x: (marks[index]?.x ?? 0) * width, y: (marks[index]?.y ?? 0) * height });
  const eyeL = mid(at(33), at(133));
  const eyeR = mid(at(362), at(263));
  const lipTop = at(13);
  const lipBottom = at(14);
  const mouthWidth = gap(at(61), at(291)) || 1;
  return {
    eyeL,
    eyeR,
    brow: at(168),
    nose: at(1),
    underNose: at(2),
    lipTop,
    lipBottom,
    top: at(10),
    cheekL: at(50),
    cheekR: at(280),
    width: gap(at(234), at(454)),
    angle: Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x),
    open: Math.min(1, Math.max(0, (gap(lipTop, lipBottom) / mouthWidth) * 2.4 - 0.2)),
  };
}

export const SAMPLE_FACE: Face = {
  eyeL: { x: 25, y: 33 },
  eyeR: { x: 39, y: 33 },
  brow: { x: 32, y: 31 },
  nose: { x: 32, y: 39 },
  underNose: { x: 32, y: 41 },
  lipTop: { x: 32, y: 45 },
  lipBottom: { x: 32, y: 47 },
  top: { x: 32, y: 20 },
  cheekL: { x: 23, y: 41 },
  cheekR: { x: 41, y: 41 },
  width: 34,
  angle: 0,
  open: 0.5,
};

export function drawSampleFace(ctx: Ctx): void {
  const sky = ctx.createLinearGradient(0, 0, 0, 64);
  sky.addColorStop(0, '#dfe7ff');
  sky.addColorStop(1, '#f6f1ff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#f2c4a0';
  ctx.beginPath();
  ctx.ellipse(32, 37, 17, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3b2a20';
  for (const eye of [SAMPLE_FACE.eyeL, SAMPLE_FACE.eyeR]) {
    ctx.beginPath();
    ctx.arc(eye.x, eye.y, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#a0523c';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(27, 45);
  ctx.quadraticCurveTo(32, 49, 37, 45);
  ctx.stroke();
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function stars(ctx: Ctx, w: number, h: number, count: number, maxY: number): void {
  const random = seeded(7);
  for (let index = 0; index < count; index++) {
    const size = random() * 1.6 + 0.4;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + random() * 0.65})`;
    ctx.beginPath();
    ctx.arc(random() * w, random() * h * maxY, (size * Math.max(w, h)) / 900, 0, Math.PI * 2);
    ctx.fill();
  }
}

function vertical(ctx: Ctx, h: number, stops: readonly (readonly [number, string])[]): CanvasGradient {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
}

export function drawScene(ctx: Ctx, id: BackgroundId, w: number, h: number): void {
  const unit = Math.max(w, h);
  if (id === 'sunset') {
    ctx.fillStyle = vertical(ctx, h, [
      [0, '#2b1055'],
      [0.45, '#b8336a'],
      [0.7, '#ff8c42'],
      [1, '#ffd166'],
    ]);
    ctx.fillRect(0, 0, w, h);
    const sunY = h * 0.68;
    const radius = unit * 0.16;
    const glow = ctx.createRadialGradient(w / 2, sunY, radius * 0.6, w / 2, sunY, radius * 2.6);
    glow.addColorStop(0, 'rgba(255, 214, 120, 0.55)');
    glow.addColorStop(1, 'rgba(255, 214, 120, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = vertical(ctx, h, [
      [0.5, '#fff3b0'],
      [0.75, '#ff7b54'],
    ]);
    ctx.beginPath();
    ctx.arc(w / 2, sunY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a0f3d';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, h * 0.8 - Math.sin(x / (w / 5)) * h * 0.05 - Math.sin(x / (w / 13)) * h * 0.02);
    ctx.lineTo(w, h);
    ctx.fill();
    return;
  }
  if (id === 'ocean') {
    ctx.fillStyle = vertical(ctx, h, [
      [0, '#6ec6ff'],
      [0.55, '#e3f6ff'],
      [0.56, '#1aa1c9'],
      [1, '#05396b'],
    ]);
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = unit / 400;
    const random = seeded(3);
    for (let row = 0; row < 14; row++) {
      const y = h * (0.6 + (row / 14) * 0.4);
      const span = (w / 10) * (0.5 + row / 14);
      for (let x = random() * span; x < w; x += span * (1.4 + random())) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + span / 4, y - h * 0.008, x + span / 2, y);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const [cx, cy, s] of [
      [0.2, 0.18, 1],
      [0.72, 0.12, 0.8],
    ] as const) {
      for (const [dx, dy, r] of [
        [0, 0, 0.05],
        [0.05, -0.02, 0.06],
        [0.1, 0, 0.045],
      ] as const) {
        ctx.beginPath();
        ctx.arc(w * (cx + dx * s), h * (cy + dy * s), unit * r * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }
  if (id === 'night' || id === 'aurora') {
    ctx.fillStyle =
      id === 'night'
        ? vertical(ctx, h, [
            [0, '#050b24'],
            [0.7, '#172a5a'],
            [1, '#2b3f73'],
          ])
        : vertical(ctx, h, [
            [0, '#020812'],
            [0.6, '#0b2530'],
            [1, '#0f3a3a'],
          ]);
    ctx.fillRect(0, 0, w, h);
    stars(ctx, w, h, id === 'night' ? 220 : 120, id === 'night' ? 0.85 : 0.6);
    if (id === 'night') {
      const moonX = w * 0.78;
      const moonY = h * 0.2;
      const r = unit * 0.06;
      const halo = ctx.createRadialGradient(moonX, moonY, r, moonX, moonY, r * 4);
      halo.addColorStop(0, 'rgba(255, 244, 214, 0.25)');
      halo.addColorStop(1, 'rgba(255, 244, 214, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff4d6';
      ctx.beginPath();
      ctx.arc(moonX, moonY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0b1638';
      ctx.beginPath();
      ctx.arc(moonX + r * 0.45, moonY - r * 0.2, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const bands = [
      ['rgba(64, 255, 170, 0.10)', 0.3, 0],
      ['rgba(120, 90, 255, 0.08)', 0.42, 1.7],
      ['rgba(40, 220, 255, 0.08)', 0.24, 3.1],
    ] as const;
    ctx.lineCap = 'round';
    for (const [color, y, phase] of bands) {
      ctx.strokeStyle = color;
      for (let pass = 0; pass < 6; pass++) {
        ctx.lineWidth = unit * (0.02 + pass * 0.02);
        ctx.beginPath();
        for (let x = -w * 0.1; x <= w * 1.1; x += w / 30) {
          const yy = h * y + Math.sin(x / (w / 3) + phase) * h * 0.08 + Math.sin(x / (w / 7) + phase) * h * 0.03;
          if (x <= -w * 0.1) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#04110f';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 40) ctx.lineTo(x, h * 0.86 - Math.abs(Math.sin(x / (w / 9))) * h * 0.08);
    ctx.lineTo(w, h);
    ctx.fill();
    return;
  }
  const light = ctx.createRadialGradient(w * 0.5, h * 0.4, unit * 0.05, w * 0.5, h * 0.45, unit * 0.75);
  light.addColorStop(0, '#f4f1ec');
  light.addColorStop(0.6, '#cfc8be');
  light.addColorStop(1, '#8f877d');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  ctx.fillRect(0, h * 0.82, w, h * 0.18);
}

function heart(ctx: Ctx, x: number, y: number, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.35);
  ctx.bezierCurveTo(x - size * 0.9, y - size * 0.25, x - size * 0.45, y - size * 0.95, x, y - size * 0.45);
  ctx.bezierCurveTo(x + size * 0.45, y - size * 0.95, x + size * 0.9, y - size * 0.25, x, y + size * 0.35);
  ctx.fill();
}

function shades(ctx: Ctx, face: Face): void {
  const d = gap(face.eyeL, face.eyeR);
  const lensW = d * 0.78;
  const lensH = d * 0.5;
  for (const side of [-1, 1]) {
    const x = (side * d) / 2;
    const glass = ctx.createLinearGradient(x - lensW / 2, -lensH / 2, x + lensW / 2, lensH / 2);
    glass.addColorStop(0, '#2c2f48');
    glass.addColorStop(0.55, '#0b0b12');
    glass.addColorStop(1, '#3d2b5c');
    ctx.fillStyle = glass;
    ctx.strokeStyle = '#050507';
    ctx.lineWidth = d * 0.07;
    ctx.beginPath();
    ctx.roundRect(x - lensW / 2, -lensH / 2, lensW, lensH, [lensH * 0.2, lensH * 0.2, lensH * 0.55, lensH * 0.55]);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = d * 0.05;
    ctx.beginPath();
    ctx.moveTo(x - lensW * 0.3, -lensH * 0.15);
    ctx.lineTo(x - lensW * 0.1, -lensH * 0.32);
    ctx.stroke();
  }
  ctx.strokeStyle = '#050507';
  ctx.lineWidth = d * 0.07;
  ctx.beginPath();
  ctx.moveTo(-d / 2 + lensW / 2, -lensH * 0.2);
  ctx.quadraticCurveTo(0, -lensH * 0.45, d / 2 - lensW / 2, -lensH * 0.2);
  ctx.moveTo(-d / 2 - lensW / 2, -lensH * 0.3);
  ctx.lineTo(-d * 1.05, -lensH * 0.2);
  ctx.moveTo(d / 2 + lensW / 2, -lensH * 0.3);
  ctx.lineTo(d * 1.05, -lensH * 0.2);
  ctx.stroke();
}

function crown(ctx: Ctx, u: number): void {
  const w = u * 0.78;
  const h = u * 0.42;
  const base = -u * 0.02;
  const gold = ctx.createLinearGradient(0, base - h, 0, base);
  gold.addColorStop(0, '#fff1a8');
  gold.addColorStop(0.5, '#ffc93c');
  gold.addColorStop(1, '#e0911b');
  ctx.fillStyle = gold;
  ctx.strokeStyle = '#a8640c';
  ctx.lineWidth = u * 0.015;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-w / 2, base);
  ctx.lineTo(-w / 2, base - h * 0.62);
  ctx.lineTo(-w / 4, base - h * 0.35);
  ctx.lineTo(0, base - h);
  ctx.lineTo(w / 4, base - h * 0.35);
  ctx.lineTo(w / 2, base - h * 0.62);
  ctx.lineTo(w / 2, base);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffdf6e';
  ctx.fillRect(-w / 2, base - h * 0.2, w, h * 0.2);
  ctx.strokeRect(-w / 2, base - h * 0.2, w, h * 0.2);
  const jewels: [number, number, string][] = [
    [0, base - h, '#ff3b6b'],
    [-w / 2, base - h * 0.62, '#3b8bff'],
    [w / 2, base - h * 0.62, '#3b8bff'],
    [-w / 4, base - h * 0.1, '#2ed47a'],
    [0, base - h * 0.1, '#ff3b6b'],
    [w / 4, base - h * 0.1, '#2ed47a'],
  ];
  for (const [x, y, color] of jewels) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, u * 0.035, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.arc(x - u * 0.01, y - u * 0.012, u * 0.01, 0, Math.PI * 2);
    ctx.fill();
  }
}

function ears(ctx: Ctx, u: number, kind: 'puppy' | 'kitty'): void {
  for (const side of [-1, 1]) {
    ctx.save();
    if (kind === 'puppy') {
      ctx.translate(side * u * 0.42, u * 0.08);
      ctx.rotate(side * 0.35);
      ctx.fillStyle = '#7a4a24';
      ctx.beginPath();
      ctx.ellipse(0, u * 0.12, u * 0.15, u * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b97a4a';
      ctx.beginPath();
      ctx.ellipse(-side * u * 0.02, u * 0.15, u * 0.08, u * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.translate(side * u * 0.28, -u * 0.06);
      ctx.rotate(side * 0.28);
      ctx.fillStyle = '#f0a04b';
      ctx.beginPath();
      ctx.moveTo(-u * 0.15, u * 0.05);
      ctx.quadraticCurveTo(-u * 0.02, -u * 0.34, 0, -u * 0.34);
      ctx.quadraticCurveTo(u * 0.02, -u * 0.34, u * 0.15, u * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffb3c6';
      ctx.beginPath();
      ctx.moveTo(-u * 0.08, u * 0.02);
      ctx.lineTo(0, -u * 0.22);
      ctx.lineTo(u * 0.08, u * 0.02);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function hat(ctx: Ctx, u: number, now: number): void {
  ctx.save();
  ctx.translate(u * 0.08, u * 0.02);
  ctx.rotate(0.22);
  const h = u * 0.62;
  const w = u * 0.42;
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0);
  ctx.lineTo(0, -h);
  ctx.lineTo(w / 2, 0);
  ctx.closePath();
  ctx.save();
  ctx.clip();
  const colors = ['#ff4f8b', '#ffd23f', '#3bceac', '#7b5cff'];
  for (let band = 0; band < 8; band++) {
    ctx.fillStyle = colors[band % colors.length] ?? '#ff4f8b';
    ctx.fillRect(-w, -h + (band * h) / 8 - (h / 8) * 0.5, w * 2, h / 8 + 1);
  }
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  for (let index = 0; index < 5; index++) {
    ctx.beginPath();
    ctx.arc(-w / 2 + (index * w) / 4, 0, u * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }
  const wobble = Math.sin(now / 180) * u * 0.01;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(wobble, -h, u * 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function confetti(ctx: Ctx, u: number, now: number): void {
  const colors = ['#ff4f8b', '#ffd23f', '#3bceac', '#7b5cff', '#ff8a3d'];
  for (let index = 0; index < 28; index++) {
    const x = (((index * 73) % 100) / 100 - 0.5) * u * 2.2;
    const fall = (now / 1000) * (0.18 + (index % 5) * 0.04) + index * 0.37;
    const y = -u * 1.1 + (fall % 1) * u * 2.4;
    ctx.save();
    ctx.translate(x + Math.sin(fall * 6) * u * 0.04, y);
    ctx.rotate(fall * 7 + index);
    ctx.fillStyle = colors[index % colors.length] ?? '#ffd23f';
    ctx.fillRect(-u * 0.02, -u * 0.008, u * 0.04, u * 0.016);
    ctx.restore();
  }
}

export function drawFilter(ctx: Ctx, id: FilterId, face: Face, now: number): void {
  if (id === 'none') return;
  const u = face.width;
  const place = (point: Point, draw: () => void): void => {
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(face.angle);
    draw();
    ctx.restore();
  };
  if (id === 'shades') {
    place(mid(face.eyeL, face.eyeR), () => {
      shades(ctx, face);
    });
    return;
  }
  if (id === 'crown') {
    place(face.top, () => {
      crown(ctx, u);
    });
    return;
  }
  if (id === 'party') {
    place(face.top, () => {
      hat(ctx, u, now);
    });
    place(mid(face.top, face.lipBottom), () => {
      confetti(ctx, u, now);
    });
    return;
  }
  if (id === 'hearts') {
    for (const cheek of [face.cheekL, face.cheekR]) {
      ctx.fillStyle = 'rgba(255, 92, 138, 0.35)';
      ctx.beginPath();
      ctx.ellipse(cheek.x, cheek.y, u * 0.1, u * 0.06, face.angle, 0, Math.PI * 2);
      ctx.fill();
    }
    place(face.top, () => {
      const count = 6;
      const items = Array.from({ length: count }, (_, index) => {
        const turn = now / 1400 + (index / count) * Math.PI * 2;
        return { x: Math.cos(turn) * u * 0.62, y: -u * 0.16 + Math.sin(turn) * u * 0.12, depth: Math.sin(turn), index };
      }).sort((a, b) => a.depth - b.depth);
      for (const item of items) {
        heart(ctx, item.x, item.y, u * (0.1 + (item.depth + 1) * 0.03), item.index % 2 === 0 ? '#ff3b6b' : '#ff8fb1');
      }
    });
    return;
  }
  if (id === 'mustache') {
    place(mid(face.underNose, face.lipTop), () => {
      ctx.fillStyle = '#3b2314';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, -u * 0.02);
        ctx.bezierCurveTo(side * u * 0.12, -u * 0.09, side * u * 0.24, -u * 0.02, side * u * 0.3, -u * 0.09);
        ctx.bezierCurveTo(side * u * 0.33, -u * 0.12, side * u * 0.36, -u * 0.06, side * u * 0.3, -u * 0.03);
        ctx.bezierCurveTo(side * u * 0.22, u * 0.05, side * u * 0.1, u * 0.04, 0, u * 0.02);
        ctx.closePath();
        ctx.fill();
      }
    });
    return;
  }
  place(face.top, () => {
    ears(ctx, u, id);
  });
  place(face.nose, () => {
    if (id === 'puppy') {
      ctx.fillStyle = '#1c1412';
      ctx.beginPath();
      ctx.ellipse(0, 0, u * 0.11, u * 0.075, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-u * 0.03, -u * 0.03, u * 0.03, u * 0.016, -0.3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.fillStyle = '#ff7aa2';
    ctx.beginPath();
    ctx.moveTo(-u * 0.06, -u * 0.03);
    ctx.lineTo(u * 0.06, -u * 0.03);
    ctx.lineTo(0, u * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = Math.max(1, u * 0.008);
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      for (const tilt of [-0.12, 0, 0.12]) {
        ctx.beginPath();
        ctx.moveTo(side * u * 0.1, u * 0.04);
        ctx.lineTo(side * u * 0.42, u * 0.04 + tilt * u * 1.5);
        ctx.stroke();
      }
    }
  });
  if (id === 'puppy' && face.open > 0.15) {
    place(face.lipBottom, () => {
      const length = u * 0.32 * face.open;
      ctx.fillStyle = '#ff6f91';
      ctx.beginPath();
      ctx.moveTo(-u * 0.09, -u * 0.01);
      ctx.lineTo(-u * 0.09, length - u * 0.06);
      ctx.quadraticCurveTo(-u * 0.09, length + u * 0.04, 0, length + u * 0.04);
      ctx.quadraticCurveTo(u * 0.09, length + u * 0.04, u * 0.09, length - u * 0.06);
      ctx.lineTo(u * 0.09, -u * 0.01);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d94a70';
      ctx.lineWidth = Math.max(1, u * 0.01);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, length - u * 0.02);
      ctx.stroke();
    });
  }
}

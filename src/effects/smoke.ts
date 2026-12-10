interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  seed: number;
  spin: number;
}

const RATE = 60;
const MAX_PUFFS = 220;
const SPRITE = 64;
const PASSES: readonly (readonly [GlobalCompositeOperation, string, number])[] = [
  ['multiply', '150, 158, 172', 0.9],
  ['screen', '150, 156, 168', 1],
];

export interface Smoke {
  draw: (context: CanvasRenderingContext2D, tip: readonly [number, number] | null, scale: number, now: number) => void;
  reset: () => void;
}

function sprite(tone: string): HTMLCanvasElement {
  const element = document.createElement('canvas');
  element.width = SPRITE;
  element.height = SPRITE;
  const context = element.getContext('2d');
  if (!context) return element;
  const half = SPRITE / 2;
  const glow = context.createRadialGradient(half, half, 0, half, half, half);
  glow.addColorStop(0, `rgba(${tone}, 1)`);
  glow.addColorStop(0.35, `rgba(${tone}, 0.55)`);
  glow.addColorStop(0.7, `rgba(${tone}, 0.14)`);
  glow.addColorStop(1, `rgba(${tone}, 0)`);
  context.fillStyle = glow;
  context.fillRect(0, 0, SPRITE, SPRITE);
  return element;
}

const smooth = (value: number): number => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

export function createSmoke(): Smoke {
  let puffs: Puff[] = [];
  let lastAt = 0;
  let owed = 0;
  let dots: HTMLCanvasElement[] | null = null;
  return {
    reset() {
      puffs = [];
      lastAt = 0;
      owed = 0;
    },
    draw(context, tip, scale, now) {
      const dt = lastAt === 0 ? 0 : Math.min(0.1, (now - lastAt) / 1000);
      lastAt = now;
      const time = now / 1000;
      if (tip && scale > 0) {
        owed += dt * RATE;
        while (owed >= 1 && puffs.length < MAX_PUFFS) {
          owed -= 1;
          puffs.push({
            x: tip[0] + (Math.random() - 0.5) * scale * 0.008,
            y: tip[1] - scale * 0.012,
            vx: (Math.random() - 0.5) * scale * 0.025,
            vy: -scale * (0.85 + Math.random() * 0.25),
            age: 0,
            life: 2.6 + Math.random() * 1.2,
            seed: Math.random() * Math.PI * 2,
            spin: 0.6 + Math.random() * 0.8,
          });
        }
      }
      const unit = Math.max(1, scale);
      puffs = puffs.filter((puff) => {
        puff.age += dt;
        if (puff.age >= puff.life) return false;
        const t = puff.age / puff.life;
        const height = (tip ? tip[1] - puff.y : 0) / unit;
        const curl =
          Math.sin(height * 4.6 + time * 1.9 * puff.spin + puff.seed) * 0.7 +
          Math.sin(height * 10.5 - time * 3.1 + puff.seed * 0.5) * 0.3 +
          Math.sin(time * 0.6 + height * 0.8) * 0.35;
        const sway = curl * unit * (0.08 + 0.7 * t);
        puff.x += (puff.vx + sway) * dt;
        puff.y += puff.vy * dt;
        puff.vx *= 1 - 0.6 * dt;
        puff.vy *= 1 - 0.3 * dt;
        return true;
      });
      if (puffs.length === 0 && !tip) return;
      dots ??= PASSES.map(([, tone]) => sprite(tone));
      context.save();
      PASSES.forEach(([mode, , strength], pass) => {
        const dot = dots?.[pass];
        if (!dot) return;
        context.globalCompositeOperation = mode;
        for (const puff of puffs) {
          const t = puff.age / puff.life;
          const radius = unit * (0.028 + 0.34 * t ** 1.25);
          const alpha = strength * 0.36 * smooth(t / 0.05) * (1 - t) ** 1.4 * (0.55 + 0.45 * (1 - t));
          if (alpha < 0.004) continue;
          context.globalAlpha = alpha;
          const stretch = 1 + 1.6 * (1 - smooth(t / 0.35));
          context.drawImage(dot, puff.x - radius, puff.y - radius * stretch, radius * 2, radius * 2 * stretch);
        }
      });
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'source-over';
      if (tip && scale > 0) {
        const flicker = 0.78 + 0.22 * Math.sin(time * 11.3) * Math.sin(time * 4.1 + 1.3);
        const radius = scale * 0.11;
        const glow = context.createRadialGradient(tip[0], tip[1], 0, tip[0], tip[1], radius);
        glow.addColorStop(0, `rgba(255, 140, 60, ${(0.55 * flicker).toFixed(3)})`);
        glow.addColorStop(0.35, `rgba(255, 90, 30, ${(0.18 * flicker).toFixed(3)})`);
        glow.addColorStop(1, 'rgba(255, 80, 20, 0)');
        context.globalCompositeOperation = 'lighter';
        context.fillStyle = glow;
        context.fillRect(tip[0] - radius, tip[1] - radius, radius * 2, radius * 2);
      }
      context.restore();
    },
  };
}

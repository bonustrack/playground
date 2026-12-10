import {
  AdditiveBlending,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  Sprite,
  SpriteMaterial,
  Vector3,
  type CanvasTexture,
  type Scene,
} from 'three';
import type { Owned } from '../../race/visuals';
import type { EffectsService, Vec3 } from '../core/types';
import { keep, keepGeometry } from './geometry';
import type { TextureLibrary } from './textures';

export interface EffectsDriver extends EffectsService {
  update: (dt: number) => void;
}

function softDot(textures: TextureLibrary, inner: string, outer: string): CanvasTexture {
  return textures.paint(64, 64, (context) => {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(0.5, outer);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  });
}

export function createEffects(owned: Owned, scene: Scene, textures: TextureLibrary): EffectsDriver {
  const tracerGeometry = keepGeometry(owned, new CylinderGeometry(0.018, 0.018, 1, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5));
  const tracers = Array.from({ length: 32 }, () => {
    const material = keep(
      owned,
      new MeshBasicMaterial({ color: '#ffe7a0', transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }),
    );
    const mesh = new Mesh(tracerGeometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, material, life: 0, total: 0.07 };
  });
  const puffTexture = softDot(textures, 'rgba(255,255,255,1)', 'rgba(255,255,255,0.6)');
  const puffs = Array.from({ length: 72 }, () => {
    const material = keep(owned, new SpriteMaterial({ map: puffTexture, transparent: true, depthWrite: false }));
    const sprite = new Sprite(material);
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, material, life: 0, total: 0.35, size: 1, rise: 0, velocity: new Vector3() };
  });
  const sparkTexture = softDot(textures, 'rgba(255,250,220,1)', 'rgba(255,170,60,0.7)');
  const sparks = Array.from({ length: 64 }, () => {
    const material = keep(
      owned,
      new SpriteMaterial({ map: sparkTexture, transparent: true, depthWrite: false, blending: AdditiveBlending }),
    );
    const sprite = new Sprite(material);
    sprite.visible = false;
    sprite.scale.setScalar(0.08);
    scene.add(sprite);
    return { sprite, material, life: 0, velocity: new Vector3() };
  });
  const fireTexture = softDot(textures, 'rgba(255,245,200,1)', 'rgba(255,120,30,0.85)');
  const fires = Array.from({ length: 6 }, () => {
    const material = keep(
      owned,
      new SpriteMaterial({ map: fireTexture, transparent: true, depthWrite: false, blending: AdditiveBlending }),
    );
    const sprite = new Sprite(material);
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, material, life: 0, radius: 1 };
  });
  const flames = Array.from({ length: 24 }, () => {
    const material = keep(
      owned,
      new SpriteMaterial({ map: fireTexture, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }),
    );
    const sprite = new Sprite(material);
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, material, life: 0, total: 0.5, size: 1, drift: new Vector3() };
  });
  let nextFlame = 0;
  const flash = new PointLight('#ffb35c', 0, 30, 1.6);
  scene.add(flash);
  let flashLife = 0;
  let nextTracer = 0;
  let nextPuff = 0;
  let nextSpark = 0;
  let nextFire = 0;
  const from = new Vector3();
  const to = new Vector3();

  const puff = (at: Vec3, color: string, size: number, life = 0.35, rise = 0): void => {
    const item = puffs[nextPuff % puffs.length];
    nextPuff += 1;
    if (!item) return;
    item.sprite.position.set(at.x, at.y, at.z);
    item.material.color.set(color);
    item.material.opacity = 1;
    item.size = size;
    item.total = life;
    item.life = life;
    item.rise = rise;
    item.sprite.scale.setScalar(size * 0.4);
    item.sprite.visible = true;
  };

  return {
    tracer: (start, end, options) => {
      const item = tracers[nextTracer % tracers.length];
      nextTracer += 1;
      if (!item) return;
      from.set(start.x, start.y, start.z);
      to.set(end.x, end.y, end.z);
      item.mesh.position.copy(from);
      item.mesh.lookAt(to);
      item.mesh.scale.set(options?.width ?? 1, options?.width ?? 1, Math.max(0.1, from.distanceTo(to)));
      item.material.color.set(options?.color ?? '#ffe7a0');
      item.material.opacity = 0.9;
      item.total = options?.life ?? 0.07;
      item.life = item.total;
      item.mesh.visible = true;
    },
    puff: (at, color, size, life, rise) => {
      puff(at, color, size, life, rise);
    },
    flame: (at, size) => {
      const item = flames[nextFlame % flames.length];
      nextFlame += 1;
      if (!item) return;
      item.sprite.position.set(at.x + (Math.random() - 0.5) * size * 0.5, at.y, at.z + (Math.random() - 0.5) * size * 0.5);
      item.drift.set((Math.random() - 0.5) * 0.4, 1.4 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4);
      item.size = size * (0.7 + Math.random() * 0.5);
      item.total = 0.45 + Math.random() * 0.25;
      item.life = item.total;
      item.material.color.setRGB(1.6, 0.9 + Math.random() * 0.25, 0.45);
      item.sprite.visible = true;
    },
    sparks: (at, normal, count = 8) => {
      for (let index = 0; index < count; index++) {
        const item = sparks[nextSpark % sparks.length];
        nextSpark += 1;
        if (!item) continue;
        item.sprite.position.set(at.x, at.y, at.z);
        item.velocity
          .set(normal.x + (Math.random() - 0.5) * 1.4, normal.y + Math.random() * 0.8, normal.z + (Math.random() - 0.5) * 1.4)
          .normalize()
          .multiplyScalar(3 + Math.random() * 5);
        item.life = 0.25 + Math.random() * 0.2;
        item.material.opacity = 1;
        item.sprite.visible = true;
      }
    },
    explosion: (at, radius) => {
      const fire = fires[nextFire % fires.length];
      nextFire += 1;
      if (fire) {
        fire.sprite.position.set(at.x, at.y + radius * 0.2, at.z);
        fire.radius = radius;
        fire.life = 0.55;
        fire.material.opacity = 1;
        fire.sprite.visible = true;
      }
      for (let index = 0; index < 7; index++) {
        puff(
          {
            x: at.x + (Math.random() - 0.5) * radius * 0.6,
            y: at.y + Math.random() * radius * 0.4,
            z: at.z + (Math.random() - 0.5) * radius * 0.6,
          },
          index < 2 ? '#3a3633' : '#6d6862',
          radius * (1.2 + Math.random()),
          1.6 + Math.random() * 0.8,
          1.5,
        );
      }
      flash.position.set(at.x, at.y + 1.5, at.z);
      flash.intensity = 600 * Math.min(1.5, radius / 5);
      flashLife = 0.35;
    },
    update: (dt) => {
      for (const item of tracers) {
        if (item.life <= 0) continue;
        item.life -= dt;
        const t = Math.max(0, item.life / item.total);
        item.material.opacity = 0.9 * t;
        if (item.life <= 0) item.mesh.visible = false;
      }
      for (const item of puffs) {
        if (item.life <= 0) continue;
        item.life -= dt;
        const progress = 1 - Math.max(0, item.life) / item.total;
        item.sprite.scale.setScalar(item.size * (0.4 + progress * 0.9));
        item.sprite.position.y += item.rise * dt;
        item.material.opacity = 1 - progress;
        if (item.life <= 0) item.sprite.visible = false;
      }
      for (const item of sparks) {
        if (item.life <= 0) continue;
        item.life -= dt;
        item.velocity.y -= 14 * dt;
        item.sprite.position.addScaledVector(item.velocity, dt);
        item.material.opacity = Math.min(1, item.life * 4);
        if (item.life <= 0) item.sprite.visible = false;
      }
      for (const item of flames) {
        if (item.life <= 0) continue;
        item.life -= dt;
        const progress = 1 - Math.max(0, item.life) / item.total;
        item.sprite.position.addScaledVector(item.drift, dt);
        item.sprite.scale.setScalar(item.size * (1 - progress * 0.55));
        item.material.opacity = Math.min(1, (1 - progress) * 1.6);
        if (item.life <= 0) item.sprite.visible = false;
      }
      for (const item of fires) {
        if (item.life <= 0) continue;
        item.life -= dt;
        const progress = 1 - Math.max(0, item.life) / 0.55;
        item.sprite.scale.setScalar(item.radius * (0.8 + progress * 1.6));
        item.material.opacity = Math.max(0, 1 - progress * 1.1);
        if (item.life <= 0) item.sprite.visible = false;
      }
      if (flashLife > 0) {
        flashLife -= dt;
        flash.intensity *= Math.exp(-dt * 10);
        if (flashLife <= 0) flash.intensity = 0;
      }
    },
  };
}

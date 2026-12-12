import {
  AdditiveBlending,
  CanvasTexture,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type Scene,
} from 'three';
import type { Owned } from '../../race/visuals';

export interface Effects {
  tracer: (fx: number, fy: number, fz: number, tx: number, ty: number, tz: number) => void;
  impact: (x: number, y: number, z: number, axis: 0 | 1 | 2, sign: number) => void;
  blood: (x: number, y: number, z: number) => void;
  flash: (x: number, y: number, z: number) => void;
  update: (dt: number) => void;
}

function dot(owned: Owned, inner: string, outer: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(0.5, outer);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  owned.textures.push(texture);
  return texture;
}

interface Particle {
  sprite: Sprite;
  material: SpriteMaterial;
  life: number;
  total: number;
  size: number;
  grow: number;
  velocity: Vector3;
}

export function createEffects(owned: Owned, scene: Scene, compact: boolean): Effects {
  const tracerGeometry = new CylinderGeometry(0.012, 0.012, 1, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  owned.geometries.push(tracerGeometry);
  const tracers = Array.from({ length: compact ? 12 : 24 }, () => {
    const material = new MeshBasicMaterial({ color: '#ffe3a0', transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    owned.materials.push(material);
    const mesh = new Mesh(tracerGeometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, material, life: 0 };
  });
  const pool = (count: number, map: CanvasTexture, additive: boolean): Particle[] =>
    Array.from({ length: count }, () => {
      const material = new SpriteMaterial({ map, transparent: true, depthWrite: false, ...(additive ? { blending: AdditiveBlending, toneMapped: false } : {}) });
      owned.materials.push(material);
      const sprite = new Sprite(material);
      sprite.visible = false;
      scene.add(sprite);
      return { sprite, material, life: 0, total: 1, size: 1, grow: 0, velocity: new Vector3() };
    });
  const dust = pool(compact ? 16 : 32, dot(owned, 'rgba(235,228,214,0.95)', 'rgba(200,190,170,0.5)'), false);
  const sparks = pool(compact ? 8 : 16, dot(owned, 'rgba(255,248,220,1)', 'rgba(255,170,70,0.7)'), true);
  const red = pool(compact ? 8 : 16, dot(owned, 'rgba(150,20,24,0.95)', 'rgba(110,10,14,0.55)'), false);
  const flashes = pool(8, dot(owned, 'rgba(255,250,225,1)', 'rgba(255,170,70,0.8)'), true);
  const holeGeometry = new PlaneGeometry(0.07, 0.07);
  owned.geometries.push(holeGeometry);
  const holeMaterial = new MeshBasicMaterial({ map: dot(owned, 'rgba(25,22,20,0.95)', 'rgba(40,36,32,0.5)'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  owned.materials.push(holeMaterial);
  const holes = Array.from({ length: compact ? 24 : 64 }, () => {
    const mesh = new Mesh(holeGeometry, holeMaterial);
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  });
  let holeIndex = 0;
  const cursors = new Map<Particle[], number>();
  const next = <T>(list: T[], key: Particle[] | null): T | undefined => {
    const index = key ? cursors.get(key) ?? 0 : 0;
    if (key) cursors.set(key, (index + 1) % list.length);
    return list[index];
  };
  let tracerCursor = 0;
  const spawn = (list: Particle[], x: number, y: number, z: number, size: number, life: number, grow: number, vx: number, vy: number, vz: number): void => {
    const particle = next(list, list);
    if (!particle) return;
    particle.sprite.position.set(x, y, z);
    particle.sprite.visible = true;
    particle.size = size;
    particle.grow = grow;
    particle.life = life;
    particle.total = life;
    particle.velocity.set(vx, vy, vz);
    particle.material.rotation = Math.random() * Math.PI * 2;
  };
  const step = (list: Particle[], dt: number): void => {
    for (const particle of list) {
      if (particle.life <= 0) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.sprite.visible = false;
        continue;
      }
      const t = 1 - particle.life / particle.total;
      particle.sprite.position.addScaledVector(particle.velocity, dt);
      particle.velocity.y -= dt * 2;
      particle.sprite.scale.setScalar(particle.size * (1 + particle.grow * t));
      particle.material.opacity = 1 - t;
    }
  };
  const normal = new Vector3();
  return {
    tracer: (fx, fy, fz, tx, ty, tz) => {
      const tracer = tracers[tracerCursor];
      tracerCursor = (tracerCursor + 1) % tracers.length;
      if (!tracer) return;
      const length = Math.hypot(tx - fx, ty - fy, tz - fz);
      if (length < 1.5) return;
      tracer.mesh.position.set(fx, fy, fz);
      tracer.mesh.lookAt(tx, ty, tz);
      tracer.mesh.scale.set(1, 1, length);
      tracer.mesh.visible = true;
      tracer.life = 0.06;
      tracer.material.opacity = 0.85;
    },
    impact: (x, y, z, axis, sign) => {
      normal.set(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
      if (normal.lengthSq() === 0) normal.set(0, 1, 0);
      spawn(dust, x + normal.x * 0.05, y + normal.y * 0.05, z + normal.z * 0.05, 0.22, 0.45, 2.2, normal.x * 0.8, normal.y * 0.8 + 0.4, normal.z * 0.8);
      spawn(sparks, x, y, z, 0.08, 0.12, 0.5, normal.x * 2, normal.y * 2 + 1, normal.z * 2);
      const hole = holes[holeIndex];
      holeIndex = (holeIndex + 1) % holes.length;
      if (!hole) return;
      hole.position.set(x + normal.x * 0.004, y + normal.y * 0.004, z + normal.z * 0.004);
      hole.lookAt(x + normal.x, y + normal.y, z + normal.z);
      hole.rotateZ(Math.random() * Math.PI);
      hole.updateMatrix();
      hole.visible = true;
    },
    blood: (x, y, z) => {
      spawn(red, x, y, z, 0.18, 0.35, 1.6, 0, 0.3, 0);
    },
    flash: (x, y, z) => {
      spawn(flashes, x, y, z, 0.32, 0.05, 0.4, 0, 0, 0);
    },
    update: (dt) => {
      for (const tracer of tracers) {
        if (tracer.life <= 0) continue;
        tracer.life -= dt;
        tracer.material.opacity = Math.max(0, tracer.life / 0.06) * 0.85;
        if (tracer.life <= 0) tracer.mesh.visible = false;
      }
      step(dust, dt);
      step(sparks, dt);
      step(red, dt);
      step(flashes, dt);
    },
  };
}

import {
  AdditiveBlending,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type PerspectiveCamera,
  type Scene,
  type Texture,
} from 'three';
import type { Owned } from '../../race/visuals';
import { discharge } from './discharge';
import type { CollisionWorld } from '../sim/collision';
import type { Vec3 } from '../core/math';

const TRACER_LIFE = 0.05;
type Muzzle = () => Vec3;

export interface Effects {
  attach: (world: CollisionWorld, atlas: Texture) => void;
  tracer: (muzzle: Muzzle, end: Vec3, remote?: boolean) => void;
  impact: (x: number, y: number, z: number, axis: 0 | 1 | 2, sign: number, surface: string) => void;
  blood: (x: number, y: number, z: number) => void;
  update: (dt: number, camera: PerspectiveCamera, height: number) => void;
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
  texture.onUpdate = () => {
    canvas.width = canvas.height = 0;
    texture.onUpdate = null;
  };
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
  const tracers = Array.from({ length: compact ? 12 : 24 }, () => {
    const geometry = new PlaneGeometry();
    owned.geometries.push(geometry);
    const material = new MeshBasicMaterial({ color: '#ffe3a0', transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    owned.materials.push(material);
    const mesh = new Mesh(geometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, remote: false, muzzle: null as Muzzle | null, end: new Vector3(), life: 0 };
  });
  const origin = new Vector3();
  const start = new Vector3();
  const end = new Vector3();
  const side = new Vector3();
  const drawTracer = (mesh: Mesh<PlaneGeometry>, target: Vector3, camera: PerspectiveCamera, height: number): void => {
    origin.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse);
    start.copy(origin);
    end.copy(target).applyMatrix4(camera.matrixWorldInverse);
    const near = -camera.near;
    if (start.z > near && end.z < near) start.lerp(end, (near - start.z) / (end.z - start.z));
    if (end.z > near && start.z < near) end.lerp(start, (near - end.z) / (start.z - end.z));
    side.crossVectors(start, end);
    side.z = 0;
    side.normalize().multiplyScalar(1 / (height * camera.projectionMatrix.elements[5]));
    const startWidth = -start.z * 2.2;
    const endWidth = -end.z * 1.2;
    start.sub(origin);
    end.sub(origin);
    mesh.quaternion.copy(camera.quaternion);
    const positions = mesh.geometry.getAttribute('position');
    positions.setXYZ(0, start.x + side.x * startWidth, start.y + side.y * startWidth, start.z);
    positions.setXYZ(1, start.x - side.x * startWidth, start.y - side.y * startWidth, start.z);
    positions.setXYZ(2, end.x + side.x * endWidth, end.y + side.y * endWidth, end.z);
    positions.setXYZ(3, end.x - side.x * endWidth, end.y - side.y * endWidth, end.z);
    positions.needsUpdate = true;
  };
  const pool = (count: number, map: CanvasTexture, additive: boolean): Particle[] =>
    Array.from({ length: count }, () => {
      const material = new SpriteMaterial({ map, transparent: true, depthWrite: false, ...(additive ? { blending: AdditiveBlending, toneMapped: false } : {}) });
      owned.materials.push(material);
      const sprite = new Sprite(material);
      sprite.visible = false;
      scene.add(sprite);
      return { sprite, material, life: 0, total: 1, size: 1, grow: 0, velocity: new Vector3() };
    });
  const dust = pool(compact ? 16 : 32, dot(owned, 'rgba(202,188,165,0.34)', 'rgba(175,162,145,0.09)'), false);
  const sparks = pool(compact ? 8 : 16, dot(owned, 'rgba(255,248,220,1)', 'rgba(255,170,70,0.7)'), true);
  const red = pool(compact ? 8 : 16, dot(owned, 'rgba(150,20,24,0.95)', 'rgba(110,10,14,0.55)'), false);
  const spray = pool(compact ? 6 : 16, dot(owned, '#ffffff', 'rgba(139,210,237,0.5)'), false);
  const chips = pool(compact ? 5 : 14, dot(owned, '#e3b07a', 'rgba(149,82,38,0.9)'), false);
  const smoke = pool(compact ? 4 : 12, dot(owned, 'rgba(211,215,220,0.28)', 'rgba(200,201,206,0.12)'), false);
  let firing: ReturnType<typeof discharge> | null = null;
  const holeGeometry = new PlaneGeometry(0.07, 0.07);
  owned.geometries.push(holeGeometry);
  const holeMaterial = new MeshBasicMaterial({ map: dot(owned, 'rgba(25,22,20,0.95)', 'rgba(40,36,32,0.5)'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  owned.materials.push(holeMaterial);
  const holes = Array.from({ length: compact ? 24 : 64 }, () => {
    const mesh = new Mesh(holeGeometry, holeMaterial.clone());
    owned.materials.push(mesh.material);
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return { mesh, life: 0 };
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
      particle.sprite.scale.setScalar(particle.size * (1 + particle.grow * t));
      if (list === chips || list === spray) particle.sprite.scale.y *= 0.24;
      particle.velocity.y -= dt * (list === smoke ? -0.22 : list === spray || list === chips ? 8 : 2);
      particle.material.opacity = list === dust ? (1 - t) ** 2 : 1 - t;
    }
  };
  const normal = new Vector3();
  return {
    attach: (world, atlas) => {
      firing = discharge(owned, scene, world, compact, atlas, dot(owned, '#fff9ec', 'rgba(255,162,52,0.38)'));
    },
    tracer: (muzzle, target, remote = false) => {
      const tracer = tracers[tracerCursor];
      tracerCursor = (tracerCursor + 1) % tracers.length;
      if (!tracer) return;
      tracer.muzzle = muzzle;
      tracer.end.copy(target);
      tracer.remote = remote;
      tracer.mesh.visible = false;
      tracer.life = TRACER_LIFE;
    },
    impact: (x, y, z, axis, sign, surface) => {
      normal.set(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
      if (normal.lengthSq() === 0) normal.set(0, 1, 0);
      if (surface === 'water' || surface === 'wood') {
        const wet = surface === 'water';
        for (let i = 0; i < (compact ? 3 : 6); i++) {
          spawn(wet ? spray : chips, x, y, z, wet ? 0.09 : 0.055, 0.4, 0,
            normal.x + Math.random() * 2 - 1, normal.y + 0.2 + Math.random() * 2, normal.z + Math.random() * 2 - 1);
        }
        if (wet) return;
      } else if (surface === 'metal') {
        spawn(sparks, x, y, z, 0.08, 0.12, 0.5, normal.x * 2, normal.y * 2 + 1, normal.z * 2);
      } else {
        for (const drift of [-0.28, 0, 0.28]) {
          const dx = (normal.z || normal.y) * drift;
          const dz = -normal.x * drift;
          const lift = normal.y * 0.3 + 0.12 + Math.random() * 0.12;
          spawn(dust, x + normal.x * 0.04 + dx * 0.2, y + normal.y * 0.04, z + normal.z * 0.04 + dz * 0.2,
            drift === 0 ? 0.36 : 0.24, 0.36, 2.5, normal.x * 0.1 + dx, lift, normal.z * 0.1 + dz);
        }
      }
      const decal = holes[holeIndex];
      holeIndex = (holeIndex + 1) % holes.length;
      if (!decal) return;
      const hole = decal.mesh;
      decal.life = 9;
      hole.material.opacity = 1;
      hole.position.set(x + normal.x * 0.004, y + normal.y * 0.004, z + normal.z * 0.004);
      hole.lookAt(x + normal.x, y + normal.y, z + normal.z);
      hole.rotateZ(Math.random() * Math.PI);
      hole.updateMatrix();
      hole.visible = true;
    },
    blood: (x, y, z) => {
      spawn(red, x, y, z, 0.18, 0.35, 1.6, 0, 0.3, 0);
    },
    update: (dt, camera, height) => {
      for (const tracer of tracers) {
        if (!tracer.muzzle) continue;
        const { mesh } = tracer;
        if (mesh.visible) tracer.life -= dt;
        if (tracer.life <= 0) {
          mesh.visible = false;
          tracer.muzzle = null;
          continue;
        }
        mesh.position.copy(tracer.muzzle());
        if (!mesh.visible) {
          const { x, y, z } = mesh.position;
          const dx = tracer.end.x - x;
          const dy = tracer.end.y - y;
          const dz = tracer.end.z - z;
          firing?.fire(x, y, z, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)), tracer.remote ? tracer.muzzle : null);
          spawn(smoke, x, y, z, 0.07, 0.48, 2.8, 0.06, 0.26, 0.04);
          mesh.visible = true;
        }
        drawTracer(mesh, tracer.end, camera, height);
        mesh.material.opacity = (tracer.life / TRACER_LIFE) * 0.85;
      }
      step(dust, dt);
      step(sparks, dt);
      step(red, dt);
      step(smoke, dt);
      step(chips, dt);
      step(spray, dt);
      firing?.update(dt);
      for (const decal of holes) {
        if (decal.life <= 0) continue;
        decal.life -= dt;
        decal.mesh.visible = decal.life > 0;
        decal.mesh.material.opacity = Math.max(0, Math.min(1, decal.life / 1.5));
      }
    },
  };
}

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
} from 'three';
import type { Owned } from '../../race/visuals';
import type { Vec3 } from '../core/math';

const TRACER_LIFE = 0.05;
type Muzzle = () => Vec3;

export interface Effects {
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
  const flashMap = dot(owned, 'rgba(255,250,225,1)', 'rgba(255,170,70,0.8)');
  const tracers = Array.from({ length: compact ? 12 : 24 }, () => {
    const geometry = new PlaneGeometry();
    owned.geometries.push(geometry);
    const material = new MeshBasicMaterial({ color: '#ffe3a0', transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    const flash = new Sprite(new SpriteMaterial({ map: flashMap, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
    flash.scale.setScalar(0.32);
    owned.materials.push(material, flash.material);
    const mesh = new Mesh(geometry, material);
    mesh.add(flash);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, flash, muzzle: null as Muzzle | null, end: new Vector3(), life: 0 };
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
      particle.material.opacity = list === dust ? (1 - t) ** 2 : 1 - t;
    }
  };
  const normal = new Vector3();
  return {
    tracer: (muzzle, target, remote = false) => {
      const tracer = tracers[tracerCursor];
      tracerCursor = (tracerCursor + 1) % tracers.length;
      if (!tracer) return;
      tracer.muzzle = muzzle;
      tracer.end.copy(target);
      tracer.flash.visible = remote;
      tracer.mesh.visible = false;
      tracer.life = TRACER_LIFE;
    },
    impact: (x, y, z, axis, sign, surface) => {
      normal.set(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
      if (normal.lengthSq() === 0) normal.set(0, 1, 0);
      if (surface === 'metal') {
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
    update: (dt, camera, height) => {
      for (const tracer of tracers) {
        if (!tracer.muzzle) continue;
        const { mesh, flash } = tracer;
        if (mesh.visible) tracer.life -= dt;
        if (tracer.life <= 0) {
          mesh.visible = false;
          tracer.muzzle = null;
          continue;
        }
        mesh.visible = true;
        mesh.position.copy(tracer.muzzle());
        drawTracer(mesh, tracer.end, camera, height);
        flash.material.opacity = tracer.life / TRACER_LIFE;
        mesh.material.opacity = flash.material.opacity * 0.85;
      }
      step(dust, dt);
      step(sparks, dt);
      step(red, dt);
    },
  };
}

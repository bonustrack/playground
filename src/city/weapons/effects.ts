import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  RingGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Texture,
} from 'three';
import type { GameContext, RayHit, Surface, Vec3 } from '../core/types';
import { keep, keepGeometry } from '../render/geometry';
import { casingGeometry, SHELL_COLORS, shellGeometry } from './models';

export interface EffectTextures {
  smoke: Texture | null;
  scorch: Texture | null;
  fireball: Texture | null;
  chip: Texture | null;
  crack: Texture | null;
}

export type TracerKind = 'bullet' | 'sniper' | 'pellet';

export interface WeaponEffects {
  tracer: (from: Vec3, to: Vec3, kind: TracerKind) => void;
  casing: (at: Vector3, velocity: Vector3, shell: boolean) => void;
  impact: (point: Vec3, normal: Vec3, surface: Surface, kind: RayHit['kind'], color?: string, heavy?: boolean, minor?: boolean) => void;
  smoke: (at: Vec3, size: number, life: number, rise: number, color: string, drift?: Vec3) => void;
  blast: (center: Vec3, radius: number) => void;
  flashLight: (at: Vec3, strength: number) => void;
  exhaust: (at: Vec3 | null) => void;
  update: (dt: number) => void;
  counts: () => { decals: number; scorches: number; casings: number; smoke: number };
}

interface ImpactLook {
  puff: string;
  chips: string;
  count: number;
  sparks: number;
  decal: 'hole' | 'crack' | null;
  tint: string;
}

const LOOKS: Record<Surface, ImpactLook> = {
  asphalt: { puff: '#8c877f', chips: '#2b2a29', count: 5, sparks: 0, decal: 'hole', tint: '#6a655f' },
  concrete: { puff: '#d2cabd', chips: '#9d968b', count: 6, sparks: 0, decal: 'hole', tint: '#ffffff' },
  grass: { puff: '#77684c', chips: '#46612d', count: 5, sparks: 0, decal: null, tint: '#ffffff' },
  sand: { puff: '#e4d2a6', chips: '#cfbb8e', count: 8, sparks: 0, decal: null, tint: '#ffffff' },
  water: { puff: '#ffffff', chips: '#e3f4ff', count: 9, sparks: 0, decal: null, tint: '#ffffff' },
  wood: { puff: '#b89a76', chips: '#7c5636', count: 6, sparks: 0, decal: 'hole', tint: '#9c7a56' },
  tile: { puff: '#e8e4de', chips: '#d8d2ca', count: 5, sparks: 0, decal: 'hole', tint: '#f2efe9' },
  carpet: { puff: '#9c9188', chips: '#6f645c', count: 3, sparks: 0, decal: null, tint: '#ffffff' },
  metal: { puff: '#a3a3a3', chips: '#3b3e43', count: 3, sparks: 8, decal: 'hole', tint: '#4a4c52' },
  glass: { puff: '#eef6f9', chips: '#dff1f7', count: 9, sparks: 0, decal: 'crack', tint: '#ffffff' },
  dirt: { puff: '#806c51', chips: '#5e4b37', count: 6, sparks: 0, decal: null, tint: '#ffffff' },
  flesh: { puff: '#ffffff', chips: '#ffffff', count: 6, sparks: 0, decal: null, tint: '#ffffff' },
};

const DECAL_KINDS = new Set<RayHit['kind']>(['ground', 'building', 'prop', 'wall', 'object']);
const TRACERS = 48;
const CASINGS = 40;
const SHELLS = 12;
const CHIPS = 180;
const SMOKES = 64;
const HOLES = 140;
const CRACKS = 30;
const SCORCHES = 10;
const FIREBALLS = 4;
const GRAVITY = 15;

interface Tracer {
  from: Vector3;
  dir: Vector3;
  total: number;
  traveled: number;
  speed: number;
  length: number;
  width: number;
  alive: boolean;
}

interface Casing {
  position: Vector3;
  velocity: Vector3;
  rotation: Euler;
  spin: Vector3;
  life: number;
  bounces: number;
  alive: boolean;
}

interface Chip {
  position: Vector3;
  velocity: Vector3;
  rotation: Euler;
  spin: number;
  size: number;
  life: number;
  total: number;
  alive: boolean;
}

interface Smoke {
  sprite: Sprite;
  material: SpriteMaterial;
  base: Color;
  life: number;
  total: number;
  size: number;
  rise: number;
  drift: Vector3;
  alpha: number;
}

interface Fireball {
  sprite: Sprite;
  material: SpriteMaterial;
  life: number;
  total: number;
  radius: number;
  delay: number;
}

export function createWeaponEffects(ctx: GameContext, textures: EffectTextures): WeaponEffects {
  const { owned } = ctx;
  const scene = ctx.three.scene;
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const scale = new Vector3();
  const position = new Vector3();
  const temp = new Vector3();
  const zAxis = new Vector3(0, 0, 1);
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const color = new Color();

  const instanced = (
    geometry: BufferGeometry,
    material: MeshBasicMaterial | MeshStandardMaterial,
    count: number,
    colors = false,
  ): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let index = 0; index < count; index++) mesh.setMatrixAt(index, hidden);
    if (colors) {
      for (let index = 0; index < count; index++) mesh.setColorAt(index, color.set('#ffffff'));
    }
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };

  const tracerTexture = ctx.textures.paint(8, 128, (context) => {
    const gradient = context.createLinearGradient(0, 128, 0, 0);
    gradient.addColorStop(0, 'rgba(0,0,0,1)');
    gradient.addColorStop(0.55, 'rgba(120,80,40,1)');
    gradient.addColorStop(0.92, 'rgba(255,236,200,1)');
    gradient.addColorStop(1, 'rgba(255,255,255,1)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 8, 128);
  });
  const tracerGeometry = keepGeometry(owned, new CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5));
  const tracerMaterial = keep(
    owned,
    new MeshBasicMaterial({
      map: tracerTexture,
      color: '#ffd8a6',
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  tracerMaterial.color.multiplyScalar(3.2);
  const tracerMesh = instanced(tracerGeometry, tracerMaterial, TRACERS);
  const tracers: Tracer[] = Array.from({ length: TRACERS }, () => ({
    from: new Vector3(),
    dir: new Vector3(),
    total: 0,
    traveled: 0,
    speed: 0,
    length: 0,
    width: 0,
    alive: false,
  }));
  let nextTracer = 0;

  const brass = keep(owned, new MeshStandardMaterial({ color: SHELL_COLORS.brass, metalness: 0.95, roughness: 0.28 }));
  const red = keep(owned, new MeshStandardMaterial({ color: SHELL_COLORS.red, metalness: 0.1, roughness: 0.5 }));
  const casingMesh = instanced(casingGeometry(owned), brass, CASINGS);
  const shellMesh = instanced(shellGeometry(owned), red, SHELLS);
  casingMesh.castShadow = false;
  const makeCasing = (): Casing => ({
    position: new Vector3(),
    velocity: new Vector3(),
    rotation: new Euler(),
    spin: new Vector3(),
    life: 0,
    bounces: 0,
    alive: false,
  });
  const casings = Array.from({ length: CASINGS }, makeCasing);
  const shells = Array.from({ length: SHELLS }, makeCasing);
  let nextCasing = 0;
  let nextShell = 0;

  const chipMaterial = keep(owned, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0 }));
  const chipMesh = instanced(keepGeometry(owned, new BoxGeometry(1, 1, 1)), chipMaterial, CHIPS, true);
  const chips: Chip[] = Array.from({ length: CHIPS }, () => ({
    position: new Vector3(),
    velocity: new Vector3(),
    rotation: new Euler(),
    spin: 0,
    size: 0,
    life: 0,
    total: 1,
    alive: false,
  }));
  let nextChip = 0;

  const smokeTexture =
    textures.smoke ??
    ctx.textures.paint(64, 64, (context) => {
      const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
      gradient.addColorStop(0.6, 'rgba(255,255,255,0.35)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    });
  const smokes: Smoke[] = Array.from({ length: SMOKES }, () => {
    const material = keep(owned, new SpriteMaterial({ map: smokeTexture, transparent: true, depthWrite: false, opacity: 0 }));
    const sprite = new Sprite(material);
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, material, base: new Color(), life: 0, total: 1, size: 1, rise: 0, drift: new Vector3(), alpha: 1 };
  });
  let nextSmoke = 0;

  const decalMaterial = (map: Texture | null, fallback: string): MeshStandardMaterial =>
    keep(
      owned,
      new MeshStandardMaterial({
        map,
        color: map ? '#ffffff' : fallback,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        roughness: 0.95,
        metalness: 0,
      }),
    );
  const planeGeometry = keepGeometry(owned, new PlaneGeometry(1, 1));
  const holeMesh = instanced(planeGeometry, decalMaterial(textures.chip, '#2a2826'), HOLES, true);
  const crackMaterial = keep(
    owned,
    new MeshBasicMaterial({
      map: textures.crack,
      color: textures.crack ? '#ffffff' : '#e8f4f8',
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      opacity: 0.9,
    }),
  );
  const crackMesh = instanced(planeGeometry, crackMaterial, CRACKS);
  const scorchMesh = instanced(planeGeometry, decalMaterial(textures.scorch, '#141210'), SCORCHES);
  for (const mesh of [holeMesh, crackMesh, scorchMesh]) {
    mesh.receiveShadow = true;
    mesh.renderOrder = -1;
  }
  let nextHole = 0;
  let nextCrack = 0;
  let nextScorch = 0;
  let holesUsed = 0;
  let scorchesUsed = 0;

  const fireTexture = textures.fireball;
  const fireballs: Fireball[] = Array.from({ length: FIREBALLS }, () => {
    const material = keep(
      owned,
      new SpriteMaterial({ map: fireTexture, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }),
    );
    const sprite = new Sprite(material);
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, material, life: 0, total: 0.6, radius: 1, delay: 0 };
  });
  let nextFireball = 0;

  const ringMaterial = keep(
    owned,
    new MeshBasicMaterial({ color: '#efe2cc', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }),
  );
  const shockwave = new Mesh(keepGeometry(owned, new RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2)), ringMaterial);
  shockwave.visible = false;
  scene.add(shockwave);
  let shockLife = 0;
  let shockRadius = 1;

  const light = new PointLight('#ffb46b', 0, 16, 2);
  scene.add(light);
  let lightLife = 0;
  let exhaustAt: Vec3 | null = null;

  const setMatrix = (mesh: InstancedMesh, index: number, at: Vector3, rotation: Quaternion, size: Vector3): void => {
    matrix.compose(at, rotation, size);
    mesh.setMatrixAt(index, matrix);
  };

  const spawnChip = (at: Vec3, normal: Vec3, tint: string, speed: number, size: number, up = 1.2): void => {
    const chip = chips[nextChip % CHIPS];
    const index = nextChip % CHIPS;
    nextChip += 1;
    if (!chip) return;
    chip.position.set(at.x, at.y, at.z);
    chip.velocity
      .set(normal.x + (Math.random() - 0.5) * 1.6, normal.y + Math.random() * up, normal.z + (Math.random() - 0.5) * 1.6)
      .normalize()
      .multiplyScalar(speed * (0.5 + Math.random() * 0.8));
    chip.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    chip.spin = (Math.random() - 0.5) * 30;
    chip.size = size * (0.5 + Math.random() * 0.8);
    chip.total = 0.7 + Math.random() * 0.7;
    chip.life = chip.total;
    chip.alive = true;
    chipMesh.setColorAt(index, color.set(tint).multiplyScalar(0.75 + Math.random() * 0.4));
    if (chipMesh.instanceColor) chipMesh.instanceColor.needsUpdate = true;
  };

  const smoke = (at: Vec3, size: number, life: number, rise: number, tint: string, drift?: Vec3): void => {
    const item = smokes[nextSmoke % SMOKES];
    nextSmoke += 1;
    if (!item) return;
    item.sprite.position.set(at.x, at.y, at.z);
    item.base.set(tint);
    item.size = size;
    item.total = life;
    item.life = life;
    item.rise = rise;
    item.alpha = 0.85;
    item.drift.set(drift?.x ?? 0, drift?.y ?? 0, drift?.z ?? 0);
    item.material.rotation = Math.random() * Math.PI * 2;
    item.sprite.scale.setScalar(size * 0.4);
    item.material.opacity = 0;
    item.sprite.visible = true;
  };

  const decal = (point: Vec3, normal: Vec3, size: number, kind: 'hole' | 'crack' | 'scorch', tint: string): void => {
    const mesh = kind === 'hole' ? holeMesh : kind === 'crack' ? crackMesh : scorchMesh;
    const count = kind === 'hole' ? HOLES : kind === 'crack' ? CRACKS : SCORCHES;
    const index = kind === 'hole' ? nextHole++ % count : kind === 'crack' ? nextCrack++ % count : nextScorch++ % count;
    if (kind === 'hole') holesUsed = Math.min(HOLES, holesUsed + 1);
    if (kind === 'scorch') scorchesUsed = Math.min(SCORCHES, scorchesUsed + 1);
    temp.set(normal.x, normal.y, normal.z).normalize();
    quaternion.setFromUnitVectors(zAxis, temp);
    const roll = new Quaternion().setFromAxisAngle(zAxis, Math.random() * Math.PI * 2);
    quaternion.multiply(roll);
    position.set(point.x, point.y, point.z).addScaledVector(temp, kind === 'scorch' ? 0.02 : 0.012);
    setMatrix(mesh, index, position, quaternion, scale.set(size, size, 1));
    mesh.instanceMatrix.needsUpdate = true;
    if (kind === 'hole') {
      mesh.setColorAt(index, color.set(tint));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };

  const flashLight = (at: Vec3, strength: number): void => {
    if (exhaustAt) return;
    light.position.set(at.x, at.y, at.z);
    light.intensity = strength * (0.7 + ctx.env.night * 1.6);
    light.distance = 10 + strength * 0.06;
    lightLife = 0.06;
  };

  const service: WeaponEffects = {
    tracer: (from, to, kind) => {
      const item = tracers[nextTracer % TRACERS];
      nextTracer += 1;
      if (!item) return;
      item.from.set(from.x, from.y, from.z);
      item.dir.set(to.x - from.x, to.y - from.y, to.z - from.z);
      item.total = item.dir.length();
      if (item.total < 0.5) {
        item.alive = false;
        tracerMesh.setMatrixAt((nextTracer - 1) % TRACERS, hidden);
        return;
      }
      item.dir.divideScalar(item.total);
      item.traveled = kind === 'sniper' ? 8 : 2.5;
      item.speed = kind === 'sniper' ? 900 : kind === 'pellet' ? 380 : 520;
      item.length = kind === 'sniper' ? 26 : kind === 'pellet' ? 2.2 : 7;
      item.width = kind === 'sniper' ? 0.016 : kind === 'pellet' ? 0.009 : 0.013;
      item.alive = true;
    },
    casing: (at, velocity, shell) => {
      const list = shell ? shells : casings;
      const item = shell ? list[nextShell++ % SHELLS] : list[nextCasing++ % CASINGS];
      if (!item) return;
      item.position.copy(at);
      item.velocity.copy(velocity);
      item.rotation.set(Math.random() * 3, Math.random() * 3, Math.PI / 2);
      item.spin.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 30);
      item.life = 7;
      item.bounces = 0;
      item.alive = true;
    },
    impact: (point, normal, surface, kind, tint, heavy = false, minor = false) => {
      const look = LOOKS[surface];
      const puff = tint ?? look.puff;
      const chipTint = tint ?? look.chips;
      const strength = heavy ? 1.6 : 1;
      if (surface === 'water') {
        for (let index = 0; index < 3; index++)
          ctx.fx.puff(
            { x: point.x + (Math.random() - 0.5) * 0.3, y: point.y + 0.15 + index * 0.25, z: point.z + (Math.random() - 0.5) * 0.3 },
            '#ffffff',
            0.7 + index * 0.25,
          );
        for (let index = 0; index < look.count; index++) spawnChip(point, { x: 0, y: 3, z: 0 }, chipTint, 4.5, 0.03, 0.4);
        return;
      }
      ctx.fx.puff(
        { x: point.x + normal.x * 0.12, y: point.y + normal.y * 0.12, z: point.z + normal.z * 0.12 },
        puff,
        (surface === 'flesh' ? 0.95 : 0.6) * strength,
      );
      if (!minor && surface !== 'flesh' && surface !== 'metal' && surface !== 'glass')
        smoke(
          { x: point.x + normal.x * 0.25, y: point.y + normal.y * 0.25 + 0.05, z: point.z + normal.z * 0.25 },
          0.55 * strength,
          1.1,
          0.25,
          puff,
          { x: normal.x * 0.4, y: 0, z: normal.z * 0.4 },
        );
      for (let index = 0; index < look.count * strength * (minor ? 0.4 : 1); index++)
        spawnChip(point, normal, chipTint, surface === 'glass' ? 3.5 : surface === 'flesh' ? 3 : 5.5, surface === 'glass' ? 0.022 : 0.028);
      if (look.sparks > 0 || (kind === 'vehicle' && surface !== 'glass'))
        ctx.fx.sparks(point, normal, Math.round((look.sparks || 6) * strength));
      if (look.decal && DECAL_KINDS.has(kind))
        decal(point, normal, look.decal === 'crack' ? 0.34 : 0.17 * (heavy ? 1.25 : 1), look.decal, look.tint);
    },
    smoke,
    blast: (center, radius) => {
      const fire = fireballs[nextFireball++ % FIREBALLS];
      if (fire && fireTexture) {
        fire.sprite.position.set(center.x, center.y + radius * 0.25, center.z);
        fire.radius = radius;
        fire.total = 0.55;
        fire.life = fire.total;
        fire.delay = 0;
        fire.material.rotation = Math.random() * Math.PI * 2;
        fire.material.color.setScalar(2.4);
        fire.sprite.visible = false;
      }
      const second = fireballs[nextFireball++ % FIREBALLS];
      if (second && fireTexture) {
        second.sprite.position.set(
          center.x + (Math.random() - 0.5) * radius * 0.3,
          center.y + radius * 0.45,
          center.z + (Math.random() - 0.5) * radius * 0.3,
        );
        second.radius = radius * 0.75;
        second.total = 0.7;
        second.life = second.total;
        second.delay = 0.07;
        second.material.rotation = Math.random() * Math.PI * 2;
        second.material.color.setScalar(1.6);
        second.sprite.visible = false;
      }
      for (let index = 0; index < 11; index++) {
        const angle = Math.random() * Math.PI * 2;
        const spread = Math.random() * radius * 0.35;
        const size = radius * (0.75 + Math.random() * 0.55);
        smoke(
          {
            x: center.x + Math.cos(angle) * spread,
            y: center.y + size * 0.3 + Math.random() * radius * 0.3,
            z: center.z + Math.sin(angle) * spread,
          },
          size,
          5 + Math.random() * 3.5,
          1 + Math.random() * 0.9,
          index < 4 ? '#2f2c2a' : '#5c5853',
          { x: (Math.random() - 0.5) * 0.5, y: 0, z: (Math.random() - 0.5) * 0.5 },
        );
      }
      for (let index = 0; index < 10; index++) {
        const angle = (index / 10) * Math.PI * 2 + Math.random() * 0.3;
        const size = radius * 0.36;
        smoke(
          { x: center.x + Math.cos(angle) * 0.6, y: center.y + size * 0.32, z: center.z + Math.sin(angle) * 0.6 },
          size,
          1.6,
          0.35,
          '#9c8f7e',
          { x: Math.cos(angle) * radius * 0.9, y: 0, z: Math.sin(angle) * radius * 0.9 },
        );
      }
      for (let index = 0; index < 28; index++)
        spawnChip(
          { x: center.x, y: center.y + 0.3, z: center.z },
          { x: 0, y: 1, z: 0 },
          index % 3 === 0 ? '#5a4632' : '#2a2725',
          13,
          0.07,
          1.6,
        );
      ctx.fx.sparks({ x: center.x, y: center.y + 0.4, z: center.z }, { x: 0, y: 1, z: 0 }, 24);
      const ground = ctx.world.raycast({ x: center.x, y: center.y + 0.6, z: center.z }, { x: 0, y: -1, z: 0 }, 3.2, { vehicles: false });
      if (ground && ground.kind !== 'actor') decal(ground.point, ground.normal, radius * 0.8, 'scorch', '#ffffff');
      shockwave.position.set(center.x, (ground ? ground.point.y : center.y) + 0.08, center.z);
      shockRadius = radius * 2.6;
      shockLife = 0.38;
      shockwave.visible = true;
    },
    flashLight,
    exhaust: (at) => {
      if (!at && exhaustAt) light.intensity = 0;
      exhaustAt = at;
      if (at) {
        light.position.set(at.x, at.y, at.z);
        light.intensity = 30 * (0.6 + ctx.env.night * 1.8);
        light.distance = 18;
        lightLife = 0.05;
      }
    },
    update: (dt) => {
      let any = false;
      for (const [index, item] of tracers.entries()) {
        if (!item.alive) continue;
        any = true;
        item.traveled += item.speed * dt;
        const head = Math.min(item.traveled, item.total);
        const tail = Math.max(0, head - item.length);
        if (tail >= item.total - 0.01) {
          item.alive = false;
          tracerMesh.setMatrixAt(index, hidden);
          continue;
        }
        position.copy(item.from).addScaledVector(item.dir, tail);
        quaternion.setFromUnitVectors(zAxis, item.dir);
        setMatrix(tracerMesh, index, position, quaternion, scale.set(item.width, item.width, Math.max(0.05, head - tail)));
      }
      if (any) tracerMesh.instanceMatrix.needsUpdate = true;
      for (const [list, mesh] of [
        [casings, casingMesh],
        [shells, shellMesh],
      ] as const) {
        let moved = false;
        for (const [index, item] of list.entries()) {
          if (!item.alive) continue;
          moved = true;
          item.life -= dt;
          if (item.life <= 0) {
            item.alive = false;
            mesh.setMatrixAt(index, hidden);
            continue;
          }
          if (item.bounces < 3) {
            item.velocity.y -= GRAVITY * dt;
            item.position.addScaledVector(item.velocity, dt);
            item.rotation.x += item.spin.x * dt;
            item.rotation.y += item.spin.y * dt;
            item.rotation.z += item.spin.z * dt;
            const floor = ctx.world.floorAt(item.position.x, item.position.z, item.position.y + 0.3) + 0.012;
            if (item.position.y < floor) {
              item.position.y = floor;
              if (item.bounces === 0)
                ctx.audio.play('shell', {
                  surface: ctx.world.surfaceAt(item.position.x, item.position.z, floor),
                  position: { x: item.position.x, y: item.position.y, z: item.position.z },
                  volume: 0.35,
                  weapon: mesh === shellMesh ? 'shotgun' : 'rifle',
                });
              item.bounces += 1;
              item.velocity.set(item.velocity.x * 0.45, Math.abs(item.velocity.y) * 0.3, item.velocity.z * 0.45);
              item.spin.multiplyScalar(0.4);
              if (item.bounces >= 3) {
                item.rotation.x = Math.PI / 2;
                item.rotation.z = 0;
              }
            }
          }
          const shrink = Math.min(1, item.life / 0.6);
          quaternion.setFromEuler(item.rotation);
          setMatrix(mesh, index, item.position, quaternion, scale.set(1.5 * shrink, 1.5 * shrink, 1.5 * shrink));
        }
        if (moved) mesh.instanceMatrix.needsUpdate = true;
      }
      let chipsMoved = false;
      for (const [index, chip] of chips.entries()) {
        if (!chip.alive) continue;
        chipsMoved = true;
        chip.life -= dt;
        if (chip.life <= 0) {
          chip.alive = false;
          chipMesh.setMatrixAt(index, hidden);
          continue;
        }
        chip.velocity.y -= GRAVITY * 1.3 * dt;
        chip.position.addScaledVector(chip.velocity, dt);
        const floor = ctx.world.floorAt(chip.position.x, chip.position.z, chip.position.y + 0.2);
        if (chip.position.y < floor + chip.size * 0.5) {
          chip.position.y = floor + chip.size * 0.5;
          chip.velocity.multiplyScalar(0.35);
          chip.velocity.y = Math.abs(chip.velocity.y);
          chip.spin *= 0.5;
        }
        chip.rotation.x += chip.spin * dt;
        chip.rotation.y += chip.spin * 0.7 * dt;
        const fade = Math.min(1, chip.life / 0.25);
        quaternion.setFromEuler(chip.rotation);
        setMatrix(chipMesh, index, chip.position, quaternion, scale.setScalar(chip.size * fade));
      }
      if (chipsMoved) chipMesh.instanceMatrix.needsUpdate = true;
      const light01 = 0.3 + ctx.env.daylight * 0.7;
      for (const item of smokes) {
        if (item.life <= 0) continue;
        item.life -= dt;
        if (item.life <= 0) {
          item.sprite.visible = false;
          continue;
        }
        const progress = 1 - item.life / item.total;
        item.sprite.position.y += item.rise * dt * (1 - progress * 0.5);
        item.sprite.position.addScaledVector(item.drift, dt);
        item.drift.multiplyScalar(Math.exp(-dt * 1.8));
        item.sprite.scale.setScalar(item.size * (0.45 + Math.sqrt(progress) * 1.1));
        const fadeIn = Math.min(1, progress * 9);
        item.material.opacity = item.alpha * fadeIn * (1 - progress) ** 1.4;
        item.material.color.copy(item.base).multiplyScalar(light01);
        item.material.rotation += dt * 0.12;
      }
      for (const fire of fireballs) {
        if (fire.life <= 0) continue;
        if (fire.delay > 0) {
          fire.delay -= dt;
          continue;
        }
        fire.sprite.visible = true;
        fire.life -= dt;
        if (fire.life <= 0) {
          fire.sprite.visible = false;
          continue;
        }
        const progress = 1 - fire.life / fire.total;
        fire.sprite.scale.setScalar(fire.radius * (0.55 + Math.sqrt(progress) * 1.35));
        fire.material.opacity = Math.max(0, 1 - progress ** 1.6);
        fire.sprite.position.y += dt * 1.6;
      }
      if (shockLife > 0) {
        shockLife -= dt;
        const progress = 1 - Math.max(0, shockLife) / 0.38;
        shockwave.scale.setScalar(0.4 + progress * shockRadius);
        ringMaterial.opacity = 0.24 * (1 - progress) ** 1.5;
        if (shockLife <= 0) shockwave.visible = false;
      }
      if (exhaustAt) return;
      if (lightLife > 0) {
        lightLife -= dt;
        if (lightLife <= 0) light.intensity = 0;
      }
    },
    counts: () => ({
      decals: holesUsed,
      scorches: scorchesUsed,
      casings: casings.filter((item) => item.alive).length + shells.filter((item) => item.alive).length,
      smoke: smokes.filter((item) => item.life > 0).length,
    }),
  };
  return service;
}

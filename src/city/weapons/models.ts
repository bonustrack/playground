import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
  type Texture,
} from 'three';
import type { Owned } from '../../race/visuals';
import type { CityWeapon } from '../packets';
import { keep, keepGeometry, merged, tinted } from '../render/geometry';
import type { TextureLibrary } from '../render/textures';

const HAND = 0.37;
const HELD_SCALE = 1.35;

const C = {
  gunmetal: '#2c2f34',
  black: '#17181a',
  poly: '#1f2023',
  polyGrey: '#3b3d42',
  olive: '#535b3c',
  oliveDark: '#3d4430',
  tube: '#3f4434',
  wood: '#7b4a27',
  woodLight: '#b98a5b',
  steel: '#8d9299',
  lens: '#1c3552',
  dot: '#5a1216',
  tape: '#141414',
  vest: '#2c3442',
  vestStrap: '#1d222b',
  crate: '#4c5534',
  crateDark: '#353b25',
  warhead: '#5d6b3b',
} as const;

interface Part {
  geometry: BufferGeometry;
  metal: boolean;
}

function box(w: number, h: number, l: number, x: number, y: number, z: number, color: string, metal: boolean, tilt = 0): Part {
  const geometry = new BoxGeometry(w, h, l);
  if (tilt) geometry.rotateX(tilt);
  geometry.translate(x, y, z);
  return { geometry: tinted(geometry, color), metal };
}

function rod(back: number, front: number, l: number, x: number, y: number, z: number, color: string, metal: boolean, segments = 14): Part {
  const geometry = new CylinderGeometry(back, front, l, segments).rotateX(Math.PI / 2);
  geometry.translate(x, y, z);
  return { geometry: tinted(geometry, color), metal };
}

function post(top: number, bottom: number, h: number, x: number, y: number, z: number, color: string, metal: boolean, segments = 14): Part {
  const geometry = new CylinderGeometry(top, bottom, h, segments).translate(x, y, z);
  return { geometry: tinted(geometry, color), metal };
}

function side(r: number, l: number, x: number, y: number, z: number, color: string, metal: boolean): Part {
  const geometry = new CylinderGeometry(r, r, l, 10).rotateZ(Math.PI / 2).translate(x, y, z);
  return { geometry: tinted(geometry, color), metal };
}

function ball(r: number, sy: number, x: number, y: number, z: number, color: string, metal: boolean): Part {
  const geometry = new SphereGeometry(r, 16, 12).scale(1, sy, 1).translate(x, y, z);
  return { geometry: tinted(geometry, color), metal };
}

function ring(r: number, tube: number, x: number, y: number, z: number, color: string): Part {
  const geometry = new TorusGeometry(r, tube, 6, 16).rotateY(Math.PI / 2).translate(x, y, z);
  return { geometry: tinted(geometry, color), metal: true };
}

function pistolParts(): Part[] {
  return [
    box(0.034, 0.042, 0.25, 0, 0.075, -0.07, C.gunmetal, true),
    box(0.035, 0.008, 0.07, 0, 0.096, 0.02, C.black, true),
    box(0.032, 0.028, 0.2, 0, 0.042, -0.07, C.poly, false),
    box(0.03, 0.016, 0.08, 0, 0.026, -0.13, C.poly, false),
    box(0.032, 0.13, 0.058, 0, -0.025, 0.012, C.poly, false, -0.25),
    box(0.034, 0.012, 0.06, 0, -0.09, 0.03, C.polyGrey, false, -0.25),
    box(0.008, 0.008, 0.06, 0, 0.006, -0.05, C.poly, false),
    box(0.008, 0.03, 0.008, 0, 0.02, -0.08, C.poly, false),
    box(0.006, 0.02, 0.006, 0, 0.02, -0.035, C.black, true),
    rod(0.0085, 0.0085, 0.014, 0, 0.078, -0.198, C.black, true, 12),
    box(0.006, 0.009, 0.006, 0, 0.1, -0.185, C.black, true),
    box(0.02, 0.01, 0.008, 0, 0.1, 0.045, C.black, true),
  ];
}

function smgParts(): Part[] {
  return [
    box(0.045, 0.06, 0.3, 0, 0.065, -0.07, C.gunmetal, true),
    box(0.02, 0.012, 0.18, 0, 0.1, -0.05, C.black, true),
    rod(0.03, 0.028, 0.15, 0, 0.058, -0.29, C.poly, false),
    rod(0.011, 0.011, 0.07, 0, 0.065, -0.39, C.black, true),
    rod(0.012, 0.012, 0.12, 0, 0.088, -0.26, C.gunmetal, true),
    box(0.026, 0.16, 0.042, 0, -0.045, -0.13, C.gunmetal, true, 0.18),
    box(0.034, 0.11, 0.05, 0, -0.02, 0.025, C.poly, false, -0.2),
    box(0.008, 0.008, 0.05, 0, 0.012, -0.02, C.poly, false),
    rod(0.006, 0.006, 0.2, 0.018, 0.08, 0.18, C.black, true, 8),
    rod(0.006, 0.006, 0.2, -0.018, 0.08, 0.18, C.black, true, 8),
    box(0.045, 0.08, 0.018, 0, 0.062, 0.285, C.poly, false),
    box(0.02, 0.022, 0.022, 0, 0.11, 0.05, C.black, true),
    box(0.01, 0.024, 0.01, 0, 0.11, -0.2, C.black, true),
  ];
}

function shotgunParts(): Part[] {
  return [
    box(0.048, 0.07, 0.22, 0, 0.06, -0.06, C.gunmetal, true),
    rod(0.016, 0.016, 0.6, 0, 0.083, -0.47, C.black, true),
    rod(0.014, 0.014, 0.48, 0, 0.05, -0.41, C.gunmetal, true),
    rod(0.027, 0.027, 0.16, 0, 0.052, -0.42, C.wood, false),
    box(0.006, 0.008, 0.006, 0, 0.102, -0.76, C.steel, true),
    box(0.042, 0.075, 0.3, 0, 0.035, 0.2, C.wood, false, 0.12),
    box(0.044, 0.088, 0.02, 0, 0.012, 0.355, C.black, false, 0.12),
    box(0.036, 0.085, 0.06, 0, 0.0, 0.05, C.wood, false, -0.35),
    box(0.008, 0.008, 0.06, 0, 0.015, -0.03, C.black, true),
  ];
}

function rifleParts(): Part[] {
  return [
    box(0.042, 0.05, 0.26, 0, 0.075, -0.06, C.gunmetal, true),
    box(0.024, 0.012, 0.3, 0, 0.106, -0.12, C.black, true),
    box(0.04, 0.045, 0.17, 0, 0.03, -0.05, C.gunmetal, true),
    box(0.05, 0.052, 0.27, 0, 0.072, -0.33, C.poly, false),
    box(0.052, 0.006, 0.25, 0, 0.1, -0.33, C.black, true),
    rod(0.01, 0.01, 0.17, 0, 0.072, -0.54, C.black, true),
    box(0.02, 0.04, 0.02, 0, 0.098, -0.47, C.black, true),
    rod(0.014, 0.014, 0.05, 0, 0.072, -0.64, C.black, true),
    box(0.026, 0.17, 0.058, 0, -0.055, -0.1, C.gunmetal, true, 0.25),
    box(0.032, 0.11, 0.045, 0, -0.02, 0.03, C.poly, false, -0.3),
    box(0.008, 0.008, 0.05, 0, 0.0, -0.02, C.poly, false),
    rod(0.015, 0.015, 0.16, 0, 0.066, 0.15, C.black, true),
    box(0.042, 0.085, 0.14, 0, 0.048, 0.25, C.poly, false),
    box(0.04, 0.02, 0.1, 0, 0.095, 0.24, C.poly, false),
    box(0.03, 0.036, 0.06, 0, 0.13, -0.08, C.black, true),
    box(0.024, 0.024, 0.004, 0, 0.133, -0.112, C.dot, true),
    box(0.03, 0.01, 0.02, 0, 0.1, 0.075, C.black, true),
  ];
}

function sniperParts(): Part[] {
  return [
    box(0.05, 0.065, 0.6, 0, 0.03, -0.05, C.olive, false),
    box(0.046, 0.04, 0.3, 0, 0.018, -0.42, C.olive, false),
    box(0.048, 0.13, 0.16, 0, 0.0, 0.3, C.olive, false),
    box(0.05, 0.132, 0.02, 0, 0.0, 0.39, C.black, false),
    box(0.036, 0.1, 0.05, 0, -0.03, 0.06, C.oliveDark, false, -0.35),
    rod(0.022, 0.022, 0.26, 0, 0.078, -0.04, C.gunmetal, true),
    rod(0.015, 0.0105, 0.66, 0, 0.078, -0.5, C.black, true),
    box(0.03, 0.026, 0.06, 0, 0.078, -0.86, C.black, true),
    rod(0.019, 0.019, 0.34, 0, 0.15, -0.05, C.black, true),
    rod(0.02, 0.031, 0.09, 0, 0.15, -0.26, C.black, true),
    rod(0.027, 0.027, 0.004, 0, 0.15, -0.306, C.lens, true),
    rod(0.025, 0.02, 0.07, 0, 0.15, 0.15, C.black, true),
    post(0.012, 0.012, 0.03, 0, 0.183, -0.04, C.black, true, 10),
    side(0.012, 0.03, 0.03, 0.15, -0.04, C.black, true),
    box(0.03, 0.05, 0.02, 0, 0.115, -0.13, C.black, true),
    box(0.03, 0.05, 0.02, 0, 0.115, 0.05, C.black, true),
    side(0.005, 0.06, 0.045, 0.08, 0.06, C.steel, true),
    box(0.016, 0.016, 0.016, 0.075, 0.075, 0.06, C.black, true),
    box(0.03, 0.04, 0.07, 0, -0.005, -0.06, C.black, true),
    rod(0.006, 0.006, 0.22, 0.018, -0.008, -0.6, C.black, true, 8),
    rod(0.006, 0.006, 0.22, -0.018, -0.008, -0.6, C.black, true, 8),
  ];
}

function rocketParts(): Part[] {
  return [
    rod(0.034, 0.034, 0.95, 0, 0.1, -0.08, C.tube, true),
    rod(0.06, 0.034, 0.16, 0, 0.1, 0.475, C.tube, true),
    rod(0.044, 0.044, 0.24, 0, 0.1, -0.05, C.wood, false),
    box(0.03, 0.1, 0.045, 0, 0.02, 0.0, C.poly, false, -0.2),
    box(0.03, 0.09, 0.04, 0, 0.03, -0.22, C.poly, false, -0.1),
    box(0.02, 0.06, 0.03, -0.04, 0.15, -0.16, C.black, true),
  ];
}

function warheadParts(): Part[] {
  const cone = new ConeGeometry(0.072, 0.24, 16).rotateX(-Math.PI / 2).translate(0, 0.1, -0.79);
  return [
    rod(0.045, 0.045, 0.12, 0, 0.1, -0.61, C.warhead, false),
    { geometry: tinted(cone, C.warhead), metal: false },
    rod(0.012, 0.012, 0.05, 0, 0.1, -0.93, C.steel, true, 8),
  ];
}

function grenadeParts(y: number): Part[] {
  return [
    ball(0.06, 1.2, 0, y, 0, C.olive, false),
    post(0.018, 0.021, 0.035, 0, y + 0.085, 0, C.steel, true, 10),
    box(0.016, 0.09, 0.008, 0, y + 0.045, 0.05, C.steel, true, 0.2),
    ring(0.016, 0.0035, 0.03, y + 0.085, 0, C.steel),
  ];
}

function batParts(): Part[] {
  return [
    post(0.017, 0.015, 0.36, 0, 0.1, 0, C.woodLight, false),
    post(0.038, 0.017, 0.5, 0, 0.53, 0, C.woodLight, false),
    ball(0.038, 0.4, 0, 0.78, 0, C.woodLight, false),
    post(0.025, 0.025, 0.02, 0, -0.09, 0, C.wood, false),
    post(0.0185, 0.0185, 0.16, 0, 0.0, 0, C.tape, false),
  ];
}

function rocketProjectileParts(): Part[] {
  const cone = new ConeGeometry(0.072, 0.24, 16).rotateX(-Math.PI / 2).translate(0, 0, -0.2);
  const fins: Part[] = [0, 1, 2, 3].map((index) => {
    const fin = new BoxGeometry(0.004, 0.09, 0.08).translate(0, 0.07, 0.3).rotateZ((index * Math.PI) / 2);
    return { geometry: tinted(fin, C.black), metal: true };
  });
  return [
    rod(0.045, 0.045, 0.12, 0, 0, -0.02, C.warhead, false),
    { geometry: tinted(cone, C.warhead), metal: false },
    rod(0.02, 0.02, 0.4, 0, 0, 0.2, C.gunmetal, true),
    ...fins,
  ];
}

function vestParts(): Part[] {
  return [
    box(0.5, 0.56, 0.1, 0, 0, -0.1, C.vest, false),
    box(0.5, 0.56, 0.1, 0, 0, 0.1, C.vest, false),
    box(0.1, 0.5, 0.3, -0.23, 0, 0, C.vestStrap, false),
    box(0.1, 0.5, 0.3, 0.23, 0, 0, C.vestStrap, false),
    box(0.09, 0.08, 0.3, -0.14, 0.28, 0, C.vestStrap, false),
    box(0.09, 0.08, 0.3, 0.14, 0.28, 0, C.vestStrap, false),
    box(0.42, 0.1, 0.03, 0, -0.08, -0.16, C.vestStrap, false),
    box(0.12, 0.1, 0.04, -0.12, 0.08, -0.165, C.vestStrap, false),
    box(0.12, 0.1, 0.04, 0.12, 0.08, -0.165, C.vestStrap, false),
  ];
}

function crateParts(): Part[] {
  return [
    box(0.46, 0.24, 0.26, 0, 0, 0, C.crate, false),
    box(0.47, 0.04, 0.27, 0, 0.1, 0, C.crateDark, false),
    box(0.16, 0.025, 0.04, 0, 0.135, 0, C.black, true),
    box(0.04, 0.12, 0.272, -0.16, -0.03, 0, C.crateDark, false),
    box(0.04, 0.12, 0.272, 0.16, -0.03, 0, C.crateDark, false),
  ];
}

export interface PartsGeometry {
  metal: BufferGeometry | null;
  matte: BufferGeometry | null;
}

function build(owned: Owned, parts: Part[], transform?: (geometry: BufferGeometry) => void): PartsGeometry {
  const pick = (metal: boolean): BufferGeometry | null => {
    const list = parts.filter((part) => part.metal === metal).map((part) => part.geometry);
    if (list.length === 0) return null;
    const geometry = merged(owned, list);
    if (transform) transform(geometry);
    geometry.computeBoundingSphere();
    return geometry;
  };
  return { metal: pick(true), matte: pick(false) };
}

const toArm = (geometry: BufferGeometry): void => {
  geometry
    .rotateX(-Math.PI / 2)
    .scale(HELD_SCALE, HELD_SCALE, HELD_SCALE)
    .translate(0, -HAND, 0);
};

function armPoint(x: number, y: number, z: number): Vector3 {
  return new Vector3(x * HELD_SCALE, z * HELD_SCALE - HAND, -y * HELD_SCALE);
}

export interface HeldModel extends PartsGeometry {
  tip: Vector3;
  port: Vector3;
}

export interface WeaponModels {
  metal: MeshStandardMaterial;
  matte: MeshStandardMaterial;
  held: Record<CityWeapon, HeldModel>;
  gun: Record<CityWeapon, PartsGeometry>;
  warhead: PartsGeometry;
  grenade: PartsGeometry;
  rocket: PartsGeometry;
  vest: PartsGeometry;
  crate: PartsGeometry;
  flashPlanes: BufferGeometry;
  flashMaterial: MeshBasicMaterial;
  glowMaterial: SpriteMaterial;
  glintMaterial: SpriteMaterial;
}

const MUZZLES: Record<CityWeapon, { tip: [number, number, number]; port: [number, number, number] }> = {
  pistol: { tip: [0, 0.078, -0.205], port: [0.02, 0.08, -0.04] },
  rifle: { tip: [0, 0.072, -0.665], port: [0.024, 0.075, -0.04] },
  smg: { tip: [0, 0.065, -0.425], port: [0.026, 0.075, -0.06] },
  shotgun: { tip: [0, 0.083, -0.775], port: [0.027, 0.07, -0.08] },
  sniper: { tip: [0, 0.078, -0.89], port: [0.026, 0.085, 0.0] },
  rocket: { tip: [0, 0.1, -0.56], port: [0, 0.1, 0.56] },
  grenade: { tip: [0, 0.05, 0], port: [0, 0.05, 0] },
  bat: { tip: [0, 0.7, 0], port: [0, 0.4, 0] },
  fists: { tip: [0, 0, -0.05], port: [0, 0, 0] },
};

export function buildWeaponModels(owned: Owned, flash: Texture | null, textures: TextureLibrary): WeaponModels {
  const metal = keep(owned, new MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.38 }));
  const matte = keep(owned, new MeshStandardMaterial({ vertexColors: true, metalness: 0.04, roughness: 0.62 }));
  const builders: Record<CityWeapon, () => Part[]> = {
    pistol: pistolParts,
    rifle: rifleParts,
    smg: smgParts,
    shotgun: shotgunParts,
    sniper: sniperParts,
    rocket: rocketParts,
    grenade: () => grenadeParts(0.045),
    bat: batParts,
    fists: () => [],
  };
  const held = {} as Record<CityWeapon, HeldModel>;
  const gun = {} as Record<CityWeapon, PartsGeometry>;
  for (const [id, parts] of Object.entries(builders) as [CityWeapon, () => Part[]][]) {
    const muzzle = MUZZLES[id];
    held[id] = { ...build(owned, parts(), toArm), tip: armPoint(...muzzle.tip), port: armPoint(...muzzle.port) };
    gun[id] = build(owned, parts());
  }
  const flashTexture =
    flash ??
    textures.paint(128, 128, (context) => {
      context.translate(64, 64);
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 60);
      gradient.addColorStop(0, 'rgba(255,255,240,1)');
      gradient.addColorStop(0.25, 'rgba(255,210,120,0.95)');
      gradient.addColorStop(1, 'rgba(255,120,30,0)');
      context.fillStyle = gradient;
      context.beginPath();
      for (let point = 0; point < 10; point++) {
        const radius = point % 2 === 0 ? 60 : 18;
        const angle = (point / 10) * Math.PI * 2;
        context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
      context.fill();
    });
  const sideA = new PlaneGeometry(0.2, 0.42).translate(0, -0.2, 0);
  const sideB = new PlaneGeometry(0.2, 0.42).translate(0, -0.2, 0).rotateY(Math.PI / 2);
  const front = new PlaneGeometry(0.26, 0.26).rotateX(Math.PI / 2).translate(0, -0.03, 0);
  const flashPlanes = merged(owned, [sideA, sideB, front]);
  const flashMaterial = keep(
    owned,
    new MeshBasicMaterial({
      map: flashTexture,
      color: '#ffffff',
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    }),
  );
  flashMaterial.color.setScalar(2.2);
  const glowMaterial = keep(
    owned,
    new SpriteMaterial({
      map: textures.paint(64, 64, (context) => {
        const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
        gradient.addColorStop(0, 'rgba(255,236,190,1)');
        gradient.addColorStop(0.35, 'rgba(255,170,70,0.55)');
        gradient.addColorStop(1, 'rgba(255,120,30,0)');
        context.fillStyle = gradient;
        context.fillRect(0, 0, 64, 64);
      }),
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const glintMaterial = keep(
    owned,
    new SpriteMaterial({
      map: textures.paint(128, 128, (context) => {
        context.translate(64, 64);
        const core = context.createRadialGradient(0, 0, 0, 0, 0, 22);
        core.addColorStop(0, 'rgba(255,255,255,1)');
        core.addColorStop(0.4, 'rgba(220,240,255,0.7)');
        core.addColorStop(1, 'rgba(160,200,255,0)');
        context.fillStyle = core;
        context.fillRect(-64, -64, 128, 128);
        for (const angle of [0, Math.PI / 2]) {
          context.save();
          context.rotate(angle);
          const ray = context.createLinearGradient(-62, 0, 62, 0);
          ray.addColorStop(0, 'rgba(200,230,255,0)');
          ray.addColorStop(0.5, 'rgba(255,255,255,0.95)');
          ray.addColorStop(1, 'rgba(200,230,255,0)');
          context.fillStyle = ray;
          context.fillRect(-62, -1.5, 124, 3);
          context.restore();
        }
      }),
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  glintMaterial.color.setScalar(2);
  return {
    metal,
    matte,
    glintMaterial,
    held,
    gun,
    warhead: build(owned, warheadParts(), toArm),
    grenade: build(owned, grenadeParts(0)),
    rocket: build(owned, rocketProjectileParts()),
    vest: build(owned, vestParts()),
    crate: build(owned, crateParts()),
    flashPlanes,
    flashMaterial,
    glowMaterial,
  };
}

export function modelGroup(models: WeaponModels, parts: PartsGeometry, shadow = true): Group {
  const group = new Group();
  for (const [geometry, material] of [
    [parts.metal, models.metal],
    [parts.matte, models.matte],
  ] as const) {
    if (!geometry) continue;
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = shadow;
    group.add(mesh);
  }
  return group;
}

export interface HeldWeapons {
  group: Group;
  models: Map<CityWeapon, Group>;
  warhead: Group;
  flash: Group;
  glow: Sprite;
  glint: Sprite;
  flashUntil: number;
  shotAt: number;
  kick: number;
  swing: number;
  swingKind: 'left' | 'right' | 'bat';
  throwAt: number;
  emptyUntil: number;
  weapon: string;
  drawAt: number;
}

export function holdWeapons(models: WeaponModels): HeldWeapons {
  const group = new Group();
  const map = new Map<CityWeapon, Group>();
  for (const id of Object.keys(models.held) as CityWeapon[]) {
    const model = models.held[id];
    if (!model.metal && !model.matte) continue;
    const item = modelGroup(models, model);
    item.visible = false;
    map.set(id, item);
    group.add(item);
  }
  const warhead = modelGroup(models, models.warhead);
  map.get('rocket')?.add(warhead);
  const flash = new Group();
  const planes = new Mesh(models.flashPlanes, models.flashMaterial);
  planes.frustumCulled = false;
  flash.add(planes);
  const glow = new Sprite(models.glowMaterial);
  glow.scale.setScalar(0.6);
  flash.add(glow);
  flash.visible = false;
  group.add(flash);
  const glint = new Sprite(models.glintMaterial);
  glint.position.copy(armPoint(0, 0.15, -0.32));
  glint.visible = false;
  group.add(glint);
  return {
    group,
    models: map,
    warhead,
    flash,
    glow,
    glint,
    flashUntil: 0,
    shotAt: -Infinity,
    kick: 0,
    swing: 0,
    swingKind: 'right',
    throwAt: 0,
    emptyUntil: 0,
    weapon: '',
    drawAt: -Infinity,
  };
}

export const SHELL_COLORS = { brass: '#c9a043', red: '#b3261e' } as const;

export function casingGeometry(owned: Owned): BufferGeometry {
  return keepGeometry(owned, new CylinderGeometry(0.011, 0.011, 0.045, 8));
}

export function shellGeometry(owned: Owned): BufferGeometry {
  return keepGeometry(owned, new CylinderGeometry(0.017, 0.017, 0.07, 10));
}

import {
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { fontName, readableForeground } from '@stage-labs/kit/tokens';
import type { Piece } from './course';
import { createFace, type Face } from './faces';

const TEXTURE_SIZE = 128;
const SKY_TOP = '#7cc8ff';
const SKY_HORIZON = '#ffe1f4';
export const FOG_COLOR = '#f3dcff';
const SLIME_COLORS = ['#c9a7ff', '#ff9fd2'] as const;
const CANDY = ['#ff4f8b', '#7b5cff', '#ffb000', '#14c3b0', '#ff7a3d', '#5aa9ff'];
export const BEAN_COLORS = [
  '#ff7a3d',
  '#ff4f8b',
  '#7b5cff',
  '#14c3b0',
  '#ffb000',
  '#3d8bff',
  '#34c759',
  '#e8384f',
  '#b45cff',
  '#00b4d8',
  '#ff8fc7',
  '#8cc63f',
] as const;

export interface Owned {
  textures: Texture[];
  materials: Material[];
  geometries: BufferGeometry[];
  cache: Map<string, Material>;
}

export function createOwned(): Owned {
  return { textures: [], materials: [], geometries: [], cache: new Map() };
}

export function disposeOwned(owned: Owned): void {
  for (const texture of owned.textures) texture.dispose();
  for (const material of owned.materials) material.dispose();
  for (const geometry of owned.geometries) geometry.dispose();
  owned.cache.clear();
}

function canvasTexture(owned: Owned, width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  owned.textures.push(texture);
  return texture;
}

function stripes(owned: Owned, base: string, stripe: string, repeatX: number, repeatY: number): CanvasTexture {
  const texture = canvasTexture(owned, TEXTURE_SIZE, TEXTURE_SIZE, (context) => {
    context.fillStyle = base;
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    context.fillStyle = stripe;
    for (let offset = -TEXTURE_SIZE; offset < TEXTURE_SIZE * 2; offset += TEXTURE_SIZE / 2) {
      context.beginPath();
      context.moveTo(offset, 0);
      context.lineTo(offset + TEXTURE_SIZE / 4, 0);
      context.lineTo(offset + TEXTURE_SIZE / 4 - TEXTURE_SIZE, TEXTURE_SIZE);
      context.lineTo(offset - TEXTURE_SIZE, TEXTURE_SIZE);
      context.closePath();
      context.fill();
    }
  });
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(Math.max(1, repeatX), Math.max(1, repeatY));
  return texture;
}

function checker(owned: Owned, repeatX: number, repeatY: number): CanvasTexture {
  const texture = canvasTexture(owned, TEXTURE_SIZE, TEXTURE_SIZE, (context) => {
    const cell = TEXTURE_SIZE / 2;
    for (let row = 0; row < 2; row++) {
      for (let column = 0; column < 2; column++) {
        context.fillStyle = (row + column) % 2 === 0 ? '#ffffff' : '#2b2d42';
        context.fillRect(column * cell, row * cell, cell, cell);
      }
    }
  });
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  return texture;
}

function pieSlices(owned: Owned, base: string, slice: string): CanvasTexture {
  return canvasTexture(owned, 256, 256, (context) => {
    for (let index = 0; index < 12; index++) {
      context.fillStyle = index % 2 === 0 ? base : slice;
      context.beginPath();
      context.moveTo(128, 128);
      context.arc(128, 128, 128, (index * Math.PI) / 6, ((index + 1) * Math.PI) / 6);
      context.closePath();
      context.fill();
    }
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(128, 128, 22, 0, Math.PI * 2);
    context.fill();
  });
}

function rings(owned: Owned, base: string, ring: string): CanvasTexture {
  const texture = canvasTexture(owned, 16, 64, (context) => {
    context.fillStyle = base;
    context.fillRect(0, 0, 16, 64);
    context.fillStyle = ring;
    context.fillRect(0, 12, 16, 10);
    context.fillRect(0, 42, 16, 10);
  });
  texture.wrapS = RepeatWrapping;
  texture.repeat.set(6, 1);
  return texture;
}

function doorFace(owned: Owned, base: string, panel: string): CanvasTexture {
  return canvasTexture(owned, 128, 192, (context) => {
    context.fillStyle = base;
    context.fillRect(0, 0, 128, 192);
    context.fillStyle = panel;
    context.beginPath();
    context.roundRect(18, 18, 92, 70, 14);
    context.roundRect(18, 104, 92, 70, 14);
    context.fill();
    context.fillStyle = '#ffd166';
    context.beginPath();
    context.arc(100, 100, 8, 0, Math.PI * 2);
    context.fill();
  });
}

function textPanel(owned: Owned, text: string, base: string, ink: string): CanvasTexture {
  return canvasTexture(owned, 512, 128, (context) => {
    context.fillStyle = base;
    context.fillRect(0, 0, 512, 128);
    context.fillStyle = ink;
    context.font = '800 88px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 256, 70);
  });
}

function own<T extends Material>(owned: Owned, material: T): T {
  owned.materials.push(material);
  return material;
}

function ownGeometry<T extends BufferGeometry>(owned: Owned, geometry: T): T {
  owned.geometries.push(geometry);
  return geometry;
}

function cached<T extends Material>(owned: Owned, key: string, make: () => T): T {
  const known = owned.cache.get(key);
  if (known) return known as T;
  const made = own(owned, make());
  owned.cache.set(key, made);
  return made;
}

function glossy(owned: Owned, color: string, map?: Texture): MeshStandardMaterial {
  if (map) return own(owned, new MeshStandardMaterial({ color: '#ffffff', map, roughness: 0.3 }));
  return cached(owned, `glossy:${color}`, () => new MeshStandardMaterial({ color, roughness: 0.3 }));
}

function candy(owned: Owned, color: string): MeshPhysicalMaterial {
  return own(owned, new MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.2 }));
}

function soft(owned: Owned, color: string, map?: Texture): MeshStandardMaterial {
  if (map) return own(owned, new MeshStandardMaterial({ color: '#ffffff', map, roughness: 0.6 }));
  return cached(owned, `soft:${color}`, () => new MeshStandardMaterial({ color, roughness: 0.6 }));
}

function roundedBox(owned: Owned, width: number, height: number, depth: number, radius: number): RoundedBoxGeometry {
  const safe = Math.max(0.01, Math.min(radius, width / 2 - 0.01, height / 2 - 0.01, depth / 2 - 0.01));
  return ownGeometry(owned, new RoundedBoxGeometry(width, height, depth, 3, safe));
}

function shaded(mesh: Mesh): Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildPiece(owned: Owned, piece: Piece): Object3D {
  const [width, height, depth] = piece.size;
  const group = new Group();
  const add = (mesh: Mesh): Mesh => {
    group.add(shaded(mesh));
    return mesh;
  };

  switch (piece.look) {
    case 'floor':
    case 'platform':
    case 'beam': {
      add(
        new Mesh(
          roundedBox(owned, width, height, depth, 0.22),
          soft(owned, piece.color, stripes(owned, piece.color, piece.accent, width / 3, depth / 3)),
        ),
      );
      if (piece.look === 'platform') {
        const trim = add(new Mesh(roundedBox(owned, width + 0.2, 0.2, depth + 0.2, 0.08), glossy(owned, '#ffffff')));
        trim.position.y = -height / 2;
      }
      break;
    }
    case 'finishFloor':
      add(new Mesh(roundedBox(owned, width, height, depth, 0.22), soft(owned, '#ffffff', checker(owned, width / 2, depth / 2))));
      break;
    case 'rail':
    case 'pillar':
      add(new Mesh(roundedBox(owned, width, height, depth, 0.2), glossy(owned, '#ffffff')));
      if (piece.look === 'rail' && height < 2) {
        const stripe = add(new Mesh(roundedBox(owned, width + 0.04, 0.22, depth + 0.04, 0.08), glossy(owned, piece.accent)));
        stripe.position.y = height / 2 - 0.2;
      }
      break;
    case 'bar':
    case 'arm': {
      add(
        new Mesh(
          roundedBox(owned, width, height, depth, 0.3),
          glossy(owned, piece.color, stripes(owned, piece.color, piece.accent, Math.max(width, depth) / 1.5, 1)),
        ),
      );
      const long = piece.look === 'bar' ? width : depth;
      for (const end of [-1, 1]) {
        const cap = add(new Mesh(ownGeometry(owned, new SphereGeometry(0.5, 24, 16)), glossy(owned, piece.color)));
        if (piece.look === 'bar') cap.position.x = (end * long) / 2;
        else cap.position.z = (end * long) / 2;
      }
      break;
    }
    case 'pivot': {
      add(new Mesh(ownGeometry(owned, new CylinderGeometry(width, width * 1.15, height, 32)), glossy(owned, '#ffffff')));
      const top = add(new Mesh(ownGeometry(owned, new SphereGeometry(width * 0.9, 24, 16)), glossy(owned, piece.accent)));
      top.position.y = height / 2;
      break;
    }
    case 'puncher': {
      add(
        new Mesh(
          roundedBox(owned, width, height, depth, 0.35),
          glossy(owned, piece.color, stripes(owned, piece.color, piece.accent, 2, 1)),
        ),
      );
      const inward = piece.pose.x > 0 ? -1 : 1;
      const pillow = add(new Mesh(ownGeometry(owned, new SphereGeometry(1, 32, 20)), glossy(owned, '#ffffff')));
      pillow.scale.set(0.45, height * 0.48, depth * 0.48);
      pillow.position.x = (inward * width) / 2;
      break;
    }
    case 'tile': {
      const radius = width * 0.62;
      const base = add(new Mesh(ownGeometry(owned, new CylinderGeometry(radius, radius * 0.92, height, 6)), glossy(owned, piece.color)));
      base.rotation.y = Math.PI / 6;
      const rim = add(new Mesh(ownGeometry(owned, new CylinderGeometry(radius * 0.82, radius * 0.82, 0.06, 6)), glossy(owned, '#ffffff')));
      rim.rotation.y = Math.PI / 6;
      rim.position.y = height / 2 + 0.02;
      break;
    }
    case 'disk': {
      add(
        new Mesh(ownGeometry(owned, new CylinderGeometry(width, width, height, 64)), [
          soft(owned, piece.color),
          soft(owned, '#ffffff', pieSlices(owned, piece.color, piece.accent)),
          soft(owned, piece.color),
        ]),
      );
      const lip = add(new Mesh(ownGeometry(owned, new TorusGeometry(width, 0.16, 12, 64)), glossy(owned, '#ffffff')));
      lip.rotation.x = Math.PI / 2;
      lip.position.y = height / 2;
      break;
    }
    case 'door':
      add(new Mesh(roundedBox(owned, width, height, depth, 0.18), soft(owned, '#ffffff', doorFace(owned, piece.color, piece.accent))));
      break;
    case 'gate': {
      const material = own(
        owned,
        new MeshStandardMaterial({ map: stripes(owned, '#ffffff', piece.accent, width / 2, height / 2), transparent: true, opacity: 0.55 }),
      );
      group.add(new Mesh(ownGeometry(owned, new BoxGeometry(width, height, depth)), material));
      break;
    }
    case 'hammer': {
      const drum = add(
        new Mesh(
          ownGeometry(owned, new CylinderGeometry(0.85, 0.85, depth, 32)),
          glossy(owned, piece.color, rings(owned, piece.color, piece.accent)),
        ),
      );
      drum.rotation.x = Math.PI / 2;
      for (const end of [-1, 1]) {
        const cap = add(new Mesh(ownGeometry(owned, new CylinderGeometry(0.95, 0.95, 0.18, 32)), glossy(owned, piece.accent)));
        cap.rotation.x = Math.PI / 2;
        cap.position.z = (end * depth) / 2;
      }
      break;
    }
    case 'pole':
      add(new Mesh(ownGeometry(owned, new CylinderGeometry(width, width, height, 12)), glossy(owned, '#ffffff')));
      break;
    case 'bumper': {
      add(
        new Mesh(
          ownGeometry(owned, new CylinderGeometry(width, width, height, 32)),
          glossy(owned, piece.color, rings(owned, piece.color, piece.accent)),
        ),
      );
      const dome = add(
        new Mesh(ownGeometry(owned, new SphereGeometry(width, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)), glossy(owned, piece.accent)),
      );
      dome.position.y = height / 2;
      dome.scale.y = 0.45;
      break;
    }
    case 'arch': {
      const arch = add(
        new Mesh(
          ownGeometry(owned, new TorusGeometry(width / 2, 0.75, 20, 48, Math.PI)),
          glossy(owned, piece.color, stripes(owned, piece.color, piece.accent, 8, 1)),
        ),
      );
      arch.position.y = 0;
      break;
    }
    case 'banner':
      add(
        new Mesh(
          roundedBox(owned, width, height, depth, 0.15),
          soft(owned, '#ffffff', textPanel(owned, 'FINISH', piece.color, piece.accent)),
        ),
      );
      break;
  }
  if (piece.look === 'floor' || piece.look === 'finishFloor') {
    group.traverse((object) => {
      object.castShadow = false;
    });
  }
  return group;
}

export interface BeanRig {
  root: Group;
  torso: Group;
  arms: [Group, Group];
  feet: [Mesh, Mesh];
  propeller: Mesh | null;
  face: Face;
  skin: MeshPhysicalMaterial;
  limbs: MeshPhysicalMaterial;
  tag: NameTag | null;
  phase: number;
  squash: number;
  wasAirborne: boolean;
  time: number;
}

export interface BeanMotion {
  speed: number;
  airborne: boolean;
  diving: boolean;
  stunned: boolean;
  dt: number;
}

interface NameTag {
  sprite: Sprite;
  paint: (color: string) => void;
}

const VISOR_SCALE = { x: 0.35, y: 0.3, z: 0.18 } as const;

function hashOf(text: string): number {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function shade(color: string, amount: number): string {
  return `#${new Color(color).multiplyScalar(amount).getHexString()}`;
}

function nameTag(owned: Owned, name: string, color: string): NameTag {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  owned.textures.push(texture);
  const paint = (tint: string): void => {
    if (!context) return;
    context.clearRect(0, 0, 512, 128);
    context.font = `600 56px ${fontName.head}, sans-serif`;
    const width = Math.min(480, context.measureText(name).width + 64);
    context.fillStyle = tint;
    context.beginPath();
    context.roundRect((512 - width) / 2, 24, width, 80, 40);
    context.fill();
    context.fillStyle = readableForeground(tint);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(name, 256, 66, 440);
    texture.needsUpdate = true;
  };
  paint(color);
  const sprite = new Sprite(own(owned, new SpriteMaterial({ map: texture, depthWrite: false })));
  sprite.scale.set(2.4, 0.6, 1);
  sprite.position.y = 1.75;
  return { sprite, paint };
}

function visorGeometry(owned: Owned): SphereGeometry {
  const geometry = ownGeometry(owned, new SphereGeometry(1, 40, 24));
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let index = 0; index < position.count; index++) {
    uv.setXY(index, (1 - position.getX(index)) / 2, (1 + position.getY(index)) / 2);
  }
  uv.needsUpdate = true;
  return geometry;
}

function addHat(owned: Owned, torso: Group, kind: number): Mesh | null {
  const top = 0.86;
  const accent = CANDY[(kind + 2) % CANDY.length] ?? '#ffd166';
  if (kind === 1) {
    const cone = new Mesh(
      ownGeometry(owned, new ConeGeometry(0.17, 0.42, 24)),
      glossy(owned, accent, stripes(owned, accent, '#ffffff', 2, 2)),
    );
    cone.position.y = top + 0.15;
    cone.rotation.z = 0.18;
    const pom = new Mesh(ownGeometry(owned, new SphereGeometry(0.07, 12, 8)), glossy(owned, '#ffffff'));
    pom.position.set(-0.035, top + 0.37, 0);
    torso.add(shaded(cone), shaded(pom));
    return null;
  }
  if (kind === 2) {
    const cap = new Mesh(ownGeometry(owned, new SphereGeometry(0.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), glossy(owned, accent));
    cap.position.y = top - 0.18;
    const stem = new Mesh(ownGeometry(owned, new CylinderGeometry(0.025, 0.025, 0.16, 8)), glossy(owned, '#ffffff'));
    stem.position.y = top + 0.18;
    const blade = new Mesh(roundedBox(owned, 0.62, 0.03, 0.1, 0.015), glossy(owned, '#ffd166'));
    blade.position.y = top + 0.26;
    torso.add(shaded(cap), shaded(stem), shaded(blade));
    return blade;
  }
  if (kind === 3) {
    for (const side of [-1, 1]) {
      const ear = new Mesh(ownGeometry(owned, new CapsuleGeometry(0.07, 0.3, 6, 12)), glossy(owned, '#ffffff'));
      ear.position.set(side * 0.13, top + 0.12, 0.02);
      ear.rotation.z = side * -0.2;
      const inner = new Mesh(ownGeometry(owned, new CapsuleGeometry(0.035, 0.22, 4, 8)), glossy(owned, '#ffb3d1'));
      inner.position.set(side * 0.13, top + 0.12, -0.04);
      inner.rotation.z = side * -0.2;
      torso.add(shaded(ear), shaded(inner));
    }
    return null;
  }
  if (kind === 4) {
    const center = new Mesh(ownGeometry(owned, new SphereGeometry(0.07, 12, 8)), glossy(owned, '#ffd166'));
    center.position.y = top + 0.05;
    torso.add(shaded(center));
    for (let petal = 0; petal < 6; petal++) {
      const angle = (petal / 6) * Math.PI * 2;
      const leaf = new Mesh(ownGeometry(owned, new SphereGeometry(0.075, 12, 8)), glossy(owned, accent));
      leaf.position.set(Math.cos(angle) * 0.12, top + 0.04, Math.sin(angle) * 0.12);
      leaf.scale.set(1, 0.5, 1);
      torso.add(shaded(leaf));
    }
    return null;
  }
  if (kind === 5) {
    const stem = new Mesh(ownGeometry(owned, new CylinderGeometry(0.02, 0.02, 0.3, 8)), glossy(owned, '#ffffff'));
    stem.position.y = top + 0.12;
    const ball = new Mesh(ownGeometry(owned, new SphereGeometry(0.08, 16, 12)), glossy(owned, accent));
    ball.position.y = top + 0.3;
    torso.add(shaded(stem), shaded(ball));
  }
  return null;
}

export function makeBeanRig(owned: Owned, id: string, color: string, name: string | null): BeanRig {
  const root = new Group();
  const torso = new Group();
  root.add(torso);
  const skin = candy(owned, color);
  const limbs = candy(owned, shade(color, 0.78));
  const body = new Mesh(ownGeometry(owned, new CapsuleGeometry(0.42, 0.56, 10, 24)), skin);
  body.position.y = 0.18;
  torso.add(shaded(body));
  const face = createFace(VISOR_SCALE.x / VISOR_SCALE.y, name ?? '', color);
  owned.textures.push(face.texture);
  const visor = new Mesh(visorGeometry(owned), own(owned, new MeshBasicMaterial({ map: face.texture, toneMapped: false })));
  visor.scale.set(VISOR_SCALE.x, VISOR_SCALE.y, VISOR_SCALE.z);
  visor.position.set(0, 0.42, -0.29);
  torso.add(visor);
  const arms: Group[] = [];
  for (const side of [-1, 1]) {
    const shoulder = new Group();
    shoulder.position.set(side * 0.43, 0.2, -0.02);
    const arm = new Mesh(ownGeometry(owned, new CapsuleGeometry(0.085, 0.2, 6, 12)), limbs);
    arm.position.y = -0.17;
    shoulder.add(shaded(arm));
    torso.add(shoulder);
    arms.push(shoulder);
  }
  const feet: Mesh[] = [];
  for (const side of [-1, 1]) {
    const foot = new Mesh(ownGeometry(owned, new CapsuleGeometry(0.1, 0.12, 6, 12)), limbs);
    foot.rotation.x = Math.PI / 2;
    foot.position.set(side * 0.17, -0.42, -0.05);
    root.add(shaded(foot));
    feet.push(foot);
  }
  const propeller = addHat(owned, torso, hashOf(id) % 6);
  const tag = name ? nameTag(owned, name, color) : null;
  if (tag) root.add(tag.sprite);
  return {
    root,
    torso,
    arms: [arms[0] ?? new Group(), arms[1] ?? new Group()],
    feet: [feet[0] ?? new Mesh(), feet[1] ?? new Mesh()],
    propeller,
    face,
    skin,
    limbs,
    tag,
    phase: 0,
    squash: 0,
    wasAirborne: false,
    time: 0,
  };
}

export function recolorBean(rig: BeanRig, color: string): void {
  rig.skin.color.set(color);
  rig.limbs.color.set(shade(color, 0.78));
  rig.tag?.paint(color);
  rig.face.color = color;
}

export function animateBean(rig: BeanRig, motion: BeanMotion): void {
  const { speed, airborne, diving, stunned, dt } = motion;
  rig.time += dt;
  const running = !airborne && speed > 0.8;
  if (running) rig.phase += dt * (4 + speed * 1.3);
  if (rig.wasAirborne && !airborne) rig.squash = 1;
  rig.wasAirborne = airborne;
  rig.squash = Math.max(0, rig.squash - dt * 5);

  const swing = running ? Math.sin(rig.phase) : 0;
  const [left, right] = rig.arms;
  const [footLeft, footRight] = rig.feet;
  if (diving) {
    left.rotation.set(-2.9, 0, 0.2);
    right.rotation.set(-2.9, 0, -0.2);
  } else if (airborne) {
    left.rotation.set(-0.4, 0, -1.9);
    right.rotation.set(-0.4, 0, 1.9);
  } else {
    const idle = Math.sin(rig.time * 2.2) * 0.08;
    left.rotation.set(swing * 0.9, 0, -0.25 - idle);
    right.rotation.set(-swing * 0.9, 0, 0.25 + idle);
  }
  footLeft.position.z = -0.05 + (airborne ? -0.08 : swing * 0.16);
  footRight.position.z = -0.05 + (airborne ? 0.06 : -swing * 0.16);
  footLeft.position.y = -0.42 + (running ? Math.max(0, swing) * 0.08 : 0);
  footRight.position.y = -0.42 + (running ? Math.max(0, -swing) * 0.08 : 0);

  const breathe = running || airborne ? 0 : Math.sin(rig.time * 2.4) * 0.02;
  const stretch = airborne && !diving ? 0.08 : 0;
  rig.torso.scale.set(
    1 + rig.squash * 0.18 - stretch * 0.5,
    1 - rig.squash * 0.24 + stretch + breathe,
    1 + rig.squash * 0.18 - stretch * 0.5,
  );
  rig.torso.position.y = running ? Math.abs(Math.sin(rig.phase)) * 0.06 : 0;
  rig.torso.rotation.x = diving ? 0 : -Math.min(0.28, speed * 0.035);
  rig.torso.rotation.z = stunned ? Math.sin(rig.time * 22) * 0.22 : running ? Math.sin(rig.phase) * 0.05 : 0;
  if (rig.propeller) rig.propeller.rotation.y += dt * (airborne ? 30 : 6);
}

export interface Environment {
  update: (dt: number, focus: Vector3) => void;
}

export function buildEnvironment(owned: Owned, scene: Scene, courseLength: number): Environment {
  scene.background = canvasTexture(owned, 4, 512, (context) => {
    const gradient = context.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, SKY_TOP);
    gradient.addColorStop(0.62, SKY_HORIZON);
    gradient.addColorStop(1, '#ffd2ec');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 4, 512);
  });

  const slimeTexture = canvasTexture(owned, 256, 256, (context) => {
    context.fillStyle = SLIME_COLORS[0];
    context.fillRect(0, 0, 256, 256);
    for (let blob = 0; blob < 26; blob++) {
      context.fillStyle = blob % 2 === 0 ? SLIME_COLORS[1] : '#e6d2ff';
      context.globalAlpha = 0.35;
      context.beginPath();
      context.ellipse((blob * 97) % 256, (blob * 61) % 256, 26, 14, blob, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  });
  slimeTexture.wrapS = RepeatWrapping;
  slimeTexture.wrapT = RepeatWrapping;
  slimeTexture.repeat.set(60, 60);
  const slime = new Mesh(
    ownGeometry(owned, new PlaneGeometry(1200, 1200)),
    own(owned, new MeshStandardMaterial({ map: slimeTexture, roughness: 0.25, metalness: 0.05 })),
  );
  slime.rotation.x = -Math.PI / 2;
  slime.position.set(0, -18, -courseLength / 2);
  scene.add(slime);

  const puffs = 260;
  const clouds = new InstancedMesh(
    ownGeometry(owned, new SphereGeometry(1, 16, 12)),
    own(owned, new MeshStandardMaterial({ color: '#ffffff', roughness: 1 })),
    puffs,
  );
  const matrix = new Matrix4();
  let placed = 0;
  let cluster = 0;
  while (placed < puffs) {
    const side = cluster % 2 === 0 ? -1 : 1;
    const center = new Vector3(
      side * (22 + ((cluster * 37) % 40)),
      -10 + ((cluster * 23) % 30),
      -((cluster * 53) % (courseLength + 120)) + 40,
    );
    const size = 2.2 + ((cluster * 13) % 5) * 0.5;
    for (let puff = 0; puff < 5 && placed < puffs; puff++) {
      const offset = new Vector3((puff - 2) * size * 0.75, Math.sin(puff * 1.7) * size * 0.3, Math.cos(puff * 2.3) * size * 0.4);
      const scale = size * (1 - Math.abs(puff - 2) * 0.18);
      matrix.compose(center.clone().add(offset), new Quaternion(), new Vector3(scale, scale * 0.8, scale));
      clouds.setMatrixAt(placed, matrix);
      placed += 1;
    }
    cluster += 1;
  }
  scene.add(clouds);

  const floaters: Mesh[] = [];
  for (let index = 0; index < 16; index++) {
    const color = CANDY[index % CANDY.length] ?? '#ff4f8b';
    const geometry =
      index % 3 === 0
        ? new TorusGeometry(2.4, 0.7, 16, 40)
        : index % 3 === 1
          ? new IcosahedronGeometry(2.2, 0)
          : new SphereGeometry(2, 24, 16);
    const mesh = new Mesh(ownGeometry(owned, geometry), glossy(owned, color));
    const side = index % 2 === 0 ? -1 : 1;
    mesh.position.set(side * (34 + ((index * 17) % 30)), 6 + ((index * 11) % 22), -((index * 41) % (courseLength + 60)));
    scene.add(mesh);
    floaters.push(mesh);
  }

  let time = 0;
  return {
    update: (dt, focus) => {
      time += dt;
      slimeTexture.offset.set(time * 0.01, time * 0.015);
      slime.position.x = focus.x;
      for (const [index, floater] of floaters.entries()) {
        floater.rotation.y += dt * (0.2 + (index % 3) * 0.1);
        floater.rotation.x += dt * 0.1;
        floater.position.y += Math.sin(time + index) * dt * 0.3;
      }
      clouds.position.x = Math.sin(time * 0.05) * 3;
    },
  };
}

export interface Confetti {
  burst: (at: Vector3, count: number) => void;
  update: (dt: number) => void;
}

export function buildConfetti(owned: Owned, scene: Scene): Confetti {
  const capacity = 500;
  const mesh = new InstancedMesh(
    ownGeometry(owned, new PlaneGeometry(0.14, 0.24)),
    own(owned, new MeshBasicMaterial({ side: DoubleSide })),
    capacity,
  );
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const pieces = Array.from({ length: capacity }, () => ({
    life: 0,
    position: new Vector3(),
    velocity: new Vector3(),
    spin: new Vector3(),
    rotation: new Quaternion(),
  }));
  const color = new Color();
  for (let index = 0; index < capacity; index++) {
    mesh.setMatrixAt(index, hidden);
    mesh.setColorAt(index, color.set(CANDY[index % CANDY.length] ?? '#ff4f8b'));
  }
  scene.add(mesh);
  let next = 0;
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const unit = new Vector3(1, 1, 1);
  return {
    burst: (at, count) => {
      for (let index = 0; index < count; index++) {
        const piece = pieces[next];
        next = (next + 1) % capacity;
        if (!piece) continue;
        piece.life = 2.6;
        piece.position.copy(at);
        piece.velocity.set((Math.random() - 0.5) * 10, 6 + Math.random() * 8, (Math.random() - 0.5) * 10);
        piece.spin.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
      }
    },
    update: (dt) => {
      let alive = false;
      for (const [index, piece] of pieces.entries()) {
        if (piece.life <= 0) continue;
        piece.life -= dt;
        piece.velocity.y -= 14 * dt;
        piece.velocity.multiplyScalar(1 - dt * 1.4);
        piece.position.addScaledVector(piece.velocity, dt);
        turn.setFromAxisAngle(piece.spin.clone().normalize(), piece.spin.length() * dt);
        piece.rotation.multiply(turn);
        matrix.compose(piece.position, piece.rotation, piece.life > 0 ? unit : new Vector3(0, 0, 0));
        mesh.setMatrixAt(index, matrix);
        alive = true;
      }
      if (alive) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

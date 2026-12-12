import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from 'three';
import type { Face } from '../../race/faces';
import type { Owned } from '../../race/visuals';
import { poseHeight } from '../sim/hitboxes';
import type { WeaponSlot } from '../sim/state';

export interface BodyPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  duck: number;
  speed: number;
  grounded: boolean;
  slot: WeaponSlot;
  alive: boolean;
  dt: number;
}

export interface Body {
  root: Group;
  muzzle: () => { x: number; y: number; z: number };
  pose: (pose: BodyPose) => void;
  setColor: (color: string) => void;
}

interface Shared {
  limb: BufferGeometry;
  torso: BufferGeometry;
  head: BufferGeometry;
  visor: BufferGeometry;
  rifle: BufferGeometry;
  pistol: BufferGeometry;
  pants: Material;
  dark: Material;
  skin: Material;
}

const shared = new WeakMap<Owned, Shared>();

function visorGeometry(): SphereGeometry {
  const geometry = new SphereGeometry(0.142, 24, 16, Math.PI * 0.5 - 0.95, 1.9, Math.PI * 0.5 - 0.88, 1.68);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let index = 0; index < position.count; index++) {
    uv.setXY(index, 0.5 + position.getX(index) / 0.26, 0.5 + position.getY(index) / 0.26);
  }
  uv.needsUpdate = true;
  geometry.rotateY(Math.PI);
  return geometry;
}

function sharedParts(owned: Owned): Shared {
  const known = shared.get(owned);
  if (known) return known;
  const parts: Shared = {
    limb: new CapsuleGeometry(0.075, 0.34, 4, 10),
    torso: new CapsuleGeometry(0.2, 0.42, 6, 14),
    head: new SphereGeometry(0.13, 20, 14),
    visor: visorGeometry(),
    rifle: new BoxGeometry(0.07, 0.11, 0.72),
    pistol: new BoxGeometry(0.05, 0.12, 0.24),
    pants: new MeshStandardMaterial({ color: '#3b4150', roughness: 0.85 }),
    dark: new MeshStandardMaterial({ color: '#23262d', roughness: 0.5, metalness: 0.4 }),
    skin: new MeshStandardMaterial({ color: '#c99d7f', roughness: 0.7 }),
  };
  owned.geometries.push(parts.limb, parts.torso, parts.head, parts.visor, parts.rifle, parts.pistol);
  owned.materials.push(parts.pants, parts.dark, parts.skin);
  shared.set(owned, parts);
  return parts;
}

function shade(color: string, amount: number): string {
  return `#${new Color(color).multiplyScalar(amount).getHexString()}`;
}

export function createBody(owned: Owned, color: string, face: Face): Body {
  const parts = sharedParts(owned);
  const shirt = new MeshStandardMaterial({ color, roughness: 0.75 });
  const sleeve = new MeshStandardMaterial({ color: shade(color, 0.8), roughness: 0.75 });
  const visorMaterial = new MeshBasicMaterial({ map: face.texture, toneMapped: false });
  owned.materials.push(shirt, sleeve, visorMaterial);
  const root = new Group();
  const upper = new Group();
  root.add(upper);
  const torso = new Mesh(parts.torso, shirt);
  torso.position.y = 1.22;
  const neck = new Group();
  neck.position.y = 1.5;
  const head = new Mesh(parts.head, parts.skin);
  head.position.y = 0.16;
  const visor = new Mesh(parts.visor, visorMaterial);
  visor.position.y = 0.16;
  neck.add(head, visor);
  const shoulders = new Group();
  shoulders.position.y = 1.4;
  const arms: Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new Group();
    arm.position.set(side * 0.24, 0, 0);
    const limb = new Mesh(parts.limb, sleeve);
    limb.position.y = -0.2;
    arm.add(limb);
    shoulders.add(arm);
    arms.push(arm);
  }
  const gun = new Group();
  gun.position.set(0.12, -0.05, -0.42);
  const rifle = new Mesh(parts.rifle, parts.dark);
  const pistol = new Mesh(parts.pistol, parts.dark);
  pistol.position.z = 0.16;
  gun.add(rifle, pistol);
  shoulders.add(gun);
  upper.add(torso, neck, shoulders);
  const legs: Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new Group();
    leg.position.set(side * 0.11, 0.9, 0);
    const limb = new Mesh(parts.limb, parts.pants);
    limb.scale.set(1.25, 1.75, 1.25);
    limb.position.y = -0.45;
    leg.add(limb);
    root.add(leg);
    legs.push(leg);
  }
  root.traverse((child) => {
    if (child instanceof Mesh) {
      child.castShadow = true;
      child.receiveShadow = false;
    }
  });
  visor.castShadow = false;
  let phase = 0;
  let fall = 0;
  const muzzlePoint = { x: 0, y: 0, z: 0 };

  return {
    root,
    muzzle: () => {
      gun.updateWorldMatrix(true, false);
      const reach = rifle.visible ? -0.38 : -0.32;
      const e = gun.matrixWorld.elements;
      muzzlePoint.x = (e[12] ?? 0) + (e[8] ?? 0) * reach;
      muzzlePoint.y = (e[13] ?? 0) + (e[9] ?? 0) * reach;
      muzzlePoint.z = (e[14] ?? 0) + (e[10] ?? 0) * reach;
      return muzzlePoint;
    },
    pose: (pose) => {
      const height = poseHeight(pose.duck);
      const drop = 1.8 - height;
      fall = pose.alive ? 0 : Math.min(1, fall + pose.dt * 3.2);
      root.position.set(pose.x, pose.y, pose.z);
      root.rotation.set(-fall * (Math.PI / 2) * 0.96, pose.yaw, 0, 'YXZ');
      upper.position.y = -drop;
      const legScale = (0.9 - drop * 0.9) / 0.9;
      const moving = pose.grounded && pose.speed > 0.4;
      if (moving) phase += pose.dt * (3.2 + pose.speed * 1.6);
      const swing = moving ? Math.sin(phase) * Math.min(1, pose.speed / 4.8) * 0.7 : 0;
      for (const [index, leg] of legs.entries()) {
        leg.position.y = 0.9 * legScale;
        leg.scale.y = legScale;
        leg.rotation.x = pose.grounded ? (index === 0 ? swing : -swing) : index === 0 ? 0.4 : -0.2;
      }
      const aim = pose.pitch;
      shoulders.rotation.x = aim * 0.9;
      neck.rotation.x = aim * 0.6;
      const [left, right] = arms;
      if (right) right.rotation.set(Math.PI / 2 - 0.12, 0, -0.18);
      if (left) left.rotation.set(Math.PI / 2 - 0.05, 0, pose.slot === 1 ? 0.62 : 0.42);
      rifle.visible = pose.slot === 1;
      pistol.visible = pose.slot === 2;
    },
    setColor: (next) => {
      shirt.color.set(next);
      sleeve.color.set(shade(next, 0.8));
    },
  };
}

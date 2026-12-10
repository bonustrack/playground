import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import { animateBean, makeBeanRig, type BeanRig, type Owned } from '../../race/visuals';
import type { Avatar, HoldPose } from '../core/types';

const FEET_TO_ROOT = 0.52;
const HAT_FROM = 4;

export interface AvatarParts {
  avatar: Avatar;
  stars: Group;
  barBack: Sprite;
  barFill: Sprite;
  barMaterial: SpriteMaterial;
}

let starMaterial: SpriteMaterial | null = null;

function star(owned: Owned): SpriteMaterial {
  if (starMaterial && owned.materials.includes(starMaterial)) return starMaterial;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    context.translate(32, 32);
    context.fillStyle = '#ffd23f';
    context.strokeStyle = '#ffffff';
    context.lineWidth = 4;
    context.beginPath();
    for (let point = 0; point < 10; point++) {
      const radius = point % 2 === 0 ? 28 : 12;
      const angle = (point / 10) * Math.PI * 2 - Math.PI / 2;
      context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    context.closePath();
    context.stroke();
    context.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  owned.textures.push(texture);
  starMaterial = new SpriteMaterial({ map: texture, depthWrite: false });
  owned.materials.push(starMaterial);
  return starMaterial;
}

export function createAvatar(owned: Owned, id: string, color: string, name: string | null, isMe: boolean): AvatarParts {
  const rig = makeBeanRig(owned, id, color, name);
  rig.root.traverse((child) => {
    child.castShadow = true;
  });
  if (rig.tag) {
    rig.tag.sprite.castShadow = false;
    rig.tag.sprite.renderOrder = 1;
  }
  const stars = new Group();
  for (let index = 0; index < 3; index++) {
    const sprite = new Sprite(star(owned));
    sprite.scale.setScalar(0.28);
    const angle = (index / 3) * Math.PI * 2;
    sprite.position.set(Math.cos(angle) * 0.45, 0, Math.sin(angle) * 0.45);
    stars.add(sprite);
  }
  stars.visible = false;
  const barMaterial = new SpriteMaterial({ color: '#34c759', depthWrite: false, toneMapped: false });
  const backMaterial = new SpriteMaterial({ color: '#2b2436', depthWrite: false, transparent: true, opacity: 0.7 });
  owned.materials.push(barMaterial, backMaterial);
  const barBack = new Sprite(backMaterial);
  const barFill = new Sprite(barMaterial);
  barBack.scale.set(1.1, 0.13, 1);
  barFill.scale.set(1.0, 0.07, 1);
  barBack.position.y = 2.12;
  barFill.position.y = 2.12;
  barBack.visible = false;
  barFill.visible = false;
  barBack.renderOrder = 1;
  barFill.renderOrder = 2;
  if (!isMe) rig.root.add(barBack, barFill);
  return {
    avatar: { id, isMe, rig, weapon: 'pistol', mode: 'aim', aiming: false, pitch: 0, visible: true },
    stars,
    barBack,
    barFill,
    barMaterial,
  };
}

export function poseArms(rig: BeanRig, hold: HoldPose, pitch: number, mode: Avatar['mode'], aiming: boolean): void {
  const [left, right] = rig.arms;
  if (mode === 'drive') {
    left.rotation.set(Math.PI / 2 - 0.35, 0, 0.35);
    right.rotation.set(Math.PI / 2 - 0.35, 0, -0.35);
    return;
  }
  if (mode === 'none' || hold === 'none') return;
  if (hold === 'throw') {
    right.rotation.set(Math.PI / 2 + pitch + 0.9, 0, 0.1);
    return;
  }
  if (hold === 'melee') {
    right.rotation.set(Math.PI / 2 + pitch * 0.5 - 0.3, 0, 0.2);
    return;
  }
  right.rotation.set(Math.PI / 2 + pitch, 0, 0.1);
  if (hold === 'rifle' || hold === 'heavy' || aiming) left.rotation.set(Math.PI / 2 + pitch - 0.08, 0, hold === 'pistol' ? 0.45 : 0.62);
}

export function placeAvatar(
  parts: AvatarParts,
  hold: HoldPose,
  pose: { x: number; y: number; z: number; yaw: number; fall: number; speed: number; airborne: boolean; dt: number },
): void {
  const { avatar, stars } = parts;
  const { rig } = avatar;
  rig.root.visible = avatar.visible;
  const driving = avatar.mode === 'drive';
  const scale = driving ? 0.78 : 1;
  rig.root.scale.setScalar(scale);
  for (const [index, child] of rig.torso.children.entries()) if (index >= HAT_FROM) child.visible = !driving;
  rig.root.position.set(pose.x, pose.y + FEET_TO_ROOT * scale - pose.fall * 0.08, pose.z);
  rig.root.rotation.set(pose.fall * (Math.PI / 2), pose.yaw, 0, 'YXZ');
  animateBean(rig, { speed: pose.speed, airborne: pose.airborne, diving: false, stunned: false, dt: pose.dt });
  poseArms(rig, hold, avatar.pitch, avatar.mode, avatar.aiming);
  if (rig.tag) rig.tag.sprite.visible = pose.fall < 0.5;
  stars.visible = pose.fall > 0.9 && avatar.visible;
  if (stars.visible) {
    stars.position.set(pose.x + Math.sin(pose.yaw) * 0.75, pose.y + 0.7, pose.z + Math.cos(pose.yaw) * 0.75);
    stars.rotation.y += pose.dt * 4;
  }
}

export function showHealth(parts: AvatarParts, hp: number): void {
  const visible = hp > 0 && hp < 100;
  parts.barBack.visible = visible;
  parts.barFill.visible = visible;
  if (!visible) return;
  const part = Math.max(0.02, hp / 100);
  parts.barFill.scale.x = part;
  parts.barFill.center.x = 0.5 / part;
  parts.barMaterial.color.set(hp > 60 ? '#34c759' : hp > 30 ? '#ffb000' : '#e5484d');
}

export function hitSpheres(
  x: number,
  y: number,
  z: number,
  fall: number,
): { x: number; y: number; z: number; r: number; part: 'head' | 'body' | 'legs' }[] {
  const root = y + FEET_TO_ROOT - fall * 0.08;
  return [
    { x, y: root - 0.25, z, r: 0.5, part: 'legs' },
    { x, y: root + 0.15, z, r: 0.5, part: 'body' },
    { x, y: root + 0.55, z, r: 0.45, part: 'head' },
  ];
}

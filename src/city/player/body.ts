import { Color, Vector3, type Group } from 'three';
import { SKIN_MEAN } from '../render/faceMaterial';
import { DUCK_TICKS } from '../sim/movement';
import type { WeaponSlot } from '../sim/state';
import { weaponIn } from '../weapons/specs';
import { createAnimator, type AnimatorState, type Motion } from './animator';
import type { CharacterAssets, Team } from './characters';
import type { FaceFeed } from './faces';

export interface BodyPose {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  duck: number;
  grounded: boolean;
  sprinting?: boolean;
  freeLook?: boolean;
  slot: WeaponSlot;
  reloading: boolean;
  reload?: number | undefined;
  empty?: boolean;
  alive: boolean;
}

export interface BodyView {
  lod: number;
  animate: boolean;
  seen: boolean;
  focus: Vector3 | null;
}

export interface BodyState extends AnimatorState {
  team: Team;
  lod: number;
  face: number;
}

export interface Body {
  root: Group;
  team: Team;
  muzzle: () => { x: number; y: number; z: number };
  pose: (pose: BodyPose, view: BodyView, dt: number) => void;
  fire: () => void;
  hit: (part: 'head' | 'body' | 'legs') => void;
  state: () => BodyState;
  dispose: () => void;
}

const LOD_DISTANCE = [6, 16, 32];

export function lodForDistance(distance: number, previous: number): number {
  let level = 0;
  while (level < LOD_DISTANCE.length && distance > (LOD_DISTANCE[level] ?? Infinity)) level += 1;
  if (previous < 0 || Math.abs(level - previous) !== 1) return level;
  const edge = LOD_DISTANCE[Math.min(level, previous)] ?? 0;
  return Math.abs(distance - edge) < 1 ? previous : level;
}

export function createBody(assets: CharacterAssets, team: Team, feed: FaceFeed): Body {
  const template = assets.template(team);
  const instance = assets.create(team, feed.texture);
  const animator = createAnimator(instance, template);
  const tint = new Color();
  const point = new Vector3();
  const out = { x: 0, y: 0, z: 0 };
  let facing: number | null = null;
  let slot: WeaponSlot = 1;
  let fired = false;
  const motion: Motion = { vx: 0, vz: 0, yaw: 0, pitch: 0, duck: 0, grounded: true, sprinting: false, slot: 1, reloading: false, reload: undefined, empty: false, reloadSeconds: 1, alive: true, focus: null };

  return {
    root: instance.root,
    team,
    muzzle: () => {
      const gun = instance.guns[slot];
      gun.updateWorldMatrix(true, false, true);
      point.copy(instance.muzzles[slot]).applyMatrix4(gun.matrixWorld);
      out.x = point.x;
      out.y = point.y;
      out.z = point.z;
      return out;
    },
    pose: (pose, view, dt) => {
      slot = pose.slot;
      instance.root.position.set(pose.x, pose.y, pose.z);
      if (pose.freeLook && pose.alive) {
        facing ??= pose.yaw;
        if (pose.vx * pose.vx + pose.vz * pose.vz > 0.09) {
          const delta = Math.atan2(-pose.vx, -pose.vz) - facing;
          facing += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 14));
        }
      } else if (pose.alive || facing === null) facing = pose.yaw;
      instance.root.rotation.set(0, facing, 0);
      instance.setLod(view.lod);
      instance.model.visible = view.seen;
      const uniforms = instance.face.uniforms;
      uniforms.uVideoWeight.value = feed.weight;
      uniforms.uExposure.value = feed.exposure;
      tint.copy(template.fallbackTint).lerp(feed.tint, feed.weight);
      instance.skin.color.setRGB(tint.r / SKIN_MEAN.r, tint.g / SKIN_MEAN.g, tint.b / SKIN_MEAN.b);
      instance.face.material.color.copy(instance.skin.color);
      motion.vx = pose.vx;
      motion.vz = pose.vz;
      motion.yaw = facing;
      motion.pitch = pose.freeLook ? -0.1 : pose.pitch;
      motion.duck = Math.min(1, pose.duck / DUCK_TICKS);
      motion.grounded = pose.grounded;
      motion.sprinting = pose.sprinting === true;
      motion.slot = pose.slot;
      motion.reloading = pose.reloading;
      motion.reload = pose.reload;
      motion.empty = !!pose.empty;
      motion.reloadSeconds = weaponIn(pose.slot).reloadTicks / 60;
      motion.alive = pose.alive;
      motion.focus = view.focus;
      animator.update(motion, dt, view.animate || fired);
      fired = false;
    },
    fire: () => {
      fired = true;
      animator.fire();
    },
    hit: animator.hit,
    state: () => ({ ...animator.state(), team, lod: instance.lod, face: feed.weight }),
    dispose: () => {
      instance.root.removeFromParent();
      instance.dispose();
    },
  };
}

import { DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, type Sprite, Vector3 } from 'three';
import type { Owned } from '../../race/visuals';
import { flashFrame, flashSprite } from '../render/burst';
import type { WeaponSlot } from '../sim/state';
import { curve, mechanism, muzzleTip, type Gear } from './gear';
import { optic } from './optic';

export interface ViewState {
  slot: WeaponSlot;
  dt: number;
  speed: number;
  grounded: boolean;
  sprinting: boolean;
  turnX: number;
  turnY: number;
  aiming: number;
  reload: number;
  empty: boolean;
  equip: number;
  alive: boolean;
}

export interface Viewmodel {
  scene: Scene;
  camera: PerspectiveCamera;
  attach: (gear: Gear) => void;
  update: (state: ViewState) => void;
  fire: (pitch: number, yaw: number) => void;
  muzzle: (target: Vector3) => Vector3;
  resize: (aspect: number) => void;
}

function mount(gear: Gear, slot: WeaponSlot, rig: Group) {
  const model = gear.view[slot];
  const left = new Group();
  const right = new Group();
  for (const mesh of gear.arms.children) {
    if (mesh.name.endsWith('r1')) right.add(mesh.clone());
    if (mesh.name.endsWith(`l${slot}`)) left.add(mesh.clone());
  }
  model.add(left, right);
  rig.add(model);
  return { model, left, parts: mechanism(model), tip: muzzleTip(model) };
}

export function createViewmodel(owned: Owned, aspect: number): Viewmodel {
  const scene = new Scene();
  const camera = new PerspectiveCamera(52, aspect, 0.01, 10);
  const rig = new Group();
  const tip = new Vector3();
  camera.add(rig);
  const key = new DirectionalLight('#fff2de', 2.25);
  key.position.set(-0.6, 1, 0.4);
  const rim = new DirectionalLight('#cbe9ff', 1.35);
  rim.position.set(0.4, 0.4, -0.8);
  scene.add(camera, key, rim, new HemisphereLight('#e6eef6', '#8a7660', 2.7));
  let slots: Record<WeaponSlot, ReturnType<typeof mount>> | null = null;
  let flash: Sprite | null = null;
  let phase = 0;
  let breath = 0;
  let sprint = 0;
  let air = 0;
  let land = 1;
  let fired = 1;
  let size = 1;
  let kickPitch = 0;
  let kickYaw = 0;
  let swayX = 0;
  let swayY = 0;
  let shown: WeaponSlot = 1;

  return {
    scene,
    camera,
    muzzle: (target) => rig.localToWorld(target.copy(tip)),
    attach: (gear) => {
      slots = { 1: mount(gear, 1, rig), 2: mount(gear, 2, rig) };
      gear.view[1].add(optic(owned));
      flash = flashSprite(owned, gear.burst);
      flash.material.depthTest = false;
      flash.renderOrder = 3;
      rig.add(flash);
    },
    resize: (next) => {
      camera.aspect = next;
      camera.updateProjectionMatrix();
    },
    fire: (pitch, yaw) => {
      fired = 0;
      size = 0.86 + Math.random() * 0.28;
      kickPitch = pitch;
      kickYaw = yaw;
      if (flash) flash.material.rotation = Math.random() * Math.PI * 2;
    },
    update: (state) => {
      if (!slots || !flash) return;
      const { dt, equip } = state;
      const holster = shown !== state.slot && equip >= 0 && equip < 0.22;
      if (!holster) shown = state.slot;
      const { model, left, parts } = slots[shown];
      const rifle = shown === 1;
      slots[1].model.visible = rifle;
      slots[2].model.visible = !rifle;
      rig.visible = state.alive;
      const sample = (name: string, t: number): number => curve(parts.shell, name, t);
      const moving = state.grounded ? Math.min(1, state.speed / 4.8) : 0;
      phase = (phase + dt * state.speed / 2.65) % 1;
      breath = (breath + dt * 0.24) % 1;
      sprint = Math.min(1, Math.max(0, sprint + (state.sprinting ? 1 : -1) * dt * 7));
      if (state.grounded && air > 0) land = 0;
      air = state.grounded ? 0 : Math.min(1, air + dt * 2);
      land = Math.min(1, land + dt * 4);
      const jump = sample('jump', air) - sample('land', land);
      const stride = sample('stride', phase) * moving;
      const run = sample('sprint', sprint);
      const tilt = sample('tilt', state.reload);
      const a = sample('aim', state.aiming) * (1 - tilt);
      const bob = 1 - a;
      const raise = equip < 0 ? 0 : holster ? sample('holster', equip / 0.22) : 1 - sample('draw', (equip - 0.22) / 0.78);
      const kick = sample('kick', fired / (rifle ? 0.16 : 0.22));
      const { drop, release, travel } = parts.update(shown, fired / 0.1, state.reload, state.empty);
      const grab = sample('grab', state.reload);
      const reach = grab * (1 - release);
      const arc = reach * (1 - reach);
      left.rotation.z = -0.24 * drop - arc * 0.4;
      left.rotation.x = (rifle ? -0.18 : 0.47) * release;
      left.position.set(
        -(rifle ? 0.045 : 0.031) * drop - release * 0.032 - arc * 0.11,
        -travel - (rifle ? 0.087 : 0.014) * reach + 0.05 * release,
        (rifle ? 0.135 : 0.022) * reach + (rifle ? -0.055 : 0.045) * drop + release * (rifle ? 0.22 : -0.022),
      );
      swayX += (Math.max(-0.034, Math.min(0.034, state.turnX * 0.012)) - swayX) * Math.min(1, dt * 12);
      swayY += (Math.max(-0.032, Math.min(0.032, state.turnY * 0.012)) - swayY) * Math.min(1, dt * 12);
      rig.position.set(
        ((rifle ? 0.14 : 0.103) + stride * 0.007 + swayX) * bob - 0.035 * tilt,
        -(rifle ? 0.137 : 0.071) - (rifle ? 0.088 : 0.06) * bob +
          (sample('lift', phase) * moving * 0.006 + sample('breath', breath) * 0.0015 + swayY + jump * 0.026) * bob -
          run * 0.062 - raise * 0.32 + tilt * 0.116,
        -(rifle ? 0.42 : 0.373) + a * (rifle ? 0.179 : -0.037) + kick * 0.035 - tilt * 0.015,
      );
      rig.rotation.set(
        (0.055 - run * 0.25 - jump * 0.085) * bob + (0.063 + kickPitch) * kick + 0.17 * tilt - raise * 0.65,
        ((rifle ? 0.155 : 0.18) + run * 0.52 - swayX * 1.5) * bob + kickYaw * kick + tilt * 0.19,
        (stride * 0.016 - run * 0.32) * bob - tilt * 0.73 - raise * 0.22,
        'YXZ',
      );
      tip.copy(slots[shown].tip);
      flash.visible = fired < 0.08 && model.visible;
      if (flash.visible) {
        flashFrame(flash, fired / 0.08);
        flash.position.copy(tip);
        flash.scale.setScalar((rifle ? 0.38 : 0.21) * size);
      }
      fired += dt;
    },
  };
}

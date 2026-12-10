import { Vector3 } from 'three';
import { disposeFace, refreshFace, setFaceSource } from '../../race/faces';
import { animateBean, makeBeanRig, type BeanRig, type Owned } from '../../race/visuals';
import type { InteriorKind } from './catalog';

const FEET_TO_ROOT = 0.52;
const LOOK_RANGE = 6;
const PLATFORM = 0.42;
const HAT_FROM = 4;

const LOOKS: Partial<Record<InteriorKind, { color: string; face: string }>> = {
  guns: { color: '#5b6b3a', face: 'guns' },
  market: { color: '#1f8a4c', face: 'market' },
  club: { color: '#2b2b2f', face: 'bar' },
  bank: { color: '#1d3557', face: 'bank' },
  lobby: { color: '#7a5c3c', face: 'lobby' },
  barber: { color: '#f4f1ea', face: 'bar' },
};

export interface Clerk {
  rig: BeanRig;
  update: (dt: number, nearest: Vector3 | null, local: (point: Vector3) => Vector3) => void;
  greet: () => void;
  dispose: () => void;
}

export function createClerk(
  owned: Owned,
  kind: InteriorKind,
  at: { x: number; z: number },
  facing: { x: number; z: number },
  id: string,
): Clerk | null {
  const look = LOOKS[kind];
  if (!look) return null;
  const rig = makeBeanRig(owned, `clerk-${id}`, look.color, null);
  rig.root.position.set(at.x, FEET_TO_ROOT + PLATFORM, at.z);
  const rest = Math.atan2(-(facing.x - at.x), -(facing.z - at.z));
  rig.root.rotation.y = rest;
  for (const [index, child] of rig.torso.children.entries()) if (index >= HAT_FROM) child.visible = false;
  setFaceSource(rig.face, { stream: null, image: `./city/interiors/faces/${look.face}.webp` }, '', look.color);
  let yaw = rest;
  let wave = 0;
  const target = new Vector3();
  return {
    rig,
    update: (dt, nearest, local) => {
      if (rig.face.shown === '' || rig.face.shown === 'loading') refreshFace(rig.face);
      let goal = rest;
      if (nearest) {
        target.copy(local(nearest));
        const dx = target.x - at.x;
        const dz = target.z - at.z;
        if (Math.hypot(dx, dz) < LOOK_RANGE) {
          const toward = Math.atan2(-dx, -dz);
          const offset = Math.atan2(Math.sin(toward - rest), Math.cos(toward - rest));
          goal = rest + Math.max(-1.1, Math.min(1.1, offset));
        }
      }
      yaw += Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw)) * Math.min(1, dt * 3);
      rig.root.rotation.y = yaw;
      animateBean(rig, { speed: 0, airborne: false, diving: false, stunned: false, dt });
      wave = Math.max(0, wave - dt);
      const [, right] = rig.arms;
      if (wave > 0) right.rotation.set(0, 0, 2.5 + Math.sin(wave * 14) * 0.3);
    },
    greet: () => {
      wave = 1.2;
    },
    dispose: () => {
      disposeFace(rig.face);
    },
  };
}

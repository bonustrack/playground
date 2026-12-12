import { Euler, Matrix4, Quaternion, Vector3, type PerspectiveCamera } from 'three';

import type { CollisionWorld } from '../sim/collision';
import { shoulder } from '../sim/shoulder';
import { fromRadians } from '../sim/trig';

export type ViewMode = 'first' | 'third';

export interface ViewInfo {
  x: number;
  y: number;
  z: number;
  feetY: number;
  world: CollisionWorld;
  reach: number;
  zoom: number;
  yaw: number;
  pitch: number;
  punchPitch: number;
  punchYaw: number;
  fov: number;
  alive: boolean;
  dt: number;
  clip: (x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number) => number;
}

export interface CameraRig {
  place: (camera: PerspectiveCamera, view: ViewInfo) => void;
}

const ORBIT_DISTANCE = 2.7;
const ORBIT_HEIGHT = 1.35;

function firstPerson(): CameraRig {
  let dead = 0;
  let orbit = 0;
  let deathYaw = 0;
  const eye = new Vector3();
  const focus = new Vector3();
  const spot = new Vector3();
  const look = new Matrix4();
  const up = new Vector3(0, 1, 0);
  const firstRotation = new Quaternion();
  const orbitRotation = new Quaternion();
  const euler = new Euler(0, 0, 0, 'YXZ');
  return {
    place: (camera, view) => {
      if (view.alive) {
        dead = 0;
        camera.position.set(view.x, view.y, view.z);
        camera.rotation.set(view.pitch + view.punchPitch, view.yaw + view.punchYaw, 0, 'YXZ');
      } else {
        if (dead === 0) {
          deathYaw = view.yaw;
          orbit = 0.45;
        }
        dead = Math.min(1.5, dead + view.dt);
        orbit += view.dt * 0.18;
        const ease = Math.min(1, dead / 1.1);
        const blend = ease * ease * (3 - 2 * ease);
        focus.set(view.x, view.feetY + 0.55, view.z);
        const angle = deathYaw + orbit;
        const length = Math.hypot(1, ORBIT_HEIGHT / ORBIT_DISTANCE);
        const dx = -Math.sin(angle) / length;
        const dy = ORBIT_HEIGHT / ORBIT_DISTANCE / length;
        const dz = -Math.cos(angle) / length;
        const reach = Math.max(
          0.2,
          Math.min(ORBIT_DISTANCE * length, view.clip(focus.x, focus.y, focus.z, dx, dy, dz, ORBIT_DISTANCE * length) - 0.25),
        );
        spot.set(focus.x + dx * reach, focus.y + dy * reach, focus.z + dz * reach);
        eye.set(view.x, view.y, view.z);
        camera.position.lerpVectors(eye, spot, blend);
        firstRotation.setFromEuler(euler.set(view.pitch, view.yaw, 0, 'YXZ'));
        orbitRotation.setFromRotationMatrix(look.lookAt(spot, focus, up));
        camera.quaternion.slerpQuaternions(firstRotation, orbitRotation, blend);
      }
      if (Math.abs(camera.fov - view.fov) > 0.01) {
        camera.fov = view.fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}

export function createCameraRigs(): Record<ViewMode, CameraRig> {
  const first = firstPerson();
  const third: CameraRig = {
    place: (camera, view) => {
      first.place(camera, view);
      if (!view.alive) return;
      const { position } = shoulder(view.world, view, fromRadians(view.yaw), fromRadians(view.pitch), view.zoom, view.reach);
      camera.position.copy(position);
    },
  };
  return { first, third };
}

import type { PerspectiveCamera } from 'three';

export type ViewMode = 'first';

export interface ViewInfo {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  punchPitch: number;
  punchYaw: number;
  fov: number;
  alive: boolean;
  dt: number;
}

export interface CameraRig {
  place: (camera: PerspectiveCamera, view: ViewInfo) => void;
}

function firstPerson(): CameraRig {
  let fall = 0;
  return {
    place: (camera, view) => {
      fall = view.alive ? 0 : Math.min(1, fall + view.dt * 2.5);
      const ease = fall * fall * (3 - 2 * fall);
      camera.position.set(view.x, view.y - ease * 1.15, view.z);
      camera.rotation.set(view.pitch + view.punchPitch - ease * 0.35, view.yaw + view.punchYaw, ease * 0.5, 'YXZ');
      if (Math.abs(camera.fov - view.fov) > 0.01) {
        camera.fov = view.fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}

export function createCameraRigs(): Record<ViewMode, CameraRig> {
  return { first: firstPerson() };
}

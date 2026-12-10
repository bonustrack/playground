import { Vector3 } from 'three';
import { SEA_FROM } from '../world/layout';
import { clamp } from './math';
import type { CameraRig, CameraService, GameContext, System } from './types';

const PITCH_LIMITS = { min: -0.85, max: 0.75 };
const CLOSE_UP = 0.95;
const VIEW_DISTANCES = [1, 0.72, 1.4] as const;

export function createCameraSystem(): System {
  let ctx: GameContext;
  const rigs = new Map<string, CameraRig>();
  const look = new Vector3(0, 0, -1);
  const pivot = new Vector3();
  const desired = new Vector3();
  const direction = new Vector3();
  const target = new Vector3();
  const current = { distance: 4.4, shoulder: 1.05, height: 0, fov: 68 };
  let shakeAmount = 0;
  let shakeTime = 0;
  let recoilPitch = 0;
  let recoilYaw = 0;
  let lastAt = 0;
  let closeUp = false;
  let view = 0;
  let pinned: { from: Vector3; to: Vector3 } | null = null;

  const activeRig = (): CameraRig | null => {
    let best: CameraRig | null = null;
    for (const rig of rigs.values()) if (!best || (rig.priority ?? 0) >= (best.priority ?? 0)) best = rig;
    return best;
  };

  const place = (dt = 1): void => {
    const camera = ctx.three.camera;
    const state = ctx.player.state;
    const car = ctx.vehicles.mine();
    const settings = ctx.settings.get();
    const rig = activeRig();
    const portrait = clamp((1 - camera.aspect) / 0.5, 0, 1);
    let distance = 4.4 * (1 + portrait * 0.27);
    let shoulder = 1.05 * (1 - portrait * 0.29);
    let height = 1.85 - portrait * 0.5;
    let fov = settings.fov;
    if (car) {
      pivot.set(car.x, car.y + 2.3, car.z);
      distance = 8.2;
      shoulder = 0;
      height = 0;
      fov = settings.fov + Math.min(10, Math.abs(car.speed) * 0.35);
    } else if (state.downAt) {
      pivot.set(state.x, state.y + 2.4, state.z);
      distance = 6.5;
      shoulder = 0;
      height = 0;
    } else pivot.set(state.x, state.y + height, state.z);
    if (!state.downAt) distance *= VIEW_DISTANCES[view] ?? 1;
    if (rig && !car && !state.downAt) {
      distance = rig.distance ?? distance;
      shoulder = rig.shoulder === undefined ? shoulder : rig.shoulder * (1 - portrait * 0.5);
      fov = rig.fov ?? fov;
      pivot.y += rig.height ?? 0;
    }
    const blend = Math.min(1, dt * 14);
    current.distance += (distance - current.distance) * blend;
    current.shoulder += (shoulder - current.shoulder) * blend;
    current.fov += (fov - current.fov) * Math.min(1, dt * 10);
    const pitch = clamp(state.pitch + recoilPitch, PITCH_LIMITS.min, PITCH_LIMITS.max);
    const yaw = state.yaw + recoilYaw;
    const cosPitch = Math.cos(pitch);
    look.set(-Math.sin(yaw) * cosPitch, Math.sin(pitch), -Math.cos(yaw) * cosPitch);
    desired.copy(pivot).addScaledVector(look, -current.distance);
    desired.x += Math.cos(yaw) * current.shoulder;
    desired.z -= Math.sin(yaw) * current.shoulder;
    direction.subVectors(desired, pivot);
    const length = Math.max(1e-4, direction.length());
    direction.divideScalar(length);
    const hit = ctx.world.raycast(pivot, direction, length, { vehicles: false });
    const reach = hit ? hit.distance : length;
    const away = Math.max(0.25, reach - 0.3);
    closeUp = !car && !state.downAt && away < CLOSE_UP && current.distance > CLOSE_UP;
    camera.position.copy(pivot).addScaledVector(direction, away);
    camera.position.y = Math.max(ctx.world.floorAt(camera.position.x, camera.position.z, camera.position.y) + 0.3, camera.position.y);
    if (camera.position.x > SEA_FROM - 1 && camera.position.y > -5) camera.position.y = Math.max(0.25, camera.position.y);
    if (shakeAmount > 0.001) {
      const t = shakeTime * 40;
      camera.position.x += Math.sin(t * 1.1) * shakeAmount * 0.12;
      camera.position.y += Math.sin(t * 1.7 + 1.3) * shakeAmount * 0.1;
      camera.position.z += Math.sin(t * 1.3 + 2.1) * shakeAmount * 0.12;
    }
    camera.lookAt(target.copy(camera.position).add(look));
    if (Math.abs(camera.fov - current.fov) > 0.01) {
      camera.fov = current.fov;
      camera.updateProjectionMatrix();
    }
  };

  const service: CameraService = {
    get camera() {
      return ctx.three.camera;
    },
    look,
    pivot,
    get closeUp() {
      return closeUp;
    },
    aimRay: (origin, out) => {
      origin.copy(ctx.three.camera.position);
      out.copy(look);
    },
    setRig: (owner, rig) => {
      if (rig) rigs.set(owner, rig);
      else rigs.delete(owner);
    },
    shake: (amount, seconds = 0.4) => {
      shakeAmount = Math.max(shakeAmount, amount);
      shakeTime = Math.max(shakeTime, 0);
      lastAt = performance.now() + seconds * 1000;
    },
    kick: (pitch, yaw = 0) => {
      recoilPitch = clamp(recoilPitch + pitch, -0.3, 0.3);
      recoilYaw = clamp(recoilYaw + yaw, -0.2, 0.2);
    },
    place: () => {
      place(1);
    },
  };

  return {
    name: 'camera',
    init: (context) => {
      ctx = context;
      ctx.provide('camera', service);
      current.fov = ctx.settings.get().fov;
      ctx.onDispose(
        ctx.input.on('camera', () => {
          view = (view + 1) % VIEW_DISTANCES.length;
        }),
      );
      ctx.expose('pinCamera', (from: number[] | null, to?: number[]) => {
        pinned = from && to ? { from: new Vector3(from[0], from[1], from[2]), to: new Vector3(to[0], to[1], to[2]) } : null;
      });
      ctx.expose('aimAt', (x: number, y: number, z: number) => {
        recoilPitch = 0;
        recoilYaw = 0;
        for (let pass = 0; pass < 6; pass++) {
          place(1);
          const camera = ctx.three.camera;
          const dx = x - camera.position.x;
          const dy = y - camera.position.y;
          const dz = z - camera.position.z;
          ctx.player.state.yaw = Math.atan2(-dx, -dz);
          ctx.player.state.pitch = Math.atan2(dy, Math.hypot(dx, dz));
        }
        place(1);
      });
    },
    update: (dt) => {
      shakeTime += dt;
      if (performance.now() > lastAt) shakeAmount *= Math.exp(-dt * 6);
      recoilPitch *= Math.exp(-dt * 9);
      recoilYaw *= Math.exp(-dt * 9);
      place(dt);
      if (pinned) {
        ctx.three.camera.position.copy(pinned.from);
        ctx.three.camera.lookAt(pinned.to);
        closeUp = false;
      }
    },
  };
}

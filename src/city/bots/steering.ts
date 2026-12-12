import { BUTTON, MOVE_MAX, type InputFrame } from '../sim/input';
import type { PlayerSim } from '../sim/state';
import { cosTurn, sinTurn } from '../sim/trig';
import type { Point, Waypoint } from './navigation';

const SPRINT = (BUTTON as Record<string, number>).sprint ?? 0;

export interface Controls {
  forward: number;
  right: number;
  jump: boolean;
  crouch: boolean;
  walk: boolean;
  sprint: boolean;
  fire: boolean;
  aim: boolean;
  reload: boolean;
}

export function inputFrame(tick: number, slot: number, yaw: number, pitch: number, keys: Controls): InputFrame {
  const held =
    (keys.fire ? BUTTON.fire : 0) |
    (keys.aim ? BUTTON.alt : 0) |
    (keys.crouch ? BUTTON.crouch : 0) |
    (keys.walk ? BUTTON.walk : 0) |
    (keys.sprint ? SPRINT : 0);
  const pressed = (keys.jump ? BUTTON.jump : 0) | (keys.reload ? BUTTON.reload : 0) | (keys.fire && slot === 2 ? BUTTON.fire : 0);
  return { tick, moveX: Math.round(MOVE_MAX * keys.right), moveY: Math.round(MOVE_MAX * keys.forward), yaw, pitch, held, pressed, slot, view: 0 };
}

export function relative(dx: number, dz: number, yaw: number) {
  const sin = sinTurn(yaw);
  const cos = cosTurn(yaw);
  const length = Math.hypot(dx, dz) || 1;
  return { forward: (-sin * dx - cos * dz) / length, right: (cos * dx - sin * dz) / length };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function steering() {
  let path: Waypoint[] = [];
  let index = 0;
  let duckJump = false;

  function follow(sim: PlayerSim) {
    if (sim.grounded) duckJump = false;
    let jump = false;
    let crouch = duckJump;
    for (let i = index + 2; i >= index; i--) {
      const point = path[i];
      if (point && distance(sim, point) < 0.43 && Math.abs(point.y - sim.y) < 0.48) {
        index = i + 1;
        break;
      }
    }
    let target = path[index];
    if (!target) return { dx: 0, dz: 0, jump, crouch };
    for (let i = index; i < index + 4; i++) {
      const point = path[i];
      if (!point || distance(sim, point) > 1.45) break;
      if (point.crouch) crouch = true;
      if (sim.grounded && point.y - sim.y > 0.33 && point.y - (path[i - 1]?.y ?? sim.y) > 0.33) {
        if (distance(sim, point) > 0.52 && Math.hypot(sim.vx, sim.vz) < 3.5) break;
        jump = true;
        duckJump = point.y - sim.y > 0.78;
        crouch = false;
        break;
      }
      if (sim.y - point.y > 0.48) break;
      if (distance(sim, point) <= 0.96) target = point;
    }
    return { dx: target.x - sim.x, dz: target.z - sim.z, jump, crouch };
  }

  return {
    follow,
    done: () => index >= path.length,
    set: (route: Waypoint[]) => {
      path = route;
      index = 0;
    },
  };
}

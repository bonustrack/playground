import { angleDelta, round } from '../core/math';
import type { GameContext, Vehicle, VehicleModel } from '../core/types';
import { GARAGE_CARS, type CarDeal } from './catalog';
import { FLOOR_Y, type Place } from './placement';

const CHANNEL = 'interiors.car';
const SEND_MS = 110;
const IDLE_SEND_MS = 2000;
const STALE_MS = 9000;
const MODELS: readonly string[] = ['sedan', 'coupe', 'suv', 'taxi', 'police', 'van'];
const HEX = /^#[0-9a-f]{6}$/i;

interface CarSync {
  m: string;
  c: string;
  x: number;
  z: number;
  r: number;
  s: number;
}

type CarMessage = CarSync | { gone: 1 };

function finite(value: unknown, limit = 10000): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

function isCarMessage(value: unknown): value is CarMessage {
  if (typeof value !== 'object' || value === null) return false;
  const data = value as Record<string, unknown>;
  if (data.gone === 1) return true;
  return (
    typeof data.m === 'string' &&
    MODELS.includes(data.m) &&
    typeof data.c === 'string' &&
    HEX.test(data.c) &&
    finite(data.x) &&
    finite(data.z) &&
    finite(data.r, 100) &&
    finite(data.s, 200)
  );
}

interface Proxy {
  vehicle: Vehicle;
  goal: CarSync;
  heardAt: number;
}

export interface Garage {
  open: (place: Place, bays: readonly { x: number; z: number }[]) => void;
  clear: () => void;
  deal: (index: number) => CarDeal | null;
  indexOf: (id: string) => number;
  nearest: (x: number, z: number, reach: number) => { index: number; distance: number } | null;
  take: (index: number) => Vehicle | null;
  personal: () => Vehicle | null;
  update: (dt: number) => void;
  dispose: () => void;
}

export function createGarage(ctx: GameContext): Garage {
  const shown: (Vehicle | null)[] = [];
  let showroom: Place | null = null;
  let personal: Vehicle | null = null;
  let sentAt = 0;
  let lastSent = '';
  const proxies = new Map<string, Proxy>();
  const unsubscribes: (() => void)[] = [];

  const drop = (id: string): void => {
    const proxy = proxies.get(id);
    if (!proxy) return;
    ctx.vehicles.despawn(proxy.vehicle.id);
    proxies.delete(id);
  };

  const receive = (data: CarMessage, from: string): void => {
    if ('gone' in data) {
      drop(from);
      return;
    }
    const now = performance.now();
    const existing = proxies.get(from);
    if (existing && existing.vehicle.model !== data.m) drop(from);
    const proxy = proxies.get(from);
    if (proxy) {
      proxy.goal = data;
      proxy.heardAt = now;
      return;
    }
    try {
      const vehicle = ctx.vehicles.spawn({ model: data.m as VehicleModel, color: data.c, x: data.x, z: data.z, yaw: data.r, driver: from });
      vehicle.driver = from;
      vehicle.y = ctx.world.floorAt(data.x, data.z, 1);
      proxies.set(from, { vehicle, goal: data, heardAt: now });
    } catch {
      return;
    }
  };

  unsubscribes.push(
    ctx.net.onEvent(CHANNEL, isCarMessage, receive),
    ctx.events.on('remote:leave', ({ id }) => {
      drop(id);
    }),
  );

  const clear = (): void => {
    for (const vehicle of shown) {
      if (!vehicle) continue;
      if (ctx.vehicles.mine()?.id === vehicle.id) ctx.vehicles.exit();
      ctx.vehicles.despawn(vehicle.id);
    }
    shown.length = 0;
    showroom = null;
  };

  return {
    open: (place, bays) => {
      clear();
      showroom = place;
      for (const [index, bay] of bays.entries()) {
        const deal = GARAGE_CARS[index];
        if (!deal) break;
        try {
          const vehicle = ctx.vehicles.spawn({ model: deal.model, color: deal.color, x: bay.x, z: bay.z, yaw: place.yaw });
          vehicle.y = FLOOR_Y;
          shown.push(vehicle);
        } catch {
          shown.push(null);
        }
      }
    },
    clear,
    deal: (index) => (shown[index] ? (GARAGE_CARS[index] ?? null) : null),
    indexOf: (id) => shown.findIndex((vehicle) => vehicle?.id === id),
    nearest: (x, z, reach) => {
      let best: { index: number; distance: number } | null = null;
      for (const [index, vehicle] of shown.entries()) {
        if (!vehicle) continue;
        const dx = x - vehicle.x;
        const dz = z - vehicle.z;
        const cos = Math.cos(vehicle.yaw);
        const sin = Math.sin(vehicle.yaw);
        const across = Math.abs(dx * cos - dz * sin) - ctx.vehicles.halfWidth;
        const along = Math.abs(dx * sin + dz * cos) - ctx.vehicles.halfLength;
        const distance = Math.hypot(Math.max(0, across), Math.max(0, along));
        if (distance < reach && (!best || distance < best.distance)) best = { index, distance };
      }
      return best;
    },
    take: (index) => {
      const vehicle = shown[index];
      const place = showroom;
      if (!vehicle || !place) return null;
      shown[index] = null;
      if (personal && personal.id !== vehicle.id) {
        if (ctx.vehicles.mine()?.id === personal.id) ctx.vehicles.exit();
        ctx.vehicles.despawn(personal.id);
      }
      const x = place.entrance.x - place.inX * 2.7;
      const z = place.entrance.z - place.inZ * 2.7;
      vehicle.x = x;
      vehicle.z = z;
      vehicle.yaw = place.yaw;
      vehicle.y = ctx.world.floorAt(x, z, 1);
      vehicle.speed = 0;
      personal = vehicle;
      lastSent = '';
      return vehicle;
    },
    personal: () => personal,
    update: (dt) => {
      const now = performance.now();
      if (personal && !ctx.vehicles.get(personal.id)) {
        personal = null;
        ctx.net.emit(CHANNEL, { gone: 1 });
      }
      if (personal && !personal.networked) {
        const data: CarSync = {
          m: personal.model,
          c: personal.color,
          x: round(personal.x, 100),
          z: round(personal.z, 100),
          r: round(personal.yaw, 1000),
          s: round(personal.speed, 10),
        };
        const signature = `${data.x}:${data.z}:${data.r}:${data.s}`;
        const moving = signature !== lastSent;
        if (now - sentAt > (moving ? SEND_MS : IDLE_SEND_MS)) {
          sentAt = now;
          lastSent = signature;
          ctx.net.emit(CHANNEL, data);
        }
      }
      for (const [id, proxy] of proxies) {
        if (now - proxy.heardAt > STALE_MS) {
          drop(id);
          continue;
        }
        const { vehicle, goal } = proxy;
        const ahead = Math.min(0.25, (now - proxy.heardAt) / 1000);
        const goalX = goal.x - Math.sin(goal.r) * goal.s * ahead;
        const goalZ = goal.z - Math.cos(goal.r) * goal.s * ahead;
        const follow = Math.min(1, dt * 10);
        if (Math.hypot(goalX - vehicle.x, goalZ - vehicle.z) > 25) {
          vehicle.x = goalX;
          vehicle.z = goalZ;
        } else {
          vehicle.x += (goalX - vehicle.x) * follow;
          vehicle.z += (goalZ - vehicle.z) * follow;
        }
        const turn = angleDelta(vehicle.yaw, goal.r);
        vehicle.yaw += turn * follow;
        vehicle.speed = goal.s;
        vehicle.steer += (Math.max(-1, Math.min(1, -turn * 4)) - vehicle.steer) * follow;
        vehicle.y += (ctx.world.floorAt(vehicle.x, vehicle.z, vehicle.y + 0.3) - vehicle.y) * Math.min(1, dt * 12);
        vehicle.driver = id;
      }
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
      clear();
      for (const id of [...proxies.keys()]) drop(id);
      if (personal) {
        ctx.net.emit(CHANNEL, { gone: 1 });
        ctx.vehicles.despawn(personal.id);
        personal = null;
      }
    },
  };
}

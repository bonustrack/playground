import { Vector3 } from 'three';
import { disposeFace } from '../../race/faces';
import { recolorBean } from '../../race/visuals';
import type { CityState } from '../packets';
import { angleDelta, round } from '../core/math';
import type { Avatar, GameContext, HitSphere, PlayersService, RemotePlayer, System } from '../core/types';
import { seatOf } from '../vehicles/models';
import { createAvatar, hitSpheres, placeAvatar, showHealth, type AvatarParts } from './avatar';
import { wearHair } from './facialhair';
import type { LocalPlayerDriver } from './local';

const REMOTE_TIMEOUT_MS = 5000;

interface Remote extends RemotePlayer {
  state: CityState;
  position: Vector3;
  yaw: number;
  vehicle: number;
  receivedAt: number;
  fall: number;
  parts: AvatarParts;
  stride: number;
  unregister: () => void;
}

export function createRemotePlayersSystem(): System {
  let ctx: GameContext;
  const remotes = new Map<string, Remote>();
  const unsubscribes: (() => void)[] = [];
  const scratch = new Vector3();

  const remove = (id: string): void => {
    const remote = remotes.get(id);
    if (!remote) return;
    remote.unregister();
    disposeFace(remote.parts.avatar.rig.face);
    ctx.three.scene.remove(remote.parts.avatar.rig.root, remote.parts.stars);
    remotes.delete(id);
    ctx.events.emit('remote:leave', { id });
  };

  const receive = (packet: CityState): void => {
    const now = performance.now();
    let remote = remotes.get(packet.id);
    if (!remote) {
      const parts = createAvatar(ctx.owned, packet.id, packet.color, packet.name, false);
      ctx.three.scene.add(parts.avatar.rig.root, parts.stars);
      const created: Remote = {
        id: packet.id,
        state: packet,
        position: new Vector3(packet.x, packet.y, packet.z),
        yaw: packet.yaw,
        vehicle: -1,
        receivedAt: now,
        fall: 0,
        parts,
        stride: 0,
        rig: parts.avatar.rig,
        unregister: () => undefined,
      };
      created.unregister = ctx.damage.register({
        id: packet.id,
        kind: 'player',
        alive: () => created.state.anim !== 'down',
        spheres: (out: HitSphere[]) => {
          out.push(...hitSpheres(created.position.x, created.position.y, created.position.z, created.fall));
        },
        receive: (amount, source) => {
          ctx.net.send({
            t: 'hit',
            id: ctx.me().id,
            target: packet.id,
            damage: Math.round(Math.min(1000, amount)),
            weapon: source.weapon,
            ...(source.part ? { part: source.part } : {}),
            ...(source.from ? { fx: round(source.from.x, 100), fz: round(source.from.z, 100) } : {}),
          });
        },
      });
      remote = created;
      remotes.set(packet.id, remote);
      ctx.events.emit('remote:join', { id: packet.id });
    }
    if (packet.color !== remote.state.color) recolorBean(remote.parts.avatar.rig, packet.color);
    remote.state = packet;
    remote.receivedAt = now;
  };

  const service: PlayersService = {
    list: () => remotes.values(),
    get: (id) => remotes.get(id),
    avatars: function* (): Generator<Avatar> {
      const me = ctx.player as LocalPlayerDriver;
      yield me.parts.avatar;
      for (const remote of remotes.values()) yield remote.parts.avatar;
    },
    nameOf: (id) => (id === ctx.me().id ? ctx.me().name : (remotes.get(id)?.state.name ?? 'Someone')),
    colorOf: (id) => (id === ctx.me().id ? ctx.player.state.color : (remotes.get(id)?.state.color ?? '#8f8a99')),
  };

  return {
    name: 'remotes',
    init: (context) => {
      ctx = context;
      ctx.provide('players', service);
      unsubscribes.push(ctx.net.on('state', receive));
      ctx.expose('remotes', () =>
        [...remotes.values()].map((remote) => ({
          id: remote.id,
          x: remote.position.x,
          z: remote.position.z,
          hp: remote.state.hp,
          anim: remote.state.anim,
          weapon: remote.state.weapon,
          car: remote.state.car ?? null,
          face: remote.parts.avatar.rig.face.shown,
          hasFaceBox: remote.state.face !== undefined,
        })),
      );
    },
    update: (dt) => {
      const now = ctx.clock.now;
      for (const [id, remote] of remotes) {
        if (now - remote.receivedAt > REMOTE_TIMEOUT_MS) {
          remove(id);
          continue;
        }
        const packet = remote.state;
        const car = packet.anim === 'drive' && packet.car ? ctx.vehicles.get(packet.car) : undefined;
        remote.vehicle = car ? car.index : -1;
        if (!car) {
          const ahead = Math.min(0.25, (now - remote.receivedAt) / 1000);
          scratch.set(packet.x + packet.vx * ahead, packet.y, packet.z + packet.vz * ahead);
          if (remote.position.distanceTo(scratch) > 12) remote.position.copy(scratch);
          else {
            if (ahead < 0.25) {
              remote.position.x += packet.vx * dt;
              remote.position.z += packet.vz * dt;
            }
            remote.position.lerp(scratch, Math.min(1, dt * 12));
          }
          remote.yaw += angleDelta(remote.yaw, packet.yaw) * Math.min(1, dt * 14);
        }
        remote.fall += ((packet.anim === 'down' ? 1 : 0) - remote.fall) * Math.min(1, dt * 9);
        const speed = packet.anim === 'run' ? Math.hypot(packet.vx, packet.vz) : 0;
        if (speed > 1.2 && packet.anim === 'run') {
          remote.stride += speed * dt;
          if (remote.stride > (speed > 8 ? 1.05 : 0.78)) {
            remote.stride = 0;
            ctx.audio.play('footstep', {
              surface: ctx.world.surfaceAt(remote.position.x, remote.position.z, remote.position.y),
              position: { x: remote.position.x, y: remote.position.y, z: remote.position.z },
              volume: 0.5,
            });
          }
        }
      }
    },
    lateUpdate: (dt) => {
      for (const remote of remotes.values()) {
        const packet = remote.state;
        const car = remote.vehicle >= 0 ? ctx.vehicles.list()[remote.vehicle] : undefined;
        if (car) {
          const seat = seatOf(car);
          remote.position.set(seat.x, seat.y, seat.z);
          remote.yaw = car.yaw;
        }
        const avatar = remote.parts.avatar;
        avatar.weapon = packet.weapon;
        avatar.pitch = packet.pitch;
        avatar.aiming = packet.aim === 1;
        avatar.mode = packet.anim === 'drive' ? 'drive' : packet.anim === 'down' ? 'none' : 'aim';
        placeAvatar(remote.parts, ctx.weapons.holdOf(packet.weapon), {
          x: remote.position.x,
          y: remote.position.y,
          z: remote.position.z,
          yaw: remote.yaw,
          fall: remote.fall,
          speed: packet.anim === 'run' ? Math.hypot(packet.vx, packet.vz) : 0,
          airborne: packet.anim === 'jump',
          dt,
        });
        showHealth(remote.parts, packet.anim === 'down' ? 0 : packet.hp);
        wearHair(ctx.owned, remote.parts.avatar.rig, packet.beard ?? 0);
      }
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
      for (const remote of remotes.values()) disposeFace(remote.parts.avatar.rig.face);
    },
  };
}

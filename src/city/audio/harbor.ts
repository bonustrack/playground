import type { Vec3 } from '../core/math';
import { SALTWORKS } from '../world/saltworks';
import type { Library } from './library';
import type { Chain, Mixer } from './mixer';
import type { Ground } from './recipes/world';

export function underfoot({ x, y, z }: Vec3): Ground {
  let nearest = 0.34;
  let surface: Ground = 'concrete';
  for (const box of SALTWORKS.boxes) {
    const dy = Math.abs(y - box.maxY);
    if (dy >= nearest || box.kind === 'clip' || x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
    nearest = dy;
    surface = box.surface;
    if (box.kind === 'trench') surface = 'water';
    if (box.kind !== 'ground') continue;
    if (z < -40) surface = 'wood';
    else if (z > 28 && z < 40 || x > 18.3 && z < 10.25 || x > -26 && z > -38.5 && z < -19.65) surface = 'asphalt';
    else if (x < -32 && z < -24) surface = 'tile';
  }
  return surface;
}

export function roomAt({ x, y, z }: Vec3) {
  if (x < -26.25 && z > -17.75 && z < 7.75 && y < 9) return 'hall';
  if (x < -32.25 && z > -39.75 && z < -24.25 && y < 6.5) return 'pump';
  if (Math.abs(x) < 11.8 && z > 14.2 && z < 25.8 && y < 5) return 'shop';
  return 'quay';
}

export function harborSound(output: Mixer, library: Library) {
  const { context } = output;
  const beds = new Map<string, { chain: Chain; source: AudioBufferSourceNode }>();
  let next = 0;
  let space = '';
  const events = [
    { kind: 'gull', x: -17, y: 16, z: -54, gain: 0.047, interval: 14, at: context.currentTime + 3 },
    { kind: 'creak', x: -28, y: 5, z: -11, gain: 0.052, interval: 11, at: context.currentTime + 7 },
    { kind: 'crane', x: 27, y: 18, z: -31, gain: 0.052, interval: 24, at: context.currentTime + 12 },
  ];
  for (const event of events) library.want('port.' + event.kind);

  const bed = (name: string, gain: number, cutoff: number) => {
    let loop = beds.get(name);
    if (!loop) {
      const buffer = library.get('bed.' + name);
      if (!buffer) return;
      const source = context.createBufferSource();
      const chain = output.chain(name === 'room' ? 'room' : 'amb', false);
      source.buffer = buffer;
      source.loop = true;
      source.connect(chain.input);
      source.start();
      loop = { chain, source };
      beds.set(name, loop);
    }
    loop.chain.set({ gain, cutoff, tau: 0.42 });
  };

  return {
    update(position: Vec3) {
      const now = context.currentTime;
      if (now < next) return;
      next = now + 0.14;
      const room = roomAt(position);
      const outside = room === 'quay';
      const big = room === 'hall';
      if (room !== space) {
        const impulse = library.get('ir.' + room);
        if (impulse && output.setSpace(room, impulse, outside ? 0.21 : big ? 0.56 : 0.4)) {
          output.setOutdoor(outside ? 1 : 0.29, outside ? 14500 : 850);
          if (outside) output.setEcho(0.176, 0.234, 0.17, 0.112);
          else output.setEcho(big ? 0.077 : 0.039, big ? 0.094 : 0.054, 0.27, 0.18);
          space = room;
        }
      }
      const coast = Math.max(0, Math.min(1, (-position.z - 10) / 30));
      const canal = position.y < -0.54;
      bed('wind', 0.097 + coast * 0.044, 1480);
      bed('tide', 0.012 + coast * 0.23 + (canal ? 0.096 : 0), canal ? 1300 : 3900);
      bed('room', outside ? 0 : big ? 0.063 : 0.091, big ? 220 : 410);
      for (const event of events) {
        if (now < event.at) continue;
        const buffer = library.get('port.' + event.kind);
        if (!buffer) continue;
        const distance = Math.hypot(position.x - event.x, position.z - event.z);
        output.play({
          buffer, gain: event.gain * Math.min(1, 28 / Math.max(1, distance)),
          position: event, bus: event.kind === 'creak' ? 'room' : 'amb', group: 'port',
          send: 0.29, priority: 1, rate: 0.83 + 0.34 * Math.random(),
        });
        event.at = now + event.interval * (0.64 + Math.random());
      }
    },
    dispose() {
      for (const { source, chain } of beds.values()) {
        source.stop();
        source.disconnect();
        source.buffer = null;
        chain.dispose();
      }
      beds.clear();
    },
  };
}

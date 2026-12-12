import { HZ, THROW_KINDS, launchFor, rng, simulate, type SimResult } from '../src/petanque/physics';
import { BOULE_R, FIRST_CIRCLE } from '../src/petanque/rules';
import { readShot } from '../src/petanque/state';

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function checkTracks(result: SimResult): void {
  for (const track of result.tracks) {
    const end = result.final.find((item) => item.id === track.id);
    check(end && track.pts.at(-3) === Math.round(end.x * 1000) && track.pts.at(-2) === Math.round(end.y * 1000), 'Missing rest sample');
  }
  for (const event of result.events) {
    const track = result.tracks.find((item) => item.id === event.id);
    const index = track?.ticks.indexOf(event.tick) ?? -1;
    check(track && index >= 0 && track.pts[index * 3] === event.x && track.pts[index * 3 + 1] === event.y && track.pts[index * 3 + 2] === event.z, 'Missing contact sample');
  }
}

const circle = FIRST_CIRCLE;
for (const kind of THROW_KINDS) {
  for (const dist of [6, 8, 10.2, 12]) {
    const launch = launchFor({ kind, dist, yaw: 0 }, circle);
    const result = simulate([], launch, 42, 1, { noise: false });
    checkTracks(result);
    const lands = result.events.filter((event) => event.k === 'land');
    const first = lands[0];
    const end = result.final[0];
    check(first && end, 'Missing landing');
    const land = first.x / 1000 - circle.x;
    const stop = end.x - circle.x;
    const fraction = land / dist;
    check(kind === 'shoot' ? Math.abs(land - dist) < 0.002 : Math.abs(stop - dist) < 0.18 && !end.dead, 'Unexpected reach');
    if (kind === 'roll') check(fraction < 0.3, 'Late roll');
    if (kind === 'half') check(fraction > 0.48 && fraction < 0.63, 'Half lob trajectory');
    if (kind === 'high') {
      const track = result.tracks[0];
      const second = lands[1];
      check(track && second && fraction > 0.9, 'High lob trajectory');
      const heights = track.ticks.map((tick, i) => tick > first.tick && tick < second.tick ? (track.pts[i * 3 + 2] ?? 0) - BOULE_R * 1000 : 0);
      const bounce = Math.max(...heights);
      check(bounce > 4 && bounce < 60, 'High lob rebound');
      console.log('Rebound mm', bounce);
    }
    const [,, height] = launch.p;
    const up = launch.v[2];
    const time = (up + Math.sqrt(up * up + 19.62 * (height - BOULE_R))) / 9.81;
    check(first.tick === Math.ceil(time * HZ), 'Incorrect contact tick');
    console.log(kind, dist, 'land', land.toFixed(3), 'stop', stop.toFixed(3), 'tick', first.tick);
  }
}

const bodies = [{ id: 1, x: 2, y: 0, jack: false }];
const launch = launchFor({ kind: 'shoot', dist: 8, yaw: 0 }, circle);
const shot = simulate(bodies, launch, 42, 2);
checkTracks(shot);
const hit = shot.events.find((event) => event.k === 'hit');
check(hit && shot.tracks.every((track) => track.ticks.includes(hit.tick)), 'Missing collision');
check(JSON.stringify(shot) === JSON.stringify(simulate(bodies, launch, 42, 2)), 'Non-deterministic shot');
check(JSON.stringify(shot.final) === JSON.stringify(simulate(bodies, launch, 42, 2, { sample: false }).final), 'Bot simulation diverged');
const packet = { frames: shot.frames, tracks: shot.tracks, events: shot.events, launch, tid: 'test', act: 'boule', seat: 0, bid: 2, seed: 42, st: 1 };
const parsed = readShot(JSON.parse(JSON.stringify(packet)));
check(parsed && JSON.stringify(parsed.events) === JSON.stringify(shot.events) && JSON.stringify(parsed.tracks) === JSON.stringify(shot.tracks), 'Shot did not round trip');
const [target, thrown] = shot.final;
check(target && thrown && target.x - 2 > 0.4 && Math.hypot(thrown.x - 2, thrown.y) < 0.22 && !thrown.dead, 'Expected carreau');
console.log('Carreau at tick', hit.tick, 'target displacement', (target.x - 2).toFixed(3), 'shooter offset', Math.hypot(thrown.x - 2, thrown.y).toFixed(3));

const cluster = Array.from({ length: 12 }, (_, id) => ({ id, jack: id === 0, x: 2 + (id % 4) * 0.08, y: (Math.floor(id / 4) - 1) * 0.08 }));
const random = rng(77);
let largest = 0;
for (let seed = 0; seed < 300; seed++) {
  const kind = THROW_KINDS[seed % 4] ?? 'roll';
  const launch = launchFor({ kind, dist: 8 + random() * 0.35, yaw: (random() - 0.5) * 0.035 }, circle);
  const crowded = simulate(cluster, launch, seed, 12);
  checkTracks(crowded);
  const { frames, tracks, events } = crowded;
  const data = JSON.stringify({ ...packet, launch, seed, frames, tracks, events, bid: 12 });
  largest = Math.max(largest, data.length);
  check(data.length < 60_000 && readShot(JSON.parse(data)), 'Invalid crowded shot');
}
console.log('300 crowded shots, largest packet', largest);

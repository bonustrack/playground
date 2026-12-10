import {
  AdditiveBlending,
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  SphereGeometry,
  type BufferGeometry,
} from 'three';
import { angleDelta, clamp } from '../core/math';
import type { GameContext } from '../core/types';
import { keep, merged, tinted } from '../render/geometry';
import { glowMaterial } from '../render/materials';
import { shared } from '../render/uniforms';
import type { Actor, LifeWorld } from './model';

const POOL = 2;
const ORBIT_RADIUS = 26;
const CRUISE = 24;
const CELL = 8;

export interface Heli {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  target: string;
  leaving: boolean;
  angle: number;
  spawnedAt: number;
  shotAt: number;
  sampleX: number;
  sampleY: number;
  sampleZ: number;
  sampleYaw: number;
  heardAt: number;
  aimX: number;
  aimZ: number;
}

export interface Helis {
  list: Map<number, Heli>;
  step: (dt: number) => void;
  dispatch: (random: () => number) => void;
  render: (dt: number) => void;
  sees: (heli: Heli, x: number, y: number, z: number) => boolean;
  mirror: (id: number, x: number, y: number, z: number, yaw: number, aimX: number, aimZ: number, leaving: boolean) => void;
  prune: (seen: Set<number>) => void;
  follow: (dt: number) => void;
  dispose: () => void;
}

function bodyParts(): BufferGeometry[] {
  return [
    tinted(new CapsuleGeometry(0.95, 2.4, 6, 16).rotateX(Math.PI / 2).scale(1, 0.92, 1), '#1f2c48'),
    tinted(
      new CapsuleGeometry(0.97, 1.2, 6, 16)
        .rotateX(Math.PI / 2)
        .scale(1.01, 0.45, 1)
        .translate(0, -0.38, 0.4),
      '#f1f1ee',
    ),
    tinted(new CylinderGeometry(0.22, 0.36, 4.6, 10).rotateX(Math.PI / 2).translate(0, 0.25, 3.6), '#1f2c48'),
    tinted(new BoxGeometry(0.12, 1.1, 0.7).translate(0, 0.75, 5.8), '#1f2c48'),
    tinted(new BoxGeometry(1.4, 0.08, 0.45).translate(0, 0.3, 5.6), '#f1f1ee'),
    tinted(new CylinderGeometry(0.25, 0.3, 0.35, 10).translate(0, 1.0, 0), '#30343a'),
    tinted(new BoxGeometry(0.08, 0.08, 2.6).translate(-0.75, -1.25, 0.1), '#2b2e33'),
    tinted(new BoxGeometry(0.08, 0.08, 2.6).translate(0.75, -1.25, 0.1), '#2b2e33'),
    tinted(new BoxGeometry(0.06, 0.45, 0.06).translate(-0.72, -1.0, -0.6), '#2b2e33'),
    tinted(new BoxGeometry(0.06, 0.45, 0.06).translate(0.72, -1.0, -0.6), '#2b2e33'),
    tinted(new BoxGeometry(0.06, 0.45, 0.06).translate(-0.72, -1.0, 0.8), '#2b2e33'),
    tinted(new BoxGeometry(0.06, 0.45, 0.06).translate(0.72, -1.0, 0.8), '#2b2e33'),
  ];
}

function glassParts(): BufferGeometry[] {
  return [
    tinted(
      new SphereGeometry(0.9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)
        .rotateX(-Math.PI / 2)
        .scale(0.95, 0.75, 1.1)
        .translate(0, 0.1, -1.15),
      '#ffffff',
    ),
  ];
}

export function createHelis(ctx: GameContext, world: LifeWorld, fire: (heli: Heli, target: Actor) => void): Helis {
  const list = new Map<number, Heli>();
  const heights = new Map<string, number>();
  for (const building of ctx.world.layout.buildings) {
    for (let x = Math.floor(building.minX / CELL); x <= Math.floor(building.maxX / CELL); x++) {
      for (let z = Math.floor(building.minZ / CELL); z <= Math.floor(building.maxZ / CELL); z++) {
        const key = `${x}:${z}`;
        heights.set(key, Math.max(heights.get(key) ?? 0, building.height + 1.5));
      }
    }
  }
  const ceiling = (x: number, z: number): number => {
    let top = 0;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) top = Math.max(top, heights.get(`${cx + dx}:${cz + dz}`) ?? 0);
    return top;
  };
  const paint = keep(ctx.owned, new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.42, metalness: 0.35 }));
  const glass = keep(
    ctx.owned,
    new MeshStandardMaterial({ color: '#141b24', roughness: 0.06, metalness: 0.4, transparent: true, opacity: 0.72 }),
  );
  const rotorMaterial = keep(
    ctx.owned,
    new MeshStandardMaterial({ color: '#202226', roughness: 0.5, metalness: 0.4, transparent: true, opacity: 0.86 }),
  );
  const blink = keep(ctx.owned, glowMaterial('#ff3030', 0.6, 3, shared.uNight));
  const beamStrength = { value: 0 };
  const beam = keep(
    ctx.owned,
    new ShaderMaterial({
      uniforms: { uStrength: beamStrength, uColor: { value: new Color('#fff1d2') } },
      vertexShader: `varying vec3 vBeamNormal;
varying vec3 vBeamView;
varying float vBeamAlong;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vBeamNormal = normalize(normalMatrix * normal);
  vBeamView = normalize(-view.xyz);
  vBeamAlong = -position.y;
  gl_Position = projectionMatrix * view;
}`,
      fragmentShader: `uniform float uStrength;
uniform vec3 uColor;
varying vec3 vBeamNormal;
varying vec3 vBeamView;
varying float vBeamAlong;
void main() {
  float facing = abs(dot(normalize(vBeamNormal), normalize(vBeamView)));
  float soft = pow(facing, 2.2);
  float fade = mix(1.0, 0.35, clamp(vBeamAlong, 0.0, 1.0));
  gl_FragColor = vec4(uColor * soft * fade * uStrength, 1.0);
}`,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  const glow = ctx.textures.paint(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,248,230,1)');
    gradient.addColorStop(0.45, 'rgba(255,240,210,0.75)');
    gradient.addColorStop(0.8, 'rgba(255,235,200,0.22)');
    gradient.addColorStop(1, 'rgba(255,235,200,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
  const pool = keep(
    ctx.owned,
    new MeshBasicMaterial({ map: glow, color: '#fff1cc', transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false }),
  );
  const bodyGeometry = merged(ctx.owned, bodyParts());
  const glassGeometry = merged(ctx.owned, glassParts());
  const rotorGeometry = merged(ctx.owned, [
    new BoxGeometry(11, 0.05, 0.32),
    new BoxGeometry(0.32, 0.05, 11),
    new CylinderGeometry(0.18, 0.18, 0.3, 8).translate(0, -0.1, 0),
  ]);
  const tailGeometry = merged(ctx.owned, [new BoxGeometry(0.04, 1.7, 0.16), new BoxGeometry(0.04, 0.16, 1.7)]);
  const blurGeometry = merged(ctx.owned, [new CircleGeometry(5.5, 40).rotateX(-Math.PI / 2)]);
  const blurMaterial = keep(
    ctx.owned,
    new MeshBasicMaterial({ color: '#1d2026', transparent: true, opacity: 0.16, depthWrite: false, side: DoubleSide }),
  );
  const beamGeometry = merged(ctx.owned, [new CylinderGeometry(0.25, 4.2, 1, 20, 1, true).translate(0, -0.5, 0)]);
  const poolGeometry = merged(ctx.owned, [new CircleGeometry(5.2, 36).rotateX(-Math.PI / 2)]);
  const lightGeometry = merged(ctx.owned, [new SphereGeometry(0.12, 8, 6)]);
  const rigs = Array.from({ length: POOL }, () => {
    const group = new Group();
    const body = new Mesh(bodyGeometry, paint);
    body.castShadow = true;
    const cockpit = new Mesh(glassGeometry, glass);
    const rotor = new Mesh(rotorGeometry, rotorMaterial);
    rotor.position.set(0, 1.2, 0);
    rotor.castShadow = true;
    const tail = new Mesh(tailGeometry, rotorMaterial);
    tail.position.set(0.18, 0.75, 5.85);
    const blur = new Mesh(blurGeometry, blurMaterial);
    blur.position.set(0, 1.22, 0);
    const light = new Mesh(lightGeometry, blink);
    light.position.set(0, -0.95, 1.6);
    const cone = new Mesh(beamGeometry, beam);
    cone.frustumCulled = false;
    const spot = new Mesh(poolGeometry, pool);
    spot.renderOrder = -2;
    group.add(body, cockpit, rotor, tail, blur, light);
    group.visible = false;
    cone.visible = false;
    spot.visible = false;
    ctx.three.scene.add(group, cone, spot);
    return { group, rotor, tail, light, cone, spot, used: -1 };
  });

  const actorOf = (id: string): Actor | undefined => {
    for (const item of world.actors) if (item.id === id) return item;
    return undefined;
  };

  const sees = (heli: Heli, x: number, y: number, z: number): boolean => {
    const dx = x - heli.x;
    const dy = y + 0.9 - heli.y;
    const dz = z - heli.z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance > 90) return false;
    const hit = ctx.world.raycast(
      { x: heli.x, y: heli.y - 1.4, z: heli.z },
      { x: dx / distance, y: dy / distance, z: dz / distance },
      distance - 1.2,
      { vehicles: false },
    );
    return !hit;
  };

  const step = (dt: number): void => {
    for (const heli of list.values()) {
      const target = actorOf(heli.target);
      if (!heli.leaving && (!target || !target.alive || target.wanted < 3)) heli.leaving = true;
      let goalX: number;
      let goalZ: number;
      let goalY: number;
      if (heli.leaving || !target) {
        const away = Math.hypot(heli.x, heli.z) || 1;
        goalX = heli.x + (heli.x / away) * 80;
        goalZ = heli.z + (heli.z / away) * 80;
        goalY = 70;
        if (world.now - heli.spawnedAt > 8000 && Math.hypot(heli.x, heli.z) > 260) list.delete(heli.id);
      } else {
        heli.angle += dt * 0.22;
        goalX = target.x + Math.cos(heli.angle) * ORBIT_RADIUS + target.vx * 1.2;
        goalZ = target.z + Math.sin(heli.angle) * ORBIT_RADIUS + target.vz * 1.2;
        goalY = Math.max(30, ceiling(goalX, goalZ) + 14, ceiling(heli.x, heli.z) + 10);
      }
      const dx = goalX - heli.x;
      const dz = goalZ - heli.z;
      const distance = Math.hypot(dx, dz);
      const speed = Math.min(CRUISE + (heli.leaving ? 10 : 0), distance * 0.9);
      const wantX = distance > 0.1 ? (dx / distance) * speed : 0;
      const wantZ = distance > 0.1 ? (dz / distance) * speed : 0;
      heli.vx += (wantX - heli.vx) * Math.min(1, dt * 0.9);
      heli.vz += (wantZ - heli.vz) * Math.min(1, dt * 0.9);
      heli.vy += ((goalY - heli.y) * 0.6 - heli.vy) * Math.min(1, dt * 1.5);
      heli.x += heli.vx * dt;
      heli.y += heli.vy * dt;
      heli.z += heli.vz * dt;
      if (target && !heli.leaving) {
        heli.aimX += (target.x - heli.aimX) * Math.min(1, dt * 3);
        heli.aimZ += (target.z - heli.aimZ) * Math.min(1, dt * 3);
      }
      const facing = target && !heli.leaving ? Math.atan2(-(target.x - heli.x), -(target.z - heli.z)) : Math.atan2(-heli.vx, -heli.vz);
      heli.yaw += angleDelta(heli.yaw, facing) * Math.min(1, dt * 1.2);
      if (target && !heli.leaving && target.wanted >= 4 && world.now > heli.shotAt && sees(heli, target.x, target.y, target.z)) {
        heli.shotAt = world.now + 2600 + Math.random() * 2200;
        fire(heli, target);
      }
    }
  };

  const dispatch = (random: () => number): void => {
    let total = 0;
    const covered = new Set<string>();
    for (const heli of list.values()) {
      if (heli.leaving) continue;
      total += 1;
      covered.add(heli.target);
    }
    const cap = world.policeCap >= 5 ? 2 : 1;
    for (const item of world.actors) {
      if (item.wanted < 3 || !item.alive || covered.has(item.id) || total >= cap) continue;
      const angle = random() * Math.PI * 2;
      const id = world.nextId++;
      list.set(id, {
        id,
        x: item.x + Math.cos(angle) * 170,
        y: 70,
        z: item.z + Math.sin(angle) * 170,
        yaw: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        target: item.id,
        leaving: false,
        angle: angle + Math.PI,
        spawnedAt: world.now,
        shotAt: world.now + 6000,
        sampleX: 0,
        sampleY: 0,
        sampleZ: 0,
        sampleYaw: 0,
        heardAt: 0,
        aimX: item.x,
        aimZ: item.z,
      });
      total += 1;
      covered.add(item.id);
    }
  };

  const mirror = (id: number, x: number, y: number, z: number, yaw: number, aimX: number, aimZ: number, leaving: boolean): void => {
    let heli = list.get(id);
    if (!heli) {
      heli = {
        id,
        x,
        y,
        z,
        yaw,
        vx: 0,
        vy: 0,
        vz: 0,
        target: '',
        leaving: false,
        angle: 0,
        spawnedAt: world.now,
        shotAt: 0,
        sampleX: x,
        sampleY: y,
        sampleZ: z,
        sampleYaw: yaw,
        heardAt: world.now,
        aimX,
        aimZ,
      };
      list.set(id, heli);
    }
    heli.aimX = aimX;
    heli.aimZ = aimZ;
    heli.leaving = leaving;
    heli.vx = (x - heli.sampleX) * 10;
    heli.vy = (y - heli.sampleY) * 10;
    heli.vz = (z - heli.sampleZ) * 10;
    heli.sampleX = x;
    heli.sampleY = y;
    heli.sampleZ = z;
    heli.sampleYaw = yaw;
    heli.heardAt = world.now;
  };

  const follow = (dt: number): void => {
    const blend = Math.min(1, dt * 4);
    for (const heli of list.values()) {
      const ahead = Math.min(0.15, (world.now - heli.heardAt) / 1000);
      heli.x += (heli.sampleX + heli.vx * ahead - heli.x) * blend;
      heli.y += (heli.sampleY + heli.vy * ahead - heli.y) * blend;
      heli.z += (heli.sampleZ + heli.vz * ahead - heli.z) * blend;
      heli.yaw += angleDelta(heli.yaw, heli.sampleYaw) * blend;
    }
  };

  const prune = (seen: Set<number>): void => {
    for (const id of list.keys()) if (!seen.has(id)) list.delete(id);
  };

  const render = (dt: number): void => {
    const night = ctx.env.night;
    for (const rig of rigs) rig.used = -1;
    let index = 0;
    for (const heli of list.values()) {
      const rig = rigs[index++];
      if (!rig) break;
      rig.used = heli.id;
      rig.group.visible = true;
      rig.group.position.set(heli.x, heli.y, heli.z);
      const forward = -Math.sin(heli.yaw) * heli.vx - Math.cos(heli.yaw) * heli.vz;
      const side = Math.cos(heli.yaw) * heli.vx - Math.sin(heli.yaw) * heli.vz;
      rig.group.rotation.set(clamp(-forward * 0.012, -0.3, 0.3), heli.yaw, clamp(-side * 0.012, -0.3, 0.3), 'YXZ');
      rig.rotor.rotation.y += dt * 34;
      rig.tail.rotation.x += dt * 48;
      rig.light.visible = Math.floor(world.now / 600) % 2 === 0;
      const aimX = heli.aimX;
      const aimZ = heli.aimZ;
      const lit = night > 0.25 && !heli.leaving;
      rig.cone.visible = lit;
      rig.spot.visible = lit;
      if (lit) {
        const floor = ctx.world.floorAt(aimX, aimZ, 3);
        const dx = aimX - heli.x;
        const dy = floor - (heli.y - 1.2);
        const dz = aimZ - heli.z;
        const length = Math.hypot(dx, dy, dz);
        rig.cone.position.set(heli.x, heli.y - 1.2, heli.z);
        rig.cone.scale.set(1, length, 1);
        rig.cone.lookAt(aimX, floor, aimZ);
        rig.cone.rotateX(-Math.PI / 2);
        rig.spot.position.set(aimX, floor + 0.05, aimZ);
        beamStrength.value = 0.16 * night;
        pool.opacity = 0.55 * night;
      }
      ctx.audio.loop(`life:heli:${heli.id}`, 'wind', { position: { x: heli.x, y: heli.y, z: heli.z }, volume: 0.8, variant: 'rotor' });
    }
    for (const rig of rigs) {
      if (rig.used >= 0) continue;
      rig.group.visible = false;
      rig.cone.visible = false;
      rig.spot.visible = false;
    }
    for (const id of heard) if (!list.has(id)) ctx.audio.loop(`life:heli:${id}`, null);
    heard.clear();
    for (const id of list.keys()) heard.add(id);
  };
  const heard = new Set<number>();

  return {
    list,
    step,
    dispatch,
    render,
    sees,
    mirror,
    prune,
    follow,
    dispose: () => {
      for (const id of heard) ctx.audio.loop(`life:heli:${id}`, null);
      for (const rig of rigs) ctx.three.scene.remove(rig.group, rig.cone, rig.spot);
    },
  };
}

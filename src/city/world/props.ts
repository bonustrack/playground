import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  Color,
  ConeGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  IcosahedronGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Texture,
} from 'three';
import type { Owned } from '../../race/visuals';
import { seededRandom } from '../core/math';
import type { GameContext } from '../core/types';
import { at, chunked, chunkSize, keep, merged, tinted, type Chunked } from '../render/geometry';
import { glowMaterial } from '../render/materials';
import { shared } from '../render/uniforms';
import { CURB_HEIGHT, type PropKind, type Spot } from './layout';

const LAMP_HEIGHT = 8.2;
const LAMP_REACH = 2.4;
const SIGNAL_CYCLE = 34;
const POOL_LIGHTS = { low: 0, medium: 4, high: 6, ultra: 8 } as const;

export type SignalColor = 'green' | 'yellow' | 'red';

export function trafficLight(axis: 'x' | 'z', seconds: number): SignalColor {
  const phase = (((seconds + (axis === 'x' ? SIGNAL_CYCLE / 2 : 0)) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  if (phase < 14) return 'green';
  if (phase < 17) return 'yellow';
  return 'red';
}

function box(width: number, height: number, depth: number, x: number, y: number, z: number, color: string): BufferGeometry {
  return tinted(new BoxGeometry(width, height, depth).translate(x, y, z), color);
}

function cylinder(
  top: number,
  bottom: number,
  height: number,
  x: number,
  y: number,
  z: number,
  color: string,
  segments = 10,
): BufferGeometry {
  return tinted(new CylinderGeometry(top, bottom, height, segments).translate(x, y, z), color);
}

function propGeometry(owned: Owned, kind: PropKind): BufferGeometry {
  if (kind === 'bench') {
    return merged(owned, [
      ...[-0.16, -0.02, 0.12].map((z) => box(1.8, 0.04, 0.11, 0, 0.46, z, '#8a5a3a')),
      ...[0.62, 0.76].map((y) => box(1.8, 0.1, 0.035, 0, y, 0.2, '#8a5a3a')),
      ...[-0.78, 0.78].flatMap((x) => [box(0.06, 0.46, 0.5, x, 0.23, 0, '#2c3a33'), box(0.06, 0.5, 0.05, x, 0.68, 0.21, '#2c3a33')]),
    ]);
  }
  if (kind === 'bin') {
    return merged(owned, [cylinder(0.3, 0.27, 0.95, 0, 0.475, 0, '#2f4a3d', 14), cylinder(0.33, 0.33, 0.08, 0, 0.98, 0, '#26362f', 14)]);
  }
  if (kind === 'hydrant') {
    return merged(owned, [
      cylinder(0.14, 0.16, 0.62, 0, 0.31, 0, '#c8352b', 12),
      cylinder(0.2, 0.2, 0.06, 0, 0.05, 0, '#a72b23', 12),
      tinted(new SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.62, 0), '#c8352b'),
      cylinder(0.05, 0.05, 0.42, 0, 0.42, 0, '#d9b32c', 8)
        .rotateZ(Math.PI / 2)
        .translate(0.21, 0.04, 0),
      cylinder(0.035, 0.035, 0.1, 0, 0.75, 0, '#d9b32c', 6),
    ]);
  }
  if (kind === 'news') {
    return merged(owned, [
      box(0.5, 0.95, 0.42, 0, 0.6, 0, '#1f5aa6'),
      box(0.42, 0.28, 0.02, 0, 0.82, -0.215, '#cfd8e0'),
      ...[-0.2, 0.2].map((x) => box(0.04, 0.14, 0.04, x, 0.07, 0, '#2a2a2a')),
    ]);
  }
  if (kind === 'planter') {
    return merged(owned, [
      cylinder(0.62, 0.55, 0.55, 0, 0.275, 0, '#b9b2a6', 16),
      tinted(new IcosahedronGeometry(0.62, 1).scale(1, 0.8, 1).translate(0, 0.85, 0), '#3f6e34'),
      tinted(new IcosahedronGeometry(0.38, 1).translate(0.25, 1.15, 0.1), '#4b7d3c'),
    ]);
  }
  if (kind === 'shelter') {
    return merged(owned, [
      box(4.2, 0.12, 1.8, 0, 2.62, 0, '#d9dde0'),
      ...[-2, 2].flatMap((x) => [box(0.08, 2.6, 0.08, x, 1.3, 0.75, '#3c4146'), box(0.08, 2.6, 0.08, x, 1.3, -0.75, '#3c4146')]),
      box(3.6, 0.06, 0.42, 0, 0.5, 0.48, '#3c4146'),
      box(0.04, 1.8, 1.4, 2, 1.45, 0, '#4b6170'),
    ]);
  }
  if (kind === 'tower') {
    const stilts = [-1.2, 1.2].flatMap((x) => [-1.2, 1.2].map((z) => box(0.14, 2.4, 0.14, x, 1.2, z, '#d8d2c4')));
    return merged(owned, [
      ...stilts,
      box(2.8, 0.14, 2.8, 0, 2.4, 0, '#e8e2d4'),
      box(2.2, 1.6, 2.2, 0, 3.25, 0, '#ff6fa8'),
      box(2.3, 0.3, 0.06, 0, 3.4, -1.12, '#3ad1c6'),
      box(1.2, 0.7, 0.05, 0, 3.4, -1.13, '#24313f'),
      tinted(new ConeGeometry(1.9, 0.7, 4).rotateY(Math.PI / 4).translate(0, 4.4, 0), '#3ad1c6'),
      box(0.9, 0.08, 3.2, 0, 1.2, 2.4, '#d8d2c4').rotateX(0) as BufferGeometry,
    ]);
  }
  if (kind === 'umbrella') {
    return merged(owned, [
      cylinder(0.03, 0.03, 2.4, 0, 1.2, 0, '#e8e2d4', 6),
      tinted(new ConeGeometry(1.5, 0.55, 10, 1, true).translate(0, 2.35, 0), '#ffffff'),
    ]);
  }
  return merged(owned, [
    box(0.7, 0.08, 1.9, 0, 0.32, 0, '#ffffff'),
    box(0.68, 0.06, 0.62, 0, 0.55, 0.7, '#ffffff').rotateX(0.0) as BufferGeometry,
    ...[-0.3, 0.3].flatMap((x) => [box(0.04, 0.3, 0.04, x, 0.15, -0.8, '#c9c3b8'), box(0.04, 0.3, 0.04, x, 0.15, 0.8, '#c9c3b8')]),
  ]);
}

function palmGeometry(owned: Owned): { trunk: BufferGeometry; crown: BufferGeometry } {
  const trunk = new CylinderGeometry(0.17, 0.27, 1, 6, 5, true).translate(0, 0.5, 0);
  const position = trunk.getAttribute('position');
  for (let index = 0; index < position.count; index++) {
    const y = position.getY(index);
    position.setX(index, position.getX(index) + y * y * 0.85);
  }
  trunk.computeVertexNormals();
  const fronds: BufferGeometry[] = [];
  const count = 10;
  for (let frond = 0; frond < count; frond++) {
    const length = 3.3 + (frond % 3) * 0.35;
    const plane = new PlaneGeometry(1.5, length, 2, 4);
    const points = plane.getAttribute('position');
    const lift = frond < 7 ? 0.55 - (frond % 3) * 0.22 : -0.4;
    for (let index = 0; index < points.count; index++) {
      const x = points.getX(index);
      const t = (points.getY(index) + length / 2) / length;
      const along = t * length;
      const y = Math.sin(lift) * along - t * t * length * 0.42 - Math.abs(x) * 0.32;
      const z = Math.cos(lift) * along;
      points.setXYZ(index, x * (0.55 + t * 0.6), y, z);
    }
    plane.computeVertexNormals();
    plane.rotateY((frond / count) * Math.PI * 2 + (frond % 2) * 0.3);
    const flatPlane = plane.toNonIndexed();
    plane.dispose();
    const tone = frond >= 8 ? new Color('#8a7a45') : new Color('#ffffff').multiplyScalar(0.88 + (frond % 4) * 0.04);
    const colors = new Float32Array(flatPlane.getAttribute('position').count * 3);
    for (let index = 0; index < colors.length; index += 3) colors.set([tone.r, tone.g, tone.b], index);
    flatPlane.setAttribute('color', new BufferAttribute(colors, 3));
    fronds.push(flatPlane);
  }
  const nuts = tinted(new IcosahedronGeometry(0.28, 0).translate(0.05, -0.2, 0), '#5b4a2a');
  nuts.setAttribute('uv', new BufferAttribute(new Float32Array(nuts.getAttribute('position').count * 2).fill(0.5), 2));
  const trunkGeometry = merged(owned, [tinted(trunk, '#ffffff')]);
  return { trunk: trunkGeometry, crown: merged(owned, [...fronds, nuts]) };
}

export interface PropTextures {
  frond: Texture | null;
  bark: Texture | null;
}

export function buildProps(ctx: GameContext, textures: PropTextures): { update: (dt: number) => void } {
  const { owned } = ctx;
  const { scene } = ctx.three;
  const layout = ctx.world.layout;
  const random = seededRandom(layout.seed ^ 0x9e3779b9);
  const size = chunkSize(ctx.env.quality);
  const painted = keep(owned, new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.1 }));

  const palms = palmGeometry(owned);
  const bark = keep(owned, new MeshStandardMaterial({ color: '#b5ab9c', map: textures.bark, roughness: 0.95 }));
  if (textures.bark) {
    textures.bark.repeat.set(2, 3);
  }
  const frond = keep(
    owned,
    new MeshStandardMaterial({
      vertexColors: true,
      map: textures.frond,
      color: '#e6efd4',
      alphaTest: 0.45,
      side: DoubleSide,
      roughness: 0.72,
      metalness: 0,
    }),
  );
  if (!textures.frond) frond.color.set('#3f7a3a');
  const trunkSpots: Matrix4[] = [];
  const crownSpots: Matrix4[] = [];
  for (const [index, palm] of layout.palms.entries()) {
    const height = 7 + ((index * 7919) % 100) / 22;
    const base = palm.x > 130 ? 0 : CURB_HEIGHT;
    trunkSpots.push(at(palm.x, base, palm.z, palm.yaw, 1, height, 1));
    const lean = 0.85;
    crownSpots.push(
      at(
        palm.x + Math.cos(palm.yaw) * lean,
        base + height,
        palm.z - Math.sin(palm.yaw) * lean,
        palm.yaw * 3,
        0.9 + (index % 5) * 0.06,
        0.9 + (index % 3) * 0.08,
        0.9 + (index % 5) * 0.06,
      ),
    );
  }
  scene.add(
    chunked(owned, palms.trunk, bark, trunkSpots, { cast: true, receive: true }, { size }).group,
    chunked(owned, palms.crown, frond, crownSpots, { cast: true, receive: false }, { size }).group,
  );

  const pole = merged(owned, [
    cylinder(0.08, 0.14, LAMP_HEIGHT, 0, LAMP_HEIGHT / 2, 0, '#4a4f55', 7),
    cylinder(0.2, 0.24, 0.5, 0, 0.25, 0, '#3e4348', 7),
    cylinder(0.05, 0.06, LAMP_REACH + 0.2, 0, 0, 0, '#4a4f55', 6)
      .rotateX(Math.PI / 2)
      .translate(0, LAMP_HEIGHT - 0.25, -LAMP_REACH / 2),
    box(0.42, 0.16, 0.9, 0, LAMP_HEIGHT - 0.25, -LAMP_REACH - 0.25, '#3a3f45'),
  ]);
  const lens = merged(owned, [box(0.34, 0.04, 0.72, 0, LAMP_HEIGHT - 0.35, -LAMP_REACH - 0.25, '#ffffff')]);
  const lampSpots = layout.lamps.map((lamp) => at(lamp.x, CURB_HEIGHT, lamp.z, lamp.yaw));
  const lensMaterial = keep(owned, glowMaterial('#ffdcaa', 0.55, 3.2, shared.uNight));
  scene.add(
    chunked(owned, pole, painted, lampSpots, { cast: true, receive: false }, { size }).group,
    chunked(owned, lens, lensMaterial, lampSpots, { cast: false, receive: false }, { size }).group,
  );

  const poolCanvas = document.createElement('canvas');
  poolCanvas.width = 128;
  poolCanvas.height = 128;
  const poolContext = poolCanvas.getContext('2d');
  if (poolContext) {
    const gradient = poolContext.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    poolContext.fillStyle = gradient;
    poolContext.fillRect(0, 0, 128, 128);
  }
  const poolTexture = ctx.textures.paint(128, 128, (context) => {
    context.drawImage(poolCanvas, 0, 0);
  });
  const poolMaterial = keep(
    owned,
    new MeshBasicMaterial({
      map: poolTexture,
      color: '#000000',
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      fog: true,
    }),
  );
  const poolGeometry = merged(owned, [new PlaneGeometry(13, 13).rotateX(-Math.PI / 2)]);
  const heads = layout.lamps.map(
    (lamp) =>
      new Vector3(lamp.x - Math.sin(lamp.yaw) * (LAMP_REACH + 0.25), LAMP_HEIGHT - 0.4, lamp.z - Math.cos(lamp.yaw) * (LAMP_REACH + 0.25)),
  );
  const pools = chunked(
    owned,
    poolGeometry,
    poolMaterial,
    heads.map((head) => at(head.x, 0.03, head.z)),
    { cast: false, receive: false },
    { size },
  ).group;
  pools.renderOrder = -2;
  for (const mesh of pools.children) mesh.renderOrder = -2;
  scene.add(pools);

  const lights: PointLight[] = [];
  const lightCount = POOL_LIGHTS[ctx.env.quality];
  for (let index = 0; index < lightCount; index++) {
    const light = new PointLight('#ffc27a', 0, 20, 1.7);
    light.castShadow = false;
    lights.push(light);
    scene.add(light);
  }

  const signalPole = merged(owned, [
    cylinder(0.11, 0.14, 6.2, 0, 3.1, 0, '#3a3e43', 7),
    cylinder(0.07, 0.08, 6.4, 0, 0, 0, '#3a3e43', 6)
      .rotateX(Math.PI / 2)
      .translate(0, 5.9, -3.2),
    ...[-2.6, -5.4].map((z) => box(0.38, 1.05, 0.3, 0, 5.35, z, '#1c1f22')),
    box(0.3, 0.75, 0.24, 0.32, 2.9, 0, '#1c1f22'),
  ]);
  const signalSpots = layout.signals.map((signal) => at(signal.x, CURB_HEIGHT, signal.z, signal.yaw));
  scene.add(chunked(owned, signalPole, painted, signalSpots, { cast: true, receive: false }, { size }).group);
  const lensGeometry = merged(owned, [new CircleGeometry(0.11, 8).rotateY(-Math.PI / 2).translate(-0.026, 0, 0)]);
  const lensSlots: { chunks: Chunked; axes: ('x' | 'z')[]; color: SignalColor }[] = [];
  const signalColors: Record<SignalColor, Color> = { red: new Color('#ff2a1f'), yellow: new Color('#ffb21a'), green: new Color('#2bff7a') };
  const lensMaterial2 = keep(owned, new MeshBasicMaterial({ color: '#ffffff' }));
  for (const color of ['red', 'yellow', 'green'] as const) {
    const offsetY = color === 'red' ? 0.32 : color === 'yellow' ? 0 : -0.32;
    const matrices: Matrix4[] = [];
    const axes: ('x' | 'z')[] = [];
    for (const signal of layout.signals) {
      const axis: 'x' | 'z' = Math.abs(Math.sin(signal.yaw)) > 0.5 ? 'z' : 'x';
      for (const z of [-2.6, -5.4]) {
        const local = new Vector3(-0.2, 5.35 + offsetY, z);
        local.applyAxisAngle(new Vector3(0, 1, 0), signal.yaw);
        matrices.push(at(signal.x + local.x, CURB_HEIGHT + local.y, signal.z + local.z, signal.yaw));
        axes.push(axis);
      }
    }
    const chunks = chunked(owned, lensGeometry, lensMaterial2, matrices, { cast: false, receive: false }, { size });
    const off = new Color('#1a1a1a');
    for (let slot = 0; slot < matrices.length; slot++) chunks.setColor(slot, off);
    chunks.commitColors();
    scene.add(chunks.group);
    lensSlots.push({ chunks, axes, color });
  }

  const kinds = new Map<PropKind, Spot[]>();
  for (const prop of layout.props) kinds.set(prop.kind, [...(kinds.get(prop.kind) ?? []), prop]);
  const umbrellaColors = ['#ff6f91', '#2ec4b6', '#ffbf69', '#6a8dff', '#ffffff', '#f25f5c'];
  for (const [kind, spots] of kinds) {
    const geometry = propGeometry(owned, kind);
    const onBeach = kind === 'tower' || kind === 'umbrella' || kind === 'lounger';
    const chunks = chunked(
      owned,
      geometry,
      painted,
      spots.map((spot) => at(spot.x, onBeach ? 0 : CURB_HEIGHT, spot.z, spot.yaw)),
      { cast: true, receive: true },
      { size },
    );
    if (kind === 'umbrella' || kind === 'lounger') {
      for (let slot = 0; slot < spots.length; slot++)
        chunks.setColor(slot, new Color(umbrellaColors[Math.floor(random() * umbrellaColors.length)] ?? '#ffffff'));
      chunks.commitColors();
    }
    scene.add(chunks.group);
  }
  if (kinds.has('shelter')) {
    const glass = keep(
      owned,
      new MeshStandardMaterial({ color: '#9fc3d6', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, depthWrite: false }),
    );
    const pane = merged(owned, [new PlaneGeometry(3.9, 1.9).translate(0, 1.5, 0.78)]);
    scene.add(
      chunked(
        owned,
        pane,
        glass,
        (kinds.get('shelter') ?? []).map((spot) => at(spot.x, CURB_HEIGHT, spot.z, spot.yaw)),
        { cast: false, receive: false },
        { size },
      ).group,
    );
  }

  const camera = ctx.three.camera;
  const scratch = new Vector3();
  const lensColor = new Color();
  const poolColor = new Color('#ffb066');
  let lightTimer = 0;
  let signalTimer = 0;
  let lastNight = -1;
  return {
    update: (dt) => {
      const night = ctx.env.night;
      if (Math.abs(night - lastNight) > 0.01) {
        lastNight = night;
        poolMaterial.color.copy(poolColor).multiplyScalar(night * 0.85);
        pools.visible = night > 0.02;
      }
      lightTimer -= dt;
      if (lightTimer <= 0) {
        lightTimer = 0.3;
        const nearest = heads
          .map((head, index) => ({ index, distance: head.distanceToSquared(scratch.copy(camera.position)) }))
          .sort((a, b) => a.distance - b.distance)
          .slice(0, lights.length);
        for (const [slot, light] of lights.entries()) {
          const pick = nearest[slot];
          const head = pick ? heads[pick.index] : undefined;
          if (!head || night < 0.05) {
            light.intensity = 0;
            continue;
          }
          light.position.copy(head);
          light.intensity = night * 42;
        }
      }
      signalTimer -= dt;
      if (signalTimer <= 0) {
        signalTimer = 0.25;
        const seconds = Date.now() / 1000;
        for (const slot of lensSlots) {
          for (let index = 0; index < slot.axes.length; index++) {
            const lit = trafficLight(slot.axes[index] ?? 'x', seconds) === slot.color;
            if (lit) lensColor.copy(signalColors[slot.color]).multiplyScalar(1.6 + night * 2.4);
            else lensColor.setRGB(0.06, 0.06, 0.06);
            slot.chunks.setColor(index, lensColor);
          }
          slot.chunks.commitColors();
        }
      }
    },
  };
}

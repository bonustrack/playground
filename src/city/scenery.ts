import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BeanRig, Owned } from '../race/visuals';
import { BEACH_FROM, BLOCK, GRID, HALF, ROAD, SEA_FROM, type CarSpawn, type Spot, type World } from './world';

export const FOG_COLOR = '#f7a48b';
export const SUN_DIRECTION = new Vector3(1, 0.16, 0.32).normalize();
export const LIGHT_DIRECTION = new Vector3(1, 1.15, 0.5).normalize();
export const CAR_HALF_WIDTH = 1.0;
export const CAR_HALF_LENGTH = 2.1;
export const PISTOL_TIP = new Vector3(0, -0.68, -0.03);
export const RIFLE_TIP = new Vector3(0, -0.98, -0.03);

const SEGMENT = BLOCK - ROAD;
const ASPHALT = '#5b5269';
const up = new Vector3(0, 1, 0);

function keep<T extends Material>(owned: Owned, material: T): T {
  owned.materials.push(material);
  return material;
}

function keepGeometry<T extends BufferGeometry>(owned: Owned, geometry: T): T {
  owned.geometries.push(geometry);
  return geometry;
}

function paint(
  owned: Owned,
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
  repeat = false,
): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
  }
  owned.textures.push(texture);
  return texture;
}

function speckle(context: CanvasRenderingContext2D, width: number, height: number, count: number, colors: string[], size = 2): void {
  for (let index = 0; index < count; index++) {
    context.fillStyle = colors[index % colors.length] ?? '#000000';
    context.fillRect(Math.random() * width, Math.random() * height, size, size);
  }
}

function tinted(geometry: BufferGeometry, color: string): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const tint = new Color(color);
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) colors.set([tint.r, tint.g, tint.b], index * 3);
  flat.setAttribute('color', new BufferAttribute(colors, 3));
  return flat;
}

function merged(owned: Owned, parts: BufferGeometry[]): BufferGeometry {
  const flat = parts.map((part) => {
    const next = part.index ? part.toNonIndexed() : part;
    if (next !== part) part.dispose();
    return next;
  });
  const geometry = mergeGeometries(flat);
  for (const part of flat) part.dispose();
  return keepGeometry(owned, geometry);
}

function placed(geometry: BufferGeometry, x: number, y: number, z: number, rotateX = 0, rotateY = 0, rotateZ = 0): BufferGeometry {
  if (rotateZ) geometry.rotateZ(rotateZ);
  if (rotateX) geometry.rotateX(rotateX);
  if (rotateY) geometry.rotateY(rotateY);
  geometry.translate(x, y, z);
  return geometry;
}

export interface Sky {
  follow: (position: Vector3) => void;
}

export function buildSky(owned: Owned, scene: Scene): Sky {
  const radius = 640;
  const geometry = keepGeometry(owned, new SphereGeometry(radius, 48, 24));
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const top = new Color('#24195a');
  const high = new Color('#6f3ea3');
  const middle = new Color('#e0618f');
  const low = new Color(FOG_COLOR);
  const glow = new Color('#ffd98c');
  const direction = new Vector3();
  const color = new Color();
  for (let index = 0; index < position.count; index++) {
    direction.fromBufferAttribute(position, index).normalize();
    const height = Math.max(0, direction.y);
    if (height < 0.09) color.lerpColors(low, middle, height / 0.09);
    else if (height < 0.36) color.lerpColors(middle, high, (height - 0.09) / 0.27);
    else color.lerpColors(high, top, Math.min(1, (height - 0.36) / 0.44));
    const toward = Math.max(0, direction.dot(SUN_DIRECTION));
    color.lerp(glow, toward ** 7 * 0.9 * (1 - Math.min(1, height * 1.6)));
    colors.set([color.r, color.g, color.b], index * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  const dome = new Mesh(
    geometry,
    keep(owned, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false, toneMapped: false })),
  );
  dome.renderOrder = -2;
  dome.frustumCulled = false;

  const disc = new Mesh(
    keepGeometry(owned, new CircleGeometry(21, 40)),
    keep(owned, new MeshBasicMaterial({ color: '#fff3d1', fog: false, depthWrite: false, toneMapped: false })),
  );
  disc.renderOrder = -1;
  disc.frustumCulled = false;
  const halo = new Sprite(
    keep(
      owned,
      new SpriteMaterial({
        map: paint(owned, 128, 128, (context) => {
          const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
          gradient.addColorStop(0, 'rgba(255, 226, 170, 0.9)');
          gradient.addColorStop(0.35, 'rgba(255, 170, 120, 0.35)');
          gradient.addColorStop(1, 'rgba(255, 140, 120, 0)');
          context.fillStyle = gradient;
          context.fillRect(0, 0, 128, 128);
        }),
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    ),
  );
  halo.scale.setScalar(270);
  halo.renderOrder = -1;
  halo.frustumCulled = false;

  const clouds: Sprite[] = [];
  const cloudMaterial = keep(
    owned,
    new SpriteMaterial({
      map: paint(owned, 256, 96, (context) => {
        context.fillStyle = 'rgba(255, 196, 214, 0.9)';
        for (const [x, y, size] of [
          [70, 60, 34],
          [118, 46, 42],
          [168, 58, 32],
          [200, 66, 22],
          [44, 70, 20],
        ] as const) {
          context.beginPath();
          context.arc(x, y, size, 0, Math.PI * 2);
          context.fill();
        }
        context.fillRect(44, 66, 160, 26);
      }),
      fog: false,
      depthWrite: false,
      toneMapped: false,
      transparent: true,
      opacity: 0.75,
    }),
  );
  const cloudSpots = [
    [0.9, 0.12, 0.62, 90],
    [0.7, 0.2, -0.3, 120],
    [-0.4, 0.22, 0.85, 110],
    [-0.9, 0.16, -0.2, 140],
    [0.2, 0.3, -0.9, 100],
    [0.95, 0.08, -0.5, 80],
  ] as const;
  for (const [x, y, z, size] of cloudSpots) {
    const cloud = new Sprite(cloudMaterial);
    cloud.scale.set(size * 1.4, size * 0.53, 1);
    cloud.userData.direction = new Vector3(x, y, z).normalize();
    cloud.renderOrder = -1;
    cloud.frustumCulled = false;
    clouds.push(cloud);
  }
  scene.add(dome, halo, disc, ...clouds);
  return {
    follow: (at) => {
      dome.position.copy(at);
      disc.position.copy(at).addScaledVector(SUN_DIRECTION, 600);
      disc.lookAt(at);
      halo.position.copy(disc.position);
      for (const cloud of clouds) cloud.position.copy(at).addScaledVector(cloud.userData.direction as Vector3, 580);
    },
  };
}

export interface Ground {
  update: (time: number) => void;
}

function instanced(
  geometry: BufferGeometry,
  material: Material,
  spots: Matrix4[],
  shadow: { cast: boolean; receive: boolean },
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, Math.max(1, spots.length));
  mesh.count = spots.length;
  for (const [index, matrix] of spots.entries()) mesh.setMatrixAt(index, matrix);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadow.cast;
  mesh.receiveShadow = shadow.receive;
  mesh.computeBoundingSphere();
  return mesh;
}

function at(x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1): Matrix4 {
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, yaw), new Vector3(sx, sy, sz));
}

export function buildGround(owned: Owned, scene: Scene, world: World): Ground {
  const flatPlane = (width: number, depth: number): PlaneGeometry =>
    keepGeometry(owned, new PlaneGeometry(width, depth).rotateX(-Math.PI / 2) as PlaneGeometry);
  const matte = (map: CanvasTexture, color = '#ffffff'): MeshStandardMaterial =>
    keep(owned, new MeshStandardMaterial({ map, color, roughness: 0.95, metalness: 0 }));
  const shadowOnly = { cast: false, receive: true };

  const landWidth = SEA_FROM + 1200;
  const land = new Mesh(
    flatPlane(landWidth, 2400),
    matte(
      paint(
        owned,
        128,
        128,
        (context) => {
          context.fillStyle = '#d9a691';
          context.fillRect(0, 0, 128, 128);
          speckle(context, 128, 128, 500, ['#cf9986', '#e2b4a0'], 2);
        },
        true,
      ),
    ),
  );
  (land.material.map as CanvasTexture).repeat.set(landWidth / 8, 2400 / 8);
  land.position.set(SEA_FROM - landWidth / 2, -0.06, 0);
  land.receiveShadow = true;

  const sidewalk = paint(owned, 256, 256, (context) => {
    context.fillStyle = '#efd3c9';
    context.fillRect(0, 0, 256, 256);
    speckle(context, 256, 256, 900, ['#e6c5ba', '#f6e0d8'], 2);
    context.strokeStyle = 'rgba(150, 105, 110, 0.25)';
    context.lineWidth = 1;
    for (let line = 0; line <= 256; line += 16) {
      context.beginPath();
      context.moveTo(line, 0);
      context.lineTo(line, 256);
      context.moveTo(0, line);
      context.lineTo(256, line);
      context.stroke();
    }
    context.strokeStyle = '#b88f93';
    context.lineWidth = 4;
    context.strokeRect(2, 2, 252, 252);
  });
  const lots: Matrix4[] = [];
  for (let column = 0; column < GRID; column++) {
    for (let row = 0; row < GRID; row++) lots.push(at(-HALF + column * BLOCK + BLOCK / 2, 0, -HALF + row * BLOCK + BLOCK / 2));
  }

  const asphalt = (context: CanvasRenderingContext2D, width: number, height: number): void => {
    context.fillStyle = ASPHALT;
    context.fillRect(0, 0, width, height);
    speckle(context, width, height, width * height * 0.02, ['#655b73', '#4f465d', '#6a5f78'], 2);
  };
  const road = paint(owned, 192, 512, (context) => {
    asphalt(context, 192, 512);
    context.fillStyle = 'rgba(255, 255, 255, 0.85)';
    context.fillRect(7, 0, 3, 512);
    context.fillRect(182, 0, 3, 512);
    for (let x = 18; x < 176; x += 16) {
      context.fillRect(x, 6, 8, 46);
      context.fillRect(x, 460, 8, 46);
    }
    context.fillStyle = '#ffcf5a';
    for (let y = 72; y < 440; y += 64) {
      context.fillRect(92, y, 3, 34);
      context.fillRect(97, y, 3, 34);
    }
  });
  const crossing = paint(owned, 192, 192, (context) => {
    asphalt(context, 192, 192);
  });
  const segments: Matrix4[] = [];
  const crossings: Matrix4[] = [];
  for (const line of world.roads) {
    for (let index = 0; index < GRID; index++) {
      const middle = ((world.roads[index] ?? 0) + (world.roads[index + 1] ?? 0)) / 2;
      segments.push(at(line, 0, middle), at(middle, 0, line, Math.PI / 2));
    }
    for (const other of world.roads) crossings.push(at(line, 0, other));
  }

  const grass = paint(
    owned,
    128,
    128,
    (context) => {
      for (let stripe = 0; stripe < 8; stripe++) {
        context.fillStyle = stripe % 2 === 0 ? '#63c06f' : '#58b466';
        context.fillRect(0, stripe * 16, 128, 16);
      }
      speckle(context, 128, 128, 300, ['#4fa75c', '#73cc7c'], 2);
    },
    true,
  );
  grass.repeat.set(4, 4);
  const parks = world.parks.map((park) =>
    at((park.minX + park.maxX) / 2, 0.04, (park.minZ + park.maxZ) / 2, 0, park.maxX - park.minX, 1, park.maxZ - park.minZ),
  );

  const sand = paint(
    owned,
    128,
    128,
    (context) => {
      context.fillStyle = '#f6d9a8';
      context.fillRect(0, 0, 128, 128);
      speckle(context, 128, 128, 700, ['#ecca93', '#fbe6c0', '#e8c08a'], 2);
    },
    true,
  );
  const beachWidth = SEA_FROM - BEACH_FROM;
  sand.repeat.set(beachWidth / 6, 2400 / 6);
  const beach = new Mesh(flatPlane(beachWidth, 2400), matte(sand));
  beach.position.set(BEACH_FROM + beachWidth / 2, 0, 0);
  beach.receiveShadow = true;

  const water = new Mesh(
    flatPlane(1200, 2400),
    keep(
      owned,
      new MeshStandardMaterial({ color: '#5a78d8', emissive: '#2a2c78', emissiveIntensity: 0.35, roughness: 0.18, metalness: 0.2 }),
    ),
  );
  water.position.set(SEA_FROM + 600, -0.12, 0);
  water.receiveShadow = true;
  const foamMaterial = keep(
    owned,
    new MeshBasicMaterial({
      map: paint(owned, 64, 8, (context) => {
        const gradient = context.createLinearGradient(0, 0, 64, 0);
        gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
        gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.85)');
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        context.fillStyle = gradient;
        context.fillRect(0, 0, 64, 8);
      }),
      transparent: true,
      depthWrite: false,
    }),
  );
  const foam = new Mesh(flatPlane(4, 2400), foamMaterial);
  foam.position.set(SEA_FROM + 1, -0.06, 0);

  const plain = flatPlane(1, 1);
  scene.add(
    land,
    beach,
    water,
    foam,
    instanced(flatPlane(SEGMENT, SEGMENT), matte(sidewalk), lots, shadowOnly),
    instanced(flatPlane(ROAD, SEGMENT), matte(road), segments, shadowOnly),
    instanced(flatPlane(ROAD, ROAD), matte(crossing), crossings, shadowOnly),
  );
  if (parks.length > 0) scene.add(instanced(plain, matte(grass), parks, shadowOnly));
  return {
    update: (time) => {
      foam.position.x = SEA_FROM + 1.2 + Math.sin(time * 0.7) * 1.1;
      foamMaterial.opacity = 0.65 + Math.sin(time * 0.7 + 1.2) * 0.25;
      water.position.y = -0.12 + Math.sin(time * 0.5) * 0.03;
    },
  };
}

export function buildBuildings(owned: Owned, scene: Scene, world: World): void {
  const lit = ['#ffd08a', '#ffe3a8', '#ff9fd0', '#9fe8ff'];
  const wall = paint(
    owned,
    512,
    448,
    (context) => {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, 512, 448);
      for (let row = 0; row < 4; row++) {
        context.fillStyle = '#ece4ee';
        context.fillRect(0, row * 112 + 100, 512, 12);
        for (let column = 0; column < 4; column++) {
          const left = column * 128 + 20;
          const top = row * 112 + 18;
          const gradient = context.createLinearGradient(0, top, 0, top + 70);
          gradient.addColorStop(0, '#3e3a78');
          gradient.addColorStop(1, '#c77a9e');
          context.fillStyle = gradient;
          context.fillRect(left, top, 88, 70);
          context.fillStyle = 'rgba(255, 255, 255, 0.35)';
          context.fillRect(left + 43, top, 3, 70);
        }
      }
    },
    true,
  );
  const glow = paint(
    owned,
    512,
    448,
    (context) => {
      context.fillStyle = '#000000';
      context.fillRect(0, 0, 512, 448);
      for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 4; column++) {
          if (Math.random() > 0.38) continue;
          context.fillStyle = lit[(row * 4 + column) % lit.length] ?? '#ffd08a';
          context.globalAlpha = 0.55 + Math.random() * 0.45;
          context.fillRect(column * 128 + 20, row * 112 + 18, 88, 70);
        }
      }
      context.globalAlpha = 1;
    },
    true,
  );
  const material = keep(
    owned,
    new MeshStandardMaterial({ map: wall, emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.82 }),
  );
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      #ifdef USE_MAP
        vec3 citySize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        float cityShift = floor(fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.071) * 4.0) * 0.25;
        vMapUv = abs(normal.y) > 0.5 ? vec2(0.005, 0.005) : uv * vec2(abs(normal.x) > 0.5 ? citySize.z : citySize.x, citySize.y) / vec2(16.0, 14.0) + vec2(cityShift, 0.0);
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv = vMapUv;
        #endif
      #endif`,
    );
  };
  const box = keepGeometry(owned, new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const spots = world.buildings.map((building) =>
    at(
      (building.minX + building.maxX) / 2,
      0,
      (building.minZ + building.maxZ) / 2,
      0,
      building.maxX - building.minX,
      building.height,
      building.maxZ - building.minZ,
    ),
  );
  const buildings = instanced(box, material, spots, { cast: true, receive: true });
  for (const [index, building] of world.buildings.entries()) buildings.setColorAt(index, new Color(building.color));
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;

  const neonColors = ['#ff4fd8', '#3ff2ff', '#ffb03b', '#b56bff', '#ff5a7a'];
  const trims: Matrix4[] = [];
  const trimColors: Color[] = [];
  for (const [index, building] of world.buildings.entries()) {
    if (index % 3 === 1) continue;
    const width = building.maxX - building.minX + 0.3;
    const depth = building.maxZ - building.minZ + 0.3;
    trims.push(at((building.minX + building.maxX) / 2, building.height - 1.2, (building.minZ + building.maxZ) / 2, 0, width, 0.35, depth));
    trimColors.push(new Color(neonColors[index % neonColors.length]));
  }
  const neon = instanced(box, keep(owned, new MeshBasicMaterial({ toneMapped: false })), trims, { cast: false, receive: false });
  for (const [index, color] of trimColors.entries()) neon.setColorAt(index, color);
  if (neon.instanceColor) neon.instanceColor.needsUpdate = true;
  scene.add(buildings, neon);
}

export function buildPalms(owned: Owned, scene: Scene, palms: Spot[]): void {
  const trunk = keepGeometry(owned, new CylinderGeometry(0.16, 0.28, 1, 7, 6).translate(0, 0.5, 0));
  const position = trunk.getAttribute('position');
  for (let index = 0; index < position.count; index++) position.setX(index, position.getX(index) + position.getY(index) ** 2 * 0.9);
  trunk.computeVertexNormals();
  const leaves: BufferGeometry[] = [];
  for (let leaf = 0; leaf < 8; leaf++) {
    const blade = new ConeGeometry(0.42, 3.2, 4)
      .rotateX(Math.PI / 2)
      .translate(0, 0, 1.6)
      .scale(1, 0.14, 1);
    leaves.push(placed(blade, 0, 0, 0, 0.42 + (leaf % 2) * 0.25, (leaf / 8) * Math.PI * 2));
  }
  leaves.push(new SphereGeometry(0.3, 8, 6).translate(0, -0.15, 0));
  const crown = merged(owned, leaves);
  crown.computeVertexNormals();
  const bark = keep(owned, new MeshStandardMaterial({ color: '#9c6b4e', roughness: 0.9, flatShading: true }));
  const leaf = keep(owned, new MeshStandardMaterial({ color: '#ffffff', emissive: '#1f5a36', roughness: 0.75, flatShading: true }));
  const trunks: Matrix4[] = [];
  const crowns: Matrix4[] = [];
  for (const [index, palm] of palms.entries()) {
    const height = 6 + ((index * 7919) % 100) / 30;
    trunks.push(at(palm.x, 0, palm.z, palm.yaw, 1, height, 1));
    crowns.push(at(palm.x + Math.cos(palm.yaw) * 0.9, height, palm.z - Math.sin(palm.yaw) * 0.9, palm.yaw * 3));
  }
  const crownMesh = instanced(crown, leaf, crowns, { cast: false, receive: false });
  const greens = ['#3fae6a', '#2f9a5f', '#55bd72', '#3a9e78'];
  for (let index = 0; index < crowns.length; index++) crownMesh.setColorAt(index, new Color(greens[index % greens.length]));
  if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
  scene.add(instanced(trunk, bark, trunks, { cast: false, receive: false }), crownMesh);
}

export function buildLamps(owned: Owned, scene: Scene, lamps: Spot[]): void {
  const pole = merged(owned, [
    new CylinderGeometry(0.09, 0.13, 6.6, 6).translate(0, 3.3, 0),
    new BoxGeometry(0.1, 0.1, 1.7).translate(0, 6.5, -0.8),
  ]);
  const head = keepGeometry(owned, new BoxGeometry(0.42, 0.16, 0.7).translate(0, 6.4, -1.55));
  const spots = lamps.map((lamp) => at(lamp.x, 0, lamp.z, lamp.yaw));
  scene.add(
    instanced(pole, keep(owned, new MeshStandardMaterial({ color: '#3b3349', roughness: 0.5, metalness: 0.3 })), spots, {
      cast: false,
      receive: false,
    }),
    instanced(head, keep(owned, new MeshBasicMaterial({ color: '#ffe2a6', toneMapped: false })), spots, { cast: false, receive: false }),
  );
}

export interface CarMeshes {
  place: (index: number, x: number, z: number, yaw: number, lean: number) => void;
  commit: () => void;
}

export function buildCars(owned: Owned, scene: Scene, cars: CarSpawn[]): CarMeshes {
  const body = merged(owned, [
    new RoundedBoxGeometry(2.0, 0.66, 4.2, 3, 0.22).translate(0, 0.62, 0),
    new RoundedBoxGeometry(1.94, 0.3, 1.3, 2, 0.12).translate(0, 0.98, -1.42),
    new RoundedBoxGeometry(1.94, 0.3, 1.0, 2, 0.12).translate(0, 0.98, 1.55),
    new BoxGeometry(0.14, 0.3, 1.8).translate(-0.93, 0.98, 0.1),
    new BoxGeometry(0.14, 0.3, 1.8).translate(0.93, 0.98, 0.1),
  ]);
  const dark = merged(owned, [
    ...[-1, 1].flatMap((side) =>
      [-1.35, 1.35].map((along) => new CylinderGeometry(0.4, 0.4, 0.34, 14).rotateZ(Math.PI / 2).translate(side * 0.92, 0.4, along)),
    ),
    new BoxGeometry(0.62, 0.62, 0.42).translate(-0.45, 1.0, 0.62),
    new BoxGeometry(0.62, 0.62, 0.42).translate(0.45, 1.0, 0.62),
    new BoxGeometry(2.06, 0.18, 0.22).translate(0, 0.42, -2.12),
    new BoxGeometry(2.06, 0.18, 0.22).translate(0, 0.42, 2.12),
    new TorusGeometry(0.17, 0.035, 6, 16).translate(-0.45, 1.22, -0.42),
  ]);
  const head = merged(owned, [
    new BoxGeometry(0.42, 0.16, 0.06).translate(-0.6, 0.78, -2.12),
    new BoxGeometry(0.42, 0.16, 0.06).translate(0.6, 0.78, -2.12),
  ]);
  const tail = merged(owned, [
    new BoxGeometry(0.42, 0.16, 0.06).translate(-0.6, 0.8, 2.12),
    new BoxGeometry(0.42, 0.16, 0.06).translate(0.6, 0.8, 2.12),
  ]);
  const glass = keepGeometry(owned, new BoxGeometry(1.82, 0.55, 0.05).rotateX(-0.45).translate(0, 1.36, -0.72));
  const count = cars.length;
  const make = (geometry: BufferGeometry, material: Material, cast: boolean): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, Math.max(1, count));
    mesh.count = count;
    mesh.castShadow = cast;
    mesh.frustumCulled = false;
    return mesh;
  };
  const parts = [
    make(body, keep(owned, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.32, metalness: 0.15 })), true),
    make(dark, keep(owned, new MeshStandardMaterial({ color: '#2d2836', roughness: 0.7 })), true),
    make(head, keep(owned, new MeshBasicMaterial({ color: '#fff4cf', toneMapped: false })), false),
    make(tail, keep(owned, new MeshBasicMaterial({ color: '#ff3d6e', toneMapped: false })), false),
    make(glass, keep(owned, new MeshStandardMaterial({ color: '#c9ecff', transparent: true, opacity: 0.45, roughness: 0.1 })), false),
  ];
  for (const [index, car] of cars.entries()) parts[0]?.setColorAt(index, new Color(car.color));
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const lean = new Quaternion();
  const scale = new Vector3(1, 1, 1);
  const spot = new Vector3();
  const forwardAxis = new Vector3(0, 0, 1);
  scene.add(...parts);
  return {
    place: (index, x, z, yaw, tilt) => {
      turn.setFromAxisAngle(up, yaw).multiply(lean.setFromAxisAngle(forwardAxis, tilt));
      matrix.compose(spot.set(x, 0, z), turn, scale);
      for (const part of parts) part.setMatrixAt(index, matrix);
    },
    commit: () => {
      for (const part of parts) part.instanceMatrix.needsUpdate = true;
      if (parts[0]?.instanceColor) parts[0].instanceColor.needsUpdate = true;
    },
  };
}

export interface GunAssets {
  pistol: BufferGeometry;
  rifle: BufferGeometry;
  material: MeshStandardMaterial;
  flash: SpriteMaterial;
  star: SpriteMaterial;
  puff: CanvasTexture;
}

export function buildGunAssets(owned: Owned): GunAssets {
  const pistol = merged(owned, [
    tinted(new BoxGeometry(0.1, 0.36, 0.13).translate(0, -0.5, -0.03), '#ffb000'),
    tinted(new CylinderGeometry(0.035, 0.035, 0.08, 8).translate(0, -0.7, -0.03), '#3a3346'),
    tinted(new BoxGeometry(0.08, 0.1, 0.2).translate(0, -0.37, 0.1), '#3a3346'),
    tinted(new BoxGeometry(0.11, 0.06, 0.04).translate(0, -0.56, -0.11), '#ff4f8b'),
  ]);
  const rifle = merged(owned, [
    tinted(new BoxGeometry(0.11, 0.72, 0.15).translate(0, -0.58, -0.03), '#14c3b0'),
    tinted(new CylinderGeometry(0.04, 0.04, 0.12, 8).translate(0, -1.0, -0.03), '#3a3346'),
    tinted(new BoxGeometry(0.08, 0.1, 0.2).translate(0, -0.4, 0.1), '#3a3346'),
    tinted(new BoxGeometry(0.07, 0.12, 0.24).translate(0, -0.6, 0.16), '#7b5cff'),
    tinted(new BoxGeometry(0.1, 0.26, 0.16).translate(0, -0.12, 0.0), '#7b5cff'),
    tinted(new BoxGeometry(0.05, 0.16, 0.06).translate(0, -0.66, -0.14), '#ffb000'),
  ]);
  const material = keep(owned, new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }));
  const flash = keep(
    owned,
    new SpriteMaterial({
      map: paint(owned, 64, 64, (context) => {
        context.translate(32, 32);
        context.fillStyle = '#fff1a8';
        context.beginPath();
        for (let point = 0; point < 16; point++) {
          const radius = point % 2 === 0 ? 30 : 12;
          const angle = (point / 16) * Math.PI * 2;
          context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
        }
        context.fill();
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(0, 0, 9, 0, Math.PI * 2);
        context.fill();
      }),
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const star = keep(
    owned,
    new SpriteMaterial({
      map: paint(owned, 64, 64, (context) => {
        context.translate(32, 32);
        context.fillStyle = '#ffd23f';
        context.strokeStyle = '#ffffff';
        context.lineWidth = 4;
        context.beginPath();
        for (let point = 0; point < 10; point++) {
          const radius = point % 2 === 0 ? 28 : 12;
          const angle = (point / 10) * Math.PI * 2 - Math.PI / 2;
          context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
        }
        context.closePath();
        context.stroke();
        context.fill();
      }),
      depthWrite: false,
    }),
  );
  const puff = paint(owned, 64, 64, (context) => {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.55, 'rgba(255, 255, 255, 0.7)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  });
  return { pistol, rifle, material, flash, star, puff };
}

export interface Gear {
  pistol: Mesh;
  rifle: Mesh;
  flash: Sprite;
  stars: Group;
  barBack: Sprite;
  barFill: Sprite;
  barMaterial: SpriteMaterial;
}

export function dressBean(owned: Owned, assets: GunAssets, rig: BeanRig, withBar: boolean): Gear {
  const hand = rig.arms[1];
  const pistol = new Mesh(assets.pistol, assets.material);
  const rifle = new Mesh(assets.rifle, assets.material);
  pistol.castShadow = true;
  rifle.castShadow = true;
  rifle.visible = false;
  const flash = new Sprite(assets.flash);
  flash.scale.setScalar(0.55);
  flash.visible = false;
  hand.add(pistol, rifle, flash);
  const stars = new Group();
  for (let index = 0; index < 3; index++) {
    const star = new Sprite(assets.star);
    star.scale.setScalar(0.28);
    const angle = (index / 3) * Math.PI * 2;
    star.position.set(Math.cos(angle) * 0.45, 0, Math.sin(angle) * 0.45);
    stars.add(star);
  }
  stars.visible = false;
  const barMaterial = keep(owned, new SpriteMaterial({ color: '#34c759', depthWrite: false, toneMapped: false }));
  const barBack = new Sprite(keep(owned, new SpriteMaterial({ color: '#2b2436', depthWrite: false, transparent: true, opacity: 0.7 })));
  const barFill = new Sprite(barMaterial);
  barBack.scale.set(1.1, 0.13, 1);
  barFill.scale.set(1.0, 0.07, 1);
  barBack.position.y = 2.12;
  barFill.position.y = 2.12;
  barBack.visible = false;
  barFill.visible = false;
  if (withBar) rig.root.add(barBack, barFill);
  return { pistol, rifle, flash, stars, barBack, barFill, barMaterial };
}

export function showHealth(gear: Gear, hp: number): void {
  const visible = hp > 0 && hp < 100;
  gear.barBack.visible = visible;
  gear.barFill.visible = visible;
  if (!visible) return;
  const part = Math.max(0.02, hp / 100);
  gear.barFill.scale.x = 1.0 * part;
  gear.barFill.center.x = 0.5 / part;
  gear.barMaterial.color.set(hp > 60 ? '#34c759' : hp > 30 ? '#ffb000' : '#e5484d');
}

export interface Pickups {
  update: (time: number, available: (index: number) => boolean) => void;
}

export function buildPickups(owned: Owned, scene: Scene, spots: Spot[], assets: GunAssets): Pickups {
  const ringGeometry = keepGeometry(owned, new TorusGeometry(0.85, 0.07, 8, 40).rotateX(Math.PI / 2));
  const ringMaterial = keep(owned, new MeshBasicMaterial({ color: '#3ff2ff', toneMapped: false }));
  const items = spots.map((spot) => {
    const group = new Group();
    const gun = new Mesh(assets.rifle, assets.material);
    gun.rotation.x = Math.PI / 2;
    gun.position.z = -0.55;
    gun.scale.setScalar(1.6);
    const spinner = new Group();
    spinner.add(gun);
    spinner.position.y = 1.1;
    const ring = new Mesh(ringGeometry, ringMaterial);
    ring.position.y = 0.06;
    group.add(spinner, ring);
    group.position.set(spot.x, 0, spot.z);
    scene.add(group);
    return { group, spinner };
  });
  return {
    update: (time, available) => {
      for (const [index, item] of items.entries()) {
        item.group.visible = available(index);
        item.spinner.rotation.y = time * 1.6;
        item.spinner.position.y = 1.1 + Math.sin(time * 2.4 + index) * 0.15;
      }
    },
  };
}

export interface Effects {
  tracer: (from: Vector3, to: Vector3) => void;
  puff: (where: Vector3, color: string, size: number) => void;
  update: (dt: number) => void;
}

export function buildEffects(owned: Owned, scene: Scene, assets: GunAssets): Effects {
  const tracerGeometry = keepGeometry(owned, new CylinderGeometry(0.03, 0.03, 1, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5));
  const tracerMaterial = keep(
    owned,
    new MeshBasicMaterial({
      color: '#fff0a0',
      transparent: true,
      opacity: 0.9,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const tracers = Array.from({ length: 24 }, () => {
    const mesh = new Mesh(tracerGeometry, tracerMaterial);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, life: 0 };
  });
  const puffs = Array.from({ length: 32 }, () => {
    const material = keep(owned, new SpriteMaterial({ map: assets.puff, transparent: true, depthWrite: false }));
    const sprite = new Sprite(material);
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, material, life: 0, size: 1 };
  });
  let nextTracer = 0;
  let nextPuff = 0;
  return {
    tracer: (from, to) => {
      const item = tracers[nextTracer % tracers.length];
      nextTracer += 1;
      if (!item) return;
      item.mesh.position.copy(from);
      item.mesh.lookAt(to);
      item.mesh.scale.set(1, 1, Math.max(0.1, from.distanceTo(to)));
      item.mesh.visible = true;
      item.life = 0.09;
    },
    puff: (where, color, size) => {
      const item = puffs[nextPuff % puffs.length];
      nextPuff += 1;
      if (!item) return;
      item.sprite.position.copy(where);
      item.material.color.set(color);
      item.material.opacity = 1;
      item.size = size;
      item.sprite.scale.setScalar(size * 0.4);
      item.sprite.visible = true;
      item.life = 0.35;
    },
    update: (dt) => {
      for (const item of tracers) {
        if (item.life <= 0) continue;
        item.life -= dt;
        const width = Math.max(0, item.life / 0.09);
        item.mesh.scale.x = width;
        item.mesh.scale.y = width;
        if (item.life <= 0) item.mesh.visible = false;
      }
      for (const item of puffs) {
        if (item.life <= 0) continue;
        item.life -= dt;
        const progress = 1 - Math.max(0, item.life) / 0.35;
        item.sprite.scale.setScalar(item.size * (0.4 + progress * 0.9));
        item.material.opacity = 1 - progress;
        if (item.life <= 0) item.sprite.visible = false;
      }
    },
  };
}

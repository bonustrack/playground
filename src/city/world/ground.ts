import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  type Texture,
} from 'three';
import type { Owned } from '../../race/visuals';
import type { GameContext } from '../core/types';
import { keep, keepGeometry, merged } from '../render/geometry';
import { NOISE_GLSL, worldLook } from '../render/materials';
import { shared } from '../render/uniforms';
import { BEACH_FROM, BLOCK, CURB_HEIGHT, GRID, HALF, LANE_OFFSET, ROAD, SEA_FROM, seaFloor, SIDEWALK, WADE_TO } from './layout';

export interface GroundTextures {
  asphalt: Texture | null;
  asphaltNormal: Texture | null;
  concrete: Texture | null;
  concreteNormal: Texture | null;
  grass: Texture | null;
  grassNormal: Texture | null;
  sand: Texture | null;
  sandNormal: Texture | null;
}

function flat(width: number, depth: number, x: number, y: number, z: number): BufferGeometry {
  return new PlaneGeometry(width, depth).rotateX(-Math.PI / 2).translate(x, y, z);
}

const CURB_WIDTH = 0.3;
const CURB_TEXEL = 1 / 1.4;

function curbPiece(width: number, depth: number, x: number, z: number): BufferGeometry {
  const box = new BoxGeometry(width, CURB_HEIGHT, depth).translate(x, CURB_HEIGHT / 2, z);
  const position = box.getAttribute('position');
  const normal = box.getAttribute('normal');
  const uv = box.getAttribute('uv');
  for (let index = 0; index < position.count; index++) {
    const px = position.getX(index);
    const py = position.getY(index);
    const pz = position.getZ(index);
    if (Math.abs(normal.getY(index)) > 0.5) uv.setXY(index, px * CURB_TEXEL, pz * CURB_TEXEL);
    else if (Math.abs(normal.getX(index)) > 0.5) uv.setXY(index, pz * CURB_TEXEL, py * CURB_TEXEL);
    else uv.setXY(index, px * CURB_TEXEL, py * CURB_TEXEL);
  }
  return box;
}

function stripe(parts: BufferGeometry[], color: Color, x0: number, z0: number, x1: number, z1: number, width: number, y = 0.012): void {
  const length = Math.hypot(x1 - x0, z1 - z0);
  if (length < 0.01) return;
  const plane = new PlaneGeometry(width, length).rotateX(-Math.PI / 2);
  plane.rotateY(Math.atan2(x1 - x0, z1 - z0));
  plane.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const flatPlane = plane.toNonIndexed();
  plane.dispose();
  const count = flatPlane.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) colors.set([color.r, color.g, color.b], index * 3);
  flatPlane.setAttribute('color', new BufferAttribute(colors, 3));
  parts.push(flatPlane);
}

function dashed(
  parts: BufferGeometry[],
  color: Color,
  alongX: boolean,
  line: number,
  offset: number,
  from: number,
  to: number,
  dash: number,
  gap: number,
  width: number,
): void {
  for (let at = from; at + dash <= to; at += dash + gap) {
    if (alongX) stripe(parts, color, at, line + offset, at + dash, line + offset, width);
    else stripe(parts, color, line + offset, at, line + offset, at + dash, width);
  }
}

export function buildGround(ctx: GameContext, textures: GroundTextures): { update: (time: number) => void } {
  const { owned } = ctx;
  const { scene } = ctx.three;
  const roads = ctx.world.layout.roads;
  const edge = HALF + ROAD / 2;
  const segment = BLOCK - ROAD;

  const asphalt = keep(
    owned,
    worldLook(
      new MeshStandardMaterial({
        color: '#9a9a9a',
        map: textures.asphalt,
        normalMap: textures.asphaltNormal,
        roughness: 0.93,
        metalness: 0,
      }),
      { uvScale: 1 / 7, macro: 0.18 },
    ),
  );
  asphalt.normalScale.set(0.9, 0.9);
  const roadParts: BufferGeometry[] = [];
  for (const line of roads) {
    roadParts.push(flat(ROAD, edge * 2, line, 0, 0));
    for (let index = 0; index < GRID; index++) {
      const middle = ((roads[index] ?? 0) + (roads[index + 1] ?? 0)) / 2;
      roadParts.push(flat(segment, ROAD, middle, 0, line));
    }
  }
  const roadMesh = new Mesh(merged(owned, roadParts), asphalt);
  roadMesh.receiveShadow = true;

  const sidewalk = keep(
    owned,
    worldLook(
      new MeshStandardMaterial({
        color: '#d6d2cb',
        map: textures.concrete,
        normalMap: textures.concreteNormal,
        roughness: 0.88,
        metalness: 0,
      }),
      { uvScale: 1 / 3.2, macro: 0.12, joints: { size: 1.5, width: 0.025, depth: 0.32 } },
    ),
  );
  const curbMaterial = keep(
    owned,
    new MeshStandardMaterial({ color: '#cbc6bd', map: textures.concrete, normalMap: textures.concreteNormal, roughness: 0.82 }),
  );
  const blockParts: BufferGeometry[] = [];
  const curbParts: BufferGeometry[] = [];
  const inner = segment - CURB_WIDTH * 2;
  const outer = segment + 0.02;
  for (let column = 0; column < GRID; column++) {
    for (let row = 0; row < GRID; row++) {
      const cx = -HALF + column * BLOCK + BLOCK / 2;
      const cz = -HALF + row * BLOCK + BLOCK / 2;
      blockParts.push(flat(inner, inner, cx, CURB_HEIGHT, cz));
      const reach = (outer - CURB_WIDTH - 0.01) / 2;
      curbParts.push(
        curbPiece(outer, CURB_WIDTH + 0.01, cx, cz - reach),
        curbPiece(outer, CURB_WIDTH + 0.01, cx, cz + reach),
        curbPiece(CURB_WIDTH + 0.01, inner, cx - reach, cz),
        curbPiece(CURB_WIDTH + 0.01, inner, cx + reach, cz),
      );
    }
  }
  const blocks = new Mesh(merged(owned, blockParts), sidewalk);
  blocks.receiveShadow = true;
  const curbs = new Mesh(merged(owned, curbParts), curbMaterial);
  curbs.receiveShadow = true;

  const grassMaterial = keep(
    owned,
    worldLook(
      new MeshStandardMaterial({ color: '#d4dcc8', map: textures.grass, normalMap: textures.grassNormal, roughness: 0.96, metalness: 0 }),
      { uvScale: 1 / 4.5, macro: 0.22 },
    ),
  );
  const parkParts = ctx.world.layout.parks.map((park) =>
    flat(park.maxX - park.minX, park.maxZ - park.minZ, (park.minX + park.maxX) / 2, CURB_HEIGHT + 0.006, (park.minZ + park.maxZ) / 2),
  );
  const outskirts = [
    flat(1600, 1200, -edge - 800, -0.02, 0),
    flat(edge * 2, 800, 0, -0.02, -edge - 400),
    flat(edge * 2, 800, 0, -0.02, edge + 400),
  ];
  const lawn = new Mesh(merged(owned, [...parkParts, ...outskirts]), grassMaterial);
  lawn.receiveShadow = true;

  const sandMaterial = keep(
    owned,
    worldLook(
      new MeshStandardMaterial({ color: '#f2eadb', map: textures.sand, normalMap: textures.sandNormal, roughness: 0.97, metalness: 0 }),
      { uvScale: 1 / 5, macro: 0.1 },
    ),
  );
  const beachWidth = SEA_FROM - BEACH_FROM + 1.5;
  const beach = new Mesh(keepGeometry(owned, flat(beachWidth, 2400, BEACH_FROM + beachWidth / 2, -0.01, 0)), sandMaterial);
  beach.receiveShadow = true;
  const seabedMaterial = keep(
    owned,
    worldLook(new MeshStandardMaterial({ color: '#b9a98a', map: textures.sand, roughness: 1, metalness: 0 }), {
      uvScale: 1 / 6,
      macro: 0.25,
    }),
  );
  const seabedGeometry = new PlaneGeometry(80, 2400, 40, 1).rotateX(-Math.PI / 2).translate(SEA_FROM + 40.5, 0, 0);
  const bed = seabedGeometry.getAttribute('position');
  for (let index = 0; index < bed.count; index++) bed.setY(index, seaFloor(bed.getX(index)) - 0.02);
  seabedGeometry.computeVertexNormals();
  const seabed = new Mesh(keepGeometry(owned, seabedGeometry), seabedMaterial);
  seabed.receiveShadow = true;
  const buoys = buildBuoys(owned);
  const promenade = new Mesh(
    keepGeometry(owned, flat(SIDEWALK + 0.6, edge * 2 + 40, BEACH_FROM + (SIDEWALK + 0.6) / 2, 0.004, 0)),
    sidewalk,
  );
  promenade.receiveShadow = true;

  const water = keep(owned, new MeshStandardMaterial({ color: '#1f5d73', roughness: 0.08, metalness: 0, transparent: true, opacity: 1 }));
  water.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uNight = shared.uNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSea;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSea = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSea;\nuniform float uTime;\nuniform float uNight;\n${NOISE_GLSL}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float seaShore = clamp((vSea.x - ${SEA_FROM.toFixed(1)}) / 55.0, 0.0, 1.0);
        vec3 seaShallow = vec3(0.16, 0.52, 0.5);
        vec3 seaDeep = vec3(0.03, 0.17, 0.27);
        diffuseColor.rgb = mix(seaShallow, seaDeep, sqrt(seaShore)) * mix(1.0, 0.35, uNight);
        float seaFoam = smoothstep(2.4, 0.0, vSea.x - ${SEA_FROM.toFixed(1)} - 0.6 - sin(uTime * 0.7 + vSea.z * 0.05) * 0.9);
        seaFoam *= 0.55 + 0.45 * cityNoise(vSea.xz * vec2(0.6, 0.25) + uTime * 0.3);
        seaFoam *= 1.0 - smoothstep(60.0, 200.0, length(vViewPosition));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92), seaFoam * 0.85);
        diffuseColor.a = mix(0.62, 0.97, smoothstep(0.0, 0.6, seaShore)) + seaFoam * 0.3;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 seaP = vSea.xz;
        float seaT = uTime;
        float seaE = 0.25;
        float seaH0 = cityNoise(seaP * 0.18 + vec2(seaT * 0.22, seaT * 0.08)) + 0.5 * cityNoise(seaP * 0.47 - vec2(seaT * 0.3, -seaT * 0.16)) + 0.25 * cityNoise(seaP * 1.1 + seaT * 0.45);
        float seaHx = cityNoise((seaP + vec2(seaE, 0.0)) * 0.18 + vec2(seaT * 0.22, seaT * 0.08)) + 0.5 * cityNoise((seaP + vec2(seaE, 0.0)) * 0.47 - vec2(seaT * 0.3, -seaT * 0.16)) + 0.25 * cityNoise((seaP + vec2(seaE, 0.0)) * 1.1 + seaT * 0.45);
        float seaHz = cityNoise((seaP + vec2(0.0, seaE)) * 0.18 + vec2(seaT * 0.22, seaT * 0.08)) + 0.5 * cityNoise((seaP + vec2(0.0, seaE)) * 0.47 - vec2(seaT * 0.3, -seaT * 0.16)) + 0.25 * cityNoise((seaP + vec2(0.0, seaE)) * 1.1 + seaT * 0.45);
        float seaFade = 1.0 - smoothstep(12.0, 150.0, length(vViewPosition));
        vec3 seaNormal = normalize(vec3(-(seaHx - seaH0) / seaE * 0.22 * seaFade, 1.0, -(seaHz - seaH0) / seaE * 0.22 * seaFade));
        normal = normalize((viewMatrix * vec4(seaNormal, 0.0)).xyz);`,
      );
  };
  water.customProgramCacheKey = () => 'city-sea';
  const sea = new Mesh(keepGeometry(owned, flat(2400, 2400, SEA_FROM + 1200 - 1, -0.08, 0)), water);
  sea.receiveShadow = true;

  const markings = buildMarkings(owned, roads, textures.concrete);
  scene.add(roadMesh, blocks, curbs, lawn, beach, seabed, promenade, sea, markings, buoys);
  return {
    update: (time) => {
      sea.position.y = -0.08 + Math.sin(time * 0.5) * 0.025;
      buoys.position.y = Math.sin(time * 0.9) * 0.05;
      buoys.rotation.z = Math.sin(time * 0.7) * 0.004;
    },
  };
}

function buildBuoys(owned: Owned): InstancedMesh {
  const geometry = merged(owned, [
    new SphereGeometry(0.26, 14, 10).scale(1, 0.85, 1),
    new CylinderGeometry(0.035, 0.035, 0.5, 6).translate(0, 0.38, 0),
  ]);
  const material = keep(owned, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, metalness: 0 }));
  const span = HALF + 120;
  const count = Math.floor((span * 2) / 3.2);
  const mesh = new InstancedMesh(geometry, material, count);
  const matrix = new Matrix4();
  const color = new Color();
  for (let index = 0; index < count; index++) {
    matrix.makeTranslation(WADE_TO + 0.7, -0.08, -span + index * 3.2);
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, color.set(index % 2 === 0 ? '#f2f0ea' : '#e2412f'));
  }
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function buildMarkings(owned: Owned, roads: number[], wear: Texture | null): Mesh {
  const white = new Color('#f4f2ea');
  const yellow = new Color('#e8b53a');
  const parts: BufferGeometry[] = [];
  for (const line of roads) {
    for (let index = 0; index < GRID; index++) {
      const start = (roads[index] ?? 0) + ROAD / 2 + 3.6;
      const end = (roads[index + 1] ?? 0) - ROAD / 2 - 3.6;
      for (const alongX of [true, false]) {
        const put = (offset: number, from: number, to: number, width: number, color: Color): void => {
          if (alongX) stripe(parts, color, from, line + offset, to, line + offset, width);
          else stripe(parts, color, line + offset, from, line + offset, to, width);
        };
        put(-0.11, start, end, 0.11, yellow);
        put(0.11, start, end, 0.11, yellow);
        put(-ROAD / 2 + 0.35, start - 3.2, end + 3.2, 0.12, white);
        put(ROAD / 2 - 0.35, start - 3.2, end + 3.2, 0.12, white);
        dashed(parts, white, alongX, line, -LANE_OFFSET + 1.4, start, end, 3, 6, 0.1);
        dashed(parts, white, alongX, line, LANE_OFFSET - 1.4, start, end, 3, 6, 0.1);
      }
    }
    for (const other of roads) {
      for (const side of [-1, 1]) {
        const crossAt = side * (ROAD / 2 + 1.6);
        for (let bar = -ROAD / 2 + 0.7; bar <= ROAD / 2 - 0.5; bar += 1.0) {
          stripe(parts, white, line + bar, other + crossAt - 1.3, line + bar, other + crossAt + 1.3, 0.55);
          stripe(parts, white, other + crossAt - 1.3, line + bar, other + crossAt + 1.3, line + bar, 0.55);
        }
        const stopAt = side * (ROAD / 2 + 3.3);
        stripe(
          parts,
          white,
          line + side * ROAD * 0.25 - ROAD * 0.24,
          other + stopAt,
          line + side * ROAD * 0.25 + ROAD * 0.24,
          other + stopAt,
          0.4,
        );
        stripe(
          parts,
          white,
          other + stopAt,
          line - side * ROAD * 0.25 - ROAD * 0.24,
          other + stopAt,
          line - side * ROAD * 0.25 + ROAD * 0.24,
          0.4,
        );
      }
    }
  }
  const material = keep(
    owned,
    worldLook(
      new MeshStandardMaterial({
        vertexColors: true,
        map: wear,
        roughness: 0.72,
        metalness: 0,
        transparent: true,
        opacity: 0.9,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        depthWrite: false,
      }),
      { uvScale: 1 / 2.5, macro: 0.25 },
    ),
  );
  const mesh = new Mesh(merged(owned, parts), material);
  mesh.receiveShadow = true;
  mesh.renderOrder = -3;
  return mesh;
}

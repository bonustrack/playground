import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  Vector4,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import { seededRandom } from '../core/math';
import type { GameContext } from '../core/types';
import { at, chunked, chunkSize, keep, keepGeometry, merged } from '../render/geometry';
import { glowMaterial, NOISE_GLSL, worldLook } from '../render/materials';
import { shared } from '../render/uniforms';
import { FLOOR_HEIGHT, type FacadeStyle } from './layout';

export interface FacadeTextures {
  facades: Record<FacadeStyle, Texture | null>;
  shops: Record<FacadeStyle, Texture | null>;
  roof: Texture | null;
}

const GLASS: Record<FacadeStyle, [number, number, number, number]> = {
  deco: [0.195, 0.297, 0.8, 0.717],
  glass: [0.024, 0.193, 0.975, 0.978],
  brick: [0.342, 0.189, 0.654, 0.785],
  condo: [0.135, 0.082, 0.863, 0.814],
  stone: [0.295, 0.175, 0.703, 0.855],
};
const SHOP_GLASS: [number, number, number, number] = [0.06, 0.145, 0.94, 0.8];
const ROUGHNESS: Record<FacadeStyle, number> = { deco: 0.82, glass: 0.35, brick: 0.9, condo: 0.78, stone: 0.86 };
const NEON = ['#ff3d9a', '#2ee6ff', '#ffb13b', '#b26bff', '#ff5a6e', '#59ff9b'];
const AWNINGS = ['#1f6f63', '#b8322f', '#1d3d6b', '#d98b2b', '#e9e4da', '#3e3a36', '#7d2b4f'];

function facadeMaterial(style: FacadeStyle, map: Texture | null, shop: Texture | null): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, roughness: ROUGHNESS[style], metalness: 0 });
  const glass = GLASS[style];
  const uniforms = {
    uShopMap: { value: shop ?? map },
    uGlass: { value: new Vector4(...glass) },
    uShopGlass: { value: new Vector4(...SHOP_GLASS) },
    uFloor: { value: FLOOR_HEIGHT[style] },
    uBay: { value: FLOOR_HEIGHT[style] * (style === 'glass' ? 0.9 : 1) },
    uTower: { value: style === 'glass' ? 1 : 0 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      uNight: shared.uNight,
      uWindowGlow: shared.uWindowGlow,
      uDaylight: shared.uDaylight,
      uTime: shared.uTime,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aInfo;
        uniform float uFloor;
        uniform float uBay;
        varying vec2 vFacade;
        varying vec2 vInfo;
        varying float vRoofish;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vec3 citySize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        float cityFace = abs(normal.x) > 0.5 ? citySize.z : citySize.x;
        float cityBays = max(1.0, floor(cityFace / uBay + 0.5));
        vFacade = vec2(uv.x * cityBays, (instanceMatrix[3].y + uv.y * citySize.y) / uFloor);
        vInfo = aInfo;
        vRoofish = abs(normal.y);
        #ifdef USE_MAP
          vMapUv = vFacade;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uShopMap;
        uniform vec4 uGlass;
        uniform vec4 uShopGlass;
        uniform float uNight;
        uniform float uDaylight;
        uniform vec3 uWindowGlow;
        uniform float uTower;
        uniform float uTime;
        varying vec2 vFacade;
        varying vec2 vInfo;
        varying float vRoofish;
        float cityGlass = 0.0;
        float cityLit = 0.0;
        float cityShop = 0.0;
        float cityFarAway = 0.0;
        vec2 cityLocal = vec2(0.5);
        ${NOISE_GLSL}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec2 cityCell = fract(vFacade);
        cityShop = vInfo.x > 0.5 && vFacade.y < 1.0 ? 1.0 : 0.0;
        vec4 cityRect = cityShop > 0.5 ? uShopGlass : uGlass;
        float cityDistance = length(vViewPosition);
        vec2 cityEdge = vec2(0.006 + cityDistance * 0.00015);
        cityGlass = smoothstep(cityRect.x - cityEdge.x, cityRect.x + cityEdge.x, cityCell.x) * (1.0 - smoothstep(cityRect.z - cityEdge.x, cityRect.z + cityEdge.x, cityCell.x))
          * smoothstep(cityRect.y - cityEdge.y, cityRect.y + cityEdge.y, cityCell.y) * (1.0 - smoothstep(cityRect.w - cityEdge.y, cityRect.w + cityEdge.y, cityCell.y));
        float cityFar = smoothstep(110.0, 300.0, cityDistance);
        cityFarAway = cityFar;
        cityLocal = clamp((cityCell - cityRect.xy) / max(cityRect.zw - cityRect.xy, vec2(0.001)), 0.0, 1.0);
        cityGlass = mix(cityGlass, (cityRect.z - cityRect.x) * (cityRect.w - cityRect.y), cityFar);
        cityGlass *= 1.0 - vRoofish;
        vec4 cityTexel = vec4(1.0);
        #ifdef USE_MAP
          cityTexel = cityShop > 0.5 ? texture2D(uShopMap, vFacade) : texture2D(map, vMapUv);
          diffuseColor *= cityTexel;
        #endif
        vec2 cityId = floor(vFacade);
        float cityRoll = cityHash(cityId * vec2(1.7, 3.1) + vInfo.y * 31.7);
        cityLit = cityShop > 0.5 ? 1.0 : mix(step(mix(0.6, 0.74, uTower), cityRoll) * (0.55 + 0.45 * cityHash(cityId.yx + vInfo.y)), mix(0.3, 0.2, uTower), cityFar);
        float cityWarm = cityHash(cityId + vInfo.y * 7.1);
        diffuseColor.rgb *= mix(1.0, mix(0.2, 0.55, cityShop), cityGlass * uNight);`,
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n#ifdef USE_INSTANCING_COLOR\n  diffuseColor.rgb /= mix(vec3(1.0), max(vColor, vec3(0.001)), cityGlass);\n#endif',
      )
      .replace('#include <opaque_fragment>', 'outgoingLight = max(outgoingLight, vec3(0.0));\n#include <opaque_fragment>')
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.17, cityGlass);',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.1, cityGlass * (1.0 - cityShop));',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float cityKind = cityHash(cityId * vec2(5.3, 1.9) + vInfo.y * 3.7);
        float cityBlinds = cityHash(cityId * vec2(2.9, 7.7) + vInfo.y * 1.3);
        vec3 cityTone = cityKind < 0.42 ? vec3(1.0, 0.66, 0.36) : cityKind < 0.74 ? vec3(1.0, 0.84, 0.6) : cityKind < 0.93 ? vec3(0.74, 0.86, 1.0) : vec3(0.42, 0.56, 1.0);
        cityTone = mix(cityTone, uWindowGlow, 0.3);
        float cityEdgeX = min(cityLocal.x, 1.0 - cityLocal.x);
        float cityRoom = mix(0.5, 1.15, smoothstep(0.1, 0.95, cityLocal.y)) * mix(0.55, 1.0, smoothstep(0.0, 0.14, cityEdgeX));
        float citySlats = 0.55 + 0.45 * smoothstep(0.18, 0.34, abs(fract(cityLocal.y * 15.0) - 0.5));
        float cityDrop = 1.0 - (0.25 + 0.6 * fract(cityBlinds * 13.7));
        cityRoom *= cityBlinds > 0.6 ? mix(1.0, citySlats * 0.7, step(cityDrop, cityLocal.y)) : 1.0;
        cityRoom *= cityBlinds < 0.16 ? mix(0.35, 1.0, smoothstep(0.16, 0.3, cityEdgeX)) : 1.0;
        cityRoom *= cityKind > 0.93 ? 0.7 + 0.3 * sin(uTime * (6.0 + cityBlinds * 9.0) + cityRoll * 40.0) * sin(uTime * 2.3 + cityKind * 20.0) : 1.0;
        float cityPane = fract(cityLocal.x * 3.0);
        float cityStrip = smoothstep(0.84, 0.88, cityLocal.y) * (1.0 - smoothstep(0.93, 0.97, cityLocal.y));
        float cityOffice = (0.3 + 1.1 * cityStrip) * mix(0.55, 1.0, smoothstep(0.0, 0.05, min(cityPane, 1.0 - cityPane)));
        cityRoom = mix(cityRoom, cityOffice, uTower);
        cityTone = mix(cityTone, vec3(0.86, 0.93, 1.0), uTower * 0.6);
        cityRoom = mix(cityRoom, 0.8, cityFarAway);
        float cityPower = cityShop > 0.5 ? (0.25 * uDaylight + 0.95 * uNight) : (0.45 + cityWarm * 0.75) * smoothstep(0.3, 0.95, uNight);
        totalEmissiveRadiance += cityTone * cityGlass * cityLit * cityPower * (cityShop > 0.5 ? cityTexel.rgb * 1.4 + 0.08 : vec3(cityRoom));`,
      );
  };
  material.customProgramCacheKey = () => 'city-facade';
  return material;
}

export interface BuildingMeshes {
  setHidden: (id: string, hidden: boolean) => void;
}

export function buildBuildings(ctx: GameContext, textures: FacadeTextures): BuildingMeshes {
  const { owned } = ctx;
  const { scene } = ctx.three;
  const layout = ctx.world.layout;
  const random = seededRandom(layout.seed ^ 0x2c1b3c6d);
  const box = keepGeometry(owned, new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const walls = keepGeometry(owned, new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  walls.clearGroups();
  const index = walls.getIndex();
  if (index) {
    const sides = [0, 1, 4, 5];
    const kept: number[] = [];
    for (const side of sides) for (let offset = 0; offset < 6; offset++) kept.push(index.getX(side * 6 + offset));
    walls.setIndex(kept);
  }
  const owners = new Map<string, { mesh: InstancedMesh; index: number; matrix: Matrix4 }[]>();
  const place = (
    geometry: BufferGeometry,
    material: Material | Material[],
    matrices: Matrix4[],
    ids: string[],
    shadow: { cast: boolean; receive: boolean },
    colors?: Color[],
    attribute?: { name: string; itemSize: number; data: Float32Array },
  ): void => {
    if (matrices.length === 0) return;
    const chunks = chunked(owned, geometry, material, matrices, shadow, {
      size: chunkSize(ctx.env.quality),
      ...(attribute ? { attribute } : {}),
    });
    if (colors) {
      for (const [slot, color] of colors.entries()) chunks.setColor(slot, color);
      chunks.commitColors();
    }
    for (const [slot, id] of ids.entries()) {
      const found = chunks.slot(slot);
      if (!found) continue;
      const list = owners.get(id) ?? [];
      list.push({ mesh: found.mesh, index: found.index, matrix: matrices[slot] ?? new Matrix4() });
      owners.set(id, list);
    }
    scene.add(chunks.group);
  };

  const styles: FacadeStyle[] = ['glass', 'deco', 'brick', 'condo', 'stone'];
  for (const style of styles) {
    const group = layout.buildings.filter((building) => building.style === style);
    if (group.length === 0) continue;
    const matrices: Matrix4[] = [];
    const info: number[] = [];
    const colors: Color[] = [];
    const ids: string[] = [];
    for (const building of group) {
      for (const [tierIndex, tier] of building.tiers.entries()) {
        matrices.push(
          at(
            (tier.minX + tier.maxX) / 2,
            tier.bottom,
            (tier.minZ + tier.maxZ) / 2,
            0,
            tier.maxX - tier.minX,
            tier.top - tier.bottom,
            tier.maxZ - tier.minZ,
          ),
        );
        info.push(building.shops && tierIndex === 0 ? 1 : 0, (building.index * 0.6180339) % 1);
        colors.push(new Color(building.tint));
        ids.push(building.id);
      }
    }
    const material = keep(owned, facadeMaterial(style, textures.facades[style], textures.shops[style]));
    place(walls, material, matrices, ids, { cast: true, receive: true }, colors, {
      name: 'aInfo',
      itemSize: 2,
      data: new Float32Array(info),
    });
  }

  const roofMaterial = keep(
    owned,
    worldLook(new MeshStandardMaterial({ color: '#b9b6b0', map: textures.roof, roughness: 0.92 }), { uvScale: 1 / 9, macro: 0.2 }),
  );
  const corniceMaterial = keep(owned, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }));
  const capMatrices: Matrix4[] = [];
  const capColors: Color[] = [];
  const capIds: string[] = [];
  for (const building of layout.buildings) {
    for (const tier of building.tiers) {
      const overhang = building.style === 'glass' ? 0.12 : 0.3;
      const parapet = building.roof === 'parapet' ? 1.0 : 0.45;
      capMatrices.push(
        at(
          (tier.minX + tier.maxX) / 2,
          tier.top - 0.35,
          (tier.minZ + tier.maxZ) / 2,
          0,
          tier.maxX - tier.minX + overhang * 2,
          0.35 + parapet,
          tier.maxZ - tier.minZ + overhang * 2,
        ),
      );
      const tint = new Color(building.tint);
      capColors.push(
        building.style === 'glass'
          ? new Color('#8c949c')
          : building.style === 'brick'
            ? new Color('#d8d0c4')
            : tint.lerp(new Color('#ffffff'), 0.35),
      );
      capIds.push(building.id);
    }
  }
  place(
    box,
    [corniceMaterial, corniceMaterial, roofMaterial, corniceMaterial, corniceMaterial, corniceMaterial],
    capMatrices,
    capIds,
    { cast: true, receive: true },
    capColors,
  );

  const neonMatrices: Matrix4[] = [];
  const neonColors: Color[] = [];
  const neonIds: string[] = [];
  const awningMatrices: Matrix4[] = [];
  const awningColors: Color[] = [];
  const awningIds: string[] = [];
  const unitMatrices: Matrix4[] = [];
  const unitIds: string[] = [];
  const tankMatrices: Matrix4[] = [];
  const tankIds: string[] = [];
  const quaternion = new Quaternion();
  const tilt = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const side = new Vector3(1, 0, 0);
  for (const building of layout.buildings) {
    const top = building.tiers.at(-1) ?? building;
    const topY = building.height;
    if (building.style === 'deco' || (building.style === 'glass' && random() < 0.35)) {
      const color = new Color(NEON[Math.floor(random() * NEON.length)] ?? '#ff3d9a');
      const width = top.maxX - top.minX;
      const depth = top.maxZ - top.minZ;
      const cx = (top.minX + top.maxX) / 2;
      const cz = (top.minZ + top.maxZ) / 2;
      const y = topY + (building.roof === 'parapet' ? 0.62 : 0.08);
      for (const strip of [
        at(cx, y, top.minZ - 0.33, 0, width + 0.7, 0.12, 0.08),
        at(cx, y, top.maxZ + 0.33, 0, width + 0.7, 0.12, 0.08),
        at(top.minX - 0.33, y, cz, 0, 0.08, 0.12, depth + 0.7),
        at(top.maxX + 0.33, y, cz, 0, 0.08, 0.12, depth + 0.7),
      ]) {
        neonMatrices.push(strip);
        neonColors.push(color);
        neonIds.push(building.id);
      }
      if (building.style === 'deco') {
        const door = building.entrances[0];
        if (door) {
          const alongX = door.side === 'north' || door.side === 'south';
          const fx = alongX ? door.x : door.side === 'west' ? building.minX - 0.36 : building.maxX + 0.36;
          const fz = alongX ? (door.side === 'north' ? building.minZ - 0.36 : building.maxZ + 0.36) : door.z;
          neonMatrices.push(
            at(
              fx,
              FLOOR_HEIGHT.deco * 1.15,
              fz,
              alongX ? 0 : Math.PI / 2,
              0.14,
              Math.max(3, building.height - FLOOR_HEIGHT.deco * 1.6),
              0.12,
            ),
          );
          neonColors.push(color);
          neonIds.push(building.id);
        }
      }
    }
    if (building.shops) {
      for (const door of building.entrances) {
        const alongX = door.side === 'north' || door.side === 'south';
        const facadeLength = alongX ? building.maxX - building.minX : building.maxZ - building.minZ;
        const bays = Math.max(1, Math.round(facadeLength / FLOOR_HEIGHT[building.style]));
        const bay = facadeLength / bays;
        const color = new Color(AWNINGS[Math.floor(random() * AWNINGS.length)] ?? '#1f6f63');
        if (random() < 0.35) continue;
        for (let slot = 0; slot < bays; slot++) {
          const along = (alongX ? building.minX : building.minZ) + bay * (slot + 0.5);
          const out = 0.75;
          const x = alongX ? along : door.side === 'west' ? building.minX - out : building.maxX + out;
          const z = alongX ? (door.side === 'north' ? building.minZ - out : building.maxZ + out) : along;
          const yaw = door.yaw;
          quaternion.setFromAxisAngle(up, yaw).multiply(tilt.setFromAxisAngle(side, -0.32));
          awningMatrices.push(
            new Matrix4().compose(new Vector3(x, FLOOR_HEIGHT[building.style] * 0.86, z), quaternion, new Vector3(bay * 0.86, 0.06, 1.55)),
          );
          awningColors.push(color);
          awningIds.push(building.id);
        }
      }
    }
    if (building.style !== 'glass' && building.style !== 'deco') {
      const count = 1 + Math.floor(random() * 3);
      for (let unit = 0; unit < count; unit++) {
        const x = top.minX + 2 + random() * Math.max(0.1, top.maxX - top.minX - 4);
        const z = top.minZ + 2 + random() * Math.max(0.1, top.maxZ - top.minZ - 4);
        unitMatrices.push(at(x, topY + 0.65, z, random() < 0.5 ? 0 : Math.PI / 2, 1.8, 1.1, 1.2));
        unitIds.push(building.id);
      }
      if (random() < 0.45) {
        const x = top.minX + 3 + random() * Math.max(0.1, top.maxX - top.minX - 6);
        const z = top.minZ + 3 + random() * Math.max(0.1, top.maxZ - top.minZ - 6);
        tankMatrices.push(at(x, topY + 0.65, z));
        tankIds.push(building.id);
      }
    } else if (building.roof === 'crown' || building.roof === 'helipad') {
      const width = top.maxX - top.minX;
      const depth = top.maxZ - top.minZ;
      unitMatrices.push(at((top.minX + top.maxX) / 2, topY + 0.65, (top.minZ + top.maxZ) / 2, 0, width * 0.45, 2.6, depth * 0.45));
      unitIds.push(building.id);
    }
  }

  const neonMaterial = keep(owned, glowMaterial('#ffffff', 0.9, 3.4, shared.uNight));
  place(box, neonMaterial, neonMatrices, neonIds, { cast: false, receive: false }, neonColors);
  const awningGeometry = keepGeometry(owned, new BoxGeometry(1, 1, 1));
  place(
    awningGeometry,
    keep(owned, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 })),
    awningMatrices,
    awningIds,
    { cast: true, receive: true },
    awningColors,
  );
  const metal = keep(owned, new MeshStandardMaterial({ color: '#a7abb0', roughness: 0.55, metalness: 0.6 }));
  place(box, metal, unitMatrices, unitIds, { cast: true, receive: true });
  const tankGeometry: BufferGeometry = merged(owned, [
    new CylinderGeometry(1.4, 1.4, 2.6, 12).translate(0, 3.2, 0),
    new CylinderGeometry(0.1, 0.1, 2, 5).translate(1, 1, 1),
    new CylinderGeometry(0.1, 0.1, 2, 5).translate(-1, 1, 1),
    new CylinderGeometry(0.1, 0.1, 2, 5).translate(1, 1, -1),
    new CylinderGeometry(0.1, 0.1, 2, 5).translate(-1, 1, -1),
  ]);
  place(tankGeometry, keep(owned, new MeshStandardMaterial({ color: '#8b6a4f', roughness: 0.85 })), tankMatrices, tankIds, {
    cast: true,
    receive: true,
  });

  const skyline = layout.skyline.map((tier) =>
    at((tier.minX + tier.maxX) / 2, 0, (tier.minZ + tier.maxZ) / 2, 0, tier.maxX - tier.minX, tier.top, tier.maxZ - tier.minZ),
  );
  const far = keep(owned, facadeMaterial('glass', textures.facades.glass, null));
  const farInfo = new Float32Array(skyline.length * 2);
  for (let slot = 0; slot < skyline.length; slot++) farInfo.set([0, (slot * 0.7548) % 1], slot * 2);
  const farTints = ['#b9c4cf', '#cdd3d8', '#a9b6c2', '#d8d2c8'];
  const farChunks = chunked(
    owned,
    walls,
    far,
    skyline,
    { cast: false, receive: false },
    { size: 160, attribute: { name: 'aInfo', itemSize: 2, data: farInfo } },
  );
  for (let slot = 0; slot < skyline.length; slot++) farChunks.setColor(slot, new Color(farTints[slot % farTints.length]));
  farChunks.commitColors();
  scene.add(farChunks.group);

  const hiddenMatrix = new Matrix4().makeScale(0, 0, 0);
  return {
    setHidden: (id, hidden) => {
      for (const entry of owners.get(id) ?? []) {
        entry.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        entry.mesh.setMatrixAt(entry.index, hidden ? hiddenMatrix : entry.matrix);
        entry.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

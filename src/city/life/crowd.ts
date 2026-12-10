import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Euler,
  ExtrudeGeometry,
  Frustum,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import type { GameContext } from '../core/types';
import { keep, keepGeometry, merged, tinted } from '../render/geometry';
import { FACE_COLUMNS, FACE_ROWS, OUTFIT_COLUMNS, OUTFIT_ROWS, type HatKind, type ItemKind, type Look } from './looks';
import { FEET_TO_ROOT, type PedMode } from './model';

const HAT_KINDS: readonly HatKind[] = ['cap', 'fedora', 'beanie', 'sunhat', 'police'];
const ITEM_KINDS: readonly (ItemKind | 'gun')[] = ['phone', 'cup', 'bag', 'briefcase', 'gun'];
const SHOULDER_X = 0.43;
const SHOULDER_Y = 0.2;
const VISOR = { x: 0.35, y: 0.3, z: 0.18, at: 0.42, depth: -0.29 } as const;
const RENDER_RANGE = 150;
const HALF_PI = Math.PI / 2;

export interface CrowdPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  look: Look;
  mode: PedMode;
  speed: number;
  phase: number;
  time: number;
  fall: number;
  fallSpin: number;
  flinch: number;
  aim: number;
  seat: 0 | 1 | 2;
  gun: boolean;
  scale: number;
}

export interface Crowd {
  begin: () => void;
  add: (pose: CrowdPose) => void;
  end: () => void;
  setFaces: (texture: Texture | null) => void;
  setCapacity: (count: number) => void;
  setShadows: (on: boolean) => void;
  count: () => number;
}

function atlasMaterial<T extends MeshStandardMaterial | MeshBasicMaterial>(material: T, key: string, columns: number, rows: number): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCellSize = { value: [1 / columns, 1 / rows] };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nuniform vec2 uCellSize;')
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = (clamp(vMapUv, 0.004, 0.996) + aCell) * uCellSize;\n#endif',
      );
  };
  material.customProgramCacheKey = () => key;
  return material;
}

function clothMaterial(map: Texture): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, roughness: 0.86, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCellSize = { value: [1 / OUTFIT_COLUMNS, 1 / OUTFIT_ROWS] };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 aCell;\nattribute vec4 aHair;\nuniform vec2 uCellSize;\nvarying vec4 vHair;\nvarying vec3 vLifeLocal;',
      )
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = (clamp(vMapUv, 0.004, 0.996) + aCell) * uCellSize;\n#endif\nvHair = aHair;\nvLifeLocal = position;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vHair;\nvarying vec3 vLifeLocal;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float lifeBack = smoothstep(-0.05, 0.4, vLifeLocal.z);
        float lifeLine = mix(0.3, 0.1, lifeBack) + sin(atan(vLifeLocal.x, vLifeLocal.z) * 9.0) * 0.012;
        float lifeHair = smoothstep(lifeLine - 0.025, lifeLine + 0.025, vLifeLocal.y) * vHair.a;
        float lifeStrand = 0.86 + 0.14 * sin(vLifeLocal.x * 70.0 + vLifeLocal.y * 23.0) * sin(vLifeLocal.z * 61.0 - vLifeLocal.y * 17.0);
        vec3 lifeTone = vHair.rgb * mix(0.82, 1.08, smoothstep(lifeLine, 0.7, vLifeLocal.y)) * lifeStrand;
        float lifeCollar = (1.0 - smoothstep(0.0, 0.035, abs(vLifeLocal.y - lifeLine + 0.03))) * vHair.a * 0.35;
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - lifeCollar), lifeTone, lifeHair);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.55, lifeHair);',
      );
  };
  material.customProgramCacheKey = () => 'life-body-hair';
  return material;
}

function visorGeometry(): SphereGeometry {
  const geometry = new SphereGeometry(1, 22, 14, 0, Math.PI * 2, 0, Math.PI);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let index = 0; index < position.count; index++) uv.setXY(index, (1 - position.getX(index)) / 2, (1 + position.getY(index)) / 2);
  uv.needsUpdate = true;
  return geometry;
}

function starGeometry(): BufferGeometry {
  const shape = new Shape();
  for (let point = 0; point < 10; point++) {
    const radius = point % 2 === 0 ? 0.11 : 0.05;
    const angle = (point / 10) * Math.PI * 2 + HALF_PI;
    if (point === 0) shape.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false }).translate(0, 0, -0.015);
}

function hatParts(kind: HatKind): BufferGeometry[] {
  if (kind === 'cap')
    return [
      tinted(new SphereGeometry(0.31, 18, 8, 0, Math.PI * 2, 0, HALF_PI).scale(1, 0.62, 1), '#ffffff'),
      tinted(new CylinderGeometry(0.2, 0.22, 0.02, 16, 1, false, -0.9, 1.8).scale(1, 1, 1.25).translate(0, 0.0, -0.24), '#ffffff'),
      tinted(new SphereGeometry(0.03, 6, 4).translate(0, 0.19, 0), '#cccccc'),
    ];
  if (kind === 'fedora')
    return [
      tinted(new CylinderGeometry(0.21, 0.25, 0.2, 18).translate(0, 0.1, 0), '#ffffff'),
      tinted(new CylinderGeometry(0.255, 0.255, 0.045, 18).translate(0, 0.04, 0), '#3a3a3a'),
      tinted(new CylinderGeometry(0.42, 0.42, 0.018, 22), '#ffffff'),
    ];
  if (kind === 'beanie')
    return [
      tinted(new SphereGeometry(0.3, 18, 9, 0, Math.PI * 2, 0, HALF_PI).scale(1, 0.85, 1), '#ffffff'),
      tinted(new TorusGeometry(0.29, 0.045, 6, 20).rotateX(HALF_PI).translate(0, 0.02, 0), '#dddddd'),
      tinted(new SphereGeometry(0.07, 8, 6).translate(0, 0.27, 0), '#eeeeee'),
    ];
  if (kind === 'sunhat')
    return [
      tinted(new SphereGeometry(0.27, 18, 8, 0, Math.PI * 2, 0, HALF_PI).scale(1, 0.75, 1), '#ffffff'),
      tinted(new CylinderGeometry(0.55, 0.58, 0.02, 26), '#ffffff'),
      tinted(new CylinderGeometry(0.275, 0.275, 0.05, 18).translate(0, 0.04, 0), '#9b5a3a'),
    ];
  return [
    tinted(new CylinderGeometry(0.3, 0.26, 0.16, 18).translate(0, 0.08, 0), '#ffffff'),
    tinted(new CylinderGeometry(0.31, 0.31, 0.03, 18).translate(0, 0.16, 0), '#ffffff'),
    tinted(new CylinderGeometry(0.265, 0.265, 0.04, 18).translate(0, 0.02, 0), '#111111'),
    tinted(new CylinderGeometry(0.2, 0.22, 0.02, 16, 1, false, -0.9, 1.8).scale(1, 1, 1.2).translate(0, 0.0, -0.22), '#111111'),
    tinted(new BoxGeometry(0.07, 0.07, 0.02).translate(0, 0.1, -0.29), '#e2c255'),
  ];
}

function itemParts(kind: ItemKind | 'gun'): BufferGeometry[] {
  if (kind === 'phone')
    return [
      tinted(new BoxGeometry(0.075, 0.15, 0.014), '#16171a'),
      tinted(new BoxGeometry(0.066, 0.13, 0.002).translate(0, 0, -0.0075), '#4d8fd6'),
    ];
  if (kind === 'cup')
    return [
      tinted(new CylinderGeometry(0.045, 0.036, 0.13, 12), '#f4f1ea'),
      tinted(new CylinderGeometry(0.047, 0.043, 0.05, 12).translate(0, -0.005, 0), '#9a6a43'),
      tinted(new CylinderGeometry(0.047, 0.047, 0.015, 12).translate(0, 0.07, 0), '#ffffff'),
    ];
  if (kind === 'bag')
    return [
      tinted(new BoxGeometry(0.26, 0.3, 0.13).translate(0, -0.18, 0), '#c9a777'),
      tinted(new TorusGeometry(0.06, 0.008, 4, 10, Math.PI).translate(0, -0.03, 0), '#7a5a3a'),
    ];
  if (kind === 'briefcase')
    return [
      tinted(new BoxGeometry(0.34, 0.26, 0.09).translate(0, -0.17, 0), '#3d2a1d'),
      tinted(new BoxGeometry(0.12, 0.03, 0.03).translate(0, -0.02, 0), '#1c140e'),
      tinted(new BoxGeometry(0.34, 0.02, 0.092).translate(0, -0.12, 0), '#b89b5e'),
    ];
  return [
    tinted(new BoxGeometry(0.045, 0.06, 0.2).translate(0, 0.02, -0.06), '#1e1f22'),
    tinted(new BoxGeometry(0.04, 0.11, 0.05).rotateX(0.25).translate(0, -0.04, 0.0), '#2a2b2f'),
  ];
}

export function createCrowd(ctx: GameContext, outfits: Texture): Crowd {
  const { owned } = ctx;
  let capacity = 72;
  const bodyMaterial = keep(owned, clothMaterial(outfits));
  const faceMaterial = keep(
    owned,
    atlasMaterial(new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), 'life-face', FACE_COLUMNS, FACE_ROWS),
  );
  const limbMaterial = keep(owned, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }));
  const propMaterial = keep(owned, new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.62, metalness: 0.05 }));
  const starMaterial = keep(owned, new MeshBasicMaterial({ color: '#ffd23f', toneMapped: false }));
  const bodyGeometry = keepGeometry(owned, new CapsuleGeometry(0.42, 0.56, 6, 18));
  const faceGeometry = keepGeometry(owned, visorGeometry());
  const armGeometry = keepGeometry(owned, new CapsuleGeometry(0.085, 0.2, 3, 8).translate(0, -0.17, 0));
  const footGeometry = keepGeometry(owned, new CapsuleGeometry(0.1, 0.12, 3, 8).rotateX(HALF_PI));
  const starShape = keepGeometry(owned, starGeometry());
  const hatGeometries = HAT_KINDS.map((kind) => merged(owned, hatParts(kind)));
  const itemGeometries = ITEM_KINDS.map((kind) => merged(owned, itemParts(kind)));

  const make = (geometry: BufferGeometry, material: Material, count: number, shadow: boolean): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = shadow;
    mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    ctx.three.scene.add(mesh);
    return mesh;
  };
  const cellAttribute = (mesh: InstancedMesh, count: number): InstancedBufferAttribute => {
    const attribute = new InstancedBufferAttribute(new Float32Array(count * 2), 2);
    attribute.setUsage(DynamicDrawUsage);
    mesh.geometry.setAttribute('aCell', attribute);
    return attribute;
  };

  interface Meshes {
    body: InstancedMesh;
    face: InstancedMesh;
    arms: InstancedMesh;
    feet: InstancedMesh;
    stars: InstancedMesh;
    hats: InstancedMesh[];
    items: InstancedMesh[];
    bodyCells: InstancedBufferAttribute;
    faceCells: InstancedBufferAttribute;
    hair: InstancedBufferAttribute;
  }
  let meshes: Meshes | null = null;
  const build = (): Meshes => {
    if (meshes) {
      for (const mesh of [meshes.body, meshes.face, meshes.arms, meshes.feet, meshes.stars, ...meshes.hats, ...meshes.items]) {
        ctx.three.scene.remove(mesh);
        mesh.dispose();
      }
    }
    const bodyShape = bodyGeometry.clone();
    const faceShape = faceGeometry.clone();
    owned.geometries.push(bodyShape, faceShape);
    const body = make(bodyShape, bodyMaterial, capacity, true);
    const face = make(faceShape, faceMaterial, capacity, false);
    const built: Meshes = {
      body,
      face,
      arms: make(armGeometry, limbMaterial, capacity * 2, true),
      feet: make(footGeometry, limbMaterial, capacity * 2, true),
      stars: make(starShape, starMaterial, Math.max(6, Math.ceil(capacity / 3)) * 3, false),
      hats: hatGeometries.map((geometry) => make(geometry, propMaterial, capacity, true)),
      items: itemGeometries.map((geometry) => make(geometry, propMaterial, Math.max(8, Math.ceil(capacity / 2)), false)),
      bodyCells: cellAttribute(body, capacity),
      faceCells: cellAttribute(face, capacity),
      hair: new InstancedBufferAttribute(new Float32Array(capacity * 4), 4),
    };
    built.hair.setUsage(DynamicDrawUsage);
    body.geometry.setAttribute('aHair', built.hair);
    const white = new Color('#ffffff');
    built.arms.setColorAt(0, white);
    built.feet.setColorAt(0, white);
    for (const hat of built.hats) hat.setColorAt(0, white);
    meshes = built;
    return built;
  };
  build();

  const frustum = new Frustum();
  const projection = new Matrix4();
  const root = new Matrix4();
  const torso = new Matrix4();
  const local = new Matrix4();
  const shoulder = new Matrix4();
  const out = new Matrix4();
  const quaternion = new Quaternion();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const armEuler = new Euler();
  const position = new Vector3();
  const scale = new Vector3();
  const color = new Color();
  const center = new Vector3();
  const counts = { body: 0, arm: 0, foot: 0, star: 0, hats: HAT_KINDS.map(() => 0), items: ITEM_KINDS.map(() => 0) };
  let shadows = true;

  const compose = (
    target: Matrix4,
    parent: Matrix4,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    order: 'XYZ' | 'YXZ',
  ): void => {
    armEuler.set(rx, ry, rz, order);
    quaternion.setFromEuler(armEuler);
    local.compose(position.set(x, y, z), quaternion, scale.set(sx, sy, sz));
    target.multiplyMatrices(parent, local);
  };

  const placeArm = (pose: CrowdPose, side: number, rx: number, rz: number, item: number): void => {
    const set = meshes;
    if (!set || counts.arm >= capacity * 2) return;
    compose(shoulder, torso, side * SHOULDER_X, SHOULDER_Y, -0.02, rx, 0, rz, 1, 1, 1, 'XYZ');
    set.arms.setMatrixAt(counts.arm, shoulder);
    color.set(pose.look.sleeve);
    set.arms.setColorAt(counts.arm, color);
    counts.arm += 1;
    if (item < 0) return;
    const mesh = set.items[item];
    const index = counts.items[item] ?? 0;
    if (!mesh || index >= mesh.instanceMatrix.count) return;
    local.makeTranslation(0, -0.36, -0.02);
    out.multiplyMatrices(shoulder, local);
    if (item === 0) {
      local.makeRotationX(-HALF_PI + 0.35);
      out.multiply(local);
    }
    if (item === 1) {
      local.makeRotationX(-rx);
      out.multiply(local);
    }
    mesh.setMatrixAt(index, out);
    counts.items[item] = index + 1;
  };

  return {
    begin: () => {
      counts.body = 0;
      counts.arm = 0;
      counts.foot = 0;
      counts.star = 0;
      counts.hats.fill(0);
      counts.items.fill(0);
      const camera = ctx.three.camera;
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection);
    },
    add: (pose) => {
      const set = meshes;
      if (!set || counts.body >= capacity) return;
      const camera = ctx.three.camera.position;
      const away = Math.hypot(pose.x - camera.x, pose.z - camera.z);
      if (away > RENDER_RANGE) return;
      center.set(pose.x, pose.y + 0.8, pose.z);
      if (!frustumNear(frustum, center, 1.4)) return;
      const look = pose.look;
      const seated = pose.seat > 0;
      const size = pose.scale * (seated ? 0.78 : 1);
      const height = look.height * size;
      const girth = look.girth * size;
      const fall = pose.fall;
      const running = pose.mode === 'run' && pose.speed > 2.2;
      const moving = !seated && fall < 0.5 && pose.speed > 0.35 && (pose.mode === 'walk' || pose.mode === 'run' || pose.mode === 'hurt');
      const swing = moving ? Math.sin(pose.phase) : 0;
      const breathe = Math.sin(pose.time * 2.3) * 0.018;
      const flail = pose.mode === 'fly' ? Math.sin(pose.time * 17) : 0;
      euler.set(fall * HALF_PI + pose.fallSpin, pose.yaw, 0, 'YXZ');
      quaternion.setFromEuler(euler);
      const lift = FEET_TO_ROOT * height - fall * 0.08 * height;
      root.compose(position.set(pose.x, pose.y + lift, pose.z), quaternion, scale.set(girth, height, girth));
      const cower = pose.mode === 'cower' ? 1 : 0;
      const bob = moving ? Math.abs(swing) * (running ? 0.06 : 0.035) : 0;
      const lean = seated ? 0 : moving ? -Math.min(0.3, pose.speed * 0.04) : cower * 0.35 + pose.flinch * 0.28;
      const sway = moving ? swing * (running ? 0.06 : 0.04) : 0;
      const squash = cower ? 0.8 : 1 + breathe;
      compose(torso, root, 0, bob - cower * 0.12, 0, lean, 0, sway, cower ? 1.08 : 1, squash, cower ? 1.08 : 1, 'XYZ');
      local.makeTranslation(0, 0.18, 0);
      out.multiplyMatrices(torso, local);
      set.body.setMatrixAt(counts.body, out);
      compose(out, torso, 0, VISOR.at, VISOR.depth, 0, 0, 0, VISOR.x, VISOR.y, VISOR.z, 'XYZ');
      set.face.setMatrixAt(counts.body, out);
      const outfit = look.outfit;
      set.bodyCells.setXY(counts.body, outfit % OUTFIT_COLUMNS, OUTFIT_ROWS - 1 - Math.floor(outfit / OUTFIT_COLUMNS));
      set.faceCells.setXY(counts.body, look.face % FACE_COLUMNS, FACE_ROWS - 1 - Math.floor(look.face / FACE_COLUMNS));
      color.set(look.hair);
      set.hair.setXYZW(counts.body, color.r, color.g, color.b, look.hood ? 0 : 1);
      counts.body += 1;
      const itemIndex = pose.gun ? 4 : look.item === 'none' ? -1 : ITEM_KINDS.indexOf(look.item);
      let leftX = swing * 0.8;
      let leftZ = -0.22 - breathe * 2;
      let rightX = -swing * 0.8;
      let rightZ = 0.22 + breathe * 2;
      if (seated) {
        leftX = HALF_PI - 0.35;
        rightX = HALF_PI - 0.35;
        leftZ = 0.35;
        rightZ = -0.35;
      } else if (pose.mode === 'rest') {
        leftX = 0.2;
        rightX = 0.2;
        leftZ = -0.45;
        rightZ = 0.45;
      } else if (pose.mode === 'fly' || fall > 0.5) {
        leftX = -0.3 + flail * 0.5;
        rightX = -0.3 - flail * 0.5;
        leftZ = -1.6 - flail * 0.3;
        rightZ = 1.6 + flail * 0.3;
      } else if (pose.mode === 'cower') {
        leftX = 2.7;
        rightX = 2.7;
        leftZ = 0.55;
        rightZ = -0.55;
      } else if (pose.mode === 'run' && !pose.gun && pose.aim < 0) {
        const wave = Math.sin(pose.time * 13);
        leftX = 0.4 + wave * 0.25;
        rightX = 0.4 - wave * 0.25;
        leftZ = -2.25 - wave * 0.2;
        rightZ = 2.25 - wave * 0.2;
      } else if (pose.gun && (pose.mode === 'aim' || pose.mode === 'run')) {
        rightX = pose.mode === 'aim' ? HALF_PI + pose.aim : 0.9 - swing * 0.3;
        rightZ = 0.1;
        if (pose.mode === 'aim') {
          leftX = HALF_PI + pose.aim - 0.08;
          leftZ = 0.5;
        }
      } else if (pose.mode === 'phone') {
        rightX = 2.25;
        rightZ = -0.42;
      } else if (look.item === 'phone' && pose.mode !== 'run') {
        rightX = 1.15;
        rightZ = -0.2;
      } else if (look.item === 'cup' && pose.mode !== 'run') {
        rightX = 0.75 - swing * 0.15;
        rightZ = 0.05;
      } else if ((look.item === 'bag' || look.item === 'briefcase') && pose.mode !== 'run') {
        rightX = -swing * 0.25;
        rightZ = 0.12;
      }
      if (pose.mode === 'hurt') {
        leftZ -= 0.6;
        rightZ += 0.6;
      }
      placeArm(pose, -1, leftX, leftZ, -1);
      placeArm(pose, 1, rightX, rightZ, fall > 0.5 && !pose.gun ? -1 : itemIndex);
      color.set(look.shoe);
      for (const side of [-1, 1]) {
        if (counts.foot >= capacity * 2) break;
        const step = side < 0 ? swing : -swing;
        const footZ = seated ? -0.18 : -0.05 + step * (running ? 0.2 : 0.15);
        const footY = -0.42 + (moving ? Math.max(0, step) * (running ? 0.1 : 0.06) : 0) + (seated ? 0.08 : 0);
        compose(out, root, side * 0.17, footY, footZ, 0, 0, 0, 1, 1, 1, 'XYZ');
        set.feet.setMatrixAt(counts.foot, out);
        set.feet.setColorAt(counts.foot, color);
        counts.foot += 1;
      }
      const hat = look.hat === 'none' ? -1 : HAT_KINDS.indexOf(look.hat);
      const hatMesh = hat >= 0 ? set.hats[hat] : undefined;
      if (hatMesh && hat >= 0 && (counts.hats[hat] ?? 0) < capacity && fall < 0.6 && !seated) {
        const index = counts.hats[hat] ?? 0;
        compose(
          out,
          torso,
          0,
          look.hat === 'sunhat' || look.hat === 'fedora' ? 0.8 : 0.78,
          look.hat === 'cap' ? 0.02 : 0,
          look.hat === 'police' ? -0.06 : -0.04,
          0,
          0,
          1,
          1,
          1,
          'XYZ',
        );
        hatMesh.setMatrixAt(index, out);
        color.set(look.hatColor);
        hatMesh.setColorAt(index, color);
        counts.hats[hat] = index + 1;
      }
      if (fall > 0.9 && pose.mode === 'down' && counts.star + 3 <= set.stars.instanceMatrix.count) {
        for (let star = 0; star < 3; star++) {
          const angle = pose.time * 3.2 + (star / 3) * Math.PI * 2;
          const towardX = Math.sin(pose.yaw) * 0.72;
          const towardZ = Math.cos(pose.yaw) * 0.72;
          euler.set(0, angle * 2, 0, 'YXZ');
          quaternion.setFromEuler(euler);
          out.compose(
            position.set(
              pose.x + towardX + Math.cos(angle) * 0.42,
              pose.y + 0.62 + Math.sin(pose.time * 5 + star) * 0.04,
              pose.z + towardZ + Math.sin(angle) * 0.42,
            ),
            quaternion,
            scale.set(1, 1, 1),
          );
          set.stars.setMatrixAt(counts.star, out);
          counts.star += 1;
        }
      }
    },
    end: () => {
      const set = meshes;
      if (!set) return;
      set.body.count = counts.body;
      set.face.count = counts.body;
      set.arms.count = counts.arm;
      set.feet.count = counts.foot;
      set.stars.count = counts.star;
      for (const [index, mesh] of set.hats.entries()) mesh.count = counts.hats[index] ?? 0;
      for (const [index, mesh] of set.items.entries()) mesh.count = counts.items[index] ?? 0;
      for (const mesh of [set.body, set.face, set.arms, set.feet, set.stars, ...set.hats, ...set.items]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = shadows && mesh !== set.face && mesh !== set.stars && !set.items.includes(mesh);
      }
      set.bodyCells.needsUpdate = true;
      set.faceCells.needsUpdate = true;
      set.hair.needsUpdate = true;
      const night = ctx.env.night;
      faceMaterial.color.setScalar(1 - night * 0.5);
    },
    setFaces: (texture) => {
      faceMaterial.map = texture;
      faceMaterial.needsUpdate = true;
    },
    setCapacity: (count) => {
      if (count <= capacity) return;
      capacity = count;
      build();
    },
    setShadows: (on) => {
      shadows = on;
    },
    count: () => meshes?.body.count ?? 0,
  };
}

function frustumNear(frustum: Frustum, point: Vector3, radius: number): boolean {
  for (const plane of frustum.planes) if (plane.distanceToPoint(point) < -radius) return false;
  return true;
}

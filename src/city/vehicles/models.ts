import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  ExtrudeGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import type { Owned } from '../../race/visuals';
import type { VehicleModel } from '../core/types';
import { keep, merged, tinted } from '../render/geometry';
import { glowMaterial } from '../render/materials';
import { shared } from '../render/uniforms';

export const CAR_HALF_WIDTH = 0.95;
export const CAR_HALF_LENGTH = 2.2;
const SEAT_HEIGHT = 0.28;

export function seatOf(car: { x: number; y: number; z: number; yaw: number }): { x: number; y: number; z: number } {
  const cos = Math.cos(car.yaw);
  const sin = Math.sin(car.yaw);
  return { x: car.x - 0.42 * cos + 0.25 * sin, y: car.y + SEAT_HEIGHT, z: car.z + 0.42 * sin + 0.25 * cos };
}
const CAPACITY = 40;
const WHEEL_RADIUS = 0.36;
const CHARRED = new Color('#151311');

interface Profile {
  length: number;
  width: number;
  belt: number;
  roof: number;
  hood: number;
  windshield: number;
  roofFront: number;
  roofBack: number;
  rearGlass: number;
  wheelBase: number;
  ride: number;
}

const PROFILES: Record<VehicleModel, Profile> = {
  sedan: {
    length: 4.5,
    width: 1.86,
    belt: 0.98,
    roof: 1.48,
    hood: 0.86,
    windshield: -0.95,
    roofFront: -0.25,
    roofBack: 0.85,
    rearGlass: 1.55,
    wheelBase: 1.38,
    ride: 0.3,
  },
  taxi: {
    length: 4.5,
    width: 1.86,
    belt: 0.98,
    roof: 1.48,
    hood: 0.86,
    windshield: -0.95,
    roofFront: -0.25,
    roofBack: 0.85,
    rearGlass: 1.55,
    wheelBase: 1.38,
    ride: 0.3,
  },
  police: {
    length: 4.55,
    width: 1.88,
    belt: 1.0,
    roof: 1.5,
    hood: 0.88,
    windshield: -0.95,
    roofFront: -0.25,
    roofBack: 0.9,
    rearGlass: 1.58,
    wheelBase: 1.4,
    ride: 0.31,
  },
  coupe: {
    length: 4.35,
    width: 1.88,
    belt: 0.92,
    roof: 1.38,
    hood: 0.8,
    windshield: -0.7,
    roofFront: 0.0,
    roofBack: 0.65,
    rearGlass: 1.6,
    wheelBase: 1.34,
    ride: 0.26,
  },
  suv: {
    length: 4.7,
    width: 1.95,
    belt: 1.18,
    roof: 1.78,
    hood: 1.08,
    windshield: -1.05,
    roofFront: -0.55,
    roofBack: 1.85,
    rearGlass: 2.15,
    wheelBase: 1.45,
    ride: 0.42,
  },
  van: {
    length: 5.0,
    width: 2.0,
    belt: 1.25,
    roof: 2.05,
    hood: 1.05,
    windshield: -1.55,
    roofFront: -1.15,
    roofBack: 2.3,
    rearGlass: 2.38,
    wheelBase: 1.6,
    ride: 0.4,
  },
};

export interface CarSize {
  halfWidth: number;
  halfLength: number;
  belt: number;
  roof: number;
}

export function carSize(model: VehicleModel): CarSize {
  const profile = PROFILES[model];
  return { halfWidth: profile.width / 2, halfLength: profile.length / 2, belt: profile.belt, roof: profile.roof + 0.04 };
}

function extrude(shape: Shape, width: number, bevel: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geometry.rotateY(-Math.PI / 2);
  geometry.translate((width - bevel * 2) / 2, 0, 0);
  return geometry;
}

function bodyShape(profile: Profile): Shape {
  const half = profile.length / 2;
  const base = profile.ride;
  const arch = WHEEL_RADIUS + 0.07;
  const shape = new Shape();
  shape.moveTo(-half + 0.08, base);
  shape.lineTo(-profile.wheelBase - arch, base);
  shape.absarc(-profile.wheelBase, WHEEL_RADIUS, arch, Math.PI, 0, true);
  shape.lineTo(profile.wheelBase - arch, base);
  shape.absarc(profile.wheelBase, WHEEL_RADIUS, arch, Math.PI, 0, true);
  shape.lineTo(half - 0.08, base);
  shape.lineTo(half + 0.02, base + 0.28);
  shape.lineTo(half - 0.06, profile.belt - 0.04);
  shape.lineTo(profile.rearGlass + 0.1, profile.belt);
  shape.lineTo(profile.windshield, profile.belt - 0.02);
  shape.lineTo(-half + 0.12, profile.hood);
  shape.lineTo(-half - 0.02, base + 0.3);
  shape.closePath();
  return shape;
}

function cabinShape(profile: Profile): Shape {
  const shape = new Shape();
  shape.moveTo(profile.windshield, profile.belt - 0.06);
  shape.lineTo(profile.roofFront, profile.roof);
  shape.lineTo(profile.roofBack, profile.roof);
  shape.lineTo(profile.rearGlass, profile.belt - 0.06);
  shape.closePath();
  return shape;
}

function profileParts(
  owned: Owned,
  model: VehicleModel,
): {
  paint: BufferGeometry;
  glass: BufferGeometry;
  trim: BufferGeometry;
  front: BufferGeometry;
  rear: BufferGeometry;
  extra: BufferGeometry | null;
} {
  const profile = PROFILES[model];
  const half = profile.length / 2;
  const width = profile.width;
  const body = extrude(bodyShape(profile), width, 0.09);
  const cabin = extrude(cabinShape(profile), width - 0.22, 0.05);
  const roofPanel = new BoxGeometry(width - 0.3, 0.05, profile.roofBack - profile.roofFront - 0.1).translate(
    0,
    profile.roof + 0.03,
    (profile.roofFront + profile.roofBack) / 2,
  );
  const paintParts: BufferGeometry[] = [body, roofPanel];
  const pillarZ = [profile.roofFront + 0.04, profile.roofBack - 0.04];
  for (const side of [-1, 1]) {
    for (const z of pillarZ)
      paintParts.push(
        new BoxGeometry(0.06, profile.roof - profile.belt + 0.04, 0.09).translate(
          side * (width / 2 - 0.13),
          (profile.roof + profile.belt) / 2,
          z,
        ),
      );
  }
  const glassLength = profile.rearGlass - profile.windshield;
  const trim = [
    ...[-1, 1].flatMap((side) => [
      new BoxGeometry(0.05, 0.06, glassLength - 0.1).translate(
        side * (width / 2 - 0.1),
        profile.belt - 0.03,
        (profile.windshield + profile.rearGlass) / 2,
      ),
      new BoxGeometry(0.05, profile.roof - profile.belt, 0.12).translate(
        side * (width / 2 - 0.125),
        (profile.roof + profile.belt) / 2 - 0.02,
        (profile.roofFront + profile.roofBack) / 2,
      ),
      new BoxGeometry(0.05, 0.12, (profile.wheelBase - WHEEL_RADIUS - 0.09) * 2).translate(
        side * (width / 2 + 0.005),
        profile.ride + 0.08,
        0,
      ),
    ]),
    new BoxGeometry(width + 0.02, 0.2, 0.18).translate(0, profile.ride + 0.12, -half + 0.02),
    new BoxGeometry(width + 0.02, 0.2, 0.18).translate(0, profile.ride + 0.12, half - 0.02),
    new BoxGeometry(width * 0.5, 0.16, 0.05).translate(0, profile.ride + 0.42, -half - 0.04),
    new BoxGeometry(0.5, 0.12, 0.03).translate(0, profile.ride + 0.3, half + 0.07),
    ...[-1, 1].map((side) =>
      new BoxGeometry(0.14, 0.1, 0.18).translate(side * (width / 2 + 0.06), profile.belt + 0.05, profile.windshield + 0.15),
    ),
  ];
  const front = [-1, 1].map((side) =>
    new BoxGeometry(0.36, 0.11, 0.06).translate(side * (width / 2 - 0.28), profile.hood - 0.08, -half - 0.0),
  );
  const rear = [-1, 1].map((side) =>
    new BoxGeometry(0.42, 0.12, 0.06).translate(side * (width / 2 - 0.26), profile.belt - 0.16, half + 0.01),
  );
  let extra: BufferGeometry | null = null;
  if (model === 'taxi') extra = merged(owned, [tinted(new BoxGeometry(0.7, 0.2, 0.3).translate(0, profile.roof + 0.15, 0.25), '#ffffff')]);
  if (model === 'police')
    extra = merged(owned, [tinted(new BoxGeometry(1.2, 0.12, 0.28).translate(0, profile.roof + 0.11, 0.1), '#ffffff')]);
  return {
    paint: merged(owned, paintParts),
    glass: merged(owned, [cabin]),
    trim: merged(owned, trim),
    front: merged(owned, front),
    rear: merged(owned, rear),
    extra,
  };
}

export interface CarFleet {
  allocate: (model: VehicleModel, color: string) => { model: VehicleModel; slot: number };
  release: (model: VehicleModel, slot: number) => void;
  place: (model: VehicleModel, slot: number, pose: CarPose) => void;
  hide: (model: VehicleModel, slot: number) => void;
  setSiren: (model: VehicleModel, slot: number, on: boolean) => void;
  setWear: (model: VehicleModel, slot: number, burnt: number, wrecked: boolean) => void;
  commit: (time: number) => void;
}

export interface CarPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  lean: number;
  pitch: number;
  steer: number;
  spin: number;
}

export function createFleet(owned: Owned, scene: Scene): CarFleet {
  const paint = keep(
    owned,
    new MeshPhysicalMaterial({ color: '#ffffff', metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }),
  );
  const glass = keep(
    owned,
    new MeshStandardMaterial({
      color: '#0b1016',
      metalness: 0.55,
      roughness: 0.04,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      envMapIntensity: 1.6,
    }),
  );
  const trimMaterial = keep(owned, new MeshStandardMaterial({ color: '#16181b', roughness: 0.6, metalness: 0.2 }));
  const tire = keep(owned, new MeshStandardMaterial({ color: '#141414', roughness: 0.92 }));
  const rim = keep(owned, new MeshStandardMaterial({ color: '#c8ccd0', roughness: 0.28, metalness: 0.9 }));
  const headlight = keep(owned, glowMaterial('#fff6e0', 0.9, 3.5, shared.uNight));
  const taillight = keep(owned, glowMaterial('#ff2236', 0.6, 2.2, shared.uNight));
  const extraMaterial = keep(owned, glowMaterial('#ffffff', 0.9, 1.5, shared.uNight));
  const tireProfile = [
    [0.21, -0.125],
    [0.3, -0.13],
    [0.345, -0.118],
    [WHEEL_RADIUS, -0.09],
    [WHEEL_RADIUS, 0.09],
    [0.345, 0.118],
    [0.3, 0.13],
    [0.21, 0.125],
  ].map(([radius = 0, y = 0]) => new Vector2(radius, y));
  const tireGeometry = merged(owned, [new LatheGeometry(tireProfile, 22).rotateZ(Math.PI / 2)]);
  const rimGeometry = merged(owned, [
    new CylinderGeometry(0.215, 0.215, 0.2, 18).rotateZ(Math.PI / 2),
    new CylinderGeometry(0.07, 0.07, 0.236, 10).rotateZ(Math.PI / 2),
    ...[0, 1, 2, 3, 4].flatMap((spoke) => [new BoxGeometry(0.226, 0.045, 0.38).rotateX((spoke / 5) * Math.PI)]),
  ]);
  interface Entry {
    parts: InstancedMesh[];
    tires: InstancedMesh;
    rims: InstancedMesh;
    free: number[];
    used: Set<number>;
    siren: InstancedMesh | null;
    sirens: Set<number>;
    highest: number;
    paints: Map<number, Color>;
    wrecked: Set<number>;
  }
  const models = new Map<VehicleModel, Entry>();
  const make = (geometry: BufferGeometry, material: Material, cast: boolean, capacity: number): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  };
  const ensure = (model: VehicleModel): Entry => {
    const existing = models.get(model);
    if (existing) return existing;
    const geometry = profileParts(owned, model);
    const parts = [
      make(geometry.paint, paint, true, CAPACITY),
      make(geometry.glass, glass, false, CAPACITY),
      make(geometry.trim, trimMaterial, true, CAPACITY),
      make(geometry.front, headlight, false, CAPACITY),
      make(geometry.rear, taillight, false, CAPACITY),
    ];
    const siren = geometry.extra ? make(geometry.extra, extraMaterial, false, CAPACITY) : null;
    if (siren) parts.push(siren);
    const entry: Entry = {
      parts,
      tires: make(tireGeometry, tire, true, CAPACITY * 4),
      rims: make(rimGeometry, rim, false, CAPACITY * 4),
      free: Array.from({ length: CAPACITY }, (_, index) => CAPACITY - 1 - index),
      used: new Set<number>(),
      siren,
      sirens: new Set<number>(),
      highest: -1,
      paints: new Map<number, Color>(),
      wrecked: new Set<number>(),
    };
    models.set(model, entry);
    return entry;
  };
  const matrix = new Matrix4();
  const wheelMatrix = new Matrix4();
  const local = new Matrix4();
  const quaternion = new Quaternion();
  const wheelTurn = new Quaternion();
  const spinQ = new Quaternion();
  const roll = new Quaternion();
  const pitchQ = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const forward = new Vector3(0, 0, 1);
  const side = new Vector3(1, 0, 0);
  const position = new Vector3();
  const unit = new Vector3(1, 1, 1);
  const zero = new Matrix4().makeScale(0, 0, 0);
  const color = new Color();

  const setCount = (entry: Entry): void => {
    const count = entry.highest + 1;
    for (const mesh of entry.parts) mesh.count = count;
    entry.tires.count = count * 4;
    entry.rims.count = count * 4;
  };
  const hideSlot = (entry: Entry, slot: number): void => {
    for (const mesh of entry.parts) mesh.setMatrixAt(slot, zero);
    for (let wheel = 0; wheel < 4; wheel++) {
      entry.tires.setMatrixAt(slot * 4 + wheel, zero);
      entry.rims.setMatrixAt(slot * 4 + wheel, zero);
    }
  };

  return {
    allocate: (model, paintColor) => {
      const entry = ensure(model);
      const slot = entry.free.pop() ?? 0;
      entry.used.add(slot);
      entry.highest = Math.max(entry.highest, slot);
      color.set(model === 'taxi' ? '#f2c230' : model === 'police' ? '#f4f4f2' : paintColor);
      entry.paints.set(slot, color.clone());
      entry.wrecked.delete(slot);
      entry.parts[0]?.setColorAt(slot, color);
      if (entry.parts[0]?.instanceColor) entry.parts[0].instanceColor.needsUpdate = true;
      setCount(entry);
      return { model, slot };
    },
    release: (model, slot) => {
      const entry = models.get(model);
      if (!entry) return;
      entry.used.delete(slot);
      entry.sirens.delete(slot);
      entry.wrecked.delete(slot);
      entry.free.push(slot);
      hideSlot(entry, slot);
    },
    place: (model, slot, pose) => {
      const entry = models.get(model);
      if (!entry) return;
      const profile = PROFILES[model];
      quaternion
        .setFromAxisAngle(up, pose.yaw)
        .multiply(roll.setFromAxisAngle(forward, pose.lean))
        .multiply(pitchQ.setFromAxisAngle(side, pose.pitch));
      matrix.compose(position.set(pose.x, pose.y, pose.z), quaternion, unit);
      const wreck = entry.wrecked.has(slot);
      for (const [index, mesh] of entry.parts.entries()) mesh.setMatrixAt(slot, wreck && index !== 0 && index !== 2 ? zero : matrix);
      const track = profile.width / 2 - 0.16;
      for (let wheel = 0; wheel < 4; wheel++) {
        const front = wheel < 2;
        const x = wheel % 2 === 0 ? -track : track;
        const z = front ? -profile.wheelBase : profile.wheelBase;
        wheelTurn.setFromAxisAngle(up, front ? pose.steer * 0.55 : 0).multiply(spinQ.setFromAxisAngle(side, pose.spin));
        local.compose(position.set(x, WHEEL_RADIUS, z), wheelTurn, unit);
        wheelMatrix.multiplyMatrices(matrix, local);
        entry.tires.setMatrixAt(slot * 4 + wheel, wheelMatrix);
        entry.rims.setMatrixAt(slot * 4 + wheel, wheelMatrix);
      }
    },
    hide: (model, slot) => {
      const entry = models.get(model);
      if (entry) hideSlot(entry, slot);
    },
    setSiren: (model, slot, on) => {
      const entry = models.get(model);
      if (!entry) return;
      if (on) entry.sirens.add(slot);
      else entry.sirens.delete(slot);
    },
    setWear: (model, slot, burnt, wrecked) => {
      const entry = models.get(model);
      const base = entry?.paints.get(slot);
      if (!entry || !base) return;
      if (wrecked) entry.wrecked.add(slot);
      else entry.wrecked.delete(slot);
      color.copy(base).lerp(CHARRED, Math.min(1, Math.max(0, burnt)));
      entry.parts[0]?.setColorAt(slot, color);
      if (entry.parts[0]?.instanceColor) entry.parts[0].instanceColor.needsUpdate = true;
    },
    commit: (time) => {
      for (const [model, entry] of models) {
        for (const mesh of entry.parts) mesh.instanceMatrix.needsUpdate = true;
        entry.tires.instanceMatrix.needsUpdate = true;
        entry.rims.instanceMatrix.needsUpdate = true;
        if (entry.siren && model === 'police') {
          const blink = Math.sin(time * 14) > 0;
          for (const slot of entry.used) {
            const on = entry.sirens.has(slot);
            color.set(on ? (blink ? '#ff2a2a' : '#2a5bff') : '#30343a');
            if (on) color.multiplyScalar(3);
            entry.siren.setColorAt(slot, color);
          }
          if (entry.siren.instanceColor) entry.siren.instanceColor.needsUpdate = true;
        }
      }
    },
  };
}

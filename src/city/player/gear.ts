import { Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, LinearMipmapLinearFilter, Vector2, Vector3, type Object3D, type Texture } from 'three';
import type { WeaponSlot } from '../sim/state';

export interface Gear {
  view: Record<WeaponSlot, Group>;
  world: Record<WeaponSlot, Group>;
  arms: Group;
  burst: Texture;
}

export function finish(map: Texture, surface: Texture, detail: Texture): MeshStandardMaterial {
  for (const texture of [map, surface, detail]) {
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
  }
  return new MeshStandardMaterial({
    map,
    metalness: 1,
    roughness: 1,
    metalnessMap: surface,
    roughnessMap: surface,
    normalMap: detail,
    normalScale: new Vector2(0.42, 0.42),
  });
}

export function muzzleTip(model: Object3D): Vector3 {
  const point: unknown = model.getObjectByName('shell')?.userData.muzzle;
  if (!Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) throw new Error('Missing muzzle marker');
  return new Vector3().fromArray(point);
}

export function prepareModel(group: Group, material: MeshStandardMaterial): Group {
  group.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.updateMatrix();
    const source = part.geometry.getAttribute('position');
    const positions = new Float32BufferAttribute(new Float32Array(source.count * 3), 3);
    for (let i = 0; i < source.count; i++) positions.setXYZ(i, source.getX(i), source.getY(i), source.getZ(i));
    positions.applyMatrix4(part.matrix);
    part.geometry.setAttribute('position', positions);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
    part.position.setScalar(0);
    part.quaternion.identity();
    part.scale.setScalar(1);
    part.updateMatrix();
    part.material = material;
    part.frustumCulled = false;
    part.castShadow = true;
  });
  return group;
}

export function worldGun(model: Group): Group {
  const socket = new Group();
  const gun = model.clone();
  gun.rotation.y = Math.PI;
  socket.add(gun);
  return socket;
}

export function curve(shell: Object3D, name: string, amount: number): number {
  const keys = shell.userData[`curve_${name}`] as number[];
  const frame = Math.min(1, Math.max(0, amount)) * (keys.length - 1);
  const index = Math.floor(frame);
  const from = keys[index] ?? 0;
  return from + ((keys[index + 1] ?? from) - from) * (frame - index);
}

export function mechanism(model: Object3D) {
  const shell = model.getObjectByName('shell');
  const mag = model.getObjectByName('mag');
  const cycle = model.getObjectByName('cycle');
  if (!shell || !mag || !cycle) throw new Error('Missing gear parts');
  return {
    shell,
    update: (slot: WeaponSlot, fired: number, reload: number, empty: boolean) => {
      const drop = curve(shell, empty ? 'empty' : 'drop', reload);
      const release = empty ? curve(shell, 'release', reload) : 0;
      const rack = empty ? curve(shell, 'rack', reload) : 0;
      const swap = Math.max(0, (drop - 0.86) / 0.14);
      const travel = (slot === 1 ? 0.158 : 0.115) * drop + 0.17 * swap * swap;
      mag.position.set(-0.045 * drop, -travel, (slot === 1 ? -0.055 : 0.045) * drop);
      mag.rotation.z = drop * -0.24;
      const lock = empty && reload < 0.77 && fired >= 0.17 ? 1 : 0;
      cycle.position.z = (slot === 1 ? 0.064 : 0.037) * Math.max(lock, rack, curve(shell, 'cycle', fired));
      return { drop, release, travel };
    },
  };
}

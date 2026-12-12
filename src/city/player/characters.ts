import {
  AdditiveAnimationBlendMode,
  AnimationClip,
  AnimationMixer,
  AnimationUtils,
  Bone,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  SkinnedMesh,
  Skeleton,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  Vector4,
  VectorKeyframeTrack,
  type BufferGeometry,
  type Material,
  type WebGLRenderer,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import gearSizes, { versions as gearVersions } from 'virtual:public-sizes/city/gear';
import { finish, muzzleTip, prepareModel, worldGun, type Gear } from './gear';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import animationSizes, { versions as animationVersions } from 'virtual:public-sizes/city/animations';
import characterSizes, { versions as characterVersions } from 'virtual:public-sizes/city/characters';
import type { CharacterId } from '../packets';
import { createFaceMaterial, type FaceMaterial } from '../render/faceMaterial';

export type Team = CharacterId;

export const CLIP_NAMES = [
  'Idle_Loop',
  'Walk_Loop',
  'Jog_Fwd_Loop',
  'Crouch_Idle_Loop',
  'Crouch_Fwd_Loop',
  'Jump_Start',
  'Jump_Loop',
  'Jump_Land',
  'Rifle_Aim_Neutral',
  'Pistol_Aim_Neutral',
  'Pistol_Reload',
  'Pistol_Shoot',
  'Death01',
  'Hit_Chest',
  'Hit_Head',
] as const;
export type ClipName = (typeof CLIP_NAMES)[number];

const ADDITIVE: readonly ClipName[] = ['Hit_Chest', 'Hit_Head'];
const FALLBACK_XFORM: Record<Team, Vector4> = {
  breakwater: new Vector4(0.5, 0.4775, 0.6664, 0.6664),
  solstice: new Vector4(0.5, 0.5, 0.6665, 0.6665),
};
const RETRIES = 2;

export interface CharacterTemplate {
  team: Team;
  scene: Object3D;
  lod0: Object3D | null;
  clips: Map<ClipName, AnimationClip>;
  outfit: MeshStandardMaterial;
  boots: MeshStandardMaterial;
  headgear: MeshStandardMaterial;
  skinMap: Texture;
  fallback: Texture;
  fallbackXform: Vector4;
  fallbackTint: Color;
  weapons: Record<1 | 2, WeaponRig>;
  hands: Record<'r' | 'l', HandFrame>;
  fingers: FingerJoint[];
  headForward: Vector3;
  rootUp: Vector3;
}

export interface CharacterInstance {
  team: Team;
  root: Group;
  model: Object3D;
  bones: Map<string, Bone>;
  lods: (Object3D | null)[];
  mixer: AnimationMixer;
  face: FaceMaterial;
  skin: MeshStandardMaterial;
  guns: Record<1 | 2, Object3D>;
  muzzles: Record<1 | 2, Vector3>;
  lod: number;
  setLod: (level: number) => void;
  dispose: () => void;
}

export interface CharacterAssets {
  gear: Gear;
  template: (team: Team) => CharacterTemplate;
  teams: readonly Team[];
  topLod: number;
  create: (team: Team, video: Texture) => CharacterInstance;
  dispose: () => void;
}

interface Download {
  name: string;
  url: string;
  bytes: number;
}

function download(directory: 'characters' | 'animations' | 'gear', name: string): Download {
  const key = `city/${directory}/${name}`;
  if (directory === 'gear') return { name, url: `./${key}?v=${gearVersions[key] ?? '0'}`, bytes: gearSizes[key] ?? 1 };
  const sizes = directory === 'characters' ? characterSizes : animationSizes;
  const versions = directory === 'characters' ? characterVersions : animationVersions;
  return { name, url: `./${key}?v=${versions[key] ?? '0'}`, bytes: sizes[key] ?? 1 };
}

const STALL_MS = 15_000;

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      },
      { once: true },
    );
  });
}

async function fetchBytes(item: Download, onBytes: (count: number) => void, signal: AbortSignal): Promise<ArrayBuffer> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt > 0) await pause(500 * attempt, signal);
    let counted = 0;
    const attemptControl = new AbortController();
    const stop = (): void => {
      attemptControl.abort();
    };
    signal.addEventListener('abort', stop, { once: true });
    let stall = setTimeout(stop, STALL_MS);
    try {
      const response = await fetch(item.url, { signal: attemptControl.signal });
      if (!response.ok || !response.body) {
        const permanent = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
        const failure = new Error(`${item.name}: ${response.status}`);
        if (permanent) throw Object.assign(failure, { permanent: true });
        throw failure;
      }
      const reader = response.body.getReader();
      const parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(stall);
        stall = setTimeout(stop, STALL_MS);
        parts.push(value);
        total += value.byteLength;
        const share = Math.min(value.byteLength, Math.max(0, item.bytes - counted));
        counted += share;
        onBytes(share);
      }
      onBytes(Math.max(0, item.bytes - counted));
      const out = new Uint8Array(total);
      let offset = 0;
      for (const part of parts) {
        out.set(part, offset);
        offset += part.byteLength;
      }
      return out.buffer;
    } catch (error) {
      onBytes(-counted);
      if (signal.aborted || (error as { permanent?: boolean }).permanent) throw error;
      lastError = error;
    } finally {
      clearTimeout(stall);
      signal.removeEventListener('abort', stop);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`could not load ${item.name}`);
}

async function decodeImage(buffer: ArrayBuffer, flip: boolean, signal: AbortSignal, size: number): Promise<Texture> {
  const blob = new Blob([buffer], { type: 'image/webp' });
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: flip ? 'flipY' : 'from-image',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
      resizeWidth: size,
      resizeHeight: size,
      resizeQuality: 'high',
    });
    if (signal.aborted) {
      bitmap.close();
      throw new Error('aborted');
    }
    const texture = new Texture(bitmap);
    texture.flipY = false;
    texture.needsUpdate = true;
    const release = () => {
      bitmap.close();
      texture.onUpdate = null;
      texture.removeEventListener('dispose', release);
    };
    texture.onUpdate = release;
    texture.addEventListener('dispose', release);
    return texture;
  }
  const url = URL.createObjectURL(blob);
  try {
    const texture = await new TextureLoader().loadAsync(url);
    texture.flipY = flip;
    return texture;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function boneMap(root: Object3D): Map<string, Bone> {
  const map = new Map<string, Bone>();
  root.traverse((child) => {
    if (child instanceof Bone) map.set(child.name, child);
  });
  return map;
}

function worldRotations(root: Object3D): Map<string, Quaternion> {
  root.updateMatrixWorld(true);
  const out = new Map<string, Quaternion>();
  for (const [name, bone] of boneMap(root)) out.set(name, bone.getWorldQuaternion(new Quaternion()));
  return out;
}

function adaptClip(clip: AnimationClip, canon: Object3D, target: Object3D): AnimationClip {
  const canonWorld = worldRotations(canon);
  const targetWorld = worldRotations(target);
  const canonBones = boneMap(canon);
  const targetBones = boneMap(target);
  const tracks = clip.tracks.flatMap((track) => {
    const [name, property] = track.name.split('.');
    const from = canonBones.get(name ?? '');
    const to = targetBones.get(name ?? '');
    if (!from || !to || !name) return [];
    if (property === 'quaternion') {
      const parentName = from.parent instanceof Bone ? from.parent.name : null;
      const fromParent = parentName ? (canonWorld.get(parentName) ?? new Quaternion()) : new Quaternion();
      const toParent = parentName ? (targetWorld.get(parentName) ?? new Quaternion()) : new Quaternion();
      const offset = fromParent.clone().invert().multiply(toParent);
      const left = offset.clone().invert();
      const right = from.quaternion.clone().invert().multiply(offset).multiply(to.quaternion);
      const values = new Float32Array(track.values.length);
      const q = new Quaternion();
      for (let index = 0; index < values.length; index += 4) {
        q.fromArray(track.values, index);
        q.premultiply(left).multiply(right);
        q.toArray(values, index);
      }
      return [new QuaternionKeyframeTrack(track.name, Array.from(track.times), Array.from(values))];
    }
    if (property === 'position' && name === 'pelvis') {
      const scale = to.position.length() / Math.max(0.01, from.position.length());
      const values = new Float32Array(track.values.length);
      for (let index = 0; index < values.length; index += 3) {
        values[index] = to.position.x + ((track.values[index] ?? 0) - from.position.x) * scale;
        values[index + 1] = to.position.y + ((track.values[index + 1] ?? 0) - from.position.y) * scale;
        values[index + 2] = to.position.z + ((track.values[index + 2] ?? 0) - from.position.z) * scale;
      }
      return [new VectorKeyframeTrack(track.name, Array.from(track.times), Array.from(values))];
    }
    return [];
  });
  return new AnimationClip(clip.name, clip.duration, tracks);
}

export interface HandTarget {
  wrist: Vector3;
  dir: Vector3;
  width: Vector3;
  contact: Vector3;
}

export interface WeaponRig {
  anchor: Matrix4;
  right: HandTarget;
  left: HandTarget;
  muzzle: Vector3;
}

export interface HandFrame {
  dir: Vector3;
  width: Vector3;
}

export interface FingerJoint {
  name: string;
  finger: string;
  segment: number;
  rest: Quaternion;
  axis: Vector3;
}

const target = (
  wrist: [number, number, number],
  dir: [number, number, number],
  width: [number, number, number],
  contact: [number, number, number],
): HandTarget => ({
  wrist: new Vector3(...wrist),
  dir: new Vector3(...dir).normalize(),
  width: new Vector3(...width).normalize(),
  contact: new Vector3(...contact),
});

const RIFLE_HANDS = {
  right: target([-0.03, -0.065, -0.065], [0.3, 0.55, 0.78], [0.15, -0.95, -0.25], [0, -0.035, 0]),
  left: target([0.035, -0.035, 0.2], [-0.35, 0.3, 0.88], [-0.85, -0.45, 0.2], [0, 0.03, 0.27]),
};
const PISTOL_HANDS = {
  right: target([0, -0.055, -0.065], [0.3, 0.55, 0.78], [0.15, -0.95, -0.25], [0, -0.015, -0.01]),
  left: target([0.05, -0.075, -0.05], [-0.55, 0.35, 0.75], [-0.4, -0.85, 0.2], [0, -0.015, -0.01]),
};
const RIFLE_YAW = 0.75;
const PISTOL_YAW = 0.15;

function weaponRigs(scene: Object3D, guns: Gear['world']): Record<1 | 2, WeaponRig> {
  scene.updateMatrixWorld(true);
  const bones = boneMap(scene);
  const at = (name: string): Vector3 => bones.get(name)?.getWorldPosition(new Vector3()) ?? new Vector3();
  const chest = bones.get('spine_03');
  const inverse = chest ? chest.matrixWorld.clone().invert() : new Matrix4();
  const shoulder = at('upperarm_r');
  const center = shoulder.clone().lerp(at('upperarm_l'), 0.5);
  const make = (yaw: number, grip: Vector3, hands: { right: HandTarget; left: HandTarget }, muzzle: Vector3): WeaponRig => ({
    anchor: inverse.clone().multiply(new Matrix4().makeRotationY(yaw).setPosition(grip)),
    right: hands.right,
    left: hands.left,
    muzzle,
  });
  const butt = shoulder.clone().add(new Vector3(0.04, 0.08, 0.07));
  const rifleGrip = butt.clone().add(new Vector3(0, -0.06, 0.27).applyAxisAngle(new Vector3(0, 1, 0), RIFLE_YAW));
  const pistolGrip = center.clone().add(new Vector3(-0.04, -0.12, 0.42));
  return {
    1: make(RIFLE_YAW, rifleGrip, RIFLE_HANDS, muzzleTip(guns[1]).applyAxisAngle(new Vector3(0, 1, 0), Math.PI)),
    2: make(PISTOL_YAW, pistolGrip, PISTOL_HANDS, muzzleTip(guns[2]).applyAxisAngle(new Vector3(0, 1, 0), Math.PI)),
  };
}

function handFrames(scene: Object3D): Record<'r' | 'l', HandFrame> {
  scene.updateMatrixWorld(true);
  const bones = boneMap(scene);
  const frame = (side: 'r' | 'l'): HandFrame => {
    const hand = bones.get(`hand_${side}`);
    const local = (name: string): Vector3 =>
      hand ? hand.worldToLocal(bones.get(name)?.getWorldPosition(new Vector3()) ?? new Vector3()) : new Vector3();
    return {
      dir: local(`middle_01_${side}`).normalize(),
      width: local(`pinky_01_${side}`)
        .sub(local(`index_01_${side}`))
        .normalize(),
    };
  };
  return { r: frame('r'), l: frame('l') };
}

function fingerJoints(scene: Object3D): FingerJoint[] {
  scene.updateMatrixWorld(true);
  const bones = boneMap(scene);
  const at = (name: string): Vector3 => bones.get(name)?.getWorldPosition(new Vector3()) ?? new Vector3();
  const joints: FingerJoint[] = [];
  for (const side of ['r', 'l']) {
    const hand = at(`hand_${side}`);
    const dir = at(`middle_01_${side}`).sub(hand).normalize();
    const width = at(`pinky_01_${side}`).sub(at(`index_01_${side}`)).normalize();
    const normal = dir.clone().cross(width).normalize();
    const bend = at(`middle_03_${side}`).sub(at(`middle_02_${side}`)).normalize().sub(at(`middle_02_${side}`).sub(at(`middle_01_${side}`)).normalize());
    const palm = normal.multiplyScalar(bend.dot(normal) >= 0 ? 1 : -1);
    for (const finger of ['index', 'middle', 'ring', 'pinky']) {
      for (const segment of [1, 2, 3]) {
        const name = `${finger}_0${segment}_${side}`;
        const bone = bones.get(name);
        if (!bone) continue;
        const from = segment === 3 ? at(`${finger}_02_${side}`) : at(name);
        const to = segment === 3 ? at(name) : at(`${finger}_0${segment + 1}_${side}`);
        const axis = to.sub(from).normalize().cross(palm).normalize();
        axis.applyQuaternion(bone.getWorldQuaternion(new Quaternion()).invert());
        joints.push({ name, finger, segment, rest: bone.quaternion.clone(), axis });
      }
    }
  }
  return joints;
}

export async function loadCharacters(
  renderer: WebGLRenderer,
  compact: boolean,
  teams: readonly Team[],
  own: Team,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<CharacterAssets> {
  const textureSize = { outfit: 1024, normal: 512, headgear: 256, skin: 512, boots: 512 };
  const sizes: Record<string, number> = compact
    ? { outfit: 384, normal: 192, headgear: 128, skin: 256, boots: 192, finish: 512, surface: 320, detail: 320, burst: 128 }
    : { outfit: 512, normal: 256, headgear: 192, skin: 384, boots: 256, finish: 704, surface: 416, detail: 416, burst: 192 };
  const files: Record<string, Download> = {
    animations: download('animations', 'humans.glb'),
    arms: download('gear', `${own}-arms.glb`),
    finish: download('gear', 'finish-small.webp'),
    surface: download('gear', 'surface-small.webp'),
    detail: download('gear', 'detail-small.webp'),
    burst: download('gear', 'burst.webp'),
    rifle: download('gear', 'marlin-world.glb'),
    pistol: download('gear', 'pebble-world.glb'),
    marlin: download('gear', compact ? 'marlin-phone.glb' : 'marlin-view.glb'),
    pebble: download('gear', compact ? 'pebble-phone.glb' : 'pebble-view.glb'),
    skin: download('characters', `skin-${textureSize.skin}.webp`),
    boots: download('characters', `boots-${textureSize.boots}.webp`),
  };
  for (const team of teams) {
    files[`${team}:lods`] = download('characters', `${team}-lods.glb`);
    if (!compact) files[`${team}:lod0`] = download('characters', `${team}-lod0.glb`);
    files[`${team}:outfit`] = download('characters', `${team}-outfit-${textureSize.outfit}.webp`);
    files[`${team}:normal`] = download('characters', `${team}-normal-${textureSize.normal}.webp`);
    files[`${team}:headgear`] = download('characters', `${team}-headgear-${textureSize.headgear}.webp`);
    files[`${team}:face`] = download('characters', `${team}-face.webp`);
  }
  const total = Object.values(files).reduce((sum, item) => sum + item.bytes, 0);
  let loaded = 0;
  const count = (bytes: number): void => {
    loaded += bytes;
    onProgress(Math.min(1, Math.max(0, loaded / total)));
  };

  const disposables: { dispose: () => void }[] = [];
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const geometries = new Set<BufferGeometry>();
  const placeholders = new Set<Material>();
  const check = (): void => {
    if (signal.aborted) throw new Error('aborted');
  };
  try {
    const entries = Object.entries(files);
    const buffers = new Map<string, ArrayBuffer>();
    const limit = compact ? 2 : 4;
    let next = 0;
    await Promise.all(
      Array.from({ length: limit }, async () => {
        while (next < entries.length) {
          const entry = entries[next++];
          if (!entry) break;
          buffers.set(entry[0], await fetchBytes(entry[1], count, signal));
        }
      }),
    );
    const buffer = (key: string): ArrayBuffer => {
      const found = buffers.get(key);
      if (!found) throw new Error(`missing ${key}`);
      buffers.delete(key);
      return found;
    };
    const texture = async (key: string, color: boolean): Promise<Texture> => {
      check();
      const size = sizes[key.slice(key.lastIndexOf(':') + 1)] ?? 256;
      const made = await decodeImage(buffer(key), false, signal, size);
      disposables.push(made);
      check();
      if (color) made.colorSpace = SRGBColorSpace;
      made.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      renderer.initTexture(made);
      return made;
    };
    const image = async (key: string): Promise<Texture> => {
      check();
      const made = await decodeImage(buffer(key), true, signal, compact ? 128 : 192);
      disposables.push(made);
      check();
      made.colorSpace = SRGBColorSpace;
      renderer.initTexture(made);
      return made;
    };
    const parseGltf = async (key: string): Promise<GLTF> => {
      check();
      const parsed = await gltf.parseAsync(buffer(key), './city/characters/');
      parsed.scene.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        geometries.add(child.geometry);
        placeholders.add(child.material as Material);
      });
      check();
      return parsed;
    };
    const animations = await parseGltf('animations');
    const skinMap = await texture('skin', true);
    const bootsMap = await texture('boots', true);
    const boots = new MeshStandardMaterial({ map: bootsMap, roughness: 0.55, metalness: 0 });
    disposables.push(boots);
    const gunMaterial = finish(await texture('finish', true), await texture('surface', false), await texture('detail', false));
    disposables.push(gunMaterial);
    const world = {
      1: prepareModel((await parseGltf('rifle')).scene, gunMaterial),
      2: prepareModel((await parseGltf('pistol')).scene, gunMaterial),
    };
    const templates: Partial<Record<Team, CharacterTemplate>> = {};
    for (const team of teams) {
      const lods = await parseGltf(`${team}:lods`);
      const lod0 = compact ? null : await parseGltf(`${team}:lod0`);
      const outfitMap = await texture(`${team}:outfit`, true);
      const normalMap = await texture(`${team}:normal`, false);
      const headgearMap = await texture(`${team}:headgear`, true);
      const fallback = await image(`${team}:face`);
      const outfit = new MeshStandardMaterial({ map: outfitMap, normalMap, roughness: 0.86, metalness: 0 });
      const headgear = new MeshStandardMaterial({ map: headgearMap, roughness: team === 'breakwater' ? 0.48 : 0.85, metalness: 0 });
      disposables.push(outfit, headgear);
      for (const scene of [lods.scene, lod0?.scene]) {
        scene?.traverse((child) => {
          if (!(child instanceof SkinnedMesh)) return;
          const material = child.material as Material;
          if (material.name === 'Face') {
            const faceUv = child.geometry.getAttribute('uv1');
            if (faceUv) child.geometry.setAttribute('faceUv', faceUv);
          }
          child.geometry.deleteAttribute('uv1');
          if (material.name === 'Outfit') child.material = outfit;
          else if (material.name === 'Boots') child.material = boots;
          else if (material.name === 'Headgear') child.material = headgear;
        });
      }
      const clips = new Map<ClipName, AnimationClip>();
      for (const clip of animations.animations) {
        if (!(CLIP_NAMES as readonly string[]).includes(clip.name)) continue;
        const adapted = adaptClip(clip, animations.scene, lods.scene);
        if (ADDITIVE.includes(clip.name as ClipName)) AnimationUtils.makeClipAdditive(adapted);
        clips.set(clip.name as ClipName, adapted);
      }
      const rootBone = boneMap(lods.scene).get('root');
      const rootUp = new Vector3(0, 1, 0);
      if (rootBone) rootUp.applyQuaternion(rootBone.getWorldQuaternion(new Quaternion()).invert());
      templates[team] = {
        team,
        scene: lods.scene,
        lod0: lod0?.scene ?? null,
        clips,
        outfit,
        boots,
        headgear,
        skinMap,
        fallback,
        fallbackXform: FALLBACK_XFORM[team],
        fallbackTint: team === 'breakwater' ? new Color(0.42, 0.25, 0.17) : new Color(0.46, 0.27, 0.18),
        weapons: weaponRigs(lods.scene, world),
        hands: handFrames(lods.scene),
        fingers: fingerJoints(lods.scene),
        headForward: new Vector3(0, 0, 1).applyQuaternion(
          boneMap(lods.scene).get('Head')?.getWorldQuaternion(new Quaternion()).invert() ?? new Quaternion(),
        ),
        rootUp,
      };
    }
    const templateOf = (team: Team): CharacterTemplate => {
      const found = templates[team];
      if (!found) throw new Error(`character ${team} was not loaded`);
      return found;
    };

    const model = async (name: string): Promise<Group> => prepareModel((await parseGltf(name)).scene, gunMaterial);
    const gear: Gear = {
      world,
      view: { 1: await model('marlin'), 2: await model('pebble') },
      arms: await model('arms'),
      burst: await texture('burst', true),
    };
    for (const material of placeholders) material.dispose();
    const create = (team: Team, video: Texture): CharacterInstance => {
      const template = templateOf(team);
      const model = cloneSkinned(template.scene);
      const bones = boneMap(model);
      let sharedSkeleton: Skeleton | null = null;
      model.traverse((child) => {
        if (!(child instanceof SkinnedMesh)) return;
        if (sharedSkeleton) child.bind(sharedSkeleton, child.bindMatrix);
        else sharedSkeleton = child.skeleton;
      });
      const skin = new MeshStandardMaterial({ map: template.skinMap, roughness: 0.6, metalness: 0, color: new Color(1, 1, 1) });
      skin.name = 'Skin';
      const face = createFaceMaterial(template.skinMap, template.fallback, template.fallbackXform, video);
      const levels: (Object3D | null)[] = [null, null, null, null];
      const holders: Object3D[] = [];
      model.traverse((child) => {
        if (child instanceof SkinnedMesh && child.parent && !holders.includes(child.parent) && !(child.parent instanceof Bone))
          holders.push(child.parent === model ? child : child.parent);
      });
      const meshGroups = holders.filter((holder) => holder !== model);
      meshGroups.sort((a, b) => triangles(b) - triangles(a));
      meshGroups.forEach((group, index) => {
        levels[index + 1] = group;
      });
      const armature = bones.get('root')?.parent ?? model;
      if (template.lod0) {
        const lod0 = new Group();
        let lod0Skeleton: Skeleton | null = null;
        template.lod0.traverse((child) => {
          if (!(child instanceof SkinnedMesh)) return;
          lod0Skeleton ??= new Skeleton(
            child.skeleton.bones.map((bone) => bones.get(bone.name) ?? bone),
            child.skeleton.boneInverses.map((inverse) => inverse.clone()),
          );
          const skeleton = lod0Skeleton;
          const mesh = new SkinnedMesh(child.geometry, child.material);
          mesh.name = child.name;
          mesh.bind(skeleton, child.bindMatrix.clone());
          lod0.add(mesh);
        });
        armature.add(lod0);
        levels[0] = lod0;
      }
      model.traverse((child) => {
        if (!(child instanceof SkinnedMesh)) return;
        const name = (child.material as Material).name;
        if (name === 'Skin') child.material = skin;
        if (name === 'Face') child.material = face.material;
        child.frustumCulled = false;
        child.castShadow = true;
        child.receiveShadow = true;
      });
      const chest = bones.get('spine_03');
      const rifle = worldGun(gear.world[1]);
      const pistol = worldGun(gear.world[2]);
      for (const [gun, rig] of [
        [rifle, template.weapons[1]],
        [pistol, template.weapons[2]],
      ] as const) {
        gun.matrixAutoUpdate = false;
        gun.matrix.copy(rig.anchor);
        gun.castShadow = true;
        gun.frustumCulled = false;
        chest?.add(gun);
      }
      const root = new Group();
      model.rotation.y = Math.PI;
      root.add(model);
      const mixer = new AnimationMixer(model);
      for (const name of ADDITIVE) {
        const clip = template.clips.get(name);
        if (clip) mixer.clipAction(clip).blendMode = AdditiveAnimationBlendMode;
      }
      const instance: CharacterInstance = {
        team,
        root,
        model,
        bones,
        lods: levels,
        mixer,
        face,
        skin,
        guns: { 1: rifle, 2: pistol },
        muzzles: { 1: template.weapons[1].muzzle, 2: template.weapons[2].muzzle },
        lod: -1,
        setLod: (level) => {
          let wanted = Math.max(0, Math.min(3, level));
          while (wanted < 3 && !levels[wanted]) wanted += 1;
          if (wanted === instance.lod) return;
          instance.lod = wanted;
          levels.forEach((group, index) => {
            if (group) group.visible = index === wanted;
          });
        },
        dispose: () => {
          mixer.stopAllAction();
          mixer.uncacheRoot(model);
          const skeletons = new Set<Skeleton>();
          model.traverse((child) => {
            if (child instanceof SkinnedMesh) skeletons.add(child.skeleton);
          });
          for (const skeleton of skeletons) skeleton.dispose();
          skin.dispose();
          face.material.dispose();
          rifle.removeFromParent();
          pistol.removeFromParent();
          root.clear();
        },
      };
      instance.setLod(compact ? 1 : 0);
      return instance;
    };

    return {
      gear,
      template: templateOf,
      teams,
      topLod: compact ? 1 : 0,
      create,
      dispose: () => {
        for (const item of disposables) item.dispose();
        for (const geometry of geometries) geometry.dispose();
        disposables.length = 0;
      },
    };
  } catch (error) {
    for (const item of disposables) item.dispose();
    for (const geometry of geometries) geometry.dispose();
    for (const material of placeholders) material.dispose();
    throw error;
  }
}

function triangles(root: Object3D): number {
  let count = 0;
  root.traverse((child) => {
    if (child instanceof SkinnedMesh) count += (child.geometry.index?.count ?? child.geometry.getAttribute('position').count) / 3;
  });
  return count;
}

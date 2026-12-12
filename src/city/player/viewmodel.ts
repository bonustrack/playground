import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type BufferGeometry,
  type Material,
  type Vector3,
} from 'three';
import type { Owned } from '../../race/visuals';
import type { WeaponSlot } from '../sim/state';

export interface ViewState {
  slot: WeaponSlot;
  dt: number;
  speed: number;
  grounded: boolean;
  sprinting: boolean;
  turnX: number;
  turnY: number;
  aiming: number;
  reload: number;
  equip: number;
  alive: boolean;
}

export interface Viewmodel {
  scene: Scene;
  camera: PerspectiveCamera;
  update: (state: ViewState) => void;
  fire: () => void;
  muzzle: (target: Vector3) => Vector3;
  resize: (aspect: number) => void;
}

const REST: Record<WeaponSlot, readonly [number, number, number]> = { 1: [0.16, -0.17, -0.42], 2: [0.14, -0.15, -0.38] };
const AIM: Record<WeaponSlot, readonly [number, number, number]> = { 1: [0, -0.112, -0.28], 2: [0, -0.098, -0.27] };

function flashTexture(owned: Owned): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255, 250, 225, 1)');
    gradient.addColorStop(0.35, 'rgba(255, 196, 92, 0.85)');
    gradient.addColorStop(1, 'rgba(255, 120, 40, 0)');
    context.fillStyle = gradient;
    context.beginPath();
    for (let point = 0; point < 12; point++) {
      const radius = point % 2 === 0 ? 31 : 12;
      const angle = (point / 12) * Math.PI * 2;
      context.lineTo(32 + Math.cos(angle) * radius, 32 + Math.sin(angle) * radius);
    }
    context.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  owned.textures.push(texture);
  return texture;
}

export function createViewmodel(owned: Owned, aspect: number): Viewmodel {
  const scene = new Scene();
  const camera = new PerspectiveCamera(52, aspect, 0.01, 10);
  scene.add(camera);
  scene.add(new HemisphereLight('#e6eef6', '#8a7660', 2.2));
  const key = new DirectionalLight('#fff2de', 2.6);
  key.position.set(-0.6, 1, 0.4);
  scene.add(key);
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const box = (w: number, h: number, d: number): BoxGeometry => {
    const geometry = new BoxGeometry(w, h, d);
    geometries.push(geometry);
    return geometry;
  };
  const material = (color: string, roughness: number, metalness: number): MeshStandardMaterial => {
    const made = new MeshStandardMaterial({ color, roughness, metalness });
    materials.push(made);
    return made;
  };
  const polymer = material('#3a3f48', 0.6, 0.1);
  const steel = material('#6b737d', 0.38, 0.6);
  const copper = material('#4f8f7f', 0.45, 0.5);
  const turquoise = material('#2aa1a6', 0.5, 0.3);
  const glove = material('#30343c', 0.8, 0);
  const part = (geometry: BufferGeometry, made: Material, x: number, y: number, z: number, rx = 0): Mesh => {
    const mesh = new Mesh(geometry, made);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    return mesh;
  };

  const marlin = new Group();
  const barrel = new CylinderGeometry(0.011, 0.011, 0.3, 10);
  barrel.rotateX(Math.PI / 2);
  geometries.push(barrel);
  const magazine = part(box(0.034, 0.15, 0.07), polymer, 0, -0.1, -0.06, 0.28);
  marlin.add(
    part(box(0.056, 0.085, 0.4), polymer, 0, 0, 0),
    part(box(0.05, 0.06, 0.22), copper, 0, -0.004, -0.27),
    part(barrel, steel, 0, 0.012, -0.47),
    part(box(0.018, 0.03, 0.16), steel, 0, 0.055, -0.04),
    part(box(0.046, 0.085, 0.22), polymer, 0, -0.02, 0.28),
    part(box(0.03, 0.09, 0.045), polymer, 0, -0.08, 0.1, -0.3),
    part(box(0.058, 0.012, 0.08), turquoise, 0, 0.045, -0.2),
    magazine,
  );
  const pebble = new Group();
  pebble.add(
    part(box(0.034, 0.04, 0.19), steel, 0, 0.02, -0.02),
    part(box(0.032, 0.032, 0.17), polymer, 0, -0.016, -0.01),
    part(box(0.03, 0.11, 0.05), polymer, 0, -0.08, 0.05, -0.22),
    part(box(0.036, 0.008, 0.12), turquoise, 0, 0.044, -0.03),
  );
  const hands = new Group();
  const handGeometry = box(0.07, 0.08, 0.13);
  const sleeveGeometry = box(0.085, 0.085, 0.32);
  const right = new Group();
  right.add(part(handGeometry, glove, 0, 0, 0), part(sleeveGeometry, glove, 0.01, -0.01, 0.2));
  const left = new Group();
  left.add(part(handGeometry, glove, 0, 0, 0), part(sleeveGeometry, glove, -0.01, -0.01, 0.2));
  hands.add(right, left);
  const rig = new Group();
  rig.add(marlin, pebble, hands);
  camera.add(rig);
  const flashMaterial = new SpriteMaterial({ map: flashTexture(owned), blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  materials.push(flashMaterial);
  const flash = new Sprite(flashMaterial);
  flash.visible = false;
  rig.add(flash);
  owned.geometries.push(...geometries);
  owned.materials.push(...materials);

  let phase = 0;
  let sprint = 0;
  let kick = 0;
  let flashLife = 0;
  let fired = false;
  let swayX = 0;
  let swayY = 0;
  let shown: WeaponSlot = 1;

  return {
    scene,
    camera,
    muzzle: (target) => flash.getWorldPosition(target),
    resize: (next) => {
      camera.aspect = next;
      camera.updateProjectionMatrix();
    },
    fire: () => {
      kick = Math.min(1.4, kick + 1);
      fired = true;
      flash.material.rotation = Math.random() * Math.PI * 2;
    },
    update: (state) => {
      const { dt, slot } = state;
      shown = slot;
      marlin.visible = slot === 1;
      pebble.visible = slot === 2;
      rig.visible = state.alive;
      const moving = state.grounded ? Math.min(1, state.speed / 4.8) : 0;
      sprint += ((state.sprinting ? 1 : 0) - sprint) * Math.min(1, dt * 20);
      phase += dt * (6 + moving * 5 + sprint * 4) * (moving > 0.05 ? 1 : 0.25);
      kick *= Math.exp(-dt * 16);
      swayX += (Math.max(-0.05, Math.min(0.05, state.turnX * 0.02)) - swayX) * Math.min(1, dt * 10);
      swayY += (Math.max(-0.04, Math.min(0.04, state.turnY * 0.02)) - swayY) * Math.min(1, dt * 10);
      const rest = REST[shown];
      const aim = AIM[shown];
      const a = state.aiming;
      const bob = 1 - a * 0.8;
      const reloadDip = state.reload >= 0 ? Math.sin(Math.min(1, state.reload) * Math.PI) : 0;
      const raise = state.equip >= 0 ? 1 - Math.min(1, state.equip) : 0;
      rig.position.set(
        rest[0] + (aim[0] - rest[0]) * a + Math.sin(phase) * 0.011 * moving * bob + swayX,
        rest[1] + (aim[1] - rest[1]) * a + Math.abs(Math.cos(phase)) * 0.009 * moving * bob + Math.sin(phase * 0.5) * 0.0025 * bob - reloadDip * 0.07 - sprint * 0.04 - raise * 0.22 + swayY,
        rest[2] + (aim[2] - rest[2]) * a + kick * (slot === 1 ? 0.035 : 0.05),
      );
      rig.rotation.set(kick * 0.07 - sprint * 0.25 - reloadDip * 0.55 - raise * 0.6, sprint * 0.7 - swayX * 2, -sprint * 0.3 + reloadDip * 0.4 - swayX * 1.5);
      magazine.position.y = -0.1 - (state.reload > 0.2 && state.reload < 0.6 ? 0.16 : 0);
      right.position.set(0.005, slot === 1 ? -0.075 : -0.07, slot === 1 ? 0.1 : 0.06);
      right.rotation.x = -0.3;
      left.position.set(slot === 1 ? -0.02 : -0.03, slot === 1 ? -0.035 : -0.085, slot === 1 ? -0.24 : 0.07);
      left.rotation.set(slot === 1 ? 0.15 : -0.3, slot === 1 ? 0.2 : 0.35, 0);
      flashLife = fired ? 0.05 : flashLife - dt;
      fired = false;
      flash.visible = flashLife > 0 && state.alive;
      const tip = slot === 1 ? -0.62 : -0.115;
      flash.position.set(0, slot === 1 ? 0.012 : 0.02, tip);
      flash.scale.setScalar(slot === 1 ? 0.16 : 0.12);
    },
  };
}

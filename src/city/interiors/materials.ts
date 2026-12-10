import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  type CanvasTexture,
  type Material,
  type Texture,
  type WebGLRenderTarget,
} from 'three';
import type { GameContext } from '../core/types';
import { paintClubNeon } from './signs';

interface MaterialDef {
  file?: string;
  color?: string;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  basic?: number;
  opacity?: number;
  double?: boolean;
  env?: number;
  repeat?: boolean;
}

const DEFS: Record<string, MaterialDef> = {
  paint: { roughness: 0.9 },
  satin: { roughness: 0.45 },
  gloss: { roughness: 0.2, env: 0.8 },
  marble: { file: 'floor-marble.jpg', roughness: 0.16, env: 0.9 },
  wood: { file: 'floor-wood.jpg', roughness: 0.4, env: 0.55 },
  vinyl: { file: 'floor-vinyl.jpg', roughness: 0.36, env: 0.5 },
  concrete: { file: '../textures/concrete.jpg', roughness: 0.62, env: 0.35 },
  brick: { file: 'wall-brick.jpg', roughness: 0.92, env: 0.15 },
  panel: { file: 'wall-panel.jpg', roughness: 0.45, env: 0.5 },
  gunwall: { file: 'gunwall.jpg', roughness: 0.6, repeat: false, emissive: 0.08 },
  snacks: { file: 'snacks.jpg', roughness: 0.55, repeat: false, emissive: 0.14 },
  fridge: { file: 'fridge.jpg', roughness: 0.2, repeat: false, emissive: 0.75, env: 0.6 },
  backbar: { file: 'backbar.jpg', roughness: 0.25, repeat: false, emissive: 1.1 },
  atm: { file: 'atm.jpg', roughness: 0.3, metalness: 0.35, repeat: false, emissive: 0.3, env: 0.9 },
  elevator: { file: 'elevator.jpg', roughness: 0.28, metalness: 0.5, repeat: false, env: 1 },
  vault: { file: 'vault.jpg', roughness: 0.3, metalness: 0.55, repeat: false, env: 1 },
  shutter: { file: 'shutter.jpg', roughness: 0.5, metalness: 0.45, env: 0.6 },
  art: { file: 'art.jpg', roughness: 0.85, repeat: false, emissive: 0.05 },
  metal: { roughness: 0.32, metalness: 0.85, env: 1 },
  chrome: { roughness: 0.1, metalness: 1, env: 1.2 },
  brass: { roughness: 0.26, metalness: 1, env: 1.1 },
  fabric: { roughness: 0.97, env: 0.2 },
  leather: { roughness: 0.42, env: 0.6 },
  plastic: { roughness: 0.38, env: 0.6 },
  rubber: { roughness: 0.95, env: 0.1 },
  leaf: { roughness: 0.65, double: true, env: 0.4 },
  glass: { opacity: 0.16, roughness: 0.03, env: 1.6 },
  light: { basic: 1.8 },
  neon: { basic: 3.2 },
  screen: { basic: 1.15 },
  dim: { basic: 0.85 },
  outside: { basic: 1 },
};

export interface InteriorMaterials {
  ensure: (keys: Iterable<string>) => Promise<void>;
  get: (key: string) => Material;
  decal: (strength: number) => Material;
  blob: () => Material;
  softTexture: () => CanvasTexture;
  sign: (kind: 'club') => Material;
  envMap: () => Texture | null;
  dim: (factor: number) => void;
  dispose: () => void;
}

function buildEnvironment(ctx: GameContext): WebGLRenderTarget | null {
  try {
    const scene = new Scene();
    const geometries = [new BoxGeometry(14, 5, 14), new PlaneGeometry(2.4, 0.7)];
    const wall = new MeshBasicMaterial({ color: '#5d5853', side: BackSide });
    const panel = new MeshBasicMaterial({ color: new Color('#fff6e8').multiplyScalar(7) });
    const warm = new MeshBasicMaterial({ color: new Color('#ffd7a3').multiplyScalar(2.2) });
    const room = new Mesh(geometries[0], wall);
    room.position.y = 1.5;
    scene.add(room);
    for (const x of [-3.5, 0, 3.5]) {
      for (const z of [-3.5, 0, 3.5]) {
        const light = new Mesh(geometries[1], panel);
        light.rotation.x = Math.PI / 2;
        light.position.set(x, 3.95, z);
        scene.add(light);
      }
    }
    for (const side of [-1, 1]) {
      const strip = new Mesh(geometries[1], warm);
      strip.scale.set(4, 2, 1);
      strip.position.set(side * 6.9, 1.6, 0);
      strip.rotation.y = (side * -Math.PI) / 2;
      scene.add(strip);
    }
    const generator = new PMREMGenerator(ctx.three.renderer);
    const target = generator.fromScene(scene, 0.035, 0.1, 50);
    generator.dispose();
    for (const geometry of geometries) geometry.dispose();
    wall.dispose();
    panel.dispose();
    warm.dispose();
    return target;
  } catch {
    return null;
  }
}

export function createInteriorMaterials(ctx: GameContext): InteriorMaterials {
  const textures = new Map<string, Texture | null>();
  const pending = new Map<string, Promise<void>>();
  const materials = new Map<string, Material>();
  let environment: WebGLRenderTarget | null = null;
  let environmentTried = false;
  let soft: CanvasTexture | null = null;
  let round: CanvasTexture | null = null;
  const decals = new Map<string, Material>();
  let blobMaterial: Material | null = null;
  let clubSign: Material | null = null;

  const envMap = (): Texture | null => {
    if (!environmentTried) {
      environmentTried = true;
      environment = buildEnvironment(ctx);
    }
    return environment?.texture ?? null;
  };

  const load = (key: string): Promise<void> => {
    const def = DEFS[key];
    if (!def?.file || textures.has(key)) return Promise.resolve();
    const existing = pending.get(key);
    if (existing) return existing;
    const file = def.file.startsWith('../textures/') ? def.file.slice('../textures/'.length) : `../interiors/${def.file}`;
    const promise = ctx.textures.load(file, { repeat: def.repeat ?? true }).then((texture) => {
      textures.set(key, texture);
    });
    pending.set(key, promise);
    return promise;
  };

  const create = (key: string): Material => {
    const def = DEFS[key] ?? DEFS.paint ?? {};
    if (def.basic !== undefined) {
      const material = new MeshBasicMaterial({ color: new Color('#ffffff').multiplyScalar(def.basic), vertexColors: true });
      ctx.owned.materials.push(material);
      return material;
    }
    const map = def.file ? (textures.get(key) ?? null) : null;
    const material = new MeshStandardMaterial({
      color: def.color ?? '#ffffff',
      map,
      roughness: def.roughness ?? 0.8,
      metalness: def.metalness ?? 0,
      vertexColors: true,
      envMap: envMap(),
      envMapIntensity: def.env ?? 0.35,
      ...(def.double ? { side: DoubleSide } : {}),
      ...(def.opacity !== undefined ? { transparent: true, opacity: def.opacity, depthWrite: false } : {}),
      ...(def.emissive && map ? { emissive: '#ffffff', emissiveMap: map, emissiveIntensity: def.emissive } : {}),
    });
    ctx.owned.materials.push(material);
    return material;
  };

  const softTexture = (): CanvasTexture => {
    soft ??= ctx.textures.paint(128, 128, (context) => {
      context.clearRect(0, 0, 128, 128);
      context.filter = 'blur(14px)';
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.roundRect(30, 30, 68, 68, 12);
      context.fill();
    });
    return soft;
  };

  const roundTexture = (): CanvasTexture => {
    round ??= ctx.textures.paint(64, 64, (context) => {
      const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
      gradient.addColorStop(0.55, 'rgba(255,255,255,0.5)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    });
    return round;
  };

  return {
    ensure: async (keys) => {
      await Promise.all([...keys].map(load));
    },
    get: (key) => {
      let material = materials.get(key);
      if (!material) {
        material = create(key);
        materials.set(key, material);
      }
      return material;
    },
    decal: (strength) => {
      const key = strength < 0.95 ? 'soft' : 'strong';
      let material = decals.get(key);
      if (!material) {
        material = new MeshBasicMaterial({
          color: '#000000',
          map: softTexture(),
          transparent: true,
          opacity: key === 'soft' ? 0.38 : 0.58,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        ctx.owned.materials.push(material);
        decals.set(key, material);
      }
      return material;
    },
    blob: () => {
      blobMaterial ??= new MeshBasicMaterial({
        color: '#000000',
        map: roundTexture(),
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      if (!ctx.owned.materials.includes(blobMaterial)) ctx.owned.materials.push(blobMaterial);
      return blobMaterial;
    },
    softTexture,
    sign: () => {
      if (!clubSign) {
        const map = ctx.textures.paint(1024, 256, (context) => {
          paintClubNeon(context, 1024, 256);
        });
        clubSign = new MeshBasicMaterial({
          map,
          color: new Color('#ffffff').multiplyScalar(1.8),
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
        });
        ctx.owned.materials.push(clubSign);
      }
      return clubSign;
    },
    envMap,
    dim: (factor) => {
      for (const [key, material] of materials) {
        const base = DEFS[key]?.basic;
        if (base === undefined || key === 'outside' || !(material instanceof MeshBasicMaterial)) continue;
        material.color.setScalar(base * factor);
      }
    },
    dispose: () => {
      environment?.dispose();
      environment = null;
    },
  };
}

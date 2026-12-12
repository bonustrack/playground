import {
  ACESFilmicToneMapping,
  HalfFloatType,
  PCFShadowMap,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { POINTER_CAN_HOVER } from '../../ui';
import type { QualityChoice, QualityLevel } from '../core/settings';

export interface QualityPreset {
  pixelRatio: number;
  shadowSize: number;
  shadowRadius: number;
  bloom: boolean;
  ao: boolean;
  samples: number;
  far: number;
  detail: number;
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  low: { pixelRatio: 1, shadowSize: 0, shadowRadius: 1.5, bloom: false, ao: false, samples: 0, far: 420, detail: 0.5 },
  medium: { pixelRatio: 1.25, shadowSize: 1024, shadowRadius: 2.5, bloom: false, ao: false, samples: 0, far: 600, detail: 0.8 },
  high: { pixelRatio: 1.75, shadowSize: 2048, shadowRadius: 3, bloom: true, ao: false, samples: 4, far: 600, detail: 1 },
  ultra: { pixelRatio: 2, shadowSize: 2048, shadowRadius: 3, bloom: true, ao: true, samples: 4, far: 600, detail: 1 },
};

const ORDER: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra'];
const SLOW_FRAME_MS = 30;
const FAST_FRAME_MS = 19;
const MEASURE_WINDOW_MS = 2000;
const MIN_PIXEL_RATIO = 0.6;
const RATIO_STEP = 0.25;
const SLOW_WINDOWS = 2;
const FAST_WINDOWS = 3;
const RAISE_COOLDOWN_MS = 15000;
const MAX_BOUNCES = 3;

export interface RenderPipeline {
  renderer: WebGLRenderer;
  readonly software: boolean;
  readonly level: QualityLevel;
  readonly pixelRatio: number;
  setQuality: (choice: QualityChoice) => void;
  resize: () => void;
  render: (overlay: { scene: Scene; camera: PerspectiveCamera } | null) => void;
  measure: (now: number, interval: number) => void;
  onLevel: (listener: (level: QualityLevel) => void) => () => void;
  dispose: () => void;
}

function softwareRenderer(renderer: WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    return /swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

export function createPipeline(
  canvas: HTMLCanvasElement,
  scene: Scene,
  camera: PerspectiveCamera,
  choice: QualityChoice,
  compact: boolean,
): RenderPipeline | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  } catch {
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;
  const software = softwareRenderer(renderer);
  const autoLevel: QualityLevel = software || compact ? 'low' : POINTER_CAN_HOVER ? 'high' : 'medium';
  let auto = choice === 'auto';
  let level: QualityLevel = auto ? autoLevel : (choice as QualityLevel);
  let pixelRatio = 1;
  let composer: EffectComposer | null = null;
  let measureStart = 0;
  let measureFrames = 0;
  let slowWindows = 0;
  let fastWindows = 0;
  let bounces = 0;
  let raisedAt = -Infinity;
  let calmUntil = 0;
  let lowered = false;
  const startedAt = performance.now();
  const levelListeners = new Set<(level: QualityLevel) => void>();
  const size = new Vector2();

  const disposeComposer = (): void => {
    if (!composer) return;
    for (const pass of composer.passes) pass.dispose();
    composer.renderTarget1.dispose();
    composer.renderTarget2.dispose();
    composer = null;
  };

  const resize = (): void => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (composer) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    }
  };

  const targetRatio = (): number => Math.min(window.devicePixelRatio || 1, software ? 0.75 : QUALITY[level].pixelRatio);
  const floorRatio = (): number => (auto ? MIN_PIXEL_RATIO : Math.max(MIN_PIXEL_RATIO, targetRatio() - RATIO_STEP));

  const build = (): void => {
    const preset = QUALITY[level];
    pixelRatio = targetRatio();
    renderer.shadowMap.enabled = preset.shadowSize > 0;
    disposeComposer();
    if (preset.bloom || preset.ao) {
      renderer.getSize(size);
      const target = new WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: HalfFloatType, samples: preset.samples });
      composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(scene, camera));
      if (preset.ao) {
        const ao = new GTAOPass(scene, camera, Math.max(1, size.x), Math.max(1, size.y));
        ao.blendIntensity = 0.8;
        composer.addPass(ao);
      }
      if (preset.bloom) {
        composer.addPass(new UnrealBloomPass(new Vector2(Math.max(1, size.x) / 2, Math.max(1, size.y) / 2), 0.14, 0.5, 1.05));
      }
      composer.addPass(new OutputPass());
    }
    camera.far = preset.far;
    camera.updateProjectionMatrix();
    resize();
    for (const listener of levelListeners) listener(level);
  };

  build();

  return {
    renderer,
    software,
    get level() {
      return level;
    },
    get pixelRatio() {
      return pixelRatio;
    },
    setQuality: (next) => {
      auto = next === 'auto';
      const wanted = auto ? autoLevel : (next as QualityLevel);
      slowWindows = 0;
      fastWindows = 0;
      bounces = 0;
      lowered = false;
      if (wanted === level) {
        if (pixelRatio < floorRatio()) {
          pixelRatio = targetRatio();
          resize();
        }
        return;
      }
      level = wanted;
      build();
    },
    resize,
    render: (overlay) => {
      renderer.info.reset();
      if (composer) composer.render();
      else renderer.render(scene, camera);
      if (!overlay) return;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlay.scene, overlay.camera);
      renderer.autoClear = true;
    },
    measure: (now, interval) => {
      if (interval > 250 || now - startedAt < 4000 || document.hidden) {
        measureStart = now;
        measureFrames = 0;
        return;
      }
      measureFrames += 1;
      if (now - measureStart < MEASURE_WINDOW_MS) return;
      const average = (now - measureStart) / measureFrames;
      measureStart = now;
      measureFrames = 0;
      slowWindows = average > SLOW_FRAME_MS ? slowWindows + 1 : 0;
      fastWindows = average < FAST_FRAME_MS ? fastWindows + 1 : 0;
      if (slowWindows >= SLOW_WINDOWS) {
        slowWindows = 0;
        if (now - raisedAt < RAISE_COOLDOWN_MS) bounces += 1;
        calmUntil = now + RAISE_COOLDOWN_MS * 2 ** bounces;
        if (pixelRatio > floorRatio() + 0.01) {
          pixelRatio = Math.max(floorRatio(), pixelRatio - RATIO_STEP);
          resize();
          return;
        }
        if (!auto) return;
        const index = ORDER.indexOf(level);
        if (index <= 0) return;
        level = ORDER[index - 1] ?? 'low';
        lowered = true;
        build();
        pixelRatio = Math.max(MIN_PIXEL_RATIO, Math.min(pixelRatio, MIN_PIXEL_RATIO + RATIO_STEP));
        resize();
        return;
      }
      if (fastWindows < FAST_WINDOWS || now < calmUntil || bounces >= MAX_BOUNCES) return;
      fastWindows = 0;
      const target = targetRatio();
      if (pixelRatio < target - 0.01) {
        pixelRatio = Math.min(target, pixelRatio + RATIO_STEP);
        raisedAt = now;
        resize();
        return;
      }
      if (!auto || !lowered) return;
      const index = ORDER.indexOf(level);
      if (index >= ORDER.indexOf(autoLevel)) {
        lowered = false;
        return;
      }
      level = ORDER[index + 1] ?? autoLevel;
      raisedAt = now;
      build();
      pixelRatio = Math.max(MIN_PIXEL_RATIO, targetRatio() - RATIO_STEP);
      resize();
    },
    onLevel: (listener) => {
      levelListeners.add(listener);
      listener(level);
      return () => {
        levelListeners.delete(listener);
      };
    },
    dispose: () => {
      disposeComposer();
      renderer.dispose();
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss();
      });
    },
  };
}

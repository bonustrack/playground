import { AgXToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer, type PerspectiveCamera, type Scene } from 'three';
import type { CitySettings, QualityChoice, QualityLevel } from '../core/settings';
import { createSunset } from './sunset';
import { createExtendedOutput } from './extended';

export interface QualityPreset {
  pixelRatio: number;
  shadowSize: number;
  shadowRadius: number;
  far: number;
  detail: number;
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  low: { pixelRatio: 1, shadowSize: 0, shadowRadius: 1.5, far: 420, detail: 0.5 },
  medium: { pixelRatio: 1, shadowSize: 896, shadowRadius: 2.5, far: 600, detail: 0.8 },
  high: { pixelRatio: 2, shadowSize: 1536, shadowRadius: 3, far: 600, detail: 1 },
  ultra: { pixelRatio: 2, shadowSize: 1536, shadowRadius: 3, far: 600, detail: 1 },
};

const ORDER: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra'];
const SLOW_FRAME_MS = 21;
const FAST_FRAME_MS = 17.5;
const MEASURE_WINDOW_MS = 2000;
const MIN_PIXEL_RATIO = 0.6;
const RATIO_STEP = 0.125;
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
  getSettings: () => CitySettings,
  compact: boolean,
): RenderPipeline | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  } catch {
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;
  const software = softwareRenderer(renderer);
  const autoLevel: QualityLevel = software || compact ? 'low' : 'medium';
  const choice = getSettings().quality;
  let auto = choice === 'auto';
  let level: QualityLevel = auto ? autoLevel : (choice as QualityLevel);
  let pixelRatio = 1;
  let shadowFrame = 0;
  let sunset: ReturnType<typeof createSunset>;
  const extended = createExtendedOutput(canvas);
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

  const resize = (): void => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    sunset.resize(canvas.width, canvas.height);
  };

  const targetRatio = (): number => Math.min(window.devicePixelRatio || 1, software ? 0.75 : QUALITY[level].pixelRatio);
  const floorRatio = (): number => (auto ? MIN_PIXEL_RATIO : Math.max(MIN_PIXEL_RATIO, targetRatio() - RATIO_STEP));

  const build = (): void => {
    const preset = QUALITY[level];
    pixelRatio = targetRatio();
    renderer.shadowMap.enabled = preset.shadowSize > 0;
    renderer.shadowMap.autoUpdate = level !== 'medium';
    shadowFrame = 0;
    sunset?.dispose();
    sunset = createSunset(renderer, scene, camera, level);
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
      const settings = getSettings();
      if (level === 'medium' && (!settings.fastFrames || shadowFrame++ % 2 === 0)) renderer.shadowMap.needsUpdate = true;
      sunset.render(settings, extended.active());
      if (overlay) {
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(overlay.scene, overlay.camera);
        renderer.autoClear = true;
      }
      extended.present(settings.hdr);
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
      const scale = getSettings().fastFrames ? 1 : 2;
      slowWindows = average > SLOW_FRAME_MS * scale ? slowWindows + 1 : 0;
      fastWindows = average < FAST_FRAME_MS * scale ? fastWindows + 1 : 0;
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
      sunset.dispose();
      extended.dispose();
      renderer.dispose();
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss();
      });
    },
  };
}

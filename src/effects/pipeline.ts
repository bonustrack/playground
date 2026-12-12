import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { ASSETS, underneath, type AssetSpec } from './assets';
import { createShoulders } from './body';
import { createFaceTracker, type Pose } from './face';
import { createFit } from './fit';
import { createHair, type Hair, type StripMode } from './hair';
import { maskScratch, refineMask, type MaskScratch } from './mask';
import { createOverlay, type Overlay } from './overlay';
import { backgroundPhoto, slotOf, type EffectSettings, type FilterId } from './settings';
import { createSmoke } from './smoke';
import { EFFECTS_TASK, retryRequests, setFailedEffects, setPendingEffects } from './status';
import { loadChunk } from '../loading/chunks';
import { fetchPicture, versioned } from '../loading/progress';
import { versions as backgroundVersions } from 'virtual:public-sizes/backgrounds';
import effectSizes, { versions as effectVersions } from 'virtual:public-sizes/effects';
import type { BodyFrame } from './mesh';
import type { PersonMask, Tracker } from './vision';

type Vision = typeof import('./vision');

export interface Pipeline {
  update: (settings: EffectSettings) => void;
  stop: () => void;
}

export interface PipelineEvents {
  onReady: (track: MediaStreamTrack) => void;
  onError: () => void;
}

const FPS = 30;
const MAX_WIDTH = 1280;
const MASK_WIDTH = 256;
const FACE_WIDTH = 640;
const FACE_MEMORY_MS = 400;
const FADE_MS = 180;
const CALM_FRAMES = 3;
const STILL = 0.035;
const STALL_MS = 2000;
const STALL_CHECKS = 4;
const PROBE: [number, number] = [16, 9];
const PROBE_MS = 400;
const IDLE_MS = 30000;
const RETRY_MS = 1500;
const POSE_WIDTH = 320;
const HAIR_EVERY = 3;
const BUDGET_MS = 20;
const LOAD_RATE = 0.1;
const FIT_EVERY = 6;
const ATTEMPTS = 2;
const TICKER = `setInterval(() => postMessage(0), ${Math.round(1000 / FPS)});`;
const SUPPORTS_FILTER = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

type Processor = new (init: { track: MediaStreamTrack; maxBufferSize?: number }) => { readable: ReadableStream<VideoFrame> };

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  const context = element.getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  return [element, context];
}

function size(element: HTMLCanvasElement, width: number, height: number): void {
  if (element.width !== width) element.width = width;
  if (element.height !== height) element.height = height;
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

const isPhoto = (id: EffectSettings['background']): boolean => id !== 'none' && id !== 'soft' && id !== 'blur' && id !== 'image';

const fetching = new WeakSet<HTMLImageElement>();

const ready = (element: HTMLImageElement | undefined): element is HTMLImageElement =>
  element !== undefined && !fetching.has(element) && element.complete && element.naturalWidth > 0;

const broken = (element: HTMLImageElement | undefined): boolean => element !== undefined && !fetching.has(element) && element.complete && element.naturalWidth === 0;

const forget = (element: HTMLImageElement): void => {
  if (element.src.startsWith('blob:')) URL.revokeObjectURL(element.src);
  element.removeAttribute('src');
};

let shared: Overlay | null = null;
let vision: Vision | null = null;
let idle: number | null = null;

const importVision = (): Promise<Vision> =>
  loadChunk(EFFECTS_TASK, ['effects/vision'], () => import('./vision')).then((loaded) => {
    vision = loaded;
    return loaded;
  });

function releaseLater(): void {
  if (idle !== null) window.clearTimeout(idle);
  idle = window.setTimeout(() => {
    idle = null;
    vision?.releaseModels();
    shared?.dispose();
    shared = null;
  }, IDLE_MS);
}

function sharedOverlay(): Overlay {
  if (shared?.lost()) {
    shared.dispose();
    shared = null;
  }
  shared ??= createOverlay();
  return shared;
}

interface Loader<T> {
  value: T | null;
  failed: boolean;
  want: () => void;
  reset: () => void;
  drop: () => void;
}

function loader<T>(load: () => Promise<T>, onFailed: () => void, alive: () => boolean): Loader<T> {
  let busy = false;
  let attempts = 0;
  let retryAt = 0;
  const state: Loader<T> = {
    value: null,
    failed: false,
    want() {
      if (state.value || state.failed || busy || performance.now() < retryAt) return;
      busy = true;
      void load()
        .then((value) => {
          state.value = value;
        })
        .catch(() => {
          attempts += 1;
          retryAt = performance.now() + RETRY_MS;
          if (attempts < ATTEMPTS || !alive()) return;
          state.failed = true;
          onFailed();
        })
        .finally(() => {
          busy = false;
        });
    },
    reset() {
      state.failed = false;
      attempts = 0;
      retryAt = 0;
    },
    drop() {
      state.value = null;
      state.reset();
    },
  };
  return state;
}

type State = 'ready' | 'pending' | 'failed';

const withUnder = (spec: AssetSpec): AssetSpec[] => {
  return [...underneath(spec), spec];
};

const needsHair = (spec: AssetSpec): boolean => withUnder(spec).some((item) => item.strip !== undefined || item.skin === true || item.behindHair === true);

const needsPerson = (spec: AssetSpec): boolean => withUnder(spec).some((item) => item.strip !== undefined || item.skin === true);

const needsPose = (spec: AssetSpec): boolean => spec.surface.kind === 'body';

export function createPipeline(sourceTrack: MediaStreamTrack, initial: EffectSettings, events: PipelineEvents): Pipeline {
  if (idle !== null) {
    window.clearTimeout(idle);
    idle = null;
  }
  let settings = initial;
  let stopped = false;
  let readySent = false;

  const [output, out] = canvas();
  const [input, inputCtx] = canvas();
  const [maskInput, maskInputCtx] = canvas();
  const [faceInput, faceInputCtx] = canvas();
  const [poseInput, poseInputCtx] = canvas();
  const [small, smallCtx] = canvas();
  const [tiny, tinyCtx] = canvas();
  const [person, personCtx] = canvas();
  const [maskCanvas, maskCtx] = canvas();
  let maskImage: ImageData | null = null;
  let smoothMask: Float32Array | null = null;
  let scratch: MaskScratch | null = null;
  const pictures = new Map<string, HTMLImageElement>();
  let shownPicture: HTMLImageElement | null = null;

  const alive = (): boolean => !stopped;
  const segmenter = loader<Tracker<PersonMask>>(
    () => importVision().then(({ loadSegmenter }) => loadSegmenter()),
    () => {
      if (settings.background !== 'none') events.onError();
      publish();
    },
    alive,
  );
  const tracker = loader<Tracker<NormalizedLandmark[]>>(
    () => importVision().then(({ loadFaceTracker }) => loadFaceTracker()),
    () => {
      publish();
    },
    alive,
  );
  const hairModel = loader<Tracker<PersonMask>>(
    () => importVision().then(({ loadHairSegmenter }) => loadHairSegmenter()),
    () => {
      publish();
    },
    alive,
  );
  const poseModel = loader<Tracker<Float32Array>>(
    () => importVision().then(({ loadPoseTracker }) => loadPoseTracker()),
    () => {
      publish();
    },
    alive,
  );
  let hair: Hair | null = null;
  const shoulders = createShoulders();
  const fit = createFit();
  let frameIndex = 0;
  let frameCost = 0;
  let hairWantedAt = -Infinity;
  let poseWantedAt = -Infinity;
  let poseRuns = 0;
  let stripKey = '';
  let stripWanted = '';
  let strippedVersion = -1;
  let lastMasked = false;
  const revealed = new Set<FilterId>();
  let overlay: Overlay | null = null;
  let overlayFailed = false;
  const loadingAssets = new Set<FilterId>();
  const failedAssets = new Set<FilterId>();
  const face = createFaceTracker();
  const smoke = createSmoke();
  let pose: Pose | null = null;
  let faceSeenAt = -Infinity;
  let faceAlpha = 0;
  const probe = document.createElement('canvas');
  probe.width = PROBE[0];
  probe.height = PROBE[1];
  const probeCtx = probe.getContext('2d', { willReadFrequently: true });
  const light: [number, number, number] = [1, 1, 1];
  let probedAt = -Infinity;
  let probed = false;
  let lastFrameAt = 0;
  let calm = 0;
  let skipped = 0;
  let lastNose: [number, number] = [0, 0];
  let lastChin: [number, number] = [0, 0];

  const track = output.captureStream(FPS).getVideoTracks()[0];
  if (!track) throw new Error('No canvas capture');
  const stats = { frames: 0, busy: 0, worst: 0, face: 0, mask: 0, refine: 0, hair: 0, strip: 0, pose: 0, since: performance.now(), shown: 0, models: '', pending: '', skin: '', body: '' };
  if (import.meta.env.DEV) (window as unknown as { __effectsStats?: typeof stats }).__effectsStats = stats;

  const filtersBlocked = (): boolean => overlayFailed || tracker.failed;

  const wantedSpecs = (): AssetSpec[] =>
    filtersBlocked()
      ? []
      : settings.filters.flatMap((id) => {
          const spec = ASSETS[id];
          return spec && !failedAssets.has(id) ? [spec] : [];
        });

  const pictureSrc = (): string | null =>
    settings.background === 'image' ? settings.image : isPhoto(settings.background) ? versioned(backgroundPhoto(settings.background), backgroundVersions) : null;

  const prune = (keep: HTMLImageElement | null): void => {
    for (const [src, element] of pictures) {
      if (element === keep) continue;
      forget(element);
      pictures.delete(src);
    }
  };

  const picture = (src: string): HTMLImageElement => {
    const known = pictures.get(src);
    if (known) return known;
    const element = new Image();
    element.decoding = 'async';
    pictures.set(src, element);
    if (/^(data|blob):/.test(src)) {
      element.src = src;
      return element;
    }
    fetching.add(element);
    const show = (url: string): void => {
      fetching.delete(element);
      if (pictures.get(src) === element) element.src = url;
      else if (url !== src) URL.revokeObjectURL(url);
    };
    void fetchPicture(EFFECTS_TASK, src).then(show, () => {
      show(src);
    });
    return element;
  };

  const clipping = (specs: readonly AssetSpec[]): boolean => !segmenter.failed && specs.some((spec) => spec.clip);

  const personNeeded = (specs: readonly AssetSpec[]): boolean => clipping(specs) || (!segmenter.failed && !hairModel.failed && specs.some(needsPerson));

  const fitting = (specs: readonly AssetSpec[]): boolean => !segmenter.failed && specs.some(needsPose);

  const enhanced = (spec: AssetSpec): boolean =>
    needsHair(spec) && !hairModel.failed && !(needsPerson(spec) && segmenter.failed) && !underneath(spec).some((item) => failedAssets.has(item.id));

  const assess = (spec: AssetSpec, specs: readonly AssetSpec[], masked: boolean): State => {
    if (filtersBlocked() || failedAssets.has(spec.id)) return 'failed';
    if (!tracker.value || !overlay?.has(spec)) return 'pending';
    if (spec.clip && clipping(specs) && !masked) return 'pending';
    if (needsHair(spec)) {
      if (!enhanced(spec)) {
        if (spec.skin) return 'failed';
      } else if (
        hair?.ready() !== true ||
        (needsPerson(spec) && !masked) ||
        !underneath(spec).every((item) => overlay?.has(item)) ||
        (withUnder(spec).some((item) => item.skin) && !hair?.skin()) ||
        (withUnder(spec).some((item) => item.strip) && (stripWanted === '' || stripKey !== stripWanted))
      )
        return 'pending';
    }
    if (needsPose(spec) && !poseModel.failed && poseRuns === 0) return 'pending';
    return 'ready';
  };

  function publish(): void {
    if (stopped) {
      setPendingEffects([]);
      setFailedEffects([]);
      return;
    }
    const failed: string[] = settings.filters.filter((id) => filtersBlocked() || failedAssets.has(id));
    const pending: string[] = [];
    const background = settings.background;
    if (background !== 'none') {
      const src = pictureSrc();
      const element = src ? pictures.get(src) : undefined;
      if (broken(element)) failed.push(background);
      else if (!segmenter.value || (src !== null && !ready(element))) pending.push(background);
    }
    const specs = wantedSpecs();
    for (const spec of specs) {
      const state = assess(spec, specs, lastMasked);
      if (state === 'pending' || (state === 'ready' && !revealed.has(spec.id))) pending.push(spec.id);
      else if (state === 'failed' && !failed.includes(spec.id)) failed.push(spec.id);
    }
    stats.pending = pending.join(',');
    setPendingEffects(pending);
    setFailedEffects(failed);
  }

  const load = (now: number): void => {
    const specs = wantedSpecs();
    if (specs.some(needsHair)) {
      hairWantedAt = now;
      hairModel.want();
    } else {
      if (hair?.ready() === true) {
        hair.reset();
        stripKey = '';
        strippedVersion = -1;
      }
      if (hairModel.value && now - hairWantedAt > IDLE_MS) {
        vision?.releaseHair();
        hairModel.drop();
      }
    }
    if (specs.some(needsPose)) {
      poseWantedAt = now;
      poseModel.want();
    } else {
      if (poseRuns > 0) {
        poseRuns = 0;
        shoulders.reset();
        fit.reset();
      }
      if (poseModel.value && now - poseWantedAt > IDLE_MS) {
        vision?.releasePose();
        poseModel.drop();
      }
    }
    if (settings.background !== 'none' || personNeeded(specs) || fitting(specs)) segmenter.want();
    const src = pictureSrc();
    if (src) picture(src);
    else if (pictures.size > 0) {
      prune(null);
      shownPicture = null;
    }
    if (specs.length === 0) return;
    tracker.want();
    if (!overlay || overlay.lost()) {
      try {
        overlay = sharedOverlay();
      } catch {
        overlay = null;
        overlayFailed = true;
        publish();
        return;
      }
    }
    const target = overlay;
    for (const spec of specs.flatMap(withUnder)) {
      if (target.has(spec) || loadingAssets.has(spec.id) || failedAssets.has(spec.id)) continue;
      loadingAssets.add(spec.id);
      void fetchPicture(EFFECTS_TASK, versioned(`./effects/${spec.id}.webp`, effectVersions), effectSizes[`effects/${spec.id}.webp`] ?? null)
        .then((url) =>
          target.load(spec, url).finally(() => {
            URL.revokeObjectURL(url);
          }),
        )
        .catch(() => {
          failedAssets.add(spec.id);
          publish();
        })
        .finally(() => {
          loadingAssets.delete(spec.id);
        });
    }
  };

  const retry = (): void => {
    failedAssets.clear();
    overlayFailed = false;
    tracker.reset();
    segmenter.reset();
    hairModel.reset();
    poseModel.reset();
    for (const [src, element] of pictures) if (broken(element)) pictures.delete(src);
    publish();
  };
  const stopRetries = retryRequests.subscribe(retry);

  const blurred = (frame: CanvasImageSource, w: number, h: number, strong: boolean): HTMLCanvasElement => {
    const sw = Math.max(1, Math.round(w / 4));
    const sh = Math.max(1, Math.round(h / 4));
    size(small, sw, sh);
    if (SUPPORTS_FILTER) {
      const radius = strong ? 6 : 2.5;
      const margin = radius * 2;
      smallCtx.filter = `blur(${radius}px)`;
      smallCtx.drawImage(frame, -margin, -margin, sw + margin * 2, sh + margin * 2);
      smallCtx.filter = 'none';
      return small;
    }
    smallCtx.drawImage(frame, 0, 0, sw, sh);
    const factor = strong ? 6 : 3;
    size(tiny, Math.max(1, Math.round(sw / factor)), Math.max(1, Math.round(sh / factor)));
    tinyCtx.imageSmoothingQuality = 'high';
    tinyCtx.drawImage(small, 0, 0, tiny.width, tiny.height);
    smallCtx.imageSmoothingQuality = 'high';
    smallCtx.drawImage(tiny, 0, 0, sw, sh);
    return small;
  };

  const cover = (element: HTMLImageElement, w: number, h: number): void => {
    const scale = Math.max(w / element.naturalWidth, h / element.naturalHeight);
    const dw = element.naturalWidth * scale;
    const dh = element.naturalHeight * scale;
    out.drawImage(element, (w - dw) / 2, (h - dh) / 2, dw, dh);
  };

  const backdrop = (frame: CanvasImageSource, w: number, h: number): void => {
    const id = settings.background;
    if (id === 'soft' || id === 'blur') {
      out.drawImage(blurred(frame, w, h, id === 'blur'), 0, 0, w, h);
      return;
    }
    const src = pictureSrc();
    const wanted = src ? pictures.get(src) : undefined;
    if (ready(wanted)) {
      if (shownPicture !== wanted) {
        shownPicture = wanted;
        prune(wanted);
      }
      cover(wanted, w, h);
    } else if (shownPicture && ready(shownPicture)) {
      cover(shownPicture, w, h);
    } else {
      out.drawImage(blurred(frame, w, h, true), 0, 0, w, h);
    }
  };

  const refine = (mask: PersonMask): void => {
    const count = mask.width * mask.height;
    if (!maskImage || maskImage.width !== mask.width || maskImage.height !== mask.height) {
      size(maskCanvas, mask.width, mask.height);
      maskImage = maskCtx.createImageData(mask.width, mask.height);
      smoothMask = new Float32Array(count);
      scratch = maskScratch(count);
    }
    const smooth = smoothMask ?? new Float32Array(count);
    for (let index = 0; index < count; index++) smooth[index] = lerp(smooth[index] ?? 0, mask.data[index] ?? 0, 0.6);
    refineMask(smooth, mask.width, mask.height, scratch ?? maskScratch(count), maskImage.data);
    maskCtx.putImageData(maskImage, 0, 0);
  };

  const cutOut = (frame: CanvasImageSource, w: number, h: number, stripped: Pose | null, opacity: number): void => {
    size(person, w, h);
    personCtx.globalCompositeOperation = 'copy';
    personCtx.imageSmoothingQuality = 'high';
    personCtx.drawImage(maskCanvas, 0, 0, w, h);
    if (stripped) hair?.paint(personCtx, stripped, opacity, true);
    personCtx.globalCompositeOperation = 'source-in';
    personCtx.drawImage(frame, 0, 0, w, h);
    personCtx.globalCompositeOperation = 'source-over';
    out.drawImage(person, 0, 0);
  };

  const sampleLight = (frame: HTMLCanvasElement, now: number): void => {
    if (!probeCtx || now - probedAt < PROBE_MS) return;
    probedAt = now;
    probeCtx.drawImage(frame, 0, 0, PROBE[0], PROBE[1]);
    const data = probeCtx.getImageData(0, 0, PROBE[0], PROBE[1]).data;
    let red = 0;
    let green = 0;
    let blue = 0;
    for (let index = 0; index < data.length; index += 4) {
      red += data[index] ?? 0;
      green += data[index + 1] ?? 0;
      blue += data[index + 2] ?? 0;
    }
    const count = (data.length / 4) * 255;
    const channels = [red / count, green / count, blue / count];
    const level = 0.299 * (channels[0] ?? 0) + 0.587 * (channels[1] ?? 0) + 0.114 * (channels[2] ?? 0);
    const exposure = Math.min(1.04, Math.max(0.74, (level / 0.45) ** 0.35));
    const rate = probed ? 0.35 : 1;
    probed = true;
    channels.forEach((value, index) => {
      const tint = 1 + (value / Math.max(level, 0.05) - 1) * 0.2;
      light[index] = lerp(light[index] ?? 1, Math.min(1.08, Math.max(0.62, tint * exposure)), rate);
    });
  };

  const hide = (): void => {
    faceAlpha = 0;
    calm = 0;
    stats.shown = 0;
    smoke.reset();
  };

  const track2d = (frame: HTMLCanvasElement, w: number, h: number, now: number, model: Tracker<NormalizedLandmark[]>, busy: boolean): Pose | null => {
    if (pose !== null && skipped < 1 && (calm >= CALM_FRAMES || busy) && now - faceSeenAt < FACE_MEMORY_MS) {
      skipped += 1;
      return face.predict(now) ?? pose;
    }
    skipped = 0;
    const faceWidth = Math.min(FACE_WIDTH, w);
    size(faceInput, faceWidth, Math.max(1, Math.round((faceWidth * h) / w)));
    faceInputCtx.drawImage(frame, 0, 0, faceInput.width, faceInput.height);
    const started = performance.now();
    const marks = model.run(faceInput);
    stats.face += performance.now() - started;
    if (!marks) {
      calm = 0;
      return pose;
    }
    if (now - faceSeenAt > FACE_MEMORY_MS) face.reset();
    const nose = marks[1];
    const chin = marks[152];
    const moved =
      nose && chin && pose
        ? (Math.hypot((nose.x - lastNose[0]) * w, (nose.y - lastNose[1]) * h) + Math.hypot((chin.x - lastChin[0]) * w, (chin.y - lastChin[1]) * h)) /
          Math.max(1, pose.scale)
        : 1;
    calm = moved < STILL ? calm + 1 : 0;
    if (nose && chin) {
      lastNose = [nose.x, nose.y];
      lastChin = [chin.x, chin.y];
    }
    pose = face.update(marks, w, h, now) ?? pose;
    faceSeenAt = now;
    return pose;
  };

  const follow = (frame: HTMLCanvasElement, w: number, h: number, now: number, specs: readonly AssetSpec[], busy: boolean): Pose | null => {
    const model = tracker.value;
    if (specs.length === 0 || !model || !overlay) {
      hide();
      pose = null;
      face.reset();
      return null;
    }
    const view = track2d(frame, w, h, now, model, busy);
    const dt = lastFrameAt === 0 ? 0 : now - lastFrameAt;
    lastFrameAt = now;
    const visible = view !== null && now - faceSeenAt < FACE_MEMORY_MS;
    faceAlpha = Math.min(1, Math.max(0, faceAlpha + (visible ? 1 : -1) * (dt / FADE_MS)));
    return view;
  };

  const runPose = (frame: HTMLCanvasElement, w: number, h: number, now: number, model: Tracker<Float32Array>): void => {
    size(poseInput, POSE_WIDTH, Math.max(1, Math.round((POSE_WIDTH * h) / w)));
    poseInputCtx.drawImage(frame, 0, 0, poseInput.width, poseInput.height);
    const started = performance.now();
    shoulders.update(model.run(poseInput), w, h, now);
    stats.pose += performance.now() - started;
    poseRuns += 1;
  };

  const stripModeOf = (shown: readonly AssetSpec[]): StripMode | null => {
    const modes = shown.filter(enhanced).flatMap((spec) => withUnder(spec).flatMap((item) => (item.strip ? [item.strip] : [])));
    return modes.includes('all') ? 'all' : modes.length > 0 ? 'outside' : null;
  };

  interface Extras {
    body: BodyFrame | null;
    stripMode: StripMode | null;
  }

  const decorate = (frame: HTMLCanvasElement, w: number, h: number, now: number, view: Pose | null, shown: readonly AssetSpec[], mask: ImageData | null, extras: Extras): void => {
    const target = overlay;
    if (!tracker.value || !target) return;
    if (shown.length > 0) sampleLight(frame, now);
    stats.shown = faceAlpha > 0 ? shown.length : 0;
    if (!view || faceAlpha <= 0 || shown.length === 0) {
      smoke.draw(out, null, view?.scale ?? 0, now);
      return;
    }
    const strands = hair !== null && hair.ready() && shown.some(enhanced) ? hair : null;
    const bare = strands !== null && strands.bare();
    target.draw(w, h, view, shown, {
      hairColor: settings.hairColor,
      beardColor: settings.beardColor,
      opacity: faceAlpha * faceAlpha * (3 - 2 * faceAlpha),
      light,
      person: mask,
      frame,
      hair: strands ? strands.texture(view) : null,
      skin: strands && !bare ? strands.skin() : null,
      side: strands ? strands.side() : 0,
      body: extras.body,
      dome: strands !== null && !bare && shown.some((spec) => spec.under !== undefined && enhanced(spec)),
      punch: extras.stripMode === null,
      bare,
    });
    out.drawImage(target.canvas, 0, 0);
    const mouth = shown.find((spec) => slotOf(spec.id) === 'mouth');
    smoke.draw(out, mouth && faceAlpha > 0.5 ? target.ember(mouth) : null, view.scale, now);
  };

  const render = (source: CanvasImageSource, frameWidth: number, frameHeight: number): void => {
    if (stopped || frameWidth === 0 || frameHeight === 0 || !sourceTrack.enabled) return;
    const scale = Math.min(1, MAX_WIDTH / frameWidth);
    const w = Math.round(frameWidth * scale);
    const h = Math.round(frameHeight * scale);
    size(output, w, h);
    size(input, w, h);
    inputCtx.drawImage(source, 0, 0, w, h);
    const frame = input;
    const now = performance.now();
    frameIndex += 1;
    load(now);
    const specs = wantedSpecs();
    const background = settings.background;
    let masked = false;
    const model = segmenter.value;
    const segment = (): void => {
      if (!model) return;
      size(maskInput, MASK_WIDTH, Math.max(1, Math.round((MASK_WIDTH * h) / w)));
      maskInputCtx.drawImage(frame, 0, 0, maskInput.width, maskInput.height);
      const started = performance.now();
      const mask = model.run(maskInput);
      const segmented = performance.now();
      if (mask) {
        refine(mask);
        masked = true;
      }
      stats.mask += segmented - started;
      stats.refine += performance.now() - segmented;
    };
    const stripOnly = background === 'none' && !clipping(specs) && personNeeded(specs);
    if (background !== 'none' || (personNeeded(specs) && (!stripOnly || !maskImage)) || (fitting(specs) && frameIndex % FIT_EVERY === 2)) segment();
    const personReady = masked || (stripOnly && maskImage !== null);
    lastMasked = personReady;
    const view = background === 'none' || masked ? follow(frame, w, h, now, specs, masked) : null;
    let ranHair = false;
    const hairTracker = hairModel.value;
    const still = calm >= CALM_FRAMES;
    const hairEvery = still ? HAIR_EVERY * (frameCost > BUDGET_MS ? 3 : 2) : HAIR_EVERY;
    const stale = view !== null && hair !== null && hair.ready() && hair.stale(view);
    if (view && hairTracker && specs.some(needsHair) && (frameIndex % hairEvery === 0 || hair?.ready() !== true || stale)) {
      const started = performance.now();
      hair ??= createHair();
      ranHair = hair.capture(frame, w, h, view, hairTracker, now);
      stats.hair += performance.now() - started;
    }
    const poseTracker = poseModel.value;
    let ranPose = false;
    if (poseTracker && !ranHair && specs.some(needsPose) && (frameIndex % (still ? HAIR_EVERY * 2 : HAIR_EVERY) === 1 || poseRuns === 0)) {
      runPose(frame, w, h, now, poseTracker);
      ranPose = true;
    }
    const wantedStrip = stripModeOf(specs);
    stripWanted = wantedStrip ? `${wantedStrip}|${background !== 'none'}` : '';
    const body = view && (wantedStrip || specs.some(needsPose)) ? shoulders.frame(view, now) : null;
    const urgent = stripWanted !== stripKey || (stale && ranHair);
    if (view && wantedStrip && body && maskImage && hair !== null && hair.ready() && (urgent || (!ranHair && !ranPose)) && (hair.version() !== strippedVersion || stripWanted !== stripKey)) {
      if (!masked && stripOnly) segment();
      const started = performance.now();
      hair.strip(view, { mode: wantedStrip, person: maskImage, body, backdrop: background !== 'none', moved: stale && ranHair, width: w, height: h });
      stats.strip += performance.now() - started;
      stripKey = stripWanted;
      strippedVersion = hair.version();
    }
    const states = new Map(specs.map((spec) => [spec.id, assess(spec, specs, personReady)] as const));
    for (const id of revealed) if (!states.has(id)) revealed.delete(id);
    const newcomers = specs.filter((spec) => !revealed.has(spec.id) && states.get(spec.id) !== 'failed');
    if (newcomers.every((spec) => states.get(spec.id) === 'ready')) for (const spec of newcomers) revealed.add(spec.id);
    const shown = specs.filter((spec) => revealed.has(spec.id) && states.get(spec.id) === 'ready');
    const stripMode = stripModeOf(shown);
    const opacity = faceAlpha * faceAlpha * (3 - 2 * faceAlpha);
    const stripped = view && stripMode && stripKey !== '' && faceAlpha > 0 ? view : null;
    const dressed = body;
    const extras: Extras = { body: dressed, stripMode };
    stats.skin = hair?.skinSource() ?? '';
    stats.body = body ? (shoulders.trusted() ? 'pose' : 'face') : '';

    if (background === 'none') {
      out.drawImage(frame, 0, 0, w, h);
      if (stripped) hair?.paint(out, stripped, opacity, false);
      decorate(frame, w, h, now, view, shown, masked ? maskImage : null, extras);
    } else if (masked) {
      backdrop(frame, w, h);
      cutOut(frame, w, h, stripped, opacity);
      if (stripped) hair?.paint(out, stripped, opacity, false);
      decorate(frame, w, h, now, view, shown, maskImage, extras);
    } else {
      out.drawImage(blurred(frame, w, h, true), 0, 0, w, h);
      hide();
    }

    publish();
    const spent = performance.now() - now;
    frameCost += (spent - frameCost) * LOAD_RATE;
    stats.frames += 1;
    stats.busy += spent;
    stats.worst = Math.max(stats.worst, spent);

    if (!readySent) {
      readySent = true;
      events.onReady(track);
    }
  };

  const fromVideo = (): (() => void) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([sourceTrack]);
    void video.play().catch(() => undefined);
    const script = URL.createObjectURL(new Blob([TICKER], { type: 'text/javascript' }));
    const ticker = new Worker(script);
    let renderedAt = 0;
    ticker.onmessage = () => {
      if (video.readyState < 2 || performance.now() - renderedAt < 1000 / FPS / 2) return;
      try {
        render(video, video.videoWidth, video.videoHeight);
      } catch {
        stopped = true;
        ticker.terminate();
        events.onError();
      }
      renderedAt = performance.now();
    };
    return () => {
      ticker.terminate();
      URL.revokeObjectURL(script);
      video.pause();
      video.srcObject = null;
    };
  };

  const fromProcessor = (ProcessorClass: Processor): (() => void) => {
    const reader = new ProcessorClass({ track: sourceTrack, maxBufferSize: 1 }).readable.getReader();
    let received = 0;
    let seen = 0;
    let quiet = 0;
    let fallback: (() => void) | null = null;
    const watchdog = window.setInterval(() => {
      if (stopped || received !== seen || sourceTrack.readyState !== 'live' || !sourceTrack.enabled) {
        seen = received;
        quiet = 0;
        return;
      }
      quiet += 1;
      if (quiet < STALL_CHECKS) return;
      window.clearInterval(watchdog);
      void reader.cancel().catch(() => undefined);
      fallback = fromVideo();
    }, STALL_MS / STALL_CHECKS);
    void (async () => {
      while (!stopped && !fallback) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done || !value) break;
        received += 1;
        try {
          render(value, value.displayWidth, value.displayHeight);
        } catch {
          stopped = true;
          events.onError();
        } finally {
          value.close();
        }
      }
    })();
    return () => {
      window.clearInterval(watchdog);
      void reader
        .read()
        .then(({ value }) => value?.close())
        .catch(() => undefined);
      void reader.cancel().catch(() => undefined);
      fallback?.();
    };
  };

  const ProcessorClass = (window as unknown as { MediaStreamTrackProcessor?: Processor }).MediaStreamTrackProcessor;
  const cleanupSource = ProcessorClass ? fromProcessor(ProcessorClass) : fromVideo();

  return {
    update(next) {
      const added = next.filters.some((id) => !settings.filters.includes(id));
      for (const id of failedAssets) if (!next.filters.includes(id)) failedAssets.delete(id);
      if (added) {
        overlayFailed = false;
        tracker.reset();
        hairModel.reset();
        poseModel.reset();
      }
      if (next.background !== settings.background && next.background !== 'none') segmenter.reset();
      settings = next;
      publish();
    },
    stop() {
      stopped = true;
      stats.shown = 0;
      stopRetries();
      cleanupSource();
      track.stop();
      prune(null);
      setPendingEffects([]);
      setFailedEffects([]);
      releaseLater();
    },
  };
}

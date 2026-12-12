import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { ASSETS, underneath, type AssetSpec } from './assets';
import { createShoulders } from './body';
import { createFaceTracker, type Pose } from './face';
import { createFit } from './fit';
import { createHair, type Hair, type StripMode } from './hair';
import { createLighting } from './lighting';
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
const FACE_WIDTH = 480;
const FACE_MEMORY_MS = 155;
const FADE_MS = 125;
const CALM_FRAMES = 3;
const STILL = 0.035;
const STALL_MS = 2000;
const STALL_CHECKS = 4;
const IDLE_MS = 30000;
const RETRY_MS = 1500;
const POSE_WIDTH = 320;
const TRANSITION_MS = 130;
const LOAD_RATE = 0.1;
const ATTEMPTS = 2;
const SUPPORTS_FILTER = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

type Processor = new (init: { track: MediaStreamTrack; maxBufferSize?: number }) => { readable: ReadableStream<VideoFrame> };

function canvas(readable = false): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  const context = element.getContext('2d', { willReadFrequently: readable });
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
  let generation = 0;
  let attempts = 0;
  let retryAt = 0;
  const state: Loader<T> = {
    value: null,
    failed: false,
    want() {
      if (state.value || state.failed || busy || performance.now() < retryAt) return;
      busy = true;
      const current = generation;
      void load()
        .then((value) => {
          if (generation === current) state.value = value;
        })
        .catch(() => {
          if (generation !== current) return;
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
      generation++;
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

  const [output, present] = canvas();
  const [scene, out] = canvas();
  const [probe, sample] = canvas(true);
  size(probe, 16, 10);
  sample.globalCompositeOperation = 'copy';
  const visible = (): boolean => {
    sample.drawImage(scene, 0, 0, probe.width, probe.height);
    const pixels = sample.getImageData(0, 0, probe.width, probe.height).data;
    let lit = false;
    for (let i = 3; i < pixels.length; i += 4) {
      if (!pixels[i]) return false;
      if (pixels[i - 1] || pixels[i - 2] || pixels[i - 3]) lit = true;
    }
    return lit;
  };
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
  const fps = Math.min(60, Math.max(FPS, sourceTrack.getSettings().frameRate ?? FPS));
  const budget = 600 / fps;
  let hairAt = -Infinity;
  let shoulderAt = -Infinity;
  let maskAt = -Infinity;
  let maskDue = -Infinity;
  let faceDue = -Infinity;
  let motion = 1;
  const activated = new Map<FilterId, number>();
  const strengths = new Map<FilterId, number>();
  const previous = new Map<FilterId, AssetSpec>();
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
  let overlayRetryAt = 0;
  const loadingAssets = new Set<FilterId>();
  const failedAssets = new Set<FilterId>();
  const face = createFaceTracker();
  const smoke = createSmoke();
  let pose: Pose | null = null;
  let faceSeenAt = -Infinity;
  let faceAlpha = 0;
  const lighting = createLighting();
  let lastFrameAt = 0;
  let calm = 0;
  let lastNose: [number, number] = [0, 0];
  let lastChin: [number, number] = [0, 0];

  const track = output.captureStream().getVideoTracks()[0];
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

  const models = [tracker, segmenter, hairModel, poseModel];
  const lostModel = (): boolean => models.some((model) => model.value?.lost());

  const load = (now: number): void => {
    if (lostModel()) {
      vision?.releaseModels();
      for (const model of models) model.drop();
      maskAt = -Infinity;
      faceDue = -Infinity;
      hairAt = -Infinity;
      shoulderAt = -Infinity;
    }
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
        hair = null;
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
      if (now < overlayRetryAt) return;
      const recovering = overlay !== null;
      try {
        overlay = sharedOverlay();
      } catch {
        if (recovering) {
          overlayRetryAt = now + RETRY_MS;
          return;
        }
        overlayFailed = true;
        publish();
        return;
      }
    }
    const target = overlay;
    const selected = specs.flatMap(withUnder);
    target.pin(selected);
    for (const spec of selected) {
      if (target.has(spec) || loadingAssets.has(spec.id) || failedAssets.has(spec.id)) continue;
      loadingAssets.add(spec.id);
      const fetchAsset = (id: string): Promise<string> => {
        const path = `effects/${id}.webp`;
        return fetchPicture(EFFECTS_TASK, versioned(`./${path}`, effectVersions), effectSizes[path] ?? null);
      };
      const split = spec.detail?.endsWith('-front');
      void fetchAsset(split ? `${spec.id}-back` : spec.id)
        .then(async (url) => {
          let extra: string | undefined;
          try {
            if (spec.detail) extra = await fetchAsset(spec.detail).catch(() => undefined);
            if (!stopped && !target.lost() && wantedSpecs().some((wanted) => withUnder(wanted).includes(spec))) await target.load(spec, url, extra);
          } finally {
            URL.revokeObjectURL(url);
            if (extra) URL.revokeObjectURL(extra);
          }
        })
        .catch(() => {
          if (target.lost()) return;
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

  const refine = (mask: PersonMask): void => {
    const count = mask.width * mask.height;
    if (!maskImage || maskImage.width !== mask.width || maskImage.height !== mask.height) {
      size(maskCanvas, mask.width, mask.height);
      maskImage = maskCtx.createImageData(mask.width, mask.height);
      smoothMask = new Float32Array(count);
      scratch = maskScratch(count);
    }
    const smooth = smoothMask ?? new Float32Array(count);
    for (let index = 0; index < count; index++) {
      const previous = smooth[index] ?? 0;
      const current = mask.data[index] ?? 0;
      smooth[index] = lerp(previous, current, Math.min(1, 0.6 + Math.abs(current - previous)));
    }
    refineMask(smooth, mask.width, mask.height, scratch ?? maskScratch(count), maskImage.data);
    maskCtx.putImageData(maskImage, 0, 0);
  };

  const prepareMask = (w: number, h: number, stripped: Pose | null, opacity: number): void => {
    size(person, w, h);
    personCtx.globalCompositeOperation = 'copy';
    personCtx.imageSmoothingQuality = 'high';
    personCtx.drawImage(maskCanvas, 0, 0, w, h);
    if (stripped) hair?.paint(personCtx, stripped, opacity, true);
  };

  let backgroundRetryAt = 0;
  const composite = (frame: HTMLCanvasElement, w: number, h: number, stripped: Pose | null, opacity: number): void => {
    const src = pictureSrc();
    const wanted = src ? pictures.get(src) : undefined;
    if (ready(wanted) && shownPicture !== wanted) {
      shownPicture = wanted;
      prune(wanted);
    }
    if (stripped) prepareMask(w, h, stripped, opacity);
    if (performance.now() >= backgroundRetryAt) {
      backgroundRetryAt = performance.now() + RETRY_MS;
      try {
        const target = sharedOverlay();
        if (!target.lost()) target.background(stripped ? person : maskCanvas, frame, shownPicture, settings.background, lighting.state);
        if (!target.lost()) out.drawImage(target.canvas, 0, 0);
        if (!target.lost() && visible()) {
          backgroundRetryAt = 0;
          return;
        }
      } catch {
        out.clearRect(0, 0, w, h);
      }
    }
    if (shownPicture && ready(shownPicture)) cover(shownPicture, w, h);
    else out.drawImage(blurred(frame, w, h, settings.background !== 'soft'), 0, 0, w, h);
    if (!stripped) prepareMask(w, h, null, opacity);
    personCtx.globalCompositeOperation = 'source-in';
    personCtx.drawImage(frame, 0, 0, w, h);
    personCtx.globalCompositeOperation = 'source-over';
    out.drawImage(person, 0, 0);
  };

  const hide = (): void => {
    faceAlpha = 0;
    calm = 0;
    stats.shown = 0;
    smoke.reset();
  };

  const track2d = (frame: HTMLCanvasElement, w: number, h: number, now: number, model: Tracker<NormalizedLandmark[]>, busy: boolean): Pose | null => {
    if (pose && now < faceDue && now - faceSeenAt < 80) return face.predict(now) ?? pose;
    const period = motion > 0.12 ? 1000 / fps : calm >= CALM_FRAMES || busy ? 56 : 44;
    faceDue = now + period - 2;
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
    motion = moved;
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
    if (!tracker.value || !target || target.lost()) return;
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
      light: lighting.state.gain,
      lighting: lighting.state,
      strengths,
      person: mask,
      frame,
      hair: strands ? strands.texture(view) : null,
      skin: strands && !bare ? strands.skin() : null,
      body: extras.body,
      dome: strands !== null && !bare && shown.some((spec) => spec.under !== undefined && enhanced(spec)),
      punch: extras.stripMode === null,
      hands: shoulders.hands(now),
      composited: settings.background !== 'none' && backgroundRetryAt === 0,
      bare,
    });
    if (target.lost()) return;
    out.drawImage(target.canvas, 0, 0);
    const mouth = shown.find((spec) => slotOf(spec.id) === 'mouth');
    smoke.draw(out, mouth && faceAlpha > 0.5 ? target.ember(mouth) : null, view.scale, now);
  };

  const render = (source: CanvasImageSource, frameWidth: number, frameHeight: number, timestamp = performance.now()): void => {
    if (stopped || frameWidth === 0 || frameHeight === 0 || !sourceTrack.enabled) return;
    const scale = Math.min(1, MAX_WIDTH / frameWidth);
    const w = Math.round(frameWidth * scale);
    const h = Math.round(frameHeight * scale);
    size(scene, w, h);
    size(input, w, h);
    inputCtx.drawImage(source, 0, 0, w, h);
    const frame = input;
    const startedAt = performance.now();
    const now = timestamp;
    load(startedAt);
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
    const stagger = stripOnly && hair?.ready() === true && !specs.some(needsPose);
    const busy = frameCost > budget;
    const realtime = background !== 'none' || clipping(specs);
    const needMask = realtime || personNeeded(specs) || fitting(specs);
    const fast = motion > 0.12 && !busy && specs.length > 0;
    const interval = realtime ? (fast ? 32 : specs.length > 0 ? 60 : 48) : 185;
    if (!needMask) maskAt = -Infinity;
    const pendingStrip = stagger && hair?.version() !== strippedVersion;
    const deferMask = realtime && !fast && pose !== null && now >= faceDue && now - maskAt < 51 && maskDue !== -Infinity;
    if (needMask && !deferMask && (now >= maskDue || now - maskAt >= Math.max(90, interval) || !maskImage || (pendingStrip && now - maskAt > 100))) {
      segment();
      if (masked) {
        maskAt = now;
        maskDue = Math.max(now - 20, Math.min(now, maskDue)) + interval;
      } else maskAt = -Infinity;
    }
    const measured = masked;
    masked = maskImage !== null && now - maskAt < (realtime ? 90 : 270);
    const personReady = masked;
    lastMasked = personReady;
    if (stagger && now - faceSeenAt < 45 && (measured || now - hairAt >= 65)) faceDue = Math.max(faceDue, now + 1);
    const view = background === 'none' || masked ? follow(frame, w, h, now, specs, busy) : null;
    if (view || (background !== 'none' && background !== 'blur' && background !== 'soft')) lighting.sample(frame, view, now);
    let ranHair = false;
    const hairTracker = hairModel.value;
    const still = calm >= CALM_FRAMES;
    const hairEvery = still ? (busy ? 300 : 210) : busy ? 150 : 118;
    const stale = view !== null && hair !== null && hair.ready() && hair.stale(view);
    const roomForHair = stagger
      ? !pendingStrip && ((!measured && faceSeenAt !== now) || now - hairAt > Math.max(155, hairEvery + 32))
      : !measured || now - hairAt > hairEvery + 32 || stale || hair?.ready() !== true;
    if (view && roomForHair && hairTracker && specs.some(needsHair) && (now - hairAt >= hairEvery || hair?.ready() !== true || (stale && now - hairAt >= 65))) {
      const started = performance.now();
      hair ??= createHair();
      hairAt = now;
      ranHair = hair.capture(frame, w, h, view, hairTracker, now);
      stats.hair += performance.now() - started;
    }
    const poseTracker = poseModel.value;
    let ranPose = false;
    if (poseTracker && (!ranHair || now - shoulderAt >= 245) && (!measured || now - shoulderAt >= 185) && specs.some(needsPose) && (now - shoulderAt >= (still || busy ? 185 : 125) || poseRuns === 0)) {
      shoulderAt = now;
      runPose(frame, w, h, now, poseTracker);
      ranPose = true;
    }
    const wantedStrip = stripModeOf(specs);
    stripWanted = wantedStrip ? `${wantedStrip}|${background !== 'none'}` : '';
    const body = view && (wantedStrip || specs.some(needsPose)) ? shoulders.frame(view, now) : null;
    const urgent = stripWanted !== stripKey || (!stagger && stale && ranHair);
    if (view && wantedStrip && body && maskImage && hair !== null && hair.ready() && (urgent || (!ranHair && !ranPose)) && (hair.version() !== strippedVersion || stripWanted !== stripKey)) {
      if (stripOnly && now - maskAt > 100) {
        segment();
        if (masked) {
          maskAt = now;
          maskDue = now + interval;
        }
      }
      const started = performance.now();
      hair.strip({ mode: wantedStrip, person: maskImage, body, backdrop: background !== 'none', width: w, height: h });
      stats.strip += performance.now() - started;
      stripKey = stripWanted;
      strippedVersion = hair.version();
    }
    const states = new Map(specs.map((spec) => [spec.id, assess(spec, specs, personReady)] as const));
    for (const id of revealed) {
      if (states.has(id)) continue;
      revealed.delete(id);
      activated.delete(id);
      strengths.delete(id);
    }
    const newcomers = specs.filter((spec) => !revealed.has(spec.id) && states.get(spec.id) !== 'failed');
    for (const spec of newcomers) {
      if (states.get(spec.id) !== 'ready') continue;
      revealed.add(spec.id);
      activated.set(spec.id, now);
    }
    const shown = specs.filter((spec) => revealed.has(spec.id) && states.get(spec.id) === 'ready');
    for (const spec of shown) {
      const t = Math.min(1, (now - (activated.get(spec.id) ?? now)) / TRANSITION_MS);
      strengths.set(spec.id, t * t * (3 - 2 * t));
    }
    for (const [id, old] of previous) {
      const strength = 1 - (strengths.get(id) ?? 0);
      if (strength <= 0 || !states.has(id) || states.get(id) === 'failed') {
        previous.delete(id);
        strengths.delete(old.id);
      } else {
        strengths.set(old.id, strength);
        shown.unshift(old);
      }
    }
    const stripMode = stripModeOf(shown);
    let stripAlpha = 0;
    for (const spec of shown) if (withUnder(spec).some((item) => item.strip)) stripAlpha += strengths.get(spec.id) ?? 0;
    const opacity = faceAlpha * faceAlpha * (3 - 2 * faceAlpha) * Math.min(1, stripAlpha);
    const stripped = view && stripMode && stripKey !== '' && faceAlpha > 0 ? view : null;
    const dressed = body && view && specs.some(needsPose) ? fit.frame(body, view, measured ? maskImage : null, w, h, now) : body;
    const extras: Extras = { body: dressed, stripMode };
    stats.skin = hair?.skinSource() ?? '';
    stats.body = body ? (shoulders.trusted() ? 'pose' : 'face') : '';

    out.clearRect(0, 0, w, h);
    if (background === 'none') {
      out.drawImage(frame, 0, 0, w, h);
      if (stripped) hair?.paint(out, stripped, opacity, false);
      decorate(frame, w, h, now, view, shown, lastMasked ? maskImage : null, extras);
    } else if (masked) {
      composite(frame, w, h, stripped, opacity);
      if (stripped) hair?.paint(out, stripped, opacity, false);
      decorate(frame, w, h, now, view, shown, maskImage, extras);
    } else {
      out.drawImage(blurred(frame, w, h, true), 0, 0, w, h);
      hide();
    }

    if (!visible() || recovering()) return;
    size(output, w, h);
    present.drawImage(scene, 0, 0);
    publish();
    const spent = performance.now() - startedAt;
    frameCost += (spent - frameCost) * LOAD_RATE;
    stats.frames += 1;
    stats.busy += spent;
    stats.worst = Math.max(stats.worst, spent);

    if (!readySent) {
      readySent = true;
      events.onReady(track);
    }
  };

  const recovering = (): boolean => Boolean(shared?.lost() || lostModel() || inputCtx.isContextLost?.() || out.isContextLost?.() || present.isContextLost?.());

  const fromVideo = (): (() => void) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([sourceTrack]);
    void video.play().catch(() => undefined);
    const TICKER = `setInterval(() => postMessage(0), ${Math.round(1000 / fps)});`;
    const script = URL.createObjectURL(new Blob([TICKER], { type: 'text/javascript' }));
    const ticker = new Worker(script);
    let renderedAt = 0;
    ticker.onmessage = () => {
      if (video.readyState < 2 || performance.now() - renderedAt < 1000 / fps / 2) return;
      try {
        render(video, video.videoWidth, video.videoHeight);
      } catch {
        if (recovering()) return;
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
    let origin: number | null = null;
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
          const stamp = value.timestamp / 1000;
          origin ??= performance.now() - stamp;
          render(value, value.displayWidth, value.displayHeight, origin + stamp);
        } catch {
          if (recovering()) continue;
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
      for (const id of next.filters) {
        if (settings.filters.includes(id)) continue;
        const old = settings.filters.find((key) => revealed.has(key) && slotOf(key) === slotOf(id));
        if (old && !ASSETS[old].fingerTone && !ASSETS[id].fingerTone && ASSETS[id].strip === ASSETS[old].strip && needsHair(ASSETS[id]) === needsHair(ASSETS[old])) previous.set(id, ASSETS[old]);
      }
      if (next.background !== settings.background) maskDue = -Infinity;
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

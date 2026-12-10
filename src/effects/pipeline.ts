import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { ASSETS, type AssetSpec } from './assets';
import { createFaceTracker, type Pose } from './face';
import { maskScratch, refineMask, type MaskScratch } from './mask';
import { createOverlay, type Overlay } from './overlay';
import { backgroundPhoto, slotOf, type EffectSettings, type FilterId } from './settings';
import { createSmoke } from './smoke';
import { retryRequests, setFailedEffects, setPendingEffects } from './status';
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
const ATTEMPTS = 2;
const TICKER = `setInterval(() => postMessage(0), ${Math.round(1000 / FPS)});`;
const SUPPORTS_FILTER = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

type Processor = new (init: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> };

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

const ready = (element: HTMLImageElement | undefined): element is HTMLImageElement => element !== undefined && element.complete && element.naturalWidth > 0;

const broken = (element: HTMLImageElement | undefined): boolean => element !== undefined && element.complete && element.naturalWidth === 0;

let shared: Overlay | null = null;
let vision: Vision | null = null;
let idle: number | null = null;

const importVision = (): Promise<Vision> =>
  import('./vision').then((loaded) => {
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
  };
  return state;
}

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
  const stats = { frames: 0, busy: 0, worst: 0, face: 0, mask: 0, refine: 0, since: performance.now(), shown: 0, models: '' };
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
    settings.background === 'image' ? settings.image : isPhoto(settings.background) ? backgroundPhoto(settings.background) : null;

  const prune = (keep: HTMLImageElement | null): void => {
    for (const [src, element] of pictures) {
      if (element === keep) continue;
      element.removeAttribute('src');
      pictures.delete(src);
    }
  };

  const picture = (src: string): HTMLImageElement => {
    let element = pictures.get(src);
    if (!element) {
      element = new Image();
      element.decoding = 'async';
      element.src = src;
      pictures.set(src, element);
    }
    return element;
  };

  const clipping = (specs: readonly AssetSpec[]): boolean => !segmenter.failed && specs.some((spec) => spec.clip);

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
    const waitingMask = clipping(specs) && !segmenter.value;
    for (const spec of specs) if (!tracker.value || !overlay?.has(spec) || (waitingMask && spec.clip)) pending.push(spec.id);
    setPendingEffects(pending);
    setFailedEffects(failed);
  }

  const load = (): void => {
    const specs = wantedSpecs();
    if (settings.background !== 'none' || clipping(specs)) segmenter.want();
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
    for (const spec of specs) {
      if (target.has(spec) || loadingAssets.has(spec.id)) continue;
      loadingAssets.add(spec.id);
      void target
        .load(spec, `./effects/${spec.id}.webp`)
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

  const cutOut = (frame: CanvasImageSource, w: number, h: number): void => {
    size(person, w, h);
    personCtx.globalCompositeOperation = 'copy';
    personCtx.imageSmoothingQuality = 'high';
    personCtx.drawImage(maskCanvas, 0, 0, w, h);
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

  const decorate = (frame: HTMLCanvasElement, w: number, h: number, now: number, specs: readonly AssetSpec[], mask: HTMLCanvasElement | null): void => {
    const model = tracker.value;
    const target = overlay;
    if (specs.length === 0 || !model || !target) {
      hide();
      pose = null;
      face.reset();
      return;
    }
    const view = track2d(frame, w, h, now, model, mask !== null);
    const dt = lastFrameAt === 0 ? 0 : now - lastFrameAt;
    lastFrameAt = now;
    const visible = view !== null && now - faceSeenAt < FACE_MEMORY_MS;
    faceAlpha = Math.min(1, Math.max(0, faceAlpha + (visible ? 1 : -1) * (dt / FADE_MS)));
    const waitingMask = clipping(specs) && mask === null;
    const shown = specs.filter((spec) => target.has(spec) && !(waitingMask && spec.clip));
    if (shown.length > 0) sampleLight(frame, now);
    stats.shown = faceAlpha > 0 ? shown.length : 0;
    if (!view || faceAlpha <= 0 || shown.length === 0) {
      smoke.draw(out, null, view?.scale ?? 0, now);
      return;
    }
    target.draw(w, h, view, shown, {
      hairColor: settings.hairColor,
      beardColor: settings.beardColor,
      opacity: faceAlpha * faceAlpha * (3 - 2 * faceAlpha),
      light,
      person: mask,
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
    load();
    const specs = wantedSpecs();
    const background = settings.background;
    let masked = false;
    const model = segmenter.value;
    if (model && (background !== 'none' || clipping(specs))) {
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
    }

    if (background === 'none') {
      out.drawImage(frame, 0, 0, w, h);
      decorate(frame, w, h, now, specs, masked ? maskCanvas : null);
    } else if (masked) {
      backdrop(frame, w, h);
      cutOut(frame, w, h);
      decorate(frame, w, h, now, specs, maskCanvas);
    } else {
      out.drawImage(blurred(frame, w, h, true), 0, 0, w, h);
      hide();
    }

    publish();
    const spent = performance.now() - now;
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
    const reader = new ProcessorClass({ track: sourceTrack }).readable.getReader();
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

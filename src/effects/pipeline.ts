import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { drawFilter, drawScene, faceFromLandmarks, type Face } from './art';
import { maskScratch, refineMask, type MaskScratch } from './mask';
import type { EffectSettings } from './settings';
import type { PersonMask, Tracker } from './vision';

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
const FACE_MEMORY_MS = 300;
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

function blendFace(previous: Face | null, next: Face): Face {
  if (!previous) return next;
  const k = 0.55;
  const point = (key: 'eyeL' | 'eyeR' | 'brow' | 'nose' | 'underNose' | 'lipTop' | 'lipBottom' | 'top' | 'cheekL' | 'cheekR') => ({
    x: lerp(previous[key].x, next[key].x, k),
    y: lerp(previous[key].y, next[key].y, k),
  });
  return {
    eyeL: point('eyeL'),
    eyeR: point('eyeR'),
    brow: point('brow'),
    nose: point('nose'),
    underNose: point('underNose'),
    lipTop: point('lipTop'),
    lipBottom: point('lipBottom'),
    top: point('top'),
    cheekL: point('cheekL'),
    cheekR: point('cheekR'),
    width: lerp(previous.width, next.width, k),
    angle: lerp(previous.angle, next.angle, k),
    open: lerp(previous.open, next.open, 0.7),
  };
}

export function createPipeline(sourceTrack: MediaStreamTrack, initial: EffectSettings, events: PipelineEvents): Pipeline {
  let settings = initial;
  let stopped = false;
  let readySent = false;
  let lastAt = 0;

  const [output, out] = canvas();
  const [input, inputCtx] = canvas();
  const [maskInput, maskInputCtx] = canvas();
  const [small, smallCtx] = canvas();
  const [tiny, tinyCtx] = canvas();
  const [person, personCtx] = canvas();
  const [maskCanvas, maskCtx] = canvas();
  let maskImage: ImageData | null = null;
  let smoothMask: Float32Array | null = null;
  let scratch: MaskScratch | null = null;
  let scene: { key: string; element: HTMLCanvasElement } | null = null;
  let image: { src: string; element: HTMLImageElement } | null = null;
  let face: Face | null = null;
  let faceSeenAt = 0;

  let segmenter: Tracker<PersonMask> | null = null;
  let tracker: Tracker<NormalizedLandmark[]> | null = null;
  let loadingSegmenter = false;
  let loadingTracker = false;

  const track = output.captureStream(FPS).getVideoTracks()[0];
  if (!track) throw new Error('No canvas capture');

  const load = (): void => {
    if (settings.background !== 'none' && !segmenter && !loadingSegmenter) {
      loadingSegmenter = true;
      void import('./vision')
        .then(({ loadSegmenter }) => loadSegmenter())
        .then((loaded) => {
          if (stopped) loaded.close();
          else segmenter = loaded;
        })
        .catch(() => {
          if (!stopped) events.onError();
        });
    }
    if (settings.filter !== 'none' && !tracker && !loadingTracker) {
      loadingTracker = true;
      void import('./vision')
        .then(({ loadFaceTracker }) => loadFaceTracker())
        .then((loaded) => {
          if (stopped) loaded.close();
          else tracker = loaded;
        })
        .catch(() => {
          if (!stopped) events.onError();
        });
    }
  };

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

  const backdrop = (frame: CanvasImageSource, w: number, h: number): void => {
    const id = settings.background;
    if (id === 'soft' || id === 'blur') {
      out.drawImage(blurred(frame, w, h, id === 'blur'), 0, 0, w, h);
      return;
    }
    if (id === 'image' && settings.image) {
      if (image?.src !== settings.image) {
        const element = new Image();
        element.src = settings.image;
        image = { src: settings.image, element };
      }
      const picture = image.element;
      if (picture.complete && picture.naturalWidth > 0) {
        const scale = Math.max(w / picture.naturalWidth, h / picture.naturalHeight);
        const dw = picture.naturalWidth * scale;
        const dh = picture.naturalHeight * scale;
        out.drawImage(picture, (w - dw) / 2, (h - dh) / 2, dw, dh);
        return;
      }
      out.drawImage(blurred(frame, w, h, true), 0, 0, w, h);
      return;
    }
    const key = `${id}:${w}x${h}`;
    if (scene?.key !== key) {
      const [element, context] = canvas();
      size(element, w, h);
      drawScene(context, id, w, h);
      scene = { key, element };
    }
    out.drawImage(scene.element, 0, 0);
  };

  const cutOut = (frame: CanvasImageSource, mask: PersonMask, w: number, h: number): void => {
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
    size(person, w, h);
    personCtx.globalCompositeOperation = 'copy';
    personCtx.imageSmoothingQuality = 'high';
    personCtx.drawImage(maskCanvas, 0, 0, w, h);
    personCtx.globalCompositeOperation = 'source-in';
    personCtx.drawImage(frame, 0, 0, w, h);
    personCtx.globalCompositeOperation = 'source-over';
    out.drawImage(person, 0, 0);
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
    const at = Math.max(lastAt + 1, now);
    lastAt = at;
    load();

    if (settings.background === 'none') {
      out.drawImage(frame, 0, 0, w, h);
    } else {
      let mask: PersonMask | null = null;
      if (segmenter) {
        size(maskInput, MASK_WIDTH, Math.max(1, Math.round((MASK_WIDTH * h) / w)));
        maskInputCtx.drawImage(frame, 0, 0, maskInput.width, maskInput.height);
        mask = segmenter.run(maskInput, at);
      }
      if (mask) {
        backdrop(frame, w, h);
        cutOut(frame, mask, w, h);
      } else {
        out.drawImage(blurred(frame, w, h, true), 0, 0, w, h);
      }
    }

    if (settings.filter !== 'none' && tracker) {
      const marks = tracker.run(frame, at);
      const found = marks ? faceFromLandmarks(marks, w, h) : null;
      if (found) {
        face = blendFace(now - faceSeenAt < FACE_MEMORY_MS ? face : null, found);
        faceSeenAt = now;
      }
      if (face && now - faceSeenAt < FACE_MEMORY_MS) drawFilter(out, settings.filter, face, now);
    }

    if (!readySent) {
      readySent = true;
      events.onReady(track);
    }
  };

  const ProcessorClass = (window as unknown as { MediaStreamTrackProcessor?: Processor }).MediaStreamTrackProcessor;
  let cleanupSource: () => void;
  if (ProcessorClass) {
    const reader = new ProcessorClass({ track: sourceTrack }).readable.getReader();
    void (async () => {
      while (!stopped) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done || !value) break;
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
    cleanupSource = () => {
      void reader.cancel().catch(() => undefined);
    };
  } else {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([sourceTrack]);
    void video.play().catch(() => undefined);
    const ticker = new Worker(URL.createObjectURL(new Blob([TICKER], { type: 'text/javascript' })));
    ticker.onmessage = () => {
      if (video.readyState < 2) return;
      try {
        render(video, video.videoWidth, video.videoHeight);
      } catch {
        stopped = true;
        ticker.terminate();
        events.onError();
      }
    };
    cleanupSource = () => {
      ticker.terminate();
      video.pause();
      video.srcObject = null;
    };
  }

  return {
    update(next) {
      settings = next;
      if (next.filter === 'none') face = null;
    },
    stop() {
      stopped = true;
      cleanupSource();
      track.stop();
      segmenter?.close();
      tracker?.close();
    },
  };
}

import { FaceLandmarker, ImageSegmenter, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import modelSizes, { versions as modelVersions } from 'virtual:public-sizes/models';
import { builtSize } from '../loading/chunks';
import { fetchBytes, versioned, warm } from '../loading/progress';
import { EFFECTS_TASK } from './status';

const FILESET = { wasmLoaderPath, wasmBinaryPath };
const TELEMETRY_HOST = 'odml.pa.googleapis.com';

function blockTelemetry(): void {
  const send = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let host = '';
    try {
      host = new URL(url, location.href).hostname;
    } catch {
      host = '';
    }
    return host === TELEMETRY_HOST ? Promise.reject(new TypeError('Blocked')) : send(input, init);
  };
}

blockTelemetry();
const SEGMENTER_MODEL = 'models/selfie_segmenter.tflite';
const HAIR_MODEL = 'models/hair_segmenter.tflite';
const FACE_MODEL = 'models/face_landmarker.task';
const POSE_MODEL = 'models/pose_landmarker_lite.task';

type Model = Uint8Array<ArrayBuffer>;

const engine = (): Promise<unknown> =>
  Promise.all([
    warm(EFFECTS_TASK, wasmLoaderPath, builtSize(wasmLoaderPath)),
    warm(EFFECTS_TASK, wasmBinaryPath, builtSize(wasmBinaryPath)),
  ]);

export interface PersonMask {
  data: Float32Array;
  width: number;
  height: number;
}

function softwareGraphics(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return true;
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software|basic render/i.test(renderer);
  } catch {
    return true;
  }
}

let software: boolean | null = null;

async function withDelegates<T>(create: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  software ??= softwareGraphics();
  if (software) return create('CPU');
  try {
    return await create('GPU');
  } catch {
    return create('CPU');
  }
}

interface Created<T> {
  task: T;
  canvas: unknown;
}

const host = globalThis as { Module?: { canvas?: unknown } };

async function withCanvas<T>(create: () => Promise<T>): Promise<Created<T>> {
  const hook: { canvas?: unknown } = {};
  host.Module = hook;
  try {
    return { task: await create(), canvas: hook.canvas };
  } finally {
    if (host.Module === hook) host.Module = undefined;
  }
}

function graphics(canvas: unknown): WebGL2RenderingContext | null {
  const owner =
    canvas instanceof HTMLCanvasElement || (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) ? canvas : null;
  return owner?.getContext('webgl2') ?? null;
}

export interface Tracker<T> {
  lost: () => boolean;
  run: (frame: TexImageSource) => T | null;
  close: () => void;
}

function clock(): () => number {
  let last = 0;
  return () => {
    last = Math.max(last + 1, performance.now());
    return last;
  };
}

async function createSegmenter(model: Model, last: boolean): Promise<Tracker<PersonMask>> {
  const { task: segmenter, canvas } = await withDelegates((delegate) =>
    withCanvas(() =>
      ImageSegmenter.createFromOptions(FILESET, {
        baseOptions: { modelAssetBuffer: model, delegate },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      }),
    ),
  );
  const gl = graphics(canvas);
  const tick = clock();
  let buffer = new Float32Array(0);
  return {
    lost: () => gl?.isContextLost() ?? false,
    run: (frame) => {
      let mask: PersonMask | null = null;
      segmenter.segmentForVideo(frame, tick(), (result) => {
        const masks = result.confidenceMasks ?? [];
        const confidence = masks[last ? masks.length - 1 : 0];
        if (!confidence) return;
        const values = confidence.getAsFloat32Array();
        if (buffer.length !== values.length) buffer = new Float32Array(values.length);
        buffer.set(values);
        mask = { data: buffer, width: confidence.width, height: confidence.height };
      });
      return mask;
    },
    close: () => {
      segmenter.close();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

export const BODY_POINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

async function createPoseLandmarker(model: Model): Promise<Tracker<Float32Array>> {
  const { task: landmarker, canvas } = await withDelegates((delegate) =>
    withCanvas(() =>
      PoseLandmarker.createFromOptions(FILESET, {
        baseOptions: { modelAssetBuffer: model, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        outputSegmentationMasks: false,
      }),
    ),
  );
  const gl = graphics(canvas);
  const tick = clock();
  return {
    lost: () => gl?.isContextLost() ?? false,
    run: (frame) => {
      const marks = landmarker.detectForVideo(frame, tick()).landmarks[0];
      if (!marks) return null;
      const points = new Float32Array(BODY_POINTS.length * 4);
      BODY_POINTS.forEach((index, slot) => {
        const mark = marks[index];
        points[slot * 3] = mark?.x ?? 0;
        points[slot * 3 + 1] = mark?.y ?? 0;
        points[slot * 3 + 2] = mark?.visibility ?? 0;
        points[BODY_POINTS.length * 3 + slot] = mark?.z ?? 0;
      });
      return points;
    },
    close: () => {
      landmarker.close();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

async function createLandmarker(model: Model): Promise<Tracker<NormalizedLandmark[]>> {
  const { task: landmarker, canvas } = await withDelegates((delegate) =>
    withCanvas(() =>
      FaceLandmarker.createFromOptions(FILESET, { baseOptions: { modelAssetBuffer: model, delegate }, runningMode: 'VIDEO', numFaces: 1 }),
    ),
  );
  const gl = graphics(canvas);
  const tick = clock();
  return {
    lost: () => gl?.isContextLost() ?? false,
    run: (frame) => landmarker.detectForVideo(frame, tick()).faceLandmarks[0] ?? null,
    close: () => {
      landmarker.close();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

let segmenterLoad: Promise<Tracker<PersonMask>> | null = null;
let faceLoad: Promise<Tracker<NormalizedLandmark[]>> | null = null;
let hairLoad: Promise<Tracker<PersonMask>> | null = null;
let poseLoad: Promise<Tracker<Float32Array>> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function oneAtATime<T>(path: string, create: (model: Model) => Promise<T>): Promise<T> {
  const files = Promise.all([fetchBytes(EFFECTS_TASK, versioned(`./${path}`, modelVersions), modelSizes[path] ?? null), engine()]);
  files.catch(() => undefined);
  const task = (): Promise<T> => files.then(([model]) => create(model));
  const next = queue.then(task, task);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export function loadSegmenter(): Promise<Tracker<PersonMask>> {
  segmenterLoad ??= oneAtATime(SEGMENTER_MODEL, (model) => createSegmenter(model, false)).catch((error: unknown) => {
    segmenterLoad = null;
    throw error;
  });
  return segmenterLoad;
}

export function loadFaceTracker(): Promise<Tracker<NormalizedLandmark[]>> {
  faceLoad ??= oneAtATime(FACE_MODEL, createLandmarker).catch((error: unknown) => {
    faceLoad = null;
    throw error;
  });
  return faceLoad;
}

export function loadHairSegmenter(): Promise<Tracker<PersonMask>> {
  hairLoad ??= oneAtATime(HAIR_MODEL, (model) => createSegmenter(model, true)).catch((error: unknown) => {
    hairLoad = null;
    throw error;
  });
  return hairLoad;
}

export function loadPoseTracker(): Promise<Tracker<Float32Array>> {
  poseLoad ??= oneAtATime(POSE_MODEL, createPoseLandmarker).catch((error: unknown) => {
    poseLoad = null;
    throw error;
  });
  return poseLoad;
}

const close = (load: Promise<Tracker<unknown>> | null): void => {
  void load
    ?.then((tracker) => {
      tracker.close();
    })
    .catch(() => undefined);
};

export function releaseHair(): void {
  close(hairLoad);
  hairLoad = null;
}

export function releasePose(): void {
  close(poseLoad);
  poseLoad = null;
}

export function releaseModels(): void {
  for (const load of [segmenterLoad, faceLoad]) close(load);
  segmenterLoad = null;
  faceLoad = null;
  releaseHair();
  releasePose();
}

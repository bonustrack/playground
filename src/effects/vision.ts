import { FaceLandmarker, ImageSegmenter, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

const FILESET = { wasmLoaderPath, wasmBinaryPath };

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

export interface Tracker<T> {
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

async function createSegmenter(): Promise<Tracker<PersonMask>> {
  const segmenter = await withDelegates((delegate) =>
    ImageSegmenter.createFromOptions(FILESET, {
      baseOptions: { modelAssetPath: './models/selfie_segmenter.tflite', delegate },
      runningMode: 'VIDEO',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    }),
  );
  const tick = clock();
  return {
    run: (frame) => {
      let mask: PersonMask | null = null;
      segmenter.segmentForVideo(frame, tick(), (result) => {
        const confidence = result.confidenceMasks?.[0];
        if (confidence) mask = { data: confidence.getAsFloat32Array().slice(), width: confidence.width, height: confidence.height };
      });
      return mask;
    },
    close: () => {
      segmenter.close();
    },
  };
}

async function createLandmarker(): Promise<Tracker<NormalizedLandmark[]>> {
  const landmarker = await withDelegates((delegate) =>
    FaceLandmarker.createFromOptions(FILESET, {
      baseOptions: { modelAssetPath: './models/face_landmarker.task', delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
    }),
  );
  const tick = clock();
  return {
    run: (frame) => landmarker.detectForVideo(frame, tick()).faceLandmarks[0] ?? null,
    close: () => {
      landmarker.close();
    },
  };
}

let segmenterLoad: Promise<Tracker<PersonMask>> | null = null;
let faceLoad: Promise<Tracker<NormalizedLandmark[]>> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

export function loadSegmenter(): Promise<Tracker<PersonMask>> {
  segmenterLoad ??= oneAtATime(createSegmenter).catch((error: unknown) => {
    segmenterLoad = null;
    throw error;
  });
  return segmenterLoad;
}

export function loadFaceTracker(): Promise<Tracker<NormalizedLandmark[]>> {
  faceLoad ??= oneAtATime(createLandmarker).catch((error: unknown) => {
    faceLoad = null;
    throw error;
  });
  return faceLoad;
}

export function releaseModels(): void {
  for (const load of [segmenterLoad, faceLoad]) {
    void load?.then((tracker) => {
      tracker.close();
    }).catch(() => undefined);
  }
  segmenterLoad = null;
  faceLoad = null;
}

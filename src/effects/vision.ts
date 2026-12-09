import { FaceLandmarker, ImageSegmenter, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

const FILESET = { wasmLoaderPath, wasmBinaryPath };

export interface PersonMask {
  data: Float32Array;
  width: number;
  height: number;
}

async function withDelegates<T>(create: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try {
    return await create('GPU');
  } catch {
    return create('CPU');
  }
}

export interface Tracker<T> {
  run: (frame: TexImageSource, at: number) => T | null;
  close: () => void;
}

export async function loadSegmenter(): Promise<Tracker<PersonMask>> {
  const segmenter = await withDelegates((delegate) =>
    ImageSegmenter.createFromOptions(FILESET, {
      baseOptions: { modelAssetPath: '/models/selfie_segmenter.tflite', delegate },
      runningMode: 'VIDEO',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    }),
  );
  return {
    run: (frame, at) => {
      let mask: PersonMask | null = null;
      segmenter.segmentForVideo(frame, at, (result) => {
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

export async function loadFaceTracker(): Promise<Tracker<NormalizedLandmark[]>> {
  const landmarker = await withDelegates((delegate) =>
    FaceLandmarker.createFromOptions(FILESET, {
      baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
    }),
  );
  return {
    run: (frame, at) => landmarker.detectForVideo(frame, at).faceLandmarks[0] ?? null,
    close: () => {
      landmarker.close();
    },
  };
}

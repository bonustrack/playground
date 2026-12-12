export interface FaceBox {
  x: number;
  y: number;
  size: number;
}

type FaceApi = typeof import('@vladmandic/face-api');

interface TfEngine {
  backendName: string | null;
  backendInstance: { gpgpu?: { gl?: WebGLRenderingContext } } | null;
  reset: () => void;
}

const DETECT_EVERY_MS = 200;
const MODEL_URL = '/models';
const RELEASE_AFTER_MS = 3000;

let loading: Promise<FaceApi> | null = null;
let loaded: FaceApi | null = null;
let users = 0;
let releaseTimer = 0;

function release(): void {
  releaseTimer = 0;
  const faceapi = loaded;
  if (users > 0 || !faceapi) return;
  loaded = null;
  loading = null;
  try {
    faceapi.nets.tinyFaceDetector.dispose();
    const engine = (faceapi.tf as unknown as { engine: () => TfEngine }).engine();
    const gl = engine.backendName === 'webgl' ? engine.backendInstance?.gpgpu?.gl : undefined;
    engine.reset();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    return;
  }
}

function releaseLater(): void {
  if (users === 0 && loaded && !releaseTimer) releaseTimer = window.setTimeout(release, RELEASE_AFTER_MS);
}

function loadFaceApi(): Promise<FaceApi> {
  if (loading) return loading;
  const pending = import('@vladmandic/face-api').then(async (faceapi) => {
    if (!faceapi.nets.tinyFaceDetector.isLoaded) await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
    if (loading === pending) {
      loaded = faceapi;
      releaseLater();
    }
    return faceapi;
  });
  loading = pending;
  pending.catch(() => {
    if (loading === pending) loading = null;
  });
  return pending;
}

export function trackFace(stream: MediaStream, onBox: (box: FaceBox | null) => void, inputSize = 416): () => void {
  let stopped = false;
  let timer = 0;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  void video.play().catch(() => undefined);
  users += 1;
  window.clearTimeout(releaseTimer);
  releaseTimer = 0;

  void (async () => {
    const faceapi = await loadFaceApi();
    if (stopped) return;
    const options = new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.3 });
    const detect = async (): Promise<void> => {
      if (stopped) return;
      const { videoWidth, videoHeight } = video;
      if (video.readyState >= 2 && videoWidth > 0 && videoHeight > 0) {
        const found = await Promise.resolve(faceapi.detectSingleFace(video, options)).catch(() => undefined);
        if (stopped) return;
        const box = found?.box;
        onBox(
          box
            ? {
                x: Math.min(1, Math.max(0, (box.x + box.width / 2) / videoWidth)),
                y: Math.min(1, Math.max(0, (box.y + box.height / 2) / videoHeight)),
                size: Math.min(1, Math.max(0, box.height / videoHeight)),
              }
            : null,
        );
      }
      timer = window.setTimeout(() => void detect(), DETECT_EVERY_MS);
    };
    await detect();
  })().catch(() => undefined);

  return () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(timer);
    video.pause();
    video.srcObject = null;
    users -= 1;
    releaseLater();
  };
}

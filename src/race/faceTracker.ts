export interface FaceBox {
  x: number;
  y: number;
  size: number;
}

const DETECT_EVERY_MS = 200;
const MODEL_URL = '/models';

export function trackFace(stream: MediaStream, onBox: (box: FaceBox | null) => void): () => void {
  let stopped = false;
  let timer = 0;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  void video.play().catch(() => undefined);

  void (async () => {
    const faceapi = await import('@vladmandic/face-api');
    await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
    if (stopped) return;
    const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.3 });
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
    stopped = true;
    window.clearTimeout(timer);
    video.pause();
    video.srcObject = null;
  };
}

import { CanvasTexture, SRGBColorSpace } from 'three';
import { fontName, readableForeground } from '@stage-labs/kit/tokens';
import type { FaceBox } from './faceTracker';

const FACE_PIXELS = 128;
const CENTER = FACE_PIXELS / 2;
const WINDOW_RADIUS = CENTER - 5;
const RIM_COLOR = '#ffffff';
const LOADING_COLOR = '#ebe7f3';
const WIDE_VIDEO: FaceBox = { x: 0.5, y: 0.44, size: 0.82 };
const WHOLE_IMAGE: FaceBox = { x: 0.5, y: 0.5, size: 1 };
const FACE_FRAMING = 1.55;
const FOREHEAD_SHIFT = 0.1;
const MIN_CROP = 0.12;
const FOLLOW_RATE = 0.3;

export interface FaceInput {
  stream: MediaStream | null;
  image: string | null;
  mirror?: boolean;
}

export interface Face {
  texture: CanvasTexture;
  context: CanvasRenderingContext2D | null;
  aspect: number;
  name: string;
  color: string;
  stream: MediaStream | null;
  video: HTMLVideoElement | null;
  imageUrl: string | null;
  image: HTMLImageElement | null;
  imageState: 'none' | 'loading' | 'ready' | 'failed';
  mirror: boolean;
  shown: string;
  target: FaceBox | null;
  view: FaceBox | null;
}

export function createFace(aspect: number, name: string, color: string): Face {
  const canvas = document.createElement('canvas');
  canvas.width = FACE_PIXELS;
  canvas.height = FACE_PIXELS;
  const context = canvas.getContext('2d');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const face: Face = {
    texture,
    context,
    aspect,
    name,
    color,
    stream: null,
    video: null,
    imageUrl: null,
    image: null,
    imageState: 'none',
    mirror: false,
    shown: '',
    target: null,
    view: null,
  };
  paintFlat(face, LOADING_COLOR, 'loading');
  return face;
}

function frame(face: Face, fill: string): CanvasRenderingContext2D | null {
  const { context } = face;
  if (!context) return null;
  context.fillStyle = RIM_COLOR;
  context.fillRect(0, 0, FACE_PIXELS, FACE_PIXELS);
  context.save();
  context.beginPath();
  context.arc(CENTER, CENTER, WINDOW_RADIUS, 0, Math.PI * 2);
  context.clip();
  context.fillStyle = fill;
  context.fillRect(0, 0, FACE_PIXELS, FACE_PIXELS);
  return context;
}

function finish(face: Face, shown: string): void {
  face.context?.restore();
  face.texture.needsUpdate = true;
  face.shown = shown;
}

function paintFlat(face: Face, fill: string, shown: string): void {
  frame(face, fill);
  finish(face, shown);
}

function paintLetter(face: Face): void {
  const context = frame(face, face.color);
  if (context) {
    context.fillStyle = readableForeground(face.color);
    context.font = `600 ${FACE_PIXELS * 0.5}px ${fontName.head}, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.setTransform(1 / face.aspect, 0, 0, 1, CENTER * (1 - 1 / face.aspect), 0);
    context.fillText((face.name.trim()[0] ?? 'G').toUpperCase(), CENTER, CENTER + FACE_PIXELS * 0.03);
  }
  finish(face, `letter:${face.color}:${face.name}`);
}

function paintPicture(face: Face, source: CanvasImageSource, width: number, height: number, focus: FaceBox, mirror: boolean): void {
  const context = frame(face, LOADING_COLOR);
  if (context && width > 0 && height > 0) {
    let cropHeight = height * focus.size;
    let cropWidth = cropHeight * face.aspect;
    if (cropWidth > width) {
      cropWidth = width;
      cropHeight = cropWidth / face.aspect;
    }
    const left = Math.min(width - cropWidth, Math.max(0, width * focus.x - cropWidth / 2));
    const top = Math.min(height - cropHeight, Math.max(0, height * focus.y - cropHeight / 2));
    if (mirror) context.setTransform(-1, 0, 0, 1, FACE_PIXELS, 0);
    context.drawImage(source, left, top, cropWidth, cropHeight, 0, 0, FACE_PIXELS, FACE_PIXELS);
  }
  face.context?.restore();
  face.texture.needsUpdate = true;
}

function framing(box: FaceBox): FaceBox {
  return { x: box.x, y: box.y - box.size * FOREHEAD_SHIFT, size: Math.min(1, Math.max(MIN_CROP, box.size * FACE_FRAMING)) };
}

function follow(face: Face): FaceBox {
  const goal = face.target ? framing(face.target) : (face.view ?? WIDE_VIDEO);
  const view = face.view ?? goal;
  face.view = {
    x: view.x + (goal.x - view.x) * FOLLOW_RATE,
    y: view.y + (goal.y - view.y) * FOLLOW_RATE,
    size: view.size + (goal.size - view.size) * FOLLOW_RATE,
  };
  return face.view;
}

function stopVideo(face: Face): void {
  if (!face.video) return;
  face.video.pause();
  face.video.srcObject = null;
  face.video = null;
}

export function setFaceSource(face: Face, input: FaceInput | undefined, name: string, color: string): void {
  face.name = name;
  face.color = color;
  face.mirror = input?.mirror === true;
  const stream = input?.stream ?? null;
  if (stream !== face.stream) {
    stopVideo(face);
    face.stream = stream;
    face.view = null;
    if (stream) {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.srcObject = stream;
      void video.play().catch(() => undefined);
      face.video = video;
    }
    face.shown = '';
  }
  const imageUrl = input?.image ?? null;
  if (imageUrl !== face.imageUrl) {
    face.imageUrl = imageUrl;
    face.image = null;
    face.imageState = imageUrl ? 'loading' : 'none';
    face.shown = '';
    if (imageUrl) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.decoding = 'async';
      image.onload = () => {
        if (face.imageUrl !== imageUrl) return;
        face.image = image;
        face.imageState = 'ready';
        face.shown = '';
      };
      image.onerror = () => {
        if (face.imageUrl !== imageUrl) return;
        face.imageState = 'failed';
        face.shown = '';
      };
      image.src = imageUrl;
      if (image.complete && image.naturalWidth > 0) {
        face.image = image;
        face.imageState = 'ready';
      }
    }
  }
}

export function refreshFace(face: Face): void {
  const { video } = face;
  if (video && video.readyState >= 2 && video.videoWidth > 0) {
    paintPicture(face, video, video.videoWidth, video.videoHeight, follow(face), face.mirror);
    face.shown = 'video';
    return;
  }
  if (face.imageState === 'ready' && face.image) {
    const key = `image:${face.imageUrl ?? ''}`;
    if (face.shown !== key) {
      paintPicture(face, face.image, face.image.naturalWidth, face.image.naturalHeight, WHOLE_IMAGE, false);
      face.shown = key;
    }
    return;
  }
  if (face.imageState === 'loading') {
    if (face.shown !== 'loading') paintFlat(face, LOADING_COLOR, 'loading');
    return;
  }
  if (face.shown !== `letter:${face.color}:${face.name}`) paintLetter(face);
}

export function disposeFace(face: Face): void {
  stopVideo(face);
  face.image = null;
}

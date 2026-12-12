import { isBotId } from '../bots/roster';
import { CanvasTexture, Color, LinearFilter, SRGBColorSpace } from 'three';
import type { FaceInput } from '../../race/faces';
import { trackFace, type FaceBox } from '../../race/faceTracker';
import { SKIN_MEAN } from '../render/faceMaterial';

const RELEASE_HIDDEN_MS = 3000;
const LOST_AFTER_MS = 1500;
const REACQUIRE_MS = 1500;
const SAMPLE_EVERY_MS = 450;
const FOLLOW = 0.35;
const CROP_MARGIN = 1.5;
const TIER_DISTANCE = [5, 15, 30];
const DESKTOP_TIERS = [
  { size: 256, fps: 20 },
  { size: 192, fps: 15 },
  { size: 128, fps: 10 },
  { size: 64, fps: 5 },
];
const PHONE_TIERS = [
  { size: 192, fps: 15 },
  { size: 128, fps: 10 },
  { size: 96, fps: 6 },
  { size: 64, fps: 4 },
];

export interface FaceFeed {
  texture: CanvasTexture;
  weight: number;
  exposure: number;
  tint: Color;
}

interface Feed extends FaceFeed {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D | null;
  tier: number;
  stream: MediaStream | null;
  video: HTMLVideoElement | null;
  frames: number;
  drawnFrame: number;
  watching: boolean;
  view: FaceBox | null;
  target: FaceBox | null;
  noFace: boolean;
  sinceDraw: number;
  sinceSample: number;
  hidden: number;
  draws: number;
  started: number;
  fill: string;
  frameHandle: number;
}

export interface FaceStats {
  video: boolean;
  weight: number;
  size: number;
  draws: number;
  tint: [number, number, number];
}

export interface Faces {
  feed: (id: string) => FaceFeed;
  setCrop: (id: string, crop: readonly [number, number, number] | null) => void;
  myCrop: () => [number, number, number] | null;
  update: (dt: number, inputs: Record<string, FaceInput>, track: boolean, distance: (id: string) => number | null) => void;
  stats: () => Record<string, FaceStats>;
  videos: () => number;
  dispose: () => void;
}

function toLinear(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function stopVideo(feed: Feed): void {
  const { video } = feed;
  if (!video) return;
  feed.video = null;
  feed.watching = false;
  if (typeof video.cancelVideoFrameCallback === 'function') video.cancelVideoFrameCallback(feed.frameHandle);
  video.pause();
  video.srcObject = null;
}

export function createFaces(myId: string, compact: boolean): Faces {
  const tiers = compact ? PHONE_TIERS : DESKTOP_TIERS;
  const feeds = new Map<string, Feed>();
  const sampler = document.createElement('canvas');
  sampler.width = 2;
  sampler.height = 2;
  const sample = sampler.getContext('2d', { willReadFrequently: true });
  let tracked: MediaStream | null = null;
  let stopTracking: (() => void) | null = null;
  let myBox: FaceBox | null = null;
  let mySeen = 0;

  const makeFeed = (): Feed => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
    return {
      texture,
      weight: 0,
      exposure: 1,
      tint: SKIN_MEAN.clone(),
      canvas,
      context: canvas.getContext('2d'),
      tier: -1,
      stream: null,
      video: null,
      frames: 0,
      drawnFrame: -1,
      watching: false,
      view: null,
      target: null,
      noFace: false,
      sinceDraw: Math.random() * 50,
      sinceSample: Math.random() * SAMPLE_EVERY_MS,
      hidden: 0,
      draws: 0,
      started: 0,
      fill: `#${SKIN_MEAN.getHexString(SRGBColorSpace)}`,
      frameHandle: 0,
    };
  };

  const feedOf = (id: string): Feed => {
    let feed = feeds.get(id);
    if (!feed) {
      feed = makeFeed();
      feeds.set(id, feed);
    }
    return feed;
  };

  const watchFrames = (feed: Feed, video: HTMLVideoElement): void => {
    if (typeof video.requestVideoFrameCallback !== 'function') return;
    feed.watching = true;
    const next = (): void => {
      if (feed.video !== video) return;
      feed.frames += 1;
      feed.frameHandle = video.requestVideoFrameCallback(next);
    };
    feed.frameHandle = video.requestVideoFrameCallback(next);
  };

  const setStream = (feed: Feed, stream: MediaStream | null): void => {
    if (stream === feed.stream && (feed.video !== null || stream === null)) return;
    const changed = stream !== feed.stream;
    stopVideo(feed);
    feed.stream = stream;
    if (changed) {
      feed.view = null;
      feed.target = null;
      feed.noFace = false;
      feed.weight = 0;
      feed.draws = 0;
      if (feed.context) {
        feed.context.fillStyle = feed.fill;
        feed.context.fillRect(0, 0, feed.canvas.width, feed.canvas.height);
        feed.texture.needsUpdate = true;
      }
    }
    if (!stream) return;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    feed.video = video;
    feed.started = performance.now();
    feed.frames = 0;
    feed.drawnFrame = -1;
    watchFrames(feed, video);
  };

  const chooseTier = (feed: Feed, distance: number): void => {
    let tier = 0;
    while (tier < TIER_DISTANCE.length && distance > (TIER_DISTANCE[tier] ?? Infinity)) tier += 1;
    if (tier === feed.tier) return;
    const edge = TIER_DISTANCE[Math.min(tier, feed.tier)] ?? 0;
    if (Math.abs(tier - feed.tier) === 1 && Math.abs(distance - edge) < edge * 0.1) return;
    feed.tier = tier;
    const size = tiers[tier]?.size ?? 64;
    if (feed.canvas.width === size) return;
    feed.canvas.width = size;
    feed.canvas.height = size;
    feed.texture.dispose();
    feed.drawnFrame = -1;
    feed.sinceDraw = Infinity;
  };

  const sampleTint = (feed: Feed): void => {
    if (!sample) return;
    const size = feed.canvas.width;
    sample.drawImage(feed.canvas, size * 0.37, size * 0.43, size * 0.26, size * 0.14, 0, 0, 2, 2);
    const data = sample.getImageData(0, 0, 2, 2).data;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let index = 0; index < 16; index += 4) {
      r += toLinear(data[index] ?? 0) / 4;
      g += toLinear(data[index + 1] ?? 0) / 4;
      b += toLinear(data[index + 2] ?? 0) / 4;
    }
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luminance < 0.004) return;
    feed.exposure += (Math.min(1.6, Math.max(0.75, 0.3 / luminance)) - feed.exposure) * 0.35;
    const lift = feed.exposure;
    const keep = 0.85;
    feed.tint.setRGB(
      Math.min(0.9, (luminance + (r - luminance) * keep) * lift),
      Math.min(0.8, (luminance + (g - luminance) * keep) * lift),
      Math.min(0.7, (luminance + (b - luminance) * keep) * lift),
    );
    feed.fill = `#${feed.tint.getHexString(SRGBColorSpace)}`;
  };

  const draw = (feed: Feed, video: HTMLVideoElement, goal: FaceBox): void => {
    const { context, canvas } = feed;
    if (!context) return;
    const view = feed.view ?? goal;
    feed.view = {
      x: view.x + (goal.x - view.x) * FOLLOW,
      y: view.y + (goal.y - view.y) * FOLLOW,
      size: view.size + (goal.size - view.size) * FOLLOW,
    };
    const { videoWidth: width, videoHeight: height } = video;
    const side = feed.view.size * height * CROP_MARGIN;
    context.fillStyle = feed.fill;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      video,
      feed.view.x * width - side / 2,
      feed.view.y * height - side / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    feed.texture.needsUpdate = true;
    feed.draws += 1;
  };

  return {
    feed: feedOf,
    setCrop: (id, crop) => {
      const feed = feedOf(id);
      if (!crop) return;
      if (crop[2] === 0) {
        feed.noFace = true;
        return;
      }
      feed.noFace = false;
      feed.target = { x: crop[0] / 1000, y: crop[1] / 1000, size: Math.max(0.05, crop[2] / 1000) };
    },
    myCrop: () => {
      if (!tracked) return null;
      if (!myBox || performance.now() - mySeen > LOST_AFTER_MS) return [0, 0, 0];
      return [Math.round(myBox.x * 1000), Math.round(myBox.y * 1000), Math.max(1, Math.round(myBox.size * 1000))];
    },
    update: (dt, inputs, track, distance) => {
      const stream = track ? inputs[myId]?.stream ?? null : null;
      if (stream !== tracked) {
        stopTracking?.();
        stopTracking = null;
        tracked = stream;
        myBox = null;
        if (stream)
          stopTracking = trackFace(stream, (box) => {
            if (!box) return;
            myBox = box;
            mySeen = performance.now();
          }, 160);
      }
      const mine = feeds.get(myId);
      if (mine) {
        mine.noFace = !myBox || performance.now() - mySeen > LOST_AFTER_MS;
        if (myBox) mine.target = myBox;
      }
      const ms = dt * 1000;
      let sampled = false;
      for (const [id, feed] of feeds) {
        if (isBotId(id)) continue;
        const far = distance(id);
        const stream = inputs[id]?.stream ?? null;
        if (far === null) {
          if (stream !== feed.stream) setStream(feed, null);
          feed.hidden += ms;
          if (feed.video && feed.hidden > RELEASE_HIDDEN_MS) stopVideo(feed);
          continue;
        }
        feed.hidden = 0;
        chooseTier(feed, far);
        setStream(feed, stream);
        const { video, target } = feed;
        const ready = video !== null && video.readyState >= 2 && video.videoWidth > 0;
        const warming = video !== null && !ready && feed.draws > 0 && performance.now() - feed.started < REACQUIRE_MS;
        const live = (ready || warming) && target !== null && !feed.noFace;
        feed.weight = Math.min(1, Math.max(0, feed.weight + (live ? dt : -dt) * 2.5));
        feed.sinceDraw += ms;
        feed.sinceSample += ms;
        if (!video || !target || !ready || !live) continue;
        if (feed.watching && feed.frames === feed.drawnFrame) continue;
        if (feed.sinceDraw < 1000 / (tiers[feed.tier]?.fps ?? 5)) continue;
        feed.sinceDraw = 0;
        feed.drawnFrame = feed.frames;
        draw(feed, video, target);
        if (feed.sinceSample >= SAMPLE_EVERY_MS && !sampled) {
          sampled = true;
          feed.sinceSample = 0;
          sampleTint(feed);
        }
      }
    },
    stats: () => {
      const out: Record<string, FaceStats> = {};
      for (const [id, feed] of feeds)
        out[id] = {
          video: feed.video !== null,
          weight: feed.weight,
          size: feed.canvas.width,
          draws: feed.draws,
          tint: [feed.tint.r, feed.tint.g, feed.tint.b],
        };
      return out;
    },
    videos: () => [...feeds.values()].filter((feed) => feed.video !== null).length,
    dispose: () => {
      stopTracking?.();
      stopTracking = null;
      tracked = null;
      for (const feed of feeds.values()) {
        stopVideo(feed);
        feed.texture.dispose();
        feed.canvas.width = 1;
        feed.canvas.height = 1;
      }
      sampler.width = sampler.height = 0;
      feeds.clear();
    },
  };
}

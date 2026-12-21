import { translate } from '../language';
import { fontName, kitPalette, readableForeground } from '@stage-labs/kit/tokens';
import { avatarSource } from '../components/Avatar';
import { tileColors } from '../meet/ParticipantTile';
import type { Participant } from '../meet/types';
import { arrange, showsVideo } from './arrange';
import { ICONS, type IconName } from './icons';
import type { FloatingCall } from './types';

const WIDTH = 640;
const HEIGHT = 360;
const PAD = 12;
const SMALL_WIDTH = 144;
const SMALL_HEIGHT = 96;
const GAP = 8;
const STALE_MS = 2000;
const LABEL_BACKGROUND = 'rgba(0, 0, 0, 0.55)';
export const HIDDEN_VIDEO = 'position:absolute;left:0;top:0;width:2px;height:2px;';

interface Feed {
  video: HTMLVideoElement;
  frames: number;
  changedAt: number;
}

interface DrawnTile {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  video: boolean;
  micOff: boolean;
  speaking: boolean;
}

interface Compositor {
  canvas: HTMLCanvasElement;
  draw: (call: FloatingCall) => DrawnTile[];
  release: () => void;
}

const font = (size: number): string => `${size}px "${fontName.sans}", system-ui, sans-serif`;

function framesOf(video: HTMLVideoElement): number {
  return typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality().totalVideoFrames : 0;
}

export function createCompositor(host: HTMLElement): Compositor {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(translate('No 2D canvas'));
  const ctx = context;
  const feeds = new Map<MediaStream, Feed>();
  const images = new Map<string, HTMLImageElement | null>();
  const iconPaths = new Map<IconName, { path: Path2D; fill: boolean }[]>();
  let used = new Set<MediaStream>();

  const roundedPath = (x: number, y: number, width: number, height: number, radius: number): void => {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  };

  const clip = (text: string, max: number): string => {
    if (ctx.measureText(text).width <= max) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
    return `${cut}…`;
  };

  const icon = (name: IconName, x: number, y: number, size: number, color: string): void => {
    let paths = iconPaths.get(name);
    if (!paths) {
      paths = ICONS[name].map((part) => ({ path: new Path2D(part.d), fill: part.fill === true }));
      iconPaths.set(name, paths);
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const part of paths) {
      if (part.fill) ctx.fill(part.path, 'evenodd');
      else ctx.stroke(part.path);
    }
    ctx.restore();
  };

  const liveVideo = (stream: MediaStream): HTMLVideoElement | null => {
    used.add(stream);
    const now = performance.now();
    let feed = feeds.get(stream);
    if (!feed) {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.style.cssText = HIDDEN_VIDEO;
      video.srcObject = stream;
      host.append(video);
      void video.play().catch(() => undefined);
      feed = { video, frames: 0, changedAt: now };
      feeds.set(stream, feed);
    }
    const frames = framesOf(feed.video);
    if (frames !== feed.frames) {
      feed.frames = frames;
      feed.changedAt = now;
    }
    const stale = feed.frames > 0 && now - feed.changedAt > STALE_MS;
    return feed.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && feed.video.videoWidth > 0 && !stale ? feed.video : null;
  };

  const image = (url: string): HTMLImageElement | null | undefined => {
    if (images.has(url)) {
      const known = images.get(url) ?? null;
      return known && known.complete && known.naturalWidth > 0 ? known : known ? undefined : null;
    }
    const element = new Image();
    element.crossOrigin = 'anonymous';
    element.onerror = () => {
      images.set(url, null);
    };
    element.src = url;
    images.set(url, element);
    return element.complete && element.naturalWidth > 0 ? element : undefined;
  };

  const drawCover = (video: HTMLVideoElement, x: number, y: number, width: number, height: number, mirrored: boolean, contain = false): void => {
    const scale = contain
      ? Math.min(width / video.videoWidth, height / video.videoHeight)
      : Math.max(width / video.videoWidth, height / video.videoHeight);
    const drawWidth = video.videoWidth * scale;
    const drawHeight = video.videoHeight * scale;
    ctx.save();
    if (mirrored) {
      ctx.translate(x + width, y);
      ctx.scale(-1, 1);
      ctx.drawImage(video, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    } else {
      ctx.drawImage(video, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
    }
    ctx.restore();
  };

  const drawAvatar = (person: Participant, call: FloatingCall, cx: number, cy: number, size: 48 | 128): void => {
    const palette = kitPalette(call.scheme);
    const url = avatarSource(person.avatar, call.avatarImages);
    const loaded = url ? image(url) : null;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.clip();
    if (loaded) {
      ctx.drawImage(loaded, cx - size / 2, cy - size / 2, size, size);
    } else if (loaded === undefined) {
      ctx.fillStyle = palette.border;
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
    } else {
      ctx.fillStyle = person.color;
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
      ctx.fillStyle = readableForeground(person.color);
      ctx.font = font(size * 0.45);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((person.name.trim()[0] ?? 'G').toUpperCase(), cx, cy + size * 0.03);
    }
    ctx.restore();
  };

  const label = (text: string, x: number, y: number, maxWidth: number, big: boolean, micOff: boolean): void => {
    const height = big ? 36 : 30;
    const iconSize = 24;
    ctx.font = font(big ? 20 : 15);
    const room = maxWidth - 20 - (micOff ? iconSize + 4 : 0);
    if (room < 16) return;
    const shown = clip(text, room);
    const width = Math.min(maxWidth, ctx.measureText(shown).width + 20 + (micOff ? iconSize + 4 : 0));
    ctx.fillStyle = LABEL_BACKGROUND;
    roundedPath(x, y - height, width, height, 8);
    ctx.fill();
    let textX = x + 10;
    if (micOff) {
      icon('micOff', x + 6, y - height / 2 - iconSize / 2, iconSize, '#ffffff');
      textX += iconSize;
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(shown, textX, y - height / 2 + 1);
  };

  const drawPerson = (
    person: Participant,
    call: FloatingCall,
    x: number,
    y: number,
    width: number,
    height: number,
    big: boolean,
    labelWidth: number,
  ): DrawnTile => {
    const colors = tileColors(call.scheme);
    const video = showsVideo(person) && person.stream ? liveVideo(person.stream) : null;
    ctx.save();
    roundedPath(x, y, width, height, big ? 0 : 10);
    ctx.clip();
    ctx.fillStyle = colors.tile;
    ctx.fillRect(x, y, width, height);
    if (video) drawCover(video, x, y, width, height, person.isMe);
    else drawAvatar(person, call, x + width / 2, y + height / 2 - (big ? 8 : 6), big ? 128 : 48);
    ctx.restore();
    const speaking = call.speaking.has(person.id);
    if (speaking) {
      ctx.strokeStyle = person.color;
      ctx.lineWidth = 3;
      roundedPath(x + 1.5, y + 1.5, width - 3, height - 3, big ? 0 : 9);
      ctx.stroke();
    }
    if (!big) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      roundedPath(x + 0.5, y + 0.5, width - 1, height - 1, 10);
      ctx.stroke();
    }
    const name = person.isMe ? `${person.name} (You)` : person.name;
    label(big ? name : person.isMe ? translate('You') : person.name, x + (big ? PAD : 6), y + height - (big ? PAD : 6), labelWidth, big, !person.micOn);
    return { id: person.id, name, x, y, width, height, video: video !== null, micOff: !person.micOn, speaking };
  };

  const draw = (call: FloatingCall): DrawnTile[] => {
    used = new Set();
    const palette = kitPalette(call.scheme);
    const { main, small, more } = arrange(call);
    const tiles: DrawnTile[] = [];
    ctx.fillStyle = call.scheme === 'dark' ? '#111113' : '#eef0f3';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const column = small.length + (more > 0 ? 1 : 0);
    const mainLabelWidth = WIDTH - PAD * 2 - (column > 0 ? SMALL_WIDTH + PAD : 0);
    if (main?.kind === 'person') {
      tiles.push(drawPerson(main.person, call, 0, 0, WIDTH, HEIGHT, true, mainLabelWidth));
    } else if (main) {
      ctx.fillStyle = '#0b0b0d';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      const video = main.screen.stream ? liveVideo(main.screen.stream) : null;
      if (video) drawCover(video, 0, 0, WIDTH, HEIGHT, false, true);
      const name = translate('{0} is presenting', main.screen.ownerName);
      label(name, PAD, HEIGHT - PAD, mainLabelWidth, true, false);
      tiles.push({ id: main.screen.id, name, x: 0, y: 0, width: WIDTH, height: HEIGHT, video: video !== null, micOff: false, speaking: false });
    }
    const left = WIDTH - PAD - SMALL_WIDTH;
    small.forEach((person, index) => {
      tiles.push(drawPerson(person, call, left, PAD + index * (SMALL_HEIGHT + GAP), SMALL_WIDTH, SMALL_HEIGHT, false, SMALL_WIDTH - 12));
    });
    if (more > 0) {
      const top = PAD + small.length * (SMALL_HEIGHT + GAP);
      ctx.fillStyle = tileColors(call.scheme).tile;
      roundedPath(left, top, SMALL_WIDTH, SMALL_HEIGHT, 10);
      ctx.fill();
      ctx.fillStyle = palette.link;
      ctx.font = font(28);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${more}`, left + SMALL_WIDTH / 2, top + SMALL_HEIGHT / 2 + 1);
      tiles.push({ id: 'more', name: `+${more}`, x: left, y: top, width: SMALL_WIDTH, height: SMALL_HEIGHT, video: false, micOff: false, speaking: false });
    }
    if (call.activity) {
      ctx.font = font(18);
      const text = clip(call.activity, mainLabelWidth - 24);
      const width = ctx.measureText(text).width + 24;
      ctx.fillStyle = LABEL_BACKGROUND;
      roundedPath(PAD, PAD, width, 32, 16);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, PAD + 12, PAD + 17);
    }
    for (const [stream, feed] of feeds) {
      if (used.has(stream)) continue;
      feed.video.pause();
      feed.video.srcObject = null;
      feed.video.remove();
      feeds.delete(stream);
    }
    return tiles;
  };

  return {
    canvas,
    draw,
    release: () => {
      for (const feed of feeds.values()) {
        feed.video.pause();
        feed.video.srcObject = null;
        feed.video.remove();
      }
      feeds.clear();
      images.clear();
    },
  };
}

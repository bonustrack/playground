import { translate } from '../language';
import { createCompositor, HIDDEN_VIDEO } from './composite';
import type { FloatingCall, VideoSession } from './types';

export { mountWindow as openWindow } from './FloatingWindow';

const FPS = 10;
const METADATA_WAIT_MS = 2000;

type PresentationVideo = HTMLVideoElement & {
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
  webkitPresentationMode?: string;
};

interface Mix {
  context: AudioContext;
  destination: MediaStreamAudioDestinationNode;
  sources: Map<string, MediaStreamAudioSourceNode>;
}

function remoteAudio(call: FloatingCall): MediaStream[] {
  const streams = [
    ...call.people.filter((person) => !person.isMe).map((person) => person.stream),
    ...call.screens.filter((screen) => !screen.isMe).map((screen) => screen.stream),
  ];
  return streams.filter(
    (stream): stream is MediaStream => stream !== null && stream.getAudioTracks().some((track) => track.readyState === 'live'),
  );
}

function waitForMetadata(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', done);
      resolve();
    };
    const timer = setTimeout(done, METADATA_WAIT_MS);
    video.addEventListener('loadedmetadata', done);
  });
}

export function prepareVideo(call: FloatingCall, options: { carryAudio: boolean; onClosed: () => void }): VideoSession {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;overflow:hidden;opacity:0.01;pointer-events:none;z-index:-1;';
  document.body.append(host);
  const compositor = createCompositor(host);
  const stream = compositor.canvas.captureStream(FPS);
  let mix: Mix | null = null;
  if (options.carryAudio && typeof AudioContext === 'function') {
    const context = new AudioContext();
    const destination = context.createMediaStreamDestination();
    for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    mix = { context, destination, sources: new Map() };
  }
  const video: PresentationVideo = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.dataset.floatingPlayer = 'ready';
  video.style.cssText = HIDDEN_VIDEO;
  video.srcObject = stream;
  host.append(video);

  let current = call;
  let frames = 0;
  let layout = '';
  let entered = false;
  let closed = false;

  const draw = (): void => {
    const tiles = compositor.draw(current);
    if (!import.meta.env.DEV) return;
    frames += 1;
    video.dataset.frames = String(frames);
    const next = JSON.stringify({ activity: current.activity, tiles });
    if (next !== layout) {
      layout = next;
      video.dataset.layout = next;
    }
  };
  draw();
  const timer = setInterval(draw, 1000 / FPS);
  void video.play().catch(() => undefined);

  const syncAudio = (): void => {
    if (!mix) return;
    const wanted = new Map(remoteAudio(current).map((remote) => [remote.id, remote]));
    for (const [id, source] of mix.sources) {
      if (wanted.has(id)) continue;
      source.disconnect();
      mix.sources.delete(id);
    }
    for (const [id, remote] of wanted) {
      if (mix.sources.has(id)) continue;
      const source = mix.context.createMediaStreamSource(new MediaStream(remote.getAudioTracks()));
      source.connect(mix.destination);
      mix.sources.set(id, source);
    }
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    video.removeEventListener('leavepictureinpicture', left);
    video.removeEventListener('webkitpresentationmodechanged', modeChanged);
    if (document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => undefined);
    else if (video.webkitPresentationMode === 'picture-in-picture') video.webkitSetPresentationMode?.('inline');
    video.pause();
    video.srcObject = null;
    for (const track of stream.getTracks()) track.stop();
    if (mix) {
      for (const source of mix.sources.values()) source.disconnect();
      void mix.context.close().catch(() => undefined);
    }
    compositor.release();
    host.remove();
  };

  function left(): void {
    if (!entered || closed) return;
    close();
    options.onClosed();
  }

  function modeChanged(): void {
    if (video.webkitPresentationMode !== 'picture-in-picture') left();
  }

  video.addEventListener('leavepictureinpicture', left);
  video.addEventListener('webkitpresentationmodechanged', modeChanged);

  return {
    mode: 'video',
    audio: mix !== null,
    update: (next) => {
      current = next;
      if (entered) syncAudio();
    },
    close,
    enter: async () => {
      entered = true;
      video.dataset.floatingPlayer = 'entering';
      if (mix) {
        void mix.context.resume().catch(() => undefined);
        syncAudio();
        video.muted = false;
      }
      if (video.readyState < HTMLMediaElement.HAVE_METADATA) await waitForMetadata(video);
      if (closed) return;
      if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') await video.requestPictureInPicture();
      else if (video.webkitSetPresentationMode) video.webkitSetPresentationMode('picture-in-picture');
      else throw new Error(translate('Picture-in-picture is not available'));
      video.dataset.floatingPlayer = 'floating';
    },
  };
}

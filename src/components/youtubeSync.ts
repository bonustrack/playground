import { useEffect, useRef, useState } from 'react';
import { videoPositionNow, type VideoItem } from '../board';
import { onUserGesture } from '../sound';

export const YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com';
const PLAYER_ENDED = 0;
const PLAYER_PLAYING = 1;
const PLAYER_PAUSED = 2;
const PLAYER_BUFFERING = 3;
const SYNC_TOLERANCE_SECONDS = 1.5;
const JUMP_SECONDS = 1.5;
const MAX_SEEK_LEAD_SECONDS = 5;
const RETRY_AFTER_MS = 2500;
const MAX_RETRY_AFTER_MS = 20000;
const ATTEMPTS_BEFORE_MUTING = 2;
const ADOPT_AFTER_STABLE_MS = 400;
const ADOPT_BUFFERING_AFTER_STABLE_MS = 1000;
const GIVE_UP_WAITING_FOR_USER_MS = 8000;
const HANDSHAKE_INTERVAL_MS = 250;
const DRIFT_CHECK_INTERVAL_MS = 1000;

export interface YouTubeSync {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  source: string;
  mutedToAutoplay: boolean;
  onIframeLoad: () => void;
}

export function useYouTubeSync(
  item: VideoItem,
  onPlayback: (itemId: string, playing: boolean, position: number) => void,
  onPlayNext: (itemId: string, afterVideoId: string) => void,
): YouTubeSync {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const itemRef = useRef(item);
  const onPlaybackRef = useRef(onPlayback);
  const onPlayNextRef = useRef(onPlayNext);
  const evaluateRef = useRef<() => void>(() => undefined);
  const [playerLoaded, setPlayerLoaded] = useState(false);
  const [mutedToAutoplay, setMutedToAutoplay] = useState(false);
  const [source] = useState(() => {
    const params = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', origin: window.location.origin });
    const startSeconds = Math.floor(videoPositionNow(item));
    if (startSeconds > 0) params.set('start', String(startSeconds));
    return `${YOUTUBE_ORIGIN}/embed/${item.videoId}?${params.toString()}`;
  });

  useEffect(() => {
    itemRef.current = item;
    onPlaybackRef.current = onPlayback;
    onPlayNextRef.current = onPlayNext;
    evaluateRef.current();
  }, [item, onPlayback, onPlayNext]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !playerLoaded) return;

    const player = { ready: false, state: -1, time: 0, timeAt: 0, duration: 0, muted: false, started: false };
    const sync = { appliedPlayback: '', commandAt: 0, attempts: 0, lead: 0, inSync: false, timeTrusted: false, awaitingUser: false };
    const candidate = { state: -1, since: 0 };
    let awaitingUserSince = 0;
    let disposed = false;
    let mutedByUs = false;
    let unmuteTried = false;
    let loadedVideoId = itemRef.current.videoId;
    let advancedFrom = '';

    const post = (message: Record<string, unknown>): void => {
      iframe.contentWindow?.postMessage(JSON.stringify(message), YOUTUBE_ORIGIN);
    };
    const command = (func: string, ...args: unknown[]): void => {
      post({ event: 'command', func, args });
    };

    const apply = (correcting: boolean): void => {
      const shared = itemRef.current;
      const now = performance.now();
      const expected = videoPositionNow(shared);
      const localPlaying = player.state === PLAYER_PLAYING || player.state === PLAYER_BUFFERING;
      const localTime = player.time + (player.state === PLAYER_PLAYING ? (now - player.timeAt) / 1000 : 0);
      if (shared.playing) {
        if (Math.abs(localTime - expected) > SYNC_TOLERANCE_SECONDS) {
          if (correcting && localPlaying) sync.lead = Math.min(MAX_SEEK_LEAD_SECONDS, Math.max(0, sync.lead + expected - localTime));
          command('seekTo', expected + sync.lead, true);
        }
        if (!localPlaying) {
          const autoplayNeedsMute = sync.attempts >= ATTEMPTS_BEFORE_MUTING || navigator.userActivation?.hasBeenActive === false;
          if (autoplayNeedsMute && !player.muted) {
            mutedByUs = true;
            setMutedToAutoplay(true);
            command('mute');
          }
          command('playVideo');
        }
      } else {
        if (localPlaying) command('pauseVideo');
        if (player.started && Math.abs(player.time - shared.position) > SYNC_TOLERANCE_SECONDS) command('seekTo', shared.position, true);
      }
      sync.commandAt = now;
      sync.attempts += 1;
    };

    const evaluate = (timeJumped = false): void => {
      if (!player.ready || disposed) return;
      const shared = itemRef.current;
      const now = performance.now();
      const playback = `${shared.playRev}:${shared.playEditorId}`;
      if (shared.videoId !== loadedVideoId) {
        loadedVideoId = shared.videoId;
        Object.assign(player, { state: -1, time: 0, timeAt: now, duration: 0, started: false });
        Object.assign(sync, { appliedPlayback: playback, inSync: false, awaitingUser: false, attempts: 1, commandAt: now });
        command(shared.playing ? 'loadVideoById' : 'cueVideoById', shared.videoId, videoPositionNow(shared));
        return;
      }
      if (player.state === PLAYER_ENDED && shared.playing && shared.queue.length > 0 && advancedFrom !== shared.videoId) {
        advancedFrom = shared.videoId;
        onPlayNextRef.current(shared.id, shared.videoId);
        return;
      }
      if (playback !== sync.appliedPlayback) {
        sync.appliedPlayback = playback;
        sync.inSync = false;
        sync.awaitingUser = false;
        sync.attempts = 0;
        apply(false);
        return;
      }

      const expected = videoPositionNow(shared);
      const localPlaying = player.state === PLAYER_PLAYING || player.state === PLAYER_BUFFERING;
      const localTime = player.time + (player.state === PLAYER_PLAYING ? (now - player.timeAt) / 1000 : 0);
      const finished = player.state === PLAYER_ENDED || (player.duration > 0 && expected >= player.duration - SYNC_TOLERANCE_SECONDS);
      const matches = shared.playing
        ? finished || (localPlaying && Math.abs(localTime - expected) <= SYNC_TOLERANCE_SECONDS)
        : !localPlaying && (!player.started || finished || Math.abs(player.time - shared.position) <= SYNC_TOLERANCE_SECONDS);
      if (matches) {
        candidate.state = -1;
        sync.inSync = true;
        sync.timeTrusted = shared.playing || player.started;
        sync.awaitingUser = false;
        sync.attempts = 0;
        return;
      }

      const userIsAtPlayer = document.activeElement === iframe && document.visibilityState === 'visible';
      if (sync.inSync && userIsAtPlayer && (timeJumped || shared.playing !== localPlaying)) {
        sync.awaitingUser = true;
        awaitingUserSince = now;
      }
      sync.inSync = false;
      if (sync.awaitingUser && userIsAtPlayer && now - awaitingUserSince < GIVE_UP_WAITING_FOR_USER_MS) {
        const stableFor = player.state === PLAYER_BUFFERING ? ADOPT_BUFFERING_AFTER_STABLE_MS : ADOPT_AFTER_STABLE_MS;
        if (player.state !== candidate.state) {
          candidate.state = player.state;
          candidate.since = now;
          setTimeout(evaluate, stableFor);
        }
        const settled = player.state === PLAYER_PLAYING || player.state === PLAYER_PAUSED || player.state === PLAYER_BUFFERING;
        if (!settled || now - candidate.since < stableFor) return;
        sync.awaitingUser = false;
        sync.commandAt = now;
        const playing = localPlaying;
        const position = sync.timeTrusted ? localTime : shared.position;
        itemRef.current = { ...shared, playing, position, positionAt: now, playRev: shared.playRev + 1 };
        sync.appliedPlayback = `${shared.playRev + 1}:${shared.playEditorId}`;
        onPlaybackRef.current(shared.id, playing, position);
        return;
      }
      sync.awaitingUser = false;
      candidate.state = -1;
      if (shared.playing && player.state === PLAYER_BUFFERING && now - sync.commandAt < MAX_RETRY_AFTER_MS) return;
      if (now - sync.commandAt >= Math.min(MAX_RETRY_AFTER_MS, RETRY_AFTER_MS * 2 ** Math.max(0, sync.attempts - 1))) apply(true);
    };
    evaluateRef.current = evaluate;

    const handleMessage = (event: MessageEvent): void => {
      if (event.source !== iframe.contentWindow || event.origin !== YOUTUBE_ORIGIN || typeof event.data !== 'string') return;
      let message: unknown;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (typeof message !== 'object' || message === null) return;
      const { info } = message as { info?: unknown };
      let timeJumped = false;
      player.ready = true;
      if (typeof info === 'object' && info !== null) {
        const { playerState, currentTime, duration, muted } = info as Record<string, unknown>;
        const now = performance.now();
        const predictedTime = player.time + (player.state === PLAYER_PLAYING ? (now - player.timeAt) / 1000 : 0);
        if (typeof playerState === 'number') {
          player.state = playerState;
          if (playerState >= PLAYER_ENDED && playerState <= PLAYER_BUFFERING) player.started = true;
        }
        if (typeof currentTime === 'number') {
          timeJumped = player.started && Math.abs(currentTime - predictedTime) > JUMP_SECONDS;
          player.time = currentTime;
          player.timeAt = now;
        }
        if (typeof duration === 'number') player.duration = duration;
        if (typeof muted === 'boolean') {
          player.muted = muted;
          if (!muted) setMutedToAutoplay(false);
        }
      }
      evaluate(timeJumped);
    };

    window.addEventListener('message', handleMessage);
    const handshakeTimer = setInterval(() => {
      if (!player.ready) post({ event: 'listening', id: itemRef.current.id, channel: 'widget' });
    }, HANDSHAKE_INTERVAL_MS);
    const driftTimer = setInterval(evaluate, DRIFT_CHECK_INTERVAL_MS);
    const stopListeningForGesture = onUserGesture(() => {
      if (!mutedByUs || unmuteTried) return;
      unmuteTried = true;
      command('unMute');
    });

    return () => {
      disposed = true;
      evaluateRef.current = () => undefined;
      window.removeEventListener('message', handleMessage);
      clearInterval(handshakeTimer);
      clearInterval(driftTimer);
      stopListeningForGesture();
    };
  }, [playerLoaded]);

  return {
    iframeRef,
    source,
    mutedToAutoplay,
    onIframeLoad: () => {
      setPlayerLoaded(true);
    },
  };
}

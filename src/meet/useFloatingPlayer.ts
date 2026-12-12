import { useCallback, useEffect, useRef, useState } from 'react';
import type { FloatingCall, FloatingSession, VideoSession } from '../floating/types';

interface DocumentPip {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
}

const WINDOW_SIZE = { width: 400, height: 320 };
const PIP_ACTION = 'enterpictureinpicture' as MediaSessionAction;

const loadPlayer = (): Promise<typeof import('../floating/player')> => import('../floating/player');

function documentPip(): DocumentPip | null {
  return (window as Window & { documentPictureInPicture?: DocumentPip }).documentPictureInPicture ?? null;
}

function videoPip(): boolean {
  if (!('captureStream' in HTMLCanvasElement.prototype)) return false;
  const standard = document.pictureInPictureEnabled && 'requestPictureInPicture' in HTMLVideoElement.prototype;
  return standard || 'webkitSetPresentationMode' in HTMLVideoElement.prototype;
}

function carriesAudioOnThisDevice(): boolean {
  return 'webkitSetPresentationMode' in HTMLVideoElement.prototype && navigator.maxTouchPoints > 1;
}

export interface FloatingPlayer {
  supported: boolean;
  floating: boolean;
  carriesAudio: boolean;
  toggle: () => void;
  warm: () => (() => void) | undefined;
}

export function useFloatingPlayer(call: FloatingCall | null, capturing: boolean, onFailed: () => void): FloatingPlayer {
  const [floating, setFloating] = useState(false);
  const [carriesAudio, setCarriesAudio] = useState(false);
  const [supported] = useState(() => documentPip() !== null || videoPip());
  const sessionRef = useRef<FloatingSession | null>(null);
  const preparedRef = useRef<VideoSession | null>(null);
  const openingRef = useRef<object | null>(null);
  const callRef = useRef(call);
  const failedRef = useRef(onFailed);
  const joined = call !== null;

  useEffect(() => {
    callRef.current = call;
    failedRef.current = onFailed;
  });

  useEffect(() => {
    if (!call) return;
    sessionRef.current?.update(call);
    preparedRef.current?.update(call);
  }, [call]);

  const stop = useCallback((): void => {
    const session = sessionRef.current;
    sessionRef.current = null;
    openingRef.current = null;
    session?.close();
    setFloating(false);
    setCarriesAudio(false);
  }, []);

  const enterVideo = useCallback(
    (session: VideoSession, manual: boolean): void => {
      sessionRef.current = session;
      setFloating(true);
      setCarriesAudio(session.audio);
      session.enter().catch(() => {
        if (sessionRef.current !== session) return;
        stop();
        if (manual) failedRef.current();
      });
    },
    [stop],
  );

  const open = useCallback(
    (pending: Promise<Window> | null, manual: boolean): void => {
      const token = {};
      openingRef.current = token;
      void Promise.all([pending, loadPlayer()]).then(
        ([win, player]) => {
          const current = callRef.current;
          const late = !manual && document.visibilityState === 'visible';
          if (openingRef.current !== token || !current || sessionRef.current || late) {
            if (openingRef.current === token) openingRef.current = null;
            win?.close();
            return;
          }
          openingRef.current = null;
          if (win) {
            sessionRef.current = player.openWindow(win, current, stop);
            setFloating(true);
          } else {
            enterVideo(player.prepareVideo(current, { carryAudio: carriesAudioOnThisDevice(), onClosed: stop }), manual);
          }
        },
        () => {
          if (openingRef.current !== token) return;
          openingRef.current = null;
          if (manual) failedRef.current();
        },
      );
    },
    [enterVideo, stop],
  );

  const toggle = useCallback((): void => {
    if (sessionRef.current || openingRef.current) {
      stop();
      return;
    }
    const pip = documentPip();
    if (pip) {
      open(pip.requestWindow(WINDOW_SIZE), true);
      return;
    }
    const prepared = preparedRef.current;
    preparedRef.current = null;
    if (prepared) enterVideo(prepared, true);
    else open(null, true);
  }, [enterVideo, open, stop]);

  const warm = useCallback((): (() => void) | undefined => {
    if (!supported || documentPip() || sessionRef.current) return undefined;
    let cancelled = false;
    void loadPlayer().then((player) => {
      const current = callRef.current;
      if (cancelled || !current || sessionRef.current || preparedRef.current) return;
      preparedRef.current = player.prepareVideo(current, { carryAudio: carriesAudioOnThisDevice(), onClosed: stop });
    });
    return () => {
      cancelled = true;
      const prepared = preparedRef.current;
      preparedRef.current = null;
      prepared?.close();
    };
  }, [stop, supported]);

  useEffect(() => {
    if (!joined || !capturing || !('mediaSession' in navigator)) return;
    const media = navigator.mediaSession;
    const handler = (): void => {
      if (sessionRef.current || openingRef.current) return;
      open(documentPip()?.requestWindow(WINDOW_SIZE) ?? null, false);
    };
    try {
      media.setActionHandler(PIP_ACTION, handler);
    } catch {
      return;
    }
    return () => {
      try {
        media.setActionHandler(PIP_ACTION, null);
      } catch {
        return;
      }
    };
  }, [capturing, joined, open]);

  useEffect(() => {
    if (!floating) return;
    let away = document.visibilityState === 'hidden';
    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden') away = true;
      else if (away) stop();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [floating, stop]);

  const [wasJoined, setWasJoined] = useState(joined);
  if (wasJoined !== joined) {
    setWasJoined(joined);
    if (!joined) {
      setFloating(false);
      setCarriesAudio(false);
    }
  }

  useEffect(() => {
    if (joined) return;
    const session = sessionRef.current;
    sessionRef.current = null;
    openingRef.current = null;
    session?.close();
  }, [joined]);

  useEffect(() => stop, [stop]);

  return { supported, floating, carriesAudio, toggle, warm };
}

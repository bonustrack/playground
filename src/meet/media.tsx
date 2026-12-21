import { translate } from '../language';
import { memo, useCallback, useEffect, useRef, useState } from 'react';

const SPEAKING_LEVEL = 0.018;
const SPEAKING_HOLD_MS = 650;
const LEVEL_EVERY_MS = 120;

export interface StreamVideoProps {
  stream: MediaStream;
  mirrored?: boolean;
  fit?: 'cover' | 'contain';
  label: string;
}

export const StreamVideo = memo(function StreamVideo({ stream, mirrored = false, fit = 'cover', label }: StreamVideoProps): React.ReactElement {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [showing, setShowing] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setShowing(false);
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  return (
    <video
      ref={videoRef}
      aria-label={label}
      muted
      autoPlay
      playsInline
      onLoadedData={() => {
        setShowing(true);
      }}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: fit,
        transform: mirrored ? 'scaleX(-1)' : undefined,
        opacity: showing ? 1 : 0,
        transition: 'opacity 160ms ease',
      }}
    />
  );
});

function RemoteAudioTrack({ stream, muted, onBlocked }: { stream: MediaStream; muted: boolean; onBlocked: () => void }): React.ReactElement {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.srcObject = stream;
    void audio.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'NotAllowedError') onBlocked();
    });
    return () => {
      audio.srcObject = null;
    };
  }, [onBlocked, stream]);
  return <audio ref={audioRef} autoPlay muted={muted} data-remote-audio />;
}

export interface RemoteAudioProps {
  streams: { id: string; stream: MediaStream }[];
  muted?: boolean;
  onBlockedChange: (blocked: boolean) => void;
}

export const RemoteAudio = memo(function RemoteAudio({ streams, muted = false, onBlockedChange }: RemoteAudioProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const blockedRef = useRef(onBlockedChange);

  useEffect(() => {
    blockedRef.current = onBlockedChange;
  }, [onBlockedChange]);

  const handleBlocked = useCallback((): void => {
    blockedRef.current(true);
  }, []);

  useEffect(() => {
    const unlock = (): void => {
      const players = [...(containerRef.current?.querySelectorAll('audio') ?? [])];
      void Promise.all(players.map((player) => player.play())).then(
        () => {
          blockedRef.current(false);
        },
        () => undefined,
      );
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, []);

  return (
    <div ref={containerRef} hidden>
      {streams.map(({ id, stream }) => (
        <RemoteAudioTrack key={id} stream={stream} muted={muted} onBlocked={handleBlocked} />
      ))}
    </div>
  );
});

let sharedContext: AudioContext | null = null;

function levelContext(): AudioContext | null {
  if (sharedContext) return sharedContext;
  const Context = window.AudioContext as typeof AudioContext | undefined;
  if (!Context) return null;
  sharedContext = new Context();
  const resume = (): void => {
    void sharedContext?.resume().catch(() => undefined);
  };
  window.addEventListener('pointerdown', resume, true);
  window.addEventListener('keydown', resume, true);
  return sharedContext;
}

export interface SpeakingState {
  speaking: ReadonlySet<string>;
  lastSpeaker: string | null;
}

export function useSpeaking(sources: { id: string; stream: MediaStream | null; micOn: boolean }[], ignoreId: string): SpeakingState {
  const [state, setState] = useState<SpeakingState>(() => ({ speaking: new Set(), lastSpeaker: null }));
  const key = sources.map((source) => `${source.id}:${source.stream?.id ?? ''}:${source.micOn ? 1 : 0}`).join('|');
  const sourcesRef = useRef(sources);

  useEffect(() => {
    sourcesRef.current = sources;
  });

  useEffect(() => {
    const context = levelContext();
    if (!context) return;
    const meters: { id: string; analyser: AnalyserNode; node: MediaStreamAudioSourceNode; heardAt: number }[] = [];
    for (const source of sourcesRef.current) {
      const tracks = source.stream?.getAudioTracks().filter((track) => track.readyState === 'live') ?? [];
      if (!source.micOn || !source.stream || tracks.length === 0) continue;
      try {
        const node = context.createMediaStreamSource(new MediaStream(tracks));
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        node.connect(analyser);
        meters.push({ id: source.id, analyser, node, heardAt: 0 });
      } catch {
        continue;
      }
    }
    if (meters.length === 0) return;
    const samples = new Float32Array(512);
    let last = '';
    const timer = window.setInterval(() => {
      const now = performance.now();
      const talking: string[] = [];
      for (const meter of meters) {
        meter.analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        if (Math.sqrt(sum / samples.length) > SPEAKING_LEVEL) meter.heardAt = now;
        if (now - meter.heardAt < SPEAKING_HOLD_MS) talking.push(meter.id);
      }
      const next = talking.join('|');
      if (next !== last) {
        const started = talking.filter((id) => id !== ignoreId && !last.split('|').includes(id));
        last = next;
        setState((current) => ({ speaking: new Set(talking), lastSpeaker: started.at(-1) ?? current.lastSpeaker }));
      }
    }, LEVEL_EVERY_MS);
    return () => {
      window.clearInterval(timer);
      for (const meter of meters) meter.node.disconnect();
    };
  }, [ignoreId, key]);

  return state;
}

export function useVisibleViewport(): { top: number; height: number } | null {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = (): void => {
      const keyboardOpen = viewport.scale === 1 && window.innerHeight - viewport.height > 80;
      setBox((previous) => {
        if (!keyboardOpen) return null;
        if (previous?.top === viewport.offsetTop && previous.height === viewport.height) return previous;
        return { top: viewport.offsetTop, height: viewport.height };
      });
    };
    update();
    window.addEventListener('resize', update);
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  return box;
}

export function useAudioLevel(stream: MediaStream | null, active: boolean, steps: readonly number[]): number {
  const [level, setLevel] = useState(0);
  const track = active ? (stream?.getAudioTracks().find((candidate) => candidate.readyState === 'live') ?? null) : null;
  useEffect(() => {
    const context = levelContext();
    if (!track || !context) return;
    const node = context.createMediaStreamSource(new MediaStream([track]));
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    node.connect(analyser);
    const samples = new Float32Array(512);
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      const value = Math.min(1, Math.sqrt(sum / samples.length) * 8);
      setLevel(steps.filter((step) => value > step).length);
    }, 90);
    return () => {
      window.clearInterval(timer);
      node.disconnect();
      setLevel(0);
    };
  }, [steps, track]);
  return track ? level : 0;
}

export interface DeviceChoice {
  id: string;
  label: string;
}

export function useMediaDevices(stream: MediaStream | null): { microphones: DeviceChoice[]; cameras: DeviceChoice[]; ready: boolean } {
  const [devices, setDevices] = useState<{ microphones: DeviceChoice[]; cameras: DeviceChoice[]; ready: boolean }>({ microphones: [], cameras: [], ready: false });
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media || typeof media.enumerateDevices !== 'function') return;
    let cancelled = false;
    const list = (): void => {
      void media.enumerateDevices().then((all) => {
        if (cancelled) return;
        const pick = (kind: MediaDeviceKind, fallback: string): DeviceChoice[] =>
          all
            .filter((device) => device.kind === kind && device.deviceId)
            .map((device, index) => ({ id: device.deviceId, label: device.label || `${fallback} ${index + 1}` }));
        setDevices({ microphones: pick('audioinput', translate('Microphone')), cameras: pick('videoinput', translate('Camera')), ready: true });
      });
    };
    list();
    media.addEventListener('devicechange', list);
    return () => {
      cancelled = true;
      media.removeEventListener('devicechange', list);
    };
  }, [stream]);
  return devices;
}

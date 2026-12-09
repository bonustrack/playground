import { useEffect, useMemo, useRef, useState } from 'react';
import type { Pipeline } from './pipeline';
import { hasEffects, type EffectSettings } from './settings';

export function useCameraEffects(stream: MediaStream | null, settings: EffectSettings, onUnavailable: () => void): MediaStream | null {
  const videoTrack = stream?.getVideoTracks().find((track) => track.readyState === 'live') ?? null;
  const wanted = hasEffects(settings) && videoTrack !== null;
  const [ready, setReady] = useState<{ source: MediaStreamTrack; stream: MediaStream } | null>(null);
  const pipelineRef = useRef<Pipeline | null>(null);
  const settingsRef = useRef(settings);
  const unavailableRef = useRef(onUnavailable);

  useEffect(() => {
    unavailableRef.current = onUnavailable;
  }, [onUnavailable]);

  useEffect(() => {
    settingsRef.current = settings;
    pipelineRef.current?.update(settings);
  }, [settings]);

  useEffect(() => {
    if (!wanted || !videoTrack || !stream) return;
    let cancelled = false;
    let pipeline: Pipeline | null = null;
    const fail = (): void => {
      if (!cancelled) unavailableRef.current();
    };
    void import('./pipeline')
      .then(({ createPipeline }) => {
        if (cancelled) return;
        pipeline = createPipeline(videoTrack, settingsRef.current, {
          onReady: (track) => {
            if (!cancelled) setReady({ source: videoTrack, stream: new MediaStream([track, ...stream.getAudioTracks()]) });
          },
          onError: fail,
        });
        pipelineRef.current = pipeline;
      })
      .catch(fail);
    return () => {
      cancelled = true;
      pipeline?.stop();
      pipelineRef.current = null;
    };
  }, [stream, videoTrack, wanted]);

  const audioOnly = useMemo(() => (stream ? new MediaStream(stream.getAudioTracks()) : null), [stream]);
  if (!wanted) return stream;
  const live = ready?.source === videoTrack && ready.stream.getVideoTracks().every((track) => track.readyState === 'live');
  return live && ready ? ready.stream : audioOnly;
}

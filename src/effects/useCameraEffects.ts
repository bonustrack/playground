import { useEffect, useMemo, useRef, useState } from 'react';
import type { Pipeline } from './pipeline';
import { hasEffects, type EffectSettings } from './settings';
import { EFFECTS_TASK, setFailedEffects, setPendingEffects, shownCamera } from './status';
import { loadChunk, warmChunks } from '../loading/chunks';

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
    const chosen = settingsRef.current;
    setPendingEffects(chosen.background === 'none' ? chosen.filters : [chosen.background, ...chosen.filters]);
    let cancelled = false;
    let pipeline: Pipeline | null = null;
    const fail = (): void => {
      if (!cancelled) unavailableRef.current();
    };
    warmChunks(EFFECTS_TASK, ['effects/vision'], true).catch(() => undefined);
    void loadChunk(EFFECTS_TASK, ['effects/pipeline'], () => import('./pipeline'))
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
      setPendingEffects([]);
      setFailedEffects([]);
    };
  }, [stream, videoTrack, wanted]);

  const audioOnly = useMemo(() => (stream ? new MediaStream(stream.getAudioTracks()) : null), [stream]);
  const live = wanted && ready?.source === videoTrack && ready.stream.getVideoTracks().every((track) => track.readyState === 'live');
  const shown = !wanted ? stream : live && ready ? ready.stream : settings.background === 'none' ? stream : audioOnly;
  const on = videoTrack?.enabled === true;

  useEffect(() => {
    shownCamera.set({ stream: shown, on });
  }, [shown, on]);

  useEffect(
    () => () => {
      shownCamera.set({ stream: null, on: false });
    },
    [],
  );

  return shown;
}

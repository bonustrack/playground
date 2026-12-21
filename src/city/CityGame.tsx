import { translate, useLanguage } from '../language';
import { memo, useEffect, useRef, useState } from 'react';
import type { FaceInput } from '../race/faces';
import { POINTER_CAN_HOVER } from '../ui';
import type { Engine } from './core/engine';
import { createSettingsStore } from './core/settings';
import { useStore } from './core/store';
import { createSession, type Person, type Session } from './match/session';
import type { CityPacket } from './packets';
import type { CityUi as CityUiView } from './ui/CityUi';
import { LoadingView } from './ui/Loading';
import { Lobby, LobbySkeleton } from './ui/Lobby';
import { HudTheme } from './ui/styles';

export type CityPerson = Person;

export interface CityGameProps {
  roomId: string;
  me: CityPerson;
  faces: Record<string, FaceInput>;
  subscribe: (listener: (packet: CityPacket) => void) => () => void;
  onSend: (packet: CityPacket) => void;
  onLeave: () => void;
}

const COMPACT = !POINTER_CAN_HOVER;
const IN_MATCH = new Set(['locked', 'loading', 'warmup', 'countdown', 'buy', 'live', 'objective', 'roundEnd', 'nextRound', 'ended', 'vote']);

function Match({
  session,
  faces,
  readFaces,
  settings,
  onLeave,
}: {
  session: Session;
  faces: Record<string, FaceInput>;
  readFaces: () => Record<string, FaceInput>;
  settings: ReturnType<typeof createSettingsStore>;
  onLeave: () => void;
}): React.ReactElement {
  useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [CityUi, setCityUi] = useState<typeof CityUiView | null>(null);
  const [progress, setProgress] = useState({ fraction: 0.1, label: translate('Loading the match') });
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const phase = useStore(session.store, (state) => state.phase);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let alive = true;
    let started: Engine | null = null;
    void Promise.all([import('./core/engine'), import('./ui/CityUi')])
      .then(([{ startEngine }, ui]) => {
        if (!alive) return;
        setCityUi(() => ui.CityUi);
        started = startEngine({
          session,
          canvas,
          compact: COMPACT,
          faces: readFaces,
          settings,
          onProgress: (fraction, label) => {
            if (alive) setProgress({ fraction, label });
          },
        });
        if (!started) {
          setFailed(true);
          return;
        }
        setEngine(started);
        started.ready.then(
          () => {
            if (alive) session.reportLoaded();
          },
          () => {
            if (!alive) return;
            started?.dispose();
            started = null;
            setEngine(null);
            setFailed(true);
          },
        );
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
      started?.dispose();
    };
  }, [session, readFaces, settings, attempt]);

  const failure = failed
    ? {
        onRetry: () => {
          setFailed(false);
          setEngine(null);
          setProgress({ fraction: 0.1, label: translate('Loading the match') });
          setAttempt((value) => value + 1);
        },
        onLeave: () => {
          session.backToLobby();
        },
      }
    : null;

  const playing = engine !== null && CityUi !== null && (phase === 'countdown' || phase === 'live' || phase === 'ended');
  return (
    <>
      <canvas
        ref={canvasRef}
        aria-label="Saltworks"
        onClick={() => {
          engine?.input.lock();
        }}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: 'crosshair', visibility: playing ? 'visible' : 'hidden' }}
      />
      {playing && engine && CityUi ? <CityUi session={session} engine={engine} settings={settings} faces={faces} compact={COMPACT} onLeave={onLeave} /> : null}
      {playing ? null : <LoadingView progress={progress.fraction} label={phase === 'loading' && progress.fraction >= 1 ? translate('Waiting for the other players') : progress.label} compact={COMPACT} failure={failure} />}
    </>
  );
}

function CityGame({ roomId, me, faces, subscribe, onSend, onLeave }: CityGameProps): React.ReactElement {
  const meRef = useRef(me);
  const facesRef = useRef(faces);
  const sendRef = useRef(onSend);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [settings] = useState(createSettingsStore);
  const [readFaces] = useState(() => () => facesRef.current);

  useEffect(() => {
    meRef.current = me;
    facesRef.current = faces;
    sendRef.current = onSend;
  }, [faces, me, onSend]);

  useEffect(() => {
    const created = createSession({
      compact: COMPACT,
      me: () => meRef.current,
      send: (packet) => {
        sendRef.current(packet);
      },
      subscribe,
    });
    setSession(created);
    return () => {
      created.dispose();
      setSession(null);
    };
  }, [roomId, subscribe]);

  return (
    <div
      ref={setRoot}
      role="application"
      aria-label="Sunset City"
      data-city-player={me.id}
      style={{ position: 'fixed', inset: 0, zIndex: 27, userSelect: 'none', touchAction: 'none', overflow: 'hidden', backgroundColor: '#000000' }}
    >
      <HudTheme>{session && root ? <Screens session={session} root={root} faces={faces} readFaces={readFaces} settings={settings} onLeave={onLeave} /> : null}</HudTheme>
    </div>
  );
}

function Screens({
  session,
  root,
  faces,
  readFaces,
  settings,
  onLeave,
}: {
  session: Session;
  root: HTMLElement;
  faces: Record<string, FaceInput>;
  readFaces: () => Record<string, FaceInput>;
  settings: ReturnType<typeof createSettingsStore>;
  onLeave: () => void;
}): React.ReactElement {
  const discovering = useStore(session.store, (state) => state.discovering);
  const phase = useStore(session.store, (state) => state.phase);
  const match = useStore(session.store, (state) => state.config?.match ?? '');
  if (discovering) return <LobbySkeleton root={root} />;
  if (IN_MATCH.has(phase) && match) return <Match key={match} session={session} faces={faces} readFaces={readFaces} settings={settings} onLeave={onLeave} />;
  return <Lobby session={session} faces={faces} root={root} compact={COMPACT} onLeave={onLeave} />;
}

export default memo(CityGame);

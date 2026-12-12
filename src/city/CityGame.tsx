import { memo, useEffect, useRef, useState } from 'react';
import type { FaceInput } from '../race/faces';
import { POINTER_CAN_HOVER } from '../ui';
import { startEngine, type Engine, type LoadingState } from './core/engine';
import { useStore, type Store } from './core/store';
import type { CityPerson } from './core/types';
import type { CityPacket } from './packets';
import { CityUi } from './ui/CityUi';
import { HUD_FONT, HUD_HEAD, HudTheme } from './ui/styles';

export type { CityPerson } from './core/types';

export interface CityGameProps {
  roomId: string;
  me: CityPerson;
  faces: Record<string, FaceInput>;
  subscribe: (listener: (packet: CityPacket) => void) => () => void;
  onSend: (packet: CityPacket) => void;
  onLeave: () => void;
}

const COMPACT = !POINTER_CAN_HOVER;
const LOADING_ART = './city/loading.jpg';
const IDLE_LOADING: LoadingState = { progress: 0, label: 'Building the city' };
const IDLE_STORE: Store<LoadingState> = {
  get: () => IDLE_LOADING,
  set: () => undefined,
  patch: () => undefined,
  subscribe: () => () => undefined,
};

function LoadingView({ loading }: { loading: Store<LoadingState> | null }): React.ReactElement {
  const [artReady, setArtReady] = useState(false);
  const state = useStore(loading ?? IDLE_STORE);
  return (
    <div
      role="status"
      aria-label="Loading Sunset City"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        background: 'linear-gradient(180deg, #1b2438 0%, #3a2b3f 55%, #7a4a3a 100%)',
      }}
    >
      <img
        src={LOADING_ART}
        alt=""
        decoding="async"
        onLoad={() => {
          setArtReady(true);
        }}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          opacity: artReady ? 1 : 0,
          transform: artReady ? 'scale(1)' : 'scale(1.04)',
          transition: 'opacity 700ms ease-out, transform 6s ease-out',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(8, 10, 18, 0.15) 0%, rgba(8, 10, 18, 0.1) 45%, rgba(8, 10, 18, 0.78) 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: COMPACT ? 56 : 48,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          padding: '0 24px',
        }}
      >
        <span style={{ fontFamily: HUD_HEAD, fontSize: COMPACT ? 30 : 40, color: '#ffffff', letterSpacing: 0.3 }}>Sunset City</span>
        <span style={{ fontFamily: HUD_FONT, fontSize: 15, color: 'rgba(255, 255, 255, 0.82)', textAlign: 'center' }}>
          Cars, guns, cops and your friends, all in one city.
        </span>
        <div
          role="progressbar"
          aria-label={state.label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(state.progress * 100)}
          style={{
            marginTop: 8,
            width: 'min(320px, 70%)',
            height: 4,
            borderRadius: 2,
            backgroundColor: 'rgba(255, 255, 255, 0.24)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.round(state.progress * 100)}%`,
              height: '100%',
              borderRadius: 2,
              backgroundColor: '#ffffff',
              transition: 'width 400ms ease-out',
            }}
          />
        </div>
        <span style={{ fontFamily: HUD_FONT, fontSize: 13, color: 'rgba(255, 255, 255, 0.7)' }}>{state.label}</span>
      </div>
    </div>
  );
}

function CityGame({ roomId, me, faces, subscribe, onSend, onLeave }: CityGameProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const meRef = useRef(me);
  const facesRef = useRef(faces);
  const sendRef = useRef(onSend);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    meRef.current = me;
    facesRef.current = faces;
    sendRef.current = onSend;
  }, [faces, me, onSend]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return;
    const started = startEngine({
      roomId,
      canvas,
      root,
      compact: COMPACT,
      me: () => meRef.current,
      faces: () => facesRef.current,
      send: (packet) => {
        sendRef.current(packet);
      },
      subscribe,
    });
    if (!started) return;
    let alive = true;
    setEngine(started);
    void started.ready.then(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
      started.dispose();
      setEngine(null);
      setReady(false);
    };
  }, [roomId, subscribe]);

  return (
    <div
      ref={rootRef}
      role="application"
      aria-label="Sunset City"
      data-city-player={me.id}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 27,
        userSelect: 'none',
        touchAction: 'none',
        overflow: 'hidden',
        backgroundColor: '#000000',
      }}
    >
      <canvas
        ref={canvasRef}
        onClick={() => {
          engine?.ctx.input.lock();
        }}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
      />
      {ready && engine ? (
        <HudTheme>
          <CityUi ctx={engine.ctx} stores={engine.stores} compact={COMPACT} onLeave={onLeave} />
        </HudTheme>
      ) : null}
      {ready ? null : <LoadingView loading={engine?.loading ?? null} />}
    </div>
  );
}

export default memo(CityGame);

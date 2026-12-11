import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CourtScene, loadTextures, type CamMode, type View } from './scene';
import { previewOf, type Aim, type Kind, type SimEvent } from './physics';
import { TEAM_COLORS } from './parts';
import { counting, gap, jackRange, jackValid, teamOf, type Point } from './rules';
import { playBoard, playClack, playKnock, playLand, roll } from './sounds';
import type { Flow, Shot } from './state';
import { pace, type PetanqueTable } from './usePetanque';

const PULL_MIN = 14;

function viewOf(flow: Flow): View {
  const mene = flow.game.mene;
  const done = mene.phase === 'done' && !mene.jackOut ? counting(mene) : null;
  return {
    st: flow.st,
    n: mene.n,
    circle: mene.circle,
    jack: mene.jackOut ? null : mene.jack,
    balls: mene.balls,
    counting: done?.ids ?? [],
    team: done?.team ?? null,
  };
}

function soundOf(event: SimEvent, jack: boolean): void {
  const speed = event.s / 100;
  if (event.k === 'land') playLand(speed, jack);
  else if (event.k === 'hit') playClack(speed);
  else if (event.k === 'wood') playKnock(speed);
  else if (event.k === 'wall') playBoard(speed);
}

export interface AimInfo {
  dist: number;
  kind: Kind;
}

interface Props {
  t: PetanqueTable;
  kind: Kind;
  measure: boolean;
  canAim: boolean;
  onIdle: (idle: boolean) => void;
  onLoaded: () => void;
  onAim: (info: AimInfo | null) => void;
  onPlaceMiss: () => void;
}

interface Label {
  id: number;
  team: number;
  text: string;
  best: boolean;
}

export function CourtStage({ t, kind, measure, canAim, onIdle, onLoaded, onAim, onPlaceMiss }: Props): React.ReactElement {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const courtRef = useRef<CourtScene | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const labelRefs = useRef(new Map<number, HTMLDivElement>());
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [settled, setSettled] = useState(false);
  const hooksRef = useRef({ onIdle, onLoaded });
  const drag = useRef<{ id: number; x: number; y: number; aim: Aim | null; moved: number } | null>(null);

  useLayoutEffect(() => {
    hooksRef.current = { onIdle, onLoaded };
  });

  useEffect(() => {
    let live = true;
    let raf = 0;
    let court: CourtScene | null = null;
    const phone = window.matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
    loadTextures()
      .then((textures) => {
        const canvas = canvasRef.current;
        const host = hostRef.current;
        if (!live || !canvas || !host) return;
        court = new CourtScene(
          canvas,
          textures,
          {
            sound: soundOf,
            roll,
            idle: (idle) => {
              setSettled(idle);
              hooksRef.current.onIdle(idle);
            },
          },
          phone,
        );
        courtRef.current = court;
        if (import.meta.env.DEV) (window as unknown as { __petanqueCourt?: CourtScene }).__petanqueCourt = court;
        court.resize(host.clientWidth, host.clientHeight);
        let frames = 0;
        const loop = (): void => {
          raf = requestAnimationFrame(loop);
          if (document.hidden || !court) return;
          court.setPace(pace.factor);
          court.render();
          frames++;
          if (frames === 3) {
            setLoaded(true);
            hooksRef.current.onLoaded();
          }
        };
        loop();
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      roll(0);
      court?.dispose();
      courtRef.current = null;
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      courtRef.current?.resize(host.clientWidth, host.clientHeight);
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
    };
  }, []);

  const { flow, game, turn, myTurn, pending, remote } = t;
  useEffect(() => {
    if (loaded && flow) courtRef.current?.sync(viewOf(flow), flow.last);
  }, [flow, loaded]);

  useEffect(() => {
    if (!loaded) return;
    if (pending) courtRef.current?.offer(pending);
    if (remote) courtRef.current?.offer(remote);
  }, [loaded, pending, remote]);

  const mene = game?.mene ?? null;
  const placing = myTurn && turn?.act === 'place';
  const done = mene?.phase === 'done';
  const ended = flow?.ph === 'end';
  const mode: CamMode = ended || (done && mene?.jackOut === true) ? 'head' : measure || done ? 'measure' : placing ? 'place' : 'aim';
  const facingX = mene?.jack?.x ?? null;
  const facingY = mene?.jack?.y ?? null;
  useEffect(() => {
    courtRef.current?.setMode(mode, facingX === null || facingY === null ? null : { x: facingX, y: facingY });
  }, [facingX, facingY, loaded, mode]);

  const zoneOn = turn !== null && (turn.act === 'jack' || turn.act === 'place') && !done;
  const circle = mene?.circle ?? null;
  useEffect(() => {
    const court = courtRef.current;
    if (!court) return;
    if (zoneOn && circle) court.setZone(circle, jackRange(circle).far);
    else court.setZone(null, 0);
  }, [circle, loaded, zoneOn]);

  useEffect(() => {
    if (canAim) return;
    drag.current = null;
    courtRef.current?.setAim(null, false);
    onAim(null);
  }, [canAim, onAim]);

  useEffect(() => {
    if (!placing) courtRef.current?.setPlace(null, true);
  }, [placing]);

  const watched = t.watchedAim;
  useEffect(() => {
    const court = courtRef.current;
    if (!court || canAim || !mene) return;
    court.setAim(watched ? previewOf(watched, mene.circle) : null, watched?.kind === 'shoot');
  }, [canAim, loaded, mene, watched]);

  const baseYaw = useCallback((): number => {
    if (!mene) return 0;
    const c = mene.circle;
    const target = mene.jack ?? { x: c.x + c.dir * 8, y: c.y };
    return Math.atan2(target.y - c.y, target.x - c.x);
  }, [mene]);

  const aimFrom = (dx: number, dy: number, height: number): Aim | null => {
    if (Math.hypot(dx, dy) < PULL_MIN || dy < PULL_MIN * 0.5) return null;
    const throwKind: Kind = turn?.act === 'jack' ? 'jack' : kind;
    const yaw = baseYaw() + (dx / height) * 0.7;
    const dist = Math.max(0.8, Math.min(14, 0.8 + (dy / (0.58 * height)) * 13.2));
    return { kind: throwKind, yaw, dist };
  };

  const placePoint = (event: React.PointerEvent): { point: Point | null; valid: boolean } => {
    const court = courtRef.current;
    const host = hostRef.current;
    if (!court || !host || !mene) return { point: null, valid: false };
    const point = court.groundAt(event.clientX, event.clientY, host.getBoundingClientRect());
    return { point, valid: point !== null && jackValid(point, mene.circle) };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!canAim || !loaded) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, aim: null, moved: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (placing) {
      const { point, valid } = placePoint(event);
      courtRef.current?.setPlace(point, valid);
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const court = courtRef.current;
    if (!court || !canAim || !mene) return;
    if (placing) {
      const { point, valid } = placePoint(event);
      court.setPlace(point, valid);
      if (drag.current?.id === event.pointerId) drag.current.moved = Math.max(drag.current.moved, Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y));
      return;
    }
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const height = hostRef.current?.clientHeight ?? 600;
    const aim = aimFrom(event.clientX - current.x, event.clientY - current.y, height);
    current.aim = aim;
    if (!aim) {
      court.setAim(null, false);
      onAim(null);
      return;
    }
    court.setAim(previewOf(aim, mene.circle), aim.kind === 'shoot');
    onAim({ dist: aim.dist, kind: aim.kind });
    t.shareAim(aim);
  };

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>, cancel: boolean): void => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    const court = courtRef.current;
    if (placing) {
      if (cancel || !court) return;
      const { point, valid } = placePoint(event);
      if (point && valid) {
        court.setPlace(null, true);
        t.place({ x: Math.round(point.x * 1000) / 1000, y: Math.round(point.y * 1000) / 1000 });
      } else {
        court.setPlace(point, false);
        onPlaceMiss();
      }
      return;
    }
    court?.setAim(null, false);
    onAim(null);
    t.shareAim(null);
    if (cancel || !current.aim) return;
    const shot: Shot | null = t.shoot(current.aim);
    if (shot) court?.offer(shot);
  };

  const keyAim = useRef<Aim | null>(null);
  const keyState = useRef({ canAim, placing, kind, act: turn?.act ?? null });
  useLayoutEffect(() => {
    keyState.current = { canAim, placing, kind, act: turn?.act ?? null };
  });
  useEffect(() => {
    if (!canAim) keyAim.current = null;
  }, [canAim]);

  useEffect(() => {
    const keys = (event: KeyboardEvent): void => {
      const court = courtRef.current;
      if (event.key === 'Escape' && (drag.current || keyAim.current)) {
        drag.current = null;
        keyAim.current = null;
        court?.setAim(null, false);
        onAim(null);
        t.shareAim(null);
        return;
      }
      const current = keyState.current;
      if (!court || !mene || !current.canAim || current.placing || drag.current) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable=true]')) return;
      const step = event.shiftKey ? 5 : 1;
      const throwKind: Kind = current.act === 'jack' ? 'jack' : current.kind;
      const c = mene.circle;
      const target = mene.jack ?? { x: c.x + c.dir * 8, y: c.y };
      const base = keyAim.current ?? { kind: throwKind, yaw: baseYaw(), dist: Math.hypot(target.x - c.x, target.y - c.y) };
      let next: Aim | null = null;
      if (event.key === 'ArrowLeft') next = { ...base, yaw: base.yaw + 0.003 * step };
      else if (event.key === 'ArrowRight') next = { ...base, yaw: base.yaw - 0.003 * step };
      else if (event.key === 'ArrowUp') next = { ...base, dist: Math.min(14, base.dist + 0.04 * step) };
      else if (event.key === 'ArrowDown') next = { ...base, dist: Math.max(0.8, base.dist - 0.04 * step) };
      else if ((event.key === 'Enter' || event.key === ' ') && keyAim.current) {
        event.preventDefault();
        const aim = { ...keyAim.current, kind: throwKind };
        keyAim.current = null;
        court.setAim(null, false);
        onAim(null);
        t.shareAim(null);
        const shot = t.shoot(aim);
        if (shot) court.offer(shot);
        return;
      }
      if (!next) return;
      event.preventDefault();
      next = { ...next, kind: throwKind };
      keyAim.current = next;
      court.setAim(previewOf(next, c), next.kind === 'shoot');
      onAim({ dist: next.dist, kind: next.kind });
      t.shareAim(next);
    };
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('keydown', keys);
    };
  }, [baseYaw, mene, onAim, t]);

  useEffect(() => {
    const aim = keyAim.current;
    const court = courtRef.current;
    if (!aim || !court || !mene || !canAim) return;
    const next = { ...aim, kind: turn?.act === 'jack' ? 'jack' : kind } satisfies Aim;
    keyAim.current = next;
    court.setAim(previewOf(next, mene.circle), next.kind === 'shoot');
    onAim({ dist: next.dist, kind: next.kind });
  }, [canAim, kind, mene, onAim, turn?.act]);

  const showLabels = (measure || (done && settled)) && !ended && loaded && mene !== null && mene.jack !== null && !mene.jackOut;
  const labels = useMemo((): Label[] => {
    if (!showLabels || !mene?.jack) return [];
    const jack = mene.jack;
    const ranked = mene.balls.map((ball) => ({ ball, d: gap(ball, jack) })).sort((a, b) => a.d - b.d);
    const bestOf = [0, 1].map((team) => ranked.find((item) => teamOf(item.ball.seat) === team)?.ball.id ?? -1);
    return ranked
      .filter((item) => item.d < 3)
      .map((item) => ({
        id: item.ball.id,
        team: teamOf(item.ball.seat),
        text: item.d < 0.001 ? 'touching' : item.d < 0.02 ? `${Math.round(item.d * 1000)} mm` : item.d < 1 ? `${Math.round(item.d * 100)} cm` : `${item.d.toFixed(2)} m`,
        best: bestOf.includes(item.ball.id),
      }));
  }, [mene, showLabels]);

  useEffect(() => {
    if (labels.length === 0) return;
    let raf = 0;
    const update = (): void => {
      raf = requestAnimationFrame(update);
      const court = courtRef.current;
      const view = court?.displayed();
      const svg = svgRef.current;
      if (!court || !view?.jack || !svg) return;
      const jack = court.project(view.jack.x, view.jack.y, 0.015);
      for (const label of labels) {
        const ball = view.balls.find((item) => item.id === label.id);
        const element = labelRefs.current.get(label.id);
        const line = svg.querySelector<SVGLineElement>(`line[data-id="${label.id}"]`);
        if (!ball || !element || !line) continue;
        const at = court.project(ball.x, ball.y, 0.0375);
        element.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -150%)`;
        element.style.opacity = at.front ? '1' : '0';
        line.setAttribute('x1', String(jack.x));
        line.setAttribute('y1', String(jack.y));
        line.setAttribute('x2', String(at.x));
        line.setAttribute('y2', String(at.y));
      }
    };
    update();
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [labels]);

  return (
    <div
      ref={hostRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => {
        finishDrag(event, false);
      }}
      onPointerCancel={(event) => {
        finishDrag(event, true);
      }}
      style={{ position: 'absolute', inset: 0, touchAction: 'none', cursor: canAim ? (placing ? 'crosshair' : 'grab') : 'default', backgroundColor: '#cdb894' }}
    >
      <canvas ref={canvasRef} aria-label="Pétanque court" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', opacity: loaded ? 1 : 0, transition: 'opacity 420ms ease' }} />
      {!loaded ? <div className="pg-skeleton" aria-hidden style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, #8cb8e4 0%, #cdb894 46%, #c8ad83 100%)' }} /> : null}
      {failed ? (
        <div role="alert" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', padding: '10px 16px', borderRadius: 12, backgroundColor: 'rgba(12,14,17,0.8)', color: '#ffffff', fontFamily: fontName.sans, fontSize: 15 }}>
          The court could not load. Check your connection and reopen the game.
        </div>
      ) : null}
      {labels.length > 0 ? (
        <>
          <svg ref={svgRef} aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
            {labels.map((label) => (
              <line key={label.id} data-id={label.id} stroke={TEAM_COLORS[label.team]} strokeWidth={label.best ? 2.5 : 1.5} strokeDasharray={label.best ? undefined : '5 4'} strokeLinecap="round" opacity={0.95} />
            ))}
          </svg>
          {labels.map((label) => (
            <div
              key={label.id}
              ref={(element) => {
                if (element) labelRefs.current.set(label.id, element);
                else labelRefs.current.delete(label.id);
              }}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                padding: '3px 8px',
                borderRadius: 999,
                backgroundColor: 'rgba(12,14,17,0.78)',
                border: `1.5px solid ${TEAM_COLORS[label.team]}`,
                color: '#ffffff',
                fontFamily: label.best ? fontName.head : fontName.sans,
                fontSize: 13,
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
              }}
            >
              {label.text}
            </div>
          ))}
        </>
      ) : null}
    </div>
  );
}

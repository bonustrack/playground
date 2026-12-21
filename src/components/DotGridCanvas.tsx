import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { readableForeground } from '@stage-labs/kit/tokens';
import { memo, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Guard } from './Guard';
import { lazy } from './lazy';
import { MAX_STROKE_POINTS, type CanvasItem, type Stroke } from '../board';
import {
  DOT_SPACING,
  getViewportWorldRect,
  rectsIntersect,
  screenToWorld,
  worldToScreen,
  zoomAtPoint,
  type CameraState,
  type Point,
} from '../camera';
import { createId, type LocalCameraInput, type Reaction, type RemoteCameraTile, type RemotePeer, type UserProfile } from '../presence';
import { constrainedShapeEnd, strokeIsNear, type DrawTool, type PenShape } from '../strokes';
import { Avatar } from './Avatar';
import { CameraTile } from './CameraTile';
import { CanvasItems, type CanvasItemHandlers, type RollTable } from './CanvasItems';
import type { Roller3D } from './DiceLayer';
import { Confetti, CursorTrails, type TrailCursor, type TrailFeed } from './Effects';
import { cursorTransform, PeerCursor, type CursorNoteEditor } from './PeerCursor';

const DiceLayer = lazy(() => import('./DiceLayer'));

export interface ActiveReaction extends Reaction {
  key: string;
}

export type MenuTarget = { kind: 'canvas'; world: Point } | { kind: 'item'; itemId: string };

export interface DotGridCanvasProps extends CanvasItemHandlers {
  camera: CameraState;
  profile: UserProfile;
  peers: RemotePeer[];
  followedPeer: RemotePeer | null;
  localScreen: LocalCameraInput | null;
  localScreenStream: MediaStream | null;
  canvasColor: string;
  handRaised: boolean;
  remoteCameras: RemoteCameraTile[];
  remoteStreams: Record<string, MediaStream>;
  tool: DrawTool;
  penColor: string;
  penWidth: number;
  penShape: PenShape;
  strokes: Stroke[];
  items: CanvasItem[];
  table: Omit<RollTable, 'rollersDrawnIn3d'>;
  assetUrls: Record<string, string | null>;
  selectedItemId: string | null;
  editingItemId: string | null;
  reactions: ActiveReaction[];
  cursorNote: string;
  cursorNoteEditor: CursorNoteEditor | null;
  onReactionDone: (key: string) => void;
  onOpenMenu: (point: Point, target: MenuTarget) => void;
  onDrawStroke: (stroke: Omit<Stroke, 'authorId'>) => void;
  onEraseStrokes: (strokeIds: string[]) => void;
  onCameraChange: (updater: (prev: CameraState) => CameraState) => void;
  onPointerWorldMove: (point: Point, visible: boolean, pressed: boolean) => void;
  onFocusPeer: (peer: RemotePeer) => void;
  onBreakFollow: () => void;
  onMoveLocalScreen: (x: number, y: number) => void;
  onResizeLocalScreen: (width: number, height: number) => void;
  onRemoveLocalScreen: () => void;
  onHighFive: (world: Point, involvesMe: boolean) => void;
}

interface SmoothedPosition {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
}

interface ActivePointer {
  x: number;
  y: number;
}

interface LocalPointerState {
  visible: boolean;
  pressed: boolean;
}

interface Size {
  width: number;
  height: number;
}

interface CursorLayout {
  camera: CameraState;
  viewport: Size;
  peers: RemotePeer[];
  color: string;
}

const EDGE_MARGIN = 22;
const MIN_STROKE_POINT_SPACING_PX = 2;
const ERASER_REACH_PX = 8;
const MIN_SHAPE_SIZE_PX = 4;
const LONG_PRESS_MS = 550;
const HIGH_FIVE_DISTANCE_PX = 26;
const HIGH_FIVE_RELEASE_PX = 70;
const HIGH_FIVE_COOLDOWN_MS = 2500;
const LONG_PRESS_SLOP_PX = 8;
const LERP_FACTOR = 0.28;
const SNAP_EPSILON = 0.15;

function positiveModulo(value: number, step: number): number {
  return ((value % step) + step) % step;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function placePeer(peer: RemotePeer, smoothed: SmoothedPosition | undefined, camera: CameraState, viewport: Size): { screen: Point; offscreen: boolean } {
  const screen = worldToScreen(smoothed ? smoothed.x : peer.x, smoothed ? smoothed.y : peer.y, camera);
  const offscreen = screen.x < -20 || screen.x > viewport.width + 20 || screen.y < -20 || screen.y > viewport.height + 20;
  return { screen, offscreen };
}

function pillTransform(screen: Point, viewport: Size): string {
  const clampedX = clamp(screen.x, EDGE_MARGIN, viewport.width - EDGE_MARGIN);
  const clampedY = clamp(screen.y, 76, viewport.height - 76);
  return `translate3d(${clampedX}px, ${clampedY}px, 0) translate(-50%, -50%)`;
}

const DotGrid = memo(function DotGrid({ x, y, zoom }: { x: number; y: number; zoom: number }): React.ReactElement {
  const scheme = useKitScheme();
  const dotPatternId = useId();
  const dotStep = DOT_SPACING * zoom;
  const dotSize = clamp(1.75 * Math.pow(zoom, 0.35), 1, 2.75);
  const dotOffsetX = positiveModulo(x - dotSize / 2, dotStep);
  const dotOffsetY = positiveModulo(y - dotSize / 2, dotStep);
  const dotColor = scheme === 'dark' ? 'rgba(255, 255, 255, 0.2)' : 'rgba(15, 23, 42, 0.2)';
  return (
    <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <defs>
        <pattern id={dotPatternId} x={dotOffsetX} y={dotOffsetY} width={dotStep} height={dotStep} patternUnits="userSpaceOnUse">
          <rect x={0} y={0} width={dotSize} height={dotSize} fill={dotColor} />
        </pattern>
      </defs>

      <rect width="100%" height="100%" fill={`url(#${dotPatternId})`} />
    </svg>
  );
});

interface ViewportFrameProps {
  name: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const ViewportFrame = memo(function ViewportFrame({ name, color, x, y, width, height }: ViewportFrameProps): React.ReactElement {
  useLanguage();
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height,
        transform: `translate3d(${x}px, ${y}px, 0)`,
        border: `1.5px dashed ${withAlpha(color, 0.65)}`,
        borderRadius: 10,
        pointerEvents: 'none',
        zIndex: 5,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 8,
          top: -22,
          backgroundColor: color,
          borderRadius: 6,
          padding: '2px 7px',
          opacity: 0.9,
        }}
      >
        <Text text={translate("{0}'s view", name)} size="3xs" fontWeight="medium" color={readableForeground(color)} />
      </div>
    </div>
  );
});

function sameCanvasProps(prev: DotGridCanvasProps, next: DotGridCanvasProps): boolean {
  const keys = Object.keys(next) as (keyof DotGridCanvasProps)[];
  if (keys.length !== Object.keys(prev).length) return false;
  return keys.every((key) =>
    key === 'peers'
      ? prev.peers.length === next.peers.length && prev.peers.every((peer, index) => peer === next.peers[index])
      : Object.is(prev[key], next[key]),
  );
}

export const DotGridCanvas = memo(function DotGridCanvas({
  camera,
  profile,
  peers,
  followedPeer,
  localScreen,
  localScreenStream,
  canvasColor,
  handRaised,
  remoteCameras,
  remoteStreams,
  tool,
  penColor,
  penWidth,
  penShape,
  strokes,
  items,
  table,
  assetUrls,
  selectedItemId,
  editingItemId,
  reactions,
  cursorNote,
  cursorNoteEditor,
  onReactionDone,
  onOpenMenu,
  onDrawStroke,
  onEraseStrokes,
  onCameraChange,
  onPointerWorldMove,
  onFocusPeer,
  onBreakFollow,
  onMoveLocalScreen,
  onResizeLocalScreen,
  onRemoveLocalScreen,
  onHighFive,
  ...itemHandlers
}: DotGridCanvasProps): React.ReactElement {
  useLanguage();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef(camera);
  const followedRef = useRef(followedPeer);

  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [, setCursorLayout] = useState(0);
  const [localPointer, setLocalPointer] = useState<LocalPointerState>({ visible: false, pressed: false });
  const [overWidget, setOverWidget] = useState(false);
  const localRef = useRef(localPointer);
  const localPointRef = useRef<Point>({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const localCursorRef = useRef<HTMLDivElement | null>(null);
  const cursorElementsRef = useRef(new Map<string, HTMLElement>());
  const shownOffscreenRef = useRef(new Map<string, boolean>());
  const layoutRef = useRef<CursorLayout>({ camera, viewport, peers, color: profile.color });
  const trailFeedRef = useRef<TrailFeed | null>(null);
  const meetingsRef = useRef(new Map<string, { together: boolean; lastAt: number }>());
  const onHighFiveRef = useRef(onHighFive);

  const pointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const panStartRef = useRef<{ pointerId: number; x: number; y: number; camX: number; camY: number } | null>(null);
  const pinchStartRef = useRef<{ distance: number; zoom: number; midX: number; midY: number } | null>(null);
  const lastScreenPointerRef = useRef<Point | null>(null);
  const pressedRef = useRef(false);

  const smoothedRef = useRef<Map<string, SmoothedPosition>>(new Map());

  const penRef = useRef({ tool, color: penColor, width: penWidth, shape: penShape });
  const strokesRef = useRef(strokes);
  const drawingRef = useRef<{ pointerId: number; id: string; z: number; points: number[]; shape: PenShape; rev: number } | null>(null);
  const itemsRef = useRef(items);
  const erasingPointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    penRef.current = { tool, color: penColor, width: penWidth, shape: penShape };
  }, [penColor, penShape, penWidth, tool]);

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  const extendDrawing = (world: Point, constrain = false): void => {
    const drawing = drawingRef.current;
    if (!drawing || drawing.points.length >= MAX_STROKE_POINTS * 2) return;
    if (drawing.shape !== 'free') {
      const [startX = roundToTenth(world.x), startY = roundToTenth(world.y)] = drawing.points;
      const end = constrain ? constrainedShapeEnd(drawing.shape, startX, startY, world.x, world.y) : world;
      drawing.points = [startX, startY, roundToTenth(end.x), roundToTenth(end.y)];
      drawing.rev += 1;
      const stroke = { id: drawing.id, color: penRef.current.color, width: penRef.current.width, points: drawing.points, z: drawing.z };
      if (drawing.rev > 1) onDrawStroke({ ...stroke, shape: drawing.shape, rev: drawing.rev });
      return;
    }
    const lastX = drawing.points.at(-2);
    const lastY = drawing.points.at(-1);
    const minSpacing = MIN_STROKE_POINT_SPACING_PX / cameraRef.current.zoom;
    if (lastX !== undefined && lastY !== undefined && Math.hypot(world.x - lastX, world.y - lastY) < minSpacing) return;
    drawing.points = [...drawing.points, roundToTenth(world.x), roundToTenth(world.y)];
    onDrawStroke({ id: drawing.id, color: penRef.current.color, width: penRef.current.width, points: drawing.points, z: drawing.z });
  };

  const eraseAt = (world: Point): void => {
    const reach = ERASER_REACH_PX / cameraRef.current.zoom;
    const hitIds = strokesRef.current.filter((stroke) => strokeIsNear(stroke, world.x, world.y, reach)).map((stroke) => stroke.id);
    if (hitIds.length > 0) onEraseStrokes(hitIds);
  };

  const abandonToolGesture = (): void => {
    if (drawingRef.current) onEraseStrokes([drawingRef.current.id]);
    drawingRef.current = null;
    erasingPointerIdRef.current = null;
  };

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  useEffect(() => {
    followedRef.current = followedPeer;
  }, [followedPeer]);

  useEffect(() => {
    onHighFiveRef.current = onHighFive;
  }, [onHighFive]);

  const positionCursors = useCallback((): boolean => {
    const { camera: cam, viewport: size, peers: shown } = layoutRef.current;
    let flipped = false;
    for (const peer of shown) {
      const { screen, offscreen } = placePeer(peer, smoothedRef.current.get(peer.id), cam, size);
      if (shownOffscreenRef.current.get(peer.id) !== offscreen) {
        flipped = true;
        continue;
      }
      const element = cursorElementsRef.current.get(peer.id);
      if (element) element.style.transform = offscreen ? pillTransform(screen, size) : cursorTransform(screen.x, screen.y);
    }
    const local = localCursorRef.current;
    if (local) local.style.transform = cursorTransform(localPointRef.current.x, localPointRef.current.y);
    return flipped;
  }, []);

  const shareCursors = useCallback((inFrame: boolean): void => {
    const { camera: cam, viewport: size, peers: shown, color } = layoutRef.current;
    const cursors: TrailCursor[] = [];
    for (const peer of shown) {
      if (!peer.visible) continue;
      const { screen, offscreen } = placePeer(peer, smoothedRef.current.get(peer.id), cam, size);
      if (!offscreen) cursors.push({ id: peer.id, x: screen.x, y: screen.y, color: peer.color });
    }
    if (localRef.current.visible) cursors.push({ id: '', x: localPointRef.current.x, y: localPointRef.current.y, color });
    trailFeedRef.current?.(cursors, inFrame);

    const meetings = meetingsRef.current;
    const now = performance.now();
    const seen = new Set<string>();
    for (const [index, first] of cursors.entries()) {
      for (const second of cursors.slice(index + 1)) {
        const pair = [first.id, second.id].sort().join('+');
        seen.add(pair);
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        const meeting = meetings.get(pair);
        if (!meeting) {
          meetings.set(pair, { together: distance < HIGH_FIVE_RELEASE_PX, lastAt: 0 });
        } else if (meeting.together && distance > HIGH_FIVE_RELEASE_PX) {
          meeting.together = false;
        } else if (!meeting.together && distance < HIGH_FIVE_DISTANCE_PX) {
          meeting.together = true;
          if (now - meeting.lastAt < HIGH_FIVE_COOLDOWN_MS) continue;
          meeting.lastAt = now;
          onHighFiveRef.current(
            screenToWorld((first.x + second.x) / 2, (first.y + second.y) / 2, cameraRef.current),
            first.id === '' || second.id === '',
          );
        }
      }
    }
    for (const pair of meetings.keys()) {
      if (!seen.has(pair)) meetings.delete(pair);
    }
  }, []);

  const updateLocalPointer = useCallback((next: LocalPointerState): void => {
    if (localRef.current.visible === next.visible && localRef.current.pressed === next.pressed) return;
    localRef.current = next;
    setLocalPointer(next);
  }, []);

  const moveLocalPointer = useCallback(
    (x: number, y: number): void => {
      localPointRef.current = { x, y };
      const local = localCursorRef.current;
      if (local) local.style.transform = cursorTransform(x, y);
      shareCursors(false);
    },
    [shareCursors],
  );

  useEffect(() => {
    const updateSize = (): void => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        setViewport({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => {
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  useEffect(() => {
    const map = smoothedRef.current;
    const activeIds = new Set<string>();
    for (const peer of peers) {
      activeIds.add(peer.id);
      const current = map.get(peer.id);
      if (!current) {
        map.set(peer.id, { x: peer.x, y: peer.y, targetX: peer.x, targetY: peer.y });
      } else {
        current.targetX = peer.x;
        current.targetY = peer.y;
      }
    }
    for (const id of map.keys()) {
      if (!activeIds.has(id)) map.delete(id);
    }

    let rafId = 0;
    const step = (): void => {
      let moving = false;
      for (const pos of smoothedRef.current.values()) {
        const dx = pos.targetX - pos.x;
        const dy = pos.targetY - pos.y;
        if (Math.abs(dx) > SNAP_EPSILON || Math.abs(dy) > SNAP_EPSILON) {
          pos.x += dx * LERP_FACTOR;
          pos.y += dy * LERP_FACTOR;
          moving = true;
        } else if (pos.x !== pos.targetX || pos.y !== pos.targetY) {
          pos.x = pos.targetX;
          pos.y = pos.targetY;
          moving = true;
        }
      }
      if (moving) {
        rafId = requestAnimationFrame(step);
        if (positionCursors()) setCursorLayout((count) => count + 1);
        shareCursors(true);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [peers, positionCursors, shareCursors]);

  const emitPointerFromScreen = useCallback(
    (screenX: number, screenY: number, visible: boolean, pressed: boolean, cam: CameraState): void => {
      const world = screenToWorld(screenX, screenY, cam);
      onPointerWorldMove(world, visible, pressed);
    },
    [onPointerWorldMove],
  );

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    const handleWheel = (event: WheelEvent): void => {
      event.preventDefault();
      if (followedRef.current) onBreakFollow();
      const rect = node.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      lastScreenPointerRef.current = { x: px, y: py };
      updateLocalPointer({ visible: true, pressed: localRef.current.pressed });
      moveLocalPointer(px, py);

      const isPinch = event.ctrlKey || event.metaKey;
      const isTrackpadPan = !isPinch && Math.abs(event.deltaX) > 0;

      if (isTrackpadPan || event.shiftKey) {
        const dx = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
        const dy = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY;
        onCameraChange((prev) => {
          const next = { ...prev, x: prev.x - dx, y: prev.y - dy };
          emitPointerFromScreen(px, py, true, pressedRef.current, next);
          return next;
        });
        return;
      }

      const clampedDelta = clamp(event.deltaY, -80, 80);
      const sensitivity = isPinch ? 0.008 : 0.0025;
      const factor = Math.exp(-clampedDelta * sensitivity);
      onCameraChange((prev) => {
        const next = zoomAtPoint(prev, prev.zoom * factor, px, py);
        emitPointerFromScreen(px, py, true, pressedRef.current, next);
        return next;
      });
    };

    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', handleWheel);
    };
  }, [emitPointerFromScreen, moveLocalPointer, onBreakFollow, onCameraChange, updateLocalPointer]);

  const longPressRef = useRef<{ pointerId: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);

  const openMenuAt = (clientX: number, clientY: number, target: Element | null): void => {
    if (target?.closest('input, textarea, [contenteditable]')) return;
    const itemId = target?.closest<HTMLElement>('[data-item-id]')?.dataset.itemId;
    const rect = containerRef.current?.getBoundingClientRect();
    const world = screenToWorld(clientX - (rect?.left ?? 0), clientY - (rect?.top ?? 0), cameraRef.current);
    if (itemId) onOpenMenu({ x: clientX, y: clientY }, { kind: 'item', itemId });
    else if (target?.closest('.pg-canvas')) onOpenMenu({ x: clientX, y: clientY }, { kind: 'canvas', world });
  };

  const cancelLongPress = (): void => {
    if (longPressRef.current) clearTimeout(longPressRef.current.timer);
    longPressRef.current = null;
  };

  const watchForLongPress = (event: React.PointerEvent<HTMLDivElement>): void => {
    cancelLongPress();
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    const { clientX, clientY, pointerId } = event;
    const timer = setTimeout(() => {
      longPressRef.current = null;
      panStartRef.current = null;
      abandonToolGesture();
      openMenuAt(clientX, clientY, document.elementFromPoint(clientX, clientY));
    }, LONG_PRESS_MS);
    longPressRef.current = { pointerId, x: clientX, y: clientY, timer };
  };

  const cancelLongPressOnMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const press = longPressRef.current;
    if (!press) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP_PX;
    if (event.pointerId !== press.pointerId || moved) cancelLongPress();
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 && event.button !== 1) return;
    itemHandlers.onSelectItem(null);
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;

    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: px, y: py });
    lastScreenPointerRef.current = { x: px, y: py };
    pressedRef.current = true;
    updateLocalPointer({ visible: true, pressed: true });
    moveLocalPointer(px, py);
    emitPointerFromScreen(px, py, true, true, cameraRef.current);

    const startsToolGesture = event.button === 0 && pointersRef.current.size === 1 && penRef.current.tool !== 'move';
    if (startsToolGesture) {
      panStartRef.current = null;
      pinchStartRef.current = null;
      const world = screenToWorld(px, py, cameraRef.current);
      if (penRef.current.tool === 'pen') {
        const topZ = Math.max(0, ...itemsRef.current.map((item) => item.z), ...strokesRef.current.map((stroke) => stroke.z ?? 0));
        drawingRef.current = { pointerId: event.pointerId, id: createId(), z: topZ + 1, points: [], shape: penRef.current.shape, rev: 0 };
        extendDrawing(world);
      } else {
        erasingPointerIdRef.current = event.pointerId;
        eraseAt(world);
      }
      return;
    }

    if (pointersRef.current.size === 1) {
      panStartRef.current = { pointerId: event.pointerId, x: px, y: py, camX: cameraRef.current.x, camY: cameraRef.current.y };
      pinchStartRef.current = null;
    } else if (pointersRef.current.size === 2) {
      abandonToolGesture();
      if (followedRef.current) onBreakFollow();
      const [a, b] = [...pointersRef.current.values()];
      if (a && b) {
        pinchStartRef.current = {
          distance: Math.hypot(b.x - a.x, b.y - a.y) || 1,
          zoom: cameraRef.current.zoom,
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
        };
      }
      panStartRef.current = null;
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const overNow = event.target instanceof Element && event.target.closest('[data-canvas-widget]') !== null;
    setOverWidget((current) => (current === overNow ? current : overNow));
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    lastScreenPointerRef.current = { x: px, y: py };
    updateLocalPointer({ visible: true, pressed: localRef.current.pressed });
    moveLocalPointer(px, py);

    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, { x: px, y: py });
    }

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      if (followedRef.current) onBreakFollow();
      const [a, b] = [...pointersRef.current.values()];
      if (a && b) {
        const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const scale = dist / pinchStartRef.current.distance;
        const nextZoom = pinchStartRef.current.zoom * scale;
        const dx = midX - pinchStartRef.current.midX;
        const dy = midY - pinchStartRef.current.midY;
        pinchStartRef.current.midX = midX;
        pinchStartRef.current.midY = midY;

        onCameraChange((prev) => {
          const panned = { ...prev, x: prev.x + dx, y: prev.y + dy };
          return zoomAtPoint(panned, nextZoom, midX, midY);
        });
      }
      return;
    }

    if (drawingRef.current?.pointerId === event.pointerId) {
      extendDrawing(screenToWorld(px, py, cameraRef.current), event.shiftKey);
    } else if (erasingPointerIdRef.current === event.pointerId) {
      eraseAt(screenToWorld(px, py, cameraRef.current));
    }

    const pan = panStartRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      const deltaX = px - pan.x;
      const deltaY = py - pan.y;
      if (followedRef.current && Math.hypot(deltaX, deltaY) > 4) {
        onBreakFollow();
      }
      const nextX = pan.camX + deltaX;
      const nextY = pan.camY + deltaY;
      onCameraChange((prev) => {
        const next = { ...prev, x: nextX, y: nextY };
        emitPointerFromScreen(px, py, true, pressedRef.current, next);
        return next;
      });
      return;
    }

    emitPointerFromScreen(px, py, true, pressedRef.current, cameraRef.current);
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
    pointersRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    if (panStartRef.current?.pointerId === event.pointerId) {
      panStartRef.current = null;
    }
    const drawing = drawingRef.current;
    if (drawing?.pointerId === event.pointerId) {
      const [startX = 0, startY = 0, endX = startX, endY = startY] = drawing.points;
      const tooSmall = Math.hypot(endX - startX, endY - startY) * cameraRef.current.zoom < MIN_SHAPE_SIZE_PX;
      if (drawing.shape !== 'free' && drawing.rev > 1 && tooSmall) onEraseStrokes([drawing.id]);
      drawingRef.current = null;
    }
    if (erasingPointerIdRef.current === event.pointerId) {
      erasingPointerIdRef.current = null;
    }

    if (pointersRef.current.size === 0) {
      pressedRef.current = false;
      const last = lastScreenPointerRef.current;
      updateLocalPointer({ visible: localRef.current.visible, pressed: false });
      if (last) {
        emitPointerFromScreen(last.x, last.y, true, false, cameraRef.current);
      }
    }
  };

  const handlePointerLeave = (): void => {
    if (pointersRef.current.size > 0) return;
    updateLocalPointer({ visible: false, pressed: false });
    const last = lastScreenPointerRef.current;
    if (last) {
      emitPointerFromScreen(last.x, last.y, false, false, cameraRef.current);
    }
  };

  const myViewportWorld = useMemo(
    () => getViewportWorldRect(camera, viewport.width, viewport.height),
    [camera, viewport.height, viewport.width],
  );

  const renderedPeers = peers.map((peer) => {
    const { screen, offscreen } = placePeer(peer, smoothedRef.current.get(peer.id), camera, viewport);
    const vpTopLeft = worldToScreen(peer.viewport.x, peer.viewport.y, camera);
    const vpScreen = {
      x: vpTopLeft.x,
      y: vpTopLeft.y,
      width: peer.viewport.width * camera.zoom,
      height: peer.viewport.height * camera.zoom,
    };
    return { peer, screen, offscreen, vpScreen };
  });

  useLayoutEffect(() => {
    layoutRef.current = { camera, viewport, peers, color: profile.color };
    shownOffscreenRef.current = new Map(renderedPeers.map(({ peer, offscreen }) => [peer.id, offscreen]));
    positionCursors();
  });

  useEffect(() => {
    shareCursors(false);
  });

  const trackCursor =
    (id: string) =>
    (element: HTMLElement | null): void => {
      if (element) cursorElementsRef.current.set(id, element);
      else cursorElementsRef.current.delete(id);
    };

  const showCustomCursor = (localPointer.visible && !overWidget) || cursorNoteEditor !== null;

  const [rollersDrawnIn3d, setRollersDrawnIn3d] = useState(false);
  const handle3dReady = useCallback((): void => {
    setRollersDrawnIn3d(true);
  }, []);
  const tableWith3d = useMemo(() => ({ ...table, rollersDrawnIn3d }), [rollersDrawnIn3d, table]);
  const rollers3d = useMemo(
    () =>
      items.flatMap((item): Roller3D[] => {
        if (item.kind !== 'die' && item.kind !== 'coin') return [];
        const center = worldToScreen(item.x + item.width / 2, item.y + item.height / 2, camera);
        return [{ id: item.id, kind: item.kind, x: center.x, y: center.y, size: item.width * camera.zoom, roll: table.rolls[item.id] }];
      }),
    [camera, items, table.rolls],
  );

  const widgetHover = {
    onPointerEnter: () => {
      setOverWidget(true);
    },
    onPointerLeave: () => {
      setOverWidget(false);
    },
  };

  return (
    <div
      ref={containerRef}
      className="pg-canvas"
      style={{ backgroundColor: canvasColor, cursor: showCustomCursor ? 'none' : tool === 'move' ? 'grab' : 'crosshair' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerLeave}
      onPointerDownCapture={watchForLongPress}
      onPointerMoveCapture={cancelLongPressOnMove}
      onPointerUpCapture={cancelLongPress}
      onPointerCancelCapture={cancelLongPress}
      onContextMenu={(event) => {
        if ((event.target as Element).closest('input, textarea, [contenteditable]')) return;
        event.preventDefault();
        cancelLongPress();
        openMenuAt(event.clientX, event.clientY, event.target as Element);
      }}
    >
      <DotGrid x={camera.x} y={camera.y} zoom={camera.zoom} />

      {renderedPeers.map(({ peer, vpScreen }) => {
        const isVisibleBorder =
          vpScreen.x < viewport.width + 40 &&
          vpScreen.x + vpScreen.width > -40 &&
          vpScreen.y < viewport.height + 40 &&
          vpScreen.y + vpScreen.height > -40;
        if (!isVisibleBorder) return null;
        return (
          <ViewportFrame
            key={`vp-${peer.id}`}
            name={peer.name}
            color={peer.color}
            x={vpScreen.x}
            y={vpScreen.y}
            width={vpScreen.width}
            height={vpScreen.height}
          />
        );
      })}

      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`,
          transformOrigin: '0 0',
          pointerEvents: 'none',
          zIndex: 10,
        }}
      >
        <div data-canvas-widget {...widgetHover}>
          <CanvasItems
            strokes={strokes}
            items={items}
            table={tableWith3d}
            assetUrls={assetUrls}
            zoom={camera.zoom}
            interactive={tool === 'move'}
            accentColor={profile.color}
            selectedItemId={selectedItemId}
            editingItemId={editingItemId}
            {...itemHandlers}
          />
        </div>

        <div data-canvas-widget {...widgetHover}>
          {remoteCameras.map((cam) => {
            const inViewport = rectsIntersect(myViewportWorld, cam);
            return (
              <CameraTile
                key={cam.id}
                name={cam.name}
                color={cam.color}
                avatar={cam.avatar ?? ''}
                x={cam.x}
                y={cam.y}
                width={cam.width}
                height={cam.height}
                zoom={camera.zoom}
                stream={remoteStreams[cam.id] ?? null}
                micEnabled={cam.micEnabled}
                camEnabled={cam.camEnabled}
                screen={cam.screen === true}
                isLocal={false}
                inViewport={inViewport}
              />
            );
          })}

          {localScreen?.active ? (
            <CameraTile
              name={profile.name}
              color={profile.color}
              avatar={profile.avatar}
              x={localScreen.x}
              y={localScreen.y}
              width={localScreen.width}
              height={localScreen.height}
              zoom={camera.zoom}
              stream={localScreenStream}
              micEnabled={localScreen.micEnabled}
              camEnabled
              screen
              isLocal
              inViewport
              onMove={onMoveLocalScreen}
              onResize={onResizeLocalScreen}
              onRemove={onRemoveLocalScreen}
            />
          ) : null}
        </div>
      </div>

      {renderedPeers.map(({ peer, screen, offscreen }) => {
        if (!offscreen) {
          return (
            <PeerCursor
              key={peer.id}
              ref={trackCursor(peer.id)}
              name={peer.name}
              color={peer.color}
              avatar={peer.avatar}
              screenX={screen.x}
              screenY={screen.y}
              visible={peer.visible}
              pressed={peer.pressed}
              note={peer.note}
              hand={peer.hand}
            />
          );
        }

        const fg = readableForeground(peer.color);

        return (
          <button
            key={peer.id}
            ref={trackCursor(peer.id)}
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              onFocusPeer(peer);
            }}
            title={translate('Jump to {0}', peer.name)}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              transform: pillTransform(screen, viewport),
              backgroundColor: peer.color,
              color: fg,
              border: 'none',
              borderRadius: 999,
              padding: '4px 10px 4px 4px',
              cursor: 'pointer',
              zIndex: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Avatar address={peer.avatar} name={peer.name} color={peer.color} size={24} />
            <Text text={peer.name} size="3xs" fontWeight="semibold" color={fg} />
          </button>
        );
      })}

      {showCustomCursor ? (
        <PeerCursor
          ref={localCursorRef}
          name={profile.name}
          color={profile.color}
          avatar={profile.avatar}
          screenX={localPointRef.current.x}
          screenY={localPointRef.current.y}
          visible
          pressed={localPointer.pressed}
          note={cursorNote}
          noteEditor={cursorNoteEditor ?? undefined}
          hand={handRaised}
        />
      ) : null}

      {rollers3d.length > 0 ? (
        <Guard label={translate('Dice')} look="hidden">
          <Suspense fallback={null}>
            <DiceLayer rollers={rollers3d} onReady={handle3dReady} />
          </Suspense>
        </Guard>
      ) : null}

      <CursorTrails feedRef={trailFeedRef} />

      {reactions.map((reaction) => {
        const screen = worldToScreen(reaction.x, reaction.y, camera);
        const finish = (): void => {
          onReactionDone(reaction.key);
        };
        if (reaction.kind === 'confetti') return <Confetti key={reaction.key} x={screen.x} y={screen.y} onDone={finish} />;
        return (
          <div
            key={reaction.key}
            className={reaction.kind === 'wave' ? 'pg-wave' : 'pg-reaction'}
            style={{ left: screen.x, top: screen.y }}
            onAnimationEnd={finish}
          >
            {reaction.emoji}
          </div>
        );
      })}

      {followedPeer ? (
        <div style={{ position: 'fixed', inset: 0, border: `3px solid ${followedPeer.color}`, pointerEvents: 'none', zIndex: 25 }} />
      ) : null}
    </div>
  );
}, sameCanvasProps);

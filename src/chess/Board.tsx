import { translate, useLanguage } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FILES, legalMovesFrom, placementOf, type PieceSymbol, type Placement, type Side, type Square } from './rules';
import type { BoardTheme, PieceSet } from './theme';

export interface BoardArrow {
  from: Square;
  to: Square;
  color: string;
}

export interface BoardBadge {
  square: Square;
  node: React.ReactNode;
}

export interface BoardProps {
  fen: string;
  orientation: Side;
  size: number;
  theme: BoardTheme;
  pieces: PieceSet;
  coords: boolean;
  showLegal: boolean;
  lastMove: { from: Square; to: Square } | null;
  check: Square | null;
  movable: Side | null;
  premovable: Side | null;
  premoves: readonly string[];
  autoQueen: boolean;
  arrows: readonly BoardArrow[];
  badge: BoardBadge | null;
  dimmed: boolean;
  onMove: (uci: string) => void;
  onPremove: (uci: string) => void;
  onClearPremoves: () => void;
  onIllegal: () => void;
}

interface ShownPiece extends Placement {
  id: string;
}

interface DragState {
  from: Square;
  piece: Placement;
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  touch: boolean;
  active: boolean;
  wasSelected: boolean;
}

interface Tracking {
  placement: readonly Placement[] | null;
  shown: ShownPiece[];
  captured: ShownPiece[];
}

interface AnnotateState {
  from: Square;
  to: Square;
  color: string;
}

const ANIMATION_MS = 170;
const DRAG_THRESHOLD = 4;
const LONG_PRESS_MS = 500;
const PROMOTION_PIECES: PieceSymbol[] = ['q', 'n', 'r', 'b'];
const LAST_RANK: Record<Side, string> = { w: '8', b: '1' };
const PREMOVE_COLOR = 'rgba(214, 64, 58, 0.55)';
const CHECK_GLOW = 'radial-gradient(ellipse at center, rgba(255, 0, 0, 1) 0%, rgba(231, 0, 0, 1) 25%, rgba(169, 0, 0, 0) 89%, rgba(158, 0, 0, 0) 100%)';
const ARROW_COLORS = {
  plain: 'rgba(255, 170, 0, 0.82)',
  shift: 'rgba(130, 190, 60, 0.85)',
  ctrl: 'rgba(240, 80, 60, 0.85)',
  alt: 'rgba(60, 170, 240, 0.85)',
} as const;
const PIECE_NAMES: Record<PieceSymbol, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const MARK_COLORS = {
  plain: 'rgba(235, 97, 80, 0.8)',
  shift: 'rgba(172, 206, 89, 0.8)',
  ctrl: 'rgba(255, 170, 0, 0.8)',
  alt: 'rgba(82, 176, 220, 0.8)',
} as const;

let pieceCounter = 0;
const nextPieceId = (): string => `p${(pieceCounter += 1)}`;

function squareCoords(square: Square, orientation: Side): { col: number; row: number } {
  const file = FILES.indexOf(square[0] ?? 'a');
  const rank = Number(square[1]);
  return orientation === 'w' ? { col: file, row: 8 - rank } : { col: 7 - file, row: rank - 1 };
}

function squareAt(col: number, row: number, orientation: Side): Square | null {
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 8 - row : row + 1;
  return `${FILES[file]}${rank}` as Square;
}

function modifierKind(event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): keyof typeof ARROW_COLORS {
  if (event.shiftKey) return 'shift';
  if (event.ctrlKey || event.metaKey) return 'ctrl';
  if (event.altKey) return 'alt';
  return 'plain';
}

function premoveTargets(placement: readonly Placement[], from: Square): Square[] {
  const piece = placement.find((item) => item.square === from);
  if (!piece) return [];
  const file = FILES.indexOf(from[0] ?? 'a');
  const rank = Number(from[1]);
  const targets: Square[] = [];
  const add = (f: number, r: number): void => {
    if (f >= 0 && f < 8 && r >= 1 && r <= 8) targets.push(`${FILES[f]}${r}` as Square);
  };
  const slide = (directions: readonly (readonly [number, number])[]): void => {
    for (const [df, dr] of directions) for (let step = 1; step < 8; step++) add(file + df * step, rank + dr * step);
  };
  const straight = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  const diagonal = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const;
  switch (piece.type) {
    case 'p': {
      const forward = piece.color === 'w' ? 1 : -1;
      add(file, rank + forward);
      if ((piece.color === 'w' && rank === 2) || (piece.color === 'b' && rank === 7)) add(file, rank + forward * 2);
      add(file - 1, rank + forward);
      add(file + 1, rank + forward);
      break;
    }
    case 'n':
      for (const [df, dr] of [
        [1, 2],
        [2, 1],
        [2, -1],
        [1, -2],
        [-1, -2],
        [-2, -1],
        [-2, 1],
        [-1, 2],
      ] as const)
        add(file + df, rank + dr);
      break;
    case 'b':
      slide(diagonal);
      break;
    case 'r':
      slide(straight);
      break;
    case 'q':
      slide([...straight, ...diagonal]);
      break;
    case 'k': {
      for (const [df, dr] of [...straight, ...diagonal]) add(file + df, rank + dr);
      const home = piece.color === 'w' ? 1 : 8;
      if (rank === home && file === 4) {
        const rookAt = (f: number): boolean =>
          placement.some((item) => item.square === `${FILES[f]}${home}` && item.type === 'r' && item.color === piece.color);
        if (rookAt(7)) add(6, home);
        if (rookAt(0)) add(2, home);
      }
      break;
    }
  }
  return targets.filter((square) => square !== from);
}

function applyPremoves(placement: readonly Placement[], premoves: readonly string[]): Placement[] {
  let current = [...placement];
  for (const uci of premoves) {
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const piece = current.find((item) => item.square === from);
    if (!piece) continue;
    current = current.filter((item) => item.square !== from && item.square !== to);
    current.push({ square: to, type: uci.length > 4 ? (uci[4] as PieceSymbol) : piece.type, color: piece.color });
    if (piece.type === 'k' && Math.abs(FILES.indexOf(from[0] ?? 'e') - FILES.indexOf(to[0] ?? 'e')) === 2) {
      const rank = from[1] ?? '1';
      const kingside = to[0] === 'g';
      const rookFrom = `${kingside ? 'h' : 'a'}${rank}` as Square;
      const rookTo = `${kingside ? 'f' : 'd'}${rank}` as Square;
      const rook = current.find((item) => item.square === rookFrom);
      if (rook) current = [...current.filter((item) => item.square !== rookFrom), { ...rook, square: rookTo }];
    }
  }
  return current;
}

function trackPieces(previous: readonly ShownPiece[], next: readonly Placement[]): { shown: ShownPiece[]; captured: ShownPiece[] } {
  const remaining = new Map(previous.map((piece) => [piece.square, piece]));
  const shown: ShownPiece[] = [];
  const arrivals: Placement[] = [];
  for (const piece of next) {
    const same = remaining.get(piece.square);
    if (same && same.type === piece.type && same.color === piece.color) {
      shown.push({ ...piece, id: same.id });
      remaining.delete(piece.square);
    } else {
      arrivals.push(piece);
    }
  }
  const distance = (left: Square, right: Square): number =>
    Math.hypot(FILES.indexOf(left[0] ?? 'a') - FILES.indexOf(right[0] ?? 'a'), Number(left[1]) - Number(right[1]));
  for (const piece of arrivals) {
    let best: ShownPiece | null = null;
    for (const candidate of remaining.values()) {
      if (candidate.color !== piece.color || candidate.type !== piece.type) continue;
      if (!best || distance(candidate.square, piece.square) < distance(best.square, piece.square)) best = candidate;
    }
    if (!best) {
      for (const candidate of remaining.values()) {
        if (candidate.color !== piece.color || candidate.type !== 'p') continue;
        if (distance(candidate.square, piece.square) < 1.5) best = candidate;
      }
    }
    if (best) {
      remaining.delete(best.square);
      shown.push({ ...piece, id: best.id });
    } else {
      shown.push({ ...piece, id: nextPieceId() });
    }
  }
  return { shown, captured: [...remaining.values()] };
}

function arrowPath(from: { x: number; y: number }, to: { x: number; y: number }, knight: boolean): { points: { x: number; y: number }[] } {
  if (!knight) return { points: [from, to] };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const corner = Math.abs(dx) > Math.abs(dy) ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
  return { points: [from, corner, to] };
}

function ArrowShape({ arrow, orientation }: { arrow: BoardArrow; orientation: Side }): React.ReactElement {
  const start = squareCoords(arrow.from, orientation);
  const end = squareCoords(arrow.to, orientation);
  const from = { x: start.col + 0.5, y: start.row + 0.5 };
  const to = { x: end.col + 0.5, y: end.row + 0.5 };
  const dfile = Math.abs(start.col - end.col);
  const drank = Math.abs(start.row - end.row);
  const knight = (dfile === 1 && drank === 2) || (dfile === 2 && drank === 1);
  const { points } = arrowPath(from, to, knight);
  const last = points[points.length - 1] ?? to;
  const before = points[points.length - 2] ?? from;
  const angle = Math.atan2(last.y - before.y, last.x - before.x);
  const head = 0.42;
  const tip = { x: last.x - Math.cos(angle) * 0.12, y: last.y - Math.sin(angle) * 0.12 };
  const base = { x: tip.x - Math.cos(angle) * head, y: tip.y - Math.sin(angle) * head };
  const shaftEnd = { x: base.x + Math.cos(angle) * 0.02, y: base.y + Math.sin(angle) * 0.02 };
  const first = points[0] ?? from;
  const firstNext = points[1] ?? to;
  const startAngle = Math.atan2(firstNext.y - first.y, firstNext.x - first.x);
  const shaftStart = { x: first.x + Math.cos(startAngle) * 0.2, y: first.y + Math.sin(startAngle) * 0.2 };
  const shaft = [shaftStart, ...points.slice(1, -1), shaftEnd];
  const width = 0.4;
  const left = { x: base.x + Math.cos(angle + Math.PI / 2) * (width / 2) * 1.0, y: base.y + Math.sin(angle + Math.PI / 2) * (width / 2) * 1.0 };
  const right = { x: base.x + Math.cos(angle - Math.PI / 2) * (width / 2) * 1.0, y: base.y + Math.sin(angle - Math.PI / 2) * (width / 2) * 1.0 };
  return (
    <g opacity={1}>
      <polyline
        points={shaft.map((point) => `${point.x},${point.y}`).join(' ')}
        fill="none"
        stroke={arrow.color}
        strokeWidth={0.16}
        strokeLinejoin="round"
        strokeLinecap="butt"
      />
      <polygon points={`${tip.x},${tip.y} ${left.x},${left.y} ${right.x},${right.y}`} fill={arrow.color} />
    </g>
  );
}

function sameArrow(left: BoardArrow, right: BoardArrow): boolean {
  return left.from === right.from && left.to === right.to;
}

export function Board(props: BoardProps): React.ReactElement {
  useLanguage();
  const { fen, orientation, size, theme, pieces, coords, showLegal, lastMove, check, movable, premovable, premoves, autoQueen } = props;
  const square = size / 8;
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const longPressRef = useRef<number | null>(null);
  const callbacks = useRef(props);
  useLayoutEffect(() => {
    callbacks.current = props;
  });
  const [chosen, setSelected] = useState<Square | null>(null);
  const [dragging, setDragging] = useState<{ from: Square; piece: Placement } | null>(null);
  const [hover, setHover] = useState<Square | null>(null);
  const [promotionState, setPromotion] = useState<{ fen: string; from: Square; to: Square; color: Side; premove: boolean } | null>(null);
  const [annotations, setAnnotations] = useState<{ fen: string; arrows: BoardArrow[]; marks: { square: Square; color: string }[] }>({
    fen,
    arrows: [],
    marks: [],
  });
  const [annotating, setAnnotating] = useState<AnnotateState | null>(null);
  const annotateRef = useRef<AnnotateState | null>(null);
  const [instant, setInstant] = useState<string | null>(null);
  const [cursor, setCursor] = useState<Square | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const promotion = promotionState?.fen === fen ? promotionState : null;
  const userArrows = annotations.fen === fen ? annotations.arrows : [];
  const marks = annotations.fen === fen ? annotations.marks : [];

  const basePlacement = useMemo(() => placementOf(fen), [fen]);
  const placement = useMemo(() => (premoves.length > 0 ? applyPremoves(basePlacement, premoves) : basePlacement), [basePlacement, premoves]);
  const [tracking, setTracking] = useState<Tracking>(() => ({ placement, shown: trackPieces([], placement).shown, captured: [] }));
  let shown = tracking;
  if (tracking.placement !== placement) {
    shown = { placement, ...trackPieces(tracking.shown, placement) };
    setTracking(shown);
  }

  const pieceAt = (target: Square): Placement | undefined => placement.find((piece) => piece.square === target);
  const canControl = (piece: Placement | undefined): 'move' | 'premove' | null => {
    if (!piece) return null;
    if (movable === piece.color && premoves.length === 0) return 'move';
    if (premovable === piece.color) return 'premove';
    if (movable === piece.color) return 'premove';
    return null;
  };

  const chosenPiece = chosen ? pieceAt(chosen) : undefined;
  const selected = chosen && canControl(chosenPiece) ? chosen : null;
  const selectedPiece = selected ? chosenPiece : undefined;
  const selectedMode = canControl(selectedPiece);
  const legalTargets = useMemo(() => {
    if (!selected || !selectedPiece) return new Map<Square, { capture: boolean; promotion: boolean }>();
    if (selectedMode === 'move') {
      return new Map(legalMovesFrom(fen, selected).map((move) => [move.to, { capture: move.capture, promotion: move.promotion }]));
    }
    if (selectedMode === 'premove') {
      return new Map(
        premoveTargets(placement, selected).map((target) => [
          target,
          { capture: placement.some((piece) => piece.square === target), promotion: selectedPiece.type === 'p' && target[1] === LAST_RANK[selectedPiece.color] },
        ]),
      );
    }
    return new Map<Square, { capture: boolean; promotion: boolean }>();
  }, [fen, placement, selected, selectedPiece, selectedMode]);

  const finishMove = (from: Square, to: Square, mode: 'move' | 'premove', viaDrag: boolean): void => {
    const piece = pieceAt(from);
    const target = legalTargets.get(to);
    if (!piece || !target) return;
    setSelected(null);
    if (target.promotion && !(autoQueen || mode === 'premove')) {
      setPromotion({ fen, from, to, color: piece.color, premove: false });
      return;
    }
    const uci = `${from}${to}${target.promotion ? 'q' : ''}`;
    if (viaDrag) setInstant(shown.shown.find((item) => item.square === from)?.id ?? null);
    if (mode === 'move') callbacks.current.onMove(uci);
    else callbacks.current.onPremove(uci);
  };

  useLayoutEffect(() => {
    if (instant === null) return;
    const frame = requestAnimationFrame(() => {
      setInstant(null);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [instant]);

  const pointToSquare = (clientX: number, clientY: number): Square | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return squareAt(Math.floor(((clientX - rect.left) / rect.width) * 8), Math.floor(((clientY - rect.top) / rect.height) * 8), orientation);
  };

  const pieceWidth = square * pieces.scale;
  const pieceHeight = pieces.tall ? pieceWidth * 2 : square;

  const moveGhost = (clientX: number, clientY: number): void => {
    const rect = boardRef.current?.getBoundingClientRect();
    const ghost = ghostRef.current;
    if (!rect || !ghost) return;
    const touch = dragRef.current?.touch === true;
    const x = clientX - rect.left - pieceWidth / 2;
    const y = clientY - rect.top - (pieces.tall ? pieceHeight - pieceWidth * 0.2 : square / 2) - (touch ? square * 0.55 : 0);
    ghost.style.transform = `translate(${x}px, ${y}px) scale(${touch ? 1.45 : 1.08})`;
  };

  const cancelLongPress = (): void => {
    if (longPressRef.current !== null) window.clearTimeout(longPressRef.current);
    longPressRef.current = null;
  };

  const startAnnotation = (from: Square, kind: keyof typeof ARROW_COLORS): void => {
    const state = { from, to: from, color: ARROW_COLORS[kind] };
    annotateRef.current = state;
    setAnnotating(state);
  };

  const finishAnnotation = (kind: keyof typeof ARROW_COLORS): void => {
    const state = annotateRef.current;
    annotateRef.current = null;
    setAnnotating(null);
    if (!state) return;
    if (state.from === state.to) {
      const color = MARK_COLORS[kind];
      const next = marks.some((mark) => mark.square === state.from && mark.color === color)
        ? marks.filter((mark) => mark.square !== state.from)
        : [...marks.filter((mark) => mark.square !== state.from), { square: state.from, color }];
      setAnnotations({ fen, arrows: userArrows, marks: next });
      return;
    }
    const arrow = { from: state.from, to: state.to, color: state.color };
    const next = userArrows.some((item) => sameArrow(item, arrow) && item.color === arrow.color)
      ? userArrows.filter((item) => !sameArrow(item, arrow))
      : [...userArrows.filter((item) => !sameArrow(item, arrow)), arrow];
    setAnnotations({ fen, arrows: next, marks });
  };

  const activate = (target: Square): void => {
    if (selected && selected !== target && legalTargets.has(target) && selectedMode) {
      finishMove(selected, target, selectedMode, false);
      return;
    }
    const piece = pieceAt(target);
    if (piece && canControl(piece)) {
      setSelected(selected === target ? null : target);
      return;
    }
    if (selected && selectedMode === 'move') callbacks.current.onIllegal();
    setSelected(null);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (promotion || !keyboard) return;
    const current = cursor ?? selected ?? (orientation === 'w' ? 'e2' : 'e7');
    const { col, row } = squareCoords(current, orientation);
    let next: Square | null = current;
    if (event.key === 'ArrowUp') next = squareAt(col, row - 1, orientation);
    else if (event.key === 'ArrowDown') next = squareAt(col, row + 1, orientation);
    else if (event.key === 'ArrowLeft') next = squareAt(col - 1, row, orientation);
    else if (event.key === 'ArrowRight') next = squareAt(col + 1, row, orientation);
    else if (event.key === 'Enter' || event.key === ' ') activate(current);
    else if (event.key === 'Escape' && selected) setSelected(null);
    else return;
    event.preventDefault();
    event.stopPropagation();
    setCursor(next ?? current);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (keyboard) setKeyboard(false);
    if (promotion) return;
    const target = pointToSquare(event.clientX, event.clientY);
    if (!target) return;
    boardRef.current?.setPointerCapture(event.pointerId);
    if (event.button === 2) {
      event.preventDefault();
      if (premoves.length > 0) callbacks.current.onClearPremoves();
      setSelected(null);
      startAnnotation(target, modifierKind(event));
      return;
    }
    if (event.button !== 0) return;
    if (userArrows.length > 0 || marks.length > 0) setAnnotations({ fen, arrows: [], marks: [] });
    const piece = pieceAt(target);
    const mode = canControl(piece);
    if (selected && selected !== target && legalTargets.has(target) && selectedMode) {
      finishMove(selected, target, selectedMode, false);
      return;
    }
    if (piece && mode) {
      const wasSelected = selected === target;
      setSelected(target);
      dragRef.current = {
        from: target,
        piece,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        touch: event.pointerType !== 'mouse',
        active: false,
        wasSelected,
      };
    } else {
      if (selected && !legalTargets.has(target) && piece === undefined && premoves.length > 0) callbacks.current.onClearPremoves();
      setSelected(null);
    }
    if (event.pointerType !== 'mouse' && !(piece && mode)) {
      cancelLongPress();
      longPressRef.current = window.setTimeout(() => {
        longPressRef.current = null;
        const drag = dragRef.current;
        if (drag?.active) return;
        dragRef.current = null;
        setSelected(null);
        if (navigator.vibrate) navigator.vibrate(8);
        startAnnotation(target, 'plain');
      }, LONG_PRESS_MS);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (annotateRef.current) {
      const target = pointToSquare(event.clientX, event.clientY);
      if (target && target !== annotateRef.current.to) {
        annotateRef.current = { ...annotateRef.current, to: target };
        setAnnotating(annotateRef.current);
      }
      return;
    }
    const drag = dragRef.current;
    if (!drag && event.pointerType === 'mouse' && boardRef.current) {
      const target = pointToSquare(event.clientX, event.clientY);
      const cursor = target && canControl(pieceAt(target)) ? 'grab' : 'default';
      if (boardRef.current.style.cursor !== cursor) boardRef.current.style.cursor = cursor;
    }
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (!drag.active) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) return;
      cancelLongPress();
      drag.active = true;
      setDragging({ from: drag.from, piece: drag.piece });
    }
    moveGhost(event.clientX, event.clientY);
    const target = pointToSquare(event.clientX, event.clientY);
    setHover((current) => (current === target ? current : target));
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>): void => {
    cancelLongPress();
    if (annotateRef.current) {
      finishAnnotation(event.button === 2 ? modifierKind(event) : 'plain');
      return;
    }
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const target = pointToSquare(event.clientX, event.clientY);
    if (drag.active) {
      setDragging(null);
      setHover(null);
      const mode = canControl(drag.piece);
      if (target && target !== drag.from && legalTargets.has(target) && mode) {
        finishMove(drag.from, target, mode, true);
        return;
      }
      if (target && target !== drag.from) {
        setSelected(null);
        if (mode === 'move') callbacks.current.onIllegal();
      }
      return;
    }
    if (drag.wasSelected && target === drag.from) setSelected(null);
  };

  const handlePointerCancel = (): void => {
    cancelLongPress();
    dragRef.current = null;
    annotateRef.current = null;
    setAnnotating(null);
    setDragging(null);
    setHover(null);
  };

  const position = (target: Square): { left: number; top: number } => {
    const { col, row } = squareCoords(target, orientation);
    return { left: col * square, top: row * square };
  };

  const overlay = (target: Square, background: string, key: string, extra?: React.CSSProperties): React.ReactElement => {
    const { left, top } = position(target);
    return <div key={key} style={{ position: 'absolute', left, top, width: square, height: square, background, pointerEvents: 'none', ...extra }} />;
  };

  const lightCoordColor = theme.texture ? 'rgba(255, 238, 210, 0.92)' : theme.light;
  const darkCoordColor = theme.texture ? 'rgba(86, 44, 18, 0.9)' : theme.dark;
  const coordSize = Math.max(10, Math.round(square * 0.2));
  const isLight = (target: Square): boolean => (FILES.indexOf(target[0] ?? 'a') + Number(target[1])) % 2 === 0;

  const premoveSquares = premoves.flatMap((uci) => [uci.slice(0, 2) as Square, uci.slice(2, 4) as Square]);
  const cursorPiece = keyboard && cursor ? pieceAt(cursor) : undefined;
  const cursorText =
    keyboard && cursor
      ? `${cursor}, ${cursorPiece ? `${cursorPiece.color === 'w' ? 'white' : 'black'} ${PIECE_NAMES[cursorPiece.type]}` : 'empty'}${selected === cursor ? translate(', selected') : legalTargets.has(cursor) ? translate(', you can move here') : ''}`
      : '';
  const allArrows = [...props.arrows, ...userArrows, ...(annotating && annotating.from !== annotating.to ? [annotating] : [])];

  const pieceStyle = (piece: Placement, id: string, extra: React.CSSProperties): React.CSSProperties => {
    const { col, row } = squareCoords(piece.square, orientation);
    const x = col * square + (square - pieceWidth) / 2;
    const y = pieces.tall ? (row + 1) * square + square * 0.02 - pieceHeight : row * square;
    return {
      position: 'absolute',
      left: 0,
      top: 0,
      width: pieceWidth,
      height: pieceHeight,
      transform: `translate(${x}px, ${y}px)`,
      transition: instant === id ? 'none' : `transform ${ANIMATION_MS}ms cubic-bezier(0.25, 0.8, 0.35, 1), opacity ${ANIMATION_MS}ms ease`,
      backgroundImage: `url("${pieces.url(piece.color, piece.type)}")`,
      backgroundSize: 'contain',
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'center bottom',
      zIndex: 10 + row,
      pointerEvents: 'none',
      willChange: 'transform',
      ...extra,
    };
  };

  const squares: React.ReactElement[] = [];
  if (theme.texture) {
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const light = (row + col) % 2 === 0;
        const seed = (row * 8 + col) * 37;
        squares.push(
          <div
            key={`sq${row}${col}`}
            style={{
              position: 'absolute',
              left: col * square,
              top: row * square,
              width: square,
              height: square,
              backgroundImage: `url("${light ? theme.texture.light : theme.texture.dark}")`,
              backgroundSize: `${square * 4}px ${square * 4}px`,
              backgroundPosition: `${-((seed * 7) % (square * 4))}px ${-((seed * 13) % (square * 4))}px`,
            }}
          />,
        );
      }
    }
  }

  const promotionColumn = (() => {
    if (!promotion) return null;
    const { col, row } = squareCoords(promotion.to, orientation);
    const downward = row === 0;
    return (
      <div
        role="dialog"
        aria-label={translate('Choose a piece to promote to')}
        style={{ position: 'absolute', inset: 0, zIndex: 60, backgroundColor: 'rgba(0, 0, 0, 0.3)' }}
        onPointerDown={(event) => {
          event.stopPropagation();
          setPromotion(null);
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: col * square,
            top: downward ? 0 : (row - 3) * square - square * 0.5,
            width: square,
            display: 'flex',
            flexDirection: downward ? 'column' : 'column-reverse',
            borderRadius: 8,
            overflow: 'hidden',
            backgroundColor: '#ffffff',
          }}
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
        >
          {PROMOTION_PIECES.map((type) => (
            <button
              key={type}
              type="button"
              className="pg-chess-promo"
              aria-label={translate('Promote to {0}', { q: 'queen', n: 'knight', r: 'rook', b: 'bishop', k: 'king', p: 'pawn' }[type])}
              onClick={() => {
                const choice = promotion;
                setPromotion(null);
                const uci = `${choice.from}${choice.to}${type}`;
                if (choice.premove) callbacks.current.onPremove(uci);
                else callbacks.current.onMove(uci);
              }}
              style={{
                width: square,
                height: square,
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                backgroundColor: 'transparent',
                backgroundImage: `url("${pieces.url(promotion.color, type)}")`,
                backgroundSize: pieces.tall ? 'auto 92%' : '88%',
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'center',
              }}
            />
          ))}
          <button
            type="button"
            aria-label={translate('Cancel the promotion')}
            onClick={() => {
              setPromotion(null);
            }}
            style={{
              height: square * 0.5,
              border: 'none',
              backgroundColor: '#f1f1f1',
              color: '#8b8987',
              fontFamily: fontName.head,
              fontSize: Math.max(14, square * 0.26),
              cursor: 'pointer',
            }}
          >
            ×
          </button>
        </div>
      </div>
    );
  })();

  return (
    <div
      ref={boardRef}
      role="group"
      aria-label={translate('Chess board')}
      aria-roledescription={translate('chess board')}
      tabIndex={0}
      data-board-orientation={orientation}
      className="pg-chess-board"
      onKeyDown={handleKeyDown}
      onFocus={(event) => {
        if (event.target === event.currentTarget && event.currentTarget.matches(':focus-visible')) {
          setKeyboard(true);
          setCursor((current) => current ?? selected ?? (orientation === 'w' ? 'e2' : 'e7'));
        }
      }}
      onBlur={(event) => {
        if (event.target === event.currentTarget) setKeyboard(false);
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={() => {
        if (dragRef.current?.active) handlePointerCancel();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
      style={{
        position: 'relative',
        width: size,
        height: size,
        flex: 'none',
        borderRadius: 6,
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        cursor: dragging ? 'grabbing' : undefined,
        outline: 'none',
        background: theme.texture
          ? theme.dark
          : `repeating-conic-gradient(${theme.dark} 0% 25%, ${theme.light} 0% 50%) 0 0 / ${square * 2}px ${square * 2}px`,
      }}
    >
      <div style={{ position: 'absolute', inset: 0, borderRadius: 6, overflow: 'hidden' }}>
        {squares}
        {lastMove ? [overlay(lastMove.from, theme.highlight, 'lm-from'), overlay(lastMove.to, theme.highlight, 'lm-to')] : null}
        {selected && selectedMode ? overlay(selected, selectedMode === 'premove' ? PREMOVE_COLOR : theme.highlight, 'selected') : null}
        {premoveSquares.map((target, index) => overlay(target, PREMOVE_COLOR, `pm${index}`))}
        {marks.map((mark) => overlay(mark.square, mark.color, `mark-${mark.square}`))}
        {check ? overlay(check, CHECK_GLOW, 'check') : null}
        {coords
          ? Array.from({ length: 8 }, (_, index) => {
              const rankSquare = squareAt(0, index, orientation);
              const fileSquare = squareAt(index, 7, orientation);
              if (!rankSquare || !fileSquare) return null;
              const label: React.CSSProperties = {
                position: 'absolute',
                width: square,
                height: square,
                padding: `${square * 0.045}px ${square * 0.06}px`,
                boxSizing: 'border-box',
                display: 'flex',
                fontFamily: fontName.head,
                fontSize: coordSize,
                lineHeight: 1,
                pointerEvents: 'none',
              };
              return (
                <div key={`coord${index}`}>
                  <div style={{ ...label, left: 0, top: index * square, color: isLight(rankSquare) ? darkCoordColor : lightCoordColor }}>
                    {rankSquare[1]}
                  </div>
                  <div
                    style={{
                      ...label,
                      left: index * square,
                      top: 7 * square,
                      alignItems: 'flex-end',
                      justifyContent: 'flex-end',
                      color: isLight(fileSquare) ? darkCoordColor : lightCoordColor,
                    }}
                  >
                    {fileSquare[0]}
                  </div>
                </div>
              );
            })
          : null}
        {dragging && hover
          ? overlay(hover, 'transparent', 'hover', { border: `${Math.max(2, Math.round(square * 0.055))}px solid rgba(255, 255, 255, 0.72)`, boxSizing: 'border-box' })
          : null}
        {keyboard && cursor
          ? overlay(cursor, 'transparent', 'cursor', { border: `${Math.max(3, Math.round(square * 0.06))}px solid #3b82f6`, boxSizing: 'border-box', zIndex: 8 })
          : null}
        {showLegal
          ? [...legalTargets.entries()].map(([target, info]) => {
              const { left, top } = position(target);
              const occupied = info.capture;
              return (
                <div
                  key={`legal-${target}`}
                  style={{ position: 'absolute', left, top, width: square, height: square, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 9 }}
                >
                  {occupied ? (
                    <div
                      style={{
                        width: square,
                        height: square,
                        borderRadius: 999,
                        border: `${square * 0.085}px solid rgba(0, 0, 0, 0.14)`,
                        boxSizing: 'border-box',
                      }}
                    />
                  ) : (
                    <div style={{ width: square * 0.33, height: square * 0.33, borderRadius: 999, backgroundColor: 'rgba(0, 0, 0, 0.14)' }} />
                  )}
                </div>
              );
            })
          : null}
      </div>
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: props.dimmed ? 0 : 1, transition: 'opacity 160ms ease' }}>
        {shown.captured.map((piece) => (
          <div key={`cap-${piece.id}`} className="pg-chess-captured" style={pieceStyle(piece, piece.id, {})} />
        ))}
        {shown.shown.map((piece) => (
          <div
            key={piece.id}
            data-piece={`${piece.color}${piece.type}`}
            data-square={piece.square}
            style={pieceStyle(piece, piece.id, dragging?.from === piece.square ? { opacity: 0.3 } : {})}
          />
        ))}
      </div>
      {allArrows.length > 0 ? (
        <svg
          viewBox="0 0 8 8"
          width={size}
          height={size}
          style={{ position: 'absolute', inset: 0, zIndex: 40, pointerEvents: 'none', overflow: 'visible' }}
        >
          {allArrows.map((arrow, index) => (
            <ArrowShape key={`${arrow.from}${arrow.to}${index}`} arrow={arrow} orientation={orientation} />
          ))}
        </svg>
      ) : null}
      {props.badge
        ? (() => {
            const { left, top } = position(props.badge.square);
            return (
              <div
                style={{
                  position: 'absolute',
                  left: left + square * 0.66,
                  top: top - square * 0.14,
                  width: square * 0.48,
                  height: square * 0.48,
                  zIndex: 45,
                  pointerEvents: 'none',
                }}
              >
                {props.badge.node}
              </div>
            );
          })()
        : null}
      {dragging ? (
        <div
          ref={(element) => {
            ghostRef.current = element;
            const drag = dragRef.current;
            if (element && drag) moveGhost(drag.lastX, drag.lastY);
          }}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: pieceWidth,
            height: pieceHeight,
            zIndex: 50,
            pointerEvents: 'none',
            backgroundImage: `url("${pieces.url(dragging.piece.color, dragging.piece.type)}")`,
            backgroundSize: 'contain',
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'center bottom',
            transform: 'translate(-9999px, -9999px)',
          }}
        />
      ) : null}
      {promotionColumn}
      <span aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>
        {cursorText}
      </span>
    </div>
  );
}

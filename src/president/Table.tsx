import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { fontName } from '@stage-labs/kit/tokens';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Participant } from '../meet/types';
import { Card, CARD_RATIO } from './Card';
import { fanSlots, type Layout, type Point } from './layout';
import { PillButton, RoleBadge, SeatAvatar, useLook } from './parts';
import { comboName, illegalReason, roleAt, roleName, sameValue, sortHand, valueLabel, valueOf, type Role, type TrickPlay } from './rules';
import type { GameRecord } from './state';
import type { PresidentTable } from './useTable';
import { giftOpen } from './useTable';

const SWEEP_SHOW_MS = 900;
const SWEEP_MS = 760;
const TABLE_ART = './poker/table.webp';
const PLATE = 'rgba(12,14,17,0.78)';
const plateBorder = (dark: boolean): string => (dark ? '1px solid rgba(255,255,255,0.16)' : 'none');

function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  value = Math.imul(value ^ (value >>> 13), 0x5bd1e995);
  return (value ^ (value >>> 15)) >>> 0;
}

function scatter(key: string, size: number): { dx: number; dy: number; rotate: number } {
  const value = hash(key);
  return { dx: ((value % 21) - 10) * size * 0.014, dy: (((value >>> 5) % 15) - 7) * size * 0.012, rotate: ((value >>> 10) % 33) - 16 };
}

function offsetVars(from: Point, to: Point, extra: Record<string, string> = {}): React.CSSProperties {
  return { ['--pr-dx' as string]: `${from.x - to.x}px`, ['--pr-dy' as string]: `${from.y - to.y}px`, ...extra };
}

export function nameOf(game: GameRecord, seat: number, mySeat: number): string {
  if (seat === mySeat) return translate('You');
  return game.seats[seat]?.nm ?? translate('Player');
}

function TurnRing({ start, now, seconds, size }: { start: number; now: number; seconds: number; size: number }): React.ReactElement {
  const radius = size / 2 - 3;
  const circumference = 2 * Math.PI * radius;
  const offset = Math.max(0, (now - start) / 1000);
  return (
    <svg aria-hidden width={size} height={size} style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -size / 2, marginTop: -size / 2, transform: 'rotate(-90deg)', pointerEvents: 'none' }}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth={5} />
      <circle
        key={start}
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#45d483"
        strokeWidth={5}
        strokeLinecap="round"
        strokeDasharray={circumference}
        style={{ ['--pr-c' as string]: `${circumference}`, animation: `pr-ring ${seconds}s linear ${-offset}s forwards, pr-ring-color ${seconds}s linear ${-offset}s forwards` }}
      />
    </svg>
  );
}

interface SeatProps {
  seat: number;
  at: Point;
  inward: Point;
  layout: Layout;
  name: string;
  info: GameRecord['seats'][number];
  person: Participant | null;
  count: number;
  role: Role | null;
  names: GameRecord['cfg']['names'];
  turn: boolean;
  turnStart: number | null;
  now: number;
  timer: number;
  passed: boolean;
  place: number;
  status: ReturnType<PresidentTable['status']>;
  isMe: boolean;
  showBacks: boolean;
  dark: boolean;
}

const SeatSpot = memo(function SeatSpot({ seat, at, inward, layout, name, info, person, count, role, names, turn, turnStart, now, timer, passed, place, status, isMe, showBacks, dark }: SeatProps): React.ReactElement {
  useLanguage();
  const size = layout.avatar;
  const small = size <= 32;
  const backs = Math.min(count, small ? 4 : 6);
  const backWidth = layout.smallCard;
  const vertical = Math.abs(inward.y) > Math.abs(inward.x) * 1.4;
  const fanReach = size * 0.5 + backWidth * 0.9;
  const fanAt = vertical ? { x: size * 0.5 + backWidth * (0.55 + backs * 0.14), y: inward.y * size * 0.12 } : { x: inward.x * fanReach, y: inward.y * fanReach };
  const statusText = status === 'auto' ? translate('Bot playing') : status === 'away' ? translate('Away') : status === 'stalled' ? (info.bot ? translate('Waiting') : translate('Disconnected')) : null;
  const described = [isMe ? `${info.nm} (you)` : info.nm, info.bot ? translate('computer player') : null, role ? roleName(role, names) : null, `${count} ${count === 1 ? translate('card') : translate('cards')}`, passed ? 'passed' : null, turn ? translate('to play') : null, statusText?.toLowerCase() ?? null, place > 0 ? `finished ${place}` : null].filter(Boolean);
  return (
    <div
      data-seat={seat}
      role="group"
      aria-label={described.join(', ')}
      style={{ position: 'absolute', left: at.x, top: at.y, width: 0, height: 0, zIndex: turn ? 8 : 6 }}
    >
      {showBacks && backs > 0 ? (
        <div aria-hidden style={{ position: 'absolute', left: fanAt.x, top: fanAt.y, transform: 'translate(-50%, -50%)', display: 'flex', pointerEvents: 'none' }}>
          {Array.from({ length: backs }, (_, index) => (
            <div key={index} style={{ marginLeft: index === 0 ? 0 : -backWidth * 0.72, transform: `rotate(${(index - (backs - 1) / 2) * 7}deg)` }}>
              <Card card={null} width={backWidth} />
            </div>
          ))}
        </div>
      ) : null}
      <div style={{ position: 'absolute', left: -size / 2, top: -size / 2, width: size, height: size, opacity: status === 'away' || status === 'stalled' ? 0.55 : 1, transition: 'opacity 240ms ease' }}>
        {turn && turnStart !== null ? <TurnRing start={turnStart} now={now} seconds={timer} size={size + (small ? 10 : 14)} /> : null}
        <div className={turn ? 'pr-glow' : undefined} style={{ position: 'absolute', inset: 0, borderRadius: 999, border: `2px solid ${turn ? '#f2c14e' : place > 0 ? '#45d483' : 'rgba(255,255,255,0.28)'}`, boxSizing: 'border-box', overflow: 'hidden' }}>
          <SeatAvatar person={person} name={info.nm} color={info.co} avatar={info.av} bot={info.bot} size={size} />
        </div>
        {place > 0 ? (
          <span
            className="pr-pop"
            style={{ position: 'absolute', right: -6, bottom: -4, minWidth: 20, height: 20, padding: '0 5px', boxSizing: 'border-box', borderRadius: 999, backgroundColor: '#45d483', color: '#062312', fontFamily: fontName.head, fontSize: 12, lineHeight: '20px', textAlign: 'center' }}
          >
            {place}
          </span>
        ) : null}
        {role ? (
          <div style={{ position: 'absolute', left: '50%', top: -6, transform: 'translate(-50%, -100%)' }}>
            <RoleBadge role={role} names={names} small />
          </div>
        ) : null}
        {passed && !turn ? (
          <span style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', pointerEvents: 'none' }}>
            <span className="pr-pop" style={{ display: 'block', padding: '0 9px', borderRadius: 999, backgroundColor: 'rgba(12,14,17,0.82)', color: '#ffffff', fontFamily: fontName.head, fontSize: small ? 11 : 13, lineHeight: small ? '18px' : '22px', whiteSpace: 'nowrap' }}>
              {translate('Pass')}
            </span>
          </span>
        ) : null}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: size / 2 + 4,
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: small ? '1px 8px' : '3px 10px',
          borderRadius: 10,
          backgroundColor: PLATE,
          border: plateBorder(dark),
          color: '#ffffff',
          whiteSpace: 'nowrap',
          maxWidth: small ? 92 : 130,
        }}
      >
        <span style={{ fontFamily: fontName.head, fontSize: small ? 12 : 14, lineHeight: small ? '16px' : '18px', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{name}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: small ? 11 : 12, lineHeight: small ? '14px' : '16px', color: 'rgba(255,255,255,0.72)' }}>
          {statusText ?? (count === 0 ? translate('Out') : `${count} ${count === 1 ? translate('card') : translate('cards')}`)}
        </span>
      </div>
    </div>
  );
});

function PlayGroup({ play, size, at, from, animate, sweepTo, rotateKey }: { play: TrickPlay; size: number; at: Point; from: Point; animate: boolean; sweepTo: Point | null; rotateKey: string }): React.ReactElement {
  const { dx, dy, rotate } = scatter(rotateKey, size);
  const center = { x: at.x + dx, y: at.y + dy };
  const spread = size * 0.3;
  const width = size + spread * (play.c.length - 1);
  const inner = (
    <div style={{ position: 'relative', width, height: size * CARD_RATIO, transform: `rotate(${rotate}deg)` }}>
      {play.c.map((card, index) => (
        <div key={card} style={{ position: 'absolute', left: index * spread, top: 0, transform: `rotate(${(index - (play.c.length - 1) / 2) * 4}deg)` }}>
          <Card card={card} width={size} />
        </div>
      ))}
    </div>
  );
  return (
    <div style={{ position: 'absolute', left: center.x - width / 2, top: center.y - (size * CARD_RATIO) / 2, pointerEvents: 'none' }}>
      {sweepTo ? (
        <div className="pr-sweep" style={offsetVars(sweepTo, center, { ['--pr-r1' as string]: `${rotate > 0 ? 24 : -24}deg`, animationDelay: `${SWEEP_SHOW_MS}ms` })}>
          {inner}
        </div>
      ) : animate ? (
        <div className="pr-throw" style={offsetVars(from, center, { ['--pr-r0' as string]: `${rotate > 0 ? -40 : 40}deg` })}>
          {inner}
        </div>
      ) : (
        inner
      )}
    </div>
  );
}

function useSweep(t: PresidentTable): { plays: TrickPlay[]; to: number; key: string } | null {
  const r = t.flow?.r ?? null;
  const prev = t.flow?.prev ?? null;
  const key = r && r.closed && prev ? `${t.flow?.h ?? ''}:${r.tricks}` : '';
  const [active, setActive] = useState<string>('');
  useEffect(() => {
    if (!key) return;
    const start = setTimeout(() => {
      setActive(key);
    }, 0);
    const stop = setTimeout(() => {
      setActive((current) => (current === key ? `${key}:done` : current));
    }, SWEEP_SHOW_MS + SWEEP_MS);
    return () => {
      clearTimeout(start);
      clearTimeout(stop);
    };
  }, [key]);
  if (!key || active !== key || !r?.closed || !prev) return null;
  return { plays: prev.filter((play) => play.c.length > 0), to: r.closed.s, key };
}

function trickLine(t: PresidentTable, game: GameRecord): string {
  const r = t.flow?.r;
  if (!r) return '';
  const top = r.trick.top;
  if (r.done) return '';
  if (!top) {
    const lead = r.turn === t.mySeat ? translate('your lead') : translate('{0} leads', nameOf(game, r.turn, t.mySeat));
    const why = r.closed?.why === 'two' ? translate('{0} closes the trick', r.rev ? 'A 3' : 'A 2') : r.closed?.why === 'four' ? translate('Four of a kind closes the trick') : r.closed ? translate('Everyone passed') : '';
    return why ? `${why}, ${lead}` : `${lead.charAt(0).toUpperCase()}${lead.slice(1)}`;
  }
  const combo = comboName(top.v, top.n);
  const base = `${combo.charAt(0).toUpperCase()}${combo.slice(1)}`;
  return r.trick.lock !== null ? translate('{0}, {1} ou rien', base, valueLabel(r.trick.lock)) : base;
}

export interface HandProps {
  cards: number[];
  selected: readonly number[];
  received: readonly number[];
  layout: Layout;
  canPlay: boolean;
  dealKey: string;
  onTap: (card: number) => void;
  onDragPlay: (card: number) => void;
}

export function Hand({ cards, selected, received, layout, canPlay, dealKey, onTap, onDragPlay }: HandProps): React.ReactElement {
  useLanguage();
  const width = layout.handCard;
  const starts = cards.map((card, index) => index === 0 || valueOf(cards[index - 1] ?? 0) !== valueOf(card));
  const slots = fanSlots(cards.length, width, layout.handWidth, starts);
  const drag = useRef<{ card: number; x: number; y: number; moved: boolean; id: number } | null>(null);
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);
  const centerX = layout.controlsSide ? (layout.width - 200) / 2 + 8 : layout.width / 2;
  const baseY = layout.handTop + Math.round(width * 0.22);
  const lift = Math.round(width * 0.22);
  const dragged = offset !== null;
  return (
    <div role="group" aria-label={translate('Your hand, {0} {1}', cards.length, cards.length === 1 ? translate('card') : translate('cards'))} style={{ position: 'absolute', left: 0, right: 0, top: layout.handTop, bottom: 0, zIndex: 20, pointerEvents: 'none' }}>
      {cards.map((card, index) => {
        const slot = slots[index] ?? { x: 0, y: 0, rotate: 0 };
        const isSelected = selected.includes(card);
        const moving = dragged && isSelected;
        const x = centerX + slot.x - width / 2 + (moving ? (offset?.x ?? 0) : 0);
        const y = baseY - layout.handTop + slot.y - (isSelected ? lift : 0) + (moving ? (offset?.y ?? 0) : 0);
        return (
          <div
            key={`${dealKey}:${card}`}
            className="pr-deal"
            style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', animationDelay: `${index * 45}ms`, ...offsetVars({ x: layout.center.x, y: layout.center.y - layout.handTop }, { x: centerX + slot.x, y: baseY - layout.handTop }), zIndex: moving ? 100 + index : index }}
          >
            <button
              type="button"
              className="pr-card"
              data-playable={canPlay ? 'true' : 'false'}
              aria-label={translate('{0} of {1}{2}', valueLabel(valueOf(card)), ['spades', 'hearts', 'diamonds', 'clubs'][Math.floor(card / 13)] ?? '', isSelected ? translate(', selected') : '')}
              aria-pressed={isSelected}
              onPointerDown={(event) => {
                drag.current = { card, x: event.clientX, y: event.clientY, moved: false, id: event.pointerId };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const current = drag.current;
                if (!current || current.id !== event.pointerId) return;
                const dx = event.clientX - current.x;
                const dy = event.clientY - current.y;
                if (!current.moved && Math.hypot(dx, dy) < 8) return;
                if (!current.moved) {
                  current.moved = true;
                  if (!selected.includes(current.card)) onTap(current.card);
                }
                setOffset({ x: dx, y: Math.min(0, dy) });
              }}
              onPointerUp={(event) => {
                const current = drag.current;
                drag.current = null;
                if (!current || current.id !== event.pointerId) return;
                const dy = event.clientY - current.y;
                setOffset(null);
                if (!current.moved) onTap(current.card);
                else if (dy < -width * 0.9) onDragPlay(current.card);
              }}
              onPointerCancel={() => {
                drag.current = null;
                setOffset(null);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onTap(card);
              }}
              style={{
                all: 'unset',
                display: 'block',
                pointerEvents: 'auto',
                cursor: 'pointer',
                touchAction: 'none',
                transform: `translate(${x}px, ${y}px) rotate(${slot.rotate}deg)`,
                transformOrigin: '50% 120%',
                transition: moving ? 'none' : 'transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
            >
              <Card card={card} width={width} selected={isSelected} glow={received.includes(card) && !isSelected} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export interface TableProps {
  t: PresidentTable;
  layout: Layout;
  personFor: (seat: number) => Participant | null;
}

export function TableView({ t, layout, personFor }: TableProps): React.ReactElement | null {
  useLanguage();
  const { game, flow } = t;
  const look = useLook();
  const [loaded, setLoaded] = useState(false);
  const [selection, setSelection] = useState<{ key: string; cards: number[] }>({ key: '', cards: [] });
  const r = flow?.r ?? null;
  const sweep = useSweep(t);
  const ended = flow?.ph === 'end';
  const roles = useMemo(() => {
    const n = t.round?.n ?? 0;
    const last = t.results.filter((row) => (ended ? row.n === n : row.n < n)).at(-1);
    const map = new Map<number, Role>();
    if (!game || !last) return map;
    last.order.forEach((seat, position) => map.set(seat, roleAt(position, game.seats.length)));
    return map;
  }, [ended, game, t.results, t.round?.n]);

  const selectKey = `${flow?.h ?? ''}:${flow?.ph ?? ''}:${t.myGift ? 'gift' : 'play'}`;
  const handSet = useMemo(() => new Set(t.hand), [t.hand]);
  const selected = selection.key === selectKey ? selection.cards.filter((card) => handSet.has(card)) : [];

  if (!game || !flow) return null;
  const giving = t.myGift !== null && !t.myGift.best;
  const top = r?.trick.top ?? null;
  const legal = r && t.myTurn && selected.length > 0 ? illegalReason(r, t.mySeat, selected) : translate('Pick cards');
  const playing = flow.ph === 'play' && r !== null && !r.done;
  const seatPoint = (seat: number): Point => (seat === t.mySeat ? { x: layout.width / 2, y: layout.handTop + layout.handCard * 0.6 } : (layout.seats[seat] ?? layout.center));

  const tap = (card: number): void => {
    const current = selected;
    if (giving) {
      const need = t.myGift?.n ?? 1;
      const next = current.includes(card) ? current.filter((item) => item !== card) : [...current, card].slice(-need);
      setSelection({ key: selectKey, cards: next });
      return;
    }
    const value = valueOf(card);
    if (current.includes(card)) {
      setSelection({ key: selectKey, cards: top ? [] : current.filter((item) => item !== card) });
      return;
    }
    const base = current.filter((item) => valueOf(item) === value);
    const need = top?.n ?? 0;
    if (need > 0 && t.mySeat !== -1) {
      const same = sortHand(t.hand.filter((item) => valueOf(item) === value));
      const pick = same.includes(card) ? [card, ...same.filter((item) => item !== card)].slice(0, need) : [card];
      setSelection({ key: selectKey, cards: pick });
      return;
    }
    setSelection({ key: selectKey, cards: [...base, card] });
  };

  const playSelected = (cards: number[]): void => {
    if (!r || !t.myTurn || illegalReason(r, t.mySeat, cards) !== null) return;
    t.play(cards);
    setSelection({ key: selectKey, cards: [] });
  };

  const dragPlay = (card: number): void => {
    if (giving) return;
    const cards = selected.includes(card) ? selected : [card];
    playSelected(cards);
  };

  const timer = game.cfg.timer;
  const turnSeat = playing ? (r?.turn ?? -1) : -1;
  const passedSeats = new Set<number>();
  if (r) {
    const plays = r.trick.plays;
    const lastPlay = plays.map((play) => play.c.length > 0).lastIndexOf(true);
    for (const play of plays.slice(lastPlay + 1)) if (play.c.length === 0) passedSeats.add(play.s);
  }
  const places = new Map<number, number>();
  (r?.out ?? []).forEach((seat, index) => places.set(seat, index + 1));
  const trickPlays = r ? r.trick.plays.filter((play) => play.c.length > 0) : [];
  const shownPlays = trickPlays.slice(-5);
  const lastIndex = trickPlays.length - 1;
  const tableImage = layout.portrait
    ? { left: layout.table.x + (layout.table.width - layout.table.height) / 2, top: layout.table.y + (layout.table.height - layout.table.width) / 2, width: layout.table.height, height: layout.table.width }
    : { left: layout.table.x, top: layout.table.y, width: layout.table.width, height: layout.table.height };
  const line = playing ? trickLine(t, game) : '';
  const locked = r?.trick.lock !== null && r?.trick.lock !== undefined;
  const lineInColumn = layout.controlsSide && t.mySeat >= 0;
  const swapLines = flow.ph === 'swap' ? flow.sw : [];
  const dock: Dock | null =
    swapLines.length === 0 || t.mySeat < 0
      ? null
      : layout.controlsSide
        ? { left: layout.width - 12 - 90, top: layout.controlsY - 35 - 8, width: 180, columns: 1 }
        : layout.narrow
          ? { left: layout.width / 2, top: layout.controlsY - 18 - 8, width: Math.min(layout.width - 24, 340), columns: 2 }
          : null;
  const dealing = flow.ph === 'deal' || (flow.ph !== 'end' && t.mySeat >= 0 && !t.handReady);
  const status = (() => {
    if (flow.ph === 'deal') return translate('Shuffling the locked deck');
    if (t.myGift?.best) return translate('Your {0} to {1}', t.myGift.n === 1 ? translate('best card goes') : translate('{0} best cards go', t.myGift.n), nameOf(game, t.myGift.to, t.mySeat));
    if (giving && t.myGift) return translate('Pick {0} to give to {1}', t.myGift.n === 1 ? translate('a card') : translate('{0} cards', t.myGift.n), nameOf(game, t.myGift.to, t.mySeat));
    if (flow.ph === 'swap') return translate('Card exchange');
    if (!r || r.done) return '';
    if (t.myTurn) return top ? (legal && legal !== 'Pick cards' ? legal : translate('Your turn')) : translate('Your lead');
    if (t.mySeat >= 0 && (r.left[t.mySeat] ?? 0) === 0) return translate('You are out, well played');
    return `${nameOf(game, r.turn, t.mySeat)} ${r.turn === t.mySeat ? 'play' : translate('is playing')}`;
  })();

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {!loaded ? (
        <div
          className="pg-skeleton"
          style={{ position: 'absolute', left: layout.table.x + layout.table.width * 0.02, top: layout.table.y + layout.table.height * 0.03, width: layout.table.width * 0.96, height: layout.table.height * 0.94, borderRadius: Math.min(layout.table.width, layout.table.height) * 0.48, backgroundColor: 'rgba(120,120,120,0.25)' }}
        />
      ) : null}
      <img
        src={TABLE_ART}
        alt=""
        draggable={false}
        onLoad={() => {
          setLoaded(true);
        }}
        style={{ position: 'absolute', ...tableImage, objectFit: 'fill', transform: layout.portrait ? 'rotate(90deg)' : undefined, opacity: loaded ? 1 : 0, transition: 'opacity 260ms ease', userSelect: 'none', pointerEvents: 'none' }}
      />
      {loaded ? (
        <>
          {r?.rev ? (
            <div style={{ position: 'absolute', left: layout.center.x, top: layout.center.y - layout.pileCard * CARD_RATIO * 0.5 - 30, transform: 'translate(-50%, -50%)', padding: '2px 10px', borderRadius: 999, backgroundColor: '#e5484d', color: '#ffffff', fontFamily: fontName.head, fontSize: 13, lineHeight: '20px', zIndex: 3 }}>
              {translate('Révolution: 3 is the best card')}
            </div>
          ) : null}
          {dealing ? (
            <div aria-hidden style={{ position: 'absolute', left: layout.center.x, top: layout.center.y, transform: 'translate(-50%, -50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, zIndex: 2 }}>
              <div style={{ position: 'relative', width: layout.pileCard, height: layout.pileCard * CARD_RATIO }}>
                {[0, 1, 2].map((index) => (
                  <div key={index} className="pr-riffle" style={{ position: 'absolute', left: 0, top: -index * 2, animationDelay: `${index * 160}ms` }}>
                    <Card card={null} width={layout.pileCard} />
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {Array.from({ length: t.dealProgress.total }, (_, index) => (
                  <span key={index} style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: index < t.dealProgress.done ? '#f4c95d' : 'rgba(255,255,255,0.3)', transition: 'background-color 200ms ease' }} />
                ))}
              </div>
            </div>
          ) : null}
          <div style={{ position: 'absolute', inset: 0, zIndex: 3, pointerEvents: 'none' }}>
            {sweep
              ? sweep.plays.map((play, index) => (
                  <PlayGroup key={`${sweep.key}:${index}`} play={play} size={layout.pileCard} at={layout.center} from={seatPoint(play.s)} animate={false} sweepTo={seatPoint(sweep.to)} rotateKey={`${sweep.key}:${index}`} />
                ))
              : null}
            {shownPlays.map((play, index) => {
              const realIndex = trickPlays.length - shownPlays.length + index;
              const key = `${flow.h}:${r?.tricks ?? 0}:${realIndex}`;
              return <PlayGroup key={key} play={play} size={layout.pileCard} at={layout.center} from={seatPoint(play.s)} animate={realIndex === lastIndex} sweepTo={null} rotateKey={key} />;
            })}
          </div>
          {line && !lineInColumn ? (
            <div
              key={line}
              className="pr-fade"
              style={{ position: 'absolute', ...(layout.short ? { left: layout.center.x + layout.pileCard * 0.9, top: layout.center.y, transform: 'translate(0, -50%)' } : { left: layout.center.x, top: layout.center.y + layout.pileCard * CARD_RATIO * 0.5 + 22, transform: 'translate(-50%, -50%)' }), padding: '2px 12px', borderRadius: layout.narrow || layout.short ? 12 : 999, backgroundColor: locked ? '#f2c14e' : 'rgba(8,10,12,0.66)', color: locked ? '#2a1d00' : '#ffffff', fontFamily: fontName.head, fontSize: layout.short ? 12 : 14, lineHeight: layout.short ? '18px' : '20px', textAlign: 'center', whiteSpace: layout.narrow || layout.short ? 'normal' : 'nowrap', width: layout.narrow || layout.short ? 'max-content' : undefined, maxWidth: layout.narrow ? Math.round(layout.table.width * 0.62) : layout.short ? Math.round(layout.table.width * 0.3) : undefined, boxSizing: 'border-box', zIndex: 7 }}
            >
              {line}
            </div>
          ) : null}
          {swapLines.length > 0 ? <SwapPanel t={t} game={game} layout={layout} dock={dock} dark={look.dark} /> : null}
          {game.seats.map((info, seat) =>
            seat === t.mySeat ? null : (
              <SeatSpot
                key={seat}
                seat={seat}
                at={layout.seats[seat] ?? layout.center}
                inward={layout.inward[seat] ?? { x: 0, y: 1 }}
                layout={layout}
                name={nameOf(game, seat, t.mySeat)}
                info={info}
                person={personFor(seat)}
                count={t.counts[seat] ?? 0}
                role={roles.get(seat) ?? null}
                names={game.cfg.names}
                turn={turnSeat === seat}
                turnStart={t.turnStart}
                now={turnSeat === seat ? t.now : 0}
                timer={timer}
                passed={passedSeats.has(seat)}
                place={places.get(seat) ?? 0}
                status={t.status(seat)}
                isMe={false}
                showBacks={flow.ph !== 'deal'}
                dark={look.dark}
              />
            ),
          )}
          {t.mySeat >= 0 && dock?.columns !== 2 ? (
            <MySpot
              t={t}
              dark={look.dark}
              layout={layout}
              person={personFor(t.mySeat)}
              role={roles.get(t.mySeat) ?? null}
              turn={turnSeat === t.mySeat}
              timer={timer}
              passed={passedSeats.has(t.mySeat)}
              place={places.get(t.mySeat) ?? 0}
            />
          ) : null}
          {t.mySeat < 0 ? (
            <div style={{ position: 'absolute', left: layout.width / 2, bottom: layout.short ? 8 : 16, transform: 'translateX(-50%)', padding: '6px 14px', borderRadius: 999, backgroundColor: PLATE, border: plateBorder(look.dark), color: '#ffffff', fontFamily: fontName.sans, fontSize: 14, whiteSpace: 'nowrap', zIndex: 20 }}>
              {t.benched ? translate('You left this game. A bot plays your cards.') : translate('You are watching. Hands stay hidden.')}
            </div>
          ) : null}
        </>
      ) : null}
      {t.mySeat >= 0 && t.handReady && flow.ph !== 'end' ? (
        <Hand
          cards={t.hand}
          selected={selected}
          received={flow.ph === 'swap' || (r?.tricks ?? 0) === 0 ? t.received : []}
          layout={layout}
          canPlay={t.myTurn || giving}
          dealKey={flow.h}
          onTap={tap}
          onDragPlay={dragPlay}
        />
      ) : null}
      {t.mySeat >= 0 && flow.ph !== 'end' ? (
        <div
          style={{
            position: 'absolute',
            zIndex: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            ...(layout.controlsSide
              ? { right: 12, top: layout.controlsY, transform: 'translateY(-50%)', flexDirection: 'column', alignItems: 'stretch', width: 180 }
              : { left: '50%', top: layout.controlsY, transform: 'translate(-50%, -50%)' }),
          }}
        >
          {line && lineInColumn ? (
            <span
              key={line}
              className="pr-fade"
              style={{ padding: '4px 12px', borderRadius: 12, backgroundColor: locked ? '#f2c14e' : withAlpha(look.text, 0.08), color: locked ? '#2a1d00' : look.text, fontFamily: fontName.head, fontSize: 13, lineHeight: '17px', textAlign: 'center' }}
            >
              {line}
            </span>
          ) : null}
          {status ? (
            <span
              className={t.myTurn ? 'pr-pulse' : undefined}
              style={{ padding: '0 12px', height: layout.short ? 30 : 36, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: t.myTurn || giving ? '#f2c14e' : withAlpha(look.text, 0.08), color: t.myTurn || giving ? '#2a1d00' : look.text, fontFamily: fontName.head, fontSize: layout.short ? 13 : 15, whiteSpace: 'nowrap' }}
            >
              {status}
            </span>
          ) : null}
          {giving && t.myGift ? (
            <PillButton
              label={selected.length === t.myGift.n ? translate('Give {0}', selected.length === 1 ? translate('this card') : translate('these {0}', selected.length)) : translate('Give')}
              tone="gold"
              size={layout.short ? 'sm' : 'md'}
              disabled={selected.length !== t.myGift.n}
              onPress={() => {
                t.give(selected);
                setSelection({ key: selectKey, cards: [] });
              }}
            />
          ) : null}
          {t.myTurn && top ? (
            <PillButton
              label={translate('Pass')}
              tone="secondary"
              size={layout.short ? 'sm' : 'md'}
              onPress={() => {
                t.pass();
                setSelection({ key: selectKey, cards: [] });
              }}
            />
          ) : null}
          {t.myTurn ? (
            <PillButton
              label={legal === null ? translate('Play {0}', comboName(sameValue(selected) ?? 0, selected.length)) : translate('Play')}
              tone="primary"
              size={layout.short ? 'sm' : 'md'}
              disabled={legal !== null}
              onPress={() => {
                playSelected(selected);
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function MySpot({ t, dark, layout, person, role, turn, timer, passed, place }: { t: PresidentTable; dark: boolean; layout: Layout; person: Participant | null; role: Role | null; turn: boolean; timer: number; passed: boolean; place: number }): React.ReactElement | null {
  useLanguage();
  const game = t.game;
  if (!game) return null;
  const info = game.seats[t.mySeat];
  if (!info) return null;
  const size = 32;
  return (
    <div style={{ position: 'absolute', left: layout.me.x, top: layout.me.y, transform: 'translate(-50%, -50%)', display: 'flex', alignItems: 'center', gap: 8, padding: '4px 12px 4px 4px', borderRadius: 999, backgroundColor: PLATE, border: plateBorder(dark), zIndex: 7 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        {turn && t.turnStart !== null ? <TurnRing start={t.turnStart} now={t.now} seconds={timer} size={size + 10} /> : null}
        <div style={{ position: 'absolute', inset: 0, borderRadius: 999, overflow: 'hidden', border: `2px solid ${turn ? '#f2c14e' : place > 0 ? '#45d483' : 'rgba(255,255,255,0.28)'}`, boxSizing: 'border-box' }}>
          <SeatAvatar person={person} name={info.nm} color={info.co} avatar={info.av} bot={false} size={size} video={false} />
        </div>
      </div>
      <span style={{ fontFamily: fontName.head, fontSize: 14, color: '#ffffff', whiteSpace: 'nowrap' }}>{place > 0 ? translate('You finished {0}{1}', place, place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th') : passed ? translate('You passed') : translate('You')}</span>
      {role ? <RoleBadge role={role} names={game.cfg.names} small /> : null}
    </div>
  );
}

interface Dock {
  left: number;
  top: number;
  width: number;
  columns: 1 | 2;
}

function SwapPanel({ t, game, layout, dock, dark }: { t: PresidentTable; game: GameRecord; layout: Layout; dock: Dock | null; dark: boolean }): React.ReactElement | null {
  useLanguage();
  const flow = t.flow;
  if (!flow) return null;
  const names = game.cfg.names;
  const order = t.results.at(-1)?.order ?? [];
  const roleOf = (seat: number): Role => roleAt(order.indexOf(seat), game.seats.length);
  const flights = flow.sw.flatMap((gift, index) => (gift.p && gift.p.length > 0 ? [{ gift, index }] : []));
  return (
    <>
      <div
        style={{
          position: 'absolute',
          zIndex: 9,
          ...(dock
            ? { left: dock.left, top: dock.top, transform: 'translate(-50%, -100%)' }
            : { left: layout.center.x, top: layout.center.y - (layout.narrow ? 14 : 0), transform: 'translate(-50%, -50%)' }),
        }}
      >
      <div
        className="pr-rise"
        role="status"
        aria-label={translate('Card exchange')}
        style={{ width: dock ? dock.width : Math.min(layout.table.width * (layout.narrow ? 0.8 : layout.portrait ? 0.84 : layout.short ? 0.7 : 0.66), layout.narrow ? 220 : 380), boxSizing: 'border-box', ...(dock?.columns === 2 ? { display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 12, rowGap: 4 } : { display: 'flex', flexDirection: 'column', gap: layout.narrow || dock ? 4 : 6 }), padding: layout.short || layout.narrow ? '8px 12px' : '12px 16px', borderRadius: 16, backgroundColor: 'rgba(12,14,17,0.84)', border: plateBorder(dark), color: '#ffffff' }}
      >
        {dock ? null : <span style={{ fontFamily: fontName.head, fontSize: layout.short || layout.narrow ? 14 : 16 }}>{translate('Card exchange')}</span>}
        {flow.sw.map((gift, index) => {
          const done = gift.p !== null;
          const waiting = !done && giftOpen(flow, gift);
          const skipped = done && gift.p?.length === 0 ? translate(', skipped') : '';
          const to = gift.to === t.mySeat ? 'you' : nameOf(game, gift.to, t.mySeat);
          const what = gift.best ? (gift.n === 1 ? translate('best card') : translate('{0} best', gift.n)) : gift.n === 1 ? translate('any card') : translate('any {0}', gift.n);
          return (
            <div key={index} style={{ display: 'flex', alignItems: 'center', gap: dock ? 6 : 8, minWidth: 0, opacity: done || waiting ? 1 : 0.55, fontFamily: fontName.sans, fontSize: layout.short || layout.narrow ? 12 : 14, lineHeight: layout.short || layout.narrow ? '16px' : '19px' }}>
              <span style={{ width: layout.narrow || dock ? 10 : 16, flex: 'none', color: done ? '#45d483' : '#f2c14e' }}>{done ? '✓' : waiting ? '…' : ''}</span>
              {layout.narrow || dock ? (
                <>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{`${nameOf(game, gift.from, t.mySeat)} → ${to}`}</span>
                  <span style={{ flex: 'none', color: 'rgba(255,255,255,0.7)' }}>{`${what}${skipped}`}</span>
                </>
              ) : (
                <span>
                  {translate('{0} ({1}) {2} {3} to {4}{5}', nameOf(game, gift.from, t.mySeat), roleName(roleOf(gift.from), names), gift.from === t.mySeat ? translate('give') : translate('gives'), gift.best ? `${gift.from === t.mySeat ? 'your' : 'their'} ${gift.n === 1 ? translate('best card') : translate('{0} best cards', gift.n)}` : gift.n === 1 ? translate('a card') : translate('{0} cards', gift.n), to, skipped)}
                </span>
              )}
            </div>
          );
        })}
      </div>
      </div>
      {flights.map(({ gift, index }) => {
        const from = gift.from === t.mySeat ? { x: layout.width / 2, y: layout.handTop } : (layout.seats[gift.from] ?? layout.center);
        const to = gift.to === t.mySeat ? { x: layout.width / 2, y: layout.handTop } : (layout.seats[gift.to] ?? layout.center);
        return (
          <div key={`${flow.h}:fly:${index}`} style={{ position: 'absolute', left: from.x, top: from.y, transform: 'translate(-50%, -50%)', zIndex: 12, pointerEvents: 'none', display: 'flex' }}>
            <div className="pr-fly" style={{ display: 'flex', ...offsetVars(to, from) }}>
              {Array.from({ length: gift.n }, (_, card) => (
                <div key={card} style={{ marginLeft: card === 0 ? 0 : -layout.smallCard * 0.9 }}>
                  <Card card={null} width={layout.smallCard * 1.6} />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

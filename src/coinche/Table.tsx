import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { fontName } from '@stage-labs/kit/tokens';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useDismiss } from '../components/useDismiss';
import type { Participant } from '../meet/types';
import { Card, CARD_RATIO } from '../president/Card';
import { SeatAvatar, useLook } from '../president/parts';
import { POINTER_CAN_HOVER } from '../ui';
import { BidBox } from './Bidding';
import { fanSlots } from '../president/layout';
import { SIDE_ROOM, sideOf, trickSpot, type Layout, type Point, type Side } from './layout';
import { multiplier, nameOf, PLATE, plateBorder, problemText, teamColor, teamLabel, TrumpMark, TurnRing } from './parts';
import { bidLabel, partnerOf, power, rankLabel, suitIndex, SUITS, teamOf, trickWinner, trumpSuit, type Call, type Game, type Play, type Trump } from './rules';
import type { GameRecord } from './state';
import { DEAL_MS, dealTime, type CoincheTable, type SeatStatus } from './useTable';

const SWEEP_SHOW_MS = 1000;
const SWEEP_MS = 760;
const TABLE_ART = './poker/table.webp';
const ORDER = [0, 1, 3, 2];

function offsetVars(from: Point, to: Point, extra: Record<string, string> = {}): React.CSSProperties {
  return { ['--pr-dx' as string]: `${from.x - to.x}px`, ['--pr-dy' as string]: `${from.y - to.y}px`, ...extra };
}

function useFirstSeen(key: string): number | null {
  const [seen, setSeen] = useState<{ key: string; at: number } | null>(null);
  useEffect(() => {
    if (!key || seen?.key === key) return;
    const timer = setTimeout(() => {
      setSeen({ key, at: Date.now() });
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [key, seen?.key]);
  return seen?.key === key ? seen.at : null;
}

export function displayOrder(cards: readonly number[], trump: Trump | null): number[] {
  const lead = trump === null ? -1 : trumpSuit(trump);
  const present = ORDER.filter((suit) => suit !== lead && cards.some((card) => suitIndex(card) === suit));
  const order: number[] = lead >= 0 && cards.some((card) => suitIndex(card) === lead) ? [lead] : [];
  const red = (suit: number): boolean => suit === 1 || suit === 2;
  while (present.length > 0) {
    const last = order.at(-1);
    const index = last === undefined ? 0 : Math.max(0, present.findIndex((suit) => red(suit) !== red(last)));
    order.push(...present.splice(index, 1));
  }
  const strength = trump ?? 'none';
  return order.flatMap((suit) => cards.filter((card) => suitIndex(card) === suit).sort((a, b) => power(b, strength) - power(a, strength)));
}

function cardWords(card: number): string {
  return translate('{0} of {1}', rankLabel(card), SUITS[suitIndex(card)] ?? '');
}

function CallBubble({ call, small }: { call: Call; small: boolean }): React.ReactElement {
  useLanguage();
  return (
    <span
      className="pr-pop"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 10px', borderRadius: 999, backgroundColor: call.kind === 'pass' ? 'rgba(12,14,17,0.82)' : call.kind === 'bid' ? '#fbf9f3' : '#e5484d', color: call.kind === 'bid' ? '#17171a' : '#ffffff', fontFamily: fontName.head, fontSize: small ? 13 : 15, lineHeight: small ? '20px' : '24px', whiteSpace: 'nowrap' }}
    >
      {call.kind === 'bid' ? bidLabel(call.points) : call.kind === 'pass' ? translate('Pass') : call.kind === 'coinche' ? 'Coinche!' : 'Surcoinche!'}
      {call.kind === 'bid' ? <TrumpMark trump={call.trump} size={16} /> : null}
    </span>
  );
}

function bubbleStyle(side: Side, size: number, short: boolean): React.CSSProperties {
  if (side === 'top' && short) return { left: 0, top: size / 2 + 6, transform: 'translateX(-50%)' };
  if (side === 'top') return { right: size / 2 + 10, top: -12 };
  return { left: 0, bottom: size / 2 + 10, transform: 'translateX(-50%)' };
}

interface SeatProps {
  seat: number;
  at: Point;
  side: Side;
  layout: Layout;
  name: string;
  info: GameRecord['seats'][number];
  person: Participant | null;
  count: number;
  turn: boolean;
  turnStart: number | null;
  now: number;
  timer: number;
  status: SeatStatus;
  dealer: boolean;
  partner: boolean;
  team: string;
  call: Call | null;
  say: { key: string; text: string } | null;
  showBacks: boolean;
  dark: boolean;
}

const SeatSpot = memo(function SeatSpot({ seat, at, side, layout, name, info, person, count, turn, turnStart, now, timer, status, dealer, partner, team, call, say, showBacks, dark }: SeatProps): React.ReactElement {
  useLanguage();
  const size = layout.avatar;
  const small = size <= 32;
  const backs = Math.min(count, 8);
  const backWidth = layout.smallCard + (small ? 2 : 6);
  const statusText = status === 'auto' ? translate('Bot playing') : status === 'away' ? translate('Away') : status === 'stalled' ? (info.bot ? translate('Waiting') : translate('Disconnected')) : null;
  const sub = statusText ?? [partner ? translate('Partner') : null, dealer ? translate('Dealer') : null].filter(Boolean).join(' · ');
  const flat = layout.short && side === 'top';
  const above = layout.narrow && (side === 'left' || side === 'right');
  const fan = above
    ? { x: -(backWidth + (backs - 1) * backWidth * 0.22) / 2, y: -size / 2 - backWidth * CARD_RATIO * 0.5 - 6 }
    : side === 'left'
      ? { x: size / 2 + backWidth * 0.9, y: 0 }
      : side === 'right' || flat
        ? { x: -size / 2 - backWidth * 0.9 - backs * backWidth * 0.18, y: 0 }
        : { x: size / 2 + backWidth * 0.75, y: -2 };
  const described = [info.nm, info.bot ? translate('computer player') : null, partner ? translate('your partner') : null, dealer ? 'dealer' : null, `${count} ${count === 1 ? translate('card') : translate('cards')}`, turn ? translate('to play') : null, statusText?.toLowerCase() ?? null].filter(Boolean);
  return (
    <div data-seat={seat} role="group" aria-label={described.join(', ')} style={{ position: 'absolute', left: at.x, top: at.y, width: 0, height: 0, zIndex: turn ? 8 : 6 }}>
      {showBacks && backs > 0 ? (
        <div aria-hidden style={{ position: 'absolute', left: fan.x, top: fan.y, transform: 'translate(0, -50%)', display: 'flex', pointerEvents: 'none' }}>
          {Array.from({ length: backs }, (_, index) => (
            <div key={index} style={{ marginLeft: index === 0 ? 0 : -backWidth * 0.78, transform: `rotate(${(index - (backs - 1) / 2) * 6}deg)` }}>
              <Card card={null} width={backWidth} />
            </div>
          ))}
        </div>
      ) : null}
      <div style={{ position: 'absolute', left: -size / 2, top: -size / 2, width: size, height: size, opacity: status === 'away' || status === 'stalled' ? 0.55 : 1, transition: 'opacity 240ms ease' }}>
        {turn && turnStart !== null ? <TurnRing start={turnStart} now={now} seconds={timer} size={size + (small ? 10 : 14)} /> : null}
        <div className={turn ? 'pr-glow' : undefined} style={{ position: 'absolute', inset: 0, borderRadius: 999, border: `2px solid ${turn ? '#f2c14e' : 'rgba(255,255,255,0.28)'}`, boxSizing: 'border-box', overflow: 'hidden' }}>
          <SeatAvatar person={person} name={info.nm} color={info.co} avatar={info.av} bot={info.bot} size={size} />
        </div>
      </div>
      {call ? (
        <div style={{ position: 'absolute', ...bubbleStyle(side, size, layout.short), zIndex: 9 }}>
          <CallBubble key={`${call.kind}:${call.kind === 'bid' ? call.points : ''}`} call={call} small={small} />
        </div>
      ) : null}
      {say ? (
        <span key={say.key} className="pr-bubble" style={{ position: 'absolute', left: 0, ...(side === 'top' ? { top: size / 2 + (flat ? 6 : 42) } : { bottom: size / 2 + 10 }), padding: '3px 12px', borderRadius: 999, backgroundColor: '#f2c14e', color: '#2a1d00', fontFamily: fontName.head, fontSize: small ? 14 : 16, lineHeight: small ? '20px' : '24px', whiteSpace: 'nowrap', zIndex: 10, pointerEvents: 'none' }}>
          {say.text}
        </span>
      ) : null}
      <div style={{ position: 'absolute', ...(flat ? { left: size / 2 + 6, top: 0, transform: 'translateY(-50%)' } : { left: 0, top: size / 2 + 4, transform: 'translateX(-50%)' }), display: 'flex', flexDirection: 'column', alignItems: flat ? 'flex-start' : 'center', padding: small ? '1px 8px' : '3px 10px', borderRadius: 10, backgroundColor: PLATE, border: plateBorder(dark), color: '#ffffff', whiteSpace: 'nowrap', maxWidth: small ? 104 : 140 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5, maxWidth: '100%' }}>
          <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: team, flex: 'none' }} />
          <span style={{ fontFamily: fontName.head, fontSize: small ? 12 : 14, lineHeight: small ? '16px' : '18px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
        </span>
        {sub ? <span style={{ fontFamily: fontName.sans, fontSize: small ? 11 : 12, lineHeight: small ? '14px' : '16px', color: 'rgba(255,255,255,0.72)' }}>{sub}</span> : null}
      </div>
    </div>
  );
});

function TrickCard({ play, side, layout, animate, sweepTo, delay, winner }: { play: Play; side: Side; layout: Layout; animate: boolean; sweepTo: Point | null; delay: number; winner: boolean }): React.ReactElement {
  const size = layout.trickCard;
  const spot = trickSpot(side, layout.center, size);
  const from = layout.seats[play.seat] ?? layout.center;
  const inner = (
    <div style={{ transform: `rotate(${spot.rotate}deg)`, borderRadius: size * 0.08, outline: winner ? `${Math.max(2, size * 0.04)}px solid #f2c14e` : 'none', outlineOffset: 1 }}>
      <Card card={play.card} width={size} />
    </div>
  );
  return (
    <div aria-label={cardWords(play.card)} style={{ position: 'absolute', left: spot.x - size / 2, top: spot.y - (size * CARD_RATIO) / 2, pointerEvents: 'none', zIndex: 4 }}>
      {sweepTo ? (
        <div className="pr-sweep" style={offsetVars(sweepTo, spot, { ['--pr-r1' as string]: `${spot.rotate > 0 ? 24 : -24}deg`, animationDelay: `${delay}ms` })}>
          {inner}
        </div>
      ) : animate ? (
        <div className="pr-throw" style={offsetVars(from, spot, { ['--pr-r0' as string]: `${spot.rotate > 0 ? -30 : 30}deg` })}>
          {inner}
        </div>
      ) : (
        inner
      )}
    </div>
  );
}

function useSweep(t: CoincheTable): { plays: Play[]; to: number; key: string } | null {
  const g = t.g;
  const last = g?.tricks.at(-1) ?? null;
  const key = g && last ? `${t.flow?.h ?? ''}:${g.tricks.length}` : '';
  const open = g !== null && g.trick.length === 0;
  const [seen, setSeen] = useState<{ key: string; at: number; fresh: boolean } | null>(null);
  useEffect(() => {
    if (!key || seen?.key === key) return;
    const timer = setTimeout(() => {
      setSeen({ key, at: Date.now(), fresh: open });
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [key, open, seen?.key]);
  if (!key || !last || seen?.key !== key || !seen.fresh || t.now - seen.at > SWEEP_SHOW_MS + SWEEP_MS + 200) return null;
  return { plays: last.plays, to: last.winner, key };
}

export function Hand({ t, layout, trump, fresh, dealer, onProblem }: { t: CoincheTable; layout: Layout; trump: Trump | null; fresh: boolean; dealer: Point; onProblem: (text: string) => void }): React.ReactElement {
  useLanguage();
  const cards = useMemo(() => displayOrder(t.hand, trump), [t.hand, trump]);
  const width = layout.handCard;
  const starts = cards.map((card, index) => index === 0 || suitIndex(cards[index - 1] ?? 0) !== suitIndex(card));
  const slots = fanSlots(cards.length, width, layout.handWidth, starts);
  const drag = useRef<{ card: number; x: number; y: number; moved: boolean; id: number } | null>(null);
  const [offset, setOffset] = useState<{ card: number; x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<{ key: string; card: number } | null>(null);
  const [shake, setShake] = useState<{ card: number; at: number } | null>(null);
  const stepKey = `${t.flow?.h ?? ''}:${t.flow?.st ?? 0}`;
  const picked = selected?.key === stepKey ? selected.card : null;
  const playing = t.myTurn && t.g?.phase === 'playing';
  const legal = new Set(t.legal);
  const baseY = Math.round(width * 0.22);
  const lift = Math.round(width * 0.24);
  const pattern = t.game?.cfg.deal ?? '332';
  const led = t.g?.trick[0]?.card ?? null;

  const attempt = (card: number, direct: boolean): void => {
    if (!playing) return;
    const problem = t.problem(card);
    if (problem !== null) {
      setShake({ card, at: Date.now() });
      onProblem(problemText(problem, led, t.g?.contract?.trump ?? 'none'));
      return;
    }
    if (direct || picked === card) {
      t.play(card);
      setSelected(null);
      return;
    }
    setSelected({ key: stepKey, card });
  };

  return (
    <div role="group" aria-label={translate('Your hand, {0} {1}', cards.length, cards.length === 1 ? translate('card') : translate('cards'))} style={{ position: 'absolute', left: 0, right: 0, top: layout.handTop, bottom: 0, zIndex: 20, pointerEvents: 'none' }}>
      {cards.map((card, index) => {
        const slot = slots[index] ?? { x: 0, y: 0, rotate: 0 };
        const isPicked = picked === card;
        const moving = offset?.card === card;
        const dim = playing && !legal.has(card);
        const x = layout.handCenter + slot.x - width / 2 + (moving ? (offset?.x ?? 0) : 0);
        const y = baseY + slot.y - (isPicked ? lift : 0) + (moving ? (offset?.y ?? 0) : 0);
        const position = t.handAt.get(card) ?? 0;
        const delay = fresh ? dealTime(position, pattern) : index * 40;
        const label = `${cardWords(card)}${dim ? translate(', cannot be played now') : ''}${isPicked ? translate(', tap again to play') : ''}`;
        return (
          <div
            key={`${t.flow?.h ?? ''}:${card}`}
            className="pr-deal"
            style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', animationDelay: `${delay}ms`, ...offsetVars({ x: dealer.x, y: dealer.y - layout.handTop }, { x: layout.handCenter + slot.x, y: baseY }), zIndex: moving ? 100 : index }}
          >
            <button
              type="button"
              className={`pr-card${shake?.card === card ? ' co-shake' : ''}`}
              key={shake?.card === card ? shake.at : 0}
              data-playable={playing && !dim ? 'true' : 'false'}
              aria-label={label}
              aria-pressed={isPicked}
              onPointerDown={(event) => {
                drag.current = { card, x: event.clientX, y: event.clientY, moved: false, id: event.pointerId };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const current = drag.current;
                if (!current || current.id !== event.pointerId || !playing) return;
                const dx = event.clientX - current.x;
                const dy = event.clientY - current.y;
                if (!current.moved && Math.hypot(dx, dy) < 8) return;
                current.moved = true;
                setOffset({ card: current.card, x: dx, y: Math.min(0, dy) });
              }}
              onPointerUp={(event) => {
                const current = drag.current;
                drag.current = null;
                if (!current || current.id !== event.pointerId) return;
                const dy = event.clientY - current.y;
                setOffset(null);
                if (!current.moved) attempt(current.card, POINTER_CAN_HOVER && event.pointerType === 'mouse');
                else if (dy < -width * 0.8) attempt(current.card, true);
              }}
              onPointerCancel={() => {
                drag.current = null;
                setOffset(null);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                attempt(card, true);
              }}
              style={{
                all: 'unset',
                display: 'block',
                pointerEvents: 'auto',
                cursor: playing && !dim ? 'pointer' : 'default',
                touchAction: 'none',
                transform: `translate(${x}px, ${y}px) rotate(${slot.rotate}deg)`,
                transformOrigin: '50% 120%',
                transition: moving ? 'none' : 'transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
            >
              <Card card={card} width={width} selected={isPicked} dim={dim} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function LastTrick({ game, g, mySeat, layout, onClose }: { game: GameRecord; g: Game; mySeat: number; layout: Layout; onClose: () => void }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(ref, true, onClose, '[data-last-trick]');
  const trick = g.tricks.at(-1);
  if (!trick) return null;
  const size = layout.short || layout.narrow ? 44 : 56;
  return (
    <div style={{ position: 'absolute', left: layout.controlsSide ? undefined : layout.handCenter, right: layout.controlsSide ? 12 : undefined, bottom: layout.controlsSide ? layout.height - layout.controlsY + 60 : layout.height - layout.controlsY + 26, transform: layout.controlsSide ? undefined : 'translateX(-50%)', zIndex: 45 }}>
      <div ref={ref} role="dialog" aria-label={translate('Last trick')} className="pr-rise" style={{ padding: 12, borderRadius: 16, backgroundColor: look.bg, border: `1px solid ${look.border}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 14, color: look.text }}>{translate('Won by {0} · {1} points', nameOf(game, trick.winner, mySeat), trick.points)}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          {trick.plays.map((play) => (
            <div key={play.card} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{ borderRadius: size * 0.08, outline: play.seat === trick.winner ? '3px solid #f2c14e' : 'none' }}>
                <Card card={play.card} width={size} />
              </div>
              <span style={{ fontFamily: fontName.sans, fontSize: 12, color: look.sub, maxWidth: size + 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(game, play.seat, mySeat)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function lastCalls(g: Game): Map<number, Call> {
  const map = new Map<number, Call>();
  for (const call of g.calls) map.set(call.seat, call);
  return map;
}

function sayings(g: Game, sweep: { plays: Play[] } | null, h: string): Map<number, { key: string; text: string }> {
  const map = new Map<number, { key: string; text: string }>();
  const scan = (plays: readonly Play[], trick: number): void => {
    for (const play of plays) if (play.say) map.set(play.seat, { key: `${h}:${trick}:${play.seat}`, text: play.say === 'belote' ? translate('Belote!') : translate('Rebelote!') });
  };
  if (sweep) scan(sweep.plays, g.tricks.length - 1);
  scan(g.trick, g.tricks.length);
  return map;
}

export function TableView({ t, layout, personFor }: { t: CoincheTable; layout: Layout; personFor: (seat: number) => Participant | null }): React.ReactElement | null {
  useLanguage();
  const { game, flow, g } = t;
  const look = useLook();
  const [loaded, setLoaded] = useState(false);
  const [showLast, setShowLast] = useState(false);
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null);
  const sweep = useSweep(t);
  const opened = flow?.ph === 'play' && (t.mySeat < 0 || t.handReady);
  const fresh = opened && g?.phase === 'bidding' && g.calls.length === 0;
  const dealSeen = useFirstSeen(fresh && flow ? `${flow.h}:dealt` : '');
  if (!game || !flow || !g) return null;
  const viewer = Math.max(0, t.mySeat);
  const seatPoint = (seat: number): Point => layout.seats[seat] ?? layout.center;
  const dealerPoint = seatPoint(g.dealer);
  const dealing = flow.ph === 'deal' || (flow.ph === 'play' && t.mySeat >= 0 && !t.handReady);
  const elapsed = dealSeen === null ? (fresh ? 0 : DEAL_MS) : t.now - dealSeen;
  const animating = fresh && elapsed < DEAL_MS;
  const pattern = game.cfg.deal;
  const bidding = flow.ph === 'play' && g.phase === 'bidding';
  const playing = flow.ph === 'play' && g.phase === 'playing';
  const turnSeat = bidding || playing ? g.turn : -1;
  const calls = bidding ? lastCalls(g) : new Map<number, Call>();
  const says = playing || flow.ph === 'end' ? sayings(g, sweep, flow.h) : new Map<number, { key: string; text: string }>();
  const trump = g.contract && g.phase !== 'bidding' ? g.contract.trump : null;
  const shownCount = (seat: number): number => {
    if (flow.ph === 'deal') return 0;
    if (!animating) return t.counts[seat] ?? 0;
    return flow.own.filter((owner, position) => owner === seat && dealTime(position, pattern) + 420 <= elapsed).length;
  };
  const tableImage = layout.portrait
    ? { left: layout.table.x + (layout.table.width - layout.table.height) / 2, top: layout.table.y + (layout.table.height - layout.table.width) / 2, width: layout.table.height, height: layout.table.width }
    : { left: layout.table.x, top: layout.table.y, width: layout.table.width, height: layout.table.height };
  const turnName = turnSeat >= 0 ? nameOf(game, turnSeat, t.mySeat) : '';
  const turnStatus = turnSeat >= 0 ? t.status(turnSeat) : 'here';
  const winning = playing && g.trick.length > 1 && g.contract ? trickWinner(g.trick, g.contract.trump) : -1;
  const problemLive = notice !== null && t.now - notice.at < 2600;
  const status = (() => {
    if (problemLive) return notice.text;
    if (flow.ph === 'deal') return translate('Shuffling the locked deck');
    if (dealing || animating) return translate('Dealing');
    if (flow.ph === 'end') return '';
    if (turnSeat >= 0 && turnStatus === 'stalled' && !game.seats[turnSeat]?.bot) return translate('Waiting for {0} to come back', turnName);
    if (t.myTurn && bidding) return translate('Your bid');
    if (t.myTurn && playing) return g.trick.length === 0 ? translate('Your lead') : translate('Your turn');
    if (bidding) return `${turnName} ${turnSeat === t.mySeat ? 'bid' : translate('is bidding')}`;
    if (playing) return `${turnName} ${turnSeat === t.mySeat ? 'play' : translate('is playing')}`;
    return '';
  })();
  const urgent = !problemLive && t.myTurn && !dealing && !animating && (bidding || playing);
  const bidOpen = t.myTurn && bidding && t.options !== null && !animating;
  const redealer = t.round && t.round.why >= 0 && (flow.ph === 'deal' || animating) ? t.round.why : -1;

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {!loaded ? (
        <div className="pg-skeleton" style={{ position: 'absolute', left: layout.table.x + layout.table.width * 0.02, top: layout.table.y + layout.table.height * 0.03, width: layout.table.width * 0.96, height: layout.table.height * 0.94, borderRadius: Math.min(layout.table.width, layout.table.height) * 0.48, backgroundColor: 'rgba(120,120,120,0.25)' }} />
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
          {flow.ph === 'deal' || (dealing && !animating) ? (
            <div aria-hidden style={{ position: 'absolute', left: layout.center.x, top: layout.center.y, transform: 'translate(-50%, -50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, zIndex: 2 }}>
              <div style={{ position: 'relative', width: layout.trickCard, height: layout.trickCard * CARD_RATIO }}>
                {[0, 1, 2].map((index) => (
                  <div key={index} className="pr-riffle" style={{ position: 'absolute', left: 0, top: -index * 2, animationDelay: `${index * 160}ms` }}>
                    <Card card={null} width={layout.trickCard} />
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
          {redealer >= 0 ? (
            <div role="status" className="pr-fade" style={{ position: 'absolute', left: layout.center.x, top: layout.center.y + layout.trickCard * 1.1, transform: 'translateX(-50%)', width: Math.min(320, layout.table.width * 0.9), padding: '6px 12px', borderRadius: 12, backgroundColor: 'rgba(8,10,12,0.72)', color: '#ffffff', fontFamily: fontName.sans, fontSize: 13, lineHeight: '18px', textAlign: 'center', zIndex: 7 }}>
              {translate('{0} lost the connection, so the cards are dealt again. A bot plays that seat until they come back.', nameOf(game, redealer, t.mySeat))}
            </div>
          ) : null}
          {animating
            ? flow.own.map((owner, position) =>
                owner === t.mySeat ? null : (
                  <div key={`${flow.h}:fly:${position}`} aria-hidden style={{ position: 'absolute', left: seatPoint(owner).x, top: seatPoint(owner).y, transform: 'translate(-50%, -50%)', zIndex: 5, pointerEvents: 'none' }}>
                    <div className="co-dealt" style={{ animationDelay: `${dealTime(position, pattern) - elapsed}ms`, ...offsetVars(dealerPoint, seatPoint(owner)) }}>
                      <Card card={null} width={layout.smallCard * 1.7} />
                    </div>
                  </div>
                ),
              )
            : null}
          <div style={{ position: 'absolute', inset: 0, zIndex: 3, pointerEvents: 'none' }}>
            {sweep
              ? sweep.plays.map((play) => (
                  <TrickCard key={`${sweep.key}:${play.seat}`} play={play} side={sideOf(play.seat, viewer)} layout={layout} animate={false} sweepTo={seatPoint(sweep.to)} delay={SWEEP_SHOW_MS} winner={play.seat === sweep.to} />
                ))
              : null}
            {g.trick.map((play, index) => (
              <TrickCard key={`${flow.h}:${g.tricks.length}:${play.seat}`} play={play} side={sideOf(play.seat, viewer)} layout={layout} animate={index === g.trick.length - 1} sweepTo={null} delay={0} winner={play.seat === winning} />
            ))}
          </div>
          {[0, 1, 2, 3].map((seat) => {
            const info = game.seats[seat];
            if (!info || seat === t.mySeat) return null;
            return (
              <SeatSpot
                key={seat}
                seat={seat}
                at={seatPoint(seat)}
                side={sideOf(seat, viewer)}
                layout={layout}
                name={nameOf(game, seat, t.mySeat)}
                info={info}
                person={personFor(seat)}
                count={shownCount(seat)}
                turn={turnSeat === seat && !animating}
                turnStart={t.turnStart}
                now={turnSeat === seat ? t.now : 0}
                timer={game.cfg.timer}
                status={t.status(seat)}
                dealer={g.dealer === seat}
                partner={t.mySeat >= 0 && seat === partnerOf(t.mySeat)}
                team={teamColor(teamOf(seat), t.mySeat)}
                call={calls.get(seat) ?? null}
                say={says.get(seat) ?? null}
                showBacks={flow.ph !== 'deal'}
                dark={look.dark}
              />
            );
          })}
          {t.mySeat >= 0 ? (
            <MySpot t={t} game={game} g={g} layout={layout} person={personFor(t.mySeat)} turn={turnSeat === t.mySeat && !animating} call={calls.get(t.mySeat) ?? null} say={says.get(t.mySeat) ?? null} dark={look.dark} />
          ) : (
            <div style={{ position: 'absolute', left: layout.width / 2, bottom: layout.short ? 8 : 16, transform: 'translateX(-50%)', padding: '6px 14px', borderRadius: 999, backgroundColor: PLATE, border: plateBorder(look.dark), color: '#ffffff', fontFamily: fontName.sans, fontSize: 14, whiteSpace: 'nowrap', zIndex: 20 }}>
              {t.benched ? translate('You left this game. A bot plays your cards.') : translate('You are watching. Hands stay hidden.')}
            </div>
          )}
          {bidOpen ? <BidBox key={`${flow.h}:${flow.st}`} t={t} layout={layout} /> : null}
        </>
      ) : null}
      {t.mySeat >= 0 && t.handReady && flow.ph !== 'end' ? (
        <Hand
          t={t}
          layout={layout}
          trump={trump}
          fresh={fresh}
          dealer={dealerPoint}
          onProblem={(text) => {
            setNotice({ text, at: Date.now() });
          }}
        />
      ) : null}
      {t.mySeat >= 0 && flow.ph !== 'end' && !bidOpen ? (
        <div
          style={{
            position: 'absolute',
            zIndex: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            ...(layout.controlsSide
              ? { right: 10, top: layout.controlsY, transform: 'translateY(-50%)', flexDirection: 'column', alignItems: 'stretch', width: SIDE_ROOM - 24 }
              : { left: layout.handCenter, top: layout.controlsY, transform: 'translate(-50%, -50%)' }),
          }}
        >
          {status ? (
            <span
              role="status"
              className={urgent ? 'pr-pulse' : undefined}
              style={{ padding: '0 14px', minHeight: layout.short ? 30 : 36, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: problemLive ? look.danger : urgent ? '#f2c14e' : withAlpha(look.text, 0.08), color: problemLive ? '#ffffff' : urgent ? '#2a1d00' : look.text, fontFamily: fontName.head, fontSize: layout.short ? 13 : 15, whiteSpace: layout.controlsSide ? 'normal' : 'nowrap', textAlign: 'center', lineHeight: '18px' }}
            >
              {status}
            </span>
          ) : null}
          {playing && g.tricks.length > 0 ? (
            <button
              type="button"
              data-last-trick
              className="pr-press"
              aria-expanded={showLast}
              onClick={() => {
                setShowLast((open) => !open);
              }}
              style={{ height: layout.short ? 30 : 36, padding: '0 14px', borderRadius: 999, border: `1px solid ${look.border}`, backgroundColor: showLast ? look.text : look.bg, color: showLast ? look.bg : look.text, fontFamily: fontName.head, fontSize: layout.short ? 13 : 14, cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              {translate('Last trick')}
            </button>
          ) : null}
        </div>
      ) : null}
      {showLast && playing ? (
        <LastTrick
          game={game}
          g={g}
          mySeat={t.mySeat}
          layout={layout}
          onClose={() => {
            setShowLast(false);
          }}
        />
      ) : null}
    </div>
  );
}

function MySpot({ t, game, g, layout, person, turn, call, say, dark }: { t: CoincheTable; game: GameRecord; g: Game; layout: Layout; person: Participant | null; turn: boolean; call: Call | null; say: { key: string; text: string } | null; dark: boolean }): React.ReactElement | null {
  useLanguage();
  const info = game.seats[t.mySeat];
  if (!info) return null;
  const size = 32;
  return (
    <div style={{ position: 'absolute', left: layout.me.x, top: layout.me.y, transform: 'translate(-50%, -50%)', zIndex: 21 }}>
      {call ? (
        <div style={{ position: 'absolute', left: '50%', bottom: '100%', marginBottom: 6, transform: 'translateX(-50%)' }}>
          <CallBubble key={`${call.kind}:${call.kind === 'bid' ? call.points : ''}`} call={call} small />
        </div>
      ) : null}
      {say ? (
        <span key={say.key} className="pr-bubble" style={{ position: 'absolute', left: '50%', bottom: '100%', marginBottom: 6, padding: '3px 12px', borderRadius: 999, backgroundColor: '#f2c14e', color: '#2a1d00', fontFamily: fontName.head, fontSize: 16, lineHeight: '24px', whiteSpace: 'nowrap', pointerEvents: 'none' }}>
          {say.text}
        </span>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 12px 4px 4px', borderRadius: 999, backgroundColor: PLATE, border: plateBorder(dark) }}>
        <div style={{ position: 'relative', width: size, height: size }}>
          {turn && t.turnStart !== null ? <TurnRing start={t.turnStart} now={t.now} seconds={game.cfg.timer} size={size + 10} /> : null}
          <div style={{ position: 'absolute', inset: 0, borderRadius: 999, overflow: 'hidden', border: `2px solid ${turn ? '#f2c14e' : 'rgba(255,255,255,0.28)'}`, boxSizing: 'border-box' }}>
            <SeatAvatar person={person} name={info.nm} color={info.co} avatar={info.av} bot={false} size={size} video={false} />
          </div>
        </div>
        <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: teamColor(teamOf(t.mySeat), t.mySeat) }} />
        <span style={{ fontFamily: fontName.head, fontSize: 14, color: '#ffffff', whiteSpace: 'nowrap' }}>{g.dealer === t.mySeat ? translate('You · Dealer') : translate('You')}</span>
      </div>
    </div>
  );
}

export function ContractChip({ t, compact }: { t: CoincheTable; compact: boolean }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const { game, g, flow } = t;
  if (!game || !g || !flow || flow.ph === 'deal') return null;
  const contract = g.contract;
  const bidding = g.phase === 'bidding';
  if (!contract) {
    if (!bidding) return null;
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', height: compact ? 32 : 36, padding: '0 12px', borderRadius: 999, backgroundColor: withAlpha(look.text, 0.08), color: look.sub, fontFamily: fontName.head, fontSize: compact ? 13 : 14, whiteSpace: 'nowrap' }}>
        {translate('No bid yet')}
      </div>
    );
  }
  const holder = nameOf(game, contract.seat, t.mySeat);
  const extra = multiplier(contract.coinche);
  return (
    <div role="status" aria-label={translate('{0}: {1} {2}, by {3}{4}', bidding ? translate('Highest bid') : translate('Contract'), bidLabel(contract.points), contract.trump, holder, extra ? `, ${extra}` : '')} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: compact ? 32 : 36, padding: '0 4px 0 12px', borderRadius: 999, backgroundColor: withAlpha(look.text, 0.08), color: look.text, fontFamily: fontName.head, fontSize: compact ? 13 : 14, whiteSpace: 'nowrap' }}>
      {compact ? null : <span style={{ color: look.sub, fontFamily: fontName.sans }}>{bidding ? translate('Highest bid') : translate('Contract')}</span>}
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '0 8px', height: compact ? 24 : 28, borderRadius: 999, backgroundColor: '#fbf9f3', color: '#17171a' }}>
        {bidLabel(contract.points)}
        <TrumpMark trump={contract.trump} size={16} />
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, paddingRight: extra ? 0 : 8 }}>
        <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: teamColor(teamOf(contract.seat), t.mySeat) }} />
        {holder}
      </span>
      {extra ? <span style={{ padding: '0 8px', height: compact ? 24 : 28, display: 'inline-flex', alignItems: 'center', borderRadius: 999, backgroundColor: '#e5484d', color: '#ffffff' }}>{compact ? extra.split(' ')[1] : extra}</span> : null}
    </div>
  );
}

export function ScoreChip({ t, compact, onOpen }: { t: CoincheTable; compact: boolean; onOpen: () => void }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const { game, g } = t;
  if (!game || !g) return null;
  const goal = game.cfg.goal === 'points' ? translate('to {0}', game.cfg.target) : translate('hand {0} of {1}', Math.min(g.played + (t.flow?.ph === 'end' ? 0 : 1), game.cfg.hands), game.cfg.hands);
  const teams = [teamOf(Math.max(0, t.mySeat)), teamOf(Math.max(0, t.mySeat) + 1)];
  return (
    <button
      type="button"
      className="pr-press"
      aria-label={translate('Score: {0}, {1}. Open the score sheet', teams.map((team) => `${teamLabel(game, team, t.mySeat)} ${g.scores[team]}`).join(', '), goal)}
      onClick={onOpen}
      style={{ display: 'inline-flex', alignItems: 'center', gap: compact ? 8 : 12, height: compact ? 32 : 40, padding: compact ? '0 10px' : '0 14px', borderRadius: 999, border: `1px solid ${look.border}`, backgroundColor: look.bg, color: look.text, cursor: 'pointer', fontFamily: fontName.head, fontSize: compact ? 13 : 15, whiteSpace: 'nowrap' }}
    >
      {teams.map((team) => (
        <span key={team} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: teamColor(team, t.mySeat) }} />
          {t.mySeat >= 0 || !compact ? <span style={{ fontFamily: fontName.sans, color: look.sub }}>{teamLabel(game, team, t.mySeat)}</span> : null}
          {g.scores[team]}
        </span>
      ))}
      {compact ? null : <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}>{goal}</span>}
    </button>
  );
}

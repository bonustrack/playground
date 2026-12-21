import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { POINTER_CAN_HOVER } from '../ui';
import { BOT_PROFILES } from './bots';
import { tableLayout, type Point, type TableLayout } from './layout';
import { Announce, Card, CardBack, CARD_RATIO, HandArt, TABLE_ART, TURN_REACH, useLook } from './parts';
import {
  canSlap,
  cardsOf,
  DEAL_MS,
  HAND_MS,
  holdMs,
  HONOUR_NAMES,
  honourTries,
  SLAP_NAMES,
  SLIDE_MS,
  slapRuleAt,
  THROW_MS,
  TURN_MS,
  type Game,
  type GameEvent,
} from './rules';
import { playBuzz, playDeal, playHonour, playShuffle, playSlap, playSweep, playThrow, playWin } from './sounds';
import type { Signals, ViewProbe } from './useBataille';

const VISIBLE_PILE = 12;
const HAND_LINGER_MS = 650;
const PENDING_MS = 2500;
const TOAST_MS = 2600;
const COACH_MS = 9000;
const COACH_KEY = 'bataille.coached';
const PLATE = 'rgba(14, 16, 20, 0.78)';
const NBSP = '\u00a0';

interface HandView {
  id: number;
  seat: number;
  k: number;
  slot: number;
  state: 'down' | 'win' | 'out';
  soft: boolean;
  label: string | null;
}

interface CollectView {
  id: number;
  seat: number;
  cards: number[];
  k0: number;
  under: number;
  phase: 'hold' | 'slide';
}

interface FlightView {
  id: number;
  seat: number;
  count: number;
}

interface ToastView {
  id: number;
  text: string;
  tone: 'neutral' | 'gold' | 'danger' | 'good';
}

interface FlashView {
  id: number;
  seat: number;
  text: string;
  tone: 'gold' | 'danger';
}

interface Pending {
  gid: string;
  n: number;
  card: number;
}

export interface TableActions extends Signals {
  flip: (k: number, d: number) => boolean;
  slap: (k: number, r: number) => void;
  seen: (k: number) => void;
}

export interface TableProps {
  game: Game;
  mySeat: number;
  bound: boolean;
  width: number;
  height: number;
  keysBlocked: boolean;
  waiting: string | null;
  actions: TableActions;
  probeRef: React.RefObject<ViewProbe | null>;
  children?: React.ReactNode;
}

function hashInt(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function messy(id: string, k: number, width: number): { x: number; y: number; r: number } {
  const hash = hashInt(`${id}:${k}`);
  const angle = ((hash % 360) * Math.PI) / 180;
  const reach = width * (0.08 + (((hash >>> 9) % 100) / 100) * 0.15);
  return { r: ((hash >>> 16) % 4001) / 100 - 20, x: Math.cos(angle) * reach, y: Math.sin(angle) * reach * 0.8 };
}

const degrees = (radians: number): number => (radians * 180) / Math.PI;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
}

const CONTROLS =
  'button, a[href], summary, select, [role="button"], [role="menuitem"], [role="switch"], [role="tab"], [role="checkbox"], [role="radio"]';

function isFocusedControl(target: EventTarget | null, root: HTMLElement | null): boolean {
  if (!(target instanceof HTMLElement) || target === document.body || root?.contains(target)) return false;
  return target.matches(':focus-visible') && target.closest(CONTROLS) !== null;
}

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function PileCard({
  k,
  card,
  width,
  place,
  from,
  animate,
  z,
  onVisible,
}: {
  k: number;
  card: number;
  width: number;
  place: { x: number; y: number; r: number };
  from: { x: number; y: number; r: number } | null;
  animate: boolean;
  z: number;
  onVisible: (k: number) => void;
}): React.ReactElement {
  const done = useRef(false);
  const reveal = useCallback((): void => {
    if (done.current || card < 0) return;
    done.current = true;
    requestAnimationFrame(() => {
      onVisible(k);
    });
  }, [card, k, onVisible]);
  const throwing = animate && from !== null;
  useLayoutEffect(() => {
    if (!throwing || reducedMotion()) {
      reveal();
      return;
    }
    const timer = window.setTimeout(reveal, THROW_MS + 500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [throwing, reveal]);
  const height = width * CARD_RATIO;
  const between = (start: number, end: number): number => start + (end - start) * TURN_REACH;
  const vars = from
    ? ({
        ['--sx' as string]: `${from.x}px`,
        ['--sy' as string]: `${from.y}px`,
        ['--sr' as string]: `${from.r}deg`,
        ['--mx' as string]: `${between(from.x, place.x)}px`,
        ['--my' as string]: `${between(from.y, place.y)}px`,
        ['--mr' as string]: `${between(from.r, place.r)}deg`,
        ['--ex' as string]: `${place.x}px`,
        ['--ey' as string]: `${place.y}px`,
        ['--er' as string]: `${place.r}deg`,
      } as React.CSSProperties)
    : {};
  return (
    <div
      data-card={k}
      className={throwing && !reducedMotion() ? 'bc-throw' : undefined}
      onAnimationEnd={(event) => {
        if (event.animationName === 'bc-throw') reveal();
      }}
      style={{
        position: 'absolute',
        left: -width / 2,
        top: -height / 2,
        width,
        height,
        zIndex: z,
        transformStyle: 'preserve-3d',
        transform: `translate(${place.x}px, ${place.y}px) rotate(${place.r}deg)`,
        ...vars,
      }}
    >
      <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}>
        {card < 0 ? <CardBack width={width} /> : <Card card={card} width={width} />}
      </div>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: 'rotateY(180deg)',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
        }}
      >
        <CardBack width={width} />
      </div>
    </div>
  );
}

function Stack({
  count,
  width,
  rotation,
  lift,
  raised = false,
  dim,
}: {
  count: number;
  width: number;
  rotation: number;
  lift: boolean;
  raised?: boolean;
  dim: boolean;
}): React.ReactElement {
  const layers = count === 0 ? 0 : Math.min(5, 1 + Math.floor(count / 7));
  const height = width * CARD_RATIO;
  return (
    <div
      style={{
        position: 'relative',
        width,
        height,
        transform: `rotate(${rotation}deg)`,
        opacity: dim ? 0.55 : 1,
        transition: 'opacity 300ms ease',
      }}
    >
      {count === 0 ? (
        <div style={{ position: 'absolute', inset: 0, borderRadius: width * 0.075, border: '1.5px dashed rgba(255,255,255,0.35)' }} />
      ) : null}
      {Array.from({ length: layers }, (_, index) => (
        <div
          key={index}
          className={lift && index === layers - 1 ? 'bc-nudge' : undefined}
          style={{
            position: 'absolute',
            left: -index * 1.2,
            top: -index * 1.6,
            transform: raised && index === layers - 1 ? `translateY(${-width * 0.16}px) rotate(-4deg)` : undefined,
            transition: 'transform 90ms ease-out',
          }}
        >
          <CardBack width={width} />
        </div>
      ))}
    </div>
  );
}

function SeatBadge({
  game,
  seat,
  point,
  layout,
  isMe,
  turn,
}: {
  game: Game;
  seat: number;
  point: Point;
  layout: TableLayout;
  isMe: boolean;
  turn: boolean;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const info = game.seats[seat];
  const cards = cardsOf(game, seat);
  const away = game.aw.includes(seat);
  const out = game.out.includes(seat);
  const blocked = game.blk.includes(seat);
  let status: string | null = null;
  if (out) status = translate('Left');
  else if (away) status = translate('Away');
  else if (blocked) status = translate('Hand under the pile');
  else if (cards === 0 && game.phase === 'play') status = game.cfg.back ? translate('No cards, can slap') : translate('Out');
  else if (info && info.b !== 0) status = translate('Bot, {0}', BOT_PROFILES[info.b].name.toLowerCase());
  const size = layout.avatar;
  const challenge = game.ch;
  const challenged = challenge !== null && turn;
  const dim = out || away || (cards === 0 && game.phase === 'play' && !game.cfg.back);
  return (
    <div
      data-seat={seat}
      aria-label={translate('{0}{1}, {2} cards{3}', info?.n ?? '', isMe ? translate(' (you)') : '', cards, status ? `, ${status}` : '')}
      style={{
        position: 'absolute',
        left: point.x,
        top: point.y,
        transform: 'translate(-50%, -50%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        zIndex: 6,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: size,
          height: size,
          opacity: dim ? 0.5 : 1,
          filter: dim ? 'grayscale(1)' : undefined,
          transition: 'opacity 300ms ease',
        }}
      >
        {turn ? (
          <div
            className="bc-ring"
            style={{ position: 'absolute', inset: -5, borderRadius: 999, border: `3px solid ${challenged ? '#ff8a3d' : '#f2c14e'}` }}
          />
        ) : null}
        <div style={{ position: 'absolute', inset: -2, borderRadius: 999, backgroundColor: info?.c ?? '#888888' }} />
        <div style={{ position: 'absolute', inset: 0, borderRadius: 999, overflow: 'hidden', backgroundColor: look.bg }}>
          <Avatar address={info?.a ?? ''} name={info?.n ?? '?'} color={info?.c ?? '#888888'} size={size} />
        </div>
      </div>
      <div
        style={{
          marginTop: -6,
          maxWidth: Math.max(96, size * 2.6),
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '2px 9px 3px',
          borderRadius: 9,
          backgroundColor: PLATE,
          position: 'relative',
        }}
      >
        <span
          style={{
            fontFamily: fontName.head,
            fontSize: layout.narrow ? 12 : 13,
            lineHeight: 1.25,
            color: '#ffffff',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '100%',
          }}
        >
          {isMe ? translate('{0} (you)', info?.n ?? '') : (info?.n ?? '')}
        </span>
        {status ? (
          <span
            style={{
              fontFamily: fontName.sans,
              fontSize: 11,
              lineHeight: 1.2,
              color: blocked ? '#ff9b9b' : 'rgba(255,255,255,0.72)',
              whiteSpace: 'nowrap',
            }}
          >
            {status}
          </span>
        ) : null}
      </div>
      {challenged && challenge ? (
        <div
          aria-label={translate('{0} tries left', challenge.t)}
          style={{ display: 'flex', gap: 4, marginTop: 4, padding: '3px 6px', borderRadius: 999, backgroundColor: PLATE }}
        >
          {Array.from({ length: challenge.m }, (_, index) => (
            <span
              key={index}
              style={{
                width: 7,
                height: 7,
                borderRadius: 999,
                backgroundColor: index < challenge.t ? '#ff8a3d' : 'rgba(255,255,255,0.25)',
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function freeSlot(hands: readonly HandView[]): number {
  const used = new Set(hands.map((hand) => hand.slot));
  let slot = 0;
  while (used.has(slot)) slot += 1;
  return slot;
}

function nameOf(game: Game, seat: number, mySeat: number, inside = false): string {
  if (seat === mySeat) return inside ? 'you' : translate('You');
  return game.seats[seat]?.n ?? translate('Someone');
}

const ms = (value: number): string => `${Math.round(value)}${NBSP}ms`;

function describe(game: Game, event: GameEvent, mySeat: number, compact: boolean): ToastView | null {
  const who = nameOf(game, event.s ?? -1, mySeat);
  const plural = (count: number, word: string): string => `${count}${NBSP}${translate(count === 1 ? word : `${word}s`)}`;
  switch (event.k) {
    case 'w': {
      const count = event.c.length + event.u;
      if (event.how === 'slap') {
        const rule = event.why ? SLAP_NAMES[event.why].toLowerCase() : 'pile';
        const rivals = event.cl
          .filter(([seat]) => seat !== event.s)
          .map(([seat, time]) => `${nameOf(game, seat, mySeat, true)} ${ms(time)}`);
        const back = event.back ? (event.s === mySeat ? translate(' You are back in!') : translate(' {0} is back in!', who)) : '';
        const tone = event.s === mySeat ? 'good' : 'gold';
        if (compact) {
          const owner = event.s === mySeat ? translate('Your') : `${who}'s`;
          const tail = rivals.length > 0 ? ` (${rivals.join(', ')})` : '';
          return { id: event.e, text: `${owner} ${rule}, ${ms(event.r)}${tail}.${back}`, tone };
        }
        const tail = rivals.length > 0 ? `, ${rivals.join(', ')}` : '';
        return { id: event.e, text: translate('{0} slapped the {1} in {2}{3}.{4}', who, rule, ms(event.r), tail, back), tone };
      }
      if (event.how === 'honour') {
        const honour = [...event.c].reverse().find((card) => honourTries(card) > 0);
        const name = honour === undefined ? 'honour' : (HONOUR_NAMES[honourTries(honour)] ?? 'honour');
        return {
          id: event.e,
          text: translate('{0} {1} with the {2}: {3}.', who, event.s === mySeat ? translate('win') : translate('wins'), name.toLowerCase(), plural(count, 'card')),
          tone: 'neutral',
        };
      }
      return { id: event.e, text: translate('{0} {1} the pile.', who, event.s === mySeat ? translate('take') : translate('takes')), tone: 'neutral' };
    }
    case 'p':
      if (event.blocked) return { id: event.e, text: translate('{0} slapped with no cards: hand under the pile until it is won.', who), tone: 'danger' };
      return {
        id: event.e,
        text:
          event.c.length > 0
            ? translate('False slap! {0} {1} {2}.', who, event.s === mySeat ? translate('give') : translate('gives'), plural(event.c.length, 'card'))
            : translate('False slap by {0}.', nameOf(game, event.s, mySeat, true)),
        tone: 'danger',
      };
    case 'o':
      if (event.why === 'shuffle')
        return {
          id: event.e,
          text: translate('{0} did not share a secret number in time and {1} this game out.', who, event.s === mySeat ? translate('sit') : translate('sits')),
          tone: 'neutral',
        };
      return {
        id: event.e,
        text: event.s === mySeat ? translate('You left. Your cards go under the pile.') : translate('{0} left. Their cards go under the pile.', who),
        tone: 'neutral',
      };
    default:
      return null;
  }
}

export function Table({
  game,
  mySeat,
  bound,
  width,
  height,
  keysBlocked,
  waiting,
  actions,
  probeRef,
  children,
}: TableProps): React.ReactElement {
  useLanguage();
  const look = useLook();
  const count = game.seats.length;
  const base = mySeat >= 0 ? mySeat : 0;
  const layout = useMemo(() => tableLayout(width, height, count), [count, height, width]);
  const slotOf = useCallback((seat: number): number => (seat - base + count) % count, [base, count]);
  const cardH = layout.card * CARD_RATIO;

  const visibleRef = useRef(new Map<number, number>());
  const topRef = useRef(-1);
  const [shownTop, setTop] = useState(-1);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const slappedRef = useRef(new Set<number>());
  const seqRef = useRef(-1);
  const gameIdRef = useRef('');
  const idRef = useRef(1);
  const nextId = (): number => {
    idRef.current += 1;
    return idRef.current;
  };

  const [pendingState, setPending] = useState<Pending | null>(null);
  const pending =
    pendingState &&
    pendingState.gid === game.id &&
    pendingState.n === game.n + 1 &&
    game.turn === mySeat &&
    game.cl === null &&
    game.phase === 'play'
      ? pendingState
      : null;
  const [first, setFirst] = useState({ gid: game.id, upTo: game.n });
  if (first.gid !== game.id) setFirst({ gid: game.id, upTo: game.n });
  const ownFlips = useRef(new Set<number>());
  const [hands, setHands] = useState<HandView[]>([]);
  const [collect, setCollect] = useState<CollectView | null>(null);
  const [flights, setFlights] = useState<FlightView[]>([]);
  const [toast, setToast] = useState<ToastView | null>(null);
  const [flashes, setFlashes] = useState<FlashView[]>([]);
  const [bounce, setBounce] = useState(0);
  const [dealing, setDealing] = useState<{ gid: string; first: number; total: number } | null>(null);
  const [announce, setAnnounce] = useState('');
  const [felt, setFelt] = useState(false);
  const [held, setHeld] = useState<{ gid: string; n: number } | null>(null);
  const lifted = held !== null && held.gid === game.id && held.n === game.n + 1 && game.turn === mySeat && game.phase === 'play';
  const queuedRef = useRef<{ gid: string; top: number } | null>(null);
  const flipRef = useRef<((stamp: number) => void) | null>(null);
  const [coachSeen, setCoachSeen] = useState(() => {
    try {
      return localStorage.getItem(COACH_KEY) === '1';
    } catch {
      return true;
    }
  });
  const turnKey = game.phase === 'play' && !game.cl ? `${game.id}:${game.n}:${game.k0}:${game.turn}` : '';
  const [idle, setIdle] = useState<{ key: string; left: number } | null>(null);
  const humanTurn = game.seats[game.turn]?.b === 0;
  useEffect(() => {
    if (!turnKey || !humanTurn) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const left = Math.ceil((TURN_MS + 600 - (performance.now() - started)) / 1000);
      const next = left <= 5 && left > 0 ? { key: turnKey, left } : null;
      setIdle((current) => (current?.key === next?.key && current?.left === next?.left ? current : next));
    }, 250);
    return () => {
      window.clearInterval(timer);
    };
  }, [humanTurn, turnKey]);
  const idleLeft = idle && idle.key === turnKey ? idle.left : 0;
  const prevRef = useRef(game);
  const handsRef = useRef(hands);
  const collectRef = useRef(collect);
  const dealingRef = useRef(dealing);
  const pendingRef = useRef(pending);
  const gameRef = useRef(game);
  useLayoutEffect(() => {
    collectRef.current = collect;
    handsRef.current = hands;
    dealingRef.current = dealing;
    pendingRef.current = pending;
    gameRef.current = game;
  });

  const pileRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (bounce === 0 || reducedMotion()) return;
    pileRef.current?.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(0.955) translateY(1px)', offset: 0.28 },
        { transform: 'scale(1.012)', offset: 0.62 },
        { transform: 'scale(1)' },
      ],
      { duration: 220, easing: 'ease-out' },
    );
  }, [bounce]);

  const seenRef = useRef(actions.seen);
  useLayoutEffect(() => {
    seenRef.current = actions.seen;
  }, [actions.seen]);
  const onVisible = useCallback((k: number): void => {
    visibleRef.current.set(k, performance.now());
    seenRef.current(k);
    if (k > topRef.current) {
      topRef.current = k;
      setTop(k);
    }
    const queued = queuedRef.current;
    if (queued && queued.top <= k) {
      queuedRef.current = null;
      if (queued.top === k && queued.gid === gameRef.current.id) flipRef.current?.(performance.now());
    }
  }, []);

  useLayoutEffect(() => {
    const top = topRef.current;
    if (top <= game.n || (pending && pending.n === top)) return;
    let best = -1;
    for (const k of [...visibleRef.current.keys()]) {
      if (k > game.n) visibleRef.current.delete(k);
      else if (k > best) best = k;
    }
    for (const k of [...slappedRef.current]) if (k > game.n) slappedRef.current.delete(k);
    topRef.current = best;
    setTop(best);
  }, [game, pending]);

  useLayoutEffect(() => {
    probeRef.current = {
      top: () => {
        const k = topRef.current;
        const at = visibleRef.current.get(k);
        return k >= 0 && at !== undefined ? { k, at } : null;
      },
    };
    return () => {
      probeRef.current = null;
    };
  }, [probeRef]);

  const later = useCallback((delay: number, run: () => void): void => {
    window.setTimeout(run, delay);
  }, []);

  const showToast = useCallback(
    (message: ToastView): void => {
      setToast(message);
      setAnnounce(message.text);
      later(TOAST_MS, () => {
        setToast((current) => (current?.id === message.id ? null : current));
      });
    },
    [later],
  );

  const flash = useCallback(
    (seat: number, text: string, tone: FlashView['tone']): void => {
      const entry = { id: nextId(), seat, text, tone };
      setFlashes((current) => [...current.filter((item) => item.seat !== seat), entry]);
      later(1800, () => {
        setFlashes((current) => current.filter((item) => item.id !== entry.id));
      });
    },
    [later],
  );

  const addHand = useCallback(
    (seat: number, k: number, soft: boolean): void => {
      setHands((current) => {
        if (current.some((hand) => hand.seat === seat && (hand.k === k || hand.state === 'win'))) return current;
        const kept = current.filter((hand) => hand.state !== 'out' || hand.seat !== seat);
        return [...kept, { id: nextId(), seat, k, slot: freeSlot(kept), state: 'down', soft, label: null }];
      });
      later(HAND_LINGER_MS, () => {
        setHands((current) =>
          current.map((hand) => (hand.seat === seat && hand.k === k && hand.state === 'down' ? { ...hand, state: 'out' } : hand)),
        );
      });
      later(HAND_LINGER_MS + 300, () => {
        setHands((current) => current.filter((hand) => !(hand.seat === seat && hand.k === k && hand.state === 'out')));
      });
    },
    [later],
  );

  useLayoutEffect(() => {
    const prev = prevRef.current;
    prevRef.current = game;
    const fresh = gameIdRef.current !== game.id;
    if (fresh) {
      gameIdRef.current = game.id;
      visibleRef.current = new Map();
      topRef.current = -1;
      slappedRef.current = new Set();
      ownFlips.current = new Set();
      seqRef.current = game.seq;
      queuedRef.current = null;
      setTop(-1);
      setHands([]);
      setCollect(null);
      setFlights([]);
      setFlashes([]);
      setPending(null);
      setToast(null);
      if (game.phase === 'commit' || game.phase === 'reveal') playShuffle();
      return;
    }
    const before = seqRef.current;
    seqRef.current = game.seq;
    if (game.phase === 'play' && game.n === 0 && game.log.length === 0 && !dealingRef.current && before !== game.seq) {
      const total = game.stacks.reduce((sum, stack) => sum + stack.length, 0);
      setDealing({ gid: game.id, first: game.turn, total });
      playDeal(total, (DEAL_MS * 0.8) / 1000);
      later(DEAL_MS, () => {
        setDealing(null);
      });
    }
    const events = game.log.filter((event) => event.e > before);
    for (const event of events) {
      if (event.k === 'f') {
        if (!ownFlips.current.has(event.n)) playThrow();
        if (honourTries(event.c) > 0) later(THROW_MS, playHonour);
        continue;
      }
      const message = describe(game, event, mySeat, width < 600);
      if (message) showToast(message);
      if (event.k === 'p')
        flash(
          event.s,
          event.blocked ? translate('Hand under the pile') : event.c.length > 0 ? translate('False slap, -{0}', event.c.length) : translate('False slap'),
          'danger',
        );
      if (event.k === 'w') {
        topRef.current = -1;
        setTop(-1);
        queuedRef.current = null;
        const id = nextId();
        const hold = holdMs(event.how);
        const k0 = prev.id === game.id && prev.pile.length === event.c.length ? prev.k0 : game.k0 - event.c.length;
        setCollect({ id, seat: event.s, cards: event.c, k0, under: event.u, phase: 'hold' });
        setHands((current) => {
          const next = current.map((hand): HandView => {
            const claim = event.cl.find(([seat]) => seat === hand.seat);
            const label = claim ? ms(claim[1]) : null;
            return hand.seat === event.s ? { ...hand, state: 'win', label } : { ...hand, state: 'out', label };
          });
          if (!next.some((hand) => hand.seat === event.s)) {
            next.push({
              id: nextId(),
              seat: event.s,
              k: -1,
              slot: freeSlot(next),
              state: 'win',
              soft: event.how !== 'slap',
              label: event.how === 'slap' ? ms(event.r) : null,
            });
          }
          return next;
        });
        later(hold, () => {
          setCollect((current) => (current?.id === id ? { ...current, phase: 'slide' } : current));
          setHands((current) => current.map((hand) => ({ ...hand, state: 'out' })));
          playSweep(event.c.length + event.u);
        });
        later(hold + SLIDE_MS, () => {
          setCollect((current) => (current?.id === id ? null : current));
          setHands([]);
          flash(event.s, `+${event.c.length + event.u}`, 'gold');
          requestAnimationFrame(() => {
            const queued = queuedRef.current;
            if (queued?.top !== -1 || queued.gid !== gameRef.current.id) return;
            queuedRef.current = null;
            flipRef.current?.(performance.now());
          });
        });
        if (event.how === 'slap' && !handsRef.current.some((hand) => hand.seat === event.s)) playSlap(0.8);
      } else if (event.k === 'end') {
        if (event.s !== null) later(HAND_MS + SLIDE_MS, playWin);
      } else if (event.k === 'p') {
        playBuzz();
        if (event.c.length > 0) {
          const flight = { id: nextId(), seat: event.s, count: event.c.length };
          setFlights((current) => [...current, flight]);
          later(520, () => {
            setFlights((current) => current.filter((entry) => entry.id !== flight.id));
          });
        }
      }
    }
  }, [flash, game, later, mySeat, showToast, width]);

  useEffect(() => {
    if (!pendingState) return;
    const timer = window.setTimeout(() => {
      setPending((current) => (current === pendingState ? null : current));
    }, PENDING_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [pendingState]);

  useEffect(() => {
    if (!held) return;
    const timer = window.setTimeout(() => {
      setHeld((current) => (current === held ? null : current));
    }, PENDING_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [held]);

  const { onSlap, onLate, slap: sendSlap, flip: sendFlip } = actions;
  useEffect(
    () =>
      onSlap((slap) => {
        if (slap.seat === mySeat || slap.k < gameRef.current.k0) return;
        addHand(slap.seat, slap.k, false);
        setBounce((value) => value + 1);
        playSlap(0.75);
      }),
    [addHand, mySeat, onSlap],
  );
  useEffect(
    () =>
      onLate((late) => {
        showToast({
          id: -nextId(),
          text: late.why === 'claim' ? translate('Too late: the pile was already won.') : translate('Too late: the next card landed first.'),
          tone: 'neutral',
        });
      }),
    [onLate, showToast],
  );

  const coachDone = useCallback((): void => {
    setCoachSeen(true);
    try {
      localStorage.setItem(COACH_KEY, '1');
    } catch {
      return;
    }
  }, []);

  const canAct = game.phase === 'play' && mySeat >= 0 && bound;
  const doSlap = useCallback(
    (stamp: number): void => {
      const current = gameRef.current;
      if (!canAct || !canSlap(current, mySeat) || collectRef.current || dealingRef.current) return;
      const k = topRef.current;
      const at = visibleRef.current.get(k);
      const mine = pendingRef.current?.n === k;
      if (k < current.k0 || (k > current.n && !mine) || at === undefined || slappedRef.current.has(k)) return;
      slappedRef.current.add(k);
      sendSlap(k, Math.max(0, stamp - at));
      addHand(mySeat, k, false);
      setBounce((value) => value + 1);
      playSlap(1);
      navigator.vibrate?.(28);
      coachDone();
    },
    [addHand, canAct, coachDone, mySeat, sendSlap],
  );

  const doFlip = useCallback(
    (stamp: number): void => {
      const current = gameRef.current;
      if (!canAct || current.turn !== mySeat || current.cl || dealingRef.current || pendingRef.current) return;
      if (collectRef.current) {
        queuedRef.current = { gid: current.id, top: -1 };
        return;
      }
      const card = current.stacks[mySeat]?.[0];
      if (card === undefined) return;
      const top = current.pile.length > 0 ? current.n : -1;
      if (top >= 0 && topRef.current < top) {
        queuedRef.current = { gid: current.id, top };
        return;
      }
      const d = top >= 0 ? stamp - (visibleRef.current.get(top) ?? stamp) : 0;
      if (!sendFlip(top, Math.max(0, d))) return;
      queuedRef.current = null;
      const n = current.n + 1;
      if (top < 0 || slapRuleAt(current, top) === null) {
        playThrow();
        ownFlips.current.add(n);
        setPending({ gid: current.id, n, card });
      } else setHeld({ gid: current.id, n });
    },
    [canAct, mySeat, sendFlip],
  );
  useLayoutEffect(() => {
    flipRef.current = doFlip;
  }, [doFlip]);

  const keysActive = canAct && !keysBlocked;
  useEffect(() => {
    if (!keysActive) return;
    const isSlap = (event: KeyboardEvent): boolean => event.code === 'Space' || event.key === ' ';
    const isFlip = (event: KeyboardEvent): boolean => event.key === 'Enter' || event.key.toLowerCase() === 'f';
    const skip = (event: KeyboardEvent): boolean =>
      event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target) || isFocusedControl(event.target, rootRef.current);
    const down = (event: KeyboardEvent): void => {
      if (skip(event)) return;
      if (!isSlap(event) && !isFlip(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (isSlap(event)) doSlap(event.timeStamp);
      else doFlip(event.timeStamp);
    };
    const up = (event: KeyboardEvent): void => {
      if (skip(event)) return;
      if (!isSlap(event) && !isFlip(event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, [doFlip, doSlap, keysActive]);

  const seatStack = (seat: number): Point => layout.stacks[slotOf(seat)] ?? layout.center;
  const seatRotation = (seat: number): number => degrees((layout.angles[slotOf(seat)] ?? Math.PI / 2) - Math.PI / 2);
  const offsetOf = (point: Point): Point => ({ x: point.x - layout.center.x, y: point.y - layout.center.y });

  const pileCards: { k: number; card: number; seat: number }[] = [];
  const flips = new Map<number, number>();
  for (const event of game.log) if (event.k === 'f') flips.set(event.n, event.s);
  game.pile.forEach((card, index) => {
    const k = game.k0 + index;
    pileCards.push({ k, card, seat: flips.get(k) ?? -1 });
  });
  if (pending && pending.gid === game.id && pending.n === game.n + 1) pileCards.push({ k: pending.n, card: pending.card, seat: mySeat });
  const shown = pileCards.slice(-VISIBLE_PILE);
  const flightCards = flights.reduce((sum, flight) => sum + flight.count, 0);
  const under = game.under.slice(0, Math.max(0, game.under.length - flightCards));
  const shownCards = (seat: number): number => {
    let value = cardsOf(game, seat);
    if (seat === mySeat && pending && pending.n === game.n + 1) value -= 1;
    if (collect && collect.seat === seat) value -= collect.cards.length + collect.under;
    return Math.max(0, value);
  };
  const myCards = mySeat >= 0 ? shownCards(mySeat) : 0;
  const landed = game.pile.length === 0 || shownTop >= game.n;
  const turnSeat = game.phase === 'play' && !game.cl && !collect && !dealing && landed ? game.turn : -1;
  const myTurn = canAct && turnSeat === mySeat;
  const slapReady = canAct && canSlap(game, mySeat);
  const crowded = count > 5;

  const handPlace = (seat: number, index: number): { x: number; y: number; r: number; x0: number; y0: number } => {
    const angle = layout.angles[slotOf(seat)] ?? Math.PI / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const spread = ((index % 3) - 1) * layout.card * 0.12;
    const reach = cardH * 0.28;
    return {
      x: dx * reach - dy * spread,
      y: dy * reach + dx * spread,
      r: degrees(angle) - 90 + ((seat * 7) % 11) - 5,
      x0: dx * (reach + layout.card * 1.3),
      y0: dy * (reach + layout.card * 1.3),
    };
  };

  const badgeAt = (seat: number, cardWidth: number): Point => {
    if (seat === mySeat)
      return crowded ? { x: 0, y: cardWidth * CARD_RATIO * 0.5 - 16 } : { x: cardWidth * 0.5 + 22, y: -cardWidth * 0.45 };
    const angle = layout.angles[slotOf(seat)] ?? Math.PI / 2;
    if (layout.flat && Math.sin(angle) < -0.99) return { x: -(cardWidth / 2 + 20), y: 0 };
    const reach = cardWidth * CARD_RATIO * 0.5 + 14;
    return { x: -Math.cos(angle) * reach, y: -Math.sin(angle) * reach };
  };
  const underPlace = (index: number): { x: number; y: number; r: number } => {
    const hash = hashInt(`${game.id}:u${index}`);
    const side = index % 2 === 0 ? 1 : -1;
    return { x: side * layout.card * (0.24 + index * 0.06), y: (index - 1) * 6, r: 90 + ((hash % 40) - 20) };
  };
  const handWidth = layout.card * 1.18;
  const toastWide = width >= 760;
  const collectTarget = collect ? offsetOf(seatStack(collect.seat)) : { x: 0, y: 0 };
  const obstacles = (withMine: boolean): { x: number; y: number; w: number; h: number; weight: number }[] => {
    const list = game.seats.flatMap((_, seat) => {
      const stack = seatStack(seat);
      const cardWidth = seat === mySeat ? layout.myCard : layout.seatCard;
      const size = cardWidth * CARD_RATIO * 0.6 + 14;
      const badge = layout.seats[slotOf(seat)] ?? layout.center;
      const countAt = badgeAt(seat, cardWidth);
      const own = seat === mySeat && !withMine;
      return [
        ...(own ? [] : [{ x: stack.x - size, y: stack.y - size, w: size * 2, h: size * 2, weight: 1 }]),
        { x: badge.x - 60, y: badge.y - layout.avatar / 2 - 8, w: 120, h: layout.avatar + 40, weight: 3 },
        ...(own ? [] : [{ x: stack.x + countAt.x - 20, y: stack.y + countAt.y - 13, w: 40, h: 26, weight: 4 }]),
      ];
    });
    list.push({
      x: layout.center.x - layout.card * 0.8,
      y: layout.center.y - cardH * 0.6,
      w: layout.card * 1.6,
      h: cardH * 1.2,
      weight: 10,
    });
    return list;
  };
  const overlapCost = (list: ReturnType<typeof obstacles>, left: number, top: number, w: number, h: number): number =>
    list.reduce((sum, box) => {
      const dx = Math.min(left + w, box.x + box.w) - Math.max(left, box.x);
      const dy = Math.min(top + h, box.y + box.h) - Math.max(top, box.y);
      return dx > 0 && dy > 0 ? sum + dx * dy * box.weight : sum;
    }, 0);
  const hintPlace = (text: string, short: string): { left: number; top: number; text: string } => {
    const stack = seatStack(mySeat);
    const mine = layout.seats[0] ?? stack;
    const w = text.length * 7.6 + 22;
    const h = 28;
    const halfW = layout.myCard / 2;
    const list = obstacles(false);
    const options = [
      { left: stack.x + halfW + 14, top: stack.y - h / 2 },
      { left: stack.x - halfW - 14 - w, top: stack.y - h / 2 },
      ...(layout.portrait ? [{ left: mine.x - w / 2, top: mine.y + layout.avatar / 2 + 30 }] : []),
    ];
    const fits = options.find(
      (option) =>
        option.left >= 4 &&
        option.left + w <= width - 4 &&
        option.top + h <= height - 4 &&
        overlapCost(list, option.left, option.top, w, h) === 0,
    );
    if (fits) return { ...fits, text };
    const narrowW = short.length * 7.6 + 22;
    return { left: stack.x - narrowW / 2, top: stack.y - layout.myCard * CARD_RATIO * 0.3 - h / 2, text: short };
  };
  const bannerTop = (text: string, isToast: boolean): number => {
    const bannerW = Math.min(width - 24, text.length * (layout.narrow ? 7.2 : 8) + 64);
    const bannerH = 34;
    const left = layout.center.x - bannerW / 2;
    const blocked = obstacles(true).map((box) => (box.weight === 1 ? { ...box, weight: 8 } : box));
    if (hintAt) blocked.push({ x: hintAt.left, y: hintAt.top, w: hintAt.text.length * 7.6 + 22, h: 28, weight: 6 });
    blocked.push({ x: 0, y: 0, w: 176, h: 60, weight: 8 }, { x: width - 168, y: 0, w: 168, h: 60, weight: 8 });
    blocked.push({ x: 0, y: height - 60, w: 176, h: 60, weight: 8 }, { x: width - 176, y: height - 60, w: 176, h: 60, weight: 8 });
    if (!isToast && !layout.flat)
      blocked.push(
        toastWide ? { x: width / 2 - 260, y: 12, w: 520, h: 48, weight: 8 } : { x: 0, y: height - 72, w: width, h: 72, weight: 8 },
      );
    const pileTop = layout.center.y - cardH * 0.62;
    const pileBottom = layout.center.y + cardH * 0.62;
    let best = 8;
    let lowest = Number.POSITIVE_INFINITY;
    for (let top = 4; top + bannerH <= height - 4; top += 4) {
      const gap = top + bannerH <= pileTop ? pileTop - top - bannerH : top >= pileBottom ? top - pileBottom : 0;
      const value = overlapCost(blocked, left, top, bannerW, bannerH) + gap * 4;
      if (value < lowest) {
        lowest = value;
        best = top;
      }
    }
    return best;
  };
  const challengeText = (() => {
    if (game.phase !== 'play' || collect) return null;
    if (game.cl) {
      const owner = nameOf(game, game.cl.s, mySeat);
      return game.cl.how === 'honour'
        ? translate('{0} {1} the challenge', owner, game.cl.s === mySeat ? translate('win') : translate('wins'))
        : translate('{0} {1} the pile', owner, game.cl.s === mySeat ? translate('take') : translate('takes'));
    }
    if (!game.ch) return null;
    const honour = HONOUR_NAMES[game.ch.m] ?? translate('Honour');
    const target = game.turn === mySeat ? translate('You have') : translate('{0} has', game.seats[game.turn]?.n ?? '');
    return translate('{0}: {1} {2} {3} left', honour, target, game.ch.t, game.ch.t === 1 ? translate('try') : translate('tries'));
  })();

  const hint = (() => {
    if (!canAct) return null;
    if (myTurn && myCards > 0) return POINTER_CAN_HOVER ? translate('Your turn: press F') : translate('Tap your cards to flip');
    return null;
  })();
  const idleText =
    idleLeft > 0 && turnSeat >= 0 ? (turnSeat === mySeat ? translate('Flipping for you in {0}', idleLeft) : translate('Auto flip in {0}', idleLeft)) : null;
  const coachOn = !coachSeen && canAct && !dealing && game.phase === 'play' && canSlap(game, mySeat);
  const coachText = POINTER_CAN_HOVER ? translate('Press Space to slap a double') : translate('Tap the pile to slap a double');
  const flat = layout.flat;
  const hintAt = hint ? hintPlace(hint, POINTER_CAN_HOVER ? translate('Press F') : translate('Tap to flip')) : null;
  const waitingText = waiting && game.phase === 'play' ? translate('Waiting for {0}', waiting) : null;
  const bannerWanted = waitingText ?? challengeText ?? (coachOn ? coachText : null);
  const bannerY = bannerWanted ? bannerTop(bannerWanted, false) : 0;
  const bannerText = toast && (flat || (!toastWide && bannerY > height - 110)) ? null : bannerWanted;

  const flashPlace = (seat: number, text: string): { x: number; y: number; shift: string } => {
    const point = layout.seats[slotOf(seat)] ?? layout.center;
    const stack = seatStack(seat);
    const cardWidth = seat === mySeat ? layout.myCard : layout.seatCard;
    const reach = cardWidth * CARD_RATIO * 0.5 + 6;
    const w = text.length * 7.6 + 24;
    const h = 26;
    const half = layout.avatar / 2 + 8;
    const away = stack.x >= point.x ? -1 : 1;
    const options = [
      {
        x: point.x + away * half,
        y: point.y,
        left: away < 0 ? point.x - half - w : point.x + half,
        top: point.y - h / 2,
        shift: away < 0 ? '-100%, -50%' : '0, -50%',
      },
      {
        x: point.x - away * half,
        y: point.y,
        left: away < 0 ? point.x + half : point.x - half - w,
        top: point.y - h / 2,
        shift: away < 0 ? '0, -50%' : '-100%, -50%',
      },
      { x: point.x, y: point.y - half, left: point.x - w / 2, top: point.y - half - h, shift: '-50%, -100%' },
    ];
    const fits = (option: (typeof options)[number]): boolean =>
      option.left >= 4 &&
      option.left + w <= width - 4 &&
      option.top >= 4 &&
      (option.left + w < stack.x - reach ||
        stack.x + reach < option.left ||
        option.top + h < stack.y - reach ||
        stack.y + reach < option.top);
    const chosen = options.find(fits) ?? options[2] ?? options[0];
    return { x: chosen?.x ?? point.x, y: chosen?.y ?? point.y, shift: chosen?.shift ?? '-50%, -50%' };
  };
  useEffect(() => {
    if (!coachOn) return;
    const timer = window.setTimeout(coachDone, COACH_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [coachDone, coachOn]);

  return (
    <div ref={rootRef} style={{ position: 'absolute', inset: 0, overflow: 'hidden', userSelect: 'none', WebkitUserSelect: 'none' }}>
      <Announce text={announce} />
      <div
        aria-hidden
        style={{
          position: 'absolute',
          left: layout.center.x,
          top: layout.center.y,
          width: layout.portrait ? layout.table.h : layout.table.w,
          height: layout.portrait ? layout.table.w : layout.table.h,
          transform: `translate(-50%, -50%)${layout.portrait ? ' rotate(90deg)' : ''}`,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: '3% 2.5%',
            borderRadius: 9999,
            backgroundColor: '#0f4a2a',
            border: `${Math.round(layout.table.h * 0.045)}px solid #4a1712`,
            boxSizing: 'border-box',
          }}
        />
        <img
          src={TABLE_ART}
          alt=""
          draggable={false}
          onLoad={() => {
            setFelt(true);
          }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: felt ? 1 : 0, transition: 'opacity 240ms ease' }}
        />
      </div>
      {game.seats.map((_, seat) => {
        const point = seatStack(seat);
        const isMine = seat === mySeat;
        const width = isMine ? layout.myCard : layout.seatCard;
        const cards = shownCards(seat);
        return (
          <div
            key={`stack${seat}`}
            aria-hidden={isMine && canAct ? true : undefined}
            aria-label={isMine ? translate('Your stack, {0} cards', cards) : translate("{0}'s cards", game.seats[seat]?.n ?? '')}
            style={{
              position: 'absolute',
              left: point.x,
              top: point.y,
              transform: 'translate(-50%, -50%)',
              zIndex: 3,
              pointerEvents: 'none',
              opacity: dealing ? 0 : 1,
              transition: 'opacity 260ms ease',
            }}
          >
            <Stack
              count={cards}
              width={width}
              rotation={seatRotation(seat)}
              lift={isMine && myTurn && !lifted}
              raised={isMine && lifted}
              dim={game.aw.includes(seat)}
            />
            <span
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: `translate(calc(-50% + ${badgeAt(seat, width).x}px), calc(-50% + ${badgeAt(seat, width).y}px))`,
                minWidth: 24,
                height: 22,
                padding: '0 7px',
                boxSizing: 'border-box',
                borderRadius: 999,
                backgroundColor: PLATE,
                color: '#ffffff',
                fontFamily: fontName.head,
                fontSize: 13,
                lineHeight: '22px',
                textAlign: 'center',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {cards}
            </span>
          </div>
        );
      })}
      {mySeat >= 0 && canAct ? (
        <div
          role="button"
          aria-label={translate('Your cards, {0} left. Flip the top card', myCards)}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            doFlip(event.timeStamp);
          }}
          style={{
            position: 'absolute',
            left: seatStack(mySeat).x,
            top: seatStack(mySeat).y,
            width: layout.myCard + 16,
            height: layout.myCard * CARD_RATIO + 16,
            transform: 'translate(-50%, -50%)',
            zIndex: 9,
            cursor: myTurn ? 'pointer' : 'default',
            touchAction: 'manipulation',
          }}
        />
      ) : null}
      {game.seats.map((_, seat) => (
        <SeatBadge
          key={`seat${seat}`}
          game={game}
          seat={seat}
          point={layout.seats[slotOf(seat)] ?? layout.center}
          layout={layout}
          isMe={seat === mySeat}
          turn={seat === turnSeat}
        />
      ))}

      <div
        role={slapReady ? 'button' : undefined}
        aria-label={slapReady ? translate('Slap the pile') : translate('The pile')}
        onPointerDown={(event) => {
          if (event.button !== 0 || !slapReady) return;
          event.preventDefault();
          doSlap(event.timeStamp);
        }}
        style={{
          position: 'absolute',
          left: layout.center.x - layout.card * 1.05,
          top: layout.center.y - cardH * 0.78,
          width: layout.card * 2.1,
          height: cardH * 1.56,
          borderRadius: 999,
          zIndex: 8,
          cursor: slapReady ? 'pointer' : 'default',
          touchAction: 'manipulation',
        }}
      />
      <div
        style={{ position: 'absolute', left: layout.center.x, top: layout.center.y, width: 0, height: 0, zIndex: 4, pointerEvents: 'none' }}
      >
        <div ref={pileRef} style={{ position: 'absolute', left: 0, top: 0, perspective: 900 }}>
          {game.phase === 'play'
            ? game.blk.map((seat) => {
                const place = handPlace(seat, 1);
                const angle = layout.angles[slotOf(seat)] ?? Math.PI / 2;
                const push = cardH * 0.42;
                return (
                  <div
                    key={`b${seat}`}
                    aria-label={translate("{0}'s hand is under the pile", game.seats[seat]?.n ?? '')}
                    style={{
                      position: 'absolute',
                      left: -handWidth / 2,
                      top: -handWidth * 0.66,
                      zIndex: 1,
                      transform: `translate(${place.x + Math.cos(angle) * push}px, ${place.y + Math.sin(angle) * push}px) rotate(${place.r}deg)`,
                    }}
                  >
                    <HandArt color={game.seats[seat]?.c ?? '#888888'} width={handWidth} />
                  </div>
                );
              })
            : null}
          {under.slice(0, 4).map((_, index) => {
            const place = underPlace(index);
            return (
              <div
                key={`u${index}`}
                style={{
                  position: 'absolute',
                  left: -layout.card / 2,
                  top: -cardH / 2,
                  transform: `translate(${place.x}px, ${place.y}px) rotate(${place.r}deg)`,
                }}
              >
                <CardBack width={layout.card} />
              </div>
            );
          })}
          {shown.map((entry, index) => {
            const place = messy(game.id, entry.k, layout.card);
            const fromSeat = entry.seat >= 0 ? offsetOf(seatStack(entry.seat)) : { x: 0, y: -cardH };
            return (
              <PileCard
                key={`c${entry.k}`}
                k={entry.k}
                card={entry.card}
                width={layout.card}
                place={place}
                from={{ ...fromSeat, r: entry.seat >= 0 ? seatRotation(entry.seat) : 0 }}
                animate={first.gid !== game.id || entry.k > first.upTo}
                z={10 + index}
                onVisible={onVisible}
              />
            );
          })}
          {collect ? (
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                zIndex: 30,
                animation: collect.phase === 'slide' ? `bc-collect ${SLIDE_MS}ms cubic-bezier(0.4, 0, 0.6, 1) both` : undefined,
                ['--cx' as string]: `${collectTarget.x}px`,
                ['--cy' as string]: `${collectTarget.y}px`,
                ['--cr' as string]: `${seatRotation(collect.seat)}deg`,
              }}
            >
              {Array.from({ length: Math.min(4, collect.under) }, (_, index) => {
                const place = underPlace(index);
                return (
                  <div
                    key={`xu${index}`}
                    style={{
                      position: 'absolute',
                      left: -layout.card / 2,
                      top: -cardH / 2,
                      transform: `translate(${place.x}px, ${place.y}px) rotate(${place.r}deg)`,
                    }}
                  >
                    <CardBack width={layout.card} />
                  </div>
                );
              })}
              {collect.cards.slice(-VISIBLE_PILE).map((card, index, list) => {
                const k = collect.k0 + collect.cards.length - list.length + index;
                const place = messy(game.id, k, layout.card);
                return (
                  <div
                    key={`x${k}`}
                    style={{
                      position: 'absolute',
                      left: -layout.card / 2,
                      top: -cardH / 2,
                      transform: `translate(${place.x}px, ${place.y}px) rotate(${place.r}deg)`,
                    }}
                  >
                    <Card card={card} width={layout.card} />
                  </div>
                );
              })}
            </div>
          ) : null}
          {flights.map((flight) => {
            const from = offsetOf(seatStack(flight.seat));
            const land = underPlace(Math.min(3, Math.max(0, game.under.length - flight.count)));
            return (
              <div
                key={`f${flight.id}`}
                style={{
                  position: 'absolute',
                  left: -layout.card / 2,
                  top: -cardH / 2,
                  zIndex: 2,
                  animation: 'bc-slide 480ms cubic-bezier(0.3, 0.7, 0.3, 1) both',
                  ['--sx' as string]: `${from.x}px`,
                  ['--sy' as string]: `${from.y}px`,
                  ['--sr' as string]: `${seatRotation(flight.seat)}deg`,
                  ['--ex' as string]: `${land.x}px`,
                  ['--ey' as string]: `${land.y}px`,
                  ['--er' as string]: `${land.r}deg`,
                }}
              >
                <CardBack width={layout.card} />
              </div>
            );
          })}
          {hands.map((hand, index) => {
            const place = handPlace(hand.seat, hand.slot);
            const color = game.seats[hand.seat]?.c ?? '#888888';
            return (
              <div
                key={`h${hand.id}`}
                className={hand.state === 'out' ? 'bc-hand-out' : 'bc-hand-in'}
                style={{
                  position: 'absolute',
                  left: -handWidth / 2,
                  top: -handWidth * 0.66,
                  zIndex: hand.state === 'win' ? 40 : 41 + index,
                  transform: `translate(${place.x}px, ${place.y}px) rotate(${place.r}deg)`,
                  ['--hx' as string]: `${place.x}px`,
                  ['--hy' as string]: `${place.y}px`,
                  ['--hr' as string]: `${place.r}deg`,
                  ['--h0x' as string]: `${place.x0}px`,
                  ['--h0y' as string]: `${place.y0}px`,
                  animationDuration: hand.soft && hand.state !== 'out' ? '260ms' : undefined,
                }}
              >
                <HandArt color={color} width={handWidth} />
              </div>
            );
          })}
          {hands
            .filter((hand) => hand.label && hand.state === 'win')
            .map((hand) => {
              const place = handPlace(hand.seat, 0);
              return (
                <div
                  key={`l${hand.id}`}
                  className="bc-toast"
                  style={{
                    position: 'absolute',
                    left: place.x0 * 0.62,
                    top: place.y0 * 0.62 - 12,
                    zIndex: 60,
                    padding: '3px 10px',
                    borderRadius: 999,
                    backgroundColor: game.seats[hand.seat]?.c ?? PLATE,
                    color: '#ffffff',
                    fontFamily: fontName.head,
                    fontSize: 14,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {nameOf(game, hand.seat, mySeat)} {hand.label}
                </div>
              );
            })}
        </div>
      </div>

      {game.phase === 'commit' || game.phase === 'reveal' ? (
        <div
          role="status"
          aria-label={translate('Shuffling')}
          style={{
            position: 'absolute',
            left: layout.center.x,
            top: layout.center.y,
            transform: 'translate(-50%, -50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            zIndex: 5,
          }}
        >
          <div style={{ position: 'relative', width: layout.card, height: cardH }}>
            <div style={{ position: 'absolute', inset: 0 }}>
              <CardBack width={layout.card} />
            </div>
            <div className="bc-riffle" style={{ position: 'absolute', inset: 0 }}>
              <CardBack width={layout.card} />
            </div>
          </div>
          <span
            style={{
              padding: '4px 12px',
              borderRadius: 999,
              backgroundColor: PLATE,
              color: '#ffffff',
              fontFamily: fontName.sans,
              fontSize: 14,
            }}
          >
            {game.phase === 'commit' ? translate('Shuffling together') : translate('Dealing')}
          </span>
        </div>
      ) : null}

      {dealing && dealing.gid === game.id ? (
        <div
          style={{
            position: 'absolute',
            left: layout.center.x,
            top: layout.center.y,
            width: 0,
            height: 0,
            zIndex: 5,
            pointerEvents: 'none',
          }}
        >
          {[0, 1, 2, 3].map((layer) => (
            <div
              key={`deck${layer}`}
              style={{
                position: 'absolute',
                left: -layout.seatCard / 2 - layer * 1.2,
                top: (-layout.seatCard * CARD_RATIO) / 2 - layer * 1.6,
                animation: `bc-deck-out ${Math.round(DEAL_MS * 0.8 * (1 - layer * 0.22))}ms linear both`,
              }}
            >
              <CardBack width={layout.seatCard} />
            </div>
          ))}
          {Array.from({ length: dealing.total }, (_, index) => {
            const seat = (dealing.first + index) % count;
            const target = offsetOf(seatStack(seat));
            const step = (DEAL_MS * 0.8) / dealing.total;
            return (
              <div
                key={index}
                style={{
                  position: 'absolute',
                  left: -layout.seatCard / 2,
                  top: (-layout.seatCard * CARD_RATIO) / 2,
                  opacity: 0,
                  animation: `bc-deal 300ms cubic-bezier(0.3, 0.7, 0.3, 1) ${Math.round(index * step)}ms both`,
                  ['--dx' as string]: `${target.x}px`,
                  ['--dy' as string]: `${target.y}px`,
                  ['--dr' as string]: `${seatRotation(seat)}deg`,
                }}
              >
                <CardBack width={layout.seatCard} />
              </div>
            );
          })}
        </div>
      ) : null}

      {bannerText ? (
        <div
          key={bannerText}
          className="bc-toast"
          role="status"
          style={{
            position: 'absolute',
            left: layout.center.x,
            top: bannerY,
            zIndex: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 12px',
            borderRadius: 999,
            backgroundColor: game.cl && bannerText === challengeText ? 'rgba(242, 193, 78, 0.95)' : PLATE,
            color: game.cl && bannerText === challengeText ? '#1c1606' : '#ffffff',
            fontFamily: fontName.head,
            fontSize: layout.narrow ? 13 : 15,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {game.ch && !game.cl && bannerText === challengeText ? (
            <span style={{ display: 'flex', gap: 3 }}>
              {Array.from({ length: game.ch.m }, (_, index) => (
                <span
                  key={index}
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    backgroundColor: index < (game.ch?.t ?? 0) ? '#ff8a3d' : 'rgba(255,255,255,0.25)',
                  }}
                />
              ))}
            </span>
          ) : null}
          {bannerText}
        </div>
      ) : null}

      {toast ? (
        <div
          key={toast.id}
          className="bc-toast"
          role="status"
          style={{
            position: 'absolute',
            left: flat ? layout.center.x : '50%',
            top: flat ? bannerTop(toast.text, true) : toastWide ? 18 : undefined,
            bottom: flat || toastWide ? undefined : 10,
            zIndex: 40,
            width: 'max-content',
            maxWidth: Math.max(200, width - 2 * (flat ? 24 : toastWide ? 180 : layout.narrow ? 64 : 190)),
            boxSizing: 'border-box',
            padding: '7px 14px',
            borderRadius: 18,
            backgroundColor:
              toast.tone === 'danger'
                ? 'rgba(214, 54, 60, 0.95)'
                : toast.tone === 'good'
                  ? 'rgba(19, 138, 90, 0.95)'
                  : toast.tone === 'gold'
                    ? 'rgba(242, 193, 78, 0.96)'
                    : PLATE,
            color: toast.tone === 'gold' ? '#1c1606' : '#ffffff',
            fontFamily: fontName.sans,
            fontSize: layout.narrow ? 13 : 15,
            lineHeight: 1.3,
            textAlign: 'center',
            whiteSpace: 'normal',
            textWrap: 'balance',
            pointerEvents: 'none',
          }}
        >
          {toast.text}
        </div>
      ) : null}

      {idleLeft > 0 && turnSeat >= 0 && idleText ? (
        <div
          role="timer"
          className="bc-fade"
          style={{
            position: 'absolute',
            left: flashPlace(turnSeat, idleText).x,
            top: flashPlace(turnSeat, idleText).y,
            transform: `translate(${flashPlace(turnSeat, idleText).shift})`,
            zIndex: 23,
            padding: '3px 10px',
            borderRadius: 999,
            backgroundColor: PLATE,
            color: '#ffffff',
            fontFamily: fontName.sans,
            fontSize: 13,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {idleText}
        </div>
      ) : null}
      {flashes.map((item) => {
        const place = flashPlace(item.seat, item.text);
        return (
          <div
            key={`flash${item.id}`}
            className={item.tone === 'danger' ? 'bc-shake' : 'bc-rise'}
            style={{ position: 'absolute', left: place.x, top: place.y, zIndex: 22, pointerEvents: 'none' }}
          >
            <span
              style={{
                display: 'block',
                transform: `translate(${place.shift})`,
                padding: '3px 10px',
                borderRadius: 999,
                backgroundColor: item.tone === 'danger' ? 'rgba(214, 54, 60, 0.95)' : 'rgba(242, 193, 78, 0.97)',
                color: item.tone === 'danger' ? '#ffffff' : '#1c1606',
                fontFamily: fontName.head,
                fontSize: 14,
                whiteSpace: 'nowrap',
              }}
            >
              {item.text}
            </span>
          </div>
        );
      })}

      {hint ? (
        <div
          style={{
            position: 'absolute',
            left: hintAt?.left,
            top: hintAt?.top,
            zIndex: 10,
            padding: '5px 11px',
            borderRadius: 999,
            backgroundColor: 'rgba(242, 193, 78, 0.95)',
            color: '#1c1606',
            fontFamily: fontName.head,
            fontSize: 14,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {hintAt?.text}
        </div>
      ) : null}

      {mySeat >= 0 && !bound && game.phase !== 'over' ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 12,
            transform: 'translateX(-50%)',
            zIndex: 20,
            padding: '6px 12px',
            borderRadius: 999,
            backgroundColor: withAlpha(look.text, 0.08),
            color: look.text,
            fontFamily: fontName.sans,
            fontSize: 14,
          }}
        >
          {translate('Getting your seat back')}
        </div>
      ) : null}
      {children}
    </div>
  );
}

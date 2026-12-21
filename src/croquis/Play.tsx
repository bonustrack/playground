import { useNumbers, useText } from './language';
import { IconCheckCircle2 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckCircle2';
import { IconCheckmark1Small } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1Small';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { IconPencil } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPencil';
import { IconSend } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSend';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { FLAT_MENU } from '../components/Select';
import { ACTIVITY_CLOSE_SPACE, ICON_SIZE } from '../ui';
import { Paper, Toolbar, railWidth, type Pen } from './Board';
import type { WireOp } from './ink';
import { Recap } from './Recap';
import {
  LEVEL_MULT,
  MAX_GUESS_LENGTH,
  PICK_MS,
  SPIN_MS,
  TEAM_PICK_MS,
  teamOf,
  drawerPoints,
  guessPoints,
  teamReward,
  type Player,
  type Square,
  type Team,
} from './rules';
import {
  FaceBubble,
  LEVEL_NAMES,
  RoundButton,
  SQUARE_ICONS,
  SQUARE_NAMES,
  Sheet,
  Splash,
  SquareChip,
  TEAM_NAMES,
  squareColor,
  useClock,
  useLook,
  useSize,
} from './parts';
import type { ChatLine, CroquisModel } from './useCroquis';
import { CATEGORIES } from './words';

const REVEAL_WAIT_MS = 6000;
const SIDE_WIDTH = 300;
const SHORT_HEIGHT = 520;

function remaining(at: number, ms: number, now: number): number {
  return Math.max(0, Math.min(ms, at + ms - now));
}

function LiveScore({ model }: { model: CroquisModel }): React.ReactElement | null {
  const { duration } = useNumbers();
  const translate = useText();
  const look = useLook();
  const { game, turn, me, amDrawer, myDrawer, sheets, found } = model;
  const now = useClock(150, game?.mode === 'ffa' && !found && !amDrawer);
  if (!game || !turn) return null;
  const sheet = sheets.get(amDrawer ? me.id : (myDrawer ?? turn.d[0] ?? ''));
  if (!sheet) return null;
  const elapsed = now - turn.at;
  const earned = sheet.ok[me.id];
  const time = sheet.times[me.id];
  const count = Object.keys(sheet.ok).length;
  const perSolve = drawerPoints(1, sheet.l);
  const reward = teamReward(turn);
  const potential = guessPoints(elapsed, turn.ms, sheet.l);
  let label: string;
  let detail: string;
  if (game.mode === 'teams') {
    label =
      time !== undefined
        ? `${translate('Solved in')} ${duration(time)}`
        : turn.team === -1
          ? translate('First team to solve')
          : translate(TEAM_NAMES[turn.team]);
    detail = `${translate('Team points')}: +${reward}`;
  } else if (amDrawer) {
    label = `${translate('Solvers')}: ${count} × ${perSolve}`;
    detail = `+${count * perSolve} ${translate('pts')}`;
  } else if (found) {
    label = time === undefined ? translate('Solved') : `${translate('Solved in')} ${duration(time)}`;
    detail = earned === undefined ? translate('Scoring…') : `+${earned} ${translate('pts')}`;
  } else {
    label = model.canGuessNow ? translate('Guess now') : translate('Correct guess');
    detail = elapsed >= turn.ms ? translate('Time’s up') : `+${potential} ${translate('pts')}`;
  }
  const color = found || amDrawer ? look.good : look.accent;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        padding: '7px 10px',
        borderRadius: 12,
        backgroundColor: withAlpha(color, 0.1),
        fontSize: 14,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span>{label}</span>
      <strong style={{ color, whiteSpace: 'nowrap' }}>{detail}</strong>
    </div>
  );
}

function Timer({ at, ms, label }: { at: number; ms: number; label: string }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const now = useClock(200);
  const ringRef = useRef<SVGCircleElement | null>(null);
  const size = 40;
  const stroke = 4;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  useEffect(() => {
    let frame = 0;
    const paint = (): void => {
      const left = ms > 0 ? remaining(at, ms, Date.now()) / ms : 0;
      ringRef.current?.setAttribute('stroke-dashoffset', String(length * (1 - left)));
      if (left > 0) frame = requestAnimationFrame(paint);
    };
    paint();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [at, ms, length]);
  const seconds = Math.ceil(remaining(at, ms, now) / 1000);
  const urgent = ms > 10000 && seconds <= 10;
  const color = urgent ? look.danger : look.accent;
  return (
    <div
      role="timer"
      aria-label={`${label}: ${seconds} ${translate('seconds left')}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        height: 48,
        padding: '0 14px 0 4px',
        borderRadius: 999,
        backgroundColor: urgent ? withAlpha(look.danger, look.dark ? 0.16 : 0.08) : look.bg,
        border: `1px solid ${urgent ? withAlpha(look.danger, 0.5) : look.border}`,
        transition: 'background-color 300ms ease, border-color 300ms ease',
        flex: 'none',
      }}
    >
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', flex: 'none' }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={withAlpha(look.text, 0.1)} strokeWidth={stroke} />
        <circle
          ref={ringRef}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={0}
        />
      </svg>
      <span
        key={urgent ? seconds : 'calm'}
        className={urgent ? 'cq-pop' : undefined}
        style={{
          fontFamily: fontName.head,
          fontSize: 26,
          lineHeight: 1,
          color,
          fontVariantNumeric: 'tabular-nums',
          minWidth: 32,
          textAlign: 'center',
        }}
      >
        {seconds}
      </span>
    </div>
  );
}

function Letters({ text, tone, size }: { text: string; tone: 'hidden' | 'found' | 'reveal' | 'drawer'; size: number }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const color = tone === 'found' ? look.good : look.text;
  const words = text.split(' ');
  const spoken =
    tone === 'hidden'
      ? `${letterCount(text)} ${translate('letters')}: ${Array.from(text)
          .map((char) => (char === '_' ? translate('blank') : char))
          .join(' ')}`
      : text;
  return (
    <div
      role="text"
      aria-label={spoken}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: `${Math.round(size * 0.35)}px ${Math.round(size * 0.7)}px`,
        minWidth: 0,
      }}
    >
      {words.map((word, wordIndex) => (
        <span key={`${word}-${String(wordIndex)}`} style={{ display: 'inline-flex', gap: Math.max(3, Math.round(size * 0.14)) }}>
          {Array.from(word).map((char, index) => {
            const blank = char === '_';
            const letter = /[\p{L}\p{N}_]/u.test(char);
            return (
              <span
                key={`${String(index)}-${char}`}
                aria-hidden
                className={!blank && tone === 'hidden' && letter ? 'cq-letter' : undefined}
                style={{
                  width: letter ? Math.round(size * 0.78) : undefined,
                  height: Math.round(size * 1.15),
                  display: 'inline-flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  fontFamily: fontName.head,
                  fontSize: size,
                  lineHeight: 1,
                  color: blank ? 'transparent' : color,
                  borderBottom: letter ? `3px solid ${blank ? withAlpha(look.text, 0.35) : withAlpha(color, 0.55)}` : 'none',
                  paddingBottom: 2,
                  textTransform: tone === 'drawer' ? 'none' : 'uppercase',
                }}
              >
                {blank ? 'x' : char}
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}

function letterCount(pattern: string): number {
  return Array.from(pattern).filter((char) => /[\p{L}\p{N}_]/u.test(char)).length;
}

function fitSize(text: string, base: number, width: number): number {
  if (width <= 0) return base;
  return Math.max(14, Math.min(base, Math.floor((width - 24) / Math.max(1, text.length * 1.02))));
}

function WordBar({
  model,
  narrow,
  inline = false,
  width,
  extra = null,
}: {
  model: CroquisModel;
  narrow: boolean;
  inline?: boolean;
  width: number;
  extra?: React.ReactNode;
}): React.ReactElement | null {
  const { multiplier } = useNumbers();
  const translate = useText();
  const look = useLook();
  const { turn, game, secret, myDrawer, found, foundWord } = model;
  if (!turn || !game) return null;
  const base = narrow ? 20 : 26;
  const primary = model.amDrawer ? model.me.id : (myDrawer ?? turn.d[0] ?? '');
  const sheet = model.sheets.get(primary) ?? null;
  const reveal = model.revealFor(primary);
  const chips = sheet ? (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flex: 'none' }}>
      <SquareChip square={sheet.c} size="sm" label={inline || extra ? '' : undefined} />
      {turn.phase !== 'pick' ? (
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub, whiteSpace: 'nowrap' }}>
          {translate(LEVEL_NAMES[sheet.l])}
          {game.mode === 'ffa' && !narrow ? ` ×${multiplier(LEVEL_MULT[sheet.l])}` : ''}
        </span>
      ) : null}
    </div>
  ) : null;
  let body: React.ReactNode;
  if (turn.phase === 'pick') {
    body = (
      <span style={{ fontFamily: fontName.head, fontSize: narrow ? 17 : 20, color: look.sub }}>
        {model.amDrawer
          ? game.mode === 'ffa'
            ? translate('Pick a word to draw')
            : translate('Get ready to draw')
          : (game.mode === 'ffa' ? model.isPlayer : turn.team === -1 ? model.myTeam !== -1 : turn.team === model.myTeam)
            ? translate('Get ready to guess')
            : translate('Watch closely')}
      </span>
    );
  } else if (turn.phase === 'show') {
    body = reveal ? (
      <Letters text={reveal.word} tone="reveal" size={fitSize(reveal.word, base, width)} />
    ) : (
      <Letters text={sheet ? sheet.p : '____'} tone="hidden" size={fitSize(sheet?.p ?? '', base, width)} />
    );
  } else if (model.amDrawer && secret) {
    body = (
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0 }}>
        <span style={{ fontFamily: fontName.sans, fontSize: narrow ? 14 : 15, color: look.sub, flex: 'none' }}>{translate('Draw')}</span>
        <span
          style={{
            fontFamily: fontName.head,
            fontSize: narrow ? 22 : 28,
            color: look.accent,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {secret.w}
        </span>
      </div>
    );
  } else if (found) {
    body = foundWord ? (
      <Letters text={foundWord} tone="found" size={fitSize(foundWord, base, width)} />
    ) : (
      <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.good }}>{translate('You found it')}</span>
    );
  } else {
    const shown = model.patternFor(primary);
    body = shown ? (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <Letters text={shown} tone="hidden" size={fitSize(shown, base, width - 30)} />
        <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, flex: 'none' }}>{letterCount(shown)}</span>
      </div>
    ) : (
      <div className="pg-skeleton" style={{ width: 180, height: base, borderRadius: 8, backgroundColor: look.panel }} />
    );
  }
  return (
    <div
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: inline ? 8 : 12,
        minHeight: inline ? 0 : narrow ? 44 : 52,
        flex: inline ? 1 : 'none',
        minWidth: 0,
        flexWrap: narrow && !inline && !extra ? 'wrap' : 'nowrap',
        padding: '0 4px',
      }}
    >
      {body}
      {turn.phase === 'pick' ? null : chips}
      {extra}
    </div>
  );
}

function nameOf(model: CroquisModel, id: string, translate: ReturnType<typeof useText>): string {
  if (id === model.me.id) return translate('You');
  return model.game?.players.find((player) => player.id === id)?.n ?? model.byId.get(id)?.name ?? translate('Someone');
}

function playerOf(model: CroquisModel, id: string): Player | null {
  return model.game?.players.find((player) => player.id === id) ?? null;
}

function DrawerFace({ model, id, size }: { model: CroquisModel; id: string; size: 48 | 64 | 128 }): React.ReactElement {
  const player = playerOf(model, id);
  const person = model.liveOf(id);
  return (
    <FaceBubble
      person={person}
      name={player?.n ?? person?.name ?? ''}
      color={player?.c ?? person?.color ?? '#888888'}
      avatar={player?.a ?? person?.avatar ?? ''}
      size={size}
    />
  );
}

function Card({ children, width, dense = false }: { children: React.ReactNode; width: number; dense?: boolean }): React.ReactElement {
  const look = useLook();
  return (
    <div
      className="cq-pop"
      style={{
        width: Math.min(width, 520),
        maxWidth: '100%',
        maxHeight: '100%',
        overflowY: 'auto',
        padding: dense ? '12px 16px' : width < 420 ? '18px 14px' : '24px 24px',
        borderRadius: 20,
        backgroundColor: look.bg,
        border: `1px solid ${look.border}`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: dense ? 8 : 14,
        textAlign: 'center',
        boxSizing: 'border-box',
      }}
    >
      {children}
    </div>
  );
}

function PickOverlay({ model, width, dense }: { model: CroquisModel; width: number; dense: boolean }): React.ReactElement | null {
  const { multiplier } = useNumbers();
  const translate = useText();
  const look = useLook();
  const { turn, game } = model;
  const now = useClock(250);
  if (!turn || !game) return null;
  const drawer = turn.d[0] ?? '';
  const seconds = Math.ceil(remaining(turn.at, PICK_MS, now) / 1000);
  if (model.amDrawer && model.choices) {
    return (
      <Card width={width} dense={dense}>
        <span style={{ fontFamily: fontName.head, fontSize: dense ? 19 : 22, color: look.text }}>{translate('Your turn to draw')}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: dense ? 14 : 15, color: look.sub }}>
          {translate(game.theme)} · {game.lang.toUpperCase()} · {translate('Pick a word in {0} s', seconds)}
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, width: '100%' }}>
          {model.choices.map((choice, index) => (
            <button
              key={choice.w}
              type="button"
              className="cq-press"
              aria-label={`${translate('Draw')} ${choice.w}, ${translate(LEVEL_NAMES[choice.l])}`}
              onClick={() => {
                model.actions.choose(index);
              }}
              style={{
                flex: 1,
                minWidth: 0,
                padding: dense ? '10px 8px' : '14px 10px',
                borderRadius: 16,
                border: `1px solid ${look.border}`,
                backgroundColor: withAlpha(squareColor(choice.c, look.dark), look.dark ? 0.12 : 0.07),
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: width < 460 ? 'space-between' : 'center',
                gap: 8,
              }}
            >
              <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text, overflowWrap: 'anywhere' }}>{choice.w}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Glyph icon={SQUARE_ICONS[choice.c]} size={ICON_SIZE} color={squareColor(choice.c, look.dark)} />
                <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
                  {translate(LEVEL_NAMES[choice.l])} ×{multiplier(LEVEL_MULT[choice.l])}
                </span>
              </span>
              <span style={{ fontSize: 13, color: look.sub }}>
                +{drawerPoints(1, choice.l)} {translate('pts per solver')}
              </span>
            </button>
          ))}
        </div>
      </Card>
    );
  }
  if (game.mode === 'teams') return <TeamPick model={model} width={width} dense={dense} />;
  return (
    <Card width={width} dense={dense}>
      <DrawerFace model={model} id={drawer} size={dense ? 64 : 128} />
      <span style={{ fontFamily: fontName.head, fontSize: 22, color: look.text }}>
        {model.amDrawer ? translate('Locking in your word…') : translate('{0} is picking a word', nameOf(model, drawer, translate))}
      </span>
      <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('Get your guesses ready.')}</span>
    </Card>
  );
}

function SquareSpin({ landing, at }: { landing: Square; at: number }): React.ReactElement {
  const look = useLook();
  const now = useClock(70);
  const squares = [...CATEGORIES, 'all'] as const;
  const elapsed = now - at;
  const done = elapsed >= SPIN_MS;
  const ticks = Math.floor(Math.pow(Math.min(1, elapsed / SPIN_MS), 0.55) * 22);
  const target = squares.indexOf(landing);
  const lit = done ? target : (target + ticks + 3) % squares.length;
  return (
    <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }} aria-hidden>
      {squares.map((square, index) => {
        const on = index === lit;
        const color = squareColor(square, look.dark);
        return (
          <span
            key={square}
            className={done && on ? 'cq-pop' : undefined}
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? color : withAlpha(color, look.dark ? 0.16 : 0.1),
              transform: on ? 'translateY(-4px)' : 'none',
              transition: 'transform 90ms ease, background-color 90ms ease',
            }}
          >
            <Glyph icon={SQUARE_ICONS[square]} size={ICON_SIZE} color={on ? '#ffffff' : color} />
          </span>
        );
      })}
    </div>
  );
}

function TeamPick({ model, width, dense }: { model: CroquisModel; width: number; dense: boolean }): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const now = useClock(250);
  const { turn, game, secret } = model;
  if (!turn || !game) return null;
  const allPlay = turn.team === -1;
  const landing: Square = allPlay ? 'all' : (turn.sq ?? 'object');
  const spun = now - turn.at >= SPIN_MS;
  const seconds = Math.ceil(remaining(turn.at, TEAM_PICK_MS, now) / 1000);
  const myTeam = model.myTeam;
  const playing = allPlay || turn.team === myTeam;
  const drawer = allPlay ? (turn.d.find((id) => teamOf(game, id) === myTeam) ?? turn.d[0] ?? '') : (turn.d[0] ?? '');
  const mySheet = model.sheets.get(model.me.id);
  let line: React.ReactNode;
  if (!spun) line = <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('Rolling the category…')}</span>;
  else if (model.amDrawer) {
    line = secret ? (
      <>
        <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('Your word')}</span>
        <span
          className="cq-flip"
          style={{ fontFamily: fontName.head, fontSize: dense ? 26 : 34, lineHeight: 1.1, color: look.accent, overflowWrap: 'anywhere' }}
        >
          {secret.w}
        </span>
        <Button
          size={dense ? 'md' : 'lg'}
          variant="primary"
          pill
          label={mySheet?.go ? translate('Waiting for the other drawer…') : translate('Start drawing')}
          disabled={mySheet?.go === true}
          onPress={model.actions.goDraw}
        />
        <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}>{translate('Starts by itself in {0} s', seconds)}</span>
      </>
    ) : (
      <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('Getting your word…')}</span>
    );
  } else if (allPlay) {
    line = (
      <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
        {myTeam === -1
          ? translate('Both teams race on the same word.')
          : translate('{0} draws for your team. Both teams race on the same word.', nameOf(model, drawer, translate))}
      </span>
    );
  } else {
    line = (
      <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
        {playing
          ? translate('{0} draws for your team. Get ready to guess!', nameOf(model, drawer, translate))
          : translate('{0} is playing. Watch closely.', translate(TEAM_NAMES[turn.team as Team]))}
      </span>
    );
  }
  const teamColor = allPlay ? squareColor('all', look.dark) : look.team[turn.team as Team];
  return (
    <Card width={width} dense={dense}>
      <span style={{ fontFamily: fontName.head, fontSize: 14, letterSpacing: 1, textTransform: 'uppercase', color: teamColor }}>
        {allPlay ? translate('Everyone plays') : translate(TEAM_NAMES[turn.team as Team])}
      </span>
      <SquareSpin landing={landing} at={turn.at} />
      {spun ? (
        <span className="cq-pop" style={{ fontFamily: fontName.head, fontSize: dense ? 20 : 24, color: look.text }}>
          {allPlay ? translate('Everyone plays!') : translate(SQUARE_NAMES[landing])}
        </span>
      ) : null}
      {allPlay || (dense && model.amDrawer && spun) ? null : <DrawerFace model={model} id={drawer} size={dense ? 48 : 64} />}
      {line}
    </Card>
  );
}

function ShowOverlay({ model, width, dense }: { model: CroquisModel; width: number; dense: boolean }): React.ReactElement | null {
  const { duration } = useNumbers();
  const translate = useText();
  const look = useLook();
  const now = useClock(500);
  const { turn, game } = model;
  if (!turn || !game) return null;
  const why = turn.why;
  const primary = turn.d[0] ?? '';
  const reveal = model.revealFor(primary);
  const solvers = turn.d.flatMap((drawer) => Object.keys(model.sheets.get(drawer)?.ok ?? {}));
  const title =
    why === 'all'
      ? translate('Everyone found it!')
      : why === 'found'
        ? turn.win === -1
          ? translate('Found it!')
          : `${translate(TEAM_NAMES[turn.win])} +${teamReward(turn)}!`
        : why === 'left'
          ? translate('{0} left', nameOf(model, primary, translate))
          : why === 'idle'
            ? translate('No word was picked')
            : why === 'few'
              ? translate('Not enough players')
              : translate('Time’s up!');
  const gains = Object.entries(turn.pts).sort((a, b) => b[1] - a[1]);
  const left = turn.d.some((id) => !model.present(id));
  const hidden = left && (!model.mayReveal(primary) || now - turn.at > REVEAL_WAIT_MS);
  return (
    <Card width={width} dense={dense}>
      <span
        style={{ fontFamily: fontName.head, fontSize: dense ? 20 : 24, color: why === 'all' || why === 'found' ? look.good : look.text }}
      >
        {title}
      </span>
      {why === 'idle' ? null : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('The word was')}</span>
          {reveal ? (
            <span
              className="cq-flip"
              style={{
                fontFamily: fontName.head,
                fontSize: dense ? 28 : 34,
                lineHeight: 1.1,
                color: look.accent,
                overflowWrap: 'anywhere',
              }}
            >
              {reveal.word}
            </span>
          ) : hidden ? (
            <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>
              {translate('Hidden: the drawer left before revealing it.')}
            </span>
          ) : (
            <div className="pg-skeleton" style={{ width: 160, height: 34, borderRadius: 10, backgroundColor: look.panel }} />
          )}
          {reveal?.verified === true ? (
            <span
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: fontName.sans, fontSize: 13, color: look.good }}
            >
              <Glyph icon={IconCheckCircle2} size={ICON_SIZE} color={look.good} />
              {translate('Matches the word locked in at the start')}
            </span>
          ) : reveal?.verified === false ? (
            <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.danger }}>
              {translate('This is not the word that was locked in')}
            </span>
          ) : null}
        </div>
      )}
      {gains.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
          {gains.map(([id, value]) => {
            const player = playerOf(model, id);
            const time = turn.d.map((drawer) => model.sheets.get(drawer)?.times[id]).find((value) => value !== undefined);
            return (
              <span
                key={id}
                className="cq-pop"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 32,
                  padding: '0 10px 0 4px',
                  borderRadius: 999,
                  backgroundColor: withAlpha(look.good, look.dark ? 0.16 : 0.1),
                }}
              >
                <Avatar address={player?.a ?? ''} name={player?.n ?? ''} color={player?.c ?? '#888888'} size={24} />
                <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.text }}>{nameOf(model, id, translate)}</span>
                <span style={{ fontSize: 13, color: look.sub }}>
                  {time !== undefined ? duration(time) : turn.d.includes(id) ? translate('Drew') : ''}
                </span>
                <span style={{ fontFamily: fontName.head, fontSize: 14, color: look.good }}>
                  {game.mode === 'ffa' ? `+${value}` : translate(solvers.includes(id) ? 'found' : 'drew')}
                </span>
              </span>
            );
          })}
        </div>
      ) : why === 'time' ? (
        <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('Nobody found it this time.')}</span>
      ) : null}
    </Card>
  );
}

function PlayerRow({ model, player, compact }: { model: CroquisModel; player: Player; compact: boolean }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const { turn, game, score } = model;
  const drawing = turn !== null && turn.d.includes(player.id) && turn.phase !== 'over';
  const drew = drawing && turn.phase === 'show';
  const solved = turn !== null && turn.d.some((drawer) => player.id in (model.sheets.get(drawer)?.ok ?? {}));
  const here = model.present(player.id);
  const points = game?.mode === 'teams' ? (score.f[player.id] ?? 0) + (score.w[player.id] ?? 0) : (score.p[player.id] ?? 0);
  return (
    <li
      aria-label={[player.n, drawing && translate('Drawing'), solved && translate('Found it')].filter(Boolean).join(', ')}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minHeight: compact ? 40 : 48,
        padding: '4px 8px',
        borderRadius: 12,
        backgroundColor: drawing
          ? withAlpha(look.accent, look.dark ? 0.16 : 0.1)
          : solved
            ? withAlpha(look.good, look.dark ? 0.14 : 0.08)
            : 'transparent',
        opacity: here ? 1 : 0.45,
        transition: 'background-color 240ms ease',
      }}
    >
      <FaceBubble
        person={model.liveOf(player.id)}
        name={player.n}
        color={player.c}
        avatar={player.a}
        size={32}
        ring={drawing ? look.accent : undefined}
      />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span
          style={{
            fontFamily: fontName.sans,
            fontSize: 15,
            color: look.text,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {player.id === model.me.id ? `${player.n} (${translate('you')})` : player.n}
        </span>
        {drawing || solved ? (
          <span style={{ fontFamily: fontName.sans, fontSize: 12, color: drawing ? look.accent : look.good }}>
            {drew ? translate('Drew') : drawing ? translate('Drawing') : translate('Found it')}
          </span>
        ) : null}
      </span>
      {drawing ? (
        <Glyph icon={IconPencil} size={ICON_SIZE} color={look.accent} />
      ) : solved ? (
        <Glyph icon={IconCheckmark1Small} size={ICON_SIZE} color={look.good} />
      ) : null}
      <span
        style={{
          fontFamily: fontName.head,
          fontSize: 15,
          color: look.text,
          minWidth: 36,
          textAlign: 'right',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {points}
      </span>
    </li>
  );
}

function PlayerList({ model, compact }: { model: CroquisModel; compact: boolean }): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const { game, score } = model;
  if (!game) return null;
  if (game.mode === 'teams') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {([0, 1] as const).map((team) => (
          <section key={team} aria-label={translate(TEAM_NAMES[team])} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px' }}>
              <span style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: look.team[team] }} />
              <span style={{ flex: 1, fontFamily: fontName.head, fontSize: 14, color: look.team[team] }}>
                {translate(TEAM_NAMES[team])}
              </span>
              <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{score.t[team]}</span>
            </div>
            <ul role="list" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {game.players
                .filter((player) => player.t === team)
                .map((player) => (
                  <PlayerRow key={player.id} model={model} player={player} compact={compact} />
                ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }
  const rows = [...game.players].sort((a, b) => (score.p[b.id] ?? 0) - (score.p[a.id] ?? 0));
  return (
    <ul
      role="list"
      aria-label={translate('Players')}
      style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 2 }}
    >
      {rows.map((player) => (
        <PlayerRow key={player.id} model={model} player={player} compact={compact} />
      ))}
    </ul>
  );
}

function PlayerStrip({ model }: { model: CroquisModel }): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const { game, turn, score } = model;
  if (!game) return null;
  const rows = game.mode === 'teams' ? game.players : [...game.players].sort((a, b) => (score.p[b.id] ?? 0) - (score.p[a.id] ?? 0));
  return (
    <div
      role="list"
      aria-label={translate('Players')}
      className="cq-scroll"
      style={{ display: 'flex', gap: 10, overflowX: 'auto', flex: 'none', padding: '2px 2px 4px' }}
    >
      {game.mode === 'teams' ? (
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, flex: 'none', paddingRight: 4 }}>
          {([0, 1] as const).map((team) => (
            <span key={team} style={{ fontFamily: fontName.head, fontSize: 14, color: look.team[team], whiteSpace: 'nowrap' }}>
              {team === 0 ? translate('Red') : translate('Blue')} {score.t[team]}
            </span>
          ))}
        </div>
      ) : null}
      {rows.map((player) => {
        const drawing = turn !== null && turn.d.includes(player.id) && turn.phase !== 'over';
        const solved = turn !== null && turn.d.some((drawer) => player.id in (model.sheets.get(drawer)?.ok ?? {}));
        const ring = drawing
          ? look.accent
          : solved
            ? look.good
            : game.mode === 'teams' && player.t !== -1
              ? look.team[player.t]
              : undefined;
        return (
          <div
            key={player.id}
            role="listitem"
            aria-label={[player.n, drawing && translate('Drawing'), solved && translate('Found it')].filter(Boolean).join(', ')}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              width: 56,
              flex: 'none',
              opacity: model.present(player.id) ? 1 : 0.45,
            }}
          >
            <span style={{ position: 'relative', display: 'block', padding: 3 }}>
              <FaceBubble person={model.liveOf(player.id)} name={player.n} color={player.c} avatar={player.a} size={32} ring={ring} />
              {solved ? (
                <span
                  style={{
                    position: 'absolute',
                    right: -6,
                    bottom: -6,
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    backgroundColor: look.good,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Glyph icon={IconCheckmark1Small} size={ICON_SIZE} color="#ffffff" />
                </span>
              ) : null}
            </span>
            <span
              style={{
                fontFamily: fontName.sans,
                fontSize: 12,
                color: look.sub,
                maxWidth: 56,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {player.id === model.me.id ? translate('You') : player.n}
            </span>
            {game.mode === 'ffa' ? (
              <span style={{ fontFamily: fontName.head, fontSize: 13, color: look.text, marginTop: -4 }}>{score.p[player.id] ?? 0}</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function ChatRow({ model, line }: { model: CroquisModel; line: ChatLine }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const who = line.who ? nameOf(model, line.who, translate) : '';
  const color = line.who ? (playerOf(model, line.who)?.c ?? model.byId.get(line.who)?.color ?? look.text) : look.text;
  if (line.kind === 'hit') {
    const mine = line.who === model.me.id;
    return (
      <div
        className="cq-pop"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 10px',
          borderRadius: 12,
          backgroundColor: withAlpha(look.good, look.dark ? 0.16 : 0.1),
        }}
      >
        <Glyph icon={IconCheckCircle2} size={ICON_SIZE} color={look.good} />
        <span style={{ fontFamily: fontName.head, fontSize: 15, color: look.good }}>
          {mine ? (line.text ? translate('You got it: {0}', line.text) : translate('You got it!')) : translate('{0} guessed it!', who)}
        </span>
      </div>
    );
  }
  if (line.kind === 'close') {
    return (
      <div
        className="cq-pop"
        style={{ padding: '6px 10px', borderRadius: 12, backgroundColor: withAlpha(look.warn, look.dark ? 0.16 : 0.12) }}
      >
        <span style={{ fontFamily: fontName.head, fontSize: 15, color: look.warn }}>
          {line.text ? translate('“{0}” is close!', line.text) : translate('So close!')}
        </span>
      </div>
    );
  }
  const found = line.kind === 'found';
  return (
    <div
      style={{
        padding: found ? '4px 10px' : '2px 4px',
        borderRadius: 10,
        backgroundColor: found ? withAlpha(look.good, look.dark ? 0.12 : 0.07) : 'transparent',
        opacity: line.pending ? 0.55 : 1,
        fontFamily: fontName.sans,
        fontSize: 15,
        lineHeight: 1.35,
        color: look.text,
        overflowWrap: 'anywhere',
      }}
    >
      <span style={{ fontFamily: fontName.head, color: line.who === model.me.id ? look.text : color, marginRight: 6 }}>
        {line.who === model.me.id ? translate('You') : who}
      </span>
      {line.text}
    </div>
  );
}

function ChatInput({ model, narrow }: { model: CroquisModel; narrow: boolean }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const [text, setText] = useState('');
  const { turn, game } = model;
  const drawing = turn?.phase === 'draw';
  const guessing = drawing && model.canGuessNow && !model.found;
  const drawerTalk = drawing && model.amDrawer;
  const solversForMe = model.sheets.get(model.me.id) ? Object.keys(model.sheets.get(model.me.id)?.ok ?? {}).length : 0;
  let placeholder = translate('Say something');
  let disabled = false;
  let mode: 'guess' | 'found' | 'drawer' | 'say' = 'say';
  if (guessing) {
    placeholder = game?.lang === 'fr' ? translate('Guess · accents optional') : translate('Type your guess');
    mode = 'guess';
  } else if (drawing && model.found) {
    placeholder = translate('Chat with the players who found it');
    mode = 'found';
  } else if (drawerTalk) {
    mode = 'drawer';
    disabled = solversForMe === 0;
    placeholder = disabled ? translate('You’re drawing') : translate('Chat with the players who found it');
  } else if (drawing && game?.mode === 'teams' && model.isPlayer) {
    placeholder = translate('Chat while the other team guesses');
  }
  const lastClose = model.chat.at(-1)?.kind === 'close' ? (model.chat.at(-1)?.key ?? null) : null;
  const rowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!lastClose || typeof rowRef.current?.animate !== 'function') return;
    rowRef.current.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-6px)' },
        { transform: 'translateX(6px)' },
        { transform: 'translateX(-4px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 380, easing: 'ease-out' },
    );
  }, [lastClose]);
  const submit = (): void => {
    if (disabled) return;
    const sent =
      mode === 'guess' || mode === 'found'
        ? model.actions.guess(text)
        : mode === 'drawer'
          ? model.actions.drawerChat(text)
          : model.actions.say(text);
    if (sent) setText('');
  };
  return (
    <div ref={rowRef} style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 'none' }}>
      <input
        aria-label={mode === 'guess' ? translate('Your guess') : translate('Chat message')}
        value={text}
        placeholder={placeholder}
        maxLength={MAX_GUESS_LENGTH}
        disabled={disabled}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            submit();
          }
          event.stopPropagation();
        }}
        style={{
          flex: 1,
          minWidth: 0,
          height: 44,
          padding: '0 16px',
          borderRadius: 999,
          border: mode === 'guess' ? `2px solid ${withAlpha(look.accent, 0.5)}` : '2px solid transparent',
          outline: 'none',
          backgroundColor: look.field,
          color: look.text,
          fontFamily: fontName.sans,
          fontSize: 17,
          opacity: disabled ? 0.6 : 1,
        }}
      />
      <Button
        size={narrow ? 'md' : 'lg'}
        variant={mode === 'guess' ? 'primary' : 'soft'}
        color={mode === 'guess' ? undefined : 'secondary'}
        pill
        uniform
        disabled={disabled || text.trim() === ''}
        accessibility={{ label: mode === 'guess' ? translate('Send guess') : translate('Send message') }}
        onPress={submit}
      >
        <Glyph icon={IconSend} size={ICON_SIZE} color={mode === 'guess' ? look.bg : look.text} />
      </Button>
    </div>
  );
}

function ChatLog({ model }: { model: CroquisModel }): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const listRef = useRef<HTMLDivElement | null>(null);
  const count = model.chat.length;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [count]);
  return (
    <div
      ref={listRef}
      role="log"
      aria-label={translate('Guesses')}
      className="cq-scroll"
      style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, padding: '2px 0' }}
    >
      {model.chat.length === 0 ? (
        <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub, padding: '2px 4px' }}>
          {translate('Guesses show up here.')}
        </span>
      ) : null}
      {model.chat.map((line) => (
        <ChatRow key={line.key} model={model} line={line} />
      ))}
    </div>
  );
}

function JoinBar({ model }: { model: CroquisModel }): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const { game, myMember } = model;
  if (!game || model.isPlayer) return null;
  const asked = myMember?.j === game.id || (myMember?.was !== null && myMember?.was !== undefined);
  const full = game.players.length >= 12;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 10px',
        borderRadius: 14,
        border: `1px solid ${look.border}`,
        flex: 'none',
      }}
    >
      <span style={{ flex: 1, fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
        {asked ? translate('Joining the game…') : translate('You’re watching this game.')}
      </span>
      {asked || full ? null : (
        <Button size="sm" variant="primary" pill label={translate('Join the game')} onPress={model.actions.joinGame} />
      )}
    </div>
  );
}

function MoreMenu({ items }: { items: { label: string; danger?: boolean; onPress: () => void }[] }): React.ReactElement {
  const translate = useText();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div ref={rootRef} style={{ position: 'relative', flex: 'none' }}>
      <RoundButton
        label={translate('Game menu')}
        icon={IconDotGrid1x3Horizontal}
        expanded={open}
        onPress={() => {
          setOpen((current) => !current);
        }}
      />
      {open ? (
        <div role="menu" style={{ position: 'absolute', top: 48, right: 0, zIndex: 60, display: 'flex', minWidth: 220 }}>
          <DropdownMenu style={FLAT_MENU}>
            {items.map((item) => (
              <DropdownMenuItem
                key={item.label}
                label={item.label}
                danger={item.danger}
                onPress={() => {
                  setOpen(false);
                  item.onPress();
                }}
              />
            ))}
          </DropdownMenu>
        </div>
      ) : null}
    </div>
  );
}

function StatusText({ model, narrow }: { model: CroquisModel; narrow: boolean }): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const { game, turn } = model;
  if (!game || !turn) return null;
  const text =
    game.mode === 'ffa'
      ? `${translate('Round')} ${Math.max(1, turn.r)}/${game.rounds}`
      : `${translate('Turn')} ${turn.n}/${game.turns * 2}`;
  const drawer = turn.d.length === 1 ? nameOf(model, turn.d[0] ?? '', translate) : null;
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0, overflow: 'hidden' }}>
      <span style={{ fontFamily: fontName.head, fontSize: 15, color: look.text, whiteSpace: 'nowrap' }}>{text}</span>
      {!narrow && drawer && turn.phase !== 'show' ? (
        <span
          style={{
            fontFamily: fontName.sans,
            fontSize: 15,
            color: look.sub,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {model.amDrawer ? translate('You’re drawing') : translate('{0} is drawing', drawer)}
        </span>
      ) : null}
    </div>
  );
}

function RivalPreview({
  model,
  id,
  size,
  row,
  pen,
  onDraw,
}: {
  model: CroquisModel;
  id: string;
  size: number;
  row: boolean;
  pen: Pen;
  onDraw: (ops: WireOp[]) => void;
}): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const { game } = model;
  if (!game) return null;
  const team: Team = teamOf(game, id) === 1 ? 1 : 0;
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: row ? 'row' : 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        flex: 'none',
      }}
    >
      <span
        style={{
          padding: '2px 8px',
          borderRadius: 999,
          backgroundColor: look.team[team],
          fontFamily: fontName.head,
          fontSize: 12,
          color: '#ffffff',
          whiteSpace: 'nowrap',
        }}
      >
        {translate(TEAM_NAMES[team])}
      </span>
      <Paper
        store={model.stores.get(id) ?? null}
        drawing={false}
        pen={pen}
        label={translate('{0}’s drawing', nameOf(model, id, translate))}
        width={size}
        height={Math.round(size * 0.75)}
        onDraw={onDraw}
        frame={look.team[team]}
      />
    </div>
  );
}

export function Play({
  model,
  width,
  height,
  onRules,
  onLanguage,
  onSettings,
}: {
  model: CroquisModel;
  width: number;
  height: number;
  onRules: () => void;
  onLanguage: () => void;
  onSettings: () => void;
}): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const [penState, setPenState] = useState<{ key: string; pen: Pen }>({ key: '', pen: { tool: 'pen', color: 0, size: 1 } });
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [stageRef, stage] = useSize();
  const { turn, game } = model;
  const turnKey = turn ? `${turn.g}:${turn.n}` : '';
  const pen: Pen = penState.key === turnKey ? penState.pen : { ...penState.pen, tool: 'pen' };
  const setPen = useCallback(
    (next: Pen): void => {
      setPenState({ key: turnKey, pen: next });
    },
    [turnKey],
  );
  const onDraw = useCallback(
    (ops: WireOp[]): void => {
      model.actions.draw(ops);
    },
    [model.actions],
  );
  if (!turn || !game) return null;
  const short = height < SHORT_HEIGHT && width >= 480 && width > height * 1.2;
  const narrow = !short && width < 760;
  const side = narrow ? 0 : short ? Math.round(Math.min(280, Math.max(180, width * 0.3))) : SIDE_WIDTH;
  const pad = narrow || short ? 8 : 20;
  const drawingNow = turn.phase === 'draw' && model.amDrawer;
  const primary = model.amDrawer ? model.me.id : (model.myDrawer ?? turn.d[0] ?? '');
  const secondary = turn.d.find((id) => id !== primary) ?? null;
  const primaryStore = model.stores.get(primary) ?? null;
  const timed = turn.phase === 'draw';
  const showPaper = turn.phase === 'draw' || turn.phase === 'show';
  const rival = showPaper && secondary ? secondary : null;
  const mainWidth = width - side - pad * 2;
  const rivalSize = rival ? (narrow ? 64 : Math.round(Math.min(220, Math.max(96, mainWidth * 0.22)))) : 0;
  const railHeight = Math.max(0, height - 64 - pad);
  const rail = short && drawingNow;
  const compactChat = narrow && height < 460;
  const chatHeight = !model.isPlayer ? 180 : compactChat ? 104 : 118;
  const stageWidth =
    stage.width > 0 ? stage.width : mainWidth - (rail ? railWidth(railHeight) + 10 : 0) - (rival && !narrow ? rivalSize + 10 : 0);
  const stageHeight = stage.height > 0 ? stage.height : height * 0.5;
  const paperBox = narrow
    ? { width: stageWidth, height: Math.min(stageHeight, stageWidth * 0.75) }
    : { width: stageWidth, height: stageHeight };
  const menuItems = [
    { label: translate('How to play'), onPress: onRules },
    { label: translate('Interface language'), onPress: onLanguage },
    ...(model.recaps.length ? [{ label: translate('Turn history'), onPress: () => setHistoryOpen(true) }] : []),
    ...(model.myMember ? [{ label: translate('Next turn settings'), onPress: onSettings }] : []),
    ...(model.isPlayer ? [{ label: translate('End the game for everyone'), danger: true, onPress: () => setConfirmEnd(true) }] : []),
  ];
  const cardWidth = Math.min(stageWidth, turn.phase === 'pick' ? 520 : 460);
  const overlay = turn.phase === 'pick' ? <PickOverlay model={model} width={cardWidth} dense={short} /> : null;
  const drawerCam = turn.phase === 'draw' && !model.amDrawer && primary ? primary : null;
  const minimumStage = showPaper ? (drawingNow ? 152 : 88) : Math.min(Math.round(stageWidth * 0.75), Math.max(120, height - 290));
  const stageNode = (
    <div
      ref={stageRef}
      style={{
        position: 'relative',
        flex: narrow && showPaper ? '0 1 auto' : 1,
        minWidth: 0,
        height: narrow && showPaper ? Math.round(stageWidth * 0.75) : undefined,
        minHeight: narrow ? minimumStage : 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {showPaper ? (
        <Paper
          store={primaryStore}
          drawing={drawingNow}
          pen={pen}
          label={model.amDrawer ? translate('Your drawing') : translate('{0}’s drawing', nameOf(model, primary, translate))}
          width={paperBox.width}
          height={paperBox.height}
          onDraw={onDraw}
        />
      ) : (
        <div
          style={{
            width: Math.min(paperBox.width, paperBox.height / 0.75),
            height: Math.min(paperBox.height, paperBox.width * 0.75),
            borderRadius: 16,
            backgroundColor: look.panel,
          }}
        />
      )}
      {turn.phase === 'draw' ? (
        <Splash
          key={`go:${turnKey}`}
          at={turn.at}
          text={model.amDrawer ? translate('Draw!') : model.canGuessNow ? translate('Guess!') : translate('Watch!')}
          color={look.accent}
        />
      ) : null}
      {model.foundAt > 0 ? (
        <Splash key={`found:${turnKey}`} at={model.foundAt} text={translate('You got it!')} color={look.good} ms={1800} />
      ) : null}
      {drawerCam ? (
        <div style={{ position: 'absolute', left: 10, bottom: 10, pointerEvents: 'none' }} className="cq-fade">
          <DrawerFace model={model} id={drawerCam} size={narrow || short ? 48 : 64} />
        </div>
      ) : null}
      {overlay ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: short ? 4 : 8,
          }}
        >
          {overlay}
        </div>
      ) : null}
    </div>
  );
  const rivalNode = rival ? <RivalPreview model={model} id={rival} size={rivalSize} row={narrow} pen={pen} onDraw={onDraw} /> : null;
  const chatPanel = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compactChat ? 4 : 8, flex: 1, minHeight: narrow ? chatHeight : 0 }}>
      {turn.phase === 'show' ? (
        <div className="cq-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <ShowOverlay model={model} width={narrow ? mainWidth : side - 24} dense />
        </div>
      ) : (
        <ChatLog model={model} />
      )}
      <JoinBar model={model} />
      {timed ? <LiveScore model={model} /> : null}
      {turn.phase === 'show' ? (
        model.myMember ? (
          <Button size="sm" variant="soft" label={translate('Next turn settings')} onPress={onSettings} />
        ) : null
      ) : (
        <ChatInput key={turnKey} model={model} narrow={narrow || short} />
      )}
    </div>
  );
  const topWidth = width - pad - ACTIVITY_CLOSE_SPACE;
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div
        style={{
          position: 'absolute',
          top: 12,
          right: ACTIVITY_CLOSE_SPACE,
          left: pad,
          height: 48,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 8,
          zIndex: 30,
        }}
      >
        {short ? (
          <WordBar model={model} narrow inline width={topWidth - (showPaper ? 170 : 56)} />
        ) : (
          <div style={{ flex: 1, minWidth: 0, display: 'flex' }}>
            {topWidth > 300 ? <StatusText model={model} narrow={narrow} /> : null}
          </div>
        )}
        {showPaper ? (
          <Timer
            key={`${turnKey}:${turn.phase}`}
            at={turn.at}
            ms={turn.ms}
            label={timed ? translate('Drawing time') : translate('Reveal time')}
          />
        ) : null}
        <MoreMenu items={menuItems} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: 64,
          left: 0,
          right: side,
          bottom: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: narrow ? 6 : 10,
          overflowY: narrow ? 'auto' : undefined,
          padding: narrow || short ? `0 ${pad}px ${pad}px` : `0 ${pad}px 16px`,
        }}
      >
        {narrow && topWidth <= 300 && !compactChat ? <StatusText model={model} narrow /> : null}
        {short ? null : (
          <WordBar model={model} narrow={narrow} width={stageWidth - (narrow && rival ? 150 : 0)} extra={narrow ? rivalNode : null} />
        )}
        {narrow ? (
          <>
            {stageNode}
            {drawingNow ? <Toolbar pen={pen} store={model.myStore} layout="stack" width={mainWidth} onPen={setPen} onDraw={onDraw} /> : null}
            {drawingNow || height < 540 ? null : <PlayerStrip model={model} />}
            {chatPanel}
          </>
        ) : (
          <>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'stretch', gap: 10 }}>
              {rail ? (
                <div style={{ display: 'flex', alignItems: 'center', flex: 'none' }}>
                  <Toolbar pen={pen} store={model.myStore} layout="rail" height={railHeight} onPen={setPen} onDraw={onDraw} />
                </div>
              ) : null}
              {stageNode}
              {rivalNode}
            </div>
            {drawingNow && !short ? <Toolbar pen={pen} store={model.myStore} layout="row" onPen={setPen} onDraw={onDraw} /> : null}
          </>
        )}
      </div>
      {narrow ? null : (
        <aside
          aria-label={translate('Players and guesses')}
          style={{
            position: 'absolute',
            top: 64,
            right: 0,
            bottom: 0,
            width: side,
            display: 'flex',
            flexDirection: 'column',
            gap: short ? 6 : 10,
            padding: short ? '0 8px 8px 0' : '0 16px 16px 4px',
            boxSizing: 'border-box',
          }}
        >
          {short ? <StatusText model={model} narrow /> : null}
          <div className="cq-scroll" style={{ maxHeight: short ? '50%' : '46%', overflowY: 'auto', flex: 'none' }}>
            <PlayerList model={model} compact={height < 640} />
          </div>
          <div style={{ height: 1, backgroundColor: look.border, flex: 'none' }} />
          {chatPanel}
        </aside>
      )}
      {historyOpen ? (
        <Sheet title={translate('Game stats')} onClose={() => setHistoryOpen(false)}>
          <Recap model={model} />
        </Sheet>
      ) : null}
      {confirmEnd ? (
        <Sheet
          title={translate('End the game?')}
          onClose={() => {
            setConfirmEnd(false);
          }}
        >
          <span style={{ fontFamily: fontName.sans, fontSize: 16, color: look.sub }}>
            {translate('Everyone goes to the final scores right away.')}
          </span>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Button
              size="md"
              variant="ghost"
              color="secondary"
              pill
              label={translate('Keep playing')}
              onPress={() => setConfirmEnd(false)}
            />
            <Button
              size="md"
              variant="primary"
              color="danger"
              pill
              label={translate('End the game')}
              onPress={() => {
                setConfirmEnd(false);
                model.actions.endGame();
              }}
            />
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

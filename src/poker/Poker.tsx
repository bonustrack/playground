import { translate, useLanguage } from '../language';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { IconHistory } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconHistory';
import { IconLock } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLock';
import { IconSettingsSliderThree } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsSliderThree';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { Button } from '@stage-labs/kit/react-native/button';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDismiss } from '../components/useDismiss';
import type { ActivityProps } from '../activities/types';
import { FLAT_MENU } from '../components/Select';
import { HoverTip } from '../components/Tips';
import { useElementSize } from '../meet/Stage';
import { ACTIVITY_CLOSE_SPACE, ICON_SIZE } from '../ui';
import { AddBotButton, BOT_MENU_WIDTH, BotMenu, botMenuAt } from './BotMenu';
import { COURT_ART } from './cardArt';
import { bestHand, drawNote, handName, handPhrase, shortHandName, startingHandName } from './cards';
import { ActionPanel, PreActions } from './Controls';
import { sceneLayout, seatSlots, type Point, type SceneLayout } from './layout';
import { asset, Bet, ChipStack, chipUnit, DealerButton, PlayingCard, WinChance, type Chance } from './Pieces';
import { BOT_LEVEL_NAMES, labelFor, SeatView } from './Seat';
import { BuyInSheet, ConfirmSheet, HistorySheet, potLines, SettingsSheet } from './Sheets';
import {
  isMuted,
  playAllIn,
  playChips,
  playDeal,
  playFlip,
  playFold,
  playKnock,
  playShuffle,
  playTick,
  playTurn,
  playWin,
  setMuted,
} from './sounds';
import { blindsFor, formatChips, SEAT_COUNT, type TableConfig } from './state';
import type { HandState } from './rules';
import { useOdds } from './useOdds';
import { usePokerTable, type PokerTable } from './usePokerTable';

const FOUR_COLOR_KEY = 'poker.fourColor';
const ODDS_KEY = 'poker.odds';
const COLLECT_MS = 900;
const RESULT_SHOWN_MS = 9000;
const PAYOUT_MS = 1400;
const SLOW_WAIT_MS = 8000;
const POKER_CSS = `
@keyframes pk-ring { from { stroke-dashoffset: 0; } to { stroke-dashoffset: var(--pk-c); } }
@keyframes pk-ring-color { 0% { stroke: #45d483; } 55% { stroke: #f2c94c; } 82% { stroke: #ff5b4f; } 100% { stroke: #ff5b4f; } }
@keyframes pk-fly { from { transform: translate(var(--pk-dx, 0px), var(--pk-dy, 0px)) scale(0.82); opacity: 0; } 12% { opacity: 1; } to { transform: translate(0, 0) scale(1); opacity: 1; } }
@keyframes pk-collect { 0% { transform: translate(0, 0); opacity: 1; } 80% { opacity: 1; } 100% { transform: translate(var(--pk-dx, 0px), var(--pk-dy, 0px)) scale(0.85); opacity: 0; } }
@keyframes pk-turn { 0%, 42% { transform: rotateY(180deg); } 100% { transform: rotateY(0deg); } }
@keyframes pk-pop { from { transform: translate(-50%, -50%) scale(0.6); opacity: 0; } to { transform: translate(-50%, -50%) scale(1); opacity: 1; } }
@keyframes pk-float { 0% { transform: translate(-50%, 8px); opacity: 0; } 15% { opacity: 1; } 100% { transform: translate(-50%, -22px); opacity: 1; } }
@keyframes pk-glow { 0%, 100% { box-shadow: 0 0 0 3px rgba(244,201,93,0.9), 0 0 22px 6px rgba(244,201,93,0.45); } 50% { box-shadow: 0 0 0 3px rgba(244,201,93,1), 0 0 34px 10px rgba(244,201,93,0.65); } }
@keyframes pk-fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes pk-pop-in { from { transform: scale(0.6) translateY(10px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes pk-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes pk-bar { from { transform: scaleX(1); } to { transform: scaleX(0); } }
@keyframes pk-bar-color { 0% { background-color: #45d483; } 55% { background-color: #f2c94c; } 82% { background-color: #ff5b4f; } 100% { background-color: #ff5b4f; } }
@keyframes pk-sheet { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes pk-odds-in { from { opacity: 0; } to { opacity: 1; } }
.pk-deal-in { animation: pk-fly 420ms cubic-bezier(0.2, 0.75, 0.25, 1) both; }
.pk-pop-in { animation: pk-pop-in 300ms cubic-bezier(0.3, 1.3, 0.5, 1) both; }
.pk-pop { animation: pk-pop 220ms cubic-bezier(0.3, 1.4, 0.5, 1) both; }
.pk-float { animation: pk-float 1600ms ease-out both; }
.pk-win-glow { animation: pk-glow 1.6s ease-in-out infinite; }
.pk-sheet { animation: pk-sheet 180ms ease-out both; }
.pk-rise { animation: pk-rise 240ms ease-out both; }
@keyframes pk-riffle { 0%, 100% { transform: translateX(0) rotate(0deg); } 25% { transform: translateX(-34%) rotate(-7deg); } 50% { transform: translateX(0) rotate(0deg); } 75% { transform: translateX(34%) rotate(7deg); } }
.pk-riffle { animation: pk-riffle 1.1s ease-in-out infinite; }
.pk-sit { color: rgba(255,255,255,0.9); background: rgba(12,14,17,0.55); border: 1.5px dashed rgba(255,255,255,0.4); transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease; }
.pk-sit:hover { color: #ffffff; background: rgba(12,14,17,0.78); border-color: rgba(255,255,255,0.85); }
.pk-range { -webkit-appearance: none; appearance: none; height: 28px; background: transparent; cursor: pointer; }
.pk-range:focus { outline: none; }
.pk-range::-webkit-slider-runnable-track { height: 6px; border-radius: 999px; background: linear-gradient(to right, var(--pk-thumb) var(--pk-fill), var(--pk-track) var(--pk-fill)); }
.pk-range::-moz-range-track { height: 6px; border-radius: 999px; background: linear-gradient(to right, var(--pk-thumb) var(--pk-fill), var(--pk-track) var(--pk-fill)); }
.pk-range::-webkit-slider-thumb { -webkit-appearance: none; width: 22px; height: 22px; margin-top: -8px; border-radius: 999px; background: var(--pk-thumb); border: 3px solid #ffffff; }
.pk-range::-moz-range-thumb { width: 18px; height: 18px; border-radius: 999px; background: var(--pk-thumb); border: 3px solid #ffffff; }
`;

function readFourColor(): boolean {
  try {
    return localStorage.getItem(FOUR_COLOR_KEY) === '1';
  } catch {
    return false;
  }
}

function readShowOdds(): boolean {
  try {
    return localStorage.getItem(ODDS_KEY) !== '0';
  } catch {
    return true;
  }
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

function offset(from: Point, to: Point): React.CSSProperties {
  return { ['--pk-dx' as string]: `${from.x - to.x}px`, ['--pk-dy' as string]: `${from.y - to.y}px` };
}

function streetBets(game: HandState, street: number): Map<number, number> {
  const bets = new Map<number, number>();
  for (const entry of game.log) {
    if (entry.street !== street || entry.kind === 'ante' || entry.kind === 'f' || entry.kind === 'x') continue;
    bets.set(entry.seat, Math.max(bets.get(entry.seat) ?? 0, entry.amount));
  }
  return bets;
}

const lower = (text: string): string => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return translate('{0} and {1}', names.slice(0, -1).join(', '), names.at(-1) ?? '');
}

function configNotice(before: TableConfig, after: TableConfig): string | null {
  const parts: string[] = [];
  if (before.sb !== after.sb || before.bb !== after.bb) parts.push(`blinds ${formatChips(after.sb)}/${formatChips(after.bb)}`);
  if (before.ante !== after.ante) parts.push(after.ante > 0 ? `ante ${formatChips(after.ante)}` : translate('no ante'));
  if (before.buyIn !== after.buyIn) parts.push(translate('buy-in {0} big blinds', after.buyIn));
  if (before.timer !== after.timer) parts.push(translate('{0} seconds to act', after.timer));
  if (before.bank !== after.bank) parts.push(after.bank > 0 ? translate('{0} second time bank', after.bank) : translate('no time bank'));
  if (before.rise !== after.rise) parts.push(after.rise > 0 ? translate('blinds go up every {0} minutes', after.rise) : translate('blinds stay the same'));
  if (parts.length === 0) return null;
  return translate('{0} changed the table: {1}. This starts with the next hand.', after.by || translate('Someone'), parts.join(', '));
}

function IconButton({ label, icon, onPress, active = false }: { label: string; icon: React.ComponentProps<typeof Glyph>['icon']; onPress: () => void; active?: boolean }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <HoverTip label={label} placement="below">
      <Button
        size="md"
        variant={active ? 'soft' : 'ghost'}
        color="secondary"
        uniform
        pill
        accessibility={{ label }}
        onPress={onPress}
        style={{ backgroundColor: active ? undefined : palette.bg }}
      >
        <Glyph icon={icon} size={ICON_SIZE} color={palette.link} />
      </Button>
    </HoverTip>
  );
}

interface SceneProps {
  table: PokerTable;
  layout: SceneLayout;
  slots: readonly number[];
  fourColor: boolean;
  chances: ReadonlyMap<number, Chance | null>;
  tableLoaded: boolean;
  onTableLoaded: () => void;
  onSit: (seat: number) => void;
}

function Scene({ table, layout, slots, fourColor, chances, tableLoaded, onTableLoaded, onSit }: SceneProps): React.ReactElement {
  useLanguage();
  const { view, game, mySeat, board, shown, clock, now, stage } = table;
  const [botMenu, setBotMenu] = useState<number | null>(null);
  const closeBotMenu = useCallback((): void => {
    setBotMenu(null);
  }, []);
  const hand = view.hand;
  const unit = chipUnit(hand?.bb ?? view.cfg.bb);
  const done = game?.phase === 'complete' || game?.phase === 'aborted';
  const streetKey = hand && game ? `${hand.h}:${game.street}:${game.phase === 'dealing' || game.phase === 'showdown' || done ? 'end' : 'live'}` : '';
  const collectAt = useFirstSeen(streetKey);
  const payoutAt = table.doneAt;
  const dealtAt = useFirstSeen(hand && (stage === 'dealing' || stage === 'playing') ? hand.h : '');
  const result = game?.result ?? null;
  const winningCards = useMemo(() => new Set(result?.pots.flatMap((pot) => pot.cards) ?? []), [result]);
  const payouts = useMemo(() => {
    const amounts = new Map<number, number>();
    for (const pot of result?.pots ?? []) {
      for (const [seat, share] of Object.entries(pot.shares)) amounts.set(Number(seat), (amounts.get(Number(seat)) ?? 0) + share);
    }
    return amounts;
  }, [result]);
  const winnings = useMemo(() => {
    const amounts = new Map<number, number>();
    for (const pot of result?.pots ?? []) {
      if (pot.uncalled) continue;
      for (const [seat, share] of Object.entries(pot.shares)) amounts.set(Number(seat), (amounts.get(Number(seat)) ?? 0) + share);
    }
    return amounts;
  }, [result]);
  const pointFor = (list: Point[], seat: number): Point => list[slots[seat] ?? -1] ?? layout.center;
  const dealOrder = hand?.order ?? [];
  const showdownDim = game?.phase === 'complete' && !result?.uncontested && winningCards.size > 0;

  const collecting = game && collectAt !== null && now - collectAt < COLLECT_MS && (game.phase !== 'betting' || game.street > 0);
  const previousStreet = game ? (game.phase === 'betting' ? game.street - 1 : game.street) : -1;
  const collectBets = collecting && game && previousStreet >= 0 ? streetBets(game, previousStreet) : new Map<number, number>();

  const potTotal = game ? game.pot : 0;
  const pots = game?.pots ?? [];
  const paying = done && payoutAt !== null && now - payoutAt < PAYOUT_MS && game?.phase === 'complete';
  const tableImage = layout.portrait
    ? {
        left: layout.table.x + (layout.table.width - layout.table.height) / 2,
        top: layout.table.y + (layout.table.height - layout.table.width) / 2,
        width: layout.table.height,
        height: layout.table.width,
      }
    : { left: layout.table.x, top: layout.table.y, width: layout.table.width, height: layout.table.height };

  const menuSeat = botMenu === null ? null : view.seats[botMenu];
  const menuAt = botMenu === null ? layout.center : (layout.seats[slots[botMenu] ?? -1] ?? layout.center);
  let botMenuView: React.ReactNode = null;
  if (botMenu !== null && !menuSeat && mySeat === null) {
    botMenuView = (
      <BotMenu
        label={translate('Add a bot at seat {0}', botMenu + 1)}
        style={botMenuAt(menuAt, (layout.avatar + 8) / 2, 3, layout.width, layout.height)}
        onPick={(level) => {
          table.addBot(level, botMenu);
        }}
        onClose={closeBotMenu}
      />
    );
  } else if (botMenu !== null && menuSeat?.lv) {
    botMenuView = (
      <BotMenu
        label={translate('{0} level', menuSeat.nm)}
        current={menuSeat.lv}
        removeLabel={menuSeat.out ? translate('{0} leaves after this hand', menuSeat.nm) : translate('Remove {0}', menuSeat.nm)}
        style={botMenuAt(menuAt, layout.avatar / 2 + layout.plate.height / 2, 5, layout.width, layout.height)}
        onPick={(level) => {
          table.setBotLevel(botMenu, level);
        }}
        onRemove={() => {
          table.removeBot(botMenu);
        }}
        onClose={closeBotMenu}
      />
    );
  }

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {!tableLoaded ? (
        <div
          className="pg-skeleton"
          style={{
            position: 'absolute',
            left: layout.table.x + layout.table.width * 0.02,
            top: layout.table.y + layout.table.height * 0.03,
            width: layout.table.width * 0.96,
            height: layout.table.height * 0.94,
            borderRadius: Math.min(layout.table.width, layout.table.height) * 0.48,
            backgroundColor: 'rgba(120,120,120,0.25)',
          }}
        />
      ) : null}
      <img
        src={asset('table.webp')}
        alt=""
        draggable={false}
        onLoad={onTableLoaded}
        style={{
          position: 'absolute',
          ...tableImage,
          transform: layout.portrait ? 'rotate(90deg)' : undefined,
          opacity: tableLoaded ? 1 : 0,
          transition: 'opacity 260ms ease',
          filter: 'drop-shadow(0 28px 40px rgba(0,0,0,0.45))',
          userSelect: 'none',
          pointerEvents: 'none',
        }}
      />

      {tableLoaded ? (
        <>
          <div
            role="group"
            aria-label={board.some((card) => card !== null) ? translate('Community cards') : translate('Community cards, none dealt yet')}
            style={{
              position: 'absolute',
              left: layout.board.x,
              top: layout.board.y,
              transform: 'translate(-50%, -50%)',
              display: 'flex',
              gap: Math.round(layout.boardCard * 0.1),
              zIndex: 2,
            }}
          >
            {board.map((card, index) =>
              card === null ? (
                <div key={index} style={{ width: layout.boardCard, height: layout.boardCard * 1.4, flex: 'none' }} />
              ) : (
                <div
                  key={`${hand?.h ?? ''}:${index}`}
                  className="pk-deal-in"
                  style={{ ...offset(layout.deck, layout.board), animationDelay: `${index < 3 ? index * 110 : 0}ms` }}
                >
                  <PlayingCard
                    card={card}
                    width={layout.boardCard}
                    fourColor={fourColor}
                    highlight={showdownDim && winningCards.has(card)}
                    dim={showdownDim && !winningCards.has(card)}
                    flipDelay={index < 3 ? index * 110 : 0}
                  />
                </div>
              ),
            )}
          </div>

          {stage === 'shuffling' || stage === 'dealing' ? (
            <div
              aria-hidden
              style={{
                position: 'absolute',
                left: layout.deck.x,
                top: layout.deck.y,
                transform: 'translate(-50%, -50%)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
                zIndex: 2,
              }}
            >
              <div style={{ position: 'relative', width: layout.seatCard * 1.25, height: layout.seatCard * 1.25 * 1.4 }}>
                {[0, 1, 2].map((index) => (
                  <div
                    key={index}
                    className={stage === 'shuffling' ? 'pk-riffle' : undefined}
                    style={{ position: 'absolute', left: 0, top: -index * 2, animationDelay: `${index * 160}ms` }}
                  >
                    <PlayingCard card={null} width={layout.seatCard * 1.25} fourColor={false} />
                  </div>
                ))}
              </div>
              {stage === 'shuffling' ? (
                <div style={{ display: 'flex', gap: 4 }}>
                  {Array.from({ length: table.shuffleProgress.total }, (_, index) => (
                    <span
                      key={index}
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 999,
                        backgroundColor: index < table.shuffleProgress.done ? '#f4c95d' : 'rgba(255,255,255,0.3)',
                        transition: 'background-color 200ms ease',
                      }}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {potTotal > 0 && !done ? (
            <div
              role="group"
              aria-label={pots.length > 1 ? pots.map((pot, index) => `${index === 0 ? translate('Main pot') : translate('Side pot {0}', index)} ${formatChips(pot.amount)}`).join(', ') : translate('Pot {0}', formatChips(potTotal))}
              style={{
                position: 'absolute',
                left: layout.pot.x,
                top: layout.pot.y,
                transform: 'translate(-50%, -50%)',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                zIndex: 2,
              }}
            >
              {(pots.length > 0 ? pots : [{ amount: potTotal, eligible: [], contributors: 0 }]).map((pot, index) => (
                <div key={index} aria-hidden style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ChipStack amount={pot.amount} unit={unit} size={layout.chip} />
                  <span
                    style={{
                      padding: '1px 10px',
                      borderRadius: 999,
                      backgroundColor: 'rgba(8,10,12,0.72)',
                      color: '#ffffff',
                      fontFamily: fontName.head,
                      fontSize: layout.small ? 13 : 15,
                      lineHeight: layout.small ? '20px' : '22px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {pots.length > 1 ? `${index === 0 ? translate('Main') : translate('Side {0}', index)} ${formatChips(pot.amount)}` : translate('Pot {0}', formatChips(pot.amount))}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          {paying
            ? [...payouts].map(([seat, amount]) => {
                const to = pointFor(layout.seats, seat);
                return (
                  <div
                    key={`pay-${seat}`}
                    style={{
                      position: 'absolute',
                      left: layout.pot.x,
                      top: layout.pot.y,
                      transform: 'translate(-50%, -50%)',
                      zIndex: 7,
                      pointerEvents: 'none',
                    }}
                  >
                    <div style={{ ...offset(to, layout.pot), animation: `pk-collect ${PAYOUT_MS}ms cubic-bezier(0.5, 0, 0.3, 1) both` }}>
                      <ChipStack amount={amount} unit={unit} size={layout.chip} />
                    </div>
                  </div>
                );
              })
            : null}

          {[...collectBets].map(([seat, amount]) => {
            const from = pointFor(layout.bets, seat);
            return (
              <div
                key={`collect-${seat}-${streetKey}`}
                style={{ position: 'absolute', left: from.x, top: from.y, transform: 'translate(-50%, -50%)', zIndex: 4, pointerEvents: 'none' }}
              >
                <div style={{ ...offset(layout.pot, from), animation: `pk-collect ${COLLECT_MS}ms cubic-bezier(0.5, 0, 0.3, 1) both` }}>
                  <ChipStack amount={amount} unit={unit} size={layout.chip} />
                </div>
              </div>
            );
          })}

          {game && !done
            ? game.players
                .filter((player) => player.bet > 0)
                .map((player) => {
                  const at = pointFor(layout.bets, player.seat);
                  const from = pointFor(layout.seats, player.seat);
                  const name = hand?.seats.find((snap) => snap.s === player.seat)?.nm ?? translate('Player');
                  return (
                    <div
                      key={`bet-${player.seat}-${game.street}-${player.bet}`}
                      role="img"
                      aria-label={translate('{0} bet {1}', player.seat === mySeat ? translate('Your') : `${name}'s`, formatChips(player.bet))}
                      style={{ position: 'absolute', left: at.x, top: at.y, transform: 'translate(-50%, -50%)', zIndex: 4, pointerEvents: 'none' }}
                    >
                      <div className="pk-deal-in" style={offset(from, at)}>
                        <Bet amount={player.bet} unit={unit} size={layout.chip} align={at.x > layout.center.x + 4 ? 'left' : 'right'} />
                      </div>
                    </div>
                  );
                })
            : null}

          {hand ? (
            <div
              key={`btn-${hand.h}`}
              style={{
                position: 'absolute',
                left: pointFor(layout.buttons, hand.btn).x,
                top: pointFor(layout.buttons, hand.btn).y,
                transform: 'translate(-50%, -50%)',
                transition: 'left 600ms ease, top 600ms ease',
                zIndex: 3,
              }}
            >
              <DealerButton size={layout.button} />
            </div>
          ) : null}

          {view.seats.map((stored, seat) => {
            const visual = slots[seat] ?? -1;
            const at = layout.seats[visual] ?? layout.center;
            const snap = hand?.seats.find((candidate) => candidate.s === seat);
            const record =
              stored ??
              (snap && hand?.order.includes(seat) && !done
                ? { pid: snap.pid, sid: '', nm: snap.nm, co: snap.co, av: snap.av, buy: snap.b, out: false, at: snap.t, ...(snap.lv ? { lv: snap.lv } : {}) }
                : null);
            if (!record) {
              if (mySeat !== null || !table.isFree(seat) || visual < 0) return null;
              return (
                <button
                  key={seat}
                  type="button"
                  className="pk-sit"
                  aria-label={translate('Sit at seat {0}', seat + 1)}
                  onClick={() => {
                    onSit(seat);
                  }}
                  style={{
                    position: 'absolute',
                    left: at.x,
                    top: at.y,
                    transform: 'translate(-50%, -50%)',
                    width: layout.avatar + 8,
                    height: layout.avatar + 8,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 0,
                    padding: 0,
                    borderRadius: 999,
                    fontFamily: fontName.head,
                    fontSize: layout.avatar <= 32 ? 11 : layout.small ? 13 : 14,
                    lineHeight: layout.avatar <= 32 ? '12px' : '16px',
                    cursor: 'pointer',
                    zIndex: 5,
                  }}
                >
                  <span aria-hidden style={{ fontSize: layout.avatar <= 32 ? 16 : layout.small ? 20 : 24, lineHeight: layout.avatar <= 32 ? '14px' : layout.small ? '20px' : '24px', fontFamily: fontName.sans }}>
                    +
                  </span>
                  {translate('Sit')}
                </button>
              );
            }
            const player = game?.players.find((candidate) => candidate.seat === seat) ?? null;
            const inHand = player !== null && hand !== null && hand.seats.some((candidate) => candidate.s === seat && candidate.pid === record.pid);
            const dealIndex = dealOrder.indexOf(seat);
            const dealtCards = inHand && dealtAt !== null && dealIndex >= 0 && !(player?.folded ?? false) ? 2 : 0;
            const label = player && inHand && !done ? (player.last ? labelFor(player.last.kind, player.last.amount) : null) : null;
            const winAmount = winnings.get(seat) ?? 0;
            const turn = game?.toAct === seat && stage === 'playing' && game.phase === 'betting';
            return (
              <SeatView
                key={seat}
                seat={seat}
                at={at}
                holesAt={layout.holes[visual] ?? at}
                shownAt={layout.shownAt[visual] ?? at}
                plate={layout.plate}
                shownWidth={layout.shownCard}
                dealFrom={layout.deck}
                waiting={hand !== null && !done && !inHand}
                dealDelay={Math.max(0, dealIndex) * 90}
                dealStep={dealOrder.length * 90}
                avatar={layout.avatar}
                small={layout.small}
                record={record}
                person={table.personFor(seat)}
                present={stored !== null && table.present(seat)}
                left={stored === null && inHand}
                isMe={seat === mySeat}
                stack={table.stackOf(seat)}
                inHand={inHand}
                folded={player?.folded ?? false}
                allIn={(player?.allIn ?? false) && !done}
                labelText={done && winAmount > 0 ? (result?.uncontested ? translate('Wins') : translate('Winner')) : (label?.text ?? null)}
                labelTone={done && winAmount > 0 ? 'win' : (label?.tone ?? 'neutral')}
                turn={turn}
                clock={game?.toAct === seat ? clock : null}
                now={game?.toAct === seat ? now : 0}
                secondsLeft={turn && clock ? Math.max(0, Math.ceil((clock.start + (clock.timer + clock.bank) * 1000 - now) / 1000)) : null}
                faceDown={dealtCards}
                shownCards={inHand ? (shown.get(seat) ?? null) : null}
                winningCards={winningCards}
                cardWidth={layout.seatCard}
                fourColor={fourColor}
                winAmount={done && game?.phase === 'complete' ? winAmount : 0}
                dimCards={showdownDim}
                chance={chances.has(seat) ? (chances.get(seat) ?? null) : undefined}
                bot={record.lv ?? null}
              />
            );
          })}

          {view.seats.map((stored, seat) => {
            const at = layout.seats[slots[seat] ?? -1];
            if (!at) return null;
            if (!stored) {
              if (mySeat !== null || !table.isFree(seat)) return null;
              const ring = layout.avatar + 8;
              const badge = layout.avatar <= 32 ? 26 : 30;
              return (
                <button
                  key={seat}
                  type="button"
                  data-bot-trigger
                  className="pk-sit"
                  aria-label={translate('Add a bot at seat {0}', seat + 1)}
                  aria-haspopup="menu"
                  aria-expanded={botMenu === seat}
                  onClick={() => {
                    setBotMenu(botMenu === seat ? null : seat);
                  }}
                  style={{
                    position: 'absolute',
                    left: at.x + ring / 2 - badge / 2 + 4,
                    top: at.y + ring / 2 - badge / 2 + 2,
                    width: badge,
                    height: badge,
                    padding: 0,
                    borderRadius: 999,
                    borderStyle: 'solid',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    zIndex: 6,
                  }}
                >
                  <Glyph icon={IconCuteRobot} size={layout.avatar <= 32 ? 16 : 20} color="#ffffff" />
                </button>
              );
            }
            if (!stored.lv) return null;
            const height = layout.avatar + layout.plate.height - (layout.avatar <= 32 ? 6 : 8);
            return (
              <button
                key={seat}
                type="button"
                data-bot-trigger
                aria-label={translate('{0}, {1} bot. Change level or remove', stored.nm, BOT_LEVEL_NAMES[stored.lv].toLowerCase())}
                aria-haspopup="menu"
                aria-expanded={botMenu === seat}
                onClick={() => {
                  setBotMenu(botMenu === seat ? null : seat);
                }}
                style={{
                  position: 'absolute',
                  left: at.x - layout.plate.width / 2,
                  top: at.y - height / 2,
                  width: layout.plate.width,
                  height,
                  padding: 0,
                  border: 'none',
                  borderRadius: 12,
                  background: 'transparent',
                  cursor: 'pointer',
                  zIndex: 6,
                }}
              />
            );
          })}

          {botMenuView}
        </>
      ) : null}
    </div>
  );
}

function statusText(table: PokerTable, seatedCount: number, viewerSeated: boolean): string | null {
  const { stage, game, view, shuffleProgress, startsAt, now, doneAt, waiting } = table;
  const nameOf = (seat: number | null): string =>
    seat === null ? '' : (view.seats[seat]?.nm ?? view.hand?.seats.find((snap) => snap.s === seat)?.nm ?? translate('a player'));
  const showingResult = stage === 'done' && doneAt !== null && now - doneAt < RESULT_SHOWN_MS;
  const humans = view.seats.filter((record, seat) => record && record.lv === undefined && table.present(seat)).length;
  if (stage === 'idle' || (stage === 'done' && startsAt === null && !showingResult)) {
    if (seatedCount === 0) return translate('Pick a seat to start a game');
    if (humans === 0) return translate('The bots are waiting for a player. Take a seat to play');
    if (seatedCount === 1) return viewerSeated ? translate('Waiting for one more player to sit down') : translate('One player is waiting. Take a seat to play');
    if (startsAt !== null) return translate('Next hand in {0}', Math.max(1, Math.ceil((startsAt - now) / 1000)));
    const busted = view.seats.filter((record, seat) => record && table.stackOf(seat) <= 0).length;
    const away = view.seats.filter((record, seat) => record && (!table.present(seat) || record.out)).length;
    if (busted > 0) return translate('Waiting for a second player, someone can rebuy or take a seat');
    return away > 0 ? translate('Waiting for a second player, the others are away or sitting out') : translate('Waiting for a second player');
  }
  if (waiting && waiting.seat !== table.mySeat && (waiting.away || now - waiting.since > SLOW_WAIT_MS)) {
    const seconds = Math.max(0, Math.ceil((waiting.at - now) / 1000));
    const outcome = waiting.outcome === 'fold' ? 'folds' : waiting.outcome === 'muck' ? translate('cards mucked') : translate('hand cancels');
    const who = table.isBot(waiting.seat) ? translate('the player running the bots') : nameOf(waiting.seat);
    return waiting.away ? translate('Waiting for {0}, away · {1} in {2}s', who, outcome, seconds) : translate('Waiting for {0}', who);
  }
  if (stage === 'shuffling') {
    const turn = shuffleProgress.waiting;
    return turn !== null && turn === table.mySeat ? translate('Locking and shuffling the deck') : translate('Shuffling the locked deck{0}', turn !== null ? translate(", {0}'s turn", nameOf(turn)) : '');
  }
  if (stage === 'dealing') return translate('Dealing');
  if (stage === 'done' && game?.phase === 'aborted') {
    if (view.abort === 'card') return translate('A card could not be unlocked, so the hand was cancelled and every chip went back');
    const who = view.abortSeat !== null ? nameOf(view.abortSeat) : view.hand?.seats.find((snap) => snap.pid === view.abortedBy)?.nm;
    if (view.abortSeat !== null && table.isBot(view.abortSeat)) {
      return view.abort === 'stuck'
        ? translate('The device running the bots stopped responding, so the hand was cancelled and every chip went back')
        : translate('The player running the bots left, so the hand was cancelled and every chip went back');
    }
    if (view.abort === 'stuck') return translate("{0}'s device stopped responding, so the hand was cancelled and every chip went back", who ?? translate('A player'));
    return translate('{0} left mid-hand, so the hand was cancelled and every chip went back', who ?? translate('A player'));
  }
  if (stage === 'done' && game?.result) {
    const notes = new Map(game.result.pots.map((pot) => [pot.winners.join(), pot.note]));
    return potLines(game.result.pots, game.result.uncontested)
      .filter((line) => !line.returned || !game.result?.uncontested)
      .map((line) => {
        const names = line.winners.map((seat) => (seat === table.mySeat ? translate('You') : nameOf(seat)));
        if (line.returned) return translate('{0} not called went back to {1}', formatChips(line.amount), line.winners[0] === table.mySeat ? translate('you') : joinNames(names));
        const who = names.length > 1 ? translate('{0} split {1}', joinNames(names), formatChips(line.amount)) : `${names[0] ?? ''} ${line.winners[0] === table.mySeat ? translate('win') : translate('wins')} ${formatChips(line.amount)}`;
        const note = notes.get(line.winners.join()) ?? '';
        return line.hand ? translate('{0} with {1}{2}', who, handPhrase(line.hand), note ? `, ${lower(note)}` : '') : who;
      })
      .join('  ·  ');
  }
  if (game?.phase === 'showdown') return game.runout ? translate('All in. Running the board') : translate('Showdown');
  return null;
}

export default function Poker(props: ActivityProps): React.ReactElement {
  useLanguage();
  const { compact, scheme } = props;
  const palette = useKitPalette();
  const table = usePokerTable(props);
  const { view, game, mySeat, myHole, board, stage } = table;
  const [frameRef, size] = useElementSize<HTMLDivElement>();
  const [fourColor, setFourColor] = useState(readFourColor);
  const [showOdds, setShowOddsState] = useState(readShowOdds);
  const [muted, setMutedState] = useState(isMuted);
  const [sheet, setSheet] = useState<'history' | 'settings' | 'menu' | 'bots' | 'leave' | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const closeMenu = useCallback((): void => {
    setSheet((current) => (current === 'menu' ? null : current));
  }, []);
  useDismiss(menuRef, sheet === 'menu', closeMenu);
  const closeBots = useCallback((): void => {
    setSheet((current) => (current === 'bots' ? null : current));
  }, []);
  const [buyIn, setBuyIn] = useState<{ seat: number } | { topUp: true } | null>(null);
  const [tableLoaded, setTableLoaded] = useState(false);
  const [notice, setNotice] = useState<{ text: string; key: number } | null>(null);
  const seenConfig = useRef<TableConfig | null>(null);
  const handDone = game?.phase === 'complete' || game?.phase === 'aborted';
  const visibleKey = view.seats.map((record, seat) => (record !== null || (view.hand !== null && !handDone && view.hand.order.includes(seat)) ? '1' : '0')).join('');
  const slots = useMemo(() => seatSlots(visibleKey.split('').map((flag) => flag === '1'), mySeat), [mySeat, visibleKey]);
  const slotCount = mySeat === null ? SEAT_COUNT : slots.filter((slot) => slot >= 0).length;
  const layout = useMemo(
    () => sceneLayout(Math.max(320, size.width), Math.max(300, size.height), compact, mySeat !== null, slotCount),
    [compact, mySeat, size.height, size.width, slotCount],
  );
  const ready = size.width > 0;
  const tight = layout.portrait || layout.width < 640;
  const column = layout.mode === 'short';
  const hand = view.hand;
  const bigBlind = hand?.bb ?? blindsFor(view.cfg, table.now).bb;
  const seatedCount = view.seats.filter(Boolean).length;
  const handSeat = table.handSeat;
  const me = handSeat === null ? null : (game?.players.find((player) => player.seat === handSeat) ?? null);
  const inHand = me !== null && hand !== null;
  const myStack = mySeat === null ? 0 : table.stackOf(mySeat);
  const done = game?.phase === 'complete' || game?.phase === 'aborted';
  const secondsLeft = table.myTurn && table.clock ? Math.max(0, Math.ceil((table.clock.start + (table.clock.timer + table.clock.bank) * 1000 - table.now) / 1000)) : null;

  const oddsPlan = useMemo(() => {
    if (!showOdds || !game || done || stage !== 'playing' || table.iLeftHand) return null;
    const seats: number[] = [];
    const hands: (readonly [number, number])[] = [];
    let unknown = 0;
    for (const player of game.players) {
      if (player.folded || player.mucked) continue;
      const cards = player.seat === handSeat ? myHole : table.shown.get(player.seat);
      if (cards) {
        seats.push(player.seat);
        hands.push(cards);
      } else unknown += 1;
    }
    if (hands.length === 0 || hands.length + unknown < 2) return null;
    return { seats, input: { hands, unknown, board: board.filter((card): card is number => card !== null) } };
  }, [board, done, game, handSeat, myHole, showOdds, stage, table.iLeftHand, table.shown]);
  const odds = useOdds(oddsPlan?.input ?? null);
  const chances = useMemo(() => {
    const result = new Map<number, Chance | null>();
    if (!oddsPlan) return result;
    const revealed = oddsPlan.seats.some((seat) => seat !== handSeat);
    const wins = odds && odds !== 'loading' ? odds.win : [];
    const top = Math.max(...wins);
    const lead = revealed && wins.filter((win) => win === top).length === 1 ? wins.indexOf(top) : -1;
    oddsPlan.seats.forEach((seat, index) => {
      result.set(seat, odds && odds !== 'loading' ? { win: odds.win[index] ?? 0, tie: odds.tie[index] ?? 0, lead: index === lead } : null);
    });
    return result;
  }, [handSeat, odds, oddsPlan]);
  const heroChance = handSeat !== null && chances.has(handSeat) ? (chances.get(handSeat) ?? null) : undefined;
  const seatChances = useMemo(
    () => new Map(game?.phase === 'showdown' ? [...chances].filter(([seat]) => seat !== handSeat) : []),
    [chances, game?.phase, handSeat],
  );

  const sounds = useRef({ log: 0, h: '', board: 0, stage: '', turn: false, done: '', tick: -1 });
  useEffect(() => {
    const memory = sounds.current;
    if (!hand || !game) return;
    if (memory.h !== hand.h) {
      memory.h = hand.h;
      memory.log = game.log.filter((entry) => entry.t >= 0).length;
      memory.board = board.filter((card) => card !== null).length;
      memory.done = '';
      memory.stage = stage;
      if (stage === 'shuffling') playShuffle();
      return;
    }
    if (memory.stage !== stage) {
      if (stage === 'dealing' || (memory.stage === 'shuffling' && stage === 'playing')) {
        const cards = hand.order.length * 2;
        for (let i = 0; i < cards; i++) playDeal(i * 0.09);
      }
      memory.stage = stage;
    }
    const actions = game.log.filter((entry) => entry.t >= 0);
    for (const entry of actions.slice(memory.log)) {
      if (entry.kind === 'x') playKnock();
      else if (entry.kind === 'f') playFold();
      else if (entry.kind === 'allin') playAllIn();
      else playChips(entry.kind === 'c' ? 4 : 7);
    }
    memory.log = actions.length;
    const shownBoard = board.filter((card) => card !== null).length;
    for (let i = memory.board; i < shownBoard; i++) {
      playDeal((i - memory.board) * 0.11);
      playFlip(0.25 + (i - memory.board) * 0.12);
    }
    memory.board = shownBoard;
    if (done && memory.done !== hand.h && game.phase === 'complete') {
      memory.done = hand.h;
      const iWon = handSeat !== null && (game.result?.net[handSeat] ?? 0) > 0;
      if (iWon) playWin();
      else playChips(9, 0.2);
    }
    if (table.myTurn && !memory.turn) playTurn();
    memory.turn = table.myTurn;
    if (secondsLeft !== null && secondsLeft <= 5 && secondsLeft > 0 && memory.tick !== secondsLeft) playTick();
    memory.tick = secondsLeft ?? -1;
  });

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __poker?: unknown }).__poker = {
      seat: mySeat,
      handSeat,
      stage,
      hand: hand?.n ?? 0,
      phase: game?.phase ?? null,
      street: game?.street ?? null,
      toAct: game?.toAct ?? null,
      myTurn: table.myTurn,
      options: game?.options ?? null,
      myHole,
      board,
      pot: game?.pot ?? 0,
      committed: game && !done ? game.players.reduce((sum, player) => sum + player.total, 0) : 0,
      shown: [...table.shown.entries()],
      chances: [...chances].map(([seat, chance]) => [seat, chance ? { win: chance.win, tie: chance.tie, lead: chance.lead } : 'loading']),
      stacks: view.seats.map((record, seat) => (record ? table.stackOf(seat) : null)),
      result: game?.result ? { final: game.result.final, pots: game.result.pots.map((pot) => ({ amount: pot.amount, winners: pot.winners, hand: pot.hand })) } : null,
      abort: view.abort,
      progress: table.shuffleProgress,
      waiting: table.waiting,
      gone: hand?.order.filter((seat) => table.gone(seat)) ?? [],
      bots: view.seats.flatMap((record, seat) => (record?.lv ? [seat] : [])),
      runsBots: table.runsBots,
    };
  });

  useEffect(() => {
    const before = seenConfig.current;
    seenConfig.current = view.cfg;
    if (!before) return;
    const text = configNotice(before, view.cfg);
    if (!text) return;
    const show = setTimeout(() => {
      setNotice({ text, key: Date.now() });
    }, 0);
    return () => {
      clearTimeout(show);
    };
  }, [view.cfg]);

  useEffect(() => {
    if (!notice) return;
    const hide = setTimeout(() => {
      setNotice(null);
    }, 7000);
    return () => {
      clearTimeout(hide);
    };
  }, [notice]);

  useEffect(() => {
    for (const source of COURT_ART) {
      const image = new Image();
      image.src = source;
    }
  }, []);

  const toggleMute = useCallback((): void => {
    setMuted(!muted);
    setMutedState(!muted);
  }, [muted]);

  const setFour = useCallback((value: boolean): void => {
    setFourColor(value);
    try {
      localStorage.setItem(FOUR_COLOR_KEY, value ? '1' : '0');
    } catch {
      return;
    }
  }, []);

  const setShowOdds = useCallback((value: boolean): void => {
    setShowOddsState(value);
    try {
      localStorage.setItem(ODDS_KEY, value ? '1' : '0');
    } catch {
      return;
    }
  }, []);

  const heroHint = useMemo(() => {
    if (!myHole) return null;
    const known = board.filter((card): card is number => card !== null);
    if (known.length === 0) return { main: startingHandName(myHole[0], myHole[1]), extra: '' };
    const value = bestHand([...myHole, ...known]);
    return value ? { main: known.length === 5 ? handName(value) : shortHandName(value), extra: drawNote(myHole, known) } : null;
  }, [board, myHole]);

  const status = layout.mode === 'short' && seatChances.size > 0 ? null : statusText(table, seatedCount, mySeat !== null);
  const botNote = view.seats.some((record) => record?.lv)
    ? translate(" Bots are played by one player's browser, and the next player keeps a copy to take over, so those two could see the bots' cards.")
    : '';
  const blinds = blindsFor(view.cfg, table.now);
  const unseatedPrompt = mySeat === null && seatedCount < SEAT_COUNT;
  const freeSeats = Array.from({ length: SEAT_COUNT }, (_, seat) => seat).filter(table.isFree);
  const takenSeats = view.seats.flatMap((record, seat) => (record || !table.isFree(seat) ? [seat] : []));
  const spacing = (seat: number): number =>
    takenSeats.length === 0 ? 0 : Math.min(...takenSeats.map((taken) => Math.min(Math.abs(seat - taken), SEAT_COUNT - Math.abs(seat - taken))));
  const widest = Math.max(0, ...freeSeats.map(spacing));
  const bestSeats = freeSeats.filter((seat) => spacing(seat) === widest);
  const firstFree = bestSeats[(table.now >> 10) % Math.max(1, bestSeats.length)] ?? freeSeats[0] ?? null;
  const liveHand = inHand && me !== null && !me.folded && !done && !table.iLeftHand;
  const blindsText = translate('Blinds {0}/{1}{2}{3}', formatChips(hand?.sb ?? blinds.sb), formatChips(hand?.bb ?? blinds.bb), hand ? translate(' · Hand {0}', hand.n) : '', blinds.nextAt !== null ? translate(' · Up in {0} min', Math.max(1, Math.ceil((blinds.nextAt - table.now) / 60_000))) : '');

  const heroCards = inHand && me !== null && !me.folded && (stage === 'dealing' || stage === 'playing' || done);
  const heroWinning = (card: number | undefined): boolean =>
    done && game?.phase === 'complete' && card !== undefined && (game.result?.pots.some((pot) => pot.cards.includes(card)) ?? false);

  let controls: React.ReactNode = null;
  if (table.myTurn && game?.options) {
    controls = (
      <ActionPanel
        key={`${hand?.h}:${game.turn}`}
        options={game.options}
        currentBet={game.currentBet}
        bigBlind={hand?.bb ?? bigBlind}
        compact={layout.small}
        column={column}
        secondsLeft={secondsLeft}
        clock={table.clock}
        now={table.now}
        onAct={table.act}
      />
    );
  } else if (table.iLeftHand) {
    controls = <PromptCard text={translate('You stepped away, so this hand folds. You are back in from the next hand.')} column={column} />;
  } else if (liveHand && me && !me.allIn && stage === 'playing' && game?.phase === 'betting' && handSeat !== null) {
    controls = (
      <PreActions
        toCall={game.owe[handSeat] ?? 0}
        value={table.preAction}
        amount={table.preAmount}
        compact={layout.small}
        column={column}
        onChange={table.setPreAction}
      />
    );
  } else if (mySeat !== null && view.seats[mySeat]?.out) {
    controls = <PromptCard text={translate('You are sitting out')} action={translate("I'm back")} onPress={() => table.setSittingOut(false)} column={column} />;
  } else if (mySeat !== null && myStack <= 0 && (done || !inHand)) {
    controls = (
      <PromptCard
        text={translate('You are out of chips')}
        action={translate('Rebuy {0}', formatChips(view.cfg.buyIn * bigBlind))}
        onPress={() => setBuyIn({ topUp: true })}
        column={column}
      />
    );
  } else if (table.canShowCards) {
    const won = handSeat !== null && (game?.result?.net[handSeat] ?? 0) > 0;
    controls = (
      <PromptCard
        text={won && game?.result?.uncontested ? translate('Everyone folded. Want to show your cards?') : translate('Want to show your cards?')}
        action={translate('Show cards')}
        onPress={table.showCards}
        column={column}
      />
    );
  } else if (mySeat !== null && hand && !inHand && !done && myStack > 0) {
    controls = <PromptCard text={translate('You are in from the next hand')} column={column} />;
  } else if (mySeat !== null && table.startsAt === null && (!hand || done) && freeSeats.length > 0 && ready) {
    controls = (
      <PromptCard
        text={seatedCount <= 1 ? translate('Nobody else is here yet. Play against bots, or wait for friends.') : translate('Add a bot to fill a seat.')}
        extra={<AddBotButton onPick={(level) => table.addBot(level)} />}
        column={column}
      />
    );
  } else if (mySeat === null && seatedCount >= SEAT_COUNT && ready) {
    controls = <PromptCard text={translate('The table is full, you are watching')} column={column} />;
  } else if (unseatedPrompt && ready && firstFree !== null) {
    controls = (
      <PromptCard
        text={seatedCount === 0 ? translate('Start a table for the people in this call') : translate('Join the game, or keep watching')}
        action={translate('Take a seat')}
        onPress={() => setBuyIn({ seat: firstFree })}
        column={column}
      />
    );
  }

  const backdrop =
    scheme === 'dark'
      ? 'radial-gradient(ellipse at 50% 42%, #232a27 0%, #121615 55%, #08090a 100%)'
      : 'radial-gradient(ellipse at 50% 42%, #f6f3ec 0%, #e4ded2 60%, #cfc7b8 100%)';

  return (
    <div
      ref={frameRef}
      role="application"
      aria-label="Poker"
      data-player={props.me.id}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: backdrop, fontFamily: fontName.sans }}
    >
      <style>{POKER_CSS}</style>
      {ready ? (
        <>
          <Scene
            table={table}
            layout={layout}
            slots={slots}
            fourColor={fourColor}
            chances={seatChances}
            tableLoaded={tableLoaded}
            onTableLoaded={() => setTableLoaded(true)}
            onSit={(seat) => setBuyIn({ seat })}
          />

          {tableLoaded && heroCards && hand ? (
            <div
              role="group"
              aria-label={myHole ? translate('Your cards') : translate('Your cards, still locked')}
              style={{
                position: 'absolute',
                left: layout.heroCards.x,
                top: layout.heroCards.y,
                transform: 'translate(-50%, -50%)',
                display: 'flex',
                zIndex: 8,
              }}
            >
              {[0, 1].map((index) => (
                <div
                  key={`${hand.h}:${index}`}
                  className="pk-deal-in"
                  style={{
                    ...offset(layout.deck, layout.heroCards),
                    marginLeft: index === 0 ? 0 : -layout.heroCard * 0.3,
                    animationDelay: `${(hand.order.indexOf(handSeat ?? -1) + index * hand.order.length) * 90}ms`,
                  }}
                >
                  <div style={{ transform: `rotate(${index === 0 ? -6 : 6}deg) translateY(${index === 0 ? 0 : 3}px)` }}>
                    <PlayingCard
                      card={myHole?.[index] ?? null}
                      width={layout.heroCard}
                      fourColor={fourColor}
                      highlight={heroWinning(myHole?.[index])}
                      dim={done && game?.phase === 'complete' && !game.result?.uncontested && myHole !== null && !heroWinning(myHole[index])}
                      label={translate('Your card, still locked')}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {tableLoaded && heroCards && heroHint ? (
            <div
              style={{
                position: 'absolute',
                left: layout.heroHint.x,
                top: layout.heroHint.y,
                transform: 'translate(-50%, -50%)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                zIndex: 9,
                pointerEvents: 'none',
              }}
            >
              <div
                className="pk-rise"
                style={{
                  padding: layout.mode === 'short' ? '1px 9px' : '3px 12px',
                  borderRadius: 999,
                  backgroundColor: 'rgba(8,10,12,0.82)',
                  color: '#ffffff',
                  fontFamily: fontName.head,
                  fontSize: layout.small ? 13 : 14,
                  lineHeight: layout.small ? '18px' : '20px',
                  whiteSpace: 'nowrap',
                }}
              >
                {heroHint.main}
                {heroHint.extra ? <span style={{ color: 'rgba(255,255,255,0.65)', fontFamily: fontName.sans }}>{`  ·  ${heroHint.extra}`}</span> : null}
              </div>
              {heroChance !== undefined ? (
                <div style={layout.mode === 'short' ? undefined : { position: 'absolute', left: '50%', bottom: '100%', marginBottom: 5, transform: 'translateX(-50%)' }}>
                  <WinChance chance={heroChance} words size={layout.small ? 13 : 14} label={translate('Your hand')} tag="hero" />
                </div>
              ) : null}
            </div>
          ) : null}

          {status && tableLoaded ? (
            <div
              style={{
                position: 'absolute',
                left: layout.status.x,
                top: layout.status.y,
                transform: 'translateX(-50%)',
                width: 'max-content',
                maxWidth: layout.portrait ? Math.max(200, layout.table.width * 0.92) : Math.min(layout.table.width * 0.8, 560),
                zIndex: 9,
                pointerEvents: 'none',
              }}
            >
              <div
                role="status"
                key={status.split(' ').slice(0, 3).join(' ')}
                className="pk-rise"
                style={{
                  padding: '5px 14px',
                  borderRadius: layout.portrait ? 14 : 999,
                  backgroundColor: 'rgba(8,10,12,0.78)',
                  color: '#ffffff',
                  fontFamily: fontName.sans,
                  fontSize: layout.small ? 13 : 15,
                  lineHeight: layout.small ? '18px' : '21px',
                  textAlign: 'center',
                }}
              >
                {status}
              </div>
            </div>
          ) : tableLoaded && hand && !done && layout.felt ? (
            <div
              aria-label={blindsText}
              style={{
                position: 'absolute',
                left: layout.felt.x,
                top: layout.felt.y,
                transform: 'translateX(-50%)',
                width: 'max-content',
                maxWidth: layout.portrait ? layout.table.width * 0.7 : layout.table.width * 0.6,
                zIndex: 1,
                pointerEvents: 'none',
                textAlign: 'center',
                fontFamily: fontName.head,
                fontSize: layout.small ? 11 : 13,
                lineHeight: layout.small ? '15px' : '18px',
                letterSpacing: '0.04em',
                color: 'rgba(255,255,255,0.5)',
                textTransform: 'uppercase',
              }}
            >
              {blindsText}
            </div>
          ) : null}

          {tableLoaded && layout.header ? (
            <div
              aria-label={blindsText}
              style={{
                position: 'absolute',
                top: 16,
                left: ACTIVITY_CLOSE_SPACE + 184,
                right: ACTIVITY_CLOSE_SPACE + 184,
                height: 40,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 19,
                pointerEvents: 'none',
                fontFamily: fontName.sans,
                fontSize: 14,
                color: palette.sub,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {blindsText}
            </div>
          ) : null}

          {tableLoaded && layout.mode === 'short' ? (
            <div
              style={{
                position: 'absolute',
                top: 66,
                right: 8,
                width: layout.controls.width,
                textAlign: 'center',
                fontFamily: fontName.sans,
                fontSize: 12,
                lineHeight: '16px',
                color: palette.sub,
                zIndex: 20,
                pointerEvents: 'none',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {blindsText}
            </div>
          ) : null}

          {tableLoaded && layout.pill ? (
            <div style={{ position: 'absolute', left: 16, bottom: 16, zIndex: 20 }}>
              <HoverTip label={translate("Every player's device locks and shuffles the deck, so nobody can see other hands or the next cards.{0}", botNote)} placement="above">
                <div
                  role="note"
                  aria-label={translate("Locked deck: every player's device locks and shuffles the deck, so nobody can see other hands or the next cards.{0}", botNote)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 36,
                    padding: '0 14px 0 10px',
                    borderRadius: 999,
                    backgroundColor: palette.bg,
                    color: palette.link,
                    fontSize: 14,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Glyph icon={IconLock} size={ICON_SIZE} color={palette.sub} />
                  <span>{translate('Locked deck')}</span>
                </div>
              </HoverTip>
            </div>
          ) : null}

          <div
            style={{
              position: 'absolute',
              top: 16,
              right: ACTIVITY_CLOSE_SPACE,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              zIndex: 20,
            }}
          >
            {!tight ? <IconButton label={muted ? translate('Turn sounds on') : translate('Mute sounds')} icon={muted ? IconVolumeOff : IconVolumeFull} onPress={toggleMute} /> : null}
            <IconButton label={translate('Hand history')} icon={IconHistory} active={sheet === 'history'} onPress={() => setSheet(sheet === 'history' ? null : 'history')} />
            {!tight ? (
              <IconButton
                label={translate('Table settings')}
                icon={IconSettingsSliderThree}
                active={sheet === 'settings'}
                onPress={() => setSheet(sheet === 'settings' ? null : 'settings')}
              />
            ) : null}
            {mySeat !== null || tight ? (
              <div ref={menuRef} style={{ position: 'relative' }}>
                <IconButton label={translate('Poker menu')} icon={IconDotGrid1x3Horizontal} active={sheet === 'menu'} onPress={() => setSheet(sheet === 'menu' ? null : 'menu')} />
                {sheet === 'menu' ? (
                  <div role="menu" aria-label={translate('Poker menu')} style={{ position: 'absolute', top: '100%', right: 0, marginTop: 8, zIndex: 30, display: 'flex', minWidth: 220 }}>
                    <DropdownMenu style={FLAT_MENU}>
                      {tight ? (
                        <DropdownMenuItem
                          label={muted ? translate('Turn sounds on') : translate('Mute sounds')}
                          onPress={() => {
                            toggleMute();
                            setSheet(null);
                          }}
                        />
                      ) : null}
                      {tight ? <DropdownMenuItem label={translate('Table settings · {0}', blindsText)} onPress={() => setSheet('settings')} /> : null}
                      {mySeat !== null ? (
                        <DropdownMenuItem
                          label={view.seats[mySeat]?.out ? translate("I'm back") : translate('Sit out next hand')}
                          onPress={() => {
                            table.setSittingOut(!view.seats[mySeat]?.out);
                            setSheet(null);
                          }}
                        />
                      ) : null}
                      {freeSeats.length > 0 && (mySeat !== null || tight) ? (
                        <DropdownMenuItem
                          label={translate('Add a bot')}
                          iconName={IconCuteRobot}
                          onPress={() => {
                            setSheet('bots');
                          }}
                        />
                      ) : null}
                      {mySeat !== null ? (
                        <DropdownMenuItem
                          label={translate('Add chips')}
                          onPress={() => {
                            setBuyIn({ topUp: true });
                            setSheet(null);
                          }}
                        />
                      ) : null}
                      {mySeat !== null ? (
                        <DropdownMenuItem
                          label={translate('Leave the table')}
                          onPress={() => {
                            if (liveHand) setSheet('leave');
                            else {
                              table.leave();
                              setSheet(null);
                            }
                          }}
                        />
                      ) : null}
                    </DropdownMenu>
                  </div>
                ) : null}
                {sheet === 'bots' ? (
                  <BotMenu
                    label={translate('Pick a bot level')}
                    style={{ top: '100%', right: 0, marginTop: 8, width: BOT_MENU_WIDTH }}
                    onPick={(level) => {
                      table.addBot(level);
                    }}
                    onClose={closeBots}
                  />
                ) : null}
              </div>
            ) : null}
          </div>

          {notice ? (
            <div
              style={{
                position: 'absolute',
                top: layout.portrait ? 68 : 70,
                left: 16,
                right: 16,
                display: 'flex',
                justifyContent: 'center',
                zIndex: 30,
                pointerEvents: 'none',
              }}
            >
              <div
                key={notice.key}
                role="status"
                className="pk-rise"
                style={{
                  maxWidth: 560,
                  padding: '8px 16px',
                  borderRadius: 14,
                  backgroundColor: palette.bg,
                  border: `1px solid ${palette.border}`,
                  color: palette.link,
                  fontSize: 14,
                  lineHeight: '19px',
                  textAlign: 'center',
                }}
              >
                {notice.text}
              </div>
            </div>
          ) : null}

          {controls ? (
            <div
              style={{
                position: 'absolute',
                left: layout.controls.left,
                right: layout.controls.right,
                top: layout.controls.top,
                bottom: layout.controls.bottom,
                width: layout.controls.width,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
                zIndex: 25,
                pointerEvents: 'none',
              }}
            >
              <div style={{ pointerEvents: 'auto' }}>{controls}</div>
            </div>
          ) : null}

          {sheet === 'history' ? (
            <HistorySheet history={view.history} fourColor={fourColor} side={layout.portrait ? 'bottom' : 'right'} onClose={() => setSheet(null)} />
          ) : null}
          {sheet === 'settings' ? (
            <SettingsSheet
              config={view.cfg}
              canEdit={mySeat !== null}
              fourColor={fourColor}
              showOdds={showOdds}
              muted={muted}
              side={layout.portrait ? 'bottom' : 'right'}
              onFourColor={setFour}
              onShowOdds={setShowOdds}
              onMuted={(value) => {
                setMuted(value);
                setMutedState(value);
              }}
              onSave={table.saveConfig}
              onClose={() => setSheet(null)}
            />
          ) : null}
          {sheet === 'leave' ? (
            <ConfirmSheet
              title={translate('Leave the table?')}
              text={translate('Your hand will be folded and your seat opens up for someone else.')}
              action={translate('Leave')}
              onConfirm={table.leave}
              onClose={() => setSheet(null)}
            />
          ) : null}
          {buyIn ? (
            <BuyInSheet
              title={'seat' in buyIn ? translate('Take seat {0}', buyIn.seat + 1) : myStack > 0 ? translate('Add chips') : translate('Rebuy')}
              action={'seat' in buyIn ? translate('Sit down') : myStack > 0 ? translate('Add chips') : translate('Rebuy')}
              bigBlind={bigBlind}
              min={'seat' in buyIn ? bigBlind * 20 : bigBlind}
              max={'seat' in buyIn ? bigBlind * 250 : Math.max(bigBlind, bigBlind * 250 - myStack)}
              initial={'seat' in buyIn ? view.cfg.buyIn * bigBlind : Math.max(bigBlind, view.cfg.buyIn * bigBlind - myStack)}
              onConfirm={(amount) => {
                if ('seat' in buyIn) table.sit(buyIn.seat, amount);
                else table.addChips(amount);
              }}
              onClose={() => setBuyIn(null)}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function PromptCard({
  text,
  action,
  onPress,
  extra,
  column,
}: {
  text: string;
  action?: string;
  onPress?: () => void;
  extra?: React.ReactNode;
  column: boolean;
}): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div
      style={{
        width: '100%',
        boxSizing: 'border-box',
        padding: column ? 12 : '10px 10px 10px 18px',
        borderRadius: 18,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        display: 'flex',
        flexDirection: column ? 'column' : 'row',
        alignItems: column ? 'stretch' : 'center',
        gap: column ? 10 : 12,
      }}
    >
      <span style={{ flex: 1, minWidth: 0, fontFamily: fontName.sans, fontSize: 15, lineHeight: '20px', color: palette.link, textAlign: column ? 'center' : 'left' }}>{text}</span>
      {action && onPress ? <Button size="md" variant="primary" pill label={action} onPress={onPress} /> : null}
      {extra}
    </div>
  );
}

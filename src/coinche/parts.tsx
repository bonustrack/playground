import { translate, useLanguage } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import { SuitMark } from '../poker/cardArt';
import { partnerOf, SUITS, teamOf, type Problem, type Suit, type Team, type Trump } from './rules';
import type { GameRecord } from './state';

export const HERO = './coinche/hero.webp';
export const PLATE = 'rgba(12,14,17,0.78)';
export const plateBorder = (dark: boolean): string => (dark ? '1px solid rgba(255,255,255,0.16)' : 'none');
const GOLD = '#f2c14e';
const BLUE = '#6cb6ff';

export const TRUMP_NAMES: Record<Trump, string> = {
  get spades() { return translate('Spades'); },
  get hearts() { return translate('Hearts'); },
  get diamonds() { return translate('Diamonds'); },
  get clubs() { return translate('Clubs'); },
  get none() { return translate('No trumps'); },
  get all() { return translate('All trumps'); },
};

const SINGULAR: Record<Suit, string> = { spades: 'spade', hearts: 'heart', diamonds: 'diamond', clubs: 'club' };

export const isRed = (suit: Suit): boolean => suit === 'hearts' || suit === 'diamonds';

export function SuitIcon({ suit, size, light = false }: { suit: Suit; size: number; light?: boolean }): React.ReactElement {
  const fill = isRed(suit) ? (light ? '#ff6b70' : '#c8102e') : light ? '#ffffff' : '#17171a';
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block', flex: 'none' }}>
      <SuitMark suit={suit} x={50} y={50} size={92} fill={fill} />
    </svg>
  );
}

export function TrumpMark({ trump, size, light = false }: { trump: Trump; size: number; light?: boolean }): React.ReactElement {
  useLanguage();
  if (trump !== 'none' && trump !== 'all') return <SuitIcon suit={trump} size={size} light={light} />;
  return (
    <span aria-hidden style={{ fontFamily: fontName.head, fontSize: Math.round(size * 0.78), lineHeight: `${size}px`, letterSpacing: 0.5 }}>
      {trump === 'none' ? translate('SA') : translate('TA')}
    </span>
  );
}

export function multiplier(coinche: number): string {
  return coinche === 2 ? translate('Surcoinche ×4') : coinche === 1 ? translate('Coinche ×2') : '';
}

export function nameOf(game: GameRecord, seat: number, mySeat: number): string {
  if (seat === mySeat) return translate('You');
  return game.seats[seat]?.nm ?? translate('Player');
}

export function viewerTeam(mySeat: number): Team {
  return teamOf(Math.max(0, mySeat));
}

export function teamColor(team: Team, mySeat: number): string {
  return team === viewerTeam(mySeat) ? GOLD : BLUE;
}

export function teamLabel(game: GameRecord, team: Team, mySeat: number): string {
  if (mySeat >= 0) return team === teamOf(mySeat) ? translate('Us') : translate('Them');
  const first = team === 0 ? 0 : 1;
  return `${game.seats[first]?.nm ?? translate('Player')} & ${game.seats[partnerOf(first)]?.nm ?? translate('Player')}`;
}

export function teamNames(game: GameRecord, team: Team, mySeat: number): string {
  const seats = [0, 1, 2, 3].filter((seat) => teamOf(seat) === team);
  if (mySeat >= 0 && teamOf(mySeat) === team) {
    const partner = partnerOf(mySeat);
    return translate('You and {0}', game.seats[partner]?.nm ?? translate('your partner'));
  }
  return seats.map((seat) => game.seats[seat]?.nm ?? translate('Player')).join(translate(' and '));
}

export function problemText(problem: Problem, ledCard: number | null, trump: Trump): string {
  const led = ledCard === null ? null : (SUITS[Math.floor(ledCard / 13)] ?? null);
  if (problem === 'follow' && led) return translate('You have {0}, so you must play one', led);
  if (problem === 'ruff' && led) return translate('You have no {0}, so you must play a trump', led);
  if (problem === 'overtrump') {
    if (trump === 'all' && led) return translate('You must play a higher {0} if you can', SINGULAR[led]);
    return translate('You must play a higher trump if you can');
  }
  if (problem === 'turn' || problem === 'phase') return translate('Wait for your turn');
  return translate('You cannot play this card');
}

export function TurnRing({ start, now, seconds, size }: { start: number; now: number; seconds: number; size: number }): React.ReactElement {
  const radius = size / 2 - 3;
  const circumference = 2 * Math.PI * radius;
  const offset = Math.max(0, (now - start) / 1000);
  const waiting = start > now;
  return (
    <svg aria-hidden width={size} height={size} style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -size / 2, marginTop: -size / 2, transform: 'rotate(-90deg)', pointerEvents: 'none' }}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth={5} />
      {waiting ? null : (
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
      )}
    </svg>
  );
}

export const COINCHE_STYLES = `
@keyframes co-dealt { 0% { transform: translate(var(--pr-dx, 0px), var(--pr-dy, 0px)) rotate(-30deg) scale(0.7); opacity: 0 } 15% { opacity: 1 } 80% { transform: none; opacity: 1 } 100% { transform: none; opacity: 0 } }
@keyframes co-shake { 0%, 100% { transform: translateX(0) } 20% { transform: translateX(-6px) } 40% { transform: translateX(6px) } 60% { transform: translateX(-4px) } 80% { transform: translateX(4px) } }
@keyframes co-delay-in { 0%, 99% { opacity: 0; visibility: hidden } 100% { opacity: 1; visibility: visible } }
.co-dealt { animation: co-dealt 460ms cubic-bezier(0.2, 0.75, 0.25, 1) both }
.co-shake { animation: co-shake 360ms ease both }
.co-chip { transition: background-color 140ms ease, color 140ms ease, opacity 140ms ease }
@media (prefers-reduced-motion: reduce) { .co-dealt, .co-shake { animation: none } }
`;

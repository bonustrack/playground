import { translate } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import type { Kind } from './physics';
import { teamOf, type Team } from './rules';
import type { GameRecord } from './state';

export const HERO = './petanque/hero.webp';
export const PLATE = 'rgba(14,16,19,0.74)';
const PLATE_BORDER = '1px solid rgba(255,255,255,0.14)';
export const TEAM_COLORS = ['#f2c14e', '#6cb6ff'] as const;
export const TEAM_STEEL = ['Shiny steel', 'Dark steel'] as const;

export const KIND_NAMES: Record<Kind, string> = {
  get jack() { return translate('Cochonnet'); },
  get roll() { return translate('Roll'); },
  get half() { return translate('Half lob'); },
  get high() { return translate('High lob'); },
  get shoot() { return translate('Shoot'); },
};

export const KIND_HINTS: Record<Kind, string> = {
  get jack() { return translate('The ring shows where the cochonnet should stop'); },
  get roll() { return translate('Low and rolling: the ring shows where it should stop'); },
  get half() { return translate('Lands halfway, then rolls to the ring'); },
  get high() { return translate('Drops almost dead on the ring, over other boules'); },
  get shoot() { return translate('Flies straight onto the ring to knock a boule away'); },
};

export function teamLabel(record: GameRecord, team: Team, myTeam: Team | null): string {
  if (myTeam !== null) return team === myTeam ? translate('Us') : translate('Them');
  const names = record.seats.flatMap((seat, index) => (seat && teamOf(index) === team ? [seat.nm] : []));
  if (names.length === 1) return names[0] ?? translate('Team {0}', team + 1);
  return translate('Team {0}', team + 1);
}

export function Boule({ team, size, empty = false }: { team: Team; size: number; empty?: boolean }): React.ReactElement {
  const background = empty
    ? 'transparent'
    : team === 0
      ? 'radial-gradient(circle at 35% 30%, #ffffff 0%, #dfe3e8 22%, #9aa1a9 60%, #5d636b 100%)'
      : 'radial-gradient(circle at 35% 30%, #c9cdd2 0%, #7d828a 25%, #464a50 62%, #24272b 100%)';
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        flex: 'none',
        borderRadius: 999,
        background,
        border: empty ? '1.5px solid rgba(255,255,255,0.35)' : 'none',
        boxSizing: 'border-box',
      }}
    />
  );
}

export function Plate({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }): React.ReactElement {
  return <div style={{ backgroundColor: PLATE, border: PLATE_BORDER, borderRadius: 16, color: '#ffffff', fontFamily: fontName.sans, ...style }}>{children}</div>;
}

export const PETANQUE_STYLES = `
@keyframes pq-banner { 0% { opacity: 0; transform: translate(-50%, -40%) scale(0.85) } 10% { opacity: 1; transform: translate(-50%, -50%) scale(1.04) } 16% { transform: translate(-50%, -50%) scale(1) } 85% { opacity: 1 } 100% { opacity: 0 } }
@keyframes pq-toast { 0% { opacity: 0; transform: translate(-50%, 8px) } 12% { opacity: 1; transform: translate(-50%, 0) } 85% { opacity: 1 } 100% { opacity: 0 } }
@keyframes pq-hint { 0%, 100% { opacity: 0.85 } 50% { opacity: 1 } }
.pq-banner { animation: pq-banner 3800ms ease-out both }
.pq-toast { animation: pq-toast 2400ms ease-out both }
.pq-hint { animation: pq-hint 2.2s ease-in-out infinite }
@media (prefers-reduced-motion: reduce) { .pq-banner, .pq-toast, .pq-hint { animation: none } }
`;

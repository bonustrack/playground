import { translate, useLanguage } from '../language';
import { IconCrown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrown';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import { PillButton, RoleBadge, SeatAvatar, useLook } from './parts';
import { pointsFor, roleAt, roleName } from './rules';
import type { PresidentTable } from './useTable';

const END_MS = 9000;

export function Results({
  t,
  compact,
  personFor,
  onLobby,
}: {
  t: PresidentTable;
  compact: boolean;
  personFor: (seat: number) => Participant | null;
  onLobby: () => void;
}): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const { game, flow, round } = t;
  if (!game || !flow || !round) return null;
  const players = game.seats.length;
  const row = t.results.find((item) => item.n === round.n);
  if (!row) return null;
  const over = flow.over;
  const standings = over
    ? game.seats.map((_, seat) => seat).sort((a, b) => (t.totals[b] ?? 0) - (t.totals[a] ?? 0) || row.order.indexOf(a) - row.order.indexOf(b))
    : row.order;
  const winner = standings[0] ?? 0;
  const left = t.turnStart === null ? null : Math.max(0, Math.ceil((t.turnStart + END_MS - t.now) / 1000));
  const title = over ? (winner === t.mySeat ? translate('You win the game') : translate('{0} wins the game', game.seats[winner]?.nm ?? translate('Someone'))) : translate('Round {0}', round.n);
  const goal = game.cfg.goal === 'rounds' ? translate('{0} of {1} rounds', t.results.length, game.cfg.rounds) : translate('First to {0} points', game.cfg.score);
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, backgroundColor: 'rgba(5,8,18,0.35)' }}>
      <section
        className="pr-rise"
        role="dialog"
        aria-label={title}
        style={{ width: '100%', maxWidth: 460, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: compact ? 16 : 22, borderRadius: 22, backgroundColor: look.bg, border: `1px solid ${look.border}`, display: 'flex', flexDirection: 'column', gap: compact ? 10 : 14 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          {over ? (
            <span className="pr-pop" style={{ width: 48, height: 48, borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f2c14e' }}>
              <Glyph icon={IconCrown} size={ICON_SIZE} color="#2a1d00" />
            </span>
          ) : null}
          <span style={{ fontFamily: fontName.head, fontSize: compact ? 20 : 24, color: look.text, textAlign: 'center' }}>{title}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{over ? translate('Final standings') : goal}</span>
        </div>
        <ol aria-label={over ? translate('Final standings') : translate('Round results')} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {standings.map((seat, index) => {
            const info = game.seats[seat];
            if (!info) return null;
            const position = row.order.indexOf(seat);
            const role = roleAt(position, players);
            const gained = pointsFor(position, players);
            return (
              <li
                key={seat}
                className="pr-rise"
                style={{ animationDelay: `${index * 70}ms`, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', borderRadius: 14, backgroundColor: seat === t.mySeat ? (look.dark ? '#2a2412' : '#fbf3dc') : look.panel }}
              >
                <span style={{ width: 18, textAlign: 'center', fontFamily: fontName.head, fontSize: 15, color: look.sub }}>{index + 1}</span>
                <SeatAvatar person={personFor(seat)} name={info.nm} color={info.co} avatar={info.av} bot={info.bot} size={32} video={false} />
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontFamily: fontName.head, fontSize: 15, color: look.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{seat === t.mySeat ? translate('{0} (you)', info.nm) : info.nm}</span>
                  {!over ? null : <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}>{translate('Last round: {0}', roleName(role, game.cfg.names))}</span>}
                </span>
                {over ? null : <RoleBadge role={role} names={game.cfg.names} small={compact} />}
                <span style={{ minWidth: 52, textAlign: 'right', fontFamily: fontName.head, fontSize: 15, color: look.text }}>
                  {over ? translate('{0} pts', t.totals[seat] ?? 0) : `+${gained}`}
                  {over ? null : <span style={{ display: 'block', fontFamily: fontName.sans, fontSize: 12, color: look.sub }}>{translate('{0} total', t.totals[seat] ?? 0)}</span>}
                </span>
              </li>
            );
          })}
        </ol>
        {over ? (
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            {t.joined ? <PillButton label={translate('Play again')} tone="gold" onPress={t.start} /> : <PillButton label={translate('Join the next game')} tone="gold" onPress={t.join} />}
            <PillButton label={translate('Back to lobby')} tone="secondary" onPress={onLobby} />
          </div>
        ) : (
          <span style={{ textAlign: 'center', fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
            {left === null ? translate('Next round soon') : left > 0 ? translate('Next round in {0}', left) : translate('Dealing the next round')}
          </span>
        )}
      </section>
    </div>
  );
}

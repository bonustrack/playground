import { LEVEL_NAMES, TEAM_NAMES, useLook } from './parts';
import { canGuess, drawerFor, teamReward } from './rules';
import type { CroquisModel } from './useCroquis';

export function Recap({ model }: { model: CroquisModel }): React.ReactElement | null {
  const look = useLook();
  const { recaps, me } = model;
  if (!recaps.length) return null;
  const solves = recaps
    .flatMap(({ game, turn, sheets }) =>
      game.players.flatMap((player) => {
        const time = sheets.get(drawerFor(game, turn, player.id) ?? '')?.times[player.id];
        return time === undefined ? [] : [{ time, player, turn: turn.n }];
      }),
    )
    .sort((left, right) => left.time - right.time);
  const fastest = solves[0];
  const mine = solves.filter((item) => item.player.id === me.id);
  return (
    <section
      aria-label="Turn history"
      style={{ display: 'grid', gap: 8, fontSize: 14, fontVariantNumeric: 'tabular-nums', color: look.text }}
    >
      <strong style={{ fontSize: 18 }}>Turn history</strong>
      {fastest ? (
        <div style={{ color: look.good }}>
          Fastest solve · {fastest.player.n} in {(fastest.time / 1000).toFixed(1)} s · Turn {fastest.turn}
        </div>
      ) : null}
      {mine.length ? (
        <div>
          You solved {mine.length} · {(mine.reduce((sum, item) => sum + item.time, 0) / mine.length / 1000).toFixed(1)} s average
        </div>
      ) : null}
      {recaps.map(({ game, turn, sheets, score }) => {
        const teams = game.mode === 'teams';
        const primary = turn.d[0] ?? '';
        const sheet = sheets.get(primary);
        const word = turn.d.map((drawer) => model.revealedWords.get(`${game.id}:${turn.n}:${drawer}`)).find(Boolean);
        const rows = game.players
          .map((player) => {
            const drew = turn.d.includes(player.id);
            const board = sheets.get(drawerFor(game, turn, player.id) ?? '');
            const time = board?.times[player.id];
            const solved = board?.ok[player.id] !== undefined;
            return { player, drew, time, solved };
          })
          .sort((left, right) => (left.time ?? Infinity) - (right.time ?? Infinity));
        const count = rows.filter((row) => row.solved).length;
        return (
          <details key={turn.n} style={{ border: `1px solid ${look.border}`, borderRadius: 12, padding: '10px 12px' }}>
            <summary style={{ cursor: 'pointer', lineHeight: 1.6, overflowWrap: 'anywhere' }}>
              {teams ? '' : `Round ${turn.r} · `}Turn {turn.n} ·{' '}
              <strong>{word ?? (turn.why === 'idle' ? 'Skipped' : 'Not revealed')}</strong>
              <div style={{ color: look.sub }}>
                {sheet ? `${LEVEL_NAMES[sheet.l]} · ` : ''}
                {game.theme} · {game.time} s · {count} solved
              </div>
            </summary>
            {teams ? (
              <p>
                {turn.win === -1 ? 'No point' : `${TEAM_NAMES[turn.win]} +${teamReward(turn)}`} · Red {score.t[0]} : {score.t[1]} Blue
              </p>
            ) : null}
            {rows.map(({ player, drew, time, solved }) => {
              const role = drew
                ? 'Drew'
                : time !== undefined
                  ? `${(time / 1000).toFixed(1)} s`
                  : solved
                    ? 'Solved'
                    : canGuess(game, turn, player.id)
                      ? 'Missed'
                      : 'Watched';
              return (
                <div
                  key={player.id}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: `1px solid ${look.border}` }}
                >
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{player.id === me.id ? 'You' : player.n}</span>
                  <span style={{ color: solved ? look.good : look.sub }}>{role}</span>
                  {teams ? (
                    <span>{player.t === 0 ? 'Red' : 'Blue'}</span>
                  ) : (
                    <>
                      <strong>+{turn.pts[player.id] ?? 0}</strong>
                      <span style={{ color: look.sub }}>{score.p[player.id] ?? 0} total</span>
                    </>
                  )}
                </div>
              );
            })}
          </details>
        );
      })}
    </section>
  );
}

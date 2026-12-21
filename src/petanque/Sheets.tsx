import { translate, useLanguage } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import { Sheet, useLook } from '../president/parts';
import { Boule, KIND_NAMES, teamLabel, TEAM_COLORS } from './parts';
import { FORMATS, type Game, type Played, type Settings, type Team } from './rules';
import type { GameRecord } from './state';

function Para({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  const look = useLook();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text }}>{title}</span>
      <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '21px', color: look.sub }}>{children}</span>
    </div>
  );
}

export function RulesSheet({ cfg, onClose }: { cfg: Settings; onClose: () => void }): React.ReactElement {
  useLanguage();
  const info = FORMATS[cfg.format];
  return (
    <Sheet title={translate('How to play')} onClose={onClose}>
      <Para title={translate('The goal')}>
        {translate('Two teams take turns throwing steel boules as close as possible to the cochonnet, the small wooden ball. When all the boules are played, the team with the closest boule scores one point for each of its boules closer than the best boule of the other team. The first team to')} {cfg.target} {translate('points wins.')}
      </Para>
      <Para title={translate('A mène')}>
        {translate('A player of the team that starts throws the cochonnet from the red circle, 6 to 10 m away and at least 50 cm inside the lines. If it lands outside that zone, the other team places it by hand. The team that threw the cochonnet plays the first boule. After that, the team that does not hold the point keeps playing until it takes the point or runs out of boules. When a team has no boules left, the other team plays all of its remaining boules.')}
      </Para>
      <Para title={`${info.name}`}>
        {translate("{0}, {1} boules per player. Team 1 plays shiny steel boules, team 2 dark steel ones, and each player's boules carry their own grooves.", info.short, info.boules)}
      </Para>
      <Para title={translate('Throwing')}>
        {translate('When it is your turn, press anywhere on the court and pull back toward you: the further you pull, the further you throw. Move sideways to aim, the other way, like a slingshot. A dotted arc and a ring show the throw, release to throw, or slide back to where you started to cancel. On a keyboard, the arrow keys aim and set the distance (hold Shift for bigger steps) and Enter throws.')}
      </Para>
      <Para title={translate('Four throws')}>
        {translate('{0}: low and rolling, the ring is where it should stop. {1}: lands about halfway, then rolls on to the ring. {2}: a high lob that drops almost dead on the ring, over the boules in front. {3}: a hard throw that lands right on the ring, to knock away a boule of the other team. A shot that knocks the boule away and stays in its place is a carreau. The gravel is never perfectly even, so even a good throw can wander a little.', KIND_NAMES.roll, KIND_NAMES.half, KIND_NAMES.high, KIND_NAMES.shoot)}
      </Para>
      <Para title={translate('Measuring')}>
        {translate('Tap Measure at any time for a top view of the head, with the distance of every boule to the cochonnet and who holds the point.')}
      </Para>
      <Para title={translate('Special cases')}>
        {translate('If the two closest boules of each team are exactly as close, the team that played last plays again, then the teams alternate. If it is still equal at the end, nobody scores. A boule that fully crosses the lines is dead. If the cochonnet is knocked out of the court, the mène ends: a team that still has boules scores one point per boule left, otherwise nobody scores. The next mène starts from where the cochonnet ended, thrown by the team that scored.')}
      </Para>
    </Sheet>
  );
}

function reason(played: Played): string {
  if (played.why === 'jack') return played.points > 0 ? translate('Cochonnet out') : translate('Cochonnet out, no points');
  if (played.why === 'tie') return translate('Equal, no points');
  if (played.why === 'empty') return translate('No boule in play');
  return '';
}

export function ScoreTable({ record, game, myTeam }: { record: GameRecord; game: Game; myTeam: Team | null }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const rows: { played: Played; total: [number, number] }[] = [];
  for (const played of game.history) {
    const before = rows.at(-1)?.total ?? [0, 0];
    rows.push({ played, total: [before[0] + (played.team === 0 ? played.points : 0), before[1] + (played.team === 1 ? played.points : 0)] });
  }
  const cell: React.CSSProperties = { padding: '8px 6px', fontFamily: fontName.sans, fontSize: 15, color: look.text, textAlign: 'center', borderBottom: `1px solid ${look.border}` };
  const head: React.CSSProperties = { ...cell, fontFamily: fontName.head, fontSize: 14, color: look.sub };
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={{ ...head, textAlign: 'left' }}>{translate('Mène')}</th>
          {[0, 1].map((team) => (
            <th key={team} style={head}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Boule team={team as Team} size={24} />
                <span style={{ color: TEAM_COLORS[team] }}>{teamLabel(record, team as Team, myTeam)}</span>
              </span>
            </th>
          ))}
          <th style={head}>{translate('Score')}</th>
          <th style={head}>{translate('Note')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={5} style={{ ...cell, color: look.sub }}>
              {translate('No mène finished yet')}
            </td>
          </tr>
        ) : (
          rows.map(({ played, total }) => (
            <tr key={played.n}>
              <td style={{ ...cell, textAlign: 'left' }}>{played.n}</td>
              {[0, 1].map((team) => (
                <td key={team} style={{ ...cell, fontFamily: played.team === team ? fontName.head : fontName.sans, color: played.team === team ? look.text : look.sub }}>
                  {played.team === team ? `+${played.points}` : '0'}
                </td>
              ))}
              <td style={{ ...cell, color: look.sub, whiteSpace: 'nowrap' }}>{`${total[0]} – ${total[1]}`}</td>
              <td style={{ ...cell, fontSize: 13, color: look.sub }}>{reason(played)}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

export function ScoreSheet({ record, game, myTeam, onClose }: { record: GameRecord; game: Game; myTeam: Team | null; onClose: () => void }): React.ReactElement {
  useLanguage();
  return (
    <Sheet title={translate('Score sheet')} onClose={onClose}>
      <ScoreTable record={record} game={game} myTeam={myTeam} />
    </Sheet>
  );
}

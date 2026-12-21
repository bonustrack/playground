import { useText } from './language';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { Downloads } from './Downloads';
import { Recap } from './Recap';
import { Avatar } from '../components/Avatar';
import { ranking, type Player, type Team } from './rules';
import { FaceBubble, TEAM_NAMES, useLook } from './parts';
import type { CroquisModel } from './useCroquis';

const MEDALS = ['#d4a017', '#9aa3ad', '#b87333'];

function PodiumStep({
  model,
  player,
  points,
  place,
  narrow,
  delay,
}: {
  model: CroquisModel;
  player: Player;
  points: number;
  place: number;
  narrow: boolean;
  delay: number;
}): React.ReactElement {
  const translate = useText();
  const look = useLook();
  const heights = narrow ? [104, 76, 56] : [140, 104, 78];
  const winner = place === 0;
  const size = winner ? (narrow ? 64 : 128) : narrow ? 48 : 64;
  const medal = MEDALS[place] ?? look.sub;
  return (
    <div style={{ flex: 1, minWidth: 0, maxWidth: 200, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <div className={winner ? 'cq-float' : undefined} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <FaceBubble person={model.liveOf(player.id)} name={player.n} color={player.c} avatar={player.a} size={size} ring={medal} />
        <span
          style={{
            fontFamily: fontName.head,
            fontSize: winner ? 18 : 15,
            color: look.text,
            maxWidth: '100%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {player.id === model.me.id ? translate('You') : player.n}
        </span>
        <span style={{ fontFamily: fontName.head, fontSize: 15, color: medal }}>
          {points} {translate('pts')}
        </span>
      </div>
      <div
        className="cq-grow"
        style={{
          position: 'relative',
          width: '100%',
          height: heights[place] ?? 56,
          borderRadius: '14px 14px 0 0',
          overflow: 'hidden',
          background: `linear-gradient(180deg, ${withAlpha(medal, look.dark ? 0.55 : 0.45)}, ${withAlpha(medal, look.dark ? 0.18 : 0.14)})`,
          animationDelay: `${delay}ms`,
          display: 'flex',
          justifyContent: 'center',
          paddingTop: 10,
          boxSizing: 'border-box',
        }}
      >
        {winner ? <span className="cq-shine" /> : null}
        <span style={{ fontFamily: fontName.head, fontSize: winner ? 34 : 26, color: look.dark ? '#ffffff' : '#1c1a17', opacity: 0.85 }}>
          {place + 1}
        </span>
      </div>
    </div>
  );
}

function Gallery({ model }: { model: CroquisModel }): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  if (model.gallery.length === 0) return null;
  return (
    <section aria-label={translate('Drawings')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Drawings')}</span>
      <div role="list" className="cq-scroll" style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 6 }}>
        {model.gallery.map((item) => {
          const artist = model.game?.players.find((player) => player.id === item.drawer)?.n ?? translate('Someone');
          return (
            <figure
              key={item.key}
              role="listitem"
              style={{ margin: 0, flex: 'none', width: 176, display: 'flex', flexDirection: 'column', gap: 6 }}
            >
              <img
                src={item.thumb}
                alt={item.word ? translate('{0} drew {1}', artist, item.word) : translate('{0}’s drawing', artist)}
                style={{
                  width: 176,
                  height: 132,
                  borderRadius: 12,
                  border: `1px solid ${look.border}`,
                  backgroundColor: '#ffffff',
                  objectFit: 'cover',
                }}
              />
              <figcaption style={{ display: 'flex', flexDirection: 'column' }}>
                <span
                  style={{
                    fontFamily: fontName.head,
                    fontSize: 15,
                    color: look.text,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.word ?? translate('Word kept secret')}
                </span>
                <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.sub }}>
                  {item.drawer === model.me.id ? translate('by you') : `${translate('by')} ${artist}`}
                </span>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}

function TeamsResult({ model, narrow }: { model: CroquisModel; narrow: boolean }): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const { game, score } = model;
  if (!game) return null;
  const [red, blue] = score.t;
  const winner: Team | -1 = red > blue ? 0 : blue > red ? 1 : -1;
  const best = (map: Record<string, number>): { player: Player; value: number } | null => {
    let top: { player: Player; value: number } | null = null;
    for (const player of game.players) {
      const value = map[player.id] ?? 0;
      if (value > 0 && (!top || value > top.value)) top = { player, value };
    }
    return top;
  };
  const artist = best(score.w);
  const eye = best(score.f);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
      <span
        className="cq-pop"
        style={{
          fontFamily: fontName.head,
          fontSize: narrow ? 30 : 40,
          color: winner === -1 ? look.text : look.team[winner],
          textAlign: 'center',
        }}
      >
        {winner === -1 ? translate('It’s a tie!') : `${translate('{0} wins', translate(TEAM_NAMES[winner]))}!`}
      </span>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 12, width: '100%', maxWidth: 640 }}>
        {([0, 1] as const).map((team) => (
          <div
            key={team}
            className={winner === team ? 'cq-float' : undefined}
            style={{
              position: 'relative',
              flex: 1,
              minWidth: 0,
              padding: 16,
              borderRadius: 18,
              overflow: 'hidden',
              backgroundColor: withAlpha(look.team[team], look.dark ? 0.14 : 0.08),
              border: `2px solid ${winner === team ? look.team[team] : 'transparent'}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
            }}
          >
            {winner === team ? <span className="cq-shine" /> : null}
            <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.team[team] }}>{translate(TEAM_NAMES[team])}</span>
            <span style={{ fontFamily: fontName.head, fontSize: 48, lineHeight: 1, color: look.text }}>{score.t[team]}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
              {game.players
                .filter((player) => player.t === team)
                .map((player) => (
                  <Avatar key={player.id} address={player.a} name={player.n} color={player.c} size={32} />
                ))}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {artist ? (
          <Award label={translate('Best artist')} player={artist.player} detail={`${translate('Drawings guessed')}: ${artist.value}`} />
        ) : null}
        {eye ? <Award label={translate('Sharpest eye')} player={eye.player} detail={`${translate('Words found')}: ${eye.value}`} /> : null}
      </div>
    </div>
  );
}

function Award({ label, player, detail }: { label: string; player: Player; detail: string }): React.ReactElement {
  const look = useLook();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 14px 8px 8px',
        borderRadius: 999,
        backgroundColor: withAlpha(look.text, 0.05),
      }}
    >
      <Avatar address={player.a} name={player.n} color={player.c} size={32} />
      <span style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontFamily: fontName.sans, fontSize: 12, color: look.sub }}>{label}</span>
        <span style={{ fontFamily: fontName.head, fontSize: 15, color: look.text }}>
          {player.n} · {detail}
        </span>
      </span>
    </div>
  );
}

export function Results({ model, width, onLobby }: { model: CroquisModel; width: number; onLobby: () => void }): React.ReactElement | null {
  const translate = useText();
  const look = useLook();
  const { game, score, turn } = model;
  if (!game) return null;
  const narrow = width < 600;
  const rows = ranking(game, score);
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);
  const order = podium.length >= 3 ? [1, 0, 2] : podium.length === 2 ? [1, 0] : [0];
  const note =
    turn?.why === 'user'
      ? translate('The game was ended early.')
      : turn?.why === 'few'
        ? translate('Not enough players were left to go on.')
        : null;
  const canReplay = model.myMember !== null && model.lobbyPlayers.length >= (model.settings.mode === 'teams' ? 4 : 2);
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 64, flex: 'none' }} />
      <div className="cq-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: narrow ? '0 12px 20px' : '0 20px 24px' }}>
        <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>
          {note ? <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub, textAlign: 'center' }}>{note}</span> : null}
          {game.mode === 'teams' ? (
            <TeamsResult model={model} narrow={narrow} />
          ) : (
            <section aria-label={translate('Podium')} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <span
                className="cq-pop"
                style={{ fontFamily: fontName.head, fontSize: narrow ? 28 : 36, color: look.text, textAlign: 'center' }}
              >
                {rows[0] && rows[0].points > 0
                  ? `${rows[0].player.id === model.me.id ? translate('You win') : translate('{0} wins', rows[0].player.n)}!`
                  : translate('Game over')}
              </span>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: narrow ? 8 : 14 }}>
                {order.map((index) => {
                  const row = podium[index];
                  return row ? (
                    <PodiumStep
                      key={row.player.id}
                      model={model}
                      player={row.player}
                      points={row.points}
                      place={row.rank - 1}
                      narrow={narrow}
                      delay={index === 0 ? 500 : index === 1 ? 150 : 300}
                    />
                  ) : null;
                })}
              </div>
              {rest.length > 0 ? (
                <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {rest.map((row) => (
                    <li
                      key={row.player.id}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, height: 44, padding: '0 12px', borderRadius: 12 }}
                    >
                      <span style={{ width: 20, fontFamily: fontName.head, fontSize: 15, color: look.sub, textAlign: 'center' }}>
                        {row.rank}
                      </span>
                      <Avatar address={row.player.a} name={row.player.n} color={row.player.c} size={32} />
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontFamily: fontName.sans,
                          fontSize: 16,
                          color: look.text,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {row.player.n}
                      </span>
                      <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text }}>
                        {row.points} {translate('pts')}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          )}
          <Gallery model={model} />
          <Downloads model={model} game={game.id} />
          <Recap model={model} />
        </div>
      </div>
      <footer
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 10,
          padding: narrow ? '10px 12px' : '12px 20px',
          borderTop: `1px solid ${look.border}`,
          backgroundColor: look.bg,
        }}
      >
        <Button size="lg" variant="ghost" color="secondary" pill label={translate('Back to lobby')} onPress={onLobby} />
        {model.myMember ? (
          <Button
            size="lg"
            variant="primary"
            pill
            label={model.starting ? translate('Starting…') : translate('Play again')}
            disabled={!canReplay || model.starting}
            onPress={model.actions.start}
          />
        ) : null}
      </footer>
    </div>
  );
}

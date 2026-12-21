import { translate, useLanguage } from '../language';
import { IconCrown } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrown';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import type { Participant } from '../meet/types';
import { PillButton, SeatAvatar, Sheet, useLook } from '../president/parts';
import { ICON_SIZE } from '../ui';
import { multiplier, nameOf, teamColor, teamLabel, teamNames, TrumpMark } from './parts';
import { bidLabel, teamOf, type HandResult, type Team } from './rules';
import type { GameRecord } from './state';
import { END_MS, PASSED_MS, type CoincheTable } from './useTable';

function teamsFor(mySeat: number): [Team, Team] {
  const mine = teamOf(Math.max(0, mySeat));
  return [mine, mine === 0 ? 1 : 0];
}

export function ScoreTable({ game, history, mySeat, maxHeight }: { game: GameRecord; history: readonly HandResult[]; mySeat: number; maxHeight?: number }): React.ReactElement {
  useLanguage();
  const look = useLook();
  const teams = teamsFor(mySeat);
  const totals: [number, number] = [0, 0];
  const cell: React.CSSProperties = { padding: '6px 8px', fontFamily: fontName.sans, fontSize: 14, color: look.text, textAlign: 'right', whiteSpace: 'nowrap' };
  const rows = history.map((result, index) => {
    totals[0] += result.score[0];
    totals[1] += result.score[1];
    return { result, index, running: [totals[0], totals[1]] as [number, number] };
  });
  return (
    <div className="pr-scroll" style={{ maxHeight, overflowY: maxHeight ? 'auto' : undefined, borderRadius: 12, border: `1px solid ${look.border}` }}>
      <table aria-label={translate('Score sheet')} style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ position: 'sticky', top: 0, backgroundColor: look.panel }}>
            <th style={{ ...cell, textAlign: 'left', color: look.sub, fontFamily: fontName.head }}>{translate('Hand')}</th>
            <th style={{ ...cell, textAlign: 'left', color: look.sub, fontFamily: fontName.head }}>{translate('Contract')}</th>
            {teams.map((team) => (
              <th key={team} style={{ ...cell, fontFamily: fontName.head }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: teamColor(team, mySeat) }} />
                  {teamLabel(game, team, mySeat)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={4} style={{ ...cell, textAlign: 'center', color: look.sub }}>
                {translate('No hand has been scored yet')}
              </td>
            </tr>
          ) : null}
          {rows.map(({ result, index, running }) => {
            const contract = result.contract;
            return (
              <tr key={index} style={{ borderTop: `1px solid ${look.border}` }}>
                <td style={{ ...cell, textAlign: 'left', color: look.sub }}>{index + 1}</td>
                <td style={{ ...cell, textAlign: 'left' }}>
                  {contract ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: teamColor(teamOf(contract.seat), mySeat) }} />
                      {bidLabel(contract.points)}
                      <TrumpMark trump={contract.trump} size={15} light={look.dark} />
                      {contract.coinche > 0 ? <span style={{ color: '#e5484d' }}>{contract.coinche === 2 ? '×4' : '×2'}</span> : null}
                      <span style={{ color: result.made ? '#30a46c' : look.danger }}>{result.made ? 'made' : 'down'}</span>
                    </span>
                  ) : (
                    <span style={{ color: look.sub }}>{translate('Everyone passed')}</span>
                  )}
                </td>
                {teams.map((team) => (
                  <td key={team} style={cell}>
                    <span style={{ fontFamily: fontName.head }}>{running[team]}</span>
                    <span style={{ display: 'block', fontSize: 12, color: look.sub }}>{result.score[team] > 0 ? `+${result.score[team]}` : '0'}</span>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ScoreSheet({ t, onClose }: { t: CoincheTable; onClose: () => void }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  if (!t.game || !t.g) return null;
  const cfg = t.game.cfg;
  return (
    <Sheet title={translate('Score sheet')} onClose={onClose}>
      <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
        {cfg.goal === 'points' ? translate('The first team to {0} points wins.', cfg.target) : translate('The team with more points after {0} hands wins.', cfg.hands)}
      </span>
      <ScoreTable game={t.game} history={t.g.history} mySeat={t.mySeat} />
    </Sheet>
  );
}

function Row({ label, values, strong = false }: { label: string; values: [string, string]; strong?: boolean }): React.ReactElement {
  const look = useLook();
  const style: React.CSSProperties = { fontFamily: strong ? fontName.head : fontName.sans, fontSize: strong ? 16 : 14, color: strong ? look.text : look.sub, textAlign: 'right', padding: '4px 6px' };
  return (
    <tr>
      <td style={{ ...style, textAlign: 'left' }}>{label}</td>
      <td style={style}>{values[0]}</td>
      <td style={style}>{values[1]}</td>
    </tr>
  );
}

export function HandSummary({ t, compact }: { t: CoincheTable; compact: boolean }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const { game, g, flow } = t;
  if (!game || !g || !flow || !g.result) return null;
  const result = g.result;
  const contract = result.contract;
  const teams = teamsFor(t.mySeat);
  const pick = (values: readonly [number, number], blank = false): [string, string] => [blank && values[teams[0]] === 0 ? '–' : String(values[teams[0]]), blank && values[teams[1]] === 0 ? '–' : String(values[teams[1]])];
  const bidders = contract ? teamOf(contract.seat) : null;
  const ours = bidders !== null && t.mySeat >= 0 && bidders === teamOf(t.mySeat);
  const title = !contract ? translate('Everyone passed') : result.made ? (t.mySeat < 0 ? translate('Contract made') : ours ? translate('Contract made') : translate('They made it')) : t.mySeat < 0 ? translate('Contract down') : ours ? translate('Contract down') : translate('They went down');
  const wait = contract ? END_MS : PASSED_MS;
  const left = t.turnStart === null ? null : Math.max(0, Math.ceil((t.turnStart + wait - t.now) / 1000));
  const hasBelote = result.belote[0] + result.belote[1] > 0;
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, backgroundColor: 'rgba(5,8,18,0.35)' }}>
      <section
        className="pr-rise"
        role="dialog"
        aria-label={title}
        style={{ width: '100%', maxWidth: 420, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: compact ? 16 : 22, borderRadius: 22, backgroundColor: look.bg, border: `1px solid ${look.border}`, display: 'flex', flexDirection: 'column', gap: compact ? 10 : 14 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
          <span style={{ fontFamily: fontName.head, fontSize: compact ? 20 : 24, color: !contract || t.mySeat < 0 ? look.text : result.made === ours ? '#30a46c' : look.danger }}>{title}</span>
          {contract ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center', fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
              {translate('{0} bid', nameOf(game, contract.seat, t.mySeat))}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '0 8px', height: 24, borderRadius: 999, backgroundColor: '#fbf9f3', color: '#17171a', fontFamily: fontName.head }}>
                {bidLabel(contract.points)}
                <TrumpMark trump={contract.trump} size={15} />
              </span>
              {contract.coinche > 0 ? <span style={{ color: '#e5484d', fontFamily: fontName.head }}>{multiplier(contract.coinche)}</span> : null}
            </span>
          ) : (
            <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('Nobody scores. The next player deals.')}</span>
          )}
          {result.capot !== null ? (
            <span className="pr-pop" style={{ padding: '2px 12px', borderRadius: 999, backgroundColor: '#f2c14e', color: '#2a1d00', fontFamily: fontName.head, fontSize: 14 }}>
              {translate('Capot! {0} took every trick', teamNames(game, result.capot, t.mySeat))}
            </span>
          ) : null}
          {t.revoke ? (
            <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.danger }}>{translate('{0} played a card against the rules on trick {1}.', nameOf(game, t.revoke.seat, t.mySeat), t.revoke.trick + 1)}</span>
          ) : null}
        </div>
        {contract ? (
          <table aria-label={translate('Hand score')} style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th />
                {teams.map((team) => (
                  <th key={team} style={{ textAlign: 'right', padding: '4px 6px', fontFamily: fontName.head, fontSize: 14, color: look.text }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: teamColor(team, t.mySeat) }} />
                      {teamLabel(game, team, t.mySeat)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Row label={translate('Card points')} values={pick(result.points)} />
              {hasBelote ? <Row label="Belote" values={pick(result.belote, true)} /> : null}
              <Row label={translate('Tricks')} values={pick(result.tricks)} />
              <Row label={translate('This hand')} values={[`+${result.score[teams[0]]}`, `+${result.score[teams[1]]}`]} strong />
              <Row label={translate('Total')} values={pick(g.scores)} strong />
            </tbody>
          </table>
        ) : null}
        <span style={{ textAlign: 'center', fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>
          {left === null ? translate('Next hand soon') : left > 0 ? translate('Next hand in {0}', left) : translate('Dealing the next hand')}
        </span>
      </section>
    </div>
  );
}

export function GameOver({ t, compact, personFor, onLobby }: { t: CoincheTable; compact: boolean; personFor: (seat: number) => Participant | null; onLobby: () => void }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const { game, g } = t;
  if (!game || !g) return null;
  const winner: Team = g.winner ?? (g.scores[0] >= g.scores[1] ? 0 : 1);
  const loser: Team = winner === 0 ? 1 : 0;
  const won = t.mySeat >= 0 && teamOf(t.mySeat) === winner;
  const title = t.mySeat < 0 ? translate('{0} win', teamNames(game, winner, t.mySeat)) : won ? translate('You win the game') : translate('{0} win', teamNames(game, winner, t.mySeat));
  const seated = t.lobbySeat >= 0;
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, backgroundColor: 'rgba(5,8,18,0.35)' }}>
      <section
        className="pr-rise"
        role="dialog"
        aria-label={title}
        style={{ width: '100%', maxWidth: 480, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: compact ? 16 : 22, borderRadius: 22, backgroundColor: look.bg, border: `1px solid ${look.border}`, display: 'flex', flexDirection: 'column', gap: compact ? 10 : 14 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <span className="pr-pop" style={{ width: 48, height: 48, borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f2c14e' }}>
            <Glyph icon={IconCrown} size={ICON_SIZE} color="#2a1d00" />
          </span>
          <span style={{ fontFamily: fontName.head, fontSize: compact ? 20 : 24, color: look.text, textAlign: 'center' }}>{title}</span>
          <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{translate('{0} to {1} after {2} {3}', g.scores[winner], g.scores[loser], g.played, g.played === 1 ? translate('hand') : translate('hands'))}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {[winner, loser].map((team, index) => (
            <div key={team} className="pr-rise" style={{ animationDelay: `${index * 90}ms`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: compact ? '10px 8px' : '14px 10px', borderRadius: 16, backgroundColor: index === 0 ? (look.dark ? '#2a2412' : '#fbf3dc') : look.panel, border: index === 0 ? '2px solid #f2c14e' : `1px solid ${look.border}` }}>
              <span style={{ fontFamily: fontName.head, fontSize: 13, color: index === 0 ? look.gold : look.sub }}>{index === 0 ? translate('1st') : translate('2nd')}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {[0, 1, 2, 3]
                  .filter((seat) => teamOf(seat) === team)
                  .map((seat) => {
                    const info = game.seats[seat];
                    return info ? <SeatAvatar key={seat} person={personFor(seat)} name={info.nm} color={info.co} avatar={info.av} bot={info.bot} size={compact ? 32 : 48} video={false} /> : null;
                  })}
              </div>
              <span style={{ fontFamily: fontName.sans, fontSize: 13, color: look.text, textAlign: 'center' }}>{teamNames(game, team, t.mySeat)}</span>
              <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{g.scores[team]}</span>
            </div>
          ))}
        </div>
        <ScoreTable game={game} history={g.history} mySeat={t.mySeat} maxHeight={compact ? 160 : 220} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          {seated ? <PillButton label={translate('Rematch')} tone="gold" disabled={!t.canStart} onPress={t.start} /> : null}
          <PillButton label={translate('Back to lobby')} tone="secondary" onPress={onLobby} />
        </div>
        {seated && !t.canStart ? <span style={{ textAlign: 'center', fontFamily: fontName.sans, fontSize: 13, color: look.sub }}>{translate('A seat is empty. Go back to the lobby to fill it.')}</span> : null}
      </section>
    </div>
  );
}

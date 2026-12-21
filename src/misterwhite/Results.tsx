import { translate, useLanguage } from '../language';
import { withAlpha } from '@stage-labs/kit/badge';
import { Button } from '@stage-labs/kit/react-native/button';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect } from 'react';
import { Avatar } from '../components/Avatar';
import { ScoreList, TOP_BAND } from './Lobby';
import type { ResultsModel } from './model';
import { pointsFor, scoreKey, type Role } from './rules';
import { ART, NAVY, Picture, RoleChip, useLook } from './parts';
import { playOnce } from './sounds';

function verdict(model: ResultsModel): { title: string; subtitle: string; arts: string[] } {
  const { flow, seats, game } = model;
  const guesser = seats[flow.elim];
  switch (flow.win) {
    case 'civ':
      return { title: translate('Civilians win!'), subtitle: translate('Every impostor was caught.'), arts: [ART.civ] };
    case 'imp':
      return {
        title: translate('The impostors win!'),
        subtitle: translate('They blended in until the end.'),
        arts: game.counts.uc > 0 && game.counts.mw > 0 ? [ART.uc, ART.mw] : game.counts.uc > 0 ? [ART.uc] : [ART.mw],
      };
    case 'mw':
      return {
        title: translate('Mister White wins!'),
        subtitle: translate('{0} guessed the civilians’ word.', guesser?.isMe ? translate('You') : (guesser?.name ?? 'Mister White')),
        arts: [ART.mw],
      };
    case null:
      return {
        title: translate('Game ended'),
        subtitle:
          flow.stop === 'left' && guesser
            ? translate('{0} card could not be revealed, so the game stopped. No points this time.', guesser.isMe ? translate('Your') : `${guesser.name}’s`)
            : translate('The game was stopped early. No points this time.'),
        arts: [ART.back],
      };
  }
}

function Banner({
  title,
  subtitle,
  arts,
  narrow,
  short,
  children,
}: {
  title: string;
  subtitle: string;
  arts: readonly string[];
  narrow: boolean;
  short: boolean;
  children?: React.ReactNode;
}): React.ReactElement {
  const height = short ? 168 : narrow ? 210 : 260;
  const cardHeight = height - (short ? 36 : narrow ? 44 : 52);
  const cardWidth = Math.round(cardHeight / 1.5);
  const spread = arts.length > 1 ? cardWidth * 0.55 : 0;
  return (
    <div
      className="mw-rise"
      style={{
        position: 'relative',
        height,
        borderRadius: 20,
        overflow: 'hidden',
        background: `radial-gradient(120% 150% at 88% 25%, #22346a 0%, ${NAVY} 52%, #050913 100%)`,
        flex: 'none',
      }}
    >
      {arts.map((art, index) => (
        <div
          key={art}
          style={{
            position: 'absolute',
            top: (height - cardHeight) / 2,
            right: (narrow ? 16 : 40) + (arts.length > 1 && index === 0 ? spread : 0),
            width: cardWidth,
            height: cardHeight,
            transform: `rotate(${arts.length > 1 ? (index === 0 ? -7 : 5) : 4}deg)`,
          }}
        >
          <div
            className="mw-reveal"
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 12,
              overflow: 'hidden',
              backgroundColor: NAVY,
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.35)',
              animationDelay: `${index * 140}ms`,
            }}
          >
            <Picture src={art} alt="" position="center 18%" />
          </div>
        </div>
      ))}
      <div
        style={{
          position: 'absolute',
          left: narrow ? 18 : 30,
          right: (narrow ? 28 : 64) + cardWidth + spread,
          top: 0,
          bottom: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 6,
          color: '#ffffff',
        }}
      >
        <span style={{ fontFamily: fontName.head, fontSize: short ? 26 : narrow ? 28 : 40, lineHeight: 1.05 }}>{title}</span>
        <span style={{ fontFamily: fontName.sans, fontSize: narrow || short ? 15 : 17, lineHeight: 1.3, color: 'rgba(255,255,255,0.8)' }}>
          {subtitle}
        </span>
        {children}
      </div>
    </div>
  );
}

function WordCard({
  label,
  word,
  color,
  missing,
}: {
  label: string;
  word: string | null;
  color: string;
  missing: string;
}): React.ReactElement {
  const look = useLook();
  return (
    <div
      style={{
        flex: 1,
        minWidth: 140,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '12px 16px',
        borderRadius: 16,
        backgroundColor: look.panel,
      }}
    >
      <span style={{ fontFamily: fontName.sans, fontSize: 14, color: look.sub }}>{label}</span>
      {word === null ? (
        <span className="pg-skeleton" style={{ width: 110, height: 24, borderRadius: 8, backgroundColor: look.border, marginTop: 2 }} />
      ) : word === '' ? (
        <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: 1.35, color: look.sub, paddingTop: 4 }}>{missing}</span>
      ) : (
        <span style={{ fontFamily: fontName.head, fontSize: 22, color, overflowWrap: 'anywhere' }}>{word}</span>
      )}
    </div>
  );
}

export function Results({
  model,
  width,
  height,
  onPlayAgain,
  onLobby,
}: {
  model: ResultsModel;
  width: number;
  height: number;
  onPlayAgain: () => void;
  onLobby: () => void;
}): React.ReactElement {
  useLanguage();
  const look = useLook();
  const narrow = width < 640;
  const short = height < 480;
  const { flow, seats, mySeat, game } = model;
  const outcome = verdict(model);
  const me = seats[mySeat];
  const myPoints = me ? pointsFor(flow, me.index, me.role) : 0;
  const rolesKnown = seats.every((seat) => seat.role !== null);
  useEffect(() => {
    if (!me || !rolesKnown || flow.win === null) return;
    playOnce(`${flow.g}:over`, myPoints > 0 ? 'win' : 'lose');
  }, [flow.g, flow.win, me, myPoints, rolesKnown]);
  const gains = new Map(
    seats.map((seat) => [
      scoreKey(game.seats[seat.index] ?? { id: '', n: seat.name, c: seat.color, a: seat.avatar, k: '' }),
      pointsFor(flow, seat.index, seat.role),
    ]),
  );
  const scored = model.scores.games.includes(game.id);
  const ordered = [...seats].sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.index - b.index);
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: TOP_BAND, flex: 'none' }} />
      <div className="mw-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: narrow ? '0 12px 20px' : '0 20px 24px' }}>
        <div style={{ maxWidth: 860, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: short ? 16 : 22 }}>
          <Banner title={outcome.title} subtitle={outcome.subtitle} arts={outcome.arts} narrow={narrow} short={short}>
            {me && rolesKnown && flow.win !== null ? (
              <span
                className="mw-pop"
                style={{
                  alignSelf: 'flex-start',
                  marginTop: 6,
                  padding: '6px 14px',
                  borderRadius: 999,
                  backgroundColor: myPoints > 0 ? look.gold : 'rgba(255,255,255,0.16)',
                  color: myPoints > 0 ? '#1b1405' : '#ffffff',
                  fontFamily: fontName.head,
                  fontSize: 15,
                  whiteSpace: 'nowrap',
                }}
              >
                {myPoints > 0 ? translate('You won {0} points', myPoints) : translate('Your side lost')}
              </span>
            ) : null}
          </Banner>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <WordCard label={translate('Civilians’ word')} word={model.civWord} color={look.role.civ} missing="" />
            <WordCard
              label={translate('Undercover word')}
              word={game.counts.uc === 0 ? '' : model.ucWord}
              color={look.role.uc}
              missing={translate('No undercover this game')}
            />
          </div>
          <section aria-label={translate("Everyone's role")} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text, marginBottom: 6 }}>{translate('Everyone’s card')}</span>
            {ordered.map((seat) => {
              const points = pointsFor(flow, seat.index, seat.role);
              const outRound = flow.out.indexOf(seat.index);
              return (
                <div
                  key={seat.index}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 56,
                    padding: '6px 12px',
                    borderRadius: 14,
                    backgroundColor: seat.isMe ? withAlpha(look.text, 0.05) : 'transparent',
                  }}
                >
                  <Avatar address={seat.avatar} name={seat.name} color={seat.color} size={32} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <span
                      style={{
                        fontFamily: fontName.sans,
                        fontSize: 16,
                        color: look.text,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {seat.isMe ? translate('{0} (you)', seat.name) : seat.name}
                    </span>
                    <span
                      style={{
                        fontFamily: fontName.sans,
                        fontSize: 14,
                        color: look.sub,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {[
                        narrow && seat.word ? seat.word : '',
                        outRound >= 0 ? translate('Voted out {0}', ordinal(outRound + 1)) : flow.win === null ? translate('Still in') : translate('Made it to the end'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  {seat.role === null ? (
                    <span
                      className="pg-skeleton"
                      style={{ width: narrow ? 72 : 140, height: 28, borderRadius: 999, backgroundColor: look.border }}
                    />
                  ) : (
                    <>
                      {narrow ? null : (
                        <span style={{ fontFamily: fontName.head, fontSize: 16, color: look.text, minWidth: 60, textAlign: 'right' }}>
                          {seat.role === 'mw' ? '' : (seat.word ?? '')}
                        </span>
                      )}
                      <RoleChip role={seat.role} size="sm" />
                    </>
                  )}
                  <span
                    style={{
                      width: 36,
                      textAlign: 'right',
                      fontFamily: fontName.head,
                      fontSize: 15,
                      color: points > 0 ? look.role.civ : look.sub,
                    }}
                  >
                    {points > 0 ? `+${points}` : ''}
                  </span>
                </div>
              );
            })}
          </section>
          {model.scores.rows.length > 0 ? (
            <section aria-label={translate('Scoreboard')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontFamily: fontName.head, fontSize: 20, color: look.text }}>{translate('Scoreboard')}</span>
              <ScoreList rows={model.scores.rows.slice(0, 12)} gains={scored ? gains : undefined} />
            </section>
          ) : null}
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
        <Button
          size="lg"
          variant="ghost"
          color="secondary"
          pill
          label={translate('Lobby')}
          accessibility={{ label: translate('Back to the lobby') }}
          onPress={onLobby}
        />
        <Button
          size="lg"
          variant="primary"
          pill
          label={model.starting ? translate('Dealing…') : translate('Play again')}
          disabled={!model.canPlayAgain || model.starting}
          onPress={onPlayAgain}
        />
      </footer>
    </div>
  );
}

function roleRank(role: Role | null): number {
  return role === 'mw' ? 0 : role === 'uc' ? 1 : role === 'civ' ? 2 : 3;
}

function ordinal(value: number): string {
  if (value === 1) return 'first';
  if (value === 2) return 'second';
  if (value === 3) return 'third';
  return `${value}th`;
}

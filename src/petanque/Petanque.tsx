import { translate, useLanguage } from '../language';
import { IconDotGrid1x3Horizontal } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDotGrid1x3Horizontal';
import { IconQuestionmarkCircle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconQuestionmarkCircle';
import { IconRuler } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconRuler';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { IconVolumeOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeOff';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { fontName } from '@stage-labs/kit/tokens';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActivityProps } from '../activities/types';
import { FLAT_MENU } from '../components/Select';
import { useDismiss } from '../components/useDismiss';
import { PillButton, RoundButton, STYLES, useLook, useSize } from '../president/parts';
import { ACTIVITY_CLOSE_SPACE, ICON_SIZE } from '../ui';
import { Lobby, LobbySkeleton } from './Lobby';
import { Boule, HERO, KIND_HINTS, KIND_NAMES, Plate, PLATE, PETANQUE_STYLES, TEAM_COLORS, teamLabel } from './parts';
import { THROW_KINDS, type Kind } from './physics';
import { counting, distance, holder, other, teamLeft, teamOf, type Game, type Team } from './rules';
import { RulesSheet, ScoreSheet, ScoreTable } from './Sheets';
import { isMuted, playPoint, playTurn, playWin, setMuted, startSounds } from './sounds';
import { preferredFrameRate, preferredQuality, qualities, saveFrameRate, saveQuality, type FrameRate, type Quality } from './quality';
import { CourtStage, type AimInfo } from './Stage';
import type { Flow, GameRecord } from './state';
import { usePetanque, type PetanqueTable } from './usePetanque';

type SheetKind = 'rules' | 'scores' | 'menu' | 'quality' | 'end' | null;

const pluralName = (name: string): boolean => name === 'Us' || name === 'Them';

function teamPoints(record: GameRecord, team: Team, myTeam: Team | null, points: number): string {
  const name = teamLabel(record, team, myTeam);
  return `${name} ${pluralName(name) ? translate('score') : translate('scores')} ${points} ${points === 1 ? translate('point') : translate('points')}`;
}

function shotNote(before: Game, after: Game, flow: Flow, record: GameRecord, mySeat: number): string | null {
  const shot = flow.last;
  if (!shot || shot.act !== 'boule') return null;
  const name = shot.seat === mySeat ? translate('You') : (record.seats[shot.seat]?.nm ?? translate('Player'));
  const mene = after.mene;
  if (mene.jackOut) return translate('The cochonnet left the court');
  const thrown = mene.balls.find((ball) => ball.id === shot.bid);
  const team = teamOf(shot.seat);
  const rivalsBefore = before.mene.balls.filter((ball) => teamOf(ball.seat) !== team);
  const knocked = rivalsBefore.filter((ball) => {
    const now = mene.balls.find((item) => item.id === ball.id);
    return !now || distance(now, ball) > 0.4;
  });
  if (shot.kind === 'shoot') {
    if (knocked.length > 0 && thrown && knocked.some((ball) => distance(ball, thrown) < 0.22)) return translate('Carreau!');
    if (knocked.length > 0) return translate('{0} {1} the boule', name, shot.seat === mySeat ? translate('hit') : translate('hits'));
    if (!thrown) return translate('Missed, the boule is dead');
    return translate('Missed');
  }
  if (!thrown) return translate('Dead boule, it crossed the line');
  const was = holder(before.mene);
  const now = holder(mene);
  if (now === team && was !== team) return translate('{0} {1} the point', name, shot.seat === mySeat ? translate('take') : translate('takes'));
  if (now === 'tie') return translate('Exactly as close, the same team plays again');
  return null;
}

function useSounds(t: PetanqueTable, idle: boolean, settledStep: number): void {
  const { flow, myTeam, myTurn } = t;
  const previous = useRef<Flow | null>(null);
  useEffect(() => {
    if (flow?.st !== settledStep) return;
    const prev = previous.current;
    previous.current = flow;
    if (!flow || !prev || prev.st === flow.st) return;
    const game = flow.game;
    if (flow.ph === 'end' && prev.ph !== 'end') {
      if (myTeam !== null) playWin(game.winner === myTeam);
      return;
    }
    const result = game.mene.result;
    if (game.mene.phase !== 'done' || prev.game.mene.phase === 'done' || !result || result.team === null) return;
    playPoint(myTeam === null || result.team === myTeam);
  }, [flow, myTeam, settledStep]);
  const turnKey = myTurn && idle && flow ? `${flow.st}` : '';
  useEffect(() => {
    if (!turnKey) return;
    const timer = setTimeout(playTurn, 200);
    return () => {
      clearTimeout(timer);
    };
  }, [turnKey]);
}

function ScorePlate({
  t,
  game,
  compact,
  onOpen,
}: {
  t: PetanqueTable;
  game: Game | null;
  compact: boolean;
  onOpen: () => void;
}): React.ReactElement | null {
  useLanguage();
  const { record } = t;
  if (!record || !game) return null;
  const mene = game.mene;
  return (
    <button type="button" aria-label={translate('Open the score sheet')} className="pr-press" onClick={onOpen} style={{ all: 'unset', cursor: 'pointer' }}>
      <Plate style={{ display: 'flex', alignItems: 'center', gap: compact ? 10 : 14, padding: compact ? '6px 12px' : '8px 16px' }}>
        {[0, 1].map((value) => {
          const team = value as Team;
          const left = teamLeft(mene, team);
          return (
            <div key={team} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Boule team={team} size={24} />
              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: '15px' }}>
                <span style={{ fontFamily: fontName.sans, fontSize: 12, color: 'rgba(255,255,255,0.72)', whiteSpace: 'nowrap', maxWidth: compact ? 70 : 120, overflow: 'hidden', textOverflow: 'ellipsis' }}>{teamLabel(record, team, t.myTeam)}</span>
                <span style={{ fontFamily: fontName.sans, fontSize: 11, color: 'rgba(255,255,255,0.55)', whiteSpace: 'nowrap' }}>{mene.phase === 'jack' || mene.phase === 'place' ? ' ' : translate('{0} left', left)}</span>
              </div>
              <span style={{ fontFamily: fontName.head, fontSize: compact ? 24 : 28, color: TEAM_COLORS[team], minWidth: 20, textAlign: 'right' }}>{game.scores[team]}</span>
            </div>
          );
        })}
        {compact ? null : (
          <span
            style={{ fontFamily: fontName.sans, fontSize: 13, color: 'rgba(255,255,255,0.6)', whiteSpace: 'nowrap' }}
          >{translate('Mène {0} · to {1}', mene.n, game.cfg.target)}</span>
        )}
      </Plate>
    </button>
  );
}

function statusLine(t: PetanqueTable, idle: boolean): string {
  const { game, turn, flow, record } = t;
  if (!game || !flow || !record) return '';
  const mene = game.mene;
  if (flow.ph === 'end') return '';
  const moving = idle ? null : (t.pending ?? t.remote ?? flow.last);
  if (moving && moving.act !== 'place') {
    const mine = moving.seat === t.mySeat;
    const who = mine ? translate('You') : (record.seats[moving.seat]?.nm ?? translate('Player'));
    if (moving.act === 'jack') return translate('{0} {1} the cochonnet', who, mine ? translate('throw') : translate('throws'));
    if (moving.kind === 'shoot') return `${who} ${mine ? 'shoot' : 'shoots'}`;
    return translate('{0} {1} with a {2}', who, mine ? translate('point') : translate('points'), KIND_NAMES[moving.kind].toLowerCase());
  }
  if (mene.phase === 'done') {
    const result = mene.result;
    if (!result || result.team === null) return mene.jackOut ? translate('Cochonnet out of the court, no points') : translate('No points this mène');
    return teamPoints(record, result.team, t.myTeam, result.points);
  }
  if (!turn) return '';
  const me = turn.seat === t.mySeat;
  const name = me ? translate('You') : (record.seats[turn.seat]?.nm ?? translate('Player'));
  if (turn.act === 'jack') return me ? translate('Your turn: throw the cochonnet 6 to 10 m away') : translate('{0} throws the cochonnet', name);
  if (turn.act === 'place') return me ? translate('The cochonnet landed outside the zone. Tap inside the zone to place it.') : translate('{0} places the cochonnet', name);
  const hold = holder(mene);
  const myTeam = t.myTeam;
  if (me) {
    if (hold === null || mene.balls.length === 0) return translate('Your turn: get closest to the cochonnet');
    if (hold === 'tie') return translate('Your turn: it is a tie, take the point');
    return myTeam !== null && hold === myTeam ? translate('Your turn: your team holds the point') : translate('Your turn: point closer or shoot their boule');
  }
  const status = t.status(turn.seat);
  if (status === 'away') return translate('Waiting for {0}', name);
  return translate('{0} {1}is playing', name, status === 'auto' ? translate('(played by a bot) ') : '');
}

function PointChip({ t }: { t: PetanqueTable }): React.ReactElement | null {
  useLanguage();
  const { game, record } = t;
  if (!game || !record || !game.mene.jack || game.mene.balls.length === 0 || game.mene.phase === 'done') return null;
  const count = counting(game.mene);
  const hold = holder(game.mene);
  const text = hold === 'tie' ? translate('Equal distance') : count.team === null ? '' : translate('{0} {1} the point{2}', teamLabel(record, count.team, t.myTeam), pluralName(teamLabel(record, count.team, t.myTeam)) ? 'hold' : 'holds', count.points > 1 ? ` (${count.points})` : '');
  if (!text) return null;
  const color = count.team === null ? '#ffffff' : TEAM_COLORS[count.team];
  return (
    <Plate style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: 999, fontSize: 14 }}>
      <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: color }} />
      <span style={{ whiteSpace: 'nowrap' }}>{text}</span>
    </Plate>
  );
}

function KindPicker({ kind, onKind, compact }: { kind: Kind; onKind: (kind: Kind) => void; compact: boolean }): React.ReactElement {
  useLanguage();
  return (
    <div role="radiogroup" aria-label={translate('Throw')} style={{ display: 'flex', gap: 2, padding: 4, borderRadius: 999, backgroundColor: PLATE, border: '1px solid rgba(255,255,255,0.14)' }}>
      {THROW_KINDS.map((item) => {
        const selected = item === kind;
        return (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={selected}
            className="pr-press"
            onClick={() => {
              onKind(item);
            }}
            style={{
              height: compact ? 34 : 38,
              padding: compact ? '0 10px' : '0 16px',
              borderRadius: 999,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: selected ? '#ffffff' : 'transparent',
              color: selected ? '#14161a' : '#ffffff',
              fontFamily: selected ? fontName.head : fontName.sans,
              fontSize: compact ? 14 : 15,
              whiteSpace: 'nowrap',
            }}
          >
            {KIND_NAMES[item]}
          </button>
        );
      })}
    </div>
  );
}

function GameOver({ t, compact, onLobby }: { t: PetanqueTable; compact: boolean; onLobby: () => void }): React.ReactElement | null {
  useLanguage();
  const look = useLook();
  const { record, game } = t;
  if (!record || !game || game.winner === null) return null;
  const winner = game.winner;
  const name = teamLabel(record, winner, t.myTeam);
  const title = t.myTeam === null ? translate('{0} wins', name) : winner === t.myTeam ? translate('You win!') : translate('You lose');
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(5,8,18,0.5)', padding: compact ? 10 : 20 }}>
      <div role="dialog" aria-label={translate('Game over')} className="pr-rise" style={{ width: '100%', maxWidth: 520, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: compact ? 16 : 22, borderRadius: 20, backgroundColor: look.bg, border: `1px solid ${look.border}`, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Boule team={winner} size={48} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 24, color: look.text }}>{title}</span>
            <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('{0} to {1} after {2} {3}', game.scores[winner], game.scores[other(winner)], game.history.length, game.history.length === 1 ? translate('mène') : translate('mènes'))}</span>
          </div>
        </div>
        <div className="pr-scroll" style={{ maxHeight: compact ? 180 : 280, overflowY: 'auto' }}>
          <ScoreTable record={record} game={game} myTeam={t.myTeam} />
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <PillButton label={translate('Back to lobby')} tone="secondary" onPress={onLobby} />
          {t.mySeat >= 0 ? <PillButton label={translate('Rematch')} tone="gold" onPress={t.rematch} /> : null}
        </div>
      </div>
    </div>
  );
}

function useToast(t: PetanqueTable, idle: boolean): string | null {
  const { flow, game, record, mySeat } = t;
  const [track, setTrack] = useState<{ st: number; game: Game | null; key: string; text: string }>({ st: -1, game: null, key: '', text: '' });
  const [expired, setExpired] = useState('');
  if (flow && game && record && track.st !== flow.st) {
    const text = track.game && flow.st === track.st + 1 ? shotNote(track.game, game, flow, record, mySeat) : null;
    setTrack({ st: flow.st, game, key: `${record.id}:${flow.st}`, text: text ?? '' });
  }
  const visible = track.text !== '' && idle && expired !== track.key ? track.key : '';
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      setExpired(visible);
    }, 2400);
    return () => {
      clearTimeout(timer);
    };
  }, [visible]);
  return visible ? track.text : null;
}

function GameView({
  quality,
  fps,
  t,
  width,
  height,
  onLobby,
  onScores,
}: {
  quality: Quality;
  fps: FrameRate;
  t: PetanqueTable;
  width: number;
  height: number;
  onLobby: () => void;
  onScores: () => void;
}): React.ReactElement {
  useLanguage();
  const [kind, setKind] = useState<Kind>('half');
  const [measure, setMeasure] = useState(false);
  const [idle, setIdle] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [aim, setAim] = useState<AimInfo | null>(null);
  const [miss, setMiss] = useState(0);
  const compact = width < 640 || height < 520;
  const { flow, game, turn, myTurn } = t;
  const playing = flow?.ph === 'play';
  const canAim = loaded && idle && myTurn && playing && !measure && turn !== null;
  const toast = useToast(t, idle);
  const [shown, setShown] = useState<{ id: string; game: Game } | null>(null);
  const recordId = t.record?.id ?? '';
  if (game && (idle || !shown || shown.id !== recordId || flow?.ph === 'end') && shown?.game !== game) setShown({ id: recordId, game });
  const shownGame = shown?.id === recordId ? shown.game : game;
  const [settledStep, setSettledStep] = useState(-1);
  useSounds(t, idle, settledStep);

  const onIdle = useCallback((value: boolean) => {
    setIdle(value);
  }, []);
  const onLoaded = useCallback(() => {
    setLoaded(true);
  }, []);
  const onAim = useCallback((info: AimInfo | null) => {
    setAim(info);
  }, []);
  const onPlaceMiss = useCallback(() => {
    setMiss((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!measure) return;
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMeasure(false);
    };
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
    };
  }, [measure]);

  const turnKey = turn ? `${flow?.st ?? 0}:${turn.seat}` : '';
  const [measureFor, setMeasureFor] = useState('');
  if (measure && measureFor !== turnKey && myTurn) {
    setMeasure(false);
  }
  if (measureFor !== turnKey) setMeasureFor(turnKey);

  const mene = game?.mene ?? null;
  const canMeasure = mene !== null && mene.jack !== null && mene.balls.length > 0 && mene.phase !== 'done';
  const line = statusLine(t, idle);
  const meneDone = mene?.phase === 'done' && playing;
  const result = mene?.result ?? null;
  const edge = compact ? 8 : 16;
  const narrow = width < 560;
  const showKinds = canAim && turn?.act === 'boule';
  const readout = aim ? `${aim.dist.toFixed(1)} m · ${KIND_NAMES[aim.kind]}` : null;
  const hint = !canAim ? null : turn?.act === 'place' ? translate('Tap the lit zone') : aim ? KIND_HINTS[aim.kind] : translate('Pull back anywhere, release to throw');
  const measureButton = canMeasure && (!canAim || turn?.act === 'boule');
  const short = height < 470 && width > height;
  const showLine = line !== '' && !(short && canAim && turn?.act === 'boule');
  const note = readout ?? hint;

  return (
    <>
      <CourtStage
        fps={fps}
        quality={quality}
        t={t}
        kind={kind}
        measure={measure}
        canAim={canAim}
        onIdle={onIdle}
        onSettled={setSettledStep}
        onLoaded={onLoaded}
        onAim={onAim}
        onPlaceMiss={onPlaceMiss}
      />
      {loaded ? (
        <>
          <div style={{ position: 'absolute', left: '50%', top: narrow ? 60 : edge, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, zIndex: 20, pointerEvents: 'none' }}>
            <div style={{ pointerEvents: 'auto' }}>
              <ScorePlate t={t} game={shownGame} compact={compact} onOpen={onScores} />
            </div>
            {!compact && idle && !toast && !measure ? <PointChip t={t} /> : null}
          </div>
          <div style={{ position: 'absolute', left: '50%', bottom: edge, transform: 'translateX(-50%)', zIndex: 21, display: 'flex', flexDirection: short ? 'row' : 'column', alignItems: 'center', gap: 8, width: 'max-content', maxWidth: `calc(100% - ${measureButton && !narrow ? 300 : 16}px)`, pointerEvents: 'none' }}>
            {showLine ? (
              <Plate key={line} style={{ padding: compact ? '7px 14px' : '9px 18px', borderRadius: 999, fontSize: compact ? 14 : 15, lineHeight: '19px', textAlign: 'center', fontFamily: myTurn ? fontName.head : fontName.sans, maxWidth: '100%', boxSizing: 'border-box' }}>
                {line}
              </Plate>
            ) : null}
            {showKinds ? (
              <div style={{ pointerEvents: 'auto' }}>
                <KindPicker kind={kind} onKind={setKind} compact={compact} />
              </div>
            ) : null}
            {note ? (
              <span className={aim ? undefined : 'pq-hint'} style={{ fontFamily: aim ? fontName.head : fontName.sans, fontSize: 14, lineHeight: '18px', color: '#ffffff', padding: '4px 12px', borderRadius: 999, backgroundColor: 'rgba(14,16,19,0.6)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%', boxSizing: 'border-box' }}>
                {note}
              </span>
            ) : null}
          </div>
          {measureButton ? (
            <div style={{ position: 'absolute', right: edge, ...(narrow ? { top: 108 } : { bottom: edge }), zIndex: 22 }}>
              <button
                type="button"
                aria-pressed={measure}
                aria-label={measure ? translate('Back to play') : translate('Measure')}
                className="pr-press"
                onClick={() => {
                  setMeasure((value) => !value);
                }}
                style={{ height: 40, padding: narrow ? 0 : '0 14px 0 10px', width: narrow ? 40 : undefined, justifyContent: 'center', borderRadius: 999, border: '1px solid rgba(255,255,255,0.16)', backgroundColor: measure ? '#ffffff' : PLATE, color: measure ? '#14161a' : '#ffffff', display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontFamily: fontName.head, fontSize: 14 }}
              >
                <Glyph icon={IconRuler} size={ICON_SIZE} color={measure ? '#14161a' : '#ffffff'} />
                {narrow ? null : measure ? translate('Back to play') : translate('Measure')}
              </button>
            </div>
          ) : null}
          {toast ? (
            <div key={toast} className="pq-toast" style={{ position: 'absolute', left: '50%', top: narrow ? 120 : compact ? 70 : 84, zIndex: 25, pointerEvents: 'none' }}>
              <Plate style={{ padding: '8px 16px', borderRadius: 999, fontFamily: fontName.head, fontSize: 16, whiteSpace: 'nowrap' }}>{toast}</Plate>
            </div>
          ) : null}
          {miss > 0 && canAim && turn?.act === 'place' ? (
            <div key={miss} className="pq-toast" style={{ position: 'absolute', left: '50%', top: narrow ? 120 : compact ? 70 : 84, zIndex: 25, pointerEvents: 'none' }}>
              <Plate style={{ padding: '8px 16px', borderRadius: 999, fontSize: 15, whiteSpace: 'nowrap' }}>{translate('Place it inside the lit zone')}</Plate>
            </div>
          ) : null}
          {meneDone && result && idle ? (
            <div key={`${mene?.n ?? 0}`} className="pq-banner" style={{ position: 'absolute', left: '50%', top: '34%', zIndex: 24, pointerEvents: 'none' }}>
              <Plate style={{ padding: compact ? '12px 18px' : '16px 26px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
                {result.team !== null ? <Boule team={result.team} size={32} /> : null}
                <span style={{ fontFamily: fontName.head, fontSize: compact ? 20 : 26, color: result.team === null ? '#ffffff' : TEAM_COLORS[result.team], whiteSpace: 'nowrap' }}>
                  {result.team === null || !t.record ? translate('No points') : `${teamLabel(t.record, result.team, t.myTeam)} +${result.points}`}
                </span>
              </Plate>
            </div>
          ) : null}
        </>
      ) : null}
      {flow?.ph === 'end' ? <GameOver t={t} compact={compact} onLobby={onLobby} /> : null}
    </>
  );
}

export default function Petanque(props: ActivityProps): React.ReactElement {
  useLanguage();
  const t = usePetanque(props);
  const look = useLook();
  const [rootRef, size] = useSize();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [lobbyFor, setLobbyFor] = useState<string | null>(null);
  const [fps, setFps] = useState(preferredFrameRate);
  const [quality, setQuality] = useState(preferredQuality);
  const [muted, setMutedState] = useState(isMuted);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { record, flow, game } = t;
  const menuOpen = sheet === 'menu' || sheet === 'quality';
  useDismiss(menuRef, menuOpen, () => {
    setSheet(null);
  });

  const showGame = record !== null && flow !== null && !(flow.ph === 'end' && lobbyFor === record.id);
  const starting = record !== null && flow === null;
  const inGame = showGame && flow.ph === 'play';
  const canLeave = record !== null && record.seats.some((seat, index) => seat !== null && !seat.bot && index !== t.mySeat && t.present(index));

  const toggleMute = (): void => {
    setMuted(!muted);
    if (muted && showGame) startSounds();
    setMutedState(!muted);
  };

  const backToLobby = (): void => {
    if (record) setLobbyFor(record.id);
  };

  let screen: React.ReactNode;
  if (!t.ready || size.width === 0 || starting) screen = <LobbySkeleton narrow={size.width < 600} />;
  else if (showGame)
    screen = (
      <GameView
        fps={fps}
        quality={quality}
        t={t}
        width={size.width}
        height={size.height}
        onLobby={backToLobby}
        onScores={() => {
          setSheet('scores');
        }}
      />
    );
  else screen = <Lobby t={t} width={size.width} />;

  return (
    <div
      ref={rootRef}
      role="application"
      aria-label="La Pétanque"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: look.bg, color: look.text, fontFamily: fontName.sans, userSelect: 'none', WebkitUserSelect: 'none' }}
    >
      <style>{STYLES + PETANQUE_STYLES}</style>
      <link rel="preload" as="image" href={HERO} />
      {screen}
      {t.ready ? (
        <div style={{ position: 'absolute', top: 16, right: ACTIVITY_CLOSE_SPACE, display: 'flex', gap: 8, zIndex: 35 }}>
          <RoundButton
            label={translate('How to play')}
            icon={IconQuestionmarkCircle}
            onPress={() => {
              setSheet('rules');
            }}
          />
          <RoundButton label={muted ? translate('Turn sounds on') : translate('Mute sounds')} icon={muted ? IconVolumeOff : IconVolumeFull} onPress={toggleMute} />
          {inGame && (t.mySeat >= 0 || t.benched) ? (
            <div ref={menuRef} style={{ position: 'relative' }}>
              <RoundButton
                label={translate('Game menu')}
                icon={IconDotGrid1x3Horizontal}
                active={menuOpen}
                onPress={() => {
                  setSheet(menuOpen ? null : 'menu');
                }}
              />
              {menuOpen ? (
                <div role="menu" aria-label={sheet === 'quality' ? translate('Quality') : translate('Game menu')} style={{ position: 'absolute', top: '100%', right: 0, marginTop: 8, zIndex: 40, display: 'flex', minWidth: 240 }}>
                  {sheet === 'quality' ? (
                    <DropdownMenu style={FLAT_MENU}>
                      {qualities.map((item) => (
                        <DropdownMenuItem
                          key={item}
                          label={translate(item)}
                          selected={item === quality}
                          onPress={() => {
                            saveQuality(item);
                            setQuality(item);
                            setSheet(null);
                          }}
                        />
                      ))}
                      {([30, 60] as const).map((rate) => (
                        <DropdownMenuItem
                          key={rate}
                          label={translate('{0} fps', rate)}
                          selected={fps === rate}
                          onPress={() => {
                            saveFrameRate(rate);
                            setFps(rate);
                            setSheet(null);
                          }}
                        />
                      ))}
                    </DropdownMenu>
                  ) : (
                    <DropdownMenu style={FLAT_MENU}>
                      <DropdownMenuItem
                        label={translate('Score sheet')}
                        onPress={() => {
                          setSheet('scores');
                        }}
                      />
                      <DropdownMenuItem
                        label={translate('Quality · {0}', translate(quality))}
                        onPress={() => {
                          setSheet('quality');
                        }}
                      />
                      {t.benched ? (
                        <DropdownMenuItem
                          label={translate('Take my seat back')}
                          onPress={() => {
                            t.backToSeat();
                            setSheet(null);
                          }}
                        />
                      ) : canLeave ? (
                        <DropdownMenuItem
                          label={translate('Leave the game, a bot plays for me')}
                          onPress={() => {
                            t.leaveGame();
                            setSheet(null);
                          }}
                        />
                      ) : null}
                      <DropdownMenuItem
                        label={translate('End the game for everyone')}
                        onPress={() => {
                          setSheet('end');
                        }}
                      />
                    </DropdownMenu>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {sheet === 'rules' ? (
        <RulesSheet
          cfg={record && showGame ? record.cfg : t.cfg}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'scores' && record && game ? (
        <ScoreSheet
          record={record}
          game={game}
          myTeam={t.myTeam}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'end' ? (
        <div style={{ position: 'absolute', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(5,8,18,0.5)', padding: 16 }}>
          <div role="dialog" aria-label={translate('End the game')} className="pr-rise" style={{ maxWidth: 360, padding: 20, borderRadius: 20, backgroundColor: look.bg, border: `1px solid ${look.border}`, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span style={{ fontFamily: fontName.head, fontSize: 18, color: look.text }}>{translate('End the game for everyone?')}</span>
            <span style={{ fontFamily: fontName.sans, fontSize: 15, color: look.sub }}>{translate('Everyone goes back to the lobby and the scores of this game are lost.')}</span>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <PillButton
                label={translate('Keep playing')}
                tone="secondary"
                onPress={() => {
                  setSheet(null);
                }}
              />
              <PillButton
                label={translate('End the game')}
                tone="danger"
                onPress={() => {
                  t.endGame();
                  setSheet(null);
                }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

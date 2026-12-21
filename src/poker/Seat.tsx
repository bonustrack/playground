import { translate, useLanguage } from '../language';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { fontName } from '@stage-labs/kit/tokens';
import { memo } from 'react';
import { Avatar } from '../components/Avatar';
import { StreamVideo } from '../meet/media';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import type { BotLevel } from './bots';
import type { Point } from './layout';
import { PlayingCard, WinChance, type Chance } from './Pieces';
import type { LastKind } from './rules';
import { formatChips, type SeatRecord } from './state';
import type { Clock } from './usePokerTable';

export const BOT_LEVEL_NAMES: Record<BotLevel, string> = { get easy() { return translate('Easy'); }, get normal() { return translate('Normal'); }, get hard() { return translate('Hard'); } };

function BotFace(): React.ReactElement {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#2a3440' }}>
      <Glyph icon={IconCuteRobot} size={ICON_SIZE} color="#b4c9de" />
    </div>
  );
}

export interface SeatLabel {
  text: string;
  tone: 'neutral' | 'call' | 'raise' | 'allin' | 'fold' | 'blind' | 'win';
}

const TONES: Record<SeatLabel['tone'], { background: string; color: string }> = {
  neutral: { background: '#e9edf2', color: '#16191d' },
  call: { background: '#2f6df6', color: '#ffffff' },
  raise: { background: '#f0a020', color: '#1a1300' },
  allin: { background: '#e5484d', color: '#ffffff' },
  fold: { background: 'rgba(20,22,26,0.85)', color: 'rgba(255,255,255,0.7)' },
  blind: { background: 'rgba(20,22,26,0.85)', color: 'rgba(255,255,255,0.86)' },
  win: { background: '#f4c95d', color: '#2a1d00' },
};

export function labelFor(kind: LastKind, amount: number): SeatLabel | null {
  switch (kind) {
    case 'sb':
      return { text: translate('Small blind'), tone: 'blind' };
    case 'bb':
      return { text: translate('Big blind'), tone: 'blind' };
    case 'x':
      return { text: translate('Check'), tone: 'neutral' };
    case 'c':
      return { text: translate('Call {0}', formatChips(amount)), tone: 'call' };
    case 'bet':
      return { text: translate('Bet {0}', formatChips(amount)), tone: 'raise' };
    case 'r':
      return { text: translate('Raise to {0}', formatChips(amount)), tone: 'raise' };
    case 'allin':
      return { text: translate('All-in {0}', formatChips(amount)), tone: 'allin' };
    case 'f':
      return { text: translate('Fold'), tone: 'fold' };
    default:
      return null;
  }
}

function TimerRing({ clock, now, size }: { clock: Clock; now: number; size: number }): React.ReactElement | null {
  const radius = size / 2 - 3;
  const circumference = 2 * Math.PI * radius;
  const elapsed = (now - clock.start) / 1000;
  const inBank = elapsed >= clock.timer;
  if (inBank && clock.bank <= 0) return null;
  const duration = inBank ? clock.bank : clock.timer;
  const offset = inBank ? elapsed - clock.timer : elapsed;
  const ring = inBank
    ? `pk-ring ${duration}s linear ${-offset}s forwards`
    : `pk-ring ${duration}s linear ${-offset}s forwards, pk-ring-color ${duration}s linear ${-offset}s forwards`;
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -size / 2, marginTop: -size / 2, transform: 'rotate(-90deg)' }}
    >
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth={5} />
      <circle
        key={`${clock.start}-${inBank ? 'bank' : 'main'}`}
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={inBank ? '#4cc9f0' : '#45d483'}
        strokeWidth={5}
        strokeLinecap="round"
        strokeDasharray={circumference}
        style={{ ['--pk-c' as string]: `${circumference}`, animation: ring }}
      />
    </svg>
  );
}

export interface SeatViewProps {
  seat: number;
  at: Point;
  holesAt: Point;
  shownAt: Point;
  avatar: 32 | 48 | 64;
  plate: { width: number; height: number };
  shownWidth: number;
  small: boolean;
  record: SeatRecord;
  person: Participant | null;
  present: boolean;
  isMe: boolean;
  stack: number;
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  labelText: string | null;
  labelTone: SeatLabel['tone'];
  turn: boolean;
  clock: Clock | null;
  now: number;
  faceDown: number;
  shownCards: readonly [number, number] | null;
  winningCards: ReadonlySet<number>;
  cardWidth: number;
  fourColor: boolean;
  winAmount: number;
  dimCards: boolean;
  dealFrom: Point;
  dealDelay: number;
  dealStep: number;
  waiting: boolean;
  left: boolean;
  secondsLeft: number | null;
  chance?: Chance | null;
  bot?: BotLevel | null;
}

export const SeatView = memo(function SeatView({
  seat,
  at,
  holesAt,
  shownAt,
  avatar,
  plate,
  shownWidth,
  small,
  record,
  person,
  present,
  isMe,
  stack,
  inHand,
  folded,
  allIn,
  labelText,
  labelTone,
  turn,
  clock,
  now,
  faceDown,
  shownCards,
  winningCards,
  cardWidth,
  fourColor,
  winAmount,
  dimCards,
  dealFrom,
  dealDelay,
  dealStep,
  waiting,
  left,
  secondsLeft,
  chance,
  bot = null,
}: SeatViewProps): React.ReactElement {
  useLanguage();
  const plateWidth = plate.width;
  const video = !bot && person?.stream && person.camOn ? person.stream : null;
  const status = left
    ? translate('Left')
    : !present
      ? (bot ? translate('Paused') : translate('Away'))
      : record.out
        ? (bot ? translate('Leaving') : translate('Sitting out'))
        : stack <= 0 && !inHand
          ? translate('Out of chips')
          : waiting
            ? translate('Next hand')
            : null;
  const ring = avatar + (avatar <= 32 ? 10 : 14);
  const winner = winAmount > 0;
  const banking = turn && clock !== null && clock.bank > 0 && now >= clock.start + clock.timer * 1000;
  const label =
    left || !present
      ? null
      : banking
        ? { text: translate('Time bank'), tone: 'call' as const }
        : labelText
          ? { text: labelText, tone: labelTone }
          : null;
  const cardsAt = shownCards ? shownAt : holesAt;
  const tiny = avatar <= 32;
  const described = [
    isMe ? `${record.nm} (you)` : record.nm,
    bot ? translate('{0} bot', BOT_LEVEL_NAMES[bot].toLowerCase()) : null,
    translate('{0} chips', formatChips(stack)),
    allIn && inHand && !folded ? 'all-in' : null,
    folded && inHand ? 'folded' : null,
    label ? label.text.toLowerCase() : null,
    status ? status.toLowerCase() : null,
    turn ? translate('to act{0}', secondsLeft !== null ? translate(', {0} seconds left', secondsLeft) : '') : null,
    winner ? `wins ${formatChips(winAmount)}` : null,
  ].filter(Boolean);
  return (
    <>
      {!isMe && (faceDown > 0 || shownCards) ? (
        <div
          style={{
            position: 'absolute',
            left: cardsAt.x,
            top: cardsAt.y,
            transform: 'translate(-50%, -50%)',
            display: 'flex',
            zIndex: shownCards ? 7 : 4,
            pointerEvents: 'none',
          }}
        >
          {shownCards
            ? shownCards.map((card, index) => (
                <div key={card} className="pk-pop-in" style={{ marginLeft: index === 0 ? 0 : -shownWidth * 0.3, animationDelay: `${index * 80}ms` }}>
                  <div style={{ transform: `rotate(${index === 0 ? -4 : 4}deg) translateY(${index === 0 ? 0 : 2}px)` }}>
                    <PlayingCard
                      card={card}
                      width={shownWidth}
                      fourColor={fourColor}
                      highlight={winningCards.has(card)}
                      dim={dimCards && !winningCards.has(card)}
                      flipDelay={index * 80}
                    />
                  </div>
                </div>
              ))
            : Array.from({ length: faceDown }, (_, index) => (
                <div key={index} className="pk-deal-in" style={{ marginLeft: index === 0 ? 0 : -cardWidth * 0.62, animationDelay: `${dealDelay + index * dealStep}ms`, ['--pk-dx' as string]: `${dealFrom.x - cardsAt.x}px`, ['--pk-dy' as string]: `${dealFrom.y - cardsAt.y}px` }}>
                  <div style={{ transform: `rotate(${index === 0 ? -8 : 6}deg)` }}>
                    <PlayingCard card={null} width={cardWidth} fourColor={fourColor} dim={folded} />
                  </div>
                </div>
              ))}
        </div>
      ) : null}
      <div
        data-seat={seat}
        role="group"
        aria-label={described.join(', ')}
        style={{
          position: 'absolute',
          left: at.x,
          top: at.y,
          transform: 'translate(-50%, -50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          zIndex: turn ? 6 : 5,
          opacity: (folded && inHand) || !present || left ? 0.62 : 1,
          transition: 'opacity 240ms ease',
        }}
      >
        <div style={{ position: 'relative', width: avatar, height: avatar, flex: 'none' }}>
          {turn && clock ? <TimerRing clock={clock} now={now} size={ring} /> : null}
          {winner ? <div className="pk-win-glow" style={{ position: 'absolute', inset: -7, borderRadius: 999 }} /> : null}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 999,
              overflow: 'hidden',
              backgroundColor: '#1b1f24',
              boxSizing: 'border-box',
              border: `2px solid ${winner ? '#f4c95d' : turn ? '#ffffff' : 'rgba(255,255,255,0.22)'}`,
              filter: folded && inHand ? 'grayscale(0.7)' : undefined,
            }}
          >
            {bot ? (
              <BotFace />
            ) : (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Avatar address={record.av} name={record.nm} color={record.co} size={avatar} />
              </div>
            )}
            {video ? <StreamVideo stream={video} mirrored={isMe} label={translate('{0} camera', record.nm)} /> : null}
          </div>
          {chance !== undefined ? (
            <div style={{ position: 'absolute', left: '50%', top: -10, transform: 'translate(-50%, -50%)', animation: 'pk-odds-in 240ms ease-out 700ms both' }}>
              <WinChance chance={chance} words={false} size={tiny ? 11 : small ? 12 : 13} label={record.nm} tag={`seat-${seat}`} />
            </div>
          ) : label ? (
            <div
              className="pk-pop"
              key={label.text}
              style={{
                position: 'absolute',
                left: '50%',
                top: -10,
                transform: 'translate(-50%, -50%)',
                padding: tiny ? '0 7px' : small ? '1px 8px' : '2px 10px',
                borderRadius: 999,
                whiteSpace: 'nowrap',
                fontFamily: fontName.head,
                fontSize: tiny ? 11 : small ? 12 : 13,
                lineHeight: tiny ? '16px' : small ? '18px' : '20px',
                backgroundColor: TONES[label.tone].background,
                color: TONES[label.tone].color,
              }}
            >
              {label.text}
            </div>
          ) : status ? (
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: -10,
                transform: 'translate(-50%, -50%)',
                padding: '1px 8px',
                borderRadius: 999,
                whiteSpace: 'nowrap',
                fontFamily: fontName.sans,
                fontSize: 12,
                lineHeight: '18px',
                backgroundColor: 'rgba(20,22,26,0.85)',
                color: 'rgba(255,255,255,0.8)',
              }}
            >
              {status}
            </div>
          ) : null}
        </div>
        <div
          style={{
            marginTop: tiny ? -6 : -8,
            width: plateWidth,
            height: plate.height,
            padding: tiny ? '6px 6px 0' : small ? '9px 6px 0' : '11px 10px 0',
            borderRadius: 12,
            boxSizing: 'border-box',
            backgroundColor: 'rgba(12,14,17,0.84)',
            border: `1px solid ${turn ? 'rgba(255,255,255,0.7)' : winner ? 'rgba(244,201,93,0.9)' : 'rgba(255,255,255,0.1)'}`,
            textAlign: 'center',
          }}
        >
          <div
            style={{
              fontFamily: fontName.sans,
              fontSize: tiny ? 11 : small ? 12 : 13,
              lineHeight: tiny ? '13px' : small ? '15px' : '17px',
              color: 'rgba(255,255,255,0.78)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {isMe ? translate('{0} (you)', record.nm) : record.nm}
            {bot ? <span style={{ color: 'rgba(255,255,255,0.5)' }}>{` · ${BOT_LEVEL_NAMES[bot]}`}</span> : null}
          </div>
          <div
            style={{
              fontFamily: fontName.head,
              fontSize: tiny ? 13 : small ? 14 : 16,
              lineHeight: tiny ? '16px' : small ? '18px' : '20px',
              color: winner ? '#f4c95d' : '#ffffff',
            }}
          >
            {allIn && inHand && !folded ? translate('All-in') : formatChips(stack)}
          </div>
        </div>
        {winner ? (
          <div
            className="pk-float"
            style={{
              position: 'absolute',
              top: -26,
              left: '50%',
              fontFamily: fontName.head,
              fontSize: small ? 16 : 18,
              color: '#f4c95d',
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {`+${formatChips(winAmount)}`}
          </div>
        ) : null}
      </div>
    </>
  );
});

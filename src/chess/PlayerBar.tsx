import { translate, useLanguage } from '../language';
import { IconCuteRobot } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCuteRobot';
import { IconUser } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconUser';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef } from 'react';
import { Avatar } from '../components/Avatar';
import { LoadBar } from '../loading/LoadBar';
import { useLoading } from '../loading/progress';
import type { Participant } from '../meet/types';
import { ICON_SIZE } from '../ui';
import { capturedPieceUrl } from './pieces';
import { other, type PieceSymbol, type Side } from './rules';
import { formatClock, Skeleton, useTicker } from './ui';

export interface ClockInfo {
  banked: number;
  runningSince: number | null;
  low: number;
  flagged: boolean;
}

function CameraBubble({ person, size }: { person: Participant; size: 32 | 48 }): React.ReactElement {
  useLanguage();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !person.stream) return;
    video.srcObject = person.stream;
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [person.stream]);
  return (
    <div style={{ width: size, height: size, borderRadius: 999, overflow: 'hidden', flex: 'none', backgroundColor: '#000000' }}>
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        aria-label={translate('{0} camera', person.name)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', transform: person.isMe ? 'scaleX(-1)' : undefined }}
      />
    </div>
  );
}

export function PersonAvatar({
  name,
  color,
  avatar,
  kind,
  size,
}: {
  name: string;
  color: string;
  avatar: string;
  kind: 'person' | 'bot' | 'empty';
  size: 32 | 48;
}): React.ReactElement {
  const scheme = useKitScheme();
  if (kind === 'person') return <Avatar address={avatar} name={name} color={color} size={size} />;
  const dark = scheme === 'dark';
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        flex: 'none',
        backgroundColor: kind === 'bot' ? (dark ? '#2a3440' : '#dfe7ef') : dark ? '#26282b' : '#eceef1',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Glyph icon={kind === 'bot' ? IconCuteRobot : IconUser} size={ICON_SIZE} color={kind === 'bot' ? (dark ? '#a9c1d9' : '#40566c') : dark ? '#7a7a7e' : '#8a929d'} />
    </div>
  );
}

function Clock({ clock, active, compact, onLow }: { clock: ClockInfo; active: boolean; compact: boolean; onLow?: () => void }): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const running = clock.runningSince !== null;
  const now = useTicker(running, 100);
  const remaining = clock.flagged ? 0 : running && clock.runningSince !== null ? clock.banked - (now - clock.runningSince) : clock.banked;
  const low = remaining <= clock.low && (active || clock.flagged);
  const alarm = low && active && !clock.flagged;
  useEffect(() => {
    if (alarm) onLow?.();
  }, [alarm, onLow]);
  const background = active ? (low ? '#d6453d' : palette.link) : palette.inputBg;
  const color = active ? (low ? '#ffffff' : palette.bg) : low ? '#d6453d' : palette.sub;
  return (
    <div
      role="timer"
      aria-label={translate('{0} left', formatClock(remaining))}
      style={{
        minWidth: compact ? 88 : 112,
        height: compact ? 36 : 44,
        padding: '0 12px',
        borderRadius: 10,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        backgroundColor: background,
        color,
        fontFamily: fontName.head,
        fontSize: compact ? 21 : 26,
        fontVariantNumeric: 'tabular-nums',
        letterSpacing: 0.2,
        flex: 'none',
        transition: 'background-color 140ms ease, color 140ms ease',
      }}
    >
      {formatClock(remaining)}
    </div>
  );
}

export interface PlayerBarProps {
  name: string;
  color: string;
  avatar: string;
  person: Participant | null;
  bot: boolean;
  placeholder?: boolean;
  side: Side;
  captured: PieceSymbol[];
  advantage: number;
  clock: ClockInfo | null;
  active: boolean;
  status: string;
  statusTone: 'normal' | 'warn';
  thinking: boolean;
  engine?: string | null;
  compact: boolean;
  score: string | null;
  loading: boolean;
  onLow?: () => void;
}

export function PlayerBar(props: PlayerBarProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const dark = useKitScheme() === 'dark';
  const engineLoading = useLoading(props.engine ?? null) !== null;
  const size = props.compact ? 32 : 48;
  const victim = other(props.side);
  const groups: { type: PieceSymbol; count: number }[] = [];
  for (const type of props.captured) {
    const last = groups[groups.length - 1];
    if (last && last.type === type) last.count += 1;
    else groups.push({ type, count: 1 });
  }
  if (props.loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: size }}>
        <Skeleton width={size} height={size} radius={999} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
          <Skeleton width={120} height={14} />
          <Skeleton width={72} height={12} />
        </div>
        <Skeleton width={props.compact ? 88 : 112} height={props.compact ? 36 : 44} radius={10} />
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: size, minWidth: 0 }}>
      {!props.bot && !props.placeholder && props.person?.camOn && props.person.stream ? (
        <CameraBubble person={props.person} size={size} />
      ) : (
        <PersonAvatar name={props.name} color={props.color} avatar={props.avatar} kind={props.bot ? 'bot' : props.placeholder ? 'empty' : 'person'} size={size} />
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            style={{
              fontFamily: fontName.head,
              fontSize: props.compact ? 15 : 16,
              color: palette.link,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {props.name}
          </span>
          {props.score !== null ? (
            <span style={{ fontFamily: fontName.head, fontSize: 14, color: palette.sub, flex: 'none' }}>{props.score}</span>
          ) : null}
          {props.thinking ? (
            <span role="status" aria-label={translate('Thinking')} style={{ display: 'inline-flex', gap: 3, flex: 'none' }}>
              <span className="pg-chess-dot" />
              <span className="pg-chess-dot" />
              <span className="pg-chess-dot" />
            </span>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 18, minWidth: 0 }}>
          {engineLoading ? (
            <>
              <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub, whiteSpace: 'nowrap' }}>{translate('Getting ready')}</span>
              <LoadBar task={props.engine ?? null} label={translate('Loading the computer')} hold={false} width={96} />
            </>
          ) : props.status ? (
            <span
              style={{
                fontFamily: fontName.sans,
                fontSize: 13,
                color: props.statusTone === 'warn' ? '#c0392b' : palette.sub,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {props.status}
            </span>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 0, marginTop: -3, marginBottom: -3 }}>
                {groups.map((group, index) => (
                  <div key={`${group.type}${index}`} style={{ display: 'flex' }}>
                    {Array.from({ length: group.count }, (_, item) => (
                      <img
                        key={item}
                        src={capturedPieceUrl(victim, group.type, dark)}
                        alt=""
                        width={24}
                        height={24}
                        draggable={false}
                        style={{ display: 'block', marginLeft: item === 0 ? -3 : -15 }}
                      />
                    ))}
                  </div>
                ))}
              </div>
              {props.advantage > 0 ? (
                <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>+{props.advantage}</span>
              ) : null}
            </>
          )}
        </div>
      </div>
      {props.clock ? <Clock clock={props.clock} active={props.active} compact={props.compact} onLow={props.onLow} /> : null}
    </div>
  );
}

import { translate, useLanguage } from '../language';
import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconPin } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPin';
import { IconSparkle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSparkle';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { memo } from 'react';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import { ICON_SIZE } from '../ui';
import { StreamVideo } from './media';
import { ACTIVITY_NAMES, type Participant, type ScreenShare } from './types';

const TILE_RADIUS = 14;
const ACTION_SIZE = 40;
const ACTION_GAP = 8;

const actionStyle = (backgroundColor: string): React.CSSProperties => ({
  width: ACTION_SIZE,
  height: ACTION_SIZE,
  borderRadius: 999,
  border: 'none',
  padding: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  backgroundColor,
});

export function tileColors(scheme: 'light' | 'dark'): { tile: string; label: string; labelText: string } {
  return scheme === 'dark'
    ? { tile: '#25252a', label: 'rgba(0, 0, 0, 0.55)', labelText: '#ffffff' }
    : { tile: '#dfe2e8', label: 'rgba(0, 0, 0, 0.5)', labelText: '#ffffff' };
}

function Label({ text, colors }: { text: string; colors: ReturnType<typeof tileColors> }): React.ReactElement {
  return (
    <span
      style={{
        maxWidth: 'calc(100% - 16px)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        padding: '3px 8px',
        borderRadius: 8,
        backgroundColor: colors.label,
        color: colors.labelText,
        fontFamily: fontName.sans,
        fontSize: 13,
        lineHeight: '18px',
        fontWeight: 500,
      }}
    >
      {text}
    </span>
  );
}

export interface TileEffects {
  on: boolean;
  open: boolean;
  onToggle: () => void;
}

export interface ParticipantTileProps {
  participant: Participant;
  speaking: boolean;
  compact?: boolean;
  pinned?: boolean;
  onTogglePin?: (id: string) => void;
  effects?: TileEffects;
}

export const ParticipantTile = memo(function ParticipantTile({
  participant,
  speaking,
  compact = false,
  pinned = false,
  onTogglePin,
  effects,
}: ParticipantTileProps): React.ReactElement {
  useLanguage();
  const scheme = useKitScheme();
  const colors = tileColors(scheme);
  const { name, isMe, stream, camOn, micOn, hand, color, avatar, activity } = participant;
  const showVideo = camOn && stream !== null && stream.getVideoTracks().length > 0;
  const title = isMe ? translate('{0} (You)', name) : name;
  const fx = isMe ? effects : undefined;
  const fxLit = fx !== undefined && (fx.on || fx.open);
  const fxLabel = fx?.open ? translate('Close visual effects') : translate('Apply visual effects');
  const pinLabel = pinned ? translate('Unpin {0}', isMe ? 'yourself' : name) : translate('Pin {0}', isMe ? 'yourself' : name);
  const actions = (fx ? 1 : 0) + (onTogglePin ? 1 : 0);

  return (
    <div
      role="group"
      className="pg-tile"
      aria-label={isMe ? translate('Your tile') : translate("{0}'s tile", name)}
      data-participant={participant.id}
      data-speaking={speaking ? 'true' : 'false'}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        borderRadius: TILE_RADIUS,
        overflow: 'hidden',
        backgroundColor: colors.tile,
        boxSizing: 'border-box',
      }}
    >
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Avatar address={avatar} name={name} color={color} size={compact ? 48 : 128} />
      </div>
      {showVideo ? <StreamVideo stream={stream} mirrored={isMe} label={isMe ? translate('Your camera') : translate("{0}'s camera", name)} /> : null}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: TILE_RADIUS,
          border: speaking ? `3px solid ${color}` : '3px solid transparent',
          transition: 'border-color 120ms ease',
          pointerEvents: 'none',
        }}
      />
      {hand ? (
        <span
          role="img"
          aria-label={translate('{0} raised a hand', name)}
          style={{
            position: 'absolute',
            top: 8,
            left: 8,
            width: 32,
            height: 32,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#ffffff',
            fontSize: 18,
          }}
        >
          ✋
        </span>
      ) : null}
      {!micOn ? (
        <span
          role="img"
          aria-label={isMe ? translate('Your microphone is off') : translate("{0}'s microphone is off", name)}
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            width: 40,
            height: 40,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.label,
          }}
        >
          <Glyph icon={IconMicrophoneOff} size={ICON_SIZE} color="#ffffff" />
        </span>
      ) : null}
      {actions > 0 ? (
        <div
          style={{
            position: 'absolute',
            right: 8,
            bottom: 8,
            display: 'flex',
            flexDirection: fxLit || !pinned ? 'row-reverse' : 'row',
            gap: ACTION_GAP,
          }}
        >
          {fx ? (
            <HoverTip label={fxLabel}>
              <button
                type="button"
                className={fxLit ? 'pg-tile-action pg-tile-action-on' : 'pg-tile-action'}
                aria-label={fxLabel}
                aria-pressed={fx.open}
                onClick={fx.onToggle}
                style={actionStyle(fxLit ? '#ffffff' : colors.label)}
              >
                <Glyph icon={IconSparkle} size={ICON_SIZE} color={fxLit ? '#000000' : '#ffffff'} />
              </button>
            </HoverTip>
          ) : null}
          {onTogglePin ? (
            <HoverTip label={pinLabel}>
              <button
                type="button"
                className={pinned ? 'pg-tile-action pg-tile-action-on' : 'pg-tile-action'}
                aria-label={pinLabel}
                aria-pressed={pinned}
                onClick={() => {
                  onTogglePin(participant.id);
                }}
                style={actionStyle(pinned ? '#ffffff' : colors.label)}
              >
                <Glyph icon={IconPin} size={ICON_SIZE} color={pinned ? '#000000' : '#ffffff'} />
              </button>
            </HoverTip>
          ) : null}
        </div>
      ) : null}
      <div
        style={{
          position: 'absolute',
          left: 8,
          right: 8 + Math.max(1, actions) * (ACTION_SIZE + ACTION_GAP),
          bottom: 8,
          display: 'flex',
          gap: 6,
          alignItems: 'center',
        }}
      >
        <Label text={title} colors={colors} />
        {activity && !compact ? <Label text={translate('In {0}', ACTIVITY_NAMES[activity])} colors={colors} /> : null}
      </div>
    </div>
  );
});

export const ScreenTile = memo(function ScreenTile({ screen, compact = false }: { screen: ScreenShare; compact?: boolean }): React.ReactElement {
  useLanguage();
  const scheme = useKitScheme();
  const colors = tileColors(scheme);
  const title = screen.isMe ? translate('You are presenting') : translate('{0} is presenting', screen.ownerName);
  return (
    <div
      role="group"
      aria-label={screen.isMe ? translate('Your screen') : translate("{0}'s screen", screen.ownerName)}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        borderRadius: TILE_RADIUS,
        overflow: 'hidden',
        backgroundColor: scheme === 'dark' ? '#0b0b0d' : '#1d1d21',
      }}
    >
      {screen.stream ? <StreamVideo stream={screen.stream} fit="contain" label={title} /> : null}
      <div style={{ position: 'absolute', left: 8, bottom: 8, right: 8, display: 'flex' }}>
        <Label text={compact ? screen.ownerName : title} colors={colors} />
      </div>
    </div>
  );
});

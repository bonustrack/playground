import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconPin } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPin';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { Avatar } from '../components/Avatar';
import { ICON_SIZE } from '../ui';
import { StreamVideo } from './media';
import { ACTIVITY_NAMES, type Participant, type ScreenShare } from './types';

const TILE_RADIUS = 14;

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

export interface ParticipantTileProps {
  participant: Participant;
  speaking: boolean;
  compact?: boolean;
  pinned?: boolean;
  onTogglePin?: (id: string) => void;
}

export function ParticipantTile({
  participant,
  speaking,
  compact = false,
  pinned = false,
  onTogglePin,
}: ParticipantTileProps): React.ReactElement {
  const scheme = useKitScheme();
  const colors = tileColors(scheme);
  const { name, isMe, stream, camOn, micOn, hand, color, avatar, activity } = participant;
  const showVideo = camOn && stream !== null && stream.getVideoTracks().length > 0;
  const title = isMe ? `${name} (You)` : name;

  return (
    <div
      role="group"
      className="pg-tile"
      aria-label={isMe ? 'Your tile' : `${name}'s tile`}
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
      {showVideo ? <StreamVideo stream={stream} mirrored={isMe} label={isMe ? 'Your camera' : `${name}'s camera`} /> : null}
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
          aria-label={`${name} raised a hand`}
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
          aria-label={isMe ? 'Your microphone is off' : `${name}'s microphone is off`}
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
      {onTogglePin ? (
        <button
          type="button"
          className={pinned ? 'pg-tile-pin pg-tile-pin-on' : 'pg-tile-pin'}
          aria-label={pinned ? `Unpin ${isMe ? 'yourself' : name}` : `Pin ${isMe ? 'yourself' : name}`}
          aria-pressed={pinned}
          onClick={() => {
            onTogglePin(participant.id);
          }}
          style={{
            position: 'absolute',
            right: 8,
            bottom: 8,
            width: 40,
            height: 40,
            borderRadius: 999,
            border: 'none',
            padding: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            backgroundColor: pinned ? '#ffffff' : colors.label,
          }}
        >
          <Glyph icon={IconPin} size={ICON_SIZE} color={pinned ? '#000000' : '#ffffff'} />
        </button>
      ) : null}
      <div style={{ position: 'absolute', left: 8, right: 56, bottom: 8, display: 'flex', gap: 6, alignItems: 'center' }}>
        <Label text={title} colors={colors} />
        {activity && !compact ? <Label text={`In ${ACTIVITY_NAMES[activity]}`} colors={colors} /> : null}
      </div>
    </div>
  );
}

export function ScreenTile({ screen, compact = false }: { screen: ScreenShare; compact?: boolean }): React.ReactElement {
  const scheme = useKitScheme();
  const colors = tileColors(scheme);
  const title = screen.isMe ? 'You are presenting' : `${screen.ownerName} is presenting`;
  return (
    <div
      role="group"
      aria-label={screen.isMe ? 'Your screen' : `${screen.ownerName}'s screen`}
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
}

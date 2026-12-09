import { IconMicrophone } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophone';
import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconVideo } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideo';
import { IconVideoOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideoOff';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import type { UserProfile } from '../presence';
import { ICON_SIZE } from '../ui';
import { StreamVideo } from './media';
import { tileColors } from './ParticipantTile';

const DANGER = '#e5484d';

function PreviewButton({
  on,
  iconOn,
  iconOff,
  label,
  busy,
  onPress,
}: {
  on: boolean;
  iconOn: Parameters<typeof Glyph>[0]['icon'];
  iconOff: Parameters<typeof Glyph>[0]['icon'];
  label: string;
  busy: boolean;
  onPress: () => void;
}): React.ReactElement {
  return (
    <HoverTip label={label}>
      <button
        type="button"
        className="pg-control"
        aria-label={label}
        aria-busy={busy || undefined}
        onClick={onPress}
        style={{
          width: 48,
          height: 48,
          borderRadius: 999,
          border: on ? '1px solid rgba(255, 255, 255, 0.7)' : '1px solid transparent',
          backgroundColor: on ? 'rgba(0, 0, 0, 0.35)' : DANGER,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          opacity: busy ? 0.6 : 1,
          padding: 0,
        }}
      >
        <Glyph icon={on ? iconOn : iconOff} size={ICON_SIZE} color="#ffffff" />
      </button>
    </HoverTip>
  );
}

export interface LobbyProps {
  roomId: string;
  profile: UserProfile;
  stream: MediaStream | null;
  micOn: boolean;
  camOn: boolean;
  busy: boolean;
  compact: boolean;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onJoin: (name: string) => void;
}

export function Lobby({
  roomId,
  profile,
  stream,
  micOn,
  camOn,
  busy,
  compact,
  onToggleMic,
  onToggleCam,
  onJoin,
}: LobbyProps): React.ReactElement {
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const colors = tileColors(scheme);
  const [name, setName] = useState(profile.name);
  const showVideo = camOn && stream !== null && stream.getVideoTracks().length > 0;
  const join = (): void => {
    onJoin(name.trim().slice(0, 24) || profile.name);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        overflowY: 'auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: compact ? 16 : 32,
        boxSizing: 'border-box',
        backgroundColor: scheme === 'dark' ? '#111113' : '#eef0f3',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 1040,
          display: 'flex',
          flexDirection: compact ? 'column' : 'row',
          alignItems: 'center',
          gap: compact ? 24 : 48,
        }}
      >
        <div
          role="group"
          aria-label="Your preview"
          style={{
            position: 'relative',
            flex: compact ? 'none' : '1 1 0',
            width: compact ? '100%' : undefined,
            minWidth: 0,
            aspectRatio: compact ? '4 / 5' : '16 / 9',
            maxHeight: compact ? '56vh' : 'calc(100vh - 64px)',
            borderRadius: 20,
            overflow: 'hidden',
            backgroundColor: colors.tile,
          }}
        >
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Avatar address={profile.avatar} name={profile.name} color={profile.color} size={compact ? 64 : 128} />
          </div>
          {showVideo ? <StreamVideo stream={stream} mirrored label="Your camera" /> : null}
          <div style={{ position: 'absolute', left: 12, top: 12 }}>
            <span
              style={{
                padding: '3px 8px',
                borderRadius: 8,
                backgroundColor: colors.label,
                color: colors.labelText,
                fontFamily: fontName.sans,
                fontSize: 13,
              }}
            >
              {busy ? 'Starting your camera...' : camOn ? 'Camera is on' : 'Camera is off'}
            </span>
          </div>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 16, display: 'flex', justifyContent: 'center', gap: 12 }}>
            <PreviewButton
              on={micOn}
              iconOn={IconMicrophone}
              iconOff={IconMicrophoneOff}
              label={micOn ? 'Turn off microphone' : 'Turn on microphone'}
              busy={busy}
              onPress={onToggleMic}
            />
            <PreviewButton
              on={camOn}
              iconOn={IconVideo}
              iconOff={IconVideoOff}
              label={camOn ? 'Turn off camera' : 'Turn on camera'}
              busy={busy}
              onPress={onToggleCam}
            />
          </div>
        </div>
        <div style={{ flex: 'none', width: compact ? '100%' : 340, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Text text="Ready to join?" size="2xl" fontWeight="semibold" color="link" />
          <Text text={`Room ${roomId}`} size="xs" color="secondary" truncate />
          <TextField label="Your name" value={name} onChangeText={setName} placeholder="Your name" maxLength={24} onSubmit={join} />
          <Button size="md" variant="primary" pill label="Join now" onPress={join} />
          <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>
            Everyone in the room sees your name, camera and hears your microphone once you join.
          </span>
        </div>
      </div>
    </div>
  );
}

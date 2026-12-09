import { IconCheckmark1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1';
import { IconChainLink3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChainLink3';
import { IconMicrophone } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophone';
import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconVideo } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideo';
import { IconVideoOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideoOff';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useState } from 'react';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import type { UserProfile } from '../presence';
import { ICON_SIZE } from '../ui';
import { StreamVideo, useAudioLevel, useMediaDevices, type DeviceChoice } from './media';
import { tileColors } from './ParticipantTile';

const DANGER = '#e5484d';
const LEVEL_BARS = [0.15, 0.4, 0.7] as const;

function PreviewButton({
  on,
  iconOn,
  iconOff,
  label,
  busy,
  level,
  onPress,
}: {
  on: boolean;
  iconOn: Parameters<typeof Glyph>[0]['icon'];
  iconOff: Parameters<typeof Glyph>[0]['icon'];
  label: string;
  busy: boolean;
  level?: number;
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
          position: 'relative',
          width: 56,
          height: 56,
          borderRadius: 999,
          border: on ? '1px solid rgba(255, 255, 255, 0.6)' : '1px solid transparent',
          backgroundColor: on ? 'rgba(0, 0, 0, 0.4)' : DANGER,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          opacity: busy ? 0.6 : 1,
          padding: 0,
        }}
      >
        <Glyph icon={on ? iconOn : iconOff} size={ICON_SIZE} color="#ffffff" />
        {on && level !== undefined ? (
          <span
            aria-hidden
            style={{ position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 2 }}
          >
            {LEVEL_BARS.map((threshold) => (
              <span
                key={threshold}
                style={{
                  width: 4,
                  height: 4,
                  borderRadius: 999,
                  backgroundColor: level > threshold ? '#34c759' : 'rgba(255, 255, 255, 0.45)',
                  transition: 'background-color 80ms linear',
                }}
              />
            ))}
          </span>
        ) : null}
      </button>
    </HoverTip>
  );
}

function DeviceSelect({
  label,
  devices,
  value,
  disabled,
  onChange,
}: {
  label: string;
  devices: DeviceChoice[];
  value: string | undefined;
  disabled: boolean;
  onChange: (id: string) => void;
}): React.ReactElement | null {
  const palette = useKitPalette();
  if (devices.length === 0) return null;
  const selected = devices.some((device) => device.id === value) ? value : devices[0]?.id;
  return (
    <label style={{ flex: '1 1 180px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontFamily: fontName.sans, fontSize: 13, color: palette.sub }}>{label}</span>
      <select
        aria-label={label}
        value={selected}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        style={{
          width: '100%',
          height: 40,
          padding: '0 12px',
          borderRadius: 12,
          border: `1px solid ${palette.border}`,
          backgroundColor: palette.bg,
          color: palette.link,
          fontFamily: fontName.sans,
          fontSize: 15,
          textOverflow: 'ellipsis',
        }}
      >
        {devices.map((device) => (
          <option key={device.id} value={device.id}>
            {device.label}
          </option>
        ))}
      </select>
    </label>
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
  copied: boolean;
  chosenMicrophone: string | undefined;
  chosenCamera: string | undefined;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onChooseDevice: (kind: 'audio' | 'video', id: string) => void;
  onCopyLink: () => void;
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
  copied,
  chosenMicrophone,
  chosenCamera,
  onToggleMic,
  onToggleCam,
  onChooseDevice,
  onCopyLink,
  onJoin,
}: LobbyProps): React.ReactElement {
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const colors = tileColors(scheme);
  const [name, setName] = useState(profile.name);
  const level = useAudioLevel(stream, micOn);
  const { microphones, cameras } = useMediaDevices(stream);
  const showVideo = camOn && stream !== null && stream.getVideoTracks().length > 0;
  const join = (): void => {
    onJoin(name.trim().slice(0, 24) || profile.name);
  };

  const devicePickers = (
    <div style={{ width: '100%', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <DeviceSelect
        label="Microphone"
        devices={microphones}
        value={chosenMicrophone}
        disabled={busy}
        onChange={(id) => {
          onChooseDevice('audio', id);
        }}
      />
      <DeviceSelect
        label="Camera"
        devices={cameras}
        value={chosenCamera}
        disabled={busy}
        onChange={(id) => {
          onChooseDevice('video', id);
        }}
      />
    </div>
  );

  const preview = (
    <div
      style={{
        flex: compact ? 'none' : '1 1 0',
        minWidth: 0,
        width: compact ? '100%' : undefined,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div
        role="group"
        aria-label="Your preview"
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: compact ? '4 / 5' : '16 / 9',
          maxHeight: compact ? '46vh' : 'calc(100vh - 220px)',
          borderRadius: 24,
          overflow: 'hidden',
          backgroundColor: colors.tile,
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
          }}
        >
          <Avatar address={profile.avatar} name={profile.name} color={profile.color} size={compact ? 64 : 128} />
          {showVideo ? null : (
            <span style={{ fontFamily: fontName.sans, fontSize: 15, color: palette.sub }}>
              {busy ? 'Starting your camera...' : 'Your camera is off'}
            </span>
          )}
        </div>
        {showVideo ? <StreamVideo stream={stream} mirrored label="Your camera" /> : null}
        <span
          style={{
            position: 'absolute',
            left: 14,
            top: 14,
            padding: '3px 10px',
            borderRadius: 8,
            backgroundColor: colors.label,
            color: colors.labelText,
            fontFamily: fontName.sans,
            fontSize: 13,
          }}
        >
          {name.trim() || profile.name}
        </span>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 18, display: 'flex', justifyContent: 'center', gap: 14 }}>
          <PreviewButton
            on={micOn}
            iconOn={IconMicrophone}
            iconOff={IconMicrophoneOff}
            label={micOn ? 'Turn off microphone' : 'Turn on microphone'}
            busy={busy}
            level={level}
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
      {compact ? null : devicePickers}
    </div>
  );

  const details = (
    <div style={{ flex: 'none', width: compact ? '100%' : 340, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          style={{ fontFamily: fontName.head, fontSize: compact ? 26 : 32, lineHeight: compact ? '32px' : '40px', color: palette.link }}
        >
          Ready to join?
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span
            style={{
              fontFamily: fontName.sans,
              fontSize: 15,
              color: palette.sub,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {`Room ${roomId}`}
          </span>
          <HoverTip label={copied ? 'Link copied' : 'Copy the invite link'}>
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: copied ? 'Invite link copied' : 'Copy the invite link' }}
              onPress={onCopyLink}
            >
              <Glyph icon={copied ? IconCheckmark1 : IconChainLink3} size={ICON_SIZE} color={copied ? palette.success : palette.sub} />
            </Button>
          </HoverTip>
        </div>
      </div>
      <TextField label="Your name" value={name} onChangeText={setName} placeholder="Your name" maxLength={24} onSubmit={join} />
      <Button size="lg" variant="primary" pill label="Join now" onPress={join} style={{ alignSelf: 'stretch' }} />
      <span style={{ fontFamily: fontName.sans, fontSize: 13, lineHeight: '19px', color: palette.sub }}>
        Once you join, everyone in the room sees your name and camera and hears your microphone.
      </span>
    </div>
  );

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        overflowY: 'auto',
        display: 'flex',
        justifyContent: 'center',
        alignItems: compact ? 'flex-start' : 'center',
        padding: compact ? 16 : 40,
        boxSizing: 'border-box',
        backgroundColor: scheme === 'dark' ? '#111113' : '#eef0f3',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 1100,
          display: 'flex',
          flexDirection: compact ? 'column' : 'row',
          alignItems: 'center',
          gap: compact ? 24 : 56,
        }}
      >
        {preview}
        {details}
        {compact ? devicePickers : null}
      </div>
    </div>
  );
}

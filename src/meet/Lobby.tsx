import { IconCheckmark1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1';
import { IconChainLink3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChainLink3';
import { IconMicrophone } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophone';
import { IconMicrophoneOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMicrophoneOff';
import { IconSparkle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSparkle';
import { IconVideo } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideo';
import { IconVideoOff } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVideoOff';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Select } from '../components/Select';
import { HoverTip } from '../components/Tips';
import type { UserProfile } from '../presence';
import { ICON_SIZE } from '../ui';
import { StreamVideo, useAudioLevel, useMediaDevices, type DeviceChoice } from './media';
import { tileColors } from './ParticipantTile';
import { AvatarStack, listNames, type LobbyPerson } from './Shell';

const DANGER = '#e5484d';
const LEVEL_BARS = [0.15, 0.4, 0.7] as const;
const LOOKUP_GRACE_MS = 4000;

function WhoIsHere({ people, ready }: { people: readonly LobbyPerson[]; ready: boolean }): React.ReactElement {
  const palette = useKitPalette();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      setWaited(true);
    }, LOOKUP_GRACE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [ready]);
  const row = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 36 } as const;
  if (people.length === 0 && !waited) {
    return (
      <div role="status" aria-label="Checking who is in the call" style={row}>
        <div className="pg-skeleton" style={{ width: 32, height: 32, borderRadius: 999, backgroundColor: palette.border }} />
        <div className="pg-skeleton" style={{ width: 180, height: 14, borderRadius: 7, backgroundColor: palette.border }} />
      </div>
    );
  }
  const text =
    people.length === 0 ? 'No one else is here yet' : `${listNames(people)} ${people.length === 1 ? 'is' : 'are'} in the call`;
  return (
    <div role="status" aria-label="Who is in the call" style={row}>
      {people.length > 0 ? <AvatarStack people={people} size={32} /> : null}
      <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '20px', color: people.length > 0 ? palette.link : palette.sub }}>
        {text}
      </span>
    </div>
  );
}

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
          border: 'none',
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
  return (
    <div style={{ flex: '1 1 180px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontFamily: fontName.sans, fontSize: 14, color: palette.sub }}>{label}</span>
      <Select
        label={label}
        options={devices.map((device) => ({ value: device.id, label: device.label }))}
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  );
}

export interface LobbyProps {
  profile: UserProfile;
  stream: MediaStream | null;
  previewStream: MediaStream | null;
  effectsOn: boolean;
  effectsPicker: React.ReactNode;
  micOn: boolean;
  camOn: boolean;
  busy: boolean;
  compact: boolean;
  copied: boolean;
  chosenMicrophone: string | undefined;
  chosenCamera: string | undefined;
  people: readonly LobbyPerson[];
  ready: boolean;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onChooseDevice: (kind: 'audio' | 'video', id: string) => void;
  onCopyLink: () => void;
  onJoin: (name: string) => void;
}

export function Lobby({
  profile,
  stream,
  previewStream,
  effectsOn,
  effectsPicker,
  micOn,
  camOn,
  busy,
  compact,
  copied,
  chosenMicrophone,
  chosenCamera,
  people,
  ready,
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
  const [effectsOpen, setEffectsOpen] = useState(false);
  const level = useAudioLevel(stream, micOn);
  const { microphones, cameras } = useMediaDevices(stream);
  const showVideo = camOn && previewStream !== null && previewStream.getVideoTracks().length > 0;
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
        flex: compact ? 'none' : '0 1 520px',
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
          maxHeight: compact ? '42vh' : 'calc(100vh - 260px)',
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
          <Avatar address={profile.avatar} name={profile.name} color={profile.color} size={64} />
          {showVideo ? null : (
            <span style={{ fontFamily: fontName.sans, fontSize: 15, color: palette.sub }}>
              {busy ? 'Starting your camera...' : camOn && effectsOn ? 'Applying effects...' : 'Your camera is off'}
            </span>
          )}
        </div>
        {showVideo ? <StreamVideo stream={previewStream} mirrored label="Your camera" /> : null}
        <div style={{ position: 'absolute', right: 14, bottom: 22, zIndex: 1 }}>
          <HoverTip label="Visual effects">
            <button
              type="button"
              className="pg-control"
              aria-label={effectsOpen ? 'Close visual effects' : 'Apply visual effects'}
              aria-pressed={effectsOpen}
              onClick={() => {
                setEffectsOpen((open) => !open);
              }}
              style={{
                width: 48,
                height: 48,
                borderRadius: 999,
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: effectsOn || effectsOpen ? '#ffffff' : 'rgba(0, 0, 0, 0.4)',
              }}
            >
              <Glyph icon={IconSparkle} size={ICON_SIZE} color={effectsOn || effectsOpen ? '#000000' : '#ffffff'} />
            </button>
          </HoverTip>
        </div>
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

  const effectsPanel = (
    <div
      style={{
        flex: compact ? 'none' : '1 1 280px',
        width: compact ? '100%' : undefined,
        minWidth: 0,
        alignSelf: 'stretch',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontFamily: fontName.head, fontSize: 24, lineHeight: '30px', color: palette.link }}>Visual effects</span>
        <Button
          size="sm"
          variant="primary"
          pill
          label="Done"
          onPress={() => {
            setEffectsOpen(false);
          }}
        />
      </div>
      <div style={{ flex: 1, minHeight: 0, maxHeight: compact ? undefined : 'calc(100vh - 260px)', overflowY: 'auto' }}>{effectsPicker}</div>
    </div>
  );

  const details = (
    <div
      style={{
        flex: compact ? 'none' : '1 1 280px',
        width: compact ? '100%' : undefined,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          style={{ fontFamily: fontName.head, fontSize: compact ? 26 : 32, lineHeight: compact ? '32px' : '40px', color: palette.link }}
        >
          Ready to join?
        </span>
        <WhoIsHere people={people} ready={ready} />
        <div style={{ display: 'flex' }}>
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            pill
            iconStart={
              <Glyph icon={copied ? IconCheckmark1 : IconChainLink3} size={ICON_SIZE} color={copied ? palette.success : palette.sub} />
            }
            label={copied ? 'Invite link copied' : 'Copy the invite link'}
            onPress={onCopyLink}
            style={{ paddingHorizontal: 0 }}
          />
        </div>
      </div>
      <TextField label="Your name" value={name} onChangeText={setName} placeholder="Your name" maxLength={24} onSubmit={join} />
      <Button size="lg" variant="primary" pill label="Join now" onPress={join} style={{ alignSelf: 'stretch' }} />
      <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '22px', color: palette.sub }}>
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
          maxWidth: 960,
          padding: compact ? 20 : 36,
          boxSizing: 'border-box',
          borderRadius: 28,
          border: `1px solid ${palette.border}`,
          backgroundColor: palette.bg,
          display: 'flex',
          flexDirection: compact ? 'column' : 'row',
          alignItems: 'center',
          gap: compact ? 24 : 40,
        }}
      >
        {preview}
        {effectsOpen ? effectsPanel : details}
        {compact && !effectsOpen ? devicePickers : null}
      </div>
    </div>
  );
}

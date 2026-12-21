import { translate, useLanguage } from '../language';
import { LanguageSelect } from '../components/LanguageSelect';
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
import { memo, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Select } from '../components/Select';
import { HoverTip } from '../components/Tips';
import { checkSupport, INITIAL_CONNECTION_STATUS, type ConnectionStatus, type SupportResult } from '../net/support';
import type { UserProfile } from '../presence';
import { ICON_SIZE } from '../ui';
import { LobbyStatus } from './ConnectionStatus';
import { StreamVideo, useAudioLevel, useMediaDevices, type useVisibleViewport, type DeviceChoice } from './media';
import { tileColors } from './ParticipantTile';
import { EffectsLoading } from './EffectsLoading';
import type { LobbyPerson } from './Shell';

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
            {LEVEL_BARS.map((threshold, index) => (
              <span
                key={threshold}
                style={{
                  width: 4,
                  height: 4,
                  borderRadius: 999,
                  backgroundColor: index < level ? '#34c759' : 'rgba(255, 255, 255, 0.45)',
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
  if (devices.length === 0) return null;
  return (
    <div style={{ flex: '1 1 180px', minWidth: 0 }}>
      <Select
        stacked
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
  viewport: ReturnType<typeof useVisibleViewport>;
  copied: boolean;
  chosenMicrophone: string | undefined;
  chosenCamera: string | undefined;
  people: readonly LobbyPerson[];
  connection?: ConnectionStatus;
  support?: SupportResult;
  onCopyDetails?: () => Promise<boolean>;
  onRetry?: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onChooseDevice: (kind: 'audio' | 'video', id: string) => void;
  onCopyLink: () => void;
  onJoin: (name: string) => void;
}

export const Lobby = memo(function Lobby({
  profile,
  stream,
  previewStream,
  effectsOn,
  effectsPicker,
  micOn,
  camOn,
  busy,
  compact,
  viewport,
  copied,
  chosenMicrophone,
  chosenCamera,
  people,
  connection = INITIAL_CONNECTION_STATUS,
  support = checkSupport(),
  onCopyDetails,
  onRetry,
  onToggleMic,
  onToggleCam,
  onChooseDevice,
  onCopyLink,
  onJoin,
}: LobbyProps): React.ReactElement {
  const { language } = useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const colors = tileColors(scheme);
  const [name, setName] = useState(profile.name);
  const [effectsOpen, setEffectsOpen] = useState(false);
  const level = useAudioLevel(stream, micOn, LEVEL_BARS);
  const { microphones, cameras } = useMediaDevices(stream);
  const showVideo = camOn && previewStream !== null && previewStream.getVideoTracks().length > 0;
  const join = (): void => {
    onJoin(name.trim().slice(0, 24) || profile.name);
  };

  const devicePickers = (
    <div style={{ width: '100%', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <DeviceSelect
        label={translate('Microphone')}
        devices={microphones}
        value={chosenMicrophone}
        disabled={busy}
        onChange={(id) => {
          onChooseDevice('audio', id);
        }}
      />
      <DeviceSelect
        label={translate('Camera')}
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
        aria-label={translate('Your preview')}
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: compact ? '4 / 3' : '16 / 9',
          maxHeight: compact ? 'clamp(156px, 31dvh, 320px)' : 'max(156px, calc(100dvh - 260px))',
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
              {busy ? translate('Starting your camera...') : camOn && effectsOn ? translate('Applying effects...') : translate('Your camera is off')}
            </span>
          )}
          {!showVideo && !busy && camOn && effectsOn ? <EffectsLoading /> : null}
        </div>
        {showVideo ? <StreamVideo stream={previewStream} mirrored label={translate('Your camera')} /> : null}
        {showVideo && effectsOn ? <EffectsLoading over={{ bottom: 80 }} /> : null}
        <div style={{ position: 'absolute', right: 14, bottom: 22, zIndex: 1 }}>
          <HoverTip label={translate('Visual effects')}>
            <button
              type="button"
              className="pg-control"
              aria-label={effectsOpen ? translate('Close visual effects') : translate('Apply visual effects')}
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
            label={micOn ? translate('Turn off microphone') : translate('Turn on microphone')}
            busy={busy}
            level={level}
            onPress={onToggleMic}
          />
          <PreviewButton
            on={camOn}
            iconOn={IconVideo}
            iconOff={IconVideoOff}
            label={camOn ? translate('Turn off camera') : translate('Turn on camera')}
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
        <span style={{ fontFamily: fontName.head, fontSize: 24, lineHeight: '30px', color: palette.link }}>{translate('Visual effects')}</span>
        <Button
          size="sm"
          variant="primary"
          pill
          label={translate('Done')}
          onPress={() => {
            setEffectsOpen(false);
          }}
        />
      </div>
      <div style={{ flex: 1, minHeight: 0, maxHeight: compact ? undefined : 'max(180px, calc(100dvh - 260px))', overflowY: 'auto' }}>{effectsPicker}</div>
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
        gap: compact ? 12 : 'clamp(8px, 2.2dvh, 18px)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span
          style={{ fontFamily: fontName.head, fontSize: compact ? 26 : 32, lineHeight: compact ? '32px' : '40px', color: palette.link }}
        >
          {translate('Ready to join?')}
        </span>
        <LobbyStatus
          key={language}
          status={connection}
          support={support}
          people={people}
          linkCopied={copied}
          onCopyLink={onCopyLink}
          onCopyDetails={onCopyDetails}
          onRetry={onRetry}
        />
      </div>
      <LanguageSelect />
      <TextField label={translate('Your name')} value={name} onChangeText={setName} placeholder={translate('Your name')} maxLength={24} onSubmit={join} />
      <Button size="lg" variant="primary" pill label={translate('Join now')} onPress={join} style={{ alignSelf: 'stretch' }} />
      <span style={{ fontFamily: fontName.sans, fontSize: 15, lineHeight: '22px', color: palette.sub }}>
        {translate('Once you join, everyone in the room sees your name and camera and hears your microphone.')}
      </span>
    </div>
  );

  return (
    <div
      className="pg-lobby"
      style={{
        position: 'fixed',
        top: viewport?.top ?? 0,
        height: viewport?.height ?? '100%',
        left: 0,
        right: 0,
        overflowY: 'auto',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        boxSizing: 'border-box',
        backgroundColor: scheme === 'dark' ? '#111113' : '#eef0f3',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 960,
          marginBlock: 'auto',
          minWidth: 0,
          padding: compact ? 14 : 'clamp(12px, 4dvh, 36px)',
          boxSizing: 'border-box',
          borderRadius: 28,
          border: `1px solid ${palette.border}`,
          backgroundColor: palette.bg,
          display: 'flex',
          flexDirection: compact ? 'column' : 'row',
          alignItems: compact ? 'center' : 'flex-start',
          gap: compact ? 14 : 24,
        }}
      >
        {preview}
        {effectsOpen ? effectsPanel : details}
        {compact && !effectsOpen ? devicePickers : null}
      </div>
    </div>
  );
});

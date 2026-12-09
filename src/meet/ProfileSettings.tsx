import { IconArrowUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUp';
import { IconChainLink3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChainLink3';
import { IconClosedCaptioning } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconClosedCaptioning';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconMoon } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMoon';
import { IconLayoutDashboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLayoutDashboard';
import { IconPencil } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPencil';
import { IconPeople } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPeople';
import { IconShareScreen } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconShareScreen';
import { IconShuffle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconShuffle';
import { IconSun } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSun';
import { Button } from '@stage-labs/kit/react-native/button';
import { Card } from '@stage-labs/kit/react-native/card';
import { Column } from '@stage-labs/kit/react-native/column';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { Avatar } from '../components/Avatar';
import { HoverTip } from '../components/Tips';
import { CURSOR_COLORS, generateAvatar, generateRandomName, normalizeRoomId, type UserProfile } from '../presence';
import { ICON_SIZE } from '../ui';

export interface MoreMenuProps {
  copied: boolean;
  peopleCount?: number;
  presenting?: boolean;
  transcriptOn: boolean;
  onToggleTranscript: () => void;
  onShowPeople?: () => void;
  onTogglePresent?: () => void;
  onEditProfile: () => void;
  onChangeLayout: () => void;
  onCopyLink: () => void;
  onToggleScheme: () => void;
}

export function MoreMenu({
  copied,
  peopleCount,
  presenting = false,
  transcriptOn,
  onToggleTranscript,
  onShowPeople,
  onTogglePresent,
  onEditProfile,
  onChangeLayout,
  onCopyLink,
  onToggleScheme,
}: MoreMenuProps): React.ReactElement {
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const row = (icon: Parameters<typeof Glyph>[0]['icon'], label: string, onPress: () => void): React.ReactElement => (
    <Row align="center" gap={10} padding={{ x: 10, y: 8 }} radius="sm" feedback="highlight" onPress={onPress} accessibility={{ label }}>
      <Glyph icon={icon} size={ICON_SIZE} color={palette.link} />
      <Text text={label} size="xs" color="link" />
    </Row>
  );
  return (
    <div role="menu" aria-label="More options" style={{ width: 260, maxWidth: 'calc(100vw - 32px)' }}>
      <Card size="sm" background={palette.bg}>
        <Column gap={2}>
          {onShowPeople ? row(IconPeople, `People in the room (${peopleCount ?? 1})`, onShowPeople) : null}
          {onTogglePresent ? row(IconShareScreen, presenting ? 'Stop presenting' : 'Present your screen', onTogglePresent) : null}
          {row(IconPencil, 'Your name, avatar and room', onEditProfile)}
          {row(IconLayoutDashboard, 'Change layout', onChangeLayout)}
          {row(IconClosedCaptioning, transcriptOn ? 'Stop the transcript' : 'Start a transcript', onToggleTranscript)}
          {row(IconChainLink3, copied ? 'Invite link copied' : 'Copy the invite link', onCopyLink)}
          {row(scheme === 'dark' ? IconSun : IconMoon, scheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', onToggleScheme)}
        </Column>
      </Card>
    </div>
  );
}

export interface ProfileSettingsProps {
  roomId: string;
  profile: UserProfile;
  onUpdateProfile: (next: UserProfile) => void;
  onUploadAvatar: (file: File) => void;
  onChangeRoom: (nextRoom: string) => void;
  onClose: () => void;
}

export function ProfileSettings({
  roomId,
  profile,
  onUpdateProfile,
  onUploadAvatar,
  onChangeRoom,
  onClose,
}: ProfileSettingsProps): React.ReactElement {
  const palette = useKitPalette();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [roomDraft, setRoomDraft] = useState(roomId);

  const applySettings = (): void => {
    const trimmedName = nameDraft.trim().slice(0, 24) || profile.name;
    if (trimmedName !== profile.name) onUpdateProfile({ ...profile, name: trimmedName });
    const nextRoom = normalizeRoomId(roomDraft);
    if (nextRoom !== roomId) onChangeRoom(nextRoom);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="Your profile"
      style={{ width: 320, maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100vh - 120px)', overflowY: 'auto' }}
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        const image = [...event.dataTransfer.files].find((file) => file.type.startsWith('image/'));
        if (image) onUploadAvatar(image);
      }}
    >
      <Card size="md" background={palette.bg}>
        <Column gap={12}>
          <Row align="center" justify="spaceBetween">
            <Text text="Your profile" size="xs" fontWeight="semibold" color="link" />
            <HoverTip label="Close" shortcut="Esc" placement="below">
              <Button
                size="sm"
                variant="ghost"
                color="secondary"
                uniform
                pill
                accessibility={{ label: 'Close settings' }}
                onPress={onClose}
              >
                <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
              </Button>
            </HoverTip>
          </Row>

          <Row align="center" gap={12}>
            <Avatar address={profile.avatar} name={profile.name} color={profile.color} size={64} />
            <Column gap={6} align="start" weight={1}>
              <Text text="Avatar, or drop an image here" size="3xs" color="secondary" />
              <Row gap={6} wrap>
                <Button
                  size="sm"
                  variant="outline"
                  color="secondary"
                  iconStart={<Glyph icon={IconArrowUp} size={ICON_SIZE} color={palette.link} />}
                  label="Upload"
                  accessibility={{ label: 'Upload an image as your avatar' }}
                  onPress={() => avatarInputRef.current?.click()}
                />
                <Button
                  size="sm"
                  variant="outline"
                  color="secondary"
                  iconStart={<Glyph icon={IconShuffle} size={ICON_SIZE} color={palette.link} />}
                  label="Random"
                  accessibility={{ label: 'Use a new random avatar' }}
                  onPress={() => {
                    onUpdateProfile({ ...profile, avatar: generateAvatar(), avatarImage: undefined });
                  }}
                />
              </Row>
            </Column>
          </Row>

          <TextField
            label="Display name"
            value={nameDraft}
            onChangeText={setNameDraft}
            placeholder="Your name"
            maxLength={24}
            onSubmit={applySettings}
          />

          <Column gap={6}>
            <Text text="Color" size="3xs" color="secondary" />
            <Row align="center" gap={8} wrap>
              {CURSOR_COLORS.map((swatch) => (
                <Pressable
                  key={swatch}
                  accessibilityRole="button"
                  accessibilityLabel={`Select color ${swatch}`}
                  onPress={() => {
                    onUpdateProfile({ ...profile, color: swatch });
                  }}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    backgroundColor: swatch,
                    borderWidth: swatch === profile.color ? 2 : 0,
                    borderColor: palette.link,
                  }}
                />
              ))}
            </Row>
          </Column>

          <TextField
            label="Room"
            value={roomDraft}
            onChangeText={setRoomDraft}
            placeholder="Leave empty for a new room"
            maxLength={48}
            onSubmit={applySettings}
          />

          <Row justify="spaceBetween" align="center" gap={8}>
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              label="Random name"
              onPress={() => {
                const nextName = generateRandomName();
                setNameDraft(nextName);
                onUpdateProfile({ ...profile, name: nextName });
              }}
            />
            <Row gap={8}>
              <Button size="sm" variant="ghost" color="secondary" label="Cancel" onPress={onClose} />
              <Button size="sm" variant="primary" label="Save" onPress={applySettings} />
            </Row>
          </Row>
        </Column>
      </Card>
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        hidden
        aria-label="Choose an image for your avatar"
        onChange={(event) => {
          const image = event.target.files?.[0];
          if (image) onUploadAvatar(image);
          event.target.value = '';
        }}
      />
    </div>
  );
}

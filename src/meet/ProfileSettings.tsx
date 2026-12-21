import { translate, useLanguage } from '../language';
import { LanguageSelect } from '../components/LanguageSelect';
import { IconArrowUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUp';
import { IconChainLink3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconChainLink3';
import { IconClipboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconClipboard';
import { IconClosedCaptioning } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconClosedCaptioning';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconMoon } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMoon';
import { IconLayoutDashboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLayoutDashboard';
import { IconPencil } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPencil';
import { IconPictureInPicture } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPictureInPicture';
import { IconPeople } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPeople';
import { IconSettingsGear1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSettingsGear1';
import { IconShareScreen } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconShareScreen';
import { IconShuffle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconShuffle';
import { IconSparkle } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSparkle';
import { IconSun } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSun';
import { Button } from '@stage-labs/kit/react-native/button';
import { Card } from '@stage-labs/kit/react-native/card';
import { Column } from '@stage-labs/kit/react-native/column';
import { DROPDOWN_MENU, DropdownMenu, DropdownMenuItem } from '@stage-labs/kit/react-native/dropdown-menu';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { Avatar } from '../components/Avatar';
import { FLAT_MENU } from '../components/Select';
import { HoverTip } from '../components/Tips';
import { CURSOR_COLORS, generateAvatar, generateRandomName, type UserProfile } from '../presence';
import { ICON_SIZE } from '../ui';
import { useCopied } from './ConnectionStatus';

export interface MoreMenuProps {
  copied: boolean;
  peopleCount?: number;
  lobbyCount?: number;
  presenting?: boolean;
  transcriptOn: boolean;
  floating?: { on: boolean; onToggle: () => void };
  onToggleTranscript: () => void;
  onShowPeople?: () => void;
  onTogglePresent?: () => void;
  onEditProfile: () => void;
  onChangeLayout: () => void;
  onOpenDevices: () => void;
  onOpenEffects: () => void;
  onCopyLink: () => void;
  onCopyDetails?: () => Promise<boolean>;
  onToggleScheme: () => void;
}

export function MoreMenu({
  copied,
  peopleCount,
  lobbyCount = 0,
  presenting = false,
  transcriptOn,
  floating,
  onToggleTranscript,
  onShowPeople,
  onTogglePresent,
  onEditProfile,
  onChangeLayout,
  onOpenDevices,
  onOpenEffects,
  onCopyLink,
  onCopyDetails,
  onToggleScheme,
}: MoreMenuProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const details = useCopied(onCopyDetails);
  const row = (icon: Parameters<typeof Glyph>[0]['icon'], label: string, onPress: () => void): React.ReactElement => (
    <DropdownMenuItem
      key={label}
      label={label}
      icon={<Glyph icon={icon} size={DROPDOWN_MENU.icon} color={palette.link} />}
      onPress={onPress}
    />
  );
  return (
    <div role="menu" aria-label={translate('More options')} style={{ display: 'flex', maxWidth: 'calc(100vw - 32px)' }}>
      <DropdownMenu style={FLAT_MENU}>
        {onShowPeople
          ? row(
              IconPeople,
              translate('People in the room ({0}){1}', peopleCount ?? 1, lobbyCount > 0 ? translate(', {0} in the lobby', lobbyCount) : ''),
              onShowPeople,
            )
          : null}
        {onTogglePresent ? row(IconShareScreen, presenting ? translate('Stop presenting') : translate('Present your screen'), onTogglePresent) : null}
        {floating ? row(IconPictureInPicture, floating.on ? translate('Close the floating window') : translate('Floating window'), floating.onToggle) : null}
        {row(IconPencil, translate('Name, avatar and language'), onEditProfile)}
        {row(IconSettingsGear1, translate('Audio and video settings'), onOpenDevices)}
        {row(IconSparkle, translate('Visual effects'), onOpenEffects)}
        {row(IconLayoutDashboard, translate('Change layout'), onChangeLayout)}
        {row(IconClosedCaptioning, transcriptOn ? translate('Stop the transcript') : translate('Start a transcript'), onToggleTranscript)}
        {row(IconChainLink3, copied ? translate('Invite link copied') : translate('Copy the invite link'), onCopyLink)}
        {details.onCopy ? row(IconClipboard, details.copied ? translate('Connection details copied') : translate('Copy connection details'), details.onCopy) : null}
        {row(scheme === 'dark' ? IconSun : IconMoon, scheme === 'dark' ? translate('Switch to light mode') : translate('Switch to dark mode'), onToggleScheme)}
      </DropdownMenu>
    </div>
  );
}

export interface ProfileSettingsProps {
  profile: UserProfile;
  onUpdateProfile: (next: UserProfile) => void;
  onUploadAvatar: (file: File) => void;
  onClose: () => void;
}

export function ProfileSettings({ profile, onUpdateProfile, onUploadAvatar, onClose }: ProfileSettingsProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [nameDraft, setNameDraft] = useState(profile.name);

  const applySettings = (): void => {
    const trimmedName = nameDraft.trim().slice(0, 24) || profile.name;
    if (trimmedName !== profile.name) onUpdateProfile({ ...profile, name: trimmedName });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label={translate('Your profile')}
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
            <Text text={translate('Your profile')} size="xs" fontWeight="semibold" color="link" />
            <HoverTip label={translate('Close')} shortcut="Esc" placement="below">
              <Button
                size="sm"
                variant="ghost"
                color="secondary"
                uniform
                pill
                accessibility={{ label: translate('Close settings') }}
                onPress={onClose}
              >
                <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
              </Button>
            </HoverTip>
          </Row>

          <Row align="center" gap={12}>
            <Avatar address={profile.avatar} name={profile.name} color={profile.color} size={64} />
            <Column gap={6} align="start" weight={1}>
              <Text text={translate('Avatar, or drop an image here')} size="3xs" color="secondary" />
              <Row gap={6} wrap>
                <Button
                  size="sm"
                  variant="outline"
                  color="secondary"
                  iconStart={<Glyph icon={IconArrowUp} size={ICON_SIZE} color={palette.link} />}
                  label={translate('Upload')}
                  accessibility={{ label: translate('Upload an image as your avatar') }}
                  onPress={() => avatarInputRef.current?.click()}
                />
                <Button
                  size="sm"
                  variant="outline"
                  color="secondary"
                  iconStart={<Glyph icon={IconShuffle} size={ICON_SIZE} color={palette.link} />}
                  label={translate('Random')}
                  accessibility={{ label: translate('Use a new random avatar') }}
                  onPress={() => {
                    onUpdateProfile({ ...profile, avatar: generateAvatar(), avatarImage: undefined });
                  }}
                />
              </Row>
            </Column>
          </Row>

          <LanguageSelect />
          <TextField
            label={translate('Display name')}
            value={nameDraft}
            onChangeText={setNameDraft}
            placeholder={translate('Your name')}
            maxLength={24}
            onSubmit={applySettings}
          />

          <Column gap={6}>
            <Text text={translate('Color')} size="3xs" color="secondary" />
            <Row align="center" gap={8} wrap>
              {CURSOR_COLORS.map((swatch) => (
                <Pressable
                  key={swatch}
                  accessibilityRole="button"
                  accessibilityLabel={translate('Select color {0}', swatch)}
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

          <Row justify="spaceBetween" align="center" gap={8}>
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              label={translate('Random name')}
              onPress={() => {
                const nextName = generateRandomName();
                setNameDraft(nextName);
                onUpdateProfile({ ...profile, name: nextName });
              }}
            />
            <Row gap={8}>
              <Button size="sm" variant="ghost" color="secondary" label={translate('Cancel')} onPress={onClose} />
              <Button size="sm" variant="primary" label={translate('Save')} onPress={applySettings} />
            </Row>
          </Row>
        </Column>
      </Card>
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        hidden
        aria-label={translate('Choose an image for your avatar')}
        onChange={(event) => {
          const image = event.target.files?.[0];
          if (image) onUploadAvatar(image);
          event.target.value = '';
        }}
      />
    </div>
  );
}

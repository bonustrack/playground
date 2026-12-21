import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { Button } from '@stage-labs/kit/react-native/button';
import { Column } from '@stage-labs/kit/react-native/column';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { TextField } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { Pressable } from 'react-native';
import { MAX_BANNER_LENGTH, ROOM_THEMES, type RoomLook } from '../board';
import { ROOM_THEME_LOOKS } from '../roomLook';
import { ICON_SIZE } from '../ui';
import { HoverTip } from './Tips';

export interface PlaygroundLookProps {
  roomLook: Pick<RoomLook, 'theme' | 'party' | 'banner'>;
  onChangeRoomLook: (look: Partial<Pick<RoomLook, 'theme' | 'party' | 'banner'>>) => void;
  onClose: () => void;
}

export function PlaygroundLook({ roomLook, onChangeRoomLook, onClose }: PlaygroundLookProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  return (
    <div
      role="complementary"
      aria-label={translate('Playground style')}
      style={{
        pointerEvents: 'auto',
        alignSelf: 'flex-end',
        width: 300,
        maxWidth: '100%',
        padding: 14,
        borderRadius: 16,
        border: `1px solid ${palette.border}`,
        backgroundColor: palette.bg,
      }}
    >
      <Column gap={14}>
        <Row align="center" justify="spaceBetween">
          <Text text={translate('Playground style')} size="xs" fontWeight="semibold" color="link" />
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            uniform
            pill
            accessibility={{ label: translate('Close the style panel') }}
            onPress={onClose}
          >
            <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
          </Button>
        </Row>
        <Column gap={8}>
          <Text text={translate('Background, for everyone')} size="3xs" color="secondary" />
          <Row align="center" gap={8} wrap>
            {ROOM_THEMES.map((theme) => {
              const look = ROOM_THEME_LOOKS[theme];
              return (
                <HoverTip key={theme} label={look.name}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={translate('Room background {0}', look.name)}
                    onPress={() => {
                      onChangeRoomLook({ theme });
                    }}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      backgroundColor: look[scheme] ?? palette.bg,
                      borderWidth: theme === roomLook.theme ? 2 : 1,
                      borderColor: theme === roomLook.theme ? palette.link : palette.border,
                    }}
                  />
                </HoverTip>
              );
            })}
          </Row>
        </Column>
        <Column gap={8}>
          <Row align="center" justify="spaceBetween" gap={8}>
            <Text text={translate('Party mode, for everyone')} size="3xs" color="secondary" />
            <Button
              size="sm"
              variant={roomLook.party ? 'primary' : 'outline'}
              color={roomLook.party ? undefined : 'secondary'}
              label={roomLook.party ? translate('Party is on') : translate('Start a party')}
              accessibility={{ label: roomLook.party ? translate('Stop the party') : translate('Start a party') }}
              onPress={() => {
                onChangeRoomLook({ party: !roomLook.party });
              }}
            />
          </Row>
          {roomLook.party ? (
            <TextField
              value={roomLook.banner}
              onChangeText={(banner) => {
                onChangeRoomLook({ banner: banner.slice(0, MAX_BANNER_LENGTH) });
              }}
              placeholder={translate('Banner, for example Happy birthday Ana')}
              maxLength={MAX_BANNER_LENGTH}
              size="sm"
              accessibility={{ label: translate('Party banner') }}
            />
          ) : null}
        </Column>
      </Column>
    </div>
  );
}

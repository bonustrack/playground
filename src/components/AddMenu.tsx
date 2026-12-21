import { translate, useLanguage } from '../language';
import { IconArrowLeft } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowLeft';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconCoin1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCoin1';
import { IconDice5 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconDice5';
import { IconPieChart3 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPieChart3';
import { IconStopwatch } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconStopwatch';
import { IconImages1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconImages1';
import { IconSticker } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconSticker';
import { IconText1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconText1';
import { Button } from '@stage-labs/kit/react-native/button';
import { Column } from '@stage-labs/kit/react-native/column';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { STICKER_EMOJIS } from '../emoji';
import { ICON_SIZE } from '../ui';
import { EmojiButton } from './EmojiButton';

export type AddMenuView = 'menu' | 'stickers';

export interface AddMenuProps {
  view: AddMenuView;
  onChangeView: (view: AddMenuView) => void;
  onAddRoller: (kind: 'die' | 'coin' | 'spinner') => void;
  onAddTimer: () => void;
  onAddText: () => void;
  onPickImages: () => void;
  onAddSticker: (emoji: string) => void;
  onClose: () => void;
}

interface MenuRowProps {
  icon: React.ComponentProps<typeof Glyph>['icon'];
  title: string;
  detail?: string;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

function MenuRow({ icon, title, detail, danger = false, disabled = false, onPress }: MenuRowProps): React.ReactElement {
  const palette = useKitPalette();
  return (
    <Row align="center" gap={12} padding={{ x: 8, y: 10 }} radius="sm" feedback="highlight" disabled={disabled} onPress={onPress}>
      <Glyph icon={icon} size={ICON_SIZE} color={danger ? palette.danger : palette.link} />
      <Column gap={2} weight={1}>
        <Text text={title} size="sm" fontWeight="medium" color={danger ? 'danger' : 'link'} />
        {detail ? <Text text={detail} size="2xs" color="secondary" /> : null}
      </Column>
    </Row>
  );
}

export function AddMenu({
  view,
  onChangeView,
  onAddRoller,
  onAddTimer,
  onAddText,
  onPickImages,
  onAddSticker,
  onClose,
}: AddMenuProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();

  const closeAfter = (action: () => void) => (): void => {
    action();
    onClose();
  };

  const backHeader = (title: string): React.ReactElement => (
    <Row align="center" gap={4}>
      <Button
        size="sm"
        variant="ghost"
        color="secondary"
        uniform
        pill
        accessibility={{ label: translate('Back to the add menu') }}
        onPress={() => {
          onChangeView('menu');
        }}
      >
        <Glyph icon={IconArrowLeft} size={ICON_SIZE} color={palette.sub} />
      </Button>
      <Text text={title} size="sm" fontWeight="semibold" color="link" />
    </Row>
  );

  return (
    <div
      role="complementary"
      aria-label={translate('Add to playground')}
      style={{
        pointerEvents: 'auto',
        alignSelf: 'flex-end',
        width: 320,
        maxWidth: '100%',
        minHeight: 0,
        overflowY: 'auto',
        padding: 12,
        borderRadius: 16,
        border: `1px solid ${palette.border}`,
        backgroundColor: palette.bg,
      }}
    >
      {view === 'stickers' ? (
        <Column gap={8}>
          {backHeader(translate('Stickers'))}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
            {STICKER_EMOJIS.map((emoji) => (
              <EmojiButton
                key={emoji}
                emoji={emoji}
                label={translate('Add {0} sticker', emoji)}
                onPress={(picked) => {
                  onAddSticker(picked);
                  onClose();
                }}
              />
            ))}
          </div>
        </Column>
      ) : (
        <Column gap={2}>
          <Row align="center" justify="spaceBetween" padding={{ x: 8, y: 0 }}>
            <Text text={translate('Add to playground')} size="xs" fontWeight="semibold" color="secondary" />
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: translate('Close the add list') }}
              onPress={onClose}
            >
              <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
            </Button>
          </Row>
          <MenuRow icon={IconText1} title={translate('Text')} detail={translate('Type anywhere on the canvas')} onPress={closeAfter(onAddText)} />
          <MenuRow icon={IconImages1} title={translate('Photo')} detail={translate('Or paste or drop an image')} onPress={closeAfter(onPickImages)} />
          <MenuRow
            icon={IconSticker}
            title={translate('Sticker')}
            onPress={() => {
              onChangeView('stickers');
            }}
          />
          <MenuRow
            icon={IconDice5}
            title={translate('Die')}
            detail={translate("Rolls 1 to 6. Every player's device takes part in the roll.")}
            onPress={closeAfter(() => {
              onAddRoller('die');
            })}
          />
          <MenuRow
            icon={IconCoin1}
            title={translate('Coin')}
            detail={translate('Heads or tails')}
            onPress={closeAfter(() => {
              onAddRoller('coin');
            })}
          />
          <MenuRow
            icon={IconPieChart3}
            title={translate('Spinner')}
            detail={translate('Picks one of your choices, or one of you')}
            onPress={closeAfter(() => {
              onAddRoller('spinner');
            })}
          />
          <MenuRow icon={IconStopwatch} title={translate('Timer')} onPress={closeAfter(onAddTimer)} />
        </Column>
      )}
    </div>
  );
}

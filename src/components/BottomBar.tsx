import { translate, useLanguage } from '../language';
import { IconArrowUndoUp } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowUndoUp';
import { IconBubbleText } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconBubbleText';
import { IconTarget2 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconTarget2';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconEraser } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconEraser';
import { IconHand4Finger } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconHand4Finger';
import { IconBrush } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconBrush';
import { IconPlusMedium } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlusMedium';
import { IconZoomIn } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconZoomIn';
import { IconZoomOut } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconZoomOut';
import { Button } from '@stage-labs/kit/react-native/button';
import { Card } from '@stage-labs/kit/react-native/card';
import { Column } from '@stage-labs/kit/react-native/column';
import { IconPaintBucket } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPaintBucket';
import { Divider } from '@stage-labs/kit/react-native/divider';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { Pressable, View } from 'react-native';
import { formatZoomPercent } from '../camera';
import { REACTION_EMOJIS } from '../emoji';
import { PEN_COLORS, PEN_WIDTHS, type DrawTool, type PenShape } from '../strokes';
import { ICON_SIZE, MOD_KEY, POINTER_CAN_HOVER } from '../ui';
import { EmojiButton } from './EmojiButton';
import { HoverTip, Kbd } from './Tips';

const TOOLS = [
  { tool: 'move', icon: IconHand4Finger, get label() { return translate('Move around the canvas'); }, get tip() { return translate('Move'); }, shortcut: 'V' },
  { tool: 'pen', icon: IconBrush, get label() { return translate('Draw with the pen'); }, get tip() { return translate('Draw'); }, shortcut: 'P' },
] as const;

const SWATCH_SIZE = 24;
const DIVIDER_STYLE = { height: 16, marginHorizontal: 4, alignSelf: 'center' } as const;

const PEN_SHAPES: readonly { shape: PenShape; label: string; shortcut: string; icon: string }[] = [
  { shape: 'free', get label() { return translate('Freehand'); }, shortcut: 'P', icon: 'M3 17c2-8 5-10 7-6s3 6 5 2 3-7 6-6' },
  { shape: 'line', get label() { return translate('Line'); }, shortcut: 'L', icon: 'M4 20L20 4' },
  { shape: 'arrow', get label() { return translate('Arrow'); }, shortcut: 'Shift L', icon: 'M4 20L20 4M9 4h11v11' },
  { shape: 'rect', get label() { return translate('Rectangle'); }, shortcut: 'R', icon: 'M4 5h16v14H4z' },
  { shape: 'ellipse', get label() { return translate('Circle'); }, shortcut: 'O', icon: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z' },
];

export interface PenOptionsProps {
  tool: DrawTool;
  onChangeTool: (tool: DrawTool) => void;
  penColor: string;
  penWidth: number;
  penShape: PenShape;
  onChangePenShape: (shape: PenShape) => void;
  onChangePenColor: (color: string) => void;
  onChangePenWidth: (width: number) => void;
}

function PenColors({ penColor, onChangePenColor }: Pick<PenOptionsProps, 'penColor' | 'onChangePenColor'>): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <Row align="center" gap={8} wrap>
      {PEN_COLORS.map((swatch) => (
        <Pressable
          key={swatch}
          accessibilityRole="button"
          accessibilityLabel={translate('Pen color {0}', swatch)}
          onPress={() => {
            onChangePenColor(swatch);
          }}
          style={{
            width: SWATCH_SIZE,
            height: SWATCH_SIZE,
            borderRadius: 999,
            backgroundColor: swatch,
            borderWidth: swatch === penColor ? 2 : 0,
            borderColor: palette.link,
          }}
        />
      ))}
    </Row>
  );
}

function PenWidths({
  penColor,
  penWidth,
  onChangePenWidth,
}: Pick<PenOptionsProps, 'penColor' | 'penWidth' | 'onChangePenWidth'>): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <Row align="center" gap={8}>
      {PEN_WIDTHS.map((width) => (
        <Pressable
          key={width}
          accessibilityRole="button"
          accessibilityLabel={translate('Pen thickness {0}', width)}
          onPress={() => {
            onChangePenWidth(width);
          }}
          style={{
            width: SWATCH_SIZE,
            height: SWATCH_SIZE,
            borderRadius: 999,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: width === penWidth ? 2 : 0,
            borderColor: palette.link,
          }}
        >
          <View style={{ width: width + 2, height: width + 2, borderRadius: 999, backgroundColor: penColor }} />
        </Pressable>
      ))}
    </Row>
  );
}

export function PenOptions({
  tool,
  onChangeTool,
  penColor,
  penWidth,
  penShape,
  onChangePenShape,
  onChangePenColor,
  onChangePenWidth,
}: PenOptionsProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  return (
    <div style={{ pointerEvents: 'auto', maxWidth: '100%', flex: 'none' }}>
      <Card size="sm" padding={10} background={palette.bg}>
        <Column gap={8}>
          <Row align="center" gap={2}>
            {PEN_SHAPES.map((entry) => {
              const active = tool === 'pen' && entry.shape === penShape;
              return (
                <HoverTip key={entry.shape} label={entry.label} shortcut={entry.shortcut}>
                  <Button
                    size="sm"
                    variant={active ? 'primary' : 'ghost'}
                    color={active ? undefined : 'secondary'}
                    uniform
                    pill
                    accessibility={{ label: translate('Draw: {0}', entry.label) }}
                    onPress={() => {
                      onChangeTool('pen');
                      onChangePenShape(entry.shape);
                    }}
                  >
                    <svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" fill="none">
                      <path
                        d={entry.icon}
                        stroke={active ? (scheme === 'dark' ? '#000000' : '#ffffff') : palette.link}
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </Button>
                </HoverTip>
              );
            })}
            <Divider axis="vertical" style={DIVIDER_STYLE} />
            <HoverTip label={translate('Eraser')} shortcut="E">
              <Button
                size="sm"
                variant={tool === 'eraser' ? 'primary' : 'ghost'}
                color={tool === 'eraser' ? undefined : 'secondary'}
                uniform
                pill
                accessibility={{ label: translate('Erase drawings') }}
                onPress={() => {
                  onChangeTool('eraser');
                }}
              >
                <Glyph
                  icon={IconEraser}
                  size={ICON_SIZE}
                  color={tool === 'eraser' ? (scheme === 'dark' ? '#000000' : '#ffffff') : palette.link}
                />
              </Button>
            </HoverTip>
          </Row>
          {tool === 'eraser' ? null : (
            <>
              <PenColors penColor={penColor} onChangePenColor={onChangePenColor} />
              <PenWidths penColor={penColor} penWidth={penWidth} onChangePenWidth={onChangePenWidth} />
            </>
          )}
        </Column>
      </Card>
    </div>
  );
}

export function DrawPanel({
  tool,
  onChangeTool,
  penColor,
  penWidth,
  penShape,
  onChangePenShape,
  onChangePenColor,
  onChangePenWidth,
}: PenOptionsProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const erasing = tool === 'eraser';
  const shapeIcon = (path: string): React.ReactElement => (
    <svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" fill="none">
      <path d={path} stroke={palette.link} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  const toolRow = (
    key: string,
    label: string,
    shortcut: string,
    icon: React.ReactElement,
    active: boolean,
    onPress: () => void,
  ): React.ReactElement => (
    <Row
      key={key}
      align="center"
      gap={12}
      padding={{ x: 8, y: 8 }}
      radius="sm"
      feedback="highlight"
      accessibility={{ label: key === 'eraser' ? translate('Erase drawings') : translate('Draw: {0}', label) }}
      onPress={onPress}
      style={{ backgroundColor: active ? palette.border : undefined }}
    >
      {icon}
      <Text text={label} size="sm" fontWeight="medium" color="link" style={{ flexGrow: 1 }} />
      <Kbd label={shortcut} />
    </Row>
  );

  return (
    <div
      role="complementary"
      aria-label={translate('Draw')}
      style={{
        pointerEvents: 'auto',
        alignSelf: 'flex-end',
        width: 300,
        maxWidth: '100%',
        minHeight: 0,
        overflowY: 'auto',
        padding: 12,
        borderRadius: 16,
        border: `1px solid ${palette.border}`,
        backgroundColor: palette.bg,
      }}
    >
      <Column gap={2}>
        <Row align="center" justify="spaceBetween" padding={{ x: 8, y: 0 }}>
          <Text text={translate('Draw')} size="xs" fontWeight="semibold" color="secondary" />
          <HoverTip label={translate('Stop drawing')} shortcut="V" placement="below">
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: translate('Stop drawing') }}
              onPress={() => {
                onChangeTool('move');
              }}
            >
              <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
            </Button>
          </HoverTip>
        </Row>
        {PEN_SHAPES.map((entry) =>
          toolRow(entry.shape, entry.label, entry.shortcut, shapeIcon(entry.icon), !erasing && entry.shape === penShape, () => {
            onChangeTool('pen');
            onChangePenShape(entry.shape);
          }),
        )}
        {toolRow('eraser', translate('Eraser'), 'E', <Glyph icon={IconEraser} size={ICON_SIZE} color={palette.link} />, erasing, () => {
          onChangeTool('eraser');
        })}
        {erasing ? null : (
          <Column gap={8} padding={{ x: 8, y: 8 }}>
            <Text text={translate('Color')} size="2xs" color="secondary" />
            <PenColors penColor={penColor} onChangePenColor={onChangePenColor} />
            <Text text={translate('Thickness')} size="2xs" color="secondary" />
            <PenWidths penColor={penColor} penWidth={penWidth} onChangePenWidth={onChangePenWidth} />
          </Column>
        )}
      </Column>
    </div>
  );
}

export interface ReactionPickerProps {
  handRaised: boolean;
  onReact: (emoji: string) => void;
  onToggleHand?: () => void;
  onStartCursorNote?: () => void;
}

export function ReactionPicker({ handRaised, onReact, onToggleHand, onStartCursorNote }: ReactionPickerProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <div style={{ pointerEvents: 'auto', maxWidth: '100%', flex: 'none' }}>
      <Row
        align="center"
        gap={2}
        padding={{ x: 6, y: 4 }}
        wrap
        style={{ backgroundColor: palette.bg, borderColor: palette.border, borderWidth: 1, borderRadius: 20 }}
      >
        {REACTION_EMOJIS.map((emoji, index) => (
          <EmojiButton key={emoji} emoji={emoji} label={translate('React with {0}', emoji)} shortcut={String(index + 1)} onPress={onReact} />
        ))}
        {onToggleHand || (POINTER_CAN_HOVER && onStartCursorNote) ? <Divider axis="vertical" style={DIVIDER_STYLE} /> : null}
        {onToggleHand ? (
          <HoverTip label={handRaised ? translate('Lower your hand') : translate('Raise your hand')} shortcut="U">
            <Button
              size="sm"
              variant={handRaised ? 'primary' : 'ghost'}
              color={handRaised ? undefined : 'secondary'}
              pill
              label={handRaised ? translate('Hand up') : translate('Raise hand')}
              onPress={onToggleHand}
            />
          </HoverTip>
        ) : null}
        {POINTER_CAN_HOVER && onStartCursorNote ? (
          <>
            <HoverTip label={translate('Talk from your cursor')} shortcut="/">
              <Button
                size="sm"
                variant="ghost"
                color="secondary"
                pill
                iconStart={<Glyph icon={IconBubbleText} size={ICON_SIZE} color={palette.link} />}
                label={translate('Say something')}
                accessibility={{ label: translate('Type a message next to your cursor (key /)') }}
                onPress={onStartCursorNote}
              />
            </HoverTip>
          </>
        ) : null}
      </Row>
    </div>
  );
}

export interface ZoomControlProps {
  zoom: number;
  compact: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onCenterOrigin: () => void;
}

export function ZoomControl({ zoom, compact, onZoomIn, onZoomOut, onResetZoom, onCenterOrigin }: ZoomControlProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  return (
    <div style={{ pointerEvents: 'auto', flex: 'none' }}>
      <Row
        align="center"
        padding={{ x: 4, y: 4 }}
        style={{ backgroundColor: palette.bg, borderColor: palette.border, borderWidth: 1, borderRadius: 999 }}
      >
        {compact ? null : (
          <>
            <HoverTip label={translate('Zoom out')} shortcut="-">
              <Button size="sm" variant="ghost" color="secondary" uniform pill accessibility={{ label: translate('Zoom out') }} onPress={onZoomOut}>
                <Glyph icon={IconZoomOut} size={ICON_SIZE} color={palette.link} />
              </Button>
            </HoverTip>
            <HoverTip label={translate('Zoom to 100%')}>
              <Button
                size="sm"
                variant="ghost"
                color="secondary"
                pill
                accessibility={{ label: translate('Reset zoom to 100%') }}
                onPress={onResetZoom}
                label={formatZoomPercent(zoom)}
                style={{ minWidth: 48, paddingHorizontal: 4 }}
              />
            </HoverTip>
            <HoverTip label={translate('Zoom in')} shortcut="+">
              <Button size="sm" variant="ghost" color="secondary" uniform pill accessibility={{ label: translate('Zoom in') }} onPress={onZoomIn}>
                <Glyph icon={IconZoomIn} size={ICON_SIZE} color={palette.link} />
              </Button>
            </HoverTip>
          </>
        )}

        <HoverTip label={translate('Back to the centre')} shortcut="0">
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            uniform
            pill
            accessibility={{ label: translate('Back to the centre of the canvas') }}
            onPress={onCenterOrigin}
          >
            <Glyph icon={IconTarget2} size={ICON_SIZE} color={palette.link} />
          </Button>
        </HoverTip>
      </Row>
    </div>
  );
}

export interface BottomBarProps {
  tool: DrawTool;
  canUndo: boolean;
  addMenuOpen: boolean;
  styleOpen: boolean;
  addBusy: boolean;
  onChangeTool: (tool: DrawTool) => void;
  onUndo: () => void;
  onToggleStyle: () => void;
  onToggleAddMenu: () => void;
}

export function BottomBar({
  tool,
  canUndo,
  addMenuOpen,
  styleOpen,
  addBusy,
  onChangeTool,
  onUndo,
  onToggleStyle,
  onToggleAddMenu,
}: BottomBarProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const activeGlyphColor = scheme === 'dark' ? '#000000' : '#ffffff';

  return (
    <div style={{ pointerEvents: 'auto', flex: 'none', maxWidth: '100%' }}>
      <Row
        align="center"
        gap={2}
        padding={{ x: 6, y: 4 }}
        style={{ backgroundColor: palette.bg, borderColor: palette.border, borderWidth: 1, borderRadius: 999 }}
      >
        {TOOLS.map((entry) => {
          const active = entry.tool === tool || (entry.tool === 'pen' && tool === 'eraser');
          return (
            <HoverTip key={entry.tool} label={entry.tip} shortcut={entry.shortcut}>
              <Button
                size="sm"
                variant={active ? 'primary' : 'ghost'}
                color={active ? undefined : 'secondary'}
                uniform
                pill
                accessibility={{ label: entry.label }}
                onPress={() => {
                  onChangeTool(entry.tool);
                }}
              >
                <Glyph icon={entry.icon} size={ICON_SIZE} color={active ? activeGlyphColor : palette.link} />
              </Button>
            </HoverTip>
          );
        })}

        <HoverTip label={translate('Undo my last drawing')} shortcut={`${MOD_KEY} Z`}>
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            uniform
            pill
            disabled={!canUndo}
            accessibility={{ label: translate('Undo my last drawing') }}
            onPress={onUndo}
          >
            <Glyph icon={IconArrowUndoUp} size={ICON_SIZE} color={palette.link} />
          </Button>
        </HoverTip>

        <Divider axis="vertical" style={DIVIDER_STYLE} />

        <HoverTip label={translate('Background and party')}>
          <Button
            size="sm"
            variant={styleOpen ? 'primary' : 'ghost'}
            color={styleOpen ? undefined : 'secondary'}
            uniform
            pill
            accessibility={{ label: styleOpen ? translate('Close the playground style') : translate('Change the playground background or start a party') }}
            onPress={onToggleStyle}
          >
            <Glyph icon={IconPaintBucket} size={ICON_SIZE} color={styleOpen ? activeGlyphColor : palette.link} />
          </Button>
        </HoverTip>

        <HoverTip label={translate('Add to the playground')} shortcut="A">
          <Button
            size="sm"
            variant="primary"
            uniform
            pill
            loading={addBusy}
            accessibility={{ label: addMenuOpen ? translate('Close the add menu') : translate('Add something to the playground') }}
            onPress={onToggleAddMenu}
          >
            <Glyph icon={addMenuOpen ? IconCrossSmall : IconPlusMedium} size={ICON_SIZE} color={activeGlyphColor} />
          </Button>
        </HoverTip>
      </Row>
    </div>
  );
}

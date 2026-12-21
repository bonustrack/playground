import { translate, useLanguage } from '../language';
import { IconCheckmark1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconFocusSquare } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFocusSquare';
import { IconLayoutDashboard } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLayoutDashboard';
import { IconLayoutGrid1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLayoutGrid1';
import { IconLayoutRight } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconLayoutRight';
import { Button } from '@stage-labs/kit/react-native/button';
import { Card } from '@stage-labs/kit/react-native/card';
import { Column } from '@stage-labs/kit/react-native/column';
import { Divider } from '@stage-labs/kit/react-native/divider';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { ICON_SIZE } from '../ui';
import type { LayoutMode, LayoutSettings } from './Stage';

const MODES: { mode: LayoutMode; icon: Parameters<typeof Glyph>[0]['icon']; title: string; detail: string }[] = [
  { mode: 'auto', icon: IconLayoutDashboard, get title() { return translate('Auto'); }, get detail() { return translate('A grid, or the presentation in front'); } },
  { mode: 'tiled', icon: IconLayoutGrid1, get title() { return translate('Tiled'); }, get detail() { return translate('Everyone at the same size'); } },
  { mode: 'spotlight', icon: IconFocusSquare, get title() { return translate('Spotlight'); }, get detail() { return translate('Only the person talking or presenting'); } },
  { mode: 'sidebar', icon: IconLayoutRight, get title() { return translate('Sidebar'); }, get detail() { return translate('The person talking big, others on the side'); } },
];

export interface LayoutPanelProps {
  layout: LayoutSettings;
  onChange: (next: LayoutSettings) => void;
  onClose: () => void;
}

export function LayoutPanel({ layout, onChange, onClose }: LayoutPanelProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const toggle = (label: string, on: boolean, change: Partial<LayoutSettings>): React.ReactElement => (
    <Row
      align="center"
      justify="spaceBetween"
      gap={10}
      padding={{ x: 10, y: 8 }}
      radius="sm"
      feedback="highlight"
      accessibility={{ label: `${label}, ${on ? translate('on') : translate('off')}` }}
      onPress={() => {
        onChange({ ...layout, ...change });
      }}
    >
      <Text text={label} size="2xs" color="link" />
      <div
        style={{
          width: 36,
          height: 22,
          borderRadius: 999,
          padding: 3,
          boxSizing: 'border-box',
          backgroundColor: on ? palette.link : palette.border,
          display: 'flex',
          justifyContent: on ? 'flex-end' : 'flex-start',
          transition: 'background-color 120ms ease',
        }}
      >
        <div style={{ width: 16, height: 16, borderRadius: 999, backgroundColor: palette.bg }} />
      </div>
    </Row>
  );

  return (
    <div role="dialog" aria-label={translate('Change layout')} style={{ width: 320, maxWidth: 'calc(100vw - 32px)' }}>
      <Card size="sm" background={palette.bg}>
        <Column gap={6}>
          <Row align="center" justify="spaceBetween" padding={{ x: 10, y: 4 }}>
            <Text text={translate('Change layout')} size="xs" fontWeight="semibold" color="link" />
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: translate('Close the layout options') }}
              onPress={onClose}
            >
              <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
            </Button>
          </Row>
          <div role="radiogroup" aria-label={translate('Layout')} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {MODES.map((option) => {
              const selected = layout.mode === option.mode;
              return (
                <Row
                  key={option.mode}
                  align="center"
                  gap={12}
                  padding={{ x: 10, y: 8 }}
                  radius="sm"
                  feedback="highlight"
                  accessibility={{ label: translate('{0} layout{1}', option.title, selected ? translate(', selected') : '') }}
                  onPress={() => {
                    onChange({ ...layout, mode: option.mode });
                  }}
                >
                  <Glyph icon={option.icon} size={ICON_SIZE} color={palette.link} />
                  <Column gap={2} weight={1}>
                    <Text text={option.title} size="2xs" fontWeight="semibold" color="link" />
                    <Text text={option.detail} size="3xs" color="secondary" />
                  </Column>
                  {selected ? <Glyph icon={IconCheckmark1} size={ICON_SIZE} color={palette.link} /> : null}
                </Row>
              );
            })}
          </div>
          <Divider />
          {toggle(translate('Hide tiles without video'), layout.hideNoVideo, { hideNoVideo: !layout.hideNoVideo })}
          {toggle(translate('Show cameras next to activities'), layout.stripWithActivities, { stripWithActivities: !layout.stripWithActivities })}
        </Column>
      </Card>
    </div>
  );
}

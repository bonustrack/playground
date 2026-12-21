import { translate, useLanguage } from '../language';
import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { Button } from '@stage-labs/kit/react-native/button';
import { Card } from '@stage-labs/kit/react-native/card';
import { Column } from '@stage-labs/kit/react-native/column';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { FORM_FIELD_RADIUS } from '@stage-labs/kit/react-native/text-field';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { Select } from '../components/Select';
import { ICON_SIZE } from '../ui';
import { useMediaDevices } from './media';

export interface DeviceSettingsProps {
  stream: MediaStream | null;
  microphone: string | undefined;
  camera: string | undefined;
  busy: boolean;
  onChoose: (kind: 'audio' | 'video', id: string) => void;
  onClose: () => void;
}

export function DeviceSettings({ stream, microphone, camera, busy, onChoose, onClose }: DeviceSettingsProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const { microphones, cameras, ready } = useMediaDevices(stream);
  const none = ready && microphones.length === 0 && cameras.length === 0;
  return (
    <div role="dialog" aria-label={translate('Audio and video settings')} style={{ width: 360, maxWidth: 'calc(100vw - 32px)' }}>
      <Card size="sm" background={palette.bg}>
        <Column gap={8}>
          <Row align="center" justify="spaceBetween" padding={{ x: 10, y: 4 }}>
            <Text text={translate('Audio and video')} size="xs" fontWeight="semibold" color="link" />
            <Button size="sm" variant="ghost" color="secondary" uniform pill accessibility={{ label: translate('Close the audio and video settings') }} onPress={onClose}>
              <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
            </Button>
          </Row>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 10px 10px' }}>
            {ready
              ? null
              : [0, 1].map((index) => (
                  <div key={index} className="pg-skeleton" style={{ height: 66, borderRadius: FORM_FIELD_RADIUS, backgroundColor: palette.border }} />
                ))}
            {none ? (
              <Text text={translate('Turn on your camera or microphone to choose a device.')} size="2xs" color="secondary" />
            ) : null}
            {microphones.length > 0 ? (
              <Select
                stacked
                label={translate('Microphone')}
                options={microphones.map((device) => ({ value: device.id, label: device.label }))}
                value={microphone}
                disabled={busy}
                onChange={(id) => {
                  onChoose('audio', id);
                }}
              />
            ) : null}
            {cameras.length > 0 ? (
              <Select
                stacked
                label={translate('Camera')}
                options={cameras.map((device) => ({ value: device.id, label: device.label }))}
                value={camera}
                disabled={busy}
                onChange={(id) => {
                  onChoose('video', id);
                }}
              />
            ) : null}
          </div>
        </Column>
      </Card>
    </div>
  );
}

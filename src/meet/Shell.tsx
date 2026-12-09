import { IconCrossSmall } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCrossSmall';
import { IconVolumeFull } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconVolumeFull';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { HoverTip } from '../components/Tips';
import { ICON_SIZE } from '../ui';

export function ActivityHeader({ name, onClose }: { name: string; onClose: () => void }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div
      style={{
        position: 'absolute',
        top: 16,
        left: 16,
        zIndex: 35,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '4px 4px 4px 14px',
        borderRadius: 999,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
      }}
    >
      <span style={{ fontFamily: fontName.head, fontSize: 15, color: palette.link, whiteSpace: 'nowrap' }}>{name}</span>
      <HoverTip label={`Close ${name}`} placement="below">
        <Button size="sm" variant="ghost" color="secondary" uniform pill accessibility={{ label: `Close ${name}` }} onPress={onClose}>
          <Glyph icon={IconCrossSmall} size={ICON_SIZE} color={palette.sub} />
        </Button>
      </HoverTip>
    </div>
  );
}

export function ActivityLoading({ label }: { label: string }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div
      role="status"
      aria-label={label}
      style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <div className="pg-skeleton" style={{ width: 160, height: 16, borderRadius: 8, backgroundColor: palette.border }} />
    </div>
  );
}

export function AudioBlockedPill({ onPress }: { onPress: () => void }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 45 }}>
      <Button
        size="sm"
        variant="primary"
        pill
        iconStart={<Glyph icon={IconVolumeFull} size={ICON_SIZE} color={palette.bg} />}
        label="Click to hear everyone"
        onPress={onPress}
      />
    </div>
  );
}

export function NoticeToast({ text }: { text: string }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div
      role="status"
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 96,
        transform: 'translateX(-50%)',
        zIndex: 45,
        maxWidth: 'calc(100% - 32px)',
        padding: '8px 14px',
        borderRadius: 12,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        pointerEvents: 'none',
      }}
    >
      <Text text={text} size="2xs" color="danger" />
    </div>
  );
}

export function LeftScreen({ onRejoin }: { onRejoin: () => void }): React.ReactElement {
  const palette = useKitPalette();
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        backgroundColor: palette.bg,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, textAlign: 'center', maxWidth: 360 }}>
        <Text text="You left the room" size="xl" fontWeight="semibold" color="link" />
        <Text text="Your camera and microphone are off. Everyone else can keep going." size="xs" color="secondary" />
        <Button size="md" variant="primary" pill label="Rejoin" onPress={onRejoin} />
      </div>
    </div>
  );
}

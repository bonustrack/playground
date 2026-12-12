import { IconCheckmark1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconCheckmark1';
import { Glyph } from '@stage-labs/kit/react-native/glyph';

export function Icon({ size = 22, color }: { name: 'check'; size?: number; color: string }): React.ReactElement {
  return <Glyph icon={IconCheckmark1} size={size} color={color} />;
}

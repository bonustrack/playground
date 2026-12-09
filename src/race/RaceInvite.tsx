import { IconFlag1 } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconFlag1';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { useEffect, useState } from 'react';
import type { RaceRecord } from '../board';
import { ICON_SIZE } from '../ui';

const RACE_INVITE_LIMIT_S = 180;
const CHECK_EVERY_MS = 5000;

export interface RaceInviteProps {
  race: RaceRecord;
  hostName: string;
  onJoin: () => void;
}

export function RaceInvite({ race, hostName, onJoin }: RaceInviteProps): React.ReactElement | null {
  const palette = useKitPalette();
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    const ticking = setInterval(() => {
      setNow(performance.now());
    }, CHECK_EVERY_MS);
    return () => {
      clearInterval(ticking);
    };
  }, []);

  const runningFor = (now - (race.startsAt ?? now)) / 1000;
  if (race.phase === 'running' && runningFor > RACE_INVITE_LIMIT_S) return null;
  const text = race.phase === 'lobby' ? `${hostName} opened an obstacle race` : 'An obstacle race is on';

  return (
    <div
      role="status"
      style={{ position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 31, maxWidth: 'calc(100% - 32px)' }}
    >
      <Row
        align="center"
        gap={10}
        padding={{ x: 12, y: 6 }}
        style={{ backgroundColor: palette.bg, borderColor: palette.border, borderWidth: 1, borderRadius: 999 }}
      >
        <Glyph icon={IconFlag1} size={ICON_SIZE} color={palette.link} />
        <Text text={text} size="2xs" fontWeight="medium" color="link" truncate style={{ flexShrink: 1 }} />
        <Button size="sm" variant="primary" pill label="Join" accessibility={{ label: 'Join the obstacle race' }} onPress={onJoin} />
      </Row>
    </div>
  );
}

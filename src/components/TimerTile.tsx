import { translate, useLanguage } from '../language';
import { IconArrowRotateCounterClockwise } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconArrowRotateCounterClockwise';
import { IconMinusMedium } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconMinusMedium';
import { IconPause } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPause';
import { IconPlay } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlay';
import { IconPlusMedium } from '@central-icons-react-native/round-outlined-radius-1-stroke-2/IconPlusMedium';
import { Button } from '@stage-labs/kit/react-native/button';
import { Glyph } from '@stage-labs/kit/react-native/glyph';
import { Row } from '@stage-labs/kit/react-native/row';
import { useKitPalette, useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';
import { MAX_TIMER_SECONDS, timerRemainingNow, type TimerItem } from '../board';
import { playTimerSound } from '../sound';
import { ICON_SIZE } from '../ui';
import { HoverTip } from './Tips';

const TICK_MS = 250;
const STEP_SECONDS = 60;

export interface TimerTileProps {
  item: TimerItem;
  onSetTimer: (itemId: string, time: { running?: boolean; remaining?: number; duration?: number }) => void;
}

function clockText(seconds: number): string {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function TimerTile({ item, onSetTimer }: TimerTileProps): React.ReactElement {
  useLanguage();
  const palette = useKitPalette();
  const scheme = useKitScheme();
  const [, setTick] = useState(0);
  const sawItRunning = useRef(false);
  const remaining = timerRemainingNow(item);
  const finished = item.running && remaining === 0;

  useEffect(() => {
    if (!item.running) return;
    const ticking = setInterval(() => {
      setTick((current) => current + 1);
    }, TICK_MS);
    return () => {
      clearInterval(ticking);
    };
  }, [item.running, item.timeRev]);

  useEffect(() => {
    if (item.running && !finished) sawItRunning.current = true;
    if (!finished || !sawItRunning.current) return;
    sawItRunning.current = false;
    playTimerSound();
  }, [finished, item.running]);

  const addSeconds = (delta: number): void => {
    const next = Math.min(MAX_TIMER_SECONDS, Math.max(0, Math.round(remaining) + delta));
    onSetTimer(item.id, { remaining: next, duration: item.running ? item.duration : next });
  };

  return (
    <div
      aria-label={translate('Timer, {0} left', clockText(remaining))}
      className={finished ? 'pg-timer-finished' : undefined}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        borderRadius: 20,
        border: `1px solid ${finished ? palette.danger : palette.border}`,
        backgroundColor: palette.bg,
      }}
    >
      <div
        style={{
          fontFamily: fontName.head,
          fontSize: 48,
          lineHeight: '48px',
          fontVariantNumeric: 'tabular-nums',
          color: finished ? palette.danger : palette.link,
        }}
      >
        {clockText(remaining)}
      </div>
      <div
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onDoubleClick={(event) => {
          event.stopPropagation();
        }}
      >
        <Row align="center" gap={2}>
          <HoverTip label={translate('One minute less')}>
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: translate('One minute less') }}
              onPress={() => {
                addSeconds(-STEP_SECONDS);
              }}
            >
              <Glyph icon={IconMinusMedium} size={ICON_SIZE} color={palette.link} />
            </Button>
          </HoverTip>
          <HoverTip label={item.running ? translate('Pause') : translate('Start')}>
            <Button
              size="sm"
              variant="primary"
              uniform
              pill
              accessibility={{ label: item.running ? translate('Pause the timer') : translate('Start the timer') }}
              onPress={() => {
                onSetTimer(item.id, { running: !item.running, remaining: finished || remaining === 0 ? item.duration : remaining });
              }}
            >
              <Glyph icon={item.running ? IconPause : IconPlay} size={ICON_SIZE} color={scheme === 'dark' ? '#000000' : '#ffffff'} />
            </Button>
          </HoverTip>
          <HoverTip label={translate('One minute more')}>
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: translate('One minute more') }}
              onPress={() => {
                addSeconds(STEP_SECONDS);
              }}
            >
              <Glyph icon={IconPlusMedium} size={ICON_SIZE} color={palette.link} />
            </Button>
          </HoverTip>
          <HoverTip label={translate('Reset')}>
            <Button
              size="sm"
              variant="ghost"
              color="secondary"
              uniform
              pill
              accessibility={{ label: translate('Reset the timer') }}
              onPress={() => {
                onSetTimer(item.id, { running: false, remaining: item.duration });
              }}
            >
              <Glyph icon={IconArrowRotateCounterClockwise} size={ICON_SIZE} color={palette.link} />
            </Button>
          </HoverTip>
        </Row>
      </div>
    </div>
  );
}

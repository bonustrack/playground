import { useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { accessibilityProps, weightStyle, type A2uiCommonProps } from '@stage-labs/kit/react-native/a2ui-props';
import { useKitScheme } from '@stage-labs/kit/react-native/theme-context';
import { schemePalette } from '@stage-labs/kit/tokens';

export interface SpinnerProps extends A2uiCommonProps {
  size?: number;
  color?: string;
}

const TURN_MS = 500;

const webSpin = StyleSheet.create({
  spin: {
    animationKeyframes: [{ '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } }],
    animationDuration: `${TURN_MS}ms`,
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
  } as ViewStyle,
});

function SpinnerRing({ size, color, gradientId }: { size: number; color: string; gradientId: string }): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id={gradientId} x1="28.154%" y1="63.74%" x2="74.629%" y2="17.783%">
          <Stop stopColor={color} offset="0%" />
          <Stop stopColor={color} stopOpacity="0" offset="70%" />
        </LinearGradient>
      </Defs>
      <G transform="translate(2)" fill="none" fillRule="evenodd">
        <Circle stroke={`url(#${gradientId})`} strokeWidth={4} strokeLinecap="butt" cx={10} cy={12} r={10} />
        <Path d="M10 2C4.477 2 0 6.477 0 12" stroke={color} strokeWidth={4} strokeLinecap="butt" />
        <Rect x={8} y={0} width={4} height={4} rx={0} fill={color} />
      </G>
    </Svg>
  );
}

export function Spinner(props: SpinnerProps): React.ReactElement {
  const head = schemePalette(useKitScheme() === 'dark').head;
  const { size = 24, color = head, weight, accessibility } = props;
  const [gradientId] = useState(() => `kitSpin${Math.random().toString(36).slice(2, 8)}`);
  const a11y = accessibilityProps(accessibility);
  const box = { width: size, height: size, ...weightStyle(weight) };
  return (
    <View {...a11y} style={[box, webSpin.spin]}>
      <SpinnerRing size={size} color={color} gradientId={gradientId} />
    </View>
  );
}

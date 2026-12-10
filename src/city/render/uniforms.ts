import { Color, Vector3 } from 'three';

export const shared = {
  uNight: { value: 0 },
  uDaylight: { value: 1 },
  uTime: { value: 0 },
  uSunDir: { value: new Vector3(1, 1, 0.5).normalize() },
  uWindowGlow: { value: new Color('#ffcf8a') },
};

export function resetShared(): void {
  shared.uNight.value = 0;
  shared.uDaylight.value = 1;
  shared.uTime.value = 0;
}

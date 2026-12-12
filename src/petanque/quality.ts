export const qualities = ['Performance', 'Balanced', 'Native', 'Ultra'] as const;
export type Quality = (typeof qualities)[number];

export function preferredQuality(): Quality {
  const phone = window.matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
  try {
    const stored = localStorage.getItem('petanque.quality');
    return qualities.find((q) => q === stored) ?? (phone ? 'Performance' : 'Balanced');
  } catch {
    return phone ? 'Performance' : 'Balanced';
  }
}

export function saveQuality(next: Quality): void {
  try {
    localStorage.setItem('petanque.quality', next);
  } catch {
    return;
  }
}

export type FrameRate = 30 | 60;

export function preferredFrameRate(): FrameRate {
  try {
    return localStorage.getItem('petanque.fps') === '60' ? 60 : 30;
  } catch {
    return 30;
  }
}

export function saveFrameRate(rate: FrameRate): void {
  try {
    localStorage.setItem('petanque.fps', String(rate));
  } catch {
    return;
  }
}

export function createFrameClock() {
  let period = 0;
  let deadline = 0;
  let previous = 0;
  return (now: number, fast: boolean): number => {
    const step = 1000 / (fast ? 60 : 30);
    if (period !== step || now - previous > 250 || now < previous) {
      period = step;
      deadline = now;
      previous = now - period;
    }
    if (now + 1 < deadline) return 0;
    const elapsed = now - previous;
    previous = now;
    deadline = (now - deadline > period * (fast ? 0.9 : 0.4) || Math.abs(elapsed - period) < 0.25 ? now : deadline) + period;
    return elapsed;
  };
}

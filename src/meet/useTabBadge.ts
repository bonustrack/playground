import { translate } from '../language';
import { fontName } from '@stage-labs/kit/tokens';
import { useEffect, useRef, useState } from 'react';

const SIZE = 64;
const ARROW = 'M5 4.5C4.5 3.6 5.5 2.7 6.4 3.1L26.5 11.4C27.5 11.8 27.4 13.3 26.3 13.5L17.2 15.6L13.6 24.4C13.2 25.4 11.7 25.3 11.4 24.2L5 4.5Z';
const ARROW_COLOR = '#EB6834';
const COUNT_COLOR = '#17171a';
const JOIN_COLOR = '#16a34a';
const TITLE = 'Playground';

interface Person {
  id: string;
  name: string;
}

interface TabBadgeOptions {
  people: readonly Person[];
  inCall: boolean;
  active: boolean;
}

function drawIcon(count: number, fresh: boolean): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.save();
  context.translate(-4, -2);
  context.scale(2, 2);
  context.fillStyle = ARROW_COLOR;
  context.fill(new Path2D(ARROW));
  context.restore();
  const label = count > 99 ? '99+' : String(count);
  const radius = label.length > 1 ? 20 : 18;
  const cx = SIZE - radius - 1;
  const cy = SIZE - radius - 1;
  context.beginPath();
  context.arc(cx, cy, radius + 2, 0, Math.PI * 2);
  context.fillStyle = '#ffffff';
  context.fill();
  context.beginPath();
  context.arc(cx, cy, radius, 0, Math.PI * 2);
  context.fillStyle = fresh ? JOIN_COLOR : COUNT_COLOR;
  context.fill();
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `${label.length > 2 ? 18 : label.length > 1 ? 24 : 30}px ${fontName.head}, system-ui, sans-serif`;
  context.fillText(label, cx, cy + 2);
  return canvas.toDataURL('image/png');
}

function joinedTitle(names: readonly string[]): string {
  const [first, second] = names;
  if (!first) return TITLE;
  if (names.length === 1) return translate('{0} joined · {1}', first, TITLE);
  if (names.length === 2 && second) return translate('{0} and {1} joined · {2}', first, second, TITLE);
  return translate('{0} and {1} others joined · {2}', first, names.length - 1, TITLE);
}

export function useTabBadge({ people, inCall, active }: TabBadgeOptions): void {
  const latest = useRef(people);
  const [away, setAway] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    latest.current = people;
  }, [people]);

  useEffect(() => {
    const update = (): void => {
      setAway(document.hidden ? new Set(latest.current.map((person) => person.id)) : null);
    };
    const back = (): void => {
      setAway(null);
    };
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', back);
    };
  }, []);

  const others = people.length;
  const count = active && others > 0 ? others + (inCall ? 1 : 0) : 0;
  const names = away ? people.filter((person) => !away.has(person.id)).map((person) => person.name) : [];
  const fresh = count > 0 && names.length > 0;

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) return;
    const original = { href: link.href, type: link.type };
    const icon = count > 0 ? drawIcon(count, fresh) : null;
    if (icon) {
      link.type = 'image/png';
      link.href = icon;
    }
    return () => {
      link.type = original.type;
      link.href = original.href;
    };
  }, [count, fresh]);

  const title = fresh ? joinedTitle(names) : TITLE;
  useEffect(() => {
    document.title = title;
  }, [title]);
}

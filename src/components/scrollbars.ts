const SCROLLER = '.pg-scroll';
const ON = 'pg-scroll-on';

function scrollerOf(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>(SCROLLER) : null;
}

function show(scroller: HTMLElement, on: boolean): void {
  if (scroller.classList.contains(ON) === on) return;
  scroller.classList.toggle(ON, on);
  const overflow = scroller.style.overflowY;
  scroller.style.overflowY = 'hidden';
  void scroller.offsetWidth;
  scroller.style.overflowY = overflow;
}

export function installScrollbars(): void {
  document.addEventListener(
    'pointerover',
    (event) => {
      const scroller = scrollerOf(event.target);
      if (scroller) show(scroller, true);
    },
    true,
  );
  document.addEventListener(
    'pointerout',
    (event) => {
      const scroller = scrollerOf(event.target);
      if (!scroller) return;
      const next = event.relatedTarget;
      if (next instanceof Node && scroller.contains(next)) return;
      show(scroller, false);
    },
    true,
  );
}

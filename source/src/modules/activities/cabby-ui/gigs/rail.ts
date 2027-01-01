import type { Child, Kit } from '../../../hud/phone-os/api.ts';

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function reveal(rail: HTMLElement, el: HTMLElement, edge = 16, smooth = true) {
  const a = el.offsetLeft - edge, b = el.offsetLeft + el.offsetWidth + edge;
  const to = a < rail.scrollLeft ? a : b > rail.scrollLeft + rail.clientWidth ? b - rail.clientWidth : rail.scrollLeft;
  if (Math.abs(to - rail.scrollLeft) > 1) rail.scrollTo({ left: Math.max(0, to), behavior: smooth && !still() ? 'smooth' : 'auto' });
}

export function rail(ui: Kit, cls: string, kids: Child[], o: { at: number; moved(x: number): void; wheel?: boolean }): HTMLElement {
  const e = ui.div(`gb-rail ${cls}`, ...kids);
  e.addEventListener('scroll', () => { if (e.isConnected) o.moved(e.scrollLeft); }, { passive: true });
  if (o.wheel) e.addEventListener('wheel', (ev) => {
    if (Math.abs(ev.deltaX) >= Math.abs(ev.deltaY)) return;
    const max = e.scrollWidth - e.clientWidth;
    if (max <= 0 || (ev.deltaY < 0 ? e.scrollLeft <= 0 : e.scrollLeft >= max - 1)) return;
    ev.preventDefault(); e.scrollLeft += ev.deltaY;
  }, { passive: false });

  let from = 0, start = 0, down = false, dragged = false;
  const scale = () => e.getBoundingClientRect().width / (e.offsetWidth || 1) || 1;
  const move = (ev: PointerEvent) => {
    const dx = (ev.clientX - from) / scale();
    if (!dragged && Math.abs(dx) < 6) return;
    dragged = true; e.classList.add('gb-drag'); e.scrollLeft = start - dx;
  };
  const up = () => {
    down = false; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    e.classList.remove('gb-drag');
  };
  e.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType !== 'mouse' || ev.button !== 0 || down) return;
    down = true; dragged = false; from = ev.clientX; start = e.scrollLeft;
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  e.addEventListener('click', (ev) => { if (dragged) { dragged = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
  if (o.at) queueMicrotask(() => { e.scrollLeft = o.at; });
  return e;
}

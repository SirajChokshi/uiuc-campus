import type { MenuItem, MenuOptions } from './api.ts';
import type { Screen } from './app.ts';
import { button, h, hint, text, type Nav } from './dom.ts';

const STEP = Math.PI / 4, SPIN = 2.6, DRAG = 0.012, SLOP = 5, WAIT = 0.25;
const SIDE: Record<string, number> = { ArrowLeft: -1, KeyA: -1, PadLB: -1, ArrowRight: 1, KeyD: 1, PadRB: 1 };

export function extendMenu(s: Screen, nav: Nav, panel: HTMLElement, list: MenuItem[], o: MenuOptions, leave: () => void) {
  const { key, onShow } = s, el = s.el;
  let seen = -1, dragged = false;
  const held = new Map<string, number>();
  const report = () => {
    if (nav.index === seen) return;
    seen = nav.index;
    const it = list[seen];
    if (it && !it.disabled) o.focus?.(it);
  };
  const back = o.back && (() => { o.back!(); leave(); });
  if (back) s.back = back;

  s.onShow = () => { onShow?.(); seen = nav.index; };
  s.frame = (dt) => {
    report();
    for (const [c, t] of held) { held.set(c, t + dt); if (t >= WAIT) o.turn?.(SIDE[c] * SPIN * dt); }
  };
  s.key = (c, r, e) => {
    if (back && c === 'Backspace') { if (!r) back(); return true; }
    if (o.turn && SIDE[c]) {
      if (!r) { held.set(c, 0); o.turn(SIDE[c] * STEP); }
      return true;
    }
    const done = key?.(c, r, e) ?? false;
    if (el.isConnected) report();
    return done;
  };
  s.keyUp = (c) => { held.delete(c); };
  nav.el.addEventListener('pointermove', report);

  const turn = o.turn;
  if (!turn) return;
  const arrow = (d: number) => {
    const b = button('gc-iconbtn', () => turn(d * STEP), d < 0 ? '‹' : '›');
    b.setAttribute('aria-label', d < 0 ? 'Turn left' : 'Turn right');
    return b;
  };
  panel.querySelector('.gc-head h2')?.after(h('span', 'gc-stepper', arrow(-1), text('span', 'gc-row-detail', 'Turn'), arrow(1)));
  panel.querySelector('.gc-foot')?.firstElementChild?.after(hint(['←', '→'], 'Turn'));

  el.style.cursor = 'grab'; el.style.touchAction = 'none'; panel.style.cursor = 'auto';
  let from = 0, last = 0, down = false;
  el.addEventListener('pointerdown', (e) => {
    dragged = false;
    if (e.target !== el || e.button !== 0) return;
    down = true; from = last = e.clientX;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!down || (!dragged && Math.abs(e.clientX - from) < SLOP)) return;
    dragged = true; el.style.cursor = 'grabbing';
    turn((e.clientX - last) * DRAG); last = e.clientX;
  });
  const up = () => { down = false; el.style.cursor = 'grab'; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('click', (e) => { if (dragged) { dragged = false; e.stopImmediatePropagation(); } }, true);
}

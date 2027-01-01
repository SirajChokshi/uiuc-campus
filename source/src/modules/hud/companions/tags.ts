import type { Ctx } from '../../../core/types.ts';
import { companions, tagOf, type Companion } from '../../activities/companions/api.ts';
import { watchOthers } from '../../activities/companions/others.ts';
import { Board, type Tag } from './board.ts';
import { Icons } from './icons.ts';
import type { Box } from './layout.ts';
import { Others } from './others.ts';
import { Panels } from './panels.ts';

export const CSS = `
.gc-companions { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.gc-company-tag { position: absolute; left: 0; top: 0; box-sizing: border-box; display: flex; align-items: center; gap: .45em; width: max-content; max-width: min(26em, calc(100% - 16px)); padding: .3em .75em .3em .55em; border: 1px solid rgba(255, 255, 255, .55); border-radius: 1em; background: rgba(10, 14, 22, .9); box-shadow: 0 0 0 1px rgba(0, 0, 0, .6), 0 2px 6px rgba(0, 0, 0, .45); color: #fff; font: 600 max(12px, 1.05em)/1.25 "GC Sans", system-ui, sans-serif; letter-spacing: .01em; white-space: nowrap; will-change: transform; }
.gc-company-tag.off { visibility: hidden; }
.gc-arriving .gc-companions, .gc-hud.gc-busted .gc-companions { opacity: 0; }
.gc-company-tag i { flex: none; width: .55em; height: .55em; border-radius: 50%; background: #5ee38f; box-shadow: 0 0 0 1px rgba(0, 0, 0, .5); }
.gc-company-tag.waits i { background: #ffc247; border-radius: .12em; rotate: 45deg; }
.gc-company-tag span { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #e6edf7; }
.gc-company-tag b { color: #ffd27a; font-weight: 700; }
.gc-company-tag::after { content: ''; position: absolute; left: var(--tip, 50%); bottom: -6px; margin-left: -6px; border: 6px solid transparent; border-bottom: 0; border-top-color: rgba(10, 14, 22, .95); }
.gc-company-tag.moved::after { display: none; }
.gc-companions.night .gc-company-tag { border-color: rgba(255, 255, 255, .8); background: rgba(14, 19, 30, .95); }
`;

interface Drawn extends Tag { el: HTMLElement; words: HTMLElement; x0: number; y0: number; tip: number; on: boolean; moved: boolean; waits: boolean; dirty: boolean }

const draw = (root: HTMLElement, c: Companion): Drawn => {
  const el = document.createElement('div'), dot = document.createElement('i'), words = document.createElement('span');
  el.className = 'gc-company-tag off';
  el.style.transform = 'translate(0px, 0px)';
  el.append(dot, words);
  root.append(el);
  return { c, el, words, name: '', role: '', with: false, ax: 0, ay: 0, d: 0, wx: 0, wz: 0, shown: false, hidden: false, look: 0, bad: false, frame: 0,
    x: 0, y: 0, w: 0, h: 0, was: 0, placed: false, x0: 0, y0: 0, tip: -1, on: false, moved: false, waits: false, dirty: true };
};

function word(t: Drawn) {
  t.name = t.c.name; t.role = t.c.role;
  const b = document.createElement('b');
  b.textContent = t.name;
  t.words.replaceChildren(b, tagOf(t.c).slice(t.name.length));
  t.dirty = true;
}

const hide = (t: Drawn) => { if (t.on) { t.on = false; t.el.classList.add('off'); } };

export function companionTags(ctx: Ctx, hud: HTMLElement, menu: () => boolean) {
  const pins = hud.querySelector('.gc-pins') ?? hud;
  let root: HTMLElement | null = null, board: Board | null = null, others: Others | null = null, night = false, stale = false, scale = '';
  const taken: Box[] = [], icons = new Icons();
  let panels: Panels | null = null, k = 1, ox = 0, oy = 0, look = 0;
  const build = () => {
    if (!document.getElementById('gc-company-css')) { const s = document.createElement('style'); s.id = 'gc-company-css'; s.textContent = CSS; document.head.append(s); }
    const r = (root = document.createElement('div'));
    r.className = 'gc-companions';
    r.setAttribute('data-clear-skip', '');
    if (pins === hud) hud.prepend(r); else pins.before(r);
    others = new Others(ctx.ui ?? hud, pins, r);
    panels = new Panels(hud);
    board = new Board(ctx, (c) => draw(r, c), (t) => word(t as Drawn), (t) => (t as Drawn).el.remove());
    addEventListener('resize', () => { stale = true; });
    void document.fonts?.ready.then(() => { stale = true; });
  };
  const empty = () => { for (const _ of companions()) return false; return true; };

  return (dt: number) => {
    watchOthers(ctx, dt);
    if (!board) { if (empty()) return; build(); }
    const B = board!, R = root!, O = others!;
    if (empty() && !B.tags.size) return;
    if (hud.hidden || menu() || ctx.state.paused || ctx.input.blocked || ctx.services.player?.dead || ctx.services.portals?.active) {
      B.rest(dt);
      for (const t of B.tags.values()) hide(t as Drawn);
      return;
    }
    O.look(dt);
    if (O.menu) { B.rest(dt); for (const t of B.tags.values()) hide(t as Drawn); return; }
    const now = `${hud.parentElement?.style.cssText}${hud.style.cssText}`;
    if (now !== scale) { scale = now; stale = true; panels!.stale(); }
    if (stale || (look -= dt) <= 0) {
      look = 0.5;
      const q = R.getBoundingClientRect(), was = k;
      k = q.width > 0 && R.offsetWidth > 0 ? q.width / R.offsetWidth : 1;
      ox = q.left; oy = q.top;
      if (Math.abs(was - k) > 0.001) stale = true;
    }
    icons.watch(ctx);
    ctx.camera.updateMatrixWorld();
    O.k = k;
    panels!.look(dt);
    const n = icons.read(ctx.camera.matrixWorldInverse.elements, ctx.camera.projectionMatrix.elements, innerWidth, innerHeight, taken, panels!.read(taken, O.read(taken, 0)));
    B.update(dt, innerWidth, innerHeight, taken, n);
    let again = false;
    for (const t of B.tags.values() as Iterable<Drawn>) {
      if (!t.dirty && !stale) continue;
      const q = t.el.getBoundingClientRect();
      t.w = q.width; t.h = q.height + 6 * k;
      t.dirty = !t.w; t.x0 = t.y0 = t.tip = NaN; again = true;
    }
    stale = false;
    if (again) B.update(0, innerWidth, innerHeight, taken, n);
    const dark = (ctx.services.env?.night ?? 0) > 0.5;
    if (dark !== night) { night = dark; R.classList.toggle('night', dark); }
    for (const t of B.tags.values() as Iterable<Drawn>) {
      if (!t.shown) { hide(t); continue; }
      if (!t.on) { t.on = true; t.el.classList.remove('off'); }
      const x = Math.round(t.x), y = Math.round(t.y);
      if (x !== t.x0 || y !== t.y0) { t.x0 = x; t.y0 = y; t.el.style.transform = `translate(${(x - ox) / k}px, ${(y - oy) / k}px)`; }
      const moved = t.was !== 0;
      if (moved !== t.moved) { t.moved = moved; t.el.classList.toggle('moved', moved); }
      const tip = Math.round(Math.max(14, Math.min(t.w / k - 14, (t.ax - t.x) / k)));
      if (!moved && tip !== t.tip) { t.tip = tip; t.el.style.setProperty('--tip', `${tip}px`); }
      if (t.waits === t.with) { t.waits = !t.with; t.el.classList.toggle('waits', t.waits); }
    }
  };
}

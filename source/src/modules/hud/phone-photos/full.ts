import { hint } from '../dom.ts';
import type { AppHost, Control } from '../phone-os/api.ts';
import { activate, Focus } from '../phone-os/focus.ts';
import { anim, motion } from '../phone-os/motion.ts';
import { clampPan, dayLabel, fit, nextZoom, placeOf, ZOOMS, type Walk } from './model.ts';
import { G, setTool, tool, type Env } from './shared.ts';
import { saveOut } from './share.ts';
import { Stage, Strip } from './stage.ts';

export class FullView {
  readonly el: HTMLElement;
  private env: Env;
  private app: AppHost;
  private walk: Walk;
  private stage: Stage;
  private strip: Strip;
  private nav: Focus;
  private title: HTMLElement;
  private sub: HTMLElement;
  private fav: HTMLElement;
  private zin: HTMLElement;
  private zout: HTMLElement;
  private prev: HTMLElement;
  private next: HTMLElement;
  private bar: HTMLElement;
  private note: HTMLElement;
  private noteLeft = 0;
  private z = 1;
  private x = 0;
  private y = 0;
  private from: () => DOMRect | null;
  private done: () => void;
  private gone = false;

  constructor(env: Env, app: AppHost, walk: Walk, host: HTMLElement, from: () => DOMRect | null, done: () => void, favorite: () => void) {
    this.env = env; this.app = app; this.walk = walk; this.from = from; this.done = done;
    const { ui } = app;
    this.stage = new Stage(ui, env.images, walk, {
      moved: () => { this.reset(); this.paint(); },
      panning: () => this.z > 1,
      pan: (dx, dy) => this.pan(this.x + dx, this.y + dy, false),
    }, 40);
    this.stage.el.addEventListener('dblclick', () => this.zoom(this.z > 1 ? 1 : 2.5));
    this.stage.el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.max(1, Math.min(ZOOMS[ZOOMS.length - 1], this.z * Math.exp(-e.deltaY * 0.004)))); }, { passive: false });
    this.strip = new Strip(ui, env.images, walk, (i) => this.go(i), 34, 48);
    this.title = ui.div('photos-full-title'); this.sub = ui.div('photos-full-sub');
    this.fav = tool(ui, 'heart', 'Favorite', favorite, 'fav');
    this.zout = tool(ui, G.zoomOut, 'Zoom out', () => this.zoom(nextZoom(this.z, -1)), 'zout');
    this.zin = tool(ui, G.zoomIn, 'Zoom in', () => this.zoom(nextZoom(this.z, 1)), 'zin');
    const save = tool(ui, G.save, 'Save to computer', () => { const p = walk.photo; if (p) void saveOut(env, p, (t) => this.say(t)); }, 'save');
    const shut = tool(ui, G.shrink, 'Exit full screen', () => this.close(), 'shut');
    this.bar = ui.div('photos-full-bar', this.zout, this.zin, ui.div('photos-full-rule'), this.fav, save, shut);
    this.prev = tool(ui, 'chevron-left', 'Previous photo', () => this.go(walk.index - 1), 'prev', 'photos-arrow l');
    this.next = tool(ui, 'chevron', 'Next photo', () => this.go(walk.index + 1), 'next', 'photos-arrow r');
    this.note = ui.div('photos-full-note'); this.note.hidden = true;
    const keys = ui.div('photos-full-keys', hint('←→', 'Browse'), hint('E', 'Favorite', ['X']), hint(['−', '+'], 'Zoom', ['LT', 'RT']), hint('↑', 'More', ['D-pad']), hint('Esc', 'Close'));
    this.el = ui.div('photos-full ph-theme', ui.div('photos-full-ground'), this.stage.el,
      ui.div('photos-full-top', ui.div('photos-full-cap', this.title, this.sub), this.bar),
      this.prev, this.next, this.note, ui.div('photos-full-foot', this.strip.el, keys));
    this.el.dataset.look = 'dark';
    this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-label', 'Photo');
    this.el.addEventListener('click', (e) => e.stopPropagation());
    this.el.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) this.el.classList.remove('ph-keys'); });
    this.nav = new Focus(this.bar);
    host.append(this.el);
    this.paint();
    anim(this.el.firstElementChild!, [{ opacity: 0 }, { opacity: 1 }], 260, 'ease-out');
    for (const c of [...this.el.children].slice(2)) anim(c, [{ opacity: 0 }, { opacity: 1 }], 320, 'ease-out');
    const t = this.flip();
    if (t) anim(this.stage.el, [{ transform: t, opacity: 0.4 }, { transform: 'none', opacity: 1 }], 380);
  }

  private flip() {
    const a = this.from(), p = this.walk.photo, b = this.stage.el.getBoundingClientRect();
    if (motion.still || !a || !p || !b.width) return '';
    const k = b.width / (this.stage.el.offsetWidth || 1), big = fit(p.w, p.h, b.width, b.height), small = fit(p.w, p.h, a.width, a.height);
    const dx = (a.left + a.width / 2 - b.left - b.width / 2) / k, dy = (a.top + a.height / 2 - b.top - b.height / 2) / k;
    return `translate(${dx}px, ${dy}px) scale(${small.w / big.w})`;
  }

  paint() {
    const p = this.walk.photo;
    if (!p) return;
    this.stage.paint(); this.strip.paint();
    this.title.textContent = placeOf(p);
    this.sub.textContent = `${dayLabel(p.taken, Date.now())} · ${this.app.phone.fmt.clock(p.hour)}   ·   ${this.walk.index + 1} of ${this.walk.length}`;
    setTool(this.app.ui, this.fav, p.favorite ? 'heart-fill' : 'heart', p.favorite ? 'Unfavorite' : 'Favorite', p.favorite);
    this.prev.hidden = !this.walk.at(-1); this.next.hidden = !this.walk.at(1);
    this.el.classList.toggle('one', this.walk.length < 2);
    this.apply(false);
  }
  pop() { anim(this.fav.firstElementChild!, [{ transform: 'scale(0.6)' }, { transform: 'scale(1.3)' }, { transform: 'none' }], 320); }

  private go(i: number) {
    const d = i - this.walk.index;
    if (!d) return;
    if (!this.walk.go(i)) { this.stage.bump(d); return; }
    this.app.phone.sound('move');
    this.reset(); this.paint();
  }
  private reset() {
    const img = this.el.querySelectorAll<HTMLElement>('.photos-slide img').forEach((i) => { i.style.transform = ''; i.style.transition = ''; });
    this.z = 1; this.x = this.y = 0;
  }
  private zoom(z: number) {
    if (z < 1.02) z = 1;
    const r = z / this.z;
    this.z = z; this.pan(this.x * r, this.y * r, true);
  }
  private pan(x: number, y: number, ease: boolean) {
    const p = this.walk.photo, bw = this.stage.el.clientWidth, bh = this.stage.el.clientHeight;
    if (!p) return;
    const s = fit(p.w, p.h, bw, bh);
    this.x = clampPan(x, s.w, bw, this.z); this.y = clampPan(y, s.h, bh, this.z);
    this.apply(ease);
  }
  private apply(ease: boolean) {
    const img = this.stage.current?.firstElementChild as HTMLElement | undefined;
    if (img) {
      img.style.transition = ease && !motion.still ? 'transform 0.24s cubic-bezier(0.32, 0.72, 0, 1)' : 'none';
      img.style.transform = this.z > 1 ? `translate(${this.x}px, ${this.y}px) scale(${this.z})` : '';
    }
    this.el.classList.toggle('zoomed', this.z > 1);
    this.zout.classList.toggle('dim', this.z <= 1);
    this.zin.classList.toggle('dim', this.z >= ZOOMS[ZOOMS.length - 1]);
  }

  private say(t: string) {
    if (this.gone) return;
    this.note.textContent = t; this.note.hidden = false; this.noteLeft = 2.2;
    anim(this.note, [{ opacity: 0, transform: 'translate(-50%, -8px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], 240);
  }
  frame(dt: number) { if (this.noteLeft > 0 && (this.noteLeft -= dt) <= 0) this.note.hidden = true; }

  control(c: Control, repeat: boolean, favorite: () => void) {
    this.el.classList.add('ph-keys');
    const inBar = !!this.nav.el, step = 90;
    switch (c) {
      case 'left': case 'right': {
        const d = c === 'left' ? -1 : 1;
        if (inBar) this.nav.move(c); else if (this.z > 1) this.pan(this.x - d * step, this.y, true); else this.go(this.walk.index + d);
        return;
      }
      case 'up': case 'down':
        if (this.z > 1 && !inBar) this.pan(this.x, this.y + (c === 'up' ? step : -step), true);
        else if (c === 'up' && !inBar) { this.nav.set(this.fav, false); this.app.phone.sound('move'); }
        else if (c === 'down') this.nav.set(null);
        return;
      case 'prev': case 'next': this.go(this.walk.index + (c === 'prev' ? -1 : 1)); return;
      case 'zoomIn': case 'zoomOut': this.zoom(nextZoom(this.z, c === 'zoomIn' ? 1 : -1)); return;
      case 'alt': if (!repeat) favorite(); return;
      case 'alt2': if (!repeat) this.zoom(this.z > 1 ? 1 : 2.5); return;
      case 'select': if (!repeat && !activate(this.nav.el)) this.close(); return;
      case 'back': if (!repeat) this.back(); return;
      default: { const never: never = c; return never; }
    }
  }

  back() {
    if (this.nav.el) { this.nav.set(null); return; }
    if (this.z > 1) { this.zoom(1); return; }
    this.app.phone.sound('back');
    this.close();
  }

  close(now = false) {
    if (this.gone) { if (now) this.el.remove(); return; }
    this.gone = true;
    this.strip.end();
    this.done();
    const t = now ? '' : this.flip();
    if (now || motion.still) { this.el.remove(); return; }
    this.el.style.pointerEvents = 'none';
    for (const c of this.el.children) if (c !== this.stage.el) { (c as HTMLElement).style.opacity = '0'; anim(c, [{ opacity: 1 }, { opacity: 0 }], 200, 'ease-out'); }
    anim(this.stage.el, [{ transform: 'none', opacity: 1 }, { transform: t || 'scale(0.96)', opacity: 0 }], 280, undefined, () => this.el.remove());
    this.stage.el.style.opacity = '0';
  }
}

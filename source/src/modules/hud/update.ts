import { back } from '../../core/hillclimb/gpuloss/glrecover-fallback.ts';
import { NoticePace, update } from '../../core/release.ts';
import type { App } from './app.ts';
import { button, cap, device, h, icon, set, show, text, type Nav } from './dom.ts';

const SHOWN = 20;

function keeps(app: App, canSave: boolean, title: boolean) {
  if (title) return 'Reload to get the new version.';
  if (!canSave) return 'Reloads where you stand. Progress is not kept in this session.';
  return app.ctx.services.activities?.objective && !app.ctx.state.flags['activities.intro.resume'] ? 'Reloads here and ends this activity. Progress is kept.' : 'Reloads the game. Progress and position are kept.';
}

export function offerUpdate(app: App, nav: Nav, canSave: boolean, title: boolean) {
  const head = update.ready ? 'Update available' : 'Full graphics available';
  const note = update.ready || !title ? keeps(app, canSave, title) : 'Reload to switch back from compatibility graphics.';
  const go = text('span', 'gc-update-go', 'Reload');
  const el = h('div', 'gc-gfx gc-offer', h('span', 'gc-offer-text', text('span', 'gc-gfx-head', head), text('span', 'gc-gfx-note', note)), go);
  el.setAttribute('aria-label', `${head}. Reload`);
  const beside = nav.el.querySelector<HTMLElement>('.gc-gfx');
  nav.add(el, () => { set(go, 'Reloading…'); if (back.ready) back.reload(); else update.reload(); });
  const place = () => {
    if (!el.isConnected) return removeEventListener('resize', place);
    const c = beside && getComputedStyle(beside);
    el.style.top = el.style.bottom = '';
    if (!c || c.position !== 'absolute' || c.display === 'none') return;
    const off = `${(parseFloat(title ? c.top : c.bottom) || 0) + beside!.offsetHeight + 10}px`;
    if (title) el.style.top = off; else el.style.bottom = off;
  };
  place();
  addEventListener('resize', place);
}

export class UpdateNotice {
  private el: HTMLElement;
  private how = h('div', 'gc-update-how');
  private acts: HTMLElement;
  private app: App;
  private host: HTMLElement;
  private canSave: boolean;
  private left = SHOWN;
  private mode = '';
  private over = true;
  private told = 0;
  private pace = new NoticePace();

  constructor(app: App, host: HTMLElement, canSave: boolean) {
    this.app = app; this.host = host; this.canSave = canSave;
    const go = button('gc-update-go', () => { set(go, 'Reloading…'); update.reload(); }, 'Reload');
    const later = button('gc-update-x', () => this.end(), icon('close'));
    later.setAttribute('aria-label', 'Later'); later.title = 'Later';
    this.acts = h('div', 'gc-update-acts', go, later);
    this.el = h('div', 'gc-update', h('div', '', text('b', '', 'Update available'), this.how), this.acts);
    this.el.setAttribute('role', 'status');
  }

  private end() { this.over = true; this.el.remove(); }

  tick(dt: number, free: boolean, calm: boolean) {
    if (!update.ready) return;
    if (this.over) {
      if (this.told === update.count || !free || !calm || !this.pace.due()) return;
      this.pace.told(); this.told = update.count;
      this.over = false; this.left = SHOWN;
      this.host.before(this.el);
    }
    if (free && calm) this.told = update.count;
    show(this.el, free && calm);
    if (!free || !calm) return;
    if (!this.el.matches(':hover')) this.left -= dt;
    if (this.left <= 0) return this.end();
    const click = !device.pad && !this.app.ctx.input.locked, mode = click ? 'click' : device.pad ? 'pad' : 'key';
    if (mode === this.mode) return;
    this.mode = mode;
    show(this.acts, click);
    if (click) this.how.textContent = this.canSave ? 'Reload and carry on from here.' : 'Reload to get it.';
    else this.how.replaceChildren(cap('pause'), 'Reload from the pause menu');
  }
}

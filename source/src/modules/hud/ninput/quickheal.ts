import { keymap } from '../../../core/keymap.ts';
import { now as live } from '../../../core/keys/prompt.ts';
import { controlsStamp } from '../keys-text/words.ts';
import './quickheal.css';
import type { App } from '../app.ts';
import { cap, device, h, icon, padCap, reachable, show, text } from '../dom.ts';
import { healing, healsCarried, HURT, quickPick } from './quickpick.ts';

const LT = 6;

const padFree = (app: App) => !!app.ctx.input.controls || app.ctx.input.padLayout === 'foot';

export function phoneToPack(app: App) {
  const { ctx } = app, A = ctx.services.activities;
  return !!ctx.input.usingPad && !padFree(app) && ctx.state.health > 0 && ctx.state.health <= HURT && healsCarried(A?.inventory ?? []) > 0;
}

export class QuickHeal {
  readonly el = h('div', 'gc-quickheal');
  private app: App;
  private wait = 0;
  private rest = 0;
  private held = true;
  private sig = '';

  constructor(app: App, bars: HTMLElement) {
    this.app = app;
    this.el.hidden = true;
    bars.after(this.el);
  }

  update(dt: number) {
    const { ctx } = this.app, { input, state, services: S } = ctx, A = S.activities, P = S.player;
    if (!A?.useItem || !P) return;
    const down = input.padHeld(LT), pulled = !input.controls && down && !this.held && input.usingPad && padFree(this.app);
    this.held = down;
    this.rest -= dt;
    const able = dt > 0 && !input.blocked && P.mode !== 'locked' && !P.dead && state.health > 0;
    if (able && this.rest <= 0 && (pulled || input.pressed('heal'))) {
      this.rest = 0.6; this.wait = 0;
      const items = A.inventory ?? [], pick = quickPick(items, state.health, state.stamina);
      if (pick) A.useItem(pick.id);
      else if (!pulled) this.app.toast(!items.some((i) => i.usable) ? 'Your backpack is empty' : state.health > HURT ? 'You don’t need anything from your backpack right now' : 'Nothing in your backpack heals', 2);
    }
    if ((this.wait -= dt) > 0 && dt > 0) return;
    this.wait = 0.25;
    const items = state.health > 0 && state.health <= HURT && !P.dead ? A.inventory ?? [] : [];
    const pick = items.length ? quickPick(items, state.health, 100) : null;
    const via = live.live ? (reachable('heal') ? 'key' : 'phone') : !device.pad ? 'key' : padFree(this.app) ? 'pad' : 'phone';
    const sig = pick && healing(pick) ? `${via}${controlsStamp()}|${keymap.version}|${pick.id}|${healsCarried(items)}` : '';
    if (sig === this.sig) return;
    this.sig = sig;
    show(this.el, !!sig);
    if (!sig || !pick) return;
    const n = healsCarried(items);
    this.el.replaceChildren(via === 'pad' ? padCap('LT') : cap(via === 'key' ? 'heal' : 'phone'), text('span', 'gc-quickheal-name', pick.name), h('span', 'gc-quickheal-n', icon('cross'), `×${n}`));
  }
}

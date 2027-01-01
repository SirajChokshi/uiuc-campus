
import type { Input } from '../../../core/input.ts';
import type { ActivePrompt, Interaction } from '../../../core/interactions.ts';
import type { Router } from '../../../core/keys/router.ts';
import { ACT } from '../../../core/keys/scheme.ts';
import type { DrivenBody } from '../../player/api.ts';
import type { Skater } from '../skater.ts';
import { buttonAt, ownManual, ownMove, sharedTrick, slotAt, type Own } from './moves.ts';

const CODE: Record<Own, string> = { trick: 'Act:skateTrick', grab: 'Act:skateGrab' };
const AFTER = 0.4;
const EARLY = 0.25;

interface Prompts { active: ActivePrompt[]; withheld?: boolean }

export class StrayClicks {
  private clock = 0;
  private until = -1;
  private busy = false;
  private chord = false;

  elsewhere() { this.until = this.clock + AFTER; }
  press(away: boolean, chord: boolean) {
    if (away) this.elsewhere();
    else this.chord = !!chord;
  }
  step(dt: number, busy: boolean) {
    this.clock += dt;
    if (busy || this.busy) this.elsewhere();
    this.busy = busy;
  }
  get stray() { return this.busy || this.chord || this.clock < this.until; }
}

export class BoardKeys {
  readonly strays = new StrayClicks();
  private I: Input;
  private R: Router;
  private prompts: Prompts;
  private keep: readonly Interaction[];
  private mouse: Record<Own, boolean> = { trick: false, grab: false };
  private queued: string[] = [];
  private pulses: string[] = [];
  private early = 0;

  constructor(I: Input, prompts: Prompts, keep: readonly Interaction[] = [], canvas?: EventTarget) {
    this.I = I; this.prompts = prompts; this.keep = keep;
    const R = (this.R = I.controls!);
    const down = R.down.bind(R), button = R.button.bind(R), tap = R.tap.bind(R), step = R.step.bind(R);
    R.down = (key, otherwise) => {
      const codes = down(key, otherwise), m = this.own(key);
      if (m && codes.length) { codes[0] = CODE[m]; this.mouse[m] = key.startsWith('Mouse'); }
      return codes;
    };
    R.button = (b, classic) => {
      const fresh = !R.has(b), code = button(b, classic);
      if (!fresh || !code || classic) return code;
      const m = this.own(b), codes = R.codes(b);
      if (!m || !codes) return code;
      this.mouse[m] = false;
      return (codes[0] = CODE[m]);
    };
    R.tap = (key) => {
      const m = this.own(key);
      if (!m) { tap(key); return; }
      this.mouse[m] = key.startsWith('Mouse');
      this.queued.push(CODE[m]);
    };
    R.step = (dt) => { step(dt); this.settle(dt); };
    if (canvas && typeof addEventListener === 'function') {
      addEventListener('mousedown', (e) => this.strays.press(e.target !== canvas || I.blocked, e.ctrlKey || e.metaKey || e.altKey), true);
      addEventListener('focus', () => this.strays.elsewhere());
    }
  }

  private own(id: string | number): Own | '' {
    if (this.R.context !== 'skate') return '';
    const c = typeof id === 'number' ? buttonAt(id) : slotAt(id);
    return c ? ownMove(c) : '';
  }

  private get wheeling() { return this.R.wheeling || this.I.held(ACT.wheel); }

  private settle(dt: number) {
    const I = this.I;
    this.strays.step(dt, I.blocked || this.wheeling);
    for (const c of this.pulses) if (!this.R.holds(c)) I.release(c);
    this.pulses.length = 0;
    for (const c of this.queued) { I.press(c); this.pulses.push(c); }
    this.queued.length = 0;
  }

  private free(m: Own) {
    const I = this.I;
    return !I.blocked && this.R.context === 'skate' && !this.prompts.withheld && !this.wheeling && !I.veto?.(m === 'trick' ? 'interact' : 'sprint', false);
  }
  private pressed(m: Own) { return this.I.keyPressed(CODE[m]) && this.free(m) && !(this.mouse[m] && this.strays.stray); }
  private held(m: Own) { return this.I.keyDown(CODE[m]) && this.free(m); }
  private get offered() { return this.prompts.active.some((p) => p.action === 'interact' && !this.keep.includes(p.item)); }

  mount() { this.early = 0; }

  grabs(dt: number, s: Skater, still: boolean) {
    const air = s.phase === 'air', own = !still && this.pressed('grab');
    this.early = own && !air ? EARLY : Math.max(0, this.early - dt);
    if (!air || (!own && this.early <= 0)) return false;
    this.early = 0;
    return true;
  }

  tricks(s: Skater, b: DrivenBody, still: boolean) {
    if (still) return;
    const pad = this.I.usingPad;
    if (this.held('trick') && !ownManual(pad) && !sharedTrick(pad)) s.input.manual = true;
    if (!this.pressed('trick')) return;
    if (this.mouse.trick && s.phase !== 'air' && !s.jumping && this.prompts.active.some((p) => p.action === 'interact' && !this.keep.includes(p.item))) return;
    s.pressTrick(b);
  }
}

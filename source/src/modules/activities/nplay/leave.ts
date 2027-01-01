import type { Session } from '../packs.ts';

export const HOLD = 1;
const PAD = 'var(--pad, clamp(10px, 2.6vmin, 48px))';

export class HoldToLeave {
  t = 0;
  private armed = false;
  tick(dt: number, down: boolean, blocked = false) {
    if (blocked) { this.armed = false; this.t = 0; return false; }
    if (!down) { this.armed = true; this.t = 0; return false; }
    if (!this.armed) return false;
    this.t += dt;
    if (this.t < HOLD) return false;
    this.armed = false; this.t = 0;
    return true;
  }
}

export class LeaveHint {
  private s: Session;
  private hold = new HoldToLeave();
  private box: HTMLElement; private fill: HTMLElement; private cap: HTMLElement;
  private under: HTMLElement | null;
  private pad: boolean | null = null;
  private shown = -1; private top = -1; private look = 0;

  constructor(s: Session, parent: HTMLElement) {
    this.s = s;
    const el = (css: string, to: HTMLElement) => { const e = document.createElement('div'); e.style.cssText = css; to.append(e); return e; };
    this.under = document.querySelector<HTMLElement>('.gc-tl');
    this.box = el(`position:absolute;left:${PAD};top:calc(${PAD} + 8em);display:flex;align-items:center;gap:.55em;padding:.35em .85em .35em .4em;overflow:hidden;border-radius:.3em;background:rgba(11,15,23,.72);color:#f4f6f9;font-weight:600;white-space:nowrap;opacity:.85`, parent);
    this.box.className = 'leave-hint';
    this.fill = el('position:absolute;inset:0;background:rgba(255,255,255,.3);transform-origin:left;transform:scaleX(0)', this.box);
    this.cap = el('position:relative;display:inline-grid;place-items:center;box-sizing:border-box;min-width:1.75em;height:1.75em;padding:0 .45em;background:#f4f6f9;color:#11151c;font-size:.92em;font-weight:700;line-height:1;box-shadow:inset 0 -.14em 0 #0005', this.box);
    el('position:relative', this.box).textContent = 'Hold to leave';
  }

  tick(dt: number, on: boolean) {
    const { input, services } = this.s.ctx;
    if (this.box.hidden === on) { this.box.hidden = !on; this.box.style.display = on ? 'flex' : 'none'; }
    if (!on) return false;
    if (input.usingPad !== this.pad) {
      this.pad = input.usingPad;
      this.cap.textContent = this.pad ? 'LB' : 'R';
      this.cap.style.borderRadius = this.pad ? '1em' : '.25em';
    }
    if (this.under && (this.look -= dt) <= 0) {
      this.look = 0.25;
      const top = this.under.offsetTop + this.under.offsetHeight + 8;
      if (top !== this.top) { this.top = top; this.box.style.top = `${top}px`; }
    }
    const done = this.hold.tick(dt, input.held('radio') || input.padHeld(4), input.blocked);
    const k = Math.round((this.hold.t / HOLD) * 50);
    if (k !== this.shown) { this.shown = k; this.fill.style.transform = `scaleX(${k / 50})`; this.box.style.opacity = k ? '1' : '.85'; }
    if (done) services.activities?.abandon();
    return done;
  }
}

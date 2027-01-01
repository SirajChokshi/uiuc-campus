import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { headsOf, type Heads } from '../entry-cues/heads.ts';
import type { Fighter } from './api.ts';
import { clamp } from './rules.ts';

export type Body = Pick<Fighter, 'position' | 'health' | 'maxHealth' | 'poise' | 'maxPoise' | 'state'> & { readonly size?: number };

export class Meter {
  who: Body | null = null;
  alpha = 0; fill = 1; trail = 1; poise = 1; flash = 0;
  private hold = 0; private idle = 9; private last = 1;

  step(f: Body | null, dt: number) {
    if (f && f !== this.who) {
      if (this.who && this.alpha > 0.15) { this.alpha = Math.max(0, this.alpha - dt * 8); return; }
      this.who = f; this.fill = this.trail = clamp(f.health / f.maxHealth, 0, 1); this.poise = clamp(f.poise / f.maxPoise, 0, 1); this.last = this.fill; this.hold = 0; this.flash = 0; this.idle = 0;
    }
    const w = this.who;
    if (!w) return;
    const hp = clamp(w.health / w.maxHealth, 0, 1), down = w.state === 'down' || w.state === 'out' || w.state === 'rising';
    if (hp < this.last - 1e-4) { this.hold = 0.45; this.flash = 1; this.idle = 0; }
    this.last = hp;
    this.idle += dt; this.hold -= dt; this.flash = Math.max(0, this.flash - dt * 5);
    this.fill += (hp - this.fill) * (1 - Math.exp(-22 * dt));
    if (this.trail < this.fill) this.trail = this.fill;
    else if (this.hold <= 0) this.trail = Math.max(this.fill, this.trail - dt * 0.7);
    this.poise += ((down ? 0 : clamp(w.poise / w.maxPoise, 0, 1)) - this.poise) * (1 - Math.exp(-14 * dt));
    const on = !!f || (hp <= 0 && this.idle < 1.1);
    const to = !on ? 0 : down && hp > 0 ? 0.55 : this.idle < 3 ? 1 : hp < 1 ? 0.9 : 0.8;
    this.alpha = to > this.alpha ? Math.min(to, this.alpha + dt * 4) : Math.max(to, this.alpha - dt * (on ? 1.2 : 2.5));
    if (!this.alpha && !f) this.who = null;
  }
}

export function project(v: ArrayLike<number>, p: ArrayLike<number>, x: number, y: number, z: number, out: { x: number; y: number }) {
  const cx = v[0] * x + v[4] * y + v[8] * z + v[12], cy = v[1] * x + v[5] * y + v[9] * z + v[13], cz = v[2] * x + v[6] * y + v[10] * z + v[14];
  if (cz > -0.3) return null;
  out.x = (p[0] * cx + p[8] * cz) / -cz; out.y = (p[5] * cy + p[9] * cz) / -cz;
  return out;
}

const layer = (to: HTMLElement, css: string) => { const e = document.createElement('i'); e.style.cssText = `position:absolute;inset:0;transform-origin:0 50%;${css}`; to.append(e); return e; };
const box = (to: HTMLElement | null, css: string) => { const e = document.createElement('div'); e.style.cssText = css; to?.append(e); return e; };

export class Cue {
  private ctx: Ctx;
  private m = new Meter();
  private root: HTMLElement | null = null;
  private heads: Heads | null = null;
  private px = 0; private py = 0; private due = false;
  private fill!: HTMLElement; private trail!: HTMLElement; private poise!: HTMLElement;
  private at = { x: 0, y: 0 };
  private y = 0; private of: Body | null = null;
  private shown = '';
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private build() {
    const ui = this.ctx.ui;
    if (!ui?.append || typeof document === 'undefined') return false;
    if (!(this.heads = headsOf(this.ctx))) return false;
    this.root = box(null, 'position:absolute;left:0;top:0;width:6.4em;margin-left:-3.2em;pointer-events:none;will-change:transform,opacity;display:none');
    this.root.dataset.melee = 'cue';
    const bar = box(this.root, 'position:relative;height:.46em;min-height:5px;border-radius:2px;overflow:hidden;background:rgba(8,11,16,.85);box-shadow:0 0 0 1.5px rgba(0,0,0,.8),0 1px 5px rgba(0,0,0,.6)');
    this.trail = layer(bar, 'background:rgba(244,241,232,.9)');
    this.fill = layer(bar, 'background:var(--bad,#ef5a62);box-shadow:inset 0 1px 0 rgba(255,255,255,.35)');
    const low = box(this.root, 'position:relative;height:3px;margin:3px 16% 0;background:rgba(8,11,16,.75);box-shadow:0 0 0 1px rgba(0,0,0,.6)');
    this.poise = layer(low, 'background:var(--gold,#f7bb45);transform-origin:50% 50%');
    this.shown = '';
    this.heads.L.root.prepend(this.root);
    return true;
  }

  hide() { this.m.who = null; this.m.alpha = 0; this.of = null; this.due = false; this.heads?.drop(); if (this.root) this.root.style.display = 'none'; }

  settle() {
    if (!this.due) return;
    this.due = false;
    const H = this.heads!;
    H.settle();
    this.root!.style.transform = `translate3d(${(this.px + H.dx).toFixed(1)}px,${(this.py + H.dy).toFixed(1)}px,0) scaleY(${(1 + this.m.flash * 0.4).toFixed(2)})`;
  }

  update(f: Body | null, dt: number) {
    const M = this.m;
    if (!f && !M.who) return;
    if (!this.root?.isConnected && (!f || !this.build())) return;
    if (dt <= 0 && M.who) return;
    M.step(f, dt);
    const root = this.root!, cam = this.ctx.camera;
    const H = this.heads!;
    if (!M.who || M.alpha <= 0) { H.drop(); if (root.style.display !== 'none') root.style.display = 'none'; return; }
    const p: V3 = M.who.position, down = M.who.state === 'down' || M.who.state === 'out';
    const lift = (down ? 1.0 : 1.86) * (M.who.size || 1);
    this.y = this.of === M.who ? this.y + (lift - this.y) * (1 - Math.exp(-5 * dt)) : lift;
    this.of = M.who;
    cam.updateMatrixWorld();
    const s = project(cam.matrixWorldInverse.elements, cam.projectionMatrix.elements, p.x, p.y + this.y, p.z, this.at);
    const edge = s ? clamp((1 - Math.max(Math.abs(s.x), Math.abs(s.y))) * 8, 0, 1) : 0;
    if (!s || !edge) { H.drop(); root.style.opacity = '0'; return; }
    H.L.refresh(dt);
    this.px = (s.x * 0.5 + 0.5) * H.L.w; this.py = (0.5 - s.y * 0.5) * H.L.h;
    H.hang(p, this.px, this.py, H.L.em * 0.46 + 7);
    root.style.display = 'block';
    this.due = true;
    if (!H.led) this.settle();
    root.style.opacity = (M.alpha * edge).toFixed(2);
    const key = `${M.fill.toFixed(3)}|${M.trail.toFixed(3)}|${M.poise.toFixed(2)}`;
    if (key === this.shown) return;
    this.shown = key;
    this.fill.style.transform = `scaleX(${M.fill.toFixed(3)})`;
    this.trail.style.transform = `scaleX(${M.trail.toFixed(3)})`;
    this.poise.style.transform = `scaleX(${M.poise.toFixed(2)})`;
  }
}

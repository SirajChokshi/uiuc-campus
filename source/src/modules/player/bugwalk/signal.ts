import type { Ctx } from '../../../core/types.ts';
import type { Fighter } from '../melee/api.ts';
import { headsOf, type Heads } from '../entry-cues/heads.ts';
import { project } from '../melee/cue.ts';
import { minded } from '../brawl/profile.ts';
import { REACH, clamp, stepIn, type Tier } from '../melee/rules.ts';
import { keepsDodge } from './spar.ts';

type Seen = Fighter & { readonly tier: Tier; readonly t: number; readonly warning: number; readonly exposedNow: boolean; readonly size: number; readonly exposed?: number; readonly dist?: number };
export type Signal = 'warn' | 'open' | null;

export function signalOf(f: Pick<Seen, 'tier' | 'state' | 'exposedNow'> | null): Signal {
  if (!f || !keepsDodge(f)) return null;
  if (f.state === 'windup') return 'warn';
  return f.exposedNow && f.state !== 'down' && f.state !== 'rising' && f.state !== 'out' ? 'open' : null;
}

export const REACT = 0.2;

export const ahead = (window: number) => clamp(0.54 - window, 0.12, REACT);

export const WITHIN = REACH + 0.6;

export const arrival = (dist = 1.2, impact = 0.2) => impact + stepIn(Math.max(0, dist - 0.85));

const LESSONS = 6;
const LOOK = { warn: ['#ff6a3d', 'Dodge'], open: ['#5fe0a0', 'Counter'] } as const;

export class Signals {
  private ctx: Ctx;
  private root: HTMLElement | null = null;
  private heads: Heads | null = null;
  private spot = { x: 0, y: 0 };
  private ring!: HTMLElement; private word!: HTMLElement;
  private shown: Signal = null;
  private held = false;
  private lessons = 0;
  private at = { x: 0, y: 0 };
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private build() {
    const ui = this.ctx.ui;
    if (!ui?.append || typeof document === 'undefined') return false;
    if (!(this.heads = headsOf(this.ctx))) return false;
    const root = (this.root = document.createElement('div'));
    root.dataset.melee = 'signal';
    root.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;will-change:transform;display:none';
    this.ring = document.createElement('i');
    this.ring.style.cssText = 'position:absolute;left:-.7em;top:-2.3em;width:1.4em;height:1.4em;box-sizing:border-box;border:.26em solid;border-radius:50%;box-shadow:0 0 0 2px rgba(0,0,0,.65),inset 0 0 0 1.5px rgba(0,0,0,.6)';
    this.word = document.createElement('b');
    this.word.style.cssText = 'position:absolute;left:0;top:-4.6em;transform:translateX(-50%);padding:.1em .5em;border-radius:3px;background:rgba(10,12,16,.78);white-space:nowrap;font-weight:800;letter-spacing:.05em;text-transform:uppercase';
    root.append(this.ring, this.word);
    this.heads.L.root.append(root);
    return true;
  }

  update(who: Fighter | null) {
    const f = who as Seen | null;
    let s = signalOf(f);
    const own = !!f && minded(f.tier);
    if (own && s === 'open' && (f!.exposed ?? 1) <= arrival(f!.dist)) s = null;
    if (!s || !f) { if (this.shown && this.root) this.root.style.display = 'none'; this.shown = null; return; }
    if (!this.root?.isConnected && !this.build()) return;
    const root = this.root!, cam = this.ctx.camera, p = f.position;
    cam.updateMatrixWorld();
    const q = project(cam.matrixWorldInverse.elements, cam.projectionMatrix.elements, p.x, p.y + 1.86 * (f.size || 1), p.z, this.at);
    if (!q) { root.style.display = 'none'; this.shown = null; return; }
    const held = own && s === 'warn' && f.warning - f.t > f.tier.window + ahead(f.tier.window);
    if (s !== this.shown || held !== this.held) {
      this.shown = s; this.held = held;
      const [color, text] = LOOK[s];
      root.style.display = 'block'; root.style.color = color;
      this.ring.style.borderRadius = s === 'warn' ? '50%' : '2px';
      this.ring.style.background = held ? 'transparent' : s === 'warn' ? 'rgba(255,106,61,.35)' : color;
      if (s === 'open') this.lessons++;
      this.word.textContent = text; this.word.style.display = this.lessons <= LESSONS && !held ? 'block' : 'none';
    }
    const H = this.heads!, L = H.L, o = this.spot;
    L.refresh(1 / 60);
    o.x = (q.x * 0.5 + 0.5) * L.w; o.y = (0.5 - q.y * 0.5) * L.h;
    H.put(p, 'signal', o);
    root.style.transform = `translate3d(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px,0)`;
    const u = clamp(f.t / (f.warning || 1), 0, 1);
    this.ring.style.transform = s === 'warn' ? `scale(${(1.9 - 1.1 * u).toFixed(2)})` : 'rotate(45deg) scale(.8)';
  }
}

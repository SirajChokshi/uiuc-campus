import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import { dist } from '../../../graph.ts';
import { type Line, type Who } from '../../../packs/story/cast.ts';
import { anim } from '../../../packs/story/hooks.ts';
import type { Person } from '../../../packs/story/person.ts';
import { clamp } from '../../../packs/story/rules.ts';
import type { Stage } from '../../../packs/story/stage.ts';
import { memberOf, taken } from '../../../play-real/story/member.ts';
import { instruct, remark } from '../instruct.ts';
import { piece } from '../props.ts';
import type { Call } from '../contract.ts';
import { extra } from '../../story-cast.ts';

export const VIOLET = '#b58cff', BLUE = '#6fb7ff';

const dressed = (name: string, seed: number, shirt: string, role = 'brunch club member'): Who => { const w = extra(name, seed, role); return { ...w, look: { ...w.look, shirt, backpack: false } }; };
export const BRUNCHERS = [dressed('Tyler', 5202, '#2f5fa8'), dressed('Brooke', 5311, '#2f5fa8'), dressed('Kyle', 5420, '#2f5fa8'), dressed('Madison', 5533, '#2f5fa8'), dressed('Brett', 5644, '#2f5fa8')];
export const FANS = [dressed('Ophelia', 6101, '#8a5cd6', 'fan'), dressed('Romeo', 6202, '#c04f9a', 'fan'), dressed('Viola', 6303, '#6a4fc0', 'fan'), dressed('Hamlet', 6404, '#3a3550', 'fan'), dressed('Juliet', 6505, '#d07ad0', 'fan')];

export const pose = (st: Stage, rich: string, plain: Anim = 'idle') => anim(st.ctx, rich, plain);
export const tell = (st: Stage, l: Line) => instruct(st, l, false, 1);
export const quip = (st: Stage, l: Line | undefined) => remark(st, l);

export const reeling = (st: Stage, p: Person) => p.retired || taken(st.ctx, memberOf(p)?.person);

export const bearing = (a: XZ, b: XZ) => Math.atan2(b[1] - a[1], b[0] - a[0]);
export const off = (p: XZ, a: number, d: number): XZ => [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d];

export function free(c: Call, p: XZ, from: XZ = c.spot) {
  const S = c.A.sites;
  return !c.st.ctx.services.vehicles?.near?.(p[0], p[1], 3).length && !S.blocked(p, 0.8) && !S.onRoadway(p) && c.A.open(from, p) && c.open(from, p);
}

export function place(c: Call, a: number, d: number, used: XZ[], gap = 2.5): XZ {
  for (const m of [1, 0.8, 1.2, 0.6]) for (let i = 0; i < 16; i++) {
    const q = off(c.spot, a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4, d * m);
    if (free(c, q) && used.every((u) => dist(u, q) >= gap)) { used.push(q); return q; }
  }
  const q = c.A.beside(c.spot, Math.max(2, d * 0.6), a);
  used.push(q);
  return q;
}

export function goTo(st: Stage, p: Person, to: XZ, pace: number, then?: () => void) {
  if (dist(p.at, to) < 1.2) { then?.(); return; }
  p.walk(st.walkRoute(p.at, to), pace, then);
}

export function lob(st: Stage, from: XZ, to: Person, caught: () => void) {
  const o: THREE.Object3D = piece('muffin'), a = st.s.ground(from, 1.6), secs = clamp(dist(from, to.at) / 12, 0.6, 1);
  o.position.set(a.x, a.y, a.z); o.scale.setScalar(1.4); o.castShadow = false;
  if (!st.set.root.parent) st.ctx.scene?.add(st.set.root);
  st.set.root.add(o);
  let t = 0;
  st.set.movers.add((dt) => {
    const k = clamp((t += dt) / secs, 0, 1);
    o.position.set(a.x + (to.at[0] - a.x) * k, a.y + (to.y + 1.4 - a.y) * k + Math.sin(k * Math.PI) * 2.2, a.z + (to.at[1] - a.z) * k);
    o.rotation.x += dt * 9;
    if (k < 1 && st.s.live) return;
    o.removeFromParent();
    if (st.s.live) caught();
    return false;
  });
}

export class Card {
  private el: HTMLElement | null = null;
  private big!: HTMLElement; private small!: HTMLElement; private bar!: HTMLElement; private zone!: HTMLElement; private core!: HTMLElement; private needle!: HTMLElement;
  private age = 9; private hold = '';

  constructor(st: Stage) {
    const ui = st.ctx.ui;
    if (!ui || typeof document === 'undefined') return;
    const div = (css: string, parent: HTMLElement) => { const d = document.createElement('div'); d.style.cssText = css; parent.append(d); return d; };
    const el = (this.el = document.createElement('div'));
    el.className = 'bea-card';
    el.style.cssText = 'position:absolute;left:0;right:0;top:64%;display:flex;flex-direction:column;align-items:center;text-align:center;pointer-events:none;font-family:var(--display,"GC Display","Arial Narrow",sans-serif);font-size:var(--hud-size,clamp(11px,1.3vmin + 4.5px,24px));color:#fff;text-shadow:0 2px 3px #000e,0 0 12px #000a';
    this.big = div('font-weight:800;font-style:italic;font-size:1.8em;line-height:1.05;min-height:1.05em;text-transform:uppercase', el);
    this.small = div('margin-top:.25em;font-weight:700;font-size:1.25em;line-height:1.1;min-height:1.1em;letter-spacing:.03em;background:#14101f99;padding:.1em .6em;border-radius:.3em', el);
    this.bar = div('display:none;position:relative;margin-top:.7em;width:min(26em,70%);height:1.3em;border-radius:.3em;background:#14101fcc;box-shadow:0 0 0 2px #fffd,0 4px 12px #0008', el);
    this.zone = div(`position:absolute;top:0;bottom:0;background:${VIOLET}`, this.bar);
    this.core = div('position:absolute;top:0;bottom:0;left:27.5%;right:27.5%;background:#ffd84d', this.zone);
    this.needle = div('position:absolute;top:-.35em;bottom:-.35em;width:.4em;margin-left:-.2em;background:#fff;box-shadow:0 0 0 2px #14101f;border-radius:.1em', this.bar);
    ui.prepend(el);
    st.s.cleanupStep(() => this.remove());
  }
  say(big: string, small = '', color = '#fff') {
    if (!this.el) return;
    this.big.textContent = big; this.big.style.color = color; this.small.textContent = small || this.hold; this.age = 0;
  }
  keep(small: string) { this.hold = small; if (this.el && (this.age > 1.6 || !this.small.textContent)) this.small.textContent = small; }
  meter(m: { needle: number; cue: number; width: number } | null, core = true) {
    if (!this.el) return;
    this.bar.style.display = m ? 'block' : 'none';
    if (!m) return;
    this.zone.style.left = `${((m.cue - m.width / 2) * 100).toFixed(1)}%`; this.zone.style.width = `${(m.width * 100).toFixed(1)}%`;
    this.core.style.display = core ? 'block' : 'none';
    this.needle.style.display = m.needle < 0 ? 'none' : 'block';
    this.needle.style.left = `${(m.needle * 100).toFixed(1)}%`;
  }
  drain(k: number) { const w = clamp(k, 0, 1); this.meter({ needle: -1, cue: w / 2, width: w }, false); }
  tick(dt: number) {
    if (!this.el) return;
    this.age += dt;
    this.big.style.opacity = clamp((1.8 - this.age) / 0.4, 0, 1).toFixed(2);
    this.big.style.transform = `scale(${(1.15 - 0.15 * clamp(this.age / 0.18, 0, 1)).toFixed(3)})`;
    if (this.age > 1.6 && this.small.textContent !== this.hold) this.small.textContent = this.hold;
    this.small.style.visibility = this.small.textContent ? 'visible' : 'hidden';
  }
  remove() { this.el?.remove(); this.el = null; }
}

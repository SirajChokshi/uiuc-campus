import { T, If, clamp, dot, float, length, max, min, mix, saturate, smoothstep, vec2, vec3, u2, u3, uf, type N } from '../../tsl.ts';
import { SIZE, SPAN } from './grid.ts';
import type { Atlas } from './atlas.ts';

const FADE = [105, 160];
const LEVEL = 0.99;
const inside = (st: N) => clamp(st, vec2(0.5 / SIZE), vec2(1 - 0.5 / SIZE));

const falloff = (t: N, m: N) => { const a = t.oneMinus().mul(m); return a.div(max(a.add(t.mul(m.oneMinus())), 1e-3)); };

export interface Found { n: N; st: N; s: N; climb: N; flat: N; ks: N; fade: N }
export interface Shape {
  bounce(f: Found): N;
  finish(n: N, sky: N, more: N, f: Found | null, leaf: N | null, hide: N): N;
}

export class Lookup {
  readonly eye = u2();
  readonly strength = uf(1);
  readonly dim = u3();
  readonly grey = u3();
  readonly bouncing = uf(0);
  readonly owed = u3();
  readonly lowGain = u3();
  readonly highGain = u3();
  readonly axisA = u3();
  readonly axisB = u3();
  mixed = false;
  shape: Shape | null = null;
  private window = u2(...FADE);
  private atlas: Atlas;
  constructor(atlas: Atlas) { this.atlas = atlas; }

  hold(x: number, z: number, from: number, to: number) { this.eye.value.set(x, z); this.window.value.set(from, to); }

  follow(x: number, z: number) {
    const o = this.atlas.origin.value, lag = Math.max(Math.abs(x - o.x - SPAN / 2), Math.abs(z - o.y - SPAN / 2));
    const end = Math.max(1, Math.min(FADE[1], SPAN / 2 - 4 - lag));
    this.eye.value.set(x, z);
    this.window.value.set(Math.max(0, Math.min(FADE[0], end - 20)), end);
  }

  shade(strength: number, r: number, g: number, b: number) {
    this.strength.value = strength;
    this.dim.value.set(0.65 * r - 1, 0.65 * g - 1, 0.65 * b - 1);
    this.grey.value.set(0.35 * r, 0.35 * g, 0.35 * b);
  }

  private place(p: N, n: N) {
    const xz = p.xz.add(n.xz.mul(1.2)).toVar();
    const st = inside(this.atlas.at(xz)).toVar();
    const fade = smoothstep(this.window.x, this.window.y, length(xz.sub(this.eye))).oneMinus().toVar();
    return { st, fade };
  }

  probe(p: N, n: N, { st, fade } = this.place(p, n)) {
    const s: N = this.atlas.sample(0, st).toVar(), r: N = this.atlas.sample(1, st).toVar();
    const climb = p.y.sub(r.x).toVar(), t = saturate(climb.div(max(r.y, 1))).toVar();
    const flat = saturate(dot(n.xz, n.xz)).toVar();
    const k = falloff(t, r.zw).toVar(), ku = k.x, ks = k.y;
    const hidden = min(s.x.mul(flat.oneMinus()).mul(ku).add(max(s.y.mul(flat).add(dot(s.zw, n.xz)), 0).mul(ks)), 0.95).mul(fade).toVar();
    return { st, fade, s, climb, flat, ku, ks, hidden };
  }

  read(p: N, n: N, irr: N, leaf: N | null): { light: N; hide: N } {
    const at = this.place(p, n), hide: N = float(0).toVar(), kept: N = vec3(irr).toVar(), more: N = vec3(0).toVar();
    const sky = () => kept.mul(this.dim.mul(hide).add(1)).add(this.grey.mul(T.luminance(kept).mul(hide)));
    const out: N = this.shape ? vec3(0).toVar() : null, shape = this.shape;
    const full = () => {
      const q = this.probe(p, n, at);
      const h = q.hidden.mul(this.strength).mul(q.flat.mul(0.2).oneMinus());
      hide.assign(leaf ? h.mul(leaf) : h);
      const found: Found | null = shape ? { n, st: q.st, s: q.s, climb: q.climb, flat: q.flat, ks: q.ks, fade: q.fade } : null;
      If(this.bouncing.greaterThan(0), () => {
        if (shape && found) {
          const below = n.y.mul(-0.5).add(0.5).mul(q.fade).mul(smoothstep(12, 40, q.climb).oneMinus());
          kept.assign(max(kept.sub(this.owed.mul(below)), kept.mul(0.3)));
          more.assign(shape.bounce(found));
          return;
        }
        const lo: N = this.atlas.sample(2, inside(at.st.add(n.xz.mul(2.5 / SPAN)))).toVar();
        const hi: N = this.atlas.sample(3, at.st).toVar();
        const below = n.y.mul(-0.5).add(0.5).mul(q.fade).mul(smoothstep(12, 40, q.climb).oneMinus()).toVar();
        const lean = T.clamp(dot(vec2(lo.w, hi.w), n.xz).add(1), 0, 2);
        const upward = saturate(q.s.x.div(max(q.s.y, 0.03)).mul(0.7)).mul(saturate(n.y).pow(2));
        const w = mix(q.ku, q.ks, q.flat).mul(0.6).add(q.ks.sqrt().mul(0.4)).mul(lean.mul(q.flat).add(upward)).mul(q.fade);
        kept.assign(max(kept.sub(this.owed.mul(below)), kept.mul(0.3)));
        more.assign(lo.xyz.mul(this.lowGain).mul(below).add(hi.xyz.mul(this.highGain).mul(w)));
      });
      if (shape) out.assign(shape.finish(n, sky(), more, found, leaf, hide));
    };
    if (leaf && !this.mixed) full();
    else {
      const done = float(0).toVar();
      If(n.y.greaterThan(LEVEL), () => {
        const f: N = this.atlas.sample(4, at.st).toVar();
        If(leaf ? p.y.lessThanEqual(f.y).and(leaf.greaterThan(0.99)) : p.y.lessThanEqual(f.y), () => {
          hide.assign(min(f.x, 0.95).mul(at.fade).mul(this.strength));
          more.assign(this.axisA.mul(f.z).add(this.axisB.mul(f.w)).mul(at.fade));
          if (shape) out.assign(shape.finish(n, sky(), more, null, leaf, hide));
          done.assign(1);
        });
      });
      If(done.lessThan(0.5), full);
    }
    return { hide, light: shape ? out : sky().add(more) };
  }
}

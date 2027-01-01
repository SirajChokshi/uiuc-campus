
import * as TSL from 'three/tsl';
import type { N } from '../../../material.ts';
import { SURF } from '../../../mesh.ts';
import { CHIPS, PAINT } from './paint-share.ts';

const T: N = TSL;
const { If, float, int, vec2, vec3, vec4, mix, max, min, abs, select, step, smoothstep, saturate, dot } = T;

const ramp = ([a, z]: readonly [number, number], x: N): N => smoothstep(a, z, x);

export function paintOf(c: N): N {
  const d = max(c.r.sub(min(c.g, c.b)), 1e-4).toVar(), hue = c.g.sub(c.b).mul(60).div(d).toVar(), r = max(c.r, 0.01);
  const l = dot(c, vec3(0.3, 0.59, 0.11));
  const pale = ramp(PAINT.pale, l).mul(ramp(PAINT.warm, c.r.sub(c.b).div(r)).oneMinus());
  const grey = ramp(PAINT.grey, d.div(r)).oneMinus();
  const off = max(ramp(PAINT.red, hue).oneMinus(), ramp(PAINT.yellow, hue));
  return float(select(c.r.lessThan(max(c.g, c.b)), float(1), max(pale, max(grey, off)))).toVar();
}
const WORN = [0.4, 0.24, 0.48, 0.64, 0.64, 0, 0.4, 0.8];

interface CoatIn {
  layer: N;
  p: N; px: N;
  broad: N;
  size: N; trim: N;
  edge: N;
  tx: N; td: N; a: N; b: N; rest: N; cavity: N;
}

const hash1 = (x: N): N => T.fract(T.sin(T.mod(x, 289).mul(12.9898)).mul(4375.85));
const wave = (x: N): N => { const i = T.floor(x).toVar(), f = x.sub(i); return mix(hash1(i), hash1(i.add(1)), f.mul(f).mul(float(3).sub(f.mul(2)))); };

export function coatTimber(g: CoatIn) {
  const door = g.layer.equal(int(SURF.door)), face = T.attribute('aFace', 'vec4');
  const fit = (): N => float(CHIPS.full).div(min(g.size.x, g.size.y).clamp(CHIPS.least, CHIPS.full));
  If(g.layer.equal(int(SURF.plain)).and(g.trim.greaterThan(0.5)), () => { g.edge.mulAssign(fit()); });
  If(g.layer.equal(int(SURF.wood)).or(door).and(face.w.greaterThan(-0.5)), () => {
    const k = paintOf(T.attribute('aTint', 'vec4').rgb);
    If(k.greaterThan(0.001), () => {
      const tone = float(1).toVar(), tilt = vec2(0).toVar(), occ = float(1).toVar(), rough = float(0.42).toVar();
      If(door, () => {
        const uv = face.xy.toVar(), S = vec2(0.95, 2.1), p = uv.mul(S).toVar(), f = max(g.px.mul(2), 0.002).toVar();
        const upper = uv.y.greaterThan(0.49);
        const c = vec2(select(uv.x.lessThan(0.5), 0.325, 0.675), select(upper, 0.73, 0.26)).mul(S).toVar();
        const h = vec2(0.12, select(upper, 0.175, 0.165)).mul(S).toVar();
        const q = p.sub(c).toVar(), e = abs(q).sub(h).toVar(), d = max(e.x, e.y).toVar();
        const seen = smoothstep(0.06, 0.015, f).toVar();
        const inside = saturate(float(0.5).sub(d.div(f))).toVar();
        const groove = saturate(float(0.012).sub(abs(d.add(0.012))).div(f).add(0.5)).mul(min(float(0.024).div(f), 1)).mul(seen).toVar();
        const bevel = saturate(d.negate().sub(0.02).div(f).add(0.5)).mul(saturate(d.add(0.075).div(f).add(0.5))).mul(seen).toVar();
        const dir = vec2(select(e.x.greaterThan(e.y), vec2(T.sign(q.x), 0), vec2(0, T.sign(q.y)))).toVar();
        tilt.assign(dir.mul(bevel).mul(0.7));
        tone.assign(mix(float(0.98), float(0.93), inside).add(dir.y.mul(bevel).mul(0.16)).mul(groove.mul(0.4).oneMinus()));
        occ.assign(groove.mul(0.4).oneMinus());
        rough.assign(0.38);
      }).Else(() => {
        const across = g.trim.greaterThan(0.5).and(g.size.x.greaterThan(g.size.y.mul(1.3)));
        const q = vec2(select(across, g.p.yx, g.p)).toVar(), slow = g.broad.sub(0.5).toVar();
        const near = smoothstep(0.012, 0.004, g.px).toVar();
        const fine = float(0).toVar();
        If(near.greaterThan(0), () => { fine.assign(wave(q.x.mul(90).add(slow.mul(6)).add(T.sin(q.y.mul(2.3)).mul(0.8))).sub(0.5).mul(near)); });
        tone.assign(fine.mul(0.07).add(slow.mul(0.03)).add(1));
        const t = fine.mul(0.16);
        tilt.assign(select(across, vec2(0, t), vec2(t, 0)));
        rough.assign(slow.mul(0.1).add(0.45));
        g.a.assign(mix(g.a, vec4(...WORN.slice(0, 4)), k));
        g.b.assign(mix(g.b, vec4(...WORN.slice(4)), k));
        g.rest.assign(vec4(g.rest.x, mix(g.rest.yzw, vec3(0.3, 0, 0.75).mul(step(0.001, g.rest.w)), k)));
        g.cavity.mulAssign(k.oneMinus());
        g.edge.mulAssign(mix(float(1), fit(), k.mul(g.trim)));
      });
      g.tx.assign(mix(g.tx, vec4(vec3(T.sqrt(tone.div(2.5))), occ), k));
      g.td.assign(mix(g.td, vec4(tilt.mul(0.5).add(0.5), rough, 0), k));
    });
  });
}

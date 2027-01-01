
import * as TSL from 'three/tsl';
import { bell, lum, sat, sq } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, abs, clamp, smoothstep, fract, floor, sin, step } = T;

const hash = (x: N): N => fract(sin(x.mul(127.1).add(311.7)).mul(43758.5453));
const hash2 = (p: N): N => fract(sin(T.dot(p, vec2(127.1, 311.7))).mul(43758.5453));
function noise(p: N): N {
  const i = floor(p), f = fract(p), u = f.mul(f).mul(f.mul(-2).add(3));
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
}

const SPAN = 0.024;

export function closedLid(c: N, crease: N) {
  const px = T.positionView.z.negate().mul(0.0003);
  const shut = c.x, s = c.y, h = c.z;
  const closing = smoothstep(0.15, 0.85, shut);
  const span = smoothstep(-0.1, 0.2, s).mul(smoothstep(1.1, 0.85, s));
  const upper = smoothstep(-0.0012, -0.0003, h);
  const cover = c.w.mul(closing);
  const arch = sin(clamp(s, 0, 1).mul(Math.PI));
  const foldAt = T.sqrt(max(arch, 0)).mul(0.0045).add(0.0045);
  const fw = float(0.0032);
  const hollow = bell(h.sub(foldAt), fw).mul(smoothstep(-0.2, 0.25, s)).mul(smoothstep(1.2, 0.8, s)).mul(upper);
  const mid = foldAt.mul(0.45), rise = h.sub(mid).div(max(mid, 0.0015));
  const dome = T.exp(sq(s.sub(0.47).div(0.36)).add(sq(rise.mul(0.8))).negate()).mul(upper);
  const rim = smoothstep(0.0, 0.002, h).oneMinus().mul(upper).mul(span);
  const body = smoothstep(0.1, 0.4, s).mul(smoothstep(1.0, 0.82, s));
  const tufts = noise(vec2(s.mul(38), 1.7)).mul(0.6).add(noise(vec2(s.mul(9), 5.3)).mul(0.4));
  const lw = max(float(0.0004).mul(smoothstep(0.15, 0.7, s).mul(0.6).add(0.5)).mul(tufts.mul(0.8).add(0.6)), px.mul(0.5));
  const line = smoothstep(0.0, lw.mul(2.2), max(h, 0)).oneMinus().mul(upper).mul(body).mul(tufts.mul(0.5).add(0.6)).mul(min(float(0.0009).div(lw), 1));
  const cast = smoothstep(-0.005, -0.0012, h).mul(upper.oneMinus()).mul(body).mul(smoothstep(0.7, 1, shut));
  const corner = max(bell(s.sub(0.08), 0.1).mul(0.6), bell(s.sub(0.97), 0.08)).mul(bell(h, 0.002));
  const on = smoothstep(0.2, 0.7, shut);
  return {
    shut, s, h, cover, crease,
    closing: closing.mul(smoothstep(0.012, 0.02, abs(h)).oneMinus()).mul(smoothstep(0.8, 1.1, abs(s.sub(0.5))).oneMinus()),
    hollow: hollow.mul(closing), dome: dome.mul(closing), rim: rim.mul(closing),
    line: line.mul(on), cast, corner: corner.mul(closing),
    lean: clamp(rise, -1.2, 1.2).mul(dome).mul(0.22).mul(closing),
  };
}
export type ClosedLid = ReturnType<typeof closedLid>;

export function lidOpen(open: N, L: ClosedLid): N {
  const shaped = float(0.93).sub(L.hollow.mul(0.1)).sub(L.corner.mul(0.15)).sub(L.cast.mul(0.1));
  return mix(open, shaped, max(L.cover, L.cast.mul(0.5))).mul(max(L.crease, 0).mul(-0.25).add(1));
}

export const grainAt = (L: ClosedLid): N => vec2(clamp(L.s, -0.3, 1.3).sub(0.5).mul(SPAN * 0.8), clamp(L.h, -0.01, 0.016).sub(0.004).mul(0.8));

export function lidSkin(alb: N, soft: N, tone: N, L: ClosedLid, grain: N): N {
  const q = vec2(L.s.mul(SPAN), L.h);
  const mottle = noise(q.mul(220)).sub(0.5).mul(0.6).add(noise(q.mul(600).add(7.3)).sub(0.5).mul(0.4));
  const base = mix(tone.xyz, soft, 0.15);
  const skin = base.mul(vec3(0.95, 0.93, 0.92)).mul(mottle.mul(0.1).add(1)).mul(grain);
  const rosy = mix(vec3(1), vec3(1.0, 0.95, 0.94), smoothstep(0.007, 0.0, abs(L.h)));
  const brow = smoothstep(0.45, 0.7, lum(alb).div(max(lum(tone.xyz), 1e-3))).oneMinus().mul(smoothstep(0.009, 0.013, L.h));
  const mended = mix(alb, skin.mul(rosy), L.cover.mul(0.9).mul(tone.w).mul(brow.oneMinus()));
  const form = mix(vec3(1), vec3(0.87, 0.8, 0.78), L.hollow)
    .mul(mix(vec3(1), vec3(0.88, 0.8, 0.78), L.rim.mul(0.3)))
    .mul(mix(vec3(1), vec3(0.86, 0.76, 0.73), L.corner.mul(0.5)))
    .mul(mix(vec3(1), vec3(0.75, 0.68, 0.66), L.cast.mul(0.45)))
    .mul(L.dome.mul(0.04).add(1));
  const lit = mended.mul(form);
  return mix(lit, lit.mul(vec3(0.24, 0.17, 0.14)), sat(L.line).mul(0.75));
}

export const creased = (alb: N, k: N): N => alb.mul(mix(vec3(1), vec3(0.76, 0.66, 0.63), max(k, 0))).mul(mix(vec3(1), vec3(1.1, 1.05, 1.03), max(k.negate(), 0)));

export const isLash = (a: N): N => step(0.19, a.z).mul(step(a.z, 0.21)).mul(step(T.length(a.xyz), 0.4));
export const carryLash = (a: N, shut: N): N => vec4(a.x.mul(5), a.y.mul(5), shut, mix(float(-6), float(-4), step(0.75, a.w)));

function strand(i: N, x: N, y: N, w: N, seed: number, thick: number, keep: N): N {
  const r1 = hash(i.add(seed)), r2 = hash(i.add(seed + 17.3)), r3 = hash(i.add(seed + 41.1)), r4 = hash(i.add(seed + 73.9));
  const g = floor(i.add(r4.mul(2)).div(4.5)), gc = g.mul(4.5).add(1.5), gr = hash(g.add(seed + 5.5)), gl = hash(g.add(seed + 9.1));
  const len = r1.mul(0.35).add(gr.mul(0.25)).add(0.4);
  const t = y.div(len), tt = t.mul(t);
  const root = i.add(r2);
  const at = mix(root, gc, tt.mul(gr.mul(0.5))).add(gl.sub(0.5).mul(1.5).add(r3.sub(0.5).mul(1.3)).mul(t.mul(0.4).add(tt.mul(0.6))));
  const half = float(thick).mul(r4.mul(0.7).add(0.65)).mul(sat(t).mul(-0.85).add(1));
  const aa = max(w.mul(0.8), 0.04);
  const edge = smoothstep(half.sub(aa), half.add(aa), abs(x.sub(at))).oneMinus();
  const thin = min(half.mul(2).div(max(w, 1e-3)).add(0.2), 1);
  return edge.mul(thin).mul(smoothstep(0.65, 1.0, t).oneMinus()).mul(r2.mul(0.25).add(0.75)).mul(step(fract(r3.mul(7.13)), keep));
}

function layer(x: N, y: N, w: N, seed: number, thick: number, keep: N): N {
  const i = floor(x);
  let a: N = strand(i, x, y, w, seed, thick, keep);
  for (const d of [-3, -2, -1, 1, 2, 3]) a = max(a, strand(i.add(d), x, y, w, seed, thick, keep));
  return a;
}

const count = (upper: N): N => mix(float(30), float(70), upper);
export const lashWidth = (v: N): N => max(T.fwidth(v.x.mul(count(step(-5, v.w)))), 1e-3);

export function lashCover(v: N, w: N, on: N) {
  const s = v.x, y = v.y, shut = v.z, upper = step(-5, v.w);
  const x = s.mul(count(upper));
  const alpha = float(0).toVar();
  T.If(on.greaterThan(0.5), () => {
    const far = smoothstep(0.5, 1.4, w).toVar();
    const avg = mix(float(0.12), float(0.75), upper).mul(T.pow(sat(y).oneMinus(), 1.4));
    const strands = float(0).toVar();
    T.If(far.lessThan(0.99), () => {
      const keep = mix(float(0.45), float(1), upper).toVar();
      const a = layer(x, y, w, 3.1, 0.3, keep).toVar(), b = layer(x.mul(0.8).add(0.5), y.mul(1.2), w.mul(0.8), 91.7, 0.24, keep.mul(0.85)).mul(0.8);
      strands.assign(a.add(b.mul(a.oneMinus())));
    });
    const root = smoothstep(0.02, 0.3, y).oneMinus().mul(mix(float(0.08), mix(float(0.85), float(0.65), shut), upper));
    const ends = smoothstep(0, 0.2, s).mul(smoothstep(1, 0.88, s));
    const cover = max(mix(strands, avg, far), root).mul(ends);
    const strength = mix(mix(float(0.35), float(0.15), shut), mix(float(1.2), float(0.95), shut), upper);
    alpha.assign(sat(cover.mul(strength)));
  });
  return { alpha, tone: mix(float(0.8), float(1.6), sat(y)) };
}

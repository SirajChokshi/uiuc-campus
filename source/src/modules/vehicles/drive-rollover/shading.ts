import * as TSL from 'three/tsl';
import { FINISH_STEP } from '../finish.ts';
import { RIG } from '../mesh.ts';
import { MODE, SMEAR } from '../wreck/paint/shading.ts';
import type { Body, Marks, Shading, Wound } from '../wreck/shading.ts';
import { NO_EXTRA } from '../wreck/table.ts';

type N = any;
const { abs, attribute, clamp, dot, float, floor, fract, If, length, max, min, mix, normalGeometry, positionGeometry: p, saturate, sin, smoothstep, step, vec2, vec3, vec4 } = TSL as N;

const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();
const hash = (x: N): N => fract(sin(x.mul(91.345).add(17.13)).mul(4375.8545));
const readerOf = (e: Wound['extra']) => (e && e !== NO_EXTRA ? e.rolled : undefined);

function cabin(q: N, B: N) {
  const span = max(B.y.sub(B.x), 0.25);
  const up = saturate(q.y.sub(B.x).div(span));
  const past = max(max(B.z.sub(q.z), q.z.sub(B.w)), 0);
  return { up, past };
}

function share(q: N, B: N, C: N, hw: N) {
  const mid = B.z.add(B.w).mul(0.5), half = max(B.w.sub(B.z).mul(0.5), 0.4);
  const ux = clamp(q.x.div(hw.mul(0.8)), -1, 1), uz = clamp(q.z.sub(mid).div(half), -1.2, 1.2);
  return ux.mul(C.x).mul(0.4).add(uz.mul(C.y).mul(0.25)).add(0.7);
}

function shape(b: Body) {
  const read = readerOf(b.extra);
  if (!read) return (_q: N, move: N) => move;
  const A = read(0).toVar(), B = vec4(0, 1, 0, 1).toVar(), C = vec4(0).toVar(), H = vec3(0).toVar();
  If(A.x.greaterThan(0.001), () => {
    B.assign(read(1)); C.assign(read(2));
    const hi = floor(C.w.div(65536)).toVar(), rest = C.w.sub(hi.mul(65536)).toVar(), mid = floor(rest.div(256)).toVar();
    H.assign(vec3(rest.sub(mid.mul(256)).mul(0.01).sub(1.28), mid.mul(0.05).sub(6.4), hi.mul(0.002)));
  });
  return (q: N, move: N): N => {
    const out = vec3(move).toVar();
    If(A.x.greaterThan(0.001), () => {
      const { up, past } = cabin(q, B);
      const k = share(q, B, C, b.hw).toVar();
      const t = up.mul(up.mul(0.3).add(0.7)).toVar();
      const inside = fall(0.2, 1.3, past).toVar();
      const ph = b.seed.mul(6.3);
      const crease = abs(fract(q.z.mul(0.9).add(q.x.mul(0.55)).add(b.seed)).sub(0.5)).mul(4).sub(1).mul(sin(q.x.mul(3.1).sub(q.z.mul(1.3)).add(ph)).mul(0.4).add(0.7));
      const dish = fall(0, 0.8, abs(q.x).div(b.hw)).mul(0.15);
      const full = A.x.mul(k).mul(crease.mul(0.3).add(dish).add(1));
      const away = smoothstep(0.2, 0.75, length(vec2(q.x.sub(H.x), q.z.sub(H.y))));
      const drop = mix(min(full, H.z), full, away).mul(t).mul(inside).toVar();
      const bow = t.mul(up.oneMinus()).mul(4).mul(A.x).mul(k).mul(0.35).mul(inside);
      const sx = clamp(q.x.div(b.hw), -1, 1);
      const shift = C.x.mul(A.x).mul(-0.22).mul(t).mul(inside);
      out.addAssign(vec3(bow.mul(sx).add(shift), drop.negate(), 0));
    });
    return out;
  };
}

const rig: N = attribute('rig', 'vec4'), surf: N = attribute('surf', 'vec4');
const bodywork = (): N => {
  const ch = max(surf.w, 0);
  return max(step(rig.w, RIG.roll - 0.5), step(RIG.steer + 0.5, rig.w)).mul(step(ch.sub(floor(ch.add(0.5).div(FINISH_STEP)).mul(FINISH_STEP)), 0.5));
};

interface Zones { eFold: N; fFold: N; eRub: N; fRub: N; shift: N; skew: N }
let here: { at: N; gx: N; gy: N } | null = null;

export function beforeGround(gx: N, gy: N) { here = { at: null, gx, gy }; }

export function ground<Z extends Zones>(w: Wound, Z: Z): Z {
  const read = readerOf(w.extra), H = here;
  if (!read || !H) return Z;
  const eFold = Z.eFold.toVar(), fFold = Z.fFold.toVar(), rub = float(0).toVar(), at = (H.at = vec4(0).toVar()), on = float(0).toVar();
  If(w.extra.slot.mul(bodywork()).greaterThan(0.5), () => {
    const A = read(0).toVar();
    If(A.x.add(A.y).add(A.z).add(A.w).greaterThan(0.001), () => {
      const B = read(1).toVar(), C = read(2).toVar(), n = vec3(normalGeometry).toVar();
      const { up, past } = cabin(p, B);
      const U = up.toVar(), inside = fall(0.1, 0.9, past).toVar();
      const crush = saturate(A.x.div(0.16)).toVar(), k = share(p, B, C, w.hw).toVar();
      const outer = smoothstep(-0.5, -0.1, n.y).mul(mix(float(1), smoothstep(-0.5, 0, n.x.mul(p.x.sign())), step(0.5, abs(n.x)))).toVar();
      const ph = w.seed.mul(9.1);
      const patch = sin(p.z.mul(2.3).add(p.x.mul(3.1)).add(ph)).mul(sin(p.x.mul(4.3).sub(p.z.mul(1.7)).add(p.y.mul(3)).add(ph))).mul(0.5).add(0.5).toVar();

      const fold = crush.mul(k).mul(1.4).mul(smoothstep(0, 0.55, U)).mul(inside).mul(patch.mul(0.5).add(0.6)).toVar();
      eFold.assign(max(eFold, saturate(fold)));

      const crown = smoothstep(0.55, 0.85, U).mul(inside);
      const roofRub = A.y.mul(crown).mul(k.mul(0.6).add(0.75)).mul(patch.mul(0.6).add(0.7));
      const right = step(0, p.x), side = mix(A.z, A.w, right);
      const wall = fall(0.2, 0.55, w.hw.sub(abs(p.x))).mul(smoothstep(0.2, 0.5, abs(n.x)));
      const yb = p.y.sub(B.x);
      const band = max(fall(0.05, 0.3, abs(yb.add(0.12))), fall(0.04, 0.24, abs(yb.add(0.45))).mul(0.8)).max(smoothstep(0.7, 1, U).mul(inside).mul(0.7));
      const ends = smoothstep(-0.1, 0.5, w.hl.sub(abs(p.z)));
      const sideRub = side.mul(wall).mul(band).mul(ends).mul(patch.mul(0.7).add(0.55));
      const r = saturate(max(roofRub, sideRub).mul(outer)).toVar();
      rub.assign(r);
      const lid = step(0.6, n.y), across = mix(p.y, p.x, lid);
      at.assign(vec4(p.z, across.add(p.z.mul(C.z).mul(lid)), r, fold.mul(outer)));
      on.assign(1);
    });
  });
  return { ...Z, eFold, fFold, eRub: max(Z.eRub, rub), shift: mix(Z.shift, vec2(w.seed.mul(7.3), 0.37), on), skew: mix(Z.skew, w.seed.sub(0.5).mul(0.2), on) };
}

const hash2 = (c: N): N => fract(sin(dot(c, vec2(41.31, 289.17))).mul(4375.8545));
function noise(c: N): N {
  const i = floor(c).toVar(), f = fract(c), u = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
}

function gouges(u: N, v: N, pitch: number, px: N, seed: N, fill: N, run: number) {
  const c = v.div(pitch).toVar(), id = floor(c).add(seed).toVar(), f = fract(c).sub(0.5);
  const r = hash(id).toVar(), r2 = hash(id.add(31.7)).toVar();
  const seg = u.div(r2.mul(run).add(run * 0.5)).add(r.mul(17.3)).toVar(), si = floor(seg).toVar(), sf = fract(seg);
  const n = mix(hash(id.mul(3.3).add(si.mul(7.1))), hash(id.mul(3.3).add(si.mul(7.1)).add(7.1)), sf.mul(sf).mul(sf.mul(-2).add(3)));
  const on = smoothstep(0.85, 1.1, n.mul(0.8).add(r.mul(0.35)).add(fill.mul(0.5))).mul(smoothstep(0.05, 0.3, fill)).toVar();
  const half = r2.mul(r2).mul(0.2).add(0.08), aa = max(px.div(pitch), 0.01).toVar(), wide = max(half, aa.mul(0.7)).toVar();
  const line = fall(wide.sub(aa.mul(0.5)), wide.add(aa.mul(0.5)), abs(f.sub(r.sub(0.5).mul(0.4)))).mul(min(half.div(wide).mul(1.8), 1)).mul(on).mul(r.mul(0.5).add(0.5));
  return mix(line, fill.mul(0.3), smoothstep(0.35, 0.9, aa));
}

function marks(m: Marks, w: Wound, detail: boolean): Marks {
  const H = here;
  if (!H?.at) return m;
  const { at, gx, gy } = H, out = vec3(m.scuff, m.gouge, m.chip).toVar();
  If(at.z.add(at.w).greaterThan(0.01), () => {
    If(MODE.x.lessThan(0.01), () => { MODE.assign(vec4(1, 0, 0, 0)); });
    If(at.z.greaterThan(0.02), () => {
      const px = max(length(gx), length(gy)).toVar(), seed = w.seed.mul(40).add(7).toVar(), k = at.z;
      const l1 = gouges(at.x, at.y, 0.05, px, seed, k.mul(1.3), 0.9).toVar();
      const l2 = gouges(at.x, at.y.add(0.013), 0.027, px, seed.add(57), k.mul(1.1), 0.7).toVar();
      const l3 = detail ? gouges(at.x, at.y.sub(0.009), 0.014, px, seed.add(113), k, 0.5) : float(0);
      const swathe = noise(at.xy.mul(vec2(1.6, 9)).add(seed)).mul(0.65).add(noise(at.xy.mul(vec2(4, 40)).add(seed)).mul(0.35)).toVar();
      const worn = smoothstep(1.05, 1.35, swathe.add(k.mul(0.6))).mul(smoothstep(0.1, 0.4, k)).toVar();
      const bare = smoothstep(1.2, 1.35, swathe.add(k.mul(0.6))).mul(smoothstep(0.4, 0.8, k));
      out.assign(max(out, saturate(vec3(l1.mul(0.6).add(worn.mul(0.7)), max(l2, l3.mul(0.75)).max(l1.mul(0.9)), bare.mul(0.6)))));
      SMEAR.w.assign(max(SMEAR.w, saturate(l1.mul(0.7).add(worn.mul(0.45)))));
      If(MODE.z.lessThan(0.01), () => { MODE.z.assign(1); });
    });
  });
  return { ...m, scuff: out.x, gouge: out.y, chip: out.z };
}

export const shading: Shading = { shape, marks };

import * as TSL from 'three/tsl';
import { readSheet, SHEET } from '../../damage-sheets.ts';
import { eachBlow, onlyIf, skipUnless } from '../../drive-shader/loops.ts';
import { FINISH_STEP } from '../../finish.ts';
import { RIG } from '../../mesh.ts';
import type { Marks, Shading, Wound } from '../shading.ts';
import { SLOT } from '../state.ts';
import { BUMPER, LIFT, RIDE, SCRAPE_LIFT, SPREAD } from './code.ts';
import { HEAVY, heavyHere, heavyOn, markHeavy, placeHeavy, type HeavyHere } from './heavy-shading.ts';

type N = any;
const { abs, attribute, cos, dot, float, floor, fract, length, max, min, mix, normalGeometry, positionGeometry: p, property, saturate, sin, smoothstep, step, vec2, vec3, vec4, If } = TSL as N;

const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();
const bits = (v: N, at: number, n: number): N => {
  const a = at ? floor(v.add(0.5).div(2 ** at)) : v;
  return a.sub(floor(a.add(0.5).div(2 ** n)).mul(2 ** n));
};
const span = (k: N, [lo, hi]: readonly [number, number], n: number): N => k.mul((hi - lo) / n).add(lo);
const is = (v: N, k: number): N => step(abs(v.sub(k)), 0.5);
const hash = (x: N): N => fract(sin(x.mul(91.345).add(17.13)).mul(4375.8545));
const signed = (v: N) => v.mul(255 / 127.5).sub(128 / 127.5);
const lin = (c: N): N => c.mul(c).mul(c.mul(0.3).add(0.7));
const rgb12 = (c: N): N => lin(vec3(bits(c, 0, 4), bits(c, 4, 4), bits(c, 8, 4)).div(15));
const rgb11 = (c: N): N => lin(vec3(bits(c, 0, 4).div(15), bits(c, 4, 4).div(15), bits(c, 8, 3).div(7)));

export const SMEAR: N = property('vec4', 'paintSmear');
export const MODE: N = property('vec4', 'paintMode');

const rig: N = attribute('rig', 'vec4'), surf: N = attribute('surf', 'vec4');
const bodywork = (): N => {
  const ch = max(surf.w, 0);
  return max(step(rig.w, RIG.roll - 0.5), step(RIG.steer + 0.5, rig.w)).mul(step(ch.sub(floor(ch.add(0.5).div(FINISH_STEP)).mul(FINISH_STEP)), 0.5));
};

interface Zones { eFold: N; fFold: N; eRub: N; fRub: N; shift: N; skew: N }
interface Here { gx: N; gy: N; [k: string]: N }
let here: Here | null = null;
let big: HeavyHere | null = null;

export function clearPaint(gx: N, gy: N) {
  SMEAR.assign(vec4(0)); MODE.assign(vec4(0)); HEAVY.assign(vec4(0));
  here = { gx, gy };
}

const hash2 = (c: N): N => fract(sin(dot(c, vec2(41.31, 289.17))).mul(4375.8545));
function noise(c: N): N {
  const i = floor(c).toVar(), f = fract(c), u = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
}

function lines(u: N, v: N, pitch: number, px: N, seed: N, fill: N, run: number, thick = 0.1) {
  const c = v.div(pitch).toVar(), id = floor(c).add(seed).toVar(), f = fract(c).sub(0.5);
  const r = hash(id).toVar(), r2 = hash(id.add(31.7)).toVar();
  const seg = u.div(r2.mul(run).add(run * 0.5)).add(r.mul(17.3)).toVar(), si = floor(seg).toVar(), sf = fract(seg);
  const a = hash(id.mul(3.3).add(si.mul(7.1))), b = hash(id.mul(3.3).add(si.mul(7.1)).add(7.1));
  const n = mix(a, b, sf.mul(sf).mul(sf.mul(-2).add(3)));
  const on = smoothstep(0.9, 1.15, n.mul(0.8).add(r.mul(0.35)).add(fill.mul(0.45))).mul(smoothstep(0.02, 0.25, fill)).toVar();
  const half = r2.mul(r2).mul(thick).add(thick * 0.4).mul(on.mul(0.7).add(0.3)).toVar();
  const aa = max(px.div(pitch), 0.01).toVar();
  const wide = max(half, aa.mul(0.7)).toVar();
  const off = abs(f.sub(r.sub(0.5).mul(0.4)));
  const line = fall(wide.sub(aa.mul(0.5)), wide.add(aa.mul(0.5)), off).mul(min(half.div(wide).mul(1.8), 1)).mul(on).mul(r.mul(0.5).add(0.5));
  return mix(line, fill.mul(thick * 0.8), smoothstep(0.35, 0.9, aa));
}

export function placed<Z extends Zones>(w: Wound, Z: Z): Z {
  const H = here;
  if (!H) return Z;
  const eFold = Z.eFold.toVar(), fFold = Z.fFold.toVar(), eRub = Z.eRub.toVar(), fRub = Z.fRub.toVar();
  const foot = vec4(0).toVar(), smear = vec4(0).toVar(), dir = vec4(0).toVar(), head = vec4(0).toVar(), scr = vec4(0).toVar();
  H.foot = foot; H.smear = smear; H.dir = dir; H.head = head; H.scr = scr;
  const G = (big = heavyHere());
  If(w.extra.slot.mul(bodywork()).greaterThan(0.5), () => {
    const A = w.extra.read(SLOT.paint).toVar();
    const heavy = heavyOn(A.x).toVar();
    If(heavy.greaterThan(0.5), () => placeHeavy(w, A, G, eFold, fFold, eRub, fRub));
    If(A.x.mul(heavy.oneMinus()).greaterThan(0.5), () => {
      const B = w.extra.read(SLOT.paint + 1).toVar();
      const fade = bits(A.x, 0, 4).div(15).toVar(), keep = bits(A.x, 4, 4).toVar();
      const heavy = bits(A.x, 9, 1).toVar();
      const bumper = span(bits(A.x, 10, 4), BUMPER, 15).toVar(), ride = span(bits(A.x, 14, 4), RIDE, 15).toVar();
      const back = step(0, p.z), right = step(0, p.x).toVar();
      const keepE = mix(bits(keep, 0, 1), bits(keep, 1, 1), back), keepF = mix(bits(keep, 2, 1), bits(keep, 3, 1), right);
      const kE = max(keepE, fade.oneMinus()).toVar(), kF = max(keepF, fade.oneMinus()).toVar();
      const fromEnd = w.hl.sub(abs(p.z)).toVar(), fromSide = w.hw.sub(abs(p.x)).toVar();
      const plastic = heavy.oneMinus().mul(fall(bumper.sub(0.02), bumper.add(0.02), p.y)).mul(fall(0.42, 0.5, fromEnd)).toVar();
      head.assign(vec4(fade, plastic, 0, 0));

      eFold.mulAssign(kE); eRub.mulAssign(kE); fRub.mulAssign(kF);
      fFold.mulAssign(max(kF, smoothstep(0.05, 0.6, w.cave).mul(0.45)));

      const top = float(0).toVar();
      eachBlow(w.extra, [A.y, A.z, A.w, B.x], 'mark', (t, code) => {
        If(t.z.greaterThan(0.01), () => {
          const stuff = bits(code, 0, 2).toVar(), wide = span(bits(code, 14, 3), SPREAD, 7).toVar();
          const cy = ride.add(span(bits(code, 17, 3), LIFT, 7)).toVar();
          const nx = sin(t.w).toVar(), nz = cos(t.w).toVar(), amt = t.z;
          const end = smoothstep(0.45, 0.8, abs(nz)).toVar();
          const across = p.x.sub(t.x).mul(nz).sub(p.z.sub(t.y).mul(nx)).toVar();
          const inward = max(p.x.sub(t.x).mul(nx).add(p.z.sub(t.y).mul(nz)).negate(), 0).toVar();
          const boxIn = mix(w.hw.sub(p.x.mul(nx.sign())), w.hl.sub(p.z.mul(nz.sign())), step(0.5, end));
          const deep = max(mix(inward, boxIn, smoothstep(0.85, 0.98, max(abs(nx), abs(nz)))), 0).toVar();
          const dy = p.y.sub(cy).toVar();
          const R = wide.mul(0.7).add(amt.mul(0.55)).add(0.3).toVar();

          skipUnless(abs(across).lessThan(R.mul(1.51)).and(abs(dy).lessThan(amt.mul(0.48).add(0.73))).and(deep.lessThan(2.05)));
          const reach = mix(amt.mul(0.35).add(0.45), min(amt.mul(1.0).add(0.8), 1.7), end);
          const tall = mix(amt.mul(0.3).add(0.3), amt.mul(0.4).add(0.6), end);
          const fd = length(vec3(across.div(R.mul(1.25)), dy.div(tall), deep.div(reach))).toVar();
          const fold = fall(0.5, 1.2, fd).mul(smoothstep(0.08, 0.5, amt)).mul(plastic.mul(0.6).oneMinus()).mul(fade).toVar();
          eFold.assign(max(eFold, fold.mul(end))); fFold.assign(max(fFold, fold.mul(end.oneMinus())));


          const soft = is(stuff, 3).mul(0.6).oneMinus();
          const ux = saturate(abs(p.x).div(w.hw)), back2 = ux.mul(ux).mul(ux).mul(0.3).mul(end);
          const ru = wide.mul(0.6).add(amt.mul(0.36)).add(0.16).mul(mix(1.25, 1.1, end));
          const rv = amt.mul(0.13).add(mix(0.12, 0.22, end));
          const rd = mix(float(0.45), amt.mul(0.22).add(0.42), end);
          const ry = dy.add(end.mul(0.04));
          const d = length(vec3(across.div(ru), ry.div(rv), max(deep.sub(back2), 0).div(rd))).toVar();
          const k = smoothstep(0.02, 0.6, amt).mul(0.45).add(0.55).mul(soft).mul(fade).toVar();
          const rub = fall(0.4, 1.1, d).mul(k).toVar(), core = fall(0.15, 0.85, d).mul(smoothstep(0.1, 0.55, amt)).mul(soft).mul(fade);
          const split = fall(0.2, 0.8, fd).mul(smoothstep(0.25, 0.75, amt)).mul(soft).mul(fade);
          foot.assign(vec4(max(foot.x, rub), max(foot.y, core), max(foot.z, split), 0));
          If(rub.greaterThan(top), () => {
            top.assign(rub);
            smear.assign(vec4(rgb12(bits(code, 2, 12)), stuff));
            dir.assign(vec4(0, 0, end, fract(t.x.mul(3.7).add(t.y.mul(1.3))).mul(50)));
          });
        });
      });

      const S = mix(B.y, B.z, right).toVar();
      If(S.greaterThan(0.5), () => {
        const z0 = bits(S, 0, 6).div(63).mul(2).sub(1).mul(w.hl).toVar(), z1 = bits(S, 6, 6).div(63).mul(2).sub(1).mul(w.hl).toVar();
        const way = bits(S, 12, 1).mul(-2).add(1).toVar(), k = bits(S, 13, 4).div(15).mul(fade).toVar();
        const stuff = bits(S, 17, 2).toVar(), cy = ride.add(span(bits(S, 19, 2), SCRAPE_LIFT, 3));
        const len = max(z1.sub(z0), 0.1).toVar(), u = mix(z1.sub(p.z), p.z.sub(z0), step(0, way)).toVar();
        const wall = fall(0.25, 0.55, fromSide);
        const along = smoothstep(-0.15, 0.1, u).mul(fall(len.sub(0.5), len.add(0.2), u));
        const dy = p.y.sub(cy).sub(u.mul(0.012)).toVar();
        const env = along.mul(wall).mul(fall(k.mul(0.05).add(0.06), k.mul(0.08).add(0.13), abs(dy))).toVar();
        scr.assign(vec4(u, dy, len, env.mul(k)));
        If(env.mul(k).greaterThan(top.mul(0.8)), () => {
          smear.assign(vec4(rgb11(mix(bits(B.w, 0, 11), floor(B.w.add(0.5).div(2048)), right)), stuff));
        });
      });
    });
  });
  return { ...Z, eFold, fFold, eRub, fRub, shift: mix(Z.shift, vec2(w.seed.mul(7.3), 0.37), step(0.001, max(head.x, G.head.x))), skew: mix(Z.skew, w.seed.sub(0.5).mul(0.2), step(0.001, max(head.x, G.head.x))) };
}

function marks(m: Marks, w: Wound, detail: boolean): Marks {
  const H = here;
  if (!H?.head) return m;
  const { gx, gy, foot, smear, dir, head, scr } = H;
  const out = vec3(m.scuff, m.gouge, m.chip).toVar(), crest = saturate(m.hollow.mul(2.5)).toVar();
  If(head.x.greaterThan(0), () => {
    const px = max(length(gx), length(gy)).toVar();
    const n = abs(normalGeometry).toVar();
    const side = step(0.6, n.x).toVar(), lid = step(0.65, n.y).toVar();
    const lay = (v: N): N => mix(mix(vec2(v.x, v.y), vec2(v.z, v.x), lid), vec2(v.z, v.y), side);
    const q = lay(p).add(w.seed.mul(5.1)).toVar(), qx = lay(gx).toVar(), qy = lay(gy).toVar();
    const pv = max(length(vec2(qx.y, qy.y)), 0.0005).toVar();
    const far = smoothstep(0.01, 0.04, min(length(gx), length(gy)).max(px.mul(0.35))).toVar();
    MODE.assign(vec4(head.x, head.y, 0, 0));
    const any = max(max(foot.x, scr.w), foot.z.mul(crest)).toVar();
    If(any.greaterThan(0.005), () => {
      const stuff = smear.w, paintOn = is(stuff, 1).toVar(), grit = is(stuff, 0).toVar(), metalOn = is(stuff, 2).toVar();
      const rag = noise(q.mul(vec2(2.2, 7))).sub(0.5).toVar(), mottle = noise(q.mul(vec2(3.5, 30))).sub(0.5).mul(far.oneMinus()).toVar();
      const skip = mix(smoothstep(0.35, 0.65, noise(q.mul(vec2(7, 45)).add(3.7))), float(0.5), far).toVar();
      const K = vec2(3, 4), flake = signed(readSheet(SHEET.tempered, q.mul(K), qx.mul(K), qy.mul(K)).y).toVar();
      const A1 = vec2(0.45, 0.8), A2 = vec2(-0.6, 0.7);
      const a1 = readSheet(SHEET.abrasion, q.mul(A1), qx.mul(A1), qy.mul(A1));
      const ab = (detail ? max(a1, readSheet(SHEET.abrasion, q.mul(A2).add(vec2(0.37, 0.21)), qx.mul(0.6), qy.mul(0.7))) : a1).toVar();
      const edge = px.mul(3).add(0.05).toVar();
      const broken = saturate(mottle.mul(1.3).add(rag.mul(0.5)).add(0.5)).toVar();
      const hair = smoothstep(0.06, 0.25, ab.y).toVar();

      const inside = smoothstep(0, 0.35, foot.x);
      const rub = saturate(foot.x.add(rag.mul(0.6).add(mottle.mul(0.3)).mul(inside))).toVar();
      const core = saturate(foot.y.add(rag.mul(0.6).mul(smoothstep(0, 0.35, foot.y)))).toVar();
      const bu = q.x, bv = q.y.add(rag.mul(0.04)).toVar();
      const dense = min(rub.mul(mix(1.3, 1.6, dir.z)), 1.25).toVar();
      const [streak, drag] = onlyIf(dense.greaterThan(0), () => [lines(bu, bv, 0.028, pv, dir.w, dense, 0.3, 0.15).toVar(), lines(bu, bv.add(0.011), 0.04, pv, dir.w.add(9), dense, 0.4, 0.2).toVar()]);
      const bScuff = saturate(smoothstep(0.3, 1, rub).mul(broken).mul(mix(0.35, 0.5, dir.z)).add(ab.x.mul(rub)).add(drag.mul(0.6)));
      const crease = smoothstep(0.5, 0.8, crest).mul(foot.z).mul(skip.mul(0.6).add(0.4)).mul(far.mul(0.6).oneMinus());
      const bGouge = max(max(streak, hair.mul(smoothstep(0.2, 0.6, rub))), crease.mul(0.9)).mul(mix(0.9, 1, metalOn));
      const lvl = flake.mul(0.6).add(mottle.mul(0.5)).add(core.mul(0.65)).add(crest.mul(0.2)).sub(0.76);
      const bChip = mix(max(smoothstep(edge.negate(), edge, lvl), smoothstep(0.15, 0.35, ab.z)), core.mul(0.12), far).mul(smoothstep(0.2, 0.6, core));
      const bSmear = saturate(drag.mul(1.6).add(streak.mul(0.6)).add(hair.mul(rub).mul(0.8)).add(ab.x.mul(core).mul(0.6))).mul(skip.mul(0.7).add(0.3));

      const u = scr.x, v = scr.y.add(sin(u.mul(1.3).add(w.seed.mul(9))).mul(0.015)).add(rag.mul(0.02)).toVar();
      const t = saturate(u.div(max(scr.z, 0.1))).toVar();
      const press = saturate(scr.w.mul(mix(1.2, 0.55, t))).toVar();
      const seed = w.seed.mul(40).add(step(0, p.x).mul(13)).toVar();
      const [l1, l2, l3] = onlyIf(press.greaterThan(0.02), () => [lines(u, v, 0.045, pv, seed, press.mul(mix(1.2, 1.5, paintOn)), 1.0, 0.18).toVar(),
        lines(u, v.add(0.017), 0.028, pv, seed.add(57), press, 1.2, 0.12).toVar(),
        ...(detail ? [lines(u, v.sub(0.007), 0.014, pv, seed.add(113), press.mul(0.9), 0.6, 0.16)] : [])]);
      const gate = smoothstep(0.02, 0.3, press).toVar();
      const band = smoothstep(0.3, 1, press.add(rag.mul(0.4))).mul(broken).toVar();
      const sScuff = saturate(band.mul(0.22).add(l1.mul(0.5)).add(ab.x.mul(0.7))).mul(gate);
      const sGouge = max(l2, l3.mul(0.7)).max(hair.mul(0.7)).mul(gate);
      const sChip = smoothstep(0.15, 0.35, ab.z).mul(smoothstep(0.6, 1, press)).mul(0.7);
      const sSmear = saturate(l1.mul(1.8).add(l2.mul(0.8)).add(l3.mul(0.8)).add(hair.mul(0.7))).mul(skip.mul(0.7).add(0.3)).mul(gate);

      out.assign(max(out, saturate(vec3(max(bScuff, sScuff), max(bGouge, sGouge), max(bChip, sChip)))));
      const cover = max(bSmear, sSmear).toVar();
      const dust = max(smoothstep(0.3, 1, core).mul(broken), band.mul(gate).mul(0.6));
      const amt = paintOn.mul(cover).add(grit.mul(max(dust.mul(0.5), cover.mul(0.65)))).add(metalOn.mul(cover).mul(0.3));
      SMEAR.assign(vec4(smear.xyz, saturate(amt)));
      MODE.z.assign(grit.add(metalOn.mul(0.5)));
    });
  });
  const G = big;
  if (G) If(G.head.x.greaterThan(0), () => markHeavy(G, w, detail, gx, gy, out, crest, SMEAR));
  return { ...m, scuff: out.x, gouge: out.y, chip: out.z };
}

export const shading: Shading = { marks };

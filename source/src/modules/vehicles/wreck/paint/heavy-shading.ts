import * as TSL from 'three/tsl';
import { readSheet, SHEET } from '../../damage-sheets.ts';
import { eachBlow, onlyIf, skipUnless } from '../../drive-shader/loops.ts';
import type { Wound } from '../shading.ts';
import { SLOT } from '../state.ts';
import { BAND, RISE, SPLIT, WIDE } from './heavy-code.ts';

type N = any;
const { abs, atan, attribute, cos, dot, float, floor, fract, length, max, min, mix, normalGeometry, positionGeometry: p, property, saturate, sin, smoothstep, step, vec2, vec3, vec4, If } = TSL as N;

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
const hash2 = (c: N): N => fract(sin(dot(c, vec2(41.31, 289.17))).mul(4375.8545));
function noise(c: N): N {
  const i = floor(c).toVar(), f = fract(c), u = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
}
const surf: N = attribute('surf', 'vec4');

export const heavyOn = (head: N): N => bits(head, 8, 1);
export const HEAVY: N = property('vec4', 'paintHeavy');

function lines(u: N, v: N, pitch: number, px: N, seed: N, fill: N, run: number, thick: number) {
  const c = v.div(pitch).toVar(), id = floor(c).add(seed).toVar(), f = fract(c).sub(0.5);
  const r = hash(id).toVar(), r2 = hash(id.add(31.7)).toVar();
  const seg = u.div(r2.mul(run).add(run * 0.5)).add(r.mul(17.3)).toVar(), si = floor(seg).toVar(), sf = fract(seg);
  const a = hash(id.mul(3.3).add(si.mul(7.1))), b = hash(id.mul(3.3).add(si.mul(7.1)).add(7.1));
  const n = mix(a, b, sf.mul(sf).mul(sf.mul(-2).add(3)));
  const on = smoothstep(0.9, 1.15, n.mul(0.8).add(r.mul(0.35)).add(fill.mul(0.45))).mul(smoothstep(0.02, 0.25, fill)).toVar();
  const half = r2.mul(r2).mul(thick).add(thick * 0.45).mul(on.mul(0.7).add(0.3)).toVar();
  const aa = max(px.div(pitch), 0.01).toVar();
  const wide = max(half, aa.mul(0.7)).toVar();
  const off = abs(f.sub(r.sub(0.5).mul(0.4)));
  const line = fall(wide.sub(aa.mul(0.5)), wide.add(aa.mul(0.5)), off).mul(min(half.div(wide).mul(1.8), 1)).mul(on).mul(r.mul(0.5).add(0.5));
  return mix(line, min(fill, 1.2).mul(thick * 0.9), smoothstep(0.35, 0.9, aa));
}

export interface HeavyHere { head: N; foot: N; smear: N; dir: N; scr: N }
export const heavyHere = (): HeavyHere => ({ head: vec4(0).toVar(), foot: vec4(0).toVar(), smear: vec4(0).toVar(), dir: vec4(0).toVar(), scr: vec4(0).toVar() });

export function placeHeavy(w: Wound, A: N, H: HeavyHere, eFold: N, fFold: N, eRub: N, fRub: N) {
  const { head, foot, smear, dir, scr } = H;
  const B = w.extra.read(SLOT.paint + 1).toVar();
  const fade = bits(A.x, 0, 4).div(15).toVar(), keep = bits(A.x, 4, 4).toVar(), build = bits(A.x, 9, 2).toVar();
  const cab = span(bits(A.x, 11, 4), BAND, 15).toVar(), body = span(bits(A.x, 15, 4), BAND, 15).toVar();
  const split = span(bits(A.x, 19, 3), SPLIT, 7).mul(2).sub(1).mul(w.hl).toVar();
  const back = step(0, p.z), right = step(0, p.x).toVar();
  const kE = max(mix(bits(keep, 0, 1), bits(keep, 1, 1), back), fade.oneMinus()).toVar();
  const kF = max(mix(bits(keep, 2, 1), bits(keep, 3, 1), right), fade.oneMinus()).toVar();
  eFold.mulAssign(kE); eRub.mulAssign(kE); fFold.mulAssign(kF); fRub.mulAssign(kF);

  const fibre = is(build, 0).toVar(), box = is(build, 1).toVar(), alloy = is(build, 2).toVar();
  const aft = step(split, p.z).toVar();
  const band = mix(cab, body, aft).toVar();
  const fromEnd = w.hl.sub(abs(p.z)).toVar(), fromSide = w.hw.sub(abs(p.x)).toVar();
  const bar = fall(cab.sub(0.02), cab.add(0.04), p.y).mul(fall(0.45, 0.6, fromEnd)).mul(back.mul(box).oneMinus());
  const panel = mix(fibre.mul(2).add(max(alloy, box.mul(aft))), mix(float(3), float(4), fibre), step(0.5, bar)).toVar();
  const inside = step(0.001, abs(surf.w));
  head.assign(vec4(fade, panel, inside.oneMinus(), 0));
  const give = mix(mix(float(0.8), float(0.6), is(panel, 1)), float(0.12), is(panel, 2)).mul(mix(float(1), float(0.3), step(2.5, panel))).toVar();

  const top = float(0).toVar();
  eachBlow(w.extra, [A.y, A.z, A.w, B.x], 'bigMark', (t, code) => {
    If(t.z.greaterThan(0.01), () => {
      const stuff = bits(code, 0, 2).toVar(), wide = span(bits(code, 14, 3), WIDE, 7).toVar(), tall = bits(code, 17, 1).toVar();
      const at = mix(cab, body, step(split, t.y)).add(span(bits(code, 18, 4), RISE, 15));
      const nx = sin(t.w).toVar(), nz = cos(t.w).toVar(), amt = t.z;
      const end = smoothstep(0.45, 0.8, abs(nz)).toVar();
      const across = p.x.sub(t.x).mul(nz).sub(p.z.sub(t.y).mul(nx)).toVar();
      const inward = p.x.sub(t.x).mul(nx).add(p.z.sub(t.y).mul(nz)).negate();
      const boxIn = mix(w.hw.sub(p.x.mul(nx.sign())), w.hl.sub(p.z.mul(nz.sign())), step(0.5, end));
      const deep = max(mix(inward, boxIn, smoothstep(0.85, 0.98, max(abs(nx), abs(nz)))), 0).toVar();
      const slack = mix(float(0.3), float(0.5), end);
      const into = max(deep.sub(slack), 0).toVar();
      const dy = p.y.sub(at.add(tall.mul(0.1)).sub(end.mul(0.15))).toVar();
      const R = wide.mul(0.75).add(amt.mul(0.6)).add(0.3).toVar();
      const high = amt.mul(0.14).add(0.16).mul(tall.mul(0.5).add(1)).toVar();

      skipUnless(abs(across).lessThan(R.mul(2.51)).and(abs(dy).lessThan(high.mul(2.9))).and(into.lessThan(1.21)));

      const fd = length(vec3(across.div(R.mul(1.3)), dy.div(high.mul(2.4)), into.div(mix(0.5, 1.0, end)))).toVar();
      const fold = fall(0.4, 1.2, fd).mul(smoothstep(0.08, 0.55, amt)).mul(give).mul(fade).toVar();
      eFold.assign(max(eFold, fold.mul(end))); fFold.assign(max(fFold, fold.mul(end.oneMinus())));

      const soft = is(stuff, 3).mul(0.6).oneMinus();
      const ru = R.mul(mix(1.25, 1.0, end)).toVar();
      const d = length(vec3(across.div(ru), dy.div(high), into.div(mix(0.35, 0.4, end)))).toVar();
      const k = smoothstep(0.02, 0.55, amt).mul(0.45).add(0.55).mul(soft).mul(fade);
      const rub = fall(0.4, 1.1, d).mul(k).toVar(), core = fall(0.15, 0.85, d).mul(smoothstep(0.08, 0.55, amt)).mul(soft).mul(fade);
      const halo = fall(0.6, 2.0, d).mul(smoothstep(0.2, 0.7, amt)).mul(soft).mul(fade).toVar();
      foot.assign(vec4(max(foot.x, rub), max(foot.y, core), max(foot.z, halo), 0));
      const weight = rub.add(halo.mul(0.1)).toVar();
      If(weight.greaterThan(top), () => {
        top.assign(weight);
        smear.assign(vec4(rgb12(bits(code, 2, 12)), stuff));
        dir.assign(vec4(across.div(ru), dy.div(high.mul(1.6)), d, fract(t.x.mul(3.7).add(t.y.mul(1.3))).mul(50)));
      });
    });
  });

  const S = mix(B.y, B.z, right).toVar();
  If(S.greaterThan(0.5), () => {
    const z0 = bits(S, 0, 7).div(127).mul(2).sub(1).mul(w.hl).toVar(), z1 = bits(S, 7, 7).div(127).mul(2).sub(1).mul(w.hl).toVar();
    const way = bits(S, 14, 1).mul(-2).add(1).toVar(), k = bits(S, 15, 3).div(7).mul(fade).toVar();
    const stuff = bits(S, 18, 2).toVar(), tall = bits(S, 20, 1).toVar();
    const len = max(z1.sub(z0), 0.1).toVar(), u = mix(z1.sub(p.z), p.z.sub(z0), step(0, way)).toVar();
    const wall = fall(0.35, 0.7, fromSide);
    const along = smoothstep(-0.2, 0.15, u).mul(fall(len.sub(min(len.mul(0.35), 1.4)), len.add(0.2), u));
    const dy = p.y.sub(band.add(tall.mul(0.12))).toVar();
    const half = k.mul(0.08).add(0.12).mul(tall.mul(0.8).add(1)).toVar();
    const env = along.mul(wall).mul(fall(half.mul(0.6), half.mul(1.3), abs(dy))).mul(k).toVar();
    scr.assign(vec4(u, dy, len, env));
    If(env.greaterThan(top.mul(0.8)), () => {
      smear.assign(vec4(rgb11(mix(bits(B.w, 0, 11), floor(B.w.add(0.5).div(2048)), right)), stuff));
    });
  });
}

export function markHeavy(H: HeavyHere, w: Wound, detail: boolean, gx: N, gy: N, out: N, crest: N, SMEAR: N) {
  const { head, foot, smear, dir, scr } = H;
  const panel = head.y, open = head.z;
  const px = max(length(gx), length(gy)).toVar();
  const n = abs(normalGeometry).toVar();
  const side = step(0.6, n.x).toVar(), lid = step(0.7, n.y).toVar();
  const lay = (v: N): N => mix(mix(vec2(v.x, v.y), vec2(v.z, v.x), lid), vec2(v.z, v.y), side);
  const q = lay(p).add(w.seed.mul(5.1)).toVar(), qx = lay(gx).toVar(), qy = lay(gy).toVar();
  const pv = max(length(vec2(qx.y, qy.y)), 0.0005).toVar();
  const far = smoothstep(0.015, 0.06, min(length(gx), length(gy)).max(px.mul(0.35))).toVar();
  HEAVY.assign(vec4(head.x, panel, 0, 0));
  If(max(max(foot.x, foot.z), scr.w).mul(open).greaterThan(0.005), () => {
    const stuff = smear.w, paintOn = is(stuff, 1).toVar(), grit = is(stuff, 0).toVar(), metalOn = is(stuff, 2).toVar();
    const alu = is(panel, 1).toVar(), fib = is(panel, 2).toVar(), bar = step(2.5, panel).toVar();
    const rag = noise(q.mul(vec2(1.6, 5))).sub(0.5).toVar(), mottle = noise(q.mul(vec2(2.5, 20))).sub(0.5).mul(far.oneMinus()).toVar();
    const skip = mix(smoothstep(0.3, 0.65, noise(q.mul(vec2(4, 28)).add(3.7))), float(0.55), far).toVar();
    const K = vec2(1.8, 2.6), cells = readSheet(SHEET.tempered, q.mul(K), qx.mul(K), qy.mul(K)).toVar();
    const flake = signed(cells.y).toVar();
    const A1 = vec2(0.32, 0.6), A2 = vec2(-0.45, 0.55);
    const a1 = readSheet(SHEET.abrasion, q.mul(A1), qx.mul(A1), qy.mul(A1));
    const ab = (detail ? max(a1, readSheet(SHEET.abrasion, q.mul(A2).add(vec2(0.37, 0.21)), qx.mul(0.45), qy.mul(0.55))) : a1).toVar();
    const edge = px.mul(2.5).add(0.05).toVar();
    const broken = saturate(mottle.mul(1.3).add(rag.mul(0.5)).add(0.5)).toVar();
    const hair = smoothstep(0.06, 0.25, ab.y).toVar();

    const rub = saturate(foot.x.add(rag.mul(0.6).add(mottle.mul(0.3)).mul(smoothstep(0, 0.35, foot.x)))).toVar();
    const core = saturate(foot.y.add(rag.mul(0.6).mul(smoothstep(0, 0.35, foot.y)))).toVar();
    const bv = q.y.add(rag.mul(0.05)).toVar(), dense = min(rub.mul(1.35), 1.2).toVar();
    const [streak, drag] = onlyIf(dense.greaterThan(0), () => [lines(q.x, bv, 0.045, pv, dir.w, dense, 0.5, 0.16).toVar(), lines(q.x, bv.add(0.017), 0.07, pv, dir.w.add(9), dense, 0.7, 0.2).toVar()]);
    const bScuff = saturate(smoothstep(0.3, 1, rub).mul(broken).mul(fib.mul(0.2).add(0.4)).add(ab.x.mul(rub)).add(drag.mul(0.6)));
    const [craze] = onlyIf(foot.z.mul(fib).greaterThan(0), () => {
      const ang = atan(dir.y, dir.x).div(6.2832).add(0.5).mul(11).add(rag.mul(0.8)).add(mottle.mul(0.15)).toVar();
      const spoke = abs(fract(ang).sub(0.5)), reachS = hash(floor(ang).add(dir.w)).mul(1.2).add(0.8);
      const sw = max(px.mul(2.2).div(max(dir.z, 0.4)), 0.02);
      const web = fall(sw, sw.mul(2), spoke).mul(fall(reachS.mul(0.7), reachS, dir.z)).mul(min(float(0.05).div(sw), 1));
      return [max(web, smoothstep(0.3, 0.6, cells.x).mul(fall(0.5, 1.2, dir.z))).mul(foot.z).mul(fib).mul(far.mul(0.7).oneMinus())];
    });
    const crease = smoothstep(0.5, 0.8, crest).mul(foot.z).mul(skip.mul(0.6).add(0.4)).mul(fib.oneMinus());
    const bGouge = max(max(max(streak, hair.mul(smoothstep(0.2, 0.6, rub))), crease.mul(0.9)), craze);
    const lvl = flake.mul(0.6).add(mottle.mul(0.5)).add(core.mul(0.7)).add(crest.mul(0.2)).add(fib.mul(0.06)).add(bar.mul(0.06)).sub(alu.mul(0.1)).sub(0.76);
    const bChip = mix(max(smoothstep(edge.negate(), edge, lvl), smoothstep(0.15, 0.35, ab.z)), core.mul(0.18), far).mul(smoothstep(0.2, 0.6, core));
    const bSmear = saturate(drag.mul(1.6).add(streak.mul(0.6)).add(hair.mul(rub).mul(0.8)).add(ab.x.mul(core).mul(0.7))).mul(skip.mul(0.7).add(0.3));

    const u = scr.x, t = saturate(u.div(max(scr.z, 0.1))).toVar();
    const seed = w.seed.mul(40).add(step(0, p.x).mul(13)).toVar();
    const v = scr.y.add(sin(u.mul(0.7).add(seed)).mul(0.03)).add(rag.mul(0.03)).toVar();
    const surge = noise(vec2(u.mul(0.6), seed)).mul(0.7).add(0.7);
    const [press] = onlyIf(scr.w.greaterThan(0), () => [saturate(scr.w.mul(mix(1.25, 0.7, t)).mul(surge))]);
    const [l1, l2, l3] = onlyIf(press.greaterThan(0.02), () => [lines(u, v, 0.08, pv, seed, press.mul(1.45), 1.8, 0.17).toVar(),
      lines(u, v.add(0.023), 0.045, pv, seed.add(57), press.mul(1.2), 2.0, 0.15).toVar(),
      ...(detail ? [lines(u, v.sub(0.011), 0.022, pv, seed.add(113), press, 1.0, 0.16)] : [])]);
    const gate = smoothstep(0.02, 0.3, press).toVar();
    const band = smoothstep(0.3, 1, press.add(rag.mul(0.4))).mul(broken).toVar();
    const sScuff = saturate(band.mul(fib.mul(0.2).add(0.3)).add(l1.mul(0.55)).add(ab.x.mul(0.8))).mul(gate);
    const sGouge = max(l2, l3.mul(0.7)).max(hair.mul(0.7)).max(l1.mul(alu).mul(0.8)).mul(gate);
    const sChip = smoothstep(0.15, 0.35, ab.z).mul(smoothstep(0.5, 1, press)).mul(0.8);
    const sSmear = saturate(l1.mul(1.8).add(l2.mul(0.8)).add(l3.mul(0.8)).add(hair.mul(0.7))).mul(skip.mul(0.75).add(0.25)).mul(gate);

    out.assign(max(out, saturate(vec3(max(bScuff, sScuff), max(bGouge, sGouge), max(bChip, sChip)))));
    const cover = max(bSmear, sSmear).toVar();
    const dust = max(smoothstep(0.3, 1, core).mul(broken), band.mul(gate).mul(0.7));
    SMEAR.assign(vec4(smear.xyz, saturate(paintOn.mul(cover).add(grit.mul(max(dust.mul(0.4), cover.mul(0.65)))).add(metalOn.mul(cover).mul(0.3)))));
    HEAVY.assign(vec4(head.x, panel, grit.add(metalOn.mul(0.5)), flake));
  });
}

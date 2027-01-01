
import * as TSL from 'three/tsl';
import { TRIM } from '../style.ts';
import { NOISE } from '../texels.ts';
import type { Textures } from '../textures.ts';
import { JOINT, JOINT_BASE, JOINT_END, JOINT_GRAIN, MARK, MARK_STEP } from './brickwork-kit.ts';
import type { Relief } from './brickwork-maps.ts';
import { lodFor, type Shelf, type Shelved } from './pack.ts';


type N = any;
const T: N = TSL;
const { If, Loop, float, int, vec2, vec3, mix, max, abs, fract, floor, select, smoothstep, saturate, dot, normalize, cross, length, texture } = T;

export interface Shading {
  relief: Relief | undefined; rows?: Shelved; tex: Textures;
   
  albedo(uv: N): N;   base?(uv: N): N; blend?: N; sharp?: N;
  sun: N; key: N; amb: N;
    uv: N; P: N; N: N; T: N; B: N; tuv: N; g0: N; g1: N; L: N; slice: N; px: N; layer: N; sid: N; dux: N; duy: N;
    tx: N; nm: N; col: N; ao: N; nrm: N; rough: N;
}

const hash2 = (p: N): N => { const q = fract(vec2(p).mul(vec2(123.34, 456.21))); const r = q.add(dot(q, q.add(45.32))); return fract(r.x.mul(r.y)); };

export function modelledTrim(sid: N, raw: N, bits: N) {
  const mark = int(T.floor(raw.sub(float(sid)).mul(MARK_STEP).add(0.5))).toVar();
  const on: N = mark.greaterThan(0), worn = bits.toVar();
  If(on, () => { bits.assign(bits.sub(bits.bitAnd(int(TRIM.sill | TRIM.lintel | TRIM.keystone | TRIM.surround)))); });
  return {
    worn,
    under(p: N, d: N, hw: N, hh: N, sun: N, col: N, ao: N) {
      If(on, () => {
        const has = (b: number): N => float(select(mark.bitAnd(int(b)).notEqual(int(0)), 1, 0));
        const ax = abs(p.x).sub(hw).toVar(), out = max(d, 0).toVar();
        const beneath = (y: N, reach: number, fall: number) => { const k = y.sub(p.y); return smoothstep(fall, 0, k).mul(T.step(-0.001, k)).mul(smoothstep(reach + 0.08, reach - 0.04, ax)); };
        const k1 = beneath(hh, 0.1, 0.2).mul(has(MARK.head));
        const k2 = beneath(hh.negate().sub(0.09), 0.08, 0.32).mul(has(MARK.sill));
        const k3 = smoothstep(0.3, 0.1, out).mul(has(MARK.side));
        const lean = saturate(float(1).sub(abs(p.x.add(sun.mul(0.2))).sub(hw).div(0.2))).mul(smoothstep(0.25, -0.05, abs(p.y).sub(hh))).mul(has(MARK.side));
        const k = saturate(max(max(k1, k2), max(k3.mul(0.7), lean.mul(0.6)))).toVar();
        col.mulAssign(float(1).sub(k.mul(0.32)));
        ao.mulAssign(float(1).sub(k.mul(0.5)));
      });
    },
  };
}

const toned = (S: Shading, tx: N) => S.col.div(max(tx.mul(tx).mul(2.5), vec3(1e-3))).toVar();

export function shelve(R: Relief | undefined, shelf: Shelf) { if (!R) return undefined; const r = shelf.add(R.table); R.changed = r.flush; return r; }

export function masonry(S: Shading) {
  const dpx = T.dFdx(S.P).toVar(), dpy = T.dFdy(S.P).toVar();
  If(S.sid.lessThan(1 - JOINT_BASE).and(S.sid.greaterThan(1 - JOINT_END)), () => { jointed(S, dpx, dpy); });
  if (S.relief) If(S.sid.greaterThanEqual(0), () => { displaced(S, S.relief!, dpx, dpy); });
}

function displaced(S: Shading, R: Relief, dpx: N, dpy: N) {
  const toEye = T.cameraPosition.sub(S.P).toVar(), dist = length(toEye).toVar();
  If(dist.lessThan(R.range), () => {
    const info = S.rows!.read(S.layer, 0).toVar();
    If(info.x.greaterThan(0).and(abs(S.N.y).lessThan(0.7)), () => {
      const slice = int(info.y.add(0.5)).toVar(), V = toEye.negate().div(max(dist, 1e-3)).toVar();
      const fade = (S.blend ? smoothstep(R.range, R.range * 0.55, dist).mul(S.blend.oneMinus()) : smoothstep(R.range, R.range * 0.55, dist)).toVar(), depth = info.x.mul(fade).toVar();
      const cr = cross(dpx, dpy).toVar(), g = cr.div(max(length(cr), 1e-20)).toVar();
      const Np = vec3(select(dot(g, S.N).lessThan(0), g.negate(), g)).toVar(), Tp = normalize(vec3(Np.z, 0, Np.x.negate())).toVar(), Bp = cross(Np, Tp).toVar();
      const square = dot(V, Np).negate().toVar(), facing = max(square, 0.3).toVar();
      const size = R.pool.n;
      const lod = max(T.log2(max(T.min(length(S.g0), length(S.g1)).mul(1.5), max(length(S.g0), length(S.g1)).mul(0.25)).mul(size)), 0).toVar();
      const H = (p: N) => R.pool.node.sample(p).depth(slice).level(lod).b;

      const lean = vec2(dot(V, Tp), dot(V, Bp)).div(facing).toVar();
      const cap = vec2(1.6, 0.7);
      const travel = lean.div(T.sqrt(lean.div(cap).mul(lean.div(cap)).add(1))).mul(smoothstep(0.12, 0.4, square)).mul(S.L).mul(depth).toVar();
      const steps = floor(mix(R.steps, R.steps * 0.5, facing.mul(facing)).mul(fade.mul(0.4).add(0.6))).toVar();
      const start = S.tuv.sub(travel.mul(0.1)).toVar(), dt = float(1).div(steps).toVar();
      const t = float(0).toVar(), below = H(start).oneMinus().toVar(), prevBelow = below.toVar(), prevT = float(0).toVar();
      Loop(R.steps, () => {
        If(t.greaterThanEqual(below), () => { T.Break(); });
        prevT.assign(t); prevBelow.assign(below);
        t.addAssign(dt);
        below.assign(H(start.add(travel.mul(t))).oneMinus());
      });
      const a = prevBelow.sub(prevT), b = max(t.sub(below), 0);
      const hit = mix(prevT, t, select(t.greaterThan(0), saturate(a.div(max(a.add(b), 1e-4))), 0)).min(1).toVar();
      const uv = start.add(travel.mul(hit)).toVar();
      const r = R.pool.node.sample(uv).depth(slice).grad(S.g0, S.g1).toVar();
      const tx = S.albedo(uv).toVar();

      const lit = dot(S.sun, S.N).toVar(), h0 = r.b, along = vec2(dot(S.sun, Tp), dot(S.sun, Bp)).div(max(lit, 0.35)).mul(S.L).mul(depth).toVar();
      const occ = float(0).toVar();
      for (const f of [0.25, 0.5, 0.85]) occ.assign(max(occ, H(uv.add(along.mul(f))).sub(h0.add(f + 0.08)).mul(2.5)));
      const keyL = T.luminance(S.key).mul(saturate(lit)), ambL = max(T.luminance(S.amb), 0.02);
      const share = keyL.div(keyL.add(ambL.mul(3)));
      const fine = r.a.sub(128 / 255).mul(2), grain = (S.sharp ? fine.mul(S.sharp.oneMinus()) : fine).add(1);
      const base = toned(S, S.tx.rgb);
      const cav = smoothstep(0.0, 0.8, r.b).toVar(), near = smoothstep(0.014, 0.005, S.px).mul(fade).toVar();
      const light = float(1).sub(saturate(occ).mul(share).mul(0.7).mul(step01(lit)));
      const shade = light.mul(mix(1, cav.mul(0.2).add(0.83), near));
      S.col.assign(base.mul(tx.rgb.mul(tx.rgb).mul(2.5)).mul(mix(1, grain, fade)).mul(mix(1, shade, fade)));
      S.ao.assign(tx.a.mul(mix(1, cav.mul(0.3).add(0.7), fade)));
      S.tx.assign(tx);
      S.nm.assign(mix(S.nm, r.rg.mul(2).sub(1).mul(1.2), fade));
      S.nrm.assign(normalize(S.N.add(S.T.mul(S.nm.x)).add(S.B.mul(S.nm.y))));
    });
  });
}
const step01 = (x: N): N => smoothstep(0.02, 0.15, x);

function jointed(S: Shading, dpx: N, dpy: N) {
  const code = S.sid.negate().add(1 - JOINT_BASE).toVar(), cell = code.div(4).toVar(), kind = code.sub(cell.mul(4)).toVar();
  const pitch = float(cell).mul(select(kind.equal(JOINT.brick), JOINT_GRAIN[0], select(kind.equal(JOINT.stone), JOINT_GRAIN[1], JOINT_GRAIN[2]))).toVar();
  const det = S.dux.x.mul(S.duy.y).sub(S.dux.y.mul(S.duy.x)).toVar();
  const du = dpx.mul(S.duy.y).sub(dpy.mul(S.dux.y)).mul(select(det.lessThan(0), float(-1), float(1))).toVar();
  const U = du.div(max(length(du), 1e-12)).toVar(), W = cross(S.N, U).toVar();
  const x = S.uv.x.div(pitch).toVar(), id = floor(x).toVar(), f = fract(x), edge = float(0.5).sub(abs(f.sub(0.5))).mul(pitch).toVar();
  const aa = S.px.mul(1.2).toVar(), near = smoothstep(0.5, 0.12, S.px.div(pitch)).toVar();
  const cover = (w: number) => saturate(float(w).sub(edge).div(aa).add(0.5));
  const seed = T.round(S.N.x.mul(3).add(S.N.z.mul(5))).toVar();
  const h = hash2(vec2(id, select(kind.equal(JOINT.stone), float(0), seed).add(3.7)).mul(0.731).add(0.11)).toVar(), h2 = hash2(vec2(id, 1.3).mul(0.913).add(7.1)).toVar();
  const tilt = T.sign(f.sub(0.5)).mul(saturate(float(1).sub(edge.div(float(0.016))))).mul(near);
  If(kind.equal(JOINT.brick), () => {
    const grain = (k: number) => S.tex.noise[0](S.uv.mul(k).add(h.mul(0.61)), lodFor(S.dux, S.duy, NOISE * k));
    const g = grain(9).sub(0.5).toVar(), speck = grain(2.2).g.sub(0.5);
    const tone = h.sub(0.5).mul(0.4).add(1.0).mul(mix(1, 0.72, T.step(0.9, fract(h.mul(13.1))))).mul(speck.mul(0.7).add(g.g.mul(0.6)).add(1));
    const body = T.min(toned(S, S.tx.rgb), vec3(1.2)).toVar();
    const face = body.mul(mix(1, tone, near)).toVar();
    const m = cover(0.0045).mul(near).toVar();
    const lime = mix(body, vec3(0.4, 0.36, 0.32), 0.4).mul(0.85);
    S.col.assign(mix(face, lime, m));
    S.ao.assign(float(1).sub(m.mul(0.25)));
    S.rough.assign(0.88);
    S.nrm.assign(normalize(S.N.add(U.mul(g.r.mul(0.5).add(tilt.mul(0.45)).add(h.sub(0.5).mul(0.1)).mul(near))).add(W.mul(g.g.mul(0.5).add(h2.sub(0.5).mul(0.08)).mul(near)))));
  }).ElseIf(kind.equal(JOINT.stone), () => {
    const patch = S.tuv.add(vec2(h, h2).mul(5)), shifted = (S.base ? S.base(patch) : texture(S.tex.surfaces, patch).depth(S.slice).grad(S.g0, S.g1)).rgb;
    const m = cover(0.006).mul(near).toVar();
    const base = toned(S, S.tx.rgb);
    S.col.assign(base.mul(mix(S.tx.rgb, shifted, near).pow(2).mul(2.5)).mul(mix(1, h.mul(0.1).add(0.95), near)).mul(float(1).sub(m.mul(0.3))));
    S.ao.mulAssign(float(1).sub(m.mul(0.5)));
    S.nrm.assign(normalize(S.nrm.add(U.mul(tilt.mul(0.6)))));
  }).Else(() => {
    const gap = saturate(abs(f.sub(0.5)).sub(0.3).mul(pitch).div(aa).add(0.5));
    S.col.mulAssign(mix(0.8, mix(1.0, 0.5, gap), near));
    S.ao.assign(mix(0.85, mix(1, 0.55, gap), near));
  });
}

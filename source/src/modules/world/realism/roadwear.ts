
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { Model } from '../model.ts';
import { L } from '../surfaces.ts';
import { crosswalkWear, eitherPaint, isCrosswalk, unpackCrosswalk } from '../exterior/crosswalk-shade.ts';
import { HOOKS, type GroundShading } from './ground-shader.ts';
import { LEAD, RUN, SPAN, TEXELS, inlays, laneTable } from './roadwear-lanes.ts';
import { PAINT_BASE, PAINT_SPAN, REACH } from './roadwear-paint.ts';
import { Layer } from './roadwear-layer.ts';
import { JOINT, SEAM, STRIDE, TAR_SWELL, WearPlan, type Piece } from './roadwear-plan.ts';
import { MAPS, blankTextures, wearTextures } from './roadwear-tex.ts';

type N = any;
const T = TSL as N;
const { Fn, If, float, vec2, vec3, vec4, mix, max, min, abs, floor, fract, clamp, saturate, smoothstep, dot, length, step } = T;
const texture = (t: N, uv: N): N => t.sample(uv);
const uni = (v: unknown): N => T.uniform(v).setGroup(T.renderGroup);

const LEVEL: Record<Quality, [number, number]> = { low: [60, 0.4], medium: [95, 0.75], high: [130, 1], ultra: [170, 1] };
const TILE = 1 / 2.4;

const rot = (p: N) => vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8)));

interface Look { tex: Record<(typeof MAPS)[number], N>; range: number; wet: N; snow: N;   shown: N;   ground: N[] }
export interface WearTones { asphalt?: THREE.Color; concrete?: THREE.Color; brick?: THREE.Color }
const TONES = ['asphalt', 'concrete', 'brick'] as const;

function frame({ range, shown, snow }: Look) {
  const uv = T.attribute('rwUv', 'vec2'), A = T.attribute('rwA', 'vec4'), B = T.attribute('rwB', 'vec4'), C = T.attribute('rwC', 'vec4');
  const p = T.attribute('position', 'vec3'), mv = T.cameraViewMatrix.mul(vec4(p, 1)).xyz, d = length(mv);

  const loose = step(20, C.w), slack = loose.mul(min(float(0.035).div(max(T.cameraPosition.y.sub(p.y).div(max(d, 0.01)), 0.05)), 0.6));
  const pull = min(min(C.w, 7).mul(d.mul(0.0006).add(0.004)).add(slack), d.mul(0.25));
  const fade = saturate(smoothstep(range * 0.55, range - 16, length(p.sub(T.cameraPosition))).oneMinus()).mul(shown).mul(snow.oneMinus());
  return { uv, A, B, C, p: T.varying(p.xz), fade: T.varying(fade), vertex: T.cameraProjectionMatrix.mul(vec4(mv.mul(float(1).sub(pull.div(max(d, 0.01)))), 1)) };
}

function outline(uv: N, A: N) {
  const round = step(0.5, A.w), r = mix(float(0.03), min(A.y, A.z).mul(step(A.w, 0.9).mul(0.2).add(0.8)), round);
  const q = abs(uv).sub(A.yz).add(r);
  return length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(r);
}

interface LaneWear { m: N; wheel: N; oil: N }
const below0 = (v: N): N => max(T.sign(v).negate(), 0);
const darken = (m: N) => vec3(1).sub(vec3(0.97, 1, 1.04).mul(m));

type Lookup = (p: N, x: N, y: N) => N;
interface WearNoise { grime: Lookup; cracks?: Lookup; grain?: Lookup }
const lookup = (t: N): Lookup => (p, x, y) => texture(t, p).grad(x, y);
const scaled = (f: Lookup, k: number): Lookup => (p, x, y) => f(p.mul(k), x.mul(k), y.mul(k));
const hash = (p: N): N => { const a = fract(p.mul(vec2(0.1031, 0.103))), b = a.add(dot(a, a.yx.add(33.33))); return fract(b.x.add(b.y).mul(b.x)); };

function laneWear({ grime, cracks, grain }: WearNoise, U: N, gx: N, gy: N, strength: N, gauge: N, seed: N, queue: N, kind: N, age: N, on: N): LaneWear {
  const D = (p: N, sc: [number, number]) => grime(p.mul(vec2(...sc)), gx.mul(vec2(...sc)), gy.mul(vec2(...sc)));
  const s = U.add(vec2(seed.mul(3.7), seed.mul(11.3))).toVar();
  const sway = D(s, [0.05, 0.018]).sub(0.5).toVar();
  const broad = D(s.add(3.1), [0.12, 0.05]).toVar();
  const streak = D(vec2(s.x.add(sway.mul(0.5)), s.y), [0.55, 0.035]).toVar();
  const mid = D(s.add(7.7), [0.35, 0.16]).toVar();
  const x = U.x.sub(sway.mul(0.5)).toVar();
  const light = step(0.5, kind);
  const wd = abs(abs(x).sub(gauge)).toVar(), tracked = step(0.1, gauge);
  const band = T.exp(wd.mul(wd).mul(-1 / 0.09)).mul(tracked).toVar();
  const drip = T.exp(x.mul(x).mul(-1 / 0.11)).toVar();
  const amt = strength.mul(on).toVar();
  const wheel = band.mul(amt).mul(streak.mul(1.0).add(0.45)).mul(broad.mul(0.6).add(0.7)).toVar();
  const oil = drip.mul(amt).mul(queue.mul(1.3).add(0.35)).mul(smoothstep(0.25, 0.95, mid.add(streak.mul(0.4)).sub(0.15)).mul(0.8).add(0.35)).toVar();
  const dusky = smoothstep(0.15, 0.6, wd).mul(step(gauge.sub(abs(x)), 0)).mul(amt).mul(broad.mul(0.08));
  const m = oil.mul(mix(0.3, 0.24, light)).add(wheel.mul(mix(-0.34, 0.2, light))).add(dusky).toVar();
  if (cracks && grain) {
    const rut = smoothstep(0.5, 0.75, broad.add(age.sub(0.75).mul(0.5))).mul(smoothstep(0.55, 0.15, wd)).mul(step(kind, 0.5)).mul(tracked).mul(on).toVar();
    const fine = scaled(grain, TILE)(s, gx, gy).toVar();
    If(rut.greaterThan(0.01), () => {
      const f = cracks(s, gx, gy);
      m.addAssign(f.mul(rut).mul(fine.r.mul(0.5).add(0.6)).mul(0.5));
    });
    m.addAssign(fine.b.sub(0.5).mul(band).mul(amt).mul(0.3));
  }
  return { m, wheel, oil };
}

function rubber(x: N, strength: N, lw: N, wait: N, sway: N, drift: N, grain: N): N {
  const c = x.sub(sway.sub(0.5).mul(0.16)).toVar(), g = min(float(0.92), lw.mul(0.27));
  const wd = abs(c).sub(g).toVar();
  const band = T.exp(wd.mul(wd).mul(-1 / 0.2)), between = smoothstep(0.1, -0.5, wd).mul(0.38);
  const amt = strength.mul(0.5).add(0.62).mul(wait.mul(0.1).add(1)).mul(drift.mul(0.16).add(0.92));
  return saturate(band.add(between)).mul(amt).mul(grain.mul(0.1).add(0.95)).mul(0.24);
}

function toneMaterial(look: Look) {
  const { tex, wet } = look, F = frame(look), { uv, A, B } = F, detail = lookup(tex.detail), net = scaled(lookup(tex.relief), 0.42);
  const noise: WearNoise = { grime: (p, x, y) => detail(p, x, y).g, cracks: (p, x, y) => net(p, x, y).b, grain: detail };
  const col = Fn(() => {
    const U = uv.toVar(), a = A.toVar(), b = B.toVar(), w = F.p.toVar(), k = floor(a.x.add(0.5)).toVar();
    const gx = T.dFdx(U).toVar(), gy = T.dFdy(U).toVar(), px = max(length(gx), length(gy)).max(1e-4).toVar();
    const wx = T.dFdx(w).toVar(), wy = T.dFdy(w).toVar();
    const D = (p: N, s: N | [number, number]) => { const sc = Array.isArray(s) ? vec2(s[0], s[1]) : s; return texture(tex.detail, p.mul(sc)).grad(gx.mul(sc), gy.mul(sc)); };
    const W = (p: N, s: number) => texture(tex.detail, p.mul(s)).grad(wx.mul(s), wy.mul(s));
    const out = vec3(1).toVar();
    If(k.lessThan(0.5), () => {
      If(abs(b.y.sub(1)).lessThan(0.5).and(a.z.greaterThan(0.1)), () => {
        const d = W(w, 0.042).toVar(), f = W(w, 0.19).toVar();
        out.assign(vec3(1).sub(rubber(U.x, a.y, a.z.mul(4.3), b.x, d.r, d.g, f.b).mul(b.w).mul(smoothstep(1.5, 1.25, abs(U.x)))));
      }).Else(() => {
        const r = laneWear(noise, U, gx, gy, a.y, a.z, a.w, b.x, b.y, b.z, b.w);
        out.assign(mix(vec3(1), darken(r.m), smoothstep(1.6, 1.2, abs(U.x))));
      });
    }).ElseIf(k.lessThan(1.5), () => {
      const s = U.add(vec2(a.w, a.w.mul(5.1))).toVar();
      const n1 = D(s, [0.2, 0.07]).g, n2 = D(s.add(1.3), [0.4, 0.25]).toVar();
      const reach = n1.mul(0.7).add(0.25).mul(a.z).mul(mix(1, 0.3, step(abs(b.y.sub(1)), 0.5).mul(b.z)));
      const g = smoothstep(reach, 0, U.x.add(n2.r.sub(0.5).mul(0.35))).mul(b.x).mul(a.y).toVar();
      const conc = step(0.5, b.y);
      const curbGrit = mix(vec3(0.72, 0.69, 0.65), vec3(1.25, 1.2, 1.1), n2.g.mul(0.7).mul(conc.oneMinus()));
      const shoulder = vec3(1.12, 1.0, 0.82);
      out.assign(mix(vec3(1), mix(shoulder, curbGrit, b.z), saturate(g.mul(0.85))));
      out.mulAssign(float(1).sub(smoothstep(0.18, 0, U.x).mul(0.25).mul(b.z).mul(b.x)));
    }).ElseIf(k.lessThan(2.5), () => {
      const s = vec2(U.y.mul(0.37), a.w.mul(0.173).add(U.x.mul(0.2))).toVar(), sc = vec2(0.37, 0.2);
      const n = texture(tex.detail, s).grad(gx.yx.mul(sc), gy.yx.mul(sc)).toVar();
      const n2 = texture(tex.detail, s.mul(vec2(3, 1)).add(0.4)).grad(gx.yx.mul(sc).mul(vec2(3, 1)), gy.yx.mul(sc).mul(vec2(3, 1))).toVar();
      const off = n.r.sub(0.5).mul(0.05).add(n2.r.sub(0.5).mul(0.03)).mul(b.y);
      const hw = a.z.mul(mix(1, n2.g.mul(1.3).add(0.3), min(b.y, 1))).mul(b.x.mul(0.7).add(0.3)).toVar();
      const fw = max(abs(gx.x).add(abs(gy.x)), 0.0008).toVar(), wide = max(hw, fw.mul(0.6)).toVar();
      const dd = abs(U.x.sub(off)).toVar();
      const core = saturate(wide.sub(dd).div(fw).add(0.5)).mul(hw.div(wide));
      const halo = smoothstep(0.06, 0, dd).mul(0.18).mul(min(b.y.add(0.4), 1)).mul(n2.g.add(0.4));
      out.assign(vec3(1).sub(saturate(max(core, halo).mul(a.y).mul(b.x))));
    }).ElseIf(k.lessThan(3.5), () => {
      const cell = floor(a.z.add(0.5)), row = floor(cell.mul(0.5));
      const st = vec2(cell.sub(row.mul(2)), row).add(clamp(U, 0.01, 0.99)).mul(0.5);
      const t = texture(tex.stains, st).grad(gx.mul(0.5), gy.mul(0.5)).rgb;
      const ch = floor(a.w.add(0.5)), pickc = vec3(step(ch, 0.5), step(0.5, ch).mul(step(ch, 1.5)), step(1.5, ch));
      const fine = W(w, TILE).b.sub(0.5).mul(0.6).add(1);
      out.assign(vec3(1).sub(mix(vec3(1), vec3(0.95, 1, 1.08), b.x).mul(saturate(dot(t, pickc).mul(a.y).mul(fine)))));
    }).ElseIf(k.lessThan(4.5), () => {
      const n = W(w.add(b.w), 0.2).toVar(), fw = px.mul(1.2).toVar();
      const sd = outline(U, a).toVar(), inside = saturate(sd.negate().div(fw).add(0.5));
      const seam = saturate(max(float(0.012), fw.mul(0.5)).sub(abs(sd)).div(fw).add(0.5)).mul(min(float(0.012).div(fw.mul(0.5)), 1)).mul(b.y);
      out.assign(vec3(mix(1, b.x.add(n.g.sub(0.5).mul(0.08)), inside)).mul(seam.mul(0.6).oneMinus()));
    }).ElseIf(k.lessThan(5.5), () => {
      const s = vec2(U.x.mul(6).add(a.w), U.y.mul(0.02).add(a.w)), sc = vec2(6, 0.02);
      const n = texture(tex.detail, s).grad(gx.mul(sc), gy.mul(sc)).r;
      const body = smoothstep(a.z, a.z.mul(0.7), abs(U.x));
      out.assign(vec3(1).sub(body.mul(n.mul(0.8).add(0.4)).mul(a.y).mul(b.x)));
    }).Else(() => {
      const n = W(w.add(b.x), 0.3).toVar(), r = length(U).sub(a.z).add(n.g.sub(0.5).mul(a.w));
      out.assign(vec3(1, 1.02, 1.06).mul(smoothstep(a.w, 0, r).mul(a.y).mul(n.r.mul(0.5).add(0.6))).oneMinus());
    });
    const k2 = F.fade.mul(mix(1, 0.6, wet));
    return vec4(mix(vec3(1), clamp(out, 0, 2), k2).mul(0.5), 1);
  })();
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  m.name = 'world.roadwear.tone';
  m.vertexNode = F.vertex;
  m.fragmentNode = col;
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  return m;
}

function litMaterial(look: Look) {
  const { tex, wet, ground } = look, F = frame(look), { uv, A, B, C } = F;
  const rough = float(0.8).toVar('rwRough'), metal = float(0).toVar('rwMetal'), nrm = vec3(0, 1, 0).toVar('rwNrm');
  const base = ground[0];
  const shade = Fn(() => {
    const U = uv.toVar(), a = A.toVar(), b = B.toVar(), c = C.toVar(), w = F.p.toVar(), k = floor(a.x.add(0.5)).toVar();
    const gx = T.dFdx(U).toVar(), gy = T.dFdy(U).toVar(), wx = T.dFdx(w).toVar(), wy = T.dFdy(w).toVar();
    const sof = max(min(length(wx), length(wy)).mul(1.5), 0.001).toVar();
    const col = vec3(0).toVar(), alpha = float(0).toVar();
    rough.assign(0.85); metal.assign(0); nrm.assign(vec3(0, 1, 0));
    const tar = (v: N) => vec3(0.021, 0.021, 0.022).mul(v);
    If(k.lessThan(0.5), () => {
      const p = w.add(b.w).mul(TILE).toVar();
      const t = texture(tex.detail, p).grad(wx.mul(TILE), wy.mul(TILE)).toVar();
      const r = texture(tex.relief, p).grad(wx.mul(TILE), wy.mul(TILE)).toVar();
      const big = texture(tex.detail, rot(w).mul(0.09).add(b.w)).grad(wx.mul(0.09), wy.mul(0.09)).toVar();
      const rag = step(0.5, b.z);
      const sd = outline(U, a).add(big.r.sub(0.5).mul(mix(0.01, 0.22, rag))).add(t.r.sub(0.5).mul(mix(0.008, 0.06, rag))).toVar();
      const inside = saturate(sd.negate().div(sof).add(0.5)).toVar();
      const tone = b.x.mul(t.b.sub(0.5).mul(1.6).add(1)).mul(big.g.mul(0.2).add(0.9));
      col.assign(base.mul(tone)); rough.assign(mix(0.72, 0.9, saturate(b.x.sub(0.5).mul(2))));
      If(c.y.greaterThan(0.5), () => {
        const lanes = floor(c.z), at = c.x.add(U.x).div(c.y).toVar(), n = floor(at), x = at.sub(n).sub(0.5).mul(c.y).toVar();
        const wd = abs(abs(x).sub(min(float(0.82), c.y.mul(0.26))));
        const on = step(0, n).mul(step(n, lanes.sub(0.5))).mul(fract(c.z)).toVar();
        const wheel = T.exp(wd.mul(wd).mul(-11)).mul(on).mul(big.g.add(0.4)).toVar(), oil = T.exp(x.mul(x).mul(-9)).mul(on).mul(big.r);
        col.mulAssign(darken(oil.mul(0.3).sub(wheel.mul(0.24))));
        rough.subAssign(wheel.mul(0.08));
      });
      alpha.assign(inside.mul(mix(0.97, 0.9, rag)));
      const rn = r.rg.mul(2).sub(1).mul(0.6);
      nrm.assign(T.normalize(vec3(rn.x, 1, rn.y)));
      const swell = t.g.mul(0.7).add(big.g.mul(0.3)).sub(0.5).mul(2 * TAR_SWELL).add(1);
      const sw = max(mix(float(0.008), swell.mul(SEAM), b.y).add(t.r.sub(0.5).mul(0.008)), 0.003).toVar(), wide = max(sw, sof.mul(0.6)).toVar();
      const left = mix(0.55, saturate(t.g.mul(0.3).add(0.72).sub(t.b.sub(0.5).mul(0.4))), b.y);
      const seam = saturate(wide.sub(abs(sd)).div(sof).add(0.5)).mul(sw.div(wide)).mul(rag.oneMinus()).mul(left).toVar();
      col.assign(mix(col, tar(mix(1.3, t.b.mul(0.8).add(0.6), b.y)), seam));
      rough.assign(mix(rough, mix(0.9, 0.72, b.y), seam));
      nrm.assign(T.normalize(mix(nrm, vec3(0, 1, 0), seam.mul(0.6))));
      alpha.assign(max(alpha, seam));
    }).ElseIf(k.lessThan(1.5), () => {

      const sc = vec2(0.9, 0.6), blur = sc.mul(3), s = vec2(U.y, U.x).mul(sc).add(vec2(0, a.w.mul(0.37))).toVar();
      const n = texture(tex.detail, s).grad(gx.yx.mul(blur), gy.yx.mul(blur)).toVar();
      const t = texture(tex.detail, w.mul(TILE)).grad(wx.mul(TILE), wy.mul(TILE)).toVar();
      const hw = max(b.y.mul(n.g.sub(0.5).mul(2 * TAR_SWELL).add(1)).mul(b.x.mul(0.7).add(0.3)).add(t.r.sub(0.5).mul(0.008)), 0.002).toVar();
      const dd = abs(U.x.add(n.r.sub(0.5).mul(0.025))).toVar();
      const wide = max(hw, sof.mul(0.6)).toVar();
      const left = saturate(b.z.sub(t.b.sub(0.5).mul(0.5)));
      alpha.assign(saturate(wide.sub(dd).div(sof).add(0.5)).mul(hw.div(wide)).mul(saturate(b.x.mul(3))).mul(left));
      col.assign(tar(a.z.mul(t.b.mul(0.8).add(0.6))));
      rough.assign(mix(0.62, 0.85, t.g));
    }).Else(() => {
      const slot = floor(a.y.add(0.5)), row = floor(slot.mul(0.25)), sc = vec2(0.25, 0.5);
      const st = vec2(slot.sub(row.mul(4)), row).add(clamp(U, 0.004, 0.996)).mul(sc).toVar(), g0 = gx.mul(sc).toVar(), g1 = gy.mul(sc).toVar();
      const d = texture(tex.data, st).grad(g0, g1).toVar(), n = texture(tex.normal2, st).grad(g0, g1).rg.mul(2).sub(1).toVar();
      col.assign(texture(tex.basecolor, st).grad(g0, g1).rgb.mul(a.z));
      alpha.assign(d.r); rough.assign(d.g); metal.assign(d.b);
      const tu = c.xy, tv = vec2(c.y, c.x.negate()).mul(c.z), o = tu.mul(n.x).add(tv.mul(n.y));
      nrm.assign(T.normalize(vec3(o.x, 1, o.y)));
    });
    col.mulAssign(mix(1, 0.65, wet.mul(metal.oneMinus())));
    rough.assign(mix(rough, min(rough, 0.3), wet));
    return vec4(col, alpha.mul(F.fade));
  })();
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false });
  m.name = 'world.roadwear';
  m.vertexNode = F.vertex;
  m.colorNode = shade; m.roughnessNode = rough; m.metalnessNode = metal;
  m.normalNode = T.transformNormalToView(nrm);
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  return m;
}

function paintWear(detail: Lookup, G: N[], col: N, uv: N, w: N, wx: N, wy: N, coarse = detail): [N, N] {
  const q = uv.sub(PAINT_BASE).div(PAINT_SPAN), code = floor(q).toVar(), at = q.sub(code).sub(0.5).mul(PAINT_SPAN).toVar();
  const split = (c: N, n: number): [N, N] => { const hi = floor(c.add(0.5).div(n)); return [floor(c.sub(hi.mul(n)).add(0.5)), hi]; };
  const [lanes, u1] = split(code.x, 12), [gaugeN, shapeN] = split(u1, 4), shape = shapeN.toVar();
  const [c0, reachN] = split(code.y, 32), [ageN, gr] = split(c0, 8), age = ageN.div(7).toVar();
  const gauge = gaugeN.mul(0.015).add(0.22);
  const reach = REACH.slice(1).reduce<N>((acc, r, i) => acc.add(step(i + 0.5, reachN).mul(r - REACH[i])), float(REACH[0]));
  const crossed = step(0.5, shape).mul(step(shape, 1.5)), coat = step(1.5, shape);
  const S = 0.6;
  const t = scaled(detail, S)(w, wx, wy).toVar();
  const rw = rot(w).toVar();
  const t2 = scaled(coarse, 0.071)(rw, rot(wx), rot(wy)).toVar();
  const t3 = coarse(rw.yx.mul(0.23).add(0.37), rot(wx).yx.mul(0.23), rot(wy).yx.mul(0.23)).toVar();
  const inLane = step(0, at.x).mul(step(at.x, lanes));
  const off = abs(fract(at.x).sub(0.5).add(t2.g.sub(0.5).mul(0.05)));
  const wd = off.sub(gauge).mul(3.3);
  const tyre = T.exp(wd.mul(wd).mul(-10)).mul(inLane).mul(crossed.mul(0.6).add(0.4)).toVar();
  const rim = smoothstep(0.03, -0.004, reach.sub(abs(at.y))).toVar();
  const body = age.mul(0.2).sub(0.04).add(t2.g.sub(0.5).mul(0.22)).add(crossed.mul(age.mul(0.1).add(0.03)));
  const slabbed = step(abs(gr.sub(1)), 0.5).toVar();
  const loss = mix(body, body.mul(0.45).sub(0.06), coat).add(tyre.mul(age.mul(0.3).add(0.14))).add(rim.mul(age.mul(0.25).add(0.1))).toVar();
  loss.assign(mix(loss, t2.g.mul(0.08).add(tyre.mul(0.06)).sub(coat.mul(0.06)), slabbed));
  const px = max(length(wx), length(wy)), soft = clamp(px.mul(4), 0.02, 0.5).toVar();
  const ev = t.r.mul(0.8).add(t3.r.mul(0.2)).sub(0.5).mul(1.15).add(0.5);
  const far = smoothstep(0.015, 0.1, px);
  const keep = mix(smoothstep(loss.sub(soft), loss.add(soft), ev), saturate(loss.add(0.03)).oneMinus(), far.mul(0.85)).toVar();
  const under = mix(G[0], mix(G[1], G[2], step(1.5, gr)), step(0.5, gr)).mul(t.b.sub(0.5).mul(1.6).add(1));
  const dirt = saturate(t.g.mul(0.16).add(t2.g.mul(0.12)).add(0.7).sub(tyre.mul(0.2)).sub(age.mul(0.08)));
  const thin = mix(0.7, 1, saturate(ev.sub(loss).mul(4)));
  const faded = mix(col, vec3(T.luminance(col)), age.mul(0.18).add(0.06));
  const paint = faded.mul(dirt).mul(mix(thin, 0.9, far)).mul(vec3(1, 0.985, 0.95)).mul(t.b.sub(0.5).mul(0.5).add(1)).toVar();
  If(slabbed.greaterThan(0.5), () => {
    const lum = T.luminance(col).toVar(), base = T.luminance(G[1]).toVar();
    const yellow = saturate(col.r.sub(col.b).div(lum).sub(0.3)), green = saturate(col.g.sub(col.r).div(lum).sub(0.3));
    const white = vec3(0.99, 1, 1.02).mul(2.1);
    const hue = mix(mix(white, vec3(1.35, 1.0, 0.42).mul(1.25), yellow), vec3(0.36, 1.3, 0.42).mul(0.95), green);
    paint.assign(hue.mul(base).mul(t.g.mul(0.1).add(t.b.sub(0.5).mul(0.4)).add(0.95).sub(tyre.mul(0.1))));
  });
  return [mix(under, paint, keep), keep];
}

function wearPaint(mat: THREE.MeshStandardNodeMaterial, { tex, ground, shown }: Look) {
  const was: N = mat.colorNode;
  if (!was) return;
  const G = ground.map((c) => c.mul(0.95));
  mat.colorNode = Fn(() => {
    const col = vec3(was).toVar(), uv = T.attribute('uv', 'vec2').toVar(), w = T.positionWorld.xz.toVar();
    const wx = T.dFdx(w).toVar(), wy = T.dFdy(w).toVar();
    const raw = T.attribute('uv', 'vec2'), X = T.varying(unpackCrosswalk(raw)).toVar(), gx = T.dFdx(X.xy).toVar(), gy = T.dFdy(X.xy).toVar();
    const detail = lookup(tex.detail), four: Lookup = (p, x, y) => { const t = detail(p, x, y).toVar(); return vec4(t.r, t.g, t.r, saturate(t.b.sub(0.5).mul(2).add(0.5))); };
    If(uv.x.greaterThan(PAINT_BASE - 100), () => { col.assign(mix(col, eitherPaint(isCrosswalk(uv), () => crosswalkWear(four, G, col, X, gx, gy), () => paintWear(detail, G, col, uv, w, wx, wy))[0], shown)); });
    return col;
  })();
}

const FAR = 420;

const chipped = (n: Lookup): Lookup => (p, x, y) => {
  const a = n(p, x, y).toVar(), b = scaled(n, 4)(p.add(0.13), x, y).toVar();
  const q = p.mul(60).add(a.ab.sub(0.5).mul(3)).toVar(), sk = vec2(q.x.sub(q.y.mul(0.577)), q.y.mul(1.155)).toVar(), f = fract(sk);
  const cell = T.mod(floor(sk), 509).add(step(1, f.x.add(f.y)).mul(0.37));
  const flake = mix(hash(cell), 0.5, smoothstep(0.003, 0.015, max(length(x), length(y))));
  const lines = smoothstep(0.08, 0.02, abs(b.r.sub(0.5))).mul(smoothstep(0.4, 0.65, a.g)).mul(0.2)
    .add(smoothstep(0.05, 0, abs(a.g.sub(0.5).add(b.g.sub(0.5).mul(0.04)))).mul(smoothstep(0.5, 0.7, a.r)).mul(0.3));
  const e = a.r.mul(0.45).add(a.b.mul(0.25)).add(b.g.mul(0.3)).add(b.a.mul(0.15)).add(flake.mul(0.35)).sub(lines);
  return vec3(saturate(e.sub(0.403).mul(1.35)), a.g, b.a.sub(0.5).mul(0.65).add(0.5));
};

function wearGround({ ground, shown, wet }: Look, table: THREE.Texture) {
  const G = ground.map((c) => c.mul(0.95));

  const raw = T.attribute('uv', 'vec2'), code = floor(T.attribute('wcol', 'vec4').a.mul(255).add(0.5));
  const packed = step(PAINT_BASE - 100, raw.x), paint = packed.mul(step(abs(floor(code.div(8).add(0.01)).sub(L.paint)), 0.5)), road = packed.sub(paint);
  const size = vec2(SPAN, RUN), rel = raw.sub(PAINT_BASE), cell = floor(rel.div(size)).mul(road), inner = rel.sub(cell.mul(size));
  const read = (t: number): N => T.textureLoad(table, T.ivec2(cell.x.mul(TEXELS).add(t + 0.5), cell.y.add(0.5)));
  const t0 = read(0), t3 = read(3), st = inner.y.sub(LEAD).add(t0.x);
  const vRoad = T.varying(vec4(inner.x.sub(SPAN / 2), st, st.sub(t3.x), t3.y.sub(st)).mul(road).add(unpackCrosswalk(raw, paint)));
  const flat = (v: N): N => T.varying(v).setInterpolation('flat');
  const v0 = flat(vec4(t0.y, t0.z.mul(road).sub(paint), t0.w, t3.z)), cut2 = flat(t3.w), v1 = flat(read(1)), v2 = flat(read(2));

  return (S: GroundShading) => {
    const w = S.position.xz.toVar(), wx = T.dFdx(w).toVar(), wy = T.dFdy(w).toVar();
    const at = vec4(vRoad).toVar(), gx = T.dFdx(at.xy).toVar(), gy = T.dFdy(at.xy).toVar();
    const n = lookup(T.texture(S.noise)), noise: WearNoise = { grime: (p, x, y) => n(p, x, y).g };
    If(v0.y.lessThan(-0.5), () => {
      const [col, keep] = eitherPaint(isCrosswalk(raw), () => crosswalkWear(n, G, S.color, at, gx, gy), () => paintWear(chipped(n), G, S.color, T.attribute('uv', 'vec2'), w, wx, wy, n));
      S.color.assign(mix(S.color, col, shown));
      S.roughness.assign(mix(0.9, S.roughness, mix(1, keep, shown)));
    }).ElseIf(v0.y.greaterThan(0.5), () => {
      const r1 = v1, r2 = v2, o = at.x, s = at.y, left = v0.x, lw = v0.y, phase = v0.z, strength0 = r1.z, age = r1.w, tag = r2.w;
      const digit = (v: N, n: number): N => floor(v.add(0.5).div(n));
      const back = digit(r1.x, 16).toVar(), count = r1.x.sub(back.mul(16)).toVar(), q1 = digit(r2.z, 64).toVar(), q0 = r2.z.sub(q1.mul(64));
      const t1 = digit(tag, 100), t2 = digit(t1, 4), seed = tag.sub(t1.mul(100)).toVar();
      const kind = t1.sub(t2.mul(4)).toVar(), open = digit(t2, 3).toVar(), hand = t2.sub(open.mul(3)).toVar();
      const open1 = digit(open, 2), open0 = open.sub(open1.mul(2));
      const aged = age.sub(0.55).mul(step(kind, 0.5)).mul(smoothstep(0, 10, min(s.sub(r2.x), r2.y.sub(s)))).toVar();
      S.color.mulAssign(aged.mul(0.22).add(1));
      S.roughness.addAssign(aged.mul(0.08));
      If(abs(kind.sub(1)).lessThan(0.5), () => {
        const mean = ground[1].toVar(), old = step(0.6, age).toVar();
        const mottle = S.fine.r.sub(0.5).mul(0.08).add(S.mid.g.sub(0.5).mul(0.06));
        S.color.assign(mean.mul(clamp(S.color.div(max(mean, 0.01)).sub(1).mul(mix(0.75, 1, old)), mix(-0.18, -0.3, old), 0.2).add(mottle.mul(old.mul(0.8).add(1))).add(1)));
        S.ao.assign(mix(S.ao, 0.95, 0.4));
      });

      If(S.dist.lessThan(FAR).and(shown.greaterThan(0)), () => {
        const lane = floor(o.sub(left).div(lw)).toVar();
        If(lane.greaterThan(-0.5).and(lane.lessThan(count.sub(0.5))), () => {
          const x = o.sub(left).sub(lane.add(0.5).mul(lw)).toVar();
          const shared = step(0.5, hand).mul(step(hand, 1.5)).mul(step(abs(lane.sub(back)), 0.5)), both = step(1.5, hand);
          const on = smoothstep(FAR, FAR * 0.5, S.dist).mul(shown).mul(shared.oneMinus()).mul(mix(1, smoothstep(r2.x, r2.x.add(5), s), open0)).mul(mix(1, smoothstep(r2.y, r2.y.sub(5), s), open1)).toVar();
          const queue = (from: N, reach: N) => smoothstep(max(reach, 5), 4, from).mul(step(-1, from)).mul(step(1, reach)).mul(mix(0.75, 1, step(30, reach)));
          const runsBack = step(lane, back.sub(0.5)).toVar();
          const wait = max(queue(at.z, q0).mul(max(runsBack, both)), queue(at.w, q1).mul(runsBack.oneMinus()));
          If(abs(kind.sub(1)).lessThan(0.5), () => {
            const m = rubber(x, strength0, lw, wait, S.mid.r, S.mid.b, S.fine.b).mul(on).mul(smoothstep(lw.mul(0.5), lw.mul(0.5).sub(0.35), abs(x))).mul(mix(1, 0.7, wet)).toVar();
            S.color.mulAssign(float(1).sub(m));
            S.roughness.subAssign(m.mul(0.12));
          }).Else(() => {
            const strength = strength0.mul(hash(vec2(seed.add(11), lane.add(5))).mul(0.35).add(0.8));
            const U = vec2(x, s).toVar();
            const wear = laneWear(noise, U, gx, gy, strength, min(float(0.82), lw.mul(0.26)), seed.add(lane.mul(13.7)), wait, kind, age, on);
            const edge = smoothstep(lw.mul(0.5), lw.mul(0.5).sub(0.3), abs(x)).toVar();
            const polish = saturate(wear.wheel).mul(edge).toVar(), oily = saturate(wear.oil).mul(edge).toVar();
            const crest = S.height.sub(0.5).mul(step(0, S.kind));
            const m = wear.m.mul(clamp(crest.mul(mix(-1.2, 0.8, below0(wear.m))).add(1), 0.5, 1.5)).mul(mix(1, 0.7, wet)).toVar();
            S.color.mulAssign(mix(vec3(1), clamp(darken(m.mul(mix(1, 0.8, below0(m)))), 0.3, 1.4), edge));
            S.roughness.subAssign(polish.mul(0.1).add(oily.mul(0.05)));
            S.bump.mulAssign(float(1).sub(polish.mul(0.3)));
          });
        });
      });

      If(phase.greaterThan(-0.5), () => {

        const halves = (v: N) => { const h = floor(v.add(0.5).div(4096)); return [v.sub(h.mul(4096)), h]; };
        const nearL = float(-99).toVar(), nearR = float(99).toVar(), fc = float(0).toVar();
        for (const q of [...halves(v0.w), ...halves(cut2)]) {
          const c = q.div(60).sub(32).add(step(q, 0.5).mul(131)).toVar(), gone = step(c, o);
          nearL.assign(max(nearL, mix(float(-99), c, gone))); nearR.assign(min(nearR, c.add(gone.mul(200)))); fc.addAssign(gone);
        }
        If(r1.x.lessThan(0.5).and(nearR.sub(nearL).greaterThan(60)), () => {
          const t = o.sub(mix(nearL, nearR, step(nearL, -90))).div(strength0).toVar(), k = floor(t).toVar();
          nearL.assign(o.sub(t.sub(k).mul(strength0))); nearR.assign(nearL.add(strength0)); fc.addAssign(k.add(step(k, -0.5)));
        });
        const cutOver = (k: N) => { const q = k.mul(JOINT).add(phase); return step(1, min(q.sub(r2.x), r2.y.sub(q))); };
        const along = s.sub(phase).div(JOINT).toVar(), ia = floor(along).toVar();
        const slab = hash(vec2(mix(ia.sub(1), ia, cutOver(ia)).add(seed).add(512), fc.add(64)));
        const fx = o.sub(nearL.add(nearR).mul(0.5)).toVar(), fy = fract(along).sub(0.5).mul(JOINT).toVar();
        const ex = min(o.sub(nearL), nearR.sub(o)).min(9).toVar();
        const ey = mix(float(9), float(JOINT / 2).sub(abs(fy)), cutOver(floor(along.add(0.5)))).toVar();
        S.color.mulAssign(slab.sub(0.5).mul(mix(0.06, 0.1, step(0.6, age))).add(1));
        const acrossX = step(ex, ey).sub(step(ey, ex)).max(0).toVar();
        const d = min(ex, ey).toVar();
        const blur = max(mix(abs(gx.y).add(abs(gy.y)), abs(gx.x).add(abs(gy.x)), acrossX), 0.003).toVar();
        const half = mix(float(0.007), float(0.009), acrossX), wide = max(half, blur.mul(0.6)).toVar();
        const seen = saturate(wide.sub(d).div(blur).add(0.5)).mul(T.sqrt(half.div(wide))).mul(smoothstep(70, 35, S.dist)).toVar();
        S.color.mulAssign(float(1).sub(seen.mul(0.75)));
        S.ao.mulAssign(float(1).sub(seen.mul(0.3)));
        const det = gx.x.mul(gy.y).sub(gy.x.mul(gx.y));
        const way = mix(wy.mul(gx.x).sub(wx.mul(gy.x)).mul(T.sign(fy)), wx.mul(gy.y).sub(wy.mul(gx.y)).mul(T.sign(fx)), acrossX).mul(T.sign(det)).mul(2e6);
        S.bump.addAssign(T.normalize(way.add(1e-4)).mul(smoothstep(0.02, 0.004, d).mul(saturate(float(0.04).div(blur))).mul(0.3)));
      });
    });
  };
}

let inlaid: ((s: GroundShading) => void) | null = null;
HOOKS.push((s) => inlaid?.(s));

function meanOf(lib: Ctx['services']['materials'], key: string, fallback: number) {
  const m = lib?.get(key), img = m?.map?.image as { data?: ArrayLike<number> } | undefined, d = img?.data;
  if (!d || d.length < 64 || !(d instanceof Uint8Array || d instanceof Uint8ClampedArray) || d.length % 4) return lib?.info?.(key)?.color?.clone() ?? new THREE.Color(fallback);
  const s = [0, 0, 0]; let n = 0;
  for (let i = 0; i < d.length; i += 4 * 37) { for (let c = 0; c < 3; c++) s[c] += Math.pow(d[i + c] / 255, 2.2); n++; }
  return new THREE.Color().setRGB(s[0] / n, s[1] / n, s[2] / n, THREE.LinearSRGBColorSpace);
}

type Job = [string, () => (Piece | null)[]];

export class RoadWear {
  private plan: WearPlan;
  private layers: Layer[];
  private range: number;
  private last = { x: 1e9, z: 1e9 };
  private todo: Job[] | null = null;
  private next = { x: 0, z: 0, list: [] as Job[] };
  private look: Look;
  private loading?: Promise<void>;
  private fadeIn = false;

  static async create(M: Model, ctx: Ctx) {
    const q = ctx.config.quality, [range, density] = LEVEL[q] ?? LEVEL.high, u: N = ctx.services.env?.uniforms, lib = ctx.services.materials;
    const blank = blankTextures(q), tex = Object.fromEntries(MAPS.map((m) => [m, T.texture(blank[m])])) as Look['tex'];
    const ground = [meanOf(lib, 'asphalt', 0x55565a), meanOf(lib, 'concrete', 0xa39f96).multiply(new THREE.Color(0xc6c8cf)), meanOf(lib, 'pavers', 0x8c5a48)].map(uni);
    const look: Look = { tex, range, wet: u?.wetness ?? T.uniform(0), snow: u?.snow ?? T.uniform(0), shown: uni(0), ground };
    const skin = litMaterial(look);
    const layers = [new Layer('world.roadwear.under', skin, -3, STRIDE), new Layer('world.roadwear.tone', toneMaterial(look), -2, STRIDE), new Layer('world.roadwear.over', skin, -1, STRIDE)];
    for (const l of layers) ctx.scene.add(l.mesh);
    const w = new RoadWear(new WearPlan(M, density), layers, look);
    ctx.events.on('game:ready', () => {
      w.loading ??= wearTextures(ctx.assets, q, (t) => { for (const m of MAPS) { const was = tex[m].value; tex[m].value = t[m]; was.dispose(); } }).then((t) => {
        for (const m of MAPS) tex[m].value = t[m];
        if (ctx.config.capture) look.shown.value = 1; else w.fadeIn = true;
        layers[1].mesh.userData.ready = true;
      });
    });
    if (ctx.config.capture) ctx.chunks.alongside.push(async () => { await w.loading; });
    return w;
  }
  private constructor(plan: WearPlan, layers: Layer[], look: Look) { this.plan = plan; this.layers = layers; this.look = look; this.range = look.range; }
  get reach() { return this.range; }
  get wear() { return this.plan; }
  paint(m: THREE.Material) { wearPaint(m as THREE.MeshStandardNodeMaterial, this.look); }
  inlay<M0>(build: () => M0): M0 {
    const streets = this.plan.M.L.streets, t = laneTable(streets), table = new THREE.DataTexture(t.data, t.width, t.height, THREE.RGBAFormat, THREE.FloatType);
    table.needsUpdate = true;
    inlaid = wearGround(this.look, table);
    this.plan.M.input.inlaid = true;
    this.plan.inlaid = (st) => inlays(streets, st);
    return build();
  }
  tone(t: WearTones) { TONES.forEach((k, i) => { if (t[k]) this.look.ground[i].value.copy(t[k]); }); }

  update(x: number, z: number, now?: boolean) {
    if (this.fadeIn) { const s = this.look.shown; s.value = Math.min(1, s.value + 1 / 45); this.fadeIn = s.value < 1; }
    const moved = Math.hypot(x - this.last.x, z - this.last.z), jump = moved > 45 || (now ?? false);
    if (!this.todo && moved < 16) return;
    if (!this.todo || jump) {
      if (jump && moved < 1) return;
      this.next = { x, z, list: this.plan.near(x, z, this.range) };
      this.todo = this.next.list.filter(([k]) => !this.plan.has(k));
    }
    const t0 = performance.now();
    while (this.todo.length) { const [k, f] = this.todo.pop()!; this.plan.get(k, f); if (!jump && performance.now() - t0 > 3) return; }
    this.todo = null;
    this.last = { x: this.next.x, z: this.next.z };
    const all = this.next.list.map(([k, f]) => this.plan.get(k, f));
    this.layers.forEach((l, i) => l.fill(all.map((p) => p[i]).filter((p): p is Piece => !!p)));
  }
}

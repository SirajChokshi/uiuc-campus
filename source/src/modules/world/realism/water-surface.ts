import { shoreFoam } from './water-edge-foam.ts';

import * as THREE from 'three/webgpu';
import { channelAttr, channelFlow, channelFoam, channelRough, channelTilt } from './water-channel-shade.ts';
import * as TSL from 'three/tsl';
import type { Quality } from '../../../core/types.ts';
import { BODY, naturalBody } from './water-bodyb.ts';
import { DEPTH_MAX, DIST_MAX, DIST_MIN } from './water-field.ts';
import { noiseTexels, waveTexels } from './water-noise.ts';
import { KINDS, type Kind } from './water-site.ts';
import { SKIN, type WaterSkins } from './water-tex.ts';

export type N = any;
export const T: N = TSL;
const { If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, pow, abs, fract, floor, sin, length, normalize, texture, select, sqrt, clamp } = T;

export const uf = (v = 0): N => T.uniform(v).setGroup(T.renderGroup);
export const u4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
export const u3 = (x = 0, y = 0, z = 0): N => T.uniform(new THREE.Vector3(x, y, z)).setGroup(T.renderGroup);

export function tiled(d: Uint8Array, n: number, aniso = 4) {
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.anisotropy = aniso;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
export function grid(d: Uint8Array | Uint16Array, n: number, half = false) {
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, half ? THREE.HalfFloatType : THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}

interface Look {
  body: [number, number, number];
  absorb: [number, number, number];
  rough: number; stones: number; foam: number; weed: number;
}
const LOOKS: Record<Kind, Look> = {
  pond: { ...BODY.pond, rough: 0.8, foam: 0.45, weed: 0.35 },
  lake: { ...BODY.lake, rough: 1.0, foam: 0.8, weed: 0.15 },
  creek: { ...BODY.creek, rough: 1.0, foam: 0.6, weed: 0 },
  canal: { ...BODY.canal, rough: 0.6, foam: 0.3, weed: 0 },
  ditch: { ...BODY.ditch, rough: 0.8, foam: 0.6, weed: 0.4 },
  pool: { body: [0.02, 0.16, 0.2], absorb: [0.55, 0.09, 0.06], rough: 0.7, stones: 0, foam: 0.1, weed: 0 },
  garden: { ...BODY.garden, rough: 0.6, foam: 0.25, weed: 0.2 },
};

export const JETS = 4;
export const DETAIL: Record<Quality, { ssr: number; march: number; waves: number; tile: number; span: number; wake: number }> = {
  low: { ssr: 0, march: 0, waves: 128, tile: 16, span: 8, wake: 0 },
  medium: { ssr: 0, march: 8, waves: 256, tile: 32, span: 12, wake: 4 },
  high: { ssr: 20, march: 12, waves: 256, tile: 48, span: 12, wake: 8 },
  ultra: { ssr: 28, march: 12, waves: 512, tile: 64, span: 14, wake: 8 },
};

export function makeUniforms(q: Quality) {
  const D = DETAIL[q] ?? DETAIL.high, aniso = q === 'low' ? 1 : 8;
  const fn = D.tile * D.span, sn = q === 'low' ? 4 : 192;
  const field = new Uint8Array(fn * fn * 4), around = new Uint16Array(sn * sn * 4);
  return {
    D, fn, sn, field, around, fieldTex: grid(field, fn), aroundTex: grid(around, sn, true),
    waves: tiled(waveTexels(D.waves), D.waves, aniso), noise: tiled(noiseTexels(q === 'low' ? 128 : 256), q === 'low' ? 128 : 256),
    win: u4(0, 0, 1, 0),
    time: uf(), wind: uf(0.5), drift: u4(), rain: uf(), snow: uf(), wet: uf(), ice: uf(),
    heading: u4(1, 0, 0, 1),
    sun: u3(0, 1, 0), light: u3(3, 3, 3), ambient: u3(0.2, 0.2, 0.2),
    skyGain: uf(1),
    proj: u4(1, 1, -1, -0.1),
    jets: u4(0, 0, 0, 0),
    jetList: Array.from({ length: JETS }, () => new THREE.Vector4(0, 0, 1, 0)),
    wake: Array.from({ length: Math.max(D.wake, 1) }, () => new THREE.Vector4(0, 0, 99, 0)),
    season: uf(),
  };
}
export type WaterU = ReturnType<typeof makeUniforms>;

const refl = T.property('vec4', 'waterRefl'), gain = T.property('vec4', 'waterGain'), scatter = T.property('vec3', 'waterScatter');

class WaterLight extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    const { lightDirection, lightColor, reflectedLight, lightNode } = input;
    const sun = !!(lightNode?.light?.isSunLight || lightNode?.light?.isDirectionalLight);
    const before = reflectedLight.directDiffuse.toVar(), shine = reflectedLight.directSpecular.toVar();
    super.direct(input, builder);
    const up = T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    const lit = lightColor.mul(saturate(dot(up, lightDirection))).mul(T.diffuseColor.rgb).mul(1 / Math.PI);
    reflectedLight.directDiffuse.assign(before.add(lit.mul(sun ? gain.y : 0.6)).add(sun ? lightColor.mul(scatter) : vec3(0)));
    reflectedLight.directSpecular.assign(shine.add(sun ? min(reflectedLight.directSpecular.sub(shine).mul(0.6), 8) : min(reflectedLight.directSpecular.sub(shine), 1.5).mul(0.5)));
  }
  override indirect(builder: N) {
    const c = builder.context;
    c.radiance.assign(mix(c.radiance.mul(gain.x), refl.rgb, refl.a));
    c.irradiance.mulAssign(gain.z);
    super.indirect(builder);
  }
}

class WaterMaterial extends THREE.MeshStandardNodeMaterial {
  pre: (b: N) => void = () => {};
  f0: N = float(0.02);
  override setupDiffuseColor(builder: THREE.NodeBuilder) { this.pre(builder); super.setupDiffuseColor(builder); }
  override setupSpecular() { T.specularColor.assign(vec3(this.f0)); T.specularColorBlended.assign(vec3(this.f0)); T.specularF90.assign(1.0); }
  override setupLightingModel() { return new WaterLight(); }
}

const hash = (c: N): N => {
  const p = fract(vec3(c.x, c.y, c.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const r = p.add(dot(p, p.yzx.add(33.33))).toVar();
  return fract(r.xx.add(r.yz).mul(r.zy));
};

function layer(W: N, p: N, gx: N, gy: N, size: number, a: number, move: N, heading: N) {
  const c = Math.cos(a), s = Math.sin(a);
  const hx = heading.x.mul(c).sub(heading.y.mul(s)), hz = heading.x.mul(s).add(heading.y.mul(c));
  const into = (v: N) => vec2(v.x.mul(hx).add(v.y.mul(hz)), v.y.mul(hx).sub(v.x.mul(hz))).div(size);
  const t = W.sample(into(p).sub(move)).grad(into(gx), into(gy)).toVar();
  const g = t.xy.sub(0.5).mul(2);
  return { slope: vec2(g.x.mul(hx).sub(g.y.mul(hz)), g.x.mul(hz).add(g.y.mul(hx))), t };
}

export function waterMaterial(U: WaterU, skins: WaterSkins, far = false) {
  const D = far ? { ...U.D, ssr: 0, march: 0, wake: 0 } : U.D, rich = !far && D.march > 0;
  const table = (f: (l: Look) => number[]) => T.uniformArray(KINDS.map((k) => { const v = f(LOOKS[k]); return new THREE.Vector4(v[0], v[1], v[2], v[3] ?? 0); }), 'vec4');
  const tBody = table((l) => [...l.body, l.rough]), tAbs = table((l) => [...l.absorb, l.stones]), tMisc = table((l) => [l.foam, l.weed, l === LOOKS.pool ? 1 : 0, 0]);
  const attr = channelAttr(T.attribute('wcol', 'vec4')), idx = T.int(floor(attr.x.mul(255).add(0.5)));
  const vBody = T.varying(tBody.element(idx)), vAbs = T.varying(tAbs.element(idx)), vMisc = T.varying(tMisc.element(idx));
  const W = texture(U.waves), Z = texture(U.noise), F = texture(U.fieldTex), S = texture(U.aroundTex);
  const NRM = T.property('vec3', 'waterN'), RGH = T.property('float', 'waterR'), ALB = T.property('vec3', 'waterA');
  const jetsU = T.uniformArray(U.jetList, 'vec4'), wakeU = T.uniformArray(U.wake, 'vec4');

  const decode = (v: N) => v.x.mul(DIST_MAX - DIST_MIN).add(DIST_MIN);
  const pre = (builder: N) => {
    const P = T.positionWorld.toVar(), p = P.xz.toVar(), gx = p.dFdx().toVar(), gy = p.dFdy().toVar();
    const toEye = T.cameraPosition.sub(P).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar();
    const time = U.time, nearK = smoothstep(60, 160, dist).oneMinus().toVar();

    const shore = float(DIST_MAX).toVar(), depth = attr.y.mul(DEPTH_MAX).toVar(), flow = vec2(T.uv()).toVar(), canopy = float(0).toVar();
    if (!far) {
      const st = p.sub(U.win.xy).mul(U.win.z).toVar(), e = min(min(st.x, st.y), min(st.x.oneMinus(), st.y.oneMinus()));
      const k = smoothstep(0, 0.04, e).mul(U.win.w).toVar(), f = F.sample(st).level(0).toVar();
      shore.assign(mix(shore, decode(f), k));
      depth.assign(mix(depth, f.y.mul(DEPTH_MAX), k));
      flow.assign(mix(flow, f.zw.mul(255).sub(128).div(254), k));
      if (rich) canopy.assign(S.sample(st).level(0).w.mul(k));
    }
    const off = max(shore, 0).toVar(), pool = vMisc.z, hard = attr.z;
    channelFlow(flow);

    const macro = Z.sample(p.div(143)).grad(gx.div(143), gy.div(143)).toVar();
    const gust = Z.sample(p.div(47).sub(U.drift.xy.mul(0.12))).grad(gx.div(47), gy.div(47)).toVar();
    const mid = Z.sample(p.div(9.7)).grad(gx.div(9.7), gy.div(9.7)).toVar();
    const speed = length(flow).toVar(), moving = smoothstep(0.02, 0.15, speed).toVar();
    const shelter = mix(0.55, 1, smoothstep(0, 10, off)).mul(mix(1, 0.65, canopy));
    const cats = mix(0.45, 1.35, smoothstep(0.25, 0.8, gust.x.add(macro.y.sub(0.5).mul(0.5))));
    const amp = vBody.w.mul(U.wind).mul(mix(cats.mul(shelter), mid.x.mul(0.8).add(0.75), moving)).mul(U.rain.mul(0.5).add(1)).toVar();
    channelRough(amp, attr);

    const slope = vec2(0).toVar(), crest = float(0.5).toVar(), caus = float(0).toVar(), froth = mid.z.toVar();
    const H = U.heading;
    {
      const a = layer(W, p, gx, gy, 11.3, 0.0, U.drift.zw.mul(0.09), H);
      const b = layer(W, p, gx, gy, 4.1, 0.62, U.drift.zw.mul(0.2), H);
      slope.assign(a.slope.mul(0.55).add(b.slope.mul(0.6)));
      crest.assign(a.t.z.add(b.t.z).mul(0.5));
      caus.assign(b.t.w);
      if (rich) {
        const c = layer(W, p, gx, gy, 1.37, -0.8, U.drift.zw.mul(0.45), H);
        slope.addAssign(c.slope.mul(mix(0.55, 0.25, smoothstep(10, 50, dist))));
        const d = layer(W, p, gx, gy, 37, -0.3, U.drift.zw.mul(0.035), H);
        slope.addAssign(d.slope.mul(0.4).mul(smoothstep(4, 12, off)));
        caus.assign(min(a.t.w.mul(0.5).add(b.t.w), b.t.w.mul(0.5).add(c.t.w)).mul(1.6));
      }
      slope.mulAssign(moving.mul(0.6).oneMinus().mul(amp).mul(0.2));
    }
    if (!far) If(moving.greaterThan(0), () => {
      const CYCLE = 3.2, ph = time.div(CYCLE).add(macro.y.mul(2)).add(mid.y.mul(0.3)).toVar();
      const p0 = fract(ph).toVar(), p1 = fract(ph.add(0.5)).toVar(), w0 = abs(p0.mul(2).sub(1)).oneMinus().toVar();
      const run = flow.mul(CYCLE * 1.6).toVar(), o0 = p.sub(run.mul(p0.sub(0.5))), o1 = p.sub(run.mul(p1.sub(0.5))).add(vec2(3.7, 1.3));
      const q0 = o0.toVar(), q1 = o1.toVar();
      const samp = (tex: N, sc: number) => mix(tex.sample(q1.div(sc)).grad(gx.div(sc), gy.div(sc)), tex.sample(q0.div(sc)).grad(gx.div(sc), gy.div(sc)), w0).toVar();
      const t1 = samp(W, 3.3), t2 = rich ? samp(W, 1.25) : t1, t3 = rich ? samp(Z, 5.1) : mid;
      const even = sqrt(w0.mul(w0).add(w0.oneMinus().pow(2))).reciprocal().toVar();
      const riffle = smoothstep(0.45, 0.85, mid.y.add(macro.x.sub(0.5))).mul(0.9).add(0.7);
      slope.addAssign(t1.xy.add(t2.xy).sub(1).mul(2).mul(even).mul(amp.mul(0.6).add(0.45)).mul(riffle).mul(moving).mul(0.12));
      crest.assign(mix(crest, t1.z.add(t2.z).mul(0.5), moving));
      caus.assign(mix(caus, t2.w, moving));
      froth.assign(mix(froth, t3.z.mul(0.75).add(t3.y.mul(0.25)), moving));
    }).Else(() => {
      if (rich) { const sc = 3.1; froth.assign(Z.sample(p.div(sc).add(U.drift.zw.mul(0.05))).grad(gx.div(sc), gy.div(sc)).z); }
    });

    const churn = float(0).toVar();
    if (rich) {
      If(U.jets.x.greaterThan(0), () => {
        for (let i = 0; i < JETS; i++) {
          const j = jetsU.element(i), v = p.sub(j.xy).toVar(), r = length(v).add(1e-3).toVar(), rr = r.div(j.z);
          const k = exp(max(rr.sub(0.6), 0).mul(-0.9)).mul(j.w);
          slope.addAssign(v.div(r).mul(sin(r.mul(11).sub(time.mul(7)).add(mid.y.mul(9)))).mul(k).mul(0.09));
          churn.assign(max(churn, smoothstep(0.5, 1.5, rr.add(mid.y.sub(0.5))).oneMinus().mul(j.w)));
        }
      });
      If(U.jets.y.greaterThan(0), () => {
        for (let i = 0; i < D.wake; i++) {
          const j = wakeU.element(i), v = p.sub(j.xy).toVar(), r = length(v).add(1e-3).toVar(), x = r.sub(j.z.mul(0.9).add(0.15)).toVar();
          const k = exp(x.mul(x).mul(-3)).mul(smoothstep(0.5, 4, j.z).oneMinus()).mul(j.w);
          slope.addAssign(v.div(r).mul(sin(x.mul(14))).mul(k).mul(0.14));
          churn.assign(max(churn, smoothstep(0.1, 0.6, r.sub(j.z.mul(0.5))).oneMinus().mul(smoothstep(0, 1.2, j.z).oneMinus()).mul(j.w).mul(0.6)));
        }
      });
      If(U.rain.greaterThan(0.01).and(dist.lessThan(45)), () => {
        const fade = smoothstep(15, 45, dist).oneMinus().mul(U.rain);
        for (const [sc, sd] of [[1.7, 0], [2.6, 17.3]]) {
          const g = p.mul(sc).add(sd).toVar(), h = hash(floor(g)).toVar(), ph = fract(time.mul(1.1).add(h.x)).toVar();
          const v = fract(g).sub(0.5).sub(h.sub(0.5).mul(0.3)).toVar(), r = length(v).add(1e-4), x = r.sub(ph.mul(0.35)).toVar();
          slope.addAssign(v.div(r).mul(sin(x.mul(45))).mul(exp(x.mul(x).mul(-180))).mul(ph.oneMinus()).mul(fade).mul(0.3));
        }
      });
    }
    const lap = sin(off.mul(9).add(time.mul(1.8)).add(mid.x.mul(14))).toVar();

    const nW = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
    channelTilt(nW, P);
    const albedo = vBody.xyz.mul(mix(0.8, 1.25, macro.x)).mul(mix(vec3(1.08, 0.98, 0.9), vec3(0.92, 1.04, 1.05), gust.y)).toVar();
    const through = vec3(0).toVar();
    if (!far) {
      const down = sqrt(V.y.mul(V.y).mul(0.5625).add(0.4375)).toVar();
      const path = min(depth, 2.5).div(down).toVar();
      const at = p.add(V.xz.negate().mul(0.75).add(slope.mul(1.4)).mul(path)).toVar();
      through.assign(exp(vAbs.xyz.mul(path.add(depth.mul(0.8))).negate()));
      If(through.y.greaterThan(0.01).and(pool.greaterThan(0.5)), () => {
        const bed = vec3(0).toVar();
        If(pool.greaterThan(0.5), () => {
          const g = abs(fract(at.mul(4)).sub(0.5)), line = smoothstep(0.44, 0.5, max(g.x, g.y)).mul(smoothstep(8, 25, dist).oneMinus());
          bed.assign(vec3(0.42, 0.62, 0.68).mul(line.mul(0.25).oneMinus()).mul(mix(0.55, 1, smoothstep(0, 1.2, off))));
        });
        const c = caus.mul(mix(0.45, 0.35, pool)).mul(smoothstep(0, 0.25, depth)).mul(nearK);
        albedo.assign(mix(albedo, bed.mul(c.add(0.85)), through));
      });
    }
    naturalBody({ albedo, through, deep: vBody.xyz, murk: vAbs.xyz, gravel: vAbs.w, pool, p, gx, gy, V, dist, depth, full: attr.y.mul(DEPTH_MAX), off, hard, macro, mid, slope, caus, moving, nearK, Z, crest, skins, far, rich });
    const film = far ? float(1) : mix(smoothstep(-0.02, 0.3, shore.add(mid.y.sub(0.5).mul(0.25))), float(1), max(hard, pool)).toVar();

    const cover = float(0).toVar(), top = vec3(0.55).toVar();
    if (!far) {
      const foamAmt = shoreFoam({ wind: U.wind, amount: vMisc.x, off, lap, macro, mid });
      const streak = moving.mul(smoothstep(0.75, 1.0, mid.y.add(macro.x.sub(0.5)))).mul(vMisc.x).mul(mix(0.35, 0.8, U.rain)).add(smoothstep(1.2, 1.6, crest.mul(amp)).mul(0.3));
      const amt = max(max(foamAmt, streak), churn).toVar();
      const foam = smoothstep(amt.oneMinus().sub(0.1), amt.oneMinus().add(0.35), froth.mul(0.85)).mul(smoothstep(0.05, 0.3, amt)).mul(nearK.mul(0.7).add(0.3)).toVar();
      if (rich) {
        const cove = smoothstep(0.5, 6, off).oneMinus().mul(vMisc.y).mul(smoothstep(0.5, 0.75, macro.y.add(canopy.mul(0.15)))).mul(moving.oneMinus());
        const sp = Z.sample(p.div(2.3)).grad(gx.div(2.3), gy.div(2.3)).w;
        const weed = smoothstep(0.25, 0.6, cove.mul(2.2).add(mid.y.sub(0.6)).add(sp.sub(0.5).mul(0.6))).mul(smoothstep(0, 0.1, cove)).toVar();
        top.assign(mix(vec3(0.07, 0.095, 0.025).mul(sp.mul(0.8).add(0.6)), vec3(0.52, 0.51, 0.47), foam));
        cover.assign(max(weed.mul(0.85), foam.mul(0.8)));
        If(U.season.greaterThan(0).and(dist.lessThan(28)), () => {
          const g = p.add(U.drift.zw.mul(0.4)).mul(1.6).toVar(), h = hash(floor(g)).toVar(), h2 = hash(floor(g).add(41.7)).toVar();
          const v = fract(g).sub(0.5).sub(h2.sub(0.5).mul(0.5)), an = vec2(sin(h.y.mul(40)), T.cos(h.y.mul(40)));
          const l = length(vec2(dot(v, an).div(h2.x.mul(0.05).add(0.07)), dot(v, vec2(an.y.negate(), an.x)).div(0.07)));
          const many = U.season.mul(saturate(canopy.mul(1.2).add(smoothstep(1, 7, off).oneMinus().mul(0.25)))).mul(moving.oneMinus()).mul(pool.oneMinus());
          const leaf = smoothstep(0.8, 1.05, l).oneMinus().mul(T.step(h.x, many.mul(0.22))).mul(smoothstep(14, 28, dist).oneMinus()).toVar();
          const hue = mix(mix(vec3(0.17, 0.1, 0.03), vec3(0.14, 0.05, 0.02), smoothstep(0.3, 0.6, h.y)), vec3(0.07, 0.045, 0.025), smoothstep(0.45, 0.8, h2.y));
          top.assign(mix(top, hue, leaf)); cover.assign(max(cover, leaf));
        });
      } else cover.assign(foam.mul(0.7));
      cover.assign(max(cover, smoothstep(0.2, 0.9, U.ice.mul(mix(1.3, 0.7, smoothstep(0, 6, off))).sub(mid.x.mul(0.3))).mul(pool.oneMinus())));
      top.assign(mix(top, vec3(0.6, 0.64, 0.68), U.ice));
    }
    if (!far) channelFoam({ attr, cover, top, P, gx, gy, Z, time, nearK });

    const flatN = normalize(mix(nW, vec3(0, 1, 0), cover.mul(0.85))).toVar();
    const I = V.negate().toVar(), R = T.reflect(I, flatN).toVar();
    R.assign(normalize(vec3(R.x, max(R.y, 0.015), R.z)));
    refl.assign(vec4(0));
    if (D.march) {
      const vp = T.positionView.toVar(), d0 = vp.z.negate().toVar();
      const toUV = (q: N) => q.xy.mul(U.proj.xy).div(max(q.z.negate(), 1e-3)).mul(vec2(0.5, -0.5)).add(0.5);
      const upV = T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.toVar();
      const jit = T.interleavedGradientNoise(T.screenCoordinate.xy).toVar();
      const Rm = normalize(mix(R, T.reflect(I, vec3(0, 1, 0)), mix(0.3, 0.6, smoothstep(20, 120, d0)))).toVar();
      Rm.assign(normalize(vec3(Rm.x, max(Rm.y, 0.02), Rm.z)));
      const Rv = T.cameraViewMatrix.mul(vec4(Rm, 0)).xyz.toVar();
      const hitC = vec3(0).toVar(), hitA = float(0).toVar();
      const camera = builder.camera, DT = D.ssr ? T.viewportDepthTexture() : null;
      const sdist = (st: N) => T.depthToViewZ(DT.sample(st).level(0).r, T.cameraNear, T.cameraFar, camera).negate();
      const rise = (q: N, ds: N) => dot(q.mul(ds.div(q.z.negate())).sub(vp), upV);

      if (D.ssr) {
        const VT = T.viewportMipTexture();
        If(d0.lessThan(420).and(cover.lessThan(0.95)), () => {
          const tt = float(0.5).add(d0.mul(0.012)).mul(jit.mul(0.25).add(0.9)).toVar(), prev = float(0).toVar(), grow = Math.pow(450, 1 / D.ssr);
          const conf = float(0).toVar(), huv = vec2(0).toVar();
          Loop(D.ssr, () => {
            const q = vp.add(Rv.mul(tt)).toVar(), s = toUV(q).toVar(), zq = q.z.negate().toVar();
            If(zq.lessThan(0.2).or(s.x.lessThan(0)).or(s.x.greaterThan(1)).or(s.y.lessThan(0)).or(s.y.greaterThan(1)), () => { T.Break(); });
            const ds = sdist(s).toVar(), gap = zq.sub(ds).toVar();
            If(gap.greaterThan(0.05).and(gap.lessThan(tt.sub(prev).mul(2).add(2).add(zq.mul(0.04)))).and(rise(q, ds).greaterThan(tt.mul(0.03).add(0.25))), () => {
              const a = prev.toVar(), b = tt.toVar();
              for (let i = 0; i < 5; i++) {
                const m = a.add(b).mul(0.5).toVar(), qm = vp.add(Rv.mul(m));
                If(qm.z.negate().greaterThan(sdist(toUV(qm)).add(0.02)), () => { b.assign(m); }).Else(() => { a.assign(m); });
              }
              huv.assign(toUV(vp.add(Rv.mul(b))));
              const e = min(huv, huv.oneMinus()).toVar();
              conf.assign(smoothstep(0, 0.1, min(e.x, e.y)));
              T.Break();
            });
            prev.assign(tt);
            tt.mulAssign(grow).addAssign(0.2);
          });
          If(conf.greaterThan(0), () => {
            const lvl = clamp(tt.mul(0.025).add(amp.mul(0.8)).add(1), 1, 4).toVar(), sm = vec2(lvl.mul(0.001), lvl.mul(0.005)).toVar();
            const c = VT.sample(huv).level(lvl).rgb.mul(0.4).add(VT.sample(huv.add(sm)).level(lvl).rgb.mul(0.3)).add(VT.sample(huv.sub(sm)).level(lvl).rgb.mul(0.3)).clamp(0, 16);
            hitC.assign(c);
            hitA.assign(conf.mul(smoothstep(300, 420, d0).oneMinus()));
          });
        });
      }
      If(U.win.w.greaterThan(0).and(hitA.lessThan(0.98)), () => {
        const fc = vec3(0).toVar(), fa = float(0).toVar(), t = float(2.5).toVar(), grow = Math.pow(60, 1 / D.march);
        const leafAlb = mix(vec3(0.05, 0.07, 0.03), vec3(0.1, 0.075, 0.035), U.season.mul(0.5));
        const face = saturate(dot(vec3(Rm.x, 0, Rm.z).negate(), U.sun).mul(0.7).add(0.4));
        const lightIn = U.ambient.add(U.light.mul(face).mul(0.28)).toVar();
        const wob = Rm.add(vec3(mid.x.sub(0.5), mid.y.sub(0.5), gust.x.sub(0.5)).mul(0.05)).add(vec3(slope.x, slope.y.mul(1.5), slope.y).mul(-0.6)).toVar();
        const gn = Z.sample(p.mul(0.9).add(Rm.xz.mul(7))).grad(gx.mul(0.9), gy.mul(0.9)).toVar();
        const grain = gn.y.mul(0.25).add(0.08).toVar();
        Loop(D.march, () => {
          const q = P.add(wob.mul(t)).toVar(), st = q.xz.sub(U.win.xy).mul(U.win.z).toVar();
          const s = S.sample(st).level(0).toVar(), up = q.y.sub(P.y);
          const topY = s.x, bot = s.z;
          const inside = smoothstep(bot.sub(0.5), bot.add(2.5), q.y).mul(smoothstep(topY.sub(3), topY.add(0.5), q.y).oneMinus()).mul(smoothstep(2, 5, topY.sub(bot))).toVar();
          If(inside.greaterThan(0.01), () => {
            const a = inside.mul(mix(0.45, grain, s.y)).toVar();
            if (D.ssr) {
              const qv = vp.add(Rv.mul(t)).toVar(), su = toUV(qv).toVar();
              If(qv.z.lessThan(-0.5).and(min(min(su.x, su.y), min(su.x.oneMinus(), su.y.oneMinus())).greaterThan(0.02)), () => {
                const ds = sdist(su).toVar();
                a.mulAssign(select(ds.greaterThan(qv.z.negate().mul(1.5).add(10)), 0.15, 1.0));
              });
            }
            const w = a.mul(fa.oneMinus()).toVar();
            fc.addAssign(mix(vec3(0.13, 0.11, 0.1), leafAlb.mul(gn.x.mul(0.8).add(0.8)), s.y).mul(lightIn).mul(mix(0.75, 1.15, saturate(up.div(12)))).mul(w));
            fa.addAssign(w);
            If(fa.greaterThan(0.95), () => { T.Break(); });
          });
          t.assign(t.mul(grow).add(0.5));
        });
        const rest = fa.mul(hitA.oneMinus()).toVar(), all = hitA.add(rest).toVar();
        hitC.assign(hitC.mul(hitA).add(fc.div(max(fa, 1e-3)).mul(rest)).div(max(all, 1e-3)));
        hitA.assign(all);
      });
      hitA.mulAssign(cover.oneMinus());
      refl.assign(vec4(hitC, hitA));
    }

    const fwd = pow(saturate(dot(I, vec3(U.sun.x, U.sun.y.negate(), U.sun.z))), 6);
    scatter.assign(vBody.xyz.mul(fwd).mul(0.12).mul(through.y.oneMinus()).mul(cover.oneMinus()));
    const ao = mix(0.75, 1, smoothstep(0, 3, off)).mul(mix(1, 0.7, canopy));
    gain.assign(vec4(U.skyGain.mul(mix(1, 0.8, cover)), 1, ao, 0));
    ALB.assign(mix(albedo, top, cover));
    NRM.assign(normalize(mix(vec3(0, 1, 0), flatN, film.mul(0.7).add(0.3))));
    RGH.assign(mix(mix(float(0.04), float(0.16), smoothstep(15, 400, dist).mul(saturate(amp))).add(saturate(amp).mul(0.035)).add(moving.mul(0.03)), 0.6, cover));
  };

  const m = new WaterMaterial({ metalness: 0, roughness: 0.05 });
  m.name = 'water';
  m.userData.weather = false;
  m.pre = pre;
  m.colorNode = ALB;
  m.roughnessNode = RGH;
  m.normalNode = T.cameraViewMatrix.mul(vec4(NRM, 0)).xyz;
  m.f0 = float(0.028);
  return m;
}

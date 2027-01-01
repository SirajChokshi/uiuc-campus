
import { softSkins, softTexture, waveTile } from './water-leap-cost.ts';
import { budgetOf } from './water-leap-load.ts';
import * as THREE from 'three/webgpu';
import { ultraChannelFill, ultraChannelFoam, ultraChannelTilt } from './water-channel-ultra.ts';
import type { Ctx } from '../../../core/types.ts';
import { nightOut, nightWater } from './water-bodya-night.ts';
import { DEPTH_MAX, DIST_MAX, DIST_MIN } from './water-field.ts';
import { behindTurf, edgeKeep, foldSide, sideClip } from './water-mirror-leap.ts';
import { OPTICS, type Optics, fittedBlue } from './water-leap-optics.ts';
import { easedFill, fittedBed, fittedColumn, fittedLight, fittedTable } from './water-bodyb-leap.ts';
import { CAUSTIC_RANGE, SLOPE_RANGE, leapWaveTexels } from './water-leap-waves.ts';
import { current, reachOf } from './water-flow-leap.ts';
import { KINDS } from './water-site.ts';
import { around, dayLook, gradeSky, mapLayout, noteSun, placeLight, shadeFill, shadeSeen } from './water-light-leap.ts';
import { JETS, T, tiled, waterMaterial, type N, type WaterU } from './water-surface.ts';
import { poolCaustics } from './water-pool-night.ts';
import { jetChurn } from './water-pool-churn.ts';
import { SKIN, type WaterSkins } from './water-tex.ts';
import { floatOn } from './water-edge-float.ts';
import { settleShore } from './water-edge-settle.ts';

const { If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, abs, fract, floor, sin, length, normalize, texture, select, sqrt, clamp } = T;

const IOR = 1.333, TILE = 512, SKY_DEPTH = 4000;

function fresnel(c: N): N {
  const g = sqrt(c.mul(c).add(IOR * IOR - 1)).toVar(), a = g.sub(c).div(g.add(c)).toVar();
  const b = c.mul(g.add(c)).sub(1).div(c.mul(g.sub(c)).add(1)).toVar();
  return a.mul(a).mul(b.mul(b).add(1)).mul(0.5);
}

function phase(c: N, g: N): N {
  const g2 = g.mul(g), d = g2.add(1).sub(g.mul(c).mul(2));
  return g2.oneMinus().div(d.mul(sqrt(d)));
}

const hash = (c: N): N => {
  const p = fract(vec3(c.x, c.y, c.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const r = p.add(dot(p, p.yzx.add(33.33))).toVar();
  return fract(r.xx.add(r.yz).mul(r.zy));
};

function tame(c: N, knee: number | N): N {
  const l = T.luminance(c).toVar(), over = max(l.sub(knee), 0);
  return c.mul(min(l, knee).add(over.div(over.div(knee).add(1))).div(max(l, 1e-5)));
}

const S = {
  n: T.property('vec3', 'leapN'),
  r: T.property('float', 'leapFill'),
  t: T.property('vec3', 'leapT'),
  bed: T.property('vec3', 'leapBed'),
  vol: T.property('vec3', 'leapVol'),
  top: T.property('vec3', 'leapTop'),
  refl: T.property('vec4', 'leapRefl'),
  k: T.property('vec4', 'leapK'),
  m: T.property('vec4', 'leapM'),
};

const toWorld = (v: N): N => T.cameraWorldMatrix.mul(vec4(v, 0)).xyz;
const toView = (v: N): N => T.cameraViewMatrix.mul(vec4(v, 0)).xyz;

function glint(n: N, v: N, l: N, a2: N): N {
  const h = normalize(v.add(l)).toVar(), nh = max(dot(n, h), 0.1).toVar(), nl = max(dot(n, l), 0.02), nv = max(dot(n, v), 0.05);
  const c2 = nh.mul(nh).toVar();
  const D = exp(c2.oneMinus().div(c2.mul(a2)).negate()).div(c2.mul(c2).mul(a2).mul(Math.PI));
  const vis = float(0.5).div(nl.mul(sqrt(nv.mul(nv).mul(a2.oneMinus()).add(a2))).add(nv.mul(sqrt(nl.mul(nl).mul(a2.oneMinus()).add(a2)))));
  return D.mul(vis).mul(nl).mul(fresnel(saturate(dot(v, h))));
}

class LeapLight extends THREE.PhysicalLightingModel {
  override start(builder: N) { THREE.LightingModel.prototype.start.call(this, builder); }

  override direct(input: N) {
    const { lightDirection, lightColor, reflectedLight, lightNode } = input;
    const sun = !!(lightNode?.light?.isSunLight || lightNode?.light?.isDirectionalLight);
    const L = toWorld(lightDirection).toVar(), V = toWorld(T.positionViewDirection).toVar(), up = saturate(L.y).toVar();
    const open = S.k.y.oneMinus().mul(S.k.x.oneMinus()).toVar(), E = lightColor.mul(up).mul(1 / Math.PI).toVar();
    const cover = S.top.mul(E).mul(S.k.y);
    if (sun) {
      noteSun(lightColor);
      const into = fresnel(up).oneMinus().mul(1.02).toVar();
      const under = normalize(vec3(L.x.mul(-1 / IOR), sqrt(up.mul(up).mul(1 / (IOR * IOR)).add(1 - 1 / (IOR * IOR))).negate(), L.z.mul(-1 / IOR)));
      const ph = mix(float(1), min(phase(dot(under, S.t.negate()), S.k.w), 3), 0.2);
      reflectedLight.directDiffuse.addAssign(S.bed.mul(S.m.x).mul(0.65).add(S.vol.mul(ph).mul(1.2)).mul(E).mul(into).mul(open).add(cover));
      reflectedLight.directSpecular.addAssign(tame(lightColor.mul(glint(S.n, V, L, S.k.z)).mul(0.12), 1.5).mul(S.k.y.oneMinus()));
    } else {
      reflectedLight.directDiffuse.addAssign(S.bed.add(S.vol).mul(E).mul(open).mul(0.7).add(cover));
      reflectedLight.directSpecular.addAssign(tame(lightColor.mul(glint(S.n, V, L, max(S.k.z, 0.004))), 1.5).mul(S.k.y.oneMinus()).mul(0.6));
    }
  }

  override indirect(builder: N) {
    const c = builder.context, R = c.reflectedLight;
    const irr = c.irradiance.mul(c.ambientOcclusion).mul(S.m.z).mul(1 / Math.PI).toVar();
    const open = S.k.y.oneMinus().toVar();
    const own = mix(vec3(T.luminance(irr)), irr, 0.6).mul(S.r).toVar(), fill = easedFill(own, shadeFill(irr, own));
    R.indirectDiffuse.addAssign(S.bed.add(S.vol).mul(fill).mul(open).mul(S.k.x.oneMinus()).add(S.top.mul(irr).mul(S.k.y)));
    ultraChannelFill({ out: R.indirectDiffuse, top: S.top, irr });
    const seen = shadeSeen(mix(c.radiance.mul(S.m.y), S.refl.rgb, S.refl.a).toVar()).mul(S.k.x).mul(open).toVar();
    const kept = seen.mul(S.m.w.mul(0.7)).toVar();
    R.directSpecular.addAssign(kept);
    R.indirectSpecular.addAssign(seen.sub(kept));

    T.roughness.assign(1); T.normalView.assign(toView(vec3(0, 1, 0)));
  }
}

class LeapMaterial extends THREE.MeshStandardNodeMaterial {
  pre: (b: N) => void = () => {};
  override setupDiffuseColor(builder: THREE.NodeBuilder) { this.pre(builder); super.setupDiffuseColor(builder); }
  override setupSpecular() { T.specularColor.assign(vec3(0.02)); T.specularColorBlended.assign(vec3(0.02)); T.specularF90.assign(1.0); }
  override setupLightingModel() { return new LeapLight(); }
}

export function leapSurface(ctx: Ctx, U: WaterU, skins: WaterSkins): THREE.Material {
  return budgetOf(ctx.config.quality) ? leapMaterial(ctx, U, skins) : waterMaterial(U, skins);
}

export function leapMaterial(ctx: Ctx, U: WaterU, skins: WaterSkins) {
  const { steps: STEPS, march: MARCH, aniso } = budgetOf(ctx.config.quality) ?? budgetOf('ultra')!;
  const waveTex = waveTile(ctx, TILE, aniso, tiled, leapWaveTexels);
  skins = softSkins(skins);

  const attr = T.attribute('wcol', 'vec4'), code = floor(attr.x.mul(255).add(0.5));
  const reach = select(attr.w.mul(255).lessThan(248).and(attr.w.greaterThan(0)), float(1), float(0));
  const white = floor(code.div(16)).mul(reach), idx = T.int(code.sub(white.mul(16)));
  const vReach = T.varying(vec2(reach, white.div(15)));
  const table = (f: (o: Optics, pool: boolean) => number[]): N => {
    let v: N = vec4(...f(OPTICS[KINDS[0]], false));
    for (let i = 1; i < KINDS.length; i++) v = select(idx.equal(i), vec4(...f(OPTICS[KINDS[i]], KINDS[i] === 'pool')), v);
    return T.varying(v);
  };
  const vExt = table((o) => [...o.ext, o.slope]), vDeep = table((o) => [...o.deep, o.g]);
  const vBed = table((o) => [o.stones, o.weedBed, o.foam, o.weed]), vPool = table((o, pool) => [pool ? 1 : 0, ...fittedBlue(o), 0]);
  const fit = fittedTable(idx, vPool);
  const W = texture(waveTex), Z = softTexture(U.noise), F = texture(U.fieldTex), A = texture(U.aroundTex);
  const jetsU = T.uniformArray(U.jetList, 'vec4'), wakeU = T.uniformArray(U.wake, 'vec4');
  const ALB = T.property('vec3', 'leapA');

  const slopeOf = (t: N): N => t.xy.mul(255).sub(128).mul(SLOPE_RANGE / 127);

  const pre = (builder: N) => {
    const P = T.positionWorld.toVar(), p = P.xz.toVar(), gx = p.dFdx().toVar(), gy = p.dFdy().toVar();
    const toEye = T.cameraPosition.sub(P).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar(), I = V.negate().toVar();
    const time = U.time, nearK = smoothstep(50, 140, dist).oneMinus().toVar();
    const foot = max(length(gx), length(gy)).toVar();
    const noise = (q: N, sc: number): N => Z.sample(q.div(sc)).grad(gx.div(sc), gy.div(sc)).toVar();

    const st = p.sub(U.win.xy).mul(U.win.z).toVar(), e = min(min(st.x, st.y), min(st.x.oneMinus(), st.y.oneMinus()));
    const inWin = smoothstep(0, 0.04, e).mul(U.win.w).toVar(), f = F.sample(st).level(0).toVar();
    const shore = mix(float(DIST_MAX), f.x.mul(DIST_MAX - DIST_MIN).add(DIST_MIN), inWin).toVar();
    const depth0 = mix(attr.y, f.y, inWin).mul(DEPTH_MAX).toVar();
    const flow = mix(vec2(T.uv()), f.zw.mul(255).sub(128).div(254), inWin).toVar();
    const authored = vReach.x.toVar();
    const given = max(attr.w.mul(255 / 80), 0.4).toVar();
    If(authored.greaterThan(0.5), () => {
      const v = length(T.uv()).toVar(), s = length(flow).toVar();
      flow.mulAssign(select(v.greaterThan(0.5), max(v, s).div(max(s, 0.05)), float(1)));
    });
    const canopy = A.sample(st).level(0).w.mul(inWin).toVar();
    const off = max(shore, 0).toVar(), pool = vPool.x, hard = attr.z;

    const macro = noise(p, 143), gust = noise(p.sub(U.drift.xy.mul(5)), 53), mid = noise(p, 11.3), fine = noise(p, 2.9);
    const speed = length(flow).toVar(), moving = smoothstep(0.02, 0.12, speed).toVar();
    const breeze = U.wind.mul(1.1).toVar();
    const paws = mix(0.35, 1.5, smoothstep(0.3, 0.75, gust.x.add(macro.y.sub(0.5).mul(0.6))));
    const shelter = mix(0.5, 1, smoothstep(0, 8, off)).mul(mix(1, 0.6, canopy));
    const { riffle, run } = reachOf({ speed, off, hard, breeze, authored, given });
    const still = paws.mul(shelter).mul(breeze).mul(mix(float(1), given, authored));
    const sigma = vExt.w.mul(mix(still, run, moving)).mul(U.rain.mul(0.8).add(1)).toVar();

    const slope = vec2(0).toVar(), lost = float(0).toVar(), froth = fine.z.toVar();
    const H = U.heading;
    const cascade = (size: number, a: number, w: number, gain: N) => {
      const c = Math.cos(a), s = Math.sin(a), hx = H.x.mul(c).sub(H.y.mul(s)).toVar(), hz = H.x.mul(s).add(H.y.mul(c)).toVar();
      const into = (v: N) => vec2(v.x.mul(hx).add(v.y.mul(hz)), v.y.mul(hx).sub(v.x.mul(hz))).div(size);
      const lambda = size / 6, vel = Math.sqrt((9.81 * lambda) / (2 * Math.PI)) * 0.6;
      const t = W.sample(into(p).sub(vec2(fract(time.mul(vel / size)), 0))).grad(into(gx), into(gy)).toVar(), g = slopeOf(t);
      slope.addAssign(vec2(g.x.mul(hx).sub(g.y.mul(hz)), g.x.mul(hz).add(g.y.mul(hx))).mul(gain.mul(w)));
      lost.addAssign(smoothstep(lambda * 0.15, lambda, foot).mul(w * w));
    };
    const calm = sigma.mul(moving.mul(0.85).oneMinus()).toVar();
    cascade(23, -0.25, 0.55, calm.mul(smoothstep(3, 12, off)));
    cascade(6.7, 0.2, 0.75, calm);
    cascade(2.3, -0.7, 0.6, calm);
    If(moving.greaterThan(0), () => {
      current({ U, W, Z, p, gx, gy, foot, flow, moving, macro, mid, riffle, sigma, slope, lost, froth });
    });

    const churn = float(0).toVar();
    jetChurn({ U, jets: jetsU, W, Z, slopeOf, p, gx, gy, mid, time, foot, slope, churn, froth });
    If(U.jets.y.greaterThan(0), () => {
      for (let i = 0; i < U.D.wake; i++) {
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

    const cover = float(0).toVar(), top = vec3(0.5).toVar();
    {
      const lap = sin(off.mul(9).add(time.mul(1.6)).add(mid.x.mul(14)));
      const band = mix(0.12, 0.45, saturate(U.wind.mul(vBed.z))).mul(mid.x.mul(1.2).add(0.4)).mul(lap.mul(0.25).add(1));
      const edge = smoothstep(0, band, off).oneMinus().mul(vBed.z).mul(U.wind.mul(0.7).add(0.4)).mul(smoothstep(0.3, 0.7, macro.y.add(mid.y.mul(0.4)))).mul(hard.mul(0.6).oneMinus());
      const streak = moving.mul(riffle).mul(vBed.z).mul(mix(0.5, 1, U.rain));
      const amt = max(max(edge, streak), churn).toVar();
      const foam = smoothstep(amt.oneMinus().sub(0.1), amt.oneMinus().add(0.35), froth.mul(0.85)).mul(smoothstep(0.05, 0.3, amt)).mul(nearK.mul(0.7).add(0.3)).toVar();
      floatOn({ Z, p, gx, gy, off, amount: vBed.w, macro, mid, canopy, moving, foam, cover, top });
      cover.assign(max(cover, smoothstep(0.2, 0.9, U.ice.mul(mix(1.3, 0.7, smoothstep(0, 6, off))).sub(mid.x.mul(0.3))).mul(pool.oneMinus())));
      top.assign(mix(top, vec3(0.6, 0.64, 0.68), U.ice));
      ultraChannelFoam({ foam: vReach.y, cover, top, P, gx, gy, Z, time, nearK, off, sun: U.sun });
    }

    const n = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
    ultraChannelTilt({ n, P, authored });
    const rough = sigma.mul(sigma).mul(min(lost, 1)).add(0.0002).toVar();
    const cv = max(dot(n, V), 0.02).toVar();
    const seenC = min(cv.add(sqrt(rough).mul(1.2).mul(cv.oneMinus())), 1);
    const Fr = fresnel(seenC).mul(mix(mix(1.25, 2.0, smoothstep(10, 60, dist)), mix(1.3, 1.6, smoothstep(15, 90, dist)), moving)).min(1).toVar();

    const Tr = normalize(T.refract(I, n, 1 / IOR)).toVar(), down = max(Tr.y.negate(), 0.3).toVar();
    const murk = mix(mix(0.8, 1.25, macro.x.mul(0.6).add(gust.y.mul(0.4))).mul(U.rain.mul(0.6).add(1)), float(1), pool).toVar();
    const ext = vExt.xyz.mul(murk).toVar();
    const depth = mix(depth0, max(depth0, attr.y.mul(DEPTH_MAX * 0.9)), hard.mul(pool.oneMinus())).min(2.6).toVar();
    const at = p.add(Tr.xz.mul(depth.div(down))).toVar();
    const bed = vec3(0).toVar(), caus = float(1).toVar();
    const fitted = fittedColumn({ fit, caus, outBed: S.bed, outVol: S.vol, p, gx, gy, V, Tr, dist, depth, off, hard, pool, murk, macro, mid, slope, flow, nearK, stones: vBed.x, weed: vBed.y, Z, W, sun: U.sun, light: U.light, skins });
    If(exp(ext.y.mul(depth).div(down).negate()).greaterThan(0.02).or(fitted.open), () => {
      If(pool.greaterThan(0.5), () => {
        const g = abs(fract(at.mul(4)).sub(0.5)), line = smoothstep(0.44, 0.5, max(g.x, g.y)).mul(smoothstep(8, 25, dist).oneMinus());
        bed.assign(vec3(0.5, 0.66, 0.7).mul(line.mul(0.25).oneMinus()).mul(mix(0.6, 1, smoothstep(0, 1.2, off))));
      }).Else(() => {
        fittedBed(fitted);
        If(fitted.day.lessThan(1), () => {
        const soft = depth.mul(murk).mul(2.5).add(1.5).toVar(), bx = gx.mul(soft).toVar(), by = gy.mul(soft).toVar();
        const s1 = skins.inv(SKIN.silt), s2 = skins.inv(SKIN.pebbles), s3 = skins.inv(SKIN.stone).mul(0.8);
        const a = skins.color(SKIN.silt, at.mul(s1), bx.mul(s1), by.mul(s1)).toVar();
        const b = skins.color(SKIN.pebbles, at.mul(s2), bx.mul(s2), by.mul(s2)).toVar();
        const m2 = noise(at, 7.9);
        const stony = smoothstep(0.42, 0.58, vBed.x.add(m2.x.sub(0.5).mul(1.1)).add(b.w.sub(a.w).mul(0.5)));
        bed.assign(mix(a.rgb, b.rgb, stony));
        const bar = mid.x.mul(0.6).add(macro.y.mul(0.4)).toVar();
        bed.mulAssign(mix(vec3(0.72, 0.7, 0.66), vec3(1.15, 1.12, 1.05), smoothstep(0.3, 0.7, bar)));
        const RS = 6.5, rq = at.div(RS).toVar(), rx = bx.div(RS).toVar(), ry = by.div(RS).toVar();
        const keep = smoothstep(0.45, 0.65, m2.y.add(vBed.x.sub(0.5).mul(0.5))).toVar();
        const rock = W.sample(rq).grad(rx, ry).z.mul(keep).toVar();
        const slab = smoothstep(0.1, 0.55, rock).mul(0.6).toVar();
        If(slab.greaterThan(0.01), () => {
          const r = skins.color(SKIN.stone, at.mul(s3), bx.mul(s3), by.mul(s3));
          const toward = W.sample(rq.add(U.sun.xz.mul(0.012))).grad(rx, ry).z.mul(keep);
          const flank = clamp(rock.sub(toward).mul(1.8), -0.4, 0.4).add(1);
          bed.assign(mix(bed, r.rgb.mul(vec3(0.42, 0.4, 0.35)).mul(flank).mul(mix(0.75, 1.0, rock)), slab));
        });
        const mat = smoothstep(0.45, 0.7, m2.y.add(fine.x.sub(0.5).mul(0.6)).add(vBed.y.sub(0.45).mul(0.6))).toVar();
        bed.assign(mix(bed, bed.mul(vec3(0.7, 0.72, 0.5)), mat.mul(0.6)));
        bed.mulAssign(mix(1.1, 0.8, smoothstep(0.05, 1, depth)).mul(vec3(1.25, 1.22, 1.18)));
        depth.assign(max(depth.mul(mix(1.3, 0.7, smoothstep(0.3, 0.7, bar))).sub(rock.mul(min(depth.mul(0.5), 0.2))), 0.01));
        });
      });
      const c0 = at.add(U.sun.xz.mul(depth.mul(0.6))).toVar();
      const l1 = W.sample(c0.div(3.1).add(fract(vec2(time.mul(0.05), time.mul(0.02))))).grad(gx.div(3.1), gy.div(3.1)).w;
      const l2 = W.sample(c0.yx.div(4.3).add(fract(vec2(time.mul(-0.035), time.mul(0.03))))).grad(gx.yx.div(4.3), gy.yx.div(4.3)).w;
      const net = min(l1.mul(l2).mul(CAUSTIC_RANGE * CAUSTIC_RANGE * 0.8).add(0.2), 5);
      const focus = smoothstep(0.02, 0.3, depth).mul(exp(depth.mul(murk).mul(mix(1.2, 0.2, pool)).negate())).mul(nearK);
      caus.assign(mix(float(1), net, saturate(focus.mul(mix(0.4, 0.8, pool))).mul(poolCaustics(U.sun, pool))));
    });
    const path = depth.div(down).toVar();
    const Tv = exp(ext.mul(path).negate()).toVar(), Td = exp(ext.mul(depth).mul(-1.15)).toVar();
    S.bed.assign(bed.mul(Tv).mul(Td));
    S.vol.assign(vDeep.xyz.mul(Tv.mul(Td).oneMinus()));
    fittedLight(fitted);

    const R0 = T.reflect(I, n).toVar();
    const R = normalize(vec3(R0.x, abs(R0.y).max(0.01), R0.z)).toVar();
    const vp = T.positionView.toVar(), d0 = vp.z.negate().toVar();
    const toUV = (q: N) => q.xy.mul(U.proj.xy).div(max(q.z.negate(), 1e-3)).mul(vec2(0.5, -0.5)).add(0.5);
    const unproject = (s: N, z: N) => vec3(s.sub(0.5).mul(vec2(2, -2)).div(U.proj.xy).mul(z), z.negate());
    const upV = toView(vec3(0, 1, 0)).toVar();
    const camera = builder.camera, DT = T.viewportDepthTexture(), VT = T.viewportMipTexture();
    const sdist = (s: N) => T.depthToViewZ(DT.sample(foldSide(s)).level(0).r, T.cameraNear, T.cameraFar, camera).negate();
    const px = float(1).div(T.screenSize).toVar();

    const Rm = normalize(mix(R, T.reflect(I, vec3(0, 1, 0)), mix(mix(0.45, 0.3, moving), 0.7, smoothstep(6, 80, d0)))).toVar();
    const Rv = toView(Rm).toVar();
    const hitC = vec3(0).toVar(), hitA = float(0).toVar(), skyC = vec4(0).toVar(), edgeC = vec4(0).toVar();
    const spread = sqrt(rough).mul(0.8).add(sigma.mul(mix(0.1, 0.2, moving))).toVar();

    If(d0.lessThan(420).and(cover.lessThan(0.95)), () => {
      const REACH = 400;
      const len = select(Rv.z.greaterThan(1e-3), min(float(REACH), d0.sub(0.2).div(max(Rv.z, 1e-3))), float(REACH)).toVar();
      const end = vp.add(Rv.mul(max(len, 0.01))).toVar();
      const a = toUV(vp).toVar(), full = toUV(end).sub(a).toVar();
      const room = vec2(select(full.x.greaterThan(0), a.x.oneMinus(), a.x), select(full.y.greaterThan(0), a.y.oneMinus(), a.y));
      const ex = room.div(max(abs(full), 1e-6));
      const clip = sideClip(room, full, ex).toVar(), seg = full.mul(clip).toVar();
      const w0 = d0.reciprocal().toVar(), dw = end.z.negate().reciprocal().sub(w0).mul(clip).toVar();
      const zAt = (t: N) => w0.add(dw.mul(t)).reciprocal();
      const spanPx = max(abs(seg.x).div(px.x), abs(seg.y).div(px.y)).max(1).toVar(), one = spanPx.reciprocal().toVar();
      const prev = float(0).toVar(), hit = float(-1).toVar(), hz = float(0).toVar(), front = float(1).toVar(), tries = float(0).toVar(), spare = float(-1).toVar(), spareZ = float(0).toVar();
      const reachT = min(one.mul(T.screenSize.y).mul(0.9), 1).toVar();
      Loop(STEPS, ({ i }: N) => {
        const u = float(i).add(1).div(STEPS).toVar();
        const t = min(u.mul(u).mul(reachT).add(one.mul(1.5)), 1).toVar();
        const z = zAt(t).toVar(), s = a.add(seg.mul(t)).toVar(), zs = sdist(s).toVar();
        If(z.greaterThan(zs).and(zs.lessThan(SKY_DEPTH)), () => {
          const thick = zs.mul(0.06).add(0.6).toVar();
          If(front.greaterThan(0.5).or(z.sub(zs).lessThan(thick)), () => {
            const lo = prev.toVar(), hi = t.toVar(), zh = zs.toVar();
            for (let k = 0; k < 5; k++) {
              const m = lo.add(hi).mul(0.5).toVar(), zm = sdist(a.add(seg.mul(m))).toVar();
              If(zAt(m).greaterThan(zm), () => { hi.assign(m); zh.assign(zm); }).Else(() => { lo.assign(m); });
            }
            const zr = zAt(hi).toVar(), hp = unproject(a.add(seg.mul(hi)), zh).toVar(), rel = hp.sub(vp).toVar();
            const rise = dot(rel, upV).toVar(), s3 = a.add(seg.mul(hi.add(one.mul(2)))).toVar();
            const lean = abs(sdist(s3).sub(zh)).mul(max(hi.sub(lo).div(one), 1).mul(0.75)).min(thick.mul(3));
            const tol = thick.add(lean).add(abs(z.sub(zAt(prev))).mul(0.15));
            If(rise.greaterThan(length(rel).mul(0.015).add(zh.mul(0.003)).add(0.05)), () => {
              If(zr.sub(zh).lessThan(tol), () => { hit.assign(hi); hz.assign(zh); T.Break(); });
              If(spare.lessThan(0).and(rise.lessThan(zh.mul(0.06).add(1.5))).and(zr.sub(zh).lessThan(tol.add(abs(z.sub(zAt(prev)))).add(zh.mul(0.3)))), () => { spare.assign(hi); spareZ.assign(zh); });
              tries.addAssign(1);
              If(tries.greaterThan(4), () => { T.Break(); });
            });
          });
        });
        prev.assign(t); front.assign(select(z.lessThanEqual(zs), float(1), float(0)));
        If(t.greaterThanEqual(1), () => { T.Break(); });
      });
      If(hit.lessThan(0).and(spare.greaterThanEqual(0)), () => { hit.assign(spare); hz.assign(spareZ); });
      If(hit.greaterThanEqual(0), () => {
        const q0 = a.add(seg.mul(hit)).toVar(), q = foldSide(q0).toVar(), trav = length(vp.mul(zAt(hit).div(d0)).sub(vp)).max(length(unproject(q, hz).sub(vp))).toVar();
        const rad = spread.mul(trav).div(d0.add(trav)).mul(U.proj.y).mul(0.5).min(0.04).toVar();
        const lvl = clamp(T.log2(max(rad.mul(0.5).div(px.y), 1)), 0, 4).toVar();
        const turf = float(0).toVar();
        const h1 = unproject(q, hz).toVar(), lift = dot(h1.sub(vp), upV).toVar();
        If(hard.lessThan(0.5).and(lift.lessThan(5)), () => {
          const s2 = q.sub(vec2(0, px.y.mul(4))).toVar(), dv = unproject(s2, sdist(s2)).sub(h1).toVar();
          const climb = dot(dv, upV).toVar(), run = length(dv.sub(upV.mul(climb))).toVar();
          turf.assign(smoothstep(0.25, 0.6, climb.div(max(run, 1e-3))).oneMinus().mul(smoothstep(-0.3, -0.02, climb)).mul(smoothstep(3, 5, lift).oneMinus()).mul(smoothstep(hz.mul(0.3).add(2), hz.mul(0.5).add(4), run).oneMinus()));
        });
        const o = vec2(0, rad);
        const c = VT.sample(q).level(lvl).rgb.mul(0.4).add(VT.sample(q.add(o)).level(lvl).rgb.mul(0.3)).add(VT.sample(q.sub(o)).level(lvl).rgb.mul(0.3));
        const ed = min(q, q.oneMinus()).toVar();
        const seen = behindTurf({ c, turf, hz, h1, vp, Rv, d0, rad, lvl, still: moving.oneMinus(), toUV, sdist, VT, sky: SKY_DEPTH });
        const dayK = smoothstep(-0.1, 0.1, U.sun.y).toVar(), cc = tame(max(seen, 0), mix(float(12), mix(float(3), float(1.0), moving), dayK)).toVar();
        hitC.assign(max(mix(vec3(T.luminance(cc)), cc, mix(1, mix(1.25, 0.75, moving), dayK).mul(turf.mul(0.4).oneMinus())), 0).mul(turf.mul(0.55).oneMinus()));
        hitA.assign(edgeKeep(q0, ed).mul(smoothstep(300, 420, d0).oneMinus()));
      });
      const onScreen = saturate(min(ex.x, ex.y)).toVar();
      If(hitA.lessThan(0.98).and(onScreen.lessThan(1)).and(Rv.z.lessThan(0)), () => {
        const q = clamp(a.add(full.mul(onScreen)), 0.01, 0.99).toVar(), zs = sdist(q).toVar();
        If(zs.lessThan(SKY_DEPTH).and(zs.greaterThan(d0)), () => {
          const beyond = length(toUV(vp.add(Rv.mul(zs.sub(d0).div(Rv.z.negate())))).sub(q)).toVar();
          const c = VT.sample(q).level(clamp(beyond.mul(20).add(3), 3, 5)).rgb;
          edgeC.assign(vec4(tame(max(c, 0), 4), smoothstep(0.0, 0.3, beyond).oneMinus().mul(0.8).mul(T.step(q.y, 0.02))));
        });
      });
      const far = vp.add(Rv.mul(3000)).toVar(), fs = toUV(far).toVar(), fe = min(fs, fs.oneMinus()).toVar();
      If(hitA.lessThan(0.98).and(far.z.lessThan(0)).and(min(fe.x, fe.y).greaterThan(0)), () => {
        If(sdist(fs).greaterThan(SKY_DEPTH), () => {
          skyC.assign(vec4(tame(max(VT.sample(fs).level(clamp(spread.mul(60), 1, 4)).rgb, 0), 3), smoothstep(0, 0.3, min(fe.x, fe.y))));
        });
      });
    });

    const look = dayLook(idx);
    placeLight(U, { look, canopy, off, moving });
    const sky = (ctx.services.env as N)?.host?.sky, back = vec4(0).toVar();
    if (sky?.shading && sky.u?.cover) {
      const u = sky.u;
      If(hitA.lessThan(0.98).and(skyC.a.lessThan(0.98)), () => {
        const d = normalize(vec3(Rm.x, max(Rm.y, 0.02), Rm.z)).toVar();
        const air = vec3(sky.air(d, false)).toVar();
        const shell = float(2).div(sqrt(d.y.mul(d.y).add(0.02)).add(d.y));
        const cn = Z.sample(d.xz.mul(shell).mul(0.12).add(u.cloudOffset)).level(3).x;
        const cloud = saturate(cn.sub(u.cover.oneMinus().mul(1.05).add(0.03)).div(mix(0.26, 0.7, u.cover)).mul(3)).max(smoothstep(0.7, 1, u.cover)).mul(smoothstep(0, 0.05, d.y)).toVar();
        const lit = u.cloudAmbient.mul(0.76).add(u.cloudSun.mul(0.6));
        const c = mix(air, mix(lit, air, exp(d.y.mul(-9)).mul(0.7)), cloud);
        back.assign(vec4(mix(c, sky.fogTint(d), smoothstep(0.001, 0.008, u.fogDensity)), 1));
      });
    }
    const skyAll = skyC.a.add(back.a.mul(skyC.a.oneMinus())).toVar();
    const skyMix = skyC.rgb.mul(skyC.a).add(back.rgb.mul(back.a).mul(skyC.a.oneMinus())).div(max(skyAll, 1e-3)).toVar();
    skyMix.assign(gradeSky(U, skyMix, mix(mix(0.4, 0.65, moving), 0.8, pool), look));

    const fc = vec3(0).toVar(), fa = float(0).toVar(), signed = mapLayout(U);
    If(U.win.w.greaterThan(0).and(hitA.lessThan(0.98)).and(skyC.a.lessThan(0.98)), () => {
      const t = float(2).toVar(), grow = Math.pow(70, 1 / MARCH);
      const face = saturate(dot(normalize(vec3(Rm.x, 0, Rm.z).add(1e-4)).negate(), U.sun).mul(0.6).add(0.45));
      const day = smoothstep(-0.05, 0.15, U.sun.y);
      const lightIn = U.ambient.mul(1.1).add(U.light.mul(face).mul(0.16).mul(day)).toVar();
      const dirUV = vec2(T.atan(Rm.z, Rm.x).mul(1.5), Rm.y.mul(2.2)).add(p.mul(0.02)).toVar();
      const gn = Z.sample(dirUV).level(1.5).toVar();
      Loop(MARCH, () => {
        const q = P.add(Rm.mul(t)).toVar(), { s, fill } = around(A.sample(q.xz.sub(U.win.xy).mul(U.win.z)).level(0).toVar(), signed);
        const topY = s.x.add(gn.x.sub(0.5).mul(4).mul(s.y)), bot = s.z.add(gn.y.sub(0.5).mul(2).mul(s.y));
        const inside = smoothstep(bot.sub(1.5), bot.add(3), q.y).mul(smoothstep(topY.sub(4), topY.add(1), q.y).oneMinus()).mul(smoothstep(2, 5, s.x.sub(s.z))).mul(fill).toVar();
        If(inside.greaterThan(0.01), () => {
          const al = inside.mul(mix(0.5, gn.y.mul(0.35).add(0.08), s.y)).toVar();
          const w = al.mul(fa.oneMinus()).toVar(), hgt = saturate(q.y.sub(s.z).div(max(s.x.sub(s.z), 1)));
          const leaf = vec3(0.075, 0.11, 0.04).mul(gn.w.mul(0.5).add(gn.x.mul(0.6)).add(0.5));
          fc.addAssign(mix(vec3(0.16, 0.13, 0.11), leaf, s.y).mul(lightIn).mul(mix(0.7, 1.3, hgt)).mul(w));
          fa.addAssign(w);
          If(fa.greaterThan(0.95), () => { T.Break(); });
        });
        t.assign(t.mul(grow).add(0.5));
      });
    });
    const fcol = mix(fc.div(max(fa, 1e-3)), edgeC.rgb, edgeC.a).toVar();
    fa.assign(max(fa, edgeC.a));
    const wF = fa.mul(hitA.oneMinus()).mul(skyC.a.oneMinus()).toVar(), wS = hitA.oneMinus().sub(wF).mul(skyAll).toVar(), all = hitA.add(wF).add(wS).toVar();
    S.refl.assign(vec4(hitC.mul(hitA).add(fcol.mul(wF)).add(skyMix.mul(wS)).div(max(all, 1e-3)), saturate(all)));

    settleShore({ shore, foot, hard, pool, mid, fine, cover, top, bed: S.bed, vol: S.vol });

    S.n.assign(n); S.r.assign(mix(float(0.8), float(1.5), smoothstep(-0.1, 0.15, U.sun.y))); S.t.assign(Tr); S.top.assign(top);
    S.k.assign(vec4(Fr, cover, min(rough.mul(0.4), 0.001).add(0.0003), vDeep.w));
    S.m.assign(vec4(caus, U.skyGain, mix(0.8, 1, smoothstep(0, 2, off)).mul(mix(1, 0.9, canopy)), hitA));
    nightWater({ U, W, A, VT, sdist, P, V, dist, gx, gy, slope, sigma, pool, canopy, moving, flow, open: hitA.add(wF).oneMinus(), refl: S.refl, k: S.k, m: S.m });
    ALB.assign(mix(S.bed.add(S.vol), top, cover));
  };

  const m = new LeapMaterial({ metalness: 0, roughness: 0.05 });
  m.name = 'water';
  m.userData.weather = false;
  m.pre = pre;
  m.colorNode = ALB;
  nightOut(m);
  m.roughnessNode = float(0.08);
  m.normalNode = toView(S.n);
  return m;
}

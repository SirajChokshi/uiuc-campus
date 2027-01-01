import * as THREE from 'three/webgpu';
import { luminance } from '../../atmosphere.ts';
import { defineFeature, type Frame, type Graph, type Host } from '../../features.ts';
import { smooth } from '../../weather.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, abs, floor, exp, pow, normalize, uv, uf, u3, type N } from '../../tsl.ts';
import { AuthoredAO, baked, surfaceOf } from './authored.ts';
import { INDOOR, IndoorAO } from './indoor.ts';
import { FAR, Atlas, bitmask, denoise, denoise2, pattern, upsample, type Kernel } from './passes.ts';
import { HAIR, LEAVES, readTag, writeTag } from './tag.ts';

interface Tier { slices: number; leaf: number; steps: number; gain: number; wideSlices: number; wideSteps: number; wideGain: number; rays: number; rayFar: number; rayPx: number }
const TIERS: Record<string, Tier> = {
  medium: { slices: 1, leaf: 1, steps: 5, gain: 1, wideSlices: 1, wideSteps: 4, wideGain: 1, rays: 8, rayFar: 22, rayPx: 96 },
  high: { slices: 2, leaf: 1, steps: 4, gain: 1.3, wideSlices: 2, wideSteps: 4, wideGain: 1.12, rays: 10, rayFar: 40, rayPx: 192 },
  ultra: { slices: 2, leaf: 1, steps: 5, gain: 1.15, wideSlices: 2, wideSteps: 5, wideGain: 1.1, rays: 16, rayFar: 55, rayPx: 288 },
};
const K: Kernel = { ao: [[-2, 0.5], [-1, 1], [1, 1], [2, 0.5]], crisp: [0, 0.3, 0.3, 0], soft: [0.5, 0.85, 0.85, 0.5] };

function multiBounce(v: N, alb: N): N {
  const a = alb.mul(2.0404).sub(0.3324), b = alb.mul(-4.7951).add(0.6417), c = alb.mul(2.7552).add(0.6903);
  return max(vec3(v), v.mul(a).add(b).mul(v).add(c).mul(v));
}

function turf(alb: N, rough: N): N {
  const peak = max(alb.g, 0.03);
  return smoothstep(0.04, 0.16, alb.g.sub(alb.r).div(peak)).mul(smoothstep(0.2, 0.4, alb.g.sub(alb.b).div(peak)))
    .mul(smoothstep(0.6, 0.75, rough)).mul(alb.a.oneMinus());
}

function create(h: Host) {
  const tier = TIERS[h.quality];
  if (!tier || !h.preset.ao) return null;
  const u = {
    near: uf(1.2), wide: uf(5), wideGain: uf(0.8), power: uf(1.8), crease: uf(1.25), bounce: uf(0.85), fill: uf(0),
    contact: uf(0), rayLen: uf(1.4), light: u3(0, 1, 0),
    inside: uf(0), outdoor: uf(1), gloss: uf(1), res: uf(1), mpp: uf(0.002), thick: uf(0.3),
  };

  const room = new IndoorAO(h), authored = new AuthoredAO(h);
  let atlas: Atlas | null = null;

  const build = (color: N, g: Graph): N => {
    const S = g.S, nb = g.buf.normal, ab = g.buf.albedo, ib = g.buf.indirect;
    const sky = h.sky.u as N;
    const A = (atlas = new Atlas(S, 2)), G = A.near, W = A.far;
    const faceOut = (n: N, V: N) => normalize(n.add(V.mul(max(float(0.1).sub(dot(n, V)), 0))));

    const fogClear = (p: N): N => {
      const own = h.shared.fogTransmittance, w = S.world(p).toVar();
      const given: N = typeof own === 'function' ? vec3(own(w)).toVar() : null;
      const tr = (given ? saturate(min(given.x, min(given.y, given.z))) : exp(sky.fogDensity.mul(max(p.length().sub(sky.fogStart), 0)).negate())).toVar();
      If(u.inside.greaterThan(0), () => { tr.assign(mix(tr, 1, h.room.mask(w))); });
      return tr;
    };


    const wideAt = (c: N): N => {
      const st = W.full(c).toVar(), d = S.dist(st).toVar();
      const out = vec4(1, 0, 0, min(d, 1000)).toVar();
      const n0 = nb.sample(st).xyz.toVar(), l0 = dot(n0, n0).toVar();
      If(d.lessThan(FAR).and(l0.add(u.inside).greaterThan(0.1)), () => {
        const p = S.pos(st, d).toVar(), V = normalize(p.negate()).toVar();
        const n = vec3(n0).mul(T.inverseSqrt(max(l0, 0.1))).toVar();
        If(l0.lessThan(0.1), () => { n.assign(S.normal(st, p)); });
        n.assign(faceOut(n, V));
        const [ja, jr] = pattern(c);
        const tag = ib.sample(st).a.toVar(), mine = baked(tag).toVar();
        const { pale } = surfaceOf(ab.sample(st).rgb, S.dir(n).y);
        const r = authored.reach(u.wide, mine, pale).mul(mix(1, 1.8, smoothstep(30, 120, d))).toVar();
        const { occ } = bitmask(S, st, p, n, V, ja, jr, {
          radius: r, thick: r.mul(authored.thick(mine)).toVar(), grow: authored.grow(mine).toVar(), slices: tier.wideSlices, steps: tier.wideSteps,
          maxPx: u.res.mul(600), minPx: 4, from: 0.04, clampEdge: true, bias: 0.5, fall: 0.8, tall: 0.6,
        });
        const { kind, own } = readTag(tag, 0);
        let gain: N = u.wideGain.mul(tier.wideGain).mul(mix(1, 0.3, own)).mul(mix(1, 0.65, T.step(LEAVES - 0.5, kind)));
        const skyVis = h.shared.skyVis;
        if (typeof skyVis === 'function') {
          const open = saturate(float(skyVis(S.world(p).toVar(), S.dir(n).toVar())));
          gain = gain.mul(mix(mix(0.45, 1, open), 1, u.inside));
        }
        out.x.assign(occ.mul(gain).oneMinus());
      });
      return out;
    };

    const contact = (st: N, p: N, d: N, plane: N, blades: N, hair: N, jr: N): [N, N] => {
      const L = u.light, mpp = d.mul(u.mpp).toVar();
      const len = u.rayLen.add(d.mul(0.03)).mul(mix(1, 0.6, blades)).toVar();
      const span = S.toUV(p.add(L.mul(len))).sub(st).div(S.texel).length().toVar();
      len.mulAssign(min(1, u.res.mul(tier.rayPx).div(max(span, 1))));
      const bias = mpp.mul(1.5).add(mix(0.005, 0.025, blades)).add(hair.mul(0.03)).toVar();
      const from = p.add(plane.mul(bias)).toVar();
      const slab = d.mul(0.008).add(0.14).toVar();
      const proj = float(0.5).div(S.pos(vec2(1), float(1)).xy).toVar();
      const o0 = from.xy.mul(proj).toVar(), o1 = L.xy.mul(proj).toVar();
      const h0 = dot(from, plane).toVar(), h1 = dot(L, plane).toVar();
      const hit = float(0).toVar(), where = float(1).toVar(), prev = float(0).toVar();
      Loop(tier.rays, ({ i }: N) => {
        const fi = float(i);
        const f0 = fi.add(mix(0.5, jr, saturate(fi.mul(0.5)))).div(tier.rays).toVar();
        const f = f0.mul(f0.mul(0.7).add(0.3)).toVar();
        const t = len.mul(f).add(mpp.mul(1.5)).toVar();
        const zq = from.z.add(L.z.mul(t)).negate().toVar(), iz = float(1).div(max(zq, 1e-3)).toVar();
        const s = o0.add(o1.mul(t)).mul(iz).add(0.5).toVar(), e = min(s, s.oneMinus()).toVar(), rim = min(e.x, e.y).toVar();
        If(zq.lessThan(0.1).or(rim.lessThan(0)), () => { T.Break(); });
        const zs = S.dist(s).toVar(), gap = zq.sub(zs).toVar();
        If(gap.greaterThan(0), () => {
          const back = slab.add(t.sub(prev).mul(abs(L.z))).add(t.mul(0.2)).toVar();
          const low = bias.mul(0.6).add(t.mul(0.02)).toVar();
          const up = h0.add(h1.mul(t)).mul(zs.mul(iz)).sub(h0).add(bias);
          const cov = saturate(gap.div(low))
            .mul(saturate(back.sub(gap).div(back.mul(0.4).add(t.mul(0.1))).add(1)))
            .mul(saturate(up.sub(low).div(low)))
            .mul(saturate(rim.mul(25)))
            .mul(smoothstep(0.4, 1, f).oneMinus()).toVar();
          If(cov.greaterThan(hit), () => { hit.assign(cov); where.assign(f); });
        });
        prev.assign(t);
        If(hit.greaterThan(0.95), () => { T.Break(); });
      });
      return [hit, where];
    };


    const nearAt = (c: N): N => {
      const st = G.full(c).toVar(), d = S.dist(st).toVar();
      const out = vec4(1, 0, 1, min(d, 1000)).toVar();
      const n0 = nb.sample(st).toVar(), l0 = dot(n0.xyz, n0.xyz).toVar();
      If(d.lessThan(FAR).and(l0.add(u.inside).greaterThan(0.1)), () => {
        const p = S.pos(st, d).toVar(), V = normalize(p.negate()).toVar();
        const { sun, kind, own } = readTag(ib.sample(st).a.toVar(), g.sunlit(st));
        const hair = T.step(HAIR - 0.5, kind).toVar(), leaves = T.step(LEAVES - 0.5, kind).sub(hair).toVar();
        const blades = max(T.step(0.5, kind).sub(leaves).sub(hair), turf(ab.sample(st).toVar(), n0.a).mul(u.outdoor).mul(hair.oneMinus())).toVar();
        const soft = max(max(leaves, blades), hair).toVar();
        const [ja, jr] = pattern(c);
        const ns = vec3(0).toVar(), n = vec3(0).toVar(), plane = vec3(0).toVar();
        const facing = faceOut(n0.xyz.mul(T.inverseSqrt(max(l0, 0.1))), V).toVar();
        If(soft.greaterThan(0.99), () => { ns.assign(facing); n.assign(facing); plane.assign(facing); }).Else(() => {
          const ng = faceOut(S.normal(st, p), V).toVar();
          ns.assign(l0.greaterThan(0.1).select(facing, ng));
          const agree = smoothstep(0.6, 0.9, dot(ng, ns)).mul(soft.oneMinus()).toVar();
          n.assign(normalize(mix(ns, ng, agree.mul(0.5))));
          plane.assign(normalize(mix(ns, ng, agree)));
        });

        const mine = baked(ib.sample(st).a).toVar(), { pale } = surfaceOf(ab.sample(st).rgb, S.dir(n).y);
        const r = authored.nearReach(u.near, mine, pale).mul(mix(1, 2.2, smoothstep(12, 80, d))).toVar();
        const { occ, crease } = bitmask(S, st, p, n, V, ja, jr, {
          radius: r, thick: r.mul(u.thick).mul(mix(1, 0.4, soft)).toVar(), grow: 0.8,
          slices: tier.leaf < tier.slices ? mix(float(tier.slices), tier.leaf, leaves).toVar() : tier.slices, steps: tier.steps,
          inner: 2, maxPx: u.res.mul(180), minPx: 1.5,
          skip: hair.mul(0.025).toVar(),
        });
        out.x.assign(min(max(occ.mul(tier.gain), crease.mul(authored.crease(u.crease, mine)).mul(hair.oneMinus())), 0.95).mul(mix(1, mix(0.4, 0.5, leaves.add(hair)), soft)).mul(mix(1, 0.6, own)).oneMinus());

        const ndl = dot(ns, u.light).toVar();
        If(u.contact.greaterThan(0.01).and(d.lessThan(tier.rayFar)).and(ndl.greaterThan(0.04)).and(sun.greaterThan(0.03)).and(leaves.lessThan(0.5)), () => {
          const [hit, where] = contact(st, p, d, plane, blades, hair, jr);
          const fade = smoothstep(tier.rayFar * 0.65, tier.rayFar, d).oneMinus().mul(smoothstep(0.04, 0.16, ndl));
          out.y.assign(hit.mul(fade).mul(u.contact).mul(mix(1, 0.6, blades)).mul(mix(1, 0.5, hair)));
          out.z.assign(where);
        });
        If(soft.greaterThan(0.5), () => { out.w.assign(d.negate()); });
      });
      return out;
    };

    const kept = (st: N, p: N, V: N, n: N, n0: N, lit: N, v: N, shadow: N): N => {
      const col = max(T.safeHalfFloat(color.sample(st)).rgb, 0).toVar();
      const res = vec3(1).toVar();
      const colL = T.luminance(col).toVar();
      const spare = smoothstep(1.2, 2.6, colL.mul(g.u.exposure)).oneMinus().toVar();
      If(lit.lessThan(0.5), () => {
        const guess = saturate(col.div(max(colL.mul(2.5), 0.5)));
        res.assign(mix(vec3(1), min(multiBounce(v, guess.mul(u.bounce)), 1), spare.mul(0.75)));
      }).Else(() => {
        const alb = ab.sample(st).toVar(), ind4 = ib.sample(st).toVar();
        const { sun, own } = readTag(ind4.a, g.sunlit(st));
        const tr = fogClear(p);
        const surf = max(col.sub(vec3(h.sky.fogTint(S.dir(V.negate()))).mul(tr.oneMinus())), 0).toVar();
        const surfL = T.luminance(surf).toVar(), seen = max(ind4.rgb, 0).mul(tr).toVar(), seenL = T.luminance(seen).toVar();
        const sunL = surfL.mul(sun).toVar();
        const amb = seen.mul(min(1, surfL.sub(sunL).div(max(seenL, 1e-5)))).toVar();
        const rest = max(surf.sub(amb), 0).toVar();
        const sunC = rest.mul(saturate(sunL.div(max(T.luminance(rest), 1e-5)))).toVar();
        const veil = smoothstep(0.35, 0.92, tr).toVar();
        const sure = veil.mul(smoothstep(0.3, 0.75, colL.add(0.003).div(seenL.add(0.003))));

        const rough = n0.a;
        const diff = multiBounce(v, alb.rgb.mul(u.bounce));
        const ndv = saturate(dot(n, V));
        const spec = saturate(pow(max(ndv.add(v), 1e-3), T.exp2(rough.mul(-16).sub(1))).sub(1).add(v));
        const narrow = smoothstep(0.25, 0.5, rough).oneMinus().toVar();
        const glossy = max(alb.a, smoothstep(0.1, 0.4, rough).oneMinus().mul(0.5));
        let k: N = min(mix(diff, vec3(mix(spec, v, 0.4)), glossy), 1);
        k = mix(k, vec3(1), narrow.mul(u.gloss).mul(mix(0.5, 1, alb.a)));
        const lost = amb.add(rest.sub(sunC).mul(u.fill.mul(spare).mul(mix(1, authored.fill, own)))).mul(k.oneMinus());
        res.assign(saturate(lost.mul(sure).add(sunC.mul(saturate(shadow).mul(veil))).div(max(col, 1e-5))).oneMinus());
      });
      return res;
    };

    const traced = A.pass(nearAt, wideAt);
    const across = A.pass((c) => denoise(G, traced, c, [1, 0], K), (c) => denoise2(W, traced, c, 0.03));
    const shaded = G.ridden(h.shared, g.pass, (c) => {
      const o = denoise(G, across, c, [0, 1], K), d = abs(o.a).toVar();
      const out = vec4(1, 1, 1, o.a).toVar();
      const st = G.full(c).toVar(), n0 = nb.sample(st).toVar(), l0 = dot(n0.xyz, n0.xyz).toVar();
      If(d.lessThan(FAR).and(l0.add(u.inside).greaterThan(0.1)), () => {
        const o1 = o.x.oneMinus().toVar(), o2 = upsample(W, across, c.mul(G.k), d, 0.06).x.oneMinus().toVar();
        const both = min(max(o1, o2).add(min(o1, o2).mul(0.6)), 0.95);
        const power = u.power.mul(g.u.aoPower).div(1.3).toVar(), vis = pow(both.oneMinus(), power).toVar();
        room.shape(vis, o1, o2, power, () => [S.world(S.pos(st, d)).toVar(), S.dir(n0.xyz).toVar()]);
        authored.shape(vis, o1, o2, power, () => [ib.sample(st).a, ab.sample(st).rgb, S.dir(n0.xyz).y.mul(T.inverseSqrt(max(l0, 1e-4)))]);
        vis.assign(mix(vis, 1, smoothstep(FAR * 0.65, FAR, d)));
        If(vis.lessThan(0.998).or(o.y.greaterThan(0.002)), () => {
          const p = S.pos(st, d).toVar(), V = normalize(p.negate()).toVar(), lit = T.step(0.1, l0).toVar();
          const n = vec3(n0.xyz).mul(T.inverseSqrt(max(l0, 0.1))).toVar();
          If(lit.lessThan(0.5), () => { n.assign(S.normal(st, p)); });
          const v = saturate(mix(float(1), vis, saturate(g.u.ao))).max(0.02).toVar();
          out.assign(vec4(kept(st, p, V, n, n0, lit, v, o.y), o.a));
        });
      });
      return out;
    });

    return g.layer(Fn(() => {
      const px = floor(uv().div(S.texel)).toVar();
      const col = max(T.safeHalfFloat(g.here(color)).rgb, 0).toVar();
      const d = S.dist(px.add(0.5).mul(S.texel)).toVar(), res = vec3(col).toVar();
      If(d.lessThan(FAR), () => { res.mulAssign(upsample(G, shaded, px, d, 0.03, true)); });
      return res;
    })(), color);
  };

  const dir = new THREE.Vector3();
  return {
    replaces: ['ao' as const],
    lit: writeTag,
    pre: build,
    preRender(f: Frame) {
      atlas?.set(f.width, f.height);
      const cam = h.ctx.camera, s = h.state, E = h.sun.light, inside = s.indoors;
      u.res.value = f.height / 1080;
      u.mpp.value = 2 / (cam.projectionMatrix.elements[5] * f.height);
      const k = s.adapted ?? (inside ? 1 : 0), ease = (out: number, inn: number) => out + (inn - out) * k;
      u.inside.value = k;
      u.outdoor.value = 1 - k;
      u.thick.value = ease(0.3, 0.4);
      u.wide.value = ease(5, 2.6);
      u.wideGain.value = ease(0.85, 0.55);
      u.power.value = ease(1.7, 1.9);
      u.bounce.value = ease(0.85, 0.6);
      u.fill.value = ease(0.3 * s.lampLevel, 0.75);
      room.update(k);
      authored.update(k);
      u.bounce.value = room.pick(u.bounce.value, INDOOR.bounce);
      u.gloss.value = h.shared.ssr ? 0.8 : 0;

      const key = luminance([E.color.r * E.intensity, E.color.g * E.intensity, E.color.b * E.intensity]);
      const open = E.castShadow && (!inside || s.shell) ? 1 : 0;
      u.contact.value = open * smooth(1.5, 4, key / Math.max(s.ambient, 0.05)) * smooth(0.08, 0.3, key);
      u.rayLen.value = ease(1.0 + 0.9 * smooth(0.6, 0.15, E.position.y), 0.8);
      u.light.value.copy(dir.copy(E.position).normalize().transformDirection(cam.matrixWorldInverse));
    },
  };
}

export default defineFeature({ name: 'ao', order: 40, on: ['medium', 'high', 'ultra'], needs: ['normal', 'albedo', 'indirect'], create });

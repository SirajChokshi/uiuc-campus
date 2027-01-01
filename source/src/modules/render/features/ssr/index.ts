import * as THREE from 'three/webgpu';
import { defineFeature, type Frame, type Graph, type Host } from '../../features.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, abs, fract, floor, length, normalize, texture, uv, uf, u2, type N } from '../../tsl.ts';
import { Meter } from './meter.ts';
import { ownedSheen, sheenChange, sheenShows } from './owned-sheen.ts';
import { ownedBlur, ownedChange, ownedMetal } from './owned.ts';
import { describeLobe } from './surface.ts';

const FADE = 0.48, CUT = 0.64;
const FAR = 240, SKY = 5000;
const WIDEST = 0.08;

const DEEPEST = 5;

const target = (node: N, scale: number, nearest = false): N => {
  const r = T.rtt(node, null, null, {
    resolutionScale: scale, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: !nearest,
    minFilter: nearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter,
    magFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
  });
  if (!nearest) {
    const rt = r.renderTarget, resize = rt.setSize.bind(rt);
    const chain = () => {
      const n = Math.min(DEEPEST, Math.floor(Math.log2(Math.max(rt.width, rt.height, 1)))) + 1;
      (rt.texture as N).mipmaps = Array.from({ length: n }, (_, i) => ({ width: Math.max(1, rt.width >> i), height: Math.max(1, rt.height >> i) }));
    };
    rt.setSize = (w: number, h: number, d?: number) => { resize(w, h, d); chain(); };
    chain();
  }
  return r;
};

const glossy = (r: N): N => smoothstep(FADE, CUT, r).oneMinus();
const known = (g: N): N => dot(g.xyz, g.xyz).greaterThan(0.25);

const lobe = (f0: N, dfg: N): N => T.EnvironmentBRDF_MultiScattering({ specularColor: f0, specularF90: float(1), dfg });
const brdf = (albedo: N, metal: N, rough: N, ndv: N): N => {
  const dfg = T.DFGLUT({ roughness: rough, dotNV: ndv }).toVar();
  return mix(lobe(vec3(0.04), dfg), lobe(albedo, dfg), metal);
};

function tame(c: N): N {
  const v = max(c, 0).min(96).toVar(), l = T.luminance(v).toVar(), over = max(l.sub(12), 0);
  return v.mul(min(l, 12).add(over.div(over.div(12).add(1))).div(max(l, 1e-4)));
}

const TAPS = [[0, 0.5, 0.8], [0, -0.5, 0.8], [0, 1, 0.4], [0, -1, 0.4], [0.85, 0, 0.6], [-0.85, 0, 0.6],
  [0.6, 0.55, 0.45], [-0.6, 0.55, 0.45], [0.6, -0.55, 0.45], [-0.6, -0.55, 0.45]];

const GRAIN = [[2, 1], [-2, -1], [1, -2], [-1, 2], [6, -3], [-6, 3], [5, 4], [-5, -4], [13, 0], [-13, 0]];

function rings(xz: N, cells: number, time: N, seed: number): N {
  const q = xz.mul(cells).add(seed * 17.3).toVar(), c = floor(q).mod(256).toVar();
  const hash = (v: N): N => {
    const k = fract(vec3(v.x, v.y, v.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
    k.addAssign(dot(k, k.yxz.add(33.33)));
    return fract(k.xxy.add(k.yxx).mul(k.zyx)).toVar();
  };
  const r0 = hash(c);
  const clock = time.mul(r0.z.mul(0.5).add(0.9)).add(r0.x.mul(5)).toVar(), ph = fract(clock).toVar();
  const r3 = hash(c.add(floor(clock).mod(61).mul(vec2(7, 13))));
  const off = fract(q).sub(0.5).sub(r3.xy.sub(0.5).mul(0.3)).toVar();
  const r = length(off).add(1e-4).toVar(), x = r.sub(ph.mul(0.3).add(0.03)).toVar();
  const wave = T.sin(x.mul(26)).mul(smoothstep(0.04, 0.2, abs(x)).oneMinus()).mul(smoothstep(0.26, 0.34, r).oneMinus());
  return off.div(r).mul(wave.mul(ph.oneMinus()).mul(smoothstep(0, 0.12, ph)).mul(T.step(0.35, r3.z)));
}

export default defineFeature({
  name: 'ssr',
  order: 60,
  needs: ['normal', 'albedo', 'indirect'],
  create(h: Host) {
    const ultra = h.quality === 'ultra', steps = ultra ? 44 : 32;
    const { scene, camera } = h.ctx;
    const env = h.env as N, U: N = h.env.uniforms;
    const u = { ownRoom: uf(0), lift: uf(1.5), env: uf(1), reach: uf(320), thick: uf(0.7), grow: uf(0.04), reachPx: uf(600), time: uf(0), proj: u2(0.5, 0.87), shown: uf(1) };
    let pmrem: N = null, meter: Meter | null = null;
    const mirrorOn = typeof h.shared.interior?.mirror === 'function';

    return {
      replaces: ['ssr'],
      lit: describeLobe,

      solve(s) {
        if (env.surf) env.surf.gloss.value = 0;
        h.post.refl.on.value = 0;
        const k = s.adapted ?? (s.indoors ? 1 : 0);
        u.reach.value = 320 + (50 - 320) * k;
        u.thick.value = 0.7 + 0.5 * k;
        u.grow.value = 0.04 + 0.08 * k;
      },

      preRender(f: Frame) {
        u.env.value = scene.environmentIntensity;
        u.lift.value = h.sky.shading ? 1.5 : THREE.MathUtils.clamp(scene.environmentIntensity, 1, 2.5) * 1.1;
        u.time.value = h.ctx.time % 600;
        u.reachPx.value = f.height * 1.15;
        u.ownRoom.value = (h.room as N).model && h.shared.interior?.active?.() ? 1 : 0;
        if (pmrem && scene.environment && pmrem.value !== scene.environment) pmrem.value = scene.environment;
        const e = camera.projectionMatrix.elements;
        u.proj.value.set(e[0] * 0.5, e[5] * 0.5);
        if (meter) {
          meter.frame(f, h.capture || U.wetness.value > 0.05);
          u.shown.value = meter.gate.gain;
        }
      },

      scene(color: N, g: Graph) {
        const S = g.S, gN = g.buf.normal, gA = g.buf.albedo, gI = g.buf.indirect;
        const tex = S.texel, half = vec2(1).div(floor(float(0.5).div(tex).add(0.01)));
        const nz = texture(h.noise);
        const shaped = !!env.fx?.features?.some((f: N) => f.weather);

        const pick = (st: N): N => {
          const a = S.snap(st.sub(tex.mul(0.5))).toVar(), b = a.add(tex).toVar();
          const ga = gN.sample(a), gb = gN.sample(b);
          const ra = known(ga).select(ga.w, float(2)), rb = known(gb).select(gb.w, float(2));
          return rb.add(0.12).lessThan(ra).select(b, a);
        };

        const source = target(Fn(() => {
          const geo = T.step(S.dist(uv()), SKY).toVar();
          return vec4(tame(T.safeHalfFloat(color.sample(uv())).rgb).mul(geo), geo);
        })(), 0.5);

        const traced = target(Fn(() => {
          const probes = typeof h.shared.specular === 'function' ? h.shared.specular : null;
          const vis = !probes && typeof h.shared.skyVis === 'function' ? h.shared.skyVis : null;
          const local: N = probes && env.localReflections?.active?.isNode ? env.localReflections.active : null;
          const mirror: N = mirrorOn ? h.shared.interior.mirror : null;
          pmrem = T.pmremTexture(scene.environment);
          const envAt = (dir: N, r: N): N => T.isolate(pmrem.context({ getUV: () => dir, getTextureLevel: () => r }).mul(u.env));

          const out = vec4(0, 0, 0, -1).toVar();
          const st = pick(uv()).toVar(), gn = gN.sample(st).toVar();
          If(known(gn).and(gn.w.lessThan(CUT)), () => {
            const d = S.dist(st).toVar();
            If(d.lessThan(FAR), () => {
              const p = S.pos(st, d).toVar(), I = normalize(p).toVar();
              const n0 = normalize(gn.xyz).toVar();
              const wp = S.world(p).toVar(), wn0 = S.dir(n0).toVar();
              const lit0 = max(gn.w, 0.045).toVar(), rough = max(gn.w, 0.045).toVar();

              const inside = float(0).toVar();
              If(h.room.on.greaterThan(0), () => { inside.assign(h.room.mask(wp.add(wn0.mul(0.4)))); });
              const ga = gA.sample(st).toVar();

              const n = n0.toVar(), calm = smoothstep(0.1, 0.3, rough).toVar(), wet = float(0).toVar();
              const damp = smoothstep(0.05, 0.5, U.wetness).mul(inside.oneMinus()).mul(saturate(U.snow.mul(2)).oneMinus())
                .mul(smoothstep(0.05, 0.3, ga.a).oneMinus()).toVar();
              const ground = (mirror ? max(damp, u.ownRoom.mul(inside).mul(ga.a.oneMinus())) : damp).mul(T.step(0.6, wn0.y)).toVar();
              If(max(calm, ground).greaterThan(0), () => {
                const up = S.view(vec3(0, 1, 0)).toVar();
                const axis = ground.greaterThan(0).select(up, n0).toVar();
                const w0 = ground.greaterThan(0).select(smoothstep(0.9, 0.97, wn0.y).mul(0.8).add(0.2), float(1)).toVar();
                const acc = n0.mul(w0).toVar(), racc = vec2(gn.w, 1).toVar();
                for (const [x, y] of GRAIN) {
                  const s = gN.sample(st.add(tex.mul(vec2(x, y)))).toVar();
                  const w = smoothstep(0.85, 0.96, dot(s.xyz, axis)).mul(T.step(s.w, CUT + 0.1)).toVar();
                  acc.addAssign(s.xyz.mul(w)); racc.addAssign(vec2(s.w.mul(w), w));
                }
                const wa = S.dir(normalize(acc)).toVar();
                wet.assign(ground.mul(smoothstep(0.93, 0.975, wa.y)));
                rough.assign(max(mix(rough, racc.x.div(racc.y), wet), 0.045));
                calm.assign(max(smoothstep(0.1, 0.3, rough), wet));
                const plane = mix(wa, vec3(0, 1, 0), smoothstep(0.985, 0.998, wa.y).mul(wet)).toVar();
                const follow = shaped ? smoothstep(2, 9, d).oneMinus().mul(smoothstep(0.1, 0.16, rough).oneMinus()).mul(0.3) : 0;
                n.assign(normalize(mix(n0, S.view(plane), calm.mul(float(1).sub(follow)))));
              });

              const spread = max(rough.mul(rough).mul(0.6), wet.mul(U.rain.mul(0.008).add(0.006))).toVar();
              out.assign(vec4(0, 0, 0, min(spread.mul(0.25), WIDEST)));

              const wn = S.dir(n).toVar();
              if (!shaped) If(wet.greaterThan(0.01), () => {
                const span = d.mul(half.y).div(u.proj.y).div(max(abs(S.dir(I).y), 0.05)).toVar();
                const film = smoothstep(0.12, 0.35, rough).toVar();
                const lod = (perMetre: number): N => max(T.log2(span.mul(256 * perMetre)), 2.5);
                const b0 = nz.sample(wp.xz.mul(0.3)).level(lod(0.3)).b, b1 = nz.sample(wp.zx.mul(0.37).add(0.4)).level(lod(0.37)).b;
                const tilt = vec2(b0, b1).sub(0.5).mul(film.mul(0.03)).toVar();
                const near = smoothstep(0.02, 0.07, span).oneMinus().mul(U.rain).toVar();
                If(near.greaterThan(0.01), () => {
                  const drop = rings(wp.xz, 1.8, u.time, 0).add(rings(wp.xz.yx, 2.5, u.time.mul(1.17), 1).yx);
                  tilt.addAssign(drop.mul(near).mul(mix(0.035, 0.012, film)));
                });
                n.assign(normalize(S.view(wn.add(vec3(tilt.x, 0, tilt.y).mul(wet)))));
              });
              const R = normalize(T.reflect(I, n)).toVar(), ndv0 = saturate(dot(n, I).negate()).toVar();

              const ahead = smoothstep(0.2, 0.8, R.z).oneMinus().toVar();
              If(ahead.greaterThan(0.01).and(dot(R, n0).greaterThan(-0.05).or(wet.greaterThan(0.5))), () => {
                const o = p.add(n.mul(d.mul(0.003).add(0.01))).toVar();
                const len = R.z.greaterThan(1e-3).select(min(u.reach, o.z.negate().sub(0.15).div(max(R.z, 1e-3))), u.reach).toVar();
                const e = o.add(R.mul(max(len, 0))).toVar();
                const a = S.toUV(o).toVar(), full = S.toUV(e).sub(a).toVar();
                const roomy = vec2(full.x.greaterThan(0).select(a.x.oneMinus(), a.x), full.y.greaterThan(0).select(a.y.oneMinus(), a.y));
                const ex = roomy.div(max(abs(full), 1e-6)).toVar();
                const clip = saturate(min(ex.x, ex.y)).toVar();
                const seg = full.mul(clip).toVar();
                const w0 = float(1).div(o.z.negate()).toVar();
                const dw = float(1).div(e.z.negate()).sub(w0).mul(clip).toVar();
                const zAt = (t: N): N => float(1).div(w0.add(dw.mul(t)));
                const ext = abs(seg.div(tex));
                const span = max(ext.x, ext.y).toVar();
                const thickAt = (z: N): N => u.thick.add(z.mul(u.grow));

                const prevT = float(0).toVar(), front = float(1).toVar();
                const hitT = float(-1).toVar(), hitZ = float(0).toVar(), tries = float(0).toVar();
                const pix = float(1).div(max(span, 1)).toVar();
                const first = min(pix.mul(2.5), 0.25).toVar();
                Loop(steps, ({ i }: N) => {
                  const f = float(i).add(1).div(steps).toVar();
                  const t = min(f.mul(f.mul(0.8).add(0.2)).mul(u.reachPx).mul(pix).add(first), 1).toVar();
                  const z = zAt(t).toVar(), zs = S.dist(a.add(seg.mul(t))).toVar();
                  If(z.greaterThan(zs).and(zs.lessThan(SKY)), () => {
                    const tk = thickAt(zs).toVar();
                    If(front.greaterThan(0.5).or(z.sub(zs).lessThan(tk)), () => {
                      const lo = prevT.toVar(), hi = t.toVar(), hz = zs.toVar();
                      for (let k = 0; k < 5; k++) {
                        const m = lo.add(hi).mul(0.5).toVar(), zm = S.dist(a.add(seg.mul(m))).toVar();
                        If(zAt(m).greaterThan(zm), () => { hi.assign(m); hz.assign(zm); }).Else(() => { lo.assign(m); });
                      }
                      const behind = zAt(hi).sub(hz).toVar();
                      const next = S.dist(a.add(seg.mul(hi.add(pix.mul(2)))));
                      const slope = abs(next.sub(hz)).mul(max(hi.sub(lo).div(pix), 1).mul(0.75)).min(tk.mul(3));
                      If(behind.lessThan(thickAt(hz).add(slope)), () => {
                        hitT.assign(hi); hitZ.assign(hz);
                        T.Break();
                      });
                      tries.addAssign(1);
                      If(tries.greaterThan(3), () => { T.Break(); });
                    });
                  });
                  prevT.assign(t); front.assign(z.lessThanEqual(zs).select(float(1), float(0)));
                  If(t.greaterThanEqual(1), () => { T.Break(); });
                });

                If(hitT.greaterThanEqual(0), () => {
                  const q = a.add(seg.mul(hitT)).toVar(), qs = S.snap(q).toVar();
                  const zs = hitZ, z = zAt(hitT).toVar();
                  const hp = S.pos(q, zs).toVar(), rp = S.pos(q, z).toVar();
                  const trav = length(rp.sub(o)).toVar();
                  const hn = gN.sample(qs).xyz.toVar();
                  const edge = min(q, q.oneMinus()).toVar();
                  const graze = known(hn).select(smoothstep(-0.02, 0.05, dot(hn, normalize(hp).negate())), float(1));
                  const lift = dot(hp.sub(p), n).toVar(), px = zs.mul(tex.y).div(u.proj.y).toVar();
                  const low = trav.mul(0.05).add(px.mul(2)).toVar();
                  const own = smoothstep(0.93, 0.99, dot(hn, n)).mul(smoothstep(low.mul(0.5), low, lift).oneMinus());
                  const conf = smoothstep(0.05, 0.3, dot(hn, R)).oneMinus()
                    .mul(ahead).mul(graze).mul(own.oneMinus())
                    .mul(smoothstep(0, 0.1, edge.x)).mul(smoothstep(0, 0.12, edge.y))
                    .mul(smoothstep(u.reach.mul(0.7), u.reach, trav).oneMinus())
                    .mul(smoothstep(d.mul(0.001), d.mul(0.006).add(0.01), dot(hp.sub(p), n))).mul(T.step(zs, SKY)).toVar();

                  If(conf.greaterThan(0.001), () => {
                    const radius = min(spread.mul(trav).div(d.add(trav)).mul(u.proj.y), WIDEST).toVar();
                    const foot = max(radius.mul(mix(0.25, 0.7, ndv0)).div(half.y), 1.6);
                    const got = source.sample(q).level(min(T.log2(foot), DEEPEST)).toVar();
                    const L = got.rgb.div(max(got.a, 0.15)).toVar();

                    const R0 = T.reflect(I, n0).toVar();
                    const dir = S.dir(normalize(mix(R0, n0, T.pow4(rough)))).toVar();
                    const share = probes ? (local ? saturate(local).toVar() : float(1)) : null;
                    const E = vec3(envAt(dir, rough)).toVar();
                    if (probes) If(share.greaterThan(0), () => { E.assign(mix(E, probes(wp, dir, rough), share)); });
                    if (local) L.mulAssign(mix(1, u.lift, share.mul(inside.oneMinus())));
                    const Ed = envAt(wn0, float(1)).toVar();
                    if (vis) {
                      const v = saturate(vis(wp, wn0)).toVar();
                      E.mulAssign(mix(v.mul(0.75).add(0.25), min(v.mul(1.15), 1).mul(saturate(v.mul(1.4))), rough.oneMinus().mul(0.6)));
                      Ed.mulAssign(v.mul(0.72).add(0.28));
                    }
                    If(inside.greaterThan(0), () => {
                      E.assign(mix(E, h.room.light(S.dir(R0), wp, rough.oneMinus()), inside));
                      Ed.assign(mix(Ed, h.room.light(wn0, wp), inside));
                    });
                    const dfg = T.DFGLUT({ roughness: lit0, dotNV: saturate(dot(n0, I.negate())) }).toVar();
                    const Fd = lobe(vec3(0.04), dfg).toVar();
                    const spec = T.luminance(E.mul(mix(Fd, lobe(ga.rgb, dfg), ga.a))).toVar();
                    const diff = T.luminance(Ed.mul(ga.rgb).mul(ga.a.oneMinus()).mul(max(Fd.oneMinus(), 0)));
                    const expect = max(spec.add(diff), 1e-5).toVar();
                    const seen = gI.sample(st).toVar();

                    const owned = T.step(seen.a, 0.6);
                    const trust = max(max(smoothstep(0.3, 0.9, spec.div(expect)), u.ownRoom.mul(inside).mul(0.5)), owned);
                    const ratio = T.luminance(max(seen.rgb, 0)).div(expect).toVar();
                    E.mulAssign(seen.a.greaterThan(0.25).select(ratio.clamp(0, mix(1.15, 3, trust)), float(1)));
                    const change = L.sub(E).toVar(), blur = radius.toVar(), satin = ownedMetal(seen.a, ga.a, rough).toVar();
                    If(satin.greaterThan(0), () => {
                      const kept = ownedChange(seen.rgb, T.safeHalfFloat(color.sample(st)).rgb, mix(Fd, lobe(ga.rgb, dfg), ga.a), L, q, source, DEEPEST);
                      change.assign(mix(change, kept, satin)); blur.assign(max(radius, ownedBlur(rough).mul(satin)));
                    });
                    const sheen = ownedSheen(seen.a, ga.a).toVar();
                    If(sheen.greaterThan(0), () => { change.assign(mix(change, sheenChange(seen.rgb, ga.rgb, Fd, L, q, source, DEEPEST).mul(sheenShows(rough, wn.y)), sheen)); });
                    const modelled = u.ownRoom.mul(inside).mul(T.step(0.75, seen.a)).toVar();
                    If(modelled.greaterThan(0), () => {
                      const meanOf = (at: N): N => { const v = source.sample(at).level(DEEPEST).toVar(); return v.rgb.div(max(v.a, 0.05)); };
                      const F = mix(Fd, lobe(ga.rgb, dfg), ga.a).toVar(), kd = T.luminance(ga.rgb).mul(ga.a.oneMinus()).mul(max(Fd.g.oneMinus(), 0));
                      change.assign(mix(change, mirror(L, q, tex.x.div(tex.y), meanOf, seen.rgb, F, kd), modelled));
                    });
                    out.assign(vec4(change.mul(conf), blur));
                  });
                });
              });
            });
          });
          return out;
        })(), 0.5, true);

        const wide = target(Fn(() => {
          const sum = vec4(0).toVar();
          for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
            const v = traced.sample(uv().add(half.mul(vec2(x, y)))).toVar();
            sum.addAssign(vec4(v.rgb, T.step(-0.5, v.a)));
          }
          return sum.mul(0.25);
        })(), 0.25);

        const watched = (last: N): N => {
          const change = (at: N): N => {
            const v = traced.sample(at).level(0).toVar(), out = float(0).toVar();
            If(v.a.greaterThanEqual(0).and(dot(v.rgb, v.rgb).greaterThan(1e-8)), () => {
              const st = pick(at).toVar(), gn = gN.sample(st).level(0).toVar(), d = S.dist(st).toVar();
              const V = normalize(S.pos(st, d)).negate(), ga = gA.sample(st).level(0).toVar(), ndv = saturate(dot(gn.xyz, V)).toVar();
              const F = mix(mix(vec3(0.04), ga.rgb, ga.a), vec3(1), T.pow4(ndv.oneMinus()).mul(ndv.oneMinus()));
              const k = glossy(gn.w).mul(smoothstep(FAR * 0.65, FAR, d).oneMinus());
              const was = T.luminance(max(T.safeHalfFloat(color.sample(st).level(0)).rgb, 0)).mul(g.u.exposure).toVar();
              const now = max(was.add(T.luminance(v.rgb.mul(F)).mul(k).mul(g.u.exposure)), 0);
              const seen = (l: N): N => T.sqrt(l.div(l.add(0.5)));
              out.assign(min(abs(seen(now).sub(seen(was))), 0.5));
            });
            return out;
          };
          meter = new Meter(h, g, color, traced, last, change, [source, wide]);
          return last;
        };

        const filtered = watched(target(Fn(() => {
          const c = uv().toVar(), c0 = traced.sample(c).toVar(), res = c0.toVar();
          If(c0.a.greaterThanEqual(0), () => {
            const gn = gN.sample(pick(c)).toVar();
            const rad = c0.a.toVar();
            const near = vec3(c0.rgb).mul(2).toVar(), wsum = float(2).toVar(), rsum = c0.a.mul(2).toVar();
            const wet = (mirrorOn ? max(smoothstep(0.05, 0.5, U.wetness).mul(U.indoors.oneMinus()), u.ownRoom) : smoothstep(0.05, 0.5, U.wetness).mul(U.indoors.oneMinus())).toVar();
            const gsum = vec2(gn.w, 1).toVar();
            If(wet.greaterThan(0), () => {
              const up = S.view(vec3(0, 1, 0)).toVar();
              for (const [x, y] of GRAIN.slice(0, 6)) {
                const s = gN.sample(c.add(tex.mul(vec2(x, y)))).toVar();
                const w = smoothstep(0.85, 0.96, dot(s.xyz, up)).mul(T.step(s.w, CUT + 0.1)).toVar();
                gsum.addAssign(vec2(s.w.mul(w), w));
              }
            });
            for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const v = traced.sample(c.add(half.mul(vec2(x, y)))).toVar(), w = T.step(-0.5, v.a).toVar();
              near.addAssign(v.rgb.mul(w)); rsum.addAssign(max(v.a, 0).mul(w)); wsum.addAssign(w);
            }
            rad.assign(rsum.div(wsum));
            const sharp = mix(c0.rgb, near.div(wsum), 0.75).toVar();
            const quarter = half.y.mul(2).toVar();
            const rq = rad.div(quarter).toVar();
            If(rq.greaterThan(0.4), () => {
              const ax = gn.xy.add(vec2(1e-4, 0)).toVar(), tilt = length(ax).toVar();
              const along = ax.div(tilt).mul(vec2(1, -1)).toVar(), across = vec2(along.y.negate(), along.x);
              const grazeK = saturate(tilt).pow(4).toVar();
              const alongR = min(rad.mul(grazeK.mul(1.3).add(0.9)), WIDEST * 1.8).toVar();
              const acrossR = max(rad.mul(grazeK.mul(0.5).oneMinus()).mul(0.9), alongR.mul(0.3)).toVar();
              const aspect = vec2(tex.x.div(tex.y), 1).toVar();
              const lod = T.log2(max(max(acrossR.mul(1.1), alongR.mul(0.6)).div(quarter), 1)).min(DEEPEST).toVar();
              const acc = wide.sample(c).level(lod).toVar();
              for (const [x, y, w] of TAPS) {
                const o = across.mul(acrossR.mul(x)).add(along.mul(alongR.mul(y))).mul(aspect);
                acc.addAssign(wide.sample(c.add(o)).level(lod).mul(w));
              }
              sharp.assign(mix(sharp, acc.rgb.div(max(acc.a, 1e-3)), smoothstep(0.4, 1.6, rq)));
            });
            res.assign(vec4(sharp, gsum.x.div(gsum.y)));
          });
          return res;
        })(), 0.5, true));

        return g.layer(Fn(() => {
          const through = typeof h.shared.fogTransmittance === 'function' ? h.shared.fogTransmittance : null;
          const st = S.snap(uv()).toVar();
          const base = max(T.safeHalfFloat(color.sample(st)).rgb, 0).toVar(), res = base.toVar();
          const gn = gN.sample(st).toVar();
          If(u.shown.greaterThan(0).and(known(gn)).and(gn.w.lessThan(CUT)), () => {
            const d = S.dist(st).toVar();
            const hc = st.div(half).sub(0.5).toVar(), h0 = floor(hc).toVar(), f = hc.sub(h0).toVar();
            const sum = vec4(0).toVar(), wsum = float(0).toVar();
            const tol = d.mul(0.03).add(0.03).toVar();
            for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
              const q = h0.add(vec2(x + 0.5, y + 0.5)).mul(half).toVar();
              const v = filtered.sample(q).toVar();
              const bw = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus());
              const w = bw.mul(T.step(-0.5, v.a)).mul(max(saturate(abs(S.dist(S.snap(q.sub(tex.mul(0.5)))).sub(d)).div(tol).oneMinus()), 0.03)).toVar();
              sum.addAssign(max(v, vec4(-1e4, -1e4, -1e4, 0)).mul(w)); wsum.addAssign(w);
            }
            const both = sum.div(max(wsum, 1e-5)).toVar(), r = both.rgb;
            If(dot(r, r).greaterThan(1e-8), () => {
              const p = S.pos(st, d).toVar(), ga = gA.sample(st).toVar();
              const nrm = normalize(gn.xyz).toVar(), rough = gn.w.toVar();
              const rain = smoothstep(0.05, 0.5, U.wetness).mul(U.indoors.oneMinus()).mul(saturate(U.snow.mul(2)).oneMinus());
              const wet = (mirrorOn ? max(rain, u.ownRoom) : rain).toVar();
              If(wet.greaterThan(0), () => {
                const up = S.view(vec3(0, 1, 0)).toVar();
                const k = wet.mul(smoothstep(0.85, 0.97, dot(nrm, up))).mul(smoothstep(0.05, 0.3, ga.a).oneMinus()).toVar();
                rough.assign(mix(rough, both.a, k));
                nrm.assign(normalize(mix(nrm, up, k.mul(0.9))));
              });
              const F = brdf(ga.rgb, ga.a, max(rough, 0.045), saturate(dot(nrm, normalize(p).negate())));
              const fog = through ? saturate(through(S.world(p))) : mix(T.exp(max(length(p).sub(h.sky.u.fogStart), 0).mul(h.sky.u.fogDensity).negate()), 1, U.indoors);
              const k = glossy(rough).mul(smoothstep(FAR * 0.65, FAR, d).oneMinus()).mul(fog).mul(u.shown);
              res.assign(max(base.add(r.mul(F).mul(k)), 0));
            });
          });
          return res;
        })(), color);
      },
    };
  },
});

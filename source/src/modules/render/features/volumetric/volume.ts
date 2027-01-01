import { mayRest } from '../../budget/targets/rest.ts';
import * as THREE from 'three/webgpu';
import type { TerrainGrid } from '../../../../core/data.ts';
import type { Graph, Host } from '../../features.ts';
import { eachBit } from '../../light-bins.ts';
import { offer, passTarget, Resting } from '../../memcap/resting.ts';
import type { Shelter } from '../../shelter.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, pow, abs, fract, floor, length, texture, uv, type N } from '../../tsl.ts';
import type { AirLight } from './airlight.ts';
import { GlowLamps } from './lamps.ts';
import type { LowSun } from './lowsun.ts';
import { DawnMist } from './dawnmist.ts';
import { sunVisibility } from './shadow.ts';

export interface Budget { div: number; steps: number; range: number; mists: number; lamps: number }

const u1 = (v = 0): N => T.uniform(v);
const u3 = (): N => T.uniform(new THREE.Vector3());
const u4 = (): N => T.uniform(new THREE.Vector4());

export const makeVolumeU = () => ({
  on: u1(0),
  size: T.uniform(new THREE.Vector2(1, 1)) as N,
  far: u1(5000),
  beam: u3(), key: u3(),
  onset: u1(0),
  shaft: u4(),
  bulk: u1(0.0005), knee: u1(1), indoor: u1(0),
  mist: u3(),
  drift: T.uniform(new THREE.Vector2()) as N,
});
export type VolumeU = ReturnType<typeof makeVolumeU>;

export function heightPath(h: N, dh: N, len: N, H: N): N {
  const a = max(h, 0).toVar(), k = max(h.add(dh), 0).sub(a).div(H).clamp(-20, 40).toVar();
  const mean = abs(k).greaterThan(1e-3).select(exp(k.negate()).oneMinus().div(k), float(1));
  return len.mul(exp(a.div(H).negate())).mul(mean);
}

function bayer(cell: N): N {
  const p = cell.mod(4).toVar();
  const b = (v: N) => fract(v.x.mul(0.5).add(v.y.mul(v.y).mul(0.75)));
  return b(floor(p.mul(0.5))).mul(0.25).add(b(p.mod(2))).add(1 / 32);
}

function terrain(g: TerrainGrid | undefined, fallback: N): (xz: N) => N {
  if (!g || g.cols < 2 || g.rows < 2) return () => fallback;
  const data = new Uint16Array(g.cols * g.rows);
  for (let i = 0; i < data.length; i++) data[i] = THREE.DataUtils.toHalfFloat(g.heights[i] ?? 0);
  const tex = new THREE.DataTexture(data, g.cols, g.rows, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const map = texture(tex);
  return (xz) => map.sample(xz.sub(vec2(g.minX, g.minZ)).div(g.cell).add(0.5).div(vec2(g.cols, g.rows))).level(0).r;
}

export function makeVolume(h: Host, g: Graph, color: N, air: AirLight, u: VolumeU, q: Budget, low: LowSun | null = null) {
  const S = g.S, lamps = new GlowLamps(q.lamps, h.webgpu), K = q.div;
  const ground = terrain(h.ctx.data.terrain, u.mist.z);
  const noise = texture(h.noise);
  const passes: N[] = [];
  const pass = (name: string, body: (b: N) => N) => {
    const r = T.rtt(Fn(body)(), null, null, { resolutionScale: 1 / K, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    r.value.name = name; passes.push(r);
    return r;
  };
  const dawn = new DawnMist(h);
  const cellOf = () => floor(uv().mul(u.size)).toVar();
  const tapUV = (c: N) => c.add(0.5).div(u.size);
  const fullUV = (c: N) => min(c.mul(K).add(K / 2 + 0.5).mul(S.texel), vec2(1).sub(S.texel.mul(0.5)));
  const depthAt = (st: N) => min(S.dist(st), u.far);

  const traced = pass('env.volume', () => {
    const vis = sunVisibility(h, q.range);
    const cell = cellOf(), st = fullUV(cell).toVar();
    const z = depthAt(st).toVar();
    const isSky = T.step(u.far.mul(0.98), z).toVar();
    const ray = S.dir(S.pos(st, float(1))).toVar();
    const perZ = length(ray).toVar(), d = ray.div(perZ).toVar();
    const o = S.world(vec3(0)).toVar();
    const end = z.mul(perZ).toVar();
    const start = float(0).toVar();
    const light = vec3(0).toVar(), through = float(1).toVar();
    const open = float(1).toVar(), seen = float(1).toVar();

    If(u.indoor.greaterThan(1.5), () => {
      If(h.room.mask(o).greaterThan(0.5), () => {
        open.assign(isSky.greaterThan(0.5).select(float(1), h.room.mask(o.add(d.mul(end.sub(0.4)))).oneMinus()));
        If(open.greaterThan(0), () => {
          const lo = float(0).toVar(), hi = float(q.range).toVar();
          for (let i = 0; i < 10; i++) {
            const s = 0.5 * 1.5 ** i;
            If(hi.greaterThan(s), () => { If(h.room.mask(o.add(d.mul(s))).lessThan(0.5), () => { hi.assign(s); }).Else(() => { lo.assign(s); }); });
          }
          for (let i = 0; i < 3; i++) {
            const s = lo.add(hi).mul(0.5).toVar();
            If(h.room.mask(o.add(d.mul(s))).lessThan(0.5), () => { hi.assign(s); }).Else(() => { lo.assign(s); });
          }
          start.assign(hi);
        });
      });
    }).ElseIf(u.indoor.greaterThan(0), () => {
      open.assign(isSky.greaterThan(0.5).select(h.room.mask(o.add(d.mul(400))).oneMinus(), h.room.mask(o.add(d.mul(end.sub(0.4)))).oneMinus()));
      If(open.greaterThan(0), () => {
        const t = float(q.range).toVar();
        for (let i = 0; i < 12; i++) {
          const s = 1.5 * 1.45 ** i;
          If(t.greaterThan(s).and(h.room.mask(o.add(d.mul(s))).lessThan(0.5)), () => { t.assign(s); });
        }
        start.assign(t);
      });
    });

    const shelter: Shelter | undefined = h.shared.shelter;
    const from = shelter ? start.toVar() : start, until = shelter ? end.toVar() : end;
    if (shelter) If(shelter.frame.w.greaterThan(0), () => {
      const tip = max(end.sub(0.5), 0).toVar();
      const inside = shelter.cover(o).toVar(), roofed = shelter.cover(o.add(d.mul(tip))).mul(isSky.oneMinus()).toVar();
      If(inside.add(roofed).greaterThan(0.5), () => {
        const t = float(24).toVar();
        for (let i = 0; i < 10; i++) {
          const s = 0.8 * 1.45 ** i;
          If(t.greaterThan(s).and(tip.greaterThan(s)), () => {
            If(abs(shelter.cover(o.add(d.mul(s))).sub(inside)).greaterThan(0.5), () => { t.assign(s / 1.2); });
          });
        }
        If(inside.greaterThan(0.5), () => { from.assign(max(from, roofed.greaterThan(0.5).and(t.greaterThan(23)).select(end, t))); })
          .Else(() => { until.assign(min(end, t)); });
      });
    });

    If(open.greaterThan(0), () => {
      If(u.onset.greaterThan(0), () => {
        const c = dot(d, u.key).toVar();
        const gg = u.shaft.w, gg2 = gg.mul(gg).toVar();
        const hg = gg2.oneMinus().div(pow(max(gg2.add(1).sub(gg.mul(c).mul(2)), 1e-3), 1.5));
        const phase = mix(float(0.8), min(hg, 8), 0.6).toVar();
        const reach = min(until, q.range).toVar();
        const sum = float(0).toVar(), all = float(0).toVar();
        if (vis) {
          const at = vis(o, d);
          const j = bayer(cell).toVar();
          const place = (f: N) => f.mul(f.mul(0.8).add(0.2)).mul(q.range);
          const f = float(0).toVar();
          Loop(q.steps, () => {
            const a = place(f).toVar();
            If(a.greaterThanEqual(reach), () => { T.Break(); });
            const b = min(place(f.add(1 / q.steps)), reach).toVar();
            const a1 = max(a, from).toVar();
            const span = max(b.sub(a1), 0).toVar();
            If(span.greaterThan(0), () => {
              const t = a1.add(span.mul(j)).toVar();
              const up = max(o.y.add(d.y.mul(t)).sub(u.mist.z), 0);
              const w = span.mul(u.shaft.x).mul(exp(up.mul(u.shaft.y).add(t.mul(u.bulk)).negate()))
                .mul(smoothstep(q.range * 0.6, q.range, t).oneMinus()).mul(mix(0.35, 1, smoothstep(2, 25, t))).toVar();
              all.addAssign(w);
              sum.addAssign(w.mul(at(t, t.div(perZ))));
            });
            f.addAssign(1 / q.steps);
          });
        } else {
          const L = S.view(u.key).toVar();
          all.assign(heightPath(o.y.sub(u.mist.z), d.y.mul(reach), max(reach.sub(from), 0), float(1).div(u.shaft.y)));
          const facing = smoothstep(0.1, 0.6, L.z.negate()).toVar(), gap = float(0).toVar(), j = bayer(cell).toVar();
          If(facing.greaterThan(0), () => {
            const to = S.toUV(L.mul(100)).sub(st).toVar();
            const n = Math.round(q.steps * 0.75);
            for (let i = 0; i < n; i++) gap.addAssign(smoothstep(150, 600, S.dist(st.add(to.mul(j.add(i).div(n)).clamp(0.001, 0.999)))));
            gap.mulAssign(1 / n);
          });
          sum.assign(all.mul(mix(u.shaft.z, gap, facing)));
        }
        seen.assign(mix(1, sum.add(0.01).div(all.add(0.01)), u.onset));
        const add = u.beam.mul(low && vis ? low.phase(phase, hg, sum, all) : phase).mul(sum).mul(mix(1, 0.6, isSky)).toVar();
        light.addAssign(add.div(T.luminance(add).div(u.knee).add(1)));
        through.assign(u.shaft.z.mul(u.onset).mul(exp(max(all.sub(sum), 0).mul(-3)).oneMinus()).mul(mix(1, 0.5, isSky)).oneMinus());
      });

      If(u.mist.x.greaterThan(1e-5), () => {
        const H0 = dawn.height(u.mist.y).toVar();
        const g0 = u.mist.z, far = min(end, 160).toVar();
        const g1 = ground(o.xz.add(d.xz.mul(far))).toVar();
        const h0 = o.y.sub(g0).toVar();
        const slope = d.y.sub(g1.sub(g0).div(max(far, 1))).toVar();
        const top = H0.mul(5).toVar();
        const cross = top.sub(h0).div(abs(slope).lessThan(1e-4).select(float(1e-4), slope)).toVar();
        const ta = slope.lessThan(0).select(max(cross, from), from).toVar();
        const tb = min(slope.greaterThan(1e-4).select(cross, float(1e5)), until).toVar();
        const depth = float(0).toVar();
        If(tb.greaterThan(ta), () => {
          const cuts = [0, ...Array.from({ length: q.mists }, (_, i) => 90 * ((i + 1) / q.mists) ** 1.5)];
          const reachEnd = min(tb, 700).toVar();
          cuts.forEach((c0, i) => {
            const last = i === q.mists, a = max(ta, c0).toVar(), b = (last ? reachEnd : min(tb, cuts[i + 1])).toVar();
            If(b.greaterThan(a), () => {
              const ds = b.sub(a).toVar(), ha = h0.add(slope.mul(a));
              if (last) { depth.addAssign(heightPath(ha, slope.mul(ds), ds, H0).mul(u.mist.x)); return; }
              const mid = (c0 + cuts[i + 1]) / 2, p = o.add(d.mul(mid)).toVar();
              const xz = p.xz.add(u.drift).add(vec2(p.y, p.y.negate()).mul(1.5)).toVar(), lod = Math.max(0, Math.log2(mid * 0.06));
              let n = noise.sample(xz.div(60)).level(lod).b;
              if (q.mists > 3) n = n.mul(0.65).add(noise.sample(xz.sub(u.drift.mul(0.5)).div(30)).level(lod + 1).r.mul(0.35));
              const patch = dawn.patch(smoothstep(0.25, 0.75, n)).toVar();
              const near = i === 0 ? 0.45 : 1;
              depth.addAssign(heightPath(ha, slope.mul(ds), ds, H0.mul(mix(0.6, 1.6, patch))).mul(u.mist.x).mul(mix(0.2, 2, patch)).mul(near));
            });
          });
        });
        const raw = dawn.depth(depth.mul(exp(min(ta, 100).mul(u.bulk).mul(-0.5))), end);
        const tau = (low ? low.mist(raw, end) : raw).toVar();
        const keep = exp(tau.negate()).toVar(), veil = keep.oneMinus().toVar();
        const amb = air.sample(d).mul(mix(0.86, 1, seen));
        light.assign(light.mul(mix(1, keep, 0.5)).add(amb.add(u.beam.mul(seen).mul(low ? low.mistSun(dawn.sun(d, u.key)) : dawn.sun(d, u.key))).mul(veil)));
        through.mulAssign(keep);
      });

      const glow = vec3(0).toVar();
      const halo = (i: N) => {
        const L = lamps.P.element(i).toVar();
        const tc = dot(L.xyz, d).toVar();
        const m2 = max(dot(L.xyz, L.xyz).sub(tc.mul(tc)), 0).toVar(), R2 = L.w.mul(L.w).toVar();
        If(m2.lessThan(R2), () => {
          const half = T.sqrt(R2.sub(m2)).toVar();
          const a = max(tc.sub(half), start).toVar(), b = min(tc.add(half), end).toVar();
          If(b.greaterThan(a), () => {
            const r = T.sqrt(m2.add(0.5)).toVar();
            const I = T.atan(b.sub(tc).div(r)).sub(T.atan(a.sub(tc).div(r))).div(r).sub(b.sub(a).div(R2.add(0.5)));
            const win = m2.div(R2).oneMinus();
            const fade = exp(max(tc, 0).mul(u.bulk).mul(-0.6)).mul(win.mul(win)).mul(0.3);
            glow.addAssign(lamps.C.element(i).rgb.mul(max(I, 0).mul(fade)));
          });
        });
      };
      const tiles = lamps.tiles;
      if (tiles) eachBit(tiles.at(lamps.P, st), halo);
      else Loop(lamps.count, ({ i }: N) => halo(i));
      light.addAssign(glow.div(T.luminance(glow).mul(2).add(1)));
    });
    return vec4(light.mul(open), mix(1, through, open));
  });

  const blur = (src: N, ax: [number, number]) => pass('env.volume.blur', () => {
    const cell = cellOf(), z = depthAt(fullUV(cell)).toVar(), tol = z.mul(0.08).add(0.1).toVar();
    const sum = src.sample(tapUV(cell)).mul(1.001).toVar(), w = float(1.001).toVar();
    for (const [i, k] of [[-2, 0.5], [-1, 1], [1, 1], [2, 0.5]]) {
      const c = cell.add(vec2(ax[0] * i, ax[1] * i)).clamp(vec2(0), u.size.sub(1)).toVar();
      const wt = saturate(abs(depthAt(fullUV(c)).sub(z)).div(tol).oneMinus()).mul(k).toVar();
      sum.addAssign(src.sample(tapUV(c)).mul(wt)); w.addAssign(wt);
    }
    return sum.div(w);
  });
  const smooth = blur(blur(traced, [1, 0]), [0, 1]);

  const out = g.layer(Fn(() => {
    const st = uv(), src = g.here(color).rgb.toVar(), res = src.toVar();
    If(u.on.greaterThan(0), () => {
      const px = S.snap(st).toVar(), z = depthAt(px).toVar();
      const pos = px.div(S.texel).sub(K / 2 + 0.5).div(K).toVar();
      const c0 = floor(pos).toVar(), fr = pos.sub(c0).toVar();
      const sum = vec4(0).toVar(), w = float(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const c = c0.add(vec2(x, y)).clamp(vec2(0), u.size.sub(1)).toVar();
        const err = abs(depthAt(fullUV(c)).sub(z)).div(z.mul(0.06).add(0.05)).toVar();
        const bil = (x ? fr.x : fr.x.oneMinus()).mul(y ? fr.y : fr.y.oneMinus()).add(0.01);
        const wt = bil.mul(exp(err.mul(err).negate())).add(float(1e-4).div(err.mul(err).add(1))).toVar();
        sum.addAssign(smooth.sample(tapUV(c)).mul(wt)); w.addAssign(wt);
      }
      const v = sum.div(w).toVar();
      If(u.indoor.greaterThan(0).and(z.lessThan(u.far.mul(0.98))), () => {
        const p = S.world(S.pos(px, max(z.sub(0.3), 0)));
        const held = h.room.mask(p).toVar();
        If(u.indoor.greaterThan(1.5), () => { held.mulAssign(h.room.mask(S.world(vec3(0)))); });
        v.assign(mix(v, vec4(0, 0, 0, 1), held));
      });
      res.assign(max(src.mul(v.a).add(v.rgb), 0));
    });
    return res;
  })(), color);
  out.value.name = 'env.volume.apply';
  const rest = new Resting(passes.map(passTarget));
  offer(h.shared, rest);
  mayRest(g, smooth, passes);

  return {
    node: out, lamps,
    resize(w: number, hh: number) { u.size.value.set(Math.max(1, Math.floor(w / K)), Math.max(1, Math.floor(hh / K))); },
    enable(on: boolean, dt = 0) { rest.step(on, dt); u.on.value = on ? 1 : 0; for (const p of passes) p.autoUpdate = on; },
  };
}

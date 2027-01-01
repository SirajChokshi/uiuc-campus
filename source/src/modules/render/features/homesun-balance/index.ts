import * as THREE from 'three/webgpu';
import { drawnLater } from '../../../../core/later-passes.ts';
import type {} from '../../../homes/api.ts';
import { defineFeature, type Feature, type Graph } from '../../features.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, abs, exp, texture, uv, select, type N } from '../../tsl.ts';
import { readTag } from '../ao/tag.ts';
import { DoorPace, type HomeDoor } from '../grade/homedoor.ts';
import { GREY } from '../grade/model.ts';
import { ADAPT, INDOORS, LIFT, LOOKS, METER } from '../grade/tuning.ts';
import { ANCHOR, anchoring, dimming, RANGE, SHAPED, SKY, skyBias, spread, SUN, sunny, type HomeDaylight } from './model.ts';

const HALF = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
const COLS = 16, ROWS = 8, TAPS = 4;
const NEAR = 14;
const NAME = 'homesun-balance', L = LOOKS.indoor;
const v4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);

export default defineFeature({
  name: NAME,
  order: 97,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const { ctx } = h;
    const sun = { ...SUN }, sky = { ...SKY }, range = { ...RANGE }, hold = { ...ANCHOR }, shaped = { ...SHAPED };
    const U = v4(0, 1, 1, 1);
    const A = v4();
    const B = v4();
    const C = v4(0, 1, 1, 0);
    const D = v4();
    const F = v4(0, 1, 0, 0);
    const Q = v4();
    const W = v4(-5, -2, 1, 1);
    const G = v4(-1e6, -1e6, 1e6, 1e6);
    let boxed: unknown = null;
    const Y = v4(0, 0, 0, 0);
    const Z = v4();
    const calm: N = T.uniform(0).setGroup(T.renderGroup);
    const owed: N = T.uniform(1).setGroup(T.renderGroup), pace = new DoorPace();
    const excess = (d: N): N => T.sign(d).mul(max(abs(d).sub(calm), 0));
    let owner: object | null = null, report: HomeDaylight | null = null, heard = 0;
    let meter: ReturnType<typeof build> | null = null;
    let bias = 0, sent = 0, fade = 0, jumped = 10, fresh = 0, hurry = 0, lit0 = 0, slope = 0, held = 0;
    ctx.events.on('player:teleport', () => { jumped = 10; });

    const api = (h.shared.homesunBalance = {
      enabled: true, sun, sky, range, anchor: hold, shaped,
      report(o: object, r: HomeDaylight | null) {
        if (r) { owner = o; report = r; heard = ctx.time; } else if (o === owner) { owner = report = null; }
      },
      bias: () => sent,
      async read() {
        if (!meter) return null;
        const px = (await ctx.renderer.readRenderTargetPixelsAsync(meter.state.renderTarget, 0, 0, 1, 1)) as Uint16Array | Float32Array;
        return Array.from(px.subarray(0, 4), (v) => (px instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : v));
      },
    });

    const sunShare = (g: Graph, st: N, a: N, side: N): N => {
      const { sun: s, own } = readTag(a, saturate(side.oneMinus()).mul(T.step(h.post.refl.on, 0.01)));
      const out = float(s).mul(T.step(0.25, a)).toVar();
      If(own.lessThan(0.5).and(out.greaterThan(0)), () => {
        const d = g.S.dist(st).toVar(), p = g.S.world(g.S.pos(st, d)).toVar();
        const inside = T.step(G.xy, p.xz).mul(T.step(p.xz, G.zw)).toVar();
        out.mulAssign(smoothstep(NEAR * 0.7, NEAR, d).oneMinus().mul(inside.x.mul(inside.y)).mul(smoothstep(D.x.sub(0.6), D.x.sub(0.3), p.y)));
      });
      return out;
    };
    const falling = (y: N, alb: N): N => clamp(T.log2(max(y, 1e-4).div(clamp(T.luminance(alb), 0.06, 1))), -6, 4);

    function build(src: N, g: Graph) {
      const IB = g.buf.indirect!, AB = g.buf.albedo!, prior = INDOORS[0];
      const off = (i: number, n: number) => ((i + 0.5) / TAPS - 0.5) / n;
      const level = (v: N): N => clamp(T.log2(max(v, 2 ** METER.limits[0])), METER.limits[0], METER.limits[1]).sub(prior);
      const tiles = T.rtt(Fn(() => {
        const acc = vec4(0).toVar();
        for (let j = 0; j < TAPS; j++) for (let i = 0; i < TAPS; i++) {
          const st = g.S.snap(uv().add(vec2(off(i, COLS), off(j, ROWS)))).toVar();
          const I = IB.sample(st).toVar();
          const s = sunShare(g, st, I.a, src.sample(st).a), own = T.step(0.25, I.a).mul(T.step(I.a, 0.75)).toVar();
          const gain = mix(float(1), owed, own).toVar(), y = T.luminance(max(T.safeHalfFloat(src.sample(st)).rgb, 0)).mul(gain).toVar();
          acc.addAssign(vec4(level(y), level(y.mul(s.oneMinus())), own, falling(T.luminance(I.rgb).mul(gain), AB.sample(st).rgb).mul(own)));
        }
        return acc.div(TAPS * TAPS);
      })(), COLS, ROWS, HALF);
      tiles.value.name = `${NAME}.tiles`;
      const past = new THREE.RenderTarget(1, 1, HALF), history = texture(past.texture);

      const fx: Feature[] = (h.env as N).fx?.features ?? [], ahead = fx.slice(0, Math.max(0, fx.indexOf(self))).filter((f) => f.expose);
      const probe = ahead.length ? T.rtt(Fn(() => {
        const st = g.S.snap(uv()).toVar(), I = IB.sample(st).toVar(), out = vec2(0).toVar();
        If(I.a.greaterThan(0.25).and(I.a.lessThan(0.75)), () => {
          const c = T.safeHalfFloat(src.sample(st)).rgb.mul(g.u.exposure).toVar(), lit = vec3(c).toVar(), share = float(0).toVar();
          for (const f of ahead) f.expose!(lit, src, g, share);
          const w = saturate(share).oneMinus().toVar();
          out.assign(vec2(clamp(T.log2(max(T.luminance(lit), 1e-3).div(max(T.luminance(c), 1e-3))), -2.5, 2.5), 1).mul(w));
        });
        return vec4(out, 0, 1);
      })(), COLS * 2, ROWS * 2, HALF) : null;
      if (probe) { probe.value.name = `${NAME}.probe`; probe.autoUpdate = false; }

      const state = T.rtt(Fn(() => {
        const each = (fn: (v: N, w: N, t: N) => void) => Loop(COLS * ROWS, ({ i }: N) => {
          const k = float(i).toVar(), row = T.floor(k.add(0.5).div(COLS)).toVar();
          const st = vec2(k.sub(row.mul(COLS)).add(0.5).div(COLS), row.add(0.5).div(ROWS)).toVar();
          const t = tiles.sample(st).level(0).toVar(), d = st.sub(vec2(0.5, METER.centreY)).toVar();
          fn(t.xy, mix(METER.edge, 1, exp(T.dot(d, d).mul(-1 / METER.spread))).toVar(), t);
        });
        const acc = vec2(0).toVar(), sq = vec2(0).toVar(), sum = vec3(0).toVar(), sq2 = float(0).toVar();
        each((v, w, t) => { acc.addAssign(v.mul(w)); sq.addAssign(v.mul(v).mul(w)); sum.addAssign(vec3(w, t.zw)); sq2.addAssign(t.w.mul(t.w).div(max(t.z, 1e-3))); });
        const mid = sum.z.div(max(sum.y, 1e-3)).toVar(), wide = T.sqrt(max(sq2.div(max(sum.y, 1e-3)).sub(mid.mul(mid)), 0));
        const scale = clamp(W.z.div(max(wide, 0.2)).sub(1).div(max(C.x, 0.05)), W.w, 1.3).toVar();
        const shift = float(0).toVar(), heated = float(0).toVar();
        const shifts = (fn: (d: N, w: N, v: N) => void) => Loop(COLS * ROWS * 4, ({ i }: N) => {
          const k = float(i).toVar(), row = T.floor(k.add(0.5).div(COLS * 2)).toVar();
          const st = vec2(k.sub(row.mul(COLS * 2)).add(0.5).div(COLS * 2), row.add(0.5).div(ROWS * 2)).toVar();
          const q = probe.sample(st).level(0).xy.toVar();
          fn(q.x.div(max(q.y, 1e-3)).toVar(), q.y, tiles.sample(st).level(0).y);
        });
        if (probe) {
          const a = vec3(0).toVar();
          shifts((d, w) => a.addAssign(vec3(d, d.mul(d), 1).mul(w)));
          const n = max(a.z, 1e-3).toVar(), sure = smoothstep(0.05, 0.3, a.z.div(COLS * ROWS * 4)).toVar();
          const mu = a.x.div(n).toVar();
          shift.assign(excess(mu.mul(sure).toVar()));
          const dev = T.sqrt(max(a.y.div(n).sub(mu.mul(mu)), 0)).mul(sure);
          scale.assign(min(scale, max(Y.z, scale.sub(max(dev.sub(Y.x), 0).mul(Y.y)))));
        }
        const mean = acc.div(sum.x).toVar();
        const dev = clamp(T.sqrt(max(sq.div(sum.x).sub(mean.mul(mean)), 0)), METER.deviation[0], METER.deviation[1]).toVar();
        const kept = vec2(0).toVar(), weight = vec2(0).toVar(), bright = vec2(0).toVar();
        each((v, w, t) => {
          const b = T.exp2(clamp(v.y.sub(mean.y), -3, 3).mul(F.y)).mul(t.z).mul(w).toVar();
          bright.addAssign(vec2(v.y.mul(b), b));
          const d = v.sub(mean).toVar(), c = clamp(d, dev.mul(-METER.trim[0]), dev.mul(METER.trim[1])).toVar();
          const stray = abs(d.sub(c)).div(dev).toVar();
          const k = T.exp2(clamp(c, -2.5, 2.5).mul(METER.lean)).mul(w).div(stray.mul(stray).mul(2).add(1)).toVar();
          kept.addAssign(c.mul(k)); weight.addAssign(k);
        });
        if (probe) {
          const a = vec2(0).toVar();
          shifts((d, w, v) => { const b = T.exp2(clamp(v.sub(mean.y), -3, 3).mul(F.y)).mul(w).toVar(); a.addAssign(vec2(d.mul(b), b)); });
          const top = a.x.div(max(a.y, 1e-4)).mul(smoothstep(0.05, 0.3, sum.y.div(COLS * ROWS))).toVar();
          heated.assign(excess(top).mul(select(top.greaterThan(0), Z.x, Z.y)));
        }
        const short = mean.add(kept.div(max(weight, 1e-4))).negate().toVar();
        const beyond = max(abs(short).sub(ADAPT.calm), 0).toVar();
        const side = (p: number[]): N => mix(vec2(p[1]), vec2(p[0]), T.step(short, vec2(0)));
        const share = side(L.adapt).toVar();
        const extra = beyond.mul(beyond).div(beyond.add(ADAPT.calm)).mul(T.sign(short)).mul(max(side(L.far).sub(share), 0));
        const fix = clamp(short.mul(share).add(extra), -L.range[0], L.range[1]);
        const old = history.sample(vec2(0.5)).level(0).toVar();
        const cut = U.w.greaterThan(0.5).or(old.w.lessThan(0.5)).toVar();
        const fx = vec2(fix).toVar(), back = clamp(fx.y.sub(fx.x).mul(A.x), 0, A.y).toVar();
        const ev = float(prior).add(D.w).add(fx.x).add(back).toVar();
        const gapTo = F.x.sub(bright.x.div(max(bright.y, 1e-4)).add(ev).add(heated)).toVar();
        const moved = clamp(gapTo.mul(select(gapTo.lessThan(0), F.z, F.w)), Q.x.negate(), Q.y).add(clamp(shift.negate().mul(Z.z), 0, Z.w)).mul(smoothstep(0.05, 0.3, sum.y.div(COLS * ROWS)));
        const usual = -0.6, trust = 0.1 * COLS * ROWS;
        const goal = vec3(back, moved, sum.z.add(usual * trust).div(sum.y.add(trust)).add(min(shift, 0).mul(Y.w))).toVar();
        const gap = goal.sub(old.xyz).toVar();
        const ease = vec3(mix(vec2(U.y), vec2(U.z), T.step(gap.xy, vec2(0))), U.y);
        const stride = min(max(abs(gap).mul(ease), 1 / 512), abs(gap));
        const eased = mix(old.w.sub(1), scale, max(U.y, 0.01));
        return vec4(select(cut, goal, old.xyz.add(T.sign(gap).mul(stride))), float(select(cut, scale, eased)).add(1));
      })(), 1, 1, HALF);
      state.value.name = `${NAME}.meter`;
      const mat = new THREE.NodeMaterial();
      mat.fragmentNode = texture(state.renderTarget.texture);
      mat.depthTest = mat.depthWrite = false; mat.blending = THREE.NoBlending;
      const copy = new THREE.QuadMesh(mat), draw = state.updateBefore.bind(state), saved = {};
      const M = { tiles, state, probe, on: false, now: T.vertexStage(vec4(state.sample(vec2(0.5)).level(0))) };
      tiles.autoUpdate = state.autoUpdate = false;
      state.updateBefore = (f: N) => {
        draw(f);
        if (!M.on) return;
        const r = f.renderer, R = THREE.RendererUtils as N;
        R.resetRendererState(r, saved);
        r.setRenderTarget(past); copy.render(r);
        R.restoreRendererState(r, saved);
      };
      drawnLater([past, copy]);
      return M;
    }

    const self: Feature = {
      expose(lit, src, g, share) {
        const E = h.shared.exposure, IB = g.buf.indirect, AB = g.buf.albedo;
        if (!E || !share || !IB || !AB) return;
        const M = (meter ??= build(src, g));
        If(D.y.greaterThan(0), () => {
          const st = g.S.snap(uv()).toVar(), free = saturate(share).oneMinus().toVar(), w = U.x.mul(free).toVar();
          const m = vec4(M.now).toVar();
          const moved = m.y.mul(D.z).mul(free).toVar();
          const shown = T.log2(max(T.luminance(max(lit, 0)).mul(E.scale).div(max(g.u.exposure, 1e-3)), 1e-5)).toVar();
          If(moved.lessThan(0), () => { moved.mulAssign(mix(Q.z.oneMinus(), 1, smoothstep(W.x, W.y, shown))); });
          const gain = T.exp2(m.x.mul(w).add(moved)).toVar();
          const I = IB.sample(st).toVar();
          If(I.a.greaterThan(0.25), () => {
            const c = max(lit, 0).toVar(), y = max(T.luminance(c), 1e-5).toVar(), alb = AB.sample(st).toVar();
            const seen = T.safeHalfFloat(src.sample(st)).toVar(), s = sunShare(g, st, I.a, seen.a);
            const raw = max(seen.rgb, 0).toVar();
            const direct = min(raw.mul(s).mul(g.u.exposure), c).toVar();
            const dy = T.luminance(direct).toVar(), rest = max(y.sub(dy), 0).toVar();
            const out = vec3(c).toVar();
            const k = E.scale.mul(gain).div(max(g.u.exposure, 1e-3)).toVar();

            If(I.a.lessThan(0.75).and(C.x.greaterThan(0)), () => {
              const before = T.luminance(raw).mul(g.u.exposure).mul(s.oneMinus()).toVar();
              const ind = min(T.luminance(max(I.rgb, 0)).mul(g.u.exposure), before).toVar();
              const now = clamp(ind.add(rest.sub(before)), 0, rest).toVar();
              const d = falling(now.div(max(g.u.exposure, 1e-3)), alb.rgb).sub(m.z.add(C.w)).toVar();
              const lim = select(d.greaterThan(0), C.y, C.z).toVar();
              const stops = lim.mul(T.tanh(clamp(d.mul(C.x).mul(max(m.w.sub(1), 0)).mul(free).div(lim), -8, 8))).toVar();
              If(stops.greaterThan(0), () => { stops.mulAssign(smoothstep(0.45, 0.9, y.mul(k)).oneMinus()); })
                .Else(() => { stops.mulAssign(smoothstep(-6, -3.5, shown)); });
              const deep = float(GREY + L.liftFrom).sub(shown.add(T.log2(gain))).sub(stops).toVar();
              const knee = clamp(deep.add(LIFT.knee), 0, 2 * LIFT.knee).toVar();
              const lift = min(knee.mul(knee).mul(0.25 / LIFT.knee).add(max(deep.sub(LIFT.knee), 0)).mul(L.lift), LIFT.most);
              stops.subAssign(lift.mul(Q.w).mul(D.z).mul(free).mul(smoothstep(2, 4.5, deep).oneMinus()));
              out.addAssign(c.sub(direct).mul(now.div(max(rest, 1e-5))).mul(T.exp2(stops).sub(1)));
            });

            If(s.greaterThan(0.002).and(w.greaterThan(0)), () => {
              const a = clamp(T.luminance(alb.rgb), 0.04, 1);
              const judge = k.mul(T.pow(B.y.div(a), B.x.mul(saturate(alb.a).oneMinus())));
              const x = max(T.log2(max(y.mul(judge), 1e-5).div(A.z)), 0).toVar();
              const cut = x.sub(x.div(x.div(A.w).add(1))).mul(w).toVar();
              const least = clamp(rest.mul(B.w).div(max(dy, 1e-5)), 0.15, 1);
              const left = clamp(y.mul(T.exp2(cut.negate())).sub(rest).div(max(dy, 1e-5)), least, 1);
              const rich = max(mix(vec3(dy), direct, smoothstep(0, 1.5, cut).mul(B.z).add(1)), 0);
              out.addAssign(rich.mul(left).sub(direct));
            });
            lit.assign(max(out, 0));
          });
          lit.mulAssign(gain);
        });
      },

      preRender(f) {
        const E = h.shared.exposure;
        if (!E) return;
        const s = h.state, y = h.env.sunDirection.y, dt = Math.max(0, f.dt);
        if (report && ctx.time - heard > 1) owner = report = null;
        const here = api.enabled && s.indoors && !!report && !h.shared.herolight?.place?.() && h.shared.interior?.active?.() !== true;
        const cut = h.capture || jumped > 0;
        if (jumped > 0 && dt > 0) jumped--;
        const follow = (v: number, to: number) => (cut || f.snap || Math.abs(to - v) < 0.002 ? to : v + (to - v) * (1 - Math.exp(-dt * (s.fast ? 8 : 2))));

        const door: HomeDoor | undefined = h.shared.homeDoor, through = pace.next(door, ctx.time, here && !cut), lead = through >= 0 ? door!.ahead : 0;
        const aim = here ? skyBias(report!, y, s.weather, h.env.daylight?.level ?? 1, ctx.services.homes?.lampsOn !== false, sky) : 0;
        bias = through >= 0 ? bias + (aim - bias) * through : follow(bias, aim);
        if (bias !== sent && (Math.abs(bias - sent) > 0.003 || bias === 0 || cut)) E.bias(NAME, (sent = bias));

        if (!meter) return;
        const sunNow = here ? sunny(y, s.weather) : 0, slopeNow = here ? spread(report!, y, dimming(y, s.weather, sky), range) : 0;
        const heldNow = here ? anchoring(report!, y, dimming(y, s.weather, sky)) : 0;
        const want = sunNow > 0 || slopeNow > 0 || heldNow > 0 ? 1 : 0;
        if (want) { lit0 = fade > 0 ? follow(lit0, sunNow) : sunNow; slope = fade > 0 ? follow(slope, slopeNow) : slopeNow; held = fade > 0 ? follow(held, heldNow) : heldNow; }
        fade = cut ? want : fade + THREE.MathUtils.clamp(want - fade, -dt / 0.8, dt / 0.8);
        owed.value = 2 ** lead;
        const on = fade > 0, e = fade * fade * (3 - 2 * fade);
        if (cut || f.snap) fresh = ADAPT.settle;
        if (on !== meter.on) { meter.on = meter.tiles.autoUpdate = meter.state.autoUpdate = on; if (meter.probe) meter.probe.autoUpdate = on; fresh = ADAPT.settle; }
        hurry = s.fast ? 1 : hurry * Math.exp(-dt * 2);
        const k = dt * (1 + (ADAPT.hurry - 1) * hurry);
        U.value.set(on ? e * lit0 : 0, 1 - Math.exp(-k * ADAPT.toDark), 1 - Math.exp(-k * ADAPT.toLight), fresh > 0 ? 1 : 0);
        if (through >= 0) U.value.y = U.value.z = Math.max(through, 1 - Math.exp(-k * 8));
        if (on) fresh -= dt;
        A.value.set(sun.keep, sun.most, sun.knee, sun.room);
        B.value.set(sun.texture, sun.albedo, sun.vivid, sun.least);
        C.value.set(on ? e * slope : 0, range.up, range.down, range.pivot - lead);
        D.value.set(ctx.services.interiors?.floor?.floorY ?? D.value.x, on ? 1 : 0, on ? e * held : 0, through >= 0 ? door!.settled() : Math.log2(E.nominal()));
        F.value.set(hold.top + sent, hold.lean, hold.close, hold.open);
        Q.value.set(hold.most, hold.rise, hold.spare, hold.unlift);
        W.value.set(hold.from, hold.to, range.aim, range.least);
        calm.value = shaped.calm;
        Y.value.set(shaped.allow, shaped.yield, shaped.floor, shaped.follow);
        Z.value.set(shaped.heat, shaped.cool, shaped.lift, shaped.liftMost);
        const ring = s.building?.polygon?.[0];
        if (on && ring !== boxed) {
          boxed = ring;
          G.value.set(ring ? Infinity : -1e6, ring ? Infinity : -1e6, ring ? -Infinity : 1e6, ring ? -Infinity : 1e6);
          for (const [x, z] of ring ?? []) G.value.set(Math.min(G.value.x, x), Math.min(G.value.y, z), Math.max(G.value.z, x), Math.max(G.value.w, z));
        }
      },
    };
    return self;
  },
});

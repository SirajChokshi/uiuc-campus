import * as THREE from 'three/webgpu';
import type { WindowView } from '../../api.ts';
import { rim } from './rim.ts';
import { body, isPerson } from './body.ts';
import { defineFeature, type Graph } from '../../features.ts';
import { viewTone } from './tone.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, abs, texture, uv, select, u3, type N } from '../../tsl.ts';
import { hallWindows } from './hall.ts';
import { ease, eased, frameOf, painting as paintSteps, REACH, SIZE, VIEW } from './model.ts';
import { byDusk, dimming } from './sky.ts';

const HALF = { type: THREE.HalfFloatType, depthBuffer: false };
const COLS = 32, ROWS = 20, TAPS = 4, SAMPLES = COLS * ROWS * TAPS * TAPS;
const FAR = 400;
const SIGHT = [0.6, 1.2, 2, 3.5, 6, 11];
const v4 = (x: number, y: number, z: number, w: number): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
const share = (s: number) => Math.min(1, Math.max(0, s));

export default defineFeature({
  name: 'windowview',
  order: 95,
  on: ['low', 'medium', 'high', 'ultra'],
  create(h) {
    const edge = rim(), data = edge.data, tex = edge.tex;
    tex.name = 'windowview.rooms'; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    const mask = edge.mask;
    const U = v4(0, 0, 1, 1);
    const frame = v4(0, 0, 1, 1);
    const tone = viewTone();
    const low: N = u3(1e5, 1e5, 1e5), high: N = u3(-1e5, -1e5, -1e5);
    const cache = new WeakMap<WindowView, { data: Uint8Array; b: ReturnType<typeof frameOf>; y: number[] }>();
    let asked: WindowView | null = null, scale = 1, shown: WindowView | null = null;
    const figure = body();
    let t = 0, fresh = 1, jumped = 0, meter: { tiles: N; state: N; on: boolean } | null = null;
    h.ctx.events.on('player:teleport', () => { jumped = 10; });
    const hour = () => byDusk(h.env.sunDirection.y) * share(scale);
    h.shared.windowView = {
      show(view: WindowView | null, s: number) {
        asked = view; if (view) scale = s;
        return h.capture || jumped > 0 ? (view ? hour() : 0) : eased(t) * hour();
      },
      ahead(view: WindowView) {
        if (!cache.has(view)) {
          let it = begun.get(view);
          if (!it) begun.set(view, (it = painting(view)));
          const end = performance.now() + 3;
          do if (it.next().done) { begun.delete(view); break; } while (performance.now() < end);
          return true;
        }
        return edge.ahead(view);
      },
      async read() {
        if (!meter) return null;
        const px = (await h.ctx.renderer.readRenderTargetPixelsAsync(meter.state.renderTarget, 0, 0, 1, 1)) as Uint16Array | Float32Array;
        return Array.from(px, (v) => (px instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : v));
      },
    };

    function* painting(v: WindowView) {
      const spans = [v, ...(v.near ?? [])].slice(0, 3), b = frameOf(spans.flatMap((s) => s.rooms)), d = new Uint8Array(data.length);
      for (let i = 0; i < spans.length; i++) yield* paintSteps(d, b, spans[i].rooms, i);
      if (!cache.has(v)) cache.set(v, { data: d, b, y: [0, 1, 2].flatMap((i) => (spans[i] ? [spans[i].bottom, spans[i].top] : [1e5, -1e5])) });
      return cache.get(v)!;
    }
    const begun = new WeakMap<WindowView, Generator<void, unknown>>();
    function load(v: WindowView) {
      let m = cache.get(v);
      if (!m) { const it = begun.get(v) ?? painting(v); for (;;) { const r = it.next(); if (r.done) { m = r.value as NonNullable<typeof m>; break; } } }
      data.set(m.data); tex.needsUpdate = true; edge.load(v);
      frame.value.set(m.b.minX, m.b.minZ, 1 / (m.b.maxX - m.b.minX), 1 / (m.b.maxZ - m.b.minZ));
      low.value.set(m.y[0], m.y[2], m.y[4]); high.value.set(m.y[1], m.y[3], m.y[5]);
      shown = v;
    }

    const clearOf = (p: N): N => {
      const band = T.step(low.sub(0.3), vec3(p.y)).mul(T.step(vec3(p.y), high.add(0.3)));
      const m = mask.sample(p.xz.sub(frame.xy).mul(frame.zw)).level(0).rgb.mul(band).toVar();
      return max(m.x, max(m.y, m.z)).mul(-REACH).add(REACH).toVar();
    };

    const across = (g: Graph, st: N, v: N, p: N, away: N, taps: number[]): N => {
      const eye = g.S.world(vec3(0)).toVar(), back = eye.sub(p).toVar(), far = max(T.length(back), 1e-3).toVar();
      const air = float(0).toVar();
      for (const s of taps) air.assign(max(air, clearOf(p.add(back.mul(min(far, s).div(far))).toVar())));
      const seen = smoothstep(0.4, 0.7, air).toVar();

      If(air.greaterThan(away.add(0.05)).and(seen.lessThan(1)), () => {
        const n = g.S.dir(g.S.normal(st, v)).toVar();
        const front = clearOf(vec3(p.x.add(n.x.mul(1.2)), p.y, p.z.add(n.z.mul(1.2))).toVar());
        seen.assign(max(seen, smoothstep(0.6, 0.9, front).mul(smoothstep(0.05, 0.15, air.sub(away)))));
      });
      If(seen.greaterThan(0), () => { seen.mulAssign(smoothstep(0.1, 0.3, clearOf(eye)).oneMinus()); });
      return seen;
    };

    const outside = (g: Graph, st: N, taps = SIGHT): N => {
      const out = float(1).toVar(), d = g.S.dist(st).toVar();
      If(d.lessThan(FAR), () => {
        const v = g.S.pos(st, d).toVar(), p = g.S.world(v).toVar(), G = g.buf.indirect;
        const away = clearOf(p);
        if (G) {
          const a = G.sample(st).a.toVar();

          const slack = mix(mix(float(0.4), float(1.3), T.step(0.25, a)), float(0.12), T.step(0.75, a)).toVar();
          out.assign(smoothstep(slack, slack.add(0.15), away));
          If(out.lessThan(1).and(a.lessThan(0.25).or(a.greaterThan(0.75))), () => { out.assign(max(out, across(g, st, v, p, away, taps))); });
        } else out.assign(smoothstep(0.4, 0.6, away));
      });
      return out;
    };

    const level = (c: N): N => T.log2(clamp(T.luminance(c), 1 / 1024, 8));

    function build(src: N, g: Graph) {
      const off = (i: number, n: number) => ((i + 0.5) / TAPS - 0.5) / n;
      const tiles = T.rtt(halls.tiles(src, g, () => {
        const acc = vec2(0).toVar();
        for (let j = 0; j < TAPS; j++) for (let i = 0; i < TAPS; i++) {
          const st = g.S.snap(uv().add(vec2(off(i, COLS), off(j, ROWS)))).toVar();
          acc.addAssign(vec2(clamp(level(T.safeHalfFloat(src.sample(st)).rgb.mul(g.u.exposure)), -8, 1).sub(VIEW.prior), 1).mul(outside(g, st, [1.5, 5])));
        }
        return vec4(acc.div(TAPS * TAPS), 0, 1);
      }), COLS, ROWS, { ...HALF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      tiles.value.name = 'windowview.tiles';
      const past = new THREE.RenderTarget(1, 1, HALF), history = texture(past.texture);
      const state = T.rtt(halls.state(g, tiles, () => {
        const acc = vec3(0).toVar();
        Loop(COLS * ROWS, ({ i }: N) => {
          const k = float(i).toVar(), row = T.floor(k.add(0.5).div(COLS)).toVar();
          const v = tiles.sample(vec2(k.sub(row.mul(COLS)).add(0.5).div(COLS), row.add(0.5).div(ROWS))).level(0).xy.toVar();
          acc.addAssign(vec3(v.mul(T.exp2(clamp(v.x.div(max(v.y, 1e-3)), -2, 2).mul(0.15))), v.y));
        });
        const seen = acc.x.div(max(acc.y, 1e-4)).toVar(), cover = acc.z.div(COLS * ROWS).toVar();
        const trust = smoothstep(6 / SAMPLES, 20 / SAMPLES, cover).toVar();
        const goal = clamp(seen.mul(VIEW.adapt), VIEW.range[0], VIEW.range[1]).add(VIEW.prior).toVar();
        const old = history.x.toVar(), gap = goal.sub(old).toVar();
        const stride = min(max(abs(gap).mul(U.z), 1 / 256), abs(gap)).mul(trust);
        const now = select(U.w.greaterThan(0.5), mix(float(VIEW.prior), goal, trust), old.add(T.sign(gap).mul(stride)));
        return vec4(now, seen.add(VIEW.prior), cover, 1);
      }), 1, 1, HALF);
      state.value.name = 'windowview.meter';
      const mat = new THREE.NodeMaterial();
      mat.fragmentNode = vec4(texture(state.renderTarget.texture).rgb, 1);
      mat.depthTest = mat.depthWrite = false; mat.blending = THREE.NoBlending;
      const copy = new THREE.QuadMesh(mat), draw = state.updateBefore.bind(state), saved = {};
      const M = { tiles, state, on: false };
      let copied = false;
      tiles.autoUpdate = state.autoUpdate = false;
      state.updateBefore = (f: N) => {
        draw(f);
        if (!M.on && copied) return;
        copied = true;
        const r = f.renderer, R = THREE.RendererUtils as N;
        R.resetRendererState(r, saved);
        r.setRenderTarget(past); copy.render(r);
        R.restoreRendererState(r, saved);
      };
      return M;
    }

    const halls = hallWindows(h, { data, tex, mask }, () => !!asked || t > 0);
    return {
      surface(b) { if (isPerson(b)) b.context.envMover = true; },
      expose(lit, src, g, share) {
        const M = (meter ??= build(src, g));
        halls.expose(lit, g, M);
        If(U.x.greaterThan(0), () => {
          const st = g.S.snap(uv()).toVar(), w = figure.even(g, st, edge.widen(g, st, outside(g, st)));
          If(w.greaterThan(0), () => {
            const x = level(lit).toVar(), mean = M.state.sample(vec2(0.5, 0.5)).level(0).x.toVar();
            const n = vec2((mean.sub(VIEW.prior)).mul(0.3), 0.3).toVar();
            for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) n.addAssign(M.tiles.sample(st.add(vec2((i * 0.75) / COLS, (j * 0.75) / ROWS))).level(0).xy);
            const base = n.x.div(n.y).add(VIEW.prior).toVar();
            const goal = float(Math.log2(VIEW.key)).add(U.y).add(base.sub(mean).mul(VIEW.broad)).add(x.sub(base).mul(VIEW.fine));
            const stops = clamp(goal.sub(x), 0, max(U.y, 0).add(VIEW.most)).mul(w).mul(U.x).toVar();
            lit.mulAssign(T.exp2(stops));
            share?.assign(max(share, w.mul(U.x)));
            const rel = base.sub(mean).mul(VIEW.broad).add(x.sub(base).mul(VIEW.fine)).toVar();
            lit.assign(tone.apply(lit, x, stops, rel, U.y, w.mul(U.x).toVar()));
          });
        });
      },
      preRender(f) {
        const lent = halls.preRender(f);
        if (!meter) return;
        if (lent) { t = 0; U.value.x = 0; meter.on = meter.tiles.autoUpdate = meter.state.autoUpdate = false; return; }
        const want = asked && scale > 0 ? 1 : 0, dt = Math.max(0, f.dt);
        if (want && asked !== shown) { if (t === 0) fresh = 0.3; load(asked!); }
        const cut = h.capture || jumped > 0;
        if (jumped > 0 && f.dt > 0) jumped--;
        t = cut ? want : ease(t, want, dt);
        if (cut) fresh = 0.3;
        if (t > 0) tone.set(h.state.skyLight);
        const on = t > 0 && hour() > 0;
        if (on !== meter.on) { meter.on = meter.tiles.autoUpdate = meter.state.autoUpdate = on; fresh = 0.3; }
        U.value.set(on ? eased(t) * hour() : 0, Math.max(0, Math.min(2, scale) - 1) * VIEW.boost + dimming(h.env.sunDirection.y, h.state.weather), 1 - Math.exp(-dt * 2.5), fresh > 0 ? 1 : 0);
        if (on) fresh -= dt;
        if (on) figure.follow(shown, h.ctx.services.player?.character?.object);
      },
    };
  },
});

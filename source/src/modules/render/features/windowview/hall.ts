import * as THREE from 'three/webgpu';
import type { AuthoredSurvey } from '../../../interiors/api.ts';
import type { Frame, Graph, Host } from '../../features.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, abs, texture, uv, select, uf, u3, type N } from '../../tsl.ts';
import { HALL, hallView, plainGlass } from './authored.ts';
import { PREVIEW_EV } from '../grade/authored.ts';
import { Loan } from './lend.ts';
import { ease, eased, frameOf, paint, REACH, SIZE } from './model.ts';
import { byDusk, dimming } from './sky.ts';
import { doorCarry } from '../../hillclimb/walkin-light-carry.ts';
import { deepen } from '../../hillclimb/walkin-light-mask.ts';

const HALF = { type: THREE.HalfFloatType, depthBuffer: false };
const COLS = 32, ROWS = 20, TAPS = 3, SAMPLES = COLS * ROWS * TAPS * TAPS;
const FAR = 400;
const v4 = (x: number, y: number, z: number, w: number): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);

interface Mask { data: Uint8Array; b: ReturnType<typeof frameOf>; y: number[]; grain: number; strength: number }
type Mat = THREE.MeshStandardMaterial;
export interface LentMask { data: Uint8Array; tex: THREE.Texture; mask: { sample(at: N): N } }
export interface LentMeter { tiles: N; state: N }

export function hallWindows(h: Host, { data, tex, mask }: LentMask, busy: () => boolean = () => false) {
  const loan = new Loan(data);
  const U = v4(0, 0, 1, 1);
  const frame = v4(0, 0, 1, 1), grain: N = uf(0);
  const low: N = u3(1e5, 1e5, 1e5), high: N = u3(-1e5, -1e5, -1e5);
  const cache = new WeakMap<AuthoredSurvey, Map<number, Mask | null>>();
  const glass = new Map<THREE.Material, number>();
  let place: AuthoredSurvey | null = null, storey = NaN, want: Mask | null = null, shown: Mask | null = null;
  let t = 0, fresh = 0, jumped = 0, clear = 0, meter: ReturnType<typeof build> | null = null;
  let carry: ReturnType<typeof doorCarry> = null, carried = false, lit0 = false;
  h.ctx.events.on('player:teleport', () => { jumped = 10; });

  function scan(id: string) {
    let own = 0, all = 0;
    h.ctx.scene.children.find((o) => o.name === `authored:${id}`)?.traverse((o) => {
      const m = (o as THREE.Mesh).material as Mat | undefined;
      if (!(o as THREE.Mesh).isMesh || !m || Array.isArray(m) || !m.visible || !m.colorWrite) return;
      if (m.transparent) { if (m.userData.ownLight === true && !o.userData.glazing && plainGlass(m) && !glass.has(m)) glass.set(m, m.opacity); return; }
      all++;
      if (m.userData.ownLight === true || m.lightMap) own++;
    });
    return all > 0 && own * 2 >= all;
  }
  function uncover(k: number) {
    if (k === clear) return;
    clear = k;
    for (const [m, a] of glass) m.opacity = a * (1 + (HALL.glass - 1) * k);
  }

  function find(s: AuthoredSurvey, level: number) {
    uncover(0); glass.clear();
    if (!scan(s.id)) return null;
    let per = cache.get(s);
    if (!per) cache.set(s, (per = new Map()));
    const had = per.get(level);
    if (had !== undefined) return had;
    const v = hallView(s, h.ctx.assets.get(s.id)?.extra?.interior, level);
    let m: Mask | null = null;
    if (v) m = outline(s, level);
    per.set(level, m);
    return m;
  }

  const bare = new WeakMap<AuthoredSurvey, Map<number, Mask | null>>();
  function outline(s: AuthoredSurvey, level: number) {
    const had = cache.get(s)?.get(level);
    if (had) return had;
    let per = bare.get(s);
    if (!per) bare.set(s, (per = new Map()));
    let m = per.get(level);
    if (m === undefined) {
      const v = hallView(s, h.ctx.assets.get(s.id)?.extra?.interior, level) ?? hallView(s, { look: { windowView: 1 } }, level);
      m = v ? maskOf(v) : null;
      per.set(level, m);
    }
    return m;
  }
  function maskOf(v: NonNullable<ReturnType<typeof hallView>>): Mask {
    const b = frameOf(v.bands.flatMap((q) => q.rooms)), d = new Uint8Array(SIZE * SIZE * 4);
    v.bands.forEach((q, i) => paint(d, b, q.rooms, i));
    return { data: d, b, strength: v.strength, grain: Math.min(0.25, Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / SIZE / 2), y: [0, 1, 2].flatMap((i) => (v.bands[i] ? [v.bands[i].bottom, v.bands[i].top] : [1e5, -1e5])) };
  }

  function load(m: Mask) {
    frame.value.set(m.b.minX, m.b.minZ, 1 / (m.b.maxX - m.b.minX), 1 / (m.b.maxZ - m.b.minZ));
    low.value.set(m.y[0], m.y[2], m.y[4]); high.value.set(m.y[1], m.y[3], m.y[5]);
    grain.value = m.grain;
    shown = m;
  }

  const outside = (g: Graph, st: N): N => {
    const out = float(0).toVar(), a = g.buf.indirect!.sample(st).a.toVar();
    If(a.lessThan(0.25).or(a.greaterThan(0.75)), () => {
      const d = g.S.dist(st).toVar();
      out.assign(1);
      If(d.lessThan(FAR), () => {
        const p = g.S.world(g.S.pos(st, d)).toVar();
        const band = T.step(low.sub(0.5), vec3(p.y)).mul(T.step(vec3(p.y), high.add(0.5)));
        const m = mask.sample(p.xz.sub(frame.xy).mul(frame.zw)).level(0).rgb.mul(band).toVar();
        const away = max(m.x, max(m.y, m.z)).mul(-REACH).add(REACH);
        const slack = mix(float(0.6), float(0.15), T.step(0.75, a)).add(grain).toVar();
        out.assign(smoothstep(slack, slack.add(0.3), away));
      });
    });
    return out;
  };

  const within = (C: NonNullable<typeof carry>, g: Graph, st: N): N => {
    const m = float(0).toVar(), d = g.S.dist(st).toVar();
    If(d.lessThan(FAR), () => {
      const a = g.buf.indirect!.sample(st).a.toVar(), p = g.S.world(g.S.pos(st, d)).toVar();
      const band = T.step(low.sub(0.5), vec3(p.y)).mul(T.step(vec3(p.y), high.add(0.5)));
      const q = mask.sample(p.xz.sub(frame.xy).mul(frame.zw)).level(0).toVar(), v = q.rgb.mul(band).toVar();
      const away = max(v.x, max(v.y, v.z)).mul(-REACH).add(REACH).toVar();
      m.assign(C.rooms.member(a, p, away, q.a.mul(band.x), grain));
    });
    return m;
  };
  const deep = new WeakSet<Mask>();

  const level = (c: N): N => T.log2(clamp(T.luminance(c), 1 / 1024, 8));

  const graded = (g: Graph): N => (h.shared.exposure?.ev ? (h.shared.exposure.ev as N).sub(PREVIEW_EV).sub(T.log2(g.u.exposure)) : float(0));

  const past = new THREE.RenderTarget(1, 1, HALF), history = texture(past.texture);

  const either = (mine: () => N, home: () => N): N => Fn(() => {
    const out = vec4(0).toVar();
    If(carry ? U.x.add(carry.u.x).greaterThan(0) : U.x.greaterThan(0), () => { out.assign(mine()); }).Else(() => { out.assign(home()); });
    return out;
  })();

  function gauge(src: N, g: Graph): N {
    const off = (i: number, n: number) => ((i + 0.5) / TAPS - 0.5) / n;
    const acc = vec4(0).toVar(), gain = g.u.exposure.mul(T.exp2(carry ? carry.gauge(graded(g)) : graded(g))).toVar();
    for (let j = 0; j < TAPS; j++) for (let i = 0; i < TAPS; i++) {
      const st = g.S.snap(uv().add(vec2(off(i, COLS), off(j, ROWS)))).toVar();
      const l = level(T.safeHalfFloat(src.sample(st)).rgb.mul(gain)).toVar(), w = outside(g, st);
      acc.addAssign(vec4(vec2(clamp(l, -7, 1).sub(HALL.prior), 1).mul(w), vec2(clamp(l, -6.5, -0.5).sub(HALL.room), 1).mul(w.oneMinus())));
    }
    return acc.div(TAPS * TAPS);
  }

  function settle(tiles: N): N {
    const acc = vec4(0).toVar();
    Loop(COLS * ROWS, ({ i }: N) => {
      const k = float(i).toVar(), row = T.floor(k.add(0.5).div(COLS)).toVar();
      acc.addAssign(tiles.sample(vec2(k.sub(row.mul(COLS)).add(0.5).div(COLS), row.add(0.5).div(ROWS))).level(0));
    });
    const seen = acc.x.div(max(acc.y, 1e-4)).toVar(), cover = acc.y.div(COLS * ROWS).toVar(), inside = acc.z.div(max(acc.w, 1e-4)).toVar();
    const old = (carry ? history : history.xy).toVar();
    const follow = (goal: N, was: N, trust: N, rest: number, pace: number) => {
      const gap = goal.sub(was).toVar();
      const stride = min(max(abs(gap).mul(U.z).mul(pace), 1 / 256), abs(gap)).mul(trust);
      return select(U.w.greaterThan(0.5), mix(float(rest), goal, trust), was.add(T.sign(gap).mul(stride)));
    };
    const mean = follow(clamp(seen.mul(HALL.adapt), HALL.range[0], HALL.range[1]).add(HALL.prior).toVar(), old.x, smoothstep(4 / SAMPLES, 16 / SAMPLES, cover).toVar(), HALL.prior, 1);
    const sway = clamp(inside.mul(HALL.follow), HALL.sway[0], HALL.sway[1]).sub(smoothstep(0.2, 0.7, cover).mul(HALL.wide)).toVar();
    const shift = follow(sway, old.y, smoothstep(0.15, 0.4, acc.w.div(COLS * ROWS)).toVar(), 0, 0.3);
    if (carry) return vec4(mean, shift, carry.settle(acc, old.zw, vec2(seen.add(HALL.prior), cover), COLS * ROWS, HALL.prior, HALL.room));
    return vec4(mean, shift, seen.add(HALL.prior), cover);
  }

  function build({ tiles, state }: LentMeter) {
    const mat = new THREE.NodeMaterial();
    mat.fragmentNode = carry ? vec4(texture(state.renderTarget.texture)) : vec4(texture(state.renderTarget.texture).rgb, 1);
    mat.depthTest = mat.depthWrite = false; mat.blending = THREE.NoBlending;
    const copy = new THREE.QuadMesh(mat), draw = state.updateBefore.bind(state), saved = {};
    const M = { tiles, state, on: false };
    state.updateBefore = (f: N) => {
      if (!M.on) { draw(f); return; }
      tiles.textureNeedsUpdate = state.textureNeedsUpdate = true;
      tiles.updateBefore(f);
      draw(f);
      const r = f.renderer, R = THREE.RendererUtils as N;
      R.resetRendererState(r, saved);
      r.setRenderTarget(past); copy.render(r);
      R.restoreRendererState(r, saved);
    };
    return M;
  }

  const sealed = () => (h.ctx.renderer.drawingPipeline as unknown as { floor?: () => { rooms?: { kind?: string }[] } | null | undefined } | undefined)?.floor?.()?.rooms?.[0]?.kind === 'sealed';

  return {
    tiles: (src: N, g: Graph, home: () => N): N => { if (!g.buf.indirect) return Fn(home)(); carry = doorCarry(h); return either(() => gauge(src, g), home); },
    state: (g: Graph, tiles: N, home: () => N): N => (g.buf.indirect ? either(() => settle(tiles), home) : Fn(home)()),
    expose(lit: N, g: Graph, lent: LentMeter) {
      if (!g.buf.indirect) return;
      const M = (meter ??= build(lent));
      if (carry) carry.past = history.zw;
      if (carry) h.shared.walkinHall = { has: (s: AuthoredSurvey, l: number) => (h.state.indoors || !busy()) && !!outline(s, l) };
      h.shared.hallView = {
        async read() {
          const px = (await h.ctx.renderer.readRenderTargetPixelsAsync(M.state.renderTarget, 0, 0, 1, 1)) as Uint16Array | Float32Array;
          return Array.from(px, (v) => (px instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : v));
        },
      };
      const C = carry;
      If(U.x.greaterThan(0), () => {
        const st = g.S.snap(uv()).toVar(), w = outside(g, st);
        If(w.greaterThan(0), () => {
          const x = level(lit).add(graded(g)).toVar(), now = M.state.sample(vec2(0.5, 0.5)).level(0).xy.toVar();
          if (C) If(C.u.x.greaterThan(0.5), () => { x.addAssign(C.ahead()); });
          const n = vec2(now.x.sub(HALL.prior).mul(0.3), 0.3).toVar();
          for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) n.addAssign(M.tiles.sample(st.add(vec2((i * 0.75) / COLS, (j * 0.75) / ROWS))).level(0).xy);
          const base = n.x.div(n.y).add(HALL.prior).toVar();
          const goal = float(HALL.key).add(U.y).add(now.y).add(base.sub(now.x).mul(HALL.broad)).add(x.sub(base).mul(HALL.fine));
          const stops = clamp(goal.sub(x), 0, max(U.y, 0).add(HALL.most)).mul(w).mul(U.x).toVar();
          lit.mulAssign(T.exp2(stops));
          lit.assign(max(mix(vec3(T.luminance(lit)), lit, smoothstep(0, 1.5, stops).mul(HALL.vivid).add(1)), 0));
        });
      });
      if (C) If(C.u.x.greaterThan(0.5), () => { const st = g.S.snap(uv()).toVar(); C.apply(lit, lit.div(max(g.u.exposure, 1e-3)).toVar(), M.state.sample(vec2(0.5, 0.5)).level(0).zw.toVar(), () => within(C, g, st), () => outside(g, st)); });
    },
    preRender(f: Frame): boolean {
      if (!meter) return false;
      const dt = Math.max(0, f.dt), I = h.ctx.services.interiors, at = h.state.indoors ? I?.inside : null;
      const s = at ? I.authoredSurvey : null, here = s?.inside ? s : null;
      const walk = h.shared.walkinLight, cut = !walk && (h.capture || jumped > 0 || !here || here !== place);
      if (jumped > 0 && dt > 0) jumped--;
      if ((here !== place && (here || !walk)) || (at && here && at.level !== storey)) {
        place = here; storey = at?.level ?? NaN;
        if (here) want = find(here, storey);
        else { want = null; uncover(0); glass.clear(); }
        if (want && want !== shown) load(want);
      }
      const C = carry?.on ? carry : null, held = C ? outline(C.survey!, C.level) : null;
      if (carried && !held) { carried = false; if (!lit0) { meter.on = false; t = 0; if (loan.release()) tex.needsUpdate = true; } }
      if (!held && !here && !meter.on && U.value.x === 0) { t = 0; return false; }
      const goal = want && !sealed() ? 1 : 0;
      t = walk ? (goal ? walk.t : 0) : cut ? goal : ease(t, goal, dt);
      if (cut) fresh = 0.3;
      const k = (held ? want ?? held : shown)?.strength ?? 1, share = byDusk(h.env.sunDirection.y) * Math.min(1, k), on = t > 0 && share > 0;
      if (held) {
        const m = on && want ? want : held;
        if (!deep.has(m)) { deep.add(m); deepen(m.data, SIZE, m.b.maxX - m.b.minX, m.b.maxZ - m.b.minZ); if (loan.release()) tex.needsUpdate = true; }
        if (shown !== m) load(m);
        if (loan.take(m.data)) tex.needsUpdate = true;
        if (on && !lit0) fresh = 0.3;
        meter.on = carried = true; lit0 = on;
        const now = on ? eased(t) * share : 0;
        uncover(now);
        const kept = on ? Math.min(eased(t), C!.deep) * share : 0;
        U.value.set(kept, Math.max(0, k - 1) * HALL.boost + dimming(h.env.sunDirection.y, h.state.weather, HALL.sky), 1 - Math.exp(-dt * 2), fresh > 0 ? 1 : 0);
        if (on) fresh -= dt;
        return true;
      }
      if (carry && want && shown !== want) load(want);
      if (on ? loan.take(shown!.data) : loan.release()) tex.needsUpdate = true;
      if (on !== meter.on) { meter.on = on; fresh = 0.3; }
      lit0 = on;
      const now = on ? eased(t) * share : 0;
      U.value.set(now, Math.max(0, k - 1) * HALL.boost + dimming(h.env.sunDirection.y, h.state.weather, HALL.sky), 1 - Math.exp(-dt * 2), fresh > 0 ? 1 : 0);
      uncover(now);
      if (on) fresh -= dt;
      return on;
    },
  };
}

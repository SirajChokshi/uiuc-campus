import * as THREE from 'three/webgpu';
import type { Host } from '../../features.ts';
import type { Screen } from '../../screen.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, clamp, smoothstep, saturate, dot, sin, cos, normalize, abs, uv, uf, type N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { MOVER } from '../ao/tag.ts';
import { LOCAL } from './cine.ts';
import { DEPTH } from './depth.ts';
import { withDepth, type DepthPass } from './depthpass.ts';
import { GREY, type Conditions } from './model.ts';

export const NORTHEXPOSE = 1;

export const localStrength = (fx: string | null) => ((fx ?? '').split(',').includes('-northexpose') ? 0 : NORTHEXPOSE);

export const localShare = (s: Conditions) => smooth(0.2, 0.6, s.weather.sun) * (1 - smooth(0.3, 0.8, s.deck));

type Span = [number, number];

export const GRID = {
  size: [80, 45] as Span,
  from: -2.2,
  step: 1.4,
  spread: 1.0,
  reach: 12,
  taps: 24,
  skyFrom: 2500,
  hold: 0.7,
  holdShare: 0.55,
  holdMost: 0.8,
  holdOwn: 0.3,
  shade: [-0.6, 0.5] as Span,
  crisp: 0.6,
  crispHigh: 0.4,
  crispVeil: 0.4,
  crispMost: 0.6,
  upShade: 0.8,
  upHigh: 0.5,
  edge: 2.5,
  calmGreen: 0.5,
  deepFrom: -3,
  downDeep: 0.4,
  veilSun: [0.65, 0.97] as Span,
  veilFar: [20, 100] as Span,
  veil: 0.06,
  veilMost: 0.7,
};

const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const cap = (v: number, most: number) => v / Math.sqrt((v / most) ** 2 + 1);

export function localShift(l: number, a: number, veil = 0, green = 0) {
  const G = GRID, d = l - a;
  const hold = cap(Math.max(a + (l - a) * G.holdOwn - G.hold, 0) * G.holdShare, G.holdMost);
  const shade = 1 - ease(...G.shade, a), high = ease(G.hold - 0.6, G.hold + 0.4, a);
  const gain = (G.crisp * shade + G.crispHigh * high + G.crispVeil * veil) * (1 - G.calmGreen * green);
  const lean = d > 0 ? (1 + (G.upShade - 1) * shade) * (1 + (G.upHigh - 1) * high) : G.downDeep + (1 - G.downDeep) * ease(G.deepFrom - 1, G.deepFrom + 1, l);
  const crisp = cap(d * gain * lean, G.crispMost) / (1 + (d / G.edge) ** 4);
  const cut = cap(Math.log2(1 + (G.veil * veil) / 2 ** (l + GREY)), G.veilMost);
  return crisp - hold - cut;
}

const limit = (x: N, most: number): N => { const v = float(x).toVar(); return v.mul(T.inverseSqrt(v.mul(v).mul(1 / most ** 2).add(1))); };
const HALF = { type: THREE.HalfFloatType, depthBuffer: false };

export class LocalGrid {
  readonly u: N = T.uniform(new THREE.Vector4(0, 1, 0, 0));
  private grid: N;
  private S: Screen;
  private strength: number;
  private depth?: { pass: DepthPass; toe: N; mid: N; tag?: N };
  private wide = uf(GRID.spread);
  private awake = false;
  private own = uf(0);

  static make(h: Host, color: N, ev: N, S: Screen) {
    const k = localStrength(h.ctx.config.params.get('fx'));
    if (k <= 0) return undefined;
    const depth: DepthPass | undefined = h.shared.roomdepth, grid = new LocalGrid(color, ev, S, k, depth?.out ? depth : undefined);
    if (depth?.out) grid.lend(depth, depth.out.toe, depth.out.mid, depth.tag);
    return grid;
  }

  constructor(color: N, ev: N, S: Screen, strength: number, depth?: DepthPass) {
    this.S = S; this.strength = strength;
    const [W, H] = LOCAL.grid, at = (x: number, y: number) => vec2(x / W, y / H);

    const cells = T.rtt(Fn(() => {
      const st = uv(), sum = vec2(0).toVar(), e = float(ev).sub(GREY).toVar();
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const q = st.add(at(i / 4 - 0.375, j / 4 - 0.375)).toVar(), on = (depth ? T.step(S.dist(q), GRID.skyFrom).mul(depth.person(q).mul(this.own).oneMinus()) : T.step(S.dist(q), GRID.skyFrom)).toVar();
        sum.addAssign(vec2(clamp(T.log2(max(T.luminance(T.safeHalfFloat(color.sample(q)).rgb), 1e-5)).add(e), LOCAL.limits[0], LOCAL.limits[1]).mul(on), on));
      }
      if (!depth?.normal || !depth.tag) return vec4(sum.div(16), 0, 1);
      const q = S.snap(st), tag = depth.tag.sample(q).a.toVar(), n = S.dir(depth.normal.sample(q).xyz).toVar();
      const wall = T.step(0.25, tag).mul(T.step(tag, 0.75)).mul(smoothstep(0.3, 0.5, abs(n.y)).oneMinus());
      return vec4(sum.div(16), vec2(n.x, n.z).div(max(T.length(vec2(n.x, n.z)), 1e-3)).mul(wall));
    })(), W, H, HALF);

    const taps = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x * 1.2, y * 1.2, Math.exp(-(x * x + y * y) / 2)]));
    const total = taps.reduce((s, t) => s + t[2], 0);
    const near = T.rtt(Fn(() => {
      const st = uv(), sum = vec2(0).toVar();
      for (const [x, y, w] of taps) sum.addAssign(cells.sample(st.add(at(x, y))).level(0).xy.mul(w / total));
      const k = depth ? cells.sample(st).level(0) : null;
      return vec4(sum.x.div(max(sum.y, 1e-3)), sum.y, k ? k.z : 0, k ? k.w : 1);
    })(), W, H, HALF);

    const four = vec4(...[0, 1, 2, 3].map((k) => GRID.from + k * GRID.step));
    this.grid = T.rtt(Fn(() => {
      const st = uv(), sum = vec4(0).toVar(), weight = vec4(0).toVar();
      const L = DEPTH.levels, levels = depth ? mix(four, vec4(L[0], L[1], L[2], L[2]), this.own).toVar() : four;
      const here = depth ? near.sample(st).level(0).toVar() : null, same = vec2(0).toVar();
      Loop(GRID.taps, ({ i }: N) => {
        const k = float(i).add(0.5).toVar(), turn = k.mul(2.39996).toVar(), r = k.div(GRID.taps).toVar();
        const v = near.sample(st.add(vec2(cos(turn), sin(turn)).mul(T.sqrt(r).mul(GRID.reach)).mul(at(1, 1)))).level(0).toVar();
        const d = levels.sub(v.x).div(this.wide).toVar(), q = d.mul(d).mul(0.25).add(1).toVar(), q2 = q.mul(q).toVar();
        const w = r.mul(-0.8).add(1).mul(v.y).div(q2.mul(q2)).toVar();
        sum.addAssign(w.mul(v.x)); weight.addAssign(w);
        if (here) same.addAssign(vec2(smoothstep(0.9, 0.98, dot(here.zw, v.zw)).mul(smoothstep(DEPTH.plainStep[0], DEPTH.plainStep[1], abs(v.x.sub(here.x))).oneMinus()), 1).mul(r.mul(-0.8).add(1)));
      });
      const out = sum.add(levels.mul(0.1)).div(weight.add(0.1));
      if (!here) return out;
      return mix(out, vec4(out.xyz, smoothstep(DEPTH.plain[0], DEPTH.plain[1], same.x.div(same.y))), this.own);
    })(), GRID.size[0], GRID.size[1], HALF);
  }

  frame(s: Conditions, sun: THREE.Vector3) {
    this.u.value.set(sun.x, sun.y, sun.z, this.strength * localShare(s));
  }

  lend(pass: DepthPass, toe: N, mid: N, tag?: N) {
    this.depth = { pass, toe, mid, tag };
    pass.deepen = (c, st) => this.deepen(float(0), c, st);
    pass.widen = (v) => this.widen(v);
    const g = this.grid;
    let run = g.autoUpdate !== false;
    Object.defineProperty(g, 'autoUpdate', { configurable: true, enumerable: true, get: () => run || this.awake, set: (v: boolean) => { run = v; } });
  }

  widen(k: number) {
    this.awake = k >= 0.5;
    this.own.value = this.awake ? 1 : 0;
    this.wide.value = GRID.spread * (this.awake ? DEPTH.wide : 1);
    if (this.awake) this.grid.autoUpdate = true;
  }

  deepen(out: N, c: N, st: N): N {
    const D = this.depth;
    if (!D) return out;
    return withDepth(float(out).toVar(), D.pass, () => {
      const g = this.grid.sample(st).level(0).toVar(), L = DEPTH.levels;
      const l = T.log2(max(T.luminance(c), 1e-6)).sub(GREY).toVar(), t = l.sub(L[0]).div(L[1] - L[0]).toVar();
      const a = mix(mix(g.x, g.y, saturate(t)), g.z, saturate(t.sub(1))).toVar(), around = dot(g.xyz, vec3(1 / 3));
      const ramp = this.own.mul(max(D.pass.amount.mul(2).sub(1), 0)).div(max(D.pass.amount, 1e-3));
      const up = D.pass.normal ? this.S.dir(D.pass.normal.sample(this.S.snap(st)).xyz).y : float(0);
      if (!D.tag) return D.pass.shift(l, a, D.toe, D.mid.sub(GREY), around, g.w, float(0), up).mul(ramp);
      const tag = D.tag.sample(this.S.snap(st)).toVar();
      const person = T.step(tag.a, 1 - (MOVER - 0.5) / 2048).mul(T.step(0.75, tag.a));
      const street = max(T.step(tag.r, -0.5), T.step(tag.a, 0.02));
      return D.pass.shift(l, a, D.toe, D.mid.sub(GREY), around, g.w, person, up).mul(street.oneMinus()).mul(ramp);
    });
  }

  shift(c: N, st: N, green: N): N {
    const G = GRID, out = float(0).toVar();
    If(this.depth ? this.u.w.greaterThan(0).and(this.own.lessThan(0.5)) : this.u.w.greaterThan(0), () => {
      const far = this.S.dist(st).toVar();
      If(far.lessThan(G.skyFrom), () => {
        const g = this.grid.sample(st).level(0).toVar();
        const y = max(T.luminance(c), 1e-6).toVar(), l = T.log2(y).sub(GREY).toVar(), t = l.sub(G.from).div(G.step).toVar();
        const a = mix(mix(mix(g.x, g.y, saturate(t)), g.z, saturate(t.sub(1))), g.w, saturate(t.sub(2))).toVar(), d = l.sub(a).toVar();
        const veil = smoothstep(G.veilSun[0], G.veilSun[1], dot(normalize(this.S.dir(this.S.pos(st, float(1)))), this.u.xyz)).mul(smoothstep(G.veilFar[0], G.veilFar[1], far)).toVar();

        const hold = limit(max(mix(a, l, G.holdOwn).sub(G.hold), 0).mul(G.holdShare), G.holdMost);
        const shade = smoothstep(G.shade[0], G.shade[1], a).oneMinus().toVar(), high = smoothstep(G.hold - 0.6, G.hold + 0.4, a).toVar();
        const gain = shade.mul(G.crisp).add(high.mul(G.crispHigh)).add(veil.mul(G.crispVeil)).mul(green.mul(-G.calmGreen).add(1));
        const lean = mix(smoothstep(G.deepFrom - 1, G.deepFrom + 1, l).mul(1 - G.downDeep).add(G.downDeep), shade.mul(G.upShade - 1).add(1).mul(high.mul(G.upHigh - 1).add(1)), T.step(0, d));
        const e = d.div(G.edge).toVar(), e2 = e.mul(e).toVar();
        const crisp = limit(d.mul(gain).mul(lean), G.crispMost).div(e2.mul(e2).add(1));
        const cut = limit(T.log2(veil.mul(G.veil).div(y).add(1)), G.veilMost);
        out.assign(crisp.sub(hold).sub(cut).mul(this.u.w).mul(this.depth ? max(this.depth.pass.amount.mul(-2).add(1), 0) : 1));
      });
    });
    return out;
  }
}

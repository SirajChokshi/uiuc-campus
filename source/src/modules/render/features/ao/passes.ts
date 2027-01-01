import * as THREE from 'three/webgpu';
import { contactLayer } from './contact-layer.ts';
import type { Screen } from '../../screen.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, abs, fract, floor, normalize, uv, u2, type N } from '../../tsl.ts';

const { uint } = T;

export const FAR = 160;

const target = (node: N, scale: number): N =>
  T.rtt(node, null, null, { resolutionScale: scale, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

export class Grid {
  readonly k: number;
  readonly size: N = u2(480, 270);
  readonly left: N = u2(0, 0);
  readonly inv: N = u2(1 / 480, 1 / 270);
  private alone: N = u2(1 / 480, 1 / 270);
  private S: Screen;
  constructor(S: Screen, k: number) { this.S = S; this.k = k; }
  set(w: number, h: number, left = 0) {
    const x = Math.max(1, Math.floor(w / this.k)), y = Math.max(1, Math.floor(h / this.k));
    this.size.value.set(x, y); this.left.value.set(left, 0); this.alone.value.set(1 / x, 1 / y);
  }
  full(c: N): N { return c.mul(this.k).add(0.5).mul(this.S.texel); }
  at(c: N, own = false): N { return own ? c.add(0.5).mul(this.alone) : c.add(this.left).add(0.5).mul(this.inv); }
  edge(c: N): N { return c.clamp(vec2(0), this.size.sub(1)); }
  own(body: (c: N) => N): N { return target(Fn(() => body(floor(uv().mul(this.size)).toVar()))(), 1 / this.k); }
  ridden(shared: Record<string, N>, scene: N, body: (c: N) => N): N { const t = this.own(body); shared.contactLayer = contactLayer(t, scene, this.k); return t; }
}

export class Atlas {
  readonly near: Grid;
  readonly far: Grid;
  private size: N = u2(720, 270);
  private targets: N[] = [];
  constructor(S: Screen, k: number) { this.near = new Grid(S, k); this.far = new Grid(S, k * 2); }
  set(w: number, h: number) {
    this.near.set(w, h, 0);
    this.far.set(w, h, this.near.size.value.x);
    const x = this.near.size.value.x + this.far.size.value.x, y = this.near.size.value.y;
    this.size.value.set(x, y); this.near.inv.value.set(1 / x, 1 / y); this.far.inv.value.set(1 / x, 1 / y);
    for (const t of this.targets) if (t.width !== x || t.height !== y) { t.width = x; t.height = y; t.setSize(x, y); }
  }
  pass(a: (c: N) => N, b: (c: N) => N): N {
    const t = target(Fn(() => {
      const c = floor(uv().mul(this.size)).toVar(), out = vec4(0).toVar();
      If(c.x.lessThan(this.near.size.x), () => { out.assign(a(c)); })
        .ElseIf(c.y.lessThan(this.far.size.y), () => { out.assign(b(c.sub(this.far.left).toVar())); });
      return out;
    })(), 1);
    t.width = t.height = 1;
    this.targets.push(t);
    return t;
  }
}

export function pattern(c: N): [N, N] {
  const p = c.mod(4).toVar();
  const b = (v: N) => fract(v.x.mul(0.5).add(v.y.mul(v.y).mul(0.75)));
  const i = b(floor(p.mul(0.5))).mul(0.25).add(b(p.mod(2)));
  const j = p.x.mul(3).add(p.y.mul(12)).add(p.x.mul(p.y).mul(8)).mod(16);
  return [i.add(1 / 32).toVar(), j.add(0.5).div(16).toVar()];
}

const ALL: N = T.bitNot(uint(0));
const below = (n: N): N => ALL.shiftRight(uint(float(32).sub(max(n, 1)))).mul(uint(min(n, 1)));

function arc(x: N, y: N, inv: N, m: N, side: number): N {
  const along = x.mul(m.y).sub(y.mul(m.x)).mul(inv), up = x.mul(m.x).add(y.mul(m.y)).mul(inv);
  return up.greaterThan(0.06).select(along.mul(0.5).add(0.5), float(side > 0 ? 1 : 0));
}

export interface Reach {
  radius: N;
  thick: N;
  grow: number | N;
  slices: number | N;
  steps: number;
  inner?: number;
  maxPx: N;
  minPx: number;
  from?: number;
  clampEdge?: boolean;
  bias?: number;
  fall?: number;
  tall?: number;
  skip?: N;
}

export function bitmask(S: Screen, st: N, p: N, n: N, V: N, ja: N, jr: N, o: Reach): { occ: N; crease: N } {
  const sum = float(0).toVar(), near = float(0).toVar(), wsum = float(0).toVar();
  const px = max(S.toUV(p.add(vec3(0, 1, 0))).sub(st).y.abs().div(S.texel.y), 1e-3).toVar();
  const reach = max(min(o.radius.mul(px), o.maxPx), o.minPx + o.steps).toVar();
  const R = reach.div(px).toVar(), invFall = float(1).div(R.mul(o.fall ?? 0.75)).toVar();
  const from = o.from ?? 0, jq = fract(ja.mul(16 * 0.6875).add(jr.mul(0.5)).add(0.03)).toVar();
  Loop(o.slices, ({ i: s }: N) => {
    const a = float(s).add(ja).mul(typeof o.slices === 'number' ? Math.PI / o.slices : float(Math.PI).div(o.slices)).toVar();
    const dir = vec2(T.cos(a), T.sin(a)).toVar();
    const axis = normalize(T.cross(vec3(dir.x, dir.y.negate(), 0), V));
    const tang = T.cross(V, axis).toVar();
    const mn = vec2(dot(n, tang), dot(n, V)).toVar();
    const ml = max(mn.length(), 1e-3).toVar();
    const m = mn.div(ml).toVar();
    const bits = uint(0).toVar(), early = uint(0).toVar();
    const stepUV = dir.mul(S.texel).toVar();
    for (const side of [1, -1]) {
      const prevC = float(side > 0 ? 1 : 0).toVar(), prevO = vec3(0).toVar();
      Loop(o.steps, ({ i }: N) => {
        const fi = float(i);
        const at = (k: N) => { const f = k.add(jr).div(o.steps); return max(reach.mul((o.bias ? mix(f, f.mul(f), o.bias) : f.mul(f)).mul(1 - from).add(from)), k.mul(1.25).add(o.minPx)); };
        const r = at(fi).toVar();
        const stride = max(r.sub(at(max(fi.sub(1), 0))), reach.div(o.steps).mul(0.5)).div(px).add(0.005).toVar();
        const q = st.add(stepUV.mul(r.mul(side))).toVar();
        const off = S.at(S.snap(q.clamp(0.001, 0.999))).sub(p).toVar();
        const l2 = dot(off, off).add(1e-8).toVar(), inv = T.inverseSqrt(l2).toVar();
        let l: N = l2.mul(inv);
        if (o.tall) { const up = max(dot(off, n), 0).toVar(); l = T.sqrt(max(l2.sub(up.mul(up).mul(1 - (1 - o.tall) ** 2)), 0)); }
        let w: N = saturate(R.sub(l).mul(invFall));
        if (!o.clampEdge) { const e = max(abs(q.x.sub(0.5)), abs(q.y.sub(0.5))); w = w.mul(smoothstep(0.5, 0.56, e).oneMinus()); }
        if (o.skip) w = w.mul(smoothstep(o.skip, o.skip.mul(2).add(1e-4), l));
        w = w.toVar();
        const x = dot(off, tang).toVar(), y = dot(off, V).toVar();
        const c0 = arc(x, y, inv, m, side).toVar();
        const yb = y.sub(o.thick.add(stride.mul(o.grow))).toVar();
        const c1 = arc(x, yb, T.inverseSqrt(x.mul(x).add(yb.mul(yb)).add(1e-8)), m, side).toVar();
        const ratio = off.sub(prevO).length().div(stride.add(o.thick.mul(0.3)));
        const joined = mix(c0, prevC, smoothstep(1.6, 3, ratio).oneMinus().mul(from > 0 ? T.step(0.5, fi) : 1)).toVar();
        prevC.assign(c0); prevO.assign(off);
        const lo = min(min(c0, c1), joined).toVar(), hi = max(max(c0, c1), joined).toVar();
        const keep = (c: N) => floor(mix(c0, c, w).mul(32).add(jq)).toVar();
        const mask = below(keep(hi)).bitXor(below(keep(lo))).toVar();
        bits.assign(bits.bitOr(mask));
        if (o.inner) If(fi.lessThan(o.inner), () => { early.assign(early.bitOr(mask)); });
      });
    }
    sum.addAssign(float(T.countOneBits(bits)).mul(1 / 32).mul(ml));
    if (o.inner) near.addAssign(float(T.countOneBits(early)).mul(1 / 32).mul(ml));
    wsum.addAssign(ml);
  });
  const k = float(1).div(max(wsum, 1e-3));
  return { occ: sum.mul(k), crease: near.mul(k) };
}


export function upsample(G: Grid, tex: N, px: N, d: N, tol = 0.03, own = false): N {
  const g = px.div(G.k).toVar(), c = floor(g).toVar(), f = g.sub(c).toVar();
  const sum = vec3(0).toVar(), wsum = float(0).toVar();
  const invTol = float(1).div(d.mul(tol).add(tol)).toVar();
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const t = tex.sample(G.at(min(c.add(vec2(i, j)), G.size.sub(1)), own)).toVar();
    const e = abs(t.a).sub(d).mul(invTol).toVar();
    const w = (i ? f.x : f.x.oneMinus()).mul(j ? f.y : f.y.oneMinus()).add(0.01).div(e.mul(e).mul(4).add(1)).toVar();
    sum.addAssign(t.rgb.mul(w)); wsum.addAssign(w);
  }
  return sum.div(wsum);
}

export interface Kernel { ao: [number, number][];   crisp: number[]; soft: number[] }

function slopes(G: Grid, d: N, L: N, R: N): [N, N] {
  const gentle = abs(L).lessThan(abs(R)).select(L, R).toVar();
  const bend = abs(L.sub(R)).lessThan(d.mul(0.006 * G.k)).toVar();
  return [bend.select(L, gentle).toVar(), bend.select(R, gentle).toVar()];
}

export function denoise(G: Grid, src: N, c: N, ax: [number, number], K: Kernel): N {
  const t0 = src.sample(G.at(c)).toVar();
  const d = abs(t0.a).toVar(), out = vec4(t0).toVar();
  If(d.lessThan(FAR), () => {
    const taps = K.ao.map(([i]) => { const t = src.sample(G.at(G.edge(c.add(vec2(ax[0] * i, ax[1] * i))))).toVar(); return { i, t, z: abs(t.a).sub(d).toVar() }; });
    const [sl, sr] = slopes(G, d, taps.find((t) => t.i === -1)!.z.negate(), taps.find((t) => t.i === 1)!.z);
    const tol = t0.a.lessThan(0).select(float(0.05), float(0.01)).toVar();
    const invTol = float(1).div(d.add(1).mul(tol)).toVar();
    const pen = smoothstep(0.05, 0.6, t0.b).toVar();
    const sum = vec3(t0.rgb).toVar(), w = vec2(1).toVar();
    taps.forEach(({ i, t, z }, k) => {
      const e = saturate(abs(z.sub((i < 0 ? sl : sr).mul(i))).mul(invTol).oneMinus()).toVar();
      const ww = vec2(K.ao[k][1], mix(K.crisp[k], K.soft[k], pen)).mul(e).toVar();
      sum.addAssign(t.rgb.mul(ww.xyx)); w.addAssign(ww);
    });
    out.assign(vec4(sum.div(w.xyx), t0.a));
  });
  return out;
}

const AXIS: [number, number][] = [[-2, 0.5], [-1, 1], [0, 1], [1, 1], [2, 0.5]];

export function denoise2(G: Grid, src: N, c: N, tol: number): N {
  const get = (i: number, j: number) => src.sample(G.at(G.edge(c.add(vec2(i, j))))).toVar();
  const t0 = src.sample(G.at(c)).toVar(), d = t0.a.toVar(), out = vec4(t0).toVar();
  If(d.lessThan(FAR), () => {
    const seen = new Map<string, N>([['0,0', t0], ['-1,0', get(-1, 0)], ['1,0', get(1, 0)], ['0,-1', get(0, -1)], ['0,1', get(0, 1)]]);
    const [xl, xr] = slopes(G, d, d.sub(seen.get('-1,0').a).toVar(), seen.get('1,0').a.sub(d).toVar());
    const [yl, yr] = slopes(G, d, d.sub(seen.get('0,-1').a).toVar(), seen.get('0,1').a.sub(d).toVar());
    const invTol = float(1).div(d.add(1).mul(tol)).toVar();
    const sum = vec2(0).toVar();
    for (const [i, a] of AXIS) for (const [j, b] of AXIS) {
      const t = seen.get(`${i},${j}`) ?? get(i, j);
      let err: N = t.a.sub(d);
      if (i) err = err.sub((i < 0 ? xl : xr).mul(i));
      if (j) err = err.sub((j < 0 ? yl : yr).mul(j));
      const e = saturate(abs(err).mul(invTol).oneMinus()).mul(a * b).toVar();
      sum.addAssign(vec2(t.x.mul(e), e));
    }
    out.assign(vec4(sum.x.div(sum.y), 0, 0, d));
  });
  return out;
}

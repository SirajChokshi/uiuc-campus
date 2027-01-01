import type { MeshBuf, P3, Surf, XZ } from './_api.ts';
import { hash, type Brush, type P2, type Profile } from '../realism/mf-parts-core.ts';
import { sheet, type Face } from './_irwin-academic-center-kit.ts';

interface St { p: P2; m: P2; n: P2 }
interface Stone { st: St[]; out: number; crown?: boolean }

export interface Arch {
  s0: number; s1: number; y0: number; spring: number; rise: number;
  w: number;
  bond: number;
  th: number;
  sunk: boolean;
}

export const LAP = 0.17;

function half(A: Arch) {
  const hw = (A.s1 - A.s0) / 2, R = (hw * hw + A.rise * A.rise) / (2 * hw), cx = A.s0 + R, sweep = Math.atan2(A.rise, R - hw);
  return (u: number): St => {
    const t = u * sweep, c = Math.cos(t), s = Math.sin(t);
    return { p: [cx - R * c, A.spring + R * s], m: u >= 1 ? [0, 1 / s] : [-c, s], n: [-c, s] };
  };
}
const mirror = (A: Arch, q: St): St => ({ p: [A.s0 + A.s1 - q.p[0], q.p[1]], m: [-q.m[0], q.m[1]], n: [-q.n[0], q.n[1]] });
const at = (q: St, r: number): P2 => [q.p[0] + q.m[0] * r, q.p[1] + q.m[1] * r];

function stones(A: Arch, sub: number): Stone[] {
  const H = half(A), left: Stone[] = [];
  const cuts = [0, 0.2, 0.42, 0.58, 0.86, 1], J = A.spring - A.y0;
  const jamb = (u: number): St => ({ p: [A.s0, A.y0 + J * u], m: [-1, 0], n: [-1, 0] });
  for (let j = 0; j < 5; j++) left.push({ st: [jamb(cuts[j]), jamb(cuts[j + 1])], out: j % 2 ? 0 : A.bond });
  const arc = (a: number, b: number, n = sub) => Array.from({ length: n + 1 }, (_, i) => H(i === n ? b : a + ((b - a) * i) / n));
  const vous = [0, 0.3, 0.47, 0.64, 0.86];
  for (let j = 0; j < 4; j++) left.push({ st: arc(vous[j], vous[j + 1], j === 0 ? sub + 1 : sub), out: j % 2 ? A.bond * 0.75 : 0 });
  const top = arc(0.86, 1);
  const right = left.map((s): Stone => ({ ...s, st: s.st.map((q) => mirror(A, q)).reverse() })).reverse();
  return [...left, { st: [...top, ...top.slice(0, -1).reverse().map((q) => mirror(A, q))], out: A.bond * 0.6, crown: true }, ...right];
}

const detail = (lod: number, close: boolean) => (close ? 3 : lod === 0 ? 2 : 1);

function run(g: Brush, st: St[], sec: Profile) {
  const len = [0];
  for (let i = 1; i < st.length; i++) len.push(len[i - 1] + Math.hypot(st[i].p[0] - st[i - 1].p[0], st[i].p[1] - st[i - 1].p[1]));
  let acc = 0;
  for (let j = 0; j + 1 < sec.length; j++) {
    const [a0, b0] = sec[j], [a1, b1] = sec[j + 1], l = Math.hypot(a1 - a0, b1 - b0);
    if (l < 1e-5) continue;
    const na = -(b1 - b0) / l, nb = (a1 - a0) / l, i0 = g.m.nv;
    for (let i = 0; i < st.length; i++) {
      const q = st[i], ns = q.n[0] * na, ny = q.n[1] * na, k = 1 - Math.max(0, -ny) * 0.2;
      for (const [a, b, v] of [[a0, b0, acc], [a1, b1, acc + l]]) {
        const [x, y] = at(q, a);
        g.v(x, y, b, ns, ny, nb, k * (b < -0.2 ? 0.8 : 1), len[i] + q.p[0], v);
      }
    }
    for (let i = 0; i + 1 < st.length; i++) { const a = i0 + i * 2; g.m.q(a, a + 2, a + 3, a + 1); }
    acc += l;
  }
}

function end(g: Brush, q: St, r0: number, r1: number, d: number, dir: number) {
  const [x0, y0] = at(q, r0), [x1, y1] = at(q, r1);
  g.quad([x0, y0, -0.01, x1, y1, -0.01, x1, y1, d, x0, y0, d], q.n[1] * dir, -q.n[0] * dir, 0, 0.8, 1);
}

export function surround(g: Brush, stone: Surf, A: Arch) {
  const S = stones(A, detail(g.lod, g.close)), w = A.w, d = A.sunk ? 0.015 : 0.035;
  if (!g.hi) {
    const path = S.flatMap((s, i) => (i ? s.st.slice(1) : s.st));
    g.use(stone);
    run(g, path, [[0, 0.04], [w, 0.04]]);
    return;
  }
  const sec = (o: number): Profile => {
    const e = w + o;
    if (A.sunk) return g.close
      ? [[0, -A.th - 0.01], [0, -0.3], [0.025, -0.28], [0.025, -0.22], [0.04, -0.2], [0.135, d - 0.01], [0.145, d], [e, d], [e, -0.01]]
      : [[0, -A.th - 0.01], [0, -0.22], [0.14, d], [e, d], [e, -0.01]];
    return g.close
      ? [[-0.012, -0.1], [-0.012, 0], [0.05, d - 0.012], [0.06, d], [0.075, d + 0.012], [0.09, d], [e, d], [e, -0.01]]
      : [[-0.012, -0.1], [-0.012, 0], [0.07, d], [e, d], [e, -0.01]];
  };
  if (!g.close) {
    g.use(stone);
    run(g, S.flatMap((s, i) => (i ? s.st.slice(1) : s.st)), sec(0));
    for (const s of S) if (s.out) run(g, s.st, [[w, d], [w + s.out, d], [w + s.out, -0.01]]);
    return;
  }
  S.forEach((s, i) => {
    g.use(stone, 0.97 + 0.05 * hash(i, A.s0));
    run(g, s.st, sec(s.out));
    if (s.out) { end(g, s.st[0], w, w + s.out, d, -1); end(g, s.st[s.st.length - 1], w, w + s.out, d, 1); }
  });
  g.use(stone, 0.74);
  const J = sec(0).slice(A.sunk ? 1 : 1, -1).map(([a, b]): P2 => [a - 0.002, b + 0.002]);
  for (let i = 1; i < S.length; i++) {
    const q = S[i].st[0], tx = q.n[1] * 0.004, ty = -q.n[0] * 0.004;
    run(g, [-1, 1].map((k): St => ({ ...q, p: [q.p[0] + tx * k, q.p[1] + ty * k] })), J);
  }
}

export function piercedArcade(b: MeshBuf, F: Face, a: number, c: number, h0: number, h1: number, arches: Arch[], o0: number, o1: number, close: boolean) {
  const T = (s: number) => (Math.abs(F.e.tx) > 0.5 ? F.e.a[0] + F.e.tx * s : F.e.a[1] + F.e.tz * s);
  const arcs = arches.map((A) => {
    const pts = stones(A, detail(0, close)).filter((s) => s.st[0].p[1] >= A.spring - 1e-6 && s.st[s.st.length - 1].p[1] >= A.spring - 1e-6)
      .flatMap((s, i) => (i ? s.st.slice(1) : s.st)).map((q): XZ => { const [s, y] = at(q, LAP); return [T(s), y]; });
    return pts[0][0] > pts[pts.length - 1][0] ? pts.reverse() : pts;
  }).sort((p, q) => p[0][0] - q[0][0]);
  for (const [o, flip] of [[o1, false], [o0, true]] as [number, boolean][]) {
    const put = sheet(b, F, o, flip);
    let t = a;
    for (const P of arcs) {
      if (P[0][0] > t + 1e-3) put(t, P[0][0], h0, h0, h1);
      for (let i = 0; i + 1 < P.length; i++) put(P[i][0], P[i + 1][0], P[i][1], P[i + 1][1], h1);
      t = P[P.length - 1][0];
    }
    if (c > t + 1e-3) put(t, c, h0, h0, h1);
  }
  const e = F.e;
  for (const [t, s] of [[a, -1], [c, 1]]) { const q = s * F.sgn, Q: P3[] = [F.p(t, h0, o0), F.p(t, h0, o1), F.p(t, h1, o1), F.p(t, h1, o0)]; b.faceTo(Q, e.tx * q, 0, e.tz * q); }
}

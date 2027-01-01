import type { XZ } from '../../../../core/data.ts';
import { outDir } from '../../graph.ts';
import { Axis, Draft, UP, apply, bake, fin, rect, sided } from '../../infra/bridges/geo.ts';
import type { Kit, V } from '../../infra/kit.ts';
import type { InfraPlan } from '../../infra/plan.ts';
import type { Sink } from '../../infra/types.ts';
import type { Layout, Street } from '../../layout.ts';
import { watersOf } from '../../realism/water-site.ts';
import { clipHalf, hash2, lerp } from '../../util.ts';
import { edgeSeed } from '../../place-seed.ts';
import { landing } from './boardwalk.ts';

const WOOD = fin('timber', 0xc4b8ac, 1.05, 0.5), OLD = fin('timber', 0x9c9088, 0.9, 0.7);
const TONES = [0xc8bcb0, 0xb8b0a8, 0xd0b8a0, 0xaca49c];
const TOP = 0.05, BED = 0.032, DEEP = 0.2;

export function planBoardwalks(p: InfraPlan) {
  const L = p.M.L;
  for (const st of L.streets) {
    if (!st.boardwalk) continue;
    p.took.deck.add(st);
    const A = new Axis(st.e.line), W = watersOf(p.M), hw = st.e.hw, ln = st.e.line;
    const free = [st.e.a, st.e.b].map((n) => !n.edges.some((q) => q !== st.e && !q.hidden));
    let side = 0;
    for (let s = 0; s <= A.len; s += 2) side += (W.at(...A.xz(s, hw + 1.5)) ? 1 : 0) - (W.at(...A.xz(s, -hw - 1.5)) ? 1 : 0);
    const out = side < 0 ? -1 : 1;
    for (let k = 0; k + 1 < ln.p.length; k++) {
      const s0 = ln.s[k], s1 = ln.s[k + 1];
      if (s1 - s0 < 0.05) continue;
      const at = (i: number, o: number): XZ => [ln.p[i][0] + A.m[i][0] * o, ln.p[i][1] + A.m[i][1] * o];
      p.clearGround([[at(k, -hw - 0.6), at(k, hw + 0.6), at(k + 1, hw + 0.6), at(k + 1, -hw - 0.6)]]);
      const [x, z] = A.xz((s0 + s1) / 2);
      p.add(x, z, (o) => draw(o, L, st, A, k, out, free));
    }
  }
}

function draw(o: Sink, L: Layout, st: Street, A: Axis, k: number, out: number, free: boolean[]) {
  const ln = st.e.line, hw = st.e.hw, last = ln.p.length - 2;
  const e0 = k === 0 ? landing(st.e, 0) : 0, e1 = k === last ? landing(st.e, 1) : 0;
  const s0 = ln.s[k] - e0, s1 = ln.s[k + 1] + e1, len = s1 - s0;
  const g = (s: number, w: number) => L.t.at(...A.xz(s, w));
  const y = (s: number) => (s < 0 || s > A.len ? Math.max(L.deck(st, s), Math.min(L.deck(st, s) + 0.08, g(s, 0) + 0.04)) : L.deck(st, s));
  for (const kit of [o.big, o.mid, o.flat]) { kit.frame(0, 0, 0, 0); kit.u0 = 0; }
  const big = new Draft(A, o.big), mid = new Draft(A, o.mid);
  big.far = !!o.lod; big.fine = mid.fine = o.near;
  const ss = A.stations(s0, s1, o.lod ? 6 : 1);

  big.use(WOOD, o.near ? 0.55 : 1).loft(ss, () => [[hw, BED], [-hw, BED]], y, { open: true });
  if (!o.lod) big.use(OLD, 0.5).loft(ss, () => [[-hw + 0.05, -0.06], [hw - 0.05, -0.06]], y, { open: true });
  for (const d of [-1, 1]) {
    big.use(WOOD, 0.9).loft(ss, (s) => {
      const gap = g(s, d * hw) - y(s), low = d !== out && gap > -DEEP - 0.12 ? Math.min(-DEEP, gap - 0.25) : -DEEP;
      return sided(d, hw, rect(-0.06, 0, low, TOP - 0.004, 0, 0.65, 1));
    }, y, { caps: false });
  }
  for (const e of [0, 1]) {
    if (k !== (e ? last : 0)) continue;
    const s = e ? s1 : s0, low = Math.min(g(s, -hw), g(s, hw), y(s) - DEEP) - 0.25, a = A.P(s, -hw, y(s) + BED), b = A.P(s, hw, y(s) + BED);
    big.use(OLD, 0.8).k.faceTo([a[0], low, a[2]], [b[0], low, b[2]], b, a, ...(big.fwd(s, e ? 1 : -1) as [number, number, number]));
  }
  if (o.lod) return;

  const n = Math.max(1, Math.round(len / 2.4));
  for (let i = 0; i < n; i++) {
    const s = s0 + (len * (i + 0.5)) / n, Y = y(s);
    mid.use(OLD, 0.7).box(s, 0, Y - DEEP - 0.02, Y - 0.06, 0.14, hw * 2 - 0.1, 0, false);
    for (const d of [-1, 1]) {
      const w = d * (d === out ? hw + 0.09 : hw - 0.22), G = g(s, w);
      if (d !== out && Y - DEEP - G < 0.1) continue;
      const from = mid.k.n, top = d === out ? Y + TOP + 0.2 : Y - 0.1;
      mid.use(OLD, 0.95).k.pipe([A.P(s, w, G - 0.5), A.P(s, w, top)], 0.11, 8, true);
      bake(mid.k, from, (_x, h) => (h < G ? [0.45, 0.48, 0.4] : [1, 1, 1]));
    }
  }

  const stop = (e: number, ext: number) => {
    if (free[e]) return 0;
    const s = e ? A.len : 0, m = A.side(s), n = e ? st.e.b : st.e.a;
    return ext && n.edges.every((q) => { if (q === st.e || q.hidden) return true; const d = outDir(q, n, 3); return (d[0] * m[0] + d[1] * m[1]) * out < 0; }) ? 0 : 1 + ext;
  };
  const c0 = s0 + (k === 0 ? stop(0, e0) : 0), c1 = s1 - (k === last ? stop(1, e1) : 0);
  if (c1 - c0 > 0.5) {
    mid.use(WOOD, 0.95).run(A.stations(c0, c1, 1.5), sided(out, hw, rect(-0.2, -0.06, TOP + 0.07, TOP + 0.16, 0.015, 0.75, 1.05)), y);
    const m = Math.max(1, Math.round((c1 - c0) / 1.8));
    for (let i = 0; i <= m; i++) { const s = lerp(c0 + 0.15, c1 - 0.15, i / m); mid.use(OLD, 0.8).box(s, out * (hw - 0.13), y(s) + BED, y(s) + TOP + 0.075, 0.2, 0.12, 0, false); }
  }
  if (!o.near) return;

  const [ax, az, dx, dz] = A.at(s0);
  const cut = (i: number, sign: number): [number, number, number] => {
    const [mx, mz] = A.m[i], l = Math.hypot(mx, mz) || 1, nx = (mz / l) * sign, nz = (-mx / l) * sign, p = i === 0 ? A.xz(s0) : i === last + 1 ? A.xz(s1) : ln.p[i];
    return [nx, nz, nx * p[0] + nz * p[1] + (i === 0 || i === last + 1 ? 0 : 0.006)];
  };
  const cuts = [cut(k, 1), cut(k + 1, -1)];
  const reach = (i: number) => Math.abs(A.m[i][0] * dx + A.m[i][1] * dz) * hw;
  const from = -reach(k), to = len + reach(k + 1), count = Math.max(1, Math.round((to - from) / 0.16)), pitch = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const u0 = from + i * pitch + 0.007, u1 = from + (i + 1) * pitch - 0.007, um = (u0 + u1) / 2;
    const P = (u: number, w: number) => [ax + dx * u - dz * w, az + dz * u + dx * w, u, w];
    let q = [P(u0, -hw - 0.02), P(u1, -hw - 0.02), P(u1, hw + 0.02), P(u0, hw + 0.02)];
    for (const [nx, nz, c] of cuts) if (q.length) q = clipHalf(q, nx, nz, c);
    if (q.length < 3) continue;
    const c = P(um, 0), kit = o.fine(c[0], c[1]), r = hash2(i, k, edgeSeed(st.e));
    kit.frame(0, 0, 0, 0); kit.u0 = hash2(i, k, 5) * 7; kit.v0 = r * 7;
    apply(kit, fin('timber', TONES[Math.floor(hash2(i, k, 6) * 4)], 0.95 + r * 0.25, 0.5));
    plank(kit, q, (v) => y(s0 + Math.max(0, Math.min(len, v[2]))) + TOP + (r - 0.5) * 0.006, hw, c);
    kit.u0 = 0; kit.v0 = 0;
  }
}

function plank(kit: Kit, q: number[][], Y: (v: number[]) => number, hw: number, c: number[]) {
  let turn = 0;
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; turn += a[0] * b[1] - b[0] * a[1]; }
  if (turn > 0) q = [...q].reverse();
  const i0 = kit.n, col = kit.c;
  for (const v of q) {
    const id = kit.v(v[0], Y(v), v[1], UP[0], UP[1], UP[2], v[3], v[2]) * 4, f = lerp(1.12, 0.8, Math.min(1, Math.abs(v[3]) / hw) ** 2);
    for (let e = 0; e < 3; e++) kit.col[id + e] = Math.min(255, col[e] * f);
  }
  for (let i = 1; i < q.length - 1; i++) kit.idx.push(i0, i0 + i, i0 + i + 1);
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    if (Math.abs(Math.abs(a[3]) - (hw + 0.02)) > 1e-3 || Math.abs(a[3] - b[3]) > 1e-3) continue;
    const A: V = [a[0], Y(a), a[1]], B: V = [b[0], Y(b), b[1]];
    kit.faceTo([A[0], A[1] - 0.04, A[2]], [B[0], B[1] - 0.04, B[2]], B, A, a[0] - c[0], 0, a[1] - c[1]);
  }
}

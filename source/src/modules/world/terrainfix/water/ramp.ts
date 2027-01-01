
import type { Bounds, XZ } from '../../../../core/data.ts';
import type { Out } from '../../build-roads.ts';
import type { Street } from '../../layout.ts';
import { rib, rp, type Mesh } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { L } from '../../surfaces.ts';
import { bbox, clamp, lerp, noise, segDist, smooth } from '../../util.ts';

const LIFT = 0.035;
const FALL = 0.04, MOST_FILL = 1;
const STEP = 2;
const EASE = 10;
const RUN = 3;

interface Section { s: number; p: number[][] }

export class Ramp {
  st: Street;
  secs: Section[] = [];
  b: Bounds;
  foot: 0 | 1;

  constructor(M: Model, st: Street) {
    this.st = st;
    const e = st.e, ln = e.line, t = M.t, hw = e.hw;
    const joined = (k: 0 | 1) => !!(st.end[k].junction || st.end[k].miter || st.end[k].next);
    this.foot = joined(0) && !joined(1) ? 1 : 0;
    const s0 = st.end[0].trim, s1 = ln.len - st.end[1].trim;
    const ss = [s0, ...Array.from(ln.s).filter((s) => s > s0 + 0.5 && s < s1 - 0.5), s1], all = [s0];
    for (let i = 1; i < ss.length; i++) { const n = Math.max(1, Math.ceil((ss[i] - ss[i - 1]) / STEP)); for (let k = 1; k <= n; k++) all.push(lerp(ss[i - 1], ss[i], k / n)); }
    const r = rib(all.map((s) => ln.pt(s)), all);
    const G = (p: XZ) => t.at(p[0], p[1]);
    const A = all.map((_, i) => rp(r, i, -hw)), B = all.map((_, i) => rp(r, i, hw));
    const ga = A.map(G), gb = B.map(G), gc = r.p.map(G);
    const fall = all.map((_, i) => clamp((gb[i] - ga[i]) / (2 * hw), -FALL, FALL));
    const need = all.map((_, i) => Math.min(Math.max(ga[i] + fall[i] * hw, gb[i] - fall[i] * hw, gc[i]), Math.min(ga[i], gb[i]) + MOST_FILL));
    const blur = (v: number[], n: number) => v.map((_, i) => { let s = 0; for (let k = -n; k <= n; k++) s += v[clamp(i + k, 0, v.length - 1)]; return s / (2 * n + 1); });
    const mid = blur(need, 2).map((y, i) => Math.max(y, need[i])), tilt = blur(fall, 4);

    const box = bbox(r.p), R = hw + 5;
    const fences = M.F.barriers.filter((f) => { const q = bbox(f.pts); return q.minX < box.maxX + R && q.maxX > box.minX - R && q.minZ < box.maxZ + R && q.maxZ > box.minZ - R; });
    const blocked = (x: number, z: number) => {
      if (M.F.inBuilding(x, z, 0.3)) return true;
      for (const f of fences) for (let k = 1; k < f.pts.length; k++) if (segDist(x, z, f.pts[k - 1], f.pts[k]) < 0.35) return true;
      return M.g.near(x, z, 8, (q) => q !== e && !q.hidden).some((h) => h.d < h.e.hw + 0.3);
    };
    const ease = all.map((s) => Math.min(joined(0) ? smooth(0, EASE, s - s0) : 1, joined(1) ? smooth(0, EASE, s1 - s) : 1));
    const ya = all.map((_, i) => lerp(ga[i], Math.max(ga[i], mid[i] - tilt[i] * hw), ease[i]) + LIFT);
    const yb = all.map((_, i) => lerp(gb[i], Math.max(gb[i], mid[i] + tilt[i] * hw), ease[i]) + LIFT);
    const reach = (d: number, ys: number[], gs: number[]) => {
      const want = all.map((_, i) => {
        const full = clamp(0.5 + (ys[i] - LIFT - gs[i]) * RUN, 0.5, 3.5) * Math.max(0.3, ease[i]);
        let w = 0.15;
        while (w < full) { const [x, z] = rp(r, i, d * (hw + w + 0.25)); if (blocked(x, z)) break; w += 0.25; }
        return Math.min(w, full);
      });
      return blur(want, 2).map((w, i) => Math.min(w, want[i] + 0.2));
    };
    const wa = reach(-1, ya, ga), wb = reach(1, yb, gb);
    const toe = (i: number, o: number) => { const p = rp(r, i, o); return [p[0], G(p) - 0.04, p[1]]; };
    this.secs = all.map((s, i) => ({ s, p: [toe(i, -hw - wa[i]), [A[i][0], ya[i], A[i][1]], [B[i][0], yb[i], B[i][1]], toe(i, hw + wb[i])] }));
    const end = this.secs[this.foot ? this.secs.length - 1 : 0], [, , dx, dz] = ln.at(end.s), sg = this.foot ? 1 : -1;
    const run = clamp(0.6 + Math.max(end.p[1][1] - t.at(end.p[1][0], end.p[1][2]), end.p[2][1] - t.at(end.p[2][0], end.p[2][2])) * RUN, 0.6, 3);
    const past = { s: end.s + sg * run, p: end.p.map((q) => { const x = q[0] + dx * sg * run, z = q[2] + dz * sg * run; return [x, t.at(x, z) - 0.04, z]; }) };
    if (this.foot) this.secs.push(past); else this.secs.unshift(past);
    this.b = bbox(this.secs.flatMap((q) => q.p.map((p) => [p[0], p[2]] as XZ)));
  }

  slab(i: number) { return this.foot ? i < this.secs.length - 2 : i > 0; }

  at(x: number, z: number) {
    const b = this.b;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return -Infinity;
    let y = -Infinity;
    for (let i = 0; i + 1 < this.secs.length; i++) {
      const P = this.secs[i].p, Q = this.secs[i + 1].p;
      if (Math.abs(P[1][0] - x) > 12 || Math.abs(P[1][2] - z) > 12) continue;
      for (let k = 0; k < 3; k++) y = Math.max(y, tri(P[k], P[k + 1], Q[k + 1], x, z), tri(P[k], Q[k + 1], Q[k], x, z));
    }
    return y;
  }
}

function tri(a: number[], b: number[], c: number[], x: number, z: number) {
  const d = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
  if (Math.abs(d) < 1e-9) return -Infinity;
  const u = ((b[0] - x) * (c[2] - z) - (b[2] - z) * (c[0] - x)) / d, v = ((c[0] - x) * (a[2] - z) - (c[2] - z) * (a[0] - x)) / d, w = 1 - u - v;
  return u < -1e-6 || v < -1e-6 || w < -1e-6 ? -Infinity : u * a[1] + v * b[1] + w * c[1];
}

export function buildRamp(o: Out, R: Ramp, s0: number, s1: number) {
  const g = o.g, S = R.secs, hw = R.st.e.hw, last = S.length - 2;
  const owns = (i: number) => { const m = clamp((S[i].s + S[i + 1].s) / 2, R.st.end[0].trim, R.st.e.line.len - R.st.end[1].trim); return m >= s0 && (m < s1 || i === last && s1 >= S[R.foot ? last : last + 1].s - 0.01); };
  const quad = (i: number, k: number, uv: (p: number[], j: number, side: number) => [number, number], drop = 0) => {
    const P = S[i].p, Q = S[i + 1].p, a = P[k], b = P[k + 1], c = Q[k + 1], d = Q[k];
    let nx = (c[1] - a[1]) * (d[2] - b[2]) - (c[2] - a[2]) * (d[1] - b[1]), ny = (c[2] - a[2]) * (d[0] - b[0]) - (c[0] - a[0]) * (d[2] - b[2]), nz = (c[0] - a[0]) * (d[1] - b[1]) - (c[1] - a[1]) * (d[0] - b[0]);
    const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
    nx /= l; ny /= l; nz /= l;
    if (drop) { const n = g.t.normal(a[0], a[2]); nx = lerp(nx, n[0], 0.5); ny = lerp(ny, n[1], 0.5); nz = lerp(nz, n[2], 0.5); const m = Math.hypot(nx, ny, nz); nx /= m; ny /= m; nz /= m; }
    const V = (p: number[], j: number, side: number) => { const [u, v] = uv(p, j, side); return g.v(p[0], p[1] - ((k + side === 1 || k + side === 2) && R.slab(i) ? drop : 0), p[2], nx, ny, nz, u, v); };
    const q = V(a, i, 0); V(b, i, 1); V(c, i + 1, 1); V(d, i + 1, 0);
    g.up(q, q + 1, q + 2); g.up(q, q + 2, q + 3);
  };
  g.use(L.concrete, 0xffffff, 1.08, 4);
  for (let i = 0; i <= last; i++) if (owns(i) && R.slab(i)) quad(i, 1, (_p, j, side) => [side ? hw : -hw, S[j].s]);
  if (o.lod === 2) return;
  const world = (p: number[]): [number, number] => [p[0], p[2]];
  for (let i = 0; i <= last; i++) {
    if (!owns(i)) continue;
    for (const k of R.slab(i) ? [0, 2] : [0, 1, 2]) {
      const [x, , z] = S[i].p[k], tint = o.lawn?.(x, z);
      if (tint !== undefined) g.use(L.grass, tint, 1, 2);
      else g.use(L.grass, 0xffffff, 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4), 2);
      quad(i, k, world, 0.03);
    }
  }
  edge(g, R, owns);
}

function edge(g: Mesh, R: Ramp, owns: (i: number) => boolean) {
  const S = R.secs;
  g.use(L.concrete, 0xffffff, 0.9, 4);
  const face = (a: number[], b: number[], c: number[]) => g.faceTo([a[0], a[1] - 0.08, a[2]], [b[0], b[1] - 0.08, b[2]], b, a, a[0] - c[0], 0, a[2] - c[2]);
  for (let i = 0; i + 1 < S.length; i++) {
    if (!owns(i) || !R.slab(i)) continue;
    face(S[i].p[1], S[i + 1].p[1], S[i].p[2]); face(S[i].p[2], S[i + 1].p[2], S[i].p[1]);
    if (R.foot ? i === S.length - 3 : i === 1) { const e = S[R.foot ? i + 1 : i].p, f = S[R.foot ? i : i + 1].p; face(e[1], e[2], f[1]); }
  }
}

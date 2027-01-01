
import type { Polygon, XZ } from '../../../core/data.ts';
import { carveUnit, Solver, type Carving, type Cell, type Face, type Outline, type Seam, type Way } from '../gen/apartments-layout.ts';
import type { Program } from '../gen/apartments-program.ts';
import { cleanPoly, edgeDist, inPoly, maxRect, polyArea, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';
import type { PRoom } from '../plan.ts';

export const isUnit = (r: PRoom) => r.src.kind === 'apartment_unit' || r.src.kind === 'apartment';

export const throughFeature = (f: string) => f === 'curtain_wall' || f === 'brick_accent';

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const square = (r: XZ[]) => r.every((u, i) => { const v = r[(i + 1) % r.length]; return Math.abs(u[0] - v[0]) < 1e-4 || Math.abs(u[1] - v[1]) < 1e-4; });

export function holed(p: Polygon): Polygon | null {
  return p.length > 1 && p.every(square) ? cleanPoly(p, 0.01) : null;
}

class Cells {
  X: number[]; Z: number[]; W: number; H: number; on: Uint8Array;
  constructor(p: Polygon) {
    const lines = (ax: number) => {
      const v = [...new Set(p.flat().map((q) => q[ax]))].sort((a, b) => a - b), out = [v[0]];
      for (let k = 1; k < v.length; k++) {
        const a = v[k - 1], b = v[k];
        if (b - a < 1e-6) continue;
        const n = Math.max(1, Math.round((b - a) / 0.25));
        for (let i = 1; i <= n; i++) out.push(i === n ? b : a + ((b - a) * i) / n);
      }
      return out;
    };
    this.X = lines(0); this.Z = lines(1); this.W = this.X.length - 1; this.H = this.Z.length - 1;
    this.on = new Uint8Array(this.W * this.H);
    for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) if (inPoly(p, this.cx(i), this.cz(j))) this.on[j * this.W + i] = 1;
  }
  cx(i: number) { return (this.X[i] + this.X[i + 1]) / 2; }
  cz(j: number) { return (this.Z[j] + this.Z[j + 1]) / 2; }
  idx(x: number, z: number) {
    const f = (A: number[], v: number) => { let lo = 0, hi = A.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= v) lo = m; else hi = m; } return lo; };
    return f(this.Z, z) * this.W + f(this.X, x);
  }
  at(k: number): XZ { return [this.cx(k % this.W), this.cz((k / this.W) | 0)]; }
  size(k: number) { const i = k % this.W, j = (k / this.W) | 0; return (this.X[i + 1] - this.X[i]) * (this.Z[j + 1] - this.Z[j]); }
  nb(k: number) {
    const i = k % this.W, out: number[] = [];
    if (i > 0) out.push(k - 1); if (i < this.W - 1) out.push(k + 1); if (k >= this.W) out.push(k - this.W); if (k + this.W < this.on.length) out.push(k + this.W);
    return out;
  }
  opened(mask: Uint8Array, m: number) {
    const { W, H } = this, out = new Uint8Array(W * H), S = new Int32Array((W + 1) * (H + 1));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) S[(j + 1) * (W + 1) + i + 1] = mask[j * W + i] + S[j * (W + 1) + i + 1] + S[(j + 1) * (W + 1) + i] - S[j * (W + 1) + i];
    for (let j = 0; j + m <= H; j++) for (let i = 0; i + m <= W; i++) {
      if (S[(j + m) * (W + 1) + i + m] - S[j * (W + 1) + i + m] - S[(j + m) * (W + 1) + i] + S[j * (W + 1) + i] !== m * m) continue;
      for (let v = j; v < j + m; v++) out.fill(1, v * W + i, v * W + i + m);
    }
    return out;
  }
  groups(mask: Uint8Array) {
    const seen = new Uint8Array(mask.length), res: { cells: number[]; a: number }[] = [];
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || seen[s]) continue;
      const cells = [s]; seen[s] = 1;
      let a = 0;
      for (let h = 0; h < cells.length; h++) { a += this.size(cells[h]); for (const n of this.nb(cells[h])) if (mask[n] && !seen[n]) { seen[n] = 1; cells.push(n); } }
      res.push({ cells, a });
    }
    return res.sort((p, q) => q.a - p.a);
  }
  rect(b: [number, number, number, number]): Rect { return { x0: this.X[b[0]], z0: this.Z[b[1]], x1: this.X[b[2]], z1: this.Z[b[3]] }; }
}

function bodies(p: Polygon, G: Cells, walk: Uint8Array): Polygon[] {
  const out: Polygon[] = [], whole = polyArea(p);
  const add = (q: Polygon | null | undefined) => {
    if (!q || q.length > 1 || q[0].length > 48) return;
    const a = polyArea(q);
    if (a < 16 || a > whole - 0.5 || out.some((o) => Math.abs(polyArea(o) - a) < 1 && o[0].length === q[0].length)) return;
    out.push(q);
  };
  for (const m of [6, 10]) {
    const g = G.groups(G.opened(G.on, m)).find((q) => q.cells.some((k) => walk[k]));
    if (!g) continue;
    const lab = new Uint8Array(G.on.length);
    for (const k of g.cells) lab[k] = 1;
    const xs = new Set<number>(), zs = new Set<number>();
    for (let j = 0; j < G.H; j++) for (let i = 0; i < G.W; i++) {
      const k = j * G.W + i;
      if (i && G.on[k] && G.on[k - 1] && lab[k] !== lab[k - 1]) xs.add(G.X[i]);
      if (j && G.on[k] && G.on[k - G.W] && lab[k] !== lab[k - G.W]) zs.add(G.Z[j]);
    }
    const P = new Partition(p, [...xs], [...zs]);
    const got = P.merge(P.pieces.map((c) => lab[G.idx(c.cx, c.cz)] ? 0 : -1)).get(0)?.sort((a, b) => polyArea(b) - polyArea(a))[0];
    add(got && cleanPoly(got, 0.01));
  }
  const near = G.on.slice();
  for (const g of G.groups(G.opened(G.on, 4))) if (!g.cells.some((k) => walk[k])) for (const k of g.cells) near[k] = 0;
  const b = maxRect(near, G.W, [0, 0, G.W, G.H]);
  if (b) { const r = G.rect(b); add([[[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]]); }
  return out;
}

function edgeNear(p: Polygon, q: XZ): { at: XZ; n: XZ; d: number } {
  let best = { at: q, n: [0, 1] as XZ, d: Infinity };
  const r = p[0];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], l = dist(a, b) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    const t = Math.max(Math.min(0.6, l / 2), Math.min(l - Math.min(0.6, l / 2), (q[0] - a[0]) * dx + (q[1] - a[1]) * dz));
    const at: XZ = [a[0] + dx * t, a[1] + dz * t], d = dist(at, q);
    if (d < best.d) best = { at, n: [-dz, dx], d };
  }
  return best;
}

function within(o: Outline, body: Polygon): Outline {
  const ways: Way[] = [], keep: [number, number, number][] = [];
  for (const w of o.ways) {
    const inside: XZ = [w.at[0] + w.n[0] * 0.3, w.at[1] + w.n[1] * 0.3];
    if (inPoly(body, ...inside)) { ways.push(w); continue; }
    const e = edgeNear(body, inside);
    ways.push({ at: e.at, n: e.n, w: Math.max(1.2, Math.min(w.w, 2)), depth: 1.5 });
  }
  for (const k of o.keep) {
    if (inPoly(body, k[0], k[1]) || edgeDist(body, k[0], k[1]) < k[2]) keep.push(k);
    else { const e = edgeNear(body, [k[0], k[1]]); keep.push([e.at[0], e.at[1], 1.2]); }
  }
  const faces: Face[] = [];
  for (const f of o.faces) {
    for (const s of [0, 0.5, 1, 1.5, 2]) {
      const at: XZ = [f.at[0] + f.n[0] * s, f.at[1] + f.n[1] * s];
      if (inPoly(body, at[0] + f.n[0] * 0.3, at[1] + f.n[1] * 0.3)) { const e = edgeNear(body, at).at; faces.push({ ...f, at: !s ? at : f.n[0] ? [e[0], f.at[1]] : [f.at[0], e[1]] }); break; }
    }
  }
  const entry = edgeDist(body, ...o.entry) < 0.3 || inPoly(body, ...o.entry) ? o.entry : edgeNear(body, o.entry).at;
  return { poly: body, ways, faces, keep, entry, ...(o.lit && { lit: o.lit }) };
}

function graft(o: Outline, body: Polygon, c: Carving): Carving {
  const seams: Seam[] = c.seams.slice(), r = body[0];
  const cuts = (ax: number) => [...new Set([...(ax ? c.cutZ : c.cutX), ...o.poly.flat().map((q) => q[ax])])];
  const cx = cuts(0), cz = cuts(1);
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], ax = Math.abs(a[0] - b[0]) > 1e-6 ? 0 : 1, sg = Math.sign(b[ax] - a[ax]);
    const l = Math.abs(b[ax] - a[ax]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    const ts = [0, ...(ax ? cz : cx).map((v) => (v - a[ax]) * sg).filter((t) => t > 0.01 && t < l - 0.01).sort((m, n) => m - n), l];
    const pt = (t: number, s = 0): XZ => [a[0] + dx * t - dz * s, a[1] + dz * t + dx * s];
    let run: { t0: number; t1: number; k: number } | null = null;
    const end = () => { if (run) seams.push({ a: pt(run.t0), b: pt(run.t1), left: run.k, right: 0 }); run = null; };
    for (let n = 0; n + 1 < ts.length; n++) {
      const m = (ts[n] + ts[n + 1]) / 2, k = inPoly(o.poly, ...pt(m, -0.05)) ? c.owner(...pt(m, 0.05)) : 0;
      if (run && run.k === k) { run.t1 = ts[n + 1]; continue; }
      end();
      if (k) run = { t0: ts[n], t1: ts[n + 1], k };
    }
    end();
  }
  return { ...c, seams, owner: (x, z) => (inPoly(body, x, z) ? c.owner(x, z) : 0) };
}

function* compact(o: Outline, G: Cells, walk: Uint8Array): Generator<Carving> {
  const { W, H } = G, n = W * H, held = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    if (!G.on[k]) continue;
    const [x, z] = G.at(k);
    if (o.keep.some(([u, v, m]) => Math.abs(u - x) < m && Math.abs(v - z) < m)) held[k] = 1;
    for (const w of o.ways) {
      const d = (x - w.at[0]) * w.n[0] + (z - w.at[1]) * w.n[1], s = Math.abs((x - w.at[0]) * w.n[1] - (z - w.at[1]) * w.n[0]);
      if (d > -0.2 && d < Math.min(w.depth, 1.6) && s < w.w / 2 + 0.15) held[k] = 1;
    }
  }
  const line = (A: number[], from: number, m: number) => { let i = from; while (i < A.length - 1 && A[i] - A[from] < m - 0.12) i++; return A[i] - A[from] < m - 0.12 ? -1 : i; };
  const before = G.groups(G.opened(G.on, 4));
  if (!before.length) return;
  const home = new Uint8Array(n);
  for (const g of before) if (g.cells.some((k) => walk[k])) for (const k of g.cells) home[k] = 1;
  const total = polyArea(o.poly), cands: { b: [number, number, number, number]; sc: number }[] = [];
  const free = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && G.on[j * W + i] === 1;
  for (const [s, l] of [[2, 2.75], [1.75, 2.5], [2.25, 2.5]]) for (const [w, d] of [[s, l], [l, s]]) {
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!home[j * W + i]) continue;
      const i1 = line(G.X, i, w), j1 = line(G.Z, j, d);
      if (i1 < 0 || j1 < 0) continue;
      let walls = 0, thin = 0;
      const sideLen = (cnt: number, f: (t: number, m: number) => boolean) => {
        let solid = 0;
        for (let t = 0; t < cnt; t++) {
          if (!f(t, 1)) { solid++; continue; }
          let m = 1; while (m < 5 && f(t, m)) m++;
          if (m < 5) thin++;
        }
        if (solid > cnt * 0.8) walls++;
      };
      sideLen(i1 - i, (t, m) => free(i + t, j - m)); sideLen(i1 - i, (t, m) => free(i + t, j1 - 1 + m));
      sideLen(j1 - j, (t, m) => free(i - m, j + t)); sideLen(j1 - j, (t, m) => free(i1 - 1 + m, j + t));
      if (walls < 1 || walls > 3 || thin) continue;
      let ok = true;
      for (let v = j; v < j1 && ok; v++) for (let u = i; u < i1; u++) if (!G.on[v * W + u] || held[v * W + u]) { ok = false; break; }
      if (!ok) continue;
      const r = G.rect([i, j, i1, j1]), c: XZ = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
      if (total - rArea(r) < 16) continue;
      const lit = o.faces.some((f) => f.glass && dist(f.at, c) < 2.2) ? 3 : 0;
      cands.push({ b: [i, j, i1, j1], sc: walls * 4 + rArea(r) - lit - Math.min(8, dist(c, o.entry)) * 0.4 });
    }
  }
  cands.sort((p, q) => q.sc - p.sc);
  const tried: XZ[] = [];
  let made = 0;
  for (const { b } of cands) {
    const r = G.rect(b), c: XZ = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
    if (tried.some((q) => dist(q, c) < 1.5)) continue;
    tried.push(c);
    if (tried.length > 24) break;
    const rest = G.on.slice();
    for (let v = b[1]; v < b[3]; v++) rest.fill(0, v * W + b[0], v * W + b[2]);
    const after = G.groups(G.opened(rest, 4)), main0 = after.find((g) => home[g.cells[0]]);
    if (!main0 || after.length > before.length) continue;
    const live = new Uint8Array(n);
    for (const k of main0.cells) live[k] = 1;
    const door = doorFor(G, b, live, o.entry);
    if (!door) continue;
    const m = maxRect(live, W, [0, 0, W, H]);
    if (!m) continue;
    const main = G.rect(m);
    if (Math.min(rw(main), rd(main)) < 2.7) continue;
    const seams: Seam[] = [];
    const ring: XZ[] = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
    ring.forEach((a, q) => {
      const e = ring[(q + 1) % 4], L = dist(a, e), dx = (e[0] - a[0]) / L, dz = (e[1] - a[1]) / L, ax = Math.abs(dx) > 0.5 ? 0 : 1;
      const cuts = (ax ? G.Z : G.X).map((v) => (v - a[ax]) * (ax ? dz : dx)).filter((t) => t > 1e-6 && t < L - 1e-6).sort((u, v) => u - v);
      const all = [0, ...cuts, L];
      let t0 = -1;
      for (let u = 0; u < all.length; u++) {
        const mid = u + 1 < all.length ? (all[u] + all[u + 1]) / 2 : -1, open = mid >= 0 && inPoly(o.poly, a[0] + dx * mid + dz * 0.05, a[1] + dz * mid - dx * 0.05);
        if (open && t0 < 0) t0 = all[u];
        if (!open && t0 >= 0) { seams.push({ a: [a[0] + dx * t0, a[1] + dz * t0], b: [a[0] + dx * all[u], a[1] + dz * all[u]], left: 1, right: 0 }); t0 = -1; }
      }
    });
    const cell: Cell = { use: 'bathroom', rect: r, host: 0, door };
    yield { rooms: [cell], rects: [main], seams, cutX: [r.x0, r.x1], cutZ: [r.z0, r.z1], owner: (x, z) => (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 ? 1 : 0) };
    if (++made >= 3) return;
  }
}

function doorFor(G: Cells, b: [number, number, number, number], live: Uint8Array, entry: XZ): Cell['door'] | null {
  let best: Cell['door'] | null = null, bs = -Infinity;
  for (let d = 0; d < 4; d++) {
    const v = d & 1, A = v ? G.Z : G.X, B = v ? G.X : G.Z, lo = b[v ? 1 : 0], hi = b[v ? 3 : 2], sg = d === 1 || d === 2 ? 1 : -1;
    const edge = d === 0 ? b[1] : d === 1 ? b[2] : d === 2 ? b[3] : b[0];
    const clear = (t: number) => {
      for (let s = 0; s < 5; s++) {
        const q = sg > 0 ? edge + s : edge - 1 - s, i = v ? q : t, j = v ? t : q;
        if (i < 0 || j < 0 || i >= G.W || j >= G.H || !live[j * G.W + i]) return false;
      }
      return true;
    };
    for (let t = lo; t < hi; t++) {
      if (!clear(t)) continue;
      let u = t + 1; while (u < hi && clear(u)) u++;
      const a0 = A[t], a1 = A[u]; t = u;
      if (a1 - a0 < 1.35) continue;
      const w = 1.1;
      for (const end of [0, 1]) {
        const c = end ? a1 - 0.15 - w / 2 : a0 + 0.15 + w / 2, dir = end ? -1 : 1, at: XZ = v ? [B[edge], c] : [c, B[edge]];
        const across = v ? G.X[b[2]] - G.X[b[0]] : G.Z[b[3]] - G.Z[b[1]];
        const sc = -dist(at, entry) * 0.5 + (A[hi] - A[lo] > across ? 1.5 : 0);
        if (sc > bs) { bs = sc; best = { at, n: v ? [-sg, 0] : [0, -sg], along: v ? [0, dir] : [dir, 0], w }; }
      }
    }
  }
  return best;
}

export function* secondChances(o: Outline, program: (area: number, usable: number) => Program, tried: boolean, reached: (x: number, z: number) => boolean): Generator<{ cut: Carving; prog: Program }> {
  const box = rectOf(o.poly[0]);
  if (Math.max(rw(box), rd(box)) > 80 || o.poly.reduce((s, r) => s + r.length, 0) > 160) return;
  const G = new Cells(o.poly), walk = G.on.map((v, k) => (v && reached(...G.at(k)) ? 1 : 0));
  const fewer = (p: Program): Program[] => [...(p.beds > 1 ? [{ ...p, beds: 1, baths: 1 }] : []), ...(p.beds ? [{ ...p, beds: 0, baths: 1 }] : [])];
  const carve = (q: Outline, p: Program) => { const S = p.baths ? Solver.of(q) : null; return S && carveUnit(S, p); };
  const later: (() => { cut: Carving; prog: Program } | null)[] = [];
  const offer = function* (q: Outline, wrap: (c: Carving) => Carving, skipFirst: boolean) {
    const S = Solver.of(q);
    if (!S) return;
    const prog = program(S.total, S.usable);
    if (!prog.baths) return;
    const cut = skipFirst ? null : carveUnit(S, prog);
    if (cut) yield { cut: wrap(cut), prog };
    if (cut || skipFirst) for (const p of fewer(prog)) later.push(() => { const c = carve(q, p); return c && { cut: wrap(c), prog }; });
  };
  if (tried) yield* offer(o, (c) => c, true);
  for (const body of bodies(o.poly, G, walk)) yield* offer(within(o, body), (c) => graft(o, body, c), false);
  for (const f of later.slice(0, 3)) { const got = f(); if (got) yield got; }
  const prog = program(polyArea(o.poly), polyArea(o.poly));
  if (prog.baths) for (const cut of compact(o, G, walk)) yield { cut, prog };
}

export function reseed(was: number[], W: number, reach: Uint8Array, block: Uint8Array, spread: (k: number) => void, shared: (k: number) => boolean): boolean {
  const had = new Set(was), seen = new Set<number>();
  for (const s of was) {
    if (seen.has(s)) continue;
    const part = [s]; seen.add(s);
    for (let h = 0; h < part.length; h++) for (const m of [part[h] + 1, part[h] - 1, part[h] + W, part[h] - W]) if (had.has(m) && !seen.has(m)) { seen.add(m); part.push(m); }
    if (part.some((k) => reach[k])) continue;
    const k = part.find((k) => !block[k] && shared(k));
    if (k === undefined) return false;
    spread(k);
  }
  return true;
}

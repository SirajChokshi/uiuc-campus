import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorRoom } from '../api.ts';
import { STUDIO } from '../gen/apartments-program.ts';
import { area, polyArea, segDist } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import type { Plan, Wall } from '../plan.ts';

const CELL = 0.75, TREAD = 6;
const TURNS = 4;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a: XZ, b: XZ): XZ => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
function axis(a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  if (Math.abs(dz) <= Math.abs(dx) * 0.08) return Math.sign(dx);
  if (Math.abs(dx) <= Math.abs(dz) * 0.08) return 2 * Math.sign(dz);
  return 0;
}

export interface Run { i: number; j: number }
export function staircases(pts: XZ[]): Run[] {
  const n = pts.length - 1, ax: number[] = [], len: number[] = [];
  for (let k = 0; k < n; k++) { ax.push(axis(pts[k], pts[k + 1])); len.push(gap(pts[k], pts[k + 1])); }
  const step = (k: number) => k + 1 < n && !!ax[k] && !!ax[k + 1] && Math.abs(ax[k]) !== Math.abs(ax[k + 1]) && Math.min(len[k], len[k + 1]) <= CELL && Math.max(len[k], len[k + 1]) <= TREAD;
  const out: Run[] = [];
  for (let k = 0; k < n - 1;) {
    if (!step(k)) { k++; continue; }
    let e = k + 1;
    while (step(e) && ax[e + 1] === ax[e - 1]) e++;
    if (e - k >= TURNS) {
      const body = len.slice(k + 1, e).sort((p, q) => p - q), usual = body[body.length >> 1];
      const lim = Math.max(CELL, usual * 2.5);
      let i = k, j = e;
      if (len[i] > lim) i++;
      if (len[j] > lim) j--;
      if (j - i >= TURNS - 1 && gap(pts[i], pts[j + 1]) > 1.2) out.push({ i, j: j + 1 });
    }
    k = e;
  }
  return out;
}

function simplify(pts: XZ[], tol: number): XZ[] {
  if (pts.length < 3) return pts;
  let far = 0, at = 0;
  for (let k = 1; k < pts.length - 1; k++) { const d = segDist(pts[k][0], pts[k][1], pts[0], pts[pts.length - 1]).d; if (d > far) { far = d; at = k; } }
  return far <= tol ? [pts[0], pts[pts.length - 1]] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

function line(pts: XZ[]): XZ[] {
  const mids: XZ[] = [];
  let depth = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    mids.push(mid(pts[k], pts[k + 1]));
    if (k + 2 < pts.length) depth = Math.max(depth, Math.min(gap(pts[k], pts[k + 1]), gap(pts[k + 1], pts[k + 2])));
  }
  const a = pts[0], b = pts[pts.length - 1], tol = Math.max(0.25, depth * 0.6);
  if (mids.every((m) => segDist(m[0], m[1], a, b).d <= Math.max(0.35, depth))) return [a, b];
  const inner = mids.filter((m) => gap(m, a) > 1 && gap(m, b) > 1);
  const out = simplify([a, ...inner, b], tol);
  for (let k = 1; k < out.length - 1; k++) if (out.length > 3 && (gap(out[k - 1], out[k]) < 1.5 || gap(out[k], out[k + 1]) < 1.5) && mids.every((m) => {
    const l = [...out.slice(0, k), ...out.slice(k + 1)];
    return l.some((q, i) => i > 0 && segDist(m[0], m[1], l[i - 1], q).d <= Math.max(0.45, depth * 1.2));
  })) out.splice(k--, 1);
  return out;
}

const crosses = (a: XZ, b: XZ, c: XZ, d: XZ) => {
  const o = (p: XZ, q: XZ, r: XZ) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const s1 = o(a, b, c), s2 = o(a, b, d), s3 = o(c, d, a), s4 = o(c, d, b), E = 1e-6;
  return ((s1 > E && s2 < -E) || (s1 < -E && s2 > E)) && ((s3 > E && s4 < -E) || (s3 < -E && s4 > E));
};
function tangled(r: XZ[]) {
  for (let i = 0; i < r.length; i++) for (let j = i + 2; j < r.length; j++) {
    if (i === 0 && j === r.length - 1) continue;
    if (crosses(r[i], r[(i + 1) % r.length], r[j], r[(j + 1) % r.length])) return true;
  }
  return false;
}

export function smoothSteps(polys: Polygon[], keep: (i: number) => boolean = () => false): Polygon[] {
  if (!polys.some((p) => p.some((r) => r.length >= 8 && staircases([...r, ...r.slice(0, 8)]).length))) return polys;
  const V: XZ[] = [], ids = new Map<string, number>(), cells = new Map<number, number[]>();
  const cell = (x: number, z: number) => Math.floor(x) * 100000 + Math.floor(z);
  const id = (p: XZ) => {
    const k = `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
    let i = ids.get(k);
    if (i === undefined) { i = V.push(p) - 1; ids.set(k, i); const c = cell(p[0], p[1]); (cells.get(c) ?? cells.set(c, []).get(c)!).push(i); }
    return i;
  };
  const rings = polys.flatMap((p, owner) => p.map((r) => ({ owner, v: r.map(id).filter((q, i, l) => q !== l[(i + 1) % l.length]) })));
  for (const r of rings) r.v = r.v.flatMap((a, i) => {
    const b = r.v[(i + 1) % r.v.length], A = V[a], B = V[b], on: [number, number][] = [];
    for (let x = Math.floor(Math.min(A[0], B[0]) - 0.01); x <= Math.floor(Math.max(A[0], B[0]) + 0.01); x++) for (let z = Math.floor(Math.min(A[1], B[1]) - 0.01); z <= Math.floor(Math.max(A[1], B[1]) + 0.01); z++) {
      for (const q of cells.get(x * 100000 + z) ?? []) if (q !== a && q !== b) { const s = segDist(V[q][0], V[q][1], A, B); if (s.d < 0.005 && s.t > 0 && s.t < 1) on.push([s.t, q]); }
    }
    return [a, ...on.sort((m, n) => m[0] - n[0]).map((q) => q[1])];
  });
  const key = (a: number, b: number) => (a < b ? a * 1e6 + b : b * 1e6 + a);
  const users = new Map<number, number[]>(), near = V.map(() => new Set<number>());
  rings.forEach((r, ri) => r.v.forEach((a, i) => {
    const b = r.v[(i + 1) % r.v.length], k = key(a, b);
    (users.get(k) ?? users.set(k, []).get(k)!).push(ri);
    near[a].add(b); near[b].add(a);
  }));
  const side = (a: number, b: number) => users.get(key(a, b))!.join();
  const joint = V.map((_, i) => { if (near[i].size !== 2) return true; const [a, b] = [...near[i]]; return side(i, a) !== side(i, b); });

  const swapped = new Map<number, { from: number; pts: XZ[]; off?: boolean }>(), done = new Set<number>();
  const walk = (a: number, b: number) => {
    const chain = [a, b];
    done.add(key(a, b));
    while (!joint[chain[chain.length - 1]] && chain[chain.length - 1] !== a) {
      const c = chain[chain.length - 1], nx = [...near[c]].find((q) => q !== chain[chain.length - 2])!;
      done.add(key(c, nx)); chain.push(nx);
    }
    const who = users.get(key(a, b))!;
    if (who.length > 2 || who.some((ri) => keep(rings[ri].owner))) return;
    let pts = chain.map((q) => V[q]);
    pts = pts.filter((q, i) => i === 0 || i === pts.length - 1 || segDist(q[0], q[1], pts[i - 1], pts[i + 1]).d > 0.005);
    const runs = staircases(pts);
    if (!runs.length) return;
    const out: XZ[] = [];
    let k = 0;
    for (const { i, j } of runs) { out.push(...pts.slice(k, i), ...line(pts.slice(i, j + 1)).slice(0, -1)); k = j; }
    out.push(...pts.slice(k));
    const s = { from: a, pts: out };
    for (let i = 0; i + 1 < chain.length; i++) swapped.set(key(chain[i], chain[i + 1]), s);
  };
  for (let a = 0; a < V.length; a++) if (joint[a]) for (const b of near[a]) if (!done.has(key(a, b))) walk(a, b);
  for (const r of rings) {
    if (r.v.length < 8 || r.v.some((q) => joint[q]) || done.has(key(r.v[0], r.v[1]))) continue;
    let best = 0;
    r.v.forEach((q, i) => { const l = (k: number) => gap(V[r.v[k]], V[r.v[(k + 1) % r.v.length]]); if (l(i) > l(best)) best = i; });
    joint[r.v[best]] = true;
    walk(r.v[best], r.v[(best + 1) % r.v.length]);
  }
  if (!swapped.size) return polys;

  const remake = (r: (typeof rings)[number]) => {
    const n = r.v.length, s = r.v.findIndex((q) => joint[q]);
    if (s < 0) return null;
    const out: XZ[] = [];
    let changed = false;
    for (let i = 0; i < n;) {
      const a = r.v[(s + i) % n], w = swapped.get(key(a, r.v[(s + i + 1) % n]));
      if (!w || w.off) { out.push(V[a]); i++; continue; }
      changed = true;
      out.push(...(w.from === a ? w.pts : w.pts.slice().reverse()).slice(0, -1));
      do i++; while (i < n && !joint[r.v[(s + i) % n]]);
    }
    return changed ? out : null;
  };
  const bad = (m: XZ[] | null, i: number) => {
    if (!m) return false;
    const was = rings[i].v.map((q) => V[q]), A = area(was), B = m.length < 3 ? 0 : area(m);
    return A * B <= 0 || Math.abs(A - B) > Math.max(1.5, Math.abs(A) * 0.15) || (tangled(m) && !tangled(was));
  };
  let made = rings.map(remake);
  for (let pass = 0; pass < 4; pass++) {
    const wrong = rings.filter((_, i) => bad(made[i], i));
    if (!wrong.length) break;
    if (pass === 3) return polys;
    for (const r of wrong) r.v.forEach((a, i) => { const w = swapped.get(key(a, r.v[(i + 1) % r.v.length])); if (w) w.off = true; });
    made = rings.map(remake);
  }
  let at = 0;
  return polys.map((p) => p.map((r) => made[at++] ?? r));
}

const square = (p: Polygon) => p.length === 1 && p[0].every((u, i, r) => { const v = r[(i + 1) % r.length]; return Math.abs(u[0] - v[0]) <= 1e-4 || Math.abs(u[1] - v[1]) <= 1e-4; });
const BUILT_IN = new Set(['stair', 'escalator', 'mezzanine', 'balcony', 'rotunda', 'stage', 'pool', 'tiered_seating', 'seating_steps']);
const smoothed = new WeakSet<Polygon>();
export function smoothFloor(polys: Polygon[], src: InteriorRoom[]): Polygon[] {
  if (src.some((r) => r.home || r.kind === 'reserved')) return polys;
  const out = smoothSteps(polys, (i) => {
    const r = src[i];
    return !!r.furniture?.length || !!r.space?.features?.some((g) => BUILT_IN.has(g.feature)) || (r.kind === 'apartment_unit' && square(polys[i]) && polyArea(polys[i]) >= STUDIO);
  });
  if (out !== polys) out.forEach((p, i) => { if (p.some((r, k) => r !== polys[i][k])) smoothed.add(p); });
  return out;
}

const SERVICE = new Set<Kind>(['laundry', 'locker']);
export function noEntry(plan: Plan, w: Wall): boolean {
  const r = plan.rooms[Math.max(w.left, w.right)];
  return !!r && SERVICE.has(r.kind) && smoothed.has(r.poly);
}

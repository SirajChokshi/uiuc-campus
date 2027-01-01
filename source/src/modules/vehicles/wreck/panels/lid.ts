
import { Carving, type Plane, type Volume } from '../../dooranim/clip.ts';
import { pace, type Steps } from '../../dooranim/steps.ts';
import { fillLid } from '../../drive-models/inserts.ts';
import { FINISH } from '../../finish.ts';
import { vehicleGeometry, WHITE_UV } from '../../mesh.ts';
import type { Model, Part } from '../../model.ts';
import { fitPanes } from '../../panes.ts';
import { LID } from './code.ts';
import { copyOf, hingeOf } from './drive-lids/copy.ts';
import { islandsOf, lampAt, welded, wholeOf, type Islands, type Patch, type Room } from './drive-lids/islands.ts';
import { G, GLASS, LIGHT, Plan, SHEET } from './drive-lids/plan.ts';
import { RAYS, rimOf } from './drive-lids/rim.ts';
import { meshOf, readable, S, unpack, type Mesh } from './survey.ts';

export interface Lid {
  parts: Part[];
  hz: number; len: number;
}

function screenFoot(meshes: Mesh[], end: number) {
  let z = NaN, y = NaN;
  for (const { b, part } of meshes) {
    if (!part.glass) continue;
    const want = end > 0 ? 1 : 2;
    for (let o = 0; o < b.length; o += S) {
      if (b[o + 6] !== want || Math.abs(b[o]) > 0.45) continue;
      if (!(b[o + 2] * end >= z * end)) { z = b[o + 2]; y = b[o + 1]; }
    }
  }
  return { z, y };
}

type Foot = { z: number; y: number };

function shaped(B: Float32Array, o: number, m: Model, end: number, foot: Foot) {
  const x0 = B[o], x1 = B[o + 1], y0 = B[o + 2], y1 = B[o + 3], z0 = B[o + 4], z1 = B[o + 5];
  if (Math.abs(x0 + x1) > 0.08) return false;
  const hw = m.spec.w / 2, hl = m.spec.l / 2, w = x1 - x0, len = z1 - z0, tall = y1 - y0;
  const inner = end > 0 ? z1 : z0, outer = end > 0 ? z0 : z1;
  if (hl - Math.abs(outer) > 0.5 || inner * -end < 0.3) return false;
  if (Number.isFinite(foot.z) && (inner - foot.z) * end > (end > 0 ? 0.4 : 0.25)) return false;
  if (end > 0) return w > hw * 1.25 && w < hw * 2.05 && len > 0.6 && len < 2 && tall < 0.55;
  return w > hw * 1.05 && w < hw * 1.8 && len > 0.38 && len < 1.2 && tall < 0.6 && y1 < m.spec.h - 0.15;
}

function fits(p: Patch, end: number) {
  const w = p.x1 - p.x0, len = p.z1 - p.z0;
  if (p.up < 0.3 || p.sheet < p.area * 0.85) return false;
  if (end > 0) return p.up > p.area * 0.6 && p.up > w * len * 0.55;
  return p.up > w * len * 0.45;
}

function roomFor(m: Model, end: number, foot: Foot): Room {
  const hw = m.spec.w / 2, hl = m.spec.l / 2, e = 0.01, front = end > 0;
  let inner = Math.max(0.3, hl - 0.5 - (front ? 2 : 1.2));
  if (Number.isFinite(foot.z)) inner = Math.max(inner, -foot.z * end - (front ? 0.4 : 0.25));
  inner -= e;
  return { x: (hw * (front ? 2.05 : 1.8) + 0.08) / 2 + e, za: front ? -Infinity : inner, zb: front ? -inner : Infinity, tall: (front ? 0.55 : 0.6) + e, top: front ? Infinity : m.spec.h - 0.15 + e };
}

function better(L: Islands, lid: Patch | null, m: Model, end: number, foot: Foot) {
  for (let g = 0; g < L.count; g++) {
    if (!shaped(L.box, g * 6, m, end, foot)) continue;
    const p = L.patch(g);
    if ((!lid || p.up > lid.up) && fits(p, end)) { lid = p; L.chosen = g; }
  }
  return lid;
}

function* planOf({ b, I }: Mesh, lid: Patch): Steps<Plan> {
  const plan = new Plan(lid.x0 - G, lid.x1 + G, lid.z0 - G, lid.z1 + G), n = lid.tris.length;
  for (let i = 0, e; i < n; i = e) { e = Math.min(n, i + pace(1500)); plan.addAll(b, I, lid.tris, i, e); yield; }
  return plan;
}

function* traced(m: Model, meshes: Mesh[], near: (Islands | null)[], end: number, foot: Foot): Steps<{ meshes: Mesh[]; lid: Patch; extra: Patch[] } | null> {
  if (!Number.isFinite(foot.z)) return null;
  const hw = m.spec.w / 2, hl = m.spec.l / 2, sg = -end;
  const plan = end > 0 ? new Plan(-hw, hw, -hl - 0.1, foot.z + 0.1) : new Plan(-hw, hw, foot.z - 0.1, hl + 0.1);
  function* draw(): Steps {
    for (let k = 0; k < meshes.length; k++) {
      const { b, I, part } = meshes[k];
      if (part.glass) { plan.addGlass(b, I, foot.z, sg); continue; }
      const L = near[k];
      if (L) for (let n = 0, e; n < L.n; n = e) { e = Math.min(L.n, n + pace(4000)); plan.addBody(b, I, L.tri, n, e); yield; }
    }
  }
  const c0 = plan.col(-0.12), c1 = plan.col(0.12);
  plan.only(c0, c1);
  yield* draw();
  const Z = (d: number) => foot.z + sg * d, H = (x: number, d: number) => plan.at(x, Z(d)), K = (x: number, d: number) => plan.kind(x, Z(d));
  const most = hl + 0.1 - Math.abs(foot.z);
  let d0 = 0.06;
  while (d0 < 0.4 && !(K(0.1, d0) === SHEET && K(-0.1, d0) === SHEET && K(0.1, d0 + 0.06) === SHEET)) d0 += G;
  if (d0 >= 0.4) return null;
  d0 += 0.03;
  const run = (x: number) => {
    let d = d0 + 0.06, y = H(x, d0);
    if (y < 0) return d0;
    for (; d < most; d += G) {
      const h = H(x, d), k = K(x, d);
      if (h < 0 || k === LIGHT || k === GLASS || Math.abs(h - y) > 0.06 * 0.9) break;
      y = H(x, d - 0.03);
    }
    return d;
  };
  const d1 = Math.min(run(0.12), run(-0.12)) - 0.04, len = d1 - d0;
  if (len < (end > 0 ? 0.6 : 0.36) || len > (end > 0 ? 1.9 : 1.1)) return null;
  if (end < 0 && H(0, d1) > m.spec.h - 0.2) return null;
  plan.except(c0, c1);
  yield* draw();
  const wide = (d: number) => {
    let x = 0.3, y = H(x, d);
    for (; x < hw; x += G) { const h = Math.min(H(x, d), H(-x, d)); if (h < y - 0.035 || K(x, d) === LIGHT || K(-x, d) === LIGHT) break; y = h; }
    return x;
  };
  const w0 = Math.min(wide(d0 + len * 0.2) - 0.1, hw * (end > 0 ? 0.8 : 0.68)), w1 = Math.min(w0, wide(d0 + len * 0.7) - 0.1);
  if (w1 < hw * 0.5) return null;
  let good = 0, all = 0;
  for (let d = d0; d < d1; d += G) for (let x = -w1; x <= w1; x += G) { all++; if (K(x, d) === SHEET) good++; }
  if (good < all * 0.8) return null;

  const y0 = H(0, d0 + 0.03), y1 = H(0, d1 - 0.03);
  const bow = end > 0 ? Math.min(0.18, Math.max(0.06, d1 - run(w1 * 0.85))) : 0.05, mid = w1 * 0.45;
  const outline: [number, number][] = [[-w0, d0], [w0, d0], [w1, d1 - bow], [mid, d1], [-mid, d1], [-w1, d1 - bow]];
  const planes: Plane[] = outline.map(([x, d], i) => {
    const [x2, d2] = outline[(i + 1) % outline.length], z = Z(d), ex = x2 - x, ez = Z(d2) - z, l = Math.hypot(ex, ez);
    let nx = -ez / l, nz = ex / l;
    if (nx * -x + nz * (Z(d0 + len / 2) - z) < 0) { nx = -nx; nz = -nz; }
    return [nx, 0, nz, -(nx * x + nz * z)];
  });
  const slope = (y1 - y0) / (Z(d1) - Z(d0)), floor = y0 - slope * Z(d0) - 0.09;
  planes.push([0, 1, -slope, -floor]);
  const za = Math.min(Z(d0), Z(d1)), zb = Math.max(Z(d0), Z(d1));
  const vol: Volume = { planes, lo: [-w0, Math.min(y0, y1) - 0.15, za], hi: [w0, Math.max(y0, y1) + 0.2, zb] };
  const C = new Carving(meshes.map((q) => q.part));
  const lists = near.map((L) => (L ? skinIn(L, vol) : []));
  const got = yield* C.cut(C.begin(), [vol], [], lists, 0);
  if (!got.parts.length) return null;
  const out = got.parts.map(meshOf), ps: Patch[] = [];
  for (let k = 0; k < out.length; k++) {
    const p = wholeOf(out[k], k);
    if (p) ps.push(p);
    yield;
  }
  ps.sort((a, b) => b.up - a.up);
  if (!ps.length || ps.reduce((s, p) => s + p.up, 0) < (w0 + w1) * len * 0.7) return null;
  return { meshes: out, lid: ps[0], extra: ps.slice(1) };
}

function skinIn({ src: { b, I }, tri, n }: Islands, vol: Volume) {
  const out: number[] = [], [x0, y0, z0] = vol.lo, [x1, y1, z1] = vol.hi;
  for (let i = 0; i < n; i++) {
    const t = tri[i], A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S, za = b[A + 2], zb = b[B + 2], zc = b[C + 2];
    if ((za >= z1 && zb >= z1 && zc >= z1) || (za <= z0 && zb <= z0 && zc <= z0)) continue;
    if (!(b[A + 4] > 0.2) || lampAt(b, A)) continue;
    if (Math.max(b[A + 1], b[B + 1], b[C + 1]) <= y0 || Math.min(b[A + 1], b[B + 1], b[C + 1]) >= y1) continue;
    if (Math.max(b[A], b[B], b[C]) < x0 || Math.min(b[A], b[B], b[C]) > x1) continue;
    out.push(t);
  }
  return out;
}

export function* cutLid(m: Model, parts: Part[], end: number): Steps<Lid | null> {
  if (!parts.length || !parts.every(readable)) return null;
  yield* unpack(parts);
  for (const p of parts) if (p.glass) fitPanes(p.geo);
  let meshes = parts.map(meshOf);
  const foot = screenFoot(meshes, end), sg = -end;
  const near: (Islands | null)[] = [];
  let lid: Patch | null = null, own: Islands | null = null;
  for (let k = 0; k < meshes.length; k++) {
    const { part } = meshes[k], L = part.glass || part.skin?.alphaTest ? null : yield* islandsOf(meshes[k], k, sg);
    near.push(L);
    if (!L) continue;
    lid = better(L, lid, m, end, foot);
    if (L.chosen >= 0) own = L;
  }
  if (!lid) {
    const room = roomFor(m, end, foot);
    for (const L of near) {
      const W = L && (yield* welded(L, room));
      if (!W) continue;
      lid = better(W, lid, m, end, foot);
      if (W.chosen >= 0) own = W;
    }
  }
  let extra: Patch[] = [], whole = false, drawn: Plan | null = null;
  if (lid) {
    const { b, I } = meshes[lid.k];
    if (end > 0) {
      const half = (lid.x1 - lid.x0) / 2, fore = lid.z0 + (lid.z1 - lid.z0) / 2;
      let mid = 9, low = 9;
      for (const t of lid.tris) for (let j = 0; j < 3; j++) {
        const o = I[t + j] * S;
        if (b[o + 2] > fore) continue;
        if (Math.abs(b[o]) < half * 0.3) mid = Math.min(mid, b[o + 1]);
        low = Math.min(low, b[o + 1]);
      }
      if (mid < 9 && mid - low > 0.1) return null;
    }
    const plan = (drawn = yield* planOf(meshes[lid.k], lid));
    const all: Patch[][] = near.map((L) => (L ? L.all() : []));

    let over = 0;
    for (const list of all) for (let g = 0; g < list.length; g++) {
      const p = list[g];
      if (p.k === lid.k && own!.holds(g)) continue;
      if (p.x1 < lid.x0 || p.x0 > lid.x1 || p.z1 < lid.z0 || p.z0 > lid.z1 || p.y1 < lid.y0 - 0.02) continue;
      const Q = meshes[p.k];
      let inside = 0, above = 0, n = 0;
      const stride = Math.max(1, Math.floor(p.tris.length / 60));
      for (let i = 0; i < p.tris.length; i += stride) {
        const t = p.tris[i], A = Q.I[t] * S, B = Q.I[t + 1] * S, C = Q.I[t + 2] * S;
        const x = (Q.b[A] + Q.b[B] + Q.b[C]) / 3, y = (Q.b[A + 1] + Q.b[B + 1] + Q.b[C + 1]) / 3, z = (Q.b[A + 2] + Q.b[B + 2] + Q.b[C + 2]) / 3, top = plan.at(x, z);
        n++;
        if (top < -1) continue;
        inside++;
        if (y > top - 0.03) above++;
      }
      if (!above) continue;
      const within = p.x0 > lid.x0 - 0.04 && p.x1 < lid.x1 + 0.04 && p.z0 > lid.z0 - 0.06 && p.z1 < lid.z1 + 0.06;
      if (within && inside > n * 0.6 && above > n * 0.4 && p.area < lid.area * 0.5) extra.push(p);
      else if (p.up > 0.05) over += (p.up * above) / n;
    }
    if (over > lid.up * 0.2) return null;
    yield* fillLid(meshes, lid, all, extra, end);
    yield;
  } else {
    const t = yield* traced(m, meshes, near, end, foot);
    if (!t) return null;
    ({ meshes, lid, extra } = t); whole = true;
    for (const p of extra) { lid.x0 = Math.min(lid.x0, p.x0); lid.x1 = Math.max(lid.x1, p.x1); lid.z0 = Math.min(lid.z0, p.z0); lid.z1 = Math.max(lid.z1, p.z1); }
  }
  const M = meshes[lid.k];
  if (end < 0 && lid.y1 - lid.y0 > 0.22) {
    const cut = lid.y1 - 0.2, { b, I } = M, top = drawn ?? (yield* planOf(M, lid));
    const deck = (p: Patch): Patch => {
      const { b, I } = meshes[p.k], on = (o: number) => b[o + 1] > cut && b[o + 1] > Math.max(top.at(b[o], b[o + 2] - 0.08), top.at(b[o], b[o + 2] - 0.04), top.at(b[o], b[o + 2])) - 0.05;
      p.keep(p.tris.filter((t) => on(I[t] * S) && on(I[t + 1] * S) && on(I[t + 2] * S)));
      return p;
    };
    lid = deck(lid); extra = extra.map(deck).filter((p) => p.tris.length);
    if (lid.tris.length < 8) return null;
    let z1 = -9;
    for (const t of lid.tris) for (let j = 0; j < 3; j++) z1 = Math.max(z1, b[I[t + j] * S + 2]);
    lid.z1 = z1;
    if (z1 - lid.z0 < 0.3) return null;
  }
  const inner = end > 0 ? lid.z1 : lid.z0, outer = end > 0 ? lid.z0 : lid.z1;
  const sets: [Mesh, number[]][] = [[M, lid.tris]];
  if (whole) for (const p of extra) sets.push([meshes[p.k], p.tris]);
  const hinge = new Float64Array(2);
  for (const [q, tris] of sets) hingeOf(q, tris, inner, hinge);
  if (!hinge[1]) return null;
  const hy = hinge[0] / hinge[1];
  const hz = inner + end * 0.04, len = Math.abs(outer - hz);

  const cx = (lid.x0 + lid.x1) / 2, cz = (lid.z0 + lid.z1) / 2;
  const rim = yield* rimOf(sets, cx, cz, (lid.x1 - lid.x0) / 2, (lid.z1 - lid.z0) / 2), N = rim.length / 3;
  if (N < RAYS * 0.6) return null;
  const outs = new Map<number, number[][]>([[lid.k, [lid.tris]]]);
  for (const p of extra) { const o = outs.get(p.k); if (o) o.push(p.tris); else outs.set(p.k, [p.tris]); }
  const made: Part[] = [];
  for (const [k, lists] of outs) { made.push(copyOf(meshes[k], lists, hy, hz)); yield; }

  const bay: number[] = [], idx: number[] = [];
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, shade: number, lift: boolean) => {
    bay.push(x, y, z, nx, ny, nz, shade, shade, shade * 1.08, 1, 0, 0, 0, WHITE_UV[0], WHITE_UV[1], hy, lift ? LID : 0, hz, 0);
  };
  for (let i = 0; i < N; i++) {
    const x = rim[i * 3], y = rim[i * 3 + 1], z = rim[i * 3 + 2], l = Math.hypot(x - cx, z - cz) || 1, nx = (x - cx) / l, nz = (z - cz) / l;
    put(x - nx * 0.008, y - 0.006, z - nz * 0.008, nx, -0.5, nz, 0.01, true);
    put(x - nx * 0.008, y - 0.05, z - nz * 0.008, nx, -0.5, nz, 0.004, false);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2, c = ((i + 1) % N) * 2;
    idx.push(a, c, c + 1, a, c + 1, a + 1, a, c + 1, c, a, a + 1, c + 1);
  }
  const dark: Part = { geo: vehicleGeometry(Float32Array.from(bay), Uint16Array.from(idx)), skin: null };
  made.push(dark);
  return { parts: made, hz, len };
}

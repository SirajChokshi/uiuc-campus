
import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { piece, triCount } from './walkin-leaf-cut.ts';
import type { Found, Share } from './walkin-leaf-find.ts';
import { emptyBox, gather, join, partsOf, sourcesNear, type Box, type Frame, type Part, type Source } from './walkin-leaf-near.ts';
import { TURN } from './walkin-leaf-sweep.ts';
import { CLEAR, layout, type Layout } from './walkin-dh-union.ts';
import { drawnOf, Room, setAside, type Soup } from './walkin-dh-union-room.ts';
import { apply, beside, build, donor, Edit, Faces, hang, lift, onlyCut, others, type Donor, type P3, type Vol } from './walkin-dh-union-mesh.ts';

export interface Ask { id: string; s: number; width: number; height: number; dy: number; landing: number; pair: boolean }
export interface Made {
  id: string; s: number; L: Layout; found: Found;
  half: number; wall: number;
  solid: Vol[];
  aside: boolean;
}

const TAG = { walkinSteps: true, walkinSill: true, walkinRest: true };
const SLAB = 0.11, CHEEK = 0.12, RAIL = 0.9;

export function roomFor(room: Room, s0: number, s1: number, from: number, but?: ReadonlySet<object>) {
  const mid = (s0 + s1) / 2, lane = Math.max(0.3, (s1 - s0) / 2 - 0.45);
  return Math.min(room.run(s0, s1, from, 4, but) - 0.1, room.run(mid - lane, mid + lane, from, 4, but) - CLEAR);
}

interface Leaves { parts: { P: Part; leaf: number }[]; box: Box }

function leavesIn(all: Part[], q: Ask): Leaves | null {
  const hw = q.width / 2, e = 0.025;
  const inside = all.filter((P) => P.box[0] >= q.s - hw - e && P.box[3] <= q.s + hw + e && P.box[1] >= -0.05 && P.box[4] <= q.height + e && P.box[2] >= -SLAB && P.box[5] <= SLAB);
  const box = emptyBox();
  for (const P of inside) if (!P.src.glass) join(box, P.box);
  if (!(box[4] - box[1] > q.height * 0.8) || !(box[3] - box[0] > q.width * 0.8)) return null;
  const mid = (box[0] + box[3]) / 2;
  const parts = inside.filter((P) => !q.pair || P.box[3] <= mid + 0.03 || P.box[0] >= mid - 0.03).map((P) => ({ P, leaf: q.pair && P.cs > mid ? 1 : 0 }));
  if (q.pair && (!parts.some((p) => p.leaf === 0) || !parts.some((p) => p.leaf === 1))) return null;
  return { parts, box };
}

export function* rework(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D>, solid: Soup, f: Frame, asks: Ask[], undo: (() => void)[]): Steps<Made[]> {
  root.updateMatrixWorld(true);
  const lo = Math.min(...asks.map((q) => q.s - q.width / 2)) - 0.6, hi = Math.max(...asks.map((q) => q.s + q.width / 2)) + 0.6;
  const top = Math.max(...asks.map((q) => q.height)) + 1.6;
  const R = { c: (lo + hi) / 2, s: (hi - lo) / 2, y0: Math.min(0, ...asks.map((q) => q.dy)) - 0.3, y1: top, a0: -3, a1: 0.5 };
  const at = new THREE.Vector3(f.x, f.y + 1, f.z);
  const more = others(root, skip, (b) => b.distanceToPoint(at) < R.s + 3);
  const srcs = yield* gather([...sourcesNear(root, f, R, '', skip), ...more], f, R);
  const near = srcs.filter((S) => !onlyCut(S)).flatMap((S) => partsOf(S, (i) => { const p = S.p, k = i * 9; return Math.max(p[k + 2], p[k + 5], p[k + 8]) > -0.2 && Math.min(p[k + 2], p[k + 5], p[k + 8]) < 0.2; }));
  yield;
  const edits = new Map<Source, Edit>(), edit = (S: Source) => { let E = edits.get(S); if (!E) edits.set(S, (E = new Edit(S))); return E; };
  const later: (() => void)[] = [], made: Made[] = [];
  const room = new Room(solid, f, lo - 3, hi + 3);
  for (const q of asks) { const L = layout(q.dy, q.landing); if (L) room.keep([q.s - q.width / 2 - CHEEK - 0.05, 0, L.end - 1, q.s + q.width / 2 + CHEEK + 0.05, 2, 0]); }
  const take = (S: Source, tris: number[]) => {
    const own = srcs.find((o) => o.mesh === S.mesh);
    if (!own) return false;
    const E = edit(own);
    for (const t of tris) E.gone.add(t);
    return true;
  };

  for (const q of asks) {
    yield;
    const got = leavesIn(near, q);
    if (!got) continue;
    const B = got.box, mid = (B[0] + B[3]) / 2, hw = (B[3] - B[0]) / 2, half = hw + 0.04;
    let wall = -0.15;
    for (const P of near) if (!P.src.glass && P.box[2] > -0.6 && P.box[5] > -0.05 && P.box[4] > 1.5 && P.box[0] < mid + hw + 0.2 && P.box[3] > mid - hw - 0.2 && P.w < q.width + 1) wall = Math.min(wall, P.box[2]);
    const from = -wall + 0.15, landing = Math.max(q.landing, -wall + 0.3), full = layout(q.dy, landing);
    let L = layout(q.dy, landing, roomFor(room, mid - half, mid + half, from)), aside = false;
    if (full && !L) {
      const things = room.inWay(mid - half, mid + half, from, -full.end + CLEAR), then = things && layout(q.dy, landing, roomFor(room, mid - half, mid + half, from, things));
      if (things && then) {
        const moves: { to: [number, number]; parts: Part[] }[] = [];
        for (const t of things) {
          const to = room.own(t) ? room.spot(t, mid, half + CHEEK, wall, then.end) : null, parts = to ? yield* drawnOf(root, skip, f, t.box) : [];
          if (!to || !parts.length) break;
          moves.push({ to, parts }); undo.push(room.shift(t, to));
        }
        if (moves.length === things.size) { for (const { to, parts } of moves) setAside(parts, f, to, take, later, undo); L = then; aside = true; }
        else for (let i = 0; i < moves.length; i++) undo.pop()!();
      }
    }
    if (!L) continue;
    const dy = L.dy, head = B[4], s0 = mid - half, s1 = mid + half;

    const mine = new Set<Part>();
    for (const { P } of got.parts) { mine.add(P); const E = edit(P.src); for (const i of P.t) E.gone.add(P.src.tri[i]); }

    const over = near.filter((P) => !mine.has(P) && P.box[1] >= head - 0.03 && P.box[0] >= B[0] - 0.5 && P.box[3] <= B[3] + 0.5 && P.box[2] >= -SLAB && P.box[5] <= SLAB);
    const crown = Math.max(head, ...over.map((P) => P.box[4]));

    const flat = (S: Source, c: P3, n: P3) => Math.abs(n[1]) > 0.95 && Math.abs(c[1]) < 0.05 && c[2] < wall && !/rug|carpet|\bmat\b|runner/i.test(S.mat.name);
    const floor = donor(srcs, (S, c, n) => flat(S, c, n) && /terr|stone|marb|granite|concrete/i.test(S.mat.name)) ?? donor(srcs, flat);
    const upright = (c: P3, n: P3) => Math.abs(n[2]) > 0.95 && c[2] > -0.5 && c[2] < 0.1 && c[1] > 0.2 && c[1] < 2.5;
    const wood = donor(srcs, (S, c, n) => upright(c, n) && Math.abs(c[0] - mid) < 2.5 && /wood|oak|panel/i.test(S.mat.name))
      ?? donor(srcs, (_S, c, n) => upright(c, n) && Math.abs(c[0] - mid) < 3);
    if (!floor) { for (const { P } of got.parts) for (const i of P.t) edit(P.src).gone.delete(P.src.tri[i]); continue; }
    const trim = wood ?? floor;

    const vols: Vol[] = [];
    if (dy > 0) {
      const span = crown - head, squeeze = span > dy + 0.3;
      if (squeeze) {
        const by = new Map<Source, number[]>();
        for (const P of over) { const E = edit(P.src); let l = by.get(P.src); if (!l) by.set(P.src, (l = [])); for (const i of P.t) { E.gone.add(P.src.tri[i]); l.push(P.src.tri[i]); } }
        const k = (span - dy) / span;
        later.push(() => { for (const [S, l] of by) { const g = piece(S.g, l); lift(g, S.mesh, f, (y) => crown - (crown - y) * k); hang(S.mesh, beside(S.mesh, g, `${S.mesh.name}:over`, {}), undo); } });
      }
      vols.push([B[0] + 0.005, 0.05, wall - 0.05, B[3] - 0.005, head + dy, 0.4]);
    } else {
      vols.push([B[0] + 0.005, dy - 0.05, wall - 0.05, B[3] - 0.005, 0.3, 0.4]);
      vols.push([s0, dy - 0.1, L.end, s1, 0.08, wall + 0.02]);
    }
    for (const S of srcs) {
      if (S.box[3] < s0 || S.box[0] > s1) continue;
      const E = edit(S);
      for (let i = 0; i < S.tri.length; i++) E.cut(i, vols);
    }

    const F = new Faces();
    dress(F, L, s0, s1, wall, floor, trim);
    const j0 = B[0], j1 = B[3], back = wall - 0.01, front = 0.04;
    if (dy < 0) {
      F.box(trim, [j0 - 0.08, dy, back, j0, 0.02, front], 'y0 y1');
      F.box(trim, [j1, dy, back, j1 + 0.08, 0.02, front], 'y0 y1');
      const t0 = head + dy, t1 = head + 0.01, bar = 0.07, n = q.pair ? 2 : 1, w = (j1 - j0) / n;
      F.box(trim, [j0, t0, -0.03, j1, t1, 0.01], 's0 s1 y1', 0.7);
      F.box(trim, [j0, t0, -0.06, j1, t0 + bar, 0.03], 's0 s1');
      F.box(trim, [j0, t1 - bar, -0.06, j1, t1, 0.03], 's0 s1 y1');
      for (let i = 0; i <= n; i++) { const s = Math.min(j1 - bar / 2, Math.max(j0 + bar / 2, j0 + i * w)); F.box(trim, [s - bar / 2, t0 + bar, -0.06, s + bar / 2, t1 - bar, 0.03], 'y0 y1'); }
      F.quad(floor, [0, 1, 0], [[j0, dy, wall], [j1, dy, wall], [j1, dy, 0.25], [j0, dy, 0.25]]);
    } else {
      F.box(trim, [j0, 0, back, j1, dy, 0.1], 'y0 s0 s1');
    }

    const found = moved(got, q, f, dy, undo, later);
    later.push(() => build(F, f, 'walkin-steps', TAG, undo));
    const y0 = Math.min(0, dy), y1 = Math.max(0, dy) + 1.2;
    made.push({ id: q.id, s: mid, L, found, half, wall, aside, solid: [[s0 - CHEEK, y0, L.end, s0, y1, wall], [s1, y0, L.end, s1 + CHEEK, y1, wall]] });
  }
  yield;
  for (const E of edits.values()) apply(E, undo);
  for (const l of later) l();
  return made;
}

function moved(got: Leaves, q: Ask, f: Frame, dy: number, undo: (() => void)[], later: (() => void)[]): Found {
  const B = got.box, mid = (B[0] + B[3]) / 2, groups = new Map<string, { S: Source; leaf: number; tris: number[] }>();
  for (const { P, leaf } of got.parts) {
    const k = `${P.src.mesh.id}:${leaf}`;
    let G = groups.get(k);
    if (!G) groups.set(k, (G = { S: P.src, leaf, tris: [] }));
    for (const i of P.t) G.tris.push(P.src.tri[i]);
  }
  const shares: Share[] = [], gone = new Map<Source, Set<number>>();
  later.push(() => {
    for (const { S, leaf, tris } of groups.values()) {
      const g = piece(S.g, tris);
      lift(g, S.mesh, f, (y) => y + dy);
      const m = hang(S.mesh, beside(S.mesh, g, `${S.mesh.name}:leaf`, { walkinRest: true }), undo);
      const n = triCount(g), all = Array.from({ length: n }, (_, i) => i);
      const src: Source = { ...S, mesh: m, g, own: true, tri: all, p: [], box: B, whole: B };
      shares.push({ src, leaf, tris: all, cut: [], backs: [], cutBacks: [] });
      gone.set(src, new Set(all));
    }
  });
  const a = (B[2] + B[5]) / 2, slab = got.parts.filter((p) => !p.P.src.glass && p.P.h > 1).map((p) => p.P);
  const a0 = Math.min(...slab.map((P) => P.box[2])), a1 = Math.max(...slab.map((P) => P.box[5])), c = slab.length ? (a0 + a1) / 2 : a;
  const leaves = (q.pair ? [{ s0: B[0], s1: mid, side: -1 }, { s0: mid, s1: B[3], side: 1 }] : [{ s0: B[0], s1: B[3], side: -1 }]).map((l) => ({ ...l, turnIn: 0, turnOut: TURN }));
  return {
    f: { ...f, y: f.y + dy }, s0: B[0], s1: B[3], y0: Math.max(0, B[1]), y1: B[4], a: c, half: slab.length ? Math.min(0.06, (a1 - a0) / 2) : 0.03,
    reach: Math.max(c - B[2], B[5] - c), kind: 'swing', swing: 'out', leaves, shares, gone, how: 'merged', cover: 1, left: 0, leftSolid: 0, holed: false, roomIn: false, roomOut: true,
  };
}

export function dress(F: Faces, L: Layout, s0: number, s1: number, wall: number, floor: Donor, trim: Donor) {
  const up = L.dy < 0, nose = 0.025, lip = 0.035;
  let y = L.dy, a = wall;
  for (const r of L.risers) {
    const t = r.t;
    if (up) {
      F.quad(floor, [0, 1, 0], [[s0, y, t], [s1, y, t], [s1, y, a], [s0, y, a]]);
      F.quad(floor, [0, 0, 1], [[s0, y, t], [s1, y, t], [s1, r.y - lip, t], [s0, r.y - lip, t]], 0.62);
      F.box(floor, [s0, r.y - lip, t, s1, r.y, t + nose], 'a0 s0 s1', 1.08);
      for (const [s, k] of [[s0, 1], [s1, -1]] as const) F.quad(trim, [k, 0, 0], [[s, y, t], [s, y, a], [s, 0, a], [s, 0, t]], 0.8);
    } else {
      F.quad(floor, [0, 1, 0], [[s0, y, t], [s1, y, t], [s1, y, a], [s0, y, a]]);
      F.quad(floor, [0, 0, -1], [[s0, r.y, t], [s1, r.y, t], [s1, y - lip, t], [s0, y - lip, t]], 0.62);
      F.box(floor, [s0, y - lip, t - nose, s1, y, t], 'a1', 1.08);
      for (const [s, k] of [[s0, -1], [s1, 1]] as const) F.quad(trim, [k, 0, 0], [[s, 0, t], [s, 0, a], [s, y, a], [s, y, t]], 0.8);
    }
    y = r.y; a = t;
  }
  const first = -L.landing;
  for (const k of [-1, 1]) {
    const e = k < 0 ? s0 : s1, o = e + k * CHEEK, c0 = Math.min(e, o), c1 = Math.max(e, o), m = (c0 + c1) / 2;
    if (up) F.box(trim, [c0, 0, L.end, c1, 0.06, wall], 'y0');
    const post = (t: number, base: number) => { F.box(trim, [m - 0.045, base, t - 0.045, m + 0.045, base + RAIL + 0.05, t + 0.045], 'y0'); F.box(trim, [m - 0.06, base + RAIL + 0.05, t - 0.06, m + 0.06, base + RAIL + 0.08, t + 0.06]); };
    const t0 = Math.min(wall - 0.06, first + 0.1), t1 = L.end + 0.05, b0 = up ? 0.06 : L.dy, b1 = up ? 0.06 : L.rise;
    post(t0, b0); post(t1, b1);
    const r0 = b0 + RAIL, r1 = b1 + RAIL, w = 0.03;
    F.quad(trim, [0, 1, 0], [[m - w, r0, t0], [m + w, r0, t0], [m + w, r1, t1], [m - w, r1, t1]]);
    F.quad(trim, [0, -1, 0], [[m - w, r0 - 0.05, t0], [m + w, r0 - 0.05, t0], [m + w, r1 - 0.05, t1], [m - w, r1 - 0.05, t1]], 0.6);
    for (const d of [-1, 1]) F.quad(trim, [d, 0, 0], [[m + d * w, r0 - 0.05, t0], [m + d * w, r1 - 0.05, t1], [m + d * w, r1, t1], [m + d * w, r0, t0]], 0.8);
    const n = Math.max(1, Math.round((t0 - t1) / 0.16));
    for (let i = 1; i < n; i++) {
      const u = i / n, t = t0 + (t1 - t0) * u, top = r0 + (r1 - r0) * u - 0.04;
      let base = up ? 0.06 : L.dy;
      if (!up) for (const r of L.risers) if (t < r.t) base = r.y;
      F.box(trim, [m - 0.012, base, t - 0.012, m + 0.012, top, t + 0.012], 'y0 y1');
    }
  }
}

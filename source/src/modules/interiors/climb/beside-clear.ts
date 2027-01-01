import type { Polygon, XZ } from '../../../core/data.ts';
import { carve, carving, prisms, type Carve } from '../carve.ts';
import { inPoly, inRect, overlaps, rectOf, type Rect } from '../geom.ts';
import type { Buf, Mesher } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import { edgeOf } from './beside-edge.ts';
import { without } from './tall-plan.ts';

const PUSH = 0.6;
const TOL = 0.004;
const GAP = 0.005;
const CELL = 2;

interface Edge { a: XZ; b: XZ; nx: number; nz: number; len: number }
interface Clear { own: Polygon[]; open: Polygon[]; ownBox: Rect[]; openBox: Rect[]; edges: Map<string, Edge[]>; cut?: Carve | null; seen: Map<string, XZ | null> }

const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
const within = (list: Polygon[], boxes: Rect[], x: number, z: number) => list.some((p, i) => inRect(boxes[i], x, z) && inPoly(p, x, z));

const clears = new WeakMap<Plan, Clear | null>();
function clearOf(p: Plan): Clear | null {
  if (clears.has(p)) return clears.get(p)!;
  const e = edgeOf(p);
  if (!e) { clears.set(p, null); return null; }
  const C: Clear = { own: e.own, open: e.open, ownBox: e.own.map((q) => rectOf(q[0])), openBox: e.open.map((q) => rectOf(q[0])), edges: new Map(), seen: new Map() };
  const add = (a: XZ, b: XZ, nx: number, nz: number) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.005) return;
    const edge = { a, b, nx, nz, len };
    for (let i = Math.floor((Math.min(a[0], b[0]) - PUSH) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + PUSH) / CELL); i++)
      for (let j = Math.floor((Math.min(a[1], b[1]) - PUSH) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + PUSH) / CELL); j++) {
        const k = `${i},${j}`, l = C.edges.get(k);
        if (l) l.push(edge); else C.edges.set(k, [edge]);
      }
  };
  for (const poly of [...e.own, ...e.open]) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.005) continue;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, n = Math.max(1, Math.ceil(len / 0.25));
    let from = 0, side = 0;
    for (let k = 0; k <= n; k++) {
      let s = 0;
      if (k < n) {
        const t = ((k + 0.5) * len) / n, x = a[0] + dx * t, z = a[1] + dz * t;
        const l = inside(C, x - dz * 0.02, z + dx * 0.02), r = inside(C, x + dz * 0.02, z - dx * 0.02);
        s = l === r ? 0 : l ? -1 : 1;
      }
      if (s === side) continue;
      if (side) add([a[0] + (dx * len * from) / n, a[1] + (dz * len * from) / n], [a[0] + (dx * len * k) / n, a[1] + (dz * len * k) / n], -dz * side, dx * side);
      from = k; side = s;
    }
  }
  clears.set(p, C);
  return C;
}

const inside = (C: Clear, x: number, z: number) => within(C.own, C.ownBox, x, z) && !within(C.open, C.openBox, x, z);

function wayOut(C: Clear, x: number, z: number): XZ | null {
  if (!inside(C, x, z)) return null;
  const k = `${Math.round(x * 1000)},${Math.round(z * 1000)}`, had = C.seen.get(k);
  if (had !== undefined) return had;
  let best: XZ | null = null, bd = PUSH, on = false;
  for (const e of C.edges.get(key(x, z)) ?? []) {
    const dx = (e.b[0] - e.a[0]) / e.len, dz = (e.b[1] - e.a[1]) / e.len, t = Math.max(0, Math.min(e.len, (x - e.a[0]) * dx + (z - e.a[1]) * dz));
    const u = e.a[0] + dx * t, v = e.a[1] + dz * t, d = Math.hypot(u - x, v - z);
    if (d <= TOL) { on = true; break; }
    if (d >= bd) continue;
    const out: XZ = [u + e.nx * GAP, v + e.nz * GAP];
    if (inside(C, out[0], out[1])) continue;
    best = out; bd = d;
  }
  const r = on ? null : best;
  C.seen.set(k, r);
  return r;
}

const deep = (C: Clear, x: number, z: number) => inside(C, x, z) && !(C.edges.get(key(x, z)) ?? []).some((e) => {
  const dx = (e.b[0] - e.a[0]) / e.len, dz = (e.b[1] - e.a[1]) / e.len, t = Math.max(0, Math.min(e.len, (x - e.a[0]) * dx + (z - e.a[1]) * dz));
  return Math.hypot(e.a[0] + dx * t - x, e.a[1] + dz * t - z) <= 0.02;
});

function cutOf(p: Plan, C: Clear) {
  if (C.cut !== undefined) return C.cut;
  const top = Math.max(p.height, ...p.rooms.map((r) => r.h));
  return (C.cut = carving(C.own.flatMap((q) => without(q, C.open)).flatMap((q) => prisms(q, -0.05, top + 0.05, -0.01))));
}

function clip(b: Buf, K: Carve, C: Clear) {
  const P = b.pos, keep: number[] = [];
  let hit = false;
  for (let i = 0; i < b.idx.length; i += 3) {
    const A = b.idx[i], B = b.idx[i + 1], D = b.idx[i + 2];
    const x = (P[A * 3] + P[B * 3] + P[D * 3]) / 3, z = (P[A * 3 + 2] + P[B * 3 + 2] + P[D * 3 + 2]) / 3;
    const mid = (u: number, v: number) => {
      const n = Math.max(2, Math.min(60, Math.ceil(Math.hypot(P[v * 3] - P[u * 3], P[v * 3 + 2] - P[u * 3 + 2]) / 0.2)));
      for (let k = 1; k < n; k++) if (deep(C, P[u * 3] + ((P[v * 3] - P[u * 3]) * k) / n, P[u * 3 + 2] + ((P[v * 3 + 2] - P[u * 3 + 2]) * k) / n)) return true;
      return false;
    };
    const parts = deep(C, x, z) || mid(A, B) || mid(B, D) || mid(D, A) ? carve(K, P, A, B, D) : null;
    if (!parts) { keep.push(A, B, D); continue; }
    hit = true;
    for (const q of parts) {
      const base = b.n;
      for (const [u, y, v, s, t] of q) {
        const w = 1 - s - t, mix = (a: number[], n: number, k: number) => a[A * n + k] * w + a[B * n + k] * s + a[D * n + k] * t;
        b.pos.push(u, y, v);
        b.nor.push(mix(b.nor, 3, 0), mix(b.nor, 3, 1), mix(b.nor, 3, 2));
        b.uv.push(mix(b.uv, 2, 0), mix(b.uv, 2, 1));
        b.col.push(mix(b.col, 3, 0), mix(b.col, 3, 1), mix(b.col, 3, 2));
      }
      for (let k = 1; k + 1 < q.length; k++) keep.push(base, base + k, base + k + 1);
    }
  }
  if (hit) b.idx = keep;
}

export function pushBeside(p: Plan, M: Mesher) {
  const C = clearOf(p);
  if (!C) return;
  const top = Math.max(p.height, ...p.rooms.map((r) => r.h)) + 0.05;
  for (const b of M.bufs.values()) {
    for (let i = 0; i < b.pos.length; i += 3) {
      if (b.pos[i + 1] < -0.05 || b.pos[i + 1] > top) continue;
      const o = wayOut(C, b.pos[i], b.pos[i + 2]);
      if (o) { b.pos[i] = o[0]; b.pos[i + 2] = o[1]; }
    }
    const K = cutOf(p, C);
    if (K) clip(b, K, C);
  }
}

const near = (C: Clear, x: number, z: number, r: number) => C.ownBox.some((b) => overlaps(b, { x0: x - r, z0: z - r, x1: x + r, z1: z + r }));

function deepest(C: Clear, x: number, z: number, w: number, d: number, yaw: number): XZ | null | undefined {
  if (!near(C, x, z, Math.hypot(w, d) / 2)) return null;
  const c = Math.cos(yaw), s = Math.sin(yaw), nu = Math.max(2, Math.ceil(w / 0.2)), nv = Math.max(2, Math.ceil(d / 0.2));
  let best: XZ | null = null, bd = 0;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    if (i > 0 && i < nu && j > 0 && j < nv) continue;
    const u = (i / nu - 0.5) * w, v = (j / nv - 0.5) * d, a = x + u * c + v * s, b = z - u * s + v * c;
    const o = wayOut(C, a, b);
    if (!o) { if (deep(C, a, b)) return undefined; continue; }
    const l = Math.hypot(o[0] - a, o[1] - b);
    if (l > bd) { bd = l; best = [o[0] - a, o[1] - b]; }
  }
  return best;
}

export function itemsBeside<T extends { x: number; z: number; w: number; d: number; yaw: number; room: number; y: number; h: number }>(p: Plan, list: T[]): T[] {
  const C = clearOf(p);
  if (!C) return list;
  const moved: { it: T; by: XZ }[] = [], gone = new Set<T>();
  for (const it of list) {
    let x = it.x, z = it.z, ok = true;
    for (let k = 0; k < 4; k++) {
      const o = deepest(C, x, z, it.w, it.d, it.yaw);
      if (o === null) break;
      if (!o) { ok = false; break; }
      x += o[0]; z += o[1];
      if (k === 3 && deepest(C, x, z, it.w, it.d, it.yaw) !== null) ok = false;
    }
    if (ok && x === it.x && z === it.z) continue;
    const by: XZ = [x - it.x, z - it.z];
    if (!ok || Math.hypot(...by) > PUSH || (p.roomAt(it.x, it.z) === it.room && p.roomAt(x, z) !== it.room)) { gone.add(it); continue; }
    moved.push({ it, by });
  }
  if (!moved.length && !gone.size) return list;
  const done = new Set<T>([...gone, ...moved.map((m) => m.it)]);
  const riders = new Map<T, XZ>();
  for (const { it, by } of moved) {
    const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
    for (const q of list) {
      if (done.has(q) || q.room !== it.room || q.y < it.y + it.h * 0.5 || q.y > it.y + it.h + 0.1 || it.h < 0.2) continue;
      const u = (q.x - it.x) * c - (q.z - it.z) * s, v = (q.x - it.x) * s + (q.z - it.z) * c;
      if (Math.abs(u) <= it.w / 2 && Math.abs(v) <= it.d / 2) riders.set(q, by);
    }
  }
  for (const { it, by } of moved) riders.set(it, by);
  return list.filter((it) => !gone.has(it)).map((it) => {
    const by = riders.get(it);
    if (!by) return it;
    it.x += by[0]; it.z += by[1];
    return it;
  });
}

export function solidBeside(p: Plan, x: number, z: number, w: number, d: number, yaw: number, put: (x: number, z: number, w: number, d: number, yaw: number) => void) {
  const C = clearOf(p);
  if (!C || !near(C, x, z, Math.hypot(w, d) / 2)) { put(x, z, w, d, yaw); return; }
  const long = w >= d, L = long ? w : d, S = long ? d : w, turn = long ? yaw : yaw - Math.PI / 2, c = Math.cos(turn), s = Math.sin(turn);
  const n = Math.max(1, Math.ceil(L / 0.25)), step = L / n;
  let run: { from: number; to: number; lo: number; hi: number } | null = null;
  const flush = () => {
    if (!run) return;
    const u = (run.from + run.to) / 2, v = (run.lo + run.hi) / 2;
    put(x + u * c + v * s, z - u * s + v * c, run.to - run.from, run.hi - run.lo, turn);
    run = null;
  };
  if (deepest(C, x, z, w, d, yaw) === null && !deep(C, x, z)) { put(x, z, w, d, yaw); return; }
  for (let i = 0; i < n; i++) {
    const from = -L / 2 + i * step, to = from + step;
    let lo = -S / 2, hi = S / 2;
    for (const u of [from + 0.01, (from + to) / 2, to - 0.01]) {
      const at = (v: number) => deep(C, x + u * c + v * s, z - u * s + v * c);
      const k = Math.max(2, Math.ceil(S / 0.02)), dv = S / k;
      let a = -S / 2, b = S / 2;
      while (a < b && at(a)) a += dv;
      while (b > a && at(b)) b -= dv;
      lo = Math.max(lo, a); hi = Math.min(hi, b);
    }
    if (hi - lo < 0.02) { flush(); continue; }
    if (run && Math.abs(run.lo - lo) < 0.01 && Math.abs(run.hi - hi) < 0.01) { run.to = to; continue; }
    flush();
    run = { from, to, lo, hi };
  }
  flush();
}

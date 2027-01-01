import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import type { Frame2 } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';
import { cutHalls, cutting, inSuite, isBed, isCommons, isWet } from './access-halls.ts';
import { fitNow } from '../climb/beside-plan.ts';

const allowed = new WeakSet<InteriorLayout>(), done = new WeakSet<InteriorFloor>();
export function allowAccess(L: InteriorLayout, skip: boolean) {
  if (!skip && L.provenance?.status !== 'fixture') allowed.add(L);
}
export function layHalls(L: InteriorLayout, i: number, F: Frame2) {
  const f = L.floors[i];
  fitNow(f, F);
  if (!allowed.has(L) || done.has(f)) return;
  done.add(f);
  const was = f.rooms;
  try { cutHalls(L, i, F); } catch (err) { f.rooms = was; console.warn(`[interiors] could not lay corridors in ${L.buildingId}`, err); }
}

export function* layingHalls(L: InteriorLayout, i: number, F: Frame2): Generator<void, void> {
  const f = L.floors[i];
  fitNow(f, F);
  if (!allowed.has(L) || done.has(f)) return;
  const was = f.rooms;
  try { yield* cutting(L, i, F); } catch (err) { f.rooms = was; console.warn(`[interiors] could not lay corridors in ${L.buildingId}`, err); }
  done.add(f);
}

type Cut = (w: Wall, t: number, width: number, kind: 'door' | 'open', h?: number, margin?: number) => Door | null;
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const on = (w: Wall, t: number, o = 0): XZ => [w.a[0] + w.dx * t - w.dz * o, w.a[1] + w.dz * t + w.dx * o];

function passing(r: PRoom, house: boolean) {
  const k = r.kind;
  if (isCirculation(k)) return 0;
  if (isBed(k)) return 100;
  if (isWet(k)) return 30;
  if (k === 'elevator') return 60;
  if (k === 'stairs') return 12;
  if (k === 'apartment') return 80;
  if (isCommons(k)) return house ? 0 : 4;
  if (k === 'storage' || k === 'mechanical' || k === 'laundry') return 14;
  return house ? 4 : 8;
}

function shut(p: Plan, gone: Set<Door>) {
  for (const d of gone) {
    const pair = (w: Wall) => (w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a);
    for (const w of d.gap ? p.walls.filter(pair) : [d.wall]) w.cuts = w.cuts.filter((c) => {
      if (c.y0 >= 0.1) return true;
      const t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, off = Math.abs(-(d.at[0] - w.a[0]) * w.dz + (d.at[1] - w.a[1]) * w.dx);
      return off > d.gap + 0.3 || t < c.t0 - 0.05 || t > c.t1 + 0.05;
    });
    for (const i of [d.a, d.b]) p.rooms[i].doors = p.rooms[i].doors.filter((q) => q !== d);
  }
  p.doors = p.doors.filter((d) => !gone.has(d));
}

function seat(p: Plan, w: Wall): number {
  const deep = (t: number) => {
    let s = 0;
    for (const [i, sg] of [[w.left, 1], [w.right, -1]]) {
      let d = 0;
      while (d < 1.6 && p.roomAt(...on(w, t, sg * (d + 0.3))) === i) d += 0.3;
      s += d;
    }
    return s;
  };
  let best = -1, bs = 1.5;
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const t = Math.min(w.len - 0.7, Math.max(0.7, w.len * f)), s = deep(t) - Math.abs(f - 0.5) * 0.3;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

export function routeRooms(p: Plan, L: InteriorLayout, cut: Cut) {
  if (!allowed.has(L) || !p.rooms.some((r) => isBed(r.kind))) return;
  const R = p.rooms, n = R.length, house = !R.some((r) => isCirculation(r.kind) && !r.src.unit);
  const hall = (i: number) => isCirculation(R[i].kind) && !R[i].src.unit;
  const bed = (i: number) => isBed(R[i].kind) && !inSuite(R[i].src);
  const key = (a: number, b: number) => (a < b ? a * 1e5 + b : b * 1e5 + a);

  const has = new Set(p.doors.filter((d) => d.b >= 0).map((d) => key(d.a, d.b)));
  type E = { to: number; w?: Wall; c: number; t: number };
  const adj: E[][] = R.map(() => []);
  const link = (a: number, b: number, c: number, w?: Wall, t = 0) => { adj[a].push({ to: b, w, c, t }); adj[b].push({ to: a, w, c, t }); };
  for (const k of has) link(Math.floor(k / 1e5), k % 1e5, 0);
  const longest = new Map<number, Wall>();
  for (const w of p.walls) {
    if (w.left < 0 || w.right < 0 || w.gap || w.len < (hall(w.left) && hall(w.right) ? 0.9 : 1.25)) continue;
    const A = R[w.left], B = R[w.right], k = key(w.left, w.right);
    if (has.has(k) || A.kind === 'reserved' || B.kind === 'reserved' || (A.src.unit ?? '') !== (B.src.unit ?? '') || A.src.tenant || B.src.tenant) continue;
    if (A.kind === 'elevator' || B.kind === 'elevator') continue;
    if ((longest.get(k)?.len ?? 0) < w.len) longest.set(k, w);
  }
  for (const w of longest.values()) {
    const a = w.left, b = w.right;
    const off = hall(a) || hall(b), c = off ? 0.5 : house ? 2 : 6;
    if (bed(a) && bed(b)) continue;
    const t = hall(a) && hall(b) ? w.len / 2 : seat(p, w);
    if (t >= 0) link(a, b, c + (w.len < 1.6 ? 0.3 : 0), w, t);
  }

  const part = new Int32Array(n).fill(-1), roots: number[] = [];
  const ways = new Set<number>(p.doors.filter((d) => d.kind === 'exit').map((d) => d.a));
  for (const l of [...(L.floors[p.index + 1] ? p.floor.links ?? [] : []), ...(L.floors[p.index - 1]?.links ?? [])]) if (l?.at) ways.add(p.roomAt(...p.frame.toLocal(l.at[0], l.at[1])));
  for (const r of R) {
    if (part[r.i] >= 0) continue;
    const list = [r.i]; part[r.i] = r.i;
    for (const i of list) for (const d of R[i].doors) if (d.b >= 0 && part[across(d, i)] < 0) { part[across(d, i)] = r.i; list.push(across(d, i)); }
    if (list.length < 3 || !list.some(bed)) continue;
    const worth = (i: number) => R[i].area + (hall(i) ? 1e5 : 0) + (house && isCommons(R[i].kind) ? 5e4 : 0) + (ways.has(i) ? (house ? 6e4 : 1e4) : 0) - passing(R[i], house) * 100;
    roots.push(list.reduce((m, i) => (worth(i) > worth(m) ? i : m)));
  }
  if (!roots.length) return;

  const cost = new Float64Array(n).fill(Infinity), via: (E | undefined)[] = [], from = new Int32Array(n).fill(-1), fixed = new Uint8Array(n);
  const isRoot = new Set(roots);
  for (const i of roots) cost[i] = 0;
  for (;;) {
    let i = -1;
    for (let q = 0; q < n; q++) if (!fixed[q] && cost[q] < Infinity && (i < 0 || cost[q] < cost[i])) i = q;
    if (i < 0) break;
    fixed[i] = 1;
    const pass = isRoot.has(i) ? 0 : passing(R[i], house);
    for (const e of adj[i]) {
      if (fixed[e.to] || part[e.to] !== part[i]) continue;
      const c = cost[i] + pass + e.c + 0.01;
      if (c < cost[e.to]) { cost[e.to] = c; via[e.to] = e; from[e.to] = i; }
    }
  }
  const tree = new Set<number>(), kept = new Set<number>();
  for (let i = 0; i < n; i++) {
    const e = via[i];
    if (!e) continue;
    if (e.w) {
      const w = e.w, both = hall(w.left) && hall(w.right);
      const d = both ? cut(w, e.t, w.len, 'open', p.height, 0) : cut(w, e.t, 1.3, 'door') ?? cut(w, w.len / 2, 1.2, 'door');
      if (!d) { kept.add(part[i]); continue; }
    }
    tree.add(key(i, from[i]));
  }
  const drop = new Set(p.doors.filter((d) => d.b >= 0 && (bed(d.a) || bed(d.b)) && !kept.has(part[d.a]) && !tree.has(key(d.a, d.b)) && !inSuite(R[d.a].src) && !inSuite(R[d.b].src)));
  if (drop.size) shut(p, drop);
}

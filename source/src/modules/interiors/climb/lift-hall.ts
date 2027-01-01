import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorLayout } from '../api.ts';
import { onward } from '../gen/stairs.ts';
import { clamp, edgeDist, inPoly } from '../geom.ts';
import { gap, type HeroHop, type HeroSpec } from '../hero-spec.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { HALF, type PLink, type Plan, type PRoom } from '../plan.ts';
import { nearestFloor } from '../prepare.ts';
import { shapedOf } from '../sc-fill/shape.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { setLinkDoor } from '../v2/doors-plan.ts';
import { fittedOf, isHeld } from './beside-plan.ts';
import { holdStand } from './clearway-stand.ts';
import { overWell } from './sidegrade-draw.ts';
import { stairAt } from './stair-off.ts';
import { coredOf, onCoreLanding } from './staircore-plan.ts';
import { coreDoor, coresOf, doorShut } from './staircore-spec.ts';
import { inTall } from './tall-plan.ts';
import { barred, through } from './walkstair-doors.ts';
import { laidOn, onWalk, standOf, wellFor } from './walkstair-plan.ts';

export const LIFT_WIDE = 1.5;
const WAY = 1.1;
const CLEAR = 0.6;
const REACH = 15;
const DETOUR = 20;
const FACE = 1.8;
const SHUT: Kind[] = ['restroom', 'bathroom', 'dorm', 'bedroom', 'apartment', 'locker', 'office', 'classroom', 'meeting', 'storage', 'mechanical', 'kitchen', 'kitchen_pro', 'laundry', 'clinic', 'stairs', 'lab'];

const BACK = new Set<Kind>(['storage', 'mechanical', 'kitchen', 'kitchen_pro', 'laundry', 'restroom', 'bathroom']);
const hall = (P: Plan, i: number) => i >= 0 && isCirculation(P.rooms[i].kind);

export function hallWidths(P: Plan, bar = barred(P)) {
  const { w, h, n, cell } = P.grid, R = P.cellRoom, X = new Float32Array(n), Z = new Float32Array(n), W = new Float32Array(n);
  const same = (a: number, b: number, bit: number) => hall(P, R[a]) && hall(P, R[b]) && !(bar[a] & bit) && (R[a] === R[b] || (P.free(a) && P.free(b)));
  for (let j = 0; j < h; j++) for (let i = 0, k = j * w; i < w;) {
    let e = i + 1;
    while (e < w && same(k + e - 1, k + e, 1)) e++;
    X.fill((e - i) * cell, k + i, k + e); i = e;
  }
  for (let i = 0; i < w; i++) for (let j = 0; j < h;) {
    let e = j + 1;
    while (e < h && same((e - 1) * w + i, e * w + i, 2)) e++;
    for (let m = j; m < e; m++) Z[m * w + i] = (e - j) * cell;
    j = e;
  }
  for (let k = 0; k < n; k++) if (hall(P, R[k])) W[k] = Math.min(X[k], Z[k]);
  return W;
}

function walkFrom(P: Plan, doors: XZ[], W: Float32Array, bar: Uint8Array) {
  const { w, n, cell } = P.grid, D = new Float32Array(n).fill(Infinity), q: number[] = [];
  const open = (k: number) => P.free(k) && !!P.reach[k] && hall(P, P.cellRoom[k]);
  for (const d of doors) {
    const k = P.nearest(d[0], d[1], 2.5, open);
    if (k >= 0 && D[k] > 0) { D[k] = 0; q.push(k); }
  }
  const go = (m: number, k: number) => {
    if (D[k] < Infinity || !open(k) || (W[k] < WAY && D[m] > 3 && !P.lanes.has(k))) return;
    D[k] = D[m] + cell; q.push(k);
  };
  for (let i = 0; i < q.length; i++) {
    const m = q[i];
    if ((m + 1) % w && !(bar[m] & 1)) go(m, m + 1);
    if (m % w && !(bar[m - 1] & 1)) go(m, m - 1);
    if (m + w < n && !(bar[m] & 2)) go(m, m + w);
    if (m >= w && !(bar[m - w] & 2)) go(m, m - w);
  }
  return D;
}

function faceOf(P: Plan, r: PRoom, at: XZ, ok: (k: number) => boolean) {
  let best: { x: number; z: number; n: XZ; d: number; k: number } | null = null;
  for (const w of r.walls) {
    if (w.len < FACE || w.gap) continue;
    const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF, n: XZ = [-w.dz * sg, w.dx * sg];
    const t0 = clamp((at[0] - w.a[0]) * w.dx + (at[1] - w.a[1]) * w.dz, FACE / 2, w.len - FACE / 2);
    for (const s of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
      const t = t0 + s;
      if (t < FACE / 2 || t > w.len - FACE / 2 || w.cuts.some((c) => c.t0 < t + FACE / 2 + 0.1 && c.t1 > t - FACE / 2 - 0.1)) continue;
      const x = w.a[0] + w.dx * t + n[0] * off, z = w.a[1] + w.dz * t + n[1] * off, d = Math.hypot(x - at[0], z - at[1]);
      if (d > 2.5 || (best && d >= best.d)) continue;
      if (overWell(P, [x + n[0] * 0.3, z + n[1] * 0.3], FACE / 2) || [-0.7, 0, 0.7].some((e) => P.roomAt(x + n[0] * 0.3 + w.dx * e, z + n[1] * 0.3 + w.dz * e) !== r.i)) continue;
      const k = P.grid.idx(x + n[0] * 0.9, z + n[1] * 0.9);
      if (k >= 0 && P.cellRoom[k] === r.i && ok(k)) best = { x, z, n, d, k };
    }
  }
  return best;
}

export function liftHalls(P: Plan, L: InteriorLayout, hosts: readonly HeroSpec[], inward: (k: HeroHop) => boolean = () => false, flights: ReadonlySet<number> = new Set()) {
  const f = P.floor, cored = coredOf(f), lifts = P.links.filter((k) => k.kind === 'elevator' && P.rooms[k.room]?.kind !== 'elevator');
  if (!lifts.length || shapedOf(f)?.drawn || !hosts.some((s) => coresOf(s).length) || hosts.some((s) => s.id.startsWith('int_sc_'))) return;
  const bar = barred(P), W = hallWidths(P, bar), laid = laidOn(P), m = fittedOf(f);
  const world = (k: number) => P.frame.toWorld(...P.pt(k));
  const off = (p: XZ) => Math.min(Infinity, ...(cored?.held ?? []).map((q) => (inPoly(q, p[0], p[1]) ? 0 : edgeDist(q, p[0], p[1]))));
  const onStair = (p: XZ) => hosts.some((s) => s.levels.some((l) => floorOf(s, l.level) === f.level && !!stairAt(s, l.level, p)));
  const coreDoors = (cored?.held.length ? cored.doors : []).map((d) => P.frame.toLocal(d.stand[0], d.stand[1]));
  const leaves = hosts.flatMap((s) => s.hops.filter((k) => k.leave && k.kind === 'door' && !coreDoor(k) && !doorShut(k) && !inward(k) && nearestFloor(L, k.to.level) === f))
    .map((k) => { const w = wellFor(f, k), p = w ? standOf(w) : m?.arrivals?.find((a) => a.id === k.id)?.to ?? k.to.at; return P.frame.toLocal(p[0], p[1]); });
  const D = walkFrom(P, coreDoors.length ? coreDoors : leaves, W, bar);
  const wide = (k: number) => P.free(k) && !!P.reach[k] && W[k] >= LIFT_WIDE && off(world(k)) >= CLEAR;
  const done: PLink[] = [];
  const bad = (k: PLink) => {
    const c = P.grid.idx(...k.spot);
    if (c < 0) return true;
    if (!hall(P, k.room)) return SHUT.includes(P.rooms[k.room].kind) && (P.rooms[k.room].area < 150 || BACK.has(P.rooms[k.room].kind));
    return W[c] < LIFT_WIDE || off(world(c)) < 0.5 || onStair(world(c));
  };
  const order = lifts.slice().sort((a, b) => +bad(a) - +bad(b));
  for (const l of order) {
    const c = P.grid.idx(...l.spot), part = through(P, laid, c, bar), from = l.at;
    const joined = P.nearest(from[0], from[1], REACH, (k) => !!part[k] && wide(k) && D[k] < Infinity) >= 0;
    const ok = (k: number) => {
      if (!part[k] || !wide(k) || (joined && D[k] === Infinity) || !P.roomy(k, 0.3)) return false;
      const p = P.pt(k), q = world(k);
      return !onCoreLanding(P, p[0], p[1], 0.8) && !onWalk(P, p[0], p[1], 0.8) && !inTall(P, p[0], p[1], 0.5) && !(m && isHeld(m, q[0], q[1])) && !onStair(q)
        && !P.links.some((o) => o !== l && (done.includes(o) || !lifts.includes(o)) && gap(o.spot, p) < 2.6)
        && !P.rooms[P.cellRoom[k]].doors.some((d) => gap(d.at, p) < 1) && !leaves.some((d) => gap(d, p) < 1.5);
    };
    const cost = (k: number) => gap(P.pt(k), from) + (joined ? Math.min(D[k], 30) * 0.6 : 0) + (flights.has(P.cellRoom[k]) ? 4 : 0);
    const list: { k: number; v: number }[] = [];
    P.grid.forRect({ x0: from[0] - REACH, z0: from[1] - REACH, x1: from[0] + REACH, z1: from[1] + REACH }, (k) => {
      if (gap(P.pt(k), from) <= REACH && ok(k)) list.push({ k, v: cost(k) });
    });
    list.sort((a, b) => a.v - b.v);
    done.push(l);
    if (!list.length) continue;
    const lost = joined && D[c] === Infinity, detour = joined && D[c] - D[list[0].k] > DETOUR && D[c] > 2 * D[list[0].k];
    const crowded = done.some((o) => o !== l && gap(o.spot, l.spot) < 2.6) || (flights.has(l.room) && !flights.has(P.cellRoom[list[0].k]));
    if (!bad(l) && !lost && !detour && !crowded) continue;
    const tried: XZ[] = [];
    let face: ReturnType<typeof faceOf> = null;
    for (const { k } of list) {
      const p = P.pt(k);
      if (tried.some((q) => gap(q, p) < 0.8)) continue;
      tried.push(p);
      face = faceOf(P, P.rooms[P.cellRoom[k]], p, ok);
      if (face || tried.length > 20) break;
    }
    if (!face) continue;
    l.spot = P.pt(face.k); l.room = P.cellRoom[face.k]; l.n = face.n;
    setLinkDoor(l, { x: face.x, z: face.z, n: face.n });
    holdStand(l, [l.spot], l.spot, onward(P, l.spot, yawFromDir(l.n[0], l.n[1])));
  }
}

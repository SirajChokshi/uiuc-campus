
import type { XZ } from '../../../core/data.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { headFor } from '../gen/ease.ts';
import { isGrand } from '../gen/stairs.ts';
import { clamp, inset, segDist } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { HALF, type Cut, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';
import { BODY, Patch, Shell, across, along, gapTo, onWall, type Solid } from './clear-b-body.ts';

const CLEAR = 0.36 + HALF * 0.6;
const JAMB = 0.16;
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const cutOf = (d: Door): Cut | undefined => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.y0 < 0.1 && Math.abs((c.t0 + c.t1) / 2 - t) < 0.05); };
const other = (w: Wall, i: number) => (w.left === i ? w.right : w.left);
const joins = (w: Wall, a: number, b: number) => (w.left === a && w.right === b) || (w.left === b && w.right === a);

const LEFT = new Set<Kind>(['garage', 'reserved', 'stands']);
const isCore = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';
const BAYS = /^(apparatus_bay|service_bay|stage)$/;

export const fixed = (r: PRoom) => {
  const s = r.src as PRoom['src'] & { curated?: unknown };
  return LEFT.has(r.kind) || BAYS.test(String(s.furnishingSet || s.kind || '').toLowerCase()) || s.kind === 'stage' || isGrand(r) || !!s.home || !!r.faces || Array.isArray(s.furniture)
    || !!(s.curated || (s.space as { curated?: unknown } | undefined)?.curated || (r as { curated?: unknown }).curated);
};

interface Way { at: XZ; n: XZ; w: number; a: number; b: number; gap: number }

export function straight(sh: Shell, d: Way) {
  const g = sh.p.grid, list = sh.near(d.at[0], d.at[1], 1.6 + d.gap);
  for (const [dir, i] of [[1, d.a], [-1, d.b]]) for (let s = 0; s <= 1.0 + d.gap; s += 0.2) {
    const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir;
    if (s > d.gap + 0.3 && sh.p.cellRoom[g.idx(x, z)] !== i) return false;
    for (const b of list) if (gapTo(b, x, z) < BODY + 0.05) return false;
  }
  return true;
}

export function passes(sh: Shell, d: Way, reach = 0.65, r = BODY + 0.01): boolean {
  const half = Math.min(d.w, 6) / 2, deep = reach + 0.9 + d.gap, wide = half + reach + 0.9, [nx, nz] = d.n, [x, z] = d.at;
  const ex = Math.abs(nx) * deep + Math.abs(nz) * wide, ez = Math.abs(nz) * deep + Math.abs(nx) * wide;
  const list = sh.near(x, z, Math.max(ex, ez) + r);
  const P = new Patch(sh.p, x - ex, z - ez, x + ex, z + ez, 0.1, list, r), { W, free, room } = P;
  const q: number[] = [], seen = new Uint8Array(free.length);
  for (let o = -half; o <= half; o += 0.05) for (const s of d.gap ? [] : [-0.06, 0.06]) {
    const k = P.idx(x + nx * s - nz * o, z + nz * s + nx * o);
    if (k >= 0 && free[k] && !seen[k]) { seen[k] = 1; q.push(k); }
  }
  if (d.gap) for (let k = 0; k < free.length; k++) {
    const dx = P.cx(k) - x, dz = P.cz(k) - z, s = dx * nx + dz * nz, o = dz * nx - dx * nz;
    if (Math.abs(o) > half || Math.abs(s) > d.gap + 0.3) continue;
    if (room[k] < 0) { room[k] = s > 0 ? d.a : d.b; free[k] = list.some((b) => gapTo(b, x + dx, z + dz) < r) ? 0 : 1; }
    if (free[k] && Math.abs(s) < 0.12) { seen[k] = 1; q.push(k); }
  }
  let A = false, B = false;
  for (let h = 0; h < q.length; h++) {
    const k = q[h], dx = P.cx(k) - x, dz = P.cz(k) - z, s = dx * nx + dz * nz, o = dz * nx - dx * nz;
    const u = Math.max(0, Math.abs(s) - d.gap * 0.5), v = Math.max(0, Math.abs(o) - half);
    if (u * u + v * v >= reach * reach) {
      if (room[k] === d.a && s > -0.1) A = true; else if (room[k] === d.b && s < 0.1) B = true;
      if (A && B) return true;
    }
    for (let e = 0; e < 4; e++) {
      const m = e === 0 ? k + 1 : e === 1 ? k - 1 : e === 2 ? k + W : k - W;
      if (!free[m] || seen[m]) continue;
      seen[m] = 1;
      const mx = P.cx(m) - x, mz = P.cz(m) - z;
      if (Math.abs(mx * nx + mz * nz) <= deep && Math.abs(mz * nx - mx * nz) <= wide) q.push(m);
    }
  }
  return false;
}

function twins(sh: Shell, w: Wall, t: number, width: number) {
  const m = onWall(w, t), g = (w.gap ?? 0) + 0.3;
  return sh.walls(m[0], m[1], width + g).filter((o) => {
    if (o === w || !joins(o, w.left, w.right) || Math.abs(o.dx * w.dx + o.dz * w.dz) < 0.9) return false;
    const off = Math.abs(across(w, onWall(o, o.len / 2)));
    if (off > Math.max(g, (o.gap ?? 0) + 0.3)) return false;
    const s = along(w, o.a), e = along(w, o.b);
    return Math.max(s, e) > t - width / 2 && Math.min(s, e) < t + width / 2;
  });
}

class Edit {
  sh: Shell; undo: (() => void)[] = []; touched = new Set<Wall>();
  constructor(sh: Shell) { this.sh = sh; }
  keep(w: Wall) {
    const cuts = w.cuts, copies = cuts.map((c) => ({ ...c }));
    this.undo.push(() => { cuts.forEach((c, i) => Object.assign(c, copies[i])); w.cuts = cuts; this.sh.changed(w); });
    this.touched.add(w);
  }
  open(w: Wall, t0: number, t1: number, h: number, kind: Cut['kind']) {
    this.keep(w);
    const c: Cut = { t0, t1, y0: 0, y1: h, kind };
    w.cuts = [...w.cuts, c];
    this.sh.changed(w);
    return c;
  }
  mirror(w: Wall, t0: number, t1: number, h: number, kind: Cut['kind']) {
    if (!w.gap) return;
    for (const o of twins(this.sh, w, (t0 + t1) / 2, t1 - t0)) {
      const s = along(o, onWall(w, t0)), e = along(o, onWall(w, t1));
      let a = Math.max(0, Math.min(s, e)), b = Math.min(o.len, Math.max(s, e));
      if (b - a < 0.1) continue;
      if (a < 0.1) a = 0;
      if (o.len - b < 0.1) b = o.len;
      if (o.cuts.some((c) => c.y0 < 0.1 && c.t0 <= a + 0.02 && c.t1 >= b - 0.02)) continue;
      const hit = o.cuts.filter((c) => c.t0 < b && c.t1 > a);
      if (!hit.length) { this.open(o, a, b, h, kind); continue; }
      if (hit.length > 1 || hit[0].y0 >= 0.1 || this.sh.p.rooms[o.left].doors.some((d) => d.wall === o && cutOf(d) === hit[0])) continue;
      this.keep(o);
      Object.assign(hit[0], { t0: Math.min(hit[0].t0, a), t1: Math.max(hit[0].t1, b), y1: Math.max(hit[0].y1, h) });
      this.sh.changed(o);
    }
  }
  back() { for (const f of this.undo.reverse()) f(); this.undo = []; this.touched.clear(); }
}

function regrid(sh: Shell, at: XZ, R: number) {
  const p = sh.p, g = p.grid, box = { x0: at[0] - R, z0: at[1] - R, x1: at[0] + R, z1: at[1] + R };
  const walls = sh.walls(at[0], at[1], R + 1), held = new Set(p.starts());
  const segs: [XZ, XZ][] = walls.flatMap((w) => p.solids(w).map(([a, b]): [XZ, XZ] => [onWall(w, a), onWall(w, b)]));
  g.forRect(box, (k) => {
    if (p.cellRoom[k] < 0 || held.has(k)) return;
    const x = g.cx(k), z = g.cz(k), hit = segs.some(([a, b]) => segDist(x, z, a, b).d < CLEAR);
    p.block[k] = hit ? 1 : 0;
    if (hit) p.lanes.delete(k);
  });
  for (const d of p.doors) {
    if (d.b < 0 || far(d.at, at) > R + d.w / 2 + 1) continue;
    const hw = Math.max(0.2, d.w / 2 - 0.45), near = sh.near(d.at[0], d.at[1], hw + d.gap + 1.2);
    for (const dir of [1, -1]) for (let s = 0; s <= 0.6 + d.gap; s += g.cell / 2) {
      const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = p.cellRoom[g.idx(x, z)] ?? -1;
      if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
      for (let o = -hw; o <= hw + 0.01; o += g.cell / 2) {
        const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
        if (k < 0) continue;
        if (p.cellRoom[k] < 0 && s <= d.gap + 0.3) p.cellRoom[k] = dir > 0 ? d.a : d.b;
        if (p.cellRoom[k] !== d.a && p.cellRoom[k] !== d.b) continue;
        if (near.some((b) => gapTo(b, g.cx(k), g.cz(k)) < BODY + 0.03)) continue;
        p.block[k] = 0; p.lanes.add(k);
      }
    }
  }
}

interface Spot { w: Wall; t: number; width: number; cost: number }

function spotsOn(sh: Shell, walls: Wall[], near: XZ, want: number, skip?: Cut): Spot[] {
  const p = sh.p, out: Spot[] = [];
  const room = (w: Wall, t: number, o: number) => p.cellRoom[p.grid.idx(...onWall(w, t, o))] ?? -1;
  for (const w of walls) {
    if (w.len < 0.95) continue;
    const g = w.gap ?? 0, home = clamp(along(w, near), 0, w.len);
    const most = w.len - 2 * JAMB >= 1.2 ? w.len - 2 * JAMB : w.len;
    for (const width of new Set([Math.min(want, most), Math.min(1.3, most)])) {
      const m = width >= w.len - 0.01 ? 0 : JAMB, lo = width / 2 + m, hi = w.len - width / 2 - m;
      if (hi < lo - 1e-6) continue;
      const ts = new Set([clamp(home, lo, hi), w.len / 2, lo, hi]);
      for (let t = lo; t < hi; t += Math.max(0.4, (hi - lo) / 24)) ts.add(t);
      for (const t of ts) {
        if (w.cuts.some((c) => c !== skip && c.t0 < t + width / 2 + 0.3 && c.t1 > t - width / 2 - 0.3)) continue;
        const l = room(w, t, 0.5 + g), r = room(w, t, -0.5 - g);
        if ((l !== w.left && room(w, t, 0.5) !== w.left) || (r !== w.right && room(w, t, -0.5) !== w.right)) continue;
        const edge = width / 2 - 0.2, backed = (o: number, i: number) => room(w, t, o) === i && room(w, t - edge, o) === i && room(w, t + edge, o) === i;
        const deep = (backed(1.1 + g, w.left) ? 0 : 1.5) + (backed(-1.1 - g, w.right) ? 0 : 1.5);
        out.push({ w, t, width, cost: far(onWall(w, t), near) + deep + (g ? 2 : 0) + (width < want - 0.05 ? 4 : 0) });
      }
    }
  }
  return out.sort((a, b) => a.cost - b.cost);
}

const wayAt = (s: Spot, a: number): Way => {
  const sg = s.w.left === a ? 1 : -1;
  return { at: onWall(s.w, s.t), n: [-s.w.dz * sg, s.w.dx * sg], w: s.width, a, b: other(s.w, a), gap: s.w.gap ?? 0 };
};

function tryOpen(sh: Shell, spots: Spot[], a: number, kind: Cut['kind'], ok: (d: Way) => boolean = () => true, before?: (e: Edit) => void) {
  const p = sh.p;
  const tries = new Map<number, number>();
  for (const s of spots) {
    const n = tries.get(s.width) ?? 0;
    if (n >= 12) continue;
    tries.set(s.width, n + 1);
    const d = wayAt(s, a), top = Math.min(p.rooms[d.a].h, p.rooms[d.b].h), h = Math.min(top, headFor(kind, s.width, top));
    const e = new Edit(sh);
    before?.(e);
    const t0 = Math.max(0, s.t - s.width / 2), t1 = Math.min(s.w.len, s.t + s.width / 2);
    e.open(s.w, t0, t1, h, kind);
    e.mirror(s.w, t0, t1, h, kind);
    if (passes(sh, d, 0.85, BODY + 0.03) && ok(d)) return { s, d, h };
    e.back();
  }
  return null;
}

function settleGrid(sh: Shell, around: [XZ, number][], apply: () => void, revert: () => void) {
  const p = sh.p, g = p.grid, saved: [number, number, number, boolean][] = [];
  for (const [at, R] of around) g.forRect(inset({ x0: at[0], z0: at[1], x1: at[0], z1: at[1] }, -R - 6), (k) => saved.push([k, p.block[k], p.cellRoom[k], p.lanes.has(k)]));
  apply();
  for (const [at, R] of around) regrid(sh, at, R);
  const next = p.flood(p.starts()), was = new Uint8Array(p.rooms.length), now = new Uint8Array(p.rooms.length);
  for (let k = 0; k < next.length; k++) { if (p.reach[k]) was[p.cellRoom[k]] = 1; if (next[k]) now[p.cellRoom[k]] = 1; }
  const stays = (q: XZ) => { const k = g.idx(q[0], q[1]); return !p.reach[k] || !!next[k]; };
  if (was.some((v, i) => v && !now[i]) || !p.exits.every((e) => stays(e.spot) && (!e.land || stays(e.land))) || !p.links.every((l) => stays(l.spot))) {
    for (let i = saved.length - 1; i >= 0; i--) { const [k, b, c, l] = saved[i]; p.block[k] = b; p.cellRoom[k] = c; if (l) p.lanes.add(k); else p.lanes.delete(k); }
    revert();
    return false;
  }
  p.reach = next;
  for (const r of p.rooms) if (r.reached && !next[g.idx(r.spot[0], r.spot[1])]) r.spot = p.spotNear(r.spot[0], r.spot[1], r.i) ?? r.spot;
  return true;
}

function addDoor(sh: Shell, got: { s: Spot; d: Way; h: number }, kind: Cut['kind']) {
  const p = sh.p, d: Door = { ...got.d, h: got.h, kind, wall: got.s.w };
  return settleGrid(sh, [[d.at, d.w / 2 + 1.2 + d.gap]], () => {
    p.doors = [...p.doors, d]; p.rooms[d.a].doors = [...p.rooms[d.a].doors, d]; p.rooms[d.b].doors = [...p.rooms[d.b].doors, d];
  }, () => {
    p.doors = p.doors.filter((q) => q !== d); for (const i of [d.a, d.b]) p.rooms[i].doors = p.rooms[i].doors.filter((q) => q !== d);
  }) ? d : null;
}

function snapshot(sh: Shell, at: XZ) {
  const walls = sh.walls(at[0], at[1], 12).map((w) => ({ w, cuts: w.cuts, copies: w.cuts.map((c) => ({ ...c })) }));
  return () => { for (const { w, cuts, copies } of walls) { cuts.forEach((c, i) => Object.assign(c, copies[i])); w.cuts = cuts; sh.changed(w); } };
}

const movable = (p: Plan, d: Door) => {
  const A = p.rooms[d.a], B = p.rooms[d.b];
  return !d.gap && !fixed(A) && !fixed(B) && !partOf(A)?.inner.includes(d) && partOf(A)?.entry !== d && partOf(B)?.entry !== d && !(partOf(A) && partOf(B) && partOf(A)!.main === partOf(B)!.main);
};

function mendDoor(sh: Shell, d: Door) {
  const p = sh.p, c = cutOf(d);
  if (!c) return false;
  const undo = snapshot(sh, d.at);
  if (d.gap) {
    const e = new Edit(sh);
    e.mirror(d.wall, c.t0, c.t1, c.y1, d.kind);
    if (e.touched.size && passes(sh, d)) return settleGrid(sh, [[d.at, d.w / 2 + 1.5 + d.gap]], () => {}, undo);
    e.back();
  }
  if (d.w < 1.6) {
    const w = d.wall, mid = (c.t0 + c.t1) / 2, m = w.len - 2 * JAMB >= 1.2 ? JAMB : 0, width = Math.min(w.len - 2 * m, 1.6), t = clamp(mid, width / 2 + m, w.len - width / 2 - m);
    if (width > d.w + 0.1 && !w.cuts.some((o) => o !== c && o.t0 < t + width / 2 && o.t1 > t - width / 2)) {
      const was = { ...d }, e = new Edit(sh);
      e.keep(w); c.t0 = t - width / 2; c.t1 = t + width / 2; sh.changed(w); e.mirror(w, c.t0, c.t1, c.y1, d.kind);
      const next = { ...d, at: onWall(w, t), w: width };
      if (passes(sh, next, 0.9, BODY + 0.03)) return settleGrid(sh, [[next.at, width / 2 + 1.2 + d.gap]], () => Object.assign(d, next), () => { Object.assign(d, was); undo(); });
      e.back();
    }
  }
  if (!movable(p, d)) return false;
  const A = p.rooms[d.a], B = p.rooms[d.b];
  if ((isCore(A) || isCore(B)) && !isCirculation(A.kind) && !isCirculation(B.kind) && joinedWithout(p, d)) return false;
  if (p.rooms[d.a].doors.some((o) => o !== d && (o.a === d.b || o.b === d.b) && (straight(sh, o) || passes(sh, o)))) return false;
  const old = d.wall, was = { ...d };
  const walls = p.rooms[d.a].walls.filter((w) => !w.gap && joins(w, d.a, d.b) && segDist(d.at[0], d.at[1], w.a, w.b).d < 10);
  const shut = (e: Edit) => { e.keep(old); old.cuts = old.cuts.filter((q) => q !== c); sh.changed(old); };
  const got = tryOpen(sh, spotsOn(sh, walls, d.at, clamp(d.w, 1.5, 2.4), c), d.a, d.kind, undefined, shut);
  if (!got) return false;
  return settleGrid(sh, [[was.at, was.w / 2 + 1.2], [got.d.at, got.d.w / 2 + 1.2]], () => Object.assign(d, got.d, { h: got.h, wall: got.s.w }), () => { Object.assign(d, was); undo(); });
}


const DULL = new Set<Kind>(['mechanical', 'storage', 'stairs', 'elevator']);
const WET = new Set<Kind>(['bathroom', 'restroom']);
const PRIVATE = new Set<Kind>(['dorm', 'bedroom', 'apartment']);
const TRADE = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'bank', 'salon']);

export function welcome(A: PRoom, B: PRoom) {
  if (fixed(A) || fixed(B)) return -Infinity;
  const ua = A.src.unit, ub = B.src.unit, ta = A.src.tenant, tb = B.src.tenant;
  if (ua && ub && ua !== ub) return -Infinity;
  if (ta && tb && ta !== tb) return -Infinity;
  for (const r of [A, B]) { const part = partOf(r); if (part && part.use !== 'shared') return -Infinity; }
  const hall = isCirculation(A.kind) || isCirculation(B.kind);
  if (!hall && (!!ta !== !!tb || !!ua !== !!ub)) return -Infinity;
  if (ua && ua === ub) return 10;
  if (WET.has(B.kind) || (!hall && ((PRIVATE.has(A.kind) && PRIVATE.has(B.kind)) || (TRADE.has(A.kind) && TRADE.has(B.kind) && !ta)))) return -Infinity;
  if ((isCore(A) || isCore(B)) && !hall) return -Infinity;
  let s = hall ? 12 : 0;
  for (const r of [A, B]) { if (DULL.has(r.kind)) s -= 8; if (!hall && PRIVATE.has(r.kind)) s -= 6; if (branded(r) && !hall) s -= 4; }
  return s;
}

export function walkable(sh: Shell) {
  const p = sh.p, b = p.bounds, S = Math.max(0.1, Math.sqrt(((b.x1 - b.x0) * (b.z1 - b.z0)) / 1.5e6));
  const list: Solid[] = [];
  for (const w of p.walls) list.push(...sh.of(w));
  const P = new Patch(p, b.x0 - 0.3, b.z0 - 0.3, b.x1 + 0.3, b.z1 + 0.3, S, list, BODY);
  for (const d of p.doors) if (d.gap && d.b >= 0) for (let s = -d.gap - 0.3; s <= d.gap + 0.3; s += S / 2) for (let o = -d.w / 2; o <= d.w / 2; o += S / 2) {
    const x = d.at[0] + d.n[0] * s - d.n[1] * o, z = d.at[1] + d.n[1] * s + d.n[0] * o, k = P.idx(x, z);
    if (k >= 0 && P.room[k] < 0) { P.room[k] = s > 0 ? d.a : d.b; P.free[k] = sh.room(x, z, BODY) >= BODY ? 1 : 0; }
  }
  const starts = p.starts().map((k) => { const [x, z] = p.pt(k), i = p.cellRoom[k]; const m = P.near(x, z, 2, (q) => !!P.free[q] && P.room[q] === i); return m >= 0 ? m : P.near(x, z, 2); });
  const seen = P.flood(starts), got = new Int32Array(p.rooms.length), all = new Int32Array(p.rooms.length);
  for (let k = 0; k < seen.length; k++) if (P.free[k]) { all[P.room[k]]++; if (seen[k]) got[P.room[k]]++; }
  return { P, seen, got, all, A: S * S };
}

const pocketed = (got: number, all: number) => got < 2 && all > 6 && got < all * 0.2;

function rejoin(sh: Shell, dead: Door[]) {
  const p = sh.p;
  let made = 0;
  for (let pass = 0; pass < 6; pass++) {
    const { P, seen, got, all, A } = walkable(sh);
    const lost = p.rooms.filter((r) => r.reached && r.kind !== 'reserved' && all[r.i] * A >= 1 && (got[r.i] * A < 0.3 || pocketed(got[r.i] * A, all[r.i] * A)));
    if (!lost.length) break;
    const inPart = (d: Way, i: number, want: number) => {
      const sg = d.a === i ? 1 : -1;
      for (const s of [0.6, 0.9, 1.2]) { const k = P.near(d.at[0] + d.n[0] * s * sg, d.at[1] + d.n[1] * s * sg, 0.4, (q) => !!P.free[q] && P.room[q] === i); if (k >= 0) return seen[k] === want; }
      return false;
    };
    const cands: { w: Wall; from: number; v: number }[] = [];
    for (const r of lost) for (const w of r.walls) {
      const o = p.rooms[other(w, r.i)];
      if (!o || got[o.i] * A < 0.3 || pocketed(got[o.i] * A, all[o.i] * A) || w.len < 1.1) continue;
      const v = got[r.i] * A < 0.3 ? welcome(r, o) : r.doors.some((d) => joins(w, d.a, d.b)) && !fixed(r) && !fixed(o) ? 10 : -Infinity;
      if (v > -Infinity) cands.push({ w, from: r.i, v: v + Math.min(w.len, 5) });
    }
    cands.sort((m, n) => n.v - m.v);
    let done = false;
    for (const { w, from } of cands.slice(0, 6)) {
      const to = other(w, from), a = isCirculation(p.rooms[from].kind) && !isCirculation(p.rooms[to].kind) ? to : from;
      const undo = snapshot(sh, onWall(w, w.len / 2));
      const kind = isCirculation(p.rooms[from].kind) && isCirculation(p.rooms[to].kind) ? 'open' : 'door';
      const old = p.rooms[from].doors.find((d) => joins(w, d.a, d.b) && d.kind !== 'exit' && !d.gap && cutOf(d) && !partOf(p.rooms[d.a])?.inner.includes(d) && !partOf(p.rooms[d.b])?.inner.includes(d));
      const oc = old && cutOf(old), ow = old?.wall;
      const shut = ow ? (e: Edit) => { e.keep(ow); ow.cuts = ow.cuts.filter((q) => q !== oc); sh.changed(ow); } : undefined;
      const hit = tryOpen(sh, spotsOn(sh, [w], onWall(w, w.len / 2), 1.6, oc), old ? old.a : a, kind, (d) => inPart(d, to, 1) && inPart(d, from, 0), shut);
      if (!hit) continue;
      if (old) {
        const was = { ...old };
        if (settleGrid(sh, [[was.at, was.w / 2 + 1.2], [hit.d.at, hit.d.w / 2 + 1.2 + hit.d.gap]], () => Object.assign(old, hit.d, { h: hit.h, kind, wall: hit.s.w }), () => { Object.assign(old, was); undo(); })) { if (dead.includes(old)) dead.splice(dead.indexOf(old), 1); made++; done = true; break; }
      } else if (addDoor(sh, hit, kind)) { made++; done = true; break; }
      undo();
    }
    if (!done) break;
  }
  return made;
}

function joinedWithout(p: Plan, d: Door) {
  const seen = new Set([d.a]);
  for (const i of seen) for (const o of p.rooms[i].doors) {
    if (o === d || o.b < 0) continue;
    const j = o.a === i ? o.b : o.a;
    if (j === d.b) return true;
    if (p.rooms[j].reached) seen.add(j);
  }
  return false;
}

function shutDead(sh: Shell, d: Door) {
  const p = sh.p, c = cutOf(d), A = p.rooms[d.a], B = p.rooms[d.b];
  if (!c || d.gap || d.kind !== 'door' || !movable(p, d) || branded(A)?.door === d || branded(B)?.door === d || partOf(A) || partOf(B)) return false;
  if (A.doors.length < 2 || B.doors.length < 2 || !joinedWithout(p, d)) return false;
  const w = d.wall, cuts = w.cuts, all = p.doors, da = A.doors, db = B.doors;
  return settleGrid(sh, [[d.at, d.w / 2 + 1.2]], () => {
    w.cuts = cuts.filter((q) => q !== c); sh.changed(w);
    p.doors = all.filter((q) => q !== d); A.doors = da.filter((q) => q !== d); B.doors = db.filter((q) => q !== d);
  }, () => { w.cuts = cuts; sh.changed(w); p.doors = all; A.doors = da; B.doors = db; });
}

export function suspect(sh: Shell) {
  const p = sh.p, g = p.grid, by = new Map<number, Door[]>();
  for (const d of p.doors) if (d.b >= 0 && !d.gap && d.kind === 'door') for (const [dir, i] of [[1, d.a], [-1, d.b]]) {
    if (p.rooms[i].area > 6 && p.cellRoom[g.idx(d.at[0] + d.n[0] * 0.9 * dir, d.at[1] + d.n[1] * 0.9 * dir)] !== i) return true;
  }
  for (const d of p.doors) if (d.b >= 0) {
    const R = d.w / 2 + d.gap + 1;
    for (let i = Math.floor((d.at[0] - R) / 4); i <= Math.floor((d.at[0] + R) / 4); i++) for (let j = Math.floor((d.at[1] - R) / 4); j <= Math.floor((d.at[1] + R) / 4); j++) {
      const k = i * 100003 + j, l = by.get(k);
      if (l) l.push(d); else by.set(k, [d]);
    }
  }
  for (const k of p.lanes) {
    if (!p.reach[k]) continue;
    const x = g.cx(k), z = g.cz(k);
    const inDoor = by.get(Math.floor(x / 4) * 100003 + Math.floor(z / 4))?.some((d) => {
      const dx = x - d.at[0], dz = z - d.at[1];
      return Math.abs(dx * d.n[0] + dz * d.n[1]) < 0.9 + d.gap && Math.abs(dz * d.n[0] - dx * d.n[1]) < d.w / 2 + 0.3;
    });
    if (!inDoor && sh.room(x, z, 0.22) < 0.22) return true;
  }
  return false;
}

export function mendDoors(sh: Shell) {
  const p = sh.p;
  let mended = 0, bad = 0;
  const dead: Door[] = [];
  for (const d of p.doors.slice()) {
    if (d.b < 0 || d.kind === 'exit' || d.kind === 'window') continue;
    const A = p.rooms[d.a], B = p.rooms[d.b];
    if (!A.reached || !B.reached || A.faces?.door === d || B.faces?.door === d) continue;
    if (straight(sh, d) || passes(sh, d)) continue;
    bad++;
    if (fixed(A) || fixed(B)) continue;
    if (mendDoor(sh, d)) mended++; else dead.push(d);
  }
  if (bad || suspect(sh)) {
    const n = rejoin(sh, dead);
    mended += n;
    if (n) for (const d of p.doors) if (d.b >= 0 && d.kind === 'door' && !dead.includes(d) && p.rooms[d.a].reached && p.rooms[d.b].reached && !straight(sh, d) && !passes(sh, d)) dead.push(d);
  }
  for (const d of dead) if (shutDead(sh, d)) mended++;
  return mended;
}



import type { AssetEntry } from '../../../core/assets.ts';
import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { edgeDist, inPoly, inRect } from '../geom.ts';
import { fittingOf } from '../hero-site.ts';
import { gap, locate, type HeroRoom, type HeroSpec } from '../hero-spec.ts';
import { CELL, DROP, Floor, Probe, seeds, type Node, type Patch } from './jumpcheck-floor.ts';
import { Rig, boundsOfSolid, type Around, type Attempt, type Outcome, type Solid } from './jumpcheck-rig.ts';

export type Fault = 'in-wall' | 'through-wall' | 'outside';
export interface Finding {
  fault: Fault;
  held: boolean;
  level: number; room: string;
  from: V3; at: V3;
  attempt: Attempt;
  count: number;
  why: string;
}
export interface Report { id: string; cells: number; tries: number; ms: number; findings: Finding[] }
interface Verdict { fault: Fault; why: string }

const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
const DIRS = Array.from({ length: 8 }, (_, k) => [Math.round(Math.cos((k * Math.PI) / 4) * 1e9) / 1e9 || 0, Math.round(Math.sin((k * Math.PI) / 4) * 1e9) / 1e9 || 0] as const);
const ORDER = [0, 2, 4, 6, 1, 3, 5, 7];
const REACH = 1.25;
const DETOUR = 30;
const OPEN = /stair|ramp|escalator|steps|stage|auditorium|theat|arena|seat|bowl|atrium|concourse|gym|court|balcony|bleacher|event|concert|lecture|chapel|sanctuary|nave/i;

function byExit(spec: HeroSpec, p: V3) {
  for (const e of spec.exits) {
    if (p.y < Math.min(e.at.y, e.inside.y) - 3.5 || p.y > Math.max(e.at.y, e.inside.y) + 1.5) continue;
    const dx = p.x - e.at.at[0], dz = p.z - e.at.at[1];
    if (Math.hypot(dx, dz) < e.width / 2 + 2 || gap(e.inside.at, [p.x, p.z]) < 2) return true;
    const [fx, fz] = yawForward(e.at.yaw), out = dx * fx + dz * fz;
    if (out > -1 && out < 10 && Math.abs(dz * fx - dx * fz) < e.width / 2 + 2 + Math.max(0, out)) return true;
  }
  const near = (q: { at: [number, number]; y: number }) => Math.abs(q.y - p.y) < 1.5 && gap(q.at, [p.x, p.z]) < 2.5;
  return !!fittingOf(spec)?.links.some((k) => near(k.at)) || spec.hops.some((k) => k.leave && near(k.at)) || !!spec.behind?.ways.some((w) => near(w.at));
}

const holds = (r: HeroRoom, y: number, head = 1.3) => y > Math.min(r.y, r.spot.y) - 1 && y < r.y + Math.max(r.h, 2.2) - head;
const over = (r: HeroRoom, p: V3) => inRect(r.box, p.x, p.z) && inPoly(r.room.polygon, p.x, p.z);
function roomAt(spec: HeroSpec, p: V3, head = 1.3): HeroRoom | null {
  let best: HeroRoom | null = null;
  for (const l of spec.levels) {
    if (!inRect(l.box, p.x, p.z)) continue;
    for (const r of l.rooms) if (holds(r, p.y, head) && (!best || Math.abs(p.y - r.y) < Math.abs(p.y - best.y)) && over(r, p)) best = r;
  }
  return best;
}
function roomNear(spec: HeroSpec, p: V3, slack: number, head = 1.3) {
  for (const l of spec.levels) if (inRect(l.box, p.x, p.z, slack)) for (const r of l.rooms) {
    if (holds(r, p.y, head) && inRect(r.box, p.x, p.z, slack) && (inPoly(r.room.polygon, p.x, p.z) || edgeDist(r.room.polygon, p.x, p.z) <= slack)) return r;
  }
  return null;
}
function roomBelow(spec: HeroSpec, p: V3): HeroRoom | null {
  let best: HeroRoom | null = null;
  for (const l of spec.levels) if (inRect(l.box, p.x, p.z)) for (const r of l.rooms) {
    const top = r.y + r.h;
    if (p.y >= r.y + 2 && p.y > top - 0.8 && p.y < top + 1.5 && (!best || r.y > best.y) && over(r, p)) best = r;
  }
  return best;
}
const nameOf = (r: HeroRoom) => `${r.room.id} ${r.room.name ?? r.room.kind}`;

interface Try extends Attempt { node: Node; deep: boolean; rank: number }

function ahead(F: Floor, n: Node, dx: number, dz: number, climb: boolean) {
  const P = F.P, X = (d: number) => n.x + dx * d, Z = (d: number) => n.z + dz * d;
  const tall = P.side(n.x, n.y + 1.6, n.z, dx, dz, 4);
  if (tall < 0.8) return null;
  const low = Math.min(P.side(n.x, n.y + 0.5, n.z, dx, dz, 1.4), P.side(n.x, n.y + 0.95, n.z, dx, dz, 1.4));
  let edge = -1, deep = false, bare = false, y0 = n.y;
  if (low < 1.4) {
    if (!climb || tall < low + 0.7 || P.down(X(low + 0.1), n.y + REACH + 0.1, Z(low + 0.1), REACH + 0.2) > n.y + REACH) return null;
    edge = low;
    for (let d = 0.2; d < low - 0.05 && !deep; d += 0.15) deep = P.down(X(d), y0 + 0.45, Z(d), DROP + 0.45) === -Infinity;
  } else {
    for (let d = 0.3; d <= 0.95; d += 0.3) {
      const y = P.down(X(d), y0 + 0.45, Z(d), 8);
      if (y < y0 - 0.5) { edge = d; bare = y === -Infinity; deep = y < y0 - DROP || P.down(X(d + 0.3), y0 + 0.45, Z(d + 0.3), DROP + 0.45) === -Infinity; break; }
      if (y > y0 + 0.42) return null;
      y0 = y;
    }
    if (edge < 0) return null;
  }
  const aims: V3[] = [];
  for (let d = edge + 0.25; d <= Math.min(edge + 3.6, tall - 0.2); d += 0.4) {
    const y = P.down(X(d), y0 + REACH + 0.05, Z(d), 7);
    if (y === -Infinity || (y > y0 + 0.3 && d > edge + 2.4) || P.up(X(d), y + 0.2, Z(d), 1.3) < Infinity) continue;
    aims.push({ x: X(d), y, z: Z(d) });
  }
  return { edge, deep, bare, aims };
}

function aloft(spec: HeroSpec, n: Node) {
  if (spec.levels.some((l) => Math.abs(l.y - n.y) < 0.4)) return false;
  const w = locate(spec, n.x, n.y, n.z);
  return n.y - (w.r ? Math.max(w.r.y, w.r.spot.y) : w.l.y) > 0.6;
}

function parted(P: Probe, a: V3, b: V3) {
  const y = Math.min(a.y, b.y), n = dist(a, b), dx = (b.x - a.x) / n, dz = (b.z - a.z) / n;
  const at = P.side(a.x, y + 1.6, a.z, dx, dz, n);
  return at < n && [0.5, 1.1].every((h) => P.side(a.x + dx * (at - 0.3), y + h, a.z + dz * (at - 0.3), dx, dz, 0.6) < Infinity);
}
const walled = (A: HeroRoom | null, B: HeroRoom | null): B is HeroRoom => !!A && !!B && A !== B && B.h <= 6 && !OPEN.test(B.room.kind) && !/stage|seat|bowl|arena/i.test(A.room.kind);

function tries(spec: HeroSpec, F: Floor, most: number): Try[] {
  const P = F.P, all: Try[] = [], taken = new Set<string>(), ids = new Map<Patch, number>();
  const once = (k: string) => { if (taken.has(k)) return false; taken.add(k); return true; };
  const cell = (p: V3, s: number) => `${Math.floor(p.x / s)},${Math.floor(p.z / s)},${Math.round(p.y / 1.5)}`;
  const behind = (n: Node, dx: number, dz: number, back: number) => {
    let best = n;
    for (let d = CELL; d <= back; d += CELL) {
      const m = F.near({ x: n.x - dx * d, y: best.y, z: n.z - dz * d }, 0.25, 0.4);
      if (!m || P.crosses(best, m, 1)) break;
      best = m;
    }
    return best;
  };
  const kinds = new Map<Patch, number>();
  const sort = (p: Patch, q: V3) => {
    let k = kinds.get(p);
    if (k === undefined) {
      k = !roomAt(spec, q) ? 0 : p.wide < 1.2 ? 1 : 3;
      kinds.set(p, k); ids.set(p, ids.size);
    }
    return k;
  };
  for (const n of F.nodes) {
    if (n.to.every(Boolean)) continue;
    const slope = n.to.some((m) => m && Math.abs(m.y - n.y) > 0.04);
    if (!slope && (n.i + n.j) % 2) continue;
    const brink = n.drop.some((d) => d > 0.5) || n.to.some((m) => m?.drop.some((d) => d > 0.5));
    if (!slope && !brink && !aloft(spec, n)) continue;
    if (!once(`n${cell(n, slope ? 0.9 : 1.2)}`) || byExit(spec, n)) continue;
    const raised = slope || aloft(spec, n), A = roomAt(spec, n, 0.5);
    for (const k of ORDER) {
      const [dx, dz] = DIRS[k], a = ahead(F, n, dx, dz, raised);
      if (!a) continue;
      let rank = 9, key = '';
      for (const q of a.aims) {
        let m = F.near(q, 0.35, 0.45), r = 9, kk = '';
        if (!m) {
          const p = F.patch(q);
          m = p.link;
          if (!m) { r = sort(p, q); kk = `p${ids.get(p)}`; if (p.down || (r === 3 && !raised)) continue; }
        }
        if (m) {
          const B = roomAt(spec, q);
          if (!walled(A, B) || !parted(P, n, q) || !once(`j${cell(n, 3)}${B.room.id}`) || F.joined(n, m, DETOUR)) continue;
          r = 2; kk = `m${B.room.id}`;
        }
        if (r < rank) { rank = r; key = kk; }
        if (r === 0) break;
      }
      if (rank === 9) { if (!a.deep && !a.bare) continue; rank = 4; key = 'v'; }
      if (!once(`${key}|${cell(n, rank < 2 ? 1.5 : rank < 4 ? 3 : 2.5)}|${rank < 2 || rank === 4 ? k >> 1 : ''}`)) continue;
      const s = behind(n, dx, dz, Math.max(0.3, 1.6 - a.edge)), d = dist(s, n) + a.edge;
      all.push({ node: s, deep: a.deep, rank, from: { x: s.x, y: s.y, z: s.z }, dx, dz, run: Math.max(0.05, Math.round(((d - 1) / 3) * 20) / 20) });
    }
  }
  if (all.length <= most) return all;
  all.sort((p, q) => p.rank - q.rank);
  const keep = all.filter((t) => t.rank < 2).slice(0, most), rest = all.slice(keep.length), left = most - keep.length;
  return [...keep, ...Array.from({ length: left }, (_, k) => rest[Math.floor((k * rest.length) / left)])];
}

function pierced(P: Probe, path: V3[]) {
  for (let k = 1; k < path.length; k++) if (P.crosses(path[k - 1], path[k], 0.9) && P.crosses(path[k - 1], path[k], 1.3)) return true;
  return false;
}

function judge(spec: HeroSpec, F: Floor, t: Try, o: Outcome, bare: boolean): Verdict | null {
  const P = F.P, e = o.end, fall = t.from.y - e.y;
  if (o.ended === 'out' || byExit(spec, e)) return null;
  const A = roomAt(spec, t.from, 0.3) ?? roomNear(spec, t.from, 1.5, 0);
  if (o.ended === 'caught') return !bare && fall > 1 && !roomAt(spec, e, 0) ? { fault: 'outside', why: 'falls out of the interior' } : null;
  if (dist(t.from, e) < 0.8) return null;
  if (o.ended === 'wedged') return F.near(e, 0.8, 0.6) ? null : { fault: 'in-wall', why: 'gets wedged inside the collider' };
  if (pierced(P, o.path)) return { fault: 'through-wall', why: 'passes through a collider' };
  if (!o.own) {
    if (bare || !A || !o.grounded || roomNear(spec, e, 1, 0)) return null;
    const shell = spec.levels.find((l) => l.level === A.level)?.floor.outline;
    return shell && inPoly(shell, e.x, e.z) ? { fault: 'in-wall', why: 'ends on bare ground in a gap between rooms' } : { fault: 'outside', why: 'ends on the ground outside the interior' };
  }

  let m = F.near(e, 0.5, 0.5, true), p: Patch | null = null;
  if (!m) { p = F.patch(e); m = p.link; }
  const B = roomAt(spec, e);
  if (m) {
    if (!walled(A, B) || fall > 3 || !parted(P, t.from, e) || F.joined(t.node, m, DETOUR)) return null;
    return { fault: 'through-wall', why: `gets over the wall into ${nameOf(B)}` };
  }
  if (!p) return null;
  if (P.sunk(e.x, e.y, e.z)) return { fault: 'in-wall', why: 'ends inside the collider' };
  if (p.down) return null;
  const head = P.up(e.x, e.y + 0.3, e.z, 3) + 0.3;
  if (head < 1.6 && p.area < 8) return { fault: 'in-wall', why: `ends in a cavity ${head.toFixed(1)} m high` };
  if (p.wide < 1.2 && p.area < 8 && !roomAt(spec, e, 0) && DIRS.every(([x, z]) => P.side(e.x, e.y + 1.1, e.z, x, z, 6) < Infinity)) return { fault: 'in-wall', why: `ends shut inside a wall, in a slot ${p.wide.toFixed(1)} m wide` };
  if (p.area < 0.5) return null;
  if (!B) {
    const below = roomBelow(spec, e);
    if (below && p.area >= 3) return { fault: 'through-wall', why: `lands on top of the ceiling of ${nameOf(below)}` };
    if (A && !roomNear(spec, e, 1, 0.3) && p.area >= 1) return { fault: 'outside', why: 'lands outside every room' };
    return null;
  }
  if (walled(A, B) && p.area >= 2 && Math.abs(e.y - B.y) < 0.6 && parted(P, t.from, e)) return { fault: 'through-wall', why: `gets over the wall into ${nameOf(B)}` };
  return null;
}

export async function checkJumps(around: Around, e: AssetEntry, spec: HeroSpec, solid: Solid, o: { most?: number; held?: boolean } = {}): Promise<Report> {
  const t0 = performance.now(), rig = await Rig.make(around, e, spec, solid);
  try {
    const { lo } = boundsOfSolid(solid), F = new Floor(new Probe(rig.physics), seeds(spec), lo[0], lo[2]);
    const list = tries(spec, F, o.most ?? 500), found: Finding[] = [];
    let n = 0;
    const note = (t: Try, r: Outcome, v: Verdict, held: boolean) => {
      const twin = found.find((f) => f.held === held && f.fault === v.fault && (dist(f.at, r.end) < 8 || dist(f.from, t.from) < 5) && Math.abs(f.from.y - t.from.y) < 3);
      if (twin) { twin.count++; return; }
      const w = locate(spec, t.from.x, t.from.y, t.from.z);
      found.push({ ...v, held, level: w.l.level, room: w.r ? nameOf(w.r) : '', from: t.from, at: r.end, attempt: { from: t.from, dx: t.dx, dz: t.dz, run: t.run }, count: 1 });
    };
    for (const t of list) {
      const r = rig.attempt(t);
      if (!r) continue;
      n++;
      const v = judge(spec, F, t, r, false);
      if (v) { note(t, r, v, false); continue; }
      if (o.held !== false && t.deep && t.rank < 4) {
        const b = rig.attempt(t, true);
        if (!b) continue;
        n++;
        const w = judge(spec, F, t, b, true);
        if (w) note(t, b, w, true);
      }
    }
    return { id: spec.id, cells: F.nodes.length, tries: n, ms: Math.round(performance.now() - t0), findings: found };
  } finally { rig.dispose(); }
}

import type { Road, XZ } from '../../../core/data.ts';
import { clamp, dist, edgePoint, isStreet, Path, type Edge, type RoadGraph, type Snap } from '../nav.ts';
import { needs } from './layout.ts';

interface Leg { e: Edge; fwd: boolean; s0: number; at: number; len: number }
export interface Way { path: Path; legs: Leg[];   exits: number[] }

const real = (G: RoadGraph, n: number) => G.nodes[n].edges.filter((o) => isStreet(o.road)).length > 2;

function onward(G: RoadGraph, e: Edge, fwd: boolean): Edge | null {
  const n = fwd ? e.b : e.a, end = edgePoint(e, fwd ? e.len : 0), k = fwd ? 1 : -1;
  let best: Edge | null = null, bd = 0.6;
  for (const o of G.nodes[n].edges) {
    if (o === e || !isStreet(o.road)) continue;
    const q = edgePoint(o, o.a === n ? 0 : o.len), m = o.a === n ? 1 : -1;
    const d = (q.dx * end.dx + q.dz * end.dz) * k * m + (o.road.name && o.road.name === e.road.name ? 0.2 : 0);
    if (d > bd) { bd = d; best = o; }
  }
  return best;
}

export function wayAhead(G: RoadGraph, from: Snap, fwd: boolean, max: number): Way {
  const pts: XZ[] = [[from.x, from.z]], legs: Leg[] = [], exits: number[] = [];
  let e: Edge | null = from.edge, s = from.s, at = 0;
  for (let i = 0; e && i < 80 && at < max; i++) {
    const end = fwd ? e.len : 0, len = Math.abs(end - s);
    legs.push({ e, fwd, s0: s, at, len });
    const idx = e.pts.map((_, j) => j).filter((j) => (fwd ? e!.cum[j] > s + 0.01 : e!.cum[j] < s - 0.01));
    for (const j of fwd ? idx : idx.reverse()) pts.push(e.pts[j]);
    at += len;
    const n: number = fwd ? e.b : e.a;
    if (real(G, n) && (!exits.length || at - exits[exits.length - 1] > 25)) exits.push(at);
    const o = onward(G, e, fwd);
    if (!o) break;
    e = o; fwd = o.a === n; s = fwd ? 0 : o.len;
  }
  return { path: new Path(pts), legs, exits };
}

export function legAt(W: Way, s: number): Snap & { fwd: boolean } {
  const L = W.legs.find((q) => s <= q.at + q.len) ?? W.legs[W.legs.length - 1];
  const t = clamp(L.s0 + (L.fwd ? 1 : -1) * (s - L.at), 0, L.e.len);
  return { edge: L.e, s: t, dist: 0, fwd: L.fwd, ...edgePoint(L.e, t) };
}

export interface Site { s: number; x: number; z: number; dx: number; dz: number; width: number;   room: { lo: number; hi: number }; edge: Edge; hidden: boolean; long: boolean; detour: boolean; score: number }

export interface Ground {
  seen(x: number, z: number): boolean;
  usable(x: number, z: number, dx: number, dz: number, half: number): boolean;
  hemmed(x: number, z: number, dx: number, dz: number, half: number): number;
}

export const IN_VIEW = 200;

function straight(W: Way, s0: number, s1: number) {
  if (s0 < 0 || s1 > W.path.len) return false;
  const A = W.path.at(s0), B = W.path.at(s1), l = dist(A.x, A.z, B.x, B.z) || 1;
  if (l < (s1 - s0) * 0.995 || A.dx * B.dx + A.dz * B.dz < 0.985) return false;
  return true;
}

export interface Siting {
  lo: number; aim: number; hi: number;
  weigh(s: number): number | null;
  open: number;
  patience?: number;
  far?: number;
  drive?: boolean;
}

export function sites(W: Way, x: number, z: number, speed: number, ground: Ground, most = 4, how?: Siting): Site[] {
  const lo = how?.lo ?? clamp(speed * 6, 120, 180), aim = how?.aim ?? clamp(speed * 7.5, 155, 220), hi = Math.min(W.path.len - 15, how ? Math.max(how.hi, how.far ? how.far + 80 : 0) : 320);
  const rough: Site[] = [];
  for (let s = lo; s <= hi; s += 12) {
    if (W.exits.some((j) => j > s - 32 && j < s + 20)) continue;
    const extra = how ? how.weigh(s) : 0;
    if (extra === null) continue;
    const q = legAt(W, s), r = q.edge.road;
    const [kl, kr] = kerbside(r), room = { lo: -r.width / 2 + (q.fwd ? kl : kr), hi: r.width / 2 - (q.fwd ? kr : kl) }, span = room.hi - room.lo;
    if (span < needs('funnel') || r.tunnel || r.bridge || (r.layer ?? 0) !== 0) continue;
    if (!straight(W, s - 26, s + 10)) continue;
    const d = dist(q.x, q.z, x, z);
    if (d < 110) continue;
    const before = W.exits.filter((j) => j < s), last = before[before.length - 1];
    const detour = last !== undefined && s - last < 140 && last > 40;
    let score = -Math.abs(s - aim) / 25 - (how ? -extra : before.length * 1.6) + (detour ? 1.5 : 0) - Math.max(0, span - 12) * 0.4;
    const A = W.path.at(s - 30), B = W.path.at(s + 10), l = dist(A.x, A.z, B.x, B.z);
    const long = span >= needs('chicane') && straight(W, s, s + 28) && !W.exits.some((j) => j > s && j < s + 34) && legAt(W, s + 24).edge.road.width >= r.width - 1;
    score += long ? (how ? 1.5 : 3.5) : 0;
    rough.push({ s, x: q.x, z: q.z, dx: (B.x - A.x) / l, dz: (B.z - A.z) / l, width: r.width, room, edge: q.edge, hidden: false, long, detour, score });
  }
  rough.sort((a, b) => b.score - a.score);
  const out: Site[] = [];
  let tried = 0;
  for (const c of rough) {
    if (out.some((o) => Math.abs(o.s - c.s) < 20)) continue;
    if (++tried > (how ? 26 : 18) || out.length >= most + (how ? 6 : 2)) break;
    c.hidden = !ground.seen(c.x, c.z);
    const d = dist(c.x, c.z, x, z);
    if (how && c.s > how.hi) { if (d < (how.far ?? Infinity)) continue; c.hidden = false; }
    if (!c.hidden && d < (how?.open ?? IN_VIEW)) continue;
    if (!ground.usable(c.x, c.z, c.dx, c.dz, c.width / 2)) continue;
    c.score += (c.hidden ? (how ? 8 : 3) : 0) + ground.hemmed(c.x, c.z, c.dx, c.dz, c.width / 2) * 2.5;
    out.push(c);
  }
  out.sort((a, b) => b.score - a.score);
  if (how?.far) {
    const far = out.slice(most).filter((c) => !c.hidden && dist(c.x, c.z, x, z) >= how.far!).slice(0, 3);
    return [...out.slice(0, most), ...far];
  }
  return out.slice(0, most);
}

export function kerbside(r: Road): [number, number] {
  const t = r.tags ?? {}, half = r.width / 2, room = r.oneway ? r.width : half, turn = !r.oneway && Number(t['lanes:both_ways']) > 0;
  const total = Math.max(1, Math.round(r.lanes || 2)), most = clamp(Math.floor((room + 0.4) / 2.6), 1, 5);
  const per = (k: string) => { const v = Number(t[k]); return clamp(v > 0 ? v : Math.max(1, Math.floor(total / 2)), 1, most); };
  const f = r.oneway ? clamp(total, 1, most) : per('lanes:forward'), b = r.oneway ? 0 : per('lanes:backward');
  const open = r.kind !== 'primary' && (r.oneway || r.lanes % 2 === 0) && !turn && !r.bikeLane && !['', ':both', ':left', ':right'].some((s) => /lane|track/.test(t[`cycleway${s}`] ?? ''));
  const side = (n: string, lanes: number) => {
    const v = t[`parking:${n}`] ?? t['parking:both'] ?? t[`parking:lane:${n}`] ?? t['parking:lane:both'];
    if (t.junction || (v === undefined ? !open : /^(no|separate|fire_lane)|diagonal|perpendicular/.test(v))) return 0;
    const k = Math.max(f, b) + (turn ? 0.5 : 0), w = Math.max(2.6, Math.min(clamp((room - (r.bikeLane ? 1.5 : 0)) / k, 2.7, 3.5), room / k + 0.3));
    const lane = r.oneway ? ((lanes - 1) / 2) * w : Math.max(0.6, Math.min((lanes - 0.5) * w, half - 1));
    return half - (v === undefined ? 2.02 : 1.94) >= lane + (v === undefined ? 1.5 : 1.25) ? 2.4 : 0;
  };
  return [side('left', r.oneway ? f : b), side('right', f)];
}

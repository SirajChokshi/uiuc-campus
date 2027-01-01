
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Frame2, area, clamp, cleanPoly, edgeDist, inPoly, inset, overlaps, polyArea, rPoly, rectOf, segDist, type Rect } from '../geom.ts';
import { normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { sportOf } from '../sport.ts';

const GAP = 0.2;
const perimeter = (p: Polygon) => p.reduce((s, r) => s + r.reduce((t, a, i) => { const b = r[(i + 1) % r.length]; return t + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0), 0);
const breadth = (p: Polygon) => (2 * polyArea(p)) / perimeter(p);

interface Seam { a: XZ; b: XZ; len: number }
function seams(p: Polygon, q: Polygon): Seam[] {
  const out: Seam[] = [];
  for (const r of p) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.5) continue;
    const n = Math.max(2, Math.ceil(len / 0.25)), at = (t: number): XZ => [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n];
    let from = -1;
    for (let k = 0; k <= n; k++) {
      const on = k < n && edgeDist(q, ...at(k + 0.5)) < GAP;
      if (on && from < 0) from = k;
      if (!on && from >= 0) { if (((k - from) / n) * len >= 1) out.push({ a: at(from), b: at(k), len: ((k - from) / n) * len }); from = -1; }
    }
  }
  return out;
}
const total = (s: Seam[]) => s.reduce((t, q) => t + q.len, 0);

export function unite(polys: Polygon[]): Polygon | null {
  const pts = polys.flat(2);
  const square = polys.every((p) => p.every((r) => r.every((a, i) => { const b = r[(i + 1) % r.length]; return Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) < GAP; })));
  if (!square) return null;
  const axis = (i: 0 | 1) => {
    const out: number[] = [];
    for (const v of pts.map((p) => p[i]).sort((m, n) => m - n)) if (!out.length || v - out[out.length - 1] > GAP) out.push(v);
    return out;
  };
  const xs = axis(0), zs = axis(1), W = xs.length - 1, H = zs.length - 1;
  if (W < 1 || H < 1 || W * H > 20000) return null;
  const on = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2;
    if (polys.some((p) => inPoly(p, x, z))) on[j * W + i] = 1;
  }
  const box: Rect = { x0: xs[0], z0: zs[0], x1: xs[W], z1: zs[H] };
  const P = new Partition(rPoly(box), xs.slice(1, -1), zs.slice(1, -1));
  const cell = (v: number[], c: number) => { let k = 0; while (k < v.length - 2 && v[k + 1] < c) k++; return k; };
  const got = P.merge(P.pieces.map((q) => (on[cell(zs, q.cz) * W + cell(xs, q.cx)] ? 0 : -1))).get(0) ?? [];
  if (got.length !== 1 || got[0].length > polys[0].length) return null;
  const want = polys.reduce((s, p) => s + polyArea(p), 0);
  return Math.abs(polyArea(got[0]) - want) < want * 0.04 ? got[0] : null;
}

const isHall = (r: InteriorRoom, k: Kind) => {
  if (k !== 'gym' || r.unit || r.home || Array.isArray(r.furniture) || polyArea(r.polygon) < 200) return false;
  const s = sportOf(r, k);
  return s !== 'track' && s !== 'racquetball' && s !== 'squash' && !/outdoor|rooftop/i.test(`${r.name ?? ''} ${r.use ?? ''}`);
};
const filler = (r: InteriorRoom) => /^(storage|restroom)$/.test(r.kind) && !r.name && !r.number && !r.verified && !r.unit && !r.home && !r.tenant
  && !Array.isArray(r.furniture) && !r.furnishings?.length && (!r.space || r.space.derived || !!r.spaceOf || !!r.space.shared);

function behind(rooms: InteriorRoom[], at: XZ): InteriorRoom | undefined {
  let best: InteriorRoom | undefined, d = 4;
  for (const r of rooms) {
    const e = inPoly(r.polygon, at[0], at[1]) ? 0 : edgeDist(r.polygon, at[0], at[1]);
    if (e < d) { d = e; best = r; }
  }
  return best;
}

function mend(L: InteriorLayout, f: InteriorFloor, ents: Entrance[], ground: boolean) {
  const kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
  const rooms = f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length >= 3);
  const halls = rooms.filter((r) => isHall(r, kind(r))).sort((m, n) => polyArea(n.polygon) - polyArea(m.polygon));
  if (!halls.length) return;
  const spare = rooms.filter((r) => filler(r) && !(f.links ?? []).some((l) => inPoly(r.polygon, l.at[0], l.at[1])));
  if (!spare.length) return;
  f.openings ??= [];
  const exits = f.openings.filter((o) => o.kind === 'exit');
  const doors = [...exits.map((o) => o.at), ...(ground ? ents.map((e) => e.at) : [])];
  const entered = new Set(doors.map((at) => behind(rooms, at)));
  const front = ground ? ents.find((e) => e.main) ?? ents[0] : undefined;
  const lobbyOf = front && behind(rooms, front.at);
  const gone = new Map<string, string>();

  for (const hall of halls) {
    const near = inset(rectOf(hall.polygon[0]), -0.5);
    const beside = spare.filter((r) => !gone.has(r.id) && filler(r) && overlaps(near, rectOf(r.polygon[0])))
      .map((r) => ({ r, s: seams(r.polygon, hall.polygon) })).filter((q) => total(q.s) >= 2.5);
    const strips = beside.filter((q) => breadth(q.r.polygon) <= 2.8 && total(q.s) >= 6);
    const ringed = strips.some((q) => entered.has(q.r)) && total(strips.flatMap((q) => q.s)) > perimeter(hall.polygon) * 0.4;
    const elsewhere = L.floors.some((g) => g !== f && g.rooms.some((r) => ['restroom', 'locker'].includes(kind(r))));
    const take = strips.filter((q) => entered.has(q.r) || (ringed && (q.r.kind === 'storage' || elsewhere))).map((q) => q.r);
    if (take.length) {
      const fr = Frame2.of(hall.polygon[0]);
      const whole = unite([hall, ...take].map((r) => fr.polyToLocal(r.polygon)));
      const poly = whole && cleanPoly(fr.polyToWorld(whole));
      if (poly) { hall.polygon = poly; for (const r of take) gone.set(r.id, hall.id); }
    }
    const way = beside.find((q) => q.r === lobbyOf && q.r.kind === 'storage' && !gone.has(q.r.id));
    if (way && front) {
      const s = way.s.slice().sort((m, n) => segDist(...front.at, m.a, m.b).d - segDist(...front.at, n.a, n.b).d)[0];
      const width = Math.min(s.len - 0.6, clamp(s.len * 0.6, 3, 14));
      const t = clamp(segDist(...front.at, s.a, s.b).t * s.len, width / 2 + 0.3, s.len - width / 2 - 0.3) / s.len;
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1];
      const r = way.r;
      r.kind = polyArea(r.polygon) > 200 ? 'concourse' : 'lobby'; r.use = 'Entrance hall';
      delete r.finish; delete r.space; delete r.spaceOf; delete r.furnishingSet;
      const pair = (o: InteriorOpening) => o.between?.includes(r.id) && o.between.includes(hall.id);
      f.openings = f.openings.filter((o) => !pair(o));
      f.openings.push({ at: [s.a[0] + dx * t, s.a[1] + dz * t], yaw: yawFromDir(-dz, dx), width, kind: 'open', between: [hall.id, r.id] });
    }
  }
  if (!gone.size) return;
  f.rooms = f.rooms.filter((r) => !gone.has(r.id));
  f.openings = f.openings.flatMap((o) => {
    if (!o.between) return [o];
    const between = o.between.map((id) => gone.get(id) ?? id);
    return between.length === 2 && between[0] === between[1] ? [] : [{ ...o, between }];
  });
}

function attic(L: InteriorLayout, b: Building) {
  const top = L.floors[L.floors.length - 1], below = L.floors[L.floors.length - 2];
  if (!below || (b.levels ?? 1) > 1 || top.level <= 0 || top.basement || below.basement) return;
  const kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
  if (!top.rooms.every((r) => ['storage', 'mechanical', 'stairs', 'elevator'].includes(kind(r)) && !r.verified && !r.unit && !r.home && !r.tenant && !Array.isArray(r.furniture))) return;
  if (top.openings?.some((o) => o.kind === 'exit')) return;
  const over = top.rooms.reduce((s, r) => s + Math.abs(area(r.polygon[0])), 0);
  const halls = below.rooms.filter((r) => isHall(r, kind(r)));
  const crosses = halls.some((h) => top.rooms.some((r) => { const a = rectOf(h.polygon[0]), c = rectOf(r.polygon[0]); return overlaps(inset(a, 0.5), inset(c, 0.5)); }));
  if (!crosses || over > halls.reduce((s, h) => s + polyArea(h.polygon), 0) * 0.5) return;
  L.floors = L.floors.slice(0, -1);
  const lower = L.floors[L.floors.length - 2];
  if (below.links) below.links = below.links.filter((l) => lower?.links?.some((m) => m.kind === l.kind && Math.hypot(m.at[0] - l.at[0], m.at[1] - l.at[1]) < 2.5));
}

export function openHalls(L: InteriorLayout, b: Building, ents: Entrance[], skip: boolean) {
  if (skip || L.provenance?.status === 'fixture' || /stadium/.test(`${b.kind} ${L.kind ?? ''}`)) return;
  if (!L.floors.some((f) => f.rooms.some((r) => normKind(r.kind, L.kind) === 'gym'))) return;
  try {
    attic(L, b);
    const ground = L.floors.find((f) => f.level === 0 && !f.basement) ?? L.floors.find((f) => !f.basement);
    for (const f of L.floors) if (!f.basement) mend(L, f, ents, f === ground);
  } catch (err) { console.warn(`[interiors] gyms of ${b.id}`, err); }
}

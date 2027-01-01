
import type { Building, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, inRect, polyArea, rectOf, type Rect } from '../geom.ts';
import { isCirculation, normKind } from '../kinds.ts';

const SKY = /open_air|open_to_(above|sky)|^sky$|^none$/;
const FIELD = /(^|_)(field|pitch)$/;

type Left = InteriorRoom & { leftOut?: true; seen?: true };
const SHOWN = new Set(['osm:relation/1952939']);
const held = new WeakMap<InteriorRoom[], InteriorRoom[]>();

interface Piece { r: InteriorRoom; b: Rect; a: number; way: boolean }
const off = (q: Piece, [x, z]: XZ, max: number) => (!inRect(q.b, x, z, max) ? max : inPoly(q.r.polygon, x, z) ? 0 : Math.min(max, edgeDist(q.r.polygon, x, z)));
const touch = (A: Piece, B: Piece) => A.b.x0 < B.b.x1 + 0.5 && B.b.x0 < A.b.x1 + 0.5 && A.b.z0 < B.b.z1 + 0.5 && B.b.z0 < A.b.z1 + 0.5
  && (A.r.polygon[0].some((p) => off(B, p, 0.5) < 0.5) || B.r.polygon[0].some((p) => off(A, p, 0.5) < 0.5));

function strays(L: InteriorLayout, f: InteriorFloor, bowl: Set<InteriorRoom>): InteriorRoom[] {
  const all: Piece[] = f.rooms.filter((r) => r.kind !== 'void').map((r) => {
    const k = normKind(r.kind, L.kind);
    return { r, b: rectOf(r.polygon[0]), a: polyArea(r.polygon), way: isCirculation(k) || k === 'stairs' || k === 'elevator' };
  });
  const byId = new Map(all.map((q) => [q.r.id, q]));
  const pairs = (f.openings ?? []).flatMap((o) => { const [u, v] = (o.between ?? []).map((id) => byId.get(id)); return u && v ? [[u, v]] : []; });
  const joined = (u: Piece, v: Piece) => pairs.some(([m, n]) => (m === u && n === v) || (m === v && n === u));
  const out = all.filter((q) => bowl.has(q.r)), rest = all.filter((q) => !bowl.has(q.r)), seen = new Set<Piece>(), parts: Piece[][] = [];
  for (const s of rest) {
    if (seen.has(s)) continue;
    const part = [s]; seen.add(s);
    for (const m of part) for (const n of rest) if (!seen.has(n) && (joined(m, n) || touch(m, n))) { seen.add(n); part.push(n); }
    parts.push(part);
  }
  const size = (p: Piece[]) => p.reduce((s, q) => s + q.a, 0);
  parts.sort((p, q) => size(q) - size(p));
  return parts.slice(1).filter((p) => size(p) < 150 && p.every((q) => q.way) && p.some((q) => out.some((g) => joined(g, q) || touch(g, q)))).flat().map((q) => q.r);
}

export function leaveBowlOut(L: InteriorLayout, b: Pick<Building, 'kind'> & { id?: string }): number {
  if (L.kind !== 'stadium' && b.kind !== 'stadium') return 0;
  const airy = (r: InteriorRoom) => r.kind !== 'void' && !r.home && SKY.test((r.ceilingMaterial || (r.finish && L.finishes?.[r.finish]?.ceiling) || '').toLowerCase());
  const field = (r: InteriorRoom) => FIELD.test(r.kind ?? '') && airy(r);
  const stand = (r: InteriorRoom) => airy(r) && normKind(r.kind, L.kind) === 'stands';
  const all = L.floors.flatMap((f) => f.rooms);
  if (!all.some((r) => field(r) && polyArea(r.polygon) > 2000) || !all.some(stand)) return 0;
  let n = 0;
  L.floors.forEach((f, i) => {
    const bowl = new Set(f.rooms.filter((r) => field(r) || stand(r)));
    if (!bowl.size || f.rooms.every((r) => r.kind === 'void' || bowl.has(r))) return;
    const out = [...bowl, ...strays(L, f, bowl)], gone = new Set(out.map((r) => r.id));
    n += bowl.size;
    for (const r of out as Left[]) { r.kind = 'void'; r.leftOut = true; if (b.id && SHOWN.has(b.id)) r.seen = true; }
    if (f.openings) f.openings = f.openings.filter((o) => !o.between?.some((id) => gone.has(id)));
    for (const g of [L.floors[i - 1], f]) if (g?.links) {
      const kept = g.links.filter((l) => !out.some((r) => inPoly(r.polygon, l.at[0], l.at[1])));
      if (kept.length) g.links = kept;
    }
  });
  return n;
}

export const leftOut = (f: InteriorFloor) => f.rooms.some((r: Left) => r?.leftOut);

export function inBowl(f: InteriorFloor, [x, z]: XZ) {
  let out = held.get(f.rooms);
  if (!out) held.set(f.rooms, (out = f.rooms.filter((r: Left) => r?.leftOut && !r.seen && r.polygon?.[0])));
  return out.some((r) => inPoly(r.polygon, x, z) || edgeDist(r.polygon, x, z) < 1);
}

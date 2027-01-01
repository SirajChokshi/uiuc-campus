import type { XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { edgeDist, inPoly, inRect, rd, rw } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, PLink, PRoom, Plan } from '../plan.ts';

const HOMES = new Set(['osm:way/245487839', 'osm:relation/1860883', 'osm:relation/12324536']);
const SHARED = new Set<Kind>(['lounge', 'library', 'open_office', 'dining', 'gallery', 'living', 'garage', 'mailroom']);
const SHUT = new Set<Kind>(['restroom', 'bathroom', 'elevator', 'stairs', 'storage', 'mechanical', 'dorm', 'bedroom', 'locker']);

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const outOf = (d: Door, i: number): XZ => (d.a === i ? [-d.n[0], -d.n[1]] : d.n);
const rank = (r: PRoom) => (isCirculation(r.kind) && !r.src.unit ? 3 : SHARED.has(r.kind) ? 2 : SHUT.has(r.kind) ? 0 : 1);

function holds(r: PRoom) {
  const a = Math.min(rw(r.inner), rd(r.inner)), b = Math.max(rw(r.inner), rd(r.inner));
  return r.kind === 'stairs' ? a >= 1.4 && b >= 3 : a >= 1.8;
}

export function seatInCores(p: Plan, L: InteriorLayout) {
  if (!p.links.length || HOMES.has(L.buildingId)) return;
  const stray = p.links.filter((l) => l.kind !== 'ramp' && p.rooms[l.room] && p.rooms[l.room].kind !== l.kind);
  if (!stray.length) return;
  const cores = p.rooms.filter((r) => (r.kind === 'stairs' || r.kind === 'elevator') && r.reached && !r.src.unit && holds(r));
  let parts: Uint8Array[] | null = null;
  const joined = (a: XZ, b: XZ) => {
    if (!p.wings.length) return true;
    parts ??= p.starts().map((k) => p.flood([k]));
    return parts.some((m) => m[p.grid.idx(a[0], a[1])] && m[p.grid.idx(b[0], b[1])]);
  };
  const pairs: { l: PLink; r: PRoom; d: Door; off: number }[] = [];
  for (const l of stray) for (const r of cores) {
    if (r.kind !== l.kind || !inRect(r.box, l.at[0], l.at[1], 10)) continue;
    const off = inPoly(r.poly, l.at[0], l.at[1]) ? 0 : edgeDist(r.poly, l.at[0], l.at[1]), here = p.rooms[l.room];
    const worth = (d: Door) => { const o = p.rooms[across(d, r.i)]; return Math.max(rank(o), o === here ? 2.5 : 0); };
    const d = r.doors.filter((q) => q.b >= 0 && q.kind !== 'exit' && p.rooms[across(q, r.i)].reached).sort((m, n) => worth(n) - worth(m))[0];
    if (!d) continue;
    const o = p.rooms[across(d, r.i)], near = o === here || rank(o) === 3;
    if (off > (near ? 10 : 4)) continue;
    if (o !== here && (rank(o) < rank(here) || (rank(o) < 2 && off > 3))) continue;
    if (o.src.unit && o.src.unit !== here.src.unit) continue;
    if (joined(l.spot, r.spot)) pairs.push({ l, r, d, off });
  }
  pairs.sort((m, n) => m.off - n.off);
  const moved = new Set<PLink>();
  const seat = ({ l, r, d }: (typeof pairs)[number]) => {
    l.spot = r.spot; l.room = r.i; l.n = outOf(d, r.i);
    r.doors = [d, ...r.doors.filter((q) => q !== d)];
    moved.add(l);
  };
  const held = (r: PRoom) => p.links.filter((o) => o.room === r.i);
  for (const q of pairs) if (!moved.has(q.l) && !held(q.r).length) seat(q);
  for (const q of pairs) {
    if (moved.has(q.l) || q.l.kind !== 'stairs' || q.off > 4) continue;
    const others = held(q.r);
    if (others.length && others.every((o) => o.kind === 'stairs' && !(o.up && q.l.up) && !(o.down && q.l.down))) seat(q);
  }
}

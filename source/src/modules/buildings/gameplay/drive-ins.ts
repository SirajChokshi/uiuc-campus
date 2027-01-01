import type { Building, Road, XZ } from '../../../core/data.ts';
import { isDrivable, ringArea } from '../../../core/geo.ts';
import { inPiece, meet } from '../carve.ts';
import { inMass, isOpen, type City, type Mass, type Model } from '../model.ts';
import { markedDrives, type Hollow } from '../place.ts';
import type { Edge } from '../poly.ts';

export interface DriveWay {
  at: XZ; dir: XZ;
  width: number; depth: number; run: number;
  through: boolean;
  clear: number;
}

export interface DriveIn {
  building: Building;
  kind: 'hall' | 'undercroft' | 'passage';
  roof: XZ[][];
  top: number;
  area: number;
  ways: DriveWay[];
  stalls: { at: XZ; dir: XZ }[];
  posts: XZ[];
}

export interface DriveInHost { building: Building; room: number }

declare module '../api.ts' {
  interface BuildingsService {
    driveInHosts?(): DriveInHost[];
    driveIns?(id: string): DriveIn[];
  }
}

interface Hall {
  h: { at: XZ; dir: XZ; o0: number; o1: number; s0: number; s1: number };
  fit?: { stalls: { o: number; s: number; fo: number; fs: number }[]; posts: XZ[] };
}
const hallOf = (k: Hollow) => (k as Hollow & { hall?: Hall }).hall;

const GAP = 3.2, DEEP = 5.5, HEAD = 2.3;
const HALF = 1.15, POST = 0.3;

interface Part { k: Hollow; q: Mass }
interface Mouth { e: Edge; s0: number; s1: number; top: number }

const cache = new WeakMap<City, Map<string, DriveIn[]>>();

const drive = (r: Road) => isDrivable(r) && r.kind === 'service' && r.tags?.service !== 'drive-through' && !(r.width > 0 && r.width < 4);

function crosses(m: Model, r: Road) {
  for (let i = 1; i < r.points.length; i++) {
    const [ax, az] = r.points[i - 1], [bx, bz] = r.points[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
    for (let j = 0; j <= n; j++) {
      const x = ax + ((bx - ax) * j) / n, z = az + ((bz - az) * j) / n;
      if (x > m.box.minX && x < m.box.maxX && z > m.box.minZ && z < m.box.maxZ && m.masses.some((q) => q.grounded && !isOpen(q) && inMass(q, x, z))) return true;
    }
  }
  return false;
}

export function mayDriveIn(city: City, m: Model) {
  const b = m.b;
  if (m.arch === 'canopy') return false;
  return (Array.isArray(b.openings) && b.openings.some((o) => o && o.kind !== 'passage' && (o.depth ?? 6) >= DEEP - 2.5 && (o.height ?? 2.8) >= HEAD - 0.1))
    || b.kind === 'parking' || markedDrives(city, m.box).some((r) => drive(r) && crosses(m, r));
}

export function driveInHosts(city: City): DriveInHost[] {
  const out: DriveInHost[] = [];
  for (const m of city.models.values()) {
    if (!mayDriveIn(city, m)) continue;
    let room = 0;
    if (Array.isArray(m.b.openings)) for (const o of m.b.openings) if (o && o.kind !== 'passage' && (o.height ?? 2.8) >= 2.6 && (o.width ?? 9) >= 4) room = Math.max(room, Math.min(12, o.depth ?? 6));
    for (const r of markedDrives(city, m.box)) if (drive(r) && crosses(m, r)) room = Math.max(room, Math.min(12, r.width * 1.5));
    out.push({ building: m.b, room });
  }
  return out;
}

export function driveIns(city: City, id: string): DriveIn[] {
  let known = cache.get(city);
  if (!known) cache.set(city, (known = new Map()));
  let out = known.get(id);
  if (!out) { const m = city.models.get(id); known.set(id, (out = m && mayDriveIn(city, m) ? find(city, m) : [])); }
  return out;
}

function find(city: City, m: Model): DriveIn[] {
  const D = city.detail(m), roads = new Map(markedDrives(city, m.box).map((r) => [r.id, r]));
  const parts: Part[] = [];
  D.forEach((d, i) => { for (const k of d.hollows ?? []) parts.push({ k, q: m.masses[i] }); });
  const groups: Part[][] = [];
  const left = new Set(parts);
  for (const p of parts) {
    if (!left.delete(p)) continue;
    const g = [p];
    for (let i = 0; i < g.length; i++) for (const o of left) if (meet(g[i].k.pieces, o.k.pieces)) { left.delete(o); g.push(o); }
    groups.push(g);
  }
  const mouths: Mouth[] = [];
  for (const d of D) for (const w of d.walls) for (const p of w.fit?.portals ?? []) mouths.push({ e: w.e, s0: p.s0, s1: p.s1, top: p.top });

  const out: DriveIn[] = [];
  for (const g of groups) {
    const hall = g.map((p) => hallOf(p.k)).find((h) => h?.fit) ?? hallOf(g[0].k);
    const road: Road | undefined = g.map((p) => (p.k.road ? roads.get(p.k.road) : undefined)).find(Boolean);
    const kind: DriveIn['kind'] = hall ? 'hall' : g.some((p) => p.k.kind === 'tuck_under') ? 'undercroft' : 'passage';
    if (kind === 'passage' && (!road || !drive(road))) continue;
    const roof = g.flatMap((p) => p.k.roof), area = roof.reduce((a, r) => a + Math.abs(ringArea(r)), 0);
    if (area < 18) continue;
    const under = (x: number, z: number) => g.some((p) => inMass(p.q, x, z) && p.k.pieces.some((k) => inPiece(k, x, z)));
    const top = Math.min(...g.map((p) => p.k.top));
    const around = city.near((m.box.minX + m.box.maxX) / 2, (m.box.minZ + m.box.maxZ) / 2, Math.max(m.box.maxX - m.box.minX, m.box.maxZ - m.box.minZ) / 2 + 16).filter((o) => o.arch !== 'canopy');
    const walled = (x: number, z: number) => {
      if (under(x, z)) return false;
      for (const o of around) for (let i = 0; i < o.masses.length; i++) {
        const q = o.masses[i];
        if (isOpen(q) || !inMass(q, x, z) || (!q.grounded && q.y0 - city.groundY(x, z) > 2.2)) continue;
        const d = city.detail(o)[i];
        if (d && d.style.arch !== 'canopy' && !d.hollows?.some((k) => k.pieces.some((c) => inPiece(c, x, z)))) return true;
      }
      return false;
    };
    const posts: XZ[] = g.flatMap((p) => p.k.posts);
    const stalls: DriveIn['stalls'] = [];
    if (hall?.fit) {
      const { at, dir } = hall.h, W = (o: number, s: number): XZ => [at[0] + dir[0] * o - dir[1] * s, at[1] + dir[1] * o + dir[0] * s];
      for (const [o, s] of hall.fit.posts) posts.push(W(o, s));
      for (const t of hall.fit.stalls) stalls.push({ at: W(t.o, t.s), dir: [dir[0] * t.fo - dir[1] * t.fs, dir[1] * t.fo + dir[0] * t.fs] });
    }
    const ways: DriveWay[] = [];
    for (const { e, s0, s1, top: head } of mouths) {
      if (s1 - s0 < GAP) continue;
      const P = (s: number, o: number): XZ => [e.a[0] + e.tx * s - e.nx * o, e.a[1] + e.tz * s - e.nz * o];
      const mid = (s0 + s1) / 2;
      if (!under(...P(mid, 0.4)) || under(...P(mid, -0.4)) || walled(...P(mid, -0.6))) continue;
      const cuts = [s0 - POST];
      for (const [x, z] of posts) {
        const s = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, o = -((x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz);
        if (s > s0 - 0.2 && s < s1 + 0.2 && o > -0.5 && o < 3) cuts.push(s);
      }
      cuts.sort((a, b) => a - b); cuts.push(s1 + POST);
      const near = posts.map(([x, z]): XZ => [(x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, -((x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz)]).filter(([s, o]) => s > s0 - 2 && s < s1 + 2 && o > -1);
      for (let i = 1; i < cuts.length; i++) {
        const a = cuts[i - 1] + POST, b = cuts[i] - POST, w = b - a;
        if (w < GAP) continue;
        const n = kind === 'undercroft' ? Math.max(1, Math.floor(w / 4.2)) : 1;
        for (let j = 0; j < n; j++) {
          const s = a + ((j + 0.5) * w) / n, [x, z] = P(s, 0), g0 = city.groundY(x, z);
          if (Math.min(top, head) - g0 < HEAD) continue;
          let depth = 0, stop = 40;
          for (const [ps, po] of near) if (Math.abs(ps - s) < HALF + POST && po > -0.5) stop = Math.min(stop, po - 0.75);
          while (depth < stop && [-HALF, 0, HALF].every((l) => under(...P(s + l, depth + 0.25)))) depth += 0.5;
          if (depth < DEEP) continue;
          let run = 0;
          while (run < 14 && ![-HALF, HALF].some((l) => walled(...P(s + l, -run - 0.5)))) run += 1;
          if (run < 6) continue;
          const through = depth < 40 && !walled(...P(s, depth + 1.5)) && !under(...P(s, depth + 1.5));
          ways.push({ at: [x, z], dir: [-e.nx, -e.nz], width: w / n, depth, run, through, clear: Math.min(top, head) - g0 });
        }
      }
    }
    if (ways.length) out.push({ building: m.b, kind, roof, top, area, ways, stalls, posts });
  }
  return out;
}


import type { XZ } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import { corridor, inPiece, type Piece } from '../carve.ts';
import { pt2, type Cut, type MeshBuf } from '../mesh.ts';
import type { DriveHall } from '../gameplay/garage-halls.ts';
import { inMass, type City, type Door, type Model } from '../model.ts';
import type { Hollow, Panel } from '../place.ts';
import type { Edge } from '../poly.ts';
import { tends } from './floors.ts';

export interface Gate { doors: Door[]; at: XZ; dir: XZ; s: number; w: number; ground: number; h: number; back: number; recess?: Panel }

const WIDE = 4.5, NARROW = 2.8, TWIN_GAP = 1.2;
const PARTY = 1.3;

const odd = (d: Door) => /fire|dock|loading/i.test(`${d.src.name ?? ''} ${d.src.kind ?? ''}`);
const plainBay = (d: Door) => d.kind === 'garage' && d.leaf === 'open' && !d.wall.arc && d.h >= 2.5 && d.rise < 0.1 && !odd(d);

function recessOf(m: Model, d: Door): Panel | undefined {
  if (!d.seat || d.seat > -0.3 || d.seat < -6) return undefined;
  const q = m.masses[d.mass];
  const p = d.wall.fit?.panels.find((k) => k.entered && k.depth === d.seat && k.s0 < d.s && k.s1 > d.s && k.y0 <= q.y0 + 0.01 && k.y1 > d.ground + 2);
  if (!p || p.loft || p.win || p.holes || p.glazedDoors || p.y1 - d.ground < 2.7) return undefined;
  if (m.doors!.some((o) => o !== d && o.wall === d.wall && o.s > p.s0 && o.s < p.s1)) return undefined;
  if (m.columns?.some((k) => k.wall === d.wall && k.out < 0 && k.at.some((s) => s > p.s0 && s < p.s1))) return undefined;
  return p;
}

const gate = (city: City, doors: Door[], s: number, w: number, recess?: Panel): Gate => {
  const d = doors[0], e = d.wall.e;
  const ground = Math.min(...doors.map((o) => o.ground), ...(doors.length > 1 ? [-0.5, 0, 0.5].map((k) => city.groundY(...pt2(e, s + k * w))) : []));
  return { doors, at: pt2(e, s), dir: [-e.nx, -e.nz], s, w, ground, h: Math.min(...doors.map((o) => o.ground + o.h)) - ground, back: recess ? -recess.depth : 0, recess };
};

function served(city: City, g: Gate) {
  for (const o of [2, 4, 6]) {
    const x = g.at[0] - g.dir[0] * o, z = g.at[1] - g.dir[1] * o;
    if (city.geo.roadsNear(x, z, 6, (r) => isDrivable(r) && !r.bridge).some((k) => k.dist < Math.max(1.5, k.road.width / 2) && Math.abs(k.dx * g.dir[0] + k.dz * g.dir[1]) > 0.8)) return true;
  }
  return false;
}

function approach(city: City, m: Model, g: Gate) {
  const w = g.doors[0].wall, a = g.s - g.w / 2, b = g.s + g.w / 2, hit = (k: { s0: number; s1: number }) => k.s0 < b - 0.05 && k.s1 > a + 0.05;
  if (w.fit?.panels.some((p) => p !== g.recess && Math.abs(p.depth) > 0.01 && p.y0 < g.ground + 2.5 && hit(p))) return false;
  if (w.fit?.bows.some((p) => p.y0 < g.ground + 2.5 && hit(p)) || w.fit?.balconies.some((p) => p.y < g.ground + 2.5 && hit(p))) return false;
  if (m.columns?.some((k) => k.wall === w && k.at.some((s) => s > a - k.r && s < b + k.r))) return false;
  const near = city.near(g.at[0], g.at[1], 14).filter((o) => o.arch !== 'canopy');
  for (let o = 0.5; o <= 8; o += 1) for (const k of [-1.3, 0, 1.3]) {
    const x = g.at[0] - g.dir[0] * o - g.dir[1] * k, z = g.at[1] - g.dir[1] * o + g.dir[0] * k;
    if (near.some((n) => n.masses.some((q) => q.grounded && inMass(q, x, z)))) return false;
  }
  return true;
}

const hollowsOf = (m: Model): Hollow[] => m.detail!.flatMap((d) => d.hollows ?? []);

export function gatesOf(city: City, m: Model): Gate[] {
  if (m.site || !tends(m.id)) return [];
  const old = hollowsOf(m);
  if (old.some((k) => k.kind !== 'passage' || !k.road || k.dark)) return [];
  const passed = old.flatMap((k) => k.pieces);
  const moved = (d: Door) => passed.some((k) => inPiece(k, d.src.at[0], d.src.at[1], 1.5));
  const bays = m.doors!.filter((d) => plainBay(d) && !moved(d));
  const out: Gate[] = [], used = new Set<Door>();
  for (const d of bays) {
    if (used.has(d)) continue;
    if (d.seat) {
      const p = d.w >= WIDE ? recessOf(m, d) : undefined;
      if (p) out.push(gate(city, [d], d.s, d.w, p));
    } else if (d.w >= WIDE) out.push(gate(city, [d], d.s, d.w));
    else if (d.w >= NARROW) {
      const t = bays.find((o) => o !== d && !used.has(o) && !o.seat && o.wall === d.wall && o.w >= NARROW && o.w < WIDE && Math.abs(o.s - d.s) - (o.w + d.w) / 2 < TWIN_GAP && Math.abs(o.ground - d.ground) < 0.4);
      if (!t) continue;
      const a = Math.min(d.s - d.w / 2, t.s - t.w / 2), b = Math.max(d.s + d.w / 2, t.s + t.w / 2);
      if (b - a < WIDE) continue;
      used.add(t);
      out.push(gate(city, t.main ? [t, d] : [d, t], (a + b) / 2, b - a));
    }
  }
  const ok = out.filter((g) => approach(city, m, g)), led = ok.filter((g) => served(city, g));
  return [...led, ...ok.filter((g) => !led.includes(g))];
}

export function barred(city: City, m: Model): (x: number, z: number) => boolean {
  const keep: Piece[] = hollowsOf(m).flatMap((k) => k.pieces);
  const R = Math.hypot(m.box.maxX - m.box.minX, m.box.maxZ - m.box.minZ) / 2 + 2, ways: Piece[] = [];
  for (const { road } of city.geo.roadsNear(m.c[0], m.c[1], R, (r) => !r.bridge && !((r.layer ?? 0) > 0))) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let inside = 0;
      if (Math.max(a[0], b[0]) < m.box.minX || Math.min(a[0], b[0]) > m.box.maxX || Math.max(a[1], b[1]) < m.box.minZ || Math.min(a[1], b[1]) > m.box.maxZ) continue;
      for (let t = 0; t <= len && inside < 2; t += 1) {
        const x = a[0] + ((b[0] - a[0]) * t) / (len || 1), z = a[1] + ((b[1] - a[1]) * t) / (len || 1);
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([u, v]) => m.masses.some((q) => inMass(q, x + u, z + v)))) inside++;
      }
      if (inside >= 2) ways.push(...corridor([a, b], Math.max(1, (road.width || 2) / 2), 0, 0));
    }
  }
  return (x, z) => keep.some((k) => inPiece(k, x, z, PARTY)) || ways.some((k) => inPiece(k, x, z, 1));
}

export function headOf(g: Gate, top: number) {
  const want = Math.min(top, g.ground + Math.max(g.h, 2.7));
  return g.recess ? Math.min(want, g.recess.y1 - 0.25) : want;
}

const opened = new WeakMap<Panel, Cut[]>();

export function openGate(m: Model, g: Gate, hall: DriveHall, head: number) {
  const [d, twin] = g.doors;
  d.through = hall; d.ground = g.ground; d.rise = 0; d.h = head - g.ground;
  if (twin) {
    d.s = g.s; d.w = g.w; d.span = Math.max(d.span, g.w + 0.5);
    m.doors = m.doors!.filter((o) => o !== twin);
  }
  if (g.recess) {
    const cut = [{ s0: g.s - g.w / 2, s1: g.s + g.w / 2, y0: -1e4, y1: head }];
    g.recess.holes = cut;
    opened.set(g.recess, cut);
  }
}

export function recessBack(b: MeshBuf, e: Edge, p: Panel, y0: number) {
  const cut = opened.get(p);
  if (!cut) { b.wall(e, p.s0, p.s1, y0, p.y1, 0, 0, p.depth); return; }
  const was = b.cuts;
  b.cuts = { e, list: cut };
  b.wall(e, p.s0, p.s1, y0, p.y1, 0, 0, p.depth);
  b.cuts = was;
}


import type { Building, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { galleriesOf } from '../fix/gyms-galleries.ts';
import { Frame2, Grid, cleanPoly, edgeDist, inPoly, nearestEdge, polyArea, rArea, rectOf } from '../geom.ts';
import { normKind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { shellOf, type Body } from './contain-shell.ts';
import { HEADROOM, ceilingUnder, clearOver, nearRoofs, outdoors, roofOver, type Roofs } from './shellfit-ceilings.ts';

const OVER_DECK = 2.4;
const SHARE = 0.15, LEAST = 40;
const GAIN = 0.3, ENOUGH = 3.5;
const PART = 8, WIDE = 1.2;

const indoors = (r: InteriorRoom) => r.kind !== 'void' && !outdoors(r);

export function roofsOf(shell: Body[], rooms: InteriorRoom[]): Roofs {
  const box = rectOf(rooms.flatMap((r) => r.polygon[0])), grid = new Grid(box, Math.max(0.5, Math.sqrt(rArea(box) / 30000)), 2);
  const top = new Float32Array(grid.n).fill(-Infinity);
  let peak = -Infinity;
  for (const m of shell) {
    const flat = m.eave === m.peak;
    grid.fill(m.poly, (k) => {
      if (m.peak <= top[k]) return;
      const y = flat ? m.peak : m.roof(grid.cx(k), grid.cz(k));
      if (y > top[k]) top[k] = y;
      if (y > peak) peak = y;
    });
  }
  const E = { frame: new Frame2(0, 0, 0), grid, top, peak, at(x: number, z: number) { const k = grid.idx(x, z); return k < 0 ? -Infinity : top[k]; } };
  return { E, near: nearRoofs(E), least: (p, r) => Math.max(0, ...(galleriesOf(p)?.decks ?? []).filter((d) => d.room === r.i).map((d) => d.y + OVER_DECK)) };
}

const ceilingOf = (R: Roofs, poly: Polygon, y: number, h: number) => ceilingUnder(R, clearOver(R, poly, y), h);

function seam(a: Polygon, b: Polygon) {
  let best: { x: number; z: number; nx: number; nz: number; w: number } | null = null, most = WIDE - 0.2;
  const ring = a[0];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len <= most) continue;
    const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, e = nearestEdge(b, x, z);
    if (e.d < 0.05) { most = len; best = { x, z, nx: e.nx, nz: e.nz, w: len }; }
  }
  return best;
}

function roomy(poly: Polygon) {
  const box = rectOf(poly[0]), g = new Grid(box, 0.4, 0), m = new Uint8Array(g.n), n = Math.round(WIDE / 0.4);
  g.fill(poly, (k) => (m[k] = 1));
  for (let j = 0; j + n <= g.h; j++) for (let i = 0; i + n <= g.w; i++) {
    let ok = true;
    for (let v = 0; v < n && ok; v++) for (let u = 0; u < n && ok; u++) ok = !!m[(j + v) * g.w + i + u];
    if (ok) return true;
  }
  return false;
}

function part(poly: Polygon, F: Frame2, R: Roofs, tall: Body[], y: number, need: number): { poly: Polygon; high: boolean }[] | null {
  const box = rectOf(poly[0]), cuts: number[][] = [[], []];
  for (const m of tall) for (const ring of F.polyToLocal(m.poly)) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    for (const ax of [0, 1]) {
      const lo = ax ? box.z0 : box.x0, hi = ax ? box.z1 : box.x1;
      if (Math.abs(a[ax] - b[ax]) < 0.3 && Math.abs(a[1 - ax] - b[1 - ax]) > 1 && a[ax] > lo + 0.5 && a[ax] < hi - 0.5) {
        const own = poly[0].map((p) => p[ax]).find((v) => Math.abs(v - a[ax]) < 0.6 && v > lo + 0.3 && v < hi - 0.3) ?? a[ax];
        if (!cuts[ax].some((v) => Math.abs(v - own) < 0.6)) cuts[ax].push(own);
      }
    }
  }
  if (!cuts[0].length && !cuts[1].length) return null;
  const P = new Partition(poly, cuts[0], cuts[1]), C = P.pieces;
  const high = C.map((c) => {
    const [x, z] = F.toWorld(c.cx, c.cz), t = R.E.at(x, z);
    return t >= need || t < y + HEADROOM ? 1 : 0;
  });
  const group = () => {
    const of = C.map(() => -1), list: { cells: number[]; area: number }[] = [];
    C.forEach((_, s) => {
      if (of[s] >= 0) return;
      const G = { cells: [s], area: 0 }, id = list.push(G) - 1;
      of[s] = id;
      for (let i = 0; i < G.cells.length; i++) {
        const c = C[G.cells[i]];
        G.area += c.area;
        for (const { p } of c.nb) if (of[p] < 0 && high[p] === high[s]) { of[p] = id; G.cells.push(p); }
      }
    });
    return { of, list };
  };
  let { of, list } = group();
  for (let guard = 0; guard < 20 && list.length > 1; guard++) {
    const small = list.map((G, i) => i).filter((i) => list[i].area < PART).sort((a, b) => list[a].area - list[b].area)[0];
    if (small === undefined) break;
    for (const c of list[small].cells) high[c] ^= 1;
    ({ of, list } = group());
  }
  if (list.length < 2 || list.length > 6) return null;
  const out: { poly: Polygon; high: boolean; area: number }[] = [];
  for (const [id, polys] of P.merge(of)) {
    const q = polys.length === 1 && cleanPoly(polys[0], 0.01);
    if (!q || !roomy(q)) return null;
    out.push({ poly: q, high: !!high[list[id].cells[0]], area: list[id].area });
  }
  return out.sort((a, b) => b.area - a.area);
}

const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));

function partCorridors(f: InteriorFloor, R: Roofs, shell: Body[], F: Frame2, h: number, doors: XZ[], host?: string) {
  const need = f.y + h - 0.5, tall = shell.filter((m) => m.peak >= need);
  if (!tall.length) return;
  const ids = new Set(f.rooms.map((r) => r.id)), rooms: InteriorRoom[] = [], ways: InteriorOpening[] = [];
  let openings = f.openings;
  for (const r of f.rooms) {
    const k = normKind(r.kind, host);
    const mine = (k === 'corridor' || k === 'lobby') && !r.unit && indoors(r) ? doors.filter((d) => off(r.polygon, d) < 3) : [];
    if (!mine.length || polyArea(r.polygon) < PART * 2 || ceilingOf(R, r.polygon, f.y, h) >= h) { rooms.push(r); continue; }
    const parts = part(F.polyToLocal(r.polygon), F, R, tall, f.y, need);
    const joins: { a: number; b: number; s: NonNullable<ReturnType<typeof seam>> }[] = [];
    if (parts) for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
      const s = seam(parts[a].poly, parts[b].poly) ?? seam(parts[b].poly, parts[a].poly);
      if (s) joins.push({ a, b, s });
    }
    const reached = new Set([0]);
    for (let i = 0; parts && i < parts.length; i++) for (const j of joins) if (reached.has(j.a) || reached.has(j.b)) { reached.add(j.a); reached.add(j.b); }
    if (!parts || reached.size < parts.length) { rooms.push(r); continue; }
    const world = parts.map((q) => F.polyToWorld(q.poly));
    const entered = mine.some((d) => { const i = world.map((q) => off(q, d)).reduce((m, v, j, l) => (v < l[m] ? j : m), 0); return parts[i].high && ceilingOf(R, world[i], f.y, h) >= h; });
    if (!entered) { rooms.push(r); continue; }
    const made = parts.map((_, i): InteriorRoom => {
      const polygon = world[i];
      let id = r.id;
      if (i) { id = `${r.id}.w${i}`; while (ids.has(id)) id += '_'; ids.add(id); }
      const furniture = Array.isArray(r.furniture) ? r.furniture.filter((it) => (it?.at ? inPoly(polygon, it.at[0], it.at[1]) : !i)) : i ? undefined : r.furniture;
      return { ...r, id, polygon, ...(r.furniture !== undefined && { furniture }) };
    });
    rooms.push(...made);
    openings = openings.map((o) => {
      if (!o.between?.includes(r.id)) return o;
      let best = made[0], d = Infinity;
      for (const q of made) { const e = off(q.polygon, o.at); if (e < d) { d = e; best = q; } }
      return best.id === r.id ? o : { ...o, between: o.between.map((id) => (id === r.id ? best.id : id)) };
    });
    for (const { a, b, s } of joins) {
      const [x, z] = F.toWorld(s.x, s.z), [u, v] = F.toWorld(s.x + s.nx, s.z + s.nz);
      ways.push({ at: [x, z], yaw: yawFromDir(u - x, v - z), width: s.w, kind: 'open', between: [made[a].id, made[b].id] });
    }
  }
  if (!ways.length) return;
  f.rooms = rooms;
  f.openings = [...openings, ...ways];
}

const named = new Map<string, Roofs>();

export function recallRoofs(L: InteriorLayout, b: Building) {
  for (const f of L.floors) {
    const of = f.stack?.wings?.of;
    if (!of) continue;
    let R = named.get(of);
    if (!R) {
      const shell = shellOf(b), rooms = L.floors.flatMap((q) => q.rooms.filter(indoors));
      if (!shell.length || !rooms.length) continue;
      named.set(of, (R = roofsOf(shell, rooms)));
    }
    roofOver(f, R);
  }
}

export function capByRoom(f: InteriorFloor, of: string, R: () => Roofs, shell: Body[], F: () => Frame2, h: number, low: number, doors: XZ[], host?: string) {
  if (!f.stack || !doors.length || low >= ENOUGH || h - low < GAIN) return false;
  const roofs = R(), was = { rooms: f.rooms, openings: f.openings };
  partCorridors(f, roofs, shell, F(), h, doors, host);
  let total = 0, kept = 0;
  const under: { a: number; y: number }[] = [];
  for (const r of f.rooms) {
    if (!indoors(r)) continue;
    const a = polyArea(r.polygon), clear = clearOver(roofs, r.polygon, f.y);
    total += a;
    if (ceilingUnder(roofs, clear, h) >= low + GAIN) kept += a;
    else under.push({ a, y: f.y + clear[clear.length >> 1] });
  }
  if (kept < LEAST || kept < total * SHARE) { Object.assign(f, was); return false; }
  under.sort((p, q) => p.y - q.y);
  let seen = 0;
  const lid = under.find((u) => (seen += u.a) >= (total - kept) / 4)?.y ?? f.y + low;
  named.set(of, roofs);
  roofOver(f, roofs);
  f.height = h;
  f.stack = { ...f.stack, fitted: true, wings: { of, low, lid } };
  return true;
}

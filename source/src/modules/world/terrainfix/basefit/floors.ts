import type { Area, Bounds, Building, Polygon, Road, XZ } from '../../../../core/data.ts';
import { isDrivable } from '../../../../core/geo.ts';
import { notch } from '../../grounds.ts';
import { LAYERS, surf, surfaceOf } from '../../surfaces.ts';
import { Grid, PolyIndex, area, bbox, clamp, cleanRing, clipHalf, hashStr, inPoly, inRing, obb, obbPt, segX, type OBB } from '../../util.ts';

const LOW = 2.3, HIGH = 5.5;
const LEAST = 15, NARROW = 2.5, PIER = 6;
const MOST = 500, MOST_BARE = 300;
const STEP = 0.5;
const SHARED = 0.15;
const ODD = /chimney|smokestack|silo|spire|steeple|cupola|turret|porch|balcony|canopy|roof|sign|penthouse/;
const MATCH: Record<string, string> = { pavers: 'brick', pavers_grey: 'paving_stones', stone: 'stone' };

export interface Floor { building: string; at: XZ; open: number; walked: boolean; surface: string; polygon: Polygon;   tier: number }
interface Shape { poly: XZ[][]; b: Bounds; size: number; index?: PolyIndex }
interface Part extends Shape { lo: number; kind: string }

const apart = (a: Bounds, b: Bounds) => a.minX >= b.maxX || a.maxX <= b.minX || a.minZ >= b.maxZ || a.maxZ <= b.minZ;
const has = (s: Shape, x: number, z: number) => x >= s.b.minX && x <= s.b.maxX && z >= s.b.minZ && z <= s.b.maxZ && (s.index ? s.index.has(x, z) : inPoly(s.poly, x, z));
const crosses = (r: XZ[], q: XZ[]) => r.some((c, i) => q.some((o, j) => segX(c, r[(i + 1) % r.length], o, q[(j + 1) % q.length])));
export const overlaps = (r: XZ[], q: XZ[]) => crosses(r, q) || inRing(r, ...q[0]) || inRing(q, ...r[0]);

function shape(p: Polygon | undefined): Shape | undefined {
  const poly = (Array.isArray(p) ? p : []).map(cleanRing);
  if (!(poly[0]?.length >= 3)) return undefined;
  const rings = poly.filter((r) => r.length >= 3);
  const b = bbox(rings[0]);
  return { poly: rings, b, size: rings.reduce((n, r, i) => n + (i ? -1 : 1) * Math.abs(area(r)), 0), index: rings.reduce((n, r) => n + r.length, 0) > 16 ? new PolyIndex(rings, b.minZ, b.maxZ) : undefined };
}

const low = (lo: number) => lo >= LOW && lo <= HIGH;
export const shelters = (b: Building) => !b.landmark && Array.isArray(b.parts) && b.parts.some((p) => p && low(p.minHeight));

export function signature(b: Building) {
  const n = (v: number) => Math.round((v || 0) * 10);
  return hashStr((b.parts ?? []).map((p) => `${n(p?.minHeight)}:${(p?.polygon ?? []).map((r) => r.map((q) => `${n(q[0])},${n(q[1])}`).join(' ')).join('|')}`).join(';'));
}

function partsOf(b: Building): Part[] {
  const shell = shape(b.polygon);
  if (!shell) return [];
  const parts = (Array.isArray(b.parts) ? b.parts : []).flatMap((p): Part[] => {
    const s = p && shape(p.polygon), lo = Math.max(0, p?.minHeight || 0);
    return s && p.height > lo + 0.3 ? [{ ...s, lo, kind: typeof p.kind === 'string' ? p.kind.toLowerCase() : '' }] : [];
  });
  const whole = { ...shell, lo: 0, kind: 'main' };
  if (!parts.length) return [whole];
  let all = 0, covered = 0;
  for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) {
    const x = shell.b.minX + ((i + 0.5) / 14) * (shell.b.maxX - shell.b.minX), z = shell.b.minZ + ((j + 0.5) / 14) * (shell.b.maxZ - shell.b.minZ);
    if (!has(shell, x, z)) continue;
    all++;
    if (parts.some((p) => has(p, x, z))) covered++;
  }
  return covered / (all || 1) < 0.5 ? [whole, ...parts] : parts;
}

function used(a: Area) {
  const t = a.tags ?? {};
  if (t.campus_site !== undefined) return true;
  if (t.indoor === 'yes' || (a.kind === 'parking' && /multi-storey|underground|rooftop/.test(t.parking ?? ''))) return false;
  if (t.leisure === 'playground') return true;
  if (a.kind === 'other') return t.surface ? surfaceOf(t.surface, surf('grass')).key !== 'grass' : /industrial|railway|garages/.test(t.landuse ?? '');
  if (a.kind === 'grass' || a.kind === 'park') return !!t.surface && surfaceOf(t.surface, surf('grass')).key !== 'grass';
  return true;
}

const atGrade = (r: Road) => {
  const t = r.tags ?? {};
  return r.points?.length > 1 && !r.bridge && !((r.layer ?? 0) > 0) && t.indoor !== 'yes' && t.highway !== 'corridor' && t.location !== 'underground' && !((r.tunnel || (t.tunnel && t.tunnel !== 'no')) && t.tunnel !== 'building_passage');
};

function window(s: Shape, o: OBB, u0: number, u1: number, v0: number, v1: number): XZ[][] | undefined {
  const c0 = o.cx * o.ux + o.cz * o.uz, c1 = -o.cx * o.uz + o.cz * o.ux;
  const cut = (r: XZ[]) => cleanRing(clipHalf(clipHalf(clipHalf(clipHalf(r, o.ux, o.uz, c0 + u0), -o.ux, -o.uz, -(c0 + u1)), -o.uz, o.ux, c1 + v0), o.uz, -o.ux, -(c1 + v1)) as XZ[]);
  let ring = cut(s.poly[0]);
  if (ring.length < 3) return undefined;
  const holes: XZ[][] = [];
  for (const h of s.poly.slice(1)) {
    if (crosses(ring, h)) {
      const left = notch(ring, h);
      if (!left || left.length < 3) {
        const rect = [obbPt(o, u0, v0), obbPt(o, u1, v0), obbPt(o, u1, v1), obbPt(o, u0, v1)];
        let n = 0;
        for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (has(s, ...obbPt(o, u0 + ((i + 0.5) / 8) * (u1 - u0), v0 + ((j + 0.5) / 8) * (v1 - v0)))) n++;
        return n >= 58 ? [rect] : undefined;
      }
      ring = left;
    } else if (inRing(ring, ...h[0])) holes.push(h);
    else if (inRing(h, ...ring[0])) return undefined;
  }
  return [ring, ...holes];
}

export function floorsUnder(hosts: Building[], buildings: Building[], roads: Road[], areas: Area[], taken: XZ[][] = []): Floor[] {
  const own = hosts.map((b) => ({ b, parts: partsOf(b) })).filter((h) => h.parts.some((p) => low(p.lo)));
  if (!own.length) return [];
  type Near = { walls: Shape[]; ground: Shape[]; ways: Road[] };
  const grid = new Grid<Near>(64), near: Near[] = own.map((h) => {
    const n: Near = { walls: [], ground: [], ways: [] };
    grid.addB(n, bbox(h.parts.flatMap((p) => p.poly[0])), 2);
    return n;
  });
  const reach = (pts: XZ[]) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
    return (x1 - x0) * (z1 - z0) > 4e6 ? [] : grid.box(x0, z0, x1, z1);
  };
  const mine = new Map(own.map((h) => [h.b, h.parts]));
  for (const b of buildings) {
    if (!(b?.polygon?.[0]?.length >= 3)) continue;
    const ns = reach(b.polygon[0]);
    if (!ns.length) continue;
    for (const p of mine.get(b) ?? partsOf(b)) if (p.lo < LOW && p.size >= PIER && p.kind !== 'porch') for (const n of ns) n.walls.push(p);
  }
  for (const a of areas) {
    if (!(a?.polygon?.[0]?.length >= 3) || !used(a)) continue;
    const ns = reach(a.polygon[0]), s = ns.length ? shape(a.polygon) : undefined;
    if (s) for (const n of ns) n.ground.push(s);
  }
  for (const r of taken) { const ns = r.length >= 3 ? reach(r) : [], s = ns.length ? shape([r]) : undefined; if (s) for (const n of ns) n.ground.push(s); }
  for (const r of roads) if (r && atGrade(r)) for (const n of reach(r.points)) n.ways.push(r);

  const out: Floor[] = [];
  own.forEach(({ b, parts }, h) => {
    const done: Floor[] = [];
    for (const q of parts.filter((p) => low(p.lo) && p.size >= LEAST && !ODD.test(p.kind)).sort((p, r) => p.lo - r.lo || r.size - p.size)) {
      const walls = near[h].walls.filter((w) => !apart(w.b, q.b)), ground = near[h].ground.filter((w) => !apart(w.b, q.b));
      const o = obb(q.poly[0]), step = Math.max(STEP, Math.sqrt((4 * o.hl * o.hw) / 40000));
      const nu = Math.ceil((2 * o.hl) / step), nv = Math.ceil((2 * o.hw) / step), du = (2 * o.hl) / nu, dv = (2 * o.hw) / nv, cell = du * dv;
      const U = (i: number) => -o.hl + i * du, V = (j: number) => -o.hw + j * dv;
      const at = (c: number) => obbPt(o, U(Math.floor(c / nv) + 0.5), V((c % nv) + 0.5));
      const free = new Uint8Array(nu * nv);
      let all = 0;
      for (let c = 0; c < free.length; c++) {
        const [x, z] = at(c);
        if (!(q.index ? q.index.has(x, z) : inPoly(q.poly, x, z))) continue;
        all++;
        if (!walls.some((w) => has(w, x, z)) && !done.some((d) => inPoly(d.polygon, x, z))) free[c] = 1;
      }
      const regions = (mask: Uint8Array) => {
        const list: number[][] = [], seen = mask.slice();
        const go = (c: number, cells: number[]) => { if (seen[c] === 1) { seen[c] = 2; cells.push(c); } };
        for (let s = 0; s < seen.length; s++) {
          if (seen[s] !== 1) continue;
          const cells = [s];
          seen[s] = 2;
          for (let n = 0; n < cells.length; n++) {
            const c = cells[n], j = c % nv;
            if (c >= nv) go(c - nv, cells);
            if (c + nv < seen.length) go(c + nv, cells);
            if (j > 0) go(c - 1, cells);
            if (j < nv - 1) go(c + 1, cells);
          }
          if (cells.length * cell >= LEAST) list.push(cells);
        }
        return list;
      };
      const found = regions(free);
      if (!found.length) continue;
      const k = Math.max(1, Math.round(NARROW / step / 2)), wide = new Uint8Array(nu * nv);
      const around = (i: number, j: number, f: (c: number) => boolean) => {
        for (let a = i - k; a <= i + k; a++) for (let d = j - k; d <= j + k; d++) if (a < 0 || d < 0 || a >= nu || d >= nv || !f(a * nv + d)) return false;
        return true;
      };
      for (const cells of found) for (const c of cells) {
        const i = Math.floor(c / nv), j = c % nv;
        if (around(i, j, (e) => free[e] === 1)) around(i, j, (e) => (wide[e] = 1) === 1);
      }
      const floors = found.flatMap((cells) => {
        const kept = cells.filter((c) => wide[c]);
        if (kept.length >= cells.length / 2) return [cells];
        const mask = new Uint8Array(nu * nv);
        for (const c of kept) mask[c] = 1;
        return regions(mask);
      });
      for (const cells of floors) {
        const open = cells.length * cell;
        if (open > MOST) continue;
        const mineCells = new Uint8Array(nu * nv);
        let i0 = nu, i1 = 0, j0 = nv, j1 = 0, other = 0, su = 0, sv = 0;
        for (const c of cells) {
          const i = Math.floor(c / nv), j = c % nv;
          mineCells[c] = 1;
          i0 = Math.min(i0, i); i1 = Math.max(i1, i + 1); j0 = Math.min(j0, j); j1 = Math.max(j1, j + 1);
          su += i; sv += j;
          if (ground.length) { const [x, z] = at(c); if (ground.some((g) => has(g, x, z))) other++; }
        }
        const lu = (i1 - i0) * du, lv = (j1 - j0) * dv;
        if (other > cells.length * SHARED || Math.min(lu, lv, open / Math.max(lu, lv)) < NARROW) continue;
        const inside = (x: number, z: number) => {
          const dx = x - o.cx, dz = z - o.cz, i = Math.floor((dx * o.ux + dz * o.uz + o.hl) / du), j = Math.floor((-dx * o.uz + dz * o.ux + o.hw) / dv);
          return i >= 0 && j >= 0 && i < nu && j < nv && mineCells[i * nv + j] === 1;
        };
        let walk: Road | undefined, best = 0, drive = false;
        for (const r of near[h].ways) {
          let run = 0;
          for (let n = 1; n < r.points.length; n++) {
            const [ax, az] = r.points[n - 1], [bx, bz] = r.points[n];
            if (Math.max(ax, bx) < q.b.minX || Math.min(ax, bx) > q.b.maxX || Math.max(az, bz) < q.b.minZ || Math.min(az, bz) > q.b.maxZ) continue;
            const len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(len / 0.5));
            for (let s = 0; s < m; s++) { const t = (s + 0.5) / m; if (inside(ax + (bx - ax) * t, az + (bz - az) * t)) run += len / m; }
          }
          if (run < 1.5) continue;
          if (isDrivable(r) || r.kind === 'rail') drive = true;
          else if (r.kind !== 'steps' && run > best) { walk = r; best = run; }
        }
        if (drive || open > (walk ? MOST : MOST_BARE)) continue;
        const pad = 0.6, polygon = cells.length >= all * 0.85 ? q.poly : window(q, o, clamp(U(i0) - pad, -o.hl, o.hl), clamp(U(i1) + pad, -o.hl, o.hl), clamp(V(j0) - pad, -o.hw, o.hw), clamp(V(j1) + pad, -o.hw, o.hw));
        if (!polygon || Math.abs(area(polygon[0])) < LEAST) continue;
        su /= cells.length; sv /= cells.length;
        const off = (c: number) => Math.hypot(Math.floor(c / nv) - su, (c % nv) - sv);
        const mid = at(cells.reduce((a, c) => (off(c) < off(a) ? c : a)));
        const tier = done.reduce((t, d) => (overlaps(d.polygon[0], polygon[0]) ? Math.max(t, d.tier + 1) : t), 0);
        const layer = walk?.surface ? LAYERS[surfaceOf(walk.surface, surf('sidewalk')).layer].id : 'sidewalk';
        done.push({ building: b.id, at: mid, open, walked: !!walk, surface: MATCH[layer] ?? 'sidewalk', polygon, tier });
      }
    }
    out.push(...done);
  });
  return out;
}

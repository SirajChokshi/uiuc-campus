import type { Building, Facade as Clad, Polygon, Roof, XZ } from '../../../../../core/data.ts';
import { boundsOf, inPolygon, ringArea, yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { Recent } from '../perf-play-jobs/grid.ts';

export interface Mass { poly: Polygon; lo: number; hi: number; kind: string; levels?: number; clad: Partial<Clad>; roof?: Roof; area: number; part: number; curved: boolean }
export interface Wall { a: XZ; along: XZ; out: XZ; len: number; mass: Mass }

const SPIRE = /chimney|smokestack|silo|spire|steeple|cupola|turret|bell|clock|penthouse|stair/;
export const isPorch = (m: Mass) => m.kind === 'porch';
const ok = (p: Polygon | undefined): p is Polygon => !!p?.[0] && p[0].length >= 3;
const areaOf = (p: Polygon) => p.reduce((t, r, i) => t + (i ? -1 : 1) * Math.abs(ringArea(r)), 0);

const masses = new Recent<Building, Mass[]>(400);
export function massesOf(b: Building): Mass[] {
  let out = masses.get(b);
  if (out) return out;
  const clad = b.facade ?? {}, height = b.height > 0.5 ? b.height : Math.max(1, b.levels || 1) * 3.5;
  const shell = (hi: number): Mass => ({ poly: b.polygon, lo: 0, hi, kind: 'main', levels: b.levels, clad, roof: b.roof, area: areaOf(b.polygon), part: -1, curved: !!b.curved });
  const parts: Mass[] = [];
  (b.parts ?? []).forEach((p, i) => {
    const lo = Math.max(0, p?.minHeight || 0);
    if (!ok(p?.polygon) || !(p.height > lo + 0.3)) return;
    parts.push({ poly: p.polygon, lo, hi: p.height, kind: (p.kind ?? '').toLowerCase(), levels: p.levels, clad: p.facade ? { ...clad, ...p.facade } : clad, roof: p.roof ?? b.roof, area: areaOf(p.polygon), part: i, curved: !!(p.curved || b.curved) });
  });
  out = parts;
  if (!parts.length) out = [shell(height)];
  else {
    const bb = boundsOf(b.polygon[0]);
    let tot = 0, cov = 0;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
      const x = bb.minX + ((i + 0.5) / 12) * (bb.maxX - bb.minX), z = bb.minZ + ((j + 0.5) / 12) * (bb.maxZ - bb.minZ);
      if (!inPolygon(b.polygon, x, z)) continue;
      tot++;
      if (parts.some((p) => inPolygon(p.poly, x, z))) cov++;
    }
    const lowest = Math.min(height, ...parts.filter((p) => p.lo >= 0.5 && !SPIRE.test(p.kind) && !/tower/.test(p.kind)).map((p) => p.lo));
    if (cov / (tot || 1) < 0.5 || parts.every(isPorch)) out = [shell(lowest), ...parts];
  }
  masses.set(b, out);
  return out;
}

export const filled = (ms: readonly Mass[], x: number, z: number, y = 1.5) => ms.some((m) => !isPorch(m) && m.lo <= y && m.hi > y && inPolygon(m.poly, x, z));

export const wallAt = (w: { a: XZ; along: XZ; out: XZ }, s: number, o = 0): XZ => [w.a[0] + w.along[0] * s + w.out[0] * o, w.a[1] + w.along[1] * s + w.out[1] * o];
export const alongOf = (w: { a: XZ; along: XZ }, p: XZ) => (p[0] - w.a[0]) * w.along[0] + (p[1] - w.a[1]) * w.along[1];
export const outOf = (w: { a: XZ; out: XZ }, p: XZ) => (p[0] - w.a[0]) * w.out[0] + (p[1] - w.a[1]) * w.out[1];

export function sidesOf(ring: XZ[], tol = 0.3): { a: XZ; b: XZ; out: XZ }[] {
  const pts = ring.filter((p, i) => dist(p, ring[(i + 1) % ring.length]) > 0.05);
  const n = pts.length;
  if (n < 3) return [];
  const sign = ringArea(pts) > 0 ? 1 : -1;
  const turn = (i: number) => {
    const p = pts[(i + n - 1) % n], q = pts[i], r = pts[(i + 1) % n];
    const ux = q[0] - p[0], uz = q[1] - p[1], vx = r[0] - q[0], vz = r[1] - q[1];
    return (ux * vx + uz * vz) / ((Math.hypot(ux, uz) * Math.hypot(vx, vz)) || 1);
  };
  let start = 0;
  for (let i = 1; i < n; i++) if (turn(i) < turn(start)) start = i;
  const P = (i: number) => pts[(start + i) % n];
  const off = (p: XZ, a: XZ, b: XZ) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / (dist(a, b) || 1);
  const out: { a: XZ; b: XZ; out: XZ }[] = [];
  for (let i = 0; i < n;) {
    let j = i + 1;
    grow: while (j < n) {
      const a = P(i), b = P(j + 1), L = dist(a, b);
      if (L < dist(a, P(j))) break;
      for (let k = i + 1; k <= j; k++) if (off(P(k), a, b) > Math.min(tol, 0.08 + L * 0.03)) break grow;
      j++;
    }
    const a = P(i), b = P(j), L = dist(a, b);
    if (L > 0.5) out.push({ a, b, out: [((b[1] - a[1]) / L) * sign, (-(b[0] - a[0]) / L) * sign] });
    i = j;
  }
  return out;
}

export function wallsOf(b: Building, least: number, other: (x: number, z: number) => number): Wall[] {
  const ms = massesOf(b), raw: Wall[] = [];
  for (const m of ms) {
    if (m.lo >= 0.5 || m.hi < 2.6 || isPorch(m) || SPIRE.test(m.kind) || m.curved || m.area < 20) continue;
    for (const s of sidesOf(m.poly[0])) {
      const along: XZ = [s.out[1], -s.out[0]], len = dist(s.a, s.b);
      const fwd = (s.b[0] - s.a[0]) * along[0] + (s.b[1] - s.a[1]) * along[1] > 0;
      raw.push({ a: fwd ? s.a : s.b, along, out: s.out, len, mass: m });
    }
  }
  raw.sort((p, q) => q.len - p.len);
  const joined: Wall[] = [];
  for (const w of raw) {
    const host = joined.find((h) => h.along[0] * w.along[0] + h.along[1] * w.along[1] > 0.998 && Math.abs(outOf(h, w.a)) < 0.25 && Math.abs(h.mass.hi - w.mass.hi) < 0.8
      && alongOf(h, w.a) < h.len + 0.4 && alongOf(h, w.a) + w.len > -0.4);
    if (!host) { joined.push({ ...w }); continue; }
    const s0 = Math.min(0, alongOf(host, w.a)), s1 = Math.max(host.len, alongOf(host, w.a) + w.len);
    host.a = wallAt(host, s0); host.len = s1 - s0;
    if (w.mass.hi < host.mass.hi) host.mass = w.mass;
  }
  const out: Wall[] = [];
  for (const w of joined) {
    if (w.len < least) continue;
    const step = Math.max(1, w.len / 60);
    let from = -1;
    const close = (to: number) => { if (from >= 0 && to - from >= least) out.push({ ...w, a: wallAt(w, from), len: to - from }); from = -1; };
    for (let s = 0; s < w.len - 1e-6; s += step) {
      const e = Math.min(w.len, s + step), q = wallAt(w, (s + e) / 2, 0.8);
      const hidden = (ms.length > 1 && filled(ms, q[0], q[1], Math.min(1.5, w.mass.hi / 2))) || other(q[0], q[1]) > 1;
      if (hidden) close(s); else if (from < 0) from = s;
    }
    close(w.len);
  }
  return out;
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function sideClad(m: Mass, out: XZ): Partial<Clad> {
  const k = COMPASS[((Math.round((-yawFromDir(out[0], out[1]) / Math.PI) * 4) % 8) + 8) % 8], side = m.clad.sides?.[k];
  return side ? { ...m.clad, ...side } : m.clad;
}

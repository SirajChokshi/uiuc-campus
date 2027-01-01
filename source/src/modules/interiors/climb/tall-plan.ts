import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { area, edgeDist, inPoly, inRect, inRing, overlaps, polyArea, rectOf, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';
import type { Plan } from '../plan.ts';

export interface TallMark {
  rooms: { id: string; poly: Polygon; lo: number; hi: number; up: boolean; sky?: boolean; drum?: boolean; hall?: boolean }[];
  under: { poly: Polygon; hi: number }[];
  over?: { id: string; name: string; poly: Polygon; lo: number }[];
  open: XZ[][];
}
type Marked = InteriorFloor & { tall?: TallMark };

export const tallOf = (f: InteriorFloor | undefined): TallMark | undefined => (f as Marked | undefined)?.tall;
export const markTall = (f: InteriorFloor, m: TallMark | undefined) => { if (m && (m.rooms.length || m.under.length || m.over?.length)) (f as Marked).tall = m; else delete (f as Marked).tall; };
const before = new WeakMap<InteriorFloor, { rooms: Polygon[]; held: Polygon[] }>();
export const noteTallBefore = (f: InteriorFloor, rooms: Polygon[], held: Polygon[]) => { before.set(f, { rooms, held }); };
export const tallBefore = (f: InteriorFloor) => before.get(f);
export const hasTall = (f: InteriorFloor | undefined) => !!tallOf(f)?.rooms.length;
export const hasDrum = (f: InteriorFloor | undefined) => !!tallOf(f)?.rooms.some((t) => t.drum);
export const isDrum = (f: InteriorFloor | undefined, poly: Polygon) => !!tallOf(f)?.rooms.some((t) => t.drum && t.poly === poly);

interface Laid { m: TallMark; rooms: { poly: Polygon; box: Rect; lo: number; hi: number; up: boolean; sky?: boolean; drum?: boolean; hall?: boolean }[]; under: { poly: Polygon; box: Rect; hi: number }[]; open: { ring: XZ[]; box: Rect }[]; low: Rect[]; high: Rect[]; thin: { r: Rect; hi: number }[] }
const laid = new WeakMap<Plan, Laid>();

export function stripsOf(p: Polygon, step = 0.2): Rect[] {
  const b = rectOf(p[0]), out: Rect[] = [];
  if (p.length === 1 && Math.abs(area(p[0])) > 0.99 * (b.x1 - b.x0) * (b.z1 - b.z0)) return [b];
  const xs = [...new Set(p.flat().map((q) => q[0]))].sort((a, c) => a - c), cuts: number[] = [xs[0]];
  for (let i = 1; i < xs.length; i++) {
    const d = xs[i] - xs[i - 1];
    if (d < 0.01) continue;
    const n = Math.max(1, Math.ceil(d / step));
    for (let k = 1; k <= n; k++) cuts.push(xs[i - 1] + (d * k) / n);
  }
  for (let i = 1; i < cuts.length; i++) {
    const x0 = cuts[i - 1], x1 = cuts[i], x = (x0 + x1) / 2, zs: number[] = [];
    for (const r of p) r.forEach((a, k) => { const c = r[(k + 1) % r.length]; if ((a[0] > x) !== (c[0] > x)) zs.push(a[1] + ((c[1] - a[1]) * (x - a[0])) / (c[0] - a[0])); });
    zs.sort((a, c) => a - c);
    for (let k = 0; k + 1 < zs.length; k += 2) {
      const z0 = zs[k], z1 = zs[k + 1], was = out.find((q) => Math.abs(q.x1 - x0) < 0.02 && Math.abs(q.z0 - z0) < 0.01 && Math.abs(q.z1 - z1) < 0.01);
      if (was) was.x1 = x1; else out.push({ x0, x1, z0, z1 });
    }
  }
  return out;
}

function laidTall(p: Plan): Laid | undefined {
  const m = tallOf(p.floor);
  if (!m) return undefined;
  const had = laid.get(p);
  if (had?.m === m) return had;
  const L = (q: Polygon) => p.frame.polyToLocal(q);
  const rooms = m.rooms.map((t) => { const poly = L(t.poly); return { poly, box: rectOf(poly[0]), lo: t.lo, hi: t.hi, up: t.up, sky: t.sky, drum: t.drum, hall: t.hall }; });
  const under = m.under.map((t) => { const poly = L(t.poly); return { poly, box: rectOf(poly[0]), hi: t.hi }; });
  const open = m.open.map((q) => { const ring = L([q])[0]; return { ring, box: rectOf(ring) }; });
  const low = rooms.filter((t) => !t.sky || t.lo < 0.5).flatMap((t) => stripsOf(t.poly)), high = rooms.flatMap((t) => stripsOf(t.poly));
  const out: Laid = { m, rooms, under, open, low, high, thin: under.flatMap((t) => stripsOf(t.poly).map((r) => ({ r, hi: t.hi }))) };
  laid.set(p, out);
  return out;
}
export const tallLaid = laidTall;

export function inTall(p: Plan, x: number, z: number, pad = 0) {
  const t = laidTall(p);
  if (!t?.rooms.length) return false;
  if (t.open.some((o) => inRect(o.box, x, z, 0.2) && (inRing(o.ring, x, z) || edgeDist([o.ring], x, z) < 0.2))) return false;
  return t.rooms.some((r) => inRect(r.box, x, z) && inPoly(r.poly, x, z) && (!pad || edgeDist(r.poly, x, z) > pad));
}

export function tallHoles(p: Plan, roof: boolean): Rect[] {
  const t = laidTall(p);
  if (!t?.rooms.length) return [];
  const kept = p.rooms.filter((r) => r.poly?.[0]?.length > 2).map((r) => r.box);
  return (roof ? t.high : t.low).flatMap((h) => {
    const near = [...t.open.map((o) => o.box), ...kept].filter((k) => overlaps(k, h));
    if (!near.length) return [h];
    return less(h, near.filter((k) => t.open.some((o) => o.box === k) || p.rooms.some((r) => r.box === k && keptIn(p, r, k, h))));
  });
}
const keptIn = (p: Plan, r: Plan['rooms'][number], k: Rect, h: Rect) => {
  const x = (Math.max(k.x0, h.x0) + Math.min(k.x1, h.x1)) / 2, z = (Math.max(k.z0, h.z0) + Math.min(k.z1, h.z1)) / 2;
  return inPoly(r.poly, x, z) && !inTall(p, x, z, 0.3);
};
function less(h: Rect, list: Rect[]): Rect[] {
  let out = [h];
  for (const k of list) out = out.flatMap((r) => {
    if (!overlaps(r, k)) return [r];
    const a = Math.max(r.x0, k.x0), b = Math.min(r.x1, k.x1);
    return [{ x0: r.x0, x1: a, z0: r.z0, z1: r.z1 }, { x0: b, x1: r.x1, z0: r.z0, z1: r.z1 }, { x0: a, x1: b, z0: r.z0, z1: Math.max(r.z0, k.z0) }, { x0: a, x1: b, z0: Math.min(r.z1, k.z1), z1: r.z1 }]
      .filter((q) => q.x1 - q.x0 > 0.01 && q.z1 - q.z0 > 0.01);
  });
  return out;
}

const THIN = 0.02, LIP = 0.08;

export function aboveUnder(p: Plan, x: number, z: number, y0: number, h: number, w: number, d: number, yaw: number): [number, number] | null {
  const t = laidTall(p);
  if (!t?.thin.length || y0 > LIP) return [y0, h];
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), u = (c * w + s * d) / 2 - 0.05, v = (s * w + c * d) / 2 - 0.05;
  const r = { x0: x - Math.max(u, 0.01), x1: x + Math.max(u, 0.01), z0: z - Math.max(v, 0.01), z1: z + Math.max(v, 0.01) };
  let lo = y0;
  for (const o of t.thin) if (o.hi > lo && overlaps(o.r, r)) lo = o.hi;
  if (lo === y0) return [y0, h];
  lo = Math.min(lo, LIP);
  return y0 + h > lo + 0.005 ? [lo, Math.max(THIN, y0 + h - lo)] : null;
}

export function thinSlab(p: Plan, q: Rect, y0: number, h: number, put: (r: Rect, y0: number, h: number) => void) {
  const t = laidTall(p), near = t?.thin.filter((o) => o.hi > y0 && overlaps(o.r, q));
  if (!near?.length) { put(q, y0, h); return; }
  let rest = [q];
  for (const o of near.slice().sort((a, b) => b.hi - a.hi)) {
    const lo = Math.min(o.hi, y0 + h + LIP), top = Math.max(y0 + h, lo + THIN);
    rest = rest.flatMap((r) => {
      if (!overlaps(r, o.r)) return [r];
      put({ x0: Math.max(r.x0, o.r.x0), x1: Math.min(r.x1, o.r.x1), z0: Math.max(r.z0, o.r.z0), z1: Math.min(r.z1, o.r.z1) }, lo, top - lo);
      return less(r, [o.r]);
    });
  }
  for (const r of rest) put(r, y0, h);
}

export function cutTall(p: Plan, poly: Polygon): Polygon[] {
  const t = laidTall(p);
  if (!t?.rooms.length) return [poly];
  return without(poly, t.rooms.map((r) => r.poly), t.open.map((o) => [o.ring]));
}

export function without(poly: Polygon, cut: Polygon[], open: Polygon[] = []): Polygon[] {
  const b = rectOf(poly[0]), hits = cut.filter((c) => overlaps(rectOf(c[0]), b));
  if (!hits.length) return [poly];
  const xs: number[] = [], zs: number[] = [];
  const edges = (q: Polygon) => q.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]]));
  const own = edges(poly), other = [...hits, ...open].flatMap(edges);
  for (const [a, c] of other) {
    xs.push(a[0]); zs.push(a[1]);
    for (const [u, v] of own) {
      const d = (c[0] - a[0]) * (v[1] - u[1]) - (c[1] - a[1]) * (v[0] - u[0]);
      if (Math.abs(d) < 1e-9) continue;
      const s = ((u[0] - a[0]) * (v[1] - u[1]) - (u[1] - a[1]) * (v[0] - u[0])) / d, w = ((u[0] - a[0]) * (c[1] - a[1]) - (u[1] - a[1]) * (c[0] - a[0])) / d;
      if (s >= 0 && s <= 1 && w >= 0 && w <= 1) xs.push(a[0] + (c[0] - a[0]) * s);
    }
  }
  for (const [a, c] of other) {
    for (const [u, v] of other) {
      const d = (c[0] - a[0]) * (v[1] - u[1]) - (c[1] - a[1]) * (v[0] - u[0]);
      if (Math.abs(d) < 1e-9) continue;
      const s = ((u[0] - a[0]) * (v[1] - u[1]) - (u[1] - a[1]) * (v[0] - u[0])) / d, w = ((u[0] - a[0]) * (c[1] - a[1]) - (u[1] - a[1]) * (c[0] - a[0])) / d;
      if (s > 0 && s < 1 && w > 0 && w < 1) xs.push(a[0] + (c[0] - a[0]) * s);
    }
    if (Math.abs(a[0] - c[0]) < 0.01 || Math.abs(a[1] - c[1]) < 0.01) continue;
    const n = Math.ceil(Math.abs(c[1] - a[1]) / 0.15);
    for (let k = 0; k <= n; k++) zs.push(a[1] + ((c[1] - a[1]) * k) / n);
  }
  const Q = new Partition(poly, xs, zs);
  const label = Q.pieces.map((q) => (!open.some((o) => inPoly(o, q.cx, q.cz)) && hits.some((c) => inPoly(c, q.cx, q.cz)) ? -1 : 0));
  return label.includes(-1) ? Q.merge(label).get(0) ?? [] : [poly];
}

export function keepTall(f: InteriorFloor) {
  const m = tallOf(f);
  if (!m?.rooms.length) return;
  const cut = m.rooms.map((t) => t.poly), open = m.open.map((q) => [q]);
  f.rooms = f.rooms.flatMap((r) => {
    if (r.kind === 'void' || !r.polygon?.[0]?.length) return [r];
    const b = rectOf(r.polygon[0]);
    if (!cut.some((q) => overlaps(rectOf(q[0]), b))) return [r];
    const left = without(r.polygon, cut, open);
    if (left.length === 1 && left[0] === r.polygon) return [r];
    if (polyArea(r.polygon) - left.reduce((s, q) => s + polyArea(q), 0) < 0.5) return [r];
    return left.filter((q) => polyArea(q) >= 1).sort((a, c) => polyArea(c) - polyArea(a)).map((q, n) => ({ ...r, id: n ? `${r.id}-t${n}` : r.id, polygon: q }));
  });
}

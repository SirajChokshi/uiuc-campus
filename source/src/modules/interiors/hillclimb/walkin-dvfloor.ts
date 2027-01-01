
import type { Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { EVERYTHING } from '../../../core/intrusion.ts';
import { carving, type Carve, type Prism } from '../carve.ts';
import { Frame2, Grid, area, inPoly, inRect, maxRect, overlaps, polyArea, rArea, rectOf, type Rect } from '../geom.ts';
import type { HeroLevel, HeroRoom, HeroSpec } from '../hero-spec.ts';
import { flightVoid, flightsOf, type Hollow } from '../hollows.ts';
import { hostOf, keeps } from '../intrusion-rules.ts';

type Height = (x: number, z: number) => number;
export interface Site { ground: Height; dug?: (at: XZ) => boolean }

const STOREY = 2.2;
const DEEP = 1.8;
const OVER = 0.25;
const RAKED = 0.6;
const FILLED = 0.5;
const WALL = 0.25, GAP = 1.2;
const RIM = 1;
const AHEAD = 12, ASIDE = 5;
const SHAFT = 120;
const CELL = 0.4;
const BEHIND = 1, FAR = 14, WIDE = 12;
const SPILL = 0.15, OUTLINES = 4;
const SLIVER = 0.25;
const LEAST = 2;
const STAIR = /stair|steps|ramp|escalator|elevator|lift/i;
const MENDED = new Map([['int_grainger', 'x1']]);

export const mended = (id: string | null | undefined) => !!id && MENDED.has(id);
export const mendedExit = (id: string | null | undefined, exit: string) => !!id && MENDED.get(id) === exit;

const lit = { on: false };
export const lightPorch = (on: boolean) => { lit.on = on; };
export const porchLit = () => lit.on;

const sites = new WeakMap<object, Site>();
export const siteOn = (F: object, site: Site) => void sites.set(F, site);

const whole = new WeakMap<Carve, Prism[]>();
export const walked = (C: Carve): Prism[] => whole.get(C) ?? C.prisms;
export const capped = (C: Carve) => whole.has(C);

export interface Dug { prisms: Prism[]; level?: HeroLevel; hollow?: Hollow }

const made = new WeakMap<HeroSpec, { key: string; list: Prism[] | null }>();

const floorOf = (r: HeroRoom) => Math.min(r.y, r.spot?.y ?? r.y);
const ok = (p: Polygon | undefined): p is Polygon => !!p?.[0] && p[0].length > 2;
const union = (list: Rect[]): Rect => ({ x0: Math.min(...list.map((b) => b.x0)), z0: Math.min(...list.map((b) => b.z0)), x1: Math.max(...list.map((b) => b.x1)), z1: Math.max(...list.map((b) => b.z1)) });

function storeys(spec: HeroSpec, y: number, level?: HeroLevel) {
  const own = level ?? spec.levels.filter((l) => Math.abs(l.y - y) < 1.5 || (l.low - 0.6 <= y && y <= l.y + 1)).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
  const base = own ? own.y : y;
  return { own, up: spec.levels.find((l) => l.y >= base + STOREY) };
}

export function roofed(spec: HeroSpec, F: object, dug: Dug[], rest: Prism[], wells: readonly { poly: Polygon; y: number }[]): Carve | null {
  const first = dug.filter((d) => d.level), last = dug.filter((d) => !d.level);
  const all = [...first.flatMap((d) => d.prisms), ...rest, ...last.flatMap((d) => d.prisms)];
  const site = mended(spec.id) ? sites.get(F) : undefined;
  if (!site || !dug.length) return carving(all);
  const key = `${spec.origin[1]}|${all.length}|${all.reduce((s, q) => s + q.lo + q.hi + q.box.x0, 0)}`;
  let had = made.get(spec);
  if (had?.key !== key) {
    let list: Prism[] | null = null;
    try { list = capAll(spec, site, [...first, ...last], wells); } catch (e) { fell('the ground cleared for a basement keeps its full height', e); }
    made.set(spec, (had = { key, list: list && [...list, ...rest] }));
  }
  if (!had.list) return carving(all);
  const C = carving(had.list);
  if (C) whole.set(C, all);
  return C;
}

function capAll(spec: HeroSpec, site: Site, dug: Dug[], wells: readonly { poly: Polygon; y: number }[]): Prism[] | null {
  const out: Prism[] = [];
  let changed = false;
  const groups = new Map<number, { own: HeroLevel; up: HeroLevel; list: Prism[] }>();
  for (const d of dug) {
    const { own, up } = storeys(spec, d.level ? d.level.y : d.hollow!.y, d.level);
    if (!own || !up || !d.prisms.length || (d.hollow && (shaft(spec, d.hollow) || !filled(own, d.hollow)))) { out.push(...d.prisms); continue; }
    const g = groups.get(own.level);
    if (g) g.list.push(...d.prisms); else groups.set(own.level, { own, up, list: [...d.prisms] });
  }
  for (const g of groups.values()) {
    const cut = cap(spec, site, g.own, g.up, g.list, wells);
    if (cut) changed = true;
    out.push(...(cut ?? g.list));
  }
  return changed ? out : null;
}

let told = false;
function fell(why: string, error: unknown) {
  if (told) return;
  told = true;
  const g = globalThis as { __slateFallbacks?: { fell?(...a: unknown[]): void }; __slateKept?: { list: unknown[]; sweeps: unknown[]; heard: boolean } };
  const name = 'walkin-dvfloor', where = 'walkin-dvfloor.ts', kind = 'caught';
  if (typeof g.__slateFallbacks?.fell === 'function') g.__slateFallbacks.fell(name, why, error, undefined, where, kind);
  else { const kept = (g.__slateKept ??= { list: [], sweeps: [], heard: false }); if (kept.list.length < 200) kept.list.push({ name, why: `${why}: ${(error as Error)?.message ?? error}`, kind, where }); }
}

function cap(spec: HeroSpec, site: Site, own: HeroLevel, up: HeroLevel, list: Prism[], wells: readonly { poly: Polygon; y: number }[]): Prism[] | null {
  const ways = spec.exits.filter((x) => mendedExit(spec.id, x.id) && Math.abs(x.at.y - up.y) < 2).map((x) => strip(x.at.at, ...yawForward(x.at.yaw), -BEHIND, FAR, WIDE));
  if (!ways.length) return null;
  const around = union(ways.map((w) => rectOf(w[0])));
  if (!list.some((q) => overlaps(q.box, around))) return null;
  const big = list.reduce((m, q) => (rArea(q.box) > rArea(m.box) ? q : m)), Fr = Frame2.of(big.ring);
  const loc = (r: XZ[]) => r.map(([x, z]) => Fr.toLocal(x, z));
  const rings = list.map((q) => loc(q.ring)), B = union(ways.map((w) => rectOf(loc(w[0]))));
  const cell = CELL, G = new Grid(B, cell, 6), n = G.n;
  const paint = (p: Polygon, f: (k: number) => void) => { if (ok(p)) G.fill(Fr.polyToLocal(p), f); };
  const cells = (m: number) => Math.max(1, Math.round(m / cell));

  const lo = new Float32Array(n).fill(Infinity), hi = new Float32Array(n).fill(-Infinity);
  rings.forEach((r, i) => G.fill([r], (k) => { if (list[i].lo < lo[k]) lo[k] = list[i].lo; if (list[i].hi > hi[k]) hi[k] = list[i].hi; }));

  const L = Math.max(1, Math.round(2 / cell)), lw = Math.ceil(G.w / L) + 1, lh = Math.ceil(G.h / L) + 1, lat = new Float32Array(lw * lh).fill(NaN);
  const node = (i: number, j: number) => {
    const q = j * lw + i;
    if (lat[q] !== lat[q]) lat[q] = site.ground(...Fr.toWorld(G.x0 + i * L * cell, G.z0 + j * L * cell));
    return lat[q];
  };
  const groundAt = (k: number) => { const i = Math.floor((k % G.w) / L), j = Math.floor(Math.floor(k / G.w) / L); return Math.min(node(i, j), node(i + 1, j), node(i, j + 1), node(i + 1, j + 1)); };

  const whole = union(rings.map(rectOf)), mid0 = Fr.toWorld((whole.x0 + whole.x1) / 2, (whole.z0 + whole.z1) / 2);
  if (up.sunken && up.y < site.ground(...mid0) - DEEP) return null;
  const host = hostOf(spec.b, spec.layout?.kind), airy = (r: HeroRoom) => keeps(r.room, r.room.kind ?? '', host) === EVERYTHING;
  const base = own.y, split = Math.min(base + STOREY, up.y - 1.2);

  const over = new Uint8Array(n), open = new Uint8Array(n), roof = new Float32Array(n).fill(-Infinity);
  for (const l of spec.levels) for (const r of l.rooms) {
    const f = floorOf(r), top = r.y + r.h, name = `${r.room.kind ?? ''} ${r.room.name ?? ''}`;
    if (f >= split) {
      if (f > up.y + 2.5 || airy(r)) continue;
      paint(r.room.polygon, (k) => { over[k] = 1; });
    } else if (top > base + 0.5) {
      if (airy(r) || (STAIR.test(name) && r.area < 150 && top > up.y - 1) || top > up.y + 1.5) paint(r.room.polygon, (k) => { open[k] = 1; });
      else {
        const lid = f < base - RAKED ? Math.max(top, up.y) : top;
        paint(r.room.polygon, (k) => { if (lid > roof[k]) roof[k] = lid; });
      }
    }
  }
  close(G, over, cells(GAP));
  const kept = grow(G, over, cells(WALL));

  for (const w of wells) paint(w.poly, (k) => { open[k] = 1; });
  for (const s of flightsOf(spec)) {
    const [a, b] = s.at.y < s.to.y ? [s.at, s.to] : [s.to, s.at];
    if (a.y >= split || b.y < split) continue;
    for (const q of flightVoid(s, spec)) paint([q.ring], (k) => { open[k] = 1; });
    const rise = b.y - a.y, run = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]);
    if (run < rise * 1.2 && !s.well) {
      const [fx, fz] = yawForward(s.at.yaw), reach = Math.min(8, rise * 0.9);
      for (const e of [a, b]) paint(strip(e.at, fx, fz, 0, reach + 1, 1.5), (k) => { open[k] = 1; });
    }
  }
  for (const x of spec.exits) {
    const [fx, fz] = yawForward(x.at.yaw);
    if (x.at.y >= split) { paint(strip(x.at.at, fx, fz, 0, 1.5, Math.max(1, (x.width ?? 1) / 2 + 0.5)), (k) => { if (!over[k]) kept[k] = 0; }); continue; }
    paint(strip(x.at.at, fx, fz, -1, AHEAD, Math.max(ASIDE, (x.width ?? 1) / 2 + 2)), (k) => { open[k] = 1; });
  }
  const opened = grow(G, open, cells(RIM)), way = new Uint8Array(n);
  for (const w of ways) paint(w, (k) => { way[k] = 1; });

  const usual = own.y + own.h, near = spread(G, roof, cells(1.2));
  const lid = new Float32Array(n).fill(Infinity);
  let any = 0;
  for (let k = 0; k < n; k++) {
    if (!way[k] || hi[k] < lo[k] || kept[k] || opened[k]) continue;
    const top = roof[k] > -Infinity ? roof[k] : near[k] > -Infinity ? near[k] : usual;
    const at = top + 0.05;
    if (at >= hi[k] - 0.01) continue;
    const g = groundAt(k), f = lo[k] + 0.3;
    if (!(g - f >= DEEP) || g < top + OVER) continue;
    if (site.dug?.(Fr.toWorld(G.cx(k), G.cz(k)))) continue;
    lid[k] = at; any++;
  }
  if (any * cell * cell < LEAST) return null;

  const places = outlines(G, lid, (k) => hi[k] >= lo[k] && lid[k] === Infinity);
  if (!places.length) return null;
  const out: Prism[] = [];
  let changed = false;
  rings.forEach((r, i) => {
    const q = list[i], b = rectOf(r), hits = places.filter((p) => p.lid < q.hi - 0.01 && p.lid > q.lo + 0.5 && overlaps(p.box, b));
    if (!hits.length) { out.push(q); return; }
    const low = Math.min(...hits.map((p) => p.lid));
    let rest: XZ[][] = [area(r) < 0 ? r.slice().reverse() : r], took = false;
    for (const p of hits) rest = rest.flatMap((piece) => { const left = minus(piece, p.ring); if (left) took = true; return left ?? [piece]; });
    if (!took) { out.push(q); return; }
    changed = true;
    out.push({ ...q, hi: low });
    for (const piece of rest) {
      const ring = piece.map(([x, z]) => Fr.toWorld(x, z));
      if (area(ring) < 0) ring.reverse();
      out.push({ ...q, ring, box: rectOf(ring), lo: low });
    }
  });
  return changed ? out : null;
}

interface Place { ring: XZ[]; box: Rect; lid: number }

function outlines(G: Grid, lid: Float32Array, stays: (k: number) => boolean): Place[] {
  const { w, h, cell } = G, seen = new Uint8Array(G.n), out: Place[] = [], one = new Uint8Array(G.n);
  const add = (ring: XZ[], at: number) => out.push({ ring, box: rectOf(ring), lid: at });
  for (let s = 0; s < G.n; s++) {
    if (seen[s] || lid[s] === Infinity) continue;
    const todo = [s]; seen[s] = 1;
    let low = Infinity, i0 = w, i1 = 0, j0 = h, j1 = 0;
    for (let t = 0; t < todo.length; t++) {
      const k = todo[t], i = k % w, j = (k - i) / w;
      low = Math.min(low, lid[k]); one[k] = 1;
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
      for (const [u, v] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
        const q = v * w + u;
        if (u >= 0 && v >= 0 && u < w && v < h && !seen[q] && lid[q] !== Infinity) { seen[q] = 1; todo.push(q); }
      }
    }
    if (todo.length * cell * cell >= LEAST) {
      const pts: XZ[] = [];
      for (const k of todo) {
        const x = G.cx(k), z = G.cz(k), e = cell / 2;
        pts.push([x - e, z - e], [x + e, z - e], [x + e, z + e], [x - e, z + e]);
      }
      const spill = (r: XZ[]) => { let m = 0; G.fill([r], (k) => { if (!one[k] && stays(k)) m++; }); return m; };
      const hull = fewer(hullOf(pts));
      if (spill(hull) <= todo.length * SPILL) add(past(hull, cell * 2, spill), low);
      else for (let m = 0; m < OUTLINES; m++) {
        const R = maxRect(one, w, [i0, j0, i1 + 1, j1 + 1]);
        if (!R || (R[2] - R[0]) * (R[3] - R[1]) * cell * cell < LEAST / 2) break;
        for (let j = R[1]; j < R[3]; j++) one.fill(0, j * w + R[0], j * w + R[2]);
        const free = (a: number, b: number, c: number, d: number) => { for (let j = b; j < d; j++) for (let i = a; i < c; i++) if (i >= 0 && j >= 0 && i < w && j < h && stays(j * w + i)) return 0; return 2; };
        const e = [free(R[0] - 2, R[1], R[0], R[3]), free(R[0], R[1] - 2, R[2], R[1]), free(R[2], R[1], R[2] + 2, R[3]), free(R[0], R[3], R[2], R[3] + 2)];
        const x0 = G.x0 + (R[0] - e[0]) * cell, z0 = G.z0 + (R[1] - e[1]) * cell, x1 = G.x0 + (R[2] + e[2]) * cell, z1 = G.z0 + (R[3] + e[3]) * cell;
        add([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], low);
      }
    }
    for (const k of todo) one[k] = 0;
  }
  return out;
}

const turn = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function hullOf(pts: XZ[]): XZ[] {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (L: XZ[]) => { const o: XZ[] = []; for (const p of L) { while (o.length > 1 && turn(o[o.length - 2], o[o.length - 1], p) <= 1e-9) o.pop(); o.push(p); } o.pop(); return o; };
  return [...half(P), ...half(P.reverse())];
}

function fewer(hull: XZ[]): XZ[] {
  const r = hull.slice();
  while (r.length > 4) {
    const n = r.length;
    let at = -1, least = Infinity, meet: XZ = [0, 0];
    for (let i = 0; i < n; i++) {
      const a = r[(i + n - 1) % n], b = r[i], c = r[(i + 1) % n], d = r[(i + 2) % n];
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - d[0], vz = c[1] - d[1], den = ux * vz - uz * vx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((d[0] - a[0]) * vz - (d[1] - a[1]) * vx) / den, m: XZ = [a[0] + ux * t, a[1] + uz * t];
      if (t < 1 || (m[0] - c[0]) * vx + (m[1] - c[1]) * vz < 0) continue;
      const gain = Math.abs(turn(b, m, c)) / 2;
      if (gain < least) { least = gain; at = i; meet = m; }
    }
    if (at < 0 || (n <= 5 && least > 0.3) || least > 0.8) break;
    r[at] = meet; r.splice((at + 1) % n, 1);
  }
  return r;
}

function past(r: XZ[], d: number, spill: (r: XZ[]) => number): XZ[] {
  const n = r.length, off = new Array<number>(n).fill(0), most = spill(r);
  const N = r.map((a, i): XZ => { const b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
  const shape = () => r.map((p, i): XZ => {
    const j = (i + n - 1) % n, u = N[j], v = N[i], det = u[0] * v[1] - u[1] * v[0];
    if (Math.abs(det) < 0.05) return [p[0] + v[0] * Math.max(off[i], off[j]), p[1] + v[1] * Math.max(off[i], off[j])];
    const x = (off[j] * v[1] - off[i] * u[1]) / det, z = (u[0] * off[i] - v[0] * off[j]) / det, k = Math.min(1, (2 * d) / (Math.hypot(x, z) || 1));
    return [p[0] + x * k, p[1] + z * k];
  });
  for (let i = 0; i < n; i++) { off[i] = d; if (spill(shape()) > most) off[i] = 0; }
  return shape();
}

function clip(r: XZ[], a: XZ, b: XZ, side: number): XZ[] {
  const o: XZ[] = [];
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], u = side * turn(a, b, p), v = side * turn(a, b, q);
    if (u >= 0) o.push(p);
    if ((u > 0 && v < 0) || (u < 0 && v > 0)) { const t = u / (u - v); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return o;
}

function minus(r: XZ[], hole: XZ[]): XZ[][] | null {
  let inner = r;
  for (let i = 0; i < hole.length && inner.length > 2; i++) inner = clip(inner, hole[i], hole[(i + 1) % hole.length], 1);
  if (inner.length < 3 || area(inner) < SLIVER) return null;
  const edges = hole.map((a, i) => [a, hole[(i + 1) % hole.length]] as const).filter(([a, b]) => r.some((p) => turn(a, b, p) < -1e-6));
  const reach = ([a, b]: readonly [XZ, XZ]) => { const c = clip(r, a, b, -1); return c.length > 2 ? area(c) : 0; };
  edges.sort((p, q) => reach(q) - reach(p));
  const out: XZ[][] = [];
  let rest = r;
  for (const [a, b] of edges) {
    const gone = clip(rest, a, b, -1);
    if (gone.length > 2 && area(gone) >= SLIVER) out.push(gone);
    rest = clip(rest, a, b, 1);
    if (rest.length < 3) break;
  }
  return out;
}

function shaft(spec: HeroSpec, h: Hollow) {
  if (polyArea(h.poly) > SHAFT) return false;
  const B = rectOf(h.poly[0]);
  return flightsOf(spec).some((s) => Math.min(s.at.y, s.to.y) < h.y + 1.5 && flightVoid(s, spec).some((q) => overlaps(q.box, B)));
}

function filled(l: HeroLevel, h: Hollow) {
  const B = rectOf(h.poly[0]), step = Math.max(0.25, Math.sqrt(rArea(B) / 400)), near = l.rooms.filter((r) => overlaps(r.box, B));
  let n = 0, m = 0;
  for (let x = B.x0 + step / 2; x < B.x1; x += step) for (let z = B.z0 + step / 2; z < B.z1; z += step) {
    if (!inPoly(h.poly, x, z)) continue;
    n++;
    if (near.some((r) => inRect(r.box, x, z) && inPoly(r.room.polygon, x, z))) m++;
  }
  return n > 0 && m >= n * FILLED;
}

function spread(G: Grid, m: Float32Array, r: number) {
  const { w, h } = G, mid = new Float32Array(G.n).fill(-Infinity), out = new Float32Array(G.n).fill(-Infinity);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = m[j * w + i]; if (v > -Infinity) for (let u = Math.max(0, i - r); u <= Math.min(w - 1, i + r); u++) if (v > mid[j * w + u]) mid[j * w + u] = v; }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = mid[j * w + i]; if (v > -Infinity) for (let u = Math.max(0, j - r); u <= Math.min(h - 1, j + r); u++) if (v > out[u * w + i]) out[u * w + i] = v; }
  return out;
}

function strip([x, z]: XZ, fx: number, fz: number, a0: number, a1: number, half: number): Polygon {
  const P = (a: number, s: number): XZ => [x + fx * a - fz * s, z + fz * a + fx * s];
  return [[P(a0, -half), P(a1, -half), P(a1, half), P(a0, half)]];
}

function grow(G: Grid, src: Uint8Array, r: number): Uint8Array {
  if (r <= 0) return src;
  const { w, h } = G, mid = new Uint8Array(G.n), out = new Uint8Array(G.n);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (src[j * w + i]) mid.fill(1, j * w + Math.max(0, i - r), j * w + Math.min(w, i + r + 1));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (mid[j * w + i]) for (let v = Math.max(0, j - r); v <= Math.min(h - 1, j + r); v++) out[v * w + i] = 1;
  return out;
}

function close(G: Grid, m: Uint8Array, most: number) {
  const add: number[] = [];
  for (const [len, lines, step, across] of [[G.w, G.h, 1, G.w], [G.h, G.w, G.w, 1]]) for (let q = 0; q < lines; q++) {
    let last = -1;
    for (let i = 0; i < len; i++) {
      if (!m[q * across + i * step]) continue;
      if (last >= 0 && i - last > 1 && i - last - 1 <= most) for (let k = last + 1; k < i; k++) add.push(q * across + k * step);
      last = i;
    }
  }
  for (const k of add) m[k] = 1;
}

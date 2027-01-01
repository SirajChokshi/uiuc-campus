import { inPolygon } from '../../../core/geo.ts';
import { at, pt2, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { City, Door, Mass, Model } from '../model.ts';
import type { Edge } from '../poly.ts';
import { railsOf } from '../ncol4/handrails.ts';
import { porchSpan } from './porch-fit.ts';

const CONCRETE: Surf = { c: 0xa8a49b, s: SURF.concrete }, DARK: Surf = { c: 0x2e3033, s: SURF.metal };
const WIDE = 1.4, BACK = 0.05;
const STEEPEST = 0.25;
const APRON = 0.8;

const cities: City[] = [];

export function siteRamps(city: City) {
  cities.unshift(city);
  if (cities.length > 8) cities.pop();
}

export interface Ramp {
  dir: 1 | -1;
  s0: number; s1: number;
  o0: number; o1: number;
  top: number; foot: number; low: number;
  land: number;
}

const inside = (q: Mass, x: number, z: number) => x >= q.box.minX && x <= q.box.maxX && z >= q.box.minZ && z <= q.box.maxZ && inPolygon(q.poly, x, z);

function blockers(m: Model, o: Door, lo: number, hi: number, o0: number, o1: number): [number, number][] {
  const out: [number, number][] = [], w = o.wall, seat = o.seat ?? 0, e = w.e;
  for (const k of m.doors ?? []) {
    if (k === o) continue;
    const f = k.wall.e, [x, z] = pt2(f, k.s, k.seat ?? 0), dx = x - e.a[0], dz = z - e.a[1];
    if (f.nx * e.nx + f.nz * e.nz < 0.95 || Math.abs(dx * e.nx + dz * e.nz - seat) > 2) continue;
    const s = dx * e.tx + dz * e.tz, half = k.kind === 'porch' || k.kind === 'portico' ? Math.max(k.span, k.w) / 2 + 0.4 : k.w / 2 + (k.kind === 'arch' || k.kind === 'surround' ? 1.1 : 0.7);
    out.push([s - half, s + half]);
    if (k.ramp && k.rise > 0.1 && k.wall === w) {
      const mid = (s + o.s) / 2;
      out.push(s > o.s ? [mid, s] : [s, mid]);
    }
  }
  for (const [a, b] of w.taken) out.push([a, b]);
  for (const k of m.columns ?? []) {
    if (k.door === o || k.y0 > hi || k.y0 + k.h < lo) continue;
    k.at.forEach((c, i) => {
      const [x, z] = k.path ? k.path.feet[i].a : pt2(k.wall.e, c, k.arc?.out[i] ?? k.out), dx = x - e.a[0], dz = z - e.a[1];
      const s = dx * e.tx + dz * e.tz, d = dx * e.nx + dz * e.nz - seat;
      if (d + k.r > o0 + 0.1 && d - k.r < o1 + 0.1) out.push([s - k.r - 0.15, s + k.r + 0.15]);
    });
  }
  const fit = w.fit;
  if (fit) {
    for (const p of fit.panels) if (p.depth > 0.15 && p.y0 < hi && p.y1 > lo) out.push([p.s0 - 0.1, p.s1 + 0.1]);
    for (const p of fit.portals) out.push([p.s0 - 0.2, p.s1 + 0.2]);
    for (const b of fit.bows) if (b.y0 < hi) out.push([b.s0 - 0.1, b.s1 + 0.1]);
    for (const b of fit.balconies) if (b.y - 0.4 < hi && b.y + b.h > lo) out.push([b.s0 - 0.1, b.s1 + 0.1]);
    for (const k of fit.shades) for (const s of k.posts) out.push([s - 0.25, s + 0.25]);
  }
  if (o.room) out.push([-1e4, o.room[0]], [o.room[1], 1e4]);
  return out;
}

const plans = new WeakMap<Door, Ramp | null>();

export function rampOf(m: Model, o: Door, e: Edge, a: number, b: number, land: number): Ramp | null {
  let r = plans.get(o);
  if (r === undefined) plans.set(o, (r = plan(m, o, e, a, b, land)));
  return r;
}

function plan(m: Model, o: Door, e: Edge, a: number, b: number, land: number): Ramp | null {
  const city = cities.find((k) => k.models.get(m.id) === m), top = o.ground + o.rise, want = Math.min(o.rise * 8, 10);
  const ground = (s: number, d: number) => (city ? city.groundY(...pt2(e, s, d)) : o.ground);
  if (o.kind === 'porch') {
    const run = o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? o.wall.runs[0];
    if (run) [a, b] = porchSpan(o, run);
  }
  if (o.kind === 'vestibule') return null;
  const o0 = BACK;
  let o1 = o0 + WIDE;
  const stops = blockers(m, o, o.ground, top + 1.2, o0, o1);
  const walls: Mass[] = [];
  for (const k of new Set([m, ...(city?.near(...pt2(e, o.s, 1), 30) ?? [])])) {
    if (k !== m && k.arch === 'canopy') continue;
    for (const q of k.masses) if (q.kind !== 'porch' && q.y0 < top + 1.8 && q.y1 > o.ground - 0.2) walls.push(q);
  }
  const free = (s: number) => [o0 + 0.25, (o0 + o1) / 2, o1 + 0.1].every((d) => {
    const [x, z] = pt2(e, s, d);
    return !walls.some((q) => inside(q, x, z));
  });

  if (land < o1 && o.kind !== 'porch') {
    const out = o1 + Math.ceil(o.rise / 0.17) * 0.32 + 0.6;
    const open = [a + 0.2, o.s, b - 0.2].every((s) => [o1, out].every((d) => { const [x, z] = pt2(e, s, d); return !walls.some((q) => inside(q, x, z)); }));
    const [x, z] = pt2(e, o.s, 0), road = city?.geo.nearestRoad(x, z, 15);
    const offRoad = !road || (road.x - x) * e.nx + (road.z - z) * e.nz < 0 || road.dist - road.road.width / 2 > out;
    if (open && offRoad) land = o1; else o1 = Math.max(land, 0.8);
  }
  const first: 1 | -1 = e.len - o.s >= o.s ? 1 : -1;
  let best: Ramp | null = null, score = -Infinity;
  for (const dir of [first, -first as 1 | -1]) {
    const edge = dir > 0 ? b : a;
    let room = (dir > 0 ? e.len - edge : edge) - 0.2;
    for (const [p, q] of stops) {
      const near = dir > 0 ? p - edge : edge - q, far = dir > 0 ? q - edge : edge - p;
      if (far > 0.05) room = Math.min(room, near);
    }
    let open = 0;
    while (open < Math.min(room, want) + APRON && free(edge + dir * (open + 0.25))) open += 0.25;
    const mid = (o0 + o1) / 2;
    let L = Math.min(want, room, open - APRON);
    while (L > 2 && top - ground(edge + dir * L, mid) < 0.15) L -= 0.5;
    if (L < 1.5) continue;
    const s1 = edge + dir * L;
    const foot = Math.min(top - 0.05, ground(s1, mid)), rise = top - foot;
    if (rise < 0.1 || rise / L > Math.max(STEEPEST, o.rise / 10 + 0.01)) continue;
    const sc = Math.min(1, L / want) - (dir === first ? 0 : 0.15);
    if (sc <= score) continue;
    const low = Math.min(foot, o.ground, ground(edge, o1), ground(s1, o1), ground((edge + s1) / 2, o1)) - 0.8;
    best = { dir, s0: edge, s1, o0, o1, top, foot, low, land };
    score = sc;
  }
  return best;
}


let now: { m: Model; o: Door; r: Ramp | null } | null = null;

export const endRamp = () => { now = null; };

export function beginRamp(m: Model, o: Door): boolean {
  now = null;
  if (!o.ramp || o.wall.arc || o.cols?.arc || o.kind === 'store' || o.kind === 'garage' || o.src.treatment === 'revolving') return false;
  now = { m, o, r: null };
  return true;
}

export function rampLanding(e: Edge, a: number, b: number, land: number) {
  if (!now) return land;
  now.r = rampOf(now.m, now.o, e, a, b, land);
  return now.r?.land ?? land;
}

export function layRamp(buf: MeshBuf, col: MeshBuf | null, e: Edge, land: number, rails: boolean) {
  const r = now?.r;
  if (!r) return;
  const { dir, s0, s1, o0, o1, top, foot, low } = r, P = (s: number, y: number, d: number): P3 => at(e, s, y, d);
  const deck = [P(s0, top, o0), P(s1, foot, o0), P(s1, foot, o1), P(s0, top, o1)];
  const outer = [P(s0, low, o1), P(s1, low, o1), P(s1, foot, o1), P(s0, top, o1)];
  for (const k of col ? [buf, col] : [buf]) {
    k.paint(CONCRETE).faceTo(deck, 0, 1, 0);
    k.faceTo(outer, e.nx, 0, e.nz);
    if (o1 > land + 0.01) k.faceTo([P(s0, low, land), P(s0, low, o1), P(s0, top, o1), P(s0, top, land)], -e.tx * dir, 0, -e.tz * dir);
    k.faceTo([P(s1, low, o0), P(s1, low, o1), P(s1, foot, o1), P(s1, foot, o0)], e.tx * dir, 0, e.tz * dir);
  }
  railsOf(col)?.ramp(now!.o, e, s0, s1, top, foot, o1 - 0.05);
  if (!rails) return;
  buf.paint(DARK);
  const d = o1 - 0.05;
  buf.beam(P(s0, top + 0.9, d), P(s1, foot + 0.9, d), 0.05);
  for (let i = 0; i <= 4; i++) {
    const t = i / 4, s = s0 + (s1 - s0) * t, y = top + (foot - top) * t;
    buf.beam(P(s, y, d), P(s, y + 0.9, d), 0.05);
  }
}

export function railEnd(s: number, mid: number, land: number) {
  const r = now?.r;
  return r && Math.sign(s - mid) === r.dir ? Math.min(land, r.o1) : 0.1;
}

export function porchRailFrom(s: number, mid: number) {
  const r = now?.r;
  return r && Math.sign(s - mid) === r.dir ? r.o1 : 0;
}

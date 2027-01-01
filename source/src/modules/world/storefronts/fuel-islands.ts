
import type { XZ } from '../../../core/data.ts';
import { B_MARK } from '../build-roads.ts';
import { APRON_LIFT } from '../fuel/ground.ts';
import { PUMP, SIZE } from '../fuel/look.ts';
import { place, yawOf, type Island, type Station } from '../fuel/plan.ts';
import type { signLayout } from '../infra/fuel/details.ts';
import type { Pens } from '../infra/fuel/pens.ts';
import { guard } from '../infra/fuel/pump.ts';
import type { InfraPlan } from '../infra/plan.ts';
import type { Sink } from '../infra/types.ts';
import type { Mesh } from '../mesh.ts';
import { L } from '../surfaces.ts';
import { clamp, dist, edgeDist, inRing, segDist } from '../util.ts';
import { ISLAND_FITS, type IslandEnd, type IslandFit, type Lid } from './fuel-island-data.ts';
import { BOARD, BOLLARDS, BUMPER, CLEARANCE, PAD, TOPPER, bollards, bumper, clearancePlate, columnPad, numberPlates, offerBoard, topper } from './fuel-island-models.ts';

type Row = Station['stalls'][number];
const LINE = 0xf0f0f0, ACCESS_BLUE = 0x2a62b8;
const REACH = 2.5;

export const fitOf = (s: Station): IslandFit | undefined => {
  const f = ISLAND_FITS[s.id];
  return f && f.canopy === s.canopy ? f : undefined;
};

function pens(o: Sink, [x, z]: XZ, y: number, yaw: number): Pens {
  return { solid: o.mid.frame(x, y, z, yaw), trim: o.flat.frame(x, y, z, yaw), fine: o.near ? o.fine(x, z).frame(x, y, z, yaw) : undefined, lod: o.lod };
}

function nearest<T>(list: T[], d: (t: T) => number): T | undefined {
  let best: T | undefined, m = REACH;
  for (const t of list) { const e = d(t); if (e < m) { m = e; best = t; } }
  return best;
}

export function boardAt(i: Island, c: number, inside: boolean): number | undefined {
  const e = Math.sign(c) || 1;
  const at = c + e * (inside ? -0.24 : 0.15);
  const things = [...i.pumps.map((q) => [q, PUMP.w / 2]), ...i.columns.map((q) => [q, PAD.w / 2]), ...i.bins.map((q) => [q, SIZE.bin.w / 2])];
  return things.every(([q, h]) => Math.abs(q - at) > h + 0.1) ? at : undefined;
}

export function platesOf(i: Island, first: number): { c: number; n: number }[] {
  const out: { c: number; n: number }[] = [];
  i.pumps.forEach((q, j) => {
    const free = i.columns.filter((c) => !out.some((o) => o.c === c));
    if (!free.length) return;
    out.push({ c: free.reduce((a, b) => (Math.abs(b - q) < Math.abs(a - q) ? b : a)), n: first + j * 2 });
  });
  return out;
}

export function underEdge(roof: XZ[], at: XZ): { at: XZ; yaw: number } | undefined {
  const spots = roof.map((a, j) => {
    const b = roof[(j + 1) % roof.length], l = dist(a, b) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
    const t = clamp((at[0] - a[0]) * tx + (at[1] - a[1]) * tz, Math.min(1, l / 2), Math.max(l - 1, l / 2));
    const q: XZ = [a[0] + tx * t, a[1] + tz * t], s = inRing(roof, q[0] + tz * 0.2, q[1] - tx * 0.2) ? -1 : 1;
    return { q, n: [tz * s, -tx * s] as XZ };
  });
  const hit = nearest(spots, (o) => dist(o.q, at));
  return hit && { at: [hit.q[0] - hit.n[0] * 0.12, hit.q[1] - hit.n[1] * 0.12], yaw: yawOf(hit.n) };
}

export const OFF_SIGN = 0.6;

export function offSigns(s: Station, spot: { at: XZ; yaw: number }) {
  const a = place(spot, -CLEARANCE.w / 2, 0), b = place(spot, CLEARANCE.w / 2, 0);
  let gap = Infinity;
  for (const q of s.signs ?? []) {
    const [c, d] = q.lettered?.bare ?? [q.at, q.at], pad = q.lettered ? 0 : q.w / 2;
    gap = Math.min(gap, Math.min(segDist(...a, c, d), segDist(...b, c, d), segDist(...c, a, b), segDist(...d, a, b)) - pad);
  }
  return gap;
}

export function clearanceSpots(s: Station) {
  const out: { at: XZ; yaw: number; text: string }[] = [];
  for (const c of fitOf(s)?.clearance ?? []) {
    const home = underEdge(s.roof, c.at);
    if (!home) continue;
    for (let k = 0; k <= 48; k++) {
      const shift = Math.ceil(k / 2) * 0.5 * (k % 2 ? 1 : -1), want = place(home, shift, 0.12), spot = k ? underEdge(s.roof, want) : home;
      if (!spot || Math.cos(spot.yaw - home.yaw) < 0.99 || offSigns(s, spot) < OFF_SIGN) continue;
      if ([-1, 1].some((e) => !inRing(s.roof, ...place(spot, (e * CLEARANCE.w) / 2, 0)))) continue;
      out.push({ ...spot, text: c.text });
      break;
    }
  }
  return out;
}

function rowFrame({ from, to, depth, skew = 0 }: Row) {
  const len = dist(from, to), tx = (to[0] - from[0]) / len, tz = (to[1] - from[1]) / len, s = Math.sign(depth) || 1, deep = Math.abs(depth);
  const at = (u: number, v: number): XZ => { const a = u + (skew * v) / deep; return [from[0] + tx * a - tz * v * s, from[1] + tz * a + tx * v * s]; };
  return { len, deep, at, out: [-tz * s, tx * s] as XZ };
}

export function accessibleStall(s: Station): { row: Row; k: number } | undefined {
  const want = fitOf(s)?.stalls?.accessible;
  if (!want) return undefined;
  const all = s.stalls.flatMap((row) => Array.from({ length: row.count }, (_, k) => ({ row, k })));
  return nearest(all, ({ row, k }) => { const f = rowFrame(row); return dist(f.at((f.len * (k + 0.5)) / row.count, f.deep / 2), want); });
}

function wheelchair(): number[][][] {
  const out: number[][][] = [];
  const bar = (a: number[], b: number[], t = 0.15) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = ((b[0] - a[0]) / l) * t * 0.5, dy = ((b[1] - a[1]) / l) * t * 0.5;
    out.push([[a[0] - dx * 0.6 - dy, a[1] - dy * 0.6 + dx], [b[0] + dx * 0.6 - dy, b[1] + dy * 0.6 + dx], [b[0] + dx * 0.6 + dy, b[1] + dy * 0.6 - dx], [a[0] - dx * 0.6 + dy, a[1] - dy * 0.6 - dx]]);
  };
  const ring = (cx: number, cy: number, r: number, a: number) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  out.push(Array.from({ length: 12 }, (_, i) => ring(-0.2, 0.68, 0.15, (i / 12) * Math.PI * 2)));
  bar([-0.2, 0.4], [-0.14, -0.14], 0.17);
  bar([-0.18, 0.24], [0.22, 0.24], 0.13);
  bar([-0.14, -0.14], [0.36, -0.14]);
  bar([0.36, -0.14], [0.56, -0.6]);
  bar([0.56, -0.6], [0.72, -0.54], 0.13);
  const n = 14, a0 = (150 * Math.PI) / 180, a1 = (345 * Math.PI) / 180;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n;
    out.push([ring(-0.2, -0.34, 0.36, a), ring(-0.2, -0.34, 0.5, a), ring(-0.2, -0.34, 0.5, b), ring(-0.2, -0.34, 0.36, b)]);
  }
  return out;
}

function accessMark(m: Mesh, row: Row, k: number, lod: number) {
  const f = rowFrame(row), w = f.len / row.count, h = Math.min(0.65, w * 0.3, f.deep * 0.2);
  const [cx, cz] = f.at(w * (k + 0.5), f.deep * 0.62), ux = -f.out[0], uz = -f.out[1], rx = -uz, rz = ux;
  const P = (u: number, v: number): XZ => [cx + (rx * u + ux * v) * h, cz + (rz * u + uz * v) * h];
  const sq = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], H = sq.map(([x, z]) => m.t.at(x, z));
  const y0 = (H[0] + H[1] + H[2] + H[3]) / 4, gu = (H[1] + H[2] - H[0] - H[3]) / 4, gv = (H[2] + H[3] - H[0] - H[1]) / 4;
  let rise = 0;
  for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) rise = Math.max(rise, m.t.at(...P(u, v)) - (y0 + gu * u + gv * v));
  const lay = (pts: number[][], lift: number) => {
    const i0 = m.n;
    for (const [u, v] of pts) { const [x, z] = P(u, v); m.gv(x, y0 + rise + gu * u + gv * v + APRON_LIFT + lift, z); }
    for (let i = 1; i < pts.length - 1; i++) m.up(i0, i0 + i, i0 + i + 1);
  };
  m.use(L.paint, ACCESS_BLUE, 1, B_MARK + 1);
  lay([[-1, -1], [1, -1], [1, 1], [-1, 1]], 0.006);
  m.use(L.paint, LINE, 1, B_MARK + 1);
  const up = lod ? 0.03 : 0.008;
  for (const piece of wheelchair()) lay(piece, up + 0.006);
}

function tankLid(m: Mesh, { at: [cx, cz], r }: Lid, lod: number) {
  const H = (u: number, v: number) => m.t.at(cx + u, cz + v);
  const gu = (H(r, 0) - H(-r, 0)) / (2 * r), gv = (H(0, r) - H(0, -r)) / (2 * r), y0 = H(0, 0);
  let rise = 0;
  for (const u of [-r, r]) for (const v of [-r, r]) rise = Math.max(rise, H(u, v) - (y0 + gu * u + gv * v));
  const n = lod ? 8 : 20, step = lod ? 0.03 : 0.006;
  const disc = (rad: number, layer: number, c: number, k: number) => {
    m.use(layer, c, 1, B_MARK + 1);
    const i0 = m.n;
    for (let i = 0; i < n; i++) {
      const u = Math.cos((i / n) * Math.PI * 2) * rad, v = Math.sin((i / n) * Math.PI * 2) * rad;
      m.gv(cx + u, y0 + rise + gu * u + gv * v + APRON_LIFT + 0.006 + k * step, cz + v);
    }
    for (let i = 1; i < n - 1; i++) m.up(i0, i0 + i, i0 + i + 1);
  };
  disc(r, L.paint, 0x3a3937, 0);
  disc(r * 0.88, L.paint, 0x66645f, 1);
  if (!lod) { disc(r * 0.55, L.paint, 0x4c4b48, 2); disc(r * 0.5, L.paint, 0x6c6a65, 3); }
}

function endsOf(s: Station, fit: IslandFit | undefined) {
  const ends = new Map<Island, Map<number, IslandEnd>>();
  const all = s.islands.flatMap((i) => i.guards.map((c) => ({ i, c, at: place(i, 0, c) })));
  for (const e of fit?.ends ?? []) {
    const hit = nearest(all, (o) => dist(o.at, e.at));
    if (!hit) continue;
    if (!ends.has(hit.i)) ends.set(hit.i, new Map());
    ends.get(hit.i)!.set(hit.c, e);
  }
  return ends;
}

function binOff(s: Station, i: Island, c: number) {
  const e = c < 0 ? -1 : 1, b = e * (i.hl + SIZE.bin.w / 2 + 0.2), at = place(i, 0, b);
  const free = s.islands.every((o) => o === i || segDist(...at, place(o, 0, -o.hl), place(o, 0, o.hl)) > o.hw + 1.2);
  return free && inRing(s.apron ?? s.roof, ...at) ? b : c;
}

export function fittingsOf(s: Station, i: Island) {
  const fit = fitOf(s), flush = !!fit?.flush, bollards: number[] = [], boards: { c: number; w: number }[] = [];
  for (const [c, e] of endsOf(s, fit).get(i) ?? []) {
    const inside = e.bollards !== undefined, b = e.offer ? boardAt(i, c, inside) : undefined;
    if (inside) bollards.push(c);
    if (b !== undefined) boards.push({ c: b, w: inside ? BOARD.narrow : BOARD.w });
  }
  const bins = fit?.binsOff && !flush ? i.bins.map((c) => binOff(s, i, c)) : i.bins;
  const bumpers = fit?.bumpers !== undefined ? i.guards.filter((c) => !bollards.includes(c)) : [];
  const pumps = fit?.toppers ? s.islands.flatMap((o) => o.pumps.map((c) => ({ o, c, at: place(o, 0, c) }))) : [];
  const toppers = [...new Set((fit?.toppers?.at ?? []).map((at) => nearest(pumps, (q) => dist(q.at, at))).filter((q) => q?.o === i).map((q) => q!.c))];
  return { flush, pads: flush && !!fit?.pads, bollards, boards, bins, bumpers, toppers };
}

export function fitOut(p: InfraPlan, s: Station) {
  const fit = fitOf(s), draw = (at: XZ, y: number, yaw: number, f: (q: Pens) => void) => p.add(at[0], at[1], (o) => f(pens(o, at, y, yaw)), s.id);
  const ends = endsOf(s, fit);
  for (const c of clearanceSpots(s)) draw(c.at, s.under, c.yaw, (q) => clearancePlate(q, c.text));
  for (const lid of fit?.lids ?? []) if (inRing(s.apron, ...lid.at) && edgeDist([s.apron], ...lid.at) > lid.r) p.add(lid.at[0], lid.at[1], (o) => tankLid(o.world.g, lid, o.lod));
  const access = accessibleStall(s);
  if (access) {
    const { row, k } = access;
    p.add((row.from[0] + row.to[0]) / 2, (row.from[1] + row.to[1]) / 2, (o) => accessMark(o.world.g, row, k, o.lod));
  }
  const price: Station['price'] & Parameters<typeof signLayout>[0] = fit?.ad ? { ...s.price, ad: fit.ad } : s.price;

  return {
    price,
    line: fit?.stalls?.paint ?? LINE,
    painted: fit?.stalls?.unpainted ? [] : s.stalls,
    island(i: Island, first: number, raised: (c: number) => number) {
      const { flush, pads, bins, bumpers, toppers } = fittingsOf(s, i), mine = ends.get(i);
      const ground = (c: number, hx: number, hz: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => p.ground(...place(i, a * hx, c + b * hz)));
      const seats = new Map<number, number>();
      if (flush) {
        const seat = (c: number, hx: number, hz: number) => seats.set(c, Math.min(...ground(c, hx, hz)) - 0.005);
        for (const c of i.pumps) seat(c, 0.25, PUMP.w / 2 - 0.05);
        for (const c of i.bins) seat(c, SIZE.bin.d / 2, SIZE.bin.w / 2);
        for (const c of i.guards) seat(c, 0.5, 0.08);
        for (const c of i.columns) {
          if (!pads) { seat(c, 0.28, 0.28); continue; }
          const y = Math.max(...ground(c, PAD.w / 2, PAD.w / 2)) + PAD.h, at = place(i, 0, c);
          seats.set(c, y);
          p.box(at[0], y - 0.5, at[1], PAD.w, 0.5, PAD.w, i.yaw, 'fuel_pad');
          draw(at, y, i.yaw, (q) => columnPad(q, s.look));
        }
      }
      if (!flush) for (const c of bins) if (Math.abs(c) > i.hl) seats.set(c, Math.min(...ground(c, SIZE.bin.d / 2, SIZE.bin.w / 2)) - 0.005);
      const top = (c: number) => seats.get(c) ?? (flush ? p.ground(...place(i, 0, c)) : raised(c));
      if (fit?.bumpers !== undefined) for (const c of bumpers) { const col = fit.bumpers; draw(place(i, 0, c), top(c), i.yaw, (q) => bumper(q, col)); }
      if (fit?.toppers) for (const c of toppers) {
        const at = place(i, 0, c), y = top(c) + PUMP.h, { box } = fit.toppers;
        if (y + TOPPER.lift + TOPPER.h > s.under - 0.3) continue;
        draw(at, y, i.yaw + Math.PI / 2, (q) => topper(q, box));
      }
      if (fit?.plates) for (const { c, n } of platesOf(i, first)) draw(place(i, 0, c), top(c), i.yaw, (q) => numberPlates(q, s.look, n, s.under - top(c)));
      for (const [c, e] of mine ?? []) {
        const offer = e.offer, inside = e.bollards !== undefined, b = offer ? boardAt(i, c, inside) : undefined, w = inside ? BOARD.narrow : BOARD.w;
        if (!offer || b === undefined) continue;
        const at = place(i, 0, b), y = flush ? Math.min(...ground(b, w / 2, 0.1)) : raised(b);
        p.box(at[0], y, at[1], w, BOARD.y1, 0.1, i.yaw, 'fuel_board');
        draw(at, y, i.yaw, (q) => offerBoard(q, offer, w));
      }
      return {
        flush, top, bins,
        guardHeight: (c: number) => (bumpers.includes(c) ? BUMPER.h : mine?.get(c)?.bollards !== undefined ? BOLLARDS.h : 0.95),
        guardWidth: (c: number) => (bumpers.includes(c) ? BUMPER.w : 0.9),
        guardDepth: (c: number) => (bumpers.includes(c) ? BUMPER.d : 0.15),
        guard(q: Pens, c: number) {
          if (bumpers.includes(c)) return;
          const b = mine?.get(c)?.bollards;
          if (b === undefined) guard(q, s.look, c); else bollards(q, b, c);
        },
      };
    },
  };
}

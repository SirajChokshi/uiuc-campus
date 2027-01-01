import type { Ctx } from '../../../core/types.ts';
import { offLine } from '../../player/entry-seats/driverwalk.ts';
import { gap, type BusSide, type P2 } from '../../player/ncam/busway.ts';
import type { Car } from '../vehicle.ts';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const p3 = (x: unknown): x is [number, number, number] => Array.isArray(x) && x.length >= 3 && num(x[0]) && num(x[1]) && num(x[2]);

export class Route {
  readonly pts: P2[];
  readonly marks: number[] = [0];
  readonly len: number;
  constructor(pts: readonly P2[]) {
    this.pts = pts.map((p) => ({ x: p.x, z: p.z }));
    if (this.pts.length < 2) this.pts.push({ ...this.pts[0] });
    for (let i = 1; i < this.pts.length; i++) this.marks.push(this.marks[i - 1] + gap(this.pts[i - 1], this.pts[i]));
    this.len = this.marks[this.marks.length - 1];
  }
  at(d: number, out: P2 = { x: 0, z: 0 }): P2 {
    let i = 1;
    while (i < this.pts.length - 1 && this.marks[i] < d) i++;
    const a = this.pts[i - 1], b = this.pts[i], l = this.marks[i] - this.marks[i - 1], t = l > 1e-6 ? clamp((d - this.marks[i - 1]) / l) : 1;
    out.x = a.x + (b.x - a.x) * t; out.z = a.z + (b.z - a.z) * t;
    return out;
  }
  yaw(d: number) {
    const a = this.at(Math.max(0, d - 0.2), A), b = this.at(Math.min(this.len, d + 0.45), B);
    return Math.atan2(a.x - b.x, a.z - b.z);
  }
  near(p: P2) {
    let best = Infinity, d = 0;
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i], l = this.marks[i] - this.marks[i - 1];
      if (l < 1e-6) continue;
      const t = clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (l * l));
      const g = Math.hypot(p.x - a.x - (b.x - a.x) * t, p.z - a.z - (b.z - a.z) * t);
      if (g < best) { best = g; d = this.marks[i - 1] + l * t; }
    }
    return d;
  }
}
const A = { x: 0, z: 0 }, B = { x: 0, z: 0 };

export function soften(r: readonly P2[], k = 0.3): P2[] {
  if (r.length < 3) return [...r];
  const out = [r[0]];
  for (let i = 1; i < r.length - 1; i++) {
    const a = r[i - 1], m = r[i], b = r[i + 1], la = gap(a, m), lb = gap(m, b), c = Math.min(k, la / 2, lb / 2);
    if (c < 0.03) { out.push(m); continue; }
    out.push({ x: m.x + ((a.x - m.x) / la) * c, z: m.z + ((a.z - m.z) / la) * c }, { x: m.x + ((b.x - m.x) / lb) * c, z: m.z + ((b.z - m.z) / lb) * c });
  }
  out.push(r[r.length - 1]);
  return out;
}

export interface Doorway { z: number; top: number; y: number }

export interface Floor {
  front: Doorway;
  more: Doorway[];
  aisle(z: number): number;
  roof: number;
  up(d: Doorway, x: number): number;
}

interface Notes { anchors?: Record<string, unknown>; interior?: Record<string, unknown>; doors?: Record<string, { inside?: unknown } | null> }

export function floorOf(ctx: Ctx, v: Car, s: BusSide): Floor {
  const x = ctx.assets?.entries?.get(v.model?.key)?.extra as Notes | undefined;
  const anchors = x?.anchors ?? {}, room = x?.interior ?? {}, doors = x?.doors ?? {};
  const seats = v.cabin?.seats ?? [], home = seats[0]?.at ?? v.seat;
  let low = Infinity;
  for (const q of seats) if (q.index > 0 && q.at.y < low) low = q.at.y;
  const ways: Doorway[] = [];
  for (const d of Object.values(doors)) {
    const e = typeof d?.inside === 'string' ? anchors[d.inside] : null;
    if (p3(e) && e[1] > 0.1 && e[1] < 2 && Math.abs(e[2]) < s.hl) ways.push({ z: e[2], top: clamp(e[0], -0.2, s.hw - 0.5), y: e[1] });
  }
  const guess = low < Infinity && low - 0.45 > 0.85 && s.floor <= 0.8 ? clamp(Math.min(low - 0.45, home.y - 0.42), 0.3, 1.5) : s.floor;
  const told = ways.find((d) => Math.abs(d.z - s.door) < 0.8);
  const y = told ? told.y : guess;
  const top = told && y > 0.6 ? Math.min(told.top, 0.3) : y > 0.6 ? clamp(s.hw - 0.3 - y, 0.1, 0.6) : s.hw - 0.3;
  const front = { z: s.door, top, y };
  const deck = num(room.floor_y) ? clamp(room.floor_y, 0.2, 1.8) : low < Infinity ? Math.max(y, low - 0.47) : y;
  const rear = num(room.rear_deck_y) && num(room.steps_z) ? room.rear_deck_y : deck, steps = num(room.steps_z) ? room.steps_z : Infinity;
  const joint = v.trailer?.joint?.z ?? Infinity;
  const more = v.model?.doorTime ? ways.filter((d) => d !== told && d.z > s.door + 2.5 && d.z < joint - 0.8).map((d) => ({ ...d, top: d.y > 0.6 ? d.top : s.hw - 0.3 })) : [];
  const roof = num(room.ceiling_y) ? room.ceiling_y : Math.max(deck + 1.9, (v.size?.y ?? 3) - 0.3);
  return {
    front, more, roof,
    aisle: (z) => {
      const k = clamp((z - s.door - 0.2) / 0.8);
      return y + (deck - y) * k + (rear - deck) * clamp((z - steps + 0.3) / 0.6);
    },
    up: (d, at) => {
      const foot = s.hw + 0.35, u = clamp((foot - at) / (foot - d.top));
      const n = Math.max(1, Math.round(d.y / 0.3)), i = Math.min(n - 1, Math.floor(u * n)), f = clamp((u * n - i) * 1.6 - 0.3);
      return 0.55 * ((i + f * f * (3 - 2 * f)) / n) + 0.45 * u;
    },
  };
}

export interface Places { way: number; wait: P2; waitY: number; land: P2; landY: number; approach: P2[]; exit: P2[] }

const APART = 0.85;

export function placesFor(s: BusSide, path: readonly P2[], foot: P2, low: number, close: boolean, ok: (p: P2) => boolean = () => true): Places | null {
  const from = path[0], sill = { x: s.hw + 0.3, z: s.door };
  const stand = (p: P2) => { const y = s.ground(p, low); return y !== null && Math.abs(y - low) < 0.5 && s.room(p, y) ? y : null; };
  const first = from.z > s.door + 0.5 && from.x > s.hw * 0.5 ? -1 : 1;
  const waits = close ? [[0.5, 0.75], [0.65, 0.85], [0.6, 1.05]] : [[0.7, 1.1], [0.65, 1.25], [1.0, 1.1], [0.6, 1.45]];
  const lands = [[0.95, 1.6], [0.8, 1.7], [1.6, 1.25], [0.7, 2.3], [1.9, 0.9]];
  for (const way of [first, -first]) {
    for (const [r, dz] of waits) {
      const wait = { x: s.hw + r, z: s.door - way * dz }, waitY = stand(wait);
      if (waitY === null || !s.clear(wait, foot, waitY, low)) continue;
      let approach: P2[] | null = null;
      if (gap(from, foot) < 3 && from.x > s.hw && s.clear(from, wait, low, waitY)) approach = [from, wait];
      else {
        const route = new Route(path), cut = Math.max(0, route.len - 1.3), keep = path.filter((_, i) => route.marks[i] < cut - 0.1);
        const bend = route.at(cut);
        if (keep.length && s.clear(bend, wait, low, waitY)) approach = s.rounded([...keep, bend, wait], low);
        else if (s.clear(foot, wait, low, waitY)) approach = [...path, wait];
      }
      if (!approach) continue;
      for (const [lr, lz] of lands) {
        const land = { x: s.hw + lr, z: s.door + way * lz }, landY = stand(land);
        if (landY === null || !ok(land) || !s.clear(sill, land, low, landY)) continue;
        const exit = soften([sill, { x: s.hw + 0.62, z: s.door + way * 0.3 }, land], 0.25);
        if (offLine(exit, wait) < APART || offLine([wait, foot, sill], land) < 1) continue;
        return { way, wait, waitY, land, landY, approach, exit };
      }
    }
  }
  return null;
}

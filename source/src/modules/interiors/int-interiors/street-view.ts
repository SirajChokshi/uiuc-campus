import { yawForward } from '../../../core/geo.ts';
import { inPoly, inRect } from '../geom.ts';
import { sealedNow, windowsOf } from '../hero-open.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';

export interface Opening { x: number; z: number; nx: number; nz: number; half: number }
export interface Front { level: HeroLevel; openings: Opening[] }

const SLACK = 3;
const REACH = 60;
const STOREY = 6;
const RISE = 8;
const BINS = 96, TAU = Math.PI * 2, BIN = TAU / BINS;

type Spec = Pick<HeroSpec, 'levels' | 'exits' | 'windows'>;

export function atStreet(spec: Spec, l: HeroLevel) {
  const exits = spec.exits ?? [];
  const door = (q: HeroLevel) => exits.some((x) => x.at.level === q.level || x.inside.level === q.level);
  const lowest = spec.levels.find((q) => !q.sunken) ?? spec.levels[0];
  if (!exits.length) return l === lowest && (l.floor?.y ?? 0) < STOREY;
  return door(l) && l.y - lowest.y < RISE;
}

export function frontOf(spec: Spec, l: HeroLevel): Front | null {
  if (!spec.windows?.length || sealedNow(l) || !atStreet(spec, l)) return null;
  const openings: Opening[] = [];
  for (const w of windowsOf(l, spec.windows.filter((w) => w.n && (w.level === l.level || (w.y - w.h / 2 < l.y + 1.5 && w.y + w.h / 2 > l.y + 1))))) {
    openings.push({ x: w.at[0], z: w.at[1], nx: -w.n![0], nz: -w.n![1], half: w.w / 2 });
  }
  if (!openings.length) return null;
  for (const x of spec.exits ?? []) {
    if (x.at.level !== l.level) continue;
    const [nx, nz] = yawForward(x.at.yaw);
    openings.push({ x: x.at.at[0], z: x.at.at[1], nx, nz, half: x.width / 2 });
  }
  return { level: l, openings };
}

export function inRooms(l: HeroLevel, x: number, y: number, z: number, pad = 0) {
  if (y < l.low - 2.5 || y > l.y + l.h + 1 || !inRect(l.box, x, z, pad)) return false;
  for (const r of l.rooms) {
    if (!inRect(r.box, x, z, pad)) continue;
    const p = r.room.polygon;
    if (inPoly(p, x, z) || (pad > 0 && (inPoly(p, x + pad, z) || inPoly(p, x - pad, z) || inPoly(p, x, z + pad) || inPoly(p, x, z - pad)))) return true;
  }
  return false;
}

export class Sight {
  private slack: number;
  x = 0; z = 0;
  any = false;
  private cover = new Uint8Array(BINS);
  private sum = new Int16Array(BINS * 2 + 1);
  private near: Opening[] = [];

  constructor(slack = SLACK) { this.slack = slack; }

  aim(f: Front, x: number, z: number) {
    this.x = x; this.z = z; this.cover.fill(0); this.near.length = 0;
    for (const o of f.openings) {
      const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz), half = o.half + this.slack;
      if (d > REACH + o.half) continue;
      const back = dx * o.nx + dz * o.nz;
      if (back < -2) continue;
      this.near.push(o);
      const ahead = Math.atan2(o.nz, o.nx);
      if (back < 0.5) { this.mark(ahead - 1.6, ahead + 1.6); continue; }
      const c = Math.atan2(dz, dx), tx = -o.nz * half, tz = o.nx * half;
      const a = turn(Math.atan2(dz + tz, dx + tx) - c), b = turn(Math.atan2(dz - tz, dx - tx) - c);
      this.mark(c + Math.min(a, b), c + Math.max(a, b));
    }
    this.any = this.near.length > 0;
    for (let i = 0; i < BINS * 2; i++) this.sum[i + 1] = this.sum[i] + this.cover[i % BINS];
  }

  private mark(lo: number, hi: number) {
    const i0 = Math.floor(lo / BIN), n = Math.min(BINS, Math.floor(hi / BIN) - i0 + 1);
    for (let i = 0; i < n; i++) this.cover[bin(i0 + i)] = 1;
  }

  sees(x: number, z: number, r: number) {
    if (!this.any) return false;
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d > r + 1) {
      const c = Math.atan2(dz, dx), h = Math.asin(r / d), i0 = Math.floor((c - h) / BIN), n = Math.min(BINS, Math.floor((c + h) / BIN) - i0 + 1), s = bin(i0);
      if (this.sum[s + n] === this.sum[s]) return false;
    }
    for (const o of this.near) if ((x - o.x) * o.nx + (z - o.z) * o.nz > -r) return true;
    return false;
  }
}

const bin = (i: number) => ((i % BINS) + BINS) % BINS;
const turn = (a: number) => a - Math.round(a / TAU) * TAU;

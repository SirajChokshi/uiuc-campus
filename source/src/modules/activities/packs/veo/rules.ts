import { distance } from '../../controls/units.ts';
import type { XZ } from '../../../../core/data.ts';

export const RATE = 1, CAP = 4, HUB_OFF = 1;
export const FREE_METRES = 40;

export interface Fare { minutes: number; charge: number; off: number; total: number; why: '' | 'short' | 'welcome' | 'broke' }

export function fare(seconds: number, metres: number, o: { hub?: boolean; free?: 'welcome'; wallet?: number } = {}): Fare {
  const minutes = Math.max(1, Math.ceil(seconds / 60 - 1e-9));
  const f: Fare = { minutes, charge: Math.min(CAP, minutes * RATE), off: 0, total: 0, why: '' };
  if (o.free) return { ...f, why: o.free };
  if (metres < FREE_METRES) return { ...f, charge: 0, why: 'short' };
  if (o.hub) f.off = Math.min(HUB_OFF, f.charge);
  f.total = f.charge - f.off;
  const wallet = Math.max(0, Math.floor(o.wallet ?? Infinity));
  if (f.total > wallet) { f.total = wallet; f.why = 'broke'; }
  return f;
}

export const price = (n: number) => (n > 0 ? `$${n}` : 'Free');
export const away = (m: number) => distance(m);

export class Tally {
  seconds = 0;
  metres = 0;
  last: XZ;
  readonly from: XZ;
  constructor(at: XZ) { this.last = this.from = [at[0], at[1]]; }
  ride(at: XZ, dt: number) {
    const d = Math.hypot(at[0] - this.last[0], at[1] - this.last[1]);
    this.last = [at[0], at[1]];
    if (d > 30 + dt * 30) return false;
    this.seconds += dt;
    if (d > 0.002) this.metres += d;
    return true;
  }
}

function hull(pts: readonly XZ[]): XZ[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const turn = (o: XZ, a: XZ, b: XZ) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q: XZ[]) => { const out: XZ[] = []; for (const v of q) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], v) <= 0) out.pop(); out.push(v); } out.pop(); return out; };
  return [...half(p), ...half(p.reverse())];
}

export function segDist(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
}

export class Zone {
  readonly ring: XZ[];
  readonly margin: number;
  readonly box: { minX: number; minZ: number; maxX: number; maxZ: number };
  constructor(pts: readonly XZ[], margin: number, box: Zone['box']) { this.ring = hull(pts); this.margin = margin; this.box = box; }

  depth([x, z]: XZ) {
    const b = this.box, r = this.ring, edge = Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
    if (!r.length) return edge;
    let d = Infinity, inside = r.length > 2;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length];
      d = Math.min(d, segDist([x, z], a, c));
      if ((c[0] - a[0]) * (z - a[1]) - (c[1] - a[1]) * (x - a[0]) < 0) inside = false;
    }
    return Math.min(edge, this.margin + (inside ? d : -d));
  }
}

export const grade = (t: number, par: number) => Math.max(0, Math.min(1, 0.8 - (0.3 * (t - par)) / (par * 0.4)));

export type Parking = 'hub' | 'rack' | 'open';
export type Refusal = 'zone' | 'street' | 'closed';
export interface Ground { depth: number; hub: boolean; rack: boolean; street: boolean; closed: boolean }

export function parking(g: Ground): Parking | Refusal {
  if (g.hub) return 'hub';
  if (g.depth < 0) return 'zone';
  if (g.rack) return 'rack';
  if (g.street) return 'street';
  return g.closed ? 'closed' : 'open';
}
export const allowed = (p: Parking | Refusal): p is Parking => p === 'hub' || p === 'rack' || p === 'open';
export const REFUSED: Record<Refusal, string> = { zone: 'Outside the riding area', street: 'Can’t park in the street', closed: 'Can’t park here' };

export function clusters<T>(items: readonly T[], at: (t: T) => XZ, from: XZ, gap = 25, max = 3) {
  const d = (t: T) => Math.hypot(at(t)[0] - from[0], at(t)[1] - from[1]);
  const out: { lead: T; n: number; d: number }[] = [];
  for (const t of [...items].sort((a, b) => d(a) - d(b))) {
    const p = at(t), c = out.find((q) => Math.hypot(at(q.lead)[0] - p[0], at(q.lead)[1] - p[1]) < gap);
    if (c) c.n++;
    else if (out.length < max) out.push({ lead: t, n: 1, d: d(t) });
  }
  return out;
}

export const STREAK_PAY = 10;
export class Streak {
  count = 0;
  readonly every: number;
  constructor(gates: number) { this.every = Math.max(1, Math.min(3, gates - 1)); }
  pass() { return ++this.count % this.every ? 0 : STREAK_PAY; }
  drop() { const had = this.count > 0 && this.count >= Math.min(2, this.every); this.count = 0; return had; }
}

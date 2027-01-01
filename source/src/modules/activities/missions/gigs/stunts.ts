import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';

export type Fits = (p: XZ) => boolean;

const beside = (way: Path, s: number, off: number): XZ => { const q = way.sample(s); return [q.at[0] - q.dz * off, q.at[1] + q.dx * off]; };
const straight = (way: Path, s: number, len: number) => { const a = way.sample(s), b = way.sample(s + len); return a.dx * b.dx + a.dz * b.dz > 0.94; };

export function strings(way: Path, o: { groups: number; each: number; gap: number }, fits: Fits): XZ[] {
  const len = (o.each - 1) * o.gap, lo = Math.max(18, way.length * 0.15), hi = way.length - len - Math.max(18, way.length * 0.12), out: XZ[] = [];
  if (hi <= lo) return out;
  const span = (hi - lo) / o.groups;
  for (let g = 0; g < o.groups; g++) {
    if (o.groups > 1 && span < len + 10 && g % 2) continue;
    const mid = lo + span * (g + 0.5);
    for (let t = 0; t < 9; t++) {
      const s = Math.min(hi, Math.max(lo, mid + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * (span / 10)));
      if (t < 8 && !straight(way, s, len)) continue;
      const row = Array.from({ length: o.each }, (_, i) => beside(way, s + i * o.gap, 0));
      if (!row.every(fits) || out.some((q) => dist(q, row[0]) < len)) continue;
      out.push(...row);
      break;
    }
  }
  return out;
}

export function segDist(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
}

export function rivalPace(base: number, lead: number) {
  return Math.min(base * 1.18, Math.max(base * 0.72, base - Math.max(-25, Math.min(30, lead)) * 0.05));
}

export interface Body { id: number; x: number; z: number; yaw: number; speed: number; w: number; l: number; driven: boolean }
export interface Drive extends Body { drift: number; boosting: boolean }
export type CarTrick = 'drift' | 'near' | 'boost' | 'cut';

export class TrickWatch {
  private t = 0;
  private quiet = 1;
  private boost = 0;
  private cut = 0;
  private slid = false;
  private boosted = false;
  private passes = new Map<number, { gap: number; ahead: boolean; done: number }>();

  knock() { this.quiet = 2; this.boost = this.cut = 0; for (const p of this.passes.values()) { p.ahead = false; p.done = this.t; } }

  step(c: Drive, others: readonly Body[], offRoad: boolean, dt: number): CarTrick | undefined {
    this.t += dt;
    if ((this.quiet -= dt) > 0) return undefined;
    const v = c.speed;
    if (c.drift > 0.4 && v > 7) { if (!this.slid) { this.slid = true; return 'drift'; } } else if (c.drift < 0.15) this.slid = false;
    this.boost = c.boosting && v > 15 ? this.boost + dt : 0;
    if (!c.boosting) this.boosted = false;
    if (this.boost > 1.6 && !this.boosted) { this.boosted = true; return 'boost'; }
    this.cut = offRoad && v > 7 ? this.cut + dt : 0;
    if (this.cut > 1.8) { this.cut = -8; return 'cut'; }
    return v > 11 ? this.pass(c, others) : undefined;
  }

  private pass(c: Drive, others: readonly Body[]): CarTrick | undefined {
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    let hit: CarTrick | undefined;
    for (const o of others) {
      if (o.id === c.id || o.l < 2.5) continue;
      const dx = o.x - c.x, dz = o.z - c.z;
      if (Math.abs(dx) + Math.abs(dz) > 50) continue;
      const ox = -Math.sin(o.yaw), oz = -Math.cos(o.yaw), par = ox * fx + oz * fz;
      if (Math.abs(par) < 0.85) continue;
      const along = dx * fx + dz * fz, reach = (c.l + o.l) / 2, gap = Math.abs(dz * fx - dx * fz) - (c.w + o.w) / 2;
      let p = this.passes.get(o.id);
      if (!p) { if (along < reach || gap > 4) continue; this.passes.set(o.id, (p = { gap: Infinity, ahead: true, done: -99 })); }
      if (along > reach + 8) { p.ahead = true; p.gap = Infinity; }
      if (!p.ahead) continue;
      if (Math.abs(along) < reach) p.gap = Math.min(p.gap, gap);
      if (along < -reach * 0.5) {
        p.ahead = false;
        const moving = o.driven && Math.abs(o.speed) > 2, closing = c.speed - o.speed * par;
        if (p.gap > 0.1 && this.t - p.done > 20 && (moving ? p.gap < 2 && closing > 6 : p.gap < 0.9 && c.speed > 16)) { p.done = this.t; hit = 'near'; }
      }
    }
    if (this.passes.size > 30) this.passes.clear();
    return hit;
  }
}

export class Purse {
  paid = 0;
  count = 0;
  private each: number;
  private most: number;
  private rest = 0;
  private now = new Map<string, number>();
  constructor(tip: number) { this.each = Math.max(2, Math.round(tip * 0.1)); this.most = Math.max(6, Math.round(tip * 0.45)); }
  get full() { return this.paid >= this.most; }
  take(kind: string, t: number) {
    if (this.full || t < this.rest || t - (this.now.get(kind) ?? -99) < (kind === 'boost' || kind === 'hop' ? 12 : 4)) return 0;
    const v = Math.min(this.each, this.most - this.paid);
    this.now.set(kind, t); this.rest = t + 1.5; this.paid += v; this.count++;
    return v;
  }
}

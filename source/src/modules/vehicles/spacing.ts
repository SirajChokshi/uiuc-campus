import { SpatialHash, yawForward } from '../../core/geo.ts';
import type { Vehicle } from './api.ts';
import type { Spot } from './parking.ts';

type K = Spot['kind'];
interface Size { w: number; l: number }
interface Placed { id: string; x: number; z: number; fx: number; fz: number; hw: number; hl: number }

const GAP = 0.05;
const SAME = 2.6;
export const REACH = 96;

export function intrusion(a: Omit<Placed, 'id'>, b: Omit<Placed, 'id'>) {
  const rx = b.x - a.x, rz = b.z - a.z, c = Math.abs(a.fx * b.fx + a.fz * b.fz), s = Math.abs(a.fx * b.fz - a.fz * b.fx);
  return Math.min(
    a.hl + b.hl * c + b.hw * s - Math.abs(rx * a.fx + rz * a.fz), a.hw + b.hl * s + b.hw * c - Math.abs(rz * a.fx - rx * a.fz),
    b.hl + a.hl * c + a.hw * s - Math.abs(rx * b.fx + rz * b.fz), b.hw + a.hl * s + a.hw * c - Math.abs(rz * b.fx - rx * b.fz));
}

export class Spacing {
  private sizeOf: (k: K) => Size;
  private fits: (s: Spot) => boolean;
  private shorter: readonly K[];
  private raw = new Map<string, Spot>();
  private around = new SpatialHash<Spot>(8);
  private done = new Map<string, K | null>();

  private lay: (x: number, z: number, r: number) => Spot[];
  private tiles = new Set<number>();

  constructor(sizeOf: (k: K) => Size, fits: (s: Spot) => boolean, shorter: readonly K[], lay: (x: number, z: number, r: number) => Spot[]) { this.sizeOf = sizeOf; this.fits = fits; this.shorter = shorter; this.lay = lay; }

  private discover(x: number, z: number) {
    const T = 48;
    for (let i = Math.floor((x - 8) / T); i <= Math.floor((x + 8) / T); i++) for (let j = Math.floor((z - 8) / T); j <= Math.floor((z + 8) / T); j++) {
      const k = (i + 4096) * 8192 + j + 4096;
      if (!this.tiles.has(k)) { this.tiles.add(k); this.learn(this.lay((i + 0.5) * T, (j + 0.5) * T, T * 0.71)); }
    }
  }

  private learn(spots: readonly Spot[]) {
    for (const s of spots) if (!this.raw.has(s.id)) { this.raw.set(s.id, s); this.around.insert(s, { minX: s.x, maxX: s.x, minZ: s.z, maxZ: s.z }); }
  }

  private place(s: Spot, k: K): Placed {
    const { w, l } = this.sizeOf(k), [fx, fz] = yawForward(s.yaw);
    return { id: s.id, x: s.x, z: s.z, fx, fz, hw: w / 2, hl: l / 2 };
  }

  private kind(s: Spot): K | null {
    const known = this.done.get(s.id);
    if (known !== undefined) return known;
    this.done.set(s.id, null);
    this.discover(s.x, s.z);
    const mine = this.place(s, s.kind), before: Placed[] = [];
    for (const o of this.around.query(s.x, s.z, 8)) {
      const d = Math.hypot(o.x - s.x, o.z - s.z);
      if (o.id >= s.id || d < SAME || d > 8) continue;
      if (intrusion(mine, this.place(o, o.kind)) < -GAP || !this.fits(o)) continue;
      const k = this.kind(o);
      if (k) before.push(this.place(o, k));
    }
    let pick: K | null = s.kind;
    const clear = (b: Placed) => before.every((o) => intrusion(b, o) < -GAP);
    if (!clear(mine)) pick = this.shorter.find((k) => this.sizeOf(k).l < mine.hl * 2 && clear(this.place(s, k))) ?? null;
    this.done.set(s.id, pick);
    return pick;
  }

  *settle(list: readonly Spot[]): Generator<void> {
    for (const s of list) if (!this.done.has(s.id)) { this.fit(s); yield; }
  }

  fit(s: Spot): Spot | null {
    let k = this.done.get(s.id);
    if (k === undefined) { this.discover(s.x, s.z); k = this.kind(this.raw.get(s.id) ?? s); }
    return k === null ? null : k === s.kind ? s : { ...s, kind: k };
  }
}

const bodyOf = (v: Vehicle) => { const [fx, fz] = yawForward(v.yaw); return { x: v.position.x, z: v.position.z, fx, fz, hw: v.size.x / 2, hl: v.size.z / 2 }; };
export const crowds = (v: Vehicle, near: readonly Vehicle[]) => near.some((o) => o !== v && o.driver === 'none' && o.size.x > 1 && Math.abs(o.position.y - v.position.y) < 2.5 && intrusion(bodyOf(v), bodyOf(o)) > 0.05);

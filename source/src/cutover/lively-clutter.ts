import { isKind, specOf } from '../modules/streetlife/catalog.ts';
import { overlap, rect } from '../modules/streetlife/geom.ts';

const REACH = 70, STEP = 4;

export interface Clutter { kind: string; x: number; y: number; z: number; yaw: number; radius: number; model?: string }
interface Car { driver: string; speed: number; yaw: number; position: { x: number; z: number }; size: { x: number; z: number } }
export interface Ground {
  near(x: number, z: number, r: number): readonly Clutter[];
  cars(x: number, z: number, r: number): readonly Car[];
  size(model: string | undefined): { w: number; d: number } | undefined;
  known(id: string): boolean;
  drop(it: Clutter, id: string): void;
}

export function idOf(x: number, z: number, known: (id: string) => boolean): string {
  const span = (v: number) => [...new Set([v, v - 0.006, v + 0.006].map((q) => Math.round(q * 10)))];
  const all = span(x).flatMap((i) => span(z).map((j) => `streetlife:${i},${j}`));
  return all.find(known) ?? all[0];
}

export class Clearing {
  private g: Ground;
  private judged = new WeakSet<Clutter>();
  private at = { x: Infinity, z: Infinity };
  readonly gone: Clutter[] = [];
  readonly stats = { judged: 0, gone: 0 };

  constructor(g: Ground) { this.g = g; }

  look(x: number, z: number) {
    if (Math.hypot(x - this.at.x, z - this.at.z) < STEP) return;
    this.at.x = x; this.at.z = z;
    let cars: Car[] | undefined;
    for (const it of this.g.near(x, z, REACH * 1.42)) {
      if (this.judged.has(it) || Math.abs(it.x - x) > REACH || Math.abs(it.z - z) > REACH) continue;
      this.judged.add(it);
      if (it.kind === 'tree_grate' || !isKind(it.kind)) continue;
      const k = specOf(it.kind);
      if (k.high) continue;
      this.stats.judged++;
      const v = this.g.size(it.model) ?? { w: k.size[0], d: k.size[2] }, o = k.wall ? v.d / 2 : 0;
      const f = rect(it.x - Math.sin(it.yaw) * o, it.z - Math.cos(it.yaw) * o, it.yaw, v.w, v.d);
      cars ??= this.g.cars(x, z, REACH * 1.42 + 10).filter((c) => c.driver !== 'player' && Math.abs(c.speed) < 0.5);
      if (!cars.some((c) => (c.position.x - f.x) ** 2 + (c.position.z - f.z) ** 2 <= 64 && overlap(f, rect(c.position.x, c.position.z, c.yaw, c.size.x, c.size.z)))) continue;
      this.gone.push(it); this.stats.gone++;
      this.g.drop(it, idOf(it.x, it.z, this.g.known));
    }
  }
}

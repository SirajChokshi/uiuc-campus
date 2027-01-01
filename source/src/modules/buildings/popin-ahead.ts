import type { Model } from './model.ts';
import { closeCost, shellCost } from './sites/_close.ts';

const SLOW = 9, FAST = 13, SECONDS = 5, MOST = 0.5;
const FILL = 0.5;

interface Shell { full: boolean; tris: number }
export interface AheadSpot { m: Model; live?: Shell; base: { start: number; end: number }; guess: number }
export interface AheadRange { full: number; far: number; tris: number }
export interface Kept<S> { s: S; near: boolean }
export interface AheadHost<S extends AheadSpot> {
  spots: ReadonlySet<S>;
  from(x: number, z: number): Kept<S>[];
  begun(s: S): boolean | undefined;
  release(s: S): void;
}

export class Heading {
  private x = NaN; private z = NaN; private t = 0;
  clock = 0;
  dx = 0; dz = 0; speed = 0;

  follow(x: number, z: number) {
    const mx = x - this.x, mz = z - this.z, d = Math.hypot(mx, mz), dt = this.clock - this.t;
    if (!(d < 40) || dt > 2) { this.x = x; this.z = z; this.t = this.clock; this.speed = this.dx = this.dz = 0; return; }
    if (dt < 0.25) return;
    this.speed += (d / dt - this.speed) * 0.5;
    if (d > 0.5) {
      const k = this.dx || this.dz ? 0.5 : 1, nx = this.dx + (mx / d - this.dx) * k, nz = this.dz + (mz / d - this.dz) * k, n = Math.hypot(nx, nz) || 1;
      this.dx = nx / n; this.dz = nz / n;
    }
    this.x = x; this.z = z; this.t = this.clock;
  }

  lead(reach: number) { return Math.min(reach * MOST, this.speed * SECONDS) * Math.min(1, Math.max(0, (this.speed - SLOW) / (FAST - SLOW))); }
}

export class FacadeAhead<S extends AheadSpot> {
  readonly way = new Heading();
  private early = new Map<S, boolean>();
  private rich = new Set<S>();
  private spared = new Set<S>();
  private planning = false;
  private range: AheadRange; private host: AheadHost<S>;
  constructor(range: AheadRange, host: AheadHost<S>) { this.range = range; this.host = host; }

  begin(live: boolean) { this.planning = live; this.spared.clear(); }
  spares(s: S) {
    if (!this.planning || !this.early.has(s)) return false;
    this.spared.add(s);
    return true;
  }

  private cost(s: S, full: boolean) {
    return s.live?.full === full ? s.live.tris : shellCost(s.m, (s.base.end - s.base.start) / 3) * (full ? 1.6 : 1.1) + s.guess * (full ? 80 : 40) + closeCost(s.m, full);
  }

  extend(x: number, z: number, kept: Kept<S>[], spent: number) {
    if (!this.planning) return;
    this.planning = false;
    const { full, far, tris } = this.range, W = this.way, H = this.host, lead = full > 0 ? W.lead(far) : 0;
    if (lead <= 0 && !this.early.size && !this.rich.size) return;
    const have = new Set<S>();
    let used = spent;
    for (const k of kept) {
      const s = k.s;
      have.add(s);
      if (this.early.get(s)) this.rich.add(s);
      this.early.delete(s);
      if (!this.rich.has(s)) continue;
      if (H.begun(s) !== true) { this.rich.delete(s); continue; }
      if (!k.near) {
        const more = Math.max(0, this.cost(s, true) - this.cost(s, false));
        if (used + more <= tris) { used += more; k.near = true; }
      }
    }
    for (const s of this.rich) if (!have.has(s)) this.rich.delete(s);

    const hold = Math.max(lead, far * MOST) + 10, want = new Map<S, boolean>();
    for (const [s, was] of this.early) {
      const [cx, cz] = s.m.c, along = (cx - x) * W.dx + (cz - z) * W.dz;
      if (H.spots.has(s) && (W.dx || W.dz) && along > 0 && Math.hypot(cx - x, cz - z) < far + hold + 80) want.set(s, was);
    }
    if (lead > 0) {
      for (const u of [lead / 2, lead]) for (const k of H.from(x + W.dx * u, z + W.dz * u)) if (!have.has(k.s) && !want.has(k.s)) want.set(k.s, k.near);
      if ([...want].some(([s, f]) => !f && !this.early.has(s))) {
        for (let i = 1; i <= 5; i++) {
          const u = (i * (lead + far)) / 5;
          for (const k of H.from(x + W.dx * u, z + W.dz * u)) if (k.near && want.get(k.s) === false && !this.early.has(k.s)) want.set(k.s, true);
        }
      }
    }
    const next = new Map<S, boolean>();
    for (const [s, near] of want) {
      const c = this.cost(s, near), had = this.early.has(s);
      if (used + c > tris * (had ? 0.8 : FILL)) continue;
      used += c; next.set(s, near); this.spared.delete(s);
      kept.push({ s, near });
    }
    this.early = next;
    for (const s of this.spared) { this.early.delete(s); H.release(s); }
    this.spared.clear();
  }
}

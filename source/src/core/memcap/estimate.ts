
import { MiB } from './budget.ts';

export interface Model { base: number; gain: number }

const GARBAGE = 2400 * MiB;
const KEPT = 0.1;

export class HeapFilter {
  live = 0;
  raw = 0;
  collections = 0;
  fell = 0;
  allow: number;
  owed = 0;
  kept = KEPT;
  learn = true;
  private top = 0;
  private anchor = 0;
  private since = 0;
  private settling = 0;
  private cap: number;
  private started = false;

  constructor(cap = 8192 * MiB) { this.cap = cap; this.allow = Math.min(GARBAGE, cap * 0.25); }

  feed(raw: number, dt: number, outside = 0): number {
    const before = this.raw;
    this.raw = raw;
    if (!(raw > 0)) return this.live;
    if (!this.started) { this.started = true; this.anchor = this.live = this.top = raw; return raw; }
    this.since += dt;
    const fall = this.top - raw;
    const least = this.owed > 0 ? Math.max(24 * MiB, Math.min(this.owed * 0.5, this.top * 0.05)) : Math.max(48 * MiB, this.top * 0.05);
    if (fall > least || (this.settling > 0 && raw < before)) {
      if (this.settling <= 0) {
        this.collections++; this.fell = fall;
        const grown = this.top - this.anchor;
        if (this.learn && grown > 100 * MiB) this.kept = Math.min(0.25, Math.max(0.03, this.kept * 0.7 + 0.3 * Math.min(1, Math.max(0, (raw + this.owed - this.anchor) / grown))));
      }
      this.allow = Math.min(GARBAGE, Math.max(fall, this.allow * (this.settling > 0 ? 1 : 0.98)));
      this.settling = 2;
      this.anchor = this.top = raw; this.since = 0; this.owed = 0;
      return (this.live = raw);
    }
    this.settling -= dt;
    if (raw > this.top) this.top = raw;
    if (raw < this.anchor) this.anchor = raw;
    const room = Math.max(64 * MiB, (this.cap - this.anchor - outside) * 0.5);
    const allow = Math.min(this.allow, room);
    const grown = raw - this.anchor;
    const share = this.kept + (0.6 - this.kept) * Math.min(1, Math.max(0, (this.since - 90) / 180));
    if (this.owed > 0 && this.since > 120) this.owed = Math.max(0, this.owed - Math.max(MiB, this.owed * 0.05) * dt);
    this.live = Math.max(0, Math.min(raw, Math.max(this.anchor + grown * share, raw - allow)) - this.owed);
    return this.live;
  }

  credit(n: number) { this.owed += n; this.live = Math.max(0, this.live - n); }
}

export class Trust {
  state: 'unknown' | 'live' | 'stale' = 'unknown';
  private last = -1;
  private changes = 0;
  private still = 0;
  private trackedAt = 0;

  see(raw: number, dt: number, tracked: number) {
    if (!(raw > 0)) { this.state = 'stale'; return this.state; }
    if (this.last < 0) { this.last = raw; this.trackedAt = tracked; return this.state; }
    if (raw !== this.last) {
      this.last = raw; this.still = 0; this.trackedAt = tracked;
      if (raw % 1000 !== 0 && ++this.changes >= 3) this.state = 'live';
      return this.state;
    }
    this.still += dt;
    if (this.still > 10 && (this.state === 'unknown' || Math.abs(tracked - this.trackedAt) > 64 * MiB)) { this.state = 'stale'; this.changes = 0; }
    return this.state;
  }
}

export interface Parts { tracked: number; bitmaps: number; canvases: number; shaders: number }

export class CpuEstimate {
  model: Model;
  readonly filter: HeapFilter;
  readonly trust = new Trust();
  modelled = 0;
  private steady = -1;
  heap = 0;
  total = 0;
  parts: Parts = { tracked: 0, bitmaps: 0, canvases: 0, shaders: 0 };
  ramp = 1;
  private owed = 0;

  constructor(model: Model, cap?: number) { this.model = model; this.filter = new HeapFilter(cap); }

  get trusted() { return this.trust.state === 'live'; }

  update(raw: number, p: Parts, dt: number): boolean {
    this.parts = p;
    const outside = p.bitmaps + p.canvases + p.shaders;
    const seen = this.filter.collections;
    this.trust.see(raw, dt, p.tracked);
    const live = this.filter.feed(raw, dt, outside);
    const collected = this.filter.collections > seen;
    if (collected) this.owed = 0;
    else if (this.owed > 0) this.owed = Math.max(0, this.owed - Math.max(this.owed * dt / 40, MiB * dt));
    if (this.steady < 0 || p.tracked < this.steady || collected) this.steady = p.tracked;
    else this.steady += (p.tracked - this.steady) * (1 - Math.exp(-dt / 10));
    this.modelled = Math.max(0, this.model.base * this.ramp + this.model.gain * this.steady - this.owed);
    this.heap = this.trusted ? Math.max(live, Math.min(raw, p.tracked)) : this.modelled;
    this.total = this.heap + outside;
    return collected;
  }

  credit(n: number) {
    if (!(n > 0)) return;
    this.filter.credit(n);
    this.owed += n;
    this.modelled = Math.max(0, this.modelled - n);
    this.heap = Math.max(0, this.heap - n); this.total = Math.max(0, this.total - n);
  }
}

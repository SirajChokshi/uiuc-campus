import { WORLD, type Happening, type V3 } from '../../motionfx/controls.ts';
import { clamp, ease, mix, wrap } from '../../motionfx/pose.ts';

export interface Sight {
  key: unknown;
  at: V3; up: number;
  pull: number;
  reach: number;
  hold: number;
  again: number;
  urgent?: boolean;
  open?: boolean;
}

export interface Surround {
  free: boolean;
  busy?: boolean;
  aboard?: boolean;
  scan(x: number, y: number, z: number, out: Sight[]): void;
  sees(x: number, y: number, z: number, s: Sight): boolean;
  news: (Sight & { when: number })[];
  view: number;
}

export const AROUND = { now: null as Surround | null };

interface Watch { s: Sight; age: number; wait: number; until: number; news: boolean }

const found: Sight[] = [];

export class Interest {
  readonly at = { x: 0, y: 0, z: 0 };
  on = false;
  free = true;
  keen = 0;
  get sight() { return this.w?.s ?? null; }

  private w: Watch | null = null;
  private t = 0; private rest = 0.6; private next = 0; private seen = 0; private heard = -1;
  private past = new Map<unknown, number>();
  private r: number;
  private viewAt = { x: 0, y: 0, z: 0 };
  private view: Sight = { key: 'view', at: this.viewAt, up: 0, pull: 0.7, reach: 30, hold: 1.6, again: 1.5, open: true };

  constructor(seed: number) { this.r = (Math.floor((Math.abs(seed) % 1) * 2 ** 30) % 2147483646) + 1; }
  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }

  reset() { this.w = null; this.on = false; this.rest = this.t + 0.8; this.next = 0; this.seen = WORLD.count; this.heard = WORLD.time; }

  update(dt: number, x: number, y: number, z: number, face: number, speed: number, turn: number, free: boolean) {
    this.t += dt;
    const S = AROUND.now, T = WORLD.time;
    free &&= WORLD.alive && !WORLD.scripted && (S ? S.free : true);
    this.free = free && !S?.busy;
    if (!this.free) { this.drop(0.5); this.seen = WORLD.count; this.heard = T; return; }
    if (this.heard > T) this.heard = T;

    if (this.seen !== WORLD.count) {
      for (const h of WORLD.happenings) if (h.id > this.seen) this.hear(fromHappening(h), x, y, z, face, speed);
      this.seen = WORLD.count;
    }
    if (S) {
      for (const n of S.news) if (n.when > this.heard) this.hear(n, x, y, z, face, speed);
      this.heard = T;
    }

    const w = this.w;
    if (w) {
      w.age += dt;
      const s = w.s, d = Math.hypot(s.at.x - x, s.at.z - z), off = Math.abs(bearing(s.at, x, z, face));
      const gone = !Number.isFinite(d) || d > s.reach * 1.3 || d < 0.5 || off > (s.urgent ? 2.3 : w.news || speed < 0.6 ? 1.9 : 1.25) || (speed > 5.5 && !s.urgent);

      if (speed > 0.6 && !w.news && off < 0.85 && w.age < 3 && w.age > w.until - 0.1) w.until = w.age + 0.1;
      if (gone || w.age > w.until || (Math.abs(turn) > 0.9 && !s.urgent)) this.drop(0.8 + this.rand() * 1.6);
    }

    if (!this.w && S && this.t >= this.rest) {
      if (Number.isFinite(S.view) && speed < 0.5) {
        const off = wrap(S.view - face);
        if (Math.abs(off) > 0.45 && Math.abs(off) < 2.2 && !this.tired(this.view.key)) this.take(this.view, 0, false);
      }
      if (!this.w && (this.next -= dt) <= 0) {
        this.next = 0.25;
        if (speed < 5.5 && Math.abs(turn) < 0.5) this.choose(S, x, y, z, face, speed);
      }
    }

    const now = this.w;
    this.on = !!now && now.age >= now.wait;
    if (!now) return;
    const s = now.s;
    if (s === this.view && S && Number.isFinite(S.view)) {
      this.viewAt.x = x - Math.sin(S.view) * 10; this.viewAt.z = z - Math.cos(S.view) * 10; this.viewAt.y = y + 1.5;
    } else if (s === this.view) {
      const a = Math.atan2(x - this.viewAt.x, z - this.viewAt.z);
      this.viewAt.x = x - Math.sin(a) * 10; this.viewAt.z = z - Math.cos(a) * 10;
    }
    this.at.x = s.at.x; this.at.y = s.at.y + s.up; this.at.z = s.at.z;
    this.keen = clamp(s.pull / 2.5);
  }

  private tired(key: unknown) { return (this.past.get(key) ?? -1) > this.t; }

  private take(s: Sight, wait: number, news: boolean) {
    if (this.w) this.remember(this.w.s);
    this.w = { s, age: 0, wait, until: wait + s.hold * (0.8 + 0.4 * this.rand()), news };
  }
  private remember(s: Sight) {
    if (this.past.size > 64) for (const [k, u] of this.past) { if (u < this.t || this.past.size > 96) this.past.delete(k); }
    this.past.set(s.key, this.t + s.again);
  }
  private drop(rest: number) {
    if (this.w) { this.remember(this.w.s); this.w = null; this.rest = this.t + rest; }
    this.on = false;
  }

  private hear(s: Sight, x: number, y: number, z: number, face: number, speed: number) {
    const d = Math.hypot(s.at.x - x, s.at.z - z);
    if (!(d > 0.7 && d < s.reach) || Math.abs(s.at.y - y) > 5) return;
    if (!s.urgent && (speed > 5.5 || this.tired(s.key))) return;
    if (Math.abs(bearing(s.at, x, z, face)) > (s.urgent ? 2.1 : 1.7)) return;
    const w = this.w;
    if (w && w.s.key === s.key) { w.until = Math.max(w.until, Math.min(w.age + s.hold * 0.7, 5)); return; }
    if (w && w.news && w.s.pull > s.pull && w.age < 1.5) return;
    if (!w && !s.urgent && this.t < this.rest - 1.2) return;
    this.take(s, s.urgent ? 0.1 + 0.08 * this.rand() : 0.08 + 0.1 * this.rand(), true);
  }

  private choose(S: Surround, x: number, y: number, z: number, face: number, speed: number) {
    found.length = 0;
    S.scan(x, y, z, found);
    const run = ease(2, 4.5, speed), walk = ease(0.3, 1.2, speed);
    let best: Sight | null = null, top = 0.3 + 0.25 * run;
    for (const s of found) {
      if (this.tired(s.key)) continue;
      const d = Math.hypot(s.at.x - x, s.at.z - z);
      if (!(d > 0.8 && d < s.reach) || Math.abs(s.at.y - y) > 4) continue;
      const off = Math.abs(bearing(s.at, x, z, face)), wide = 1.6 - 0.5 * run;
      const reach = s.reach * mix(1, 0.75, walk);
      if (off > wide || d > reach) continue;
      const score = s.pull * (1 - 0.6 * (d / reach)) * mix(0.55, 0.2, walk) ** (1 - ease(0.15, 0.6, off)) * (1 - 0.5 * ease(wide - 0.5, wide, off));
      if (score > top) { top = score; best = s; }
    }
    found.length = 0;
    if (!best) return;
    if (!best.open && !S.sees(x, y, z, best)) { this.past.set(best.key, this.t + 2); return; }
    this.take(best, 0.05, false);
  }
}

export const bearing = (p: V3, x: number, z: number, face: number) => wrap(Math.atan2(x - p.x, z - p.z) - face);

function fromHappening(h: Happening): Sight {
  const f = h.follow;
  return { key: f ?? h, at: f ?? h, up: f ? (h.alarm ? 1.2 : clamp(h.up || 1.6, 0.6, 1.6)) : 0, pull: h.alarm ? 2.5 : 1.4, reach: h.reach, hold: h.alarm ? 2.6 : 2.1, again: h.alarm ? 3 : 6, urgent: h.alarm, open: true };
}

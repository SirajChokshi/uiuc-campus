
import { aheadHost } from '../core/hillclimb/walkin-ahead-host.ts';
import { entryOf } from '../modules/interiors/hillclimb/walkin-leaf.ts';
import { DecodeFirst } from '../modules/interiors/seamless/decode-first.ts';
import type { Any } from './api.ts';

const HURRY = 2.5;
const OPEN = 3.2;
const TOLD = 0.5, DUE = 0.7;

export const sooner = (speed: number) => Math.min(1, Math.max(0, (speed - 2) * 0.3));

export class Ahead {
  private w: Any = null;
  private door: Any = null;
  private t = 0;
  private told = 0;
  private woken: (() => void) | null = null;
  private on: () => boolean;
  private part: () => Any;
  private rig: (rig: Any, d: Any, load: Any, inside: boolean) => void;
  private stats: { hurried: number };

  constructor(on: () => boolean, part: () => Any, rig: (rig: Any, d: Any, load: Any, inside: boolean) => void, stats: { hurried: number }) {
    this.on = on; this.part = part; this.rig = rig; this.stats = stats;
  }

  join(w: Any) {
    if (this.w === w || typeof w?.update !== 'function' || typeof w.barred !== 'function') return;
    this.w = w;
    const { update, barred } = w;
    for (const p of w.parts as Any[]) {
      const hold = p.hold;
      if (hold) p.hold = (d: Any, l: Any, t: number) => hold.call(p, d, l, d === this.door && this.on() ? Math.max(t, this.told) : t);
    }
    w.update = (dt: number) => {
      try { this.step(dt, barred); } catch (e) { console.warn('[dxleaf]', e); }
      return update.call(w, dt);
    };
  }

  rest() { this.door = null; this.t = 0; this.woken?.(); this.woken = null; }

  private step(dt: number, barred: (f: Any) => boolean) {
    const w = this.w, O = w.owner, pl = w.ctx?.services?.player;
    if (!this.on() || w.now || w.resting || !pl || pl.mode !== 'foot') { this.rest(); return; }
    const p = pl.position, v = pl.velocity, speed = Math.max(Math.hypot(v?.x ?? 0, v?.z ?? 0), pl.wishSpeed ?? 0);
    const inside = !!O.hero;
    const key = inside ? w.intent?.now ?? this.exit(w, p, v) : w.asked?.door ?? w.intent?.now ?? w.bound?.now;
    if (!key) { this.rest(); return; }
    const d = Math.hypot(key.at.x - p.x, key.at.z - p.z);
    if (d > OPEN + Math.max(2, speed) * HURRY) { this.rest(); return; }
    const h = key.hero;
    if (!h.got) {
      if (!inside) {
        if (h.pace && !h.pace.brisk) { h.pace.quicken?.(); DecodeFirst.hurry(h); }
        if (h.loading && d < OPEN + 4) this.woken ??= aheadHost()?.wake(this) ?? null;
      }
      return;
    }
    const had = w.fitOf(key);
    if (had?.load !== h.got && d > OPEN) {
      this.part()?.readyLeaf?.(key, h.got);
      if (!entryOf(key, h.got)?.done) return;
    }
    const f = w.fitted(key);
    if (!f?.ok) return;
    if (this.door !== f.door) { this.door = f.door; this.t = 0; this.stats.hurried++; }
    this.t += dt;
    const rig = this.part()?.readyLeaf?.(f.door, f.load);
    if (rig) this.rig(rig, f.door, f.load, inside);
    this.told = d < OPEN + 0.5 && this.t > 0.15 ? DUE : Math.min(TOLD, this.t + 0.01);
    if (d < OPEN + 1 && f.shell?.jobs) for (const j of f.shell.jobs.values() as Iterable<Any>) if (j.door === f.door && j.steps) f.shell.work(j, 4);
    if (!inside) barred.call(w, f);
    else if (f.shell?.expect) f.shell.expect(f.door, f.load, true);
  }

  private exit(w: Any, p: Any, v: Any) {
    const n = Math.hypot(v?.x ?? 0, v?.z ?? 0);
    if (n < 0.8) return null;
    let best: Any = null, low = Infinity;
    for (const d of w.within(w.owner.hero, p) as Any[]) {
      const dx = d.at.x - p.x, dz = d.at.z - p.z, r = Math.hypot(dx, dz);
      if (r < low && (dx * v.x + dz * v.z) / (r * n || 1) > 0.8) { best = d; low = r; }
    }
    return best;
  }
}

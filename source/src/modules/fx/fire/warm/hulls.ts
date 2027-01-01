import type { Vehicle } from '../../../vehicles/api.ts';
import type { FireWorld } from '../layer.ts';

type Any = any;
type Read = (v: Vehicle) => unknown;

const EVERY = 2;
const REACH = 40;

function found(): Read | null {
  try {
    const fit = Object.values((() => (import.meta.glob<Read>('../vehicles/index.ts', { eager: true, import: 'fitAhead' })))())[0];
    return fit ?? Object.values((() => (import.meta.glob<Read>('../vehicles/hull.ts', { eager: true, import: 'hullOf' })))())[0] ?? null;
  } catch { return null; }
}

export class HullsAhead {
  readonly stats = { read: 0, ms: 0, worst: 0 };
  private read: Read | null;
  private seen = new WeakSet<object>();
  private wait = 0;
  constructor(read: Read | null = found()) { this.read = read; }

  step(w: FireWorld) {
    if (!this.read || this.wait-- > 0) return;
    this.wait = EVERY;
    const F: Any = w.ctx.services?.vehicles;
    if (!F?.near) return;
    let best: Any = null, d = REACH;
    for (const v of F.near(w.cam.x, w.cam.z, REACH) as Any[]) {
      const m = v.model;
      if (!m || this.seen.has(m) || v.waiting || v.health < 100 || (m.stream && m.stream.state !== 'ready')) continue;
      if (!m.lods?.[0]?.some((p: Any) => p.glass)) continue;
      const k = Math.hypot(v.position.x - w.cam.x, v.position.z - w.cam.z);
      if (k < d) { d = k; best = v; }
    }
    if (!best) return;
    this.seen.add(best.model);
    const t = performance.now();
    try { this.read(best); this.stats.read++; } catch {   }
    const ms = performance.now() - t;
    this.stats.ms += ms; this.stats.worst = Math.max(this.stats.worst, ms);
  }
}

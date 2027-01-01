import { exitview, type Way } from '../core/exitview.ts';
import type { Any } from './api.ts';



export const AT = 2.5;
export const REACH = 24, CLOSE = 10;
export const LEAD = 3.5;
const HEADING = 0.7, CONE = 0.75;
const SURE = 0.1;
const STOREY = 2.5;
export const HOLD = 4, AWAY = 3;

export function waysOf(I: Any): Way[] {
  const out: Way[] = [], h = I?.hero;
  if (h?.spec) {
    for (const x of h.spec.exits ?? []) {
      const p = x.at ?? x.inside;
      if (p?.at) out.push({ x: p.at[0], y: x.inside?.y ?? p.y ?? 0, z: p.at[1] });
    }
    return out;
  }
  const f = I?.floor;
  for (const r of f?.rooms ?? []) for (const g of r.doors ?? []) if ((g.kind === 'exit' || g.to == null) && g.at) out.push({ x: g.at[0], y: f.floorY ?? 0, z: g.at[1] });
  return out;
}

export class Approach {
  private last: { x: number; z: number } | null = null;
  private vx = 0;
  private vz = 0;
  private sure = 0;
  private held = 0;
  private bound: Way | null = null;
  private closest = Infinity;

  reset() {
    this.last = null; this.vx = this.vz = this.sure = this.held = 0; this.bound = null; this.closest = Infinity;
    Object.assign(exitview, { near: false, far: Infinity, way: null, due: Infinity });
  }

  step(dt: number, p: Way, ways: readonly Way[]) {
    if (this.last && dt > 0) {
      const mx = (p.x - this.last.x) / dt, mz = (p.z - this.last.z) / dt;
      if (Math.hypot(mx, mz) > 15) this.reset();
      else { const k = Math.min(1, dt * 8); this.vx += (mx - this.vx) * k; this.vz += (mz - this.vz) * k; }
    }
    this.last = { x: p.x, z: p.z };
    const speed = Math.hypot(this.vx, this.vz);
    let best: Way | null = null, far = Infinity, due = Infinity, bound: Way | null = null;
    for (const w of ways) {
      if (Math.abs(w.y - p.y) > STOREY) continue;
      const dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz);
      if (d < far) { far = d; best = w; }
      if (d >= REACH || d < 0.01) continue;
      const closing = (dx * this.vx + dz * this.vz) / d;
      if (closing < HEADING || closing < speed * CONE) continue;
      const t = d / closing;
      if ((d < CLOSE || t < LEAD) && t < due) { due = t; bound = w; }
    }
    this.sure = bound ? this.sure + dt : 0;
    if (bound && (this.sure >= SURE || exitview.near)) {
      if (bound !== this.bound) this.closest = Infinity;
      this.bound = bound; this.held = HOLD;
    } else if (this.bound) this.held -= dt;
    if (this.bound) {
      const d = Math.hypot(this.bound.x - p.x, this.bound.z - p.z);
      this.closest = Math.min(this.closest, d);
      if (this.held <= 0 || d > this.closest + AWAY) { this.bound = null; this.closest = Infinity; }
    }
    exitview.near = !!this.bound || far < AT;
    exitview.far = far; exitview.due = due; exitview.way = this.bound ?? best;
    return exitview.near;
  }
}

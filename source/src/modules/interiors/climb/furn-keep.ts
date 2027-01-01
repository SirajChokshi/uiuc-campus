import type { RAPIER } from '../../../core/physics.ts';
import { addFurnKeep, type FurnKeep } from '../../../core/furn-keep.ts';
import { deckDrawn } from '../fix/drawn-apart.ts';
import type { Item } from '../furnish.ts';
import type { Plan } from '../plan.ts';

const OVER = 1.8, RIM = 0.3;
const BODY = 0.3, CELL = 2, OFF = 4;
const LOWEST = 0.3, HIGHEST = 1.6;
const WALKABLE = /(^|_)(rugs?|mats?|ramps?|stairs?|steps?|platforms?|stage|risers?|floor|deck|bridge|carpet|tiles?|doors?|rails?|tiers?|bleachers?|dais|catwalk|basin|ladder|diving|trampoline|track|court|hoop|starting|tub|vault|balance|beam|climbing|slide|surface)(_|$)/i;

interface Piece { c: RAPIER.Collider; x: number; z: number; co: number; si: number; hx: number; hz: number; top: number; hi: number }
interface Held { desc?: RAPIER.ColliderDesc; real?: RAPIER.Collider }

const live = (c: RAPIER.Collider) => {
  const h = c as unknown as Held, k = h.desc ? h.real : c;
  return !!k && k.isValid?.() !== false && k.isEnabled?.() !== false;
};
const key = (i: number, j: number) => (i + 20000) * 40000 + j + 20000;

export const keptOff = (it: Item) => it.solid && !WALKABLE.test(it.kind) && !deckDrawn(it);

export class FurnTops implements FurnKeep {
  private cells = new Map<number, Piece[]>();
  private plan: Plan;
  private on: () => boolean;

  constructor(plan: Plan, on: () => boolean) { this.plan = plan; this.on = on; }

  clear() { this.cells.clear(); }

  add(c: RAPIER.Collider, ceiling: number) {
    const h = c as unknown as Held, e = h.desc ? (h.desc.shape as unknown as { halfExtents?: { x: number; y: number; z: number } }).halfExtents : c.halfExtents?.();
    if (!e) return;
    const at = h.desc ? h.desc.translation : c.translation(), q = h.desc ? h.desc.rotation : c.rotation(), yaw = 2 * Math.atan2(q.y, q.w);
    const top = at.y + e.y, co = Math.cos(yaw), si = Math.sin(yaw), tall = 2 * e.y;
    if (tall < LOWEST || tall > HIGHEST) return;
    const p: Piece = { c, x: at.x, z: at.z, co, si, hx: e.x, hz: e.z, top, hi: Math.max(top + 0.3, Math.min(top + OVER, ceiling - 0.05)) };
    const ex = Math.abs(co) * e.x + Math.abs(si) * e.z + RIM, ez = Math.abs(si) * e.x + Math.abs(co) * e.z + RIM;
    for (let i = Math.floor((at.x - ex) / CELL); i <= Math.floor((at.x + ex) / CELL); i++) for (let j = Math.floor((at.z - ez) / CELL); j <= Math.floor((at.z + ez) / CELL); j++) {
      const k = key(i, j), l = this.cells.get(k);
      if (l) l.push(p); else this.cells.set(k, [p]);
    }
  }

  private gap(p: Piece, x: number, z: number) {
    const dx = x - p.x, dz = z - p.z;
    return Math.hypot(Math.max(0, Math.abs(p.co * dx - p.si * dz) - p.hx), Math.max(0, Math.abs(p.si * dx + p.co * dz) - p.hz));
  }

  holds(x: number, y: number, z: number) {
    const l = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l || !this.on()) return false;
    for (const p of l) {
      if (y < p.top - 0.4 || y > p.hi) continue;
      const d = this.gap(p, x, z);
      if (d >= RIM) continue;
      const lo = d ? p.top - (BODY - Math.sqrt(BODY * BODY - d * d)) - 0.06 : p.top - 0.1;
      if (y >= lo && live(p.c)) return true;
    }
    return false;
  }

  off(x: number, y: number, z: number) {
    const P = this.plan;
    for (let r = 0.1; r <= OFF; r += 0.1) for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, ux = Math.cos(a), uz = Math.sin(a), px = x + ux * (r + 0.1), pz = z + uz * (r + 0.1);
      if (this.holds(px, y, pz) || this.holds(x + ux * r, y, z + uz * r) || this.holds(px, y + 0.3, pz) || this.holds(px, y - 0.3, pz)) continue;
      const c = P.grid.idx(...P.frame.toLocal(px, pz));
      if (!P.free(c) || this.walled(x, z, ux, uz, r + 0.1)) continue;
      return { x: ux, z: uz };
    }
    return null;
  }

  private walled(x: number, z: number, ux: number, uz: number, d: number) {
    const P = this.plan;
    for (let s = 0.1; s <= d; s += 0.1) {
      const c = P.grid.idx(...P.frame.toLocal(x + ux * s, z + uz * s));
      if (c < 0 || P.cellRoom[c] < 0 || P.block[c] === 1) return true;
    }
    return false;
  }
}

export function keepOffFurniture(world: object, plan: Plan, on: () => boolean, later = false) {
  const keep = new FurnTops(plan, on);
  let off = later ? null : addFurnKeep(world, keep);
  return { keep, start: () => { off ??= addFurnKeep(world, keep); }, end: () => { off?.(); off = null; } };
}

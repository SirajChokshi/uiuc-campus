import type * as THREE from 'three/webgpu';
import type { Polygon, XZ } from '../../../core/data.ts';
import { carving, prisms, type Carve, type Prism } from '../carve.ts';
import { overlaps, rectOf } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Plan } from '../plan.ts';
import { coredOf } from './staircore-plan.ts';
import { coreDoor, coresOf } from './staircore-spec.ts';
import { Clear } from './walkstair-clear.ts';
import { landOf } from './walkstair-fit.ts';
import { wellsOn } from './walkstair-plan.ts';
import { byStair, walksOf, type WalkStair } from './walkstair-spec.ts';

const UNDER = 1.2;
const SLAB = 1.1, OVER = 0.05;
const WHOLE = 0.4, AGAIN = 0.25;

const box = (at: XZ, n: XZ, a0: number, a1: number, h: number): Polygon => {
  const q = (a: number, s: number): XZ => [at[0] + n[0] * a - n[1] * s, at[1] + n[1] * a + n[0] * s];
  return [[q(a0, -h), q(a1, -h), q(a1, h), q(a0, h)]];
};

export function belowSpace(spec: HeroSpec, plan: Plan, y: number): Carve | null {
  const list: Prism[] = [], keep: Prism[] = [];
  const top = y + Math.max(3, ...plan.rooms.map((r) => r.h || 0)) + 0.6;
  const hold = (p: Polygon, lo = y - SLAB - 1, hi = top + 1, pad = 0.3) => { if (p[0]?.length > 2) keep.push(...prisms(p, lo, hi, pad)); };
  const rooms = plan.rooms.filter((r) => r.poly?.[0]?.length > 2).map((r) => rectOf(plan.frame.polyToWorld(r.poly)[0]));
  for (const l of spec.levels) for (const r of l.rooms) {
    const lo = Math.min(r.y, r.spot.y), hi = r.y + r.h;
    if (!(r.room.polygon?.[0]?.length > 2) || !Number.isFinite(lo + hi)) continue;
    if (Math.abs(lo - y) < UNDER) { hold(r.room.polygon, lo - 0.3, hi + 0.3, 0); continue; }
    if (lo >= y || hi < y - SLAB + OVER || !rooms.some((b) => overlaps(b, r.box))) continue;
    list.push(...prisms(r.room.polygon, Math.max(lo, y - SLAB), hi > y + OVER ? Math.max(hi, top) : hi));
  }
  if (!list.length) return null;
  for (const w of wellsOn(plan.floor)) { hold([w.well]); hold([landOf(w)]); }
  for (const w of walksOf(spec)) {
    hold([w.well]); hold([landOf(w)]);
    hold(box(w.at, w.n, -1, 1.2, w.width / 2 + 0.3), y - SLAB - 1, top + 1, 0);
  }
  for (const c of coresOf(spec)) hold(c.outline);
  for (const p of coredOf(plan.floor)?.held ?? []) hold(p);
  const door = (at: XZ, n: XZ, width: number, y0: number) => hold(box(at, n, -1.5, 1.8, Math.max(0.8, width / 2 + 0.3)), y0 - 0.5, y0 + 3, 0);
  for (const k of spec.hops) { const d = coreDoor(k); if (d) door(d.at, d.n, d.width, k.at.y); }
  for (const d of coredOf(plan.floor)?.doors ?? []) door(d.at, d.n, d.width, y);
  const C = carving(list)!;
  return carving(list, keep.filter((k) => k.hi > C.lo && k.lo < C.hi && overlaps(k.box, C.all)).map((zone) => ({ zone, prisms: [] })));
}

export function climbed(stairs: readonly WalkStair[], p: { x: number; y: number; z: number }, was: boolean, on: WalkStair | null = null) {
  return stairs.some((w) => {
    if (w !== on && !byStair(w, p)) return false;
    if (w.level || !w.up) return true;
    return (p.y - w.hop.at.y) / Math.max(0.1, w.y - w.hop.at.y) > (was ? AGAIN : WHOLE);
  });
}

type Models = THREE.Object3D & { detailOf?: { leaveOut(hide: ((x: number, y: number, z: number) => boolean) | null): void } };

export class Below {
  readonly c: Clear;
  readonly C: Carve;
  private models = new Set<Models>();
  private look = 0;
  private hide = (x: number, y: number, z: number) => this.c.holds(x, y, z);
  constructor(C: Carve) { this.C = C; this.c = new Clear(C, true); }

  update(root: THREE.Object3D, dt: number) {
    this.c.follow();
    this.look -= dt;
    if (this.look > 0) return;
    this.look = 0.5;
    root.traverse((o: Models) => {
      if (!o.detailOf || this.models.has(o)) return;
      this.models.add(o);
      o.detailOf.leaveOut(this.hide);
    });
    if (!this.c.busy) this.c.add(root);
  }

  end() {
    for (const o of this.models) o.detailOf?.leaveOut(null);
    this.models.clear();
    this.c.end();
  }
}

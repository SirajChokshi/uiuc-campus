
import type { Building, Polygon, XZ } from '../../../core/data.ts';
import { EVERYTHING, intrusionOf } from '../../../core/intrusion.ts';
import { GROUP, RAPIER, refreshQueries, type Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { Free, Yielding, blocks, vacancyOf, type FreeVolume } from '../../../core/vacancy.ts';
import type { InteriorFloor } from '../api.ts';
import { carve, carving, prisms } from '../carve.ts';
import { clearGround } from '../clearing.ts';
import { edgeDist, inPoly, rArea, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import { hostOf, keeps } from '../intrusion-rules.ts';
import type { Plan } from '../plan.ts';
import { coveringBuildings } from '../prepare.ts';

const LEAST = 40;
const SLOP = 1.5;
const WALL = 0.3;

export interface Spread { rooms: { poly: Polygon; h: number }[]; box: Rect; over: string[] }

export function spreadOf(plan: Pick<Plan, 'rooms' | 'frame' | 'floor' | 'host'>, b: Building, near: (x: number, z: number, r: number) => Iterable<Building>): Spread | null {
  const f = plan.floor;
  if (!(f.basement || f.level < 0) || !b.polygon?.[0]?.length || plan.rooms.some((r) => r.src.home || r.kind === 'reserved')) return null;
  const host = hostOf(b, plan.host);
  const rooms = plan.rooms.filter((r) => r.poly?.[0]?.length > 2 && keeps(r.src, r.kind, host) !== EVERYTHING).map((r) => ({ poly: plan.frame.polyToWorld(r.poly), h: Math.max(2, r.h) }));
  if (!rooms.length) return null;
  const box = rectOf(rooms.flatMap((r) => r.poly[0])), st = Math.max(1, Math.sqrt(rArea(box) / 5000));
  let out = 0;
  for (const r of rooms) {
    const q = rectOf(r.poly[0]);
    for (let x = q.x0 + st / 2; x < q.x1 && out < LEAST; x += st) for (let z = q.z0 + st / 2; z < q.z1; z += st) {
      if (inPoly(r.poly, x, z) && !inPoly(b.polygon, x, z) && edgeDist(b.polygon, x, z) > SLOP) out += st * st;
    }
  }
  if (out < LEAST) return null;
  const floor = { rooms: rooms.map((r) => ({ polygon: r.poly })) } as unknown as InteriorFloor;
  return { rooms, box, over: coveringBuildings(floor, b, near(...rCenter(box), Math.hypot(rw(box), rd(box)) / 2)) };
}

export class Outdoor {
  private ph: Physics; private V: Free; private Y: Yielding;
  private judged = new WeakMap<RAPIER.Collider, boolean>();
  constructor(ph: Physics, V: Free) { this.ph = ph; this.V = V; this.Y = new Yielding(() => true); }

  private reaches(c: RAPIER.Collider) {
    if (c.shapeType() !== RAPIER.ShapeType.TriMesh) return blocks(this.V, c);
    const P = c.vertices(), I = c.indices(), t = c.translation(), q = this.V.box;
    if (!P || !I) return false;
    const at = (i: number, k: number) => P[i * 3 + k] + (k === 0 ? t.x : k === 1 ? t.y : t.z);
    for (let o = 0; o + 2 < I.length; o += 3) {
      const a = I[o], b = I[o + 1], d = I[o + 2];
      const x = (at(a, 0) + at(b, 0) + at(d, 0)) / 3, z = (at(a, 2) + at(b, 2) + at(d, 2)) / 3;
      if (x < q[0] || x > q[3] || z < q[2] || z > q[5]) continue;
      const lo = Math.min(at(a, 1), at(b, 1), at(d, 1)), hi = Math.max(at(a, 1), at(b, 1), at(d, 1));
      if (this.V.holds(x, lo, z, hi - lo)) return true;
    }
    return false;
  }

  sweep() {
    const now: RAPIER.Collider[] = [];
    this.ph.world.forEachCollider((c) => {
      if (!c.isEnabled() || c.parent()) return;
      let hit = this.judged.get(c);
      if (hit === undefined) {
        const kind = this.ph.tagOf(c)?.kind ?? '';
        hit = ((c.collisionGroups() >>> 16) & (GROUP.static | GROUP.prop)) !== 0 && !/^(interior|home)/.test(kind) && this.reaches(c);
        this.judged.set(c, hit);
      }
      if (hit) now.push(c);
    });
    this.Y.take(now);
    if (now.length) refreshQueries(this.ph);
    return now.length;
  }
  give() { this.Y.give(); refreshQueries(this.ph); }
}

interface Shown { plan: Plan; y: number; off: (() => void)[]; R: { b: Building; generated: boolean; units: unknown[] } }

export function clearBasement(ctx: Ctx, live: Shown) {
  const { plan, y, R } = live, geo = ctx.geo;
  if (R.generated || R.units.length || !(plan.floor.basement || plan.floor.level < 0)) return;
  const S = spreadOf(plan, R.b, (x, z, r) => geo.buildingsNear(x, z, r));
  if (!S) return;
  const shells = ctx.services.buildings, over = S.over.filter((id) => !shells?.isHidden?.(id));
  for (const id of over) shells?.setHidden(id, true);

  const volumes: FreeVolume[] = S.rooms.map((r) => {
    const [cx, cz]: XZ = rCenter(rectOf(r.poly[0]));
    return { polygon: r.poly[0], bottom: Math.min(y, Math.max(y - 3, geo.height(cx, cz))) - 0.5, top: y + r.h + 0.3, open: true };
  });
  const C = carving(S.rooms.flatMap((r, i) => prisms(r.poly, volumes[i].bottom, volumes[i].top, WALL)));
  const V = new Free(volumes), solid = new Outdoor(ctx.physics, V);
  const offs = [
    vacancyOf(ctx).hold(volumes, C ? (P, a, b, c) => carve(C, P, a, b, c) : undefined),
    C ? clearGround(ctx, C) : () => {},
  ];
  let n = 0;
  const sweep = () => (n += solid.sweep());
  sweep();
  offs.push(intrusionOf(ctx).join('basement', sweep));
  live.off.push(() => {
    for (const f of offs.splice(0)) f();
    solid.give();
    for (const id of over) shells?.setHidden(id, false);
  });
}

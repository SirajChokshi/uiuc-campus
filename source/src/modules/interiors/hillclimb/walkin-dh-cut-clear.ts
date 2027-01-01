
import type { Building, Polygon, XZ } from '../../../core/data.ts';
import { EVERYTHING } from '../../../core/intrusion.ts';
import type { Ctx } from '../../../core/types.ts';
import { carving, prisms } from '../carve.ts';
import { clearGround } from '../clearing.ts';
import { inPoly, inRect, rArea, rectOf, type Rect } from '../geom.ts';
import { hostOf, keeps } from '../intrusion-rules.ts';
import type { Plan } from '../plan.ts';
import { outside, type OutsidePit } from './walkin-dh-cut-hook.ts';

export const BELOW = 0.3, NEAR = 0.05;
const WALL = 0.15;
const DECK = 1.5;

export interface Room { poly: Polygon; h: number }
export interface Hollow { poly: Polygon; y: number; top?: number }
export interface Sunk { pits: OutsidePit[]; rooms: { poly: Polygon; box: Rect; lo: number; hi: number }[]; y: number; top: number }

export const groundUnder = (ctx: Pick<Ctx, 'geo' | 'services'>) => (x: number, z: number) => {
  const g = ctx.geo.height(x, z), w = ctx.services.world?.groundY?.(x, z) ?? g;
  return w > g + DECK ? g : Math.max(g, w);
};

export function highest(poly: Polygon, ground: (x: number, z: number) => number) {
  const r = poly[0], b = rectOf(r), st = Math.max(1.5, Math.sqrt(rArea(b) / 200));
  let top = -Infinity;
  for (let i = 0; i < r.length; i++) {
    const [x, z] = r[i], [u, v] = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / st));
    for (let k = 0; k < n; k++) top = Math.max(top, ground(x + ((u - x) * k) / n, z + ((v - z) * k) / n));
  }
  for (let x = b.x0 + st / 2; x < b.x1; x += st) for (let z = b.z0 + st / 2; z < b.z1; z += st) if (inPoly(poly, x, z)) top = Math.max(top, ground(x, z));
  return top;
}

export function roomsOf(plan: Pick<Plan, 'rooms' | 'frame' | 'host'>, b: Pick<Building, 'kind' | 'name'>): Room[] {
  const host = hostOf(b, plan.host);
  return plan.rooms.filter((r) => r.poly?.[0]?.length > 2 && keeps(r.src, r.kind, host) !== EVERYTHING).map((r) => ({ poly: plan.frame.polyToWorld(r.poly), h: Math.max(2, r.h || 3) }));
}

export function sunkOf(rooms: readonly Room[], y: number, ground: (x: number, z: number) => number, more: readonly Hollow[] = []): Sunk | null {
  const out: Sunk = { pits: [], rooms: [], y, top: -Infinity };
  const add = (poly: Polygon, lo: number, hi: number) => {
    out.rooms.push({ poly, box: rectOf(poly[0]), lo, hi });
    for (const p of prisms(poly, lo, hi, WALL)) out.pits.push({ ring: p.ring as [number, number][], lo: p.lo, hi: p.hi });
  };
  for (const r of rooms) {
    const top = highest(r.poly, ground);
    if (top < y - NEAR) continue;
    out.top = Math.max(out.top, top);
    add(r.poly, y - BELOW, Math.max(y + r.h, top + 0.5));
  }
  for (const h of more) {
    const top = highest(h.poly, ground);
    if (top < h.y - NEAR) continue;
    out.top = Math.max(out.top, top);
    add(h.poly, h.y - BELOW, Math.max(h.top ?? h.y + 3, top + 0.5));
  }
  return out.pits.length ? out : null;
}

const known = new WeakMap<object, { y: number; s: Sunk | null }>();
export const hollows = new WeakMap<object, Hollow[]>();

export function sunkFor(ctx: Pick<Ctx, 'geo' | 'services'>, plan: Plan, b: Building, y: number): Sunk | null {
  const had = known.get(plan);
  if (had && had.y === y) return had.s;
  const s = plan.floor.basement || plan.floor.level < 0 ? null : sunkOf(roomsOf(plan, b), y, groundUnder(ctx), hollows.get(plan));
  known.set(plan, { y, s });
  return s;
}

export const within = (s: Sunk, x: number, y: number, z: number) => s.rooms.some((r) => y > r.lo - 1.5 && y < r.hi && inRect(r.box, x, z, 0.5) && (inPoly(r.poly, x, z) || near(r.poly, x, z)));
const near = (p: Polygon, x: number, z: number) => [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].some(([a, c]) => inPoly(p, x + a, z + c));

interface V3 { x: number; y: number; z: number }
interface Walker { underground: boolean; feet: V3; step(dt: number): unknown; floorAt?(x: number, top: number, z: number, depth: number, mask?: number): unknown; free?(x: number, y: number, z: number, mask?: number): unknown }

const holds = new WeakMap<object, { s: Sunk; hold(): void }>();
export const terrain: { open: WeakSet<object> } = { open: new WeakSet() };

function watch(P: Walker & { passing?: boolean }) {
  if (P.passing) return;
  Object.defineProperty(P, 'passing', { value: true });
  const { step, floorAt, free } = P;
  P.step = function (this: Walker, dt: number) { holds.get(this)?.hold(); return step.call(this, dt); };
  const probe = <A extends unknown[]>(f: (...a: A) => unknown, at: (a: A) => V3) => function (this: Walker, ...a: A) {
    const h = holds.get(this);
    if (!h || this.underground) return f.apply(this, a);
    const p = at(a);
    if (!within(h.s, p.x, p.y, p.z)) return f.apply(this, a);
    this.underground = true;
    try { return f.apply(this, a); } finally { this.underground = false; }
  };
  if (floorAt) P.floorAt = probe(floorAt, ([x, top, z, depth]) => ({ x, y: top - Math.min(depth, 0.6), z }));
  if (free) P.free = probe(free, ([x, y, z]) => ({ x, y, z }));
}

export function passGround(world: object, body: Walker, s: Sunk): () => void {
  const open = terrain.open, opened = !open.has(world);
  let mine = false;
  if (opened) open.add(world);
  const hold = () => {
    const f = body.feet, on = within(s, f.x, f.y, f.z);
    if (on) { body.underground = true; mine = true; } else if (mine) { body.underground = false; mine = false; }
  };
  const P = Object.getPrototypeOf(body);
  watch(P && P !== Object.prototype && typeof P.step === 'function' ? P : body);
  const h = { s, hold };
  holds.set(body, h);
  hold();
  return () => {
    if (holds.get(body) !== h) return;
    holds.delete(body);
    if (opened) open.delete(world);
    if (mine) body.underground = false;
  };
}

export function clearPits(ctx: Ctx, pits: OutsidePit[]): () => void {
  if (outside.clear) return outside.clear(pits, 'ground') ?? (() => {});
  const C = carving(pits.flatMap((p) => prisms([p.ring as XZ[], ...((p.holes ?? []) as XZ[][])], p.lo, p.hi)));
  return C ? clearGround(ctx, C) : () => {};
}

export const clearStats = { floors: 0, pits: 0, ms: 0 };

export function clearFloor(ctx: Ctx, l: { plan: Plan; y: number; R: { b: Building } }): () => void {
  const t0 = performance.now(), s = sunkFor(ctx, l.plan, l.R.b, l.y);
  clearStats.ms = Math.max(clearStats.ms, +(performance.now() - t0).toFixed(1));
  if (!s) return () => {};
  clearStats.floors++; clearStats.pits = s.pits.length;
  const end = clearPits(ctx, s.pits), body = (ctx.services.player as unknown as { body?: Walker } | undefined)?.body;
  const back = body && ctx.physics && typeof body.step === 'function' ? passGround(ctx.physics, body, s) : () => {};
  return () => { end(); back(); };
}

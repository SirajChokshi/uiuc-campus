
import type { Building } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { dipped, openTerrain } from '../../player/body.ts';
import { sink, sunk as underfoot } from '../../player/sunk-floor.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { carving, prisms } from '../carve.ts';
import { clearGround } from '../clearing.ts';
import { keepFloor } from '../climb/walkstair-seat.ts';
import { LEAST_CLEAR, LEAST_PITCH } from '../gen/fit-stack-mark.ts';
import { outdoors } from '../gen/shellfit-ceilings.ts';
import { roomIn, type HeroHop, type HeroLevel, type HeroSpec } from '../hero-spec.ts';
import type { Plan } from '../plan.ts';
import { groundSamples } from '../prepare.ts';
import { genLevel, type Fill } from './spec.ts';

const MOST = 2, MOST_UP = 3;
const DEEP = 1.5;

const sunk = new WeakSet<InteriorFloor>();
export const isSunk = (f: InteriorFloor) => sunk.has(f);

export function meetAt(spec: HeroSpec, fill: Fill, level: number): number | undefined {
  const held: HeroLevel[] = spec.levels.filter((l) => genLevel(fill, l.level) === level);
  if (!held.length) return undefined;
  const door = spec.hops.find((k: HeroHop) => k.leave && k.to.level === level && genLevel(fill, k.at.level) === level);
  if (door) {
    const l = held.find((q) => q.level === door.at.level) ?? held[0], r = roomIn(l, door.at.at[0], door.at.at[1], door.at.y);
    return Math.abs(door.at.y - (r?.y ?? l.y)) < 1 ? door.at.y : r?.y ?? l.y;
  }
  return held[0].y;
}

export function seatFill(L: InteriorLayout, b: Building, spec: HeroSpec, fill: Fill, ground: (x: number, z: number) => number, shared = false, generated = false): number {
  const base = Number.isFinite(b.baseY) ? b.baseY : 0, up = L.floors.filter((f) => !f.basement), n = up.length;
  if (!n) return 0;
  const was = up.map((f) => f.y), open = up.map((f) => fill.floors.includes(f.level));
  const fixed = up.map((f, i) => shared && (i === 0 || !open[i] || !!f.openings?.some((o) => o.kind === 'exit')));
  const rise = (a: number, c: number) => { let r = 0; for (let i = a; i < c; i++) r += Math.min(LEAST_PITCH, was[i + 1] - was[i]); return r; };
  const roof = (i: number) => { const lid = up[i].stack?.lid; return lid === undefined ? Infinity : Math.max(was[i], lid - Math.min(up[i].height, LEAST_CLEAR)); };

  const asks: { i: number; y: number }[] = [];
  up.forEach((f, i) => {
    if (fixed[i]) return;
    const y = meetAt(spec, fill, f.level);
    if (y !== undefined && Math.abs(y - base - f.y) <= (i && open[i] ? MOST_UP : MOST)) asks.push({ i, y: y - base });
  });
  up.forEach((f, i) => { if (fixed[i]) keepFloor(f); });
  if (!asks.length) return 0;
  asks.sort((p, q) => +open[q.i] - +open[p.i]);

  let top = -Infinity;
  for (const [x, z] of groundSamples(up[0].rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length).map((r) => r.polygon))) top = Math.max(top, ground(x, z) - base);
  const lowest = Math.min(was[0], top - DEEP);
  const pins = new Map<number, number>();
  const agrees = (i: number, y: number) => [...pins].every(([k, v]) => k === 0 || i === 0 || (k < i ? y - v : v - y) >= rise(Math.min(i, k), Math.max(i, k)) - 0.01);
  for (const { i, y } of asks) if (y >= lowest - 0.01 && y <= roof(i) + 0.01 && agrees(i, y)) pins.set(i, y);
  for (const i of pins.keys()) keepFloor(up[i]);
  if (!pins.size) return 0;

  const above = [...pins.keys()].filter((k) => k > 0).sort((p, q) => p - q), keys = above.length ? above : [0];
  const off = (k: number) => pins.get(k)! - was[k];
  const shift = (i: number) => {
    const a = keys.findLast((k) => k <= i), c = keys.find((k) => k >= i);
    return a === undefined ? off(c!) : c === undefined ? off(a) : a === c ? off(a) : off(a) + ((off(c) - off(a)) * (i - a)) / (c - a);
  };
  const to = was.map((y, i) => (fixed[i] ? y : pins.get(i) ?? Math.max(lowest, y + shift(i))));
  const free = up.map((_, i) => i).filter((i) => i > 0 && !fixed[i]);
  free.forEach((i, m) => { if (m) to[i] = Math.max(to[i], to[free[m - 1]] + rise(free[m - 1], i)); });
  for (let m = free.length - 1; m >= 0; m--) {
    const i = free[m], c = free[m + 1];
    if (to[i] > was[i]) to[i] = Math.min(to[i], roof(i));
    if (c !== undefined) to[i] = Math.min(to[i], Math.max(was[i], to[c] - rise(i, c)));
  }
  if (n > 1 && !fixed[0] && !pins.has(0)) to[0] = Math.min(to[0], Math.max(lowest, to[1] - rise(0, 1)));
  up.forEach((f, i) => {
    const gap = i < n - 1 ? to[i + 1] - to[i] : Infinity, moved = to[i] !== was[i] || (i < n - 1 && to[i + 1] !== was[i + 1]);
    f.y = to[i];
    if (!moved) return;
    if (!generated && i < n - 1 && !f.stack?.fitted && Math.abs(was[i + 1] - was[i] - f.height) < 0.05 && Math.abs(gap - f.height) >= 0.05) f.height -= 0.3;
    const room = Math.min(i < n - 1 && gap >= rise(i, i + 1) - 0.01 ? gap : Infinity, f.stack && to[i] > was[i] ? f.stack.lid - to[i] : Infinity);
    if (f.height > room) f.height = Math.max(LEAST_CLEAR, room);
    if (f.y < top && f.y < was[i] - 0.01) sunk.add(f);
  });
  for (const f of L.floors) if (f.basement) { f.y += to[0] - was[0]; if (f.y < top && to[0] < was[0] - 0.01) sunk.add(f); }
  return to[0] - was[0];
}

export function clearFill(ctx: Ctx, l: { plan: Plan; y: number; off: (() => void)[] }) {
  const { plan, y } = l;
  if (!sunk.has(plan.floor) || !ctx.scene || !ctx.physics) return;
  try {
    const rooms = plan.rooms.filter((r) => r.poly?.[0]?.length > 2 && !outdoors(r.src));
    const C = carving(rooms.flatMap((r) => prisms(plan.frame.polyToWorld(r.poly), y - 3.5, y + Math.max(2.5, r.h) + 0.3, 0.3)));
    if (!C) return;
    const ph = ctx.physics, body = (ctx.services.player as unknown as { body?: { underground: boolean } } | undefined)?.body;
    if (dipped.has(ph) || underfoot(ph)) return;
    const { x0, z0, x1, z1 } = C.all, lift = sink(ph, { x0: x0 - 2, z0: z0 - 2, x1: x1 + 2, z1: z1 + 2, lo: C.lo - 1.5, hi: C.hi });
    openTerrain.add(ph);
    if (body) body.underground = true;
    const end = clearGround(ctx, C);
    l.off.push(() => {
      end(); lift();
      if (underfoot(ph)) return;
      openTerrain.delete(ph);
      if (body) body.underground = false;
    });
  } catch (err) { console.warn('[interiors] could not clear the ground from a filled floor', err); }
}

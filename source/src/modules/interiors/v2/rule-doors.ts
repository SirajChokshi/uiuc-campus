
import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { clamp, inRect, segDist, type Rect } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { HALF, type Cut, type Door, type Plan, type PRoom } from '../plan.ts';
import { cutOf, keepLeaves, onWall, type Leaf } from './doors-leaves.ts';
import type { Pass } from './pass.ts';

const PRIVATE = new Set<Kind>(['clinic', 'restroom', 'bathroom', 'bedroom', 'dorm']);
const NAMED = /\b(exam|examination|treatment|patient|consult(ation|ing)?|operatory|procedure)[ _-]?(room|rm|suite)\b/i;
const SHUT = new Set<Kind>(['stairs', 'elevator', 'reserved']);
const STEPS = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1];

export function isPrivate(r: PRoom | undefined): boolean {
  if (!r || SHUT.has(r.kind)) return false;
  if (PRIVATE.has(r.kind)) return true;
  return !isCirculation(r.kind) && !/storage|mechanical|shop|workshop|garage/.test(r.kind) && NAMED.test(`${r.src.kind ?? ''} ${r.src.name ?? ''}`);
}

export function keepPrivate(p: Plan, out: Map<Door, Leaf[]>, byRoom: Item[][], taken: Leaf[][], stairs: Rect[]) {
  for (const d of p.doors) {
    const w = d.wall;
    if (out.has(d) || d.kind !== 'door' || d.b < 0 || w.left < 0 || w.right < 0) continue;
    const A = p.rooms[d.a], B = p.rooms[d.b];
    if (!A || !B || !(isPrivate(A) || isPrivate(B)) || A.kind === 'elevator' || B.kind === 'elevator') continue;
    const c = cutOf(d);
    if (!c) continue;
    const cw = c.t1 - c.t0, pair = cw >= 1.65, len = pair ? clamp((cw - 0.12) / 2, 0.7, 1.1) : clamp(cw - 0.12, 0.6, 1.1);
    const sides = (isPrivate(A) ? [A, B] : [B, A]).filter((r) => !SHUT.has(r.kind));
    const tries = sides.flatMap((R, i) => places(p, d, c, R, len, i ? 3 : 0, byRoom[R.i], taken[R.i], stairs));
    tries.sort((x, y) => x.cost - y.cost);
    const best = tries[0];
    if (!best) continue;
    const got = [best];
    const twin = pair && !best.hit ? tries.find((t) => t.room === best.room && t.dir !== best.dir && !t.hit && t.full) : undefined;
    if (twin) got.push(twin);
    out.set(d, got.map((t) => t.leaf));
    taken[best.room].push(...got.map((t) => t.leaf));
  }
}

interface Try { leaf: Leaf; room: number; dir: number; cost: number; hit: number; full: boolean }

function places(p: Plan, d: Door, c: Cut, R: PRoom, full: number, bias: number, items: Item[], taken: Leaf[], stairs: Rect[]): Try[] {
  const w = d.wall, cw = c.t1 - c.t0, sg = R.i === w.left ? 1 : -1, h = Math.max(1.2, Math.min(c.y1, R.h) - 0.08);
  const at = (t: number, o: number) => onWall(w, t, sg * (HALF + o));
  const inside = (q: XZ) => p.roomAt(q[0], q[1]) === R.i;
  const reach = cw / 2 + full + 0.5, near = (q: XZ, r: number) => Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) < reach + r;
  const things = items.filter((it) => it.y < h && near([it.x, it.z], Math.max(it.w, it.d)))
    .map((it) => ({ it, co: Math.cos(it.yaw), si: Math.sin(it.yaw), weight: it.solid ? 10 : 4 }));
  const others = R.doors.filter((o) => o !== d && o.kind !== 'window' && near(o.at, o.w / 2 + 1));
  const links = p.links.filter((l) => l.room === R.i && (near(l.at, 1.5) || near(l.spot, 1.5)));
  const mine = taken.filter((l) => near(l.a, l.len));
  const flights = stairs.filter((s) => inRect(s, d.at[0], d.at[1], reach));

  const clash = ([x, z]: XZ, pad: number) => {
    let s = 0;
    for (const { it, co, si, weight } of things) {
      const dx = x - it.x, dz = z - it.z;
      if (Math.abs(dx * co - dz * si) < it.w / 2 + pad && Math.abs(dx * si + dz * co) < it.d / 2 + pad) s += weight;
    }
    for (const o of others) {
      const dx = x - o.at[0], dz = z - o.at[1], into = (dx * o.n[0] + dz * o.n[1]) * (o.a === R.i ? 1 : -1);
      if (into > -0.3 && into < 0.9 && Math.abs(dx * o.n[1] - dz * o.n[0]) < o.w / 2 + 0.05) s += 6;
    }
    if (flights.some((f) => inRect(f, x, z))) s += 20;
    if (links.some((l) => Math.hypot(l.at[0] - x, l.at[1] - z) < 0.8 || Math.hypot(l.spot[0] - x, l.spot[1] - z) < 0.8)) s += 6;
    if (mine.some((l) => segDist(x, z, l.a, l.b).d < 0.15)) s += 10;
    return s;
  };

  const out: Try[] = [];
  const add = (dir: number, len: number, cost: number, t0: number, o0: number, t1: number, o1: number, pad: number) => {
    let hit = 0;
    for (const k of STEPS) {
      const q = at(t0 + (t1 - t0) * k, o0 + (o1 - o0) * k);
      hit += (inside(q) ? 0 : 30) + clash(q, pad);
    }
    const leaf: Leaf = { x: (t0 + t1) / 2, z: sg * (HALF + (o0 + o1) / 2), len, h, turn: Math.atan2(-sg * (o0 - o1), t0 - t1), a: at(t0, o0), b: at(t1, o1) };
    out.push({ leaf, room: R.i, dir, cost: bias + cost + hit, hit, full: len === full });
  };
  const L = R.look, ornate = !!w.gap || !!L?.bays || !!L?.sconce || (!!L?.classic && w.len > 5);
  for (const len of full > 0.75 ? [full, 0.65] : [full]) {
    const short = len === full ? 0 : 6;
    for (const dir of [-1, 1]) {
      const edge = dir < 0 ? c.t0 : c.t1, lean = dir < 0 ? 0 : 0.5;
      const t = edge - dir * 0.06, backed = !inside(at(t + dir * 1.0, len * 0.6));
      add(dir, len, short + lean + (backed ? 0 : isCirculation(R.kind) ? 8 : 2), t, 0, t, len, 0.04);
      const t0 = edge + dir * 0.02, t1 = t0 + dir * len, lo = Math.min(t0, t1), hi = Math.max(t0, t1);
      if (lo >= 0.05 && hi <= w.len - 0.05 && !w.cuts.some((q) => q !== c && q.t0 < hi + 0.05 && q.t1 > lo - 0.05)) add(dir, len, short + lean + (ornate ? 5 : 1), t0, 0.1, t1, 0.1, 0.05);
    }
  }
  return out;
}

export const pass: Pass = {
  people(f) { keepLeaves(f.plan, keepPrivate); },
};

import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorFloor } from '../api.ts';
import { clamp } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, Plan, Wall } from '../plan.ts';
import { noEntry } from '../fix/walls-smooth.ts';
import { sameDoor, type Bench } from './exitseat.ts';

export const SLIDE = 3, DEEP = 4, SQUARE = 0.95;
export const TRUE = 0.04;
export const SLIP = 0.2;
export const LEAST = 1.1;
const EDGE = 0.1, GAP = 0.15;

export interface Aim {
  e: Entrance;
  at: XZ; n: XZ; w: number;
  was: XZ; room: string;
  also: Entrance[];
  free?: boolean;
}

const aims = new WeakMap<InteriorFloor, Aim[]>();
export const setAims = (f: InteriorFloor, list: Aim[]) => { if (list.length) aims.set(f, list); else aims.delete(f); };
export const aimsOf = (f: InteriorFloor) => aims.get(f) ?? [];

export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
export const onWall = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
export const inward = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);
export const outer = (w: Wall) => (w.left < 0) !== (w.right < 0);

export function local(p: Plan, a: Pick<Aim, 'at' | 'n'>): { at: XZ; n: XZ } {
  const at = p.frame.toLocal(a.at[0], a.at[1]), tip = p.frame.toLocal(a.at[0] + a.n[0], a.at[1] + a.n[1]);
  return { at, n: [tip[0] - at[0], tip[1] - at[1]] };
}
export const aimOf = (e: Entrance): { at: XZ; n: XZ } => { const [x, z] = yawForward(e.yaw); return { at: [e.at[0] - x * 0.5, e.at[1] - z * 0.5], n: [-x, -z] }; };

export const sideOf = (d: { at: XZ; n: XZ }, at: XZ) => (at[0] - d.at[0]) * d.n[1] - (at[1] - d.at[1]) * d.n[0];
export const deepOf = (d: { at: XZ; n: XZ }, at: XZ) => -((at[0] - d.at[0]) * d.n[0] + (at[1] - d.at[1]) * d.n[1]);
export const pairs = (d: { at: XZ; n: XZ }, a: { at: XZ; n: XZ }) => d.n[0] * a.n[0] + d.n[1] * a.n[1] >= SQUARE && Math.abs(deepOf(d, a.at)) <= DEEP && Math.abs(sideOf(d, a.at)) <= SLIDE;

export const widthFor = (w: number, out: number) => clamp(Math.min(w, Math.max(out, 1.3)), LEAST, 3);

export function fit(len: number, t: number, want: number, least: number, taken: [number, number][] = []): { t: number; w: number } | null {
  const edge = len >= least + 2 * EDGE ? EDGE : 0.04;
  let lo = edge, hi = len - edge;
  for (const [a, b] of taken) { if (b <= t) lo = Math.max(lo, b + GAP); else if (a >= t) hi = Math.min(hi, a - GAP); else return null; }
  least = Math.min(least, want);
  if (hi - lo < least - 1e-6) return null;
  const c = clamp(t, lo + least / 2, Math.max(lo + least / 2, hi - least / 2));
  if (Math.abs(c - t) > SLIP) return null;
  return { t: c, w: Math.max(least, Math.min(want, 2 * Math.min(c - lo, hi - c))) };
}

export function stepsIn(p: Plan, i: number, at: XZ, n: XZ, depth = 1.3) {
  const hall = isCirculation(p.rooms[i].kind);
  for (let k = 0.5; k <= depth; k += 0.4) for (const o of [-0.4, 0, 0.4]) {
    const q = p.roomAt(at[0] + n[0] * k + n[1] * o, at[1] + n[1] * k - n[0] * o);
    if (q !== i && !(q >= 0 && hall && isCirculation(p.rooms[q].kind))) return false;
  }
  return true;
}

export function slideExits(p: Plan, bench: () => Bench) {
  const list = aims.get(p.floor);
  if (!list) return;
  try { slide(p, list, bench()); } catch (err) { console.warn('[interiors] could not line up exits', err); }
}

function slide(p: Plan, list: Aim[], { bound, given }: Bench) {
  const F = p.frame, exits = p.doors.filter((d) => d.kind === 'exit'), done = new Set<Door>();
  const world = new Map(exits.map((d) => [d, F.toWorld(d.at[0], d.at[1])]));
  const nearest = (at: XZ) => given.reduce<Entrance | undefined>((m, e) => (!m || gap(e.at, at) < gap(m.at, at) ? e : m), undefined);
  const users = (d: Door): Entrance[] => {
    const tie = bound.get(d);
    if (tie) return tie;
    const w = world.get(d)!, e = nearest(w);
    return e && gap(e.at, w) < 25 ? [e] : [];
  };
  const before = new Map(exits.map((d) => [d, users(d)]));
  let moved = false;
  for (const a of list) {
    const L = local(p, a), was = F.toLocal(a.was[0], a.was[1]);
    const mine = exits.filter((d) => !done.has(d) && p.rooms[d.a].src.id === a.room && pairs(d, L));
    const d = mine.sort((m, n) => gap(m.at, was) - gap(n.at, was))[0];
    if (!d) continue;
    done.add(d);
    const users0 = before.get(d)!, e = given.find((q) => sameDoor(q, a.e)) ?? a.e;
    const tie = () => {
      if (users0[0] && sameDoor(users0[0], e) && a.also.every((o) => users0.some((u) => sameDoor(u, o)))) return;
      bound.set(d, [e, ...[...users0, ...a.also.map((o) => given.find((q) => sameDoor(q, o)) ?? o)].filter((o, i, l) => !sameDoor(o, e) && l.findIndex((q) => sameDoor(q, o)) === i)]);
    };
    if (Math.abs(sideOf(d, L.at)) < TRUE) { if (a.free) tie(); continue; }
    const want = widthFor(d.w, a.w), least = Math.min(want, Math.max(LEAST, Math.min(a.w, 1.6) * 0.8));
    const walls = a.free ? [d.wall, ...p.walls.filter((w) => w !== d.wall && outer(w) && Math.max(w.left, w.right) === d.a)] : [d.wall];
    for (const w of walls) {
      if (w.gap || noEntry(p, w)) continue;
      const n = inward(w), t = along(w, L.at);
      if (!pairs({ at: onWall(w, t), n }, L) || t < -SLIP || t > w.len + SLIP) continue;
      const old = w === d.wall ? w.cuts.find((c) => c.kind === 'exit' && Math.abs((c.t0 + c.t1) / 2 - along(w, d.at)) < 0.02) : undefined;
      if (w === d.wall && !old) continue;
      const f = fit(w.len, t, want, least, w.cuts.filter((c) => c !== old && c.kind !== 'window').map((c) => [c.t0, c.t1]));
      if (!f) continue;
      const at = onWall(w, f.t);
      if (!stepsIn(p, d.a, at, n) && (w !== d.wall || stepsIn(p, d.a, d.at, d.n))) continue;
      const t0 = f.t - f.w / 2, t1 = f.t + f.w / 2;
      if (old) { old.t0 = t0; old.t1 = t1; } else {
        const s = along(d.wall, d.at);
        d.wall.cuts = d.wall.cuts.filter((c) => c.kind !== 'exit' || Math.abs((c.t0 + c.t1) / 2 - s) > 0.02);
        w.cuts.push({ t0, t1, y0: 0, y1: d.h, kind: 'exit' });
        d.wall = w; d.n = n;
      }
      d.at = at; d.w = f.w;
      tie(); moved = true;
      break;
    }
  }
  if (moved) for (const d of exits) {
    const u = before.get(d)![0];
    if (!u || bound.has(d)) continue;
    const w = F.toWorld(d.at[0], d.at[1]);
    if (nearest(w) !== u) bound.set(d, [u]);
  }
}

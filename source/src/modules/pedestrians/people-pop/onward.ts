import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Actor } from '../actors/api.ts';

export interface Spots { nearby(p: XZ, min: number, max: number, yaw?: number): XZ }
export interface Ground extends Spots {
  onRoadway(p: XZ): boolean;
  clearLine(a: XZ, b: XZ): boolean;
  fenced?(a: XZ, b: XZ): boolean;
}

const TURNS = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5, Math.PI];
const LENGTHS: [number, number][] = [[14, 26], [7, 12]], SWINGS = [0, 1.6, -1.6, Math.PI];
const PAUSE = 0.6, AGAIN = 3;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function heading(from: XZ, player: XZ, yaw?: number, n = 0) {
  const d = gap(from, player);
  let [x, z] = d > 0.5 ? [(from[0] - player[0]) / d, (from[1] - player[1]) / d] : [0, 0];
  if (yaw !== undefined) { const [fx, fz] = yawForward(yaw); x += fx * 0.6; z += fz * 0.6; }
  return (Math.hypot(x, z) > 0.1 ? yawFromDir(x, z) : 0) + ((n % 5) - 2) * 0.15;
}

export function straightLeg(g: Ground, from: XZ, yaw: number, n = 0): XZ | null {
  const side = n % 2 ? -1 : 1, onRoad = g.onRoadway(from);
  let across: XZ | null = null;
  for (const [lo, hi] of LENGTHS) for (const t of SWINGS) {
    const to = g.nearby(from, lo, hi, yaw + t * side);
    if (gap(from, to) < 5 || g.onRoadway(to) || !g.clearLine(from, to) || g.fenced?.(from, to)) continue;
    if (onRoad || !g.onRoadway([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])) return to;
    across ??= to;
  }
  return across;
}

export function routedLeg(g: Spots | null, from: XZ, yaw: number, n = 0): XZ {
  const turn = yaw + TURNS[n % TURNS.length];
  if (g) return g.nearby(from, 25, 45, turn);
  const [fx, fz] = yawForward(turn), len = n % 2 ? 30 : 50;
  return [from[0] + fx * len, from[1] + fz * len];
}

export class Onward {
  private wait: number;
  private legs = 0;
  private missed = 0;
  private set: XZ | null = null;

  constructor(wait = PAUSE) { this.wait = wait; }

  tick(dt: number, moving: boolean, at: XZ, next: (tries: number, legs: number) => XZ | null, go: (to: XZ) => void) {
    if (moving) { this.wait = PAUSE; return false; }
    if ((this.wait -= dt) > 0) return false;
    this.missed = this.set && gap(this.set, at) < 2 ? this.missed + 1 : 0;
    this.set = [at[0], at[1]];
    const to = next(this.missed, this.legs++);
    this.wait = to && this.missed < 3 ? PAUSE : AGAIN;
    if (!to) return false;
    go(to);
    return true;
  }
}

const kept = new WeakMap<object, Onward>();
export function onwardOf(who: object) {
  let o = kept.get(who);
  if (!o) kept.set(who, (o = new Onward()));
  return o;
}

export function keepWalking(a: Actor, dt: number, player: XZ | { x: number; z: number }, speed: number, g: Spots | null = null) {
  if (a.vehicle || (a.state !== undefined && a.state !== 'idle' && a.state !== 'walk')) return;
  const at: XZ = [a.position.x, a.position.z], me: XZ = Array.isArray(player) ? player : [player.x, player.z];
  onwardOf(a).tick(dt, a.state === 'walk', at,
    (tries, legs) => routedLeg(g, at, heading(at, me, a.yaw, legs), tries),
    (to) => { void a.walkTo(to, { speed }); });
}

interface Walker { p: XZ; yaw: number; moving: boolean; walk(goal: () => XZ, speed: number): void; after(t: number, fn: () => void): void }
export function wanderOff(f: Walker, g: Ground, from: { x: number; z: number }, speed: number, setOff?: () => void, spread = 0) {
  const o = new Onward(0);
  let begun = false;
  const step = () => {
    o.tick(0.5, f.moving, f.p,
      (tries, legs) => straightLeg(g, f.p, heading(f.p, [from.x, from.z], begun ? f.yaw : undefined, legs + tries + spread) + (begun ? 0 : ((spread % 5) - 2) * 0.4), legs + tries + spread),
      (to) => { f.walk(() => to, speed); setOff?.(); begun = true; });
    f.after(0.5, step);
  };
  step();
}

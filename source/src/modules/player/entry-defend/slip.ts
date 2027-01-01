import type { V3 } from '../../../core/physics.ts';
import type { BrawlMove, BrawlPose } from '../../characters/api.ts';
import type { Puppet, Slip } from '../brawl/api.ts';
import { clamp, type Move } from '../melee/rules.ts';
import type { Carried } from './recorded.ts';

export interface Guarded extends Puppet {
  readonly off?: number;
  steady?(): boolean;
  readonly posed?: boolean;
  slip(way: Slip, far?: number, by?: number, duck?: boolean): boolean;
}

export const BEHIND = 1.3;

export const slipWay = (m: Move): Slip => (Math.abs(m.across) < 0.3 ? 'back' : m.across > 0 ? 'left' : 'right');

export const slipFar = (way: Slip, heavy = false) => (way === 'back' ? 0.42 : 0.5) + (heavy ? 0.1 : 0);

export interface SlipPlan { way: Slip; x: number; z: number; far: number; over: number; hold: number; move: BrawlMove }

export function planSlip(way: Slip, far: number, by: number | undefined, fx: number, fz: number, room: (x: number, z: number, len: number) => number, pose: BrawlPose | null, duck = false): SlipPlan | null {
  const vec = (w: Slip): [number, number] => (w === 'back' ? [-fx, -fz] : w === 'right' ? [-fz, fx] : [fz, -fx]);
  const ways: Slip[] = by === undefined ? [way, 'left', 'right', 'back'] : way === 'back' ? ['back', 'left', 'right'] : [way, 'back'];
  for (const w of ways) {
    let [x, z] = vec(w);
    const len = by !== undefined && w !== way ? slipFar(w, far > slipFar(way) + 0.01) : far;
    if (by !== undefined && w !== 'back') { const n = Math.hypot(1, 0.3); x = (x - fx * 0.3) / n; z = (z - fz * 0.3) / n; }
    const free = room(x, z, len + 0.35), go = free >= len + 0.34 ? len : by === undefined ? 0 : free - 0.35;
    if (go < Math.min(len, 0.34) || go <= 0) continue;
    const lead = clamp(by ?? 0.2, 0.1, 0.4), take = w === 'back' ? undefined : duck && pose?.has?.('duck') ? 'duck' : `slip_${w}`;
    const own = !!take && !!pose?.has?.(take);
    const over = lead + 0.06;
    const move: Carried = { clip: `dodge_${w}`, seconds: lead + 0.26, impact: lead, ...(own ? { take, glide: { far: go, over } } : {}) };
    return { way: w, x, z, far: go, over, hold: lead + 0.1, move };
  }
  return null;
}

interface Swing { m: Move; t: number; impact: number; yaw: number; space: number; mark: { x: number; z: number } | null; lunge?: number; lag?: number }

export class Whiff {
  private of: Swing | null = null;
  private x = 0; private z = 0; private ax = 0; private az = 0;
  private sx = 0; private sz = 0; private carry = 0;

  began(a: Swing, aim: V3, dx: number, dz: number) {
    if (!a.mark) return;
    this.of = a; this.x = a.mark.x; this.z = a.mark.z;
    this.sx = -dx; this.sz = -dz;
    this.ax = aim.x - dx * 0.06; this.az = aim.z - dz * 0.06;
  }

  aim(a: Swing, aim: V3) {
    if (this.of !== a) return;
    const past = clamp((a.t - a.impact) / 0.15, 0, 1) * 0.12;
    aim.x = this.ax + this.sx * past; aim.z = this.az + this.sz * past;
  }

  missed(a: Swing, pose: BrawlPose | null) {
    a.lag = a.m.heavy ? 0.3 : 0.2; a.lunge = undefined;
    this.carry = a.m.heavy ? 0.22 : 0.12;
    if (this.of === a && pose?.has?.('whiff')) pose.play({ clip: a.m.clip, take: 'whiff', seconds: 0.55, impact: 0.02 });
  }

  drive(a: Swing & { struck: boolean }, at: V3, v: V3, dt: number) {
    if (this.of !== a) return false;
    if (a.struck) {
      const u = (a.t - a.impact) / 0.25, s = u < 1 ? ((2 * this.carry) / 0.25) * (1 - u) : 0;
      v.x = -Math.sin(a.yaw) * s; v.z = -Math.cos(a.yaw) * s;
      return true;
    }
    const dx = this.x - at.x, dz = this.z - at.z, d = Math.hypot(dx, dz) || 1, gap = d - a.space, left = Math.max(a.impact - a.t, 0);
    const sp = left <= 0 ? 0 : gap > 0 ? Math.min(11, gap / Math.max(left - 0.02, dt)) : Math.max(-1.5, gap * 5);
    v.x = (dx / d) * sp; v.z = (dz / d) * sp;
    return true;
  }
}

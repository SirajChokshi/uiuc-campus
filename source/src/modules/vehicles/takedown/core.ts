import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Flank, HitKind, Spot3, Takedown, TakedownCause, TakedownOpts, TakedownState } from './api.ts';

export interface Body { v: Vehicle; x: number; z: number; fx: number; fz: number; hw: number; hl: number; vx: number; vz: number; speed: number }

export interface Contact {
  by: Vehicle;
  kind: HitKind;
  speed: number;
  along: number; across: number;
  flank: Flank;
  at: Spot3;
  nx: number; nz: number;
}

export interface Bout {
  ctx: Ctx;
  target: Vehicle;
  opts: TakedownOpts;
  handle: Takedown;
  me: Body;
  foes: Body[];
  t: number;
  integrity: number;
  state: TakedownState;
  cause: TakedownCause | null;
  seized: boolean;
  left: number;
  pace: number;
  hold: number;
  holdKind: 'pin' | 'box' | null;
  pitReady: { by: Vehicle; flank: Flank } | null;
  mem: Record<string, any>;
  hurt(amount: number, by?: Vehicle | null): void;
  finish(cause: TakedownCause, by?: Vehicle | null): void;
  seize(): void;
  resume(): void;
  strike(c: Contact, damage: number): void;
  base(by?: Vehicle | null): { takedown: Takedown; target: Vehicle; by: Vehicle | null; tag: string };
}

export interface Part {
  begin?(b: Bout): void;
  contact?(b: Bout, c: Contact): boolean | void;
  tick?(b: Bout, dt: number): void;
  hurt?(b: Bout, amount: number, c?: Contact): void;
  finish?(b: Bout, cause: TakedownCause): void;
  end?(b: Bout): void;
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const live = (v: Vehicle) => (v.body?.isValid() && v.body.isDynamic() ? v.body : null);

export function bodyOf(v: Vehicle, out?: Body): Body {
  const o = out ?? ({} as Body), rb = live(v), u = rb?.linvel(), p = rb ? rb.translation() : v.position;
  o.v = v; o.x = p.x; o.z = p.z; o.fx = -Math.sin(v.yaw); o.fz = -Math.cos(v.yaw);
  o.hw = v.size.x / 2; o.hl = v.size.z / 2;
  o.vx = u ? u.x : o.fx * v.speed; o.vz = u ? u.z : o.fz * v.speed;
  o.speed = Math.hypot(o.vx, o.vz);
  return o;
}

export function gapBetween(a: Body, b: Body) {
  const dx = b.x - a.x, dz = b.z - a.z;
  let gap = -Infinity, nx = 1, nz = 0;
  for (let i = 0; i < 4; i++) {
    const s = i < 2 ? a : b, ax = i % 2 ? -s.fz : s.fx, az = i % 2 ? s.fx : s.fz;
    const reach = (q: Body) => Math.abs(ax * q.fx + az * q.fz) * q.hl + Math.abs(az * q.fx - ax * q.fz) * q.hw;
    const d = dx * ax + dz * az, g = Math.abs(d) - reach(a) - reach(b);
    if (g > gap) { gap = g; const k = d < 0 ? -1 : 1; nx = ax * k; nz = az * k; }
  }
  return { gap, nx, nz };
}

export function relative(t: Body, o: { x: number; z: number }) {
  const dx = o.x - t.x, dz = o.z - t.z;
  return { along: (dx * t.fx + dz * t.fz) / t.hl, across: (dz * t.fx - dx * t.fz) / t.hw };
}

import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { watched } from '../entry-cast/view.ts';
import type { PackHost } from '../packs.ts';
import { enrolled, roster } from '../play-real/jobs/enrol.ts';
import type { Sites } from '../sites.ts';

export const xz = (o: { position: { x: number; z: number } }): XZ => [o.position.x, o.position.z];
export const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
export const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const valid = (p: XZ | null | undefined): p is XZ => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export function attempt<T>(f: () => T, or: T): T {
  try { return f(); } catch (e) { console.warn('[cabby] riders', e); return or; }
}

export function after(p: Promise<boolean> | undefined, f: (ok: boolean) => void) {
  if (!p?.then) { f(false); return; }
  p.then((ok) => attempt(() => f(!!ok), undefined), () => attempt(() => f(false), undefined));
}

export function frame(v: Pick<Vehicle, 'position' | 'yaw'>, x: number, z: number) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = x - v.position.x, dz = z - v.position.z;
  return { r: dx * c - dz * s, b: dx * s + dz * c };
}
export function beside(v: Pick<Vehicle, 'position' | 'yaw'>, r: number, b: number): XZ {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return [v.position.x + r * c + b * s, v.position.z - r * s + b * c];
}

export const twoWheels = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

export class World {
  readonly host: PackHost;
  readonly ctx: Ctx;
  constructor(host: PackHost) { this.host = host; this.ctx = host.ctx; }

  get S() { return this.ctx.services; }
  get sites(): Sites | undefined { const s = this.host.sites; return s && typeof s.blocked === 'function' ? s : undefined; }

  here(): XZ {
    const h = this.host.here;
    if (valid(h)) return h;
    const p = this.S.player?.position;
    return p ? [p.x, p.z] : [0, 0];
  }
  car(): Vehicle | null {
    const v = this.host.car !== undefined ? this.host.car : this.S.player?.vehicle ?? null;
    return v && !twoWheels(v) ? v : null;
  }
  driverless(v: Vehicle) {
    if (v.driver === 'none') return true;
    return v.driver === 'player' && this.S.player?.boarding === 'exit';
  }
  exists(v: Vehicle | null | undefined): v is Vehicle {
    if (!v?.position) return false;
    const all = this.S.vehicles?.all;
    return !all || all.includes(v);
  }
  usable(v: Vehicle | null | undefined): v is Vehicle {
    return this.exists(v) && !twoWheels(v) && !(v.health <= 0) && this.S.vehicles?.status?.(v)?.drivable !== false;
  }
  ground(p: XZ, near?: number): number {
    const y = attempt(() => this.S.world?.groundY?.(p[0], p[1], near) ?? this.host.ground?.(p)?.y ?? this.ctx.geo?.height?.(p[0], p[1]) ?? 0, 0);
    return Number.isFinite(y) ? y : near ?? 0;
  }
  seen(p: V3, far = 90) { return watched(this.ctx, p, far); }

  anim(want: Anim, or: Anim): Anim {
    if (want === or) return want;
    const c = this.S.characters;
    return c?.clipInfo?.(want) ? want : or;
  }
  length(a: Anim, or: number, most = 2.2) {
    const i = this.S.characters?.clipInfo?.(a);
    return i && !i.loop && i.duration > 0 ? clamp(i.duration, 0.8, most) : or;
  }
  sound(name: string, v: Vehicle, volume = 0.7) {
    const a = this.S.audio;
    if (!a?.play) return;
    if (v === this.car()) a.play(name, { volume });
    else a.play(name, { volume, at: { x: v.position.x, y: v.position.y + 1, z: v.position.z } });
  }
}

export function reeling(a: Actor) {
  const p = enrolled(a);
  if (p?.alive) return p.seized ? !p.yielding : !!p.hurt;
  return a.state === 'hurt' || a.state === 'down';
}


type Job = (dt: number) => boolean;
const clocks = new WeakMap<object, { jobs: Set<Job>; on: boolean }>();

export function watchOver(ctx: Ctx, job: Job): boolean {
  const r = roster(ctx);
  if (!r || (r.real as { live?: boolean }).live !== true) return false;
  let c = clocks.get(r);
  if (!c) clocks.set(r, (c = { jobs: new Set(), on: false }));
  const k = c;
  k.jobs.add(job);
  if (!k.on) {
    k.on = true;
    queueMicrotask(() => r.during((dt) => {
      for (const j of k.jobs) if (!attempt(() => j(dt), false)) k.jobs.delete(j);
      k.on = k.jobs.size > 0;
      return k.on;
    }));
  }
  return true;
}

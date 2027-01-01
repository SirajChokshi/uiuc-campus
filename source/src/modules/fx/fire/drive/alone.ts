import { Group } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import { Lamps } from '../../driving/lamps.ts';
import type { Pool, Wind } from '../../pool.ts';
import { fireOf, provideFire } from '../api.ts';
import { SharedFire, type FireHost } from '../index.ts';

interface Alone {
  soft: Pool;
  spawned: { fire: number; smoke: number };
  density: number;
  dark: number;
  shared: SharedFire | null;
  floorAt: (x: number, y: number, z: number) => number;
}

class FollowedPool {
  private pool: Pool;
  private step: Pool['step'];
  private clear: Pool['clear'];
  constructor(pool: Pool, step: (dt: number, w: Wind) => void, clear: () => void) {
    this.pool = pool;
    this.step = pool.step; this.clear = pool.clear;
    pool.step = (dt, w) => { this.step.call(pool, dt, w); step(dt, w); };
    pool.clear = () => { this.clear.call(pool); clear(); };
  }
  release() { this.pool.step = this.step; this.pool.clear = this.clear; }
}

function guarded(host: FireHost): FireHost {
  const cam = host.ctx.camera as { projectionMatrix?: unknown } | undefined;
  if (!cam || cam.projectionMatrix) return host;
  const ctx = Object.create(host.ctx, { camera: { value: undefined } }) as Ctx;
  return Object.create(host, { ctx: { value: ctx } }) as FireHost;
}

export class LoneFire {
  readonly shared: SharedFire;
  private followed: FollowedPool | null = null;
  private ctx: Ctx;
  private cam: V3 | null = null;
  private wind: Wind | null = null;
  private clock = { time: 0 };

  constructor(fx: Alone, host: FireHost | null) {
    const quality = fx.density < 0.5 ? 'low' : fx.density < 0.9 ? 'medium' : fx.density > 1.1 ? 'ultra' : 'high';
    const clock = this.clock;
    const h: FireHost = host ? guarded(host) : {
      ctx: { config: { quality }, services: {}, get time() { return clock.time; } } as unknown as Ctx,
      cam: (this.cam = { x: 0, y: 0, z: 0 }), wind: (this.wind = { x: 0, z: 0 }), dark: fx.dark, rain: 0, indoors: false,
      fire: { x: 0, y: 0, z: 0, d: 0, power: 0, hold: 0 }, emitters: [], lamps: new Lamps(), fx,
      floor: (x, y, z) => fx.floorAt(x, y, z),
    };
    this.ctx = host?.ctx ?? h.ctx;
    const had = fireOf(this.ctx);
    this.shared = new SharedFire(h, new Group());
    provideFire(this.ctx, had ?? this.shared.service);
    if (host) return;
    const emit = this.shared.emit.bind(this.shared), cam = this.cam!;
    this.shared.emit = (kind, at, o) => { cam.x = at.x; cam.y = at.y; cam.z = at.z; emit(kind, at, o); };
    this.followed = new FollowedPool(fx.soft, (dt, w) => {
      clock.time += dt;
      this.wind!.x = w.x; this.wind!.z = w.z;
      this.step(dt);
    }, () => this.shared.clear());
  }

  step(dt: number) { this.shared.step(dt); this.shared.sync(); }

  clear(next: SharedFire) {
    this.followed?.release();
    this.followed = null;
    this.shared.clear();
    if (fireOf(this.ctx) === this.shared.service) provideFire(this.ctx, next.service);
  }
}

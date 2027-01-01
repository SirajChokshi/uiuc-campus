
import { Frustum, Matrix4, Sphere, type Object3D, type Vector3 } from 'three/webgpu';
import { PROPS, roomsIn } from '../core/intrusion.ts';
import type { Physics, RAPIER } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import { vacancyOf } from '../core/vacancy.ts';
import type { Vehicle } from '../modules/vehicles/api.ts';
import { cut, type Any } from './api.ts';
import { Knocks } from './things-knock.ts';
import { Scatter, type Item } from './things-scatter.ts';

export interface Carried { view?: Object3D; restore(): void }
export interface Host {
  physics: Physics;
  vehicles(): readonly Vehicle[];
  eye(): { x: number; z: number };
  groundY(x: number, z: number, y: number): number;
  sound(name: string, at: Vector3, volume: number): void;
  shake(v: Vehicle, amount: number): void;
  seen(x: number, y: number, z: number): boolean;
  drawn(key: string): string | undefined;
  carry(key: string, x: number, y: number, z: number, yaw: number): Carried | null;
  colliders(id: string): RAPIER.Collider[];
}

export function looseHost(ctx: Ctx, find: (id: string) => RAPIER.Collider[]): Host {
  const S = ctx.services as Any, frustum = new Frustum(), clip = new Matrix4(), ball = new Sphere(undefined, 2);
  const engine = () => { const E = cut.engine as Any; return E?.hiding && E.carry ? E : null; };
  const drawn = (key: string) => {
    const H = engine()?.hiding;
    if (!H) return undefined;
    return H.has(key) && !H.gone?.(key) ? key : undefined;
  };
  return {
    physics: ctx.physics,
    vehicles: () => S.vehicles?.all ?? [],
    eye: () => S.player?.position ?? ctx.chunks.focus,
    groundY: (x, z, y) => S.world?.groundY(x, z, y) ?? ctx.geo.height(x, z),
    sound: (name, at, volume) => S.audio?.play(name, { at: { x: at.x, y: at.y, z: at.z }, volume }),
    shake: (v, k) => { if (v.driver === 'player') S.player?.shake(k); },
    seen(x, y, z) {
      const cam = ctx.camera;
      cam.updateMatrixWorld();
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
      ball.center.set(x, y, z);
      return frustum.intersectsSphere(ball);
    },
    drawn,
    carry(key, x, y, z, yaw) {
      const k = drawn(key);
      return k === undefined ? null : engine().carry(k, { x, y, z, yaw }) ?? null;
    },
    colliders: find,
  };
}

export class Loose {
  private ctx: Ctx;
  private host: Host;
  private knocks: Knocks;
  private scatter: Scatter;
  private at = { x: Infinity, z: Infinity };
  private since = 0;
  readonly stats = { knocked: 0, down: 0 };

  constructor(ctx: Ctx, find: (id: string) => RAPIER.Collider[]) {
    this.ctx = ctx;
    const S = ctx.services as Any;
    this.host = looseHost(ctx, find);
    this.knocks = new Knocks(this.host, (o) => { const b = S.signage?.get(o.id)?.buildingId; return !b || !S.buildings?.isHidden?.(b); });
    this.scatter = new Scatter(this.host);
  }

  update(dt: number) {
    if (!(cut.engine as Any)?.hiding) return;
    const { x, z } = this.host.eye(), S = this.ctx.services as Any;
    this.since += dt;
    if (this.since > 2 || !(Math.hypot(x - this.at.x, z - this.at.z) < 12)) {
      this.since = 0; this.at.x = x; this.at.z = z;
      const near = (o: { x: number; z: number }) => Math.abs(o.x - x) < 75 && Math.abs(o.z - z) < 75;
      const free = vacancyOf(this.ctx).now, rooms = roomsIn(free);
      this.knocks.around((S.signage?.loose?.(x, z, 90) ?? []).filter(near));
      this.scatter.around((S.streetlife?.loose?.(x, z, 90) ?? []).filter((o: Item) => near(o) && !S.heroes?.cuts?.(o.x, o.y + 0.3, o.z)
        && !(free && (free.holds(o.x, o.y, o.z, o.h) || rooms?.intrudes(PROPS, o.x, o.y, o.z, o.w, Math.max(0.5, o.h), o.d, o.yaw)))));
    }
    this.scatter.step(dt, x, z);
    this.stats.knocked = this.knocks.knocked + this.scatter.knocked;
    this.stats.down = this.knocks.count + this.scatter.count;
  }
}

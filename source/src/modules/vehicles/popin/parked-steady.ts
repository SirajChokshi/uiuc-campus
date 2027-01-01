
import * as THREE from 'three/webgpu';

const CLOSE = 0.6;
const FURTHEST = 30;
const PASSING = 4, PULLED_UP = 2.5;
const REST = 1;

export interface Standing {
  object: THREE.Object3D; spec: { l: number; h: number; two?: unknown };
  model: { lods: readonly unknown[]; dense?: { near: number } };
  driver: string; speed: number; trailer?: unknown; flap?: number; leaves?: { active: boolean } | null;
}
interface Short { parts: unknown; at: number; held: boolean }

const ball = new THREE.Sphere();

const stands = (v: Standing) => v.driver === 'none' && Math.abs(v.speed) < 0.5 && !v.spec.two && !v.trailer && !((v.flap ?? 0) > 0) && !v.leaves?.active;

export class SteadyParked {
  readonly stats = { held: 0 };
  private short = new WeakMap<object, Short>();
  private frame = 0;
  private view: THREE.Frustum | null = null;
  private riding: object | null = null;
  private passing = false;
  private still = 0;
  private reach = 0;
  private car: Standing | null = null;
  private dist = 0;
  private fine = 0;

  begin(riding: { speed: number } | null | undefined, view: THREE.Frustum, dt: number, reach = 0) {
    this.reach = reach; this.car = null;
    this.frame++; this.view = view; this.riding = riding ?? null;
    const sp = riding ? Math.abs(riding.speed) || 0 : 0;
    if (sp >= PASSING) { this.passing = true; this.still = 0; }
    else if (this.passing) {
      this.still = sp < PULLED_UP ? this.still + dt : 0;
      if (!riding || this.still >= REST) this.passing = false;
    }
  }

  at(v: Standing, dist: number, scale: number) {
    if (!this.passing) return;
    this.car = v; this.dist = dist; this.fine = this.reach * scale * (v.model.dense?.near ?? 1);
  }

  end() { this.car = null; }

  next(lods: readonly unknown[], due: number): number {
    const v = this.car;
    if (!v) return due;
    this.car = null;
    return v.model.lods === lods ? this.pick(v, lods, due, this.dist, this.fine) : due;
  }

  pick(v: Standing, lods: readonly unknown[], due: number, dist: number, fine: number): number {
    if (!this.passing || due > 1 || dist >= fine || v === this.riding) return due;
    const s = this.short.get(v);
    if (due === 1) {
      if (s) { s.parts = lods[1]; s.at = this.frame; s.held = false; }
      else this.short.set(v, { parts: lods[1], at: this.frame, held: false });
      return 1;
    }
    if (!s || this.frame - s.at !== 1 || s.parts !== lods[1]) return 0;
    if ((!s.held && dist >= Math.min(FURTHEST, fine * CLOSE)) || !stands(v) || !this.sees(v)) { s.at = -1; return 0; }
    if (!s.held) { s.held = true; this.stats.held++; }
    s.at = this.frame;
    return 1;
  }

  private sees(v: Standing) {
    ball.center.copy(v.object.position); ball.center.y += v.spec.h / 2; ball.radius = v.spec.l * 0.55 + 0.5;
    return this.view!.intersectsSphere(ball);
  }
}

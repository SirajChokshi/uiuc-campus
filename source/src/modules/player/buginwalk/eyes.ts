
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { WALK } from '../feel/drive.ts';
import { OutdoorEyes } from '../firstperson/move.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const BACK = WALK, BACK_HURRY = 1.95;
const FROM = 1.75, FULL = 2.3;

const fightOf = (p: object | undefined) => (p as { melee?: { hostile: readonly unknown[]; target: unknown } } | undefined)?.melee;

interface Wish { x: number; z: number; speed: number }

export function eyesPace(pace: number, off: number) {
  if (pace <= BACK || off <= FROM) return pace;
  const back = BACK + (BACK_HURRY - BACK) * ease(4.4, 5, pace);
  return pace + (back - pace) * ease(FROM, FULL, off);
}

export class EyesWalk {
  on = false;
  private view = 0;
  private course = 0;
  private ctx: Ctx;
  private still: Wish = { x: 0, z: 0, speed: 0 };

  private out: OutdoorEyes | null = null;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  pace(free: boolean, view: number, w: Wish, pace: number, gait?: { squared: boolean }) {
    this.on = free; this.view = view;
    if (gait) gait.squared = free;
    const out = (this.out ??= OutdoorEyes.of(this.ctx, this.ctx.services.player))?.pace(free, view, w, pace);
    if (out != null) return out;
    if (!free || w.speed <= 0) return pace;
    this.course = yawFromDir(w.x, w.z);
    const S = this.ctx.services;
    if (fightOf(S.player)?.hostile.length || (S.police?.level ?? 0) > 0 || S.activities?.objective?.timeLeft !== undefined) return pace;
    const off = Math.abs(wrapAngle(this.course - view));
    if (off <= FROM) return pace;
    const cap = eyesPace(Math.max(pace, w.speed), off);
    w.speed = Math.min(w.speed, cap);
    return Math.min(pace, cap);
  }

  blow(x: number, z: number, speed: number): [number, number, number] {
    if (!this.on || speed <= 0 || fightOf(this.ctx.services.player)?.hostile.length) return [x, z, speed];
    const [fx, fz] = yawForward(this.view);
    return [fx, fz, speed];
  }

  bearing(yaw: number, going: boolean) { return this.on && going ? this.course : yaw; }

  face<B>(J: { face(yaw: number, b: B, w: Wish, aim: number | null, dt: number): number | null; carrySpin(rate: number): void }, yaw: number, b: B, w: Wish, aim: number | null, dt: number) {
    if (!this.on) return J.face(yaw, b, w, aim, dt);
    J.face(yaw, b, this.still, null, dt); J.carrySpin(0);
    const d = wrapAngle(this.view - yaw), most = 30 * dt;
    return Math.abs(d) <= most ? wrapAngle(this.view) : wrapAngle(yaw + Math.sign(d) * most);
  }
}

export const BOB_WALK = 0.012, BOB_RUN = 0.02;

export class StepBob {
  up = 0;
  side = 0;
  private phase = 0;
  private amp = 0;
  private vx = 0; private vz = 0;
  private calm: boolean;

  constructor(calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) { this.calm = calm; }

  reset() { this.up = this.side = this.phase = this.amp = this.vx = this.vz = 0; }

  apply(ctx: Ctx, off: { x: number; y: number; z: number }, yaw: number, settled: boolean, snap: boolean, dt: number) {
    const P = ctx.services.player, v = P?.velocity;
    const walking = settled && !!P && P.mode === 'foot' && !P.dead && P.grounded !== false && !P.traversing && !P.performing && !P.cameraShotActive && !fightOf(P)?.target;
    this.update(v?.x ?? 0, v?.z ?? 0, walking ? 1 : 0, snap, dt);
    off.y += this.up; off.x += Math.cos(yaw) * this.side; off.z -= Math.sin(yaw) * this.side;
  }

  update(vx: number, vz: number, weight: number, snap: boolean, dt: number) {
    if (snap) { this.reset(); return this; }
    if (this.calm || dt <= 0) return this;
    const k = 1 - Math.exp(-10 * dt);
    this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
    const sp = Math.min(8, Math.hypot(this.vx, this.vz));
    const want = weight * ease(0.4, 1.4, sp) * (BOB_WALK + (BOB_RUN - BOB_WALK) * ease(2, 5, sp));
    this.amp += (want - this.amp) * (1 - Math.exp(-(want > this.amp ? 6 : 9) * dt));
    if (this.amp < 1e-4 && want === 0) { this.amp = this.up = this.side = this.phase = 0; return this; }
    const rate = clamp(1.6 + sp * 0.33, 1.8, 3.4);
    this.phase = (this.phase + rate * Math.PI * dt) % (Math.PI * 2);
    this.up = -Math.cos(this.phase * 2) * this.amp;
    this.side = Math.sin(this.phase) * this.amp * 0.5;
    return this;
  }
}

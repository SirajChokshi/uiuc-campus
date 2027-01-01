import type { Ctx } from '../../../core/types.ts';
import { clamp, damp, ramp } from '../camrig/math.ts';
import { comfort } from '../nsave/calm.ts';
import type { CameraBob } from './api.ts';

export type Bob = { -readonly [K in keyof CameraBob]: CameraBob[K] };
export const still = (): Bob => ({ x: 0, y: 0, z: 0, phase: 0, amount: 0 });

export const BOBS = { indoors: [0.011, 0.017, 0.021], outdoors: [0.013, 0.022, 0.03] } as const;
export const DIP = { indoors: 0.07, outdoors: 0.16 }, SPRING = 11;

export const amountAt = (sp: number) => 0.5 * ramp(0.4, 1.5, sp) + 0.5 * clamp((sp - 1.65) / (7.5 - 1.65), 0, 1);
export const cadence = (sp: number) => clamp(1.6 + sp * 0.33, 1.8, 3.6);
export const dipOf = (speed: number, indoors: boolean) => (speed < 2.5 ? 0 : Math.min(indoors ? DIP.indoors : DIP.outdoors, 0.012 + (speed - 2.5) * 0.011));

export interface Gait { vx: number; vz: number; yaw: number; walking: boolean; settled: boolean; indoors: boolean; swimming: boolean; calm: boolean }

interface Who { sliding?: boolean; melee?: { target?: unknown }; cam?: { yaw: number; indoors?: boolean } }

export class HeadBob {
  readonly now = still();
  nod = 0;
  roll = 0;
  dip = 0;
  private ctx: Ctx | null = null;
  private hit = 0;
  private dv = 0;
  private phase = 0;
  private amp = 0;
  private vx = 0; private vz = 0;
  private ahead = 0;
  private lean = 0;
  private sway = 0;
  private afloat = 0;
  private swim = 0;
  private still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private g: Gait = { vx: 0, vz: 0, yaw: 0, walking: false, settled: false, indoors: false, swimming: false, calm: false };

  private listen(ctx: Ctx) {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    ctx.events?.on('player:land', (e) => { if (e.surface !== 'water') this.hit = Math.max(this.hit, e.speed || 0); });
    ctx.events?.on('player:teleport', () => this.reset());
  }

  update(ctx: Ctx, settled: boolean, snap: boolean, dt: number) {
    this.listen(ctx);
    const P = ctx.services.player, v = P?.velocity, W = P as Who | undefined, g = this.g;
    g.settled = settled && !!P && P.mode === 'foot' && !P.dead && !P.cameraShotActive;
    g.swimming = !!P?.swimming;
    g.walking = g.settled && P.grounded !== false && !P.traversing && !P.performing && !W?.melee?.target && !W?.sliding;
    g.vx = v?.x ?? 0; g.vz = v?.z ?? 0; g.yaw = W?.cam?.yaw ?? P?.cameraYaw ?? 0;
    g.indoors = !!W?.cam?.indoors;
    g.calm = this.still || !comfort.shake;
    if (snap) { this.reset(); return this.now; }
    if (this.hit) { if (g.settled && !g.calm) this.land(dipOf(this.hit, g.indoors)); this.hit = 0; }
    return this.step(g, dt);
  }

  land(depth: number) {
    if (depth > 0) this.dv = Math.max(this.dv, depth * SPRING * Math.E);
  }

  step(g: Gait, dt: number) {
    const B = this.now;
    if (dt <= 0) return B;
    const k = damp(10, dt), c = Math.cos(g.yaw), n = Math.sin(g.yaw);
    this.vx += (g.vx - this.vx) * k; this.vz += (g.vz - this.vz) * k;
    const sp = Math.min(9, Math.hypot(this.vx, this.vz)), fwd = -this.vx * n - this.vz * c, right = this.vx * c - this.vz * n;
    const move = g.calm ? 0 : 1;

    const e = Math.exp(-SPRING * dt), t = (this.dv + SPRING * this.dip) * dt;
    this.dv = (this.dv - SPRING * t) * e; this.dip = (this.dip + t) * e;
    if (this.dip > DIP.outdoors * 1.3) { this.dip = DIP.outdoors * 1.3; this.dv = Math.min(this.dv, 0); }
    if (!g.settled) { const f = 1 - damp(20, dt); this.dip *= f; this.dv *= f; }
    if (Math.abs(this.dip) < 1e-4 && Math.abs(this.dv) < 1e-3) this.dip = this.dv = 0;

    const on = g.walking && !g.swimming ? 1 : 0, [w, r, s] = g.indoors ? BOBS.indoors : BOBS.outdoors;
    const want = on * ramp(0.4, 1.4, sp) * (w + (r - w) * ramp(2, 4.3, sp) + (s - r) * ramp(4.5, 7.5, sp));
    this.amp += (want - this.amp) * damp(want > this.amp ? 6 : 9, dt);
    const share = on * amountAt(sp);
    B.amount += (share - B.amount) * damp(share > B.amount ? 6 : 9, dt);
    if (this.amp < 1e-4 && want === 0) { this.amp = this.phase = 0; if (B.amount < 0.01) B.amount = 0; }
    else this.phase = (this.phase + cadence(sp) * 0.5 * dt) % 1;
    B.phase = this.phase;

    this.afloat += ((g.settled && g.swimming ? 1 : 0) - this.afloat) * damp(4, dt);
    if (this.afloat > 1e-3) this.swim = (this.swim + dt * (1.6 + sp * 1.3)) % (Math.PI * 2);
    const stroke = this.afloat * ramp(0.3, 2, sp);

    const acc = clamp((fwd - this.ahead) * 0.006, -0.025, 0.025) * on;
    this.ahead += (fwd - this.ahead) * damp(5, dt);
    this.lean += (acc - this.lean) * damp(8, dt);
    this.sway += (clamp(right / 6, -1, 1) * on * (g.indoors ? 0.5 : 1) - this.sway) * damp(6, dt);

    const a = this.phase * Math.PI * 2, A = this.amp * move;
    const up = -Math.cos(a * 2 + 0.25 * Math.sin(a * 2)) * A;
    const swell = (Math.sin(this.swim) * 0.02 * this.afloat + Math.cos(this.swim * 2) * 0.015 * stroke) * move;
    B.x = Math.sin(a) * A * 0.5 + Math.sin(this.swim) * 0.02 * stroke * move;
    B.y = up + swell - this.dip;
    B.z = (-this.lean + this.dip * 0.25) * move;
    this.nod = this.dip * 0.3 + up * 0.12;
    this.roll = (this.sway * 0.012 + Math.sin(a) * this.amp * 0.12 + Math.sin(this.swim) * 0.02 * stroke) * move;
    return B;
  }

  reset() {
    this.hit = this.dip = this.dv = this.phase = this.amp = this.vx = this.vz = this.ahead = this.lean = this.sway = this.afloat = this.nod = this.roll = 0;
    Object.assign(this.now, still());
  }
}

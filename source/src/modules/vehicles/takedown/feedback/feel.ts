import type { Ctx } from '../../../../core/types.ts';
import type { CueChannel, CueName } from '../../../feedback/api.ts';
import type { CameraAccent } from '../../../player/api.ts';
import { comfort } from '../../../player/nsave/calm.ts';
import type { HitKind, TakedownCause } from '../api.ts';
import type { Role } from './model.ts';

const RUMBLE: readonly CueChannel[] = ['rumble'];
const FALLBACK: Partial<Record<CueName, [number, number]>> = { impact: [0.7, 220], bump: [0.25, 70], land: [0.4, 110], go: [0.45, 160], countdown: [0.2, 60], heartbeat: [0.2, 70], tick: [0.12, 35], success: [0.45, 200], fail: [0.4, 200], boost: [0.38, 140], combo: [0.36, 110], warn: [0.2, 60] };

export class Feel {
  private ctx: Ctx;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  private get P() { return this.ctx.services.player; }
  private get off() { return !!this.P?.dead || !!this.ctx.state?.paused; }

  private buzz(name: CueName, strength: number, delay = 0) {
    if (this.off) return;
    const f = this.ctx.services.feedback;
    if (f?.cue) { f.cue(name, { strength, only: RUMBLE, delay: delay || undefined }); return; }
    const [s, ms] = FALLBACK[name] ?? [0.3, 100];
    this.ctx.input?.rumble?.(s * (0.55 + 0.9 * strength), ms);
  }
  private lens(a: CameraAccent & { kick?: boolean }, strength = 1) {
    const P = this.P;
    if (this.off || !P?.cameraAccent || P.cameraShotActive || !comfort.shake) return;
    P.cameraAccent({ ...a, strength });
  }
  private shake(a: number) { if (!this.off) this.P?.shake?.(a); }
  private across(x: number, z: number) {
    const y = this.P?.cameraYaw ?? this.P?.yaw ?? 0;
    return x * Math.cos(y) - z * Math.sin(y);
  }

  hit(kind: HitKind, k: number, px: number, pz: number, native: boolean, role: Role) {
    const s = this.across(px, pz), g = (0.6 + k * 0.6) * (native ? 0.75 : 1);
    switch (kind) {
      case 'rear':
        if (!native) this.buzz('land', 0.3 + k * 0.5);
        this.lens({ push: role === 'hunted' ? -0.2 : 0.22, nod: -0.008, seconds: 0.3, kick: true }, g);
        break;
      case 'side':
        if (!native) this.buzz('bump', 0.6 + k * 0.4);
        this.buzz('bump', 0.3 + k * 0.3, 0.16);
        this.lens({ side: 0.14 * s, fov: 1, seconds: 0.4, kick: true }, g);
        break;
      case 'tbone':
        if (!native) this.shake(0.3 + k * 0.2);
        this.lens({ side: 0.2 * s, push: 0.28, up: 0.06, fov: -1.8, seconds: 0.4, kick: true }, g);
        break;
      case 'headon':
        if (!native) this.shake(0.35 + k * 0.2);
        this.lens({ push: 0.35, up: -0.08, nod: -0.015, fov: -2.2, seconds: 0.45, kick: true }, g);
        break;
      case 'pit':
        if (!native) this.shake(0.28 + k * 0.15);
        break;
      default: { const never: never = kind; void never; }
    }
  }
  jolt(k: number) { this.buzz('impact', 0.2 + k * 0.4); this.lens({ up: -0.06, seconds: 0.3, kick: true }, 0.6 + k * 0.6); }

  pit(role: Role, q: number, x: number, z: number) {
    const s = this.across(x, z);
    if (role === 'hunted') { this.buzz('warn', 0.8, 0.3); this.lens({ side: 0.18 * s, fov: -1.5, seconds: 0.6, kick: true }, 0.9); return; }
    this.buzz('combo', 0.5 + q * 0.4, 0.28);
    this.lens({ fov: 2.5, push: -0.35, up: 0.08, side: 0.12 * s, seconds: 1.1 }, 0.7 + q * 0.4);
  }
  ready(role: Role) { this.buzz(role === 'hunted' ? 'warn' : 'tick', role === 'hunted' ? 0.3 : 0.6); }
  threat(side: number) { this.buzz('warn', 0.7); this.lens({ side: 0.2 * side, fov: -1.2, seconds: 0.7 }); }
  recovered(role: Role) {
    if (role !== 'hunted') return;
    this.buzz('boost', 0.3); this.lens({ fov: 1.5, seconds: 0.5 });
  }
  holding(role: Role) {
    this.buzz(role === 'hunted' ? 'warn' : 'bump', 0.5);
    this.lens({ fov: -1, push: 0.15, seconds: 0.6 });
  }
  beat(role: Role, n: number) {
    this.buzz(role === 'hunted' ? 'heartbeat' : 'countdown', 0.3 + n * 0.2);
    this.lens({ fov: -0.6 - n * 0.3, push: 0.06 * n, seconds: 0.45 });
  }
  escaped(role: Role) {
    if (role === 'hunted') { this.buzz('boost', 0.6); this.lens({ fov: 2.5, push: -0.25, seconds: 0.6 }); }
    else { this.buzz('warn', 0.4); this.lens({ fov: 1, push: -0.15, seconds: 0.5 }); }
  }
  caught(kind: 'pin' | 'box') {
    if (kind === 'pin') { this.shake(0.32); this.lens({ push: 0.3, up: -0.08, nod: -0.012, seconds: 0.4, kick: true }); }
    else { this.buzz('go', 0.7); this.lens({ fov: -1.5, up: 0.12, seconds: 0.7 }); }
  }
  end(role: Role, cause: TakedownCause) {
    if (cause === 'wreck' || cause === 'pit') this.shake(0.4);
    if (role === 'hunted') { this.buzz('fail', 0.6, 0.25); this.lens({ fov: -2, nod: -0.012, seconds: 1.2 }); }
    else { this.buzz('success', 0.8, 0.25); this.lens({ fov: 2, push: -0.3, up: 0.1, seconds: 1.3 }); }
  }
}

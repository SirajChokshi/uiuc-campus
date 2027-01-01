import type * as THREE from 'three/webgpu';
import { motionOf, type Heading, type Intent, type Motion } from '../../../core/preload-approach.ts';
import type { Ctx } from '../../../core/types.ts';
import { Braking, FASTEST, WITHIN } from './braking.ts';
import { StepDown } from '../seamless/tripcalm-step.ts';
import { gettingOut } from '../seamless/near-homes-park.ts';
import { swapProbe } from './swap-probe.ts';
import { TrafficStop } from './traffic-stop.ts';

export const SOONER: Heading = { far: 200, hold: 1.5, cone: 0.7, miss: 25, gain: 0.3, around: 80 };
export const LEAD_S = 8, LEAD_MAX = 120;
export const PASSING = 7, SLOWING = 4.5;
const HANDOVER_S = 2;
export const STOPS_NEAR = 25;

export function sooner(m: Motion, x: number, z: number, d: number, t: number, intent: Intent, usual: Heading) {
  return intent.judge(m, x, z, d, t, swapProbe.on ? SOONER : usual);
}

export interface Level { max: number; obj?: THREE.Object3D | null; load?: unknown }
type World = Pick<Ctx, 'config' | 'services' | 'time'> & Partial<Pick<Ctx, 'data'>>;

export class SwapPlan {
  readonly probe = swapProbe;
  private passing = false; private released = false;
  private early = -1;
  private braking = new Braking();
  private bound = false;
  private traffic = new TrafficStop();
  private waiting = false;
  private down = new StepDown();
  heading = false;
  stopAhead = false;
  named = false;

  pick(ctx: World, want: number, levels: readonly Level[], shown: THREE.Object3D | null, x: number, z: number, d: number) {
    this.early = -1; this.waiting = false;
    const p = ctx.services?.player;
    if (!swapProbe.on || levels.length < 3 || !p?.position || ctx.config?.capture || typeof ctx.time !== 'number') return want;
    const m = motionOf(ctx, p, ctx.time), speed = m.riding ? Math.abs(p.vehicle?.speed ?? m.speed) : m.speed;
    const v = p.vehicle?.speed ?? m.speed;
    const stops = this.stops(ctx.time, want, levels, m, v, x, z, d);
    this.waiting = this.waits(ctx, want, levels, shown, m, v, stops, x, z, d);
    this.bound = m.riding && want === 1 && !this.waiting && (stops || (this.bound && speed < FASTEST));
    const reach = levels[0].max, span = Math.hypot(m.x - x, m.z - z) - d + reach + 40;
    this.stopAhead = m.riding && d <= reach + 40 && this.traffic.ahead(ctx, m, 30, x, z, span);
    const ready = this.heading && m.riding && !this.waiting && want === 0 && !!levels[0].obj && !this.traffic.ahead(ctx, m, reach + 20, x, z, span);
    const skip = !m.riding && want === 1 && !!levels[0].obj && d < levels[0].max + 15 && (shown === levels[0].obj ? m.closing(x, z) >= 0 : m.closing(x, z) > 0 && d < levels[0].max + Math.max(m.closing(x, z), 1) * HANDOVER_S);
    const asked = this.passBy(this.bound || skip ? 0 : want, levels, shown, m, speed, stops || ready || (m.riding && (gettingOut(ctx) || this.traffic.over)));
    const on = shown ? levels.findIndex((l) => l.obj === shown) : -1, i = this.down.pick(asked, on, levels, d, ctx.time);
    if (i === 0 && !levels[0].obj && !levels[1].load) this.early = 1;
    else if (i !== asked) this.early = asked;
    else if (i === on && asked === on && this.down.ahead(on, levels, d, -m.closing(x, z)) > 0) this.early = on + 1;
    else this.early = this.lead(i, levels, m, speed, x, z, d);
    return i;
  }

  private stops(t: number, want: number, levels: readonly Level[], m: Motion, v: number, x: number, z: number, d: number) {
    const reach = levels[0].max;
    if (!m.riding || this.released || d > reach + WITHIN) { this.braking.drop(); return false; }
    this.braking.note(t, v);
    const ahead = this.braking.stop();
    if (ahead === Infinity || m.speed < 1 || want > 1) return false;
    const k = ahead / m.speed, r = Math.hypot(m.x - x, m.z - z) - d;
    return Math.hypot(m.x + m.vx * k - x, m.z + m.vz * k - z) - r < Math.min(STOPS_NEAR, reach);
  }

  private waits(ctx: World, want: number, levels: readonly Level[], shown: THREE.Object3D | null, m: Motion, v: number, stops: boolean, x: number, z: number, d: number) {
    const T = this.traffic, reach = levels[0].max;
    T.watch(m.riding, v, PASSING);
    T.named = this.named;
    if (!m.riding) return false;
    if (this.released || d > reach + WITHIN || levels[1].obj === null || (shown && shown === levels[0].obj)) { T.drop(); return false; }
    T.note(ctx, v, x, z, Math.hypot(m.x - x, m.z - z) - d + reach + WITHIN);
    const asked = stops || m.pullingUp || (want === 0 && Math.abs(v) < (this.passing ? SLOWING : PASSING));
    return T.judge(ctx, m, PASSING, SLOWING, asked, this.braking.decel);
  }

  private passBy(want: number, levels: readonly Level[], shown: THREE.Object3D | null, m: Motion, speed: number, stops = false) {
    if (want !== 0) { this.passing = this.released = false; return want; }
    if (levels[1].obj === null || (shown && shown === levels[0].obj) || this.released) return want;
    if (!m.riding) { this.passing = false; return want; }
    if (this.waiting) { this.passing = true; return 1; }
    if (!stops && !m.pullingUp && speed >= (this.passing ? SLOWING : PASSING)) { this.passing = true; return 1; }
    this.passing = false; this.released = true;
    return want;
  }

  private lead(i: number, levels: readonly Level[], m: Motion, speed: number, x: number, z: number, d: number) {
    const k = (i < 0 ? levels.length : i) - 1;
    if (k < 1 || k >= levels.length - 1 || speed <= 1 || m.speed <= 1) return -1;
    const f = Math.min(LEAD_S, LEAD_MAX / m.speed), r = Math.hypot(m.x - x, m.z - z) - d;
    for (let n = 1; n <= 4; n++) {
      const u = (f * n) / 4, ahead = Math.max(0, Math.hypot(m.x + m.vx * u - x, m.z + m.vz * u - z) - r);
      if (ahead < levels[k].max && ahead < d) return k;
    }
    return -1;
  }

  get arriving() { return this.released; }

  get held() { return this.waiting; }

  get ahead() { return this.early; }
}

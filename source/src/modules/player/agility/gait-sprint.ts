import { breathOf } from '../bugwalk/breath.ts';
import { JOG, SPRINT, stickPace, WALK } from '../feel/drive.ts';

export const FLICK = 0.15;
const TURNED = 0.5;
const FULL = 0.7, EASY = 0.3;
export const ROAM = 2 / 3;
const DRAIN = 9;

export function latchedPace(tilt: number) {
  if (tilt >= FULL) return SPRINT;
  const t = Math.min(1, Math.max(0, (tilt - EASY) / (FULL - EASY)));
  return t < 0.5 ? WALK + (JOG - WALK) * t * 2 : JOG + (SPRINT - JOG) * (t - 0.5) * 2;
}

interface Pad {
  readonly usingPad: boolean; readonly blocked: boolean;
  readonly tuning?: { toggleSprint?: boolean };
  axis(neg: 'back' | 'left', pos: 'forward' | 'right'): number;
  held(a: 'sprint' | 'walk'): boolean;
  pressed(a: 'sprint'): boolean;
}
interface World {
  input: Pad;
  state: { stamina: number };
  services: { police?: { readonly level: number }; activities?: { readonly active?: unknown } };
}
export interface Sprinter {
  sprintLatch: boolean; sprinting: boolean; exhausted: boolean; active: boolean; busy: boolean;
  wishSpeed: number; stick: { tilt: number };
  velocity: { x: number; z: number };
  wading: { deep: boolean; swimming: boolean };
}

export class SprintFlow {
  private ctx: World;
  private p: Sprinter;
  private was = false;
  private x = 0; private y = 0;
  private gap = 0;
  private owed = false;

  constructor(ctx: World, p: Sprinter) { this.ctx = ctx; this.p = p; }

  reset() { this.was = this.owed = false; this.gap = 0; const b = breathOf(this.p); if (b) b.kept = false; }

  frame(free: boolean, dt: number) {
    const { input, state, services } = this.ctx, p = this.p;
    if (!free) { this.reset(); return; }
    const chased = (services.police?.level ?? 0) > 0;
    if (p.sprinting && !p.exhausted && state.stamina > 0 && !chased && !services.activities?.active && !p.wading.swimming) {
      state.stamina = Math.min(100, state.stamina + DRAIN * (1 - ROAM) * dt);
    }
    if (!input.usingPad || input.tuning?.toggleSprint) { this.reset(); return; }
    if (input.blocked) return;

    const x = input.axis('left', 'right'), y = input.axis('back', 'forward'), n = Math.hypot(x, y);
    const breath = breathOf(p), winded = p.exhausted || !!breath?.goal;
    if (n <= 0) {
      this.gap += dt;
      if (this.gap > FLICK) this.reset();
      return;
    }
    if (!p.active) { if (!p.busy) this.reset(); return; }

    const flick = this.gap > 0 && this.was && (x * this.x + y * this.y) / n < TURNED;
    if (this.gap > 0 && !flick) this.owed = false;
    this.gap = 0; this.x = x / n; this.y = y / n;
    if (chased) {
      this.owed = false;
      if (breath) breath.kept = false;
      if (flick && !p.sprintLatch && !p.exhausted && state.stamina > 0) {
        p.sprintLatch = true;
        if (!input.held('walk') && !p.wading.deep && !p.wading.swimming && p.wishSpeed > 0 && p.wishSpeed <= JOG && p.stick.tilt >= 0.35) this.take(SPRINT);
      }
      this.was = p.sprintLatch;
      return;
    }
    if (winded) {
      if (this.was || input.pressed('sprint')) this.owed = true;
      if (breath) breath.kept = this.owed;
      this.was = false;
      return;
    }
    if (breath) breath.kept = false;
    if (!p.sprintLatch && (flick || this.owed) && state.stamina > 0) p.sprintLatch = true;
    this.owed = false;
    this.was = p.sprintLatch;
    if (!p.sprintLatch || input.held('walk') || p.wading.deep || p.wading.swimming || p.wishSpeed <= 0 || state.stamina <= 0) return;

    const pace = latchedPace(p.stick.tilt);
    if (pace >= SPRINT) {
      if (p.wishSpeed <= JOG) this.take(SPRINT);
      return;
    }
    if (pace > JOG) this.take(pace);
    else p.wishSpeed = Math.max(stickPace(p.stick.tilt, JOG), pace);
  }

  private take(pace: number) {
    const p = this.p, eased = breathOf(p)?.pace(SPRINT) ?? SPRINT;
    p.wishSpeed = Math.min(pace, eased);
    p.sprinting = Math.hypot(p.velocity.x, p.velocity.z) > 2.5;
  }
}

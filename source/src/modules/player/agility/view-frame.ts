import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ragdoll } from '../../characters/api.ts';
import { clamp, ramp, Spring } from '../camrig/math.ts';
import { comfort } from '../nsave/calm.ts';
import type { SlideEnd } from './api.ts';
import { DropView } from './view-drop.ts';
import { LedgeLift } from './view-ledge.ts';

type Slide = GameEvents['player:slide'];
interface Framing { dist: number; pivot: number; tilt: number; fov: number; shoulder: number }

const DROP = 0.42, WIDEN = 5, LEVEL = 0.05;
const SILENCE = 0.8;
const GRACE = 0.35, CROSSING = 1.1;
const BACK: Record<SlideEnd, number> = { run: 0.4, stop: 0.45, jump: 0.22, bonk: 0.3, air: 0.25, cut: 0.3 };

interface Who {
  indoors?: boolean; dead?: boolean; grounded?: boolean; swimming?: boolean; wipingOut?: boolean; vehicle?: unknown; sprintLatch?: boolean; exhausted?: boolean; wishSpeed?: number; velocity?: V3;
  climber?: { move?: unknown }; view?: V3; position?: V3; wipes?: { ragdoll?: Ragdoll | null; camAt?: V3 };
  cam?: { focused?: boolean; director?: { active: boolean; showing: boolean; serial: number; eye: V3; at: V3 } };
}

const frames = new WeakMap<object, AgileFrame>();
export function frameOf(ctx: object): AgileFrame {
  let f = frames.get(ctx);
  if (!f) {
    frames.set(ctx, (f = new AgileFrame(ctx as Ctx)));
    const cam = (ctx as Ctx).camera;
    if (cam) drops.set(cam, f.drop);
  }
  return f;
}
const drops = new WeakMap<object, DropView>();
export const dropOf = (cam: object) => drops.get(cam);
export const framed = (ctx: object | null) => (ctx ? frames.get(ctx) : undefined);

export class AgileFrame {
  private ctx: Ctx;
  readonly drop = new DropView();
  readonly ledge = new LedgeLift();
  sliding = false;
  private heard = 0;
  private pace = 0;
  private back = BACK.run;
  private low = new Spring();
  private wide = new Spring();
  private ran = false;
  private gap = 0;
  widen = 0;
  shift = 0;
  rest = 56;
  far = 3.25;
  down = false;
  private rising = -1;
  private riseFor = 1;
  private lying = new Spring();
  private gone = new Spring();
  readonly was = { x: 0, y: 0, z: 0 };
  private stood = { x: 0, y: 0, z: 0 };
  private known = false;
  private settle = 0;
  private left = -1;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  private get who() { return this.ctx.services?.player as Who | undefined; }
  get doll() { return this.who?.wipes?.ragdoll ?? null; }
  get indoors() { return !!this.who?.indoors; }
  get dead() { return !!this.who?.dead; }

  slide(e: Slide) {
    if (e.phase === 'end') {
      if (!this.sliding) return;
      this.sliding = false;
      this.back = BACK[e.end ?? 'run'] ?? BACK.run;
      if (e.end === 'bonk' && comfort.shake) this.ctx.services.player?.cameraAccent?.({ push: 0.12, nod: -0.012, seconds: 0.35, kick: true });
      return;
    }
    if (e.phase === 'start') this.sliding = true;
    if (!this.sliding) return;
    this.heard = 0;
    this.pace = Number.isFinite(e.speed) ? clamp(e.speed, 0, 20) : 0;
  }

  stop() { if (this.sliding) { this.sliding = false; this.back = BACK.cut; } }

  travel(v: V3) { if (!this.down) { this.was.x = v.x; this.was.y = v.y; this.was.z = v.z; } }

  fell(onFoot = true) {
    this.stop(); this.down = true; this.rising = -1; this.settle = 0; this.left = -1;
    const at = this.who?.wipes?.camAt, s = this.stood;
    if (onFoot && at && this.known && Math.hypot(at.x - s.x, at.y - s.y, at.z - s.z) < 1.5) { at.x = s.x; at.y = s.y; at.z = s.z; }
  }
  rise(seconds: number) { this.down = false; this.rising = 0; this.riseFor = clamp(seconds, 0.3, 3); this.mark(); }
  over(ended = true) {
    if (this.down) this.mark();
    this.down = false; this.rising = -1; this.settle = ended ? 0.6 : 0;
  }
  leave(serial: number) { this.left = serial; }

  private mark() { const p = this.who?.position; if (p) { this.stood.x = p.x; this.stood.y = p.y; this.stood.z = p.z; } }

  private keepUp(dt: number, snap: boolean) {
    const p = this.who, v = p?.view, s = this.stood;
    if (!p || !v) return;
    const mx = v.x - s.x, my = v.y - s.y, mz = v.z - s.z;
    s.x = v.x; s.y = v.y; s.z = v.z; this.known = !p.vehicle;
    if (this.down || snap || mx * mx + mz * mz > 4) { if (!this.down) this.settle = 0; return; }
    const at = p.wipes?.camAt;
    if (this.settle > 0 && at) {
      this.settle -= dt;
      const e = Math.exp(-8 * dt);
      at.x += mx * e; at.y += my * e; at.z += mz * e;
    }
    if (this.left < 0) return;
    const D = p.cam?.director;
    if (!D || D.active || !D.showing || D.serial !== this.left) { this.left = -1; return; }
    D.eye.x += mx; D.eye.y += my; D.eye.z += mz; D.at.x += mx; D.at.y += my; D.at.z += mz;
  }

  reset() {
    this.low.set(0); this.wide.set(0); this.lying.set(0); this.gone.set(0);
    this.widen = this.shift = this.gap = 0; this.ran = false; this.drop.reset();
  }

  sprinting(on: boolean, dt: number) {
    if (this.sliding && !this.indoors) { this.ran = this.ran || this.pace > 4; this.gap = 0; return this.ran; }
    if (on) { this.ran = true; this.gap = 0; return true; }
    if (!this.ran) return false;
    const p = this.who, i = this.ctx.input;
    const crossing = !!p?.climber?.move;
    const meant = !!p && !p.exhausted && !this.down && (!!p.sprintLatch || !!i?.held?.('sprint'));
    this.gap += dt;
    const still = !!p?.velocity && Math.hypot(p.velocity.x, p.velocity.z) < 0.3;
    this.ran = meant && this.gap < (crossing ? CROSSING : (p!.wishSpeed ?? 0) > 0 ? (still ? GRACE : GRACE * 1.6) : GRACE * 0.5);
    return this.ran;
  }

  apply(f: Framing, dt: number, snap: boolean, dead: boolean, near: number) {
    this.keepUp(dt, snap);
    if (this.sliding && ((this.heard += dt) > SILENCE || dead)) this.stop();
    const out = !this.indoors && !dead;
    const p = this.who;
    this.drop.track(p?.view, p?.grounded !== false, out && !this.down && !p?.wipingOut && !p?.vehicle && !p?.swimming && !p?.climber?.move && !p?.cam?.focused && !p?.cam?.director?.showing, dt);
    const go = (s: Spring, x: number, t: number) => {
      if (snap) return s.set(x);
      if (!x && Math.abs(s.x) < 2e-3) return s.x ? s.set(0) : 0;
      return s.to(x, t, dt);
    };
    const on = this.sliding && out;
    const low = go(this.low, on ? 1 : 0, on ? 0.2 : this.back);
    const wide = go(this.wide, on ? 0.55 + 0.45 * ramp(3, 9, this.pace) : 0, on ? 0.2 : this.back + 0.1);
    this.widen = wide * WIDEN * (near < 1 ? 0.8 : 1);
    this.shift = -low * DROP * (near < 1 ? 0.85 : 1);
    if (low) { f.tilt -= low * LEVEL; f.shoulder *= 1 - 0.3 * low; }

    if (this.rising >= 0 && (this.rising += dt) > this.riseFor) this.rising = -1;
    const lie = !out ? 0 : this.down ? 1 : this.rising >= 0 ? 1 - ramp(0.3, 0.9, this.rising / this.riseFor) : 0;
    const lying = go(this.lying, lie, this.down ? 0.3 : 0.2);
    const sunk = this.sunk();
    if (lying) {
      if (!this.down) this.shift -= Math.max(0, lying * 0.4 - sunk);
      f.dist += lying * clamp(4.3 - f.dist, 0, 1.4);
      f.tilt += lying * 0.1;
      f.shoulder *= 1 - 0.5 * lying;
    }

    const gone = go(this.gone, dead && this.down && !this.indoors ? 1 : 0, 0.4);
    if (gone) this.shift += gone * (sunk + 0.1);
  }

  private sunk() {
    const p = this.who, at = p?.wipes?.camAt;
    return at && p.view && (this.down || this.lying.x > 0 || this.gone.x > 0) ? clamp(p.view.y - at.y, 0, 0.5) : 0;
  }
}

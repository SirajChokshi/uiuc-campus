import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { memberOf, type Body } from '../body.ts';
import { URGENT } from '../bugenter/pace.ts';
import { across, Climb, haste, type P3 } from '../interact/climb.ts';
import type { Wading } from '../water/wade.ts';

const WET = 0.3;
const SUNK = 1.6;
const LOOSE = 0.3, LEAVE = 0.6, STOOD = 0.85;
const FASTEST = 1.5;
const FADES: Record<string, number> = { swim_tread: 0.4, wade_stand: 0.2, idle: 0.3 };
const AFLOAT = 1.52;
const HEAD = [1.18, 1.18, 1.18, 1.19, 1.05, 1.2, 1.21, 1.37, 1.47, 1.51, 1.52];
const PUSH = 0.15;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const headAt = (u: number) => { const k = clamp(u, 0, 1) * 10, i = Math.min(9, Math.floor(k)); return mix(HEAD[i], HEAD[i + 1], k - i); };

interface Wader { wading?: Wading; locked?: boolean; dead?: boolean; indoors?: boolean; bail?: unknown; knocked?: number; position: V3 }

interface Wet { wading: Wading; who: Wader; sink: number; swim: boolean; at: V3; pose: Anim }

function wetAt(ctx: Ctx, to: V3): Wet | null {
  const p = ctx.services.player as unknown as Wader | undefined, w = p?.wading;
  if (!w?.canSwim || p!.locked || p!.dead || p!.indoors) return null;
  w.sense(to, true, true, 0, 1);
  if (w.depth < WET) return null;
  const sink = w.draw(to.y, 0);
  if (sink <= 0.05) return null;
  return { wading: w, who: p!, sink, swim: w.swimming, at: { x: to.x, y: to.y, z: to.z }, pose: w.pose(0, false, to, 0) ?? 'idle' };
}

const splash = (w: Wet) => w.wading.splash(w.at, w.swim ? 0.55 : 0.35);

export function sunkLevel(v: Vehicle, up: number, down: number) {
  const sunk = (v as { sunk?: number }).sunk ?? 0;
  if (!(sunk > 0.1)) return null;
  const level = v.position.y + sunk;
  return (_x: number, _z: number, f: NonNullable<ReturnType<Body['floorAt']>>) => !memberOf(f.collider, GROUP.vehicle) && f.y - level < up && level - f.y < down;
}

type Plan = ConstructorParameters<typeof Climb>[0];

class WetClimb extends Climb {
  private wet: Wet;
  private door: P3;
  private base: number;
  private ch: Character;
  private span: number;
  private t2 = -1;
  private fade: number;
  private left = { x: 0, y: 0, z: 0, out: 0 };
  private splashed = false;

  constructor(o: Plan, wet: Wet, ch: Character) {
    super(o);
    this.ch = ch;
    this.wet = wet; this.door = o.door; this.span = o.clip; this.base = wet.at.y - o.ground;
    this.fade = FADES[wet.pose] ?? 0.25;
  }

  private get low() { return this.wet.who.position.y - this.wet.wading.sink - this.base; }

  override update(dt: number) {
    if (!this.wet) return super.update(dt);
    const A = this.at, L = this.left, S = this.seat, low = this.low;
    if (this.t2 < 0) {
      const leave = this.wet.swim ? LEAVE : STOOD;
      const rate = this.hurry ? (haste(true) * clamp(this.span / URGENT, 1, 4)) / this.span : 1 / this.whole;
      super.update(dt * Math.min(1, FASTEST / rate));
      const u = this.phase === 'clip' ? this.progress : 1;
      const head = mix(S.y + HEAD[0], low + AFLOAT + (this.wet.swim ? PUSH : 0), ease((u - LOOSE) / (leave - LOOSE)));
      A.y = mix(S.y, head - headAt(u), ease((u - LOOSE) / 0.12));
      if (u > 0.45 && !this.splashed) { this.splashed = true; splash(this.wet); }
      if (u < leave) return true;
      Object.assign(L, { x: A.x, y: A.y, z: A.z, out: 1 - across(1 - u) });
      this.t2 = this.step = 0;
      this.phase = 'settle'; this.anim = 'door';
      this.ch.play(this.wet.pose);
      return true;
    }
    this.t2 += (this.step = dt);
    const f = ease(this.t2 / this.fade), o = this.outside;
    A.x = mix(L.x + this.door.x * L.out, o.x, f) - this.door.x * L.out * (1 - f);
    A.z = mix(L.z + this.door.z * L.out, o.z, f) - this.door.z * L.out * (1 - f);
    A.y = mix(L.y, low, f);
    if (this.t2 < this.fade) return true;
    this.phase = 'done';
    return false;
  }

  override get body(): P3 {
    if (!this.wet || this.t2 < 0) return super.body;
    const f = ease(this.t2 / this.fade), L = this.left, o = this.outside;
    return { x: mix(L.x + this.door.x * L.out, o.x, f), y: o.y, z: mix(L.z + this.door.z * L.out, o.z, f) };
  }
}

export class WetExit {
  private ctx: Ctx;
  private ch: Character;
  private wet: Wet | null = null;
  private t = 0;
  private time = 0;
  private from = { x: 0, y: 0, z: 0, yaw: 0 };

  constructor(ctx: Ctx, ch: Character) { this.ctx = ctx; this.ch = ch; }

  sunk(v: Vehicle, to: V3) {
    this.wet = wetAt(this.ctx, to);
    const up = to.y - v.position.y;
    return !!this.wet && up > 0 && up < SUNK;
  }

  climb(o: Plan): Climb { return this.wet ? new WetClimb(o, this.wet, this.ch) : new Climb(o); }

  holds(s: Climb | null) { return s instanceof WetClimb; }

  slipOut(v: Vehicle, to: V3) {
    this.time = 0;
    if (v.kind === 'bike' || v.kind === 'scooter') return false;
    const wet = wetAt(this.ctx, to);
    if (!wet) return false;
    splash(wet);
    const [fx, fz] = yawForward(v.yaw), dx = to.x - v.position.x, dz = to.z - v.position.z;
    const lz = -(dx * fx + dz * fz), hw = v.size.x / 2, hl = v.size.z / 2;
    const seat = v.cabin?.seats[0]?.at ?? v.seat ?? { x: 0, y: 0.6, z: 0 }, long = v.size.z >= 7;
    const sx = long ? 0 : clamp(seat.x, -hw, hw), sz = clamp(long ? lz : seat.z, -hl, hl);
    const ox = -fz * sx - fx * sz - dx, oz = fx * sx - fz * sz - dz, far = Math.hypot(ox, oz);
    if (far > 5) return true;
    const lift = this.ctx.services.characters?.seatOffset?.('drive')?.y ?? 0.47;
    this.from = { x: ox, y: clamp(v.position.y + seat.y - lift + HEAD[0] - (to.y - wet.sink + AFLOAT), -1, 1.5), z: oz, yaw: v.yaw };
    this.t = 0; this.time = clamp(0.35 + far * 0.15, 0.5, 0.9);
    return true;
  }

  follow(dt: number) {
    if (!this.time) return;
    const p = this.ctx.services.player as unknown as Wader;
    this.t += dt;
    const u = this.t / this.time;
    if (u >= 1 || p.bail || (p.knocked ?? 0) > 0 || p.dead || p.locked) { this.time = 0; return; }
    const k = 1 - ease(u), o = this.ch.object, F = this.from;
    o.position.x += F.x * k; o.position.y += F.y * k; o.position.z += F.z * k;
    o.rotation.y += wrapAngle(F.yaw - o.rotation.y) * k;
  }

  forget() { this.time = 0; }
}

import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { shutEarly } from '../../vehicles/entry-slide/slide.ts';
import { smoothstep } from '../dsp.ts';
import type { Engines } from '../engines.ts';
import { JACK_LONGEST, jacked, stillJacking } from '../entry-jackfeel/held.ts';
import type { Out, Pending } from './stage.ts';
import type { Shot } from './voicing.ts';

interface P2 { x: number; z: number }
interface Climb { phase?: string; seated?: number; pace?: number }

const LONGEST = 3.5;
const SWING = 0.35;
const NEAR_SHUT = 0.35;
const CRANK = 0.15, CATCH = 0.6;

export const doorOf = (v: Vehicle) => Math.max(v.doorOpen?.left || 0, v.doorOpen?.right || 0, 0);

function local(v: Vehicle, p: P2, out: P2) {
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), dx = p.x - v.position.x, dz = p.z - v.position.z;
  out.x = dz * fx - dx * fz; out.z = -(dx * fx + dz * fz);
  return out;
}
export function atDoor(v: Vehicle, p: P2) {
  const l = local(v, p, { x: 0, z: 0 }), sx = Math.abs(v.seat?.x ?? 0.38), reach = Math.abs(l.x) - sx;
  return reach > -0.2 && reach < 1.3 && Math.abs(l.z - (v.seat?.z ?? 0)) < 0.9;
}

const strideAt = (pace: number) => 0.6 + Math.min(8, pace) * 0.2;

interface Trip {
  v: Vehicle; entering: boolean; t: number;
  taken: boolean; open: Pending | null; shut: Pending | null; start: Pending | null;
  opened: number; moved: boolean; stepped: boolean; ended: number;
  into: number;
  last: P2 | null; walked: number;
  longest: number;
}

export class Boarding {
  private ctx: Ctx; private e: Engines; private shot: Shot; private out: Out;
  private trip: Trip | null = null;

  constructor(ctx: Ctx, e: Engines, shot: Shot, out: Out) {
    this.ctx = ctx; this.e = e; this.shot = shot; this.out = out;
  }

  private get me() { return this.ctx.services.player; }

  begin(v: Vehicle, entering: boolean) {
    this.drop();
    if (this.me.boarding !== (entering ? 'enter' : 'exit')) return false;
    this.trip = { v, entering, t: 0, taken: false, open: null, shut: null, start: null, opened: -1, moved: false, stepped: false, ended: -1, into: -1, last: null, walked: 0.6, longest: entering && jacked(v) ? JACK_LONGEST : LONGEST };
    return true;
  }

  settle(queue: Pending[], held: Pending[] = []) {
    const c = this.trip;
    if (!c || c.taken) return;
    c.taken = true;
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i], n = q.def.name;
      if (q.o.at) continue;
      if (n === 'car_door_open') c.open = q; else if (n === 'car_door') c.shut = q; else if (c.entering && n.startsWith('engine_start')) c.start = q; else continue;
      queue.splice(i, 1);
    }
    if (!c.open && !c.shut) { this.trip = null; return; }
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i], n = q.def.name;
      if (!q.o.at && ((n === 'body_rustle' && q.o.delay === (c.entering ? 0.25 : 0.15)) || (!c.entering && n.startsWith('step_') && q.o.delay === 0.35))) queue.splice(i, 1);
    }
    if (c.shut) for (let i = held.length - 1; i >= 0; i--) if (held[i].fam === 'car_door' || (c.start && held[i].fam === 'start')) held.splice(i, 1);
    this.wait(c, LONGEST);
    this.update(0);
  }

  private wait(c: Trip, s: number) {
    if (!c.start) return;
    const e = this.e.tracks.get(c.v)?.engine;
    if (e?.mine) e.fade = -s * 2; else this.e.delayStart(s);
  }
  private say(q: Pending | null, delay = 0) { if (q) this.shot(q.def.name, { ...q.o, delay: delay || undefined }); }

  private drop() {
    const c = this.trip; this.trip = null;
    if (!c?.taken) return;
    if (c.opened >= 0) this.say(c.shut);
    this.wait(c, 0);
  }

  update(dt: number) {
    const c = this.trip;
    if (!c?.taken) return;
    const me = this.me, entering = c.entering;
    if (entering ? me.vehicle !== c.v : me.vehicle) return this.drop();
    c.t += dt;
    if (c.ended < 0 && ((!me.boarding && !(entering && stillJacking(c.v))) || c.t > c.longest)) c.ended = c.t;
    const over = c.ended >= 0, door = doorOf(c.v), climb = this.climb();
    const body = me.character?.object?.position;

    if (c.into < 0) {
      const there = over || !entering || (climb?.phase ? climb.phase !== 'walk' : !body || atDoor(c.v, body));
      if (there) c.into = 0; else this.walk(c, dt, body, climb?.pace);
    } else c.into += dt;

    if (c.opened < 0 && (door > 0 || c.into >= 0)) {
      c.opened = c.t;
      this.say(c.open);
    }
    if (c.into >= 0) this.cross(c, over ? (entering ? 1 : 0) : climb?.seated);

    if (entering && !over && c.shut && shutEarly(c.v)) { this.say(c.shut); c.shut = null; }
    if (!over || door > NEAR_SHUT && c.t - c.ended < SWING) { this.wait(c, 0.8); return; }
    const lag = Math.max(0, 0.18 - (c.t - c.opened));
    this.say(c.shut, lag);
    if (c.start) { this.say(c.start, lag + CRANK); this.wait(c, lag + CRANK + CATCH); }
    this.trip = null;
  }

  private climb(): Climb | null { return (this.me as { doors?: { seq?: Climb | null } }).doors?.seq ?? null; }

  private cross(c: Trip, seated: number | undefined) {
    const known = Number.isFinite(seated), k = known ? (c.entering ? seated! / 0.8 : 1 - seated!) : c.ended >= 0 ? 1 : c.into / 0.55;
    if (!c.moved && k >= 0.3) {
      c.moved = true;
      if (c.into > 0) this.out.play([{ name: 'body_rustle', volume: c.entering ? 0.9 : 0.8, pitch: c.entering ? 0.85 : 1 }]);
    }
    if (!c.entering && !c.stepped && k >= 0.6) {
      c.stepped = true;
      this.out.play([{ name: `step_${this.out.ground(c.v)}`, volume: 1.1 }]);
    }
  }

  private walk(c: Trip, dt: number, body: P2 | undefined, pace: number | undefined) {
    if (!body || dt <= 0) return;
    const now = local(c.v, body, { x: 0, z: 0 }), gone = c.last ? Math.hypot(now.x - c.last.x, now.z - c.last.z) : 0;
    c.last = now;
    if (gone > 2 || gone <= 0) return;
    const sp = pace || gone / dt;
    c.walked += gone / strideAt(sp);
    if (c.walked < 1) return;
    c.walked = 0;
    this.out.play([{ name: `step_${this.out.ground(c.v)}`, volume: 0.55 + smoothstep(1, 7, sp) * 0.75 }]);
  }
}

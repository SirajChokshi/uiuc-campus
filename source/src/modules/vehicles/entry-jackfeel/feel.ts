import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { comfort } from '../../player/nsave/calm.ts';
import type { JackBeat, JackView } from '../carin/api.ts';
import { jacking } from '../carin/state.ts';
import { pullAway } from '../entry-cover/reach.ts';
import { frontTorn } from '../entry-cover/torn.ts';
import { driverOf, heroOf, voiceFor, type Person } from '../occupant.ts';
import { spot } from '../roadlife/state.ts';
import { JackFrame } from './frame.ts';
import { Rock } from './rock.ts';
import type { Car } from '../vehicle.ts';
import { takeoverAt } from './staged.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

const DOOR = 0.06, PULL = 0.52, SHOVE = 0.505, HOME = 1.1;
const FAR_DOOR = 0.3, FAR_SHUT = 1.45;
const LONGEST = 1.5, SWINGS = 0.52;
const SHOUTING = 1.5;
const TUG_GAP = 0.2, VOICE_GAP = 0.3;
const TAKEN = 0.25;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function footing(s: string | null | undefined) {
  const n = (s ?? '').toLowerCase();
  if (/grass|lawn|turf|leaf|leaves|meadow|field/.test(n)) return { scuff: 'scuff_soft', step: 'step_grass' };
  if (/dirt|gravel|sand|soil|mud|mulch|snow/.test(n)) return { scuff: 'scuff_loose', step: 'step_gravel' };
  if (/water/.test(n)) return { scuff: 'puddle_splash', step: 'step_water' };
  return { scuff: 'scuff_hard', step: 'step_asphalt' };
}

export class Feel {
  private ctx: Ctx;
  private rng: (() => number) | null = null;
  private view: JackFrame;
  private rock = new Rock();
  private j: JackView | null = null;
  private age = 0;
  private opened = false;
  private shut = false;
  private struggling = false;
  private struggled = false;
  private pulled = false;
  private tugs = 0;
  private tugAt = -9;
  private voiceAt = -9;
  private rolled = 0;
  private seen = 0;
  private shouter = -1;
  private shoutAt = -99;
  private feet = footing('');
  private high = false;
  private driver: Person | null = null;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.view = new JackFrame(ctx);
    ctx.events?.on?.('vehicle:carjack', (e) => this.beat(e.beat, e.vehicle));
    ctx.events?.on?.('ped:say', (e) => {
      if (e.text && e.ped && (e.ped.state as string) === 'drive') { this.shouter = e.ped.id; this.shoutAt = ctx.time; }
    });
  }

  private rand() { return (this.rng ??= this.ctx.rng?.('jackfeel') ?? Math.random)(); }
  private sound(name: string, volume: number, pitch = 1, at?: V3, who?: Person) {
    if (this.j && name.startsWith('car_door') && frontTorn(this.j.v, this.j.side)) return;
    const o = { volume, pitch: pitch * (0.96 + this.rand() * 0.08), ...(at ? { at } : {}), ...(who ? voiceFor(who) : {}) };
    this.ctx.services.audio?.play(name, o);
  }
  private buzz(k: number, ms: number) { this.ctx.input?.rumble?.(k, ms); }

  private door(out = 0.3, y = 1) {
    const { v, side } = this.j!;
    return spot(v, side * (v.size.x / 2 + out), y, v.seat.z + 0.2);
  }
  private get forced() { const s = this.j!.plan.style; return s === 'haul' || s === 'pushed'; }
  private get pushed() { return this.j!.plan.style === 'pushed'; }

  private voice(who: 'thief' | 'driver', name: string, volume: number) {
    if (who === 'driver' && this.shouter === this.j!.v.id && this.ctx.time - this.shoutAt < SHOUTING) return;
    this.voiceAt = this.age;
    const S = this.ctx.services, person = who === 'driver' ? this.driver ?? driverOf(S.characters, this.j!.v as Car) : heroOf(S.characters, this.ctx.config?.seed ?? 0, S.player?.character);
    this.sound(name, volume, 1, who === 'driver' ? this.door(0.1, 1.1) : undefined, person);
  }

  private nudge(way: number, k: number) {
    const P = this.ctx.services.player;
    if (!comfort.shake || !P?.cameraAccent || P.cameraShotActive) return;
    const rel = this.j!.v.yaw - P.cameraYaw;
    P.cameraAccent({ side: Math.cos(rel) * way * 0.05 * k, nod: -0.008 * k, fov: -0.8 * k, seconds: 0.28 });
  }

  private beat(b: JackBeat, vehicle: unknown) {
    if (coverTheftOff()) return;
    if (b === 'start') { const j = jacking(); if (j && j.v === vehicle) this.begin(j); return; }
    const j = this.j;
    if (!j || j.v !== vehicle) return;
    if (b === 'end') { this.end(); return; }
    if (j.t > 2.5 || this.ctx.services.player?.vehicle !== j.v) return;
    switch (b) {
      case 'grab': this.grab(); break;
      case 'struggle': if (this.forced && !this.pulled) this.struggling = this.struggled = true; break;
      case 'tug': this.tug(); break;
      case 'freed': this.pull(); break;
      case 'out': this.land(); break;
      case 'seated': this.view.release(); break;
      default: { const never: never = b; void never; }
    }
  }

  private begin(j: JackView) {
    this.end();
    this.j = j;
    this.driver = driverOf(this.ctx.services.characters, j.v as Car);
    this.age = this.tugs = 0;
    this.tugAt = this.voiceAt = -9;
    this.rolled = j.v.speed || 0; this.seen = 0;
    this.opened = this.shut = this.struggling = this.struggled = this.pulled = false;
    const d = j.driver;
    this.feet = footing(this.ctx.services.world?.surfaceAt?.(d.x, d.z, d.y + 0.5));
    this.rock.begin(j.v);
    this.high = !!takeoverAt(j.v);
    if (!this.high) this.view.begin(j);
  }

  private end() {
    if (!this.j) return;
    this.view.release(); this.rock.end();
    this.j = null;
  }

  update(dt: number) {
    this.view.update(dt);
    const j = this.j;
    if (!j) return;
    const P = this.ctx.services.player;
    if (jacking() !== j || !j.v.alive || P?.vehicle !== j.v) { this.end(); return; }
    this.age += dt;
    const t = j.t, push = this.pushed;
    const jumped = t - this.seen > 0.6;
    this.seen = t;
    if (t > 2.5) { this.view.release(jumped); this.rock.update(dt, 0, 0, 0); return; }

    if (!this.opened && !push && t >= (j.haul ? DOOR : FAR_DOOR)) this.open();
    if (!j.haul && !push && !this.shut && t >= FAR_SHUT) { this.shut = true; this.sound('car_door', 0.5, 1, this.door(0)); }

    if (this.forced && !this.pulled && !this.struggling && !(j.plan.struggle > 0 && t < 0.75) && t >= (push ? SHOVE : PULL)) this.pull();
    const hard = Number.isFinite(j.struggle) ? clamp(j.struggle, 0, 1) : 0, sway = Number.isFinite(j.sway) ? clamp(j.sway, -1, 1) : 0;
    this.rock.update(dt, push && !this.pulled ? -j.side : j.side, sway, !this.forced ? 0 : this.pulled ? hard * 0.4 : hard);

    if (this.view.on) {
      const go = Math.abs(this.ctx.input?.axis?.('back', 'forward') ?? 0) > 0.1;
      if (Math.abs(pullAway(j.v.speed, this.rolled, this.age)) > 1.5 || (go && t > 1)) this.view.release(true);
      else if (t >= (push ? HOME + 0.2 : HOME)) this.view.release();
    }
  }

  private open() {
    const j = this.j!;
    this.opened = true;
    if (!j.haul) {
      this.sound('car_door_open', 0.8, 1.05, this.door(0));
      this.rock.shove(j.side, 0.5, 0.6);
      return;
    }
    this.sound('melee_heave', this.forced ? 0.9 : 0.6, 0.9);
    this.rock.shove(j.side, 0.35);
    if (this.age > TAKEN) this.buzz(0.18, 70);
  }

  private grab() {
    const j = this.j!;
    if (!this.forced) {
      if (j.plan.style === 'yield') this.sound('cloth', 1.3, 0.95);
      return;
    }
    if (this.pushed) return;
    this.sound('melee_guard', 0.55, 1.05);
    this.buzz(0.25, 80);
    this.rock.shove(j.side, 0.4, 0.5);
  }

  private tug() {
    if (!this.struggling) return;
    const j = this.j!, len = Math.min(LONGEST, j.plan.struggle || LONGEST), n = this.tugs++;
    if (n >= Math.max(1, Math.round(len / SWINGS)) || this.age - this.tugAt < TUG_GAP) return;
    this.tugAt = this.age;
    const way = this.pushed ? -j.side : j.side;
    const k = 0.7 + 0.3 * clamp(j.struggle || 0.7, 0, 1);
    if (this.high && n % 2 === 0) this.sound('step_metal', 0.9 * k, 1.05);
    if (n % 2 === 0) this.sound('body_rustle', 1.6 * k);
    else this.sound('melee_dodge', 0.8 * k, 0.9);
    if (this.age - this.voiceAt >= VOICE_GAP && n < 2) {
      if (n % 2 === 0) this.voice('thief', 'grunt_effort', 0.85 * k);
      else this.voice('driver', j.plan.temper === 'bold' ? 'grunt' : 'grunt_effort', 0.85 * k);
    }
    this.rock.shove(way, 0.5 * k, 0.5);
    if (n > 0 || this.pushed) this.buzz(0.3 * k, 90);
    this.nudge(way, 0.7 * k);
  }

  private pull() {
    if (this.pulled || !this.forced) return;
    const j = this.j!, k = this.struggled ? 1 : 0.75;
    this.pulled = true; this.struggling = false;
    this.sound(this.pushed ? 'melee_guard' : 'melee_heave', this.pushed ? 0.8 * k : 1 * k, this.pushed ? 0.9 : 0.85);
    this.voice('thief', 'grunt_effort', 1.1 * k);
    this.rock.shove(j.side, 0.9 * k, 0.8);
    this.buzz(0.45 * k, 140);
    this.nudge(j.side, 1.2 * k);
  }

  private land() {
    const j = this.j!, style = j.plan.style, at = this.door(0.7, 0.1);
    this.rock.shove(-j.side, this.forced ? 0.5 : 0.3, -0.6);
    if (style === 'yield') { if (!this.high) this.sound(this.feet.step, 1, 1, at); return; }
    if (!this.high) this.sound(this.feet.scuff, this.forced ? 1.6 : 1.1, 0.95, at);
    if (this.forced) {
      this.voice('driver', this.high ? 'grunt_heavy' : 'grunt', this.struggled ? 0.95 : 0.75);
      this.buzz(this.high ? 0.3 : 0.2, 80);
    }
  }
}

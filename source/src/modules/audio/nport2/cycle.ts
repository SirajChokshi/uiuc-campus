
import type { Ctx } from '../../../core/types.ts';
import type { RideState, Vehicle } from '../../vehicles/api.ts';
import type { Part, Stage } from '../action/stage.ts';
import { TAU, clamp, lerp, smoothstep } from '../dsp.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import type { Mixer, Voice } from '../mixer.ts';
import { CADENCE, HUBS, TICKS, type Family } from './cycle-sound.ts';

export interface Drive {
  pedals: boolean;
  fixed: boolean;
  chain: number; chainPitch: number;
  hub: number; teeth: number; hubPitch: number;
  creak: number;
  motor?: { family: Family; pitch: number; level: number;   idle: number; regen: number };
}

const BIKE: Drive = { pedals: true, fixed: false, chain: 1, chainPitch: 1, hub: 1, teeth: 7, hubPitch: 1, creak: 0.6 };
const drive = (o: Partial<Drive>): Drive => ({ ...BIKE, ...o });
const THROTTLE: Partial<Drive> = { pedals: false, chain: 0, hub: 0, creak: 0 };

export const DRIVES: Record<string, Drive> = {
  bike: BIKE,
  road: drive({ chain: 0.85, chainPitch: 1.12, hub: 1.1, teeth: 9, hubPitch: 1.1, creak: 0.4 }),
  mountain: drive({ chain: 1.05, chainPitch: 0.9, hub: 1.2, teeth: 10, hubPitch: 0.95, creak: 0.6 }),
  cruiser: drive({ chain: 1.1, chainPitch: 0.82, hub: 0.8, teeth: 5, hubPitch: 0.85, creak: 1 }),
  fixie: drive({ fixed: true, chain: 1.1, chainPitch: 0.95, hub: 0, creak: 0.6 }),
  ebike: drive({ chain: 0.7, hub: 0.8, creak: 0, motor: { family: 'assist', pitch: 1, level: 1, idle: 0.06, regen: 0 } }),
  cargo: drive({ chain: 0.6, chainPitch: 0.85, hub: 0.6, teeth: 6, hubPitch: 0.85, creak: 0, motor: { family: 'hub', pitch: 0.85, level: 0.95, idle: 0.12, regen: 0.3 } }),
  veo: drive({ ...THROTTLE, motor: { family: 'hub', pitch: 1, level: 1.05, idle: 0.24, regen: 0.6 } }),
  seated: drive({ ...THROTTLE, motor: { family: 'hub', pitch: 1.15, level: 1.05, idle: 0.25, regen: 0.6 } }),
  kick: drive({ ...THROTTLE, motor: { family: 'light', pitch: 1, level: 1.05, idle: 0.2, regen: 0.5 } }),
};

export function driveOf(v: Vehicle, cls?: string): Drive {
  if (cls && Object.hasOwn(DRIVES, cls)) return DRIVES[cls];
  if (v.kind === 'scooter') return DRIVES.seated;
  const id = v.modelId ?? '';
  if (/veo/.test(id)) return DRIVES.veo;
  return v.object?.userData?.electric === true ? (/cargo|fat/.test(id) ? DRIVES.cargo : DRIVES.ebike) : DRIVES.bike;
}

const GEARS = [3.2, 4.4, 5.6, 7, 8.6];
export const gearAt = (v: number) => { const i = GEARS.findIndex((g) => v / g < 1.45); return i < 0 ? GEARS.length - 1 : i; };

export const motorRate = (v: number) => 0.35 + 0.85 * (clamp(v, 0, 24) / 10) ** 0.85;

export function tickShare(i: number, rate: number) {
  const x = clamp(Math.log2(Math.max(rate, 1) / TICKS[0]), 0, TICKS.length - 1);
  return Math.sin(clamp(1 - Math.abs(x - i)) * Math.PI / 2);
}

export interface Pedalling { speed: number; gas: number; braking: boolean; effort: number; cadence?: number; air: boolean; skid: number; fallen: boolean }

const ease = (x: number, to: number, rate: number, dt: number) => x + (to - x) * (1 - Math.exp(-dt * rate));

export class Gearing {
  readonly d: Drive;
  load = 0;
  turning = 0;
  free = 0;
  regen = 0;
  revs = 0; crank = 0;
  stroke = 0;
  wheel = 0;
  gear = 0;
  caught = false; shifted = false; pushed = false;
  private last = NaN; private accel = 0; private on = false; private idle = 0; private sinceShift = 9;

  constructor(d: Drive) { this.d = d; }

  step(dt: number, p: Pedalling) {
    const d = this.d, v = Math.max(0, p.speed || 0), gas = p.fallen || p.braking || p.skid > 0.3 ? 0 : clamp(p.gas || 0), effort = clamp(p.effort || 0);
    this.caught = this.shifted = this.pushed = false;
    if (Number.isNaN(this.last)) { this.last = v; this.wheel = v; this.gear = gearAt(v); this.accel = gas * 3; }
    const dv = (v - this.last) / Math.max(dt, 1e-3); this.last = v;
    if (Math.abs(dv) < 40) this.accel = ease(this.accel, dv, 6, dt);
    this.wheel = p.air ? this.wheel * Math.exp(-dt * 0.3) : v;

    const on = gas > 0.1 && !p.air;
    if (on && !this.on && this.idle > 0.35 && v > 2 && d.pedals && !d.fixed) this.caught = true;
    this.idle = on ? 0 : this.idle + dt;
    this.on = on;

    const pull = lerp(0.55, 1, smoothstep(-0.3, 3.5, this.accel)) * lerp(1, 0.6, smoothstep(0.5, 1.5, -this.accel));
    const want = on ? gas * Math.min(1.25, pull + 0.4 * effort) : 0;
    this.load = ease(this.load, want, want > this.load ? 12 : 8, dt);

    if (d.pedals) {
      const driving = d.fixed ? !p.air && !p.fallen && v > 0.3 && p.skid < 0.3 : on;
      this.turning = ease(this.turning, driving ? 1 : 0, 25, dt);
      const guess = d.fixed ? Math.min(1.75, v / 7.5) : clamp((v / GEARS[gearAt(v)]) * (1 + 0.12 * effort), 0.7, 1.75);
      if (driving) this.revs = p.cadence && p.cadence > 0.3 ? p.cadence : guess;
      const before = Math.floor(this.crank * 2);
      if (driving) this.crank += this.revs * dt;
      this.pushed = Math.floor(this.crank * 2) !== before;
      if (this.crank > 1000) this.crank -= 1000;
      this.stroke = 0.5 + 0.5 * Math.cos(TAU * 2 * this.crank - 1.2);
      this.sinceShift += dt;
      if (!d.fixed && on && this.sinceShift > 0.5) {
        const g = gearAt(v) > this.gear ? gearAt(v - 0.15) : gearAt(v + 0.4);
        if ((g > this.gear && gearAt(v) > this.gear) || (g < this.gear && gearAt(v) < this.gear)) { this.gear = g; this.shifted = true; this.sinceShift = 0; }
      } else if (!on) this.gear = gearAt(v);
    }
    const coasting = d.hub > 0 && !on && !p.fallen && p.skid < 0.3 && p.speed > -0.2;
    this.free = ease(this.free, coasting ? 1 : 0, coasting ? 14 : 40, dt);

    const back = d.motor && !on && !p.air && !p.fallen && p.skid < 0.3 ? d.motor.regen * (p.braking ? 1 : 0.6 * smoothstep(1.5, 6, -this.accel)) * smoothstep(1.5, 5, v) : 0;
    this.regen = ease(this.regen, back, 8, dt);
  }
}

const sound = (n: string) => SOUNDS.get(n)!;
const CHAIN = sound('bike_chain'), HUB = sound('engine_bike'), MOTOR = sound('engine_scooter');

export class Cycle {
  readonly g: Gearing;
  readonly d: Drive;
  private m: Mixer;
  private dead = false;
  private all: Voice[] = [];
  private chain: Voice | null = null; private body: Voice | null = null; private pull: Voice | null = null;
  private hubs: Voice[] = [];

  constructor(m: Mixer, d: Drive) {
    this.m = m; this.d = d; this.g = new Gearing(d);
    const loop = (as: SoundDef, name: string, keep: (v: Voice) => void) => m.load(sound(name), (x) => {
      if (this.dead) return;
      const v = m.start(as, x, { volume: 0, cutoff: 6000 }, true);
      this.all.push(v); keep(v);
    });
    const M = d.motor;
    if (M) {
      loop(MOTOR, `drivetrain_${M.family}`, (v) => (this.body = v));
      loop(MOTOR, `drivetrain_${M.family}_strain`, (v) => (this.pull = v));
    }
    if (d.chain) loop(CHAIN, 'drivetrain_chain', (v) => (this.chain = v));
    if (d.hub) HUBS.forEach((n, i) => loop(HUB, n, (v) => (this.hubs[i] = v)));
    if (d.pedals) m.prewarm([...(d.fixed ? [] : ['drivetrain_catch', 'drivetrain_shift']), ...(d.creak ? ['drivetrain_creak'] : [])].map(sound));
  }

  private set(v: Voice | null | undefined, vol: number, rate: number, cut: number) {
    if (!v) return;
    if (vol < 0.004) { v.setVolume(0); return; }
    v.setVolume(vol); v.setPitch(rate); v.setCutoff(cut);
  }
  private click(name: string, volume: number) { if (volume > 0.05) this.m.play(sound(name), { volume, pitch: this.d.chainPitch }); }

  update(dt: number, p: Pedalling) {
    const g = this.g, d = this.d;
    g.step(dt, p);
    const v = g.wheel, moving = smoothstep(0.2, 2, v), hard = clamp(g.load, 0, 1.25), effort = clamp(p.effort || 0);

    if (this.chain) {
      const depth = lerp(0.25, 0.6, clamp(hard * 0.7 + effort * 0.5)), beat = 1 - depth * (1 - g.stroke);
      const force = d.fixed ? 0.4 + 0.75 * hard : 0.45 + 0.75 * hard;
      this.set(this.chain, d.chain * g.turning * moving * force * beat * 1.25, d.chainPitch * clamp(0.55 + (0.45 * g.revs) / CADENCE, 0.7, 1.35), 2200 + 4000 * hard + 1000 * g.stroke);
      if (g.caught) this.click('drivetrain_catch', 0.8 * d.chain);
      if (g.shifted) this.click('drivetrain_shift', 0.7 * d.chain);
      if (g.pushed && d.creak && hard > 0.9 && this.m.rng() < 0.4) this.click('drivetrain_creak', d.creak * lerp(0.4, 1, smoothstep(0.9, 1.25, hard)));
    }
    if (this.hubs.length) {
      const rate = v * d.teeth, vol = d.hub * g.free * smoothstep(0.4, 2.5, v) * lerp(1.1, 0.8, smoothstep(5, 14, v));
      for (let i = 0; i < this.hubs.length; i++) this.set(this.hubs[i], vol * tickShare(i, rate), d.hubPitch * clamp(rate / TICKS[i], 0.6, 1.6), 7000);
    }
    const M = d.motor;
    if (M) {
      const live = p.fallen ? 0 : (1 - clamp(p.skid)) * smoothstep(0.2, 2.5, v) * M.level * lerp(1, 0.85, smoothstep(8, 14, v));
      const rate = M.pitch * motorRate(v), beat = d.pedals ? 1 - 0.15 * (1 - g.stroke) * g.turning : 1;
      const spin = p.air ? 0.5 : 1;
      this.set(this.body, live * spin * beat * (M.idle + 0.3 * clamp(hard * 2) + 0.6 * hard + 0.5 * g.regen), rate, 1400 + 3000 * hard + 800 * g.regen);
      this.set(this.pull, live * spin * beat * (smoothstep(0.2, 1.2, hard) + 0.8 * g.regen), rate, 3000 + 3500 * hard);
    }
  }

  stop() { for (const v of this.all) v.stop(0.2); this.dead = true; this.all = []; this.hubs = []; this.chain = this.body = this.pull = null; }
}

const hosts = new WeakMap<Mixer, CycleHost>();

export const voicesCycle = (m: Mixer, v: Vehicle) => (v.kind === 'bike' || v.kind === 'scooter') && hosts.has(m);

class CycleHost implements Part {
  now: Cycle | null = null;
  private car: Vehicle | null = null;
  private cls = '';
  private ctx: Ctx; private s: Stage;
  private p: Pedalling = { speed: 0, gas: 0, braking: false, effort: 0, air: false, skid: 0, fallen: false };
  constructor(s: Stage) { this.s = s; this.ctx = s.ctx; }

  private gas(v: Vehicle) {
    const i = this.ctx.input, told = Math.max(0, v.throttle ?? 0);
    if (this.ctx.services.player.mode !== 'drive') return told;
    const asked = typeof i.axis === 'function' ? i.axis('back', 'forward') : i.held('forward') ? 1 : 0;
    return Math.max(clamp(asked), told);
  }

  update(dt: number) {
    const S = this.ctx.services, me = S.player, v = me?.vehicle ?? null;
    if (!v && !this.now) return;
    const ok = v && voicesCycle(this.s.m, v) && (v.kind === 'bike' || v.object?.userData?.electric !== false) && (v.health > 0 || Math.abs(v.speed) > 1) ? v : null;
    const r: Readonly<RideState> | null = ok && S.vehicles?.ride?.vehicle === ok ? S.vehicles.ride : null;
    const cls = r?.kind ?? '';
    if (ok !== this.car || (cls && cls !== this.cls)) {
      this.now?.stop();
      this.car = ok; this.cls = cls;
      this.now = ok ? new Cycle(this.s.m, driveOf(ok, cls)) : null;
    }
    if (!ok || !this.now) return;
    const p = this.p, sense = this.s.e.sense;
    p.speed = ok.speed || 0; p.gas = this.gas(ok); p.braking = !!ok.braking;
    p.effort = r ? r.effort : sense.boost ? 1 : 0; p.cadence = r?.cadence;
    p.air = !!(r?.hopping || ok.handling?.airborne); p.skid = r?.skid ?? 0; p.fallen = !!r?.fallen;
    this.now.update(dt, p);
  }
}

export const cycleOf = (m: Mixer) => hosts.get(m)?.now ?? null;

export function cycles(s: Stage): Part | null {
  const h = new CycleHost(s);
  hosts.set(s.m, h);
  return h;
}

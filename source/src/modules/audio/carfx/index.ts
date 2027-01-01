import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Ride } from '../action/cockpit.ts';
import { groundOf, handlingOf, throughCabin, type Cue, type Stuff } from '../action/model.ts';
import type { Shot } from '../action/voicing.ts';
import { clamp, lerp, mulberry, smoothstep, type Rng } from '../dsp.ts';
import { isHeavy, isOpen, type Engines } from '../engines.ts';
import type { Surface } from '../library.ts';
import type { Loop, Mixer, PlayOpts } from '../mixer.ts';
import { CarBank, isCarPack } from './bank.ts';
import { Latch, aftermath, crossing, driftCue, howlVolume, paved, puddleIn, roarOf, slamCues, strainOf } from './feel.ts';
import { owns } from './sounds.ts';

export type On = <K extends keyof GameEvents>(k: K, f: (p: GameEvents[K]) => void) => void;

class Wash {
  private loop: Loop | null = null; private name = ''; private idle = 0; private bank: CarBank;
  constructor(bank: CarBank) { this.bank = bank; }
  set(name: string, volume: number, pitch: number, dt: number, cutoff: number) {
    if (volume > 0.01 && owns(name)) {
      this.idle = 0;
      if (name !== this.name) { this.stop(); if ((this.loop = this.bank.loop(name, { volume: 0, pitch, cutoff }))) this.name = name; }
      if (this.loop) { this.loop.setVolume(volume); this.loop.setPitch(pitch); this.loop.setCutoff(cutoff); }
    } else if (this.loop) {
      this.loop.setVolume(0);
      if ((this.idle += dt) > 1.5) this.stop();
    }
  }
  stop() { this.loop?.stop(0.25); this.loop = null; this.name = ''; this.idle = 0; }
}

const banks = new WeakMap<Mixer, CarFx>();
export const carFxOf = (m: Mixer): CarFx | undefined => banks.get(m);

export function attachCarFx(ctx: Ctx, m: Mixer, e: Engines, on: On): CarFx | null {
  const had = banks.get(m);
  if (had) return had;
  let bank = m.clips instanceof CarBank ? m.clips : null;
  if (!bank) {
    const entries = ctx.assets?.entries?.values ? [...ctx.assets.entries.values()].filter(isCarPack) : [];
    if (!entries.length) return null;
    bank = new CarBank(m, ctx.assets, m.clips, entries, ctx.config?.seed ?? 1);
    bank.open = () => !!ctx.services.player?.vehicle;
    m.clips = bank;
  }
  const fx = new CarFx(ctx, m, e, bank, on);
  banks.set(m, fx);
  return fx;
}

export class CarFx {
  readonly bank: CarBank;
  private ctx: Ctx; private m: Mixer; private e: Engines; private rng: Rng;
  private car: Vehicle | null = null;
  private roar: Loop | null = null; private quiet = 0; private roarLevel = 0;
  private on: Surface = 'asphalt'; private next: Surface = 'asphalt'; private held = 0; private crossed = -9;
  private cell = 0; private splashed = -9; private bit = -9; private settled = -9;
  private crashed = -9; private struck = -9; private strain = 0; private clock = 0; private sweep = 2; private fresh = 0.5; private px = 0; private pz = 0;

  private howl: Wash; private rush: Wash; private drift = new Latch(); private flight = new Latch(); private snag = 3;

  constructor(ctx: Ctx, m: Mixer, e: Engines, bank: CarBank, on: On) {
    this.ctx = ctx; this.m = m; this.e = e; this.bank = bank; this.rng = mulberry(ctx.config?.seed ?? 1, 'carfx.feel');
    this.howl = new Wash(bank); this.rush = new Wash(bank);
    bank.swap = (name) => (name === 'glass_break' && m.ac.currentTime - this.struck < 0.25 ? 'crash_window' : undefined);
    on('vehicle:enter', () => bank.want());
    on('vehicle:wrecked', ({ vehicle: v }) => { if (v && v === ctx.services.player?.vehicle) this.struck = m.ac.currentTime; });
    on('vehicle:land', ({ vehicle: v, force, airTime }) => {
      if (!v || v !== this.car || !(force > 1.5) || isOpen(v.kind) || groundOf(this.on) === 'water') return;
      if (owns('chassis_slam')) for (const c of slamCues(this.on, force, airTime || 0, isHeavy(v.kind), e.ear.cabin)) bank.play(c.name, { volume: c.volume * (0.9 + this.rng() * 0.2), pitch: c.pitch, delay: c.delay });
      if (force > 4) this.settle(0.45 + smoothstep(4, 10, force) * 0.5, v, 0.3);
    });
  }

  private get full() { return this.m.maxVoices > 20; }

  tick(dt: number) {
    this.clock += dt;
    if ((this.sweep -= dt) > 0) return;
    this.sweep = 2;
    if (this.ctx.services.player?.vehicle) this.bank.want();
    this.bank.trim();
  }

  mount(v: Vehicle | null) {
    if (v === this.car) return;
    this.car = v; this.roar?.stop(0.25); this.roar = null; this.roarLevel = this.quiet = this.held = this.strain = 0;
    this.on = this.next = 'asphalt'; this.fresh = 0.5;
    this.howl.stop(); this.rush.stop(); this.drift.reset(); this.flight.reset(); this.snag = 3;
    if (v) this.bank.want();
  }

  private voice(o: PlayOpts, open = 14000, shut = 2000): PlayOpts {
    const c = this.e.ear.cabin;
    return c > 0.3 ? { ...o, cutoff: throughCabin(c, open, shut) } : o;
  }
  private settle(volume: number, v: Vehicle, delay = 0) {
    if (this.clock - this.settled < 1) return;
    if (this.bank.play('body_settle', { volume, pitch: isHeavy(v.kind) ? 0.9 : 1, delay: delay || undefined })) this.settled = this.clock;
  }

  private cue(c: Cue | null, scale: number, cutoff: number, pan?: number) {
    if (c) this.bank.play(c.name, this.voice({ volume: c.volume * scale * (0.9 + this.rng() * 0.2), pitch: c.pitch, pan }, 12000, cutoff));
  }

  route(shot: Shot): Shot {
    return (name, o) => {
      if (name === 'tire_gravel_kick' && groundOf(this.on) === 'soft' && this.bank.ready('turf_tear')) this.bank.play('turf_tear', { ...o, pitch: Math.max(0.9, o.pitch ?? 1) });
      else shot(name, o);
    };
  }

  get airy() { return this.bank.ready('speed_wind'); }
  get scrub() { return this.strain; }

  crash(me: Vehicle, k: number, stuff: Stuff, glance: boolean, pan?: number, harder = false) {
    if (isOpen(me.kind) || (this.clock - this.crashed < 0.25 && !harder)) return;
    this.crashed = this.clock; this.struck = this.m.ac.currentTime;
    if (k > 0.25) this.settled = this.clock;
    for (const c of aftermath(k, stuff, isHeavy(me.kind), glance, this.full, this.rng)) {
      this.bank.play(c.name, this.voice({ volume: c.volume, pitch: c.pitch, delay: c.delay, pan }, 14000, 4000));
    }
  }

  update(dt: number, v: Vehicle, r: Ride) {
    if (v !== this.car) this.mount(v);
    if (isOpen(v.kind)) return;
    const sp = r.speed, cab = r.ear.cabin, heavy = isHeavy(v.kind), h = r.driving ? handlingOf(v) : undefined;
    const g = groundOf(r.surface), deep = heavy ? 0.9 : 1, down = r.air ? 0 : 1;


    const { x, z } = v.position, jumped = Math.hypot(x - this.px, z - this.pz) > 15 + sp * dt;
    this.px = x; this.pz = z;
    if (jumped) this.fresh = 0.5;
    if (this.fresh > 0) { this.on = this.next = r.surface; this.fresh -= dt; }
    if (r.surface !== this.next) { this.next = r.surface; this.held = 0; }
    if (this.next !== this.on && (this.held += dt) >= 0.1) {
      const c = down && this.clock - this.crossed > 1.5 ? crossing(this.on, this.next, sp) : null;
      this.on = this.next;
      if (c) { this.crossed = this.clock; this.bank.play(c.name, this.voice({ volume: c.volume * lerp(1, 0.7, cab), pitch: (c.pitch ?? 1) * deep })); }
    }
    if (r.wet >= 0.5 && !r.closed && paved(this.on) && sp > 9 && down && this.clock - this.splashed > 2.5) {
      const cell = Math.floor(v.position.x / 7) * 7919 + Math.floor(v.position.z / 7);
      if (cell !== this.cell) {
        this.cell = cell;
        if (puddleIn(v.position.x, v.position.z, r.wet)) { this.splashed = this.clock; this.bank.play('puddle_hit', this.voice({ volume: 0.3 + smoothstep(9, 30, sp) * 0.5, pitch: deep * (0.95 + clamp(sp / 60) * 0.1) })); }
      }
    }

    const want = down && (this.full || sp > 16) ? roarOf(this.on, sp) * (heavy ? 1.1 : 1) * lerp(1, 0.75, cab) * this.e.cockpit.bed.road : 0;
    this.roarLevel += (want - this.roarLevel) * (1 - Math.exp(-dt * (want > this.roarLevel ? 5 : 9)));
    if (want > 0.02 && !this.roar) this.roar = this.bank.loop('roll_fast', { volume: 0, cutoff: 12000 });
    if (this.roar) {
      this.roar.setVolume(this.roarLevel);
      this.roar.setPitch(clamp(0.88 + sp / 200, 0.92, 1.12) * (heavy ? 0.92 : 1));
      this.roar.setCutoff(throughCabin(cab, 4000 + 9000 * clamp(sp / 40), 1800));
      this.quiet = want > 0.02 ? 0 : this.quiet + dt;
      if (this.quiet > 1.5) { this.roar.stop(0.3); this.roar = null; this.quiet = 0; }
    }

    const strain = h && g === 'hard' && down && this.bank.ready('tire_scrub') ? strainOf(h.load ?? 0, sp) : 0;
    this.strain += (strain - this.strain) * (1 - Math.exp(-dt * 8));

    const drift = h?.drift ?? 0, air = h?.airborne ? h.airTime ?? 0 : 0;
    if (owns('drift_bite')) this.cue(driftCue(this.drift.step(dt, drift > 0.5 && sp > 7, drift < 0.25 || sp < 4, 0.2), r.surface, this.drift.held, sp), lerp(1, 0.8, cab), 2000);
    const howl = g === 'hard' && down && drift > 0.25 ? howlVolume(drift, sp) * (1 - r.wet * 0.5) : 0;
    const Y = this.e.cockpit.tires.howl;
    this.howl.set('drift_howl', howl || (g === 'hard' && down && this.e.cockpit.burn.share > 0) ? Y.volume : 0, Y.pitch, dt, throughCabin(cab, 16000, 1600));
    if (owns('springs_unload') && this.flight.step(dt, air > 0.3 && sp > 6 && this.clock - this.crashed > 1, !h?.airborne, 0.05) === 'start') this.bank.play('springs_unload', { volume: 0.6 + clamp(sp / 30) * 0.5, pitch: heavy ? 0.8 : 1 });
    if (air > 0) this.rush.set('air_rush', smoothstep(0.15, 0.7, air) * smoothstep(6, 28, sp) * lerp(1.4, 0.8, cab), 0.8 + clamp(sp / 45) * 0.4, dt, throughCabin(cab, 16000, 1800));
    else this.rush.set('cabin_whistle', smoothstep(15, 45, sp) * smoothstep(0.5, 1, cab), 0.85 + clamp(sp / 60) * 0.3, dt, 16000);
    if (r.scrape < 0.15 || r.scrapeName === 'skid_grass') this.snag = 3;
    else if ((this.snag -= sp * dt) <= 0 && owns('panel_snag')) {
      this.snag = (this.full ? 4 : 9) + this.rng() * 12;
      this.cue({ name: 'panel_snag', volume: 0.25 + r.scrape * 0.5, pitch: heavy ? 0.82 : 1 }, 0.6 + this.rng() * 0.5, 2500, r.scrapePan || undefined);
    }

    const B = this.e.brakes;
    if (r.driving && this.full) {
      if (B.began && g === 'hard' && r.wet < 0.5 && this.clock - this.bit > 6) {
        this.bit = this.clock; this.bank.play('tire_chirp', this.voice({ volume: 0.25 + smoothstep(0.5, 1, B.began) * 0.2, pitch: deep }));
      }
      if (B.halted > 0.05 && this.clock - this.crashed > 1.5) this.settle(0.3 + B.halted * 0.5, v);
    }
  }
}

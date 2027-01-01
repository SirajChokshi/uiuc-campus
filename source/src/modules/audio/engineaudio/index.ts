
import type { Vehicle } from '../../vehicles/api.ts';
import type { Cockpit, Ride } from '../action/cockpit.ts';
import { handlingOf, type DriveIn, type Ear, type Gearbox, type Shift } from '../action/model.ts';
import type { Shot } from '../action/voicing.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp } from '../dsp.ts';
import type { Mixer } from '../mixer.ts';
import { bankOf, type EngineBank } from './bank.ts';
import { voiced } from '../nfurn/character.ts';
import type { Tune } from './classes.ts';
import { chooses } from '../move-speed/automatic.ts';
import { burnOf } from '../move-speed/burnout.ts';
import { Drivetrain, type Pedal } from './drivetrain.ts';
import { EngineVoice } from './voice.ts';

export interface Rig { readonly ready: boolean; update(gb: Gearbox, gain: number, ear: Ear, boost: number): void; stop(): void }

const PATIENCE = 0.6;
const HANDOVER = 0.6;

export class RecordedEngine implements Rig {
  readonly drive: Drivetrain;
  private readonly bank: EngineBank; private readonly make: () => Rig;
  private old: Rig | null = null;
  private voice: EngineVoice | null = null;
  private pedal: Pedal = { speed: 0, throttle: 0 };
  private waited = 0; private share = 0; private dt = 0; private dead = false;

  constructor(m: Mixer, bank: EngineBank, tune: Tune, def: SoundDef, make: () => Rig) {
    this.bank = bank; this.make = make;
    this.drive = new Drivetrain(tune);
    bank.hold(tune);
    const start = () => {
      const f = bank.peek(tune.family);
      if (this.dead || this.voice || !f) return;
      bank.sound(tune);
      this.voice = new EngineVoice(m, def, f, this.drive);
      this.share = this.old ? 0 : 1;
    };
    if (bank.peek(tune.family)) start();
    else void bank.load(tune.family).then(() => { start(); if (!this.dead && !this.voice) this.old ??= make(); });
  }

  get ready() { return !!this.voice || !!this.old?.ready; }
  get recorded() { return !!this.voice; }

  step(dt: number, d: DriveIn, box: Gearbox, v: Vehicle): Shift {
    this.dt = dt;
    if (!this.voice) {
      if (!this.old && (this.waited += dt) > PATIENCE) this.old = this.make();
      return box.step(dt, d);
    }
    const p = Object.assign(this.pedal, d);
    p.top = v.topSpeed || undefined; p.handbrake = !!handlingOf(v)?.handbrake; p.braking = !!v.braking;
    p.burn = burnOf(v); p.auto = chooses(v);
    return this.drive.step(dt, p, box);
  }

  cue(c: Cockpit, box: Gearbox, shift: Shift, r: Ride, out: Shot) {
    if (!this.voice) return c.engine(box, box.char, shift, r);
    if (!r.driving) return;
    const T = this.drive.tune;
    if (shift === 'up' && T.knock && this.drive.foot > 0.6 && this.bank.peek(T.family)?.by.has('shift')) out('gear_shift_hard', { volume: T.knock, delay: T.cut * 0.5 });
    if (box.stumbled && c.misfires) out('engine_misfire', { volume: 0.8 * (1 - 0.3 * r.ear.cabin) });
  }

  update(gb: Gearbox, gain: number, ear: Ear, boost: number) {
    if (this.voice) {
      this.share = clamp(this.share + this.dt / HANDOVER);
      this.voice.update(gb, gain * Math.sin(this.share * 1.5708), ear, boost);
      if (this.old && this.share >= 1) { this.old.stop(); this.old = null; }
    }
    this.old?.update(gb, this.voice ? gain * Math.cos(this.share * 1.5708) : gain, ear, boost);
  }

  stop() {
    if (this.dead) return;
    this.dead = true; this.voice?.stop(); this.old?.stop(); this.voice = this.old = null;
    this.bank.release(this.drive.tune);
  }
}
export type PlayerRig = Rig & Partial<Pick<RecordedEngine, 'step' | 'cue' | 'recorded' | 'drive'>>;

export function playerRig(m: Mixer, kind: string, def: SoundDef, make: () => Rig, model?: string): PlayerRig {
  const bank = bankOf(m), t = voiced(kind, model), tune = bank && t ? bank.settle(t) : null;
  return bank && tune ? new RecordedEngine(m, bank, tune, def, make) : make();
}

const looked = new WeakMap<EngineBank, number>();
export function tend(m: Mixer, all: readonly Vehicle[], riding: Vehicle | null, kindOf: (v: Vehicle) => string | null) {
  const bank = bankOf(m);
  if (!bank) return;
  bank.sweep();
  const now = m.ac.currentTime;
  if (riding || now < (looked.get(bank) ?? 0)) return;
  looked.set(bank, now + 0.5);
  let best: Tune | null = null, near = 14;
  for (const v of all) {
    if (!v?.position) continue;
    const d = m.dist(v.position);
    if (d >= near || Math.abs(v.speed) > 3) continue;
    const k = kindOf(v), own = k ? voiced(k, v.modelId) : null, t = own && bank.settle(own);
    if (t) { best = t; near = d; }
  }
  bank.expect(best);
  if (best) void bank.load(best.family);
}

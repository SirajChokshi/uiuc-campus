
import type { Vehicle } from '../../vehicles/api.ts';
import type { Ride } from '../action/cockpit.ts';
import { throughCabin, type Gearbox } from '../action/model.ts';
import type { Bed, Shot } from '../action/voicing.ts';
import { carFxOf } from '../carfx/index.ts';
import { clamp, lerp, mulberry, smoothstep, type Rng } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';

export const LOOSE = 60, AILING = 45, FAILING = 22;

const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-dt * rate));
const two = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';
const heavy = (v: Vehicle) => v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck';

export const ailingOf = (hp: number) => (hp > 0 && hp < AILING ? 0.25 + 0.75 * clamp((AILING - hp) / 40) : 0);
export const steamOf = (hp: number) => (hp <= 0 || hp >= 50 ? 0 : lerp(0.6, 1, smoothstep(50, 42, hp)) * lerp(1, 0.55, smoothstep(36, 20, hp)));

interface Rig { readonly recorded?: boolean; drive?: { load: number; rev: number } }

export class Wear {
  private readonly m: Mixer; private readonly rng: Rng = mulberry(11, 'nfurn.wear');
  private car: Vehicle | null = null;
  private hp = 100; private clock = 0; private cab = 0;
   
  choke = 0;
  private left = 0; private depth = 0; private next = 2; private own = 1;
  private beat = 0; private weak = 0; private limp = 0; private hunt = 0; private huntTo = 0; private huntT = 0;
  private stir = 0; private burst = 0; private flurry = 0; private vent = 0; private calm = 0;
  private speed = 0; private acc = 0; private slow = 0; private wheel = 0; private knocked = -9; private wasAir = false;

  constructor(m: Mixer) { this.m = m; }

  mount(v: Vehicle | null) {
    this.car = v; this.hp = v?.health ?? 100;
    this.choke = this.left = this.limp = this.weak = this.stir = this.burst = this.vent = this.acc = this.slow = this.wheel = 0;
    this.speed = Math.abs(v?.speed ?? 0); this.own = 1; this.next = 1.5; this.calm = 0.5; this.wasAir = false;
  }

  private get full() { return this.m.maxVoices > 20; }

  private play(name: string, volume: number, pitch = 1, o: PlayOpts = {}) {
    const p: PlayOpts = { ...o, volume: volume * lerp(1, 0.75, this.cab), pitch: pitch * (this.car && heavy(this.car) ? 0.82 : 1) };
    if (this.cab > 0.3) p.cutoff = Math.min(o.cutoff ?? Infinity, throughCabin(this.cab, 12000, 2200));
    const bank = carFxOf(this.m)?.bank;
    if (bank?.play(name, p)) return;
    const d = SOUNDS.get(name);
    if (d) this.m.play(d, p);
  }

  private miss(len: number, depth: number) { this.left = len; this.depth = depth; }

  private cough(v: Vehicle, volume: number, pitch: number, out: (o: PlayOpts) => void) {
    const ill = clamp(1 - v.health / FAILING);
    this.miss(0.2 + ill * 0.25, 1);
    this.stir = Math.max(this.stir, 0.5);
    out({ volume: volume * 0.8 * lerp(1, 0.7, this.cab), pitch: pitch * (heavy(v) ? 0.8 : 1), cutoff: this.cab > 0.3 ? throughCabin(this.cab, 12000, 1800) : undefined });
    if (this.full) this.play('hit_mass', 0.12 + ill * 0.1, 1.25, { cutoff: 900, force: true });
  }

  request(v: Vehicle, name: string, o: PlayOpts): boolean {
    if (two(v) || !(v.health < LOOSE)) return false;
    if (v !== this.car) this.mount(v);
    if (name === 'impact_soft' && o.pitch !== undefined) this.jolt(0.4 + clamp(((o.volume ?? 0.8) - 0.6) / 1.4) * 0.6);
    if (name !== 'engine_misfire' || o.pitch === undefined || v.health >= FAILING) return false;
    this.cough(v, o.volume ?? 1, o.pitch, (p) => this.m.play(SOUNDS.get(name)!, p));
    return true;
  }

  jolt(k: number) {
    const v = this.car;
    if (!v || two(v) || !(v.health < LOOSE)) return;
    this.stir = Math.max(this.stir, clamp(k));
    this.knock(clamp((LOOSE - v.health) / 50), k, 0.06);
  }

  private knock(loose: number, k: number, delay = 0) {
    if (this.clock - this.knocked < 0.7 || loose < 0.15) return;
    this.knocked = this.clock;
    const r = this.rng(), vol = (0.35 + 0.65 * loose) * (0.6 + 0.5 * k), pan = (this.rng() - 0.5) * 0.8;
    const o = { delay: delay || undefined, pan };
    const rec = !!carFxOf(this.m)?.bank.ready('body_settle');
    if (!rec) this.play('hit_plastic', 0.22 * vol, 0.9 + r * 0.3, o);
    else if (r < 0.4) this.play('body_settle', 1.3 * vol, 1.05 + this.rng() * 0.2, o);
    else if (r < 0.75) this.play('hit_plastic', 0.35 * vol, 0.95 + this.rng() * 0.25, o);
    else this.play('crash_settle', 0.8 * vol, 1 + this.rng() * 0.15, o);
  }

  engine(dt: number, v: Vehicle, box: Gearbox, rig: Rig, gas: number, alone: boolean, shot: Shot): number {
    const hp = v.health ?? 100, ill = ailingOf(hp);
    if (ill <= 0 || two(v)) return 1;
    if (v !== this.car) this.mount(v);
    const sp = Math.abs(v.speed) || 0, idle = 1 - smoothstep(1, 6, sp), pull = smoothstep(0.2, 0.7, gas);

    if (alone && hp < FAILING && gas > 0.5 && sp > 3 && (this.own -= dt) <= 0) {
      const k = 1 - hp / FAILING;
      this.own = 2.8 - k * 1.4 + this.rng();
      this.cough(v, 0.7 + k * 0.4, 0.85 + this.rng() * 0.25, (o) => shot('engine_misfire', o));
    }
    if ((this.next -= dt * (0.5 + pull)) <= 0 && this.left <= 0) {
      this.next = lerp(4.5, 1.4, ill) * (0.5 + this.rng());
      this.miss(0.1 + 0.12 * this.rng(), 0.4 + 0.35 * ill);
    }
    this.left -= dt;
    this.choke = this.left > 0 ? ease(this.choke, this.depth, 40, dt) : ease(this.choke, 0, 7, dt);

    const D = rig.recorded ? rig.drive : undefined, rev = D?.rev ?? box.rev;
    if ((this.beat -= dt) <= 0) {
      this.beat = lerp(0.24, 0.1, clamp(rev)) * (0.7 + 0.6 * this.rng());
      this.weak = this.weak > 0.2 ? 0 : this.rng() < 0.35 + 0.4 * ill ? 0.4 + 0.6 * this.rng() : 0;
    }
    this.limp = ease(this.limp, this.weak, 30, dt);
    if ((this.huntT -= dt) <= 0) { this.huntT = 0.3 + this.rng() * 0.7; this.huntTo = this.rng() * 2 - 1; }
    this.hunt = ease(this.hunt, this.huntTo, 4, dt);

    const rough = ill * lerp(0.18, 0.5, idle);
    box.wobble *= 1 - 0.11 * this.choke * (1 - 0.5 * idle) - 0.015 * ill * this.limp + 0.05 * ill * idle * this.hunt;
    if (D) D.load *= 1 - 0.9 * this.choke;
    else box.power *= 1 - 0.9 * this.choke;
    return (1 - rough * this.limp) * (1 - 0.55 * this.choke) * (1 + 0.4 * rough) * (1 + 0.15 * ill * idle * this.hunt);
  }

  body(dt: number, v: Vehicle, r: Ride, rattle: Bed, steam: Bed, rough: number, down: number) {
    if (v !== this.car) this.mount(v);
    const hp = v.health ?? 100, sp = r.speed, loose = two(v) ? 0 : clamp((LOOSE - hp) / 50);
    const roll = smoothstep(3, 18, sp) * down, pitch = 0.8 + clamp(sp / 30) * 0.4;
    this.cab = r.ear.cabin; this.clock += dt;
    if (loose <= 0) {
      this.hp = hp; this.speed = sp; this.stir = this.burst = this.vent = 0; this.wasAir = r.air;
      rattle.set('chassis_rattle', rough * roll, pitch, dt);
      steam.set('steam', 0, 1.2, dt);
      return;
    }

    if (hp < this.hp - 1) { this.vent = clamp(this.vent + 0.4 + (this.hp - hp) / 25); this.stir = 1; this.knocked = this.clock; }
    this.hp = hp;
    this.vent = Math.max(0, this.vent - dt / 8);
    if (this.wasAir && !r.air) this.jolt(0.8);
    this.wasAir = r.air;

    const dv = clamp((sp - this.speed) / dt, -20, 20); this.speed = sp;
    this.acc = ease(this.acc, dv, 8, dt); this.slow = ease(this.slow, this.acc, 2.5, dt);
    this.calm -= dt;
    const h = v.handling, turn = smoothstep(4, 9, Math.abs(h?.lateral ?? 0));
    const shove = this.calm > 0 ? 0 : Math.max(smoothstep(1.5, 5, Math.abs(this.acc - this.slow)), turn * 0.6);
    if (shove > 0.55 && sp > 3 && down) this.knock(loose, shove * 0.7);
    this.stir = Math.max(shove * 0.7, this.stir - dt * 1.6);

    if ((this.flurry -= dt) <= 0) { this.flurry = lerp(2.6, 0.9, loose) * (0.4 + 1.2 * this.rng()); this.burst = 0.5 + 0.5 * this.rng(); }
    this.burst = Math.max(0, this.burst - dt * 2.2);
    const shaken = Math.max(this.stir, this.burst * 0.8);
    const shake = loose * (0.45 * roll + 0.85 * shaken * smoothstep(1, 8, sp) * down);
    rattle.set('chassis_rattle', rough * roll + shake, pitch, dt, this.cab > 0.3 ? throughCabin(this.cab, 14000, 3500) : 0);

    const bent = clamp((FAILING + 6 - hp) / 20);
    if (bent > 0 && down && hp > 0 && (this.wheel += sp * dt) > (heavy(v) ? 3 : 2.1)) {
      this.wheel = 0;
      const k = smoothstep(1, 2.5, sp) * (1 - smoothstep(7, 12, sp));
      if (k > 0.1) this.play('road_joint', (0.4 + 0.45 * bent) * k, 0.8, { pan: 0.45, cutoff: 2500, force: true });
    }

    const s = r.driving && !r.electric ? steamOf(hp) : 0;
    const breathe = 1 + 0.18 * Math.sin(this.clock * 2.3) * Math.sin(this.clock * 0.9 + 1);
    const level = s * (0.13 + 0.3 * this.vent) * breathe * lerp(1, 1.5, smoothstep(4, 25, sp)) * lerp(1, 0.7, this.cab);
    steam.set('steam', level, 0.85 + 0.2 * this.vent, dt, throughCabin(this.cab, 4500 + 3500 * this.vent, 1500));
  }
}

const all = new WeakMap<Mixer, Wear>();
export function wearOf(m: Mixer): Wear {
  let w = all.get(m);
  if (!w) all.set(m, (w = new Wear(m)));
  return w;
}

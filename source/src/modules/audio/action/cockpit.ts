import type { Vehicle } from '../../vehicles/api.ts';
import { RoadBed } from '../nsound/roadbed.ts';
import { breezeOf } from '../carfx/feel.ts';
import { carFxOf, type CarFx } from '../carfx/index.ts';
import { Grind } from '../ncol1/grind.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { wearOf } from '../nfurn/wear.ts';
import type { Surface } from '../library.ts';
import { treadShare } from '../nport2/tread.ts';
import type { Mixer } from '../mixer.ts';
import { WetRoad } from '../nbridge1/wetroad.ts';
import { groundOf, rollLevel, rollOf, throughCabin, windLevel, type Character, type Ear, type Gearbox, type Shift } from './model.ts';
import { KNOCKS } from './contact.ts';
import { Tires } from '../ncol1/tires.ts';
import { Bed, warm, warmUnder, type Shot } from './voicing.ts';
import { Verge } from '../ncol1/verge.ts';
import { Burn } from '../move-speed/burnout.ts';
import { Seams } from '../move-speed/seams.ts';

export interface Ride { speed: number; forward: number; gas: number; slip: number; surface: Surface; wet: number; boost: boolean; air: boolean; closed: boolean; electric: boolean; driving: boolean; ear: Ear; scrape: number; scrapeName: string;
    scrapePan?: number }

const WARM = ['gear_shift', 'gear_shift_hard', 'gear_shift_heavy', 'exhaust_crackle', 'exhaust_burble', 'turbo_blowoff', 'turbo_flutter', 'backfire', 'boost_surge', 'engine_misfire', 'bump_suspension', 'bump_bike', 'road_joint', 'tire_gravel_kick', 'tire_chirp', 'whoosh_car', 'whoosh_heavy', 'whoosh_post',
  'hit_mass', 'hit_cabin', 'hit_crumple', 'hit_plastic', 'hit_debris', 'hit_sideswipe', 'hit_pole', 'hit_hollow', 'hit_tree', 'hit_masonry', 'hit_fence', 'hit_hedge', 'wreck_ignite',
  'road_noise', 'road_concrete', 'road_pavers', 'road_grass', 'road_gravel', 'road_rough', 'tire_scrub', 'skid_grass', 'speed_wind', 'scrape_loop', 'grind_wall'];

export class Cockpit {
  vehicle: Vehicle | null = null;
  private m: Mixer; private shot: Shot;
  private roll: Bed; private spray: Bed; private wind: Bed; private scrub: Bed; private rattle: Bed; private whine: Bed; private grind: Bed; private steam: Bed;
  private beds: Bed[];
  readonly bed = new RoadBed();
  boosting = 0;
  readonly tires = new Tires();
  readonly burn = new Burn();
  private sinceBoost = 9;
  private seams = new Seams();
  readonly wetRoad = new WetRoad();
  private lastDown = -9; private lastSoft = -9; private clock = 0; private flare = -9; private ground = 0; private touched = -9;
  private popping = 0;
  private gust = 0;
  readonly grinding = new Grind();
  private warmed = false;
  readonly verge: Verge;
  misfires = true;
  private fx: CarFx | null = null;

  constructor(m: Mixer, shot: Shot) {
    this.m = m; this.shot = shot;
    [this.roll, this.spray, this.wind, this.scrub, this.rattle, this.whine, this.grind, this.steam] = this.beds = Array.from({ length: 8 }, () => new Bed(m));
    this.grind.pan = 0;
    this.verge = new Verge(m);
  }
  private get full() { return this.m.maxVoices > 20; }

  mount(v: Vehicle | null) {
    if (v === this.vehicle) return;
    for (const b of this.beds) b.stop();
    this.verge.stop();
    this.fx?.mount(v);
    this.vehicle = v; this.boosting = 0; this.seams.reset(); this.popping = 0;
    if (v && !this.warmed) { this.warmed = true; warm(this.m, WARM); warm(this.m, KNOCKS); warmUnder(this.m); }
  }

  private say(name: string, volume: number, r: Ride, pitch = 1, delay = 0, pan?: number) {
    this.shot(name, { volume: volume * lerp(1, 0.7, r.ear.cabin), pitch, delay: delay || undefined, cutoff: r.ear.cabin > 0.3 ? throughCabin(r.ear.cabin, 12000, 1800) : undefined, pan });
  }

  engine(gb: Gearbox, c: Character, shift: Shift, r: Ride) {
    if (!r.driving) return;
    const rng = this.m.rng, cvt = !!gb.spec.cvt;
    if (shift === 'up' && !cvt) {
      const hard = gb.load > 0.6;
      if (hard) this.shot(c.shift, { volume: lerp(0.5, 0.95, c.diesel ? 0.8 : c.sport) });
      else if (this.clock - this.lastSoft > 1.5) { this.lastSoft = this.clock; this.shot(c.diesel ? c.shift : 'gear_shift', { volume: 0.35 }); }
      if (hard && c.turbo && !c.diesel && gb.boost > 0.5 && rng() < c.turbo * 0.7) this.say('turbo_blowoff', 0.6, r);
      else if (hard && c.sport >= 0.8) this.say('backfire', 0.5, r);
    } else if (shift === 'down' && !cvt && r.speed > 6 && this.clock - this.lastDown > 0.8) {
      this.lastDown = this.clock;
      if (c.sport >= 0.4 || c.diesel) this.shot('gear_shift', { volume: 0.45, pitch: 0.9 });
      if (c.pops && gb.rev > 0.3 && r.gas < 0.5 && rng() < c.pops * 0.5) this.say('backfire', 0.35, r, 1, 0.12);
    }
    if (gb.lifted) {
      if (c.turbo && !c.diesel && gb.boost > 0.45) this.say(gb.pull > 0.75 || this.boosting > 0.3 ? 'turbo_flutter' : 'turbo_blowoff', 0.6 + gb.boost * 0.5, r);
      if (c.pops && rng() < c.pops) { this.say(c.pop, 0.5 + gb.pull * 0.6, r, 0.9 + gb.rev * 0.2, 0.08); this.popping = 1.6; }
      else if (!c.diesel && !cvt && gb.pull > 0.7) this.say('exhaust_burble', 0.35, r, 1.2, 0.1);
    }
    if (this.popping > 0 && r.gas < 0.2 && c.sport >= 0.8 && gb.rev > 0.45 && this.popping < 0.6) { this.popping = 0; this.say(c.pop, 0.4, r, 0.85); }
    if (gb.stumbled && this.misfires) this.say('engine_misfire', 0.8, r);
  }

  update(dt: number, v: Vehicle, r: Ride) {
    this.clock += dt; this.popping -= dt; this.sinceBoost += dt;
    if (!this.fx && (this.fx = carFxOf(this.m) ?? null)) this.shot = this.fx.route(this.shot);
    this.bed.step(dt, v, r.speed, r.gas, r.electric);
    this.fx?.update(dt, v, r);
    const { speed: sp, ear, surface } = r, cab = ear.cabin;
    const two = v.kind === 'bike' || v.kind === 'scooter', open = two || !r.closed, heavy = v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck';
    const g = groundOf(surface), scale = (two ? 0.4 : heavy ? 1.15 : 1) * (g === 'hard' && surface !== 'brick' && surface !== 'wood' ? 0.85 : 0.6), down = r.air ? 0 : 1, deep = two ? 1.35 : heavy ? 0.82 : 1;
    const muffle = throughCabin(cab, 16000, 1300);

    this.wetRoad.update(this.m, dt, v, r, this.spray, this.beds);

    const was = this.boosting;
    this.boosting += ((r.boost ? 1 : 0) - this.boosting) * (1 - Math.exp(-dt * (r.boost ? 6 : 3)));
    if (r.boost && was < 0.05 && !r.electric && this.sinceBoost > 1.5) { this.sinceBoost = 0; this.say('boost_surge', 0.6, r, heavy ? 0.75 : 1, 0.02); }

    const rl = rollLevel(surface, sp * (two ? 1.6 : 1)) * down * treadShare(this.m, v);
    const ref = this.roll.loop?.voice?.speed ?? (g === 'hard' ? 20 : 10);
    const rollPitch = clamp(0.75 + (sp / ref) * 0.25, 0.6, 1.35) * deep;
    this.roll.set(rollOf(surface), rl * scale * (open ? 1 : 0.9) * this.bed.roll(g === 'hard' && surface !== 'brick' && surface !== 'wood'), rollPitch, dt, throughCabin(cab, 16000, 2200));
    const wet = g === 'hard' ? r.wet : g === 'loose' ? r.wet * 0.3 : 0;
    this.spray.set('road_wet', (wet * smoothstep(2, 25, sp * (two ? 2 : 1)) * 0.7) * scale * this.bed.spray * down * lerp(1, 0.7, cab), clamp(0.8 + sp / 60, 0.8, 1.4), dt, muffle);
    if (surface === 'concrete' && down && this.full) this.seams.step(dt, v, sp, scale, deep, this.bed.road, cab, !!this.fx?.bank.ready('road_joint'), this.m.rng, this.shot);
    if (g === 'hard' && !two) this.scrub.set('tire_scrub', this.tires.scrub.volume * down, this.tires.scrub.pitch, dt, this.tires.scrub.cutoff);
    else this.scrub.set('', 0, 1, dt);
    if (!two && r.gas > 0.7 && sp < 12 && r.slip > 0.3 && this.clock - this.flare > 2 && (g === 'loose' || g === 'soft')) { this.flare = this.clock; this.say('tire_gravel_kick', 0.9, r, g === 'soft' ? 0.85 : 1); }

    if (!two) this.verge.update(dt, v, sp, down, deep, cab);

    this.gust = clamp(this.gust * (1 - dt * 1.5) + (this.m.rng() - 0.5) * Math.sqrt(dt) * 0.8, -0.4, 0.4);
    const sideways = two ? 0 : smoothstep(0.3, 1, r.slip) * smoothstep(12, 25, sp) * 0.25;
    const wl = (!open && this.fx?.airy ? breezeOf(sp) : windLevel(sp, open)) * (1 + 0.3 * this.boosting) + sideways;
    this.wind.set('speed_wind', wl * (open ? 0.7 : 0.85) * this.bed.wind * (1 + this.gust * 0.5) * lerp(1, 0.7, cab), 0.75 + clamp(sp / (open ? 20 : 60)) * 0.45, dt, throughCabin(cab, 1800 + 9000 * clamp(wl), 900));

    const hp = v.health ?? 100, hurt = two ? 0 : clamp((60 - hp) / 50);
    const rough = g === 'soft' || g === 'loose' ? 1 : surface === 'brick' ? 0.6 : 0;
    if (!two && (this.full || hurt > 0)) wearOf(this.m).body(dt, v, r, this.rattle, this.steam, rough * (heavy || v.kind === 'van' || v.kind === 'pickup' ? 1 : 0.45), down);
    else { this.rattle.set('', 0, 1, dt); this.steam.set('steam', 0, 1.2, dt); }
    this.whine.set('reverse_whine', !two && !r.electric && r.forward < -1 ? smoothstep(1, 8, -r.forward) * (heavy ? 1.3 : 0.8) : 0, clamp(0.3 - r.forward * 0.14, 0.3, 1.8), dt);

    const sc = r.scrape;
    if (sc > 0.05 && this.ground <= 0.01 && this.clock - this.touched > 1) { const [n, vol, p] = this.grinding.opening(r.scrapeName, sc, deep); this.say(n, vol, r, p, 0, r.scrapePan || undefined); }
    if (sc > 0.05) this.touched = this.clock;
    this.ground = sc;
    this.grind.pan = r.scrapePan ?? 0;
    this.grinding.set(this.grind, r.scrapeName, sc, sp, deep, cab, dt);
  }
}

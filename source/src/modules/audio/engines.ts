import { voicesCycle } from './nport2/cycle.ts';
import { allows } from '../../core/peaceful.ts';
import { friendlyNow } from './peaceful-audio/friendly.ts';
import type { V3 } from '../../core/physics.ts';
import type { Vehicle, VehicleKind } from '../vehicles/api.ts';
import { isHushed } from '../traffic/nchase/scene.ts';
import { rivalFor, type Rival } from './nfurn/rivals.ts';
import { Cockpit, type Ride } from './action/cockpit.ts';
import { Street } from './nfence/street.ts';
import { Gearbox, characterOf, handlingOf, skidOf, throughCabin, type DriveIn, type Ear } from './action/model.ts';
import { EngineRig } from './action/rig.ts';
import { Sirens } from './nsound/sirens.ts';
import { Brakes } from './carfx/feel.ts';
import { carFxOf } from './carfx/index.ts';
import { clamp, smoothstep } from './dsp.ts';
import { Airflow } from './nroad/airflow.ts';
import { playerRig, tend, type PlayerRig } from './engineaudio/index.ts';
import { passingFor, type Passing } from './nfurn/passing.ts';
import { ENGINES, MOPED, MOPED_BANDS, SOUNDS, engineBaseRpm, surfaceOf, type EngineSpec, type Surface } from './library.ts';
import type { Loop, Mixer, PlayOpts, Voice } from './mixer.ts';
import { motorFor, type Motor as ElectricDrive } from './nfurn/motor.ts';
import { doppler, layerWeights, revEngine, type Drive } from './model.ts';
import { wearOf } from './nfurn/wear.ts';

export const isHeavy = (k: VehicleKind) => k === 'bus' || k === 'truck' || k === 'firetruck';
export const isOpen = (k: VehicleKind) => k === 'bike' || k === 'scooter';
export const isEmergency = (k: VehicleKind) => k === 'police' || k === 'ambulance' || k === 'firetruck';

export const isElectric = (v: Vehicle) => { const e = v.object?.userData?.electric as boolean | undefined; return typeof e === 'boolean' ? e && v.kind !== 'bike' : v.kind === 'scooter'; };
export const isMoped = (v: Vehicle) => v.kind === 'scooter' && !isElectric(v);
export const isCart = (v: Vehicle) => v.kind === 'hatchback' && /\bcart\b/i.test(v.name ?? '');
export const isOpenAir = (v: Vehicle) => isOpen(v.kind) || isCart(v);

interface Motor { name: string; spec: EngineSpec; pitch: [number, number]; gain: [mine: number, other: number]; bands?: Record<string, number> }
const burner = (name: string, spec: EngineSpec, bands?: Record<string, number>): Motor => ({ name: `engine_${name}`, spec, pitch: [1, 0], gain: [1, 1], bands });
const COMBUSTION = Object.fromEntries(Object.entries(ENGINES).map(([k, e]) => [k, burner(k, e)]));
const electric = (name: string, top: number, pitch: [number, number], gain: [number, number]): Motor => ({ name: `engine_${name}`, spec: { ...ENGINES.scooter, gears: [top] }, pitch, gain });
const MOTORS = {
  bus: electric('bus_electric', 16, [0.6, 0.9], [0.45, 0.6]),
  car: electric('car_electric', 30, [0.5, 1.6], [0.45, 0.6]),
  cart: electric('cart_electric', 9, [0.6, 1.2], [0.5, 0.6]),
  scooter: electric('scooter', ENGINES.scooter.gears[0], [0.4, 1.1], [0.35, 0.35]),
  bike: { name: 'engine_bike', spec: ENGINES.bike, pitch: [0.6, 0.7], gain: [0.7, 0.7] } as Motor,
  moped: burner('moped', MOPED, MOPED_BANDS),
};

export function motorOf(v: Vehicle): Motor {
  if (v.kind === 'bike') return MOTORS.bike;
  if (isMoped(v)) return MOTORS.moped;
  if (isElectric(v)) return v.kind === 'scooter' ? MOTORS.scooter : isCart(v) ? MOTORS.cart : isHeavy(v.kind) ? MOTORS.bus : MOTORS.car;
  return Object.hasOwn(COMBUSTION, v.kind) ? COMBUSTION[v.kind] : COMBUSTION.sedan;
}
export function hornOf(v: Vehicle) {
  const k = v.kind;
  return k === 'bike' ? 'bike_bell' : isMoped(v) ? 'horn_moped' : k === 'scooter' || isCart(v) ? 'horn_scooter' : isHeavy(k) ? 'horn_truck' : 'horn';
}

export interface DriverInput { vehicle: Vehicle | null; driving: boolean; throttle: number; handbrake: boolean; wet: number; surfaceAt: (x: number, z: number, y: number) => string }

class Engine {
  readonly drive: Drive = { rpm: 0, gear: 0, load: 0, shift: 0 };
  readonly motor: Motor;
  layers: { v: Voice; rpm: number }[] = [];
  rival: Rival | null = null;
  chain: Voice | null = null;
  pedal = 0;
  other: Passing | null = null;
  rig: PlayerRig | null = null;
  box: Gearbox | null = null;
  readonly ev: ElectricDrive | null;
  dead = false;
  fade = 0;
  readonly mine: boolean;
  constructor(m: Mixer, v: Vehicle, mine: boolean, delay: number) {
    const motor = (this.motor = motorOf(v)), spec = motor.spec;
    this.mine = mine; this.fade = -delay * 2;
    const def = SOUNDS.get(motor.name)!;
    if ((this.ev = motorFor(m, def, mine))) return;
    const o: PlayOpts = { at: mine ? null : lift(v), volume: 0, range: def.range, cutoff: 4000, outside: !mine };
    if (mine && spec.cyl) {
      const kind = motor.name.slice(7), c = characterOf(kind);
      this.box = new Gearbox(spec, c); this.rig = playerRig(m, kind, def, () => new EngineRig(m, kind, def, spec, c, motor.bands), v.modelId);
      return;
    } else if ((this.rival = rivalFor(m, v, mine, def, spec, o, this))) return;
    if (mine && voicesCycle(m, v)) return;
    if (v.kind === 'bike' && mine) {
      const c = SOUNDS.get('bike_chain')!;
      m.load(c, (b) => { if (!this.dead) this.chain = m.start(c, b, { volume: 0 }, true); });
    }
    if ((this.other = passingFor(m, v, mine, def, spec, o, this))) return;
    m.loadLayers(def, (all) => {
      if (this.dead || !all.length) return;
      const use = mine ? all : [all[Math.floor((all.length - 1) / 2)]];
      for (const c of use) this.layers.push({ v: m.start(def, c, mine ? o : { ...o, at: lift(v) }, true), rpm: c.rpm ?? (c.authored ? spec.idle * 1.6 : motor.bands?.[motor.name] ?? engineBaseRpm(spec)) });
    });
  }
  stop() { this.dead = true; this.rig?.stop(); this.ev?.stop(); this.chain?.stop(0.2); this.chain = null; for (const l of this.layers) l.v.stop(0.3); this.layers = []; }
}

const lift = (v: Vehicle): V3 => ({ x: v.position.x, y: v.position.y + 0.8, z: v.position.z });

interface Track {
  v: Vehicle; engine: Engine | null; siren: Loop | null; sirenName: string; skid: Loop | null; skidName: string; roll: Loop | null; rollName: string; beep: Loop | null;
  speed: number; yaw: number; x: number; z: number; accel: number; yawRate: number; slip: number; surface: Surface; surfT: number; wasMoving: boolean; squealed: boolean; lastDist: number; close: number; mine: boolean; audibleSiren: boolean;
}

export class Engines {
  readonly tracks = new Map<Vehicle, Track>();
  max = 6;
  maxSirens = 3;
  shot: (name: string, o: PlayOpts) => void;
  private m: Mixer;
  private pickT = 0;
  private startDelay = 0;
  traffic = 0;
  elsewhere: ((v: Vehicle) => boolean) | null = null;
  readonly ear: Ear = { cabin: 0, behind: 1, far: 0.4 };
  readonly sense = { boost: false, snow: 0, air: false, scrape: 0, scrapeName: '', scrapePan: 0 };
  readonly cockpit: Cockpit;
  readonly wails = new Sirens();
  readonly brakes = new Brakes();
  private ride: Ride = { speed: 0, forward: 0, gas: 0, slip: 0, surface: 'asphalt', wet: 0, boost: false, air: false, closed: true, electric: false, driving: false, ear: this.ear, scrape: 0, scrapeName: '', scrapePan: 0 };
  private drive: DriveIn = { speed: 0, throttle: 0 };
  readonly street: Street;
  readonly airflow: Airflow | null;

  constructor(m: Mixer, shot: (name: string, o: PlayOpts) => void) { this.airflow = Airflow.make(m); this.m = m; this.shot = shot; this.street = new Street(m); this.cockpit = new Cockpit(m, (n, o) => this.shot(n, o)); }

  delayStart(s: number) { this.startDelay = s; }

  private choose(all: readonly Vehicle[], inp: DriverInput) {
    const near: { v: Vehicle; d: number }[] = [], sirens: { v: Vehicle; d: number }[] = [];
    let traffic = 0;
    for (const v of all) {
      if (!v?.position) continue;
      const d = v === inp.vehicle ? 0 : this.m.dist(v.position);
      if (d > 450) continue;
      const mine = v === inp.vehicle, live = mine || v.driver !== 'none' || Math.abs(v.speed) > 0.5;
      if (!live && !v.siren) continue;
      if (!mine && this.elsewhere?.(v)) continue;
      if (d < 180 && !mine && !isOpen(v.kind)) traffic += (1 - d / 180) * (0.4 + Math.min(1, Math.abs(v.speed) / 15));
      const reach = isMoped(v) ? 60 : isOpen(v.kind) ? 25 : isHeavy(v.kind) ? 110 : isElectric(v) ? 45 : 70;
      if (live && d < reach + (this.tracks.has(v) ? 10 : 0)) near.push({ v, d });
      if (v.siren && d < 420 && !isHushed(v) && (allows('police') || v.kind === 'firetruck' || v.kind === 'ambulance' || (v.kind !== 'police' && friendlyNow() === 'rescue'))) sirens.push({ v, d });
    }
    this.traffic = clamp(traffic / 6);
    near.sort((a, b) => a.d - b.d); sirens.sort((a, b) => a.d - b.d);
    const eng = new Set(near.slice(0, this.max).map((n) => n.v)), sir = new Set(sirens.slice(0, this.maxSirens).map((n) => n.v));
    const keep = new Set([...eng, ...sir]);
    for (const [v, t] of this.tracks) if (!keep.has(v)) { this.drop(t); this.tracks.delete(v); }
    for (const v of keep) {
      let t = this.tracks.get(v);
      if (!t) this.tracks.set(v, (t = { v, engine: null, siren: null, sirenName: '', skid: null, skidName: '', roll: null, rollName: '', beep: null, speed: v.speed, yaw: v.yaw, x: v.position.x, z: v.position.z, accel: 0, yawRate: 0, slip: 0, surface: 'asphalt', surfT: 0, wasMoving: false, squealed: false, lastDist: this.m.dist(v.position), close: 0, mine: false, audibleSiren: false }));
      const mine = v === inp.vehicle;
      const on = eng.has(v) && (v.health > 0 || Math.abs(v.speed) > 1);
      if (t.engine && (!on || t.engine.mine !== mine || t.engine.motor.name !== motorOf(v).name)) { t.engine.stop(); t.engine = null; }
      if (t.mine !== mine) { t.mine = mine; this.swap(t, 'skid', '', mine); this.swap(t, 'roll', '', mine); this.siren(t, ''); t.beep?.stop(); t.beep = null; }
      if (on && !t.engine) t.engine = new Engine(this.m, v, mine, mine ? this.startDelay : 0);
      if (mine && on) this.startDelay = 0;
      t.audibleSiren = sir.has(v);
      if (!t.audibleSiren) this.siren(t, '');
    }
  }

  private siren(t: Track, name: string, mine = false) {
    if (t.sirenName === name) return;
    t.siren?.stop(0.3); t.sirenName = name;
    t.siren = name ? this.m.loop(SOUNDS.get(name)!, { at: mine ? null : lift(t.v), volume: mine ? 0.5 : 1, outside: !mine }) : null;
    this.wails.began();
  }

  private drop(t: Track) { t.engine?.stop(); t.siren?.stop(); t.skid?.stop(); t.roll?.stop(); t.beep?.stop(); }

  private swap(t: Track, key: 'skid' | 'roll', name: string, mine: boolean): Loop | null {
    const nk = key === 'skid' ? 'skidName' : 'rollName';
    if (t[nk] !== name) {
      t[key]?.stop(0.25); t[nk] = name;
      t[key] = name ? this.m.loop(SOUNDS.get(name)!, { at: mine ? null : lift(t.v), volume: 0, outside: !mine, cutoff: mine ? 12000 : undefined }) : null;
    }
    return t[key];
  }

  update(dt: number, all: readonly Vehicle[], inp: DriverInput) {
    if (dt <= 0) return;
    if (inp.vehicle && !this.tracks.get(inp.vehicle)?.mine) this.pickT = 0;
    if ((this.pickT -= dt) <= 0) { this.pickT = 0.2; this.choose(all, inp); tend(this.m, all, inp.vehicle, (v) => motorOf(v).name.slice(7)); }
    const now = this.m.ac.currentTime;
    this.cockpit.mount(inp.vehicle);
    this.airflow?.mount(inp.vehicle);
    this.street.update(dt, all, inp.vehicle, inp.wet, this.max);
    for (const t of this.tracks.values()) {
      const v = t.v, sp = Math.abs(v.speed) || 0, mine = v === inp.vehicle, p = lift(v), dist = mine ? 0 : this.m.dist(p);
      const moved = Math.hypot(v.position.x - t.x, v.position.z - t.z);
      const jumped = moved > 15;
      const k = Math.min(1, dt * 8);
      const dyaw = Math.atan2(Math.sin(v.yaw - t.yaw), Math.cos(v.yaw - t.yaw));
      t.accel += ((jumped ? 0 : (sp - Math.abs(t.speed)) / dt) - t.accel) * k;
      t.yawRate += ((jumped ? 0 : Math.abs(dyaw) / dt) - t.yawRate) * k;

      let slip = 0;
      if (!jumped && !isOpen(v.kind)) {
        if (typeof v.slip === 'number') slip = clamp(v.slip);
        else if (sp > 4 && mine) slip = inp.handbrake && sp > 5 ? 0.8 : Math.max(smoothstep(9, 13, -t.accel), smoothstep(12, 18, t.yawRate * sp) * 0.6);
      }
      if (mine) this.brakes.follow(dt, v, inp.handbrake, jumped);
      t.slip += (slip - t.slip) * Math.min(1, dt * 10);
      if ((mine || t.slip > 0.1) && (t.surfT -= dt) <= 0) { t.surfT = 0.3; t.surface = mine && !isOpen(v.kind) ? this.cockpit.verge.sense(v, inp.surfaceAt, this.sense.snow) : surfaceOf(inp.surfaceAt(v.position.x, v.position.z, v.position.y + 0.5)) ?? 'asphalt'; }
      if ((mine || t.slip > 0.1) && this.sense.snow > 0.4 && /grass|dirt|gravel|sand|leaves/.test(t.surface)) t.surface = 'snow';

      if (mine) this.cockpit.tires.step(dt, v, t.slip, carFxOf(this.m)?.scrub ?? 0, skidOf(t.surface) === 'skid', inp.wet, this.ear.cabin, inp.handbrake, inp.throttle, this.sense.air);
      if (mine) this.cockpit.burn.follow(this.cockpit.tires, dt, v, inp.driving ? Math.max(inp.throttle, v.throttle ?? 0) : 0, this.sense.air, skidOf(t.surface) === 'skid', inp.wet, this.ear.cabin);
      if (!isHeavy(v.kind) || mine) {
        const skid = skidOf(t.surface), hard = skid === 'skid';
        const from = mine && hard ? 0.18 : 0.08;
        const l = this.swap(t, 'skid', !(mine && this.sense.air) && (t.slip > from || (t.skid && t.slip > from * 0.5)) ? skid : '', mine);
        if (l && mine) this.cockpit.tires.voice(l);
        else if (l) {
          const damped = hard ? 1 - inp.wet * 0.55 : 1;
          l.setVolume(Math.min(1, t.slip * 1.3) * (mine ? 0.75 : 0.7) * damped * (isHeavy(v.kind) ? 0.7 : 1));
          l.setPitch((0.85 + clamp(sp / 30) * 0.25 + t.slip * 0.05) * (isHeavy(v.kind) ? 0.8 : 1));
          if (mine) l.setCutoff(throughCabin(this.ear.cabin, hard ? 9000 - inp.wet * 5000 : 12000, 1800));
          l.setPosition(p);
        }
      }
      if (mine) this.own(t, dt, sp, inp);

      if (mine && v.kind === 'bike') {
        if (sp > 4) t.wasMoving = true;
        if (t.wasMoving && sp > 2 && (v.braking || inp.handbrake) && t.accel < -1.5) { t.wasMoving = false; this.shot('bike_brake', { volume: 0.7 }); }
      }
      if (isHeavy(v.kind)) {
        const at = mine ? null : p;
        if (sp > 4) { t.wasMoving = true; t.squealed = false; }
        if (t.wasMoving && !t.squealed && sp < 4 && t.accel < -0.8) { t.squealed = true; if (mine ? this.brakes.harsh > 0 : this.m.rng() < 0.6) this.shot('brake_squeal', { at, volume: 0.8, outside: !mine }); }
        if (t.wasMoving && sp < 0.4) { t.wasMoving = false; this.shot('bus_brake', { at, volume: mine ? 0.8 : 1, outside: !mine }); }
        const rev = v.speed < -0.5;
        if (rev && !t.beep) t.beep = this.m.loop(SOUNDS.get('reverse_beep')!, { at, volume: 0.7, outside: !mine });
        else if (!rev && t.beep && v.speed > -0.1) { t.beep.stop(); t.beep = null; }
        t.beep?.setPosition(p);
      }

      const closing = jumped || mine ? 0 : (t.lastDist - dist) / dt;
      t.close += (clamp(closing, -80, 80) - t.close) * Math.min(1, dt * 5);
      const dop = doppler(t.close);

      if (v.siren && t.audibleSiren) {
        const turn = Math.floor((now + v.id * 3.1) / 7), phase = turn % 4;
        const name = v.kind === 'firetruck' ? 'siren_fire' : v.kind === 'ambulance' ? (phase === 3 || !allows('police') ? 'siren_hilo' : 'siren') : phase === 3 && dist < 80 ? (Math.floor(turn / 4) % 2 ? 'siren_phaser' : 'siren_yelp') : 'siren';
        this.siren(t, name, mine);
        t.siren?.setPosition(p); t.siren?.setPitch(dop * (1 + ((v.id % 5) - 2) * 0.01));
      } else this.siren(t, '');

      const e = t.engine;
      if (e) {
        const { spec, pitch, gain } = e.motor;
        e.fade += dt * 2;
        const fade = clamp(e.fade);
        const guess = clamp(0.25 + t.accel * 0.35 + (sp > 1 ? 0.1 : -0.3));
        const throttle = inp.driving && mine ? Math.max(clamp(Math.abs(v.throttle ?? 0)), inp.throttle * 0.6)
          : !v.kinematic && typeof v.throttle === 'number' ? Math.max(clamp(Math.abs(v.throttle)), sp > 3 && !v.braking ? 0.2 : 0) : guess;
        if (e.ev) e.ev.update(dt, sp + this.cockpit.burn.wheels, inp.driving ? Math.max(clamp(Math.abs(v.throttle ?? 0)), inp.throttle) : throttle, fade, this.ear, this.sense.boost);
        else if (!spec.cyl) {
          const u = clamp(sp / spec.gears[0], 0, 1.5);
          let g = fade * smoothstep(0.2, 2.5, sp) * (gain[e.mine ? 0 : 1] + (v.kind === 'bike' ? 0 : 0.35 * throttle));
          if (e.chain) {
            e.pedal += ((throttle > 0.3 ? 1 : 0) - e.pedal) * Math.min(1, dt * 6);
            e.chain.setVolume(g * e.pedal); e.chain.setPitch(0.7 + u * 0.5);
            g *= 1 - e.pedal * 0.8;
          }
          const w = e.layers.length > 1 ? layerWeights(e.layers.map((l) => l.v.speed ?? 5), sp) : [1];
          e.layers.forEach(({ v: l }, i) => {
            l.setVolume(g * w[i]);
            l.setPitch((l.authored ? clamp(sp / (l.speed ?? 6), 0.5, 1.8) : pitch[0] + u * pitch[1]) * dop);
            l.setCutoff(8000); l.setPosition(p);
          });
        } else if (e.rival) e.rival.update(dt, sp, t.accel, throttle, fade, dop, p);
        else if (e.rig && e.box) {
          const b = e.box, h = handlingOf(v), d = this.drive, hp = v.health ?? 100;
          const real = typeof v.throttle === 'number' ? clamp(Math.abs(v.throttle)) : inp.throttle;
          d.speed = v.speed || 0; d.throttle = !inp.driving ? throttle : v.braking && inp.throttle === 0 ? 0 : Math.max(real, hp > 0 && v.rpm !== 0 ? inp.throttle : 0);
          d.rpm = v.rpm; d.gear = v.gear; d.air = this.sense.air; d.boost = inp.driving && this.sense.boost;
          d.spin = h ? Math.max(h.wheelspin ?? 0, (h.drift ?? 0) * 0.5) : v.braking ? 0 : t.slip * 0.8;
          d.damage = spec.cvt ? clamp((40 - hp) / 35) : 0;
          const shift = e.rig.step ? e.rig.step(dt, d, b, v) : b.step(dt, d);
          this.ride.gas = d.throttle;
          if (fade > 0.5) { if (e.rig.cue) e.rig.cue(this.cockpit, b, shift, this.ride, this.shot); else this.cockpit.engine(b, b.char, shift, this.ride); }
          const worn = hp < 45 ? wearOf(this.m).engine(dt, v, b, e.rig, d.throttle, this.cockpit.misfires && inp.driving, this.shot) : 1;
          e.rig.update(b, fade * (hp > 0 ? 0.55 : 0.22) * worn, this.ear, this.cockpit.boosting);
          e.drive.rpm = b.rpm; e.drive.gear = b.gear; e.drive.load = b.load;
        } else if (e.other) e.other.update(dt, sp, t.accel, throttle, fade, dop, p);
        else {
          revEngine(spec, e.drive, sp, throttle, dt);
          const rpm = e.drive.rpm;
          const u = clamp((rpm - spec.idle) / (spec.redline - spec.idle));
          const vol = fade * (0.4 + 0.2 * u + 0.2 * e.drive.load);
          const w = layerWeights(e.layers.map((l) => l.rpm), rpm);
          e.layers.forEach(({ v: l, rpm: base }, i) => {
            l.setVolume(vol * w[i]);
            l.setPitch(clamp((rpm / base) * dop, 0.4, l.authored ? 2 : 2.4));
            l.setCutoff((l.authored ? 2500 : spec.cvt ? 1500 : 600) + (l.authored ? 12000 : 4000) * (0.6 * e.drive.load + 0.4 * u));
            l.setPosition(p);
          });
        }
      }
      t.speed = v.speed; t.yaw = v.yaw; t.x = v.position.x; t.z = v.position.z; t.lastDist = dist;
    }
    this.wails.update(dt, this.tracks.values(), !!inp.vehicle);
  }

  private own(t: Track, dt: number, sp: number, inp: DriverInput) {
    const r = this.ride, v = t.v, s = this.sense;
    r.speed = sp; r.forward = v.speed; r.slip = t.slip; r.surface = t.surface; r.wet = inp.wet;
    r.closed = !isOpenAir(v); r.electric = !motorOf(v).spec.cyl; r.driving = inp.driving;
    r.boost = inp.driving && s.boost && !isOpen(v.kind); r.air = s.air; r.scrape = s.scrape; r.scrapeName = s.scrapeName; r.scrapePan = s.scrapePan;
    if (!t.engine) r.gas = inp.throttle;
    this.cockpit.update(dt, v, r);
    this.airflow?.update(dt, v, r, (this.cockpit as { bed?: { wind: number } }).bed?.wind);
  }

  clear() { this.cockpit.mount(null); this.airflow?.mount(null); this.street.clear(); for (const t of this.tracks.values()) this.drop(t); this.tracks.clear(); }
}


import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { groundOf, rollOf, skidOf } from '../action/model.ts';
import type { Part, Pending, Stage } from '../action/stage.ts';
import { Bed, warm } from '../action/voicing.ts';
import { carFxOf } from '../carfx/index.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { SOUNDS, type Surface } from '../library.ts';
import type { Loop, Mixer, PlayOpts, Voice } from '../mixer.ts';

export interface Tread {
  roll: number; pitch: number;
  rattle: number;
  squeal: number;
  howl: number;
}
const t = (roll: number, pitch: number, rattle: number, squeal: number, howl: number): Tread => ({ roll, pitch, rattle, squeal, howl });
export const TREADS: Record<string, Tread> = {
  bike: t(1, 1.3, 0.5, 0.5, 0.35),
  road: t(0.9, 1.45, 0.3, 0.4, 0.4),
  mountain: t(1.25, 1.12, 0.5, 0.25, 0.2),
  cruiser: t(1.05, 1.2, 1, 0.9, 0.3),
  fixie: t(0.95, 1.35, 0.4, 0, 0.3),
  ebike: t(1.1, 1.22, 0.6, 0.3, 0.4),
  cargo: t(1.3, 1.05, 0.8, 0.3, 0.4),
  veo: t(1.25, 1.12, 0.7, 0.35, 0.5),
  kick: t(1.05, 1.4, 0.9, 0.2, 0.5),
  seated: t(1.2, 1.2, 0.5, 0.2, 0.7),
  moped: t(1.2, 1.1, 0.5, 0.2, 0.9),
};
export const treadOf = (v: Vehicle, cls?: string) => (cls && Object.hasOwn(TREADS, cls) ? TREADS[cls] : v.kind === 'scooter' ? TREADS.seated : TREADS.bike);

export function rollAt(s: Surface, v: number) {
  const g = groundOf(s), u = clamp(v / 12, 0, 1.4);
  if (g === 'hard') return 0.2 * u * smoothstep(0.2, 1.5, v);
  return (g === 'water' ? 0.3 : 0.3) * u ** 0.7 * smoothstep(0.2, 1.2, v);
}
const roughOf = (s: Surface) => { const g = groundOf(s); return g === 'loose' ? 1 : g === 'soft' ? 0.6 : s === 'brick' || s === 'stairs' || s === 'wood' || s === 'metal' ? 0.7 : 0; };

export interface Going { speed: number; braking: boolean; skid: number; grip: number; air: boolean; fallen: boolean; surface: Surface; wet: number }

const ease = (x: number, to: number, rate: number, dt: number) => x + (to - x) * (1 - Math.exp(-dt * rate));

export class Grip {
  brake = 0; slide = 0; lean = 0;
  ground: Surface = 'asphalt';
  stopped = false; locked = false; left: Surface | null = null;
  private last = NaN; private decel = 0; private held = 0; private next: Surface = 'asphalt'; private wait = 0; private since = 9; private was = false;

  step(dt: number, p: Going) {
    const v = Math.abs(p.speed) || 0, down = !p.air && !p.fallen;
    this.stopped = this.locked = false; this.left = null;
    if (Number.isNaN(this.last)) { this.last = v; this.ground = this.next = p.surface; }
    const dv = (this.last - v) / Math.max(dt, 1e-3); this.last = v;
    if (Math.abs(dv) < 40) this.decel = ease(this.decel, dv, 10, dt);

    this.since += dt;
    if (p.surface !== this.next) { this.next = p.surface; this.wait = 0; }
    if (this.next !== this.ground && (this.wait += dt) > 0.08) {
      if (down && v > 2.5 && this.since > 1 && groundOf(this.next) !== groundOf(this.ground)) { this.left = this.ground; this.since = 0; }
      this.ground = this.next;
    }

    const sliding = down && p.skid > 0.2 && v > 1.2;
    this.locked = sliding && !this.was && v > 3;
    this.was = sliding;
    this.slide = ease(this.slide, sliding ? clamp(p.skid) : 0, sliding ? 20 : 10, dt);

    const braking = down && p.braking && !sliding && p.speed > 0.5;
    const b = braking ? clamp(0.35 + this.decel / 10) * smoothstep(0.5, 3, v) : 0;
    this.brake = ease(this.brake, b, b > this.brake ? 14 : 18, dt);
    const before = this.held;
    this.held = braking ? this.held + dt : 0;
    this.stopped = before < 0.3 && this.held >= 0.3 && v > 4 && this.decel > 4;

    this.lean = ease(this.lean, down && !sliding ? smoothstep(0.75, 1.3, p.grip || 0) * smoothstep(5, 10, v) : 0, 8, dt);
  }
}

export class Rider {
  readonly g = new Grip();
  readonly k: Tread;
  private m: Mixer;
  private roll: Bed; private scrub: Bed; private slide: Bed; private rattle: Bed;
  private hiss: Loop | null = null;
  private squeal: Voice | null = null;
  private quiet = 0;

  constructor(m: Mixer, k: Tread) {
    this.m = m; this.k = k;
    this.roll = new Bed(m); this.scrub = new Bed(m); this.slide = new Bed(m); this.rattle = new Bed(m);
    warm(m, ['tire_scrub', 'skid', 'skid_dirt', 'skid_grass', 'chassis_rattle', 'tire_chirp', 'tire_gravel_kick']);
    const b = SOUNDS.get('bike_brake');
    if (b && m.clips?.has(b.name)) m.clips.get(b);
  }

  private cue(name: string, o: PlayOpts) {
    const bank = carFxOf(this.m)?.bank;
    if (bank?.play(name, o)) return;
    const d = SOUNDS.get(name);
    if (d) this.m.play(d, o);
  }

  update(dt: number, p: Going) {
    const g = this.g, k = this.k, m = this.m, full = m.maxVoices > 20;
    g.step(dt, p);
    const v = Math.abs(p.speed) || 0, s = g.ground, kind = groundOf(s), hard = kind === 'hard', down = p.air || p.fallen ? 0 : 1;
    const pace = clamp(v / 14), damp = 1 - 0.5 * clamp(p.wet);

    this.roll.set(rollOf(s), rollAt(s, v) * k.roll * down * (1 - 0.6 * g.slide), k.pitch * (0.8 + 0.3 * pace), dt, 2500 + 9000 * pace);
    if (full) {
      const want = hard && s !== 'brick' && s !== 'wood' ? 0.45 * k.roll * smoothstep(2, 13, v) * down * (1 - g.slide) : 0;
      if (want > 0.01 && !this.hiss) this.hiss = carFxOf(m)?.bank.loop('roll_fast', { volume: 0, cutoff: 8000 }) ?? null;
      if (this.hiss) {
        this.hiss.setVolume(want); this.hiss.setPitch(k.pitch * (0.85 + 0.2 * pace));
        this.quiet = want > 0.01 ? 0 : this.quiet + dt;
        if (this.quiet > 1.5) { this.hiss.stop(0.3); this.hiss = null; this.quiet = 0; }
      }
      this.rattle.set('chassis_rattle', 0.55 * k.rattle * roughOf(s) * smoothstep(2.5, 10, v) * down, 1.3 + 0.3 * pace, dt, 7000);
    }

    const drag = skidOf(s), fast = clamp(v / 12, 0.25, 1.1);
    if (hard) {
      this.scrub.set('tire_scrub', (0.4 * g.brake * (0.6 + 0.4 * fast) + 0.28 * g.lean + 0.95 * g.slide * fast) * lerp(1, k.roll, 0.5) * lerp(0.75, 1, damp), k.pitch * (0.85 + 0.25 * pace), dt, 9000);
      this.slide.set('skid', 0.4 * k.howl * g.slide * fast * damp, 1.05 + 0.25 * pace, dt, 6000);
    } else {
      this.scrub.set('', 0, 1, dt);
      this.slide.set(drag, drag ? ((kind === 'loose' ? 0.9 : 0.75) * g.slide + 0.2 * g.brake + 0.15 * g.lean) * fast : 0, 1.05 + 0.2 * pace, dt, 9000);
    }

    if (g.locked) {
      if (hard) this.cue('tire_chirp', { volume: 0.25 + 0.2 * k.howl, pitch: 1.2 });
      else if (kind === 'soft') this.cue('turf_tear', { volume: 0.45, pitch: 1.1 });
      else if (kind === 'loose') this.cue('tire_gravel_kick', { volume: 0.4, pitch: 1.15 });
    }
    if (g.left) {
      const vol = lerp(0.2, 0.4, pace);
      if (kind === 'soft') this.cue('turf_tear', { volume: vol, pitch: 1.1 });
      else if (kind === 'loose' && s !== 'snow') this.cue('tire_gravel_kick', { volume: vol * 0.8, pitch: 1.15 });
      else if (kind === 'water') this.cue('puddle_hit', { volume: vol + 0.1 });
    }
    if (g.stopped && hard && m.rng() < k.squeal) this.squeal = m.play(SOUNDS.get('bike_brake')!, { volume: 0.4 * damp, pitch: lerp(0.9, 1.1, clamp((k.pitch - 1.05) / 0.4)) });
    if (this.squeal && (!p.braking || v < 1 || !down)) { this.squeal.stop(0.12); this.squeal = null; }
  }

  stop() {
    for (const b of [this.roll, this.scrub, this.slide, this.rattle]) b.stop();
    this.hiss?.stop(0.25); this.hiss = null; this.squeal?.stop(0.1); this.squeal = null;
  }
}

const byMixer = new WeakMap<Mixer, Host>(), byCtx = new WeakMap<Ctx, Host>();
const two = (v: Vehicle | null | undefined): v is Vehicle => !!v && (v.kind === 'bike' || v.kind === 'scooter');

export const treadShare = (m: Mixer, v: Vehicle) => (two(v) && byMixer.has(m) ? 0 : 1);
export function treadSkids(ctx: Ctx, name: string) {
  if (name !== 'skid' && name !== 'skid_dirt') return false;
  const r = ctx.services.vehicles?.ride;
  return !!r && !r.fallen && byCtx.has(ctx);
}
export const riderOf = (m: Mixer) => byMixer.get(m)?.now ?? null;

class Host implements Part {
  now: Rider | null = null;
  private s: Stage; private car: Vehicle | null = null; private cls = '';
  private p: Going = { speed: 0, braking: false, skid: 0, grip: 0, air: false, fallen: false, surface: 'asphalt', wet: 0 };
  constructor(s: Stage) { this.s = s; }

  update(dt: number) {
    const S = this.s.ctx.services, v = S.player?.vehicle;
    if (!this.now && !two(v)) return;
    const car = two(v) ? v : null, r = car && S.vehicles?.ride?.vehicle === car ? S.vehicles.ride : null, cls = r?.kind ?? '';
    if (car !== this.car || (cls && cls !== this.cls)) {
      this.now?.stop(); this.car = car; this.cls = cls;
      this.now = car ? new Rider(this.s.m, treadOf(car, cls)) : null;
      if (car) this.p.surface = this.s.out.ground(car);
    }
    if (!car || !this.now) return;
    const p = this.p, tr = this.s.e.tracks.get(car), h = car.handling;
    p.speed = car.speed || 0; p.braking = !!car.braking; p.skid = r?.skid ?? 0; p.grip = h?.load ?? 0;
    p.air = !!(r?.hopping || h?.airborne); p.fallen = !!r?.fallen; p.wet = S.env?.wetness || 0;
    if (tr?.mine) p.surface = tr.surface;
    this.now.update(dt, p);
  }

  settle(queue: Pending[]) {
    if (!this.now) return;
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].def.name === 'bike_brake' && !queue[i].o.at) queue.splice(i, 1);
  }
}

export function treads(s: Stage): Part {
  const h = new Host(s);
  byMixer.set(s.m, h); byCtx.set(s.ctx, h);
  return h;
}

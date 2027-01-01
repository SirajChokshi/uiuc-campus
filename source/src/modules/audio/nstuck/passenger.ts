
import type { Vehicle } from '../../vehicles/api.ts';
import { prepare } from '../action/reels.ts';
import type { Part, Pending, Stage } from '../action/stage.ts';
import { clamp, lerp, mulberry, smoothstep, type Rng } from '../dsp.ts';
import { isHeavy, isOpenAir } from '../engines.ts';
import { SOUNDS } from '../library.ts';
import type { Loop, Mixer, PlayOpts } from '../mixer.ts';
import { riderVoices, type Speaker } from '../voice/speakers.ts';

const BODY = ['road_noise', 'bump_suspension', 'road_joint', 'turn_signal'];
const SALOON = ['chassis_rattle', 'amb_room', 'amb_classroom', 'life_talk', 'life_laugh', 'step_concrete', 'cloth', 'touchdown_soft'];

export function fullness(hour: number) {
  const h = (((Number.isFinite(hour) ? hour : 12) % 24) + 24) % 24;
  return 0.15 + 0.85 * smoothstep(5.5, 9, h) * (1 - smoothstep(18, 24, h));
}

export const floorLevel = (speed: number) => smoothstep(0.8, 11, speed) * 0.8 + smoothstep(11, 25, speed) * 0.2;

export const lampLit = (time: number) => (time * 1.5) % 1 < 0.5;

export function panFor(right: number, ahead: number, turn: number) {
  const d = Math.hypot(right, ahead) || 1;
  return clamp(((right * Math.cos(turn) + ahead * Math.sin(turn)) / d) * 0.7, -0.7, 0.7);
}

class Bed {
  private loop: Loop | null = null;
  private level = 0; private idle = 0;
  private m: Mixer; private name: string; private o: PlayOpts;
  constructor(m: Mixer, name: string, o: PlayOpts) { this.m = m; this.name = name; this.o = o; }
  set(want: number, dt: number, pitch = 1, rate = 3) {
    this.level += (want - this.level) * (1 - Math.exp(-dt * rate));
    if (this.level > 0.01) {
      this.idle = 0;
      this.loop ??= this.m.loop(SOUNDS.get(this.name)!, { ...this.o, volume: 0, pitch });
      this.loop.setVolume(this.level); this.loop.setPitch(pitch);
      if (this.o.pan !== undefined) this.loop.setPan(this.o.pan);
    } else if (this.loop) {
      this.loop.setVolume(0);
      if ((this.idle += dt) > 2) this.stop();
    }
  }
  pan(x: number) { this.o.pan = x; }
  stop() { this.loop?.stop(0.4); this.loop = null; this.level = this.idle = 0; }
}

export class Passenger implements Part {
  vehicle: Vehicle | null = null;
  accel = 0; lean = 0;
  private s: Stage; private m: Mixer; private rng: Rng;
  private left: Bed; private right: Bed; private trim: Bed; private air: Bed; private murmur: Bed;
  private bus = false; private heavy = false; private full = 0.5;
  private x = 0; private z = 0; private yaw = 0; private speed = 0; private turn = 0;
  private clock = 0; private rolled = 0; private gap = 20; private shake = 0;
  private moving = false; private hardest = 0; private leaned = -9;
  private lit = false; private ticked = -9;
  private talk = 4; private side = 1; private voice = 0; private reply = false;
  private open = false; private stepT = 0; private walker = 0; private stride = 0; private unseen = 0;

  constructor(s: Stage) {
    this.s = s; this.m = s.m; this.rng = mulberry(s.ctx.config?.seed ?? 1, 'audio.passenger');
    this.left = new Bed(s.m, 'road_noise', { pan: -0.9, cutoff: 1100 });
    this.right = new Bed(s.m, 'road_noise', { pan: 0.9, cutoff: 1100 });
    this.trim = new Bed(s.m, 'chassis_rattle', { pan: 0.4, cutoff: 3500 });
    this.air = new Bed(s.m, 'amb_room', { bus: 'ambience' });
    this.murmur = new Bed(s.m, 'amb_classroom', { cutoff: 2600, bus: 'ambience' });
    s.on('transit:board', ({ bus }) => { if (bus?.vehicle) this.board(bus.vehicle); });
    s.on('transit:alight', ({ stop }) => this.alight(!!stop));
    s.on('transit:arrive', ({ bus }) => { if (bus?.vehicle && bus.vehicle === this.vehicle) this.arrive(); });
    s.on('transit:depart', ({ bus }) => { if (bus?.vehicle && bus.vehicle === this.vehicle) this.open = false; });
  }

  private get detail() { return this.m.maxVoices > 20; }
  private rand(a: number, b: number) { return a + (b - a) * this.rng(); }
  private at(right: number, ahead: number) { return panFor(right, ahead, this.turn); }

  private say(name: string, volume: number, o: PlayOpts = {}) {
    const d = SOUNDS.get(name);
    if (d && volume > 0.03) this.m.play(d, { ...o, volume: volume * this.rand(0.9, 1.1) });
  }

  private mount(v: Vehicle | null) {
    for (const b of [this.left, this.right, this.trim, this.air, this.murmur]) b.stop();
    this.vehicle = v; this.open = false;
    if (!v) return;
    this.bus = v.kind === 'bus'; this.heavy = isHeavy(v.kind);
    this.full = clamp(fullness(this.s.ctx.services.env?.time ?? 12) * (0.8 + 0.3 * mulberry(v.id, 'riders')()));
    this.x = v.position.x; this.z = v.position.z; this.yaw = v.yaw; this.speed = Math.abs(v.speed) || 0;
    this.accel = this.lean = this.hardest = this.shake = 0; this.moving = this.speed > 3;
    this.rolled = 0; this.gap = this.rand(15, 35);
    this.lit = lampLit(this.s.ctx.time);
    this.talk = this.rand(3, 7); this.reply = false; this.side = this.rng() < 0.5 ? -1 : 1;
    const names = this.bus ? [...BODY, ...SALOON] : BODY;
    prepare(this.m, names);
    for (const n of names) if (this.m.hasClip(n)) this.m.load(SOUNDS.get(n)!, () => {}, false);
  }

  private footfall(volume: number, pan: number, delay = 0) {
    this.say('step_concrete', volume * 0.6, { pan, delay: delay || undefined, pitch: 0.9, cutoff: 3000, force: true });
  }

  private board(v: Vehicle) {
    if (this.vehicle !== v) this.mount(v);
    this.face(v);
    for (let i = 0; i < 4; i++) this.footfall(1 - i * 0.1, this.at(1.2 - i * 0.4, 1.5), i * 0.3);
    this.say('cloth', 0.6, { delay: 0.6 });
    this.say('touchdown_soft', 0.3, { delay: 1.2, cutoff: 2000 });
  }

  private alight(atStop: boolean) {
    if (this.vehicle) this.mount(null);
    if (!atStop) return;
    this.say('cloth', 0.6);
    for (let i = 0; i < 3; i++) this.footfall(1 - i * 0.15, 0.3 - i * 0.15, 0.1 + i * 0.32);
  }

  private arrive() {
    this.open = true; this.stepT = 0.8; this.stride = 0; this.walker = 0;
    this.unseen = this.rng() < this.full ? 1 + Math.floor(this.rng() * 2 * this.full) : 0;
  }

  private face(v: Vehicle) {
    const f = this.m.facing, d = Math.atan2(-f.x, -f.z) - v.yaw;
    this.turn = Math.atan2(Math.sin(d), Math.cos(d));
  }

  update(dt: number) {
    const me = this.s.ctx.services.player, v = me?.mode === 'ride' && me.vehicle && !isOpenAir(me.vehicle) ? me.vehicle : null;
    if (v !== this.vehicle) this.mount(v);
    if (!v || !(dt > 0)) return;
    this.clock += dt;
    this.face(v);
    const sp = Math.abs(v.speed) || 0, p = v.position;
    if (Math.hypot(p.x - this.x, p.z - this.z) > 15 + sp * dt) { this.accel = this.lean = this.hardest = 0; this.moving = sp > 3; }
    else {
      const k = 1 - Math.exp(-dt * 5), dyaw = Math.atan2(Math.sin(v.yaw - this.yaw), Math.cos(v.yaw - this.yaw));
      this.accel += (clamp((sp - this.speed) / dt, -8, 8) - this.accel) * k;
      this.lean += (clamp((dyaw / dt) * sp, -8, 8) - this.lean) * k;
    }
    this.x = p.x; this.z = p.z; this.yaw = v.yaw; this.speed = sp;
    this.body(v, sp, dt);
    this.relay(v);
    if (this.bus) this.riders(v, sp, dt);
  }

  private body(v: Vehicle, sp: number, dt: number) {
    const size = this.heavy ? 1 : 0.6, fl = floorLevel(sp) * 0.24 * size, pitch = (this.heavy ? 0.66 : 0.78) + clamp(sp / 25) * 0.2;
    const bias = clamp(this.lean / 3, -1, 1) * 0.3;
    if (this.detail) { this.left.set(fl * (1 - bias), dt, pitch); this.right.set(fl * (1 + bias), dt, pitch * 1.08); }
    else { this.left.pan(0); this.left.set(fl * 1.4, dt, pitch); }

    if (sp > 3 && (this.rolled += sp * dt) > this.gap) {
      this.rolled = 0; this.gap = this.rand(30, 80);
      const k = (0.5 + 0.5 * smoothstep(3, 14, sp)) * this.rand(0.6, 1) * size, side = this.rand(-1, 1), lag = Math.min(1.5, ((v.size?.z ?? 4.6) * 0.58) / sp);
      const deep = this.heavy ? 0.85 : 1;
      for (const [ahead, delay, g] of [[1.5, 0, 1], [-1.5, lag, 0.85]]) {
        const pan = this.at(side, ahead);
        this.say('bump_suspension', 0.32 * k * g, { pan, delay: delay || undefined, pitch: deep, cutoff: 1500, force: true });
        this.say('road_joint', 1 * k * g, { pan, delay: delay || undefined, pitch: deep, force: true });
      }
      this.shake = k;
    }
    this.shake *= Math.exp(-dt * 2.2);

    if (sp > 3) { if (!this.moving) this.hardest = 0; this.moving = true; }
    if (this.moving) {
      this.hardest = Math.max(this.hardest * Math.exp(-dt * 0.4), -this.accel);
      if (sp < 0.25) {
        this.moving = false;
        const k = (0.4 + 0.6 * smoothstep(0.8, 3.5, this.hardest)) * size;
        this.say('bump_suspension', 0.35 * k, { pitch: 0.75, cutoff: 900, delay: 0.05 });
        this.shake = Math.max(this.shake, 0.6 * k);
        if (this.bus && this.full > 0.3) this.say('cloth', 0.3 + 0.3 * k, { pan: this.at(-this.side, -0.5), delay: 0.15 });
      }
    }
    if (!this.bus) return;

    const lean = Math.abs(this.lean);
    if (lean > 1.5 && this.clock - this.leaned > 6) {
      this.leaned = this.clock; this.shake = Math.max(this.shake, 0.5);
      if (this.full > 0.3) this.say('cloth', 0.45, { pan: this.at(Math.sign(this.lean), -0.5), delay: 0.2 });
    }
    this.air.set(0.7, dt, 1, 1.5);
    if (this.detail) {
      this.trim.pan(this.at(-this.side, 0.5));
      this.trim.set(smoothstep(4, 14, sp) * 0.16 + this.shake * 0.5, dt, 0.85 + clamp(sp / 20) * 0.2, 12);
    }
  }

  private relay(v: Vehicle) {
    const lit = lampLit(this.s.ctx.time), sig = v.indicator;
    if (sig && lit !== this.lit && this.clock - this.ticked > 0.2) {
      this.ticked = this.clock;
      const x = sig === 'left' ? -0.6 : sig === 'right' ? 0.6 : 0;
      this.say('turn_signal', (sig === 'hazard' ? 0.35 : 0.6) * (lit ? 1 : 0.75), { pan: this.at(x, 2), pitch: (this.heavy ? 0.8 : 0.95) * (lit ? 1 : 0.85), cutoff: 5000 });
    }
    this.lit = lit;
  }

  private riders(v: Vehicle, sp: number, dt: number) {
    const aboard = smoothstep(0.2, 0.9, this.full), pace = smoothstep(0, 10, sp);
    this.murmur.set(aboard * lerp(0.4, 0.6, pace), dt, 1, 1.5);

    if (aboard > 0.05 && (this.talk -= dt) <= 0) {
      const vol = lerp(0.36, 0.5, pace) * (0.6 + 0.4 * aboard), rest = this.rand(8, 18) / (0.5 + aboard);
      const riders = riderVoices(this.s.ctx.services, v), n = riders.length;
      if (this.reply) {
        this.voice = (this.voice + 1 + Math.floor(this.rng() * (n - 1))) % n;
        this.say(this.rng() < 0.3 ? 'life_laugh' : 'life_talk', vol * 0.9, { pan: this.at(this.side, -1.6), ...riders[this.voice], cutoff: 2800 });
        this.reply = false; this.talk = rest;
      } else {
        this.voice = Math.floor(this.rng() * n);
        this.say('life_talk', vol, { pan: this.at(this.side, -0.8), ...riders[this.voice], cutoff: 2800 });
        this.reply = this.rng() < 0.7; this.talk = this.reply ? this.rand(1.8, 2.8) : rest;
      }
    }

    if (!this.open || (this.stepT -= dt) > 0) return;
    if (!this.stride) {
      const seen = !!this.s.ctx.services.pedestrians?.exchanging?.(v);
      if (!seen && this.unseen <= 0) { this.stepT = 0.4; return; }
      this.unseen--; this.stride = 5; this.walker++;
      if (this.walker % 2 === 0) this.say('cloth', 0.4, { pan: this.at(0.5, 2), delay: 0.3 });
    }
    const u = (5 - this.stride--) / 4, w = this.walker % 2 ? u : 1 - u;
    this.footfall(lerp(0.75, 0.5, w), this.at(0.2 + w * w * 1.2, 1 + w * 3));
    this.stepT = this.stride ? this.rand(0.38, 0.46) : this.rand(0.4, 1);
  }

  settle(queue: Pending[]) {
    if (!this.vehicle || !this.bus) return;
    for (const q of queue) {
      if (q.o.at) continue;
      const n = q.def.name;
      if (n === 'bus_door' || n === 'bus_door_close') q.o = { ...q.o, pan: this.at(1.2, 2.5) };
      else if (n === 'bus_brake' || n === 'brake_squeal') q.o = { ...q.o, volume: (q.o.volume ?? 1) * 0.75, cutoff: 4000, pan: this.at(-0.3, -2) };
    }
  }
}

export const passenger = (s: Stage): Part | null => (s.m.facing && s.ctx.events ? new Passenger(s) : null);

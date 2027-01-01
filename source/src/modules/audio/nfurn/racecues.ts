
import type { Vehicle } from '../../vehicles/api.ts';
import { PASS_PEAK } from '../action/impact-sound.ts';
import { approach, throughCabin, type Pass } from '../action/model.ts';
import type { Part, Pending, Stage } from '../action/stage.ts';
import { stingsOf } from '../adaptive/stings.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { PlayOpts, Voice } from '../mixer.ts';
import { fieldOf, outingOf, stillRacing, type Field, type Outing } from './field.ts';
import { Hits, RECIPES, SWELL, type HitName } from './hits.ts';

const CROWD = ['cheer', 'life_whoop', 'ooh', 'applause'];
const AHEAD: HitName[] = ['count3', 'count2', 'count1', 'swell', 'go', 'gate', 'gained', 'lost', 'lead', 'stunt', 'lastGate', 'stretch', 'line', 'tick', 'tip'];
const PASS_MIN = 2.5;
const FAST = 11;

const twoWheels = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

export function passOf(rel: number, clear: number, small = false) {
  const k = small ? 0.4 : 1;
  if (clear < -0.3 || rel < PASS_MIN * k || clear > 5 * k) return 0;
  return (0.25 + 0.75 * smoothstep(PASS_MIN * k, 16 * k, rel)) * lerp(1, 0.4, smoothstep(0.5 * k, 5 * k, clear));
}
export const shave = (rel: number, clear: number, small = false) => (small ? rel > 4 && clear < 0.6 : rel > 8 && clear < 1.2);

export class RaceCues implements Part {
  private readonly s: Stage;
  readonly hits: Hits;
  private o: Outing | null = null;
  private f: Field | null = null;
  private counted = false;
  private ended: { o: Outing; f: Field | null; won: boolean; counted: boolean; medal?: string } | null = null;
  private gate: { i: number; total: number } | null = null;
  private swell: Voice | null = null;
  private warm = 0; private next = 0;
  private said = -9; private cheered = -9; private bumped = -9; private rushed = -9; private shaved = -9;
  private readonly passed = new Map<Vehicle, number>();
  private readonly pass: Pass = { t: 0, gap: 0, rel: 0 };
  private beaten = false;
  private last: Outing | null = null;
  readonly log: string[] = [];

  constructor(s: Stage) {
    this.s = s; this.hits = new Hits(s.m);
    s.on('activity:checkpoint', (e) => { if (this.o && e.index + 1 < e.total) this.gate = { i: e.index, total: e.total }; });
    s.on('activity:end', (e) => {
      this.follow();
      const was = this.o ?? this.last;
      if (was) this.ended = { o: was, f: fieldOf(was), won: !!e.success, counted: this.counted, medal: e.medal };
      this.last = null;
    });
    s.on('vehicle:crash', (e) => {
      const me = s.ctx.services.player.vehicle;
      if (this.o && me && (e.vehicle === me || e.other === me)) { this.bumped = this.now; if (e.force > 9 && this.f && this.o.elapsed > 3) this.crowd('ooh', 0.3, 0.1, 12); }
    });
  }

  private get now() { return this.s.ctx.time; }
  private get car() { const p = this.s.ctx.services.player; return p?.mode === 'drive' ? p.vehicle : null; }

  private follow() {
    const o = outingOf(this.s.ctx.services.activities);
    if (o !== this.o) {
      if (this.o) this.last = this.o;
      this.o = o; this.swell?.stop(0.1); this.swell = null;
      this.passed.clear(); this.beaten = false;
      if (o) { this.counted = false; this.warm = 0; this.last = null; }
    }
    this.f = fieldOf(o);
  }

  private scored(name: string) {
    const g = stingsOf(this.s.m)?.upcoming(name)?.genre;
    return g === 'drive' || g === 'chase';
  }

  private cue(k: HitName, o: PlayOpts = {}): Voice | null {
    if (this.scored(RECIPES[k].as)) return null;
    let v = this.hits.get(k);
    if (!v) { this.hits.gather(); v = this.hits.get(k); }
    if (!v) return null;
    const def = SOUNDS.get(RECIPES[k].as)!, m = this.s.m;
    m.ducking.event({ name: def.name, bus: def.bus, dur: Math.min(def.dur, v.buffer.duration), level: clamp(o.volume ?? 1) }, o.delay ?? 0);
    this.said = this.now;
    this.note(k);
    return m.start(def, v, o);
  }
  private note(k: string) { this.log.push(k); if (this.log.length > 40) this.log.shift(); }

  private air(name: string, o: PlayOpts) {
    const d = SOUNDS.get(name), cab = this.s.e.ear.cabin;
    if (d) this.s.m.play(d, { ...o, cutoff: cab > 0.3 ? throughCabin(cab, 14000, 2500) : undefined });
  }
  private crowd(name: string, volume: number, delay = 0, rest = 0, pan?: number) {
    const d = SOUNDS.get(name), m = this.s.m;
    if (!d || !m.hasClip(name) || (rest && this.now - this.cheered < rest)) return;
    this.cheered = this.now;
    this.note(name);
    m.play(d, { volume: name === 'life_whoop' ? volume * 2 : volume, delay: delay || undefined, bus: 'sfx', pan });
  }

  request(def: SoundDef, o: PlayOpts): boolean {
    const n = def.name;
    if (!ASKED.has(n)) return false;
    this.follow();
    const run = this.o, f = this.f, car = this.car;
    if (!run || !car || run.approach) return false;
    switch (n) {
      case 'countdown': return this.count(run, o);
      case 'countdown_go': return this.go(o);
      case 'checkpoint': return !o.at && (o.volume ?? 1) >= 0.6 && this.through(run, car);
    }
    if (!f) return false;
    switch (n) {
      case 'select':
        if (o.at || o.pitch === undefined) return false;
        if (f.shown !== undefined && f.place < f.shown) {
          const lead = f.place === 1;
          if (!this.cue(lead ? 'lead' : 'gained', { pitch: lead ? 1 : 1 + 0.04 * clamp(f.racers.length + 1 - f.place - 1, 0, 3) })) return false;
          if (lead) this.crowd('life_whoop', 0.4, 0.25, 8);
          return true;
        }
        return o.pitch === 1.5 && o.volume === 0.5 && !!this.cue('tip');
      case 'back':
        return !o.at && f.shown !== undefined && f.place > f.shown && !!this.cue('lost');
      case 'objective':
        return !o.at && (f.t.length - f.me.s) / f.avg < 14 && !!this.cue('stretch');
      case 'collect':
        return !o.at && !!this.cue('stunt');
      case 'boost_surge':
        if (!o.at) this.cue('stunt', { delay: 0.05, volume: (o.volume ?? 0.5) > 0.6 ? 1.2 : 1 });
        return false;
      case 'cheer':
        return !o.at && f.me.at < Infinity && !!this.hits.get('line');
      case 'whoosh_car': case 'swing': {
        const at = o.at;
        return !!at && o.volume === 0.5 && !!this.hits.get('gate') && f.racers.some((r) => r.v?.position && Math.hypot(r.v.position.x - at.x, r.v.position.z - at.z) < 1);
      }
    }
    return false;
  }

  private count(run: Outing, o: PlayOpts) {
    const left = Math.ceil(run.countdown - 1e-6);
    if (o.at || left < 1) return false;
    if (!this.cue(left >= 3 ? 'count3' : left === 2 ? 'count2' : 'count1')) return false;
    this.counted = true;
    const v = left === 1 ? this.hits.get('swell') : null;
    if (v) this.swell = this.s.m.start(SOUNDS.get(RECIPES.swell.as)!, v, { delay: Math.max(0, run.countdown - SWELL), bus: 'ui' });
    return true;
  }

  private go(o: PlayOpts) {
    if (o.at || !this.counted || !this.cue('go')) return false;
    this.swell = null;
    this.air('whoosh_car', { volume: 0.6, pitch: 0.85 });
    if (this.f) this.crowd('life_whoop', 0.55, 0.1, 0, 0.4);
    return true;
  }

  private through(run: Outing, car: Vehicle) {
    const g = this.gate, steps = run.plan.steps;
    if (this.now - this.rushed < 0.3) return true;
    const step = g ? steps?.[g.i] : undefined;
    const course = !!this.f || (this.counted && !!run.plan.course);
    if (g ? step?.type !== 'gate' && !course : !this.counted && !run.plan.course) return false;
    const u = g ? clamp(g.i / Math.max(1, g.total - 2)) : 0.5, last = !!g && g.i === g.total - 2 && g.total > 2;
    const soon = this.now - this.said < 0.6;
    if (!this.cue(last ? 'lastGate' : 'gate', { pitch: last ? 1 : lerp(0.94, 1.12, u), volume: soon ? 0.6 : 1 })) return false;
    this.rushed = this.now;
    const k = smoothstep(twoWheels(car) ? 4 : 8, twoWheels(car) ? 12 : 35, Math.abs(car.speed));
    if (k > 0.1) for (const pan of [-0.7, 0.7]) this.air('whoosh_post', { volume: 0.4 + 0.5 * k, pitch: 0.9 + 0.3 * k, pan, force: true, delay: pan > 0 ? 0.02 : undefined });
    return true;
  }

  update(dt: number) {
    if (!this.o && !this.s.ctx.services.activities?.active) return;
    this.follow();
    const run = this.o, car = this.car;
    if (!run || !car || run.approach) return;
    if ((this.warm -= dt) <= 0) {
      this.warm = 1;
      this.hits.gather();
      if (this.next < AHEAD.length && this.hits.get(AHEAD[this.next])) { this.next++; this.warm = 0.1; }
      if (this.f) for (const n of CROWD) { const d = SOUNDS.get(n); if (!d) continue; if (this.s.m.takes?.tuning(n)) this.s.m.clips?.get(d, () => {}); else if (!this.s.m.hasClip(n)) this.s.m.clips?.get(d); }
    }
    if (run.elapsed < 3) return;
    const f = this.f;
    if (f) {
      for (const r of f.racers) {
        if (stillRacing(r)) this.watch(car, r.v, true);
        else if (r.at < Infinity && !this.beaten) { this.beaten = true; this.crowd('cheer', 0.25, 0.1, 4); }
      }
    }
    if (this.counted || f || (run.time !== undefined && !twoWheels(car))) {
      const all = this.s.ctx.services.vehicles?.all;
      if (all && Math.abs(car.speed) > 12) for (const v of all) if (v !== car && v.position && Math.abs(v.position.x - car.position.x) < 30 && Math.abs(v.position.z - car.position.z) < 30 && !f?.racers.some((r) => r.v === v)) this.watch(car, v, false);
    }
  }

  private watch(me: Vehicle, v: Vehicle, rival: boolean) {
    const dx = v.position.x - me.position.x, dz = v.position.z - me.position.z;
    if (Math.abs(dx) > 30 || Math.abs(dz) > 30 || Math.abs(v.position.y - me.position.y) > 4) return;
    const small = twoWheels(me), t = this.now;
    if (!rival && (twoWheels(v) || small || Math.abs(v.speed) < 3 || t - this.shaved < 2.5)) return;
    const rx = -Math.sin(v.yaw) * (v.speed || 0) + Math.sin(me.yaw) * me.speed, rz = -Math.cos(v.yaw) * (v.speed || 0) + Math.cos(me.yaw) * me.speed;
    const a = approach(dx, dz, rx, rz, this.pass);
    if (!a || a.t > 0.5 || t - (this.passed.get(v) ?? -9) < 3 || t - this.bumped < 1) return;
    const clear = a.gap - ((me.size?.x ?? 1.8) + (v.size?.x ?? 1.8)) / 2, close = clear > -0.3 && shave(a.rel, clear, small);
    if (!rival && !close) return;
    const k = passOf(a.rel, clear, small);
    if (k < 0.12) return;
    const pitch = small ? 1.25 + 0.2 * k : lerp(0.75, 1.15, k), lead = (small ? 0.16 : PASS_PEAK) / pitch;
    if (a.t > lead + 0.08) return;
    if (this.passed.size > 40) this.passed.clear();
    this.passed.set(v, t);
    const f = this.s.m.facing, side = clamp(((dx + rx * a.t) * -f.z + (dz + rz * a.t) * f.x) / 3, -0.8, 0.8), delay = Math.max(0, a.t - lead);
    this.note(close ? 'shave' : 'pass');
    if (close) this.shaved = t;
    if (small || a.rel < FAST + 4) this.air(small ? 'whoosh_post' : 'whoosh_car', { volume: (small ? 0.9 : 0.4) + 0.5 * k, pitch, pan: side, delay: delay || undefined, force: true });
    if (close) {
      this.air('whoosh_post', { volume: 0.7, pitch: 1.3, pan: side, delay: Math.max(0, a.t - 0.12) || undefined, force: true });
      if (!small) this.air('whoosh_heavy', { volume: 0.3, pitch: 1.2, pan: side * 0.6, delay: Math.max(0, a.t - 0.3) || undefined, force: true });
    }
  }

  settle(queue: Pending[], held: Pending[]) {
    if (this.gate) {
      const q = queue.findIndex((x) => x.def.name === 'checkpoint'), car = this.car;
      if (q >= 0 && this.o && car && this.through(this.o, car)) {
        queue.splice(q, 1);
        for (let i = held.length - 1; i >= 0; i--) if (held[i].def.name === 'checkpoint' && !held[i].o.at) held.splice(i, 1);
      }
      this.gate = null;
    }
    if (this.o && queue.length) {
      const left = this.s.ctx.services.activities?.objective?.timeLeft;
      if (left !== undefined && left <= 5 && this.car) {
        const q = queue.findIndex((x) => x.def.name === 'timer_tick');
        if (q >= 0 && this.cue('tick', { pitch: 1 + 0.05 * (5 - Math.ceil(left)) })) queue.splice(q, 1);
      }
    }
    const e = this.ended;
    if (!e) return;
    this.ended = null;
    if (!this.car || queue.some((x) => x.def.name === 'death' || x.def.name === 'busted')) return;
    const f = e.f, crossed = f ? f.me.at < Infinity : e.won && e.counted;
    if (!crossed) return;
    const place = f ? f.place : 0, total = f ? f.racers.length + 1 : 0;
    const won = e.won && (f ? place === 1 : e.medal === 'gold');
    if (!this.cue('line', { volume: won ? 1 : e.won ? 0.8 : 0.6, pitch: e.won ? 1 : 0.85 })) return;
    if (!f) { if (won) this.crowd('life_whoop', 0.45, 0.3); return; }
    if (won) { this.crowd('cheer', 0.65, 0.1, 0, -0.3); this.crowd('applause', 0.4, 0.5, 0, 0.4); }
    else if (e.won && place < total) { this.crowd('applause', place === 2 ? 0.55 : 0.4, 0.3); if (place === 2) this.crowd('life_whoop', 0.35, 0.2, 0, 0.3); }
    else this.crowd('ooh', 0.35, 0.2);
  }
}

const ASKED = new Set(['countdown', 'countdown_go', 'checkpoint', 'select', 'back', 'objective', 'collect', 'boost_surge', 'cheer', 'whoosh_car', 'swing']);
export const raceCues = (s: Stage) => (typeof s.m.ac?.createBuffer === 'function' ? new RaceCues(s) : null);

import type { Ctx } from '../../../core/types.ts';
import type { Ped } from '../../pedestrians/api.ts';
import { heedChases } from '../../police/njam/oncoming.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { driverOf, saidBy, speakerFor } from '../../vehicles/occupant.ts';
import { BIKE } from '../graph.ts';
import { hostRiders } from '../ndoor1/pass.ts';
import { collect } from '../nstuck/bender.ts';
import { watchVerge } from '../ncross/around.ts';
import { vergeCheck } from '../ncross/verge.ts';
import { clamp } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';
import type { Cue, Feat } from './behavior.ts';
import { curbCheck } from './curb.ts';
import { aftermath, type Aftermath, type Personality } from './personality.ts';
import { mindRunners } from '../../police/njam/roadside.ts';

const ANGRY = ['Watch it!', 'Learn to drive!', 'Hey! My car!', 'Are you serious?!', 'I have somewhere to be!', 'What was that?!', 'Use a signal!', 'Unbelievable.'];
const HIT = ['My bumper!', 'You hit me!', 'Look what you did!', 'I just got this car!'];
const SCARED = ['Whoa!', 'That was close!', 'Oh my god!', 'Are you okay?'];

interface Grievance { kind: Personality; next: Aftermath; delay: number; at: number }

const FEATS: Partial<Record<Cue, true>> = { dodge: true, panic: true, nearMiss: true, stop: true, hazard: true, carryOn: true, rage: true, calm: true, gawk: true, yield: true, makeWay: true, overtake: true, merge: true, park: true, pullOut: true };

export const probe: { sim?: Sim } = {};

export class LifeHost {
  private ctx: Ctx;
  private sim: Sim;
  private rng: () => number;
  private saidAt = -99; private skidAt = -99;
  private griefs = new Map<Vehicle, Grievance>();
  private horn: (v: Vehicle) => void;
  private checked = -1; private slid = 0; private sensed = 0;

  constructor(ctx: Ctx, sim: Sim, horn: (v: Vehicle) => void) {
    this.ctx = ctx; this.sim = sim; this.horn = horn; this.rng = ctx.rng('traffic-life');
    sim.life.listen = (c, a) => this.on(c, a);
    hostRiders(sim, () => ctx.services.pedestrians?.courtesy, (a) => ctx.services.audio?.play(a.kind === 'bike' ? 'bike_bell' : 'horn_scooter', { at: { x: a.x, y: a.y + 1, z: a.z }, volume: a.kind === 'bike' ? 1 : 0.35 }));
    if (ctx.config.capture) probe.sim = sim;
    mindRunners(ctx, sim);
    sim.life.parking.usable = curbCheck(ctx);
    watchVerge(sim, vergeCheck(ctx));
    sim.life.parking.limit = ctx.config.quality === 'low' ? 2 : 3;
    heedChases(ctx, sim);
    ctx.events.on('vehicle:crash', (e) => {
      if (e.force < 5) return;
      this.sim.life.incident(e.x, e.z, clamp(e.force * 2.5, 15, 45), e.force > 10 ? 0.45 : 0.6, e.y);
      if (e.force > 8) sim.around(e.x, e.z, 30, (a) => {
        const m = a.mood;
        if (m && m.act === 'none' && (e.x - a.x) * a.dx + (e.z - a.z) * a.dz > 8 && !a.lane.src && this.rng() < 0.7 - m.t.nerve * 0.5) sim.life.startle(a);
      });
    });
    ctx.events.on('vehicle:horn', ({ vehicle }) => { if (vehicle.driver === 'player') sim.life.honkedAt(); });
    ctx.events.on('ped:hit', (p) => { if (p.cause === 'vehicle') sim.life.incident(p.x, p.z, 15, 0.6, p.y); });
  }

  private vehicle(a: Agent) { return (a.body as { v: Vehicle } | null)?.v; }
  private dist(x: number, z: number) { const p = this.ctx.services.player.position; return Math.hypot(p.x - x, p.z - z); }

  private on(c: Cue, a: Agent) {
    const v = this.vehicle(a);
    if (!v) return;
    const S = this.ctx.services, d = this.dist(a.x, a.z), at = { x: a.x, y: a.y + 1, z: a.z };
    if (FEATS[c]) { if (d < 120) this.ctx.events.emit('traffic:react', { vehicle: v, kind: c as Feat }); return; }
    switch (c) {
      case 'hornLong': case 'hornDouble': {
        if (d > 100) return;
        const name = c === 'hornLong' ? 'horn_long' : 'horn_double';
        if (a.kind !== 'truck' && a.kind !== 'bus' && a.kind !== 'firetruck' && S.audio?.ready && S.audio.has(name)) {
          S.audio.play(name, { at, volume: 0.9, pitch: 0.92 + (v.id % 7) * 0.03 });
          this.ctx.events.emit('traffic:honk', { vehicle: v });
        } else this.horn(v);
        return;
      }
      case 'skid':
        if (d > 60 || this.ctx.time - this.skidAt < 1.2) return;
        this.skidAt = this.ctx.time;
        S.audio?.play(a.v > 12 ? 'screech' : 'tire_chirp', { at, volume: 0.6 });
        for (const k of [-1, 1]) S.fx?.burst('dust', { x: a.x - a.dx * a.hl * 0.6 - a.dz * a.hw * 0.8 * k, y: a.y + 0.1, z: a.z - a.dz * a.hl * 0.6 + a.dx * a.hw * 0.8 * k }, { count: 3, scale: 0.6, color: '#b4b4b8', velocity: { x: a.dx * a.v * 0.4, y: 0.2, z: a.dz * a.v * 0.4 } });
        return;
      case 'angry': this.say(v, oneOf(ANGRY, this.rng()), 'annoyed'); return;
      case 'scared': this.say(v, oneOf(SCARED, this.rng()), 'panic'); return;
    }
  }

  private say(v: Vehicle, text: string, kind: 'annoyed' | 'panic', force = false) {
    const t = this.ctx.time;
    if (t - this.saidAt < (force ? 4 : 9) || this.dist(v.position.x, v.position.z) > 17 || v.kind === 'police') return;
    this.saidAt = t;
    const who = driverOf(this.ctx.services.characters, v), ped: Ped = speakerFor(v.id, v.position, who);
    this.ctx.events.emit('ped:say', { text, x: v.position.x, y: v.position.y + v.size.y + 0.6, z: v.position.z, ped, ...saidBy(who), kind });
  }

  crashed(v: Vehicle, a: Agent, impact: number, by: Vehicle | undefined, severe: boolean) {
    if (a.cls === BIKE) return;
    if (impact > 4) this.sim.life.incident(v.position.x, v.position.z, 35, severe ? 0.5 : 0.65, v.position.y);
    if (severe) { v.indicator = 'hazard'; return; }
    const m = a.mood;
    if (!m) return;
    const mine = by?.driver === 'player', heat = clamp(impact / 9, 0.3, 1);
    const next: Aftermath = mine ? aftermath(m.t, heat, this.rng(), this.sim.life.mayRage && !this.sim.life.rager) : 'carryOn';
    const delay = next === 'carryOn' ? (heat < 0.6 ? 1.2 : 2.5) : next === 'rage' ? 1.3 : next === 'stop' ? 4 + this.rng() * 2 : 5 + this.rng() * 3;
    v.indicator = (next === 'carryOn' && delay < 2) || next === 'rage' ? null : 'hazard';
    if (mine) this.say(v, oneOf(next !== 'carryOn' && m.t.temper <= 0.4 ? SCARED : HIT, this.rng()), 'annoyed', true);
    this.griefs.set(v, { kind: m.t.kind, next, delay, at: this.ctx.time });
  }

  delay(v: Vehicle) { return this.griefs.get(v)?.delay ?? 4; }

  resumed(v: Vehicle, a: Agent) {
    const g = this.griefs.get(v);
    this.griefs.delete(v);
    const life = this.sim.life, m = life.dress(a, g?.kind);
    if (!g) return;
    const p = life.player;
    g.next = collect(life, m, g.next);
    switch (g.next) {
      case 'rage': {
        if (p && life.mayRage && (p.x - a.x) * a.dx + (p.z - a.z) * a.dz > -4 && Math.hypot(p.x - a.x, p.z - a.z) < 90 && life.startRage(a, m)) return;
        if (p && life.mayRage && !life.rager && Math.hypot(p.x - a.x, p.z - a.z) < 25) life.wronged(a, 0.8, true, 'rage');
        else m.feelAt = this.sim.time + 8;
        return;
      }
      case 'hazard': life.wronged(a, 0.8, true, 'hazard'); return;
      case 'stop': case 'carryOn': m.feelAt = this.sim.time + 8; return;
      default: { const never: never = g.next; return never; }
    }
  }

  sense(b: Body | undefined, v: Vehicle | null) {
    const S = this.ctx.services, life = this.sim.life;
    life.facing.x = -Math.sin(S.player.yaw); life.facing.z = -Math.cos(S.player.yaw);
    if (b && v) {
      const vel = S.player.velocity;
      if (v.driver === 'player' && Math.hypot(vel.x - b.vx, vel.z - b.vz) < 25) { b.vx = vel.x; b.vz = vel.z; }
      const slip = v.slip ?? 0, wild = Math.max(slip > 0.45 && Math.abs(v.speed) > 8 ? slip : 0, v.handling?.drift ?? 0);
      this.slid = wild > 0.3 ? this.slid + (this.ctx.time - this.sensed) : 0;
      life.slip = this.slid > 0.25 ? wild : 0;
    } else { life.slip = 0; this.slid = 0; }
    this.sensed = this.ctx.time;
    if (this.ctx.time - this.checked < 0.5) return;
    this.checked = this.ctx.time;
    life.mayRage = !S.police?.suspended && !(S.police && S.police.level > 1);
    for (const [w, g] of this.griefs) if (w.driver === 'player' || this.ctx.time - g.at > 30) this.griefs.delete(w);
  }
}

const oneOf = (l: string[], r: number) => l[Math.floor(r * l.length)];

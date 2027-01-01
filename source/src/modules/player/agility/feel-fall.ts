import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type {} from '../api.ts';
import { closeSpill, landSpill, openSpill, type Spilling } from '../move-feel/link.ts';
import type {} from '../melee/api.ts';
import type { WipeoutCause } from '../wipeout/api.ts';
import { FLOORS, clamp, groundAt, knockOf, stuffAhead, type Cue, type Ground, type Stuff } from './feel-ground.ts';
import { Hum, Scrape, Stir, Voices } from './feel-voice.ts';
import { scrapeAt } from './feel-slide.ts';

export type Part = 'thud' | 'weight' | 'touch' | 'scuff' | 'rustle' | 'dust';
const NEVER = -99;

export class Heard {
  private ctx: Ctx;
  private at: Record<Part, number> = { thud: NEVER, weight: NEVER, touch: NEVER, scuff: NEVER, rustle: NEVER, dust: NEVER };
  live: FallFeel | null = null;
  dusted = false;
  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const E = ctx.events, fight = () => this.mark(0.5, 'thud', 'weight', 'scuff', 'rustle');
    E.on('player:land', (e) => {
      this.mark(0, 'touch', 'scuff', 'dust'); if ((e?.speed || 4) > 5) this.mark(0, 'rustle');
      const v = e?.speed ?? 0, env = ctx.services.env, wet = (env?.wetness || 0) > 0.4 || /water/.test(e?.surface ?? '');
      const loose = /^(dirt|ground|earth|soil|mud|gravel|unpaved|sand|snow)$/.test(e?.surface ?? '') || (env?.snow || 0) > 0.4;
      this.dusted = v >= 3 && (wet || loose);
    });
    E.on('game:pause', (e) => { if (e?.paused) this.live?.scrape.stop(); });
    E.on('player:damaged', (e) => {
      if (e?.amount > 0) { const a = Math.min(0.8, Math.max(0.15, e.amount / 40)); this.live?.hum.hold(Math.min(1, a * 1.3), 100 + a * 300); }
      if (e?.source === 'vehicle') this.mark(0.45, 'thud', 'scuff');
      else if ((e?.amount ?? 1) >= 1) this.mark(0, 'rustle');
    });
    E.on('vehicle:exit', (e) => { if (e?.vehicle && !twoWheels(e.vehicle) && e.vehicle.kind !== 'bus') this.mark(0.15, 'rustle'); });
    E.on('vehicle:bailout', (e) => {
      if (twoWheels(e?.vehicle)) this.mark(0, 'scuff'); else { this.mark(0, 'thud'); this.mark(0.25, 'scuff'); }
    });
    E.on('player:knocked', (e) => { if (e?.kind === 'knockdown' && /melee|fight|punch/.test(e.source ?? '')) fight(); });
    E.on('melee:hit', (e) => { if (e?.by === 'opponent' && e.outcome !== 'blocked' && (e.outcome !== 'stagger' || (e.health <= 0 && e.damage > 0))) fight(); });
    E.on('melee:knockdown', (e) => { if (e?.by === 'opponent') fight(); });
  }
  private mark(lead: number, ...parts: Part[]) { for (const p of parts) this.at[p] = this.ctx.time + lead; }
  near(p: Part, within = 0.6) { return Math.abs(this.ctx.time - this.at[p]) <= within; }
  covers(p: Part, since: number) { return this.at[p] >= since - 0.3 || this.near(p, 0.4); }
}

const twoWheels = (v?: Vehicle | null) => v?.kind === 'bike' || v?.kind === 'scooter';

const heard = new WeakMap<Ctx, Heard>();
export function listen(ctx: Ctx) {
  let h = heard.get(ctx);
  if (!h) heard.set(ctx, (h = new Heard(ctx)));
  return h;
}

const HEFT: Record<WipeoutCause, number> = { eject: 0.1, struck: 0.1, bailout: 0, drop: 0.3, knockout: -0.05 };

export function startCues(cause: WipeoutCause, speed: number, rustled: boolean, bike = false, down = false): Cue[] {
  const k = clamp(cause === 'struck' ? (speed - 2) / 7 : speed / 14), out: Cue[] = [];
  switch (cause) {
    case 'struck':
      if (bike) out.push(['melee_body', 0.5 + k * 0.4, 1], ['rail_shake', 0.8, 1.1]);
      else out.push(['crash_body', 0.5 + k * 0.45, 1.05 - k * 0.15], ['melee_body', 0.35 + k * 0.35, 0.9]);
      break;
    case 'bailout': out.push(['melee_heave', 0.6 + k * 0.5, 0.85]); break;
    case 'drop': if (!down) out.push(['melee_heave', 0.5 + k * 0.4, 0.75]); break;
    case 'knockout': if (!rustled) out.push(['cloth', 1.2, 0.85, 0.1]); break;
    case 'eject': out.push(['melee_heave', 0.8, 0.8]); break;
    default: { const never: never = cause; void never; }
  }
  if (!rustled && cause !== 'knockout') out.push(['body_rustle', 1.1, 1, 0.03]);
  return out;
}

export interface Blow { cause: WipeoutCause; kind: 'land' | 'bump' | 'wall' | 'car'; k: number; first: boolean; ground: Ground; stuff: Stuff; had: (p: Part) => boolean }

export function blowCues({ cause, kind, k: raw, first, ground, stuff, had }: Blow): Cue[] {
  const k = clamp(first ? raw + (HEFT[cause] ?? 0) : raw, 0.1, 1), out: Cue[] = [];
  const add = (p: Part | null, name: string, v: number, pitch = 1, delay = 0) => { if (v > 0.04 && !(p && first && had(p))) out.push([name, v, pitch, delay]); };
  if (kind === 'wall' || kind === 'car') {
    const s = kind === 'car' ? 'car' : stuff, gives = s === 'hedge' || s === 'soft';
    const [n, v, pitch] = cause === 'eject' && first ? ['melee_knock', 0.5, 0.9] as Cue : knockOf(s, k);
    if (!gives) add('thud', first ? 'body_fall' : 'melee_body', 0.35 + k * 0.55, 1.05 - k * 0.15);
    add(null, n, v, pitch);
    if (!gives && k > 0.45) add('weight', 'melee_weight', 0.15 + k * 0.35, 1.05 - k * 0.15);
    if (k > 0.5) add('rustle', 'body_rustle', 0.6 + k * 0.5, 0.95, 0.05);
    return out;
  }
  if (ground === 'water') { add('touch', first ? 'splash_big' : 'splash', 0.6 + k * 0.5); return out; }
  const f = FLOORS[ground], hard = (1 - f.give * 0.45) * (first && had('touch') ? 0.85 : 1), low = 1.08 - k * 0.2;
  if (first) {
    add('thud', 'body_fall', (0.55 + k * 0.7) * hard, low);
    if (k > 0.3) add('weight', 'melee_weight', (0.15 + k * 0.45) * hard, low);
    if (f.give >= 0.35) add('touch', 'touchdown_soft', 0.6 + k * 0.7, 0.9);
    else if (k > 0.4) add('touch', 'touchdown_hard', 0.2 + k * 0.5, low);
    if (ground === 'wood') add(null, 'impact_wood', 0.3 + k * 0.5, 0.75);
    else if (ground === 'metal') add(null, 'impact_metal', 0.2 + k * 0.3, 0.75);
    else if (ground === 'tile') add(null, 'step_tile', 1 + k, 0.8);
    if (ground === 'wet') add(null, 'puddle_splash', 0.9 + k * 0.8, 0.9);
    else add('scuff', f.scuff, 0.5 + k * 0.7, 0.8, 0.05);
    if (k > 0.6 && cause !== 'knockout') add('rustle', 'stride_rattle', 1 + k * 0.6, 1, 0.03);
  } else {
    add(null, k > 0.5 ? 'melee_body' : 'impact_soft', (0.25 + k * 0.6) * hard, low);
    if (ground === 'wood') add(null, 'plank_knock', 0.5 + k * 0.8, 0.85);
    else if (ground === 'metal') add(null, 'impact_metal', 0.15 + k * 0.2, 0.85);
    else if (ground === 'wet') add(null, 'step_wet', 1.2 + k, 0.9);
    else add(null, f.give >= 0.5 ? 'touchdown_soft' : f.step, 0.4 + k * 0.8, 0.85);
    if (k > 0.7) add(null, 'melee_weight', k * 0.4, 1.05);
  }
  return out;
}

export class FallFeel {
  private ctx: Ctx; private cause: WipeoutCause; private speed: number; private car?: Vehicle;
  private heard: Heard; private began: number;
  readonly voices: Voices; readonly scrape: Scrape; readonly stir: Stir; readonly hum: Hum;
  private spill: Spilling | null = null;
  private aloft = false; private thudded = false; private scuffed = -9;
  private due: (() => void)[] = [];
  private drag = 0; private ground: Ground = 'paving';
  private was = { x: 0, z: 0 };

  constructor(ctx: Ctx, cause: WipeoutCause, speed: number, car?: Vehicle) {
    this.ctx = ctx; this.cause = cause; this.speed = speed; this.car = car;
    this.heard = listen(ctx); this.began = ctx.time;
    this.voices = new Voices(ctx, 'fall-feel'); this.scrape = new Scrape(ctx); this.stir = new Stir(ctx); this.hum = new Hum(ctx);
    this.heard.live = this;
    if (car && ctx.services.player?.vehicle === car) this.spill = openSpill(ctx, car);
  }


  groundAt(name: string, p: V3) { return groundAt(this.ctx, name, p); }

  start() { this.due.push(() => this.voices.play(startCues(this.cause, this.speed, this.heard.near('rustle', 0.5) || this.heard.covers('rustle', this.began), twoWheels(this.car), this.heard.near('touch', 0.1)))); }

  rise() { this.voices.play([['body_rustle', 0.8, 0.9], ['palm_plant', 0.6, 1]]); }

  blow(kind: Blow['kind'], k: number, first: boolean, ground: Ground, at: V3, centre: V3) {
    let stuff: Stuff = 'wall';
    const flat = kind === 'land' || kind === 'bump', late = !first && flat && this.aloft;
    if (first) this.aloft = !flat; else if (late) { this.aloft = false; kind = 'land'; first = true; }
    if (kind === 'wall') {
      let dx = at.x - centre.x, dz = at.z - centre.z;
      if (Math.hypot(dx, dz) < 0.1) { dx = this.was.x; dz = this.was.z; }
      stuff = stuffAhead(this.ctx, { x: centre.x, y: at.y, z: centre.z }, dx, dz, Math.hypot(at.x - centre.x, at.z - centre.z) + 0.8);
    }
    const H = this.heard, aboard = !!this.spill;
    const had = (p: Part) => (p === 'thud' || p === 'weight' ? H.covers(p, this.began) : !late && H.near(p, p === 'scuff' ? 0.6 : 0.7));
    if (first && !flat) this.thudded = stuff !== 'hedge' && stuff !== 'soft';
    const after = (p: Part) => (p === 'thud' || p === 'weight') && (this.thudded || had(p));
    this.due.push(() => {
      const cues = late && this.thudded
        ? [['melee_body', 0.4 + k * 0.4, 0.9] as Cue, ...blowCues({ cause: this.cause, kind, k, first, ground, stuff, had: after })]
        : blowCues({ cause: this.cause, kind, k, first, ground, stuff, had: late ? after : had });
      this.voices.play(aboard ? cues.map((c): Cue => (c[0] === 'impact_soft' ? ['melee_body', c[1] * 0.7, c[2], c[3]] : c)) : cues);
    });
  }

  dust(g: Ground, at: V3, k: number, first: boolean, v: V3) {
    const p = { x: at.x, y: at.y, z: at.z }, vx = v.x, vz = v.z;
    const H = this.heard;
    if (first && this.spill) { this.ground = g; this.touch(g, k); }
    if (this.aloft) first = true;
    this.due.push(() => {
      const shown = first && H.near('dust', 0.5);
      if (shown && H.dusted) { if (g !== 'wet' && g !== 'water') this.stir.kick(g, p, Math.max(k, 0.7), vx, vz); return; }
      this.stir.kick(g, p, k, vx, vz, first);
    });
  }

  private touch(g: Ground, k: number) {
    const s = this.spill!, f = FLOORS[g], timed = !!s.owed;
    landSpill(s, f.scuff);
    this.scuffed = timed ? this.ctx.time : -9;
    this.due.push(() => this.voices.play(blowCues({ cause: this.cause, kind: 'land', k, first: true, ground: g, stuff: 'wall', had: (p) => p === 'thud' || p === 'rustle' || (timed && (p === 'touch' || p === 'scuff')) })));
  }

  slide(phase: 'start' | 'hold' | 'end', speed: number, g: Ground, voice: boolean) {
    this.ground = g;
    this.drag = phase !== 'end' && voice && g !== 'water' ? speed : 0;
    if (!this.drag) { this.scrape.stop(); return; }
    const k = clamp(speed / 10);
    if (phase === 'start' && this.cause === 'knockout') { this.drag = 0; return; }
    if (phase === 'start' && !this.heard.near('scuff', 0.5) && this.ctx.time - this.scuffed > 0.5) this.voices.play([[FLOORS[g].scuff, 0.5 + k * 0.6, 0.75]], 2);
    else if (phase === 'hold') this.voices.play([[FLOORS[g].grain, 0.5 + k * 0.8, 0.8]], 3);
  }

  step(dt: number, v: V3) {
    this.flush();
    this.voices.tick(dt);
    if (Math.hypot(v.x, v.z) > 1) { this.was.x = v.x; this.was.z = v.z; }
    if (this.drag) { const s = scrapeAt(this.ground, this.drag); this.scrape.set(s.name, s.level * 0.9, s.pitch * 0.9, dt); }
  }
  follow(speed: number) { if (this.drag) this.drag = Math.max(0.5, speed); }

  flush() { if (!this.due.length) return; const d = this.due; this.due = []; for (const f of d) f(); }
  stop(keep: boolean) { closeSpill(this.ctx, this.spill, keep ? FLOORS[this.ground].scuff : null); this.spill = null; if (this.heard.live === this) this.heard.live = null; if (keep) this.flush(); this.due = []; this.drag = 0; this.scrape.stop(); this.voices.clear(); }
}

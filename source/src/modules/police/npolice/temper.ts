
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp } from '../nav.ts';
import type { Cruiser, Host } from '../tactics/host.ts';
import { callsign } from '../tactics/radio.ts';
import { THRESHOLDS, type Wanted } from '../wanted.ts';

export const PATIENCE = [Infinity, Infinity, 60, 110, 130];
export const ALONE = [0, 0, 1, 0.5, 0.4];
export const COST = { traffic: 0.2, cruiser: 0.25, walker: 0.2 };
export const WARN = 0.7, NOTICE = 8;

export type Offence = keyof typeof COST;
export type Turn = 'warn' | 'rise' | null;

const span = (L: number) => THRESHOLDS[L + 1] - THRESHOLDS[L];
const climbs = (L: number) => L >= 2 && L <= 4;

export class Ladder {
  private level = 0;
  private warned = -1;
  private flown = 0;
  private full = false;

  reset() { this.level = 0; this.warned = -1; this.flown = 0; this.full = false; }
  get warning() { return this.warned >= 0; }

  share(w: Wanted) {
    if (!climbs(w.level)) return 0;
    return this.full && this.level === w.level ? 1 : clamp((w.heat - THRESHOLDS[w.level]) / span(w.level), 0, 1);
  }

  private follow(w: Wanted) { if (w.level !== this.level) { this.reset(); this.level = w.level; } }

  private add(w: Wanted, k: number) {
    const L = w.level, next = w.heat + k * span(L);
    if (next >= THRESHOLDS[L + 1] - 1) this.full = true;
    w.heat = Math.max(w.heat, Math.min(next, THRESHOLDS[L + 1] - 1));
  }

  offend(w: Wanted, o: Offence) { this.follow(w); if (climbs(w.level)) this.add(w, COST[o]); }

  tick(w: Wanted, dt: number, speed: number, shake = 0): Turn {
    this.follow(w);
    const L = w.level;
    if (!climbs(L)) return null;
    if (this.warned >= 0) this.warned += dt;
    if (speed > 15) {
      const pace = 1 + clamp((speed - 28) / 30, 0, 0.3), mercy = 1 - 0.75 * clamp((shake - 0.3) / 0.5, 0, 1);
      const k = Math.min((dt / PATIENCE[L]) * pace * mercy, ALONE[L] >= 1 ? Infinity : Math.max(0, ALONE[L] - this.flown));
      this.flown += k;
      this.add(w, k);
    }
    const s = this.share(w);
    if (this.warned < 0) {
      if (s < WARN) return null;
      this.warned = 0;
      return 'warn';
    }
    if (s < 1 || this.warned < NOTICE) return null;
    w.level = L + 1; w.heat = THRESHOLDS[L + 1]; w.chased *= 0.5;
    this.follow(w);
    return 'rise';
  }
}

type Body = Pick<Vehicle, 'position' | 'yaw' | 'speed'>;

export function blame(me: Body, o: Body, vx: number, vz: number, force: number, cruiser?: string): Offence | null {
  const sp = Math.hypot(vx, vz);
  if (sp < 10 || force < 8) return null;
  let ox = o.position.x - me.position.x, oz = o.position.z - me.position.z;
  const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
  const toward = vx * ox + vz * oz, [fx, fz] = yawForward(o.yaw), coming = -(fx * ox + fz * oz) * o.speed;
  if (cruiser) return (cruiser === 'block' || cruiser === 'parked') && Math.abs(o.speed) < 2 && toward > sp * 0.8 && toward > 14 ? 'cruiser' : null;
  return toward > sp * 0.7 && toward + coming > 10 ? 'traffic' : null;
}

const WARNS = [[''], [''],
  ['This pursuit is getting out of hand. Requesting authority to stop {him}.'],
  ['We cannot contain this. I may need every unit in town.'],
  ['Dispatch, get the helicopter ready. We may need it.'],
];
const SEEN: Record<Offence, string[]> = {
  traffic: ['Another car wrecked. This is getting dangerous.'],
  cruiser: ['{She} just smashed straight into a cruiser!'],
  walker: ['{She} clipped a pedestrian! This has to stop.'],
};

export class Temper {
  readonly ladder = new Ladder();
  private ctx: Ctx;
  private h: Host;
  private hist: { t: number; vx: number; vz: number }[] = [];
  private at = -99;
  private live = -99;
  private said = -99;
  private n = 0;
  private speak: (who: string, text: string) => void;

  constructor(ctx: Ctx, h: Host, speak: (who: string, text: string) => void) {
    this.ctx = ctx; this.h = h; this.speak = speak;
    ctx.events.on('vehicle:crash', (e) => { if (this.on && e.other) this.crash(e.vehicle, e.other, e.force); });
    ctx.events.on('ped:hit', (e) => {
      if (!this.on || !e.byPlayer || (e.cause && e.cause !== 'vehicle') || (e.vehicle && e.vehicle !== ctx.services.player.vehicle)) return;
      const sp = e.speed ?? this.pace().sp;
      if (sp >= 5 && sp < 11) this.offend('walker');
    });
    ctx.events.on('police:level', ({ level }) => { if (!level) { this.ladder.reset(); this.hist.length = 0; this.live = -99; } });
  }

  private get on() { return this.ctx.time - this.live < 0.3 && this.h.seen && this.h.canReport(); }

  update(dt: number, shake: number) {
    const h = this.h, w = h.wanted, vel = this.ctx.services.player.velocity, now = this.ctx.time;
    if (!climbs(w.level)) return;
    this.live = now;
    this.hist.push({ t: now, vx: vel.x, vz: vel.z });
    while (now - this.hist[0].t > 0.4) this.hist.shift();
    if (!h.seen) return;
    const L = w.level, turn = this.ladder.tick(w, dt, Math.hypot(vel.x, vel.z), shake), S = this.ctx.services;
    if (turn === 'warn') {
      this.say(null, WARNS[L][0]);
      S.feedback?.cue?.('warn', { strength: 0.6 });
    } else if (turn === 'rise') {
      h.changed(L);
      h.spawnT = Math.min(h.spawnT, 0.5);
    }
  }

  private pace() {
    let best = { vx: 0, vz: 0, sp: 0 };
    for (const q of this.hist) { const sp = Math.hypot(q.vx, q.vz); if (sp > best.sp) best = { vx: q.vx, vz: q.vz, sp }; }
    return best;
  }

  private say(c: Cruiser | null | undefined, text: string) {
    const u = c ?? this.h.cars.find((o) => o.mode === 'chase');
    this.said = this.ctx.time;
    this.speak(u ? callsign(u.v.id) : 'Dispatch', text);
  }

  private crash(a: Vehicle, b: Vehicle, force: number) {
    const me = this.ctx.services.player.vehicle;
    if (!me || force < 8) return;
    const o = a === me ? b : b === me ? a : null;
    if (!o || o === me || o.size.x < 1.2 || o.owner === 'activities') return;
    const c = this.h.cars.find((q) => q.v === o);
    if (!c && o.owner === 'police') return;
    const { vx, vz } = this.pace(), what = blame(me, o, vx, vz, force, c?.mode);
    if (what) this.offend(what, c);
  }

  private offend(what: Offence, c?: Cruiser) {
    const now = this.ctx.time, w = this.h.wanted;
    if (now - this.at < 5) return;
    this.at = now;
    this.ladder.offend(w, what);
    const s = this.ladder.share(w), warns = !this.ladder.warning && s >= WARN;
    if (!warns && now - this.said > 12 && (what !== 'traffic' || s > 0.35)) this.say(c, SEEN[what][this.n++ % SEEN[what].length]);
  }
}

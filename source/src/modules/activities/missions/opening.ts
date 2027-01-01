import { personLook, spawned } from '../persona.ts';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { BINDINGS } from '../../../core/input.ts';
import type { Ctx } from '../../../core/types.ts';
import { laidOut } from '../clearance/layout.ts';
import type { Icon } from '../icons.ts';
import type { Markers } from '../fx.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { Contact } from './jobs.ts';
import { firstDay } from '../nstory/firstday.ts';
import { ABOUT } from '../nstory/firstday-lines.ts';
import type { PlanScript, Session } from '../packs.ts';
import { kit, type Activity, type Plan, type Step } from '../plan.ts';
import type { Sites } from '../sites.ts';
import { clock } from '../store.ts';
import { planLeg, type Leg } from './leg.ts';
import * as lines from './gigs/welcome.ts';
import { OpeningWorld } from '../play-world/tours/opening.ts';
import { guardIntro, introRide, watchLent } from '../peaceful-missions/intro-guard.ts';

const COLOR = '#ffb020', PRIZE = 20, GATE_PRIZE = 4, TOKEN = 1;
const pos = (v: Vehicle): XZ => [v.position.x, v.position.z];

export const mapOpen = (ctx: Ctx) => ctx.state.paused && (!!document.querySelector('.gc-bigmap:not([hidden])') || (!document.querySelector('.gc') && BINDINGS.map.some((k) => ctx.input.keyPressed(k))));

const RUNS = new WeakMap<Plan, Ride>();
export const rideOf = (p: Plan) => RUNS.get(p);

type Leave = (c: Contact) => boolean;

export function extendOpening(list: Activity[], sites: Sites, ctx: Ctx, leave: Leave = () => false) {
  lendOpening(list, sites, ctx, leave);
  guardIntro(ctx, list);
}

function lendOpening(list: Activity[], sites: Sites, ctx: Ctx, leave: Leave) {
  const a = list.find((q) => q.kind === 'intro' && !q.pack);
  if (!a || !ctx.services.vehicles) return;
  const plain = a.plan, legs = new Map<string, Leg | null>();
  a.description = ABOUT;
  a.plan = (from, n, rng) => {
    const p = plain.call(a, from, n, rng);
    if (!p || n < 0 || p.script || !p.steps.length || !ctx.services.vehicles) return p;
    try {
      const end = p.steps[p.steps.length - 1].at, key = `${Math.round(end[0])},${Math.round(end[1])}`;
      if (!legs.has(key)) legs.set(key, planLeg(sites, end, list.find((q) => q.id === 'story-1')?.at) ?? null);
      const leg = legs.get(key);
      return leg ? new Ride(p, leg, !!ctx.services.hud, leave).plan : p;
    } catch (e) { console.warn('[activities] opening', e); return p; }
  };
}

export class Ride {
  readonly plan: Plan;
  readonly leg: Leg;
  along = 0;
  readonly walks: number;
  readonly first: number;
  private script: PlanScript;
  private s!: Session;
  private ride: Vehicle | null = null;
  private tokens: { s: number; at: XZ; home: XZ; age: number }[] = [];
  private taken = 0;
  private chime = 0;
  private looked = false;
  private caption?: HTMLElement;
  private t = 0;
  private away = 0;
  private prev?: XZ;
  private wasOn = false;
  private gates: Step[];
  private spots: Step[];
  private crowd: [Contact, () => void][] = [];
  private leave: Leave;
  private burst?: XZ;
  private hasMap: boolean;
  private journal: boolean;
  private world?: OpeningWorld;

  constructor(base: Plan, leg: Leg, hasMap: boolean, leave: Leave) {
    this.leg = leg; this.leave = leave; this.hasMap = hasMap;
    const c = leg.course, start = c.sample(0).at, end = c.sample(c.length).at, what = leg.car ? 'car' : 'bike', where = leg.name ?? 'the other side of campus';
    const head = base.steps.map((q) => ({ ...q })), finale = head[head.length - 1].done;
    delete head[head.length - 1].done;
    this.journal = /journal/.test(finale?.[1] ?? '');
    for (const q of head) q.refill = true;
    lines.welcome(head);

    const steps: Step[] = [...head];
    this.walks = head.length;
    if (hasMap) steps.push({
      type: 'custom', text: `Open the map and find the way to ${where} (press M)`, at: end, radius: 6,
      intro: ['Casey', lines.findWay(where)],
      script: { indoors: true, enter: (s) => { this.mapPins(s); }, tick: (s) => this.mapped(s), draw: () => {   } },
    });
    steps.push({
      type: 'custom', text: leg.car ? 'Get in Casey’s car (F)' : 'Hop on Casey’s bike (F)', at: start, radius: 4,
      intro: ['Casey', hasMap ? lines.takeRide(leg.car) : lines.takeRideBlind(what, where)],
      script: { enter: (s) => this.lend(s), tick: (s) => this.mounting(s), draw: (_s, fx) => this.pointAtRide(fx) },
    });
    this.first = steps.length;
    this.gates = leg.gates.map((g, i): Step => ({
      ...g, type: 'custom',
      script: { enter: (s) => { if (i === 0) this.go(s); }, tick: (s, dt) => this.riding(s, i, dt), draw: (s, fx) => this.drawGate(s, i, fx) },
    }));
    this.spots = laidOut(c, leg.gates.map((g) => ({ ...g })), leg.car);
    steps.push(...this.gates);
    this.script = { police: false, traffic: leg.car ? 0.5 : leg.onRoad ? 0.3 : 1, begin: (s) => { this.s = s; s.award = null; this.world?.begin(s); }, end: (_s, won) => this.end(won),
      stage: (w, h) => { this.world = OpeningWorld.stage(w, h, leg, this.script); }, tick: (_s, dt) => this.world?.tick(dt) };
    this.plan = { ...base, steps, script: this.script, finale: finale && hasMap ? [finale[0], finale[1].replace('Press M for the map. ', '')] : finale };
    RUNS.set(this.plan, this);
    watchLent(this.plan, this.script, this.first - 1, leg.car, () => this.ride, (v) => { this.ride = v; }, (v) => this.fits(v));
    firstDay(this);
  }

  private get icon(): Icon { return this.leg.car ? 'street_race' : 'bike_race'; }
  private fits(v: Vehicle | null | undefined): v is Vehicle {
    if (!v) return false;
    const light = v.kind === 'bike' || v.kind === 'scooter';
    return this.leg.car ? !light && !/bus|truck|ambulance|police/.test(v.kind) : light;
  }
  private get mounted() { const v = this.s?.car; return this.fits(v) && introRide(v, this.ride) ? v : null; }

  private mapPins(s: Session) {
    this.looked = false;
    s.on('game:pause', ({ paused }) => {
      if (paused && !this.looked && mapOpen(s.ctx)) { this.looked = true; this.showCaption(s); }
      else if (!paused) this.hideCaption();
    });
    s.cleanup(() => this.hideCaption());
  }
  private mapped(s: Session) {
    if (this.looked && !s.ctx.state.paused) { this.hideCaption(); return true; }
    if (s.stepTime > 25) s.step.progress = 'The map shows the whole campus';
    return s.stepTime > 120;
  }
  private showCaption(s: Session) {
    const { ctx } = s;
    const e = (this.caption = document.createElement('div'));
    e.className = 'gm-mapnote';
    const who = document.createElement('b');
    who.textContent = 'Casey'; who.style.cssText = 'color:#ffb020;margin-right:.6em';
    const pad = ctx.input.usingPad, { homes, transit } = ctx.services;
    const more = [homes?.homes.length ? `Homes are for resting and changing clothes` : '', transit?.stops?.().length ? `city buses take you across town` : ''].filter(Boolean).join(', and ');
    e.append(who, `Your route leads to Theo. Every other icon is a place or something to do. ${more ? `${more[0].toUpperCase()}${more.slice(1)}. ` : ''}Press ${pad ? 'B' : 'M'} when you’re ready.`);
    const c = this.leg.course, side = c.sample(c.length).at[1] < s.here[1] ? 'bottom:5em' : 'top:1.5em';
    e.style.cssText = `position:absolute;right:5.5em;${side};` + 'z-index:30;max-width:min(26em,60vw);padding:.7em 1.2em;border-left:.25em solid #ffb020;border-radius:.25em;background:rgba(11,15,23,.92);color:#f4f6f9;font:500 clamp(13px,1.9vmin,22px)/1.4 system-ui,sans-serif;pointer-events:none;box-shadow:0 .4em 1.5em rgba(0,0,0,.4)';
    ctx.ui.append(e);
  }
  private hideCaption() { this.caption?.remove(); this.caption = undefined; }

  private spawnRide(at: XZ, yaw: number) {
    const s = this.s, vs = s.ctx.services.vehicles, kind = this.leg.car ? 'hatchback' : 'bike';
    if (this.world) return (this.ride = this.ride ? this.world.bring(this.ride, at, yaw) : this.world.ride(at, yaw, false));
    if (this.ride && vs.all.includes(this.ride) && this.ride !== s.ctx.services.player.vehicle) vs.remove(this.ride);
    const crowded = vs.near(at[0], at[1], 1.5).length > 0 || s.sites.blocked(at, 0.5);
    const spot = crowded || this.leg.car ? vs.findSpawnSpot?.(kind, at[0], at[1], { yaw, radius: 20, where: this.leg.car ? 'curb' : 'any' }) : null;
    const p: XZ = spot ? [spot.x, spot.z] : at;
    this.ride = s.spawn(kind, p, spot?.yaw ?? yaw, { color: '#ff6a13', driver: 'none', y: spot?.y });
    if (this.ride) vs.setDamageRules?.(this.ride, { scale: 0 });
    return this.ride;
  }
  private lend(s: Session) {
    const c = this.leg.course, q = c.sample(0), yaw = yawFromDir(c.sample(8).dx, c.sample(8).dz);
    this.spawnRide(q.at, yaw);
    if (!this.ride && !this.mounted) s.win();
  }
  private mounting(s: Session) {
    if (this.mounted) return true;
    if (!this.ride || !s.ctx.services.vehicles.all.includes(this.ride) || dist(pos(this.ride), this.leg.course.sample(0).at) > 40) {
      const q = this.leg.course.sample(0);
      if (!this.spawnRide(q.at, yawFromDir(q.dx, q.dz))) { s.win(); return false; }
    }
    s.step.at = pos(this.ride!);
    return false;
  }
  private pointAtRide(fx: Markers) {
    const v = this.ride;
    if (v) fx.cue(v.position.x, v.position.z, COLOR, this.icon);
  }

  private go(s: Session) {
    const { pedestrians, transit, audio } = s.ctx.services, { course: c, car } = this.leg;
    this.script.holdsTravel = true;
    if (this.world) this.world.go(this.ride ?? this.mounted ?? this.world.nearby((v) => this.fits(v)));
    else if (pedestrians && !car) {
      const was = pedestrians.density, low = was * 0.3;
      pedestrians.density = low;
      s.cleanup(() => { if (pedestrians.density === low) pedestrians.density = was; });
    }
    audio?.setIntensity?.(0.55, 'drive');
    s.cleanup(() => audio?.setIntensity?.(null));
    s.eco.cue('countdown_go', 0.7);
    if (!this.world) for (const { vehicle: b } of transit?.buses ?? []) if (b !== s.car && c.project(pos(b)).d < 12 && dist(pos(b), s.here) < 250) s.ctx.services.vehicles.remove(b);
    if (!this.world) this.greeters(s);
    for (let k = 0, from = 0; k < this.gates.length; from = this.gates[k++].s!) {
      const to = this.gates[k].s!, gap = car ? 9 : 4.5;
      if (to - from < gap * 8) continue;
      for (let i = -2; i <= 2; i++) { const q = (from + to) / 2 + i * gap, c0 = c.sample(q), off = car ? c0.width * 0.22 : 0; const at: XZ = [c0.at[0] - c0.dz * off, c0.at[1] + c0.dx * off]; this.tokens.push({ s: q, at, home: at, age: -1 }); }
    }
    s.hush();
    s.say('Casey', lines.setOff(car, clock(this.leg.par), PRIZE));
  }

  private greeters(s: Session) {
    const peds = s.ctx.services.pedestrians, { course: c, car } = this.leg;
    if (!peds) return;
    const off = car ? Math.max(6, c.sample(c.length).width / 2 + 2) : 4.5;
    [[-1, 0], [1, 0]].forEach(([side, back], i) => {
      const m = c.sample(c.length - back), at = s.sites.open([m.at[0] - m.dz * off * side, m.at[1] + m.dx * off * side], 6, 0.8);
      if (c.project(at).d < 3) return;
      const look = personLook({ seed: 812 + i * 31, outfit: 'student', shirt: i ? '#13294b' : '#ff5f05' }, { role: 'fan' });
      const who: Contact = { at, yaw: kit.yawTo(at, m.at), appearance: look, anim: 'cheer' };
      try { this.crowd.push([who, peds.spawnNpc(s.ground(at), who.yaw, { ...spawned(look), gender: look.gender, role: look.role, anim: who.anim, indoor: false, greet: false, invulnerable: true })]);
      } catch {   }
    });
  }

  private riding(s: Session, i: number, dt: number) {
    const { course: c, car, par } = this.leg, g = this.gates[i], v = this.mounted, p = s.here;
    if (!v) {
      g.text = car ? 'Get back in the car (F)' : 'Get back on the bike (F)';
      g.progress = undefined;
      this.away += dt;
      const gone = !this.ride || !s.ctx.services.vehicles.all.includes(this.ride) || dist(pos(this.ride), p) > 60;
      if ((gone || this.away > 20) && this.away > 2 && s.ctx.services.player.mode === 'foot' && !s.indoors) {
        const q = c.sample(this.along), [fx, fz] = yawForward(s.ctx.services.player.cameraYaw);
        const near = c.project(p).d < 15 ? q.at : s.sites.open([p[0] + fx * 4, p[1] + fz * 4], 10, 1);
        if (!(this.world ? (this.ride = this.world.bring(this.ride, near, yawFromDir(q.dx, q.dz))) : this.spawnRide(near, yawFromDir(q.dx, q.dz)))) { s.win(); return false; }
        this.away = 0;
      }
      if (this.ride) g.at = pos(this.ride);
      this.wasOn = false; this.prev = undefined;
      return false;
    }
    const o = this.spots[i];
    g.at = o.at; g.s = o.s;
    if (!this.wasOn) { g.text = o.text; this.wasOn = true; this.ride = v; s.ctx.services.vehicles.setDamageRules?.(v, { scale: 0 }); }
    this.away = 0;
    this.t += dt;
    if (v.health < 60) v.health = 100;
    const here = c.project(p, this.along - 30, g.s! + 60);
    if (here.d < 40) this.along = here.s;
    const left = Math.ceil(par - this.t);
    g.progress = left > 0 ? `${i}/${this.gates.length} · Bonus ${clock(left)}` : `${i}/${this.gates.length} · Take your time`;
    const before = this.prev && dist(this.prev, p) < 30 ? this.prev : p;
    this.prev = p;
    this.chime -= dt;
    for (const k of this.tokens) {
      if (k.age >= 0) k.age += dt;
      else if (segDist(k.at, before, p) < (car ? 3 : 1.8)) {
        k.age = 0; this.taken++; s.bonus += TOKEN;
        if (this.chime <= 0) { this.chime = 0.08; s.ctx.services.audio?.play('coins', { volume: 0.35, pitch: 1 + (this.taken % 5) * 0.06 }); }
        s.ctx.input.rumble?.(0.08, 30);
      }
    }
    const passed = segDist(g.at, before, p) < g.radius || (this.along > g.s! + 12 && here.d < g.radius * 2) || (g.finish && dist(p, g.at) < g.radius * 1.4 && this.along > g.s! - 2);
    if (!passed) return false;
    this.wasOn = false;
    this.through(s, i);
    return true;
  }

  private through(s: Session, i: number) {
    const g = this.spots[i], S = s.ctx.services, at = s.ground(g.at, 2.5), n = this.gates.length;
    if (!g.finish) { S.fx?.burst('confetti', at, { count: 25 + i * 8, radius: g.width! / 3 }); S.audio?.play('checkpoint', { volume: 0.9, pitch: 0.94 + i * 0.07 }); }
    this.burst = g.at;
    s.bonus += GATE_PRIZE;
    if (i === 0) s.say('Casey', lines.firstGate(GATE_PRIZE, TOKEN));
    else if (i === n - 2 && n > 3) s.say('Casey', lines.LAST);
    else if (i === n - 3 && n > 4) s.say(...lines.MIDWAY);
    if (!g.finish) return;
    const quick = this.t <= this.leg.par;
    if (quick) s.bonus += PRIZE;
    s.note = [quick ? 'Fast finish' : '', this.taken ? `${this.taken}/${this.tokens.length} tokens` : ''].filter(Boolean).join(' · ');
    s.hush();
    if (this.plan.finale) this.plan.finale = lines.greeting(quick, !this.hasMap, this.journal);
  }

  private drawGate(s: Session, i: number, fx: Markers) {
    const { course: c, car } = this.leg, gates = this.spots, g = gates[i], next = gates[i + 1];
    if (this.burst) { const b = s.ground(this.burst); fx.burst(b.x, b.y, b.z, COLOR); this.burst = undefined; }
    if (!this.mounted) { this.pointAtRide(fx); return; }
    if (next) fx.gate(next.at[0], next.at[1], next.yaw!, next.width!, COLOR, 'after', 0);
    fx.gate(g.at[0], g.at[1], g.yaw!, g.width!, COLOR, g.finish ? 'finish' : 'next', next ? wrapAngle(kit.yawTo(g.at, c.sample(g.s! + 40).at) - g.yaw!) : 0);
    const pts: [number, number][] = [], k0 = Math.ceil((this.along + (car ? 8 : 4)) / 2) * 2;
    for (let k = k0; k <= Math.min(c.length, k0 + (car ? 60 : 32)); k += 2) pts.push(c.sample(k).at);
    fx.guide(pts, COLOR, car ? 1.8 : 0.9, k0);
    for (const k of this.tokens) if (k.s > this.along - 5 && k.s < this.along + 100 && k.age < 0.3) {
      if (fx.clear && k.age < 0) {
        const pair = [c.sample(k.s).at, c.sample(k.s + 1).at], [q] = fx.clear.bend(pair, k.s);
        k.at = [k.home[0] + q[0] - pair[0][0], k.home[1] + q[1] - pair[0][1]];
      }
      fx.token(k.at[0], k.at[1], COLOR, k.s, k.age, car ? 100 : 80);
    }
  }

  private end(won: boolean) {
    const V = this.s.ctx.services.vehicles;
    if (this.ride && V.all.includes(this.ride)) V.setDamageRules?.(this.ride, null);
    for (const [c, off] of this.crowd.splice(0)) { if (won) this.leave(c); off(); }
    this.world?.end(won);
  }
}

function segDist(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
}

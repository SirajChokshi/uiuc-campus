import { pickupKindAllows } from '../../../peaceful-missions/jobs/pickup.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Takedown, TakedownCause, Vehicle } from '../../../../vehicles/api.ts';
import { dist, type Path } from '../../../graph.ts';
import { where } from '../../../packs/garage/parking.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { kit } from '../../../plan.ts';
import type { DriveStyle } from '../../../play-popin/pursuit/api.ts';
import type { Driver, Routes, Tactics } from '../../../play-popin/pursuit/contract.ts';
import { driverFor } from '../../../play-popin/pursuit/drive/driver.ts';
import { tacticsFor } from '../../../play-popin/pursuit/drive/tactics.ts';
import { ramming } from '../../../play-popin/pursuit/takedown.ts';
import { pick } from '../../../sites.ts';
import { chartOf } from '../chart.ts';
import { gigDef, type Folk, type Gig, type Hint, type Offer, type Place, type Run } from '../contract.ts';
import { clamp, mix, mmss, paceScore } from '../rules.ts';
import { Battering, OWNER } from './bumps.ts';
import { BORROWERS, type Borrower } from './cast.ts';
import { type CastLook, recurringLook, seatDriver } from '../../persona.ts';

interface Data { who: Borrower; style: DriveStyle; dest: Place | null; limit: number }
type Stage = 'find' | 'show' | 'chase' | 'stopping' | 'free';
type How = 'ambush' | 'talked' | 'clean' | 'rough';

export const WORTH: Record<How, number> = { ambush: 1, talked: 1, clean: 0.95, rough: 0.6 };
export const chaseScore = (how: How, dock: number, t: number, par = 60) => clamp(WORTH[how] * 0.7 + paceScore(t, par, 0.4) * 0.3 - clamp(dock, 0, 0.2));
const NOTE: Record<How, string> = { ambush: 'Caught napping', talked: 'Talked down', clean: 'Clean stop', rough: 'Stopped the hard way' };

class Chase implements Gig {
  spawns = false;
  stage: Stage = 'find';
  private r: Run; private o: Offer<Data>; private d: Data; private routes: Routes;
  private drv: Driver | null = null; private td: Takedown | null = null; private tac: Tactics | null = null;
  private look: CastLook; private out: Folk | null = null;
  private t = 0; private pace = 0; private lost = 0; private wedged = 0; private owed = 0; private bumps: Battering; private bumpAt = -9;
  private shame = 0; private honkAt = -9; private alarm = 0; private how: How = 'rough'; private lastPit = false; private wait = 0;
  private destOff: (() => void) | null = null; private fretted = false; private own = 1;

  constructor(r: Run, o: Offer<Data>) {
    this.r = r; this.o = o; this.d = o.data; this.routes = chartOf(r.sites); this.bumps = new Battering(r.rng);
    this.look = recurringLook(r.ctx.services.characters, this.d.who.who, { ...kit.student(r.rng), backpack: false }, 'borrower');
  }
  private get name() { return this.d.who.name; }
  private get mine(): Vehicle | null { const v = this.r.s.car; return v && v !== this.r.car && v.size.x > 1.2 ? v : null; }
  private get gap() { return dist(this.r.me, this.r.carAt); }
  private get nerve() { return this.td ? this.td.integrity : this.own; }

  begin() {
    if (!pickupKindAllows('chase', this.o.variant)) return;
    const r = this.r;
    r.on('takedown:hit', (e) => {
      if (!this.td || e.takedown !== this.td) return;
      this.lastPit = e.kind === 'pit';
      if (e.kind === 'pit' || this.t - this.bumpAt < 2) return;
      this.bumpAt = this.t;
      this.owed += 0.06;
      const f = this.bumps.hit(e.kind, e.speed, this.t);
      if (f.mood !== 'easy' && r.chat(`${this.o.client.name} (text)`, this.bumps.g.say(OWNER, f.mood), 'owner', 10)) return;
      r.chat(this.name, this.d.who.ouch, 'ouch', 6);
    });
    r.on('vehicle:horn', (e) => {
      if (e.vehicle !== this.mine) return;
      if (this.stage === 'show' && this.gap < 60) { this.bolt(); return; }
      if (this.stage === 'chase' && this.gap < 30 && this.t - this.honkAt > 1.5) { this.honkAt = this.t; this.shame += 0.08; r.chat(this.name, ['Stop honking! People are looking!', 'I can’t hear you over my playlist!'], 'honk', 8); }
    });
    r.cleanup(() => this.letGo());
    if (!r.wheels) r.also('Dez (text)', 'I’m out of loaners. Grab any car you can find.');
  }

  private appear() {
    const r = this.r, p = this.o.place;
    const path = this.routes.escape(p.center, p.yaw, r.me, this.d.style, 700, r.rng, { toward: r.lot.at });
    const spot = path ? this.routes.laneOn(path, 4) : { at: p.lane, yaw: p.yaw };
    r.clear?.({ traffic: 0 }, { at: spot.at, r: 25 });
    const v = r.spawnCar(spot, { driver: 'ai' });
    if (!v) return;
    r.lock(`${this.name} is still driving`);
    seatDriver(r.ctx.services.characters, v, this.look);
    this.drv = driverFor(r.ctx, v, () => r.me);
    if (this.o.variant === 'showoff') { this.stage = 'show'; v.indicator = 'hazard'; r.goal(`Sneak up on ${this.name}`, where(v)); }
    else { this.drv.speed = 9; this.drv.go(path, { calm: true }); }
  }

  fetch(dt: number) {
    const r = this.r;
    if (!r.car) { if (this.gap < 230 || (this.o.variant === 'showoff' && r.due?.(this.o.place.lane))) this.appear(); if (!r.car) return; }
    const v = r.car!, drv = this.drv!;
    if (this.stage !== 'free') { drv.tick(dt); r.aim(where(v)); }
    switch (this.stage) {
      case 'find':
        if (drv.state !== 'drive' || drv.left < 60) drv.go(this.routes.escape(where(v), v.yaw, r.me, this.d.style, 600, r.rng, { toward: this.o.place.center }), { calm: true });
        if (this.mine && this.gap < 85) this.bolt();
        else if (!this.mine && this.gap < 40) r.chat('Dez (text)', 'You won’t catch them on foot. Find a car!', 'foot', 15);
        break;
      case 'show': this.showing(dt); break;
      case 'chase': this.chasing(dt); break;
      case 'stopping': this.stopping(dt); break;
      case 'free': break;
    }
  }

  private showing(dt: number) {
    const r = this.r, m = this.mine, g = this.gap, sp = m ? Math.abs(m.speed) : 0;
    if (g > 90) { this.alarm = Math.max(0, this.alarm - dt * 0.2); return; }
    const loud = sp > 11 ? (sp - 9) * 0.09 : sp > 8 ? 0.08 : -0.1;
    this.alarm = clamp(this.alarm + loud * (g < 45 ? 1.6 : 1) * dt);
    if (this.alarm >= 1) { r.bad('Spotted!', `${this.name} is making a run for it`); this.bolt(); return; }
    if (g < (m ? 11 : 5) && sp < 6) { this.how = 'ambush'; r.good('Caught napping!', `${this.name} hands over the keys`); this.halt(); }
  }

  private bolt() {
    const r = this.r, v = r.car!, drv = this.drv!, level = 1 + Math.round(r.hard * 4);
    this.stage = 'chase'; this.t = 0; this.pace = Math.max(0, this.mine?.speed ?? 0);
    this.tac = tacticsFor({ style: this.d.style, level, tricks: r.hard > 0.3 ? 1 : 0, routes: this.routes, rng: r.rng, chaser: () => r.me, home: this.o.place.center });
    drv.skill = this.tac.skill;
    const tough = mix(0.6, 0.9, r.hard);
    this.td = r.ctx.services.takedown?.engage(v, {
      attackers: () => [this.mine], toughness: tough, pitEase: 1.3, holdTime: 1.2, showDamage: false, name: this.name, tag: 'pickup',
      onSeize: () => drv.hold(true), onResume: () => drv.hold(false),
    }) ?? null;
    const dest = this.d.dest, way: Path | null = dest ? this.routes.way(where(v), dest.center, this.d.style, v.yaw) : null;
    if (dest && way) { drv.go(way, { final: true }); this.destOff = r.mark(dest.lane, `${this.name}’s getaway`, { color: BAD }); r.goal(`Stop ${this.name} before ${dest.name}`, where(v)); }
    else { drv.go(this.routes.escape(where(v), v.yaw, r.me, this.d.style, 700, r.rng, { toward: r.lot.at })); r.goal(`Stop ${this.name}`, where(v)); }
    r.clock(this.d.limit, `${this.name} kept the car for the weekend`);
    r.call('Joyride!', dest && way ? `Don’t let ${this.name} reach ${dest.name}` : `Get ${this.o.client.whose} ${this.o.car.name} back`);
    r.say(this.name, this.d.who.bolt);
    v.honk?.(); r.sound('tire_chirp', 0.8, v.position); r.music(0.75, 'chase');
  }

  private wear(n: number) { if (this.td) this.td.hurt(n, this.mine); else this.own -= n; }

  private chasing(dt: number) {
    const r = this.r, v = r.car!, drv = this.drv!, m = this.mine, g = this.gap, td = this.td;
    this.t += dt;
    if (td?.down) { this.down(td.cause ?? 'wreck'); return; }
    if (!td && this.own <= 0) { this.down('wreck'); return; }
    const sp = m?.speed ?? 0;
    this.pace = sp > this.pace ? Math.min(sp, this.pace + 8 * dt) : Math.max(0, this.pace - 2.5 * dt);
    const p = { style: this.d.style, level: 1 + Math.round(r.hard * 4), gap: g, integrity: this.nerve, pace: this.pace, scale: 0.92, t: this.t };
    drv.speed = m ? this.tac!.pace(p) : 5;
    if (!td?.seized) {
      if (this.tac!.tick(dt, drv, p)) v.honk?.();
      drv.speed = Math.max(0, drv.speed * (td?.pace ?? 1));
      if (m) {
        const how = ramming(v, m);
        if (how) this.owed += (how === 'push' ? 0.08 : 0.03) * dt;
        if (this.t > 60 && g < 40) this.owed += 0.025 * dt;
        if (g < 22 && g > 4 && how !== 'push') this.shame += dt * mix(0.03, 0.022, r.hard);
        else if (g > 50) this.shame = Math.max(0, this.shame - dt * 0.02);
      }
      for (; this.owed >= 0.02; this.owed -= 0.02) this.wear(0.02);
    }
    if (this.shame >= 1 && !td?.seized) { this.down('surrender', 'talked'); return; }
    const held = !!m && this.t > 5 && g < 9 && Math.abs(v.speed) < 2.5 && !td?.seized && !(td && td.hold > 0);
    this.wedged = held ? this.wedged + dt : Math.max(0, this.wedged - dt * 0.5);
    if (this.wedged > (td ? 4 : 1.5)) { this.down('pin'); return; }
    if (drv.final && drv.arrived) { r.fail(`${this.name} made it to ${this.d.dest?.name ?? 'the getaway'}`); return; }
    if (!this.fretted && (this.nerve < 0.4 || this.shame > 0.7)) this.fretted = r.chat(this.name, this.d.who.fret);
    this.lost = g > 230 ? this.lost + dt : Math.max(0, this.lost - dt * 2);
    if (this.lost > 12) r.fail(`${this.name} got away`);
  }

  private down(c: TakedownCause, how?: How) {
    this.how = how ?? (c === 'wreck' && !this.lastPit ? 'rough' : 'clean');
    if (this.td && !this.td.down) this.td.finish(c, this.mine);
    if (!this.td) this.r.good('Stopped!');
    this.halt();
  }
  private halt() {
    const r = this.r;
    this.stage = 'stopping'; this.wait = 0;
    r.choose(`stop:${this.how}`);
    r.clock(null); r.needWheels = false;
    this.destOff?.(); this.destOff = null;
    this.drv!.halt();
    r.say(this.name, this.how === 'ambush' ? this.d.who.caught : this.d.who.yield);
    r.music(0.4, 'drive');
  }
  private stopping(dt: number) {
    const r = this.r, v = r.car!;
    this.wait += dt;
    if (!this.out && ((this.drv!.state === 'still' && Math.abs(v.speed) < 1 && this.wait > 1) || this.wait > 5)) {
      this.letGo();
      const c = where(v), side = v.size.x / 2 + 0.8;
      const spot = [local(c, v.yaw, 0.3, -side), local(c, v.yaw, 0.3, side), local(c, v.yaw, -(v.size.z / 2 + 1))].find((q) => !r.sites.blocked(q, 0.3) && dist(q, r.me) > 2) ?? c;
      this.out = r.person(spot, v.yaw, { name: this.name, look: this.look, role: 'extra', unseen: false });
      const a = this.out?.actor;
      if (a?.enter && a.exit) { void a.enter(v, { seat: 'driver', instant: true }); v.unoccupied = true; void a.exit(); }
      this.wait = 10;
    }
    if (this.wait >= 10 && (this.wait > 13.5 || (this.wait > 11 && !this.out?.actor.vehicle))) {
      this.stage = 'free';
      r.free(v);
      this.out?.leave({ bye: 'shrug', delay: 1.5, run: true });
      r.goal(`Get in ${this.o.client.whose} ${this.o.car.name}`, where(v));
    }
  }
  private letGo() { this.td?.release(); this.td = null; }

  ready() { return this.stage === 'free'; }

  bars(): Bar[] {
    if (this.stage === 'show' && this.gap < 110) return [{ label: `${this.name}’s suspicion`, value: this.alarm, color: this.alarm > 0.6 ? BAD : WARN, urgent: this.alarm > 0.6 }];
    if (this.stage !== 'chase') return [];
    const out: Bar[] = [{ label: 'Embarrassment', value: this.shame, color: COOL }];
    if (!this.td) out.unshift({ label: 'Nerve', value: this.own, color: GOOD });
    if (this.lost > 0) out.push({ label: 'Getting away', value: 1 - this.lost / 12, text: `${Math.ceil(12 - this.lost)}s`, color: BAD, urgent: true });
    return out;
  }
  hint() {
    if (this.stage === 'show') return this.gap < 130 ? 'Creep up slowly to catch them parked. Rush in and they bolt' : '';
    if (this.stage === 'stopping') return `${this.name} is getting out`;
    if (this.stage !== 'chase') return '';
    if (!this.mine) return 'Get back behind the wheel';
    if (this.gap > 60) return 'Close the gap. Hold [Shift] to boost';
    return 'Tail close and honk [H] to shame them, or spin and box them in';
  }
  draw(fx: Parameters<NonNullable<Gig['draw']>>[0]) {
    if (this.r.phase !== 'fetch' || !this.r.car || this.stage === 'free') return false;
    const v = this.r.car;
    fx.icon('cross', v.position.x, v.position.y + v.size.y + 1.3, v.position.z, clamp(this.gap * 0.02, 0.6, 2.2));
    return true;
  }
  pilot(bold: boolean): Hint | null {
    const r = this.r, v = r.car;
    if (r.phase !== 'fetch' || !v) return null;
    if (this.stage === 'stopping') return { wait: true };
    if (this.stage === 'free') return { enter: v };
    if (!this.mine) return null;
    if (this.stage === 'show') {
      if (bold) return { to: where(v), cruise: 24, stop: false };
      const behind: XZ = local(where(v), v.yaw, -7);
      return { to: behind, cruise: this.gap < 130 ? 7 : 18, moment: this.gap < 40 ? 'sneak' : undefined };
    }
    if (this.stage === 'find') return { chase: v, cruise: 24 };
    const moment = this.t > 5 && this.gap < 30 ? 'chase' : undefined;
    return bold ? { chase: v, moment } : { chase: v, keep: 11, press: this.gap < 28 ? 'KeyH' : undefined, moment };
  }
  grade() {
    const score = chaseScore(this.how, this.bumps.dock, this.t);
    return {
      score, note: NOTE[this.how],
      rows: [['Stop', NOTE[this.how]], ...(this.t ? [['Chase', mmss(this.t)], ['Bodywork', this.bumps.word]] : [])] as [string, string][],
      finale: this.how === 'rough' ? `You got it back. ${this.o.client.name} is counting scratches with a magnifying glass.` : this.how === 'ambush' ? 'No chase, no fuss. Are you secretly a magician?' : `${this.name} has been banned from the group chat. Nice driving.`,
    };
  }
  end() { this.letGo(); }
}

export const chase = gigDef<Data>({
  kind: 'chase', variants: ['joyride', 'showoff', 'getaway'], focus: 'fetch', wheels: true, weight: 1.2,
  plan(b) {
    if (!pickupKindAllows('chase', b.variant)) return null;
    const variant = b.variant ?? pick(['joyride', 'showoff', 'getaway'], b.rng), who = pick(BORROWERS, b.rng);
    const place = b.atlas.find({ from: b.from, near: 180, far: 420, like: who.likes, avoid: b.taken }, b.rng);
    if (!place) return null;
    const dest = variant === 'getaway' ? b.atlas.find({ from: place.lane, near: 800, far: 1300, like: ['sport', 'greek', 'food', 'green'], ok: (p) => dist(p.lane, b.from) > 500 * b.atlas.scale }, b.rng) : null;
    const car = b.car(['sedan', 'hatchback', 'suv']), c = b.client;
    return {
      kind: 'chase', variant: variant === 'getaway' && !dest ? 'joyride' : variant, title: 'Joyride recovery', pitch: 'run down a joyrider', rate: 1.15, work: 70,
      place, car, client: c, waits: null, gold: 'a gentle or clever stop',
      intro: `Problem. ${c.whose} ${car.name} isn’t parked. ${who.why.replace('{p}', place.name)}${b.driving ? '' : ' Take my loaner.'}`,
      goal: `Find ${c.whose} ${car.name} near ${place.name}`,
      handover: 'You got it back! Check for crumbs later. To the shop!',
      data: { who, style: pick(['straight', 'direct', 'twisty'] as const, b.rng), dest, limit: Math.round(mix(150, 120, b.hard)) },
    };
  },
  make: (r, o) => new Chase(r, o),
  ground: (o) => ({ at: o.place.lane, early: false, roams: true }),
});

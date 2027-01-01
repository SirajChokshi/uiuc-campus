import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { metric } from '../../../controls/units.ts';
import { dist, type Path } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp, mix, toward } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { callOff, keeperOf, sameLayout } from '../../../play-world/patrol/keeper.ts';
import type { SuspicionLevel } from '../api.ts';
import { plainChase } from '../common.ts';
import type { CaseMaker, CaseRun, Chase, Outcome, PilotHint, Scene, Suspect } from '../contract.ts';
import { fleeAfoot, Scuffle, wayIn } from './hard-pursuit-stakeout/scuffle.ts';
import { LINES } from './lines.ts';
import { drive, kerbside, planStakeout, tidy, type StakePlan } from './plan.ts';
import { Glances, headStart, REVEAL, STAKES, Suspicion, tailRules } from './rules.ts';
import { seatDriver, stampLook } from '../../../play-world/persona.ts';

type Stage = 'approach' | 'watch' | 'board' | 'tail' | 'arrest' | 'chase' | 'over';
type Rush = 'early' | 'spotted';

const RING = 9, ARREST = 32;
const LOOK_WARN = 2.8, LOOK_ON = 4.3, LOOK_OFF = 6.8, LEAVE = 7.4;
const WORDS: Record<SuspicionLevel, string> = { calm: 'Calm', wary: 'Wary', alarmed: 'Alarmed', spotted: 'Spotted' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const unit = (m: number) => (metric() ? Math.round(m / 5) * 5 : Math.round((m * 3.28084) / 10) * 10);

export const stakeout: CaseMaker = (sc) => {
  const rules = tailRules(sc.level, sc.atlas.big);
  const plan = sameLayout(sc.sh, 'plan', () => planStakeout(sc.atlas, sc.routes, sc.spec.place, sc.me, sc.sh.c.start.center, rules, sc.rng));
  return plan ? new Stakeout(sc, plan, rules) : plainChase(sc);
};

export class Stakeout implements CaseRun {
  stage: Stage = 'approach';
  readonly plan: StakePlan;
  readonly sus: Suspicion;
  readonly glances: Glances;
  s!: Suspect;
  partner: Suspect | null = null;
    done = 0;
  known = false;
  cover = false;
  private scuffle: Scuffle;
  private sc: Scene; private r: Suspicion['r'];
  private t = 0; private fig: Figure | null = null; private rush: Rush | null = null; private chase: Chase | null = null;
  private end: XZ; private along = 0; private best = 0; private stalled = 0; private retries = 0; private speed = 0;
  private offPost = () => {}; private offMeet = () => {};
  private told: { level: SuspicionLevel; glancing: boolean } | null = null;
  private waiting = false; private losing = false; private look = 0; private said = new Set<string>(); private held = 0; private beat = 0; private knocked = false; private focused = false;

  constructor(sc: Scene, plan: StakePlan, r: Suspicion['r']) {
    this.sc = sc; this.plan = plan; this.r = r;
    this.sus = new Suspicion(r); this.glances = new Glances(r, sc.rng);
    this.end = plan.route.sample(plan.route.length).at;
    this.scuffle = new Scuffle(sc, () => this.fig);
  }

  start() {
    const { sc, plan } = this, sh = sc.sh, k = keeperOf(sh);
    k?.clear({ at: plan.post.at, r: 10 }, { parked: true });
    const s = sc.suspect(plan.start.at, plan.start.yaw);
    if (!s) { this.stage = 'over'; sc.finish({ caught: false, why: 'The driver slipped away' }); return; }
    this.s = s;
    sc.focus(s);
    if (plan.partner && (k?.spot('partner') || !sc.seen(plan.partner.at))) this.partner = sc.suspect(plan.partner.at, plan.partner.yaw, 'partner');
    else if (plan.partner && k) this.awaitPartner(plan.partner);
    const spot = kerbside(sc.atlas.roads, plan.start, s.v.size.x / 2);
    if (spot) {
      const yaw = yawFromDir(s.at[0] - spot[0], s.at[1] - spot[1]) + 1.2;
      const look = stampLook(s.look, { name: s.who.name, role: 'prankster' }, this.sc.ctx.services.characters);
      this.fig = k ? k.person('main', spot, yaw, look, 'phone') : sh.person(spot, yaw, look, 'phone');
      if (this.fig) s.v.unoccupied = true;
    }
    sc.siren(false);
    sc.clock(Math.max(sh.time, sc.spec.time) + 15);
    this.offPost = sc.mark(plan.post.at, { kind: 'post', label: 'Observation post', ring: RING, icon: 'search', color: COOL });
    sc.goal(`Park at the lookout near ${sc.spec.place.name}`, plan.post.at);
    sc.radio(sh.any(LINES.post), true);
    sh.s.on('vehicle:crash', (e) => {
      if ((e.vehicle === sc.ride && e.other === s.v) || (e.vehicle === s.v && e.other === sc.ride)) this.knocked = true;
    });
    sc.onEnd(() => this.clean());
  }

  private awaitPartner(p: { at: XZ; yaw: number }) {
    const sc = this.sc;
    sc.later(1, () => {
      if (this.rush || this.stage === 'chase' || this.stage === 'over' || this.stage === 'arrest') return;
      if (sc.seen(p.at)) this.awaitPartner(p); else this.partner = sc.suspect(p.at, p.yaw, 'partner');
    });
  }

  private go(stage: Stage) { this.stage = stage; this.t = 0; this.beat = 0; }
  private once(key: string, fn: () => void) { if (!this.said.has(key)) { this.said.add(key); fn(); } }

  tick(dt: number) {
    if (this.stage === 'over') return;
    this.t += dt;
    if (this.stage !== 'chase' && (this.sc.chase || this.sc.foot)) { this.leave(); this.seat(); this.go('chase'); return; }
    if (this.fig && (this.stage === 'approach' || this.stage === 'watch')) {
      if (this.scuffle.struck) { this.knocked = true; this.once('struck', () => { this.leave(); this.sus.bump(1); this.publish(); this.sc.sh.panel.callout('Cover blown!', BAD, 'They know you’re here'); }); }
      if (this.scuffle.down(dt)) return;
      if (this.scuffle.struck) { this.knocked = false; this.bolt('spotted'); return; }
    }
    switch (this.stage) {
      case 'approach': this.approach(dt); break;
      case 'watch': this.watch(dt); break;
      case 'board': if (this.t > 7 && !this.hurryIn()) { this.seat(); this.seated(); } break;
      case 'tail': this.tail(dt); break;
      case 'arrest': this.arrest(dt); break;
      case 'chase': this.chasing(); break;
      default: { const never: never = this.stage; void never; }
    }
  }


  private approach(dt: number) {
    const { sc, s } = this, gap = s.gap;
    if (gap < this.r.far) {
      this.sense(dt, true, false);
      if (this.stage !== 'approach') return;
    } else if (sc.view.suspicion) this.hide();
    if (sc.sh.parked(this.plan.post.at, RING + 4, dt, 3)) this.begin();
  }

  private begin() {
    const { sc, s } = this, sh = sc.sh;
    this.offPost();
    this.go('watch');
    sc.setPhase('watch');
    sc.clock(60);
    sc.goal(`Watch ${s.who.name}`);
    sh.panel.callout('In position', COOL, 'Sit tight and watch');
    this.zoom();
    sc.speak(s, sh.any(LINES.call));
    sc.radio(sh.any(LINES.watch), true);
  }

  private zoom() {
    const { sc, s } = this, P = sc.ctx.services.player, me = sc.ride.position, gap = s.gap || 1;
    if (!P?.cameraShot || !sc.atlas.roads.sites.clearLine(sc.me, s.at)) { sc.sh.glance(() => s.v.position, 3); return; }
    const ux = (s.at[0] - me.x) / gap, uz = (s.at[1] - me.z) / gap, f = this.fig?.p ?? s.at;
    const pose = { from: { x: me.x + ux * 3, y: me.y + 2.6, z: me.z + uz * 3 }, at: { x: (f[0] + s.at[0]) / 2, y: s.v.position.y + 1.3, z: (f[1] + s.at[1]) / 2 }, fov: clamp((2 * Math.atan(5.5 / gap) * 180) / Math.PI, 10, 40) };
    P.cameraShot(() => (sc.driving && P.boarding !== 'exit' ? pose : null), { blend: 1.2, seconds: LEAVE + 1, releaseOnLook: true });
    this.focused = true;
  }

  private watch(dt: number) {
    const { sc, s, fig } = this, sh = sc.sh;
    if (this.focused && Math.abs(sc.ride.speed) > 3) this.unfocus();
    if (this.beat === 0 && this.t > LOOK_WARN) {
      this.beat = 1;
      sh.panel.callout('Hold still', WARN, 'They’re about to look around');
      fig?.play('idle');
    } else if (this.beat === 1 && this.t > LOOK_ON) {
      this.beat = 2;
      fig?.face(sc.me); fig?.act('look_around', LOOK_OFF - LOOK_ON);
    } else if (this.beat === 2 && this.t > LOOK_OFF) {
      this.beat = 3;
      fig?.face(s.at);
      if (this.sus.value < 0.3) sh.panel.callout('Unnoticed', GOOD, '', true);
    }
    this.sense(dt, true, this.beat === 2);
    if (this.stage === 'watch' && this.t > LEAVE) { sc.speak(s, sh.any(LINES.leave)); this.board(); }
  }

  private board() {
    const { s, fig } = this;
    this.go('board');
    this.sus.glancing = false;
    this.unfocus();
    if (!fig) { this.seated(); return; }
    const v = s.v, side = (fig.p[0] - v.position.x) * Math.cos(v.yaw) - (fig.p[1] - v.position.z) * Math.sin(v.yaw) >= 0 ? 1 : -1;
    const door = local(s.at, v.yaw, 0.3, side * (v.size.x / 2 + 0.6));
    const to = wayIn(this.sc, s, fig.p, door);
    fig.walk(() => to, this.rush ? 4.6 : 2.2, () => fig.enter(v, () => { if (this.fig !== fig) return; this.seat(); this.seated(); }));
    if (to !== door) fig.around(v);
  }

  private hurryIn() {
    const f = this.fig, k = keeperOf(this.sc.sh);
    if (!f || !k || !k.watches(f.p)) return false;
    if (this.t > 14) return false;
    k.free(f);
    if (f.goal && f.speed < 4.6) { const to = f.goal, then = f.arrive; f.walk(to, 4.6, then); f.around(this.s.v); }
    else if (!f.moving) f.enter(this.s.v, () => { if (this.fig !== f) return; this.seat(); this.seated(); });
    return true;
  }

  private seat() {
    if (!this.fig) return;
    this.sc.sh.drop(this.fig); this.fig = null;
    seatDriver(this.sc.ctx.services.characters, this.s.v, this.s.look, { name: this.s.who.name, role: 'prankster' });
    this.s.v.unoccupied = false;
  }

  private seated() {
    if (this.stage !== 'board') return;
    if (this.rush) this.pursue(this.rush); else this.follow();
  }


  private follow() {
    const { sc, s, plan } = this, sh = sc.sh;
    this.go('tail');
    sc.setPhase('tail');
    sc.clock(Math.round(plan.route.length / (this.r.cruise * 0.55) + 50));
    sc.goal(`Tail ${s.who.name} without being seen`, s.at);
    sh.panel.callout('They’re moving', COOL, 'Keep your distance');
    sc.radio(sh.any(LINES.follow), true);
    this.speed = s.d.speed = this.r.cruise;
    s.d.go(plan.route, { final: true, calm: true });
    this.publish();
  }

  private tail(dt: number) {
    const { sc, s, r, plan } = this, sh = sc.sh, d = s.d, route = plan.route, gap = s.gap;
    sc.aim(s.at);
    const q = route.project(s.at, Math.max(0, this.along - 30), this.along + 150);
    if (q.d < 40) this.along = q.s;
    const left = route.length - this.along, toEnd = dist(s.at, this.end);
    this.done = Math.max(this.done, clamp(Math.max(this.along / route.length, d.routed ? 0 : 1 - toEnd / Math.max(1, dist(plan.start.at, this.end)))));
    if (this.waiting || toEnd < 24 || (d.arrived && toEnd < 60)) {
      if (gap < r.far) { this.arrive(); return; }
      if (!this.waiting) { this.waiting = true; d.halt(); }
      this.sense(dt, false, false);
      return;
    }

    if (!this.known && this.done >= REVEAL && gap < r.far) this.reveal();

    if (this.along > this.best + 8 || (!d.routed && Math.abs(s.v.speed) > 3)) { this.best = this.along; this.stalled = 0; } else this.stalled += dt;
    if (this.stalled > 12 || (d.arrived && toEnd >= 60)) {
      this.stalled = 0;
      if (++this.retries > 2) { this.arrive(); return; }
      const way: Path | null = sc.routes.way(s.at, this.end, 'direct', s.v.yaw) ?? drive(sc.atlas.roads.sites.graph('legal'), s.at, this.end);
      d.go(way && tidy(way), { final: true, calm: true });
    }

    const g = this.glances.step(dt, this.sus.value, left > 90 && gap < r.far * 0.8 && s.v.speed > 5);
    if (g === 'warn') { sh.panel.callout('Ease off', WARN, 'They’re checking the mirror'); sh.sound('notify', 0.5); }
    else if (g === 'none' && this.sus.value < 0.3) sh.panel.callout('Still unseen', GOOD, '', true);

    if ((this.look -= dt) <= 0) { this.look = 0.25; this.cover = this.hidden(); }
    const fx = -Math.sin(s.v.yaw), fz = -Math.cos(s.v.yaw), ahead = (sc.me[0] - s.at[0]) * fx + (sc.me[1] - s.at[1]) * fz > 6;
    this.sense(dt, false, this.glances.state === 'look', ahead);
    if (this.stage !== 'tail') return;

    let want = r.cruise * (1 + 0.2 * this.sus.value);
    if (this.glances.state !== 'none') want = r.cruise * 0.6;
    else if (gap > r.far * 0.7) want *= mix(1, 0.7, clamp((gap - r.far * 0.7) / (r.far * 0.4)));
    if (left < 40) want = Math.min(want, 5);
    this.speed = d.speed = toward(this.speed, want, 4 * dt);
  }

  private hidden() {
    const { sc, s } = this, a = sc.me, b = s.at, gap = s.gap;
    if (gap < 12) return false;
    if (!sc.atlas.roads.sites.clearLine(a, b)) return true;
    if (this.glances.state === 'none' || gap < this.r.near) return false;
    const ux = (b[0] - a[0]) / gap, uz = (b[1] - a[1]) / gap;
    for (const o of sc.ctx.services.vehicles?.near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, gap / 2) ?? []) {
      if (o === sc.ride || o === s.v || o.size.z < 3) continue;
      const x = o.position.x - a[0], z = o.position.z - a[1], f = x * ux + z * uz;
      if (f > 4 && f < gap - 4 && Math.abs(x * uz - z * ux) < 1.8) return true;
    }
    return false;
  }

  private sense(dt: number, parked: boolean, glancing: boolean, ahead = false) {
    const { sc, s, sus } = this, sh = sc.sh, was = sus.level, siren = !!sc.ride.siren;
    sus.glancing = glancing;
    if (this.knocked) { this.knocked = false; sus.bump(1); }
    sus.step(dt, { gap: s.gap, siren, parked, passing: this.stage === 'approach', speed: sc.ride.speed, cover: !parked && this.cover, ahead });
    this.publish();
    if (sus.spotted) { this.bolt('spotted'); return; }
    if (siren) this.once('siren', () => sc.radio(sh.any(LINES.siren)));
    if (was === 'calm' && sus.level === 'wary') this.once('wary', () => sc.speak(s, sh.any(LINES.wary)));
    if (was !== 'alarmed' && sus.level === 'alarmed') { sh.panel.callout('They’re onto you!', BAD, 'Back off'); this.once('alarmed', () => sc.radio(sh.any(LINES.alarmed))); }
    sc.view.escape = sus.lost / this.r.lose;
    if (sus.lost > 0.5 && !this.losing) {
      this.losing = true; sc.emit('pursuit:losing', { losing: true });
      sh.alarm('Losing the trail!', 'Catch up or they vanish'); sc.radio(sh.any(LINES.lost));
    } else if (sus.lost <= 0 && this.losing) { this.losing = false; sc.emit('pursuit:losing', { losing: false }); }
    if (sus.gone) { this.leave(); this.go('over'); sc.finish({ caught: false, suspect: s, why: 'You lost the trail', title: 'Trail lost' }); }
  }

  private publish() {
    const { sus, sc } = this;
    sc.view.suspicion = { value: sus.value, level: sus.level, glancing: sus.glancing, near: sus.near, far: this.r.far };
    if (this.told?.level === sus.level && this.told.glancing === sus.glancing) return;
    this.told = { level: sus.level, glancing: sus.glancing };
    sc.emit('pursuit:suspicion', { value: sus.value, level: sus.level, glancing: sus.glancing, vehicle: this.s.v });
  }
  private hide() {
    const { sc, sus } = this;
    sc.view.suspicion = null; sc.view.escape = 0;
    if (this.losing) { this.losing = false; sc.emit('pursuit:losing', { losing: false }); }
    sus.glancing = false; sus.lost = 0;
  }

  private reveal() {
    const { sc, plan } = this;
    this.known = true;
    sc.choose('stakeout', 'patient', true);
    this.offMeet = sc.mark(this.end, { kind: 'meetup', label: `Meetup: ${plan.meet}`, ring: 10, icon: 'search', color: WARN });
    sc.sh.cheerUp('Meetup found', cap(plan.meet));
    sc.radio(`They’re headed for ${plan.meet}. Stay with them.`);
    sc.goal(`Follow them to ${plan.meet}`, this.s.at);
  }


  private arrive() {
    const { sc, s } = this;
    const short = dist(s.at, this.end) > 80;
    if (!this.known && !short) this.reveal();
    if (short) { if (!this.known) { this.known = true; sc.choose('stakeout', 'patient', true); } this.offMeet(); }
    sc.lead(short ? `Followed ${s.who.name} unseen` : `Followed ${s.who.name} to ${this.plan.meet}`);
    this.hide();
    this.done = 1;
    this.go('arrest');
    s.d.halt();
    sc.clock(Math.max(sc.sh.time, 50));
    sc.goal(short ? `Arrest ${s.who.name}` : `Arrest ${s.who.name} at the meetup`, s.at);
    sc.sh.panel.callout('They’ve stopped', GOOD, 'Pull up and make the arrest');
    sc.radio(sc.sh.any(LINES.arrived));
    if (this.partner && dist(this.partner.at, s.at) < 60) sc.mark(this.partner.at, { kind: 'accomplice', label: cap(this.partner.who.name), mapOnly: true });
  }

  private arrest(dt: number) {
    const { sc, s } = this;
    sc.aim(s.at);
    if (this.beat === 0 && this.t > 1 && s.d.state === 'still') {
      this.beat = 1;
      sc.climbOut(s, (f) => {
        if (!f || this.stage !== 'arrest') return;
        if (this.partner && dist(this.partner.at, f.p) < 60) f.face(this.partner.at);
        f.play('talk');
      });
    }
    this.held = (sc.driving ? s.gap < 18 && Math.abs(sc.ride.speed) < 6 : this.reach() < 4) ? this.held + dt : 0;
    if (this.held > 0.8 || (this.t > 15 && s.gap < this.r.far) || this.t > 35) this.bust();
  }

  private bust() {
    const { sc, s } = this, k = STAKES.patient;
    if (this.stage !== 'arrest') return;
    this.go('over');
    sc.sh.sound('siren_blip', 0.8);
    const p = this.partner;
    if (p && dist(p.at, s.at) < 60) { p.d.halt(); sc.climbOut(p, (f) => { f?.face(sc.me); if (f && !f.act('shrug')) f.play('idle'); }); }
    sc.finish({ caught: true, how: 'ambush', suspect: s, bonus: k.bonus, pay: k.pay, title: 'Meetup busted!', note: 'Patience paid off' });
    sc.speak(s, sc.sh.any(LINES.busted));
  }


  private bolt(how: Rush) {
    const { sc } = this;
    if (this.rush) return;
    this.rush = how;
    if (how === 'early') sc.choose('stakeout', 'early');
    else sc.alarm(`${cap(this.s.who.name)} spotted the tail`);
    this.leave();
    if (this.fig && !sc.driving) {
      const f = this.fig; this.fig = null;
      this.go('chase');
      sc.choose('stakeout', 'brawl', false);
      if (this.partner) { sc.dismiss(this.partner); this.partner = null; }
      fleeAfoot(sc, this.s, f, { done: (o) => { this.go('over'); sc.finish({ ...o, bonus: (o.bonus ?? 0) + STAKES.spotted.bonus, note: o.note ?? 'The crew was warned' }); } });
      return;
    }
    if (this.fig) {
      if (how === 'spotted') sc.sh.panel.callout('Spotted!', BAD, 'They’re running for their car');
      else sc.sh.panel.callout('Moving in', WARN, 'They’re running for their car');
      this.board();
    } else this.pursue(how);
  }

  private leave() { this.offPost(); this.offMeet(); this.hide(); this.unfocus(); }

  private pursue(how: Rush) {
    const { sc, s } = this, k = STAKES[how], spec = sc.spec;
    this.go('chase');
    if (this.partner) { sc.dismiss(this.partner); this.partner = null; }
    this.chase = sc.pursue(s, {
      pace: spec.pace * k.pace, toughness: spec.toughness * k.toughness, tricks: spec.tricks + k.tricks, noLeads: true,
      title: how === 'spotted' ? 'Spotted!' : 'Moving in early!',
      note: how === 'spotted' ? 'They have a head start' : 'No lead, and they won’t stop easily',
      hint: () => (k.head && this.t < k.head ? 'Make up their head start. Hold [Shift] to boost' : ''),
      done: (o: Outcome) => { this.go('over'); sc.finish({ ...o, bonus: (o.bonus ?? 0) + k.bonus, note: o.note ?? (how === 'spotted' ? 'The crew was warned' : 'Caught the hard way') }); },
    });
    if (k.head) { this.chase.boost = headStart(0, k.head); sc.emit('pursuit:trick', { trick: 'headstart', vehicle: s.v }); sc.sh.sound('boost_surge', 0.9, s.v.position); }
    sc.radio(sc.sh.any(LINES[how]), true);
  }

  private chasing() {
    const c = this.chase, len = this.rush ? STAKES[this.rush].head : 0;
    if (c && len && this.sc.chase === c) c.boost = headStart(c.t, len);
  }


  afoot() { return this.stage === 'arrest' || (!!this.fig && this.scuffle.struck && (this.stage === 'approach' || this.stage === 'watch')); }
  private reach() { return this.sc.driving || !this.s.fig ? this.s.gap : dist(this.sc.me, this.s.fig.p); }

  readonly act = {
    afoot: true,
    label: () => (this.stage === 'arrest' ? 'Make the arrest' : 'Move in early (harder chase)'),
    ready: () => (this.stage === 'arrest' ? this.reach() < (this.sc.driving ? ARREST : 8) : this.sc.driving && !this.scuffle.struck && (this.stage === 'watch' || (this.stage === 'tail' && !this.known && !this.waiting)) && this.s.gap < this.r.far),
    refusal: () => (this.stage === 'arrest' ? 'Get closer to make the arrest' : ''),
    run: () => { if (this.stage === 'arrest') this.bust(); else if (this.act.ready()) this.bolt('early'); },
  };

  bars(): Bar[] {
    const { sus, r } = this, out: Bar[] = [];
    if (this.stage === 'over' || this.stage === 'chase' || this.stage === 'board' || this.stage === 'arrest') return out;
    if (this.stage === 'approach' && !this.sc.view.suspicion) return out;
    out.push({ label: 'Suspicion', value: sus.value, text: WORDS[sus.level], color: sus.level === 'calm' ? COOL : sus.level === 'wary' ? WARN : BAD, urgent: sus.level === 'alarmed' });
    if (this.stage === 'watch') out.push({ label: 'Watching', value: this.t / LEAVE, color: sus.glancing ? WARN : COOL, text: sus.glancing ? 'Looking around!' : this.beat === 1 ? 'Hold still' : 'Watching' });
    if (this.stage === 'tail') {
      const gap = this.s.gap, near = sus.near, close = gap < near && !this.cover, far = gap > r.far;
      out.push({ label: 'Distance', value: gap / r.far, text: `${unit(gap)} ${metric() ? 'm' : 'ft'} · ${close ? 'too close' : far ? 'too far' : this.cover && gap < near ? 'hidden' : `${unit(near)}–${unit(r.far)}`}`, color: close || far ? BAD : gap > r.far * 0.85 ? WARN : GOOD });
      out.push(this.known ? { label: 'To the meetup', value: this.done, color: GOOD } : { label: 'Finding the meetup', value: this.done / REVEAL, color: COOL });
      if (sus.lost > 0) out.push({ label: 'Trail lost in', value: 1 - sus.lost / r.lose, color: BAD, text: `${Math.ceil(r.lose - sus.lost)}s`, urgent: true });
    }
    return out;
  }

  hint(): string {
    const { sc, sus } = this;
    if (this.stage === 'over' || this.stage === 'chase') return '';
    if (this.scuffle.struck && (this.stage === 'approach' || this.stage === 'watch')) return sc.driving ? 'They’ve seen you. Get ready to chase' : 'They’ve seen you. Get ready to run';
    if (sc.ride.siren && this.stage !== 'arrest' && !this.rush) return 'Turn the siren off [H]';
    switch (this.stage) {
      case 'approach': return this.s.gap < this.r.near + 8 ? 'Too close! Back off to the lookout' : 'Stop in the blue ring to watch them';
      case 'watch': return this.beat === 1 || this.beat === 2 ? 'Don’t move while they look around' : 'Wait and watch, or [E] to move in early';
      case 'board': return this.rush ? 'Get ready to chase' : 'They’re getting in. Get ready to follow';
      case 'arrest': if (!sc.driving) return this.act.ready() ? 'Press [E] to make the arrest' : 'Walk up to them for an easy arrest';
        return this.s.gap < ARREST ? 'Press [E] to make the arrest' : 'Drive up to them for an easy arrest';
      case 'tail':
        if (this.s.gap > this.r.far) return 'Too far! Catch up';
        if (this.glances.state !== 'none') return this.cover ? 'Stay out of sight until they look away' : 'They’re looking back. Drop back';
        if (this.s.gap < sus.near) return 'Too close! Drop back';
        return this.known ? 'Stay with them to the meetup' : 'Keep tailing for a lead, or [E] to move in early';
      default: { const never: never = this.stage; return never; }
    }
  }

  pilot(bold: boolean): PilotHint | null {
    const r = this.r;
    switch (this.stage) {
      case 'approach': return { to: this.plan.post.at, stop: true };
      case 'watch': return { wait: true };
      case 'board': return { wait: true };
      case 'tail':
        if (bold) return { keep: r.near + 20, press: this.t > 4 };
        return { keep: this.glances.state !== 'none' ? r.near + r.look + 12 : r.near + 22 };
      case 'arrest': return this.s.gap < ARREST - 2 ? { wait: true, press: true } : { to: this.s.at, stop: false };
      case 'chase': case 'over': return null;
      default: { const never: never = this.stage; return never; }
    }
  }

  private unfocus() {
    if (!this.focused) return;
    this.focused = false;
    const P = this.sc.ctx.services.player;
    if (P?.cameraShotActive) P.cameraShot?.(null, { blend: 0.8 });
  }

  private clean() {
    this.stage = 'over';
    this.unfocus();
    if (this.fig) {
      if (callOff(this.fig)) { this.fig.goal = undefined; this.fig.play('idle'); this.s.fig = this.fig; }
      this.fig = null;
    }
  }
}

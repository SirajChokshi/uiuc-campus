import { peacefulJobs } from '../../peaceful-missions/jobs/variants.ts';
import { driftTip } from '../../keys-story/words.ts';
import { length } from '../../controls/units.ts';
import { GROUP } from '../../../../core/physics.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { MenuItem } from '../../../hud/api.ts';
import type { PackHost } from '../../packs.ts';
import { oncoming } from './lanes.ts';
import { Meter, type MeterView } from './meter.ts';
import { Combo, Detector, fmt, nextRank, noBests, Purse, rank, record, WINDOW, type Bests, type Frame, type Other, type Result, type Trick } from './score.ts';

export const SCORING: ReadonlySet<VehicleKind> = new Set(['hatchback', 'sedan', 'suv', 'pickup', 'van', 'sports', 'taxi']);
const DOWN = { x: 0, y: -1, z: 0 };
const O = { x: 0, y: 0, z: 0 };

export interface Trial { points: number; done(r: Result): void }

export class Stunts {
  readonly det = new Detector();
  readonly combo = new Combo();
  readonly purse = new Purse();
  readonly bests: Bests = noBests();
  trial: Trial | null = null;
  muted = false;
  private h: PackHost;
  private meter: Meter;
  private boost: (v: Vehicle) => number;
  private car: Vehicle | null = null;
  private f: Frame = { x: 0, z: 0, vx: 0, vz: 0, fx: 0, fz: -1, hw: 1, hl: 2.3, slip: 0, air: false, upright: true, oncoming: false };
  private others: Other[] = [];
  private lane = 0;
  private wrong = false;
  private after: { v: MeterView; t: number } | null = null;
  private settled = 0;
  private engage = -9;

  constructor(h: PackHost, boost: (v: Vehicle) => number) {
    this.h = h; this.boost = boost;
    this.meter = new Meter(h.ctx.ui, h.ctx.config.capture);
    for (const k of Object.keys(this.bests) as (keyof Bests)[]) this.bests[k] = h.eco.num(`stunts.${k}`);
    this.muted = h.eco.num('stunts.off') > 0;
    const ev = h.ctx.events;
    ev.on('vehicle:crash', (e) => { if (this.car && (e.vehicle === this.car || e.other === this.car) && (e.other || e.force > 3.5)) this.bust('Crashed'); });
    ev.on('ped:hit', (e) => { if (this.car && (e.byPlayer || e.vehicle === this.car)) this.bust('Hit someone'); });
    ev.on('player:teleport', () => this.stop());
    ev.on('player:died', () => this.stop());
    ev.on('police:busted', () => this.stop());
  }

  private get allowed() {
    if (this.trial) return true;
    return !this.muted && !this.h.active && this.h.ctx.time >= this.restUntil && !((this.h.ctx.services.police?.level ?? 0) > 0);
  }

  leave() { this.trial = null; this.stop(); this.restUntil = this.h.ctx.time + 4; }
  private restUntil = 0;

  stop() { this.det.reset(0.8); this.combo.clear(); this.after = null; this.car = null; this.meter.show(null, 1); }

  private bust(why: string) {
    const live = this.det.current(), total = this.combo.total(live);
    this.det.reset(1.5);
    const r = this.combo.end(false, why) ?? (live.length ? { banked: false, total, tricks: live, why } : null);
    if (!r) return;
    this.after = { v: { tone: 'lost', head: `${why} · chain lost`, score: total, mult: 0, lines: [], bar: 0, foot: '' }, t: 1.8 };
    this.h.ctx.services.audio?.play('error', { volume: 0.4 });
    this.trial?.done(r);
  }

  bank() {
    for (const t of this.det.flush()) this.combo.add(t);
    const r = this.combo.end(true);
    if (r) this.pay(r);
  }

  get live() { return this.combo.total(this.det.current()); }

  private pay(r: Result) {
    const { ctx, eco } = this.h, v = this.car;
    const was = rank(this.bests.points), beat = record(this.bests, r), now = rank(this.bests.points), up = now !== was;
    for (const k of Object.keys(this.bests) as (keyof Bests)[]) if (this.bests[k]) ctx.state.flags[`activities.stunts.${k}`] = this.bests[k];
    let cash = 0;
    if (this.trial) this.trial.done(r);
    else {
      cash = this.purse.take(r.total, v ? this.boost(v) : 1);
      eco.earn(cash, 'Driving stunts');
      if (cash || up) this.h.addReputation?.(cash + (up ? 50 : 0), up ? `Stunt rank ${now}` : '');
    }
    ctx.state.save();
    if (beat || up || this.trial || (!cash && r.total >= 100)) ctx.services.audio?.play(beat || up ? 'unlock_reward' : 'checkpoint', { volume: 0.5 });
    const capped = !this.trial && !cash && Purse.price(r.total) > 0;
    this.after = { v: { tone: 'banked', head: up ? `Rank up: ${now}` : beat ? 'New best chain' : 'Banked', score: r.total, mult: 0, lines: [], bar: 0,
      foot: cash ? `+$${cash}` : capped ? 'Stunt cash recharges soon' : this.trial ? `${fmt(this.trial.points)} total` : '' }, t: up ? 3.2 : 2.4 };
    this.meter.kick();
  }

  private sense(v: Vehicle, dt: number) {
    const { ctx } = this.h, f = this.f, b = v.body;
    if (!b?.isValid() || !b.isDynamic()) return false;
    const l = b.linvel(), q = b.rotation(), p = v.position;
    f.x = p.x; f.z = p.z; f.vx = l.x; f.vz = l.z;
    f.fx = -Math.sin(v.yaw); f.fz = -Math.cos(v.yaw);
    f.hw = v.size.x / 2; f.hl = v.size.z / 2;
    f.upright = 1 - 2 * (q.x * q.x + q.z * q.z) > 0.6;
    const sp = Math.hypot(l.x, l.z), fwd = l.x * f.fx + l.z * f.fz;
    const hs = v.handling;
    f.drift = hs?.drift;
    const ang = fwd <= 3 ? 0 : hs ? hs.driftAngle : Math.atan2(l.z * f.fx - l.x * f.fz, fwd);
    f.slip = Math.abs(ang); f.side = Math.sign(ang);
    if (hs) f.air = (hs.airborne || hs.airTime > 0.06) && this.settled > 0.5 && this.h.sites.inBounds([p.x, p.z], 0);
    else {
      f.air = false;
      if (sp > 5 && this.settled > 1) {
        O.x = p.x; O.y = p.y + 0.5; O.z = p.z;
        const hit = ctx.physics.raycast(O, DOWN, 1.05, GROUP.ground | GROUP.static | GROUP.prop);
        f.air = !hit && this.h.sites.inBounds([p.x, p.z], 0) && p.y > ctx.geo.height(p.x, p.z) + 0.4;
      }
    }
    if ((this.lane -= dt) <= 0) { this.lane = 0.1; this.wrong = fwd > 10 && oncoming(ctx.geo, p.x, p.z, l.x / sp, l.z / sp); }
    f.oncoming = this.wrong;
    this.others.length = 0;
    if (sp > 11) for (const o of ctx.services.vehicles.all) {
      const dx = o.position.x - p.x, dz = o.position.z - p.z;
      if (dx > 40 || dx < -40 || dz > 40 || dz < -40 || o === v || o.size.x < 1.2 || Math.abs(o.position.y - p.y) > 3) continue;
      this.others.push({ id: o.id, x: o.position.x, z: o.position.z, vx: -Math.sin(o.yaw) * o.speed, vz: -Math.cos(o.yaw) * o.speed, hw: o.size.x / 2, hl: o.size.z / 2, driven: o.driver === 'ai', police: o.kind === 'police' || o.owner === 'police' });
    }
    return true;
  }

  update(dt: number) {
    this.purse.tick(dt);
    const c = this.h.car, v = c && SCORING.has(c.kind) && c.health > 0 && this.allowed ? c : null;
    if (v !== this.car) {
      if (this.car && !c && this.allowed) this.bank();
      else if (this.car) {
        const keep = this.after?.v.tone === 'lost' ? this.after : null;
        this.stop(); this.after = keep;
      }
      this.car = v; this.settled = 0; this.det.reset(); this.wrong = false; this.lane = 0;
    }
    if (v) {
      const x = this.f.x, z = this.f.z;
      this.settled += dt;
      if (this.sense(v, dt)) {
        if (this.h.ctx.input.pressed('unstick') || (this.settled > 0.2 && Math.hypot(this.f.x - x, this.f.z - z) > 8)) { this.det.reset(1); this.settled = 0; }
        for (const t of this.det.step(this.f, this.others, dt)) {
          const before = this.combo.multiplier();
          this.combo.add(t); this.after = null;
          this.meter.kick();
          const m = this.combo.multiplier();
          if (this.h.ctx.time - this.engage > 0.15) { this.engage = this.h.ctx.time; this.h.ctx.services.audio?.play(m > before && m >= 2 ? 'collect' : 'checkpoint', { volume: 0.35, pitch: 0.9 + m * 0.08 }); }
        }
        const r = this.combo.step(dt, this.det.busy);
        if (r) this.pay(r);
      }
    }
    this.draw(dt);
  }

  private line(t: Trick, pts: number) {
    const a = t.skill === 'air' ? ` ${t.amount.toFixed(1)}s` : t.skill === 'nearMiss' ? '' : ` ${length(t.amount)}`;
    return `${t.label}${a}  +${fmt(pts)}`;
  }

  private draw(dt: number) {
    const live = this.det.current();
    if (live.length || this.combo.on) {
      const lines = [...this.combo.tricks.map((t) => this.line(t, t.points)), ...live.map((t) => this.line(t, this.combo.worth(t)))].slice(-3);
      const total = this.combo.total(live), best = this.bests.chain;
      this.meter.show({ tone: 'live', head: 'Stunt chain', score: total, mult: this.combo.multiplier(live), lines, bar: live.length ? 1 : this.combo.left / WINDOW,
        foot: best && total > best ? 'Beating your best' : best ? `Best ${fmt(best)}` : '' }, dt);
      this.after = null;
      return;
    }
    if (this.after && (this.after.t -= dt) <= 0) this.after = null;
    this.meter.show(this.after?.v ?? null, dt);
  }

  summary() { return this.bests.chain ? `${rank(this.bests.points)} · best chain ${fmt(this.bests.chain)}` : 'Chain drifts, near misses, oncoming and air'; }

  menu(back: () => void, extra: MenuItem[] = []) {
    const b = this.bests, again = () => this.menu(back, extra), n = nextRank(b.points);
    const row = (label: string, detail: string): MenuItem => ({ label, detail, run: again });
    this.h.eco.menu('Driving stunts', [
      row(b.points ? `${rank(b.points)} · ${fmt(b.points)} points` : 'No stunts banked yet', `Chain stunts within ${WINDOW} s while roaming. Mix kinds for up to ×5, and bank before you crash.${n ? ` ${n[1]} at ${fmt(n[0])}. Ranks unlock special finishes and editions at auto shops.` : ''}`),
      row(`Best chain: ${fmt(b.chain)}`, `Pays $1 per ${Purse.RATE} points, up to $${Purse.PER_CHAIN} a chain`),
      row(`Longest drift: ${length(b.drift)}`, driftTip(this.h.ctx.input, this.h.ctx.input.usingPad ? 'Tap A while steering, then hold the throttle through the slide' : 'Tap Space in a turn, then hold W and steer to keep sliding')),
      row(`Near misses: ${fmt(b.nearMiss)}`, 'Pass traffic close and fast without touching'),
      row(`Longest oncoming: ${length(b.oncoming)}`, 'Drive against traffic at speed'),
      row(`Longest air: ${b.air.toFixed(2)} s`, 'Get all four wheels off the ground'),
      ...extra,
      { label: `Stunt scoring: ${this.muted ? 'off' : 'on'}`, detail: peacefulJobs() ? 'While free roaming. Pauses during other activities.' : 'While free roaming. Pauses during other activities and police chases.', run: () => { this.muted = !this.muted; this.h.eco.set('stunts.off', this.muted ? 1 : 0); again(); } },
      { label: 'Back', run: back },
    ]);
  }
}

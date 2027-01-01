import type { XZ } from '../../../core/data.ts';
import type { GameEvents } from '../../../core/types.ts';
import type { CueName } from '../../feedback/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Markers } from '../fx.ts';
import { dist, type Path } from '../graph.ts';
import type { LiveRun } from '../missions/flow.ts';
import { segDist, strings, TrickWatch, type Body } from '../missions/gigs/stunts.ts';
import type { DashMeter, Meter } from '../missions/meter.ts';
import type { Director } from '../session.ts';
import { applies, ClockWatch, CLUTCH_BELOW, FORGIVE, headStart, purse, talent, type TalentId, type Talents } from './talents.ts';

export type Part = string | { good: string };
export interface Stage {
  d: Director;
  meter?: Meter;
  pacer?: DashMeter;
  resting(): boolean;
  company(): { extra?: string | null; spots?: XZ[]; tricks?: number };
  pop(title: string, parts: Part[], secs?: number): void;
}

const GEM = '#c58bff';
const TRICKS = { drift: 'Drift', near: 'Near miss', air: 'Air time', vault: 'Vault', hop: 'Hop', weave: 'Close weave' } as const;
type Trick = keyof typeof TRICKS;
const two = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';
const body = (v: Vehicle): Body => ({ id: v.id, x: v.position.x, z: v.position.z, yaw: v.yaw, speed: v.speed, w: v.size.x, l: v.size.z, driven: v.driver === 'ai' });

interface Gem { at: XZ; age: number }

export class TalentRun {
  readonly r: LiveRun;
  private g: Stage;
  private d: Director;
  private k: Partial<Record<TalentId, number>> = {};
  private offs: (() => void)[] = [];
  private worth: number;

  private stamina: number;
  private clock = new ClockWatch();
  given = 0;
  private saved = false;
  private told = false;
  private tuned?: Vehicle;
  private deal?: object;
  private care = 1;
  private forgive = 0;

  private watch = new TrickWatch();
  private traffic: Body[] = [];
  private scan = 0;
  private lastTrick = -9;
  private seenTricks = 0;
  private pending?: { k: Trick; at: number };
  private stylePurse = { each: 0, most: 0 };
  style = 0;
  tricks = 0;

  private gems: Gem[] = [];
  private gemPurse = { each: 0, most: 0 };
  private laid?: XZ;
  private wait = 1;
  private chime = 0;
  trail = 0;

  spoiled = false;
  private prev: XZ;

  constructor(r: LiveRun, t: Talents, g: Stage) {
    this.r = r; this.g = g; this.d = g.d;
    for (const k of t.held) if (applies(k, r.a.kind, r.a.id)) this.k[k.id] = t.power(k.id);
    this.worth = Math.max(r.plan.reward, r.a.reward || 0);
    this.stamina = this.d.ctx.state.stamina;
    this.prev = this.d.here();
    if (this.k.charm) this.forgive = FORGIVE[t.rank('charm') - 1];
    if (this.k.style) this.stylePurse = purse(this.worth, this.k.style, 4);
    if (this.k.trail) this.gemPurse = purse(this.worth, this.k.trail, 8);
    const p = g.pacer;
    if (p && (this.k.early || this.k.clutch)) { const was = p.judged.bind(p); p.judged = (e) => Math.max(0, was(e) - this.given); }
    this.listen();
  }

  has(id: TalentId) { return !!this.k[id]; }
  power(id: TalentId) { return this.k[id] ?? 0; }
  get active() { return Object.keys(this.k) as TalentId[]; }
  get spots() { return this.gems.filter((q) => q.age < 0).map((q) => q.at); }

  private on<K extends keyof GameEvents>(n: K, f: (e: GameEvents[K]) => void) { this.offs.push(this.d.ctx.events.on(n, f)); }
  private mine(v?: Vehicle) { return !!v && v === this.d.car(); }

  private listen() {
    if (this.k.style || this.k.clean) {
      this.on('vehicle:crash', (e) => { if ((this.mine(e.vehicle) || this.mine(e.other)) && e.force >= 5) this.knock(); });
      this.on('vehicle:fall', (e) => { if (!e.up && this.mine(e.vehicle)) this.knock(); });
      this.on('player:knocked', (e) => { if (e.kind === 'knockdown') this.knock(); });
      this.on('player:damaged', (e) => { if (e.amount >= 8 && !this.d.car()) this.knock(); });
    }
    if (!this.k.style) return;
    this.on('player:traverse', () => this.trick('vault'));
    this.on('vehicle:hop', (e) => { if (this.mine(e.vehicle) && e.vehicle.speed > 5) this.trick('hop'); });
    this.on('vehicle:weave', () => this.trick('weave'));
    this.on('vehicle:land', (e) => { if (this.mine(e.vehicle) && e.airTime > 0.45) this.trick('air'); });
    this.on('traffic:react', (e) => {
      const c = this.d.car();
      if (e.kind === 'nearMiss' && c && c.speed > 10 && Math.hypot(e.vehicle.position.x - c.position.x, e.vehicle.position.z - c.position.z) < 20) this.trick('near');
    });
  }

  private cue(name: CueName, sound: string, strength = 0.4, pitch = 1) {
    const S = this.d.ctx.services;
    S.audio?.play(sound, { volume: 0.5, pitch });
    S.feedback?.cue?.(name, { strength, color: '#f7bb45', skip: ['sound'] });
  }

  private knock() {
    if (this.r.elapsed < 2) return;
    this.watch.knock(); this.pending = undefined;
    if (this.k.clean && !this.spoiled) { this.spoiled = true; this.g.pop('Clean run lost', ['No bonus for a clean finish this time'], 2); }
  }

  trick(k: Trick) {
    const t = this.r.elapsed;
    if (!this.k.style || this.pending || this.style >= this.stylePurse.most || t < 2 || t - this.lastTrick < (k === 'hop' ? 8 : 4)) return;
    this.pending = { k, at: t + 0.15 };
  }
  private settleTrick() {
    const seen = this.g.company().tricks ?? 0, paid = seen > this.seenTricks;
    this.seenTricks = seen;
    if (paid) { this.pending = undefined; this.lastTrick = this.r.elapsed; }
    const p = this.pending;
    if (!p || this.r.elapsed < p.at) return;
    this.pending = undefined; this.lastTrick = this.r.elapsed;
    const v = Math.min(this.stylePurse.each, this.stylePurse.most - this.style);
    this.style += v; this.tricks++;
    this.cue('trick', 'checkpoint', 0.35, 1.1 + this.tricks * 0.05);
    this.g.pop(`Show-off: ${TRICKS[p.k]}`, [{ good: `+$${v}` }, this.style >= this.stylePurse.most ? ' · Full bonus banked' : ' · Banked for the finish'], 1.8);
  }

  tick(dt: number) {
    const r = this.r;
    if (dt <= 0 || r.approach || r.countdown > 0) return;
    const car = this.d.car(), here = this.d.here(), prev = dist(here, this.prev) > 30 ? here : this.prev;
    this.prev = here;
    if (this.k.lungs) this.breathe(this.k.lungs);
    if (this.k.early || this.k.clutch) this.time();
    if (this.g.meter && (this.k.early || this.k.charm)) this.serve(this.g.meter, dt);
    if (this.k.engine) this.tune(car);
    if (this.k.style) {
      if (car && !two(car)) {
        if ((this.scan -= dt) <= 0) {
          this.scan = 0.1; this.traffic.length = 0;
          if (car.speed > 11) for (const o of this.d.ctx.services.vehicles.near(car.position.x, car.position.z, 35)) if (o !== car) this.traffic.push(body(o));
        }
        const hs = car.handling, t = this.watch.step({ ...body(car), drift: hs?.driftTime ?? 0, boosting: false }, this.traffic, false, dt);
        if (t === 'drift' || t === 'near') this.trick(t);
      }
      this.settleTrick();
    }
    if (this.k.trail) this.gather(dt, prev, here, !!car);
  }

  private breathe(share: number) {
    const st = this.d.ctx.state, lost = this.stamina - st.stamina;
    if (lost > 0 && lost < 10) st.stamina = Math.min(100, st.stamina + lost * share);
    this.stamina = st.stamina;
  }

  private add(secs: number) {
    const r = this.r;
    r.time = (r.time ?? 0) + secs; r.given += secs; this.given += secs;
    this.clock.note(r.time);
  }
  private time() {
    const r = this.r, more = this.clock.look(r.time);
    if (r.time === undefined || r.session?.data.shift?.closing) return;
    if (more && this.k.early) {
      this.add(headStart(more, this.k.early));
    }
    if (this.given && !this.told && r.elapsed > 3) { this.told = true; this.g.pop('Early bird', [{ good: `+${this.given} s` }, ' on the clock'], 2.5); }
    if (this.k.clutch && !this.saved && this.clock.top >= 20 && r.time <= CLUTCH_BELOW && r.time > 0) {
      this.saved = this.told = true;
      this.add(this.k.clutch);
      this.g.meter?.ease(this.k.clutch);
      this.g.pop('Clutch!', [{ good: `+${this.k.clutch} s` }, ' on the clock'], 2.5);
      this.cue('boost', 'checkpoint', 0.6);
    }
  }

  private serve(m: Meter, dt: number) {
    const c = m.deal, s = (m as unknown as { s?: { t: number; care: number } }).s;
    if (!c || !s) { this.deal = undefined; return; }
    if (c !== this.deal) { this.deal = c; this.care = s.care; return; }
    if (this.g.resting()) return;
    const slow = this.power('early') + this.power('charm');
    if (slow) m.ease(dt * (slow / (1 + slow)));
    if (this.forgive && s.care < this.care) s.care += (this.care - s.care) * this.forgive;
    this.care = s.care;
  }

  private tune(car: Vehicle | null) {
    const v = car && !two(car) && car.owner !== 'garage' && car.tune ? car : undefined;
    if (v === this.tuned) return;
    this.tuned?.tune?.(null);
    this.tuned = v;
    const p = this.power('engine');
    v?.tune?.({ accel: 1 + p, grip: 1 + p * 0.4, brake: 1 + p * 0.6 });
  }

  private gather(dt: number, prev: XZ, here: XZ, riding: boolean) {
    this.chime -= dt;
    if ((this.wait -= dt) <= 0) { this.wait = 1; this.lay(riding); }
    for (const q of this.gems) {
      if (q.age >= 0) { q.age += dt; continue; }
      if (segDist(q.at, prev, here) > (riding ? 4.5 : 2.8)) continue;
      q.age = 0;
      const v = Math.min(this.gemPurse.each, this.gemPurse.most - this.trail);
      this.trail += v;
      if (this.chime <= 0) { this.chime = 0.08; this.cue('tick', 'coins', 0.2, 1 + (this.trail / this.gemPurse.most) * 0.4); }
      if (this.trail >= this.gemPurse.most) {
        this.gems = this.gems.filter((o) => o.age >= 0);
        this.g.pop('Treasure trail', [{ good: `+$${this.trail}` }, ' · Full bonus banked'], 2.2);
        this.cue('combo', 'collect', 0.5);
        break;
      }
      if (!this.gems.some((o) => o.age < 0)) this.g.pop('Treasure trail', [{ good: `+$${this.trail}` }, ' banked for the finish'], 1.8);
    }
  }

  private lay(riding: boolean) {
    const way: Path | undefined = this.r.guide;
    if (!way || way.length < 80 || this.trail >= this.gemPurse.most || this.d.indoors()) return;
    const end = way.points[way.points.length - 1].at;
    if (this.laid && dist(this.laid, end) < 25) return;
    this.laid = end;
    this.gems = [];
    const co = this.g.company();
    if (co.extra === 'race') return;
    const { sites, ctx } = this.d, V = ctx.services.vehicles, car = this.d.car(), driving = !!car && !two(car);
    const fits = (p: XZ) => !sites.blocked(p, 0.7) && (driving ? sites.onRoadway(p) : !sites.onRoadway(p) && !V?.near(p[0], p[1], 2.2).length) && !co.spots?.some((q) => dist(q, p) < 12);
    const left = Math.ceil((this.gemPurse.most - this.trail) / this.gemPurse.each);
    const spots = strings(way, { groups: way.length > 220 && left > 4 ? 2 : 1, each: 4, gap: driving ? 9 : riding ? 6 : 4 }, fits);
    this.gems = spots.slice(0, left).map((at) => ({ at, age: -1 }));
  }

  draw(fx: Markers) {
    for (let i = 0; i < this.gems.length; i++) { const q = this.gems[i]; if (q.age < 0.3) fx.token(q.at[0], q.at[1], GEM, i * 2, q.age, 110); }
  }

  payout(pay: number): [string, number][] {
    const rows: [string, number][] = [];
    if (this.style) rows.push([`${talent('style').name} ×${this.tricks}`, this.style]);
    if (this.trail) rows.push([talent('trail').name, this.trail]);
    if (this.k.clean && !this.spoiled) { const v = Math.round(pay * this.k.clean); if (v > 0) rows.push([talent('clean').name, v]); }
    return rows;
  }

  end() {
    for (const f of this.offs.splice(0)) f();
    this.tuned?.tune?.(null); this.tuned = undefined;
    this.gems = [];
  }
}

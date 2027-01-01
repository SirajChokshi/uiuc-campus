import { peacefulStarts } from '../../player/peaceful-start/start.ts';

import type { V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { dist } from '../nav.ts';
import type { Host } from '../tactics/host.ts';
import { scufflesAllowed } from '../peaceful-scuffle/block.ts';
import type { Orders } from '../../player/entry-after/orders.ts';
import { Relief } from '../entry-after/relief.ts';
import { closesIn, counted, gives, gritAt, heat, meter, rosterAt } from '../entry-after/stakes.ts';
import { boltShare, LEFT_MOST, letsGo, loosens, lullFor, runs, SPENT, strays } from '../entry-after/rules.ts';
import { formAt, guarded, held, lentAt, lets, rallied, shaken, SPARE } from './grip.ts';
import type { Brawler } from './scuffle.ts';

type End = 'ko' | 'released' | 'escaped' | 'gave_up' | 'player_down' | 'gone';
type Outcome = 'stagger' | 'knockdown' | 'ko' | 'blocked';
type State = 'approach' | 'circle' | 'windup' | 'strike' | 'recover' | 'stagger' | 'down' | 'rising' | 'out';
interface Body {
  readonly brawler: true; readonly id: number; readonly position: V3; yaw: number; officer?: boolean;
  character(): Character | null;
  move(vx: number, vz: number, dt: number): void;
  play(anim: Anim, speed?: number): void;
  alive?(): boolean;
  struck?(hit: { outcome: Outcome }): boolean | void;
  changed?(state: State): void;
  back?(why: End): void;
  quit?(): End | null;
  squad?: Orders;
  left?: boolean;
}
interface Fighter { readonly body?: Body; readonly health: number; readonly state: State; readonly ended?: boolean; readonly closed?: boolean; release(): void }
interface Fights {
  engage(who: Body, opts: { health: number; poise: number; damage: number; difficulty: 'easy' | 'normal' | 'hard'; crime: boolean; leash: number; downFor: number; spare: number; takeOpening: boolean }): Fighter | null;
  readonly fleeing?: boolean;
  readonly action?: string;
}
interface Blow { by: 'player' | 'opponent'; fighter?: Fighter; outcome: Outcome }
interface Bus { on(name: 'melee:hit' | 'melee:evade', fn: (e: Blow) => void): () => void }
export type Attack = GameEvents['player:attack'] & { move?: string; officer?: number; absorbs?: boolean; target?: unknown };

interface Loan { who: Brawler; body: Body; f: Fighter; out: boolean; away: number; fresh: number; left: number }

export interface Lender {
  struck(who: Brawler): void;
  floored(): void;
  covered?(who: Brawler): void;
  risen?(who: Brawler): void;
  yields?(who: Brawler): void;
  last?(): void;
  won(by: V3): void;
}

export class Lending {
  private ctx: Ctx;
  private h: Host;
  private owner: Lender;
  private loans: Loan[] = [];
  private worn = new WeakMap<Brawler, { left: number; at: number }>();
  private landed: Blow[] = [];
  private listening = false;
  private idle = 0;
  private relief = new Relief();
  private beaten = new WeakMap<Brawler, number>();
  taken = 0;
  readonly orders: Orders = { level: 0, lull: -1, fleeing: false, won: false, covered: (id) => { const l = this.loans.find((q) => q.who.id === id); if (l) this.owner.covered?.(l.who); } };
  downs = 0; fought = 0;
  private lately = 0; private downAt = -99; private scene: V3 | null = null; private left = false; private fled = -99; private group = false;
  joined = 0; kos = 0;
  get room() { return !this.owner.yields || this.joined < rosterAt(this.h.wanted.level); }
  get opening() { return this.open && !this.left; }
  private banked = 0;
  routed = false;
  broke = false;
  get lulled() { return this.ctx.time < this.orders.lull; }
  private bolt = -1;
  private get open() { return this.lulled && this.ctx.time < this.bolt; }
  get fleeing() { return this.orders.fleeing || this.ctx.time - this.fled < 1; }

  constructor(ctx: Ctx, h: Host, owner: Lender) { this.ctx = ctx; this.h = h; this.owner = owner; }

  private get M() { return (this.ctx.services.player as { melee?: Fights } | undefined)?.melee; }
  get ready() { return typeof this.M?.engage === 'function'; }
  get any() { return this.loans.length > 0; }
  get active() { let n = 0; for (const l of this.loans) if (!l.out) n++; return n; }
  get standing() { let n = 0; for (const l of this.loans) if (!l.out && l.f.state !== 'down' && l.f.state !== 'rising') n++; return n; }
  spent(who: Brawler) { const at = this.beaten.get(who); return at !== undefined && this.ctx.time - at < SPENT; }
  has(c: { ch: Character }) { return this.loans.length > 0 && this.loans.some((l) => l.who.ch === c.ch); }
  private gap(who: Brawler) { const p = this.ctx.services.player.position; return dist(who.pos.x, who.pos.z, p.x, p.z); }

  private listen() {
    if (this.listening) return;
    this.listening = true;
    const bus = this.ctx.events as unknown as Bus;
    const mine = (e: Blow) => !!e.fighter?.body && this.loans.some((l) => l.body === e.fighter!.body);
    bus.on('melee:hit', (e) => {
      if (!mine(e)) return;
      this.idle = 0;
      if (e.by === 'opponent') this.landed.push(e);
    });
    bus.on('melee:evade', (e) => { if (mine(e)) this.idle = 0; });
  }

  lend(who: Brawler, opening = false) { if (!scufflesAllowed()) return false;
    const M = this.M;
    if (!M?.engage || !peacefulStarts()) return false;
    this.listen();
    const F = lentAt(this.h.wanted.level), was = this.worn.get(who), full = F.health * (this.owner.yields ? gritAt(this.h.wanted.level) : 1);
    const health = was ? rallied(was.left, full, this.ctx.time - was.at) : this.spent(who) ? rallied(0, full, 0) : full;
    const body = this.bodyOf(who);
    this.orders.level = this.h.wanted.level;
    const f = M.engage(body, { ...F, health, crime: false, leash: 12, downFor: 7, spare: SPARE, takeOpening: opening });
    if (!f) return false;
    if (!this.active) {
      this.idle = 0; this.orders.won = this.orders.fleeing = false; this.broke = false; this.fled = -99; this.group = false; this.routed = false;
      if (!this.taken) {
        const o = this.relief.open(this.h.arrest, formAt(this.h.wanted.level).hold, this.ctx.time);
        this.h.arrest = this.banked = o.arrest; this.taken = o.taken;
        if (o.taken) this.owner.last?.();
      }
      if (!this.lulled) { this.fought = this.downs = this.kos = this.joined = 0; this.orders.heat = 0; }
    } else this.group = true;
    this.joined++;
    this.loans.push({ who, body, f, out: false, away: 0, fresh: this.gap(who) > 3.4 ? 2.5 : 0, left: 0 });
    who.pose('guard');
    return true;
  }

  private bodyOf(who: Brawler): Body {
    const h = this.h, loan = () => this.loans.find((l) => l.body === body);
    const body: Body = {
      brawler: true, id: who.id, position: who.pos, officer: true, squad: this.orders,
      get yaw() { return who.yaw; }, set yaw(v: number) { who.turn(v); },
      character: () => who.ch,
      move: (vx, vz, dt) => { if (vx || vz) who.shift(who.pos.x + vx * dt, who.pos.z + vz * dt); },
      play: (a, s) => who.pose(a, s),
      alive: () => who.here() && !!loan(),
      struck: (hit) => {
        this.owner.struck(who);
        if (hit.outcome === 'knockdown' || hit.outcome === 'ko') {
          const L = h.wanted.level;
          this.banked = Math.max(0, this.banked - (L >= 3 ? 0.2 : 0.5)); this.taken = shaken(this.taken, L);
          if (hit.outcome === 'ko') this.kos++;
          if (this.group && loosens(L, hit.outcome === 'ko')) this.taken = Math.max(0, this.taken - 1);
          const now = this.ctx.time;
          this.lately = now - this.downAt < 12 ? this.lately + 1 : 0; this.downAt = now; this.downs++;
          const lull = lullFor(L, hit.outcome === 'ko', this.lately);
          this.orders.lull = Math.max(this.orders.lull, now + lull);
          this.bolt = Math.max(this.bolt, now + lull * boltShare(L));
          this.scene = who.pos; this.left = false; this.relief.earn();
          this.owner.floored();
        }
        return false;
      },
      changed: (s) => {
        if (s === 'down' || s === 'out') who.lie(true); else if (s === 'circle' || s === 'approach') who.lie(false);
        const l = loan();
        if (l && s === 'out') { l.out = true; this.beaten.set(who, this.ctx.time); if ((this.group || this.owner.yields) && !this.active) this.routed = true; }
        if (l?.body.left && s !== 'down' && s !== 'rising') this.free(l);
      },
      back: (why) => { const l = loan(); if (l) this.returned(l, why); },
      quit: () => {
        const l = loan();
        if (!l) return null;
        if (!h.wanted.level || h.wanted.gaveUp || this.ctx.services.player.mode !== 'foot') return 'released';
        if (this.orders.won) return null;
        const d = this.gap(who);
        if (this.open && this.orders.fleeing && d > letsGo(h.wanted.level)) { this.leave(); return 'escaped'; }
        if (this.ctx.state.health < SPARE) return 'gave_up';
        if (l.fresh > 0 && !this.orders.fleeing) return null;
        return this.gone(l, d) ? 'escaped' : null;
      },
    };
    return body;
  }

  private gone(l: Loan, d: number) {
    const a = this.M?.action;
    if (a && a !== 'none' && !this.fleeing && (this.group || this.loans.some((q) => q !== l && !q.out))) return strays(d, l.away);
    return lets(d, l.away);
  }

  private free(l: Loan) {
    l.f.release();
    if (this.loans.includes(l)) this.returned(l, 'released');
  }

  private leave() { if (!this.left) { this.left = true; this.broke = true; } }

  private returned(l: Loan, why: End) {
    this.loans = this.loans.filter((q) => q !== l);
    if (why === 'gave_up' && !this.orders.won && !this.lulled && this.ctx.state.health < SPARE && this.gap(l.who) < 3.5) this.win(l);
    if (why === 'ko') this.worn.delete(l.who); else this.worn.set(l.who, { left: l.f.health, at: this.ctx.time });
    const lying = l.f.state === 'down' || l.f.state === 'out';
    if (!lying && l.who.here()) l.who.lie(false);
    l.who.resume();
    if (why === 'ko' && !lying && l.who.here()) this.owner.risen?.(l.who);
    if (!this.active) { this.landed.length = 0; if (why !== 'ko') this.taken = 0; if (why === 'escaped' && !this.orders.won) this.h.arrest = this.relief.repay(this.h.arrest, this.ctx.time); this.banked = 0; }
  }

  update(dt: number) {
    const h = this.h, v = this.ctx.services.player.velocity;
    this.orders.level = h.wanted.level;
    const a = this.M?.action;
    this.orders.fleeing = !!this.M?.fleeing || ((!a || a === 'none') && !!v && runs(Math.hypot(v.x, v.z), !!this.ctx.input?.held?.('sprint')));
    if (this.orders.fleeing) this.fled = this.ctx.time;
    for (const l of this.loans.slice()) {
      if (l.f.closed) { this.returned(l, 'released'); continue; }
      if (!l.who.here()) { this.free(l); continue; }
      if (l.body.left) {
        l.left += dt;
        if ((l.f.state !== 'down' && l.f.state !== 'rising') || l.left > LEFT_MOST || (l.left > 0.5 && !l.f.ended)) this.free(l);
        continue;
      }
      const d = this.gap(l.who);
      l.fresh = d > 3.4 ? l.fresh - dt : 0;
      l.away = d > 3.4 ? l.away + dt : 0;
      if (!l.out && !this.orders.won && (l.f.state === 'down' || l.f.state === 'rising') && (this.gone(l, d) || (this.open && this.orders.fleeing && d > 4))) {
        if (this.open && (this.fleeing || !this.standing)) this.leave();
        l.out = true; l.body.left = true;
        if (l.f.ended === undefined) { this.free(l); continue; }
        if (!this.active) { this.landed.length = 0; this.taken = this.banked = 0; }
      }
    }
    this.idle += dt;
    if (this.active) this.fought += dt;
    if (this.orders.won) return;
    if (this.owner.yields) {
      this.orders.heat = heat(this.fought);
      if (this.group && this.active && gives(h.wanted.level, this.kos, this.fought)) { this.fallBack(); return; }
      const brink = formAt(h.wanted.level).hold - 1;
      if (this.group && this.standing && !this.lulled && this.taken < brink && closesIn(h.wanted.level, this.fought)) { this.taken = brink; this.owner.last?.(); }
    }
    if (this.open && this.orders.fleeing && this.scene && !this.standing) {
      const p = this.ctx.services.player.position;
      if (dist(this.scene.x, this.scene.z, p.x, p.z) > 3.5) this.leave();
    }
    if (!this.lulled && (this.ctx.state.health < SPARE || (h.arrest > 0.97 && this.idle > 10))) {
      const l = this.loans.find((q) => !q.out && q.f.state !== 'down' && q.f.state !== 'rising' && this.gap(q.who) < 3);
      if (l) { this.landed.length = 0; this.win(l); return; }
    }
    for (const e of this.landed.splice(0)) {
      if (e.outcome === 'blocked') { this.banked = h.arrest = guarded(Math.max(h.arrest, this.banked)); continue; }
      const need = formAt(h.wanted.level).hold;
      this.taken = this.owner.yields ? counted(h.wanted.level, this.fought, this.taken, need) : this.taken + 1;
      h.arrest = this.taken >= need ? held(h.arrest, h.wanted.level, this.taken) : Math.max(this.banked, meter(this.taken, need));
      if (h.arrest >= 1) {
        const l = this.loans.find((q) => q.body === e.fighter?.body) ?? this.loans[0];
        if (l) this.win(l);
        return;
      }
      if (this.taken === formAt(h.wanted.level).hold - 1) this.owner.last?.();
    }
  }
  private fallBack() {
    this.landed.length = 0;
    for (const l of this.loans.slice()) {
      if (l.out) continue;
      if (l.f.state === 'down' || l.f.state === 'rising') {
        l.out = true; l.body.left = true;
        if (l.f.ended === undefined) this.free(l);
      } else { this.free(l); this.owner.yields?.(l.who); }
    }
    this.taken = this.banked = this.h.arrest = 0; this.relief.drop();
    this.routed = true;
  }
  private win(l: Loan) { this.orders.won = true; this.h.arrest = 1; this.owner.won(l.who.pos); }

  grip() {
    const h = this.h;
    if (this.lulled) {
      if (this.active && this.open) h.arrest = 0;
      if (!this.active || this.open) return 0;
    }
    if (!this.active) return -1;
    h.warnedArrest = true;
    if (this.standing && this.idle > 10) return 0.6;
    h.arrest = Math.min(0.95, Math.max(this.banked, meter(this.taken, formAt(h.wanted.level).hold)));
    return 1e-6;
  }

  clear() {
    for (const l of this.loans.slice()) this.free(l);
    this.loans = []; this.landed.length = 0; this.taken = 0;
    Object.assign(this.orders, { lull: -1, fleeing: false, won: false }); this.broke = false; this.downs = this.fought = 0; this.scene = null; this.relief.drop(); this.routed = false; this.bolt = -1; this.banked = this.kos = this.joined = 0; this.orders.heat = 0;
  }
}

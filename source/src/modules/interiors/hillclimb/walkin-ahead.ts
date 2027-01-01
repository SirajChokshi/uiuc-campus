

import { yawForward } from '../../../core/geo.ts';
import { holdForHall } from '../../../core/hillclimb/walkin-ahead-hold.ts';
import { motionOf, type Motion } from '../../../core/preload-approach.ts';
import { indoorWork } from '../../../core/progress.ts';
import { startupFor } from '../../../core/startup.ts';
import { streamFor } from '../../../core/stream.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Load } from '../hero.ts';
import { admits } from '../hero-site.ts';
import { covers, exitFor, type Place } from '../hero-spec.ts';
import { DecodeFirst } from '../seamless/decode-first.ts';
import { doorY } from '../threshold.ts';
import type { Ahead, Doorway, Open, Owner, Threshold, WalkIn } from './walkin-api.ts';
import { Budget, limitsOn, MB, type Fill, type Urgency } from './walkin-ahead-budget.ts';
import { foresee, outsideBusy, packs, Yield } from './walkin-ahead-cap.ts';
import { close, Course, Guesses, MARKED, order, RANGES, rank, SPRINT, VISITED, type Door, type Ranges, type Seen, type Walker } from './walkin-ahead-choose.ts';
import { filesOf, Stash, type Files } from './walkin-ahead-files.ts';
import { Arrival, entryBytes, entryFiles, entryOf, hasRoom, isHeaviest, preloadFor, short } from './walkin-ahead-big.ts';
import { HALL_CAP, HALL_GOAL, HALL_HOLD, hallClass, HEAVY_KEEP_M, HEAVY_STEADY, HEAVY_KEEP_S, hallSeconds, HEAVY_CAP, isShop, Steady } from './walkin-ahead-hall.ts';
import { fameOf, goalAmong, goalsOf, Visits } from './walkin-ahead-intent.ts';
import { askedOf, drawingOf, fetchedElsewhere, inDoorway, measureLeaves, type Drawing } from './walkin-ahead-peers.ts';
import { modelFirst } from './walkin-ahead-first.ts';
import { EARLY, Early, LARGE } from './walkin-ahead-spread.ts';
import { weightOfLoad } from './walkin-ahead-size.ts';
import { atDoor } from './walkin-stall-aim.ts';

type Any = any;

const EVERY = 0.25;
export const KEEP_S = 45, KEEP_M = 25;
export const HOLD_M = 25;
const ASK_S = 5;
const FETCH_GAP = 0.5, PATH = 16, AROUND = 25, AHEAD = 45, THEIRS = 60;
const AGAIN = 15;
const STUCK = 15;
const GIVE_S = 1.5;
const MARGIN = 8;
const PRESSED = 7.5;
const SPRINTING = 10;
const TURNED_M = 8, TURNED_S = 2;
const LARGE_AHEAD = 60, CLAIM_S = 3;
const SHY_S = 20;
const TRUST = 1.25;

interface Ref { t: Threshold; walk: boolean; sure: boolean }
type Scoped = WalkIn & { serves?(h: Open): boolean };
type Way = Door<Open, Ref>;
type Pick1 = Seen<Open, Ref>;

interface Held {
  h: Open;
  job: Promise<Load> | null;
  load: Load | null;
  bytes: number;
  left: number;
  sure: number;
  began: number; guess: boolean; rushed: boolean;
  bound?: number;
  at?: Place;
  owing?: boolean;
  d: number;
}

export interface Means {
  weigh(load: Load, h: Open): number;
  drawing: Drawing;
  fill(): Fill;
  guess(h: Open): number;
  hall(h: Open): boolean;
  huge(h: Open): boolean;
  game: { room(bytes: number): boolean; short(): boolean };
  busy(): boolean;
}

export class Foresee implements Ahead {
  readonly budget: Budget;
  readonly stats = { loads: 0, guesses: 0, hits: 0, abandoned: 0, evicted: 0, cramped: 0, rushed: 0, dropped: 0, kept: 0, returned: 0, adopted: 0 };
  private ctx: Ctx;
  private w: WalkIn;
  private O: Owner;
  private R: Ranges;
  private means: Means;
  private stash: Stash;
  private held = new Map<Open, Held>();
  private lead: Held | null = null;
  private inside: Held | null = null;
  private kept: Held | null = null;
  private parted: Open | null = null;
  private mine: Open[] = [];
  private every: Open[] = [];
  private t = 0; private due = 0; private felt = 0;
  private gone = new Map<Open, number>();
  private taken = new Set<Open>();
  private shy = -Infinity;
  private known = new Map<Open, number>();
  private foreseen = new Map<Open, number>();
  private files = new Map<Open, Files>();
  private ways = new WeakMap<Threshold, Way | null>();
  private doors: Way[] = []; private scanned = -Infinity; private sx = 0; private sz = 0;
  private orphans = new Set<{ at: number }>();
  private guesses = new Guesses();
  private halls = new Map<Open, 'plain' | 'heavy' | 'door'>();
  private steady = new Steady<Open>();
  private give: Yield;
  private arrival: Arrival;
  private early: Early;
  private course = new Course();
  private visits = new Visits<Open>();
  private m: Motion | null = null;
  private off = false;

  constructor(w: WalkIn, means?: Partial<Means>) {
    const ctx = (this.ctx = w.ctx), q = ctx.config.quality;
    this.w = w; this.O = w.owner;
    this.R = RANGES[q] ?? RANGES.high;
    this.budget = new Budget(q);
    this.stash = new Stash(ctx.assets, q);
    const packed = packs(ctx);
    this.means = {
      weigh: weightOfLoad,
      drawing: drawingOf(w),
      fill: () => this.fill(),
      guess: (h) => {
        const E = entryOf(h.e, h.spec, q, this.first(h));
        return E ? entryBytes(ctx.assets, h.e, h.spec, q, packed, E) : foresee(ctx.assets, h.e, h.spec, q, packed);
      },
      huge: (h) => isHeaviest(ctx.assets, h.e, h.spec, entryOf(h.e, h.spec, q, this.first(h))),
      game: { room: (b) => hasRoom(b), short: () => short() },
      busy: () => outsideBusy(ctx),
      hall: (h) => !isShop(h.spec, h.e),
      ...means,
    };
    this.give = new Yield(() => this.means.busy(), GIVE_S);
    this.arrival = new Arrival(w);
    this.early = new Early(w, measureLeaves);
    this.hook();
  }


  ready(h: Open): boolean {
    if (!h.got) return false;
    if (this.off || !this.manages(h) || this.O.hero === h) return true;
    try {
      const H = this.held.get(h) ?? this.take(h, this.w.heading?.hero === h || this.asked === h);
      if (H) this.land(H);
    } catch (e) { this.fail(e); }
    return true;
  }

  want(h: Open) {
    if (this.off || !this.manages(h) || this.O.hero === h) return;
    try {
      const had = this.held.get(h);
      if (!had && h === this.parted && this.halls.has(h) && h !== this.asked && !this.meant(h, true)) return;
      if (!had && (!this.meant(h) || (this.taken.has(h) && h !== this.asked && this.away(h) > PRESSED))) return;
      if (!had && !this.fits(h, this.away(h))) return;
      const H = had ?? this.take(h, true);
      if (!H) return;
      if (H.guess) this.hit(H);
      this.expect(H);
      this.rush(H);
    } catch (e) { this.fail(e); }
  }

  keep(h: Open): boolean {
    if (this.off || !this.manages(h) || !h.got) return false;
    try {
      const H = this.inside?.h === h && this.inside.load === h.got ? this.inside : this.make(h);
      this.inside = null; this.parted = h;
      H.load = h.got; H.job = h.job;
      H.left = this.t; H.sure = -1; H.guess = false;
      if (this.t - this.felt >= 1) this.feel();
      if (this.budget.tight || this.beside(h) || (this.heavy(h) && this.means.game.short())) return false;
      h.got.parts?.strip();
      H.bytes = this.measure(h, h.got);
      if (!this.admit(H, 'near')) return false;
      this.held.set(h, H); this.lead = this.kept = H; this.stats.kept++;
      this.gone.delete(h);
      this.due = 0;
      return true;
    } catch (e) { this.fail(e); return false; }
  }

  spareAs(h: Open): 'idle' | 'ahead' | null {
    const H = this.off ? undefined : this.held.get(h);
    if (!H || (h as Any).needed || this.returns(h) || this.w.now?.door.hero === h) return null;
    if (H === this.kept) return 'idle';
    return this.t < H.sure || this.t < (H.bound ?? -1) || this.w.heading?.hero === h ? null : 'ahead';
  }
  surrender(h: Open) {
    const H = this.held.get(h);
    if (!H || !this.spareAs(h)) return false;
    this.drop(H);
    return true;
  }

  holds(h: Open) { return !this.off && (this.held.has(h) || this.w.now?.door.hero === h); }

  update(dt: number) {
    if (this.off) return;
    try { this.step(dt); } catch (e) { this.fail(e); }
  }

  rest() {
    if (this.off) return;
    try { this.clear(); this.stash.stop(); holdForHall(this.ctx, false); this.m = null; this.due = 0; this.scanned = -Infinity; } catch (e) { this.fail(e); }
  }

  prepared(h: Open) { const l = this.of(h)?.load; return !!l && this.means.drawing.done(l); }

  report() {
    const H = this.lead ?? this.inside;
    return {
      held: this.lead?.h.spec.id ?? null, all: [...this.held.keys()].map((h) => h.spec.id), inside: this.inside?.h.spec.id ?? null,
      mb: Math.round(this.budget.used / MB), cap: Math.round(this.budget.limit / MB), pressure: this.budget.pressure,
      ready: !!H && this.prepared(H.h), ...this.stats,
      budget: { ...this.budget.stats, peak: Math.round(this.budget.stats.peak / MB) },
      stash: { ...this.stash.stats, shared: this.stash.shared },
    };
  }


  private manages(h: Open) { return !h.broken && this.serves(h); }
  private serves(h: Open) { return !h.spec.behind && ((this.w as Scoped).serves?.(h) ?? true); }
  private heavy(h: Open) { return (this.halls.get(h) ?? 'plain') !== 'plain'; }
  private fits(h: Open, d: number) {
    if (!this.heavy(h) || h.loading || h === this.asked || d <= PRESSED) return true;
    if (this.roomy(h) && this.means.game.room(this.size(h))) return true;
    if (!this.refused.has(h)) { this.refused.add(h); this.stats.cramped++; }
    return false;
  }
  private refused = new Set<Open>();
  private first(h: Open) { return (h.spec.exits?.[0]?.inside ?? h.spec.spawn)?.level ?? 0; }
  private arrivalAt(h: Open, s?: Pick1): Place | undefined {
    const to = this.w.heading?.hero === h ? this.w.heading.exit : null;
    if (to) return to.inside;
    const w = s?.door ?? this.nearest(h);
    return ((w && exitFor(h.spec, w.ref.t.e))?.inside) ?? h.spec.spawn;
  }
  private alone(h: Open) {
    const c = this.halls.get(h), q = this.ctx.config.quality, cap = c === 'heavy' ? HEAVY_CAP : HALL_CAP;
    return !c || c === 'door' ? 0 : cap[q] ?? cap.high;
  }
  private of(h: Open) { return this.held.get(h) ?? (this.inside?.h === h ? this.inside : null); }

  private hook() {
    const O = this.O, stream = O.stream.bind(O), noop = () => {};
    this.every = [...new Set(O.heroes.values())];
    this.mine = this.every.filter((h) => this.serves(h));
    for (const h of this.mine) {
      if (!h.spec.exits?.length) continue;
      const huge = this.means.huge(h);
      if (!huge && !h.spec.parts?.length && !this.means.hall(h)) continue;
      const c = hallClass(this.forecast(h), this.ctx.config.quality);
      this.halls.set(h, huge && c === 'plain' ? 'heavy' : c);
    }
    O.stream = (p) => {
      if (this.off || this.riding()) return stream(p);
      const mine: [Open, Open['preload'], Open['release']][] = [];
      for (const h of this.mine) if (!h.broken) { mine.push([h, h.preload, h.release]); h.preload = noop; h.release = noop; }
      try { stream(p); } finally {
        for (const [h, a, b] of mine) { h.preload = a; h.release = b; }
        for (const [h] of mine) if (h.loading && h !== O.hero && !this.held.has(h)) { this.due = 0; break; }
      }
    };
    for (const h of this.mine) {
      const release = h.release.bind(h);
      h.release = () => {
        const H = this.of(h);
        if (H) {
          if (H === this.inside) { if (this.halls.has(h)) this.parted = h; this.inside = null; }
          else { if (h.loading && !h.broken && h !== O.hero && !O.transit && !O.fading) this.evicted(H); this.forget(H); }
        }
        if (h.got?.group?.parent && !h.cols?.length && h !== O.hero) h.got.group.removeFromParent();
        release();
      };
    }
  }

  private fail(e: unknown) {
    console.warn('[walkin] preparing interiors ahead is off', e);
    this.off = true; this.stash.stop(); holdForHall(this.ctx, false);
    this.held.clear(); this.lead = this.inside = this.kept = null;
  }

  private meant(h: Open, back = false) {
    const d = this.away(h);
    if (!back && (d < PRESSED || h === this.asked || h === this.marked?.h)) return true;
    const P = this.ctx.services.player as Any, w = this.nearest(h), to = this.w.heading?.hero === h ? this.w.heading : null;
    const sp = typeof P?.wishSpeed === 'number' ? P.wishSpeed : this.m?.speed ?? 0;
    if (sp > SPRINT && d > SPRINTING && !this.halls.has(h)) return false;
    const vx = typeof P?.wishSpeed === 'number' ? P.wishX : this.m?.vx ?? 0, vz = typeof P?.wishSpeed === 'number' ? P.wishZ : this.m?.vz ?? 0, v = Math.hypot(vx, vz);
    const fx = to?.nx ?? w?.fx, fz = to?.nz ?? w?.fz;
    if (back && (sp < 0.8 || !v)) return false;
    return sp < 0.8 || !v || fx === undefined || fz === undefined || -(vx * fx + vz * fz) / v >= 0.65;
  }

  private evicted(H: Held) {
    this.taken.add(H.h); this.shy = this.t + SHY_S; this.gone.set(H.h, this.t); this.stats.evicted++;
    const job = H.h.job;
    if (job && !H.h.got) { const o = { at: H.began }, end = () => { this.orphans.delete(o); }; this.orphans.add(o); job.then(end, end); }
  }
  private roomy(h: Open) { return (this.O as Any).memory?.mayPreload?.(h) !== false; }
  private spareRoom(h: Open, bytes: number) {
    const B = (this.w as Any).budget as { room?(u: string): number } | undefined;
    if (typeof B?.room !== 'function') return true;
    let back = 0;
    for (const H of this.held.values()) if (H.h !== h) back += H.bytes;
    return B.room('ahead') + back >= bytes * 1.3;
  }

  private get asked(): Open | null { return askedOf(this.w); }


  private step(dt: number) {
    this.t += dt;
    const O = this.O, S = this.ctx.services, P = S.player;
    if (!P?.position) return;
    if (O.hero && this.inside?.h !== O.hero) this.entered(O.hero);
    else if (!O.hero && this.inside) { if (this.halls.has(this.inside.h)) this.parted = this.inside.h; this.inside = null; }
    for (const H of this.held.values()) if (!H.load && H.h.got) { this.land(H); this.due = 0; }
    if (this.kept && !O.transit && (this.budget.tight || this.beside(this.kept.h))) this.unkeep();
    if (this.t < this.due) return;
    this.due = this.t + EVERY;
    if (O.transit || O.fading) return;
    if (this.t - this.felt >= 1) this.feel();
    const riding = this.riding();
    if (riding || O.inside || O.hero || S.homes?.current) {
      this.clear(); this.stash.stop(); this.m = null; const at = O.hero ?? this.w.now?.door.hero; holdForHall(this.ctx, !riding && !!at && this.large(at));
      if (riding) this.due = this.t + 1;
      return;
    }
    if (startupFor(this.ctx).pending) return;
    this.look();
  }

  private riding() { const P = this.ctx.services.player; return !!P && (!!P.vehicle || P.mode === 'drive' || P.mode === 'ride'); }

  private feel() {
    this.budget.feel(this.means.fill(), this.t - this.felt); this.felt = this.t;
    if (this.kept && this.budget.tight) this.unkeep();
  }

  private beside(h: Open) {
    for (const o of this.every) if (o !== h && o.loading) return true;
    return false;
  }

  private returns(h: Open) { return h === this.asked || inDoorway(this.w, h); }

  private unkeep() {
    const K = this.kept;
    if (K && !this.returns(K.h)) this.drop(K);
  }

  private walker(m: Motion): Walker {
    const e = this.ctx.camera.matrixWorld.elements, n = Math.hypot(e[8], e[10]) || 1, P = this.ctx.services.player as Any;
    const [cx, cz] = this.course.dir;
    const w: Walker = { m, y: P.position.y, lx: -e[8] / n, lz: -e[10] / n, cx, cz, top: this.course.top };
    if (typeof P.wishSpeed === 'number' && Number.isFinite(P.wishX + P.wishZ)) { w.wx = P.wishX; w.wz = P.wishZ; w.ws = P.wishSpeed; }
    return w;
  }

  private entered(h: Open) {
    this.inside = null; this.parted = null; this.taken.delete(h);
    this.visits.note(h);
    const H = this.held.get(h);
    if (H) {
      if (H.left >= 0) this.stats.returned++;
      if (H.guess) this.hit(H);
      this.budget.forget(h); this.held.delete(h);
      if (this.lead === H) this.lead = null;
      if (this.kept === H) this.kept = null;
      this.land(H);
      H.left = -1;
      this.inside = H;
    } else if (this.manages(h) && h.got) { this.inside = this.make(h); this.inside.load = h.got; }
    this.clear(); this.stash.stop();
  }

  private look() {
    const ctx = this.ctx, P = ctx.services.player, p = P.position;
    const m = (this.m = motionOf(this, P, this.t));
    this.course.follow(m, this.t);
    if (this.t - this.scanned > 2 || Math.hypot(p.x - this.sx, p.z - this.sz) > 10) this.scan(p.x, p.z);
    const list = rank(this.walker(m), this.doors.filter((d) => !d.key.broken), this.R.load);
    const goal = this.goal();
    if (this.parted && this.away(this.parted) > KEEP_M) this.parted = null;
    for (const h of this.taken) if (this.away(h) > KEEP_M + 15) this.taken.delete(h);
    for (const h of this.refused) if (this.away(h) > HALL_HOLD) this.refused.delete(h);
    for (const s of list) {
      const v = this.visits.weight(s.door.key, ctx.state?.flags);
      if (v) s.cost -= VISITED * v;
      if (s.door.key === goal && s.d < ((this.halls.get(goal) ?? 'door') !== 'door' ? HALL_GOAL : 25)) { s.cost -= MARKED; s.guess = s.sign = s.sure = true; }
    }
    order(list);
    const seen = new Map(list.map((s) => [s.door.key, s]));
    const open = this.w.now && !this.w.now.inside ? this.w.now.door.hero : null, asked = this.asked;

    for (const H of [...this.held.values()]) {
      const h = H.h;
      if (!h.loading || h.broken || (H.job && h.job !== H.job)) { this.forget(H); continue; }
      H.d = this.away(h);
      if (H === this.kept) {
        if (this.returns(h)) { if (this.t - H.left > 1) H.sure = this.t + ASK_S; continue; }
        H.sure = -1;
        const heavy = this.heavy(h);
        if (heavy && this.means.game.short()) { this.drop(H); continue; }
        if (this.t - H.left > (heavy ? HEAVY_KEEP_S : KEEP_S) || H.d > (heavy ? HEAVY_KEEP_M : KEEP_M)) this.drop(H);
        continue;
      }
      if (H.bound !== undefined && seen.get(h)?.sign) H.bound = this.t + ASK_S;
      if (h === open || h === asked) { H.sure = this.t + ASK_S; continue; }
      if (this.heavy(h) && H.d > PRESSED && !(h as Any).needed && this.means.game.short()) { this.stats.cramped++; this.taken.add(h); this.shy = this.t + SHY_S; this.drop(H); continue; }
      if (H.d > (this.halls.has(h) ? HALL_HOLD : H.load ? HOLD_M : HOLD_M + 15) && this.t > H.sure) { this.drop(H); continue; }
      if (H.d > TURNED_M && this.t > H.sure + TURNED_S && m.speed > 2 && h !== goal && !seen.get(h)?.guess && this.passed(H)) this.drop(H);
      else if (H.guess && !H.load && m.speed > SPRINT && h !== goal && !(this.halls.has(h) && seen.get(h)?.sign)) this.drop(H);
    }
    this.strays(open);

    const top = asked ? seen.get(asked) : list.find((s) => s.sure && (s.door.key !== this.parted || m.speed > 0.8) && (!this.taken.has(s.door.key) || s.d < PRESSED) && (this.held.has(s.door.key) || this.fits(s.door.key, s.d)));
    if (top && !(this.lead && this.lead.h !== top.door.key && this.t < this.lead.sure && !asked && top.d > this.lead.d && !this.passed(this.lead))) {
      if (this.kept && this.kept.h !== top.door.key && this.held.has(top.door.key)) this.unkeep();
      const H = this.held.get(top.door.key) ?? this.take(top.door.key, true, top);
      if (H) {
        if (H.guess) this.hit(H);
        this.expect(H); this.rush(H);
      }
    } else if (!asked && !(this.lead && this.t < this.lead.sure && (this.lead.h === open || !this.passed(this.lead)))) this.speculate(list);

    if (this.lead && this.held.size > 1 && this.lead.h !== open && this.passed(this.lead)) {
      const next = list.find((s) => { const H = this.held.get(s.door.key); return H && H !== this.lead && !this.passed(H) && m.closing(s.door.x, s.door.z) > 0; });
      if (next) this.lead = this.held.get(next.door.key)!;
    }
    this.rank();
    for (const H of [...this.held.values()]) this.tend(H, seen.get(H.h));
    if (list.some((s) => s.d < LARGE_AHEAD && s.door.key !== this.parted && this.large(s.door.key) && (s.sign || (this.held.has(s.door.key) && this.held.get(s.door.key) !== this.kept) || (!s.door.key.loading && this.faces(s, m))))) this.claiming = this.t + CLAIM_S;
    holdForHall(this.ctx, this.t < this.claiming);
    this.fetch(list, m);
  }

  private speculate(list: Pick1[]) {
    if (this.loading() > 0 || this.budget.tight || this.t < this.shy) return;
    const K = this.kept;
    if (this.lead && this.lead !== K && this.lead.load && !this.passed(this.lead) && atDoor(this.w, this.lead.h, this.lead.d)) return;
    if (K && this.returns(K.h)) return;
    const one = [...this.held.values()].some((H) => H.guess && !this.passed(H));
    for (const s of list) {
      const h = s.door.key;
      if (!s.guess || (K && !s.sign) || h === this.parted || this.taken.has(h) || this.held.has(h) || this.t - (this.gone.get(h) ?? -Infinity) <= AGAIN) continue;
      if (!s.sign && (one || !this.guesses.may(this.t))) continue;
      const hall = this.halls.get(h);
      if (hall === 'door') continue;
      if (hall) {
        if ([...this.held.values()].some((H) => this.halls.has(H.h) && H !== K && !this.passed(H))) continue;
        if (!s.sign && !this.spareRoom(h, this.size(h))) continue;
        if (hall === 'heavy' && !this.fits(h, s.d)) continue;
        if (!this.steady.holds(h, this.t, hall === 'heavy' ? HEAVY_STEADY : 0.5)) return;
      }
      const b = this.size(h);
      const second = [...this.held.values()].some((H) => list.some((q) => q.door.key === H.h && q.guess && q.cost <= s.cost));
      if (second && !this.budget.allows(h, b, Infinity, 'ahead', this.alone(h))) continue;
      this.rank(s.d + MARGIN);
      if (!this.budget.allows(h, b, -1, 'ahead', this.alone(h))) continue;
      if (!this.roomy(h) || this.give.waits(this.t)) return;
      const H = this.take(h, false, s);
      if (H) { H.guess = true; if (hall && s.sign) H.bound = this.t + ASK_S; this.stats.guesses++; this.guesses.took(this.t); if (!second || !this.lead) this.lead = H; }
      return;
    }
  }

  private passed(H: Held) {
    const w = this.nearest(H.h), m = this.m;
    return !!w && !!m && m.speed > 2 && ((w.x - m.x) * m.vx + (w.z - m.z) * m.vz) / m.speed < -1;
  }

  private loading() {
    let n = 0;
    for (const o of this.orphans) if (this.t - o.at < STUCK) n++; else this.orphans.delete(o);
    for (const H of this.held.values()) if (!H.load && this.t - H.began < STUCK) n++;
    return n;
  }

  private rank(than?: number) {
    for (const H of this.held.values()) {
      const b = this.budget.get(H.h);
      if (!b) continue;
      const firm = this.t < H.sure;
      if (H === this.kept) b.rank = this.returns(H.h) ? -2 : 1e3;
      else if (inDoorway(this.w, H.h)) b.rank = -2;
      else if (than !== undefined) {
        const past = this.passed(H) && H.h !== this.w.now?.door.hero;
        b.rank = !H.load || ((firm || H.d < than) && !past) ? -2 : H.d + (past ? 100 : 0);
      }
      else b.rank = firm ? 0 : 1 + H.d;
    }
  }
  private use(H: Held): Urgency { return this.t < H.sure || H.left >= 0 || (H.load && H.bytes > this.budget.limit && H === this.lead) ? 'near' : 'ahead'; }

  private goal(): Open | null {
    const goals = goalsOf(this.ctx);
    if (!goals.length) return null;
    const key = goals.map((g) => `${Math.round(g.at[0])},${Math.round(g.at[1])},${g.building ?? ''}`).join('|');
    if (this.marked?.key === key && this.marked.of === this.doors) return this.marked.h;
    let h: Open | null = null;
    for (const g of goals) if ((h = goalAmong(g, this.doors))) break;
    this.marked = { key, of: this.doors, h };
    return h;
  }
  private marked: { key: string; of: unknown; h: Open | null } | null = null;

  private strays(open: Open | null) {
    for (const h of this.mine) {
      if (!h.loading || h === this.O.hero || !this.manages(h) || this.held.has(h)) continue;
      if ((h === open || this.away(h) < HOLD_M) && this.take(h, h === open || h === this.asked)) { this.stats.adopted++; continue; }
      if (h !== open) h.release();
    }
  }

  private make(h: Open): Held { return { h, job: h.job, load: null, bytes: this.size(h), left: -1, sure: -1, began: this.t, guess: false, rushed: false, d: this.away(h) }; }
  private admit(H: Held, use: Urgency) { return this.budget.admit(H.h, { id: H.h.spec.id, bytes: H.bytes, rank: -1, use, drop: () => this.drop(H), alone: this.alone(H.h) }); }

  private take(h: Open, sure: boolean, s?: Pick1): Held | null {
    if (this.kept && this.kept.h !== h && this.asked !== h && inDoorway(this.w, this.kept.h)) return null;
    const H = this.make(h), alone = this.heavy(h);
    if (alone && !this.fits(h, H.d)) return null;
    if (h.spec.parts?.length) H.at = this.arrivalAt(h, s);
    if (sure) {
      H.sure = this.t + ASK_S;
      for (const o of this.held.values()) {
        const b = this.budget.get(o.h);
        if (this.asked !== h && inDoorway(this.w, o.h)) { if (b) b.rank = -2; continue; }
        o.sure = Math.min(o.sure, this.t - 1); if (b) b.rank = 1 + o.d;
      }
    } else if (this.kept) this.rank();
    if (!this.admit(H, sure ? 'near' : 'ahead')) return null;
    if (this.kept && this.kept.h !== h) this.unkeep();
    if (alone) for (const o of [...this.held.values()]) if (o !== this.kept && !inDoorway(this.w, o.h)) this.drop(o);
    this.held.set(h, H);
    if (!h.loading) {
      this.stats.loads++;
      this.stash.stop(); this.fetchAt = this.t + FETCH_GAP;
      this.stash.skip(h.e.id);
      preloadFor(h, H.at);
      if (h.job && !h.got && this.large(h)) { const f = this.filesOf(h); modelFirst(this.ctx.assets, h.e, f.lod, f.path, h.job, h.spec.parts); }
    }
    H.job = h.job;
    if (sure) this.lead = H;
    this.land(H);
    return this.held.get(h) ?? null;
  }

  private hit(H: Held) { H.guess = false; this.stats.hits++; this.guesses.repay(); }

  private expect(H: Held) {
    H.sure = this.t + ASK_S;
    if (this.lead !== H) { if (this.lead) this.lead.sure = Math.min(this.lead.sure, this.t); this.lead = H; }
    this.budget.update(H.h, H.bytes, 0, 'near');
  }

  private rush(H: Held) {
    const h = H.h;
    if (H.rushed || h.got || !h.pace) return;
    if (this.large(h) && h !== this.asked) {
      if (!h.pace.brisk) { h.pace.quicken(); DecodeFirst.hurry(h); }
      return;
    }
    H.rushed = true; this.stats.rushed++;
    h.pace.hurry(); h.pace = undefined; DecodeFirst.hurry(h);
  }

  private large(h: Open) { return this.halls.has(h) && (this.heavy(h) || !!h.spec.parts?.length || this.size(h) >= LARGE); }

  private land(H: Held) {
    const l = H.h.got;
    if (!l || H.load === l) return;
    H.load = l;
    H.bytes = this.measure(H.h, l);
    if (l.parts && this.held.get(H.h) === H) this.settle(H);
    if (this.held.get(H.h) === H) { this.rank(); this.budget.update(H.h, H.bytes, -1, 'near'); }
  }

  private settle(H: Held, s?: Pick1) {
    const l = H.load!, h = H.h, A = this.arrival;
    if (!l.parts) return true;
    if (H.owing && !A.busy(l)) { H.owing = false; H.bytes = this.measure(h, l); this.budget.update(h, H.bytes, -1, 'near'); }
    const to = this.w.heading?.hero === h ? this.w.heading.exit.inside : H.at ?? this.arrivalAt(h, s);
    H.at = to;
    const open = this.w.now?.door;
    const here = A.here(l, to, !open || open.hero !== h || open.exit.inside.level === to?.level);
    if (!here && A.busy(l)) H.owing = true;
    return here;
  }

  private measure(h: Open, l: Load) {
    const b = this.means.weigh(l, h);
    this.known.set(h, Math.min(b, this.known.get(h) ?? Infinity, this.forecast(h) * TRUST));
    return b;
  }
  private forecast(h: Open) {
    let b = this.foreseen.get(h);
    if (b === undefined) this.foreseen.set(h, (b = this.means.guess(h)));
    return b;
  }
  private size(h: Open) { return this.known.get(h) ?? this.forecast(h); }
  private filesOf(h: Open) {
    let f = this.files.get(h);
    if (!f) {
      const q = this.ctx.config.quality, E = entryOf(h.e, h.spec, q, this.arrivalAt(h)?.level ?? this.first(h), this.arrivalAt(h)?.at);
      f = filesOf(this.ctx.assets, h.e, h.spec, q);
      if (E) f = entryFiles(E, f);
      if (this.large(h)) f = { ...f, first: true };
      this.files.set(h, f);
    }
    return f;
  }

  private tend(H: Held, s: Pick1 | undefined) {
    const b = this.budget.get(H.h);
    if (b) this.budget.update(H.h, H.bytes, b.rank, this.use(H));
    if (!this.held.has(H.h)) return;
    const sure = this.t < H.sure;
    if (!H.load) { if (sure) this.rush(H); return; }
    if (H.load.parts && H.left < 0 && !this.settle(H, s)) return;
    if (H === this.lead && H.left < 0 && H.d < EARLY && (sure || (this.t < (H.bound ?? -1) && !!s?.sign)) && this.large(H.h)) {
      const d = this.doorway(H.h, s);
      if (d) this.early.begin(d, H.load);
    }
    if (H !== this.lead || !(sure || (H.left < 0 && s && close(this.m!, s, this.R.gpu)))) return;
    const d = this.doorway(H.h, s);
    if (d) this.means.drawing.begin(d, H.load, sure);
  }

  private doorway(h: Open, s: Pick1 | undefined): Doorway | null {
    const to = this.w.heading;
    if (to?.hero === h) return to;
    const p = this.ctx.services.player.position, at = s?.door ?? this.nearest(h);
    if (!at) return null;
    let best: Doorway | null = null, bd = Infinity;
    for (const d of this.w.near?.() ?? []) if (d.hero === h) {
      const r = Math.hypot(d.at.x - at.x, d.at.z - at.z) + 0.25 * Math.hypot(d.at.x - p.x, d.at.z - p.z);
      if (r < bd) { bd = r; best = d; }
    }
    return best;
  }

  private nearest(h: Open) {
    const p = this.ctx.services.player.position;
    let best: Way | null = null, bd = Infinity;
    for (const d of this.doors) if (d.key === h) { const r = Math.hypot(d.x - p.x, d.z - p.z); if (r < bd) { bd = r; best = d; } }
    return best;
  }
  private away(h: Open) {
    const p = this.ctx.services.player.position;
    let d = Infinity;
    for (const w of this.doors) if (w.key === h) d = Math.min(d, Math.hypot(w.x - p.x, w.z - p.z));
    if (d === Infinity) for (const x of h.spec.exits) d = Math.min(d, Math.hypot(x.at.at[0] - p.x, x.at.at[1] - p.z));
    return d;
  }

  private forget(H: Held) {
    this.budget.forget(H.h);
    if (this.held.get(H.h) === H) this.held.delete(H.h);
    if (this.kept === H) this.kept = null;
    if (this.lead === H) this.lead = [...this.held.values()].sort((a, b) => a.d - b.d)[0] ?? null;
  }

  private drop(H: Held) {
    this.forget(H);
    this.stats.dropped++; this.gone.set(H.h, this.t);
    if (H.h === this.O.hero || !H.h.loading) return;
    const job = H.h.job;
    if (job && !H.h.got) {
      this.stats.abandoned++;
      const o = { at: H.began }, end = () => { this.orphans.delete(o); };
      this.orphans.add(o); job.then(end, end);
    }
    (H.h as Any).asked = null;
    H.h.release();
  }
  private clear() { for (const H of [...this.held.values()]) this.drop(H); }


  private scan(x: number, z: number) {
    this.scanned = this.t; this.sx = x; this.sz = z;
    const O = this.O, out: Way[] = [], seen = new Set<Threshold>();
    const add = (t: Threshold, near: boolean) => {
      if (seen.has(t)) return;
      seen.add(t);
      let d = this.ways.get(t);
      if (d === undefined || (d && (d.key.broken || (near && !d.ref.sure)))) this.ways.set(t, (d = this.way(t, near)));
      if (!d) return;
      if (!d.ref.walk) { d.x = t.at.x; d.z = t.at.z; d.y = doorY(t.e) ?? t.at.y; }
      out.push(d);
    };
    for (const t of O.shown.keys() as Iterable<Threshold>) if (O.heroes.has(t.b.id)) add(t, Math.hypot(t.at.x - x, t.at.z - z) < 40);
    const far = (O as Any).doors as { query?(x: number, z: number, r: number): Threshold[] } | undefined;
    for (const t of far?.query?.(x, z, this.R.stash) ?? []) {
      const r = Math.hypot(t.at.x - x, t.at.z - z);
      if (r > 40 && r < this.R.stash && O.heroes.has(t.b.id)) add(t, false);
    }
    this.doors = out;
  }

  private way(t: Threshold, near: boolean): Way | null {
    const O = this.O, h = O.heroes.at(t.b.id, t.e);
    if (!h || !this.manages(h) || !admits(h.spec, {}, t.e) || O.site.beside(t.b.id, t.e) || O.site.closed(t.b.id, t.e) || !covers(h.spec, {})) return null;
    const exit = near ? exitFor(h.spec, t.e) : undefined, dw: Doorway | null = exit ? this.w.doorway(h, exit) : null;
    const fame = fameOf(h.spec, h.e), c = this.halls.get(h), hall = c ? hallSeconds(this.forecast(h)) : undefined, heavy = !!c && c !== 'plain';
    if (dw) return { key: h, x: dw.at.x, y: dw.at.y, z: dw.at.z, fx: dw.nx, fz: dw.nz, ref: { t, walk: true, sure: true }, fame, hall, heavy };
    const [fx, fz] = yawForward(Number.isFinite(t.e.yaw) ? t.e.yaw : 0);
    return { key: h, x: t.at.x, y: doorY(t.e) ?? t.at.y, z: t.at.z, fx, fz, ref: { t, walk: false, sure: near }, fame, hall, heavy };
  }

  private claiming = -1;
  private faces(s: Pick1, m: Motion) {
    const e = this.ctx.camera.matrixWorld.elements, go = m.speed > 0.8;
    const vx = go ? m.vx : -e[8], vz = go ? m.vz : -e[10], n = Math.hypot(vx, vz) || 1;
    return ((s.door.x - m.x) * vx + (s.door.z - m.z) * vz) / n / (s.d || 1) > 0.8;
  }

  private fetchLarge(list: Pick1[], m: Motion) {
    const O = this.O;
    if (fetchedElsewhere || O.transit || O.fading || O.inside || indoorWork() || this.loading() > 0 || this.stash.jammed()) return false;
    let best: Pick1 | null = null;
    for (const s of list) {
      const h = s.door.key;
      if (s.d < LARGE_AHEAD && (!best || s.d < best.d) && !h.loading && h !== this.parted && !this.stash.has(h.e.id) && this.large(h) && this.faces(s, m)) best = s;
    }
    if (!best) return false;
    const { door } = best;
    this.fetchAt = this.t + FETCH_GAP;
    return this.stash.start(door.key.e.id, this.filesOf(door.key), () => {
      const p = this.ctx.services.player.position;
      return !this.off && !!this.m && !door.key.loading && !this.stash.jammed(2) && Math.hypot(door.x - p.x, door.z - p.z) < this.R.stash + 20;
    });
  }

  private fetchAt = 0;
  private fetch(list: Pick1[], m: Motion) {
    if (this.stash.busy || this.stash.shut || this.t < this.fetchAt) return;
    if (this.fetchLarge(list, m) || this.stash.spent || !this.spare()) return;
    const [cx, cz] = this.course.dir, moving = m.speed > 0.8, goal = this.goal();
    const e = this.ctx.camera.matrixWorld.elements, n = Math.hypot(e[8], e[10]) || 1;
    const vx = cx || cz ? cx : moving ? m.vx / m.speed : -e[8] / n, vz = cx || cz ? cz : moving ? m.vz / m.speed : -e[10] / n;
    let best: Pick1 | null = null, bc = Infinity;
    for (const s of list) {
      const { key: h, x, z } = s.door;
      if (s.d > this.R.stash || this.stash.has(h.e.id) || h.loading) continue;
      const dx = x - m.x, dz = z - m.z, along = dx * vx + dz * vz, off = Math.abs(dx * vz - dz * vx);
      const onWay = along >= 0 && off <= (this.halls.has(h) ? PATH * 1.5 : PATH);
      let c = along + off * 2;
      if (h === goal) c = -1;
      else if (this.stash.shared) { if (!moving || s.d < THEIRS || !onWay) continue; }
      else if (moving) { if (!onWay) continue; }
      else if (!onWay || s.d > AHEAD) { if (s.d > AROUND) continue; c = AHEAD + s.d; }
      if (c < bc) { bc = c; best = s; }
    }
    if (!best) return;
    const { door } = best;
    this.fetchAt = this.t + FETCH_GAP;
    this.stash.start(door.key.e.id, this.filesOf(door.key), () => {
      const p = this.ctx.services.player.position;
      return !this.off && !!this.m && !door.key.loading && this.spare() && Math.hypot(door.x - p.x, door.z - p.z) < this.R.stash + 20;
    });
  }

  private spare() {
    const ctx = this.ctx, O = this.O;
    if (fetchedElsewhere || O.transit || O.fading || O.inside || indoorWork() || ctx.chunks?.settling || (streamFor(ctx)?.settleProgress ?? 1) < 1) return false;
    const loading = this.loading() > 0;
    if (loading && this.lead && !this.lead.load && this.t < this.lead.sure) return false;
    return !this.stash.crowded(loading);
  }

  private fill(): Fill {
    const mem = (performance as Any).memory, M = streamFor(this.ctx)?.memory, gpu = (this.ctx.renderer as Any)?.info?.memory?.total ?? 0;
    const held = M?.held();
    const L = limitsOn(this.ctx.config.quality, !!(this.ctx.renderer as Any)?.backend?.gl, mem?.jsHeapSizeLimit > 0 ? mem.jsHeapSizeLimit * 2 : 0);
    return {
      heap: (mem?.usedJSHeapSize ?? 0) / L.heap,
      stream: M && held ? Math.max(held.texture / M.budget.texture, held.geometry / M.budget.geometry) : 0,
      gpu: gpu / L.gpu,
    };
  }
}

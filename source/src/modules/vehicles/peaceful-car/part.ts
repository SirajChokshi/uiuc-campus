import { ownRides } from '../../../core/hillclimb/gpuloss/glrecover-owners.ts';
import { borrowed, endBorrow } from '../../../core/peaceful-borrow/borrow.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import { carErrand, dropCar, leadToCar, leadToCarFrom } from '../../hud/move-guide/tocar.ts';
import { CAR_NEAR, CarWelcome } from '../../activities/free-roam/waits/car.ts';
import type { SpawnSpot, Vehicle, VehicleKind } from '../api.ts';
import { holdGround } from '../njobs/held.ts';
import { peace, type OwnCar, type PeacePart } from '../peaceful-own/seam.ts';
import { dissolveVehicle } from '../popin/spawns-arrive.ts';
import type { Car } from '../vehicle.ts';
import { guardOwn, lends, lock, missionHolds, onMission, OWNER } from './guard.ts';
import { SPECS } from '../specs.ts';
import { onQuad } from './quad.ts';
import { onPaving } from './wayout.ts';
import { parkedWell, waited, waitName, waits, waitsNearest, waitWords, wayOut } from './street.ts';
import { keptCar, keepLeading } from '../../hud/move-guide/tocar.ts';
import { fromMetres } from '../../hud/move-guide/units.ts';
import { outside } from './home.ts';
import { CALL, callRank, callWords, taken, yieldTo } from './prompt.ts';
import type { Interaction } from '../../../core/interactions.ts';
import { findSpot, freeNow, LEVEL, offWalks, reachable, setDown } from './spot.ts';
import { inView } from './view.ts';

type Any = any;
declare module '../api.ts' {
  interface VehiclesService {
    own?: OwnCar;
  }
}
const COLOR = '#e2571e';
export const NEAR = 35;
export const HOME = 60;
export const AWAY = 120;
const HIDE = 45;
const LOOK = 0.5, COOL = 2;
type How = 'first' | 'call' | 'auto';

export class FreeCar implements OwnCar {
  car: Car | null = null;
  private ctx: Ctx;
  private F: Any;
  private kind: VehicleKind = 'sports';
  private model: string | undefined;
  private unmark: (() => void) | null = null;
  private at: [number, number] = [0, 0];
  private sees: (x: number, y: number, z: number) => boolean;
  private look = 0;
  private cool = 0;
  private moving = false;
  private rescuing = false;
  private led = false;
  private stranded = false;
  private keepOff: (v: Car, x: number, y: number, z: number, go: () => void) => void;
  private bought: () => Car | null = () => null;
  private started = false;
  private told = false;
  private roamer?: CarWelcome;
  private anchor = '';
  private hooks: () => void;
  private kept = 0;

  constructor(ctx: Ctx, F: Any) {
    this.ctx = ctx; this.F = F;
    this.sees = inView(ctx);
    this.hooks = guardOwn(ctx, F, () => this.bought());
    const recover = F.recover, put = F.put;
    F.recover = (v: Car) => {
      const bought = !!v && v === this.bought();
      if (!this.is(v) && !bought) { recover.call(F, v); return; }
      const was = bought && onQuad(ctx, v.position.x, v.position.z);
      this.rescuing = true;
      try { recover.call(F, v); } finally { this.rescuing = false; }
      if (!this.busy(v) && (!bought || was)) this.toStreet(v);
    };
    this.keepOff = (v, x, y, z, go) => {
      if ((!this.is(v) && (!v || v !== this.bought())) || !onQuad(ctx, x, z)) return go();
      const d = Math.hypot(x - v.position.x, z - v.position.z), was = onQuad(ctx, v.position.x, v.position.z, 0);
      if (d < 0.01 || (!this.rescuing && (was || (d < 1.5 && v.driver === 'player')))) return go();
      if (!this.rescuing && d < 1.5 && (v.driver === 'ai' || v.kinematic)) {
        this.ctx.services.traffic?.release?.(v);
        if (v.driver === 'ai') v.driver = 'none';
        if (v.kinematic) v.setKinematic(false);
        return;
      }
      const q = findSpot(ctx, F, this.is(v) ? this.kind : v.kind, x, z, y, v);
      if (!q) return;
      put.call(F, v, q.x, q.y, q.z, q.yaw, 0);
      if (this.is(v)) this.hold(v, q, [x, z]);
    };
    F.put = (v: Car, x: number, y: number, z: number, yaw: number, speed: number) => {
      if (this.is(v) && !onQuad(ctx, x, z) && F.parking?.starter && (this.rescuing || (!speed && !this.busy(v) && !onMission(ctx)))
        && Math.hypot(x - v.position.x, z - v.position.z) >= 1.5 && !parkedWell(ctx, { position: { x, y, z }, yaw })) {
        const q = findSpot(ctx, F, this.kind, x, z, y, v);
        if (q) { put.call(F, v, q.x, q.y, q.z, q.yaw, 0); this.hold(v, q, [x, z]); return; }
      }
      this.keepOff(v, x, y, z, () => put.call(F, v, x, y, z, yaw, speed));
    };
  }

  is(v: Vehicle | null | undefined) { return !!v && v === this.car; }

  private watched = new WeakSet<object>();
  private watch(v: Car) {
    if (this.watched.has(v)) return;
    this.watched.add(v);
    const place = v.place;
    v.place = (x, y, z, yaw, speed) => (v.kinematic ? this.keepOff(v, x, y, z, () => place.call(v, x, y, z, yaw, speed)) : place.call(v, x, y, z, yaw, speed));
  }

  keepBought(car: () => Vehicle | null) {
    this.bought = () => {
      const v = car() as Car | null;
      if (v && !this.is(v)) this.watch(v);
      return v;
    };
    this.bought();
  }

  kerbFor(kind: VehicleKind, x: number, z: number, self: Vehicle | null, at?: { x: number; y?: number; z: number; yaw: number; street?: string }): SpawnSpot | null {
    const y = at?.y ?? this.ctx.geo.height(x, z), v = self as Car | null;
    if (at && parkedWell(this.ctx, { position: { x: at.x, y, z: at.z }, yaw: at.yaw }) && onPaving(this.ctx, v?.spec ?? SPECS[kind] ?? SPECS[this.kind], at.x, at.y ?? this.ctx.geo.height(at.x, at.z), at.z, at.yaw, v)) return { x: at.x, y, z: at.z, yaw: at.yaw, street: at.street };
    return findSpot(this.ctx, this.F, SPECS[kind] ? kind : this.kind, x, z, y, v);
  }

  private get indoors() { const S = this.ctx.services; return !!S.interiors?.inside || !!S.homes?.current; }
  private get foot() { const P = this.ctx.services.player; return P?.mode === 'foot' && !this.F.current && !this.indoors && !inTransit(this.ctx); }
  private toast(t: string) { this.ctx.services.hud?.toast(t.replace('Press {key:vehicle@foot} on foot', callWords(this.ctx, this.calls)).replace(/(\d+) m away/, (_, m) => `${fromMetres(Number(m))} away`), 3.5); }

  private broken(v: Car) {
    const s = this.F.status?.(v);
    return v.health <= 0 || v.disabled || !!v.flooded || (v.flipped ?? 0) > 0 || (!!s && (!s.drivable || s.flipped));
  }
  private gap(v: Car) {
    const p = this.ctx.services.player.position;
    return Math.hypot(v.position.x - p.x, v.position.z - p.z);
  }
  private here(v: Car) {
    const p = this.ctx.services.player.position;
    if (this.F.current !== v && !this.parked(v)) return false;
    if (this.gap(v) >= 15 && this.F.current !== v && waits(v)) return this.nearest(v, p.x, p.z);
    if (this.gap(v) >= NEAR && this.F.current !== v) return false;
    return Math.abs(v.position.y - p.y) < LEVEL + 1 && (this.F.current === v || this.parked(v));
  }

  callable() {
    if (!this.foot || this.moving || (this.ctx.services.activities?.active && !onMission(this.ctx))) return false;
    const v = this.car;
    if (v && this.busy(v)) return false;
    return !v || this.broken(v) || !this.here(v);
  }

  private busy(v: Car) { return v.driver === 'ai' || !!v.kinematic || missionHolds(this.F, v); }

  call() {
    const v = this.car, p = this.ctx.services.player?.position;
    if (!p) return false;
    if (v && this.F.current === v) return !this.broken(v) || this.recover();
    if (this.indoors) { this.toast('Step outside to call your car'); return false; }
    if (!this.foot) { this.toast('Get out first to call your car'); return false; }
    if (this.moving || this.cool > 0) return false;
    if (v && this.busy(v)) { this.toast('Your car is in use right now'); return false; }
    if (v && this.broken(v)) return this.recover();
    if (v && this.here(v)) { this.welcome(v); return true; }
    return this.bring(p.x, p.z, p.y, 'call');
  }

  recover() { return this.mend(); }

  private mend() {
    const v = this.car, p = this.ctx.services.player?.position;
    if (!p) return false;
    if (!v) return this.bring(...this.stand(), 'call');
    if (peace.repair) {
      const ok = peace.repair(v);
      if (ok && this.F.current !== v && !this.here(v) && !this.moving) return this.bring(...this.stand(), 'call');
      if (ok) this.welcome(v);
      return ok;
    }
    if (this.F.current === v) { this.F.repair(v, 100); this.F.recover(v); this.toStreet(v); return true; }
    if (this.moving) return false;
    return this.bring(...this.stand(), 'call', true);
  }

  deliver(v: Car, x: number, z: number, y?: number) {
    if (this.F.current === v || this.moving) return false;
    return this.bring(x, z, y ?? this.ctx.geo.height(x, z), 'call', false, false);
  }

  fetch(fix: boolean, move: boolean) {
    const v = this.car;
    if (!v || this.moving) return false;
    const seated = this.F.current === v;
    if (!seated && this.busy(v)) return false;
    if (fix && (seated || !move)) return this.mend();
    if (seated || !move) return true;
    if (fix && peace.repair) peace.repair(v);
    return this.bring(...this.stand(), 'call', fix, false);
  }

  private bring(x: number, z: number, y: number, how: How, mend = false, tell = how === 'call') {
    const v = this.car, none = 'No room for your car here. Try closer to a street.';
    const blind = how === 'first' || covered() || this.indoors;
    const hidden = blind ? null : findSpot(this.ctx, this.F, this.kind, x, z, y, v, this.unseen, HIDE);
    let q = hidden ?? (how === 'auto' && !blind ? null : findSpot(this.ctx, this.F, this.kind, x, z, y, v));
    if (!q) { if (tell) this.toast(none); if (how === 'auto') this.look = 2; return false; }
    const done = (ok: boolean) => {
      if (ok) this.welcome(this.car!, q ?? undefined, tell, !!hidden);
      else if (tell) this.toast(none);
    };
    const go = () => {
      if (!freeNow(this.ctx, this.F, this.kind, q!, v)) q = findSpot(this.ctx, this.F, this.kind, x, z, y, v);
      if (!q) return false;
      if (!v) { this.spawn(q); if (this.car) waited(this.car, this.car.position, [x, z]); return true; }
      if (this.F.current === v) return false;
      if (mend && !peace.repair) this.F.repair(v, 100);
      const ok = setDown(this.ctx, v, q);
      if (ok) { v.flipped = 0; this.hold(v, q, [x, z]); }
      return ok;
    };
    if (blind || (hidden && !(v && this.seen(v)))) {
      const ok = go();
      done(ok);
      return ok;
    }
    const hud = this.ctx.services.hud;
    if (!hud?.fade) {
      if (v && this.seen(v)) { if (tell) this.toast('Your car is right there'); return false; }
      const ok = go();
      if (ok) dissolveVehicle(this.ctx, this.car!);
      done(ok);
      return ok;
    }
    this.moving = true;
    void hud.fade(1, 0.2).then(() => {
      const ok = go();
      return Promise.resolve(hud.fade(0, 0.3)).then(() => { this.moving = false; done(ok); });
    }).catch(() => { this.moving = false; void hud.fade(0, 0.2); });
    return true;
  }

  private seen(v: Car) { return !covered() && !this.indoors && this.sees(v.position.x, v.position.y, v.position.z); }
  private unseen = (x: number, y: number, z: number) => !this.sees(x, y, z);

  private spawn(q: SpawnSpot) {
    const v: Car = this.F.spawn(this.kind, q.x, q.z, q.yaw, { owner: OWNER, driver: 'none', color: COLOR, y: q.y, ...(this.model && { modelId: this.model }) });
    this.adopt(v);
    this.hold(v, q);
  }

  private adopt(v: Car) {
    endBorrow(v);
    this.kind = v.kind; this.model = v.modelId;
    this.car = v;
    if (v.spot) this.F.unpark?.(v);
    lock(v, () => lends(this.ctx, this.F, v));
    this.watch(v);
    this.F.unmark?.(); this.F.unmark = null;
    this.mark();
  }

  private hold(v: Car, q: SpawnSpot, from?: [number, number]) {
    waited(v, q, from);
    const n = ++this.kept;
    holdGround(this.F, q.x, q.z, q.yaw, v.spec.w + 0.6, v.spec.l + 0.6, () => n === this.kept && Math.hypot(v.position.x - q.x, v.position.z - q.z) < 3);
  }

  private mark() {
    const v = this.car, hud = this.ctx.services.hud;
    if (!v || !hud || this.unmark || this.F.current === v) return;
    const at = this.at;
    this.unmark = hud.addMarker({
      id: 'vehicles:starter', kind: 'car', icon: 'car', color: COLOR, label: 'Your car',
      at: () => { at[0] = v.position.x; at[1] = v.position.z; return at; },
    });
  }
  private hide() { this.unmark?.(); this.unmark = null; if (!this.told && this.car && this.F.current === this.car) { this.told = true; (this.roamer ??= new CarWelcome(this.ctx)).found(); } }

  private welcome(v: Car, q?: SpawnSpot, tell = true, hidden = false) {
    this.mark();
    if (!tell) return;
    this.cool = COOL;
    const d = Math.round(this.gap(v));
    v.indicator = 'hazard';
    this.F.timers?.push({ at: this.ctx.time + 3, fn: () => { if (v.indicator === 'hazard') v.indicator = null; } });
    const led = this.lead(v, true);
    this.led = true;
    this.ctx.services.hud?.toast(led ? `Your car is parked${waitWords(this.ctx, v.position.x, v.position.z, v.yaw)}. Follow the orange guide.` : `Your car is ${fromMetres(d)} away${waitWords(this.ctx, v.position.x, v.position.z, v.yaw)}.`, led ? 6 : 3.5);
    if (hidden && d > 8 && !this.indoors) this.ctx.services.player.focusCamera?.({ x: v.position.x, y: v.position.y, z: v.position.z }, { seconds: 1.2 });
  }

  private place() {
    const { ctx } = this, p = ctx.services.player.position;
    for (const h of ctx.services.homes?.homes ?? []) {
      if (Math.hypot(h.spawn.at[0] - p.x, h.spawn.at[1] - p.z) >= HOME) continue;
      const [x, z] = outside(ctx, h);
      return { id: h.id, x, z };
    }
    const s = ctx.data.manifest?.spawn?.at;
    return s && Math.hypot(s[0] - p.x, s[1] - p.z) < HOME ? { id: 'start', x: s[0], z: s[1] } : null;
  }

  private stand(): [number, number, number] {
    const p = this.ctx.services.player.position, h = this.ctx.services.homes?.current;
    if (h) { const [x, z] = outside(this.ctx, h); return [x, z, this.ctx.geo.height(x, z)]; }
    return [p.x, p.z, this.indoors ? this.ctx.geo.height(p.x, p.z) : p.y];
  }

  private start() {
    const F = this.F, p = this.ctx.services.player.position, s: Car | null = F.starter;
    this.started = true;
    if (s?.alive && !borrowed(s)) {
      this.adopt(s);
      if (F.current !== s && (!this.parked(s) || this.gap(s) > 15 || (F.parking?.starter && !wayOut(this.ctx, F, s.position.x, s.position.z, s.yaw, s.position.y, s, s.spec)))) this.toStreet(s, ...this.stand(), true);
      const [x, z, y] = this.stand();
      if (F.current !== s && (this.gap(s) > NEAR || !offWalks(this.ctx, s.spec, s.position.y)(s.position.x, s.position.z, s.yaw) || !reachable(this.ctx, x, z, y, s))) {
        const q = findSpot(this.ctx, F, this.kind, x, z, y, s);
        if (q && setDown(this.ctx, s, q)) this.hold(s, q);
      } else this.hold(s, { x: s.position.x, y: s.position.y, z: s.position.z, yaw: s.yaw });
      if (waits(s)) waited(s, s.position, [x, z]);
      this.stranded = F.current !== s && !this.parked(s);
    } else this.bring(...this.stand(), 'first');
    this.anchor = this.place()?.id ?? '';
  }

  restore(q: SpawnSpot) {
    if (!this.started && this.F.populated) this.start();
    const v = this.car;
    const at = this.restoreAt(q, v);
    if (!at) return v;
    q = at;
    if (!v) { this.spawn(q); return this.car; }
    if (!this.seen(v)) setDown(this.ctx, v, q);
    return v;
  }

  update(dt: number) {
    if (!this.F.populated) return;
    if (!this.started) this.start();
    this.hooks();
    this.cool -= dt;
    const v = this.car;
    if (v && this.F.current === v) this.hide(); else this.mark();
    if ((this.look -= dt) > 0) return;
    if (v && this.ctx.services.player && !this.moving && this.leaveQuad(v)) return;
    if (v && this.F.current === v) this.led = true;
    if (v && this.told && !this.led && !this.ctx.services.activities?.active) {
      this.led = true;
      if (this.F.current !== v && this.lead(v, false)) this.ctx.services.hud?.toast(`Your car is parked${waitWords(this.ctx, v.position.x, v.position.z, v.yaw)}. Follow the orange guide.`, 6);
    }
    this.look = LOOK;
    const p = this.ctx.services.player?.position;
    if (!p || this.moving) return;
    if (!v) { this.bring(...this.stand(), 'auto'); return; }
    if (!this.told && this.foot && !this.ctx.services.activities?.active) {
      if ((this.roamer ??= new CarWelcome(this.ctx)).due(LOOK)) {
        this.told = true;
        const lead = this.roamer.lead();
        this.toast(lead && this.gap(v) <= 10 ? CAR_NEAR : `Your car is ${Math.round(this.gap(v))} m away. Press {key:vehicle@foot} on foot to call it for free.`);
        if (lead) leadToCarFrom(this.ctx, v as Any, 'Your car', 10);
      }
    }
    if (this.roamer?.stale(LOOK) && carErrand(this.ctx)?.car === (v as Any)) dropCar(this.ctx);
    const at = this.place();
    if (!at) { this.anchor = ''; return; }
    if (at.id !== this.anchor && this.parked(v) && keptCar(this.ctx)?.car === (v as Any) && waits(v) && this.gap(v) < AWAY * 2) { this.anchor = at.id; return; }
    if (at.id === this.anchor || this.F.current === v || this.ctx.services.activities?.active || this.busy(v) || this.cabby()) return;
    if (this.parked(v) && this.gap(v) < AWAY && (this.gap(v) < 15 || (!waits(v) && (this.gap(v) < NEAR || reachable(this.ctx, at.x, at.z, this.ctx.geo.height(at.x, at.z), v))))) { this.anchor = at.id; return; }
    if (this.seen(v)) { if (this.gap(v) < AWAY || this.nearest(v, at.x, at.z)) this.anchor = at.id; return; }
    if (this.nearest(v, at.x, at.z)) { this.anchor = at.id; return; }
    const mend = this.broken(v);
    if (mend && peace.repair) peace.repair(v);
    if (this.bring(at.x, at.z, this.ctx.geo.height(at.x, at.z), 'auto', mend)) this.anchor = at.id;
    else if (this.parked(v) && this.gap(v) < AWAY) this.anchor = at.id;
  }
  private restoreAt(q: SpawnSpot, v: Car | null) {
    const ok = this.F.parking?.starter ? parkedWell(this.ctx, { position: q, yaw: q.yaw }) && freeNow(this.ctx, this.F, this.kind, q, v) && onPaving(this.ctx, (v?.spec ?? SPECS[this.kind]), q.x, q.y, q.z, q.yaw, v) : !onQuad(this.ctx, q.x, q.z);
    const at = ok ? q : findSpot(this.ctx, this.F, this.kind, q.x, q.z, q.y, v);
    if (at && v && this.F.current !== v && (!this.seen(v) || !this.parked(v)) && setDown(this.ctx, v, at)) this.hold(v, at);
    return at;
  }
  private leaveQuad(v: Car) {
    if (this.stranded) {
      if (this.F.current === v || this.parked(v)) this.stranded = false;
      else if (!this.busy(v)) { this.look = LOOK; this.toStreet(v, ...this.stand()); if (!this.parked(v)) this.look = 2; return true; }
    }
    if (this.F.current !== v && !this.busy(v) && !waits(v) && onQuad(this.ctx, v.position.x, v.position.z) && !this.seen(v) && this.gap(v) > 8 && !(this.ctx.services.player as Any).boarding) {
      this.look = LOOK;
      this.bring(v.position.x, v.position.z, v.position.y, 'auto');
      return true;
    }
    return false;
  }
  private lead(v: Car, asked: boolean) {
    return this.gap(v) > 15 && leadToCar(this.ctx, v as Any, 'Your car') && keepLeading(this.ctx, () => this.car, () => {
      const c = this.car ?? v, n = waitName(this.ctx, c.position.x, c.position.z, c.yaw);
      return n ? `Your car · ${n}` : 'Your car';
    }, asked);
  }
  waits() {
    const v = this.car;
    return !!v && this.F.current !== v && this.gap(v) > 15 && this.here(v);
  }
  calls: Interaction[] = [];
  private nearest(v: Car, x: number, z: number) {
    return waitsNearest(this.ctx, v, x, z, () => findSpot(this.ctx, this.F, this.kind, x, z, this.ctx.geo.height(x, z), v));
  }
  private parked(v: Car) { return !this.F.parking?.starter || parkedWell(this.ctx, v); }
  private toStreet(v: Car, x = v.position.x, z = v.position.z, y = v.position.y, nearest = false) {
    if (!nearest && this.parked(v) && offWalks(this.ctx, v.spec, v.position.y)(v.position.x, v.position.z, v.yaw) && (!this.F.parking?.starter || wayOut(this.ctx, this.F, v.position.x, v.position.z, v.yaw, v.position.y, v, v.spec))) return;
    const q = findSpot(this.ctx, this.F, this.is(v) ? this.kind : v.kind, x, z, y, v);
    if (!q || !setDown(this.ctx, v, q)) return;
    v.flipped = 0;
    if (this.is(v)) this.hold(v, q, [x, z]);
  }
  private cabby() { return !!(this.ctx.services.activities as Any)?.cabby?.drive?.state?.().online; }
}

let own: FreeCar | null = null;

const part: PeacePart = {
  name: 'car',
  init(ctx, fleet) {
    const F = fleet as Any, c = (own = new FreeCar(ctx, F));
    peace.own = c;
    F.own = c;
    peace.deliver = (v, x, z, y) => c.is(v) && c.deliver(v as Car, x, z, y);
    const may = peace.mayUse;
    peace.mayUse = (v) => (c.is(v) ? true : may(v));
    ownRides(ctx, OWNER, { keep: () => {}, bring: (q) => c.restore(q) });
    const refused = () => !!F.target && peace.mayUse(F.target) === false;
    const call = {
      action: 'vehicle' as const, at: null, reach: false as const, label: 'Call your car',
      get priority() { return callRank(ctx); },
      enabled: () => c.callable() && (!F.target || refused()), run: () => { c.call(); },
    };
    yieldTo(ctx, F, (v) => c.is(v), refused);
    ctx.interactions.add(call);
    const spare: Interaction = {
      action: 'interact', at: null, reach: false, priority: CALL, label: 'Call your car',
      enabled: () => c.callable() && taken(ctx, call), run: () => { c.call(); },
    };
    ctx.interactions.add(spare);
    c.calls = [call, spare];
  },
  update(dt) { own?.update(dt); },
};
export default part;

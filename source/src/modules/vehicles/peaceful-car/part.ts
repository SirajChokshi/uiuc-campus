import { ownRides } from '../../../core/hillclimb/gpuloss/glrecover-owners.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import { carErrand, dropCar, leadToCar } from '../../hud/move-guide/tocar.ts';
import { CAR_NEAR, CarWelcome } from '../../activities/free-roam/waits/car.ts';
import type { SpawnSpot, Vehicle, VehicleKind } from '../api.ts';
import { holdGround } from '../njobs/held.ts';
import { peace, type OwnCar, type PeacePart } from '../peaceful-own/seam.ts';
import { dissolveVehicle } from '../popin/spawns-arrive.ts';
import type { Car } from '../vehicle.ts';
import { guardOwn, lends, lock, missionHolds, onMission, OWNER } from './guard.ts';
import { outside } from './home.ts';
import { CALL, callRank, taken, yieldTo } from './prompt.ts';
import { findSpot, LEVEL, offWalks, reachable, setDown } from './spot.ts';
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
  private started = false;
  private told = false;
  private roamer?: CarWelcome;
  private anchor = '';
  private hooks: () => void;
  private kept = 0;

  constructor(ctx: Ctx, F: Any) {
    this.ctx = ctx; this.F = F;
    this.sees = inView(ctx);
    this.hooks = guardOwn(ctx, F);
  }

  is(v: Vehicle | null | undefined) { return !!v && v === this.car; }

  private get indoors() { const S = this.ctx.services; return !!S.interiors?.inside || !!S.homes?.current; }
  private get foot() { const P = this.ctx.services.player; return P?.mode === 'foot' && !this.F.current && !this.indoors && !inTransit(this.ctx); }
  private toast(t: string) { this.ctx.services.hud?.toast(t, 3.5); }

  private broken(v: Car) {
    const s = this.F.status?.(v);
    return v.health <= 0 || v.disabled || !!v.flooded || (v.flipped ?? 0) > 0 || (!!s && (!s.drivable || s.flipped));
  }
  private gap(v: Car) {
    const p = this.ctx.services.player.position;
    return Math.hypot(v.position.x - p.x, v.position.z - p.z);
  }
  private here(v: Car) { return this.gap(v) < NEAR && Math.abs(v.position.y - this.ctx.services.player.position.y) < LEVEL + 1; }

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
    if (this.F.current === v) { this.F.repair(v, 100); this.F.recover(v); return true; }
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
    const q = hidden ?? (how === 'auto' && !blind ? null : findSpot(this.ctx, this.F, this.kind, x, z, y, v));
    if (!q) { if (tell) this.toast(none); if (how === 'auto') this.look = 2; return false; }
    const done = (ok: boolean) => {
      if (ok) this.welcome(this.car!, q, tell, !!hidden);
      else if (tell) this.toast(none);
    };
    const go = () => {
      if (!v) { this.spawn(q); return true; }
      if (this.F.current === v) return false;
      if (mend && !peace.repair) this.F.repair(v, 100);
      const ok = setDown(this.ctx, v, q);
      if (ok) { v.flipped = 0; this.hold(v, q); }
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
    this.kind = v.kind; this.model = v.modelId;
    this.car = v;
    if (v.spot) this.F.unpark?.(v);
    lock(v, () => lends(this.ctx, this.F, v));
    this.F.unmark?.(); this.F.unmark = null;
    this.mark();
  }

  private hold(v: Car, q: SpawnSpot) {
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
  private hide() { this.unmark?.(); this.unmark = null; }

  private welcome(v: Car, q?: SpawnSpot, tell = true, hidden = false) {
    this.mark();
    if (!tell) return;
    this.cool = COOL;
    const d = Math.round(this.gap(v));
    v.indicator = 'hazard';
    this.F.timers?.push({ at: this.ctx.time + 3, fn: () => { if (v.indicator === 'hazard') v.indicator = null; } });
    this.toast(`Your car is ${d} m away${q?.street ? ` on ${q.street}` : ''}`);
    if (hidden && d > 8 && !this.indoors) this.ctx.services.player.focusCamera?.({ x: v.position.x, y: v.position.y, z: v.position.z }, { seconds: 1.2 });
    if (d > 15) leadToCar(this.ctx, v as Any, 'Your car');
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
    if (s?.alive) {
      this.adopt(s);
      const [x, z, y] = this.stand();
      if (F.current !== s && (this.gap(s) > NEAR || !offWalks(this.ctx, s.spec, s.position.y)(s.position.x, s.position.z, s.yaw) || !reachable(this.ctx, x, z, y, s))) {
        const q = findSpot(this.ctx, F, this.kind, x, z, y, s);
        if (q && setDown(this.ctx, s, q)) this.hold(s, q);
      } else this.hold(s, { x: s.position.x, y: s.position.y, z: s.position.z, yaw: s.yaw });
    } else this.bring(...this.stand(), 'first');
    this.anchor = this.place()?.id ?? '';
  }

  restore(q: SpawnSpot) {
    if (!this.started && this.F.populated) this.start();
    const v = this.car;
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
    if (v && this.F.current === v) { this.hide(); if (!this.told) { this.told = true; (this.roamer ??= new CarWelcome(this.ctx)).found(); } } else this.mark();
    if ((this.look -= dt) > 0) return;
    this.look = LOOK;
    const p = this.ctx.services.player?.position;
    if (!p || this.moving) return;
    if (!v) { this.bring(...this.stand(), 'auto'); return; }
    if (this.roamer?.stale(LOOK) && carErrand(this.ctx)?.car === (v as Any)) dropCar(this.ctx);
    if (!this.told && this.foot && !this.ctx.services.activities?.active && (this.roamer ??= new CarWelcome(this.ctx)).due(LOOK)) {
      this.told = true;
      const lead = this.roamer.lead();
      this.toast(lead && this.gap(v) <= 10 ? CAR_NEAR : `Your car is ${Math.round(this.gap(v))} m away. Press {key:vehicle@foot} on foot to call it for free.`);
      if (lead) leadToCar(this.ctx, v as Any, 'Your car', 10);
    }
    const at = this.place();
    if (!at) { this.anchor = ''; return; }
    if (at.id === this.anchor || this.F.current === v || this.ctx.services.activities?.active || this.busy(v) || this.cabby()) return;
    if (this.gap(v) < AWAY && (this.gap(v) < NEAR || reachable(this.ctx, at.x, at.z, this.ctx.geo.height(at.x, at.z), v))) { this.anchor = at.id; return; }
    if (this.seen(v)) { if (this.gap(v) < AWAY) this.anchor = at.id; return; }
    const mend = this.broken(v);
    if (mend && peace.repair) peace.repair(v);
    if (this.bring(at.x, at.z, this.ctx.geo.height(at.x, at.z), 'auto', mend)) this.anchor = at.id;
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
    ctx.interactions.add({
      action: 'interact', at: null, reach: false, priority: CALL, label: 'Call your car',
      enabled: () => c.callable() && taken(ctx, call), run: () => { c.call(); },
    });
  },
  update(dt) { own?.update(dt); },
};
export default part;

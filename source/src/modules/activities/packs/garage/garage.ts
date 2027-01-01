import { garageOffers } from '../../peaceful-missions/jobs/offers.ts';
import { garageHow, garageNudge, garagePrompt } from '../../keys-story/garage.ts';
import { distance as away, mileage } from '../../controls/units.ts';
import type { XZ } from '../../../../core/data.ts';
import { ownRides } from '../../../../core/hillclimb/gpuloss/glrecover-owners.ts';
import type { MenuItem } from '../../../hud/api.ts';
import { leadToCar } from '../../../hud/move-guide/tocar.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { showing, Showroom, type Look, type Row } from '../../nrace/showroom.ts';
import { BayMark } from './bay.ts';
import { hostEngaged } from '../../ncol2/enroute.ts';
import { inTransit } from '../../../hud/nsave/ride.ts';
import { dist } from '../../graph.ts';
import { takeTurn, waits } from '../../nhome/turns.ts';
import { setDesk } from '../../../hud/nsave/desk.ts';
import type { PackHost } from '../../packs.ts';
import { kit } from '../../plan.ts';
import * as L from './ledger.ts';
import type { Lot } from './lots.ts';
import { around, findSpot, OWNER, spawnOwned, where, type Spot } from './parking.ts';
import { kerbFor, keepBoughtOff } from '../../peaceful-cabby/kerb.ts';
import { loadDamage } from '../../../vehicles/wreck/keep/saved.ts';
import { keepDamage, moreVehicles, repaintable, restore, stranded, wornHealth } from './extras.ts';
import { fmt, rank } from './score.ts';
import { editionPitch, pitches, stockOf, tuned } from './stock.ts';
import { readSaves } from '../jobs/people.ts';
import { attendant } from './staff.ts';
import { Style } from './style.ts';
import type { Stunts } from './stunts.ts';
import { shops, type Desks } from '../../play-world/garage/shop.ts';

export const TEAL = '#3fc7c0';
const KEY = 'activities.garage.save';
const BAY = 7;
const KIT = 'Engine, handling, nitro, frame and dash cam';
const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const price = (n: number) => (n > 0 ? ` — ${money(n)}` : ' — free');
const LINES = {
  dealer: ['Every car on the lot is inspected.', 'Take a look around. Keys are ready.', 'Looking for an upgrade?'],
  repair: ['Pull in and we’ll take a look.', 'Paint, bodywork, tuning. You name it.', 'That engine sounds thirsty for a tune.'],
};

interface Live { lot: Lot; desk: V3 }

export class Garage {
  readonly save: L.Save;
  private h: PackHost;
  private stunts: Stunts;
  private lots: Live[];
  private jobs: () => MenuItem[];
  out: { car: L.Owned; v: Vehicle; hp: number } | null = null;
  private unmark?: () => void;
  private cueUntil = 0;
  private cooldown = 0;
  private scanIn = 0;
  private busy = false;
  private swapping = false;
  private marks?: BayMark;
  private hintUntil = 0;
  private roam = 0;
  private held = -1;
  private greet: boolean;
  private hints = 0;
  private nextHint = 40;
  private offer = false;
  private beside = false;
  private lead: XZ | null = null;
  private style?: Style;
  readonly nitro = new L.Nitro();
  private previewUntil = 0;
  private trial = false;
  private room: Showroom;
  readonly desks: Desks;
  private timers: { t: number; fn: () => void }[] = [];

  constructor(h: PackHost, lots: Lot[], stunts: Stunts, jobs: () => MenuItem[]) {
    this.h = h; this.stunts = stunts; this.jobs = () => garageOffers(h.activities, jobs());
    this.room = new Showroom(h, () => this.out, (t) => { this.dress(this.out?.car ?? null, t); });
    const { ctx } = h, ev = ctx.events;
    this.save = L.parse(ctx.state.flags[KEY]);
    this.greet = typeof ctx.state.flags[KEY] === 'string';
    if (this.greet) this.ready(L.favorite(this.save));
    this.lots = lots.map((lot) => ({ lot, desk: h.ground(lot.desk) }));
    readSaves(ctx.services.characters, () => ctx.state?.flags);
    this.desks = shops(h, lots, (lot) => { const a = attendant(lot, ctx.services.characters); return ctx.services.pedestrians?.spawnNpc(h.ground(lot.desk), kit.yawTo(lot.desk, lot.at), { appearance: a, gender: a.gender, role: a.role, anim: 'idle', indoor: false, greet: true, invulnerable: true, lines: LINES[lot.dealer ? 'dealer' : 'repair'] }); });
    for (const { lot } of this.lots) {
      setDesk(`garage:${lot.id}`, lot.desk);
      h.hud.addMarker({ id: `garage:${lot.id}`, at: lot.at, kind: lot.dealer ? 'car dealer' : 'auto repair', icon: 'car', color: TEAL, label: lot.name });
      ctx.interactions.add({ label: `${lot.dealer ? 'Browse cars' : 'Car service'} at ${lot.name}`, at: () => h.ground(lot.desk), radius: 3.5, priority: 0, enabled: () => this.onFoot && !this.refused(), run: () => this.shop(lot) });
      ctx.interactions.add({ label: `Service at ${lot.name}`, at: () => h.ground(lot.at), radius: BAY, reach: false, priority: 1,
        enabled: () => !!h.car && h.car.size.x > 1.2 && Math.abs(h.car.speed) < 3 && !this.refused(), run: () => this.shop(lot) });
    }
    ctx.interactions.add({ label: 'My garage', action: 'horn', at: null, priority: -3, enabled: () => (ctx.time < this.hintUntil || this.beside) && this.callable && garagePrompt(ctx.input), run: () => this.open() });
    ev.on('vehicle:enter', ({ vehicle }) => {
      if (this.swapping || !this.out || vehicle !== this.out.v) return;
      this.cueUntil = 0; this.out.v.indicator = null; this.unmark?.(); this.unmark = undefined;
      if (!hostEngaged(h)) this.guard();
      this.save.last = this.out.car.id; this.beside = false; this.unlead();
    });
    ev.on('vehicle:exit', ({ vehicle }) => {
      if (this.swapping) return;
      if (this.out && vehicle === this.out.v) { this.store(); this.mark(); }
      else if (vehicle.size.x > 1.2 && !this.hints && !h.active) this.nextHint = this.roam + 1;
    });
    ev.on('vehicle:crash', (e) => { const v = this.out?.v; if (v && (e.vehicle === v || e.other === v)) { this.absorb(); } });
    ev.on('vehicle:wrecked', ({ vehicle }) => { if (vehicle === this.out?.v) { this.store(); h.hud.toast(`${this.owned(this.out.car)} is wrecked. ${this.how()} to have it recovered.`, 5); } });
    ev.on('activity:end', (e) => {
      if (this.out?.car.up.armor) this.later(0.5, () => { if (!hostEngaged(h)) this.guard(); });
      if (e.success && this.lots.length && this.save.cars.length < 2 && !h.eco.num('garage.offer')) this.later(6, () => { this.offer = true; });
    });
    ev.on('game:pause', ({ paused }) => { if (paused && this.out) this.store(); });
    ownRides(ctx, OWNER, { keep: () => this.store(), bring: ({ x, y, z, yaw }) => {
      const c = L.favorite(this.save), s = c && kerbFor(ctx, c.kind, [x, z], null, { at: [x, z], yaw }, y);
      const v = c && s && !this.out && !L.wrecked(c) ? this.bring(c, s) : null;
      if (v) { this.greet = false; if (Math.abs(v.position.y - y) > 1 && s?.at[0] === x && s.at[1] === z) v.place(x, y, z, yaw, 0); }
      return v;
    } });
  }

  private get vs() { return this.h.ctx.services.vehicles; }
  private get cash() { return this.h.ctx.state.money; }
  private get onFoot() { return this.h.ctx.services.player.mode === 'foot' && !this.h.indoors; }
  get callable() { return this.onFoot && !this.busy && !hostEngaged(this.h); }
  private name(c: L.Owned) { return L.carName(c); }
  private owned(c: L.Owned) { return `Your ${L.lower(L.carName(c))}`; }
  private title(t: string) { return `${t} ($${Math.floor(this.cash)})`; }
  private how() { if (this.h.ctx.input.controls) return garageHow(this.h.ctx.input); return this.h.ctx.input.usingPad ? 'Hold Y when no car is near' : 'Press H on foot'; }
  boost(v: Vehicle) { return this.out?.v === v ? L.fame(this.out.car.up.dashcam) : 1; }

  private store() {
    if (this.out) { this.out.car.health = Math.round(Math.max(0, Math.min(100, this.out.v.health)) * 10) / 10; keepDamage(this.out.car, this.out.v); }
    for (const c of this.save.cars) c.odo = Math.round(c.odo);
    this.h.eco.set('garage.save', JSON.stringify(this.save));
  }
  private later(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  private sound(n: string, volume = 0.7, at?: V3) { this.h.ctx.services.audio?.play(n, { volume, at }); }
  private refuse(why: string) { this.h.eco.cue('error'); this.h.hud.toast(why, 3); }
  private refused() { return this.busy || hostEngaged(this.h) || (this.h.ctx.services.police?.level ?? 0) > 0; }

  private charge(n: number, why: string) {
    if (this.h.eco.pay(n, why)) return true;
    this.h.eco.cue('no_money'); this.h.hud.toast('Not enough money', 2); return false;
  }
  private item(label: string, cost: number, detail: string, run: () => void, off = false): MenuItem {
    const short = cost - this.cash;
    return { label: `${label}${price(cost)}`, detail: short > 0 && !off ? `${detail} · $${Math.ceil(short)} short` : detail, disabled: off || short > 0, run };
  }

  private advertise() {
    this.hints++; this.nextHint = this.roam + 150;
    this.nudge(this.hints > 1 ? 'Need a ride? {how} to call your own car.' : 'You have a car of your own. {how} any time to call it.');
  }
  private nudge(text: string) {
    const pad = this.h.ctx.input.usingPad;
    if (!pad) this.hintUntil = this.h.ctx.time + 8;
    this.h.hud.toast(this.h.ctx.input.controls ? garageNudge(this.h.ctx.input, text) : text.replace('{how}', pad ? 'Hold Y on foot' : 'Press H on foot'), 6);
  }

  private mark() {
    this.unmark?.(); this.unmark = undefined;
    const o = this.out;
    if (!o || this.h.ctx.services.player.vehicle === o.v) return;
    const at: XZ = [0, 0];
    this.unmark = this.h.hud.addMarker({ id: 'garage:mine', at: () => { at[0] = o.v.position.x; at[1] = o.v.position.z; return at; }, kind: 'car', icon: 'car', color: TEAL, label: this.owned(o.car) });
  }
  private stow() {
    const o = this.out;
    if (!o) return;
    this.store();
    this.unmark?.(); this.unmark = undefined;
    this.dress(null);
    this.out = null; this.cueUntil = 0; this.beside = false; this.unlead();
    if (this.vs.all.includes(o.v)) this.vs.remove(o.v);
  }
  private styleFor(c: L.Owned) { return stockOf(this.vs, L.modelOf(c.kind, c.model)!, c.style)?.id; }
  private prepare(id: string | undefined, kind: L.Owned['kind']) { if (id) void this.vs.loadModel?.(kind, id); }
  private ready(c: L.Owned) { if (!c.look) this.prepare(this.styleFor(c), c.kind); }
  private spawn(c: L.Owned, at: XZ, yaw: number) {
    try {
      const v = spawnOwned(this.vs, c, at[0], at[1], yaw, this.styleFor(c));
      if (!v) return null;
      if (v.modelId) { c.style = v.modelId; delete c.look; }
      v.health = c.health;
      loadDamage(v, c.damage);
      return v;
    } catch (e) { console.warn('[garage] spawn', e); return null; }
  }
  private bring(c: L.Owned, s: Spot) {
    this.stow();
    const v = this.spawn(c, s.at, s.yaw);
    if (!v) { this.refuse('Your car can’t be brought out right now'); return null; }
    this.out = { car: c, v, hp: v.health };
    keepBoughtOff(this.h.ctx, () => this.out?.v ?? null);
    this.nitro.level = 1; this.nitro.firing = false;
    this.guard(); this.fit(); this.dress(c);
    this.save.last = c.id;
    this.store();
    this.mark();
    this.welcome(v);
    return v;
  }
  private welcome(v: Vehicle) {
    this.cueUntil = this.h.ctx.time + 25;
    this.sound('car_lock', 0.9, v.position);
    v.indicator = 'hazard';
    this.later(6, () => { if (this.out?.v === v && v.driver === 'none') v.indicator = null; });
  }

  private fee(c: L.Owned, atLot: boolean) { return L.callPrice(c, this.save.club, atLot, this.cash, this.save.cover); }
  call(c: L.Owned, lot?: Lot) {
    const h = this.h;
    if (!this.onFoot) { this.refuse(h.indoors ? 'Head outside to call your car' : 'Get out of this car first'); return false; }
    if ((h.ctx.services.police?.level ?? 0) > 0) { this.refuse('No deliveries during a police chase'); return false; }
    if (this.cooldown > 0 && !lot) { this.refuse(`Your car can be moved again in ${Math.ceil(this.cooldown)} s`); return false; }
    const o = this.out?.car === c ? this.out : null;
    if (o) c.health = Math.max(0, o.v.health);
    keepBoughtOff(h.ctx, () => this.out?.v ?? null);
    const spot = lot ? around(h, lot.at, lot.yaw, o?.v) : kerbFor(h.ctx, c.kind, h.here, o?.v, null, undefined, () => findSpot(h, h.here, o?.v));
    if (!spot) { this.refuse('No room for a car near here. Try closer to a street.'); return false; }
    const wreck = L.wrecked(c);
    if (!this.charge(this.fee(c, !!lot), wreck ? 'Car recovery' : 'Car delivery')) return false;
    if (wreck) c.health = 100;
    if (o) o.v.health = c.health;
    const v = o && !wreck ? o.v : this.bring(c, spot);
    if (!v) return false;
    if (o && !wreck) { const g = h.ground(spot.at); v.place(g.x, g.y + 0.05, g.z, spot.yaw, 0); this.save.last = c.id; this.welcome(v); if (!this.unmark) this.mark(); }
    this.cooldown = 8;
    const d = dist(spot.at, h.here);
    if (!lot && d > 8) h.ctx.services.player.focusCamera?.({ x: v.position.x, y: v.position.y, z: v.position.z }, { seconds: 1.2 });
    this.unlead();
    const led = leadToCar(h.ctx, v, this.owned(c));
    if (d > 50) { this.cueUntil = h.ctx.time + 60; if (!led && !h.ctx.state.waypoint) this.lead = this.waypoint(spot.at, this.owned(c)); }
    h.hud.toast(`${wreck ? 'Fixed up. ' : ''}${this.owned(c)} is waiting ${spot.street === 'the lot' ? 'in the lot' : spot.street ? `on ${spot.street}` : 'nearby'}${d > 15 ? `, ${away(d)} away` : ''}`, 4);
    return true;
  }

  deliver(c: L.Owned, s: Spot | null, fix = false) {
    if (this.busy) return null;
    const o = this.out?.car === c && this.vs.all.includes(this.out.v) ? this.out : null;
    if (!o && !s) return null;
    keepBoughtOff(this.h.ctx, () => this.out?.v ?? null);
    if (s) { s = kerbFor(this.h.ctx, c.kind, s.at, o?.v ?? null, s); if (!s) return null; }
    if (fix) { c.health = 100; delete c.damage; if (o) { restore(this.h.ctx, o.v); o.hp = 100; } }
    if (!o) return this.bring(c, s!);
    if (s) { const g = this.h.ground(s.at); o.v.place(g.x, g.y + 0.05, g.z, s.yaw, 0); this.welcome(o.v); if (!this.unmark) this.mark(); }
    this.save.last = c.id; this.store();
    return o.v;
  }

  private async work(sound: string, fn: () => void, after: () => void) {
    if (this.busy) return;
    this.busy = true;
    this.sound(sound, 0.8);
    try {
      await this.h.hud.fade(1, 0.3);
      fn();
      this.later(0.35, () => {
        void this.h.hud.fade(0, 0.4).then(() => { this.busy = false; try { after(); } catch (e) { console.warn('[garage]', e); } });
      });
    } catch (e) { console.warn('[garage]', e); this.busy = false; void this.h.hud.fade(0, 0.2); }
  }

  private respray(c: L.Owned, paint: string, lot: Lot, cost = L.RESPRAY) {
    const o = this.out;
    if (o?.car !== c) return;
    if (!this.charge(cost, 'Respray')) return;
    void this.work('spray', () => {
      c.paint = paint;
      const cur = this.out;
      if (cur?.car !== c || !this.vs.all.includes(cur.v)) { this.store(); return; }
      const same = repaintable(cur.v);
      if (same.repaint) { same.repaint(paint); this.store(); return; }
      const old = cur.v, seated = this.h.ctx.services.player.vehicle === old, at = where(old), yaw = old.yaw;
      c.health = old.health; keepDamage(c, old);
      const v = this.spawn(c, at, yaw);
      if (!v) return;
      this.swapping = true;
      try {
        this.out = { car: c, v, hp: v.health };
        this.nitro.firing = false;
        this.guard(); this.fit(); this.dress(c);
        if (seated) this.vs.exit();
        this.vs.remove(old);
        if (seated) this.vs.enter(v);
      } finally { this.swapping = false; }
      this.store(); this.mark();
    }, () => {
      const v = this.out?.v;
      if (v) this.h.ctx.services.fx?.burst('smoke', { x: v.position.x, y: v.position.y + 0.8, z: v.position.z }, { count: 14, color: paint, radius: 1.6, scale: 0.8 });
      this.h.hud.toast(`Fresh paint: ${L.paintName(paint)}`, 3);
      this.shop(lot);
    });
  }

  private dress(c: L.Owned | null, t?: { glow?: string; smoke?: string }) {
    this.style?.remove();
    this.trial = !!t;
    if (t && this.out) { this.style = new Style(this.out.v, t.glow, t.smoke, this.h.ctx.services.fx); return; }
    this.style = c && this.out && (c.glow || c.smoke) ? new Style(this.out.v, c.glow, c.smoke, this.h.ctx.services.fx) : undefined;
  }

  private guard() {
    const o = this.out, vs = moreVehicles(this.vs);
    if (o && vs.setDamageRules) vs.setDamageRules(o.v, o.car.up.armor ? { scale: 1 - L.armor(o.car.up.armor) } : null);
  }
  private absorb() {
    const o = this.out;
    if (!o) return;
    if (moreVehicles(this.vs).setDamageRules) { o.hp = o.v.health; return; }
    const lost = o.hp - o.v.health;
    if (lost > 0) o.v.health = Math.min(100, o.v.health + L.refund(lost, o.car.up.armor));
    o.hp = o.v.health;
  }

  private fit(surge = 0) {
    const o = this.out;
    if (o) o.v.tune?.(L.tuning(o.car.up, surge));
  }
  private surge(dt: number) {
    const o = this.out;
    if (!o?.car.up.nitro) return;
    const v = o.v, hs = v.handling, lit = this.nitro.firing;
    const go = this.h.car === v && v.health > 0 && this.h.ctx.input.held('sprint') && (v.throttle ?? 0) >= 0.5 && (lit || !hs?.airborne);
    const more = this.nitro.step(o.car.up.nitro, go, (hs?.drift ?? 0) > 0.4, dt);
    if (this.nitro.firing === lit) return;
    this.fit(more);
    if (!lit) { this.sound('backfire', 0.9); this.h.ctx.services.player.shake?.(0.15); }
  }

  update(dt: number) {
    const { ctx } = this.h;
    this.cooldown -= dt; this.surge(dt);
    this.room.update(dt);
    if (this.timers.length) {
      for (const t of this.timers) t.t -= dt;
      if (this.timers.some((t) => t.t <= 0)) { const due = this.timers.filter((t) => t.t <= 0); this.timers = this.timers.filter((t) => t.t > 0); for (const t of due) t.fn(); }
    }
    const o = this.out;
    if (o) {
      if (!this.vs.all.includes(o.v)) {
        keepDamage(o.car, o.v);
        this.dress(null); this.out = null; this.unmark?.(); this.unmark = undefined; this.cueUntil = 0; this.beside = false; this.unlead();
        this.store();
      } else {
        this.absorb();
        this.style?.update(dt, ctx.time, ctx.services.env?.night ?? 0, this.trial || ctx.time < this.previewUntil);
        o.car.health = Math.max(0, Math.min(100, o.v.health));
        if (o.v.driver === 'player') { o.car.odo += Math.abs(o.v.speed) * dt; if (this.unmark) { this.unmark(); this.unmark = undefined; } }
        else if (dist(where(o.v), this.h.here) > 320 && !inTransit(o.v)) this.stow();
      }
    }
    this.listen(dt);
    this.desks.update(dt);
    if ((this.scanIn -= dt) <= 0) { this.scanIn = 0.5; this.scan(); }
    this.draw();
  }

  private listen(dt: number) {
    const { input, interactions } = this.h.ctx;
    if (!this.callable) { this.held = -1; return; }
    if (input.pressed('horn') && !interactions.active.some((p) => p.action === 'horn')) { this.open(); return; }
    if (!input.usingPad || input.controls) return;
    if (input.pressed('vehicle')) this.held = interactions.active.some((p) => p.action === 'vehicle') ? -1 : 0;
    if (this.held >= 0) {
      if (!input.held('vehicle')) this.held = -1;
      else if ((this.held += dt) > 0.6) { this.held = -1; this.open(); }
    }
  }

  private scan() {
    const p = this.h.here, S = this.h.ctx.services;
    const o = this.out;
    if (o) keepBoughtOff(this.h.ctx, () => this.out?.v ?? null);
    this.beside = !!o && o.v.driver === 'none' && !this.h.ctx.input.usingPad && dist(where(o.v), p) < 5;
    if (!this.callable || (S.police?.level ?? 0) > 0 || this.h.ctx.input.blocked) return;
    this.roam += 0.5;
    if (this.greet && this.roam > 1) {
      this.greet = false;
      const c = L.favorite(this.save), s = !this.out && !L.wrecked(c) ? kerbFor(this.h.ctx, c.kind, p, null, null, undefined, () => findSpot(this.h, p)) : null;
      if (s && this.bring(c, s)) this.h.hud.toast(`${this.owned(c)} is parked ${s.street && s.street !== 'the lot' ? `on ${s.street}` : 'nearby'}`, 4);
    } else if (this.offer && !waits(this.h.ctx, 'car')) {
      this.offer = false;
      if (this.save.cars.length < 2 && this.cash >= L.CATALOG[0].price && takeTurn(this.h.ctx, 'car')) { this.h.eco.set('garage.offer', 1); this.nextHint = this.roam + 150; this.nudge('You can afford a new car now. {how} to find an auto shop.'); }
    } else if (this.roam > 160 && this.lots.length && this.save.cars.length < 2 && this.cash >= L.CATALOG[0].price && !this.h.eco.num('garage.offer') && !this.h.active && takeTurn(this.h.ctx, 'car')) { this.offer = false; this.h.eco.set('garage.offer', 1); this.nextHint = this.roam + 150; this.nudge('You can afford a new car now. {how} to find an auto shop.'); }
    else if (this.hints < 3 && this.roam > this.nextHint && !this.h.eco.num('garage.known') && takeTurn(this.h.ctx, 'car')) this.advertise();
  }

  private draw() {
    const { ctx } = this.h, p = this.h.here, range = ctx.config.quality === 'low' ? 100 : 140;
    const o = this.out, cue = o && this.cueUntil > ctx.time && this.onFoot && dist(where(o.v), p) > 5 ? o.v.position : null;
    let bay = null;
    if (!this.h.indoors && !hostEngaged(this.h)) for (const { lot } of this.lots) {
      if (Math.abs(lot.at[0] - p[0]) > range || Math.abs(lot.at[1] - p[1]) > range) continue;
      const d = dist(lot.at, p);
      if (d < range) { bay = { at: lot.at, yaw: lot.yaw, d, range }; break; }
    }
    if ((!bay && !cue) || this.room.car) { this.marks?.hide(); return; }
    if (!this.marks) { this.marks = new BayMark(TEAL); ctx.scene.add(this.marks.root); }
    this.marks.show(ctx.camera, ctx.time, ctx.services.env?.night ?? 0, bay, cue, this.groundAt);
  }
  private groundAt = (p: XZ) => this.h.ground(p).y;

  nearest(p = this.h.here) { return this.lots.map((l) => l.lot).sort((a, b) => dist(a.at, p) - dist(b.at, p))[0] as Lot | undefined; }
  private waypoint(at: XZ, name: string) {
    const st = this.h.ctx.state;
    st.waypoint = [at[0], at[1]];
    st.flags['hud.waypoint'] = JSON.stringify([Math.round(at[0]), Math.round(at[1]), name]);
    this.h.ctx.events.emit('hud:waypoint', { at: st.waypoint });
    return st.waypoint;
  }
  private unlead() {
    const st = this.h.ctx.state, w = st.waypoint;
    if (this.lead && w && w[0] === this.lead[0] && w[1] === this.lead[1]) { st.waypoint = null; delete st.flags['hud.waypoint']; this.h.ctx.events.emit('hud:waypoint', { at: null }); }
    this.lead = null;
  }
  private route(lot: Lot): MenuItem {
    return { label: `Route to ${lot.name}`, detail: `${away(dist(lot.at, this.h.here))} to the nearest auto shop · buy, repair, respray, upgrade`, run: () => this.waypoint(lot.at, lot.name) };
  }
  private status(c: L.Owned) {
    const ups = L.UPGRADES.filter((u) => c.up[u.id]).map((u) => `${u.name} ${c.up[u.id]}`);
    return [L.paintName(c.paint), L.condition(c.health), ...ups, ...(c.glow ? ['underglow'] : [])].join(' · ');
  }
  private outside(c: L.Owned) {
    const o = this.out;
    return o?.car === c && !L.wrecked(c) && dist(where(o.v), this.h.here) < 40 && (o.v.driver === 'player' || !stranded(this.h.ctx, o.v));
  }
  private fetchItem(c: L.Owned, lot?: Lot): MenuItem {
    const stuck = this.out?.car === c && !L.wrecked(c) && stranded(this.h.ctx, this.out.v);
    const verb = L.wrecked(c) || stuck ? `Recover ${this.name(c)}` : lot ? `Bring out ${this.name(c)}` : `Call ${this.name(c)}`;
    if (this.outside(c)) return { label: `${this.name(c)} is right here`, detail: this.status(c), disabled: true, run() {} };
    return this.item(verb, this.fee(c, !!lot), L.wrecked(c) ? 'Towed in, repaired and delivered' : stuck ? 'Set back on its wheels nearby' : this.status(c), () => {
      if (lot && this.h.car) this.vs.exit();
      this.call(c, lot);
    });
  }

  open() {
    if (this.busy) return;
    this.hintUntil = 0;
    if (!this.h.eco.num('garage.known')) this.h.eco.set('garage.known', 1);
    this.sound('phone_open', 0.5);
    const fav = L.favorite(this.save), cars = [fav, ...this.save.cars.filter((c) => c !== fav)];
    if (this.out?.car !== fav) this.ready(fav);
    const items = cars.map((c) => this.fetchItem(c));
    const free = this.vs.own;
    if (free) items.unshift({ label: 'Call your free car — free', run: () => { free.call(); } });
    const lot = this.nearest();
    if (lot) items.push(this.route(lot));
    const o = this.out;
    if (o) items.push({ label: `Send ${this.name(o.car)} back to storage`, run: () => { this.stow(); this.h.hud.toast(`${this.name(o.car)} is back in storage`, 3); } });
    items.push({ label: 'Driving stunts', detail: this.stunts.summary(), run: () => this.stunts.menu(() => this.open()) }, ...this.jobs());
    this.h.eco.menu(this.title('My garage'), items);
  }

  shop(lot: Lot) {
    if (this.refused()) return;
    const seating = this.h.car, o = this.out;
    const cur = o && (seating === o.v || (!seating && dist(where(o.v), lot.at) < 40)) ? o.car : undefined;
    const service: MenuItem[] = [], sale: MenuItem[] = [];
    if (cur) {
      const c = cur, v = o!.v, fix = L.repairCost(wornHealth(v), c), due = this.save.cover ? 0 : fix;
      service.push(fix ? this.item(`Repair ${this.name(c)}`, due, L.condition(wornHealth(v)), () => this.repair(v, due, lot)) : { label: `${this.name(c)} needs no repairs`, detail: this.status(c), disabled: true, run() {} });
      service.push({ label: 'Respray', detail: `${L.paintName(c.paint)} now · ${money(L.RESPRAY)}`, run: () => this.paints(c, lot) },
        { label: 'Upgrades', detail: KIT, run: () => this.upgrades(c, lot) },
        { label: 'Style', detail: 'Underglow and colored drift smoke', run: () => this.styles(c, lot) });
    } else if (seating) {
      const fix = L.repairCost(wornHealth(seating));
      if (fix) service.push(this.item('Repair this car', fix, L.condition(wornHealth(seating)), () => this.repair(seating, fix, lot)));
    }
    sale.push({ label: 'Cars for sale', detail: `${L.FOR_SALE.length} models from ${money(L.FOR_SALE[0].price)}`, run: () => this.catalog(lot) });
    sale.push({ label: 'My cars', detail: `${this.save.cars.length} of ${L.MAX_CARS} spaces used`, run: () => this.mine(lot) });
    const items = lot.dealer ? (cur && L.repairCost(wornHealth(o!.v), cur) ? [...service, ...sale] : [...sale, ...service]) : [...service, ...sale];
    if (!cur) {
      const it = this.fetchItem(L.favorite(this.save), lot);
      if (seating && !it.disabled) it.detail = `Swap into your own car for paint and upgrades · ${it.detail}`;
      items.splice(lot.dealer ? 1 : 0, 0, it);
    }
    items.push(this.save.cover ? { label: 'Full cover member', detail: 'Every delivery, recovery and repair is free', disabled: true, run() {} }
      : this.save.club ? this.item('Upgrade to full cover', L.COVER_FEE - L.CLUB_FEE, 'Free recovery and free repairs for all your cars', () => { if (!this.save.cover && this.charge(L.COVER_FEE - L.CLUB_FEE, 'Full cover')) { this.save.cover = true; this.store(); this.h.eco.cue('unlock_reward'); this.shop(lot); } })
      : this.item('Join the roadside club', L.CLUB_FEE, `Free delivery (saves ${money(L.CALL_FEE)} a call) and half-price recovery`, () => { if (this.charge(L.CLUB_FEE, 'Roadside club')) { this.save.club = true; this.store(); this.h.eco.cue('unlock_reward'); this.shop(lot); } }));
    items.push({ label: 'Driving stunts', detail: this.stunts.summary(), run: () => this.stunts.menu(() => this.shop(lot)) });
    if (lot.about) items.push({ label: `About ${lot.name}`, detail: lot.about, run: () => this.shop(lot) });
    this.h.eco.menu(this.title(lot.name), items);
  }

  private repair(v: Vehicle, cost: number, lot: Lot) {
    if (!this.charge(cost, 'Car repair')) return;
    void this.work('hammer', () => {
      if (!this.vs.all.includes(v)) return;
      restore(this.h.ctx, v);
      if (this.out?.v === v) { this.out.hp = 100; this.store(); }
    }, () => { this.sound('engine_start', 0.5); this.h.hud.toast('Good as new', 2.5); this.shop(lot); });
  }

  private gated(need: number | undefined, label: string, cost: number, detail: string, run: () => void, off = false): MenuItem {
    const have = this.stunts.bests.points;
    if (need && have < need) return { label: `${label} — locked`, detail: `Opens at stunt rank ${rank(need)} (${fmt(have)} / ${fmt(need)} points) · ${detail}`, disabled: true, run() {} };
    return this.item(label, cost, detail, run, off);
  }
  private catalog(lot: Lot) {
    const full = this.save.cars.length >= L.MAX_CARS, lines = this.pitches();
    this.room.menu(lot, this.title('Cars for sale'), [
      ...L.FOR_SALE.map((m) => showing(this.gated(m.renown, m.name, m.price, full ? 'Your garage is full' : (!m.id && lines.get(m.kind)) || editionPitch(this.vs, m), () => this.colors(m, lot), full), { model: m })),
      { label: 'Back', run: () => this.shop(lot) },
    ]);
  }
  pitches() {
    const first = this.save.cars.find((c) => !c.paid);
    return pitches(this.vs, stockOf(this.vs, L.STARTER, first?.style), 'the starter hatchback');
  }
  private colors(m: L.Model, lot: Lot) {
    this.prepare(stockOf(this.vs, m)?.id, m.kind);
    this.room.menu(lot, this.title(`${m.name}: choose a color`), [
      ...[[L.paintName(m.paint), m.paint], ...L.PAINTS.filter((q) => q[1] !== m.paint)].map(([n, c]) => this.room.ask(lot, showing({ label: n, detail: `Preview on this ${L.lower(m.name)}`, run: () => this.buy(m, c, lot) }, { model: m, paint: c }, c), `${m.name} · ${n}`, m.price, () => this.colors(m, lot))),
      { label: 'Back', run: () => this.catalog(lot) }], { model: m });
  }
  buy(m: L.Model, paint: string, lot: Lot) {
    if (this.save.cars.length >= L.MAX_CARS || (m.renown ?? 0) > this.stunts.bests.points || !this.charge(m.price, `${m.name} purchase`)) return;
    const c = L.makeCar(this.save.next, m, paint), style = this.styleFor(c);
    if (style) c.style = style;
    this.prepare(style, c.kind);
    L.add(this.save, c); this.store();
    void this.work('unlock', () => {
      const seat = this.h.ctx.services.player.vehicle;
      if (seat && seat !== this.out?.v) this.vs.exit();
      const was = this.out?.v;
      const s = around(this.h, lot.at, lot.yaw, was);
      const v = s && this.bring(c, s);
      if (v) this.vs.enter(v);
    }, () => {
      this.h.eco.cue('unlock_reward');
      this.h.hud.banner('New ride', `${m.name} · ${this.how()} to call it`);
    });
  }

  private mine(lot: Lot) {
    this.h.eco.menu(this.title('My cars'), [...this.save.cars.map((c): MenuItem => ({ label: this.name(c), detail: `${this.status(c)} · ${mileage(c.odo)} driven`, run: () => this.one(c, lot) })), { label: 'Back', run: () => this.shop(lot) }]);
  }
  private one(c: L.Owned, lot: Lot) {
    const back = { label: 'Back', run: () => this.mine(lot) };
    const items: MenuItem[] = [];
    items.push(this.fetchItem(c, lot));
    items.push({ label: 'Upgrades', detail: KIT, run: () => this.upgrades(c, lot, () => this.one(c, lot)) });
    const worth = L.resale(c);
    items.push(worth ? { label: `Sell for ${money(worth)}`, run: () => this.h.eco.menu(`Sell ${this.name(c)}?`, [{ label: 'Keep it', run: () => this.one(c, lot) }, { label: `Sell for ${money(worth)}`, detail: 'Its upgrades go with it', run: () => this.sell(c, lot) }]) }
      : { label: 'Not for sale', detail: 'This one stays in the family', disabled: true, run() {} });
    this.h.eco.menu(this.name(c), [...items, back]);
  }
  private sell(c: L.Owned, lot: Lot) {
    const worth = L.resale(c);
    if (!worth || !this.save.cars.includes(c)) return;
    if (this.out?.car === c) { if (this.h.ctx.services.player.vehicle === this.out.v) this.vs.exit(); this.stow(); }
    L.drop(this.save, c.id); this.store();
    this.h.eco.earn(worth, `Sold ${this.name(c)}`);
    this.mine(lot);
  }

  private paints(c: L.Owned, lot: Lot) {
    const finishes = () => this.room.menu(lot, this.title('Show finishes'), [...L.FINISHES.map(([n, p, need]) => row(n, p, L.FINISH_FEE, need, finishes)), { label: 'Back', run: () => this.paints(c, lot) }], {});
    const row = (n: string, p: string, cost: number, need = 0, back = () => this.paints(c, lot)): Row => this.room.ask(lot, showing(p === c.paint ? { label: n, detail: 'Current color', disabled: true, run() {} } : this.gated(need, n, cost, cost > L.RESPRAY ? 'Show finish' : 'Full respray', () => this.respray(c, p, lot, cost)), { paint: p }, p), `Respray · ${n}`, cost, back, 'Respray');
    this.room.menu(lot, this.title(`Respray ${this.name(c)}`), [
      { label: 'Show finishes', detail: `Collector colors, ${money(L.FINISH_FEE)}`, run: finishes },
      ...L.PAINTS.map(([n, p]) => row(n, p, L.RESPRAY)),
      { label: 'Back', run: () => this.shop(lot) }], {});
  }
  private styles(c: L.Owned, lot: Lot) {
    const back = () => this.styles(c, lot);
    const pick = (what: 'glow' | 'smoke', title: string, fee: number, list: readonly (readonly [string, string])[]) => {
      const fit = (col: string | undefined, cost: number) => {
        if (!this.charge(cost, title)) return;
        if (col) c[what] = col; else delete c[what];
        this.store();
        if (this.out?.car === c) { this.dress(c); if (what === 'smoke') this.previewUntil = this.h.ctx.time + 2; }
        this.h.eco.cue('unlock_reward', 0.6);
        this.h.hud.toast(col ? `${title}: ${L.glowName(col)}` : `${title} removed`, 2.5);
      };
      const rows: [string, string, number, number][] = list.map(([n, col]) => [n, col, fee, 0]);
      if (what === 'glow') rows.push(['Colour cycle', 'cycle', L.CYCLE_FEE, L.CYCLE_RENOWN]);
      const look = (col: string): Look => ({ [what]: col });
      this.room.menu(lot, this.title(title), [
        ...rows.map(([n, col, cost, need]): Row => this.room.ask(lot, showing(c[what] === col ? { label: n, detail: 'Fitted', disabled: true, run() {} } : this.gated(need, n, cost, what === 'glow' ? 'Lights the road under the car' : 'Colours the smoke in every slide', () => fit(col, cost)), look(col), col), `${title} · ${n}`, cost, () => pick(what, title, fee, list), 'Fit')),
        ...(c[what] ? [showing(this.item('Remove', 0, 'Taking it off is free', () => { this.room.close(); fit(undefined, 0); }), look(''))] : []),
        { label: 'Back', run: back }], {});
    };
    this.h.eco.menu(this.title(`Style: ${this.name(c)}`), [
      { label: `Underglow · ${L.glowName(c.glow)}`, detail: `From ${money(L.GLOW_FEE)}`, run: () => pick('glow', 'Underglow', L.GLOW_FEE, L.GLOWS.slice(0, 7)) },
      { label: `Drift smoke · ${L.glowName(c.smoke)}`, detail: money(L.SMOKE_FEE), run: () => pick('smoke', 'Drift smoke', L.SMOKE_FEE, L.GLOWS) },
      { label: 'Back', run: () => this.shop(lot) }]);
  }
  private upgrades(c: L.Owned, lot: Lot, back = () => this.shop(lot)) {
    const body = stockOf(this.vs, L.modelOf(c.kind, c.model)!, c.style);
    const items = L.UPGRADES.map((u): MenuItem => {
      const t = c.up[u.id], next = u.tiers[t];
      if (!next) return { label: `${u.name} ${t} (maxed)`, detail: u.tiers[t - 1].effect, disabled: true, run() {} };
      const now = u.id === 'engine' ? tuned(body, t) : null, then = now && tuned(body, t + 1);
      return this.item(`${u.name} ${t + 1}`, next.price, now && then ? `${next.effect} · 0–60 mph ${now.toFixed(1)} → ${then.toFixed(1)} s` : next.effect, () => {
        if (c.up[u.id] !== t || !this.charge(next.price, `${u.name} ${t + 1}`)) return;
        c.up[u.id] = t + 1; this.guard(); this.fit(); this.store();
        this.sound('impact_metal', 0.5); this.h.eco.cue('unlock_reward', 0.6);
        this.upgrades(c, lot, back);
      });
    });
    this.h.eco.menu(this.title(`Upgrades: ${this.name(c)}`), [...items, { label: 'Back', run: back }]);
  }
}

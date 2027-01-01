import type { XZ } from '../../../core/data.ts';
import { carErrand, leadToCar } from '../../hud/move-guide/tocar.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { CabbyCar, RideTier } from '../cabby-core/api.ts';
import { CABBY_COLOR, type CarDesk } from '../cabby-core/parts.ts';
import { distance as away } from '../controls/units.ts';
import { dist } from '../graph.ts';
import type { PackHost } from '../packs.ts';
import { restore, stranded } from '../packs/garage/extras.ts';
import garagePack from '../packs/garage/index.ts';
import * as L from '../packs/garage/ledger.ts';
import { openRoad, type Lot } from '../packs/garage/lots.ts';
import { findSpot, spawnOwned, where, type Spot } from '../packs/garage/parking.ts';
import { stockOf } from '../packs/garage/stock.ts';
import { chased, mayBeStolen } from '../peaceful-cabby/index.ts';
import { guard, keepOwn, ownCar } from '../peaceful-cabby/booked.ts';
import { kerbFor } from '../peaceful-cabby/kerb.ts';
import { FREE_CAR, FREE_NAME, freeCarFits, withFreeCar } from '../peaceful-cabby/car.ts';
import { Choice, quotes, seatsOf, tiersOf, type Quote, type Shape } from './rules.ts';

const NEAR = 60;
const SAVING = 30;
const SLOW = 5;

export interface Shelf {
  readonly save: L.Save;
  readonly out: { car: L.Owned; v: Vehicle } | null;
  deliver(c: L.Owned, s: Spot | null, fix?: boolean): Vehicle | null;
  chose?(c: L.Owned): void;
}
export interface Source { garage?: Shelf; lots: readonly Lot[] }

const nameOf = (c: L.Owned) => c.id === FREE_CAR ? FREE_NAME : (L.modelOf(c.kind, c.model) ? L.carName(c) : L.STARTER.name);
const yours = (c: L.Owned) => `Your ${L.lower(nameOf(c))}`;

function standIn(h: PackHost): Shelf {
  const save: L.Save = { ...L.fresh(), cover: true };
  let out: Shelf['out'] = null, unmark: (() => void) | undefined;
  const vs = () => h.ctx.services.vehicles;
  return {
    save,
    get out() {
      if (out && !vs().all.includes(out.v)) { unmark?.(); unmark = undefined; out = null; }
      return out;
    },
    deliver(c, s, fix) {
      let v = this.out?.v ?? null;
      if (v && fix) restore(h.ctx, v);
      if (!s) return v;
      if (v) { const g = h.ground(s.at); v.place(g.x, g.y + 0.05, g.z, s.yaw, 0); }
      else {
        try { v = spawnOwned(vs(), c, s.at[0], s.at[1], s.yaw, stockOf(vs(), L.STARTER, c.style)?.id); } catch (e) { console.warn('[cabby] spawn', e); }
        if (!v) return null;
        if (v.modelId) c.style = v.modelId;
        out = { car: c, v };
        const car = v, at: XZ = [0, 0];
        unmark = h.hud.addMarker({ id: 'cabby:car', at: () => { at[0] = car.position.x; at[1] = car.position.z; return at; }, kind: 'car', icon: 'car', color: CABBY_COLOR, label: yours(c) });
      }
      h.ctx.services.audio?.play('car_lock', { volume: 0.9, at: v.position });
      return v;
    },
  };
}

interface Kept { key: string; tiers: RideTier[]; seats?: number; view?: CabbyCar }

export function createGarage(h: PackHost): CarDesk { return deskFor(h, () => garagePack.garageProbe); }

export function deskFor(h: PackHost, source: () => Source | undefined): CarDesk {
  const { ctx } = h, S = ctx.services, choice = new Choice();
  let spare: Shelf | undefined, seen: Shelf | undefined, lead: XZ | null = null, led: Vehicle | null = null, ledAt = -Infinity;
  const kept = new Map<number, Kept>();

  let mixed: { of?: Shelf; shelf: Shelf } | undefined;
  const shelf = (): Shelf => {
    const had = source()?.garage;
    let g: Shelf;
    if (freeCarFits(ctx, had)) {
      if (!mixed || mixed.of !== had) mixed = { of: had, shelf: withFreeCar(ctx, had, spare ??= standIn(h)) };
      g = mixed.shelf;
    } else g = (had && (had.save.cars.length || mayBeStolen()) ? had : undefined) ?? (spare ??= standIn(h));
    if (g !== seen) { seen = g; kept.clear(); }
    return g;
  };
  guard(ctx);
  const live = (g: Shelf) => { const o = g.out && S.vehicles?.all.includes(g.out.v) ? g.out : null; if (o) keepOwn(ctx, o.v); return o; };

  const shape = (g: Shelf, c: L.Owned): Shape => {
    const o = live(g);
    if (o?.car !== c) return { health: c.health };
    const st = S.vehicles.status?.(o.v);
    return { health: Math.max(0, Math.min(100, o.v.health)), dead: st?.drivable === false && !(st.condition === 'flooded' && o.v.recover) };
  };
  const priced = (g: Shelf) => {
    const q = quotes(g.save.cars, g.save.cars.map((c) => shape(g, c)), { cash: ctx.state.money, club: g.save.club, cover: g.save.cover });
    if (g.save.cars[0]?.id === FREE_CAR) q[0] = { fee: 0, fix: q[0].fix };
    return q;
  };

  const sync = (g: Shelf) => {
    const o = live(g), mine = o && h.car === o.v ? o : null;
    choice.see(g.save, mine?.car ?? null, mine?.v ?? null);
  };
  const current = (g: Shelf, q?: Quote[]) => {
    sync(g);
    return choice.of(g.save, (c) => !(q ??= priced(g))[g.save.cars.indexOf(c)]?.blocked);
  };
  const vehicle = () => { const g = shelf(), o = live(g); return o && o.car === current(g) ? o.v : null; };

  const view = (g: Shelf, c: L.Owned, q: Quote): CabbyCar => {
    const o = live(g), v = o?.car === c ? o.v : null, u = c.up;
    const key = `${c.kind}${c.model ?? ''}${u.engine}${u.handling}${u.nitro}${u.armor}${u.dashcam}`;
    let k = kept.get(c.id);
    if (!k || k.key !== key) kept.set(c.id, (k = { key, tiers: tiersOf(c), seats: k?.seats }));
    const cabin = v?.cabin?.seats.length;
    if (cabin && cabin > 1) k.seats = cabin - 1;
    const name = nameOf(c), health = Math.round(Math.max(0, Math.min(100, v ? v.health : c.health))), seats = seatsOf(c.kind, k.seats);
    const driving = !!v && h.car === v, distance = v ? (driving ? 0 : Math.round(dist(where(v), h.here))) : undefined;
    const w = k.view;
    if (w && w.name === name && w.paint === c.paint && w.health === health && w.seats === seats && w.out === !!v && w.driving === driving
      && w.distance === distance && w.callFee === q.fee && w.blocked === q.blocked) return w;
    return (k.view = { id: c.id, name, kind: c.kind, paint: c.paint, health, tiers: k.tiers, seats, out: !!v, driving,
      ...(v ? { distance } : {}), callFee: q.fee, ...(q.blocked ? { blocked: q.blocked } : {}) });
  };

  const refuse = (why: string, cue: 'error' | 'no_money' = 'error') => { h.eco.cue(cue); h.hud.toast(why, 3); return false; };

  const waypoint = (at: XZ, name: string) => {
    const st = ctx.state;
    st.waypoint = [at[0], at[1]];
    st.flags['hud.waypoint'] = JSON.stringify([Math.round(at[0]), Math.round(at[1]), name]);
    ctx.events.emit('hud:waypoint', { at: st.waypoint });
    return st.waypoint;
  };
  const unlead = () => {
    const st = ctx.state, w = st.waypoint;
    if (lead && w && dist(w, lead) < 1) { st.waypoint = null; delete st.flags['hud.waypoint']; ctx.events.emit('hud:waypoint', { at: null }); }
    lead = null;
  };

  ctx.events?.on('vehicle:enter', ({ vehicle: v }) => {
    const g = shelf();
    sync(g);
    if (g.out?.v === v) { unlead(); led = null; }
  });
  ctx.events?.on('vehicle:exit', () => { if (seen) sync(seen); });

  const guide = () => {
    const g = shelf(), o = live(g);
    if (!o || o.car !== current(g) || h.car === o.v || o.v.health <= 0) return;
    const v = o.v;
    if (carErrand(ctx)?.car === v) return;
    if (led === v && ctx.time - ledAt < 3) return;
    led = v; ledAt = ctx.time;
    if (leadToCar(ctx, v, yours(o.car))) return;
    unlead();
    if (!ctx.state.waypoint && dist(where(v), h.here) > 15) lead = waypoint(where(v), yours(o.car));
  };

  const spotNear = (p: XZ, self: Vehicle | null): Spot | null => {
    let s: Spot | null = null;
    try { s = kerbFor(ctx, 'sedan', p, self, null, undefined, () => findSpot(h, p, self)); } catch (e) { console.warn('[cabby] spot', e); }
    if (!s) {
      const q = S.vehicles.findSpawnSpot?.('sedan', p[0], p[1], { radius: 300, where: 'lane' });
      if (q) s = kerbFor(ctx, 'sedan', p, self, { at: [q.x, q.z], yaw: q.yaw, street: q.street });
    }
    if (s && !s.street) s = { ...s, street: ctx.geo?.nearestRoad?.(s.at[0], s.at[1], 12, (r) => !!r.name && openRoad(r))?.road.name || undefined };
    return s;
  };

  const held = (v: Vehicle) => {
    if (S.transit?.riding || S.player.mode === 'ride') return 'Get off the bus first';
    if (h.car !== v) return 'You can’t get out right now';
    if (h.active) return 'Finish the current activity first';
    return Math.abs(v.speed) > SLOW ? 'Stop the car first' : '';
  };

  const bring = (): boolean => {
    if (mayBeStolen()) return fetch();
    const g = shelf(), c = current(g);
    if (fetch()) return true;
    if (g.save.cars[0]?.id !== FREE_CAR || !c) return false;
    const o = live(g), mine = o && h.car === o.v;
    if (S.player.dead || mine || h.active || (S.player.vehicle && held(S.player.vehicle)) || (!S.player.vehicle && !h.indoors && S.player.mode !== 'foot')) return false;
    const q = priced(g), fee = (k: L.Owned) => q[g.save.cars.indexOf(k)].fee;
    const next = g.save.cars.filter((k, i) => k !== c && !q[i].blocked).sort((a, b) => fee(a) - fee(b));
    for (const k of next.slice(0, 2)) {
      g.chose?.(k);
      choice.set(k.id, g.save);
      if (fetch()) return true;
    }
    g.chose?.(c);
    choice.set(c.id, g.save);
    return false;
  };

  const fetch = (): boolean => {
    const g = shelf(), q = priced(g), c = current(g, q);
    if (!c || !S.vehicles || !S.player) return false;
    const o = live(g), v = o?.car === c ? o.v : null, { fee, fix, blocked } = q[g.save.cars.indexOf(c)];
    const st = v ? S.vehicles.status?.(v) : undefined, seated = !!v && h.car === v;
    const flying = seated && !!v!.handling?.airborne && Math.abs(v!.speed) > SLOW;
    const stuck = !!v && !flying && (fix ? !!st?.flipped : stranded(ctx, v));
    const flooded = st?.condition === 'flooded';
    if (seated && !fix && !stuck) return true;

    if (S.player.dead) return false;
    if (blocked) return refuse(`${nameOf(c)}: ${blocked.toLowerCase()}. Pick another car.`, 'no_money');
    if (chased(S.police?.level)) return refuse('Lose the police first');
    const other = !seated ? S.player.vehicle : null;
    if (other) { const why = held(other); if (why) return refuse(why); }
    else if (!seated && !h.indoors && S.player.mode !== 'foot') return refuse('You can’t call your car right now');
    if (v && !seated && v.driver !== 'none') return refuse('Someone else is driving your car');

    const here = h.here, d = v ? dist(where(v), here) : Infinity;
    let spot: Spot | null = null;
    if (!seated) {
      if (d > NEAR) {
        spot = spotNear(here, v);
        if (spot && v && d < 300 && dist(spot.at, here) > d - SAVING) spot = null;
        if (!spot && c.id === FREE_CAR) spot = { at: here, yaw: 0 };
        if (!spot && (!v || d >= 300)) return refuse('No room for a car near here. Try closer to a street.');
      }
      if (!spot && v && (stuck || flooded) && !v.recover) spot = spotNear(here, v);
    }

    const wreck = shape(g, c).health < 1;
    if (other) {
      const out = () => S.vehicles.exit();
      if (S.player.asKeyed) S.player.asKeyed(out); else out();
    }
    const car = v && !spot && !fix ? v : g.deliver(c, spot, fix);
    if (!car) return refuse('Your car can’t be brought out right now');
    keepOwn(ctx, car);
    if (!mayBeStolen() && S.vehicles.status?.(car)?.locked) S.vehicles.setLocked?.(car, false);
    if (fee > 0) h.eco.pay(fee, wreck ? 'Car recovery' : 'Car repair');
    if (!spot && (stuck || stranded(ctx, car))) { if (c.id === FREE_CAR) ownCar(ctx)?.recover(); else car.recover?.(); }
    choice.set(c.id, g.save);

    const fixed = fix ? (wreck ? 'Towed and fixed up. ' : 'Fixed up. ') : '';
    if (c.id === FREE_CAR) {
      if (!seated) {
        if (spot) h.hud.toast(`${fixed}Your free car is waiting ${h.indoors ? 'outside' : 'nearby'}`, 4);
        guide();
      }
      return true;
    }
    if (spot) {
      const far = dist(where(car), h.here);
      if (far > 8 && !h.indoors) S.player.focusCamera?.({ x: car.position.x, y: car.position.y, z: car.position.z }, { seconds: 1.2 });
      led = null;
      const place = spot.street === 'the lot' ? 'in the lot' : spot.street ? `on ${spot.street}` : h.indoors ? 'outside' : 'nearby';
      h.hud.toast(`${fixed}${yours(c)} is waiting ${h.indoors && spot.street ? 'outside ' : ''}${place}${far > 15 ? `, ${away(far)} away` : ''}`, 4);
    } else if (fix) h.hud.toast(`${yours(c)} is fixed up and ready for riders`, 3);
    if (!seated) guide();
    return true;
  };

  return {
    list() { const g = shelf(), q = priced(g); return g.save.cars.map((c, i) => view(g, c, q[i])); },
    chosen() { const g = shelf(), q = priced(g), c = current(g, q); return c ? view(g, c, q[g.save.cars.indexOf(c)]) : null; },
    choose(id) {
      const g = shelf(), c = g.save.cars.find((k) => k.id === id);
      if (!c) return false;
      sync(g);
      g.chose?.(c);
    choice.set(id, g.save);
      const m = L.modelOf(c.kind, c.model), body = m && g.out?.car !== c && S.vehicles ? stockOf(S.vehicles, m, c.style)?.id : undefined;
      if (body) void S.vehicles.loadModel?.(c.kind, body);
      return true;
    },
    vehicle,
    bring,
    guide,
    findDealer() {
      const lots = source()?.garage ? source()!.lots : [], here = h.here;
      const pool = lots.some((l) => l.dealer) ? lots.filter((l) => l.dealer) : lots;
      let best: Lot | undefined, low = Infinity;
      for (const l of pool) { const d = dist(l.at, here); if (d < low) { low = d; best = l; } }
      if (!best) return false;
      lead = null;
      waypoint(best.at, best.name);
      h.hud.toast(`Route set to ${best.name}, ${away(low)} away`, 3);
      return true;
    },
  };
}

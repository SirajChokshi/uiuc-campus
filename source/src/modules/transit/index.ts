import { fromMetres } from '../hud/move-guide/units.ts';
import type { TransitRoute, XZ } from '../../core/data.ts';
import { SpatialHash, isDrivable, yawForward } from '../../core/geo.ts';
import { defineModule, type Ctx, type Quality } from '../../core/types.ts';
import { outlook } from '../../core/outlook.ts';
import { squaredUp } from '../hud/move-action/fight.ts';
import type { Trip, TripCover } from '../hud/api.ts';
import type { Bus, StopInfo, TransitLine, TransitService, WorldArea } from './api.ts';
import { annexes } from './assets/lamps/annex.ts';
import { Dispatcher } from './calling.ts';
import { Fleet, LiveBus } from './fleet.ts';
import { BusLanes } from './bugseat/lanes.ts';
import { Furniture } from './furniture.ts';
import { boardByDoor, byDoors, leaveByDoor, openDoors, passing, waitsFor } from './ncam/doorway.ts';
import { rideEta } from './ntransit/eta.ts';
import { Kiosks } from './kiosks.ts';
import { stopToMake } from './ntransit/choose.ts';
import { disc, touches } from './clutter.ts';
import { holdLock, inTransit, watchLock } from '../../core/seamless/lock.ts';
import { landed, leaveAt } from './ntransit/kerbside.ts';
import { StopLayout, bodies, bodyFoot, linesAt, type Site } from './layout.ts';
import { buildNetwork, normColor, periodAt, type Network, type Pattern, type Stop } from './network.ts';
import { hasCabin } from '../player/ntransit/cabin.ts';
import { cap, padRideCaps } from './keys-drive/board.ts';
import { pose } from './path.ts';
import { adviseOn, Guide } from './ntransit/guide.ts';
import { Sim, boardable, rideTime, type Arrival } from './sim.ts';
import { probe, surroundings } from './surroundings.ts';
import { onwardTrip, skipTrip, waitTrip } from './travelui/trip.ts';
import { TransitUI, fmtEta, type Row, type Sight } from './ui.ts';
import { Paratransit } from './van.ts';
import { stopGap, stopPoint } from './ntransit/reach.ts';
import { sentAway } from './ntransit/yield.ts';
import { bringIn } from './ntransit/arrive.ts';
import { Avoid } from './drive-hooks/avoid.ts';

const BUDGET: Record<Quality, number> = { low: 110, medium: 130, high: 160, ultra: 190 };

const LOSE_POLICE = 'Lose the police first';

const HOLD = { '': '', light: 'Waiting at red light', stop: 'Stop sign', traffic: 'Held in traffic' };

function stopFor(p: Pattern, from: XZ, calls: number[], goal: XZ | null) {
  if (!goal) return -1;
  const away = (a: XZ) => Math.hypot(a[0] - goal[0], a[1] - goal[1]);
  let best = -1, d = Math.min(600, away(from) - 150);
  for (const i of calls) {
    const e = away(p.calls[i].stop.data.at);
    if (e < d - (best < 0 ? 0 : 40)) { d = e; best = i; }
  }
  return best;
}
const aheadOf = (p: Pattern, i: number) => (p.path.loop ? p.calls.slice(1).map((_, k) => (i + 1 + k) % p.calls.length) : p.calls.slice(i + 1).map((_, k) => i + 1 + k));

class Transit implements TransitService {
  private ctx: Ctx;
  private net: Network;
  private sim: Sim;
  private fleet: Fleet;
  private sites = new Map<Stop, Site>();
  private hash = new SpatialHash<Site>(64);
  private furniture: Furniture;
  private kiosks: Kiosks;
  private ui: TransitUI;
  private ride: LiveBus | null = null;
  private request = -1;
  private busy = false;
  private near: Site | null = null;
  private menuSite: Site | null = null;
  private slow = 0;
  private calls: Dispatcher;
  private service = '';
  private legStart = 0;
  private leaving = false;
  private layout: StopLayout;
  private vans: Paratransit;
  private probe: ReturnType<typeof probe>;
  private settled = new Set<Site>();
  private unmark: (() => void) | null = null;
  private sights: { at: XZ; name: string; text: string; r: number }[];
  private seen = new Set<string>();
  private sight: Sight | null = null;
  private sightLeft = 0;
  private touched = 0;
  private guide: Guide;
  private rested = 0;
  private caption = 0;
  private read: (() => void) | null = null;
  private covered: TripCover | null = null;
  private autoFor = false;
  private lanes: BusLanes | null = null;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const { world, env } = ctx.services;
    this.net = buildNetwork(ctx.data, ctx.geo, { rng: ctx.rng('transit'), budget: BUDGET[ctx.config.quality] ?? 160, route: (a, b) => world.route(a, b, 'drive'), control: world.control ? (n, r) => world.control!(n, r) : undefined,
      paved: (x, z) => /asphalt|concrete|gravel|brick/.test(world.surfaceAt(x, z, ctx.geo.height(x, z)) ?? '') });
    this.sim = new Sim(this.net, periodAt(env?.time ?? 12));
    this.sim.hour = env?.time ?? 12;
    this.layout = new StopLayout(this.net, ctx.data, ctx.geo, surroundings(ctx));
    const extra = annexes(this.layout.sites, ctx.data, ctx.geo, surroundings(ctx), this.layout.claimed);
    for (const id of this.layout.claimed) ctx.services.buildings?.claim(id);
    this.probe = probe(ctx);
    for (const s of this.layout.sites) this.sites.set(s.stop, s);
    this.rehash();
    this.sights = [
      ...(ctx.data.places ?? []).filter((p) => p.at && p.fact).map((p) => ({ at: p.at, name: p.name, text: p.fact!, r: 130 })),
      ...(ctx.data.flavor ?? []).filter((f) => f.at && f.kind === 'spot' && f.description).map((f) => ({ at: f.at!, name: f.name, text: f.description, r: 70 })),
    ].map((s) => ({ ...s, text: s.text.length > 150 ? /^.{40,}?[.!?](?=\s|$)/.exec(s.text)?.[0] ?? s.text : s.text }));
    this.furniture = new Furniture(ctx, [...this.sites.values(), ...extra]);
    this.kiosks = new Kiosks(ctx, this.net.stops);
    this.ui = new TransitUI(ctx);
    this.fleet = new Fleet(ctx, this.sim, {
      ridden: () => this.ride,
      wanted: (b, i) => this.wanted(b, i),
      arrived: (b) => this.arrived(b),
      departing: (b) => this.departing(b),
      finished: (b) => { void this.alight(); },
      stuck: (b) => {
        if (this.ui.open || this.hunted()) return;
        if (this.request >= 0) { void this.skipTo(b.pattern.calls[this.request].stop.data.id, true); return; }
        const i = this.request >= 0 ? this.request : b.ahead()[0];
        if (i !== undefined) void this.skipTo(b.pattern.calls[i].stop.data.id);
      },
    });
    this.calls = new Dispatcher(this.sim, this.fleet);
    this.guide = adviseOn(this.ui, new Guide(ctx, { near: (x, z, r) => this.hash.query(x, z, r), list: (s) => this.list(s.stop), goes: (s, a, goal) => stopFor(a.pattern, s.stop.data.at, aheadOf(a.pattern, a.i), goal) >= 0 }));
    this.vans = new Paratransit(ctx, this.sim, (x, z) => Math.hypot(x - ctx.camera.position.x, z - ctx.camera.position.z) < 300 && this.fleet.visible(x, z));
  }

  get buses(): readonly Bus[] { return this.fleet.buses; }
  get riding(): Bus | null { return this.ride; }
  blocks(v: Bus['vehicle']) { return (this.lanes ??= new BusLanes(this.net.patterns)).blocks(v); }
  private avoiding?: Avoid;
  avoid(area: WorldArea) {
    this.avoiding ??= new Avoid({ fleet: this.fleet, sim: this.sim, player: () => this.ctx.services.player.position, changed: (on) => {
      this.fleet.avoid = on;
      for (const b of this.fleet.buses) b.avoid = on;
      if (on && this.ride && this.request >= 0 && on.skips(this.ride.pattern, this.request)) this.setRequest(on.after(this.ride, this.request), this.autoFor);
    } });
    return this.avoiding.add(area);
  }
  get requested() { return this.ride && this.request >= 0 ? this.ride.pattern.calls[this.request].stop.data : null; }

  private list(stop: Stop): Arrival[] {
    const seen = new Set<string>(), A = this.fleet.avoid;
    if (A?.closed(stop)) return [];
    return this.sim.arrivals(stop).filter((a) => {
      if (A?.skips(a.pattern, a.i)) return false;
      const k = `${a.pattern.route.id}|${a.pattern.headsign}`;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
  }

  arrivals(stopId: string) {
    this.clock();
    const s = this.net.stops.get(stopId);
    return s ? this.list(s).map((a) => ({ route: a.pattern.route, headsign: a.pattern.headsign, eta: a.eta })) : [];
  }

  stops(): StopInfo[] {
    this.clock();
    return [...this.sites.values()].map((s) => ({
      stop: s.stop.data, at: [s.x, s.z] as XZ, yaw: s.yaw, shelter: s.shelter > 0,
      routes: [...new Set(s.stop.calls.filter((c) => this.sim.active(c.pattern)).map((c) => c.pattern.route))],
    }));
  }

  lines(): TransitLine[] {
    this.clock();
    return this.net.patterns.filter((p) => this.sim.active(p)).map((p) => {
      const pts: XZ[] = [], n = p.path.xs.length;
      for (let i = 0; i < n; i += 5) pts.push([p.path.xs[i], p.path.zs[i]]);
      pts.push([p.path.xs[n - 1], p.path.zs[n - 1]]);
      return { route: p.route, headsign: p.headsign, points: pts, stops: p.calls.map((c) => c.stop.data), headway: p.headway };
    });
  }

  start() {
    const { interactions, events, services } = this.ctx, player = services.player;
    const foot = () => player.mode === 'foot' && !this.busy && !this.ui.open && !services.interiors?.inside;
    interactions.add({
      label: () => `Check arrivals · ${this.near?.stop.data.name ?? ''}`,
      at: () => ({ ...stopPoint(this.near, player.position.x, player.position.z), y: player.position.y }), radius: 6,
      enabled: () => !!this.near && foot() && !this.hunted(), run: () => this.near && this.openBoard(this.near),
    });
    interactions.add({
      label: () => { const b = this.boardableBus(); return b ? `Board ${b.route.shortName} ${b.route.name} · ${b.headsign}` : 'Board bus'; },
      action: 'vehicle', priority: 5, at: null,
      enabled: () => foot() && !this.pursued() && !!this.boardableBus(), run: () => { const b = this.boardableBus(); if (b) this.board(b); },
    });
    interactions.add({ label: 'Bus closed during a chase', action: 'vehicle', priority: -1, at: null, enabled: () => foot() && this.pursued() && !!this.boardableBus(), run: () => void this.refuse('Break line of sight before boarding') });

    const pad = () => this.onPad() && !this.busy && !this.ui.open;
    interactions.add({ label: () => this.menuLabel(), at: null, priority: 5, enabled: () => pad() && this.ride!.ahead().length > 0, run: () => this.openRideMenu() });
    interactions.add({ label: () => this.exitLabel(), action: 'vehicle', at: null, priority: 5, enabled: pad, run: () => this.exitKey() });
    events.on('hud:waypoint', ({ at }) => { if (this.ride && at) this.aimFor(at); });
    events.on('player:teleport', () => {
      if (this.ride) this.abandon();
      this.fleet.refill(); this.vans.remove(); this.rested = 0;
    });
    events.on('player:died', () => this.abandon());
    watchLock(this.ctx, (on) => { if (on) this.ui.close(); });
    events.on('police:busted', () => this.abandon());
    events.on('police:level', () => this.ui.close());
    events.on('game:pause', ({ paused }) => { if (paused) this.ui.close(); });
    this.relabel();
  }

  private rehash() {
    this.hash = new SpatialHash<Site>(64);
    for (const s of this.sites.values()) this.hash.insert(s, { minX: s.x, minZ: s.z, maxX: s.x, maxZ: s.z });
  }

  private settle(x: number, z: number, all = false) {
    let moved = false;
    for (const s of this.hash.query(x, z, 85)) {
      if (this.settled.has(s) || Math.hypot(s.x - x, s.z - z) > 85) continue;
      this.settled.add(s);
      if (this.layout.settle(s, this.probe.blobs(s.x, s.z), this.probe.solid)) moved = true;
      if (!all) break;
    }
    if (moved) { this.rehash(); this.furniture.redraw(); }
  }

  private clock() { this.sim.hour = this.ctx.services.env?.time ?? 12; this.sim.period = periodAt(this.sim.hour); }
  private timetable() { return this.net.patterns.map((p) => (this.sim.active(p) ? 1 : 0)).join(''); }

  private relabel() {
    this.service = this.timetable();
    for (const s of this.sites.values()) s.lines = linesAt(s.stop, (p) => this.sim.active(p));
    this.furniture.redraw();
  }


  private playerAt(stop: Stop, r = 14) {
    const p = this.ctx.services.player, s = this.sites.get(stop);
    return p.mode === 'foot' && !!s && stopGap(s, p.position.x, p.position.z) < r;
  }

  private wanted(b: LiveBus, i: number) {
    if (b === this.ride) return i === this.request || !boardable(b.pattern, i);
    const stop = b.pattern.calls[i].stop;
    return boardable(b.pattern, i) && (this.playerAt(stop, 25)) && !sentAway(b, i);
  }

  private arrived(b: LiveBus) {
    const { hud } = this.ctx.services;
    if (b !== this.ride) {
      return;
    }
    const name = b.stop!.data.name;
    if (b.terminal && !this.onward(b)) {
      hud?.subtitle('Driver', `${name}. Last stop, everybody off please.`, 4);
      b.dwell = 3; this.leaving = true;
    } else if (this.request === b.trip.i) {
      this.leaving = true; b.dwell = 1.8;
    } else if (b.terminal) b.dwell = Math.max(b.dwell, 5);
    if (this.request === b.trip.i) { this.request = -1; this.unmark?.(); this.unmark = null; }
    this.touched = this.ctx.time;
  }

  private departing(b: LiveBus) {
    if (waitsFor(this.ctx, b)) return;
    if (b === this.ride) {
      if (this.busy || this.leaving || inTransit(this.ctx)) { b.dwell = 0.5; return; }
      if (this.ui.open && b.held < 30 && !this.hunted()) { b.dwell = 1; return; }
      if (b.terminal) { const next = this.onward(b); if (next) void this.turnAround(b, next); else void this.alight(); b.dwell = 1; return; }
      const n = this.request >= 0 ? this.request : b.ahead()[0];
      if (n !== undefined && (this.request < 0 || this.legStart <= 0)) this.legStart = b.toCall(n);
      return;
    }
    if (b.held < 20 && this.ctx.services.pedestrians?.exchanging?.(b.vehicle)) { b.dwell = 0.5; return; }
    if (b.stop && !b.terminal && b.held < 25 && this.playerAt(b.stop, 16) && !sentAway(b, b.trip.i)) b.dwell = 1;
  }


  private hunted() { return (this.ctx.services.police?.level ?? 0) > 0; }
  private pursued() {
    const p = this.ctx.services.police;
    return this.hunted() && ((p.arrest ?? 0) > 0 || (p.pursuing ?? !p.searching));
  }
  private refuse(why: string) { this.ctx.services.hud?.toast(why, 3); return false; }
  private onward(b: LiveBus) { return this.hunted() || (this.fleet.avoid && b.pattern.next && this.fleet.avoid.skips(b.pattern.next, 0)) ? null : b.pattern.next; }
  private menuLabel() { return this.hunted() ? 'Choose stop' : 'Choose stop or skip ahead'; }

  private inReach(b: LiveBus, rx: number, rz: number) {
    const half = b.vehicle.size.z / 2, wide = b.vehicle.size.x / 2;
    const u = Math.max(-half, Math.min(half, rx * b.dx + rz * b.dz)), v = Math.max(-wide, Math.min(wide, rz * b.dx - rx * b.dz));
    const q = this.kerb;
    q.x = b.x + b.dx * u - b.dz * v; q.y = b.y; q.z = b.z + b.dz * u + b.dx * v;
    return this.ctx.interactions.reaches?.(this.ctx.services.player.position, q, undefined, b) ?? true;
  }
  private kerb = { x: 0, y: 0, z: 0 };

  private boardableBus(): LiveBus | null {
    const p = this.ctx.services.player.position;
    let best: LiveBus | null = null, bd = 9;
    for (const b of this.fleet.buses) {
      if (!b.trip.dwelling || b.terminal || this.fleet.avoid?.skips(b.pattern, b.trip.i)) continue;
      const rx = p.x - b.x, rz = p.z - b.z, half = b.vehicle.size.z / 2;
      const along = Math.max(0, Math.abs(rx * b.dx + rz * b.dz) - half), side = Math.max(0, Math.abs(rx * -b.dz + rz * b.dx) - b.vehicle.size.x / 2);
      const d = Math.min(Math.hypot(along, side), this.playerAt(b.stop!, 8) ? 6 + Math.hypot(rx, rz) / 20 : Infinity);
      if (d < bd && Math.abs(p.y - b.y) < 4 && byDoors(b, p.x, p.z, this.sites.get(b.stop!)) && this.inReach(b, rx, rz)) { bd = d; best = b; }
    }
    return best;
  }

  board(bus: Bus) {
    const b = bus as LiveBus, { player } = this.ctx.services;
    if (!this.fleet.buses.includes(b) || this.ride || this.busy || inTransit(this.ctx) || player.mode !== 'foot' || !b.trip.dwelling || b.terminal) return false;
    if (this.pursued()) return this.refuse('Break line of sight before boarding');
    this.ui.close();
    boardByDoor(this.ctx, b, () => player.attach(b.vehicle, 'ride'));
    this.calls.quit();
    this.ride = b; this.request = -1; this.leaving = false; this.legStart = 0;
    this.touched = this.ctx.time; this.sight = null; this.sightLeft = 3;
    b.dwell = Math.min(b.dwell, 1.5);
    this.ctx.events.emit('transit:board', { bus: b });
    this.aimFor(this.goal());
    return true;
  }

  private goal(): XZ | null { return this.ctx.state.waypoint ?? this.ctx.services.activities?.objective?.target ?? null; }

  private aimFor(goal: XZ | null) {
    const b = this.ride;
    if (!b || this.busy) return;
    const i = stopFor(b.pattern, [b.x, b.z], b.ahead().filter((k) => k !== b.trip.i || b.serve || b.toCall(k) > (b.v * b.v) / 5), goal);
    if (i >= 0 && i !== this.request) this.setRequest(i, true);
  }

  private cap(a: Parameters<typeof cap>[0], classic: string) { return cap(a, classic, this.ctx.input); }
  private onPad() { return !!this.ride && this.ctx.input.usingPad; }
  private exitLabel() { return this.canAlight() ? 'Get off' : this.request >= 0 ? 'Cancel stop' : 'Request stop'; }
  private exitKey() { if (this.canAlight()) void this.alight(); else if (this.request >= 0) this.setRequest(-1); else this.requestStop(); }

  private canAlight() { const b = this.ride; return !!b && (b.trip.dwelling || (b.v < 0.5 && b.blocked > 4)); }

  private setRequest(i: number, auto = false) {
    const b = this.ride;
    if (!b) return;
    this.request = i; this.autoFor = auto; this.touched = this.ctx.time;
    this.unmark?.(); this.unmark = null;
    const t = i >= 0 ? i : b.ahead()[0];
    if (!b.trip.dwelling && t !== undefined) this.legStart = b.toCall(t); else this.legStart = 0;
    if (i >= 0) {
      const stop = b.pattern.calls[i].stop, s = this.sites.get(stop);
      this.unmark = this.ctx.services.hud?.addMarker({ id: 'transit:request', at: s ? [s.x, s.z] : stop.data.at, kind: 'destination', icon: 'bus', label: stop.data.name, color: normColor(b.route.color, '#6fa8dc') }) ?? null;
    }
    this.ctx.events.emit('transit:request', { bus: b, stop: this.requested });
  }

  requestStop(stopId?: string) {
    const b = this.ride;
    if (!b) return false;
    const ahead = b.ahead();
    const i = stopId ? ahead.find((k) => b.pattern.calls[k].stop.data.id === stopId) : ahead.find((k) => k !== b.trip.i || b.serve || b.toCall(k) > (b.v * b.v) / 7) ?? ahead[0];
    if (i === undefined) return false;
    this.setRequest(i);
    return true;
  }

  async alight() {
    const b = this.ride;
    if (!b || this.busy) return false;
    this.busy = true;
    this.ui.close();
    const stop = b.trip.dwelling ? b.stop : null;
    const [x, z] = this.exitPoint(b, stop);
    const { player } = this.ctx.services;
    this.leave();
    if (stop) this.calls.served(stop);
    b.dwell = Math.max(1.5, Math.min(b.dwell, 3)); b.held = 99; b.pinned = false;
    leaveAt(b.vehicle, [x, z], () => player.attach(null));
    try {
      const p = player.position, side = (p.x - b.x) * -b.dz + (p.z - b.z) * b.dx;
      if (!landed(p, x, z) && (side < b.vehicle.size.x / 2 || this.onRoad(p.x, p.z) || this.inShelter(p.x, p.z))) await player.teleport(x, z, b.vehicle.yaw);
    } finally { this.busy = false; }
    leaveByDoor(this.ctx, b);
    this.ctx.events.emit('transit:alight', { bus: b, stop: stop?.data ?? null });
    return true;
  }

  private onRoad(x: number, z: number) { return this.ctx.geo.roadsNear(x, z, 20, isDrivable).some((h) => h.dist < h.road.width / 2 + 0.3); }

  private inShelter(x: number, z: number) { return this.hash.query(x, z, 45).some((s) => bodies(s).some((q) => touches(bodyFoot(q), disc(x, z, 0.4)))); }

  private exitPoint(b: LiveBus, stop: Stop | null): XZ {
    const geo = this.ctx.geo, rx = -b.dz, rz = b.dx, along = b.vehicle.size.z / 2 - 2;
    const site = stop && this.sites.get(stop);
    const ok = (x: number, z: number) => !geo.buildingAt(x, z) && !this.onRoad(x, z);
    const S = this.ctx.services, open = (x: number, z: number) => ok(x, z) && !this.inShelter(x, z) && !S.world.propsNear?.(x, z, 0.8).length && !S.nature?.treesNear(x, z, 0.8).length;
    let fallback: XZ | null = null;
    for (const a of [along, along + 1.5, along - 1.5, along - 3, 0, -3, -along]) for (let l = b.vehicle.size.x / 2 + 1; l < 14; l += 0.5) {
      const x = b.x + b.dx * a + rx * l, z = b.z + b.dz * a + rz * l;
      if (!ok(x, z)) continue;
      fallback ??= [x + rx * 0.8, z + rz * 0.8];
      if (open(x + rx * 0.8, z + rz * 0.8)) return [x + rx * 0.8, z + rz * 0.8];
      break;
    }
    if (fallback) return fallback;
    if (site) return [site.x - site.dx, site.z - site.dz];
    return [b.x + rx * 3, b.z + rz * 3];
  }

  private abandon() {
    const b = this.ride;
    this.ui.close();
    if (!b) return;
    this.leave(); b.pinned = false;
    const p = this.ctx.services.player;
    if (p.vehicle === b.vehicle) p.attach(null);
    this.ctx.events.emit('transit:alight', { bus: b, stop: null });
  }

  private leave() {
    this.ride = null; this.request = -1; this.leaving = false; this.sight = null; this.autoFor = false;
    this.unmark?.(); this.unmark = null;
  }

  private async transition(route: TransitRoute, title: string, f: () => Promise<void> | void, sub = '', trip: Trip | null = null) {
    let cover: TripCover | null = null;
    this.busy = true;
    this.ui.close();
    const free = holdLock(this.ctx, 'transit');
    try {
      const hud = this.ctx.services.hud;
      cover = this.covered = (trip && hud.trip?.(trip)) || null;
      await hud.fade(1, 0.35);
      if (!cover) this.ui.setCaption(route, title, sub);
      this.caption = 0.9;
      await f();
      const b = this.ride, p = b ? { x: b.x, z: b.z } : this.ctx.services.player.position;
      if (b && this.ctx.services.player.vehicle === b.vehicle) {
        this.ctx.services.player.attach(b.vehicle, 'ride');
        await this.ctx.chunks.settle(b.x, b.z);
        this.fleet.place(b);
      } else await this.ctx.chunks.settle(p.x, p.z);
      this.settle(p.x, p.z, true);
      this.furniture.update(p.x, p.z);
      this.fleet.refill();
      this.fleet.update(0);
      if (cover) this.caption = 0;
      if (this.caption > 0) await new Promise<void>((r) => (this.read = r));
    } catch (e) { cover?.cancel(); throw e; } finally {
      this.busy = false; this.touched = this.ctx.time; this.covered = null; free();
      this.ui.setCaption(null);
      await this.ctx.services.hud.fade(0, 0.35);
    }
  }

  private passTime(sec: number) {
    const env = this.ctx.services.env;
    this.sim.fastForward(sec);
    if (env && env.timeScale > 0) env.setTime((env.time + Math.min(1, (sec * env.timeScale) / 7200)) % 24);
  }

  async skipTo(stopId: string, getOff = false) {
    const b = this.ride;
    if (!b || this.busy) return false;
    if (this.hunted()) return this.refuse(LOSE_POLICE);
    const ahead = b.ahead(), n = ahead.findIndex((k) => b.pattern.calls[k].stop.data.id === stopId), i = ahead[n];
    if (i === undefined) return false;
    const mins = Math.max(1, Math.round(rideTime(b.trip, i) / 60));
    let done = false;
    await this.transition(b.route, b.pattern.calls[i].stop.data.name, () => {
      if (this.ride !== b) { this.covered?.cancel(); return; }
      if (this.hunted()) { this.covered?.cancel(); this.caption = 0; this.refuse(LOSE_POLICE); return; }
      done = true;
      const c = b.pattern.calls[i], sec = rideTime(b.trip, i);
      for (const o of [...this.fleet.buses]) if (o !== b) this.fleet.drop(o);
      this.passTime(sec);
      const at = b.pattern.path.at(c.s - b.back, pose());
      this.fleet.evict(at.x, at.z, 20 + b.half, b);
      let s = c.s;
      const q = pose();
      for (let k = 0; k < 6; k++) { b.pattern.path.at(s - b.back, q); if (this.fleet.clear(q.x, q.z, b.half + 3, b.vehicle)) break; s -= 8; }
      b.trip.s = b.pattern.path.loop ? b.pattern.path.wrap(s) : Math.max(0, s); this.fleet.park(b, c.pull); b.trip.i = i; b.trip.delay = 0; b.decided = i; b.serve = true;
      b.trip.t = c.arrive;
      this.request = getOff ? i : -1; this.leaving = false; this.unmark?.(); this.unmark = null; this.sight = null; this.sightLeft = 4;
      this.fleet.arrive(b, 12);
      if (!this.leaving) b.dwell = 12;
    }, n ? `${n + 1} stops and about ${mins} min later` : 'Arriving now', skipTrip(this.ctx, b, ahead, n));
    return done;
  }

  private async turnAround(b: LiveBus, next: Pattern) {
    if (this.busy) return;
    await this.transition(next.route, `Continuing ${next.headsign}`, () => {
      if (this.ride !== b) { this.covered?.cancel(); return; }
      if (this.hunted()) { this.covered?.cancel(); this.caption = 0; this.leaving = true; b.dwell = 0.5; return; }
      const old = b.trip, c = next.calls[0], tr = this.sim.addExtra(next, c.arrive);
      tr.live = true; tr.long = !!b.back; tr.s = c.s; tr.i = 0; tr.dwelling = true;
      b.trip = tr; b.vehicle.label = `${next.route.shortName} ${next.headsign}`; this.fleet.park(b, c.pull); b.decided = 0; b.serve = true; b.dwell = 4; b.held = 0; b.passed = null;
      this.fleet.release(old);
      const q = next.path.at(c.s - b.back, pose());
      this.fleet.evict(q.x, q.z, 20 + b.half, b);
      this.fleet.place(b);
      this.request = -1; this.legStart = 0; this.unmark?.(); this.unmark = null;
    }, '', onwardTrip(next));
    this.aimFor(this.goal());
  }

  private async waitFor(a: Arrival) {
    if (this.busy || this.hunted()) return;
    await this.transition(a.pattern.route, `Waiting for the ${a.pattern.route.shortName} ${a.pattern.route.name}`, () => {
      if (this.hunted() || this.ctx.services.player.mode !== 'foot') { this.covered?.cancel(); this.caption = 0; return; }
      const lead = 16;
      for (const o of [...this.fleet.buses]) this.fleet.drop(o);
      const eta = this.sim.eta(a.trip, a.i);
      if (Number.isFinite(eta) && eta > lead) this.passTime(eta - lead);
      this.calls.expect(bringIn(this.sim, this.fleet, a) ?? this.fleet.summon(a.pattern, a.i, lead, a.trip), a.i);
    }, a.pattern.headsign, waitTrip(this.ctx, a));
  }


  private openBoard(site: Site) {
    this.menuSite = site;
    const [fx, fz] = yawForward(site.yaw);
    const dir = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 'Eastbound' : 'Westbound') : fz > 0 ? 'Southbound' : 'Northbound';
    const goal = this.goal();
    this.ui.show({
      title: site.stop.data.name,
      subtitle: [site.stop.code && `Stop ${site.stop.code}`, dir, 'Fare free with i-card'].filter(Boolean).join(' · '),
      hint: [[this.cap('updown', 'W/S'), 'Select'], [this.cap('interact', 'E'), 'Wait for bus'], [this.cap('pause', 'Esc'), 'Close']], credit: true,
      focus: (() => { const a = this.list(site.stop).find((a) => stopFor(a.pattern, site.stop.data.at, aheadOf(a.pattern, a.i), goal) >= 0); return a && `${a.pattern.id}:${a.i}`; })(),
      rows: () => this.list(site.stop).map((a): Row => {
        const here = this.boardableBus();
        const now = here && here.trip === a.trip;
        const left = a.pattern.calls.length - 1 - a.i, goes = stopFor(a.pattern, site.stop.data.at, aheadOf(a.pattern, a.i), goal);
        return {
          key: `${a.pattern.id}:${a.i}`, route: a.pattern.route, title: a.pattern.headsign,
          detail: `${a.pattern.route.name} · ${a.pattern.path.loop ? 'loop' : `${left} stop${left === 1 ? '' : 's'} ahead`}${now ? ' · boarding' : ''}${goes >= 0 ? ' · goes to your waypoint' : ''}`,
          right: fmtEta(a.eta),
          run: () => {
            if (this.hunted()) { this.ui.close(); this.refuse(LOSE_POLICE); }
            else if (now) this.board(here);
            else if (a.eta > 20) void this.waitFor(a);
            else {
              this.calls.expect(this.fleet.summon(a.pattern, a.i, Math.max(a.eta, 3), a.trip), a.i);
              this.ui.close();
            }
          },
        };
      }),
    });
  }

  private openRideMenu() {
    const b = this.ride;
    if (!b) return;
    this.menuSite = null;
    const goal = this.goal();
    const near = (ahead: number[]) => {
      let closest = -1, d = 600;
      if (goal) for (const i of ahead) { const at = b.pattern.calls[i].stop.data.at, e = Math.hypot(at[0] - goal[0], at[1] - goal[1]); if (e < d) { d = e; closest = i; } }
      return closest;
    };
    const focus = this.request >= 0 ? this.request : near(b.ahead()), hunted = this.hunted();
    const stay = (i: number) => { const k = stopToMake(b, i); if (k >= 0 && k !== this.request) this.setRequest(k); this.ui.close(); };
    this.ui.show({
      title: `${b.route.name} · ${b.headsign}`, subtitle: hunted ? 'No skipping ahead with police after you' : 'Where to?', route: b.route, chain: true, focus: focus >= 0 ? String(focus) : undefined,
      hint: hunted ? [[this.cap('interact', 'E'), 'Request stop'], [this.cap('pause', 'Esc'), 'Close']] : [[this.cap('interact', 'E'), 'Skip ahead'], [this.cap('vehicle', 'F'), 'Ride there'], [this.cap('pause', 'Esc'), 'Close']],
      rows: () => {
        if (this.ride !== b) return [];
        const ahead = b.ahead(), closest = near(ahead);
        return ahead.map((i): Row => {
          const c = b.pattern.calls[i], lines = this.sites.get(c.stop)?.lines.filter((l) => l.route.shortName !== b.route.shortName) ?? [];
          const walk = i === closest ? Math.round((Math.hypot(c.stop.data.at[0] - goal![0], c.stop.data.at[1] - goal![1]) / 10)) * 10 : 0;
          const tags = [i === this.request && 'Getting off here', i === closest && `Closest to waypoint · ${fromMetres(walk)}`, !boardable(b.pattern, i) && 'Last stop',
            i !== closest && lines.length && `Change for ${lines.slice(0, 6).map((l) => l.route.shortName).join(', ')}${lines.length > 6 ? '…' : ''}`].filter(Boolean).join(' · ');
          return {
            key: String(i), dot: i === this.request ? '#ff5a4f' : i === closest ? '#f5b43a' : '#9aa4b2', title: c.stop.data.name, detail: tags || undefined,
            right: fmtEta(Math.max(5, rideEta(b, i))),
            run: hunted ? () => stay(i) : () => void this.skipTo(c.stop.data.id),
            alt: () => stay(i),
          };
        });
      },
    });
  }


  update(dt: number) {
    const { player } = this.ctx.services;
    if (this.ride && !this.busy && (player.vehicle !== this.ride.vehicle || !this.fleet.buses.includes(this.ride))) this.abandon();
    if (this.ride && !this.busy && !this.ui.open) {
      const { input, interactions } = this.ctx, hit = (a: 'interact' | 'vehicle') => input.pressed(a) && !interactions.active.some((p) => p.action === a);
      if (hit('interact') && this.ride.ahead().length) this.openRideMenu();
      else if (hit('vehicle')) this.exitKey();
    }
    if (!outlook.still) { this.sim.update(dt); this.fleet.update(dt); }
    if (this.leaving && this.ride && this.ride.dwell <= 0.6 && !this.busy && !inTransit(this.ctx)) void this.alight();

    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.25;
    this.clock();
    openDoors(this.ctx, 0.25, this.fleet.buses, this.ride);
    if (this.timetable() !== this.service) this.relabel();
    const { x, z } = player.position;
    if (!outlook.still && !this.fleet.avoid?.van(this.vans)) this.vans.update(0.25);
    this.guide.update(0.25, this.near, this.ctx.state.waypoint ?? null);
    if ((this.rested += 0.25) > 0.75 && !this.busy) this.settle(x, z);
    this.furniture.update(x, z);

    let best: Site | null = null, bd = 40;
    for (const s of this.hash.query(x, z, 40)) { const d = stopGap(s, x, z); if (d < bd) { bd = d; best = s; } }
    this.furniture.setLive(best, () => this.list(best!.stop).slice(0, 4).map((a) => ({ num: a.pattern.route.shortName, text: a.pattern.headsign, eta: fmtEta(a.eta) })));
    const cam = this.ctx.camera.position;
    this.kiosks.update(cam.x, cam.z, (s) => this.list(s).map((a) => ({ route: a.pattern.route, text: a.pattern.headsign, eta: fmtEta(a.eta) })));
    this.near = player.mode === 'foot' && best && bd < 8 && !this.ctx.services.interiors?.inside ? best : null;
    if (this.ui.open && this.menuSite && stopGap(this.menuSite, x, z) > 15) this.ui.close();
    if (this.near && !this.busy) this.greet(this.near.stop);
    const stop = this.near && bd < 6 && !this.busy && !this.ui.open && !squaredUp(this.ctx.services) ? this.near.stop : null;
    if (stop) {
      const goal = this.goal(), list = this.list(stop), goes = (a: Arrival) => stopFor(a.pattern, stop.data.at, aheadOf(a.pattern, a.i), goal) >= 0;
      const rows = goal ? [...list.filter(goes), ...list.filter((a) => !goes(a))] : list;
      this.ui.setWait(`Next buses · ${stop.data.name}`, rows.slice(0, 3).map((a) => ({ route: a.pattern.route, text: goal && goes(a) ? `${a.pattern.headsign} · to waypoint` : a.pattern.headsign, eta: fmtEta(a.eta) })));
    } else this.ui.setWait('', []);
    if (this.ride && !this.busy) this.look(this.ride);
  }

  private look(b: LiveBus) {
    this.sightLeft -= 0.25;
    if (this.sight && this.sightLeft <= 0) { this.sight = null; this.sightLeft = 16; }
    if (this.sight || this.sightLeft > 0 || b.v < 3) return;
    const s = this.sights.find((q) => !this.seen.has(q.name) && Math.hypot(q.at[0] - b.x, q.at[1] - b.z) < q.r && (q.at[0] - b.x) * b.dx + (q.at[1] - b.z) * b.dz > -20);
    if (!s) return;
    for (const q of this.sights) if (Math.hypot(q.at[0] - s.at[0], q.at[1] - s.at[1]) < 60) this.seen.add(q.name);
    this.sight = { side: (s.at[1] - b.z) * b.dx - (s.at[0] - b.x) * b.dz > 0 ? 'On your right' : 'On your left', name: s.name, text: s.text };
    this.sightLeft = 9;
  }

  private greet(stop: Stop) {
    const goal = this.goal();
    this.calls.tend(stop, this.list(stop), goal, (a) => stopFor(a.pattern, stop.data.at, aheadOf(a.pattern, a.i), goal) >= 0);
  }

  lateUpdate(dt: number) {
    this.ui.update(dt);
    if (this.caption > 0) this.caption -= dt;
    if (this.read && this.caption <= 0) { this.read(); this.read = null; }
    const b = this.ride;
    if (!b || this.ui.open || this.busy || passing(this.ctx, b)) { this.ui.setRide(null); return; }
    const calls = b.pattern.calls, ahead = b.ahead();
    const hints: [string, string][] = [];
    if (!this.onPad()) {
      if (ahead.length) hints.push([this.cap('interact', 'E'), this.menuLabel()]);
      hints.push([this.cap('vehicle', 'F'), this.exitLabel()]);
      if (hasCabin(this.ctx, b.vehicle)) hints.push([this.cap('camera', 'C'), 'Change view']);
    } else if (this.ctx.input.controls) hints.push(...padRideCaps(this.ctx.input, hasCabin(this.ctx, b.vehicle)));
    const base = { route: b.route, hints, quiet: !b.trip.dwelling && this.ctx.time - this.touched > 7, status: HOLD[b.hold] };
    this.ui.setSight(this.sight);
    if (b.trip.dwelling) {
      const n = this.request >= 0 ? this.request : ahead[0];
      this.ui.setRide({ ...base, label: this.leaving ? 'Your stop' : `Now at · ${b.headsign}`, stop: calls[b.trip.i].stop.data.name, eta: '', requested: false, progress: 1, ticks: [],
        then: this.leaving ? 'Doors opening' : n === undefined ? 'End of the line' : `${this.request >= 0 ? 'Getting off at' : 'Next'} ${calls[n].stop.data.name}`, status: '' });
      return;
    }
    const i = this.request >= 0 ? this.request : this.fleet.avoid && ahead.length ? ahead[0] : b.trip.i, c = calls[i];
    if (!c) { this.ui.setRide(null); return; }
    const d = Math.max(0, b.toCall(i)), k = ahead.indexOf(i);
    if (d > this.legStart) this.legStart = d;
    const L = Math.max(this.legStart, 1), req = this.request >= 0, after = ahead[k + 1];
    this.ui.setRide({
      ...base, requested: req, stop: c.stop.data.name, eta: d < 25 ? 'Arriving' : fmtEta(Math.max(5, rideEta(b, i))), progress: 1 - d / L,
      label: req ? `STOP REQUESTED${this.autoFor ? ' · NEAREST YOUR WAYPOINT' : ''}` : `Next stop · ${b.headsign}`,
      ticks: ahead.slice(0, Math.max(0, Math.min(k, 30))).map((j) => 1 - b.toCall(j) / L),
      then: req && k > 0 ? `${k + 1} stops to go · next ${calls[ahead[0]].stop.data.name}` : after !== undefined ? `Then ${calls[after].stop.data.name}` : 'Last stop on this line',
    });
  }
}

let t: Transit;
export default defineModule({
  name: 'transit',
  order: 90,
  init(ctx) { ctx.services.transit = t = new Transit(ctx); },
  start() { t.start(); },
  update(dt) { t.update(dt); },
  lateUpdate(dt) { t.lateUpdate(dt); },
});

import type { XZ } from '../../../../core/data.ts';
import type { MenuItem } from '../../../hud/api.ts';
import { offerCue } from '../../../hud/move-guide/cues.ts';
import type { ShareKit, Vehicle } from '../../../vehicles/api.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import type { PackHost, Session } from '../../packs.ts';
import { clock } from '../../store.ts';
import { sentences } from '../../lore.ts';
import { kept, raiseStarts } from '../../play-world/veo/keep.ts';
import { Chevrons } from './chevrons.ts';
import { Discovery, NEARBY } from './discovery.ts';
import { cue } from './feedback.ts';
import { placeName, type Hub, type Network } from './hubs.ts';
import { Panel, TEAL, type Card } from './panel.ts';
import { Pins, type Badge } from './pins.ts';
import { nextTurn, type Steer } from './route.ts';
import { allowed, away, CAP, clusters, fare, FREE_METRES, HUB_OFF, price, RATE, REFUSED, Tally, type Fare, type Parking, type Refusal } from './rules.ts';

const where = (v: Vehicle): XZ => [v.position.x, v.position.z];
const OWNER = 'veo';
const RENTERS = new Set(['vehicles', 'traffic', OWNER]);
const SIGHT = 260;
const WARN = 70;
const TAG: Card = { eyebrow: 'Campus e-bike', big: 'Veo', foot: '' };

interface Ride {
  v: Vehicle;
  tally: Tally;
  left: number;
  free?: 'welcome';
}
interface Receipt extends Fare { seconds: number; metres: number; spot: Parking | 'left'; place: string }
interface Spot { key: string; at: XZ; y: number; v?: Vehicle; n: number }
interface Mark { at: XZ; y: number; badge: Badge; far?: boolean;   idle?: boolean }
interface Finder { at: XZ; n: number; name: string }

export class Rides {
  readonly h: PackHost;
  readonly net: Network;
  readonly kit: ShareKit;
  readonly panel: Panel;
  pins?: Pins;
  arrows?: Chevrons;
  job: (() => Steer | null) | null = null;
  private steer: Steer | null = null;
  private floor = (p: XZ) => this.h.ground(p).y;
  ride: Ride | null = null;
  receipt: Receipt | null = null;
  readonly lent = new Set<Vehicle>();
  spots: Spot[] = [];
  ground: Parking | Refusal = 'open';
  private shown: Card | null = null;
  private shownFor = 0;
  private tag: Vehicle | null = null;
  private tagFor = 0;
  private scanIn = 1;
  private lookIn = 0;
  private warnedAt = -60;
  private marks = new Map<string, { off: () => void; label: string; at: XZ }>();
  private stocked = new Set<Vehicle>();
  private tried = new Map<string, number>();
  private dest?: { at: XZ; y: number };
  private seen: (Mark & { a: number })[] = [];
  private lead: XZ | null = null;
  readonly idle: Discovery<Vehicle>;
  private jobs: () => MenuItem[];
  private names = new Map<string, string>();

  constructor(h: PackHost, net: Network, kit: ShareKit, jobs: () => MenuItem[]) {
    this.h = h; this.net = net; this.kit = kit; this.jobs = jobs;
    this.idle = new Discovery(h.ctx.geo, where);
    const { ctx } = h, ev = ctx.events;
    this.panel = new Panel(ctx.ui);
    const mount = (held: boolean, priority: number) => ctx.interactions.add({ action: 'vehicle', at: () => this.vs.offered?.position ?? ctx.services.player.position, radius: 8, reach: false, priority,
      label: () => this.offer(this.vs.offered!), enabled: () => this.rentable(this.vs.offered) && this.held(this.vs.offered!) === held, run: () => { const v = this.vs.offered; if (v) this.vs.enter(v); } });
    mount(false, 1); mount(true, 6);
    ctx.interactions.add({ action: 'vehicle', at: null, priority: 1,
      label: () => this.leaveLabel(), enabled: () => !!this.ride && this.h.car === this.ride.v && ctx.services.player.mode === 'drive', run: () => this.vs.exit() });
    ev.on('vehicle:enter', ({ vehicle, stolen }) => this.mounted(vehicle, stolen));
    ev.on('vehicle:exit', ({ vehicle }) => this.dismounted(vehicle));
    ev.on('player:died', () => this.cancel());
    ev.on('police:busted', () => this.cancel());
    ev.on('activity:start', ({ activity }) => { if (activity?.id !== 'intro') this.cancel(); else this.scanIn = 0; });
    ev.on('activity:end', () => { this.scanIn = 0.5; });
    raiseStarts(this);
  }

  private get vs() { return this.h.ctx.services.vehicles; }

  private get closed() { const a = this.h.active; return !!a && a.id !== 'intro'; }

  rentable(v: Vehicle | null | undefined): v is Vehicle {
    return !!v && v.driver === 'none' && !this.h.indoors && (this.lent.has(v) || (!this.closed && this.mine(v))) && this.usable(v);
  }
  private held(v: Vehicle) { return this.lent.has(v) || this.ride?.v === v; }
  private mine(v: Vehicle) { return RENTERS.has(v.owner) && this.kit.is(v); }
  private usable(v: Vehicle) { const s = this.vs.status?.(v); return !s || (s.drivable && !s.locked); }

  private welcome(): Ride['free'] { return this.h.eco.num('veo.rides') ? undefined : 'welcome'; }
  private offer(v: Vehicle) {
    if (this.lent.has(v)) return 'Ride this Veo';
    if (this.ride?.v === v) return 'Ride this Veo again';
    return this.welcome() ? 'Ride Veo · first ride free' : `Ride Veo · $${RATE}/min`;
  }
  bill(r: Ride, hub: boolean) { return fare(r.tally.seconds, r.tally.metres, { hub, free: r.free, wallet: this.h.ctx.state.money }); }
  private leaveLabel() {
    const r = this.ride!;
    if (r.tally.metres < FREE_METRES) return 'Get off';
    return allowed(this.ground) ? `End ride · ${price(this.bill(r, this.ground === 'hub').total)}` : 'Stop here anyway';
  }

  private mounted(v: Vehicle, stolen: boolean) {
    this.shown = null; this.scanIn = 0; this.lookIn = 0; this.unlead();
    if (this.ride?.v === v) { this.ride.left = -1; return; }
    if (this.ride) this.settle('left');
    if (this.closed) return;
    if (stolen || !this.mine(v)) {
      if (this.kit.is(v)) { this.tag = v; this.tagFor = 4; }
      return;
    }
    this.warnedAt = -60;
    this.ride = { v, tally: new Tally(where(v)), left: -1, free: this.welcome() };
    cue(this.h.ctx, 'unlock');
  }

  private dismounted(v: Vehicle) {
    const r = this.ride;
    this.scanIn = 0.3;
    if (!r || r.v !== v) return;
    const P = this.h.ctx.services.player;
    if (P.dead || this.h.ctx.state.health <= 0) { this.cancel(); return; }
    const g = this.net.parkingAt(where(v));
    if (allowed(g)) { this.settle(g); return; }
    if (r.tally.metres < FREE_METRES || !this.vs.all.includes(v) || this.h.indoors) { this.ride = null; return; }
    r.left = 0; this.ground = g;
    cue(this.h.ctx, 'warn');
    this.h.hud.toast(`${REFUSED[g]}. ${g === 'zone' ? 'Ride back in to finish properly.' : 'Get back on and move it to a better spot.'}`, 3.5);
  }

  cancel() { this.ride = null; this.shown = null; this.scanIn = 0; }

  private placeOf(p: XZ) {
    const near = this.net.nearest(p);
    if (near && near.d < 40) return near.hub.name;
    const k = `${Math.round(p[0] / 40)},${Math.round(p[1] / 40)}`;
    let n = this.names.get(k);
    if (n === undefined) this.names.set(k, (n = placeName(this.h.sites, p) || 'Campus'));
    return n;
  }

  private settle(spot: Receipt['spot'], quiet = false) {
    const r = this.ride;
    if (!r) return;
    this.ride = null;
    const f = this.bill(r, spot === 'hub');
    if (r.tally.metres < FREE_METRES) return;
    const { eco, ctx } = this.h;
    if (!eco.pay(f.total, 'Veo ride')) f.total = 0;
    const place = this.placeOf(where(r.v));
    this.receipt = { ...f, seconds: r.tally.seconds, metres: r.tally.metres, spot, place };
    const rides = eco.bump('veo.rides');
    ctx.state.flags['activities.veo.metres'] = eco.num('veo.metres') + Math.round(r.tally.metres);
    if (spot === 'hub' && dist(r.tally.from, r.tally.last) > 100) this.h.addReputation(5, '');
    eco.set('veo.spent', eco.num('veo.spent') + f.total);
    if (quiet) return;
    cue(ctx, spot === 'hub' ? 'home' : 'lock');
    const rows: [string, string][] = [['Time', clock(r.tally.seconds)], ['Distance', away(r.tally.metres)], [spot === 'hub' ? 'Hub' : 'Parked near', place]];
    if (f.off || f.why === 'broke') rows.push([f.minutes * RATE > CAP ? 'Fare (max per ride)' : `${f.minutes} min × $${RATE}`, `$${f.charge}`]);
    if (f.off) rows.push(['Hub parking', `−$${f.off}`]);
    const foot = f.why === 'welcome' ? `First ride’s on us. After this it’s $${RATE}/min, never more than $${CAP}.`
      : f.why === 'broke' ? 'The rest is covered'
      : spot === 'left' ? 'Left outside a parking spot. The ride ended itself.'
      : spot === 'hub' ? ''
      : `Park at a Veo hub to save $${HUB_OFF}`;
    this.shown = { eyebrow: spot === 'hub' ? 'Veo returned' : 'Veo receipt', big: price(f.total), side: rides === 1 ? 'First ride' : `Ride ${rides}`, rows, foot, tone: spot === 'hub' ? 'ok' : undefined };
    this.shownFor = f.why === 'welcome' ? 7 : 5.5;
  }

  lend(s: Session, at: XZ, yaw: number) {
    const v = this.kit.spawn(at[0], at[1], yaw, { owner: 'activities' });
    this.lent.add(v);
    this.vs.setDamageRules?.(v, { scale: 0 });
    s.cleanup(() => {
      if (this.lent.delete(v)) this.vs.remove(v);
    });
    return v;
  }
  park(s: Session, v: Vehicle) {
    if (this.vs.current === v) this.vs.exit();
    this.lent.delete(v);
    v.owner = OWNER; this.vs.setDamageRules?.(v, null); this.stocked.add(v);
    this.vs.setLocked?.(v, true, { hidden: true });
    s.cleanup(() => this.vs.setLocked?.(v, false));
  }

  release(v: Vehicle) {
    this.lent.delete(v);
    v.owner = OWNER; this.vs.setDamageRules?.(v, null); this.stocked.add(v);
  }

  stand(at: XZ, yaw: number) {
    const q = this.kit.spot(at[0], at[1], yaw);
    if (q) return { at: [q.x, q.z] as XZ, yaw: q.yaw };
    if (!this.vs.near(at[0], at[1], 1.5).length && !this.h.sites.blocked(at)) return { at, yaw };
    const o = this.vs.findSpawnSpot?.('bike', at[0], at[1], { yaw, radius: 20, where: 'any' });
    return o ? { at: [o.x, o.z] as XZ, yaw: o.yaw } : { at, yaw };
  }

  private mark(key: string, at: XZ, label: string, icon = 'bike') {
    const was = this.marks.get(key);
    if (was && was.label === label && dist(was.at, at) < 8) return;
    was?.off();
    this.marks.set(key, { label, at, off: this.h.hud.addMarker({ id: `veo:${key}`, at, kind: 'bike share', icon, color: TEAL, label }) });
  }
  private unmark(keep: Set<string> = new Set()) { for (const [k, m] of this.marks) if (!keep.has(k)) { m.off(); this.marks.delete(k); } }

  private scan(p: XZ) {
    const { h } = this, keep = new Set<string>(), active = this.closed;
    for (const v of this.stocked) {
      if (!this.vs.all.includes(v)) this.stocked.delete(v);
      else if (v.driver === 'none' && this.ride?.v !== v && dist(where(v), p) > 160 && !kept(v)) { this.stocked.delete(v); this.vs.remove(v); }
    }
    const outside = !h.indoors && !active, r = this.ride;
    this.spots = []; this.dest = undefined; this.idle.offer([]);
    if (outside && r) {
      const to = this.net.nearest(p);
      if (to && to.d < 700) {
        const key = `to:${to.hub.id}`;
        keep.add(key); this.mark(key, to.hub.at, `Veo hub · ${to.hub.name}`, 'parking');
        if (to.d < 130) this.dest = { at: to.hub.at, y: h.ground(to.hub.at).y };
      }
      if (r.left >= 0) { keep.add('mine'); this.mark('mine', where(r.v), 'Your Veo'); }
    } else if (outside && h.ctx.services.player.mode === 'foot') {
      let bikes = this.vs.near(p[0], p[1], 130).filter((v) => this.rentable(v));
      const near = this.net.nearest(p);
      if (near && near.d < 85 && !bikes.some((v) => dist(where(v), near.hub.at) < 30) && this.stock(near.hub, p)) bikes = this.vs.near(p[0], p[1], 130).filter((v) => this.rentable(v));
      this.idle.offer(bikes);
      for (const c of clusters(bikes, where, p, 30, 3)) {
        const at = where(c.lead), home = this.net.nearest(at);
        this.spots.push({ key: home && home.d < 40 ? home.hub.id : `b${c.lead.id}`, at, y: c.lead.position.y, v: c.lead, n: c.n });
      }
      for (const hub of this.net.around(p, SIGHT)) {
        if (this.spots.length >= 3) break;
        if (dist(hub.at, p) < 60 || this.spots.some((s) => dist(s.at, hub.at) < 45)) continue;
        this.spots.push({ key: hub.id, at: hub.at, y: h.ground(hub.at).y, n: 0 });
      }
      for (const s of this.spots) {
        keep.add(s.key);
        this.mark(s.key, s.at, `${s.n > 1 ? `${s.n} Veos` : s.n ? 'Veo' : 'Veo hub'} · ${this.placeOf(s.at)}`);
      }
    }
    this.unmark(keep);
  }

  private stock(hub: Hub, p: XZ) {
    const now = this.h.ctx.time, last = this.tried.get(hub.id);
    if (last === undefined) { this.tried.set(hub.id, now + 1); return false; }
    if (now < last) return false;
    this.tried.set(hub.id, now + 120);
    const q = this.stand(this.net.approach(hub), Math.atan2(hub.at[0] - p[0], hub.at[1] - p[1]));
    if (dist(q.at, p) < 4 || this.vs.near(q.at[0], q.at[1], 1.2).length) return false;
    this.stocked.add(this.kit.spawn(q.at[0], q.at[1], q.yaw, { owner: OWNER }));
    return true;
  }

  update(dt: number) {
    const { h } = this, ctx = h.ctx, p = h.here;
    if ((this.scanIn -= dt) <= 0) { this.scanIn = 0.75; this.scan(p); }
    const r = this.ride;
    let card: Card | null = null;
    if (r) {
      if (!this.vs.all.includes(r.v)) this.cancel();
      else if (r.left >= 0) {
        r.left += dt;
        if (dist(where(r.v), p) > 20 || r.left > 20 || (h.car && h.car !== r.v) || h.indoors) this.settle('left');
        else card = { eyebrow: 'Veo still unlocked', big: price(this.bill(r, false).total), side: `${Math.ceil(20 - r.left)}s`, foot: `${allowed(this.ground) ? 'Your ride is waiting' : REFUSED[this.ground]}. Get back on to finish it.`, tone: 'warn' };
      } else if (h.car === r.v) {
        if (!r.tally.ride(p, dt)) this.settle('left', true);
        else card = this.meter(r, p, dt);
      }
    }
    if (!this.ride && this.shown) {
      if ((this.shownFor -= dt) > 0 && !h.car) card = this.shown; else this.shown = null;
    }
    if (this.tag) {
      if ((this.tagFor -= dt) > 0 && h.car === this.tag && !h.active) card = TAG; else this.tag = null;
    }
    this.steer = this.job?.() ?? null;
    if (this.steer) card = this.navigate(this.steer, p);
    this.panel.show(card, dt);
    if (this.steer && !this.arrows) { this.arrows = new Chevrons((p, fx, fz) => this.net.lane(p, fx, fz)); ctx.scene.add(this.arrows.mesh); }
    this.arrows?.show(this.steer, ctx.time, dt, this.floor);
    this.draw(p, ctx.time, dt);
  }

  private meter(r: Ride, p: XZ, dt: number): Card {
    const depth = this.net.zone.depth(p);
    if ((this.lookIn -= dt) <= 0) { this.lookIn = 0.25; this.ground = this.net.parkingAt(p); }
    if (depth < WARN && this.h.ctx.time - this.warnedAt > 40 && r.tally.seconds > 2) {
      this.warnedAt = this.h.ctx.time;
      cue(this.h.ctx, 'warn');
      this.h.hud.toast(depth < 0 ? 'You left the Veo riding area. Turn back to end your ride.' : 'Edge of the Veo riding area ahead', 4);
    }
    const g = this.ground, f = this.bill(r, false), to = this.net.nearest(p);
    let foot: string, tone: Card['tone'];
    if (depth < 0) { foot = 'Outside the riding area. Head back.'; tone = 'bad'; }
    else if (depth < WARN) { foot = `Riding area ends in ${away(depth)}`; tone = 'warn'; }
    else if (g === 'hub') { foot = r.free ? 'Veo hub · end your ride here' : `Veo hub · park here for ${price(this.bill(r, true).total).toLowerCase()}`; tone = 'ok'; }
    else if (!allowed(g) && Math.abs(r.v.speed) < 2.5) foot = REFUSED[g];
    else if (g === 'rack' && Math.abs(r.v.speed) < 2.5) { foot = 'Bike rack · good spot to end here'; tone = 'ok'; }
    else foot = to && to.d < 600 ? `Hub ${away(to.d)} away · ${to.hub.name}` : `$${RATE} a minute, $${CAP} at most`;
    if (f.why === 'short' && !tone) foot = `$${RATE} a minute · $${CAP} max per ride`;
    if (r.free && !tone) foot = to && to.d < 600 ? `First ride free · hub ${away(to.d)} away` : 'First ride free';
    return { eyebrow: 'Veo ride', big: price(f.total), side: `${clock(r.tally.seconds)} · ${away(r.tally.metres)}`, foot, tone };
  }

  private navigate(r: Steer, p: XZ): Card {
    const e = this.h.ctx.camera.matrixWorld.elements, here = r.path.sample(r.s).at, off = dist(here, p) > 25;
    const to = r.path.sample(r.s + 12).at, turn = (wrapAngle(Math.atan2(to[0] - p[0], -(to[1] - p[1])) - Math.atan2(-e[8], e[10])) * 180) / Math.PI;
    const t = off ? null : nextTurn(r.path, r.s);
    const foot = off ? 'Head back to the route' : Math.abs(turn) > 120 ? 'Turn around' : t ? `Turn ${t.left ? 'left' : 'right'} in ${away(t.d)}` : r.note;
    const shared = offerCue(this.h.ctx, off ? { cue: 'ahead', bearing: turn, dist: dist(here, p), text: foot, color: '#f7c65c' }
      : Math.abs(turn) > 120 ? { cue: 'uturn', dist: 0, text: foot, color: TEAL }
      : t ? { cue: t.left ? 'left' : 'right', dist: t.d, color: TEAL } : null);
    if (shared) return { eyebrow: r.title, big: away(r.path.length - r.s), side: r.side, foot: off ? '' : r.note, tone: off ? 'warn' : undefined };
    return { eyebrow: r.title, big: away(r.path.length - r.s), side: r.side, foot, turn, tone: off ? 'warn' : undefined };
  }

  private get lore() { return (this.h.ctx.data.flavor ?? []).find((q) => q?.id === 'veo')?.description ?? ''; }

   
  find(max = 4): Finder[] {
    const p = this.h.here, bikes = this.vs.near(p[0], p[1], 130).filter((v) => v.driver === 'none' && this.mine(v) && this.usable(v));
    const out: Finder[] = clusters(bikes, where, p, 30, max).map((c) => ({ at: where(c.lead), n: c.n, name: this.placeOf(where(c.lead)) }));
    const found = out.length;
    for (const hub of this.net.around(p, Infinity)) {
      if (out.length >= max) break;
      if (dist(hub.at, p) > 60 && !out.slice(0, found).some((f) => dist(f.at, hub.at) < 45)) out.push({ at: hub.at, n: 0, name: hub.name });
    }
    return out.sort((a, b) => dist(a.at, p) - dist(b.at, p));
  }
  summary() {
    if (this.ride) return `Ride in progress · ${price(this.bill(this.ride, false).total)}`;
    const f = this.find(1)[0];
    return f ? `Nearest bike ${away(dist(f.at, this.h.here))} away` : 'Find a shared e-bike';
  }
  open() {
    const { h } = this, p = h.here, items: MenuItem[] = [], r = this.ride;
    const what = (f: Finder) => (f.n > 1 ? `${f.n} Veos` : f.n ? 'Veo' : 'Veo hub');
    if (r) {
      if (r.left >= 0) items.push({ label: 'End ride now', detail: `${price(this.bill(r, false).total)} · leave the bike where it is`, run: () => this.settle('left') });
    } else if (!this.closed) for (const f of this.find(3)) items.push({ label: `${what(f)} · ${f.name}`, detail: `${away(dist(f.at, p))} away · Set waypoint`, run: () => this.guide(f.at, `${what(f)} · ${f.name}`) });
    const n = h.eco.num('veo.rides');
    items.push({ label: n ? `${n} ${n === 1 ? 'ride' : 'rides'} · ${away(h.eco.num('veo.metres'))} · $${h.eco.num('veo.spent')} spent` : 'Your first ride is free', disabled: true, run() {},
      detail: `$${RATE} a minute, $${CAP} at most, $${HUB_OFF} off at a hub. Very short hops are free.` });
    if (!h.active) items.push(...this.jobs());
    if (this.lore) items.push({ label: 'About Veo on campus', detail: sentences(this.lore)[0], run: () => h.say('Veo e-bikes', this.lore) });
    items.push({ label: 'Close', run() {} });
    h.eco.menu('Veo e-bikes', items);
  }
  private guide(at: XZ, name: string) {
    const { state, events } = this.h.ctx;
    this.lead = state.waypoint = [at[0], at[1]];
    state.flags['hud.waypoint'] = JSON.stringify([Math.round(at[0]), Math.round(at[1]), name]);
    events.emit('hud:waypoint', { at: this.lead });
  }
  private unlead() {
    const { state, events } = this.h.ctx, w = state.waypoint;
    if (this.lead && w && dist(w, this.lead) < 1) { state.waypoint = null; delete state.flags['hud.waypoint']; events.emit('hud:waypoint', { at: null }); }
    this.lead = null;
  }

  private draw(p: XZ, t: number, dt: number) {
    const r = this.ride, want: Mark[] = [];
    if (this.steer) {
      const g = this.steer.goal, t = nextTurn(this.steer.path, this.steer.s, 70);
      if (t && t.d > 10) want.push({ at: t.at, y: this.floor(t.at) + 2.6, badge: t.left ? 2 : 3, far: true });
      else if (g && dist(g, p) > 45) want.push({ at: g, y: this.floor(g) + 4, badge: 1, far: true });
    } else if (!this.h.indoors && !this.closed) {
      const cam = this.h.ctx.camera.position, w = this.h.ctx.state.waypoint;
      const goal = r || !w ? undefined : this.spots.find((s) => dist(s.at, w) < 30 && (!s.v || s.v.driver === 'none'));
      if (w && !r && (goal || (this.lead && dist(w, this.lead) < 1))) {
        const at = goal?.at ?? w;
        want.push({ at, y: (goal?.y ?? this.floor(at)) + 1.8, badge: 0 });
      }
      if (!r) for (const v of this.idle.update(p, [cam.x, cam.z], dt)) if (this.rentable(v) && !(want[0] && dist(want[0].at, where(v)) < 30)) want.push({ at: where(v), y: v.position.y + 1.8, badge: 0, idle: true });
      if (r && this.dest) want.push({ at: this.dest.at, y: this.dest.y + 3.2, badge: 1 });
      if (r && r.left >= 0) want.push({ at: where(r.v), y: r.v.position.y + 1.8, badge: 0 });
    }
    if (!want.length && !this.seen.length) { if (this.pins) this.pins.mesh.visible = false; return; }
    if (!this.pins) { this.pins = new Pins(); this.h.ctx.scene.add(this.pins.mesh); }
    const held = new Set<object>();
    for (const w of want) {
      const o = this.seen.find((q) => !held.has(q) && q.badge === w.badge && q.far === w.far && dist(q.at, w.at) < (w.far ? 8 : 20));
      if (!o) { const n = { ...w, at: [w.at[0], w.at[1]] as XZ, a: 0 }; this.seen.push(n); held.add(n); continue; }
      held.add(o); o.idle = w.idle;
      const k = Math.min(1, dt * 4);
      o.at[0] += (w.at[0] - o.at[0]) * k; o.at[1] += (w.at[1] - o.at[1]) * k; o.y += (w.y - o.y) * k;
    }
    const P = this.pins, cam = this.h.ctx.camera;
    P.begin(cam);
    for (const o of this.seen) {
      o.a = Math.max(0, Math.min(1, o.a + (held.has(o) ? 2.5 : -4) * dt));
      const [x, z] = o.at, d = Math.hypot(x - p[0], z - p[1]), c = Math.hypot(x - cam.position.x, o.y - cam.position.y, z - cam.position.z);
      const a = o.a * (o.far ? (o.badge === 1 ? Math.min(1, (d - 45) / 15) : 1) : Math.min(1, ((o.badge ? 120 : o.idle ? NEARBY : SIGHT) - d) / 30, o.badge ? (d - 10) / 10 : (d - 3.5) / 3));
      P.add(x, o.y + Math.sin(t * 2.2) * 0.08 + (o.badge > 1 ? 0 : Math.max(0, c - 20) * 0.03), z, Math.min(40, Math.max(0.55, c * 0.05)), a, o.badge);
    }
    if (this.seen.some((o) => !o.a)) this.seen = this.seen.filter((o) => o.a > 0);
    P.end();
  }
}

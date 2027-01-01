import type { XZ } from '../../../../core/data.ts';
import { centroid, wrapAngle } from '../../../../core/geo.ts';
import { fillPronouns } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { usher } from '../../bugseat/boarding.ts';
import { keepPost, markPost } from '../../entry-cast/trip.ts';
import type { Markers } from '../../fx.ts';
import { dist, Path } from '../../graph.ts';
import { gist, inHours, type Almanac, type Lore } from '../../lore.ts';
import { grade } from '../../missions/career.ts';
import type { PackActivity, PackWorld, Session } from '../../packs.ts';
import { kit } from '../../plan.ts';
import type { Site } from '../../sites.ts';
import { castLook } from '../jobs/people.ts';
import { floatAt, many } from './props.ts';
import { clamp, findTurns, laneOffset, local, pullUp, relative, streetUnder, xz, type PullUp, type Rng } from './routes.ts';
import { BRISK, Corners, CRUISE, Mood, TOUR_MEDALS, touches, tourScore, WISH, wishOrder, type Wish } from './rules.ts';
import { dressed, Trip, tripPlan, variants, type Person } from './trip.ts';
import { BAD, GOOD, WARN } from './ui.ts';
import { COMMON, guestBack, GUESTS, NAMED, ROADSIDE, SIGHTS, type Cue, type Guest } from './voices.ts';

export const SCENIC = 'roadtrips-scenic';

export interface Sight { site: Site; stop: PullUp; view: XZ; height: number }
interface Visit extends Sight { seen: boolean; off?: () => void }

export function findSights(w: PackWorld): Sight[] {
  const { sites } = w, out: Sight[] = [], gap = w.big ? 190 : 90;
  const known = sites.landmarks.filter((l) => l.known), pool = known.length >= 8 ? known : sites.landmarks;
  for (const site of pool.slice(0, 32)) {
    if ((w.big && !site.buildingId) || out.some((o) => dist(o.stop.at, site.at) < gap * 0.5)) continue;
    const b = site.buildingId ? sites.geo.buildings.get(site.buildingId) : undefined, ring = b?.polygon[0];
    const c = ring ? centroid(ring) : site.center;
    const face = (from: XZ): XZ => {
      if (!ring) return site.center;
      let best = ring[0];
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length], dx = q[0] - p[0], dz = q[1] - p[1], t = clamp(((from[0] - p[0]) * dx + (from[1] - p[1]) * dz) / (dx * dx + dz * dz || 1)), e: XZ = [p[0] + dx * t, p[1] + dz * t];
        if (dist(e, from) < dist(best, from)) best = e;
      }
      return best;
    };
    const front = (from: XZ): XZ => { const e = face(from); return b ? local(e, kit.yawTo(e, from), 3) : e; };
    const avoid = out.map((o) => o.stop.center), reach = (w.big ? 100 : 220) + (b ? Math.min(80, site.size * 0.6) : 0);
    const nature = w.ctx?.services.nature;
    const see = (from: XZ) => {
      const to = front(from), L = dist(from, to);
      if (out.some((o) => dist(o.stop.at, from) < gap) || !sites.clearLine(from, to)) return false;
      let k = Math.abs(L - 35) * 0.5 + dist(to, site.at) * 0.6;
      if (nature && L < 120) for (const t of nature.treesNear((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, L / 2)) {
        if (t.height < 5) continue;
        const [f, r] = relative(from, kit.yawTo(from, to), [t.x, t.z]);
        if (f > 0 && f < Math.min(L, 70) && Math.abs(r) < t.radius * 0.8) k += 25;
      }
      return k;
    };
    const stop = (b ? pullUp(sites, c, reach + 40, avoid, see) : null) ?? pullUp(sites, site.at, reach, avoid, see) ?? (w.big ? null : pullUp(sites, site.at, reach, avoid));
    if (!stop || out.some((o) => dist(o.stop.at, stop.at) < gap)) continue;
    const e = face(stop.at), view = b ? local(e, kit.yawTo(e, c), Math.min(15, dist(e, c))) : site.center;
    out.push({ site, stop, view, height: b ? clamp((b.height || 10) * 0.55, 3, 16) : 2.5 });
  }
  return out;
}

export function chooseSights(all: Sight[], from: XZ, n: number, reach: number, attempt: number, rng: Rng): Sight[] {
  const ranked = all.map((s, i) => ({ s, k: i + dist(s.stop.at, from) / 60 + (attempt > 0 ? rng() * 10 : 0), d: dist(s.stop.at, from) }));
  let pool = ranked.filter((q) => q.d < reach && q.d > 100);
  if (pool.length < n) pool = [...ranked].sort((a, b) => a.d - b.d).slice(0, n + 3);
  return pool.sort((a, b) => a.k - b.k).slice(0, n).map((q) => q.s);
}

export function scenicTrip(w: PackWorld, avoid: XZ[]): PackActivity | null {
  const { sites } = w, sights = findSights(w), reach = w.big ? 850 : 900;
  const home = pullUp(sites, sites.outsideVista(sites.spawn), 400, [...avoid, ...sights.slice(0, 3).map((q) => q.stop.center)]) ?? pullUp(sites, sites.spawn, 600);
  if (!home) return null;
  const usable = sights.filter((q) => dist(q.stop.at, home.at) > 100);
  if (usable.length < 3) return null;
  const offer = Math.min(w.big ? 7 : 5, usable.length), need = Math.max(3, offer - (w.big ? 3 : 1));
  const cost = (set: Sight[]) => {
    let p = home.at, len = 0; const left = set.map((q) => q.stop.at);
    for (let i = 0; i < need; i++) { left.sort((a, b) => dist(a, p) - dist(b, p)); const q = left.shift()!; len += dist(p, q) * 1.3; p = q; }
    return kit.wage(len / kit.PACE.drive + need * 12);
  };
  const variant = variants();
  return {
    id: SCENIC, kind: 'scenic_tour', name: 'Scenic drive', meet: true, suggest: 6, at: home.curb, reward: cost(chooseSights(usable, home.at, offer, reach, 0, Math.random)),
    description: `Chauffeur a chatty visitor to ${offer > need ? `any ${need} of ${offer}` : need} sights. Stop for photos, grant odd wishes and drive the way they like it.`,
    plan(_f, n, rng) {
      const k = n < 0 ? 0 : variant(n, rng), set = chooseSights(usable, home.at, offer, reach, k, rng), guest = guestBack(GUESTS[k % GUESTS.length]);
      return tripPlan({ reward: cost(set), text: `Pick up ${guest.name}`, vehicle: { kind: 'suv', at: local(home.at, home.yaw, 0, clamp(relative(home.at, home.yaw, home.curb)[1] - 4, 0, 1.5)), yaw: home.yaw, seat: true, color: '#3f8f7a' },
        script: { traffic: 0.3 }, make: (s, car) => new Scenic(s, car, set, need, guest, home, w.pc.lore, rng) });
    },
  };
}

interface Keepsake { p: XZ; y: number; taken: boolean }
interface Ask { kind: Wish; t: number; got: number; need: number; left: number; spot?: XZ; friend?: Person | null; offs: (() => void)[]; items: Keepsake[]; passed: number }
const LEGIBLE = /Places|History|Traditions|Sport|Sounds/;
const FEATS: Partial<Record<Cue, string>> = { miss: 'Near miss', air: 'Airtime', shortcut: 'Shortcut', drift: 'Drift', fast: 'Zooming' };

const REACH = 24;
const recent = new Set<string>();
const spoken = (name: string) => name.replace(/ for (the )?[A-Z].*$|^University of \S+ (?=\S)/, '');

export class Scenic extends Trip {
  readonly visits: Visit[];
  readonly need: number;
  readonly mood: Mood;
  guest: Guest;
  phase: 'board' | 'drive' | 'look' | 'done' = 'board';
  goal: Visit;
  near: Visit | null = null;
  ask: Ask | null = null;
  granted = 0; asked = 0;
  told: string[] = [];
  private rider: Person | null;
  private wait = 0; private rng: Rng; private wishIn = 2; private wishes: Wish[]; private pickT = 0; private chosen = false;
  private lore?: Almanac; private looking: Visit | null = null; private snapped = false; private ouch = false;
  private leaving: Person[] = []; private seenFriend = false;
  private chatter: string[]; private authored: boolean;
  private roadside: { at: XZ; say: string[] }[];
  private rest = 3; private lookT = 0; private still = 0; private head = 0; private brushed = new Map<Vehicle, number>();
  private corners = new Corners();

  constructor(s: Session, car: Trip['car'], set: Sight[], need: number, guest: Guest, home: PullUp, lore: Almanac | undefined, rng: Rng) {
    super(s, car, `${guestBack(guest).name}’s list`, ['Mood'], guestBack(guest).name, [4, 8]);
    guest = guestBack(guest);
    this.visits = set.map((q) => ({ ...q, seen: false })); this.need = Math.min(need, set.length);
    this.guest = guest; this.lore = lore; this.rng = rng; this.mood = new Mood(guest.thrill);
    this.goal = this.visits[0];
    this.wishes = wishOrder(guest.thrill, !!this.station && !this.onAir, rng);
    const all = lore?.all ?? [];
    this.chatter = [...guest.chat, ...guest.campus.filter(([k]) => all.some((l) => l.text.includes(k))).map(([, t]) => t)];
    this.authored = SIGHTS.some((q) => all.some((l) => q.lore.test(l.text)));
    this.roadside = ROADSIDE.flatMap((r) => { const l = lore?.placed.find((q) => !q.shop && r.lore.test(q.text)); return l?.site ? [{ at: l.site.center, say: [r.say] }] : []; });
    const me = xz(car), side = clamp(relative(me, car.yaw, home.curb)[1], car.size.x / 2 + 1.2, 3.5);
    this.sweep(local(me, car.yaw, 1, 3), 6);
    const spot = [2.5, 3.5, 1.5].map((f) => local(me, car.yaw, f, side)).find((q) => !s.sites.blocked(q, 0.5)) ?? home.curb;
    this.rider = this.person(dressed(s.ctx, guest.look, guest.look.gender, guest.part), spot, kit.yawTo(spot, xz(car)), 'wave', guest.name);
    markPost(this.rider, car);
  }
  private get station() { return this.S.audio?.stations?.find((q) => q.id === this.guest.station); }
  private get onAir() { const now = this.S.audio?.station; return !!now && (now === this.guest.station || now === this.station?.name); }
  get count() { return this.visits.filter((v) => v.seen).length; }
  get remaining() { return this.visits.filter((v) => !v.seen); }
  get canLook() { return this.phase === 'drive' && !!this.near && Math.abs(this.car.speed) < 6.5; }
  private cue(c: Cue, rest = 20, max = 3) { return this.talk.react(c, this.guest.cues[c], rest, max); }

  start() {
    this.talk.must(this.s.retried ? this.guest.again : this.guest.hello);
    if (this.visits.every((v) => recent.has(v.site.id))) recent.clear();
    this.goal = this.closest();
    for (const v of this.visits) this.mark(v);
    this.action(() => (this.near ? `Photo stop: ${this.near.site.name}` : ''), () => this.canLook, () => this.look());
    this.action(() => 'Next sight', () => this.phase === 'drive' && !this.near && this.remaining.length > 1, () => this.cycle(), 4);
    this.s.on('vehicle:horn', (e) => {
      if (e.vehicle !== this.car) return;
      if (this.ask?.kind !== 'honk') { if (this.phase === 'drive') this.cue('horn', 30, 2); return; }
      if (dist(this.ask.spot!, this.here) < 85) this.ask.got = this.ask.need; else this.ui.shout('', fillPronouns('Closer! Honk when you reach {him}', this.guest.pal.gender), '#fff', 1.2);
    });
    this.onNearMiss(() => this.stunt('miss'));
    this.s.on('vehicle:land', (e) => { if (e.vehicle === this.car && e.airTime > 0.35) this.stunt('air', 1.5); });
    const scared = (x: number, z: number, hard: boolean) => {
      if (this.phase !== 'drive' || Math.abs(this.car.speed) < 6 || dist([x, z], this.here) > 15) return;
      if (hard) { this.mood.add(-0.08); this.talk.cut(COMMON.startle); }
      else if (this.talk.react('startle', COMMON.startle, 25, 2)) this.mood.add(-0.02);
    };
    this.s.on('ped:react', (e) => { if (e.reaction === 'startle' || e.reaction === 'panic') scared(e.x, e.z, false); });
    this.s.on('ped:hit', (e) => { if (e.byPlayer && this.driving && e.cause !== 'punch') scared(e.x, e.z, true); });
    if (this.rider && !this.s.retried) this.wait = 0.35; else { this.rider?.sit(this.car); this.aboard(); }
  }
  override idlePress() {
    if (this.phase === 'drive' && this.near) { if (Math.abs(this.car.speed) < 10) this.hold(); else this.refuse('Slow down for the photo'); }
    else if (this.phase === 'drive') this.refuse('Only one sight left');
    else if (this.phase === 'look' && this.snapped) this.wait = 99;
  }
  override returned() { this.cue('back', 30, 1); }

  private mark(v: Visit) {
    v.off?.(); v.off = undefined;
    if (v.seen || v === this.goal) return;
    v.off = this.s.marker({ id: `${SCENIC}:${v.site.id}`, at: v.stop.at, kind: 'sight', icon: 'target', label: v.site.name, color: '#8fe3c8' });
  }
  private closest(byRoad = true) {
    const road = byRoad ? this.s.sites.graph('legal').reachFrom(this.here, 2500) : undefined;
    const cost = (v: Visit) => {
      const d = dist(this.here, v.stop.at), way = Math.min(road?.(v.stop.at) ?? d * 1.3, d * 3 + 300);
      return way + (byRoad && recent.has(v.site.id) ? 350 : 0) + this.visits.indexOf(v) * 20 + (relative(this.here, this.car.yaw, v.stop.at)[0] < 0 ? 150 : 0) + (!this.asked && way < 280 ? 280 - way + 60 : 0) + Math.max(0, way - 650) * 0.5;
    };
    return this.remaining.map((v) => ({ v, k: cost(v) })).sort((a, b) => a.k - b.k)[0]?.v ?? this.goal;
  }
  private aimFor(v: Visit) { const old = this.goal; this.goal = v; this.target = v.stop.at; this.mark(old); this.mark(v); this.refresh(); }
  private cycle() {
    const o = this.visits.filter((v) => !v.seen), i = o.indexOf(this.goal);
    this.chosen = true; this.aimFor(o[(i + 1) % o.length]);
    this.sound('waypoint', 0.6); this.s.ctx.input.rumble?.(0.12, 50);
    this.ui.shout('', `Heading for ${this.goal.site.name}`, '#fff', 1.4);
    if (this.ask && (this.ask.kind === 'grab' || this.ask.kind === 'honk')) this.drop();
  }
  private get taste() { return this.guest.thrill ? `${this.guest.name} loves thrills` : `${this.guest.name} likes it smooth`; }

  private aboard() {
    if (this.phase !== 'board') return;
    this.sound('car_door', 0.8);
    this.phase = 'drive'; this.aimFor(this.goal); this.head = this.car.yaw;
    this.s.step.text = this.visits.length > this.need ? `Snap any ${this.need} sights` : `Snap ${this.need} sights`;
    if (!this.s.retried) this.ui.shout('', this.guest.thrill ? `${this.taste}: speed, shortcuts, near misses` : `${this.taste}: easy on the corners`, '#fff', 3.5);
    this.talk.must(this.talk.fill(this.guest.first, '{TO}', spoken(this.goal.site.name)));
  }

  private stunt(c: Cue, size = 1) {
    if (this.phase !== 'drive' || this.ouch || this.rest > 0) return;
    const kind = this.ask?.kind;
    if (!this.guest.thrill && ((c === 'fast' && kind === 'brisk') || ((c === 'drift' || c === 'fast') && kind === 'swing'))) return;
    this.rest = 10;
    this.mood.stunt(size);
    if (this.guest.thrill) this.feelGood(FEATS[c] ?? '', `${this.guest.name} loved that`, GOOD, 'checkpoint', 0.6);
    if (this.cue(c, 18, 2) && !this.guest.thrill) this.ui.shout('', `${this.guest.name} didn’t love that`, '#fff', 1.5);
  }

  tick(dt: number) {
    if (this.phase === 'board') {
      this.s.hold(this.car);
      const f = this.rider!;
      if ((this.wait -= dt) > 0) return;
      keepPost(f, this.car, (q) => this.s.sites.blocked(q, 0.3));
      if (usher(f, this.car, this.s.ctx.input.held('forward'), () => this.sound('car_door_open', 0.6))) this.takeAboard(f);
      if (f.settled(this.car, dt)) this.aboard();
      return;
    }
    if (this.phase === 'look') { this.gaze(dt); return; }
    if (this.phase !== 'drive') return;
    const v = this.car, sp = Math.abs(v.speed), p = this.here, drift = v.handling?.drift ?? 0;
    const turned = wrapAngle(v.yaw - this.head); this.head = v.yaw;
    this.rest -= dt;
    const asked = !this.guest.thrill && (this.ask?.kind === 'swing' || this.ask?.kind === 'brisk');
    if (this.mood.feel(dt, asked ? Math.min(sp, 30) : sp, asked ? 0 : this.load, this.offroad, asked ? 0 : drift)) this.stunt(drift > 0.5 || this.load > 1 ? 'drift' : this.offroad ? 'shortcut' : 'fast');
    const was = this.near;
    this.near = this.remaining.find((q) => dist(q.stop.at, p) < (q === was ? REACH + 5 : REACH)) ?? null;
    if (this.near !== was) {
      if (this.near) { this.talk.cut(this.guest.cues.arrive); this.sound('objective', 0.6); this.s.ctx.input.rumble?.(0.2, 90); }
      this.refresh();
    }
    if (this.buffered(this.canLook)) { this.look(); return; }
    if ((this.pickT -= dt) <= 0) {
      this.pickT = 2;
      if (!this.chosen && !this.near) { const c = this.closest(false); if (c !== this.goal && dist(p, c.stop.at) + 300 < dist(p, this.goal.stop.at)) this.aimFor(c); }
      this.leaving = this.leaving.filter((f) => { if (dist(f.p, p) < 160) return true; f.remove(); this.people = this.people.filter((q) => q !== f); return false; });
      if (!this.ask && !this.near) this.scenery(p);
    }
    if ((this.lookT -= dt) <= 0) { this.lookT = 0.1; if (sp > 13 && this.rest <= 0) this.passes(p, sp); }
    this.still = sp < 0.8 && !this.near && !this.ask ? this.still + dt : 0;
    if (this.still > 12 && this.cue('idle', 40, 2)) this.still = 0;
    this.wish(dt, sp, turned);
    if (this.lull && !this.ask && !this.near && sp > 3 && this.remaining.every((q) => dist(q.stop.at, p) > 70)) this.talk.idle(this.chatter);
  }

  private passes(p: XZ, sp: number) {
    const v = this.car;
    for (const o of this.S.vehicles.near(p[0], p[1], 10)) {
      if (o === v || Math.abs(o.speed) < 3 || (this.brushed.get(o) ?? -99) > this.s.elapsed - 20) continue;
      const [f, r] = relative(p, v.yaw, xz(o)), c = Math.cos(o.yaw - v.yaw);
      if (Math.abs(c) < 0.8 || sp - o.speed * c < 9 || Math.abs(f) > (v.size.z + o.size.z) / 2) continue;
      const gap = Math.abs(r) - (v.size.x + o.size.x) / 2;
      if (gap > 0.05 && gap < (this.guest.thrill ? 1.5 : 1.1)) { this.brushed.set(o, this.s.elapsed); this.stunt('miss'); return; }
    }
  }

  private scenery(p: XZ) {
    if (!this.talk.quiet) return;
    const t = this.talk, env = this.S.env, S = this.S;
    const i = this.roadside.findIndex((r) => dist(r.at, p) < 110 && relative(p, this.car.yaw, r.at)[0] > -30);
    if (i >= 0 && t.react('roadside', this.roadside[i].say, 25, 3)) { this.roadside.splice(i, 1); return; }
    if (this.s.elapsed < 14) return;
    if ((env?.weather === 'rain' || env?.weather === 'storm') && t.react('rain', COMMON.rain, 99, 1)) return;
    if (env?.weather === 'snow' && t.react('snow', COMMON.snow, 99, 1)) return;
    if ((env?.night ?? 0) > 0.6 && t.react('night', COMMON.night, 99, 1)) return;
    if (S.pedestrians?.classChange && t.react('classes', COMMON.classChange, 99, 1)) return;
    if (S.vehicles.near(p[0], p[1], 22).some((o) => o.kind === 'bus' && relative(p, this.car.yaw, xz(o))[0] > 0)) t.react('bus', COMMON.bus, 90, 1);
  }
  override crashed(force: number) {
    if (this.phase !== 'drive' || this.ouch || force < 3) return;
    const hurt = this.mood.crash(force);
    if (!hurt && this.s.elapsed < 15) return;
    this.ouch = true; this.bruised = 2; this.rest = 3;
    if (!hurt) { if (this.guest.thrill) this.cue('bump', 20, 2); return; }
    if (this.ask && ['cruise', 'brisk'].includes(this.ask.kind)) this.ask.got = 0;
    this.ui.shout('Oof!', `${this.guest.name} felt that`, BAD, 1.2);
    this.cue(force > 8 ? 'crash' : 'bump', 8, 3);
  }
  private bruised = 0;

  private wish(dt: number, sp: number, turned: number) {
    if (this.ouch && (this.bruised -= dt) <= 0) this.ouch = false;
    const a = this.ask;
    if (!a) {
      if (this.near || sp < 5 || this.asked > this.need || (this.wishIn -= dt) > 0) return;
      if (dist(this.here, this.goal.stop.at) < 95) { this.wishIn = 3; return; }
      if (!this.talk.quiet) return;
      this.makeWish();
      return;
    }
    a.t += sp < 3 && a.kind !== 'tune' ? dt * 0.3 : dt;
    const good = (on: boolean) => { if (on) a.got += dt; };
    switch (a.kind) {
      case 'tune':

        if (this.pressed < 0) { if (this.s.ctx.input.pressed('radio') || (this.S.audio?.station ?? null) !== this.tuned) this.pressed = 0; }
        else if ((this.pressed += dt) > 0.1) { this.S.audio?.setStation(this.guest.station); a.got = a.need; }
        break;
      case 'cruise': good(sp > 4 && sp < CRUISE); break;
      case 'brisk': good(sp > BRISK); break;
      case 'swing': if (this.corners.feed(dt, turned, sp)) { a.got++; if (a.got < a.need) { this.sound('collect', 0.7); this.ui.shout('', `Corner ${a.got} of ${a.need}`, GOOD, 1); this.refresh(); } } break;
      case 'grab': this.gather(a, dt); break;
      case 'honk': { const d = dist(this.here, a.spot!); if (d < 30) this.seenFriend = true; else if (this.seenFriend && d > 75) a.left = 0; break; }
      default: { const never: never = a.kind; void never; }
    }
    if (a.got >= a.need) {
      this.granted++; this.mood.add(0.1);
      this.feelGood('Wish granted', `+$${this.tip} tip`, GOOD, 'coins');
      this.talk.cut(this.guest.wishes[a.kind].thanks);
      a.friend?.play('cheer');
      if (a.friend) this.pop(a.friend.p, GOOD);
      this.endWish();
    } else if (a.t > a.left) { this.cue('lost', 10, 3); this.endWish(); }
  }
  get tip() { return Math.max(3, Math.round(this.s.plan.reward * 0.06)); }

  private gather(a: Ask, dt: number) {
    const p = this.here;
    let ahead = 0;
    for (let i = 0; i < a.items.length; i++) {
      const k = a.items[i];
      if (k.taken) continue;
      if (touches(p, this.car.yaw, this.box, k.p, 1.6)) {
        k.taken = true; a.got++;
        this.pop(k.p, WARN); this.fx('confetti', k.p, 1.2, 14, 0.7);
        this.sound('collect', 0.8, undefined, 1 + a.got * 0.12); this.s.ctx.input.rumble?.(0.2, 70);
        a.offs[i]?.(); this.refresh();
        if (a.got < a.need) this.ui.shout('', `${a.got} of ${a.need}`, WARN, 1);
      } else if (relative(p, this.car.yaw, k.p)[0] > -25 && dist(p, k.p) < 400) ahead++;
    }
    a.passed = a.got + ahead < a.need && a.t > 4 ? a.passed + dt : 0;
    if (a.passed > 2) a.left = 0;
    this.hover(a);
  }
  private batch?: ReturnType<typeof many>;
  private hover(a: Ask) {
    const b = this.batch!, p = this.here, t = this.s.ctx.time;
    let n = 0;
    for (let i = 0; i < a.items.length; i++) {
      const k = a.items[i];
      if (k.taken) continue;
      const grow = 1.3 + clamp(dist(p, k.p) / 90) * 1.3;
      floatAt(b, n++, k.p[0], k.y + grow * 0.5 + Math.sin(t * 3 + i) * 0.2, k.p[1], kit.yawTo(p, k.p) + Math.sin(t * 2.5 + i) * 0.5, grow);
    }
    b.count = n; b.visible = n > 0;
  }

  private makeWish() {
    const way = this.wayAhead();
    for (const kind of [...this.wishes]) {
      const a: Ask = { kind, t: 0, got: 0, ...WISH[kind], offs: [], items: [], passed: 0 };
      if (!this.stage(a, way)) continue;
      this.wishes.splice(this.wishes.indexOf(kind), 1);
      this.tuned = this.S.audio?.station ?? null; this.pressed = -1;
      this.ask = a; this.asked++;
      this.sound('message', 0.7); this.s.ctx.input.rumble?.(0.15, 70);
      this.talk.must(this.guest.wishes[kind].ask);
      this.refresh();
      return;
    }
    this.wishIn = 3;
  }
  private wayAhead(): Path | null {
    let route: XZ[] = [];
    try { route = this.S.world?.route(this.here, this.goal.stop.at, 'drive') ?? []; } catch { return null; }
    const pts = [this.here, ...route, this.goal.stop.at].filter((q, i, all) => !i || dist(q, all[i - 1]) > 1);
    return pts.length > 1 ? new Path(pts.map((at) => ({ at, width: 9 }))) : null;
  }
  private stage(a: Ask, way: Path | null): boolean {
    const L = way?.length ?? 0;
    switch (a.kind) {
      case 'tune': return L > 90 && !!this.S.audio?.ready && !this.onAir;
      case 'cruise': return L > 140;
      case 'brisk': return L > 220;
      case 'swing': {
        if (!way || L < 160) return false;
        a.need = Math.min(2, findTurns(way).filter((t) => t.s > 20 && t.s < Math.min(L - 25, 500)).length);
        this.corners = new Corners();
        return a.need > 0;
      }
      case 'grab': {
        if (!way || L < 150) return false;
        const turns = findTurns(way), spots: XZ[] = [], short = L < 280;
        for (let s = short ? 50 : 70; s < Math.min(L - 35, 320) && spots.length < 4; s += 5) {
          if (turns.some((t) => Math.abs(t.s - s) < 12) || (spots.length && dist(spots[spots.length - 1], way.sample(s).at) < (short ? 24 : 32))) continue;
          const q = way.sample(s), h = streetUnder(this.s.sites, q.at, q.dx, q.dz, 3);
          if (!h) continue;
          const off = (h.road.oneway ? 0 : Math.min(laneOffset(h.road), 2.2)) + (spots.length % 2 ? 1 : -0.9);
          spots.push([q.at[0] - q.dz * off, q.at[1] + q.dx * off]);
        }
        if (spots.length < 3) return false;
        if (!this.batch) { const b = (this.batch = many(this.guest.haul.shape, 4, false)); this.root.add(b); this.s.cleanup(() => b.dispose()); }
        a.items = spots.map((p, i) => {
          a.offs.push(this.s.marker({ id: `${SCENIC}:grab${i}`, at: p, kind: 'target', icon: 'target', label: this.guest.haul.goal, color: WARN }));
          return { p, y: this.ground(p[0], p[1]) + 2.4, taken: false };
        });
        this.hover(a);
        return true;
      }
      case 'honk': {
        const spot = way && this.friendSpot(way);
        if (!spot) return false;
        a.spot = spot; this.seenFriend = false;
        const pal = this.guest.pal, plain = dressed(this.s.ctx, kit.student(this.rng, { gender: pal.gender, role: pal.role }));
        a.friend = this.person(castLook(this.s.ctx.services.characters, pal, plain), spot, kit.yawTo(spot, this.here), 'wave', pal.name);
        a.offs.push(this.s.marker({ id: `${SCENIC}:friend`, at: spot, kind: 'person', icon: 'target', label: `${this.guest.name}’s friend`, color: WARN }));
        return true;
      }
      default: { const never: never = a.kind; void never; return false; }
    }
  }
  private friendSpot(way: Path): XZ | null {
    for (let s = Math.min(110, way.length * 0.55); s > 60 && s < Math.min(240, way.length - 35); s += 15) {
      const q = way.sample(s), h = streetUnder(this.s.sites, q.at, q.dx, q.dz, 4);
      if (h) for (const e of [2.5, 4]) {
        const o = h.road.width / 2 + e, c: XZ = [q.at[0] - q.dz * o, q.at[1] + q.dx * o];
        if (!this.s.sites.blocked(c, 0.8) && !this.s.sites.onRoadway(c)) return c;
      }
    }
    return null;
  }
  private endWish() {
    const a = this.ask; this.ask = null; this.wishIn = 10; this.refresh();
    if (!a) return;
    for (const off of a.offs) off();
    if (this.batch) this.batch.visible = false;
    const f = a.friend;
    if (f) { this.leaving.push(f); f.walk(this.s.sites.nearby(f.p, 15, 30)); }
  }
  private drop() { if (this.ask) { this.asked--; this.wishes.unshift(this.ask.kind); this.endWish(); this.wishIn = 5; } }

  private look() {
    const v = this.near;
    if (!v) return;
    this.drop();
    this.phase = 'look'; this.looking = v; this.near = null; this.wait = 0; this.snapped = false; this.target = null;
    this.ui.viewfinder(true); this.sound('handbrake', 0.6);
    this.frameSight(v);
    this.refresh();
  }
  private frameSight(v: Visit) {
    const P = this.S.player, ctx = this.s.ctx, sites = this.s.sites, b = v.site.buildingId ? sites.geo.buildings.get(v.site.buildingId) : undefined;
    const here = this.here, far = dist(here, v.view), yaw = kit.yawTo(here, v.view);
    const trees = b && P.cameraShot && far <= 75 ? (this.S.nature?.treesNear((here[0] + v.view[0]) / 2, (here[1] + v.view[1]) / 2, far / 2 + 5) ?? []).filter((t) => {
      const [f, r] = relative(here, yaw, [t.x, t.z]);
      return t.height > 5 && f > 0 && f < far && Math.abs(r) < t.radius + 2;
    }).length : 0;
    if (b && P.cameraShot && (far > 75 || trees > 1)) {
      const q = sites.viewpoint(v.site), c = v.site.center, H = clamp(b.height || 10, 5, 40), to = kit.yawTo(q, c), t0 = ctx.time;
      const pose = { from: { x: q[0], y: this.ground(q[0], q[1]) + clamp(H * 0.4, 3.5, 10), z: q[1] }, at: { x: c[0], y: ctx.geo.height(c[0], c[1]) + H * 0.62, z: c[1] }, fov: H < 9 ? 44 : 60 };
      const jump = dist(q, here) > 40;
      this.shot = jump ? 0 : 0.6;
      P.cameraShot(() => { const p = local(q, to, Math.min(6, ctx.time - t0) * 0.7); pose.from.x = p[0]; pose.from.z = p[1]; return pose; }, { blend: jump ? 0 : 0.7, seconds: 8 });
      if (jump) this.ui.flash();
      return;
    }
    P.focusCamera?.({ x: v.view[0], y: this.ground(v.view[0], v.view[1]) + v.height, z: v.view[1] }, { seconds: 4, distance: 8 });
  }
  private shot = -1;
  private unframe() {
    if (this.shot >= 0) { this.S.player.cameraShot?.(null, { blend: this.shot }); this.shot = -1; }
    this.S.player.focusCamera?.(null);
  }
  private tale(v: Visit): { lore?: Lore; say?: string } {
    const lore = this.lore, own = lore ? lore.about(v.site).filter((l) => !l.shop && !this.told.includes(l.id)) : [];
    for (const q of SIGHTS) { const l = own.find((o) => q.lore.test(o.text)); if (l) return { lore: l, say: q.say }; }
    const named = NAMED[v.site.name], n = named && lore?.all.find((l) => named.lore.test(l.text));
    if (n && !this.told.includes(n.id)) return { lore: n, say: named.say };
    const l = own.find((o) => LEGIBLE.test(o.group) && inHours(o.hours, this.s.hour));
    const fact = this.authored ? '' : l ? gist(l.text) : v.site.fact ? gist(v.site.fact) : '';
    return { lore: l, say: fact && fact.length <= 115 ? fact : undefined };
  }
  private gaze(dt: number) {
    const v = this.looking!;
    if (Math.abs(this.car.speed) < 0.6) this.s.hold(this.car); else this.creep(0, dt);
    this.wait += dt;
    if (!this.snapped && this.wait > 1.2) {
      this.snapped = true; v.seen = true; recent.add(v.site.id); this.mark(v);
      this.ui.flash(); this.sound('shutter'); this.sound('discover', 0.5); this.s.ctx.input.rumble?.(0.3, 90);
      this.mood.add(0.04);
      this.ui.shout(v.site.name, `${this.count} of ${this.need} sights`, '#fff', 2);
      const { lore, say } = this.tale(v);
      if (lore) { this.told.push(lore.id); this.s.step.lore = [...this.told]; }
      this.informed = !!say;
      if (say || this.count < this.need) this.talk.cut(say ?? this.guest.cues.after);
      this.refresh();
    }
    const skip = this.snapped && this.wait > 1.7 && this.s.ctx.input.pressed('forward');
    if (this.wait < (this.count >= this.need ? 4.2 : 2.7) && !skip) return;
    this.unframe(); this.ui.viewfinder(false);
    if (this.count >= this.need) {
      this.phase = 'done'; this.drop();
      this.finish(grade(tourScore(this.mood.value, this.granted, this.asked), ...TOUR_MEDALS), `${this.count} sights · ${this.guest.name} is ${this.mood.word.toLowerCase()}`, [this.guest.name, this.talk.pick(this.mood.value > 0.5 ? this.guest.bye : this.guest.sour)], 0.2);
      this.s.bonus += this.granted * this.tip;
      this.final = v.site.at;
      this.advance = true;
      return;
    }
    this.phase = 'drive'; this.chosen = false; this.head = this.car.yaw; this.rest = 2;
    this.wishIn = Math.min(this.wishIn, 6);
    this.aimFor(this.closest());
    if (!this.informed || this.count % 2) this.talk.must(this.talk.fill(this.guest.next, '{TO}', spoken(this.goal.site.name)));
  }
  private final?: XZ; private tuned: string | null = null; private pressed = -1; private informed = false;

  private goalText(a: Ask) {
    switch (a.kind) {
      case 'tune': return `{R} Tune to ${this.station?.name ?? this.guest.genre}`;
      case 'honk': return `{H} Honk for ${fillPronouns('{his}', this.guest.look.gender)} friend · ${this.ui.far(dist(this.here, a.spot!))}`;
      case 'grab': return `${this.guest.haul.goal} · ${a.got}/${a.need}`;
      case 'swing': return a.need > 1 ? `Swing round corners · ${a.got}/${a.need}` : 'Swing round a corner';
      case 'cruise': case 'brisk': return `${a.kind === 'cruise' ? `Cruise under ${this.ui.speed(CRUISE)}` : `Speed over ${this.ui.speed(BRISK)}`} · ${Math.ceil(a.need - a.got)}s`;
      default: { const never: never = a.kind; return never; }
    }
  }

  show() {
    const g = this.guest.name;
    this.ui.title(this.phase === 'board' ? g : `${g} · ${this.mood.word}`, `${this.count}/${this.need}`);
    this.s.step.progress = this.phase === 'board' ? undefined : `${this.count}/${this.need}`;
    this.ui.bar(0, this.mood.value);
    const rest = this.remaining.filter((v) => v !== this.goal).sort((m, n) => dist(m.stop.at, this.here) - dist(n.stop.at, this.here));
    const list = (this.goal.seen ? rest : [this.goal, ...rest]).slice(0, 3).map((v) => ({ text: v.site.name, right: this.ui.far(Math.round(dist(this.here, v.stop.at) / 10) * 10), state: v === this.goal ? 'on' as const : '' as const }));
    this.ui.rows(this.phase === 'look' || this.phase === 'done' ? [] : list);
    const idle = `${this.taste}${!this.count && this.remaining.length > 1 ? ' · {E} Next sight' : this.granted ? ` · +$${this.granted * this.tip} tips` : ''}`;
    this.ui.say(this.phase === 'board' ? 'Hopping in…' : this.near ? 'Slow down for a photo' : this.phase === 'look' ? (this.snapped ? '{E} Carry on' : 'Say cheese…') : idle, this.ask ? this.goalText(this.ask) : '');
  }

  override paint(fx: Markers) {
    if (this.phase === 'board' && this.rider) fx.cue(this.rider.p[0], this.rider.p[1], this.s.color, this.s.icon);
    if (this.phase !== 'drive') return;
    for (const v of this.visits) if (!v.seen && (v === this.goal || dist(v.stop.at, this.here) < 400)) fx.beacon(v.stop.at[0], v.stop.at[1], v === this.goal ? 6 : 4.5, v === this.goal ? this.s.color : '#bfeee0', 'photo');
    if (this.ask?.spot) fx.cue(this.ask.spot[0], this.ask.spot[1], WARN, this.s.icon);
    if (this.ask) for (const k of this.ask.items) if (!k.taken) fx.beacon(k.p[0], k.p[1], 2.4, WARN, 'collectibles', Math.abs(k.p[0] - this.car.position.x) + Math.abs(k.p[1] - this.car.position.z) > 50);
  }
  override close(won: boolean) {
    this.unframe();
    this.seeOff(this.rider, won, this.final && dist(this.final, this.here) < 120 ? this.final : undefined);
    for (const f of [...this.people]) this.seeOff(f, false);
  }
}

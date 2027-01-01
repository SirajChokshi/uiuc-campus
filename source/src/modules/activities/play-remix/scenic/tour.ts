import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, Path } from '../../graph.ts';
import type { Almanac } from '../../lore.ts';
import { grade } from '../../missions/career.ts';
import { driveFrom } from '../../njobs/oneway.ts';
import type { Session } from '../../packs.ts';
import { clamp, local, pullUp, relative, shuffled, short, xz, type PullUp, type Rng } from '../../packs/roadtrips/routes.ts';
import { Mood } from '../../packs/roadtrips/rules.ts';
import { SCENIC, Scenic, type Sight } from '../../packs/roadtrips/scenic.ts';
import type { Person } from '../../packs/roadtrips/trip.ts';
import { BAD, type Row } from '../../packs/roadtrips/ui.ts';
import { kit } from '../../plan.ts';
import { attach, worldOf, type Folk, type TripWorld } from '../../play-world/trips/cast.ts';
import { canAppear, castFor, friendSpot, scenicWorld, unused } from '../../play-world/trips/scenic.ts';
import type { Detour, Hint, Place, Reaction, Rider, Stop, Surprise, SurpriseDef, Tag, Tour } from './api.ts';
import { inner, mouthOf, type Inner, type Visit } from './bridge.ts';
import { flavorOf } from './cast.ts';
import { Cycle, Fit } from './guide.ts';
import { greedy, Ledger, MEDALS, outingScore, roadWays, sane, spoken, type Beat, type Outing, type Way } from './plan.ts';
import { Fresh, trimTop } from '../../play-fix/roadtrips/outing.ts';
import { notice } from '../../play-patience/patience.ts';
import type { Cue } from '../../packs/roadtrips/voices.ts';
import { Nerves, type Felt2 } from './nerves.ts';
import { Errand, titleOf } from './purpose.ts';
import { Chores, CUES, Routes } from './warm.ts';
import { keepLook } from '../persona.ts';
import { keeps, keptFolk, tripLook } from '../trip-cast.ts';
import { castOuting } from './people.ts';

const SEP = '\u0001';
export const lately = new Set<string>();

export class Drive extends Scenic implements Tour {
  readonly outing: Outing;
  readonly dice: Rng;
  readonly big: boolean;
  readonly riders: Rider[];
  readonly stops: Stop[];
  readonly done: Stop[] = [];
  readonly ledger = new Ledger();
  readonly live: Surprise[] = [];
  readonly happened: string[] = [];
  errand!: Errand;
  clock = 0;
  via: Detour | null = null;
  private base: Inner;
  private beats: Beat[];
  private defs: readonly SurpriseDef[];
  private leg = 0;
  private tips = 0;
  roads: Way;
  private from: XZ | null = null;
  private reach: ((p: XZ) => number) | null = null;
  private asking: Surprise | null = null;
  private tagged = new Map<Stop, string>();
  private tagT = 0;
  private forced: boolean;
  private ended = false;
  private led = new Set<Detour>();
  spare: Sight[] = [];

  constructor(s: Session, car: Vehicle, o: Outing, home: PullUp, lore: Almanac | undefined, rng: Rng, big: boolean, defs: readonly SurpriseDef[], forced = false) {
    castOuting(o);
    if (!worldOf(s)) attach(s, scenicWorld(s.ctx, s, o, home, { at: xz(car), yaw: car.yaw }));
    super(s, car, o.sights, o.need, o.guest, home, lore, rng);
    this.world = worldOf(s)!;
    this.outing = o; this.dice = rng; this.big = big; this.defs = defs; this.forced = forced;
    this.beats = o.beats.map((b) => ({ ...b }));
    this.base = inner(this);
    this.roads = roadWays(s.sites);
    this.stops = (this.visits as Visit[]).map((v, i) => Object.assign(v, { shut: false, name: spoken(v.site.name), flavor: flavorOf(v.site.name), fan: o.fans[i], held: false }));
    const b = this.base;

    const m = mouthOf(this.talk), mouth = m.mouth;
    const fresh = new Fresh([...b.chatter, ...(o.partner ? o.partner.chat.map((l) => `${o.partner!.name}${SEP}${l}`) : [])]);
    b.chatter = fresh.lines;
    m.mouth = { hush: () => mouth.hush(), say: (who, text) => { fresh.heard(text); const i = text.indexOf(SEP); if (i < 0) mouth.say(who, text); else mouth.say(text.slice(0, i), text.slice(i + 1)); } };

    this.riders = [{ guest: o.guest, mood: this.mood, body: b.rider }];
    if (o.partner) {
      const g = o.partner, me = xz(car), first = b.rider?.p ?? this.door();
      const side = clamp(relative(me, car.yaw, first)[1], car.size.x / 2 + 1.2, 3.5);
      const spot = [-1.2, -2.4, 0.4].map((f) => local(me, car.yaw, f, side + 0.3)).find((q) => !s.sites.blocked(q, 0.5));
      const roomy = !car.cabin || car.cabin.seats.length >= 3;
      const look = tripLook(s.ctx, g.look, { role: 'tour guest', name: g.name, gender: g.sex }, g.part);
      const body = b.rider && spot && roomy ? this.person(look, spot, kit.yawTo(spot, me), 'wave') : null;
      this.riders.push({ guest: g, mood: new Mood(g.thrill), body });
      s.gauges?.gauges.splice(0, 1, { name: o.guest.name, value: 0.55 }, { name: g.name, value: 0.55 });
    }
    this.world.set.data.cast = 9; unused(this.world);
    this.nerves = this.riders.map((r) => new Nerves(r.guest, r.mood, rng));

    const star = this.stops[o.star] ?? null;
    if (star) star.held = true;
    const run = o.purpose.shape === 'rush' ? greedy(home.at, this.stops.map((q) => q.stop.at), o.need, (a, b) => this.way(b, a)) : 0;
    this.errand = new Errand(this, o.purpose, o.quota, star, Math.round((run * 1.25) / 9 + o.need * 10 + 15 + this.beats.length * 20));
    this.live.push(this.errand);
    b.wishes = b.wishes.filter((w) => w !== 'cruise' && w !== 'brisk').slice(0, 2);

    const stunt = b.stunt.bind(this), cue = b.cue.bind(this);
    Object.defineProperty(this, 'remaining', { get: () => this.unvisited });
    Object.assign(this, {
      mark: (v: Stop) => this.pin(v),
      closest: () => this.suggest(),
      aimFor: (v: Stop) => this.point(v),
      cycle: () => this.next(),
      aboard: () => this.setOff(),
      stunt: (c: string, size = 1) => { if (!this.guest.thrill) { this.rattle(c as Cue, size); return; } const was = this.mood.value; stunt(c, size); if (this.mood.value !== was) for (const q of this.active) q.stunt?.(size); },
      cue: (c: string, rest?: number, max?: number) => (c === 'horn' && this.honked) || cue(c, rest, max),
      friendSpot: (way: Path) => friendSpot(this.world, s.sites, way),
    });
  }
  readonly world: TripWorld;
  override person(plain: Appearance, p: XZ, yaw: number, anim: Anim = 'idle', name?: string): Person | null {
    const tw = worldOf(this.s)!, n = (tw.set.data.cast = (tw.set.data.cast ?? 0) + 1) - 1, C = this.S.characters;
    const id = ((tw.set.data.guests ?? []) as string[])[n], g = id ? (n === 0 ? this.guest : this.outing?.partner ?? this.guest) : null;
    const look = g ? tripLook(this.s.ctx, g.look, { role: 'tour guest', name: g.name, gender: g.sex }, g.part) : (plain.role ? keepLook(plain, { role: plain.role, name }, C) : tripLook(this.s.ctx, { seed: plain.seed, outfit: 'student' }, { role: 'friend', name, gender: this.guest.friend }));
    const ok = (q: Folk | null | undefined) => keeps(q, look, g?.name ?? name, C);
    if (id) ok(tw.set?.get?.<Folk>(id));
    const m = keptFolk(tw, () => castFor(tw, n, look, p, yaw, anim, !!this.s.retried), ok);
    m?.join(this);
    return m?.f ?? null;
  }
  override sweep(p: XZ, r: number) { const tw = worldOf(this.s); if (tw && dist(p, tw.set.data.start) > 10) tw.clear({ parked: true }, { at: p, r }); }
  override seeOff(f: Person | null, won: boolean, away?: XZ) {
    if (!f || f.gone) return;
    this.people = this.people.filter((q) => q !== f);
    if (this.riders?.some((r) => r.body === f)) this.world.part(f, { won, to: away, wait: won ? 2 : 1.2 });
  }
  private honked = false;
  readonly nerves: Nerves[];
  private griped = -99;

  private gripe(felt: (Felt2 | null)[], pressing: boolean) {
    let i = -1;
    felt.forEach((f, k) => { if (f?.line && (i < 0 || f.strain > felt[i]!.strain)) i = k; });
    const f = felt[i];
    if (!f || (!pressing && this.clock - this.griped < 10)) return;
    this.griped = this.clock;
    const who = this.riders[i].guest.name;
    if (pressing) this.say(f.line, who, true); else this.talk.react('gripe', [i ? `${who}${SEP}${f.line}` : f.line], 10, 99);
  }
  private rattle(c: Cue, size: number) {
    const b = this.base;
    if (this.phase !== 'drive' || b.ouch || b.rest > 0) return;
    b.rest = 10;
    const f = this.nerves[0].stunt(c, size, this.clock);
    if (f.mood !== 'easy') this.gripe([f], false); else b.cue(c, 18, 2);
    for (const q of this.active) q.stunt?.(size);
  }
  private fright(x: number, z: number, speed: number, hit: boolean, panic: boolean) {
    if (this.phase !== 'drive' || speed < (hit ? 3 : 6)) return;
    const seen = hit ? 1 : notice(this.car.position, this.car.yaw, { x, z }, panic ? 0.6 : 0.4, 20);
    this.gripe(this.nerves.map((n) => n.fright(speed, hit, panic, seen, this.clock)), hit);
  }
  private get active() { return this.live.filter((q) => !q.over); }

  get trip() { return this; }
  get unvisited() { return this.stops.filter((v) => !v.seen && !v.shut); }
  get left() { return Math.max(0, this.need - this.done.length); }
  get heading() { return this.goal as Stop; }
  get at() { return this.near as Stop | null; }
  get crowded() { return this.live.some((q) => !q.over && q.busy && q !== this.asking); }

  way(to: XZ, from?: XZ) {
    if (from) return this.roads(from, to);
    const p = this.here;
    if (!this.from || !this.reach || dist(this.from, p) > 80) {
      const by = this.stops.find((s) => dist(s.stop.at, p) < 40)?.stop.at;
      this.from = by ?? p;
      this.reach = by ? (q) => this.roads(by, q) : driveFrom(this.s.sites.graph('legal'), p, 2200);
    }
    return sane(this.from, to, this.reach(to));
  }
  private routes = new Routes<Path | null>((a, b) => this.find(a, b));
  private anchor: XZ | null = null;
  route(from: XZ, to: XZ) {
    if (dist(from, this.here) < 1) {
      if (!this.anchor || dist(this.anchor, from) > 30) this.anchor = from;
      from = this.anchor;
    }
    return this.routes.get(from, to);
  }
  private chores = new Chores();
  private readied: Beat | null = null;
  private waited = 0;
  private stock() {
    for (const a of this.stops) this.chores.add(() => { for (const b of this.stops) if (a !== b) this.roads(a.stop.at, b.stop.at); });
  }
  private find(from: XZ, to: XZ): Path | null {
    let r: XZ[] | null | undefined;
    try { r = this.S.world?.route(from, to, 'drive'); } catch { r = null; }
    if (!r?.length) r = this.s.sites.graph('legal').route(from, to)?.points.map((q) => q.at);
    if (!r?.length) return null;
    const pts = [from, ...r, to].filter((q, i, a) => !i || dist(q, a[i - 1]) > 1);
    return pts.length > 1 ? new Path(pts.map((at) => ({ at, width: 9 }))) : null;
  }
  wants(s: Stop) { return this.errand.wanted(s); }
  must(s: Stop) { return this.errand.must(s); }
  get pending() { const b = this.beats[0]; return !!b && this.done.length >= b.after && (this.leg < b.delay + 1 || this.introducing); }
  private get introducing() { return !this.forced && !this.done.length && this.leg < 14 && !this.talk.quiet; }
  claimed(s: Stop) { return s.held || this.live.some((q) => !q.over && q.kind !== 'purpose' && q.kind !== 'pair' && !!q.tag?.(s)); }
  pick(min: number, max: number, o: { not?: Stop[]; prefer?: (s: Stop) => number } = {}) {
    const free = this.unvisited.filter((s) => !this.claimed(s) && s !== this.near && !o.not?.includes(s));
    const k = (s: Stop) => { const d = this.way(s.stop.at); return (d < min ? (min - d) * 2 : d > max ? (d - max) * 2 : 0) + this.dice() * 150 - (o.prefer?.(s) ?? 0); };
    return free.map((s) => ({ s, k: k(s) })).sort((a, b) => a.k - b.k)[0]?.s ?? null;
  }
  aside(min: number, max: number, kinds?: RegExp): Place | null {
    const sites = this.s.sites, p = this.here, g = this.goal.stop.at, direct = this.way(g);
    const avoid = this.unvisited.map((s) => s.stop.center);
    const lo = min * 1.3, hi = max * 1.5;
    const fits = (q: XZ, slack: number) => {
      const d = dist(p, q);
      if (d < min * 0.5 || d > max * slack || avoid.some((a) => dist(a, q) < 90)) return false;
      const w = this.way(q);
      return w >= lo / slack && w <= hi * slack;
    };
    const good = (stop: PullUp | null, slack: number): stop is PullUp => !!stop && fits(stop.at, slack) && this.way(stop.at) + dist(stop.at, g) * 1.3 > direct + 80 / slack;
    const shops = sites.shops.filter((q) => q.business.name && q.business.name.length <= 26 && (!kinds || kinds.test(q.kind)) && !/^(bar|clinic|salon|gym)$/.test(q.kind));
    for (const slack of kinds ? [1, 1.25] : [1, 1.4, 2]) {
      for (const q of shuffled(shops.filter((c) => fits(c.at, slack)), this.dice).slice(0, 6)) {
        const stop = this.curb(q.at, 90, avoid);
        if (good(stop, slack)) return { name: q.business.name, stop, kind: q.kind };
      }
    }
    if (kinds) return null;
    for (const q of shuffled(sites.landmarks.filter((l) => fits(l.at, 1.6)), this.dice).slice(0, 6)) {
      const stop = this.curb(q.at, 140, avoid);
      if (good(stop, 1.6)) return { name: spoken(q.name), stop, kind: 'landmark' };
    }
    for (let i = 0; i < 16; i++) {
      const a = this.dice() * Math.PI * 2, r = (min + max) / 2, stop = pullUp(sites, [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r], 150, avoid);
      if (stop && dist(stop.at, p) > min * 0.5) return { name: stop.street ? short(stop.street) : 'the corner', stop, kind: 'street' };
    }
    return null;
  }
  private curbs = new Map<string, PullUp | null>();
  private curb(p: XZ, reach: number, avoid: XZ[]) {
    const k = `${p[0]},${p[1]},${avoid.length}`;
    let c = this.curbs.get(k);
    if (c === undefined) this.curbs.set(k, (c = pullUp(this.s.sites, p, reach, avoid)));
    return c;
  }
  allow(metres: number, slack = 10) { return Math.ceil(metres / 9 + slack); }

  aim(s: Stop) { this.base.chosen = true; this.point(s); }
  lead(d: Detour) { this.led.add(d); this.via = d; this.base.chosen = true; this.target = d.at; this.base.drop(); this.pin(this.goal as Stop); this.refresh(); }
  more(min: number, max: number) {
    const c = shuffled(this.spare.filter((q) => { const d = dist(q.stop.at, this.here); return d >= min && d <= max; }), this.dice)[0];
    if (!c) return null;
    this.spare = this.spare.filter((q) => q !== c);
    const v: Stop = { ...c, seen: false, shut: false, name: spoken(c.site.name), flavor: flavorOf(c.site.name), fan: -1, held: false };
    this.stops.push(v); (this.visits as Visit[]).push(v); this.pin(v);
    return v;
  }
  shut(s: Stop) {
    if (s.seen || s.shut || s.held || this.unvisited.length <= this.left || this.errand.needs(s) || this.base.looking === s && this.phase === 'look') return false;
    s.shut = true; this.pin(s);
    if (this.near === s) this.near = null;
    if (this.goal === s) { const keep = this.via; this.base.chosen = false; this.point(this.suggest()); if (keep) this.lead(keep); }
    return true;
  }
  say(line: string | readonly string[], who?: string, now = false) {
    const text = typeof line === 'string' ? line : this.talk.pick(line);
    if (!text) return;
    const l = who && who !== this.guest.name ? `${who}${SEP}${text}` : text;
    if (now) this.talk.cut(l); else this.talk.must(l);
  }
  fill(line: string | readonly string[], to: string) { return (typeof line === 'string' ? line : this.talk.pick(line)).replaceAll('{TO}', to); }
  announce(big: string, small: string, color = '#f7c04a') {
    this.ui.shout(big, small, color, 3);
    this.sound(color === BAD ? 'error' : 'message', 0.7);
    this.s.ctx.input.rumble?.(0.2, 90);
    this.refresh();
  }
  score(what: string, got: number, weight = 1) { this.ledger.add(what, got, weight); }
  cheer(d: number, rider?: number) { this.riders.forEach((r, i) => { if (rider === undefined || rider === i) r.mood.add(d); }); }
  reward(n: number) { this.tips += n; }
  extra(look: Appearance, p: XZ, anim: 'idle' | 'wave' | 'phone' | 'talk' = 'idle') {
    if (!canAppear(this.world, p, this.here)) return null;
    return this.person(keepLook(look, { role: 'passerby' }, this.S.characters), p, kit.yawTo(p, this.here), anim);
  }
  dismiss(f: Person | null) {
    if (!f || f.gone) return;
    this.people = this.people.filter((q) => q !== f);
    this.world.dismiss(f, { wait: 2, hold: true });
  }
  flag(id: string, at: XZ | (() => XZ), label: string, color: string, kind = 'target') { return this.s.marker({ id: `${SCENIC}:${id}`, at, kind, icon: 'target', label, color }); }

  tagOf(s: Stop): Tag | undefined {
    let out: Tag | undefined, pull = 0, offer = false;
    for (const q of this.live) {
      if (q.over) continue;
      const g = q.tag?.(s);
      if (g) { out = g; pull += g.pull ?? 0; offer ||= !!g.offer; }
    }
    return out && { ...out, pull, offer };
  }
  private pin(v: Stop) {
    const o = v as Stop & Visit;
    o.off?.(); o.off = undefined;
    if (v.seen || v.shut || (v === this.goal && !this.via)) return;
    const g = this.tagOf(v);
    this.tagged.set(v, g ? g.color + (g.label ?? '') : '');
    o.off = this.s.marker({ id: `${SCENIC}:${v.site.id}`, at: v.stop.at, kind: 'sight', icon: 'target', label: g?.label ?? v.site.name, color: g?.color ?? '#b9c7c2' });
  }
  private suggest(): Stop {
    const k = (v: Stop) => { const d = this.way(v.stop.at); const pull = this.tagOf(v)?.pull ?? 0; return d + Math.max(0, d - 700) * 1.5 - (this.done.length || Math.abs(pull) > 600 ? pull : pull * 0.3) + (lately.has(v.site.id) ? 150 : 0) + (relative(this.here, this.car.yaw, v.stop.at)[0] < 0 ? 100 : 0); };
    return this.unvisited.map((v) => ({ v, k: k(v) })).sort((a, b) => a.k - b.k)[0]?.v ?? this.heading;
  }
  private point(v: Stop) {
    const old = this.heading;
    this.via = null; this.goal = v; this.target = v.stop.at;
    this.pin(old); this.pin(v); this.refresh();
  }
  private get detours() { return this.active.flatMap((q) => [q.detour?.(), q.alt?.()].filter((d): d is Detour => !!d)); }
  private order = new Cycle<Stop | Detour>();
  private fit = new Fit();
  private rank(v: Stop, t = this.tagOf(v)) { return dist(this.here, v.stop.at) - (t ? (t.offer ? 5000 : 250) + clamp(t.pull ?? 0, -300, 300) : 0); }
  private next() {
    const list: (Stop | Detour)[] = [...this.detours, ...this.unvisited];
    const n = this.order.next(this.via ?? this.heading, list, (x) => ('site' in x ? this.rank(x) : -6000));
    if ('site' in n) this.aim(n); else this.lead(n);
    this.sound('waypoint', 0.6); this.s.ctx.input.rumble?.(0.12, 50);
    this.ui.shout('', `Heading for ${n.name}`, '#fff', 1.4);
    if (this.ask && (this.ask.kind === 'grab' || this.ask.kind === 'honk')) this.base.drop();
  }

  override start() {
    this.S.audio?.warm?.(CUES);
    this.s.on('vehicle:horn', (e) => {
      if (e.vehicle !== this.car || this.phase !== 'drive') return;
      this.honked = this.active.some((q) => q.horn?.());
    });
    const on = this.s.on;
    this.s.on = (name, fn) => { if (name !== 'ped:react' && name !== 'ped:hit') (on as (n: string, f: unknown) => void).call(this.s, name, fn); };
    try { super.start(); } finally { this.s.on = on; }
    this.s.on('ped:react', (e) => { if (e.reaction === 'startle' || e.reaction === 'panic') this.fright(e.x, e.z, Math.abs(this.car.speed), false, e.reaction === 'panic'); });
    this.s.on('ped:hit', (e) => { if (e.byPlayer && this.driving && e.cause !== 'punch') this.fright(e.x, e.z, Math.abs(e.speed ?? this.car.speed), true, true); });
    const mate = this.riders[1]?.body;
    if (mate && this.phase === 'board') mate.board(this.car, true);
    this.action(() => 'Next stop', () => this.phase === 'drive' && !this.near && this.unvisited.length === 1 && this.detours.length > 0, () => this.next(), 4);
  }
  private setOff() {
    if (this.phase !== 'board') return;
    const mate = this.riders[1]?.body;
    if (mate && mate.seated !== this.car) {
      const t = this as unknown as { takeAboard?(f: Person): void };
      if (mate.a.vehicle === this.car && mate.a.state !== 'board') { mate.seated = this.car; mate.boarding = -1; }
      else if (t.takeAboard && mate.boarding >= 0) t.takeAboard(mate); else mate.sit(this.car);
    }
    this.sound('car_door', 0.8);
    this.world.lift('start');
    this.phase = 'drive';
    (this.base as unknown as { head: number }).head = this.car.yaw;
    this.point(this.suggest());
    this.s.step.text = this.errand.text;
    this.ui.shout(titleOf(this.outing.purpose, this.errand.star ?? undefined), this.errand.text, this.s.color, 3.5);
    if (!this.s.retried || this.forced) this.say(this.fill(this.outing.purpose.why, this.errand.star?.name ?? ''));
    for (const b of this.beats.filter((q) => this.def(q)?.opening)) this.launch(b);
    this.stock();
  }
  private def(b: Beat) { return this.defs.find((d) => d.kind === b.kind); }
  private launch(b: Beat) {
    const d = this.def(b);
    this.beats = this.beats.filter((q) => q !== b);
    if (!d) return false;
    const q = d.open(this, b.variant);
    if (!q) return false;
    this.live.push(q); this.happened.push(`${q.kind}:${q.variant}`);
    this.order.reset();
    if (q.busy) this.base.drop();
    for (const s of this.unvisited) this.pin(s);
    this.refresh();
    return true;
  }
  private schedule(dt: number) {
    this.leg += dt;
    if (this.near || !this.beats.length) return;
    const b = this.beats[0];
    if (this.done.length < b.after) return;
    if (this.readied !== b && this.leg > b.delay - 1.5) {
      this.readied = b; this.waited = 0;
      const jobs = this.def(b)?.prepare?.(this, b.variant);
      if (jobs) this.chores.first(() => this.way(this.goal.stop.at), ...jobs);
    }
    if (this.leg < b.delay) return;
    if (this.introducing) return;
    if (this.chores.left && (this.waited += dt) < 1.5) return;
    const pressing = this.active.filter((q) => q.busy).length;
    if (pressing > (this.left <= 1 || this.forced ? 1 : this.beatsOverlap(b) ? 1 : 0)) return;
    if (this.launch(b)) this.lastAfter = b.after;
    else if (b.after < this.need - 1 && !this.forced) this.beats.push({ ...b, after: this.done.length + 1, delay: 4 });
    this.leg = Math.min(this.leg, 0);
  }
  private lastAfter = -1;
  private beatsOverlap(b: Beat) { return b.after === this.lastAfter; }

  override tick(dt: number) {
    const b = this.base, mate = this.riders[1]?.body;
    if (this.phase === 'board' && mate && mate.boarding >= 0) mate.settled(this.car, dt);
    if (this.phase === 'look') {
      const v = b.looking as Stop, was = b.snapped;
      const must = this.talk.must;
      if (was && (this.quietNext || this.riders.length > 1 || this.beats.some((q) => q.after <= this.done.length))) this.talk.must = () => {};
      try { super.tick(dt); } finally { this.talk.must = must; }
      if (!was && b.snapped) this.took(v);
      if ((this.phase as string) === 'drive') { this.leg = 0; this.quietNext = false; }
      return;
    }
    if (this.phase === 'drive') {
      if (this.crowded || this.beats.some((q) => q.after <= this.done.length)) b.wishIn = Math.max(b.wishIn, 4);
      if (this.via) b.chosen = true;
    }
    const cut = this.talk.cut, was = this.near;
    if (this.phase === 'drive') this.talk.cut = (l) => { if (!(this.near && this.near !== was && (this.via || this.near !== this.goal))) cut.call(this.talk, l); };
    try { super.tick(dt); } finally { this.talk.cut = cut; }
    if (b.leaving.length) for (const f of b.leaving.splice(0)) this.dismiss(f);
    if (this.phase !== 'drive' || !this.s.live) return;
    this.clock += dt;
    if (this.chores.left) this.chores.run();
    this.fit.measure(this.ui.box, dt);
    const sp = Math.abs(this.car.speed);
    if (this.riders[1]) this.riders[1].mood.feel(dt, sp, this.load, this.offroad, this.car.handling?.drift ?? 0);
    let freed = false;
    for (const q of this.active) { this.asking = q; const busy = q.busy; q.tick(dt); if (busy && q.over) freed = true; }
    this.asking = null;
    this.schedule(dt);
    if (this.via && !this.detours.includes(this.via)) { b.chosen = false; this.point(this.suggest()); }
    if (freed) { this.order.reset(); this.owedLead = true; }
    if (this.owedLead) this.resumeLead();
    if ((this.tagT -= dt) <= 0) {
      this.tagT = 0.5;
      if (!this.via && !this.near) for (const d of this.detours) if (!this.led.has(d) && dist(d.at, this.here) < 160 && dist(d.at, this.here) < dist(this.goal.stop.at, this.here) && relative(this.here, this.car.yaw, d.at)[0] > 0) this.lead(d);
      for (const s of this.unvisited) { const g = this.tagOf(s); if ((g ? g.color + (g.label ?? '') : '') !== (this.tagged.get(s) ?? '')) this.pin(s); }
    }
  }

  private owedLead = false;
  private resumeLead() {
    this.owedLead = false;
    if (this.via || this.near) return;
    const d = this.active.map((q) => q.detour?.()).find((q): q is Detour => !!q && !this.led.has(q));
    if (d && !this.active.some((q) => q.busy && !q.detour?.())) this.lead(d);
  }

  private took(v: Stop) {
    this.done.push(v); lately.add(v.site.id);
    for (const n of this.nerves) n.settle(this.clock);
    this.order.reset();
    let r: Reaction = {};
    for (const q of this.active) { this.asking = q; const busy = q.busy; const x = q.visited?.(v); if (busy && q.over) this.owedLead = true; if (x) r = { ...r, who: x.line ? x.who : r.who, ...x }; }
    this.asking = null;
    if (r.note) this.ui.shout(v.site.name, r.note, r.color ?? '#fff', 2.4);
    if (r.line) { this.say(r.line, r.who, true); this.base.informed = true; this.quietNext = true; }
    for (const s of this.unvisited) this.pin(s);
  }
  private quietNext = false;

  override crashed(force: number, other?: Vehicle, mine = true) {
    if (this.phase !== 'drive') return;
    const b = this.base;
    if (!b.ouch && force >= 3) {
      const felt = this.nerves.map((n) => n.crash(force, mine, this.clock));
      if (felt.some(Boolean) || this.s.elapsed >= 15) {
        b.ouch = true; b.bruised = 2; b.rest = 3;
        if (felt.some(Boolean)) {
          if (this.ask && (this.ask.kind === 'cruise' || this.ask.kind === 'brisk')) this.ask.got = 0;
          this.gripe(felt, felt.some((f) => f && f.mood !== 'easy'));
        } else if (this.guest.thrill) b.cue('bump', 20, 2);
      }
    }
    for (const q of this.active) q.crashed?.(force, other, mine);
  }

  override finish(_score: number, _note: string, finale: [string, string], bonus = 0.35) {
    this.settle(true);
    for (let i = 0; i < this.asked; i++) this.ledger.add('Wish', i < this.granted ? 1 : 0, 0.25);
    const mood = this.riders.reduce((t, r) => t + r.mood.value, 0) / this.riders.length;
    const won = this.ledger.items.filter((i) => i.got >= 0.8 && i.what !== 'Wish').length, all = this.ledger.items.filter((i) => i.what !== 'Wish').length;
    const other = this.live.filter((q) => q !== this.errand).map((q) => q.farewell?.()).find(Boolean);
    const bye = mood < 0.35 ? finale : other && (this.errand.met || this.dice() < 0.5) ? other : this.errand.farewell();
    super.finish(grade(outingScore(mood, this.ledger.share), ...MEDALS), `${this.count} sights · ${won} of ${all} highlights`, bye, bonus * 0.5);
    this.s.bonus += Math.round(Math.min(this.tips, 8) * this.tip * 0.6);
  }
  private settle(won: boolean) {
    if (this.ended) return;
    this.ended = true;
    for (const q of this.live) q.end(won);
  }

  hint(): Hint {
    const cur = this.heading, best = this.suggest();
    const s = cur.seen || cur.shut || this.via || (this.tagOf(best)?.pull ?? 0) > (this.tagOf(cur)?.pull ?? 0) + 400 ? best : cur;
    if ((this.errand.tag(s)?.pull ?? 0) < 900 || this.left > 1) for (const q of this.active) { const h = q.hint?.(); if (h && (q.busy || !this.claimed(s))) return h; }
    return { to: s.stop.at, stop: s };
  }

  override show() {
    const g = this.guest.name, title = titleOf(this.outing.purpose, this.errand.star ?? undefined);
    this.ui.title(this.phase === 'board' ? this.riders.map((r) => r.guest.name).join(' & ') : title, `${this.count}/${this.need}`);
    this.riders.forEach((r, i) => this.ui.bar(i, r.mood.value));
    if (this.phase === 'drive') this.s.step.text = this.errand.text;
    if (this.phase === 'look' || this.phase === 'done') {
      this.ui.rows([]);
      this.ui.say(this.base.snapped ? '{E} Carry on' : 'Say cheese…');
      return;
    }
    if (this.phase === 'board') { this.ui.rows([]); this.ui.say('Hopping in…'); return; }
    const act = this.active, room = this.fit.rows;
    let top = act.flatMap((q) => q.rows?.() ?? []);
    const tags = new Map(this.unvisited.map((v) => [v, this.tagOf(v)]));
    let offers = 0;
    for (const g of tags.values()) if (g?.offer) offers++;
    top = trimTop(top, room, offers);
    if (top.length + 3 > room) top = top.filter((r) => r.state !== 'done');
    if (top.length > room - 1) top = top.slice(top.length - (room - 1));
    const far = (v: Stop) => this.ui.far(Math.round(dist(this.here, v.stop.at) / 10) * 10);
    const rank = (v: Stop) => (v === this.goal && !this.via ? -1e9 : this.rank(v, tags.get(v)));
    const shown = [...this.unvisited].sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(1, Math.min(room - top.length, Math.max(3, 5 - top.length))));
    const right = (v: Stop) => {
      const g = tags.get(v), own = this.errand.tag(v);
      if (!g) return far(v);
      return own && own.right !== g.right && this.errand.p.shape === 'spread' && this.riders.length > 1 && !this.claimed(v) ? `${g.right} · ${own.right}` : g.right;
    };
    const list = shown.map((v): Row => ({ text: v.name, right: right(v), state: v === this.goal && !this.via ? 'on' : '' }));
    this.ui.rows([...top, ...list]);
    shown.forEach((v, i) => (this.ui.box.children[top.length + i] as HTMLElement | undefined)?.style.setProperty('--c', tags.get(v)?.color ?? '#b9c7c2'));
    const pressing = [...act].reverse().map((q) => q.note?.()).find(Boolean) ?? '';
    const idle = this.riders.length > 1 ? '{E} Switch stop' : `${g} ${this.guest.thrill ? 'loves thrills' : 'likes it smooth'} · {E} Switch stop`;
    this.ui.say(this.near ? 'Slow down for a photo' : idle, pressing || (this.ask ? this.base.goalText(this.ask) : ''));
  }

  override paint(fx: Markers) {
    if (this.phase === 'board') { for (const r of this.riders) if (r.body) fx.cue(r.body.p[0], r.body.p[1], this.s.color, this.s.icon); return; }
    if (this.phase !== 'drive') return;
    for (const v of this.unvisited) {
      const on = v === this.goal && !this.via, g = this.tagOf(v);
      if (on || g || dist(v.stop.at, this.here) < 400) fx.beacon(v.stop.at[0], v.stop.at[1], on ? 6 : 4.5, g?.color ?? (on ? this.s.color : '#bfeee0'), g?.icon ?? 'photo');
    }
    for (const q of this.active) q.paint?.(fx);
    if (this.ask?.spot) fx.cue(this.ask.spot[0], this.ask.spot[1], '#f7c04a', this.s.icon);
    if (this.ask) for (const k of this.ask.items) if (!k.taken) fx.beacon(k.p[0], k.p[1], 2.4, '#f7c04a', 'collectibles', Math.abs(k.p[0] - this.car.position.x) + Math.abs(k.p[1] - this.car.position.z) > 50);
  }

  override close(won: boolean) {
    this.settle(false);
    const mate = this.riders[1]?.body;
    if (mate) this.seeOff(mate, won, this.base.final && dist(this.base.final, this.here) < 120 ? this.base.final : undefined);
    super.close(won);
    this.world.close(this);
  }
}

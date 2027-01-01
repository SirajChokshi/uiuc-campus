import { Scuffles } from './entry-lend/floor.ts';
import type { XZ } from '../../core/data.ts';
import { inPolygon } from '../../core/geo.ts';
import { makeRng } from '../../core/load.ts';
import { GROUP } from '../../core/physics.ts';
import type { Ctx, Quality } from '../../core/types.ts';
import type { Anim } from '../characters/api.ts';
import type { Actor } from '../pedestrians/api.ts';
import type { Dweller } from './api.ts';
import { Audience } from './audience.ts';
import { dress, type Part } from './casting.ts';
import { closed } from './nindoor/opening.ts';
import { beside, dist, segGap, yawTo, type Seam } from './grid.ts';
import { exchange, greetings } from './lines.ts';
import { distinct } from '../interiors/v2/rule-life-looks.ts';
import { regulars } from './regulars.ts';
import { Doorways, HALLWAY, choose, crossings, keepRight, lengthOf, onward, passing, visitable, type Others, type Trip } from './trips.ts';
import { tradeIn, type Hall, type Place } from './rooms.ts';
import { allot, order, roster, type Member } from './stream.ts';
import type { Trade } from './wardrobe.ts';
import { admits, barred, castIn, keepIn, openWay, stopsAt, walksTo } from './people-hours9/gender-cast.ts';
import { WCS_OFFICE } from './people-hours9/wcs-stand.ts';
import { firstName } from '../characters/api.ts';
import { distinctByGender, type Faces } from './people-hours9/gender-look.ts';

function distinctLooks(faces: Faces | undefined, room: string, kind: string, cast: Part[], where: { hall: Hall; p: Place }) {
  for (const q of cast) q.look = keepIn(where.hall, where.p, q, faces);
  distinctByGender(faces, cast, (own, list, key) => distinct(own, `${room}|${key}`, kind, list, where));
}

export const BUDGET: Record<Quality, { total: number; lively: number; reach: number; perRoom: number; hall: number; audience: number }> = {
  low: { total: 14, lively: 6, reach: 18, perRoom: 7, hall: 24, audience: 36 },
  medium: { total: 26, lively: 11, reach: 24, perRoom: 12, hall: 48, audience: 72 },
  high: { total: 40, lively: 16, reach: 30, perRoom: 18, hall: 70, audience: 100 },
  ultra: { total: 56, lively: 22, reach: 36, perRoom: 24, hall: 70, audience: 100 },
};

interface Way {
  path: XZ[]; i: number; speed: number;
  run: number[];
  doors: { seam: Seam; at: number }[];
  held: number;
  best: number; still: number;
  retried: boolean;
  retry: number;
}

interface Body {
  member: Member; part: Part; place: Place;
  actor: Actor | null; off: (() => void) | null;
  anim: Anim;
  wait: number;
  goal: XZ | null; trip: number;
  way: Way | null;
  origin: Place;
  id: number;
  stay?: number; was?: XZ;
  hello?: string[]; met?: boolean;
  leaving?: boolean; left?: boolean;
  shun?: Set<number>;
  alarm?: number;
}

const FALLBACK: Partial<Record<Anim, Anim>> = {
  phone_call: 'phone', film: 'phone', laugh: 'talk', nod: 'talk', shrug: 'talk', point: 'talk', receive: 'interact', handoff: 'interact',
  pick_up: 'interact', kneel: 'interact', cheer_pump: 'idle', clap: 'idle', high_five: 'idle', look_up: 'idle', look_around: 'idle',
  work_stir: 'interact', work_scoop: 'interact',
  check_watch: 'phone', stretch: 'idle', hands_on_hips: 'idle', catch_breath: 'idle', dance: 'idle', throw: 'interact', catch: 'interact',
};
const QUIET = new Set(['library', 'worship', 'lecture', 'theater', 'computer_lab']);

export class Populace {
  private ctx: Ctx; private hall: Hall; private y: number; private key: string;
  private inside: (p: XZ) => boolean;
  private rnd: () => number;
  private budget: (typeof BUDGET)[Quality];
  private bodies: Body[] = [];
  private rosters = new Map<number, { hour: number; kept: number; all: Member[] }>();
  private present = new Map<Member, Body>();
  private shares = new Map<number, number>();
  private queue: Member[] = [];
  private made = 0;
  private count = 0;
  private building = true;
  private turns = new Map<number, number>();
  private heading: XZ = [0, -1]; private pace = 0; private last: XZ | null = null;
  private audience: Audience;
  private t = 0; private tick = 0; private talkIn = 4; private reply: { b: Body; text: string; t: number } | null = null;
  private walks = 0; private born = 0; private hush = 0;
  private gone = new Map<Member, number>(); private rested = new Map<number, number>(); private clock = 0;
  private doors = new Doorways<Body>();
  private seeking: { b: Body; job: Generator<void, XZ[] | null>; then: (path: XZ[] | null) => void } | null = null;
  private spent = 0;
  private planned = -1;
  private rush = true;
  private unhook: () => void;
  reserved: XZ[] = [];

  private scuffles: Scuffles<Body>;
  constructor(ctx: Ctx, hall: Hall, y: number, key: string, polygon: XZ[][]) {
    this.audience = new Audience(ctx, y, Math.ceil((BUDGET[ctx.config.quality] ?? BUDGET.high).audience * 1.3));
    this.ctx = ctx; this.hall = hall; this.y = y; this.key = key;
    this.scuffles = new Scuffles(ctx, hall, y, {
      bodies: () => this.bodies,
      taken: (b) => { if (b.actor) { this.halt(b); b.leaving = false; b.actor.stop(); } },
      back: (b) => { if (b.actor && b.actor.state !== 'removed') { b.alarm = Math.max(b.alarm ?? 0, 4); b.anim = 'idle'; b.wait = 0.2; } },
    });
    this.rnd = ctx.rng(`indoorlife:${key}`);
    this.budget = BUDGET[ctx.config.quality] ?? BUDGET.high;
    this.inside = (p) => inPolygon(polygon, p[0], p[1]);
    this.unhook = ctx.events.on('ped:hit', (e) => { if (Math.abs(e.y - y) < 2.5) this.startle([e.x, e.z]); });
  }

  private get here(): XZ { const p = this.ctx.services.player.position; return [p.x, p.z]; }
  private pos(b: Body): XZ { return b.actor ? [b.actor.position.x, b.actor.position.z] : b.part.at; }
  private hosts: { place: Place; at: XZ; yaw: number; body?: Body; trade?: Trade }[] = [];
  host(place: Place, at: XZ, yaw: number, trade?: Trade) {
    if (this.hosts.some((o) => dist(o.at, at) < 3)) return;
    this.reserved.push(at);
    const spot = this.hall.space.near(at, place.i, 1);
    if (spot) this.hosts.push({ place, at: spot, yaw: spot === at ? yaw : yawTo(spot, beside(at, yaw, 1.3)), trade });
  }
  jumped() { this.rush = true; this.building = true; this.t = 0; this.spent = 0; this.pace = 0; this.last = null; this.queue = []; }

  private seen(q: XZ) {
    const cam = this.ctx.camera, c = cam.position, dx = q[0] - c.x, dz = q[1] - c.z, d = Math.hypot(dx, dz) || 1;
    if (d > 58) return false;
    const e = cam.matrixWorld.elements, fx = -e[8], fz = -e[10], f = Math.hypot(fx, fz) || 1;
    if ((dx * fx + dz * fz) / (d * f) < 0.35 && d > 2) return false;
    const me = this.here, cut = (a: XZ, t: number): XZ => [a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t];
    const eye: XZ = [c.x, c.z], gap = dist(me, q) || 1;
    const hall = this.hall, see = (a: XZ, l: number, x: number, y: number) => hall.sees(cut(a, Math.min(0.3, x / l)), cut(a, 1 - Math.min(0.3, y / l)));
    return see(eye, d, 0.5, 0.6) || see(eye, d, 0.5, 0.5) || see(me, gap, 0.8, 0.8) || see(eye, d, 0.5, 1) || (d < 42 && (see(eye, d, 0.8, 0.8) || see(eye, d, 0.3, 0.3)));
  }

  update(dt: number) {
    this.clock += dt;
    if (this.rush) {
      this.spent += dt;
      const end = performance.now() + (this.spent > 0.3 ? 4 : 2.5);
      while (performance.now() < end) {
        if (this.building) { this.building = !this.plan(); continue; }
        const m = this.queue.shift();
        if (!m) break;
        this.spawn(m);
      }
      if (this.spent > 0.8 || (!this.building && !this.queue.length)) { this.rush = false; this.building = false; this.t = 0; this.queue = []; }
    } else {
      this.track(dt);
      if ((this.t -= dt) <= 0) this.t = this.plan() ? (this.pace > 3 ? 0.2 : 0.3) : 0;
      for (let n = this.pace > 3 ? 8 : 5; n > 0 && this.queue.length; n--) { const m = this.queue.shift()!; if ((m.tpl.wander && !m.tpl.station && passing(m.place)) || !this.seen(m.tpl.at)) this.spawn(m); }
    }
    if (this.seeking) this.search();
    for (const b of this.bodies) if (b.way) this.follow(b, dt);
    for (let i = this.bodies.length - 1; i >= 0; i--) if (this.bodies[i].left) { this.gone.set(this.bodies[i].member, this.clock + 10); this.rested.set(this.bodies[i].origin.i, this.clock + 10 + this.rnd() * 10); this.drop(this.bodies[i]); this.bodies.splice(i, 1); }
    if ((this.tick += dt) < 0.2) return;
    const step = this.tick; this.tick = 0; this.walks = 0;
    for (const b of this.bodies) if (b.actor) this.think(b, step);
    this.overhear(step);
  }

  private track(dt: number) {
    const me = this.here, from = this.last ?? me;
    this.last = me;
    if (dt <= 0) return;
    const dx = me[0] - from[0], dz = me[1] - from[1], d = Math.hypot(dx, dz), k = Math.min(1, dt * 4);
    if (d > 10) { this.pace = 0; return; }
    this.pace += (d / dt - this.pace) * k;
    if (d / dt > 0.8) {
      const x = this.heading[0] + (dx / d - this.heading[0]) * k, z = this.heading[1] + (dz / d - this.heading[1]) * k, l = Math.hypot(x, z) || 1;
      this.heading = [x / l, z / l];
    }
  }

  private rosterOf(p: Place, hour: number) {
    let R = this.rosters.get(p.i);
    if (R && ((Math.abs(R.hour - hour) < 1 && R.kept === this.reserved.length) || R.all.some((m) => this.present.has(m)))) return R.all;
    if (R && Math.abs(R.hour - hour) < 1 && !R.all.some((m) => this.reserved.some((a) => dist(a, m.tpl.at) < 1.6))) { R.kept = this.reserved.length; return R.all; }
    const distinct = distinctLooks;
    const rnd = makeRng(this.ctx.config.seed ?? 1, `${this.key}:${p.info.room.id}`);
    const H = this.hall, free = H.seats(p).filter((s) => s.taken), posts = H.stations(p).filter((s) => s.taken);
    for (const s of [...free, ...posts]) s.taken = false;
    const { perRoom, hall } = this.budget;
    const all = roster(H, p, hour, this.luck(p), rnd, { perRoom, audience: hall, near: Math.ceil(perRoom / 3) }, this.reserved);
    for (const s of [...free, ...posts]) s.taken = true;
    const sits = all.map((m) => m.tpl);
    regulars(`${this.ctx.config.seed}:${this.key}:${p.info.room.id}`, sits.filter((_, i) => !all[i].extra), []);
    distinct(this.ctx.services.characters, `${this.key}:${p.info.room.id}`, p.info.kind, sits, { hall: H, p });
    if (visitable(p)) for (const q of sits) if (q.role === 'roam' && !q.wander && !p.use?.classes && rnd() < 0.4) q.wander = true;
    R = { hour, all, kept: this.reserved.length };
    this.rosters.set(p.i, R);
    this.made++;
    return all;
  }

  private plan() {
    const H = this.hall, me = this.here, { total, reach, perRoom, audience } = this.budget, hour = this.ctx.services.env?.time ?? 12;
    const moving = this.pace > 0.6, e = this.ctx.camera.matrixWorld.elements;
    if (!moving) { const f = Math.hypot(e[8], e[10]) || 1; this.heading = [-e[8] / f, -e[10] / f]; }
    const lead = moving ? Math.min(20, this.pace * 5) : 0, ahead: XZ = [me[0] + this.heading[0] * lead, me[1] + this.heading[1] * lead];
    const limit = reach + 15;
    this.made = 0;
    const shift = Math.abs(hour - this.planned);
    if (this.planned >= 0 && Math.min(shift, 24 - shift) > 1) {
      for (const b of this.bodies) this.drop(b);
      this.bodies = []; this.rosters.clear(); this.shares.clear(); this.doors.clear(); this.gone.clear(); this.rested.clear();
      this.jumped();
    }
    this.planned = hour;
    for (const o of this.hosts) {
      if (o.body && !this.bodies.includes(o.body)) o.body = undefined;
      const d = dist(o.at, me);
      if (closed(o.place, hour) || o.body || d > reach + 10 || d < 1.2 || (!this.rush && this.seen(o.at))) continue;
      const part: Part = { role: 'desk', at: o.at, yaw: o.yaw, lift: 0, pace: 1, look: dress(H, { per: 1, max: 1, seated: 0, roam: 0, chat: 0, min: 0, acts: [], trade: o.trade ?? o.place.use?.trade ?? tradeIn(o.place.info.kind, H.venue, (o.place.info.room.kind ?? '').toLowerCase()) }, makeRng(7, o.place.info.room.id), true, false), anim: 'idle', acts: ['idle', 'interact', 'idle', 'handoff'] };
      part.look = castIn(H, o.place, part, this.ctx.services.characters);
      o.body = this.place({ tpl: part, place: o.place, extra: false });
    }

    const rooms = order(H, me, this.heading, moving ? this.pace : 0, limit, (i) => this.shares.has(i));
    const pools = new Map<number, Member[]>(), needs: { i: number; need: number }[] = [];
    const extras: Member[] = [];
    let sum = 0, far = audience, idle: Place | undefined;
    for (const { p } of rooms) {
      if (sum >= total + perRoom && (p.info.area <= 120 || far <= 0)) { if (!idle && !this.rosters.has(p.i)) idle = p; continue; }
      if (this.made >= (this.rush ? 1 : 2) && !this.rosters.has(p.i)) return false;
      const all = this.rosterOf(p, hour);
      let main = all.filter((m) => !m.extra);
      if (main.length > perRoom) {
        const w = (m: Member) => Math.min(dist(m.tpl.at, me) + 8, dist(m.tpl.at, ahead)) - (this.present.has(m) ? 14 : 0);
        main = main.map((m) => ({ m, w: m.tpl.wander && !m.tpl.station && passing(p) ? 0 : w(m) })).filter((o) => o.w < reach + 20).sort((a, b) => a.w - b.w).slice(0, perRoom).map((o) => o.m);
      }
      const more = all.filter((m) => m.extra);
      if (more.length <= far || !extras.length) { for (const m of more) extras.push(m); far -= more.length; }
      if (sum >= total) continue;
      pools.set(p.i, main); needs.push({ i: p.i, need: main.length }); sum += main.length;
    }
    this.shares = allot(needs, total);
    const want = new Set<Member>();
    this.queue = [];
    const ask = (m: Member) => {
      want.add(m);
      if (this.present.has(m) || m.tpl.seat?.taken || (this.gone.get(m) ?? 0) > this.clock) return;
      if (m.tpl.wander && !m.tpl.station && passing(m.place)) { if ((this.rested.get(m.place.i) ?? 0) <= this.clock) this.queue.push(m); return; }
      if ((!m.tpl.seat && dist(m.tpl.at, me) < (this.rush && m.tpl.role === 'desk' ? 1 : 2)) || (!this.rush && this.seen(m.tpl.at))) return;
      if (!m.tpl.seat && this.bodies.some((b) => !b.way && b.actor && b.origin !== m.place && dist(this.pos(b), m.tpl.at) < 1)) return;
      this.queue.push(m);
    };
    for (const [i, n] of this.shares) for (const m of pools.get(i)!.slice(0, n)) ask(m);
    for (const m of extras) ask(m);
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i], gone = b.actor?.state === 'removed';
      if (!gone) {
        if (this.hosts.some((o) => o.body === b) || want.has(b.member) || this.scuffles.has(b) || b.alarm || b.actor?.state === 'hurt' || b.actor?.state === 'down') continue;
        const q = this.pos(b), d = dist(q, me);
        if (!this.rush && d < 60 && this.seen(q)) continue;
      }
      this.drop(b); this.bodies.splice(i, 1);
    }
    if (idle && !this.made && !this.rush) this.rosterOf(idle, hour);
    return true;
  }

  private luck(p: Place) { return makeRng(this.ctx.config.seed ?? 1, `${this.key}:${p.info.room.id}:luck`)(); }
  private release(q: Part) { if (q.seat) q.seat.taken = false; if (q.station) q.station.taken = false; }
  private drop(b: Body) { this.present.delete(b.member); if (!b.member.extra) this.count--; this.halt(b); this.release(b.part); b.actor?.remove(); b.off?.(); b.actor = null; b.off = null; }

  private anim(a: Anim): Anim {
    const c = this.ctx.services.characters;
    return !c?.clipInfo || c.clipInfo(a) ? a : FALLBACK[a] ?? 'idle';
  }
  private loops(a: Anim) { const i = this.ctx.services.characters?.clipInfo?.(a); return i ? i.loop : true; }

  private spawn(m: Member) {
    if (!m.extra && this.count >= this.budget.total * 1.25) return;
    if (m.tpl.seat?.taken || this.present.has(m)) return;
    if (m.tpl.wander && !m.tpl.station && passing(m.place)) {
      if ((this.rested.get(m.place.i) ?? 0) > this.clock) return;
      this.rested.set(m.place.i, this.clock + 3);
      const going = this.bodies.filter((b) => b.goal || (b.actor && this.adrift(b)));
      if (going.length >= 2 || going.some((b) => b.origin === m.place || b.place === m.place)) return;
      const start = this.entry(m.place, m.tpl.look);
      if (!start) return;
      const b = this.place(m, start);
      if (b && !this.setOff(b)) { b.left = true; this.rested.set(m.place.i, this.clock + 10); }
      return;
    }
    this.place(m);
  }
  private entry(p: Place, look: Part['look']): { at: XZ; yaw: number } | null {
    const H = this.hall, W = H.W, me = this.here, r = this.rnd;
    const ways = p.ways.filter((q) => { const d = dist(q.at, me); return d > 5 && d < Math.min(20, this.budget.reach) && admits(H, H.places[q.a === p.i ? q.b : q.a], look); });
    const s0 = Math.floor(r() * ways.length);
    for (let i = 0; i < Math.min(ways.length, 8); i++) {
      const q = ways[(s0 + i) % ways.length], k = q.a === p.i ? -1 : 1;
      const c = W.near([q.at[0] + q.dir[0] * k * 1.2, q.at[1] + q.dir[1] * k * 1.2], 1.5, (n) => W.g.room[n] === p.i && !W.taken(n) && H.space.stand(W.at(n)));
      if (c < 0) continue;
      const at = W.at(c);
      if (!this.inside(at) || !stopsAt(H, at) || dist(at, me) < 5 || this.reserved.some((o) => dist(o, at) < 2)) continue;
      if (this.bodies.some((b) => b.part.role !== 'seat' && dist(this.pos(b), at) < 3)) continue;
      if (!this.rush && (this.seen(at) || [0, 1.57, 3.14, 4.71].some((a) => { const e = beside(at, a, 1.2); return W.free(e) && this.seen(e); }))) continue;
      return { at, yaw: yawTo(at, me) + (r() - 0.5) * 1.5 };
    }
    return null;
  }
  private place(member: Member, start?: { at: XZ; yaw: number }): Body | undefined {
    const peds = this.ctx.services.pedestrians, place = member.place, part: Part = { ...member.tpl, ...start };
    if (!peds) return;
    member.tpl.look = part.look = keepIn(this.hall, place, part, this.ctx.services.characters);
    if (part.seat) part.seat.taken = true;
    if (part.station) { if (part.station.taken) part.station = undefined; else part.station.taken = true; }
    const at = { x: part.at[0], y: this.y + part.lift, z: part.at[1] }, kind = place.info.kind, staff = (part.look.outfit === 'staff' || part.look.outfit === 'police') && part.role !== 'seat';
    const b: Body = { member, part, place, actor: null, off: null, anim: 'idle', wait: 0, goal: null, trip: 0, way: null, origin: place, id: ++this.born };
    if (member.extra) {
      b.anim = part.anim;
      b.off = this.audience.add(part);
      if (!b.off) { this.release(part); return; }
      this.present.set(member, b); this.bodies.push(b);
      return b;
    }
    this.present.set(member, b); this.count++;
    const moves = part.role === 'roam' || part.role === 'work' || part.role === 'teach';
    const wcs = part.look.role === 'wcs', greet = wcs || part.role === 'desk' || (part.role !== 'seat' && part.role !== 'chat' && !QUIET.has(kind) && this.rnd() < 0.2);
    const lines = wcs ? WCS_OFFICE : greet ? greetings(kind, staff, this.hall.venue.setting) : undefined;
    b.hello = lines;
    if (part.role !== 'seat' && !part.fixed && this.inside(part.at) && peds.spawnActor) {
      const lively = this.bodies.reduce((n, o) => n + (o.actor ? 1 : 0), 0);
      if (lively < this.budget.lively || (moves && this.still(this.here, part.at))) {
        b.actor = peds.spawnActor(at, part.yaw, { appearance: { ...part.look }, indoor: true, greet, lines });
        if (b.actor && ((part.role === 'desk' && dist(this.pos(b), part.at) > 0.8) || (dist(this.pos(b), part.at) > 0.05 && !this.hall.space.stand(this.pos(b), 0.05)))) { b.actor.remove(); b.actor = null; }
      }
    }
    if (!b.actor && part.wander && !part.station && passing(place)) { this.present.delete(member); this.count--; this.gone.set(member, this.clock + 10); return; }
    if (b.actor) {
      b.anim = 'idle';
      this.arrive(b);
      if (moves && part.role !== 'teach') b.stay = !part.station && part.wander ? 0 : this.rush && this.rnd() < 0.35 ? 1 + this.rnd() * 6 : 6 + this.rnd() * 25;
      if (b.stay !== undefined) b.wait = Math.min(b.wait, b.stay);
      this.face(b, part.yaw);
    } else {
      if (part.role === 'seat') b.anim = part.anim;
      else if (part.role === 'chat') b.anim = this.turns.get(part.group!.id) === undefined ? 'talk' : 'idle';
      else if (part.fixed) b.anim = 'talk';
      else if (part.role === 'desk' || moves) b.anim = 'idle';
      else { const a = this.anim(actFor(part.station?.kind, part.busy ? part.anim : this.pick(part.acts), part.role)); b.anim = this.loops(a) ? a : 'idle'; }
      if (part.group) this.turns.set(part.group.id, 0);
      b.off = peds.spawnNpc(at, part.yaw, { indoor: true, anim: b.anim, appearance: { ...part.look }, greet, lines, reserved: part.role !== 'desk', ...(wcs && { name: firstName(part.look.gender!, part.look.seed ?? 0) }), ...(part.busy && { acts: part.acts }), ...(part.gestures && { gestures: part.gestures, company: part.company && { x: part.company[0], y: at.y, z: part.company[1] } }) });
    }
    this.bodies.push(b);
    return b;
  }

  private still(me: XZ, to: XZ) {
    let pick: Body | undefined, far = dist(to, me) - 6;
    for (const b of this.bodies) if (b.actor && !b.alarm && (b.part.role === 'idle' || b.part.role === 'desk' || b.part.role === 'chat') && dist(b.part.at, me) > far) { far = dist(b.part.at, me); pick = b; }
    if (!pick) return false;
    pick.part.look = keepIn(this.hall, pick.origin, pick.part, this.ctx.services.characters);
    pick.actor!.remove(); pick.actor = null;
    pick.anim = pick.part.role === 'chat' ? 'talk' : 'idle';
    pick.off = this.ctx.services.pedestrians.spawnNpc({ x: pick.part.at[0], y: this.y, z: pick.part.at[1] }, pick.part.yaw, { indoor: true, anim: pick.anim, appearance: { ...pick.part.look }, greet: false });
    return true;
  }

  clear() {
    this.unhook(); this.audience.end();
    for (const b of this.bodies) this.drop(b);
    this.doors.clear(); this.scuffles.clear();
    this.bodies = []; this.queue = []; this.rosters.clear(); this.shares.clear(); this.gone.clear(); this.rested.clear();
  }

  private face(b: Body, yaw: number) { b.actor!.face(beside(this.pos(b), yaw, 3)); }
  private show(b: Body, a: Anim, base: Anim = 'idle') {
    const anim = this.anim(a);
    b.anim = anim;
    if (this.loops(anim)) b.actor!.play(anim);
    else { b.actor!.play(base); b.actor!.play(anim); }
  }
  private pick<T>(a: readonly T[]) { return a[Math.floor(this.rnd() * a.length) % a.length]; }

  private arrive(b: Body) {
    const p = b.part, r = this.rnd;
    if (!p.station && (p.role === 'roam' || p.role === 'work')) p.yaw = this.hall.outlook(b.place, this.pos(b), p.yaw);
    this.face(b, p.station?.yaw ?? p.yaw);
    if (p.role === 'chat') { this.show(b, 'idle'); b.wait = r() * 2; return; }
    this.show(b, actFor(p.station?.kind, p.busy ? p.anim : this.pick(p.acts), p.role));
    b.wait = 5 + r() * 7;
  }

  private startle(at: XZ) {
    for (const b of this.bodies) {
      const q = this.pos(b);
      if (!b.actor || this.scuffles.has(b) || dist(q, at) > 10 || !this.hall.W.sight(q, at)) continue;
      if (!b.alarm) { this.halt(b); b.wait = 0.1 + this.rnd() * 0.5; }
      b.alarm = 10 + this.rnd() * 4;
    }
    this.reply = null; this.talkIn = Math.max(this.talkIn, 20);
  }
  private start(b: Body) {
    const p = b.part, me = this.here, from = this.pos(b), W = this.hall.W;
    b.wait = 2 + this.rnd() * 2;
    const away = Math.atan2(me[0] - from[0], me[1] - from[1]);
    let to: XZ | null = null, best = dist(from, me) + 3;
    if (p.role !== 'desk') for (let i = 0; i < 12; i++) {
      const k = W.near(beside(from, away + (this.rnd() - 0.5) * 3, 5 + this.rnd() * 9), 1, (n) => W.room(n) >= 0.2 && this.hall.space.stand(W.at(n)));
      if (k < 0) continue;
      const c = W.at(k), d = dist(c, me);
      if (d > best && this.inside(c) && admits(this.hall, this.hall.places[W.roomAt(c)], p.look) && openWay(this.hall, from, c, barred(this.hall, p.look)) && stopsAt(this.hall, c) && walksTo(this.hall, from, c) && W.clear(from, c) && this.passable(from, c)) { to = c; best = d; }
    }
    if (!to) { b.actor!.face(me); this.show(b, 'cower'); return; }
    if (p.station) p.station.taken = false;
    Object.assign(p, { role: 'roam', group: undefined, station: undefined, wander: true, acts: ['look_around', 'hands_on_hips', 'phone'] });
    const there = this.hall.places[W.roomAt(to)];
    if (there?.use) b.place = there;
    p.at = to;
    this.walk(b, [from, to], 3.6);
  }

  private think(b: Body, dt: number) {
    const p = b.part, r = this.rnd, state = b.actor!.state;
    if (this.scuffles.has(b)) return;
    if (state === 'hurt' || state === 'down') { if (b.way) { b.way.still = 0; this.doors.free(b); } return; }
    if (b.alarm && (b.alarm -= dt) <= 0) { b.alarm = 0; if (!b.goal) b.wait = 0.5; }
    if (b.goal) return;
    if (b.stay !== undefined) b.stay -= dt;
    if (b.hello && !b.met && !b.alarm && this.hush <= 0 && this.greet(b)) return;
    if ((b.wait -= dt) > 0) return;
    if (b.alarm) { this.start(b); return; }
    switch (p.role) {
      case 'seat': return;
      case 'teach': this.show(b, this.pick(p.acts), 'idle'); b.wait = 5 + r() * 6; return;
      case 'roam': case 'work': {
        const busy = () => { this.show(b, actFor(p.station?.kind, this.pick(p.acts), p.role)); b.wait = Math.max(0.5, Math.min(5 + r() * 7, b.stay ?? 10)); };
        if ((b.stay ?? 0) > 0) { busy(); return; }
        if (this.walks >= 1 || this.seeking) { b.wait = 0.3; return; }
        if (this.adrift(b)) {
          this.walks++;
          const from = this.pos(b);
          if (this.setOff(b)) b.was = from; else this.stranded(b);
          return;
        }
        let going = 0;
        for (const o of this.bodies) if (o.goal && !o.alarm) { going++; if (o.place === b.place) going += 10; }
        if (going >= 3) { b.stay = 3 + r() * 4; busy(); return; }
        this.walks++;
        const from = this.pos(b);
        if (this.setOff(b)) b.was = from; else { b.stay = 8 + r() * 8; busy(); }
        return;
      }
      case 'desk': {
        const me = this.here, close = dist(me, this.pos(b)) < 3;
        if (close && this.before(b, me)) { b.actor!.face(me); this.show(b, 'idle'); }
        else { this.face(b, p.yaw); this.show(b, this.pick(p.acts)); }
        b.wait = close ? 3 : 5 + r() * 7;
        return;
      }
      case 'chat': {
        const g = p.group!, mates = this.bodies.filter((o) => o.part.group === g && o.actor);
        if (mates.length < 2) { this.show(b, 'phone'); b.wait = 10; return; }
        const turn = ((this.turns.get(g.id) ?? 0) + 1) % mates.length, t = 2.5 + r() * 3.5, laugh = g.lively && r() < 0.12;
        this.turns.set(g.id, turn);
        mates.forEach((o, i) => {
          const other = i === turn ? mates[(i + 1) % mates.length] : mates[turn];
          o.actor!.face(this.pos(other));
          this.show(o, i === turn ? 'talk' : laugh ? 'laugh' : r() < 0.35 ? 'nod' : this.pick(o.part.acts.slice(1)));
          o.wait = t;
        });
        return;
      }
      case 'idle': this.show(b, actFor(p.station?.kind, this.pick(p.acts), p.role)); b.wait = 6 + r() * 8; return;
      default: { const never: never = p.role; void never; }
    }
  }

  private before(b: Body, q: XZ) {
    const at = this.pos(b), [fx, fz] = beside([0, 0], b.part.station?.yaw ?? b.part.yaw, 1), d = dist(at, q) || 1;
    return ((q[0] - at[0]) * fx + (q[1] - at[1]) * fz) / d > -0.2;
  }
  private greet(b: Body) {
    const me = this.here, at = this.pos(b);
    if (Math.abs(me[0] - at[0]) > 3 || Math.abs(me[1] - at[1]) > 3 || dist(me, at) > 3 || this.ctx.services.player.mode !== 'foot') return false;
    const desk = b.part.role === 'desk';
    if (!(desk ? this.before(b, me) : this.hall.W.sight(at, me))) return false;
    b.met = true; this.hush = 20;
    b.actor!.say(this.pick(b.hello!));
    if (desk) { b.actor!.face(me); this.show(b, 'nod'); b.wait = 3; return true; }
    return false;
  }

  private adrift(b: Body) {
    const p = b.part;
    return (p.role === 'roam' || p.role === 'work') && !p.station && !b.alarm && !b.place.use?.floor;
  }
  private stranded(b: Body) {
    const at = this.pos(b);
    b.leaving = false;
    if (dist(at, this.here) > 3 && !this.seen(at)) { b.left = true; return; }
    b.shun?.clear();
    b.stay = b.wait = 1.5 + this.rnd();
    if (b.anim !== 'phone') this.show(b, 'phone');
  }

  private halt(b: Body) {
    b.trip++; b.goal = null; b.way = null;
    if (this.seeking?.b === b) this.seeking = null;
    this.doors.free(b);
  }

  private settle(b: Body, ok: boolean) {
    this.halt(b);
    const here = this.hall.places[this.hall.W.roomAt(this.pos(b))];
    if (!ok && b.part.station) { b.part.station.taken = false; b.part.station = undefined; b.part.yaw = b.actor!.yaw; }
    if (!ok && here?.use && b.part.wander) b.place = here;
    if (b.alarm) { b.wait = 0.3; return; }
    if (b.leaving) {
      b.leaving = false;
      (b.shun ??= new Set()).add(b.place.i);
      if (here) b.place = here;
      if (ok && !this.seen(this.pos(b))) { b.left = true; return; }
    }
    if (this.adrift(b)) {
      if (here) b.place = here;
      b.part.wander = true; b.stay = 0; b.wait = 0;
      return;
    }
    b.shun = undefined;
    this.rested.set(b.origin.i, this.clock + 10 + this.rnd() * 10);
    this.arrive(b);
    b.stay = 20 + this.rnd() * 25;
    if ((!ok && here && this.hall.inDoorway(this.pos(b), here)) || !this.hall.space.stand(this.pos(b), 0)) b.stay = 0.5;
    b.wait = Math.min(b.wait, b.stay);
  }

  private passable(a: XZ, c: XZ) {
    const d = dist(a, c), ph = this.ctx.physics;
    if (!ph || d < 0.1) return true;
    const dir = { x: (c[0] - a[0]) / d, y: 0, z: (c[1] - a[1]) / d };
    for (const h of [0.55, 1.3]) if (ph.raycast({ x: a[0], y: this.y + h, z: a[1] }, dir, d, GROUP.static | GROUP.prop)) return false;
    return true;
  }

  private setOff(b: Body, retried = false, to?: Trip): boolean {
    const H = this.hall, W = H.W, p = b.part, from = this.pos(b), r = this.rnd, me = this.here;
    const here = H.places[W.roomAt(from)], lost = !to && this.adrift(b);
    const home = (lost || p.wander) && here && (here.use || lost) ? here : b.place;
    const others = this.bodies.filter((o) => o !== b && o.part.role !== 'seat');
    const standing = others.filter((o) => !o.goal).map((o) => this.pos(o));
    const busy = [me, ...this.reserved, ...others.map((o) => o.goal ?? this.pos(o))];
    const span = p.wander ? 16 : 12, taken = this.doors.held;
    for (const o of others) for (const d of o.way?.doors ?? []) taken.add(d.seam);
    const roam = lost || (!!p.wander && (HALLWAY.has(b.origin.info.kind) || home !== b.origin || !!to || !others.some((o) => o.origin === home && o.place !== home)));
    const who = { at: from, yaw: b.actor!.yaw, place: home, wander: roam, was: b.was };
    const shut = barred(H, p.look), shun = shut.size ? new Set([...shut, ...(b.shun ?? [])]) : b.shun;
    const o: Others = { me, busy, taken, heads: (q) => others.filter((x) => x.place === q).length, seen: (q) => this.seen(q), shun, clear: (q) => stopsAt(H, q) && walksTo(H, from, q) };
    const trip = to ?? (lost ? onward(H, who, o, r) : choose(H, who, o, r, span, this.budget.reach));
    if (trip && trip.place !== here && shut.has(trip.place.i)) return false;
    if (!trip || !this.inside(trip.to)) { if (trip) (b.shun ??= new Set()).add(trip.place.i); return false; }
    b.leaving = !!trip.leave;
    const had = p.station;
    if (p.station) p.station.taken = false;
    p.station = trip.station; if (trip.station) trip.station.taken = true;
    p.yaw = trip.station?.yaw ?? yawTo(from, trip.to);
    b.place = trip.place;
    const goal = trip.to;
    if (W.clear(from, goal, 0.2, roam ? -1 : home.i) && openWay(H, from, goal, shut) && standing.every((q) => segGap(q, from, goal) > 0.6) && segGap(me, from, goal) > 0.9) {
      if (this.passable(from, goal)) { this.walk(b, [from, goal], p.pace, retried); return true; }
    }
    b.goal = goal;
    const job = W.routing(from, goal, {
      careful: true, limit: lost ? 12000 : 7000, avoid: retried ? [me, beside(me, yawTo(me, from), 0.5), beside(me, yawTo(me, from), 0, 0.5), beside(me, yawTo(me, from), 0, -0.5), ...standing] : [me, ...standing],
      rooms: (i) => (i === home.i || i === here?.i || !shut.has(i)) && (roam ? i === trip.place.i || i === home.i || !!H.places[i]?.use || HALLWAY.has(H.places[i]?.info.kind) : home.joins.includes(i)),
    });
    this.seeking = { b, job, then: (found) => {
      if (found && lengthOf(found) < dist(from, goal) * 2.2 + 8) {
        const path = keepRight(H, [from, ...found.slice(1)]);
        if (path.length > 1) p.yaw = trip.station?.yaw ?? yawTo(path[path.length - 2], goal);
        if (path.every((q, i) => !i || (this.inside(q) && walksTo(H, path[i - 1], q) && this.passable(path[i - 1], q)))) { this.walk(b, path, p.pace, retried); return; }
      }
      if (to) { this.settle(b, false); return; }
      this.halt(b);
      if (lost) {
        if (p.station) { p.station.taken = false; p.station = undefined; }
        (b.shun ??= new Set()).add(trip.place.i);
        b.place = home; b.leaving = false; b.stay = b.wait = 0;
        if (b.shun.size > 5) this.stranded(b);
        return;
      }
      if (p.station) p.station.taken = false;
      p.station = had && !had.taken ? had : undefined; if (p.station) p.station.taken = true;
      p.yaw = p.station?.yaw ?? b.actor!.yaw; b.place = home; b.stay = 8 + r() * 8;
      this.show(b, actFor(p.station?.kind, this.pick(p.acts), p.role)); b.wait = 4;
    } };
    return true;
  }
  private search() {
    const q = this.seeking!, end = performance.now() + (this.budget.lively > 6 ? 0.8 : 0.5);
    do {
      const got = q.job.next();
      if (got.done) { this.seeking = null; q.then(got.value); return; }
    } while (performance.now() < end);
  }

  private walk(b: Body, path: XZ[], speed: number, retried = false) {
    const run = [0];
    for (let i = 1; i < path.length; i++) run.push(run[i - 1] + dist(path[i - 1], path[i]));
    b.goal = path[path.length - 1]; b.anim = speed > 2.4 ? 'run' : 'walk';
    b.way = { path, i: 1, speed, run, doors: b.alarm ? [] : crossings(this.hall, path), held: 0, best: Infinity, still: 0, retried, retry: -1 };
    this.leg(b, b.way);
  }
  private leg(b: Body, w: Way) {
    const id = ++b.trip, last = w.i === w.path.length - 1;
    w.best = Infinity; w.still = 0;
    void b.actor!.walkTo(w.path[w.i], { speed: w.speed, within: last ? 0.35 : 0.3 }).then((done) => {
      if (b.trip !== id || !b.actor || b.way !== w) return;
      if (done) this.next(b, w); else this.settle(b, false);
    });
  }
  private next(b: Body, w: Way) {
    if (w.i === w.path.length - 1) { this.settle(b, true); return; }
    w.i++; w.retry = -1; this.leg(b, w);
  }
  private follow(b: Body, dt: number) {
    const w = b.way!, a = b.actor!;
    if (a.state === 'hurt' || a.state === 'down') return;
    const at = this.pos(b), left = dist(at, w.path[w.i]), on = w.run[w.i] - left;
    const door = w.doors[0];
    if (door) {
      if (on > door.at + 1.3) { this.doors.free(b, door.seam); w.doors.shift(); }
      else if (door.at - on < 2.6) {
        const me = this.here, blocked = dist(me, door.seam.at) < 1.3 && door.at - on > 0.8;
        if (blocked || !this.doors.claim(door.seam, b)) {
          if (!w.held) { b.trip++; a.stop(); b.anim = 'idle'; a.face(door.seam.at); this.doors.free(b, door.seam); }
          w.held += dt;
          if (w.held > (blocked ? 3 : 6)) this.give(b, w);
          return;
        }
      }
    }
    if (w.held) { w.held = 0; b.anim = w.speed > 2.4 ? 'run' : 'walk'; this.leg(b, w); }
    if (a.state === 'idle' && left < 0.8) { this.next(b, w); return; }
    if (w.i < w.path.length - 1 && left < 0.9 && on > w.retry) {
      const nx = w.path[w.i + 1];
      if (this.hall.W.clear(at, nx) && this.passable(at, nx)) { w.i++; w.retry = -1; this.leg(b, w); return; }
      w.retry = on + 0.2;
    }
    if (left < w.best - 0.1) { w.best = left; w.still = 0; } else if ((w.still += dt) > 2) this.give(b, w);
  }
  private give(b: Body, w: Way) {
    const st = b.part.station, to = b.goal!;
    b.actor!.stop();
    if (!w.retried && !w.held && !b.alarm && !this.seeking && b.part.role !== 'teach') {
      const place = b.place;
      this.halt(b);
      if (this.setOff(b, true, { to, place, station: st, leave: b.leaving })) return;
    }
    this.settle(b, false);
    if (w.held && b.part.station) b.wait = b.stay = 1;
  }

  private overhear(dt: number) {
    this.hush -= dt;
    if (this.reply && (this.reply.t -= dt) <= 0) { this.reply.b.actor?.say(this.reply.text); this.reply = null; }
    if ((this.talkIn -= dt) > 0) return;
    this.talkIn = 2;
    const me = this.here;
    for (const b of this.bodies) {
      const g = b.part.group;
      if (!g || !b.actor || b.alarm || QUIET.has(b.place.info.kind) || dist(g.at, me) > 9 || !this.hall.W.sight(me, g.at)) continue;
      const other = this.bodies.find((o) => o !== b && o.actor && o.part.group === g);
      if (!other) continue;
      const [x, y] = exchange(this.rnd, b.place.use?.as ?? b.place.info.kind, this.hall.venue.crowd === 'student', this.hall.venue.setting);
      b.actor.say(x);
      this.reply = { b: other, text: y, t: 2.6 };
      this.talkIn = 25 + this.rnd() * 20;
      return;
    }
  }

  list(): Dweller[] {
    return this.bodies.map((b) => { const [x, z] = this.pos(b); const at = (b.way && this.hall.places[this.hall.W.roomAt([x, z])]) || b.place; return { id: b.id, role: b.part.role, room: at.info.room.id, kind: at.info.kind, x, z, moving: !!b.way && !b.way.held, anim: b.anim, outfit: b.part.look.outfit ?? '', gender: b.part.look.gender, genderRole: b.part.look.role }; });
  }
}

export function actFor(kind: string | undefined, a: Anim, role: string): Anim {
  if (!kind) return role === 'roam' || role === 'work' ? (/^(phone|phone_call|check_watch|drink|stretch|catch_breath|hands_on_hips|idle|dance)$/.test(a) ? a : 'phone') : a;
  if (/^(vending|atm|mailboxes|lockers|printer|arcade|serve_station|mixing_console)$/.test(kind)) return 'interact';
  if (/^(art|statue|aquarium|poster|display_case|wall_tv|stage|altar)$/.test(kind)) return a === 'look_up' || a === 'point' || a === 'drink' ? a : kind === 'statue' ? 'look_up' : a === 'hands_on_hips' || a === 'interact' ? 'hands_on_hips' : 'idle';
  if (/^(board|fireplace)$/.test(kind)) return a === 'drink' ? a : 'idle';
  if (/^(weights|squat_rack|weight_bench|climbing_wall|parallel_bars)$/.test(kind)) return a === 'interact' || a === 'phone' ? 'stretch' : a === 'pick_up' ? 'catch_breath' : a;
  if (a === 'phone' || a === 'check_watch') return a;
  if (/^(reception|counter|serving_counter|bar_counter)$/.test(kind)) return a === 'drink' ? a : a === 'idle' || a === 'look_up' ? a : 'interact';
  if (a === 'pick_up' || a === 'kneel') return a === 'pick_up' && /^(crates|washer)$/.test(kind) ? a : 'interact';
  return a === 'look_around' ? 'idle' : a;
}

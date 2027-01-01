import { yawFromDir } from '../../../core/geo.ts';
import { outlook } from '../../../core/outlook.ts';
import { finish, type Job } from '../actors/grid.ts';
import type { Agent, State } from '../agent.ts';
import { bandAt, type Band } from '../corridor.ts';
import type { Way } from '../footing/footing.ts';
import { roomAt } from '../footing/mend.ts';
import type { WEdge } from '../network.ts';
import type { Sim } from '../sim.ts';
import { clamp, dist, type Sample } from '../util.ts';
import { findWay, ground, onwardFrom, parkedAt, sound, type Ask, type Found, type Landing, type Parked, type ParkedNear } from './wayout.ts';

const EVERY = 0.5, RANGE = 100;
export const PATIENCE = 3, BEHIND = 2;
const PACING = 14;
const FAR = 58;
const SPACING = 0.15;

interface Watch {
  x: number; z: number; since: number; seen: number;
  lx: number; lz: number;
  px: number; pz: number; paced: number;
  tries: number; tx: number; tz: number; tried: number;
  rest: number;
  off?: number; waited?: number;
  gx?: number; gz?: number; gt?: number;
  goal?: Agent['goal']; best?: number; neared?: number;
}
interface Rescue { from: [number, number]; pts: number[]; i: number; held: number; car?: { v: Parked['v']; x: number; z: number }; cross: boolean; until: number; dropped?: boolean; best: number }

const lane: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, band: Band = { lo: 0, hi: 0, min: 0, max: 0 };
const watches = new WeakMap<Agent, Watch>();
const rescues = new WeakMap<Way, Rescue>();
const easing = new WeakMap<Agent, number>();
let eased = -1;

const walking = (s: State) => s === 'walk' || s === 'cross';
const gait = (a: Agent) => a.anim === 'walk' || a.anim === 'run' || a.anim === 'sprint';
const leaderOf = (a: Agent) => (a.group && a.group.leader !== a ? a.group.leader : null);

export function ease(a: Agent, b: Agent, now: number, usual: number) {
  if (now > eased || b.npc || b.state === 'sit' || b.state === 'down') return usual;
  return (easing.get(a) ?? -1) > now || (easing.get(b) ?? -1) > now ? Math.min(usual, 0.3) : usual;
}
function squeeze(a: Agent, now: number, t = 4) { easing.set(a, now + t); eased = Math.max(eased, now + t); }

function calmDown(a: Agent, now: number) { if (a.mind) a.mind.cool = Math.max(a.mind.cool, now + 8); }
const LOOKING = new Set<string>(['watch', 'avoid', 'point', 'gawk', 'gape', 'film', 'aside', 'startle', 'glance']);
const WAITING = 6;

function fresh(a: Agent) {
  a.stuck = 0; a.checkT = 0; a.checkX = a.position.x; a.checkZ = a.position.z; a.avoid = a.veer = 0; a.yield = 1; a.hold = 0; a.think = 0;
}

export const trail = { x: 0, z: 0 };
const trailed = new WeakMap<Agent, { r: Rescue; i: number; left: number }>();
export function trails(a: Agent, L: Agent, dt: number) {
  const way = L.goal?.way, now = way?.out ? rescues.get(way) : undefined;
  let t = trailed.get(a);
  if (now && t?.r !== now) trailed.set(a, (t = { r: now, i: -2, left: 8 }));
  if (!t) return false;
  const r = t.r;
  if (!now && (r.dropped || L.goal || (L.state !== 'walk' && L.state !== 'cross') || (t.left -= dt) < 0)) { trailed.delete(a); return false; }
  const p = a.position, at = (i: number, k: number) => (i < 0 ? r.from[k] : r.pts[i + k]);
  const end = now ? r.i : r.pts.length - 2;
  while (t.i < end && dist(at(t.i, 0) - p.x, at(t.i, 1) - p.z) < (t.i < 0 ? 1 : 0.5)) t.i += 2;
  if (t.i >= end) { if (!now) trailed.delete(a); return false; }
  trail.x = at(t.i, 0); trail.z = at(t.i, 1);
  return true;
}

export function followOut(sim: Sim, a: Agent, way: Way, dt: number) {
  const r = rescues.get(way);
  if (!r) return false;
  const p = a.position, host = sim.crowd.host, pts = r.pts, f = sim.focus;
  const gone = r.car && dist(r.car.v.position.x - r.car.x, r.car.v.position.z - r.car.z) > 2;
  if (r.held > 1.5 || sim.time > r.until || (gone && a.edge)) {
    rescues.delete(way); r.dropped = true;
    const e = a.edge;
    a.goal = null; fresh(a);
    if (e) { const s = e.line.project(p.x, p.z); host.setEdge(a, e, a.dir, a.dir > 0 ? s : e.len - s); }
    if (r.held > 1.5) { const w = watches.get(a); if (w) { w.x = p.x; w.z = p.z; w.since = sim.time - PATIENCE; } }
    return true;
  }
  while (r.i < pts.length - 2 && dist(pts[r.i] - p.x, pts[r.i + 1] - p.z) < 0.3) { r.i += 2; r.best = Infinity; }
  way.i = r.i;
  const tx = pts[r.i], tz = pts[r.i + 1], dx = tx - p.x, dz = tz - p.z, d = dist(dx, dz) || 1;
  if (d < r.best - 0.15) { r.best = d; r.held = Math.max(0, r.held - 0.5); } else r.held += dt;
  const road = sim.footing.lanes.on(p.x, p.z);
  a.state = road || (r.cross && a.edge?.kind === 'crossing') ? 'cross' : 'walk';
  const pace = sim.crowd.pace(a), sp = a.state === 'cross' ? Math.max(pace * 1.2, 1.7) : Math.max(pace, 1.2);
  if (f.onFoot && a.dist < 3) host.steer(a, tx, tz, sp, dt);
  else {
    const k = Math.min(1, dt * 8);
    a.velocity.x += ((dx / d) * sp - a.velocity.x) * k; a.velocity.z += ((dz / d) * sp - a.velocity.z) * k;
    host.move(a, dt);
    if (a.speed > 0.2) a.face = yawFromDir(a.velocity.x, a.velocity.z);
    a.anim = a.speed < 0.25 ? 'idle' : a.speed < 2.3 ? 'walk' : 'run';
  }
  return true;
}

export class Recovery {
  private sim: Sim;
  private near: ParkedNear;
  private leaveGroup: (a: Agent) => void;
  private leaveSpot: (a: Agent) => void;
  private job: { a: Agent; x: number; z: number; t: number; run: Job<Found>; then: (got: Found) => void } | null = null;
  private clock = 0;
  private next = 0;
  readonly tally = { round: 0, aside: 0, parted: 0, squeezed: 0, skipped: 0, back: 0, rested: 0, removed: 0, early: 0 };

  constructor(sim: Sim, near: ParkedNear, leaveGroup: (a: Agent) => void, leaveSpot: (a: Agent) => void) {
    this.sim = sim; this.near = near; this.leaveGroup = leaveGroup; this.leaveSpot = leaveSpot;
  }

  update(dt: number) {
    if (outlook.thin && !this.sim.wanted) { this.job = null; return; }
    const list = this.sim.agents, n = list.length;
    if (this.job) this.carry();
    if (!n || this.sim.populating) return;
    const i0 = Math.floor(this.clock * n);
    this.clock = Math.min(1, this.clock + dt / EVERY);
    const i1 = Math.floor(this.clock * n);
    if (this.clock >= 1) this.clock = 0;
    for (let i = i1 - 1; i >= i0; i--) {
      const a = list[i];
      if (a && a.alive && a.dist < RANGE && !a.npc) this.look(a);
    }
  }

  private get ready() { return !this.job && this.sim.time >= this.next; }
  private turn(held: number) {
    if (this.ready) return true;
    if (held < PATIENCE + 3) return false;
    if (this.job) this.carry(true);
    return true;
  }

  private moveOn(a: Agent, L: Agent) {
    const c = this.sim.crowd, act = L.mind?.act;
    if (!act) { L.timer = Math.min(L.timer, 0.5 + (L.id % 4) * 0.4); return; }
    if (act && LOOKING.has(act.kind) && act.show === L.state && !act.loose) { calmDown(L, c.now); c.end(L); return; }
  }

  private search(a: Agent, ask: Ask, then: (got: Found) => void) {
    this.next = this.sim.time + SPACING;
    const run = findWay(this.sim, a, this.near, ask);
    if (!this.sim.host().world.harvest) { then(finish(run)); return; }
    this.sim.far?.retain(a, 2);
    this.job = { a, x: a.position.x, z: a.position.z, t: this.sim.time, run, then };
  }

  private carry(all = false) {
    const j = this.job!, a = j.a, end = all || this.sim.time - j.t > 0.6 ? Infinity : performance.now() + 0.8;
    if (!a.alive || !walking(a.state) || a.mind?.act || a.passage || leaderOf(a) || dist(a.position.x - j.x, a.position.z - j.z) > 1.5) {
      this.job = null;
      const w = watches.get(a);
      if (w && a.mind?.act) { w.since = this.sim.time - PATIENCE; w.tries = Math.max(0, w.tries - 1); }
      return;
    }
    do {
      const r = j.run.next();
      if (r.done) { this.job = null; j.then(r.value); return; }
    } while (performance.now() < end);
  }

  private look(a: Agent) {
    const now = this.sim.time, { x, z } = a.position;
    let w = watches.get(a);
    if (!w || now - w.seen > 2 || now < w.seen) {
      watches.set(a, { x, z, since: now, seen: now, lx: x, lz: z, px: x, pz: z, paced: now, tries: w?.tries ?? 0, tx: w?.tx ?? x, tz: w?.tz ?? z, tried: w?.tried ?? -100, rest: 0 });
      return;
    }
    const moved = dist(x - w.lx, z - w.lz), gapT = now - w.seen;
    w.seen = now; w.lx = x; w.lz = z;
    const L = leaderOf(a), st = a.state;
    const busy = !!a.mind?.act || !!a.passage || a.sheltered || a.mind?.rider === 'on';
    if (!busy && moved < 0.03 && gait(a) && st !== 'dodge' && st !== 'hit' && st !== 'down') {
      a.anim = 'idle'; a.speed = 0;
      if (!walking(st)) a.velocity.x = a.velocity.z = 0;
    }
    if (w.gx === undefined || !gait(a) || dist(x - w.gx, z - w.gz!) > 0.3) { w.gx = x; w.gz = z; w.gt = now; }
    else if (!busy && now - w.gt! > 1.2 && walking(st)) { a.anim = 'idle'; }
    const free = !busy && walking(st) && (!L || (walking(L.state) && !L.mind?.act && !L.passage));
    if (L && walking(st) && !busy && (L.mind?.act || (L.state === 'chat' && !L.spot))) {
      w.waited = moved > 0.4 ? 0 : (w.waited ?? 0) + gapT;
      if (w.waited > WAITING) { w.waited = 0; this.moveOn(a, L); }
    } else if (w.waited && (moved > 0.4 || !L)) w.waited = 0;
    if (!free) {
      w.goal = null;
      const brief = (a.mind?.act || L?.mind?.act || st === 'dodge' || st === 'greet') && !a.passage && dist(x - w.x, z - w.z) <= 1.2 && (w.off ?? 0) < 8;
      if (brief) { w.off = (w.off ?? 0) + gapT; w.since += gapT; w.paced += gapT; return; }
      w.off = 0; w.x = w.px = x; w.z = w.pz = z; w.since = w.paced = now; return;
    }
    if (w.off && dist(x - w.x, z - w.z) > 0.8) w.off = 0;
    if (dist(x - w.x, z - w.z) > 0.8) { w.x = x; w.z = z; w.since = now; }
    if (dist(x - w.px, z - w.pz) > 4) { w.px = x; w.pz = z; w.paced = now; }
    if (w.tries && (dist(x - w.tx, z - w.tz) > 8 || now - w.tried > 60)) w.tries = 0;

    const held = now - w.since, pacing = now - w.paced > PACING;
    if (L) {
      const gap = dist(L.position.x - x, L.position.z - z);
      const lw = watches.get(L), lead = lw ? now - lw.since : 0;
      if ((held > BEHIND && gap > 2.2 && lead < BEHIND) || held > PATIENCE + 2.5 || (pacing && lw && now - lw.paced < PACING * 0.5)) {
        if (!this.turn(held)) return;
        this.leaveGroup(a); this.tally.parted++;
        a.state = st === 'cross' && a.edge?.kind === 'crossing' ? 'cross' : 'walk';
        fresh(a);
        if (a.edge) { const s = a.edge.line.project(x, z); this.sim.crowd.host.setEdge(a, a.edge, a.dir, a.dir > 0 ? s : a.edge.len - s); }
        this.help(a, w, false);
      }
      return;
    }
    const g = a.goal;
    let circling = false;
    if (g && !g.way?.out && !g.way?.pts.length) {
      const d = dist(g.x - x, g.z - z);
      if (w.goal !== g || d > 3 || d < w.best! - 0.25) { w.goal = g; w.best = d; w.neared = now; }
      else circling = now - w.neared! > PATIENCE + 1;
    } else w.goal = null;
    if (held > (w.tries ? PATIENCE - 0.5 : PATIENCE) || pacing || circling) {
      if (!this.turn(held)) return;
      w.goal = null;
      this.help(a, w, pacing && held < PATIENCE);
      return;
    }
    if (a.dist > FAR && !a.goal && a.edge && now > w.rest && this.ready) this.foresee(a, w);
  }

  private foresee(a: Agent, w: Watch) {
    const p = a.position, list = this.near(p.x, p.z);
    if (!list.length) return;
    let e = a.edge!, dir = a.dir, s0 = a.s;
    const sim = this.sim;
    if (!sound(e)) return;
    const q = e.line.sample(dir > 0 ? s0 : e.len - s0, lane), side = ((p.z - q.z) * q.dx - (p.x - q.x) * q.dz) * dir;
    for (let d = 0.5; d <= 4; d += 0.5) {
      if (s0 + d > e.len) {
        const c = onwardFrom(sim, e, dir, a.next);
        if (!c || (c.kind === 'crossing' && e.kind !== 'crossing')) return;
        s0 -= e.len; dir = c.a === (dir > 0 ? e.b : e.a) ? 1 : -1; e = c;
      }
      const s = Math.min(e.len, s0 + d);
      e.line.sample(dir > 0 ? s : e.len - s, lane);
      bandAt(e, s, dir, band);
      const o = clamp(side, band.min, band.max) * dir;
      const car = parkedAt(this.near, lane.x - lane.dz * o, lane.z + lane.dx * o, p.y, 0.3);
      if (!car) continue;
      w.rest = sim.time + 6;
      this.search(a, { aside: Infinity, reach: 16, least: d + 2 }, (got) => { if (got && !a.goal) { this.send(a, got.pts, got.to, car); this.tally.early++; } });
      return;
    }
  }

  get standing() { return this.near; }
  lead(a: Agent, pts: number[], to: Landing) { this.send(a, pts, to); }

  private send(a: Agent, pts: number[], to: Landing, car?: Parked, ignore?: string) {
    if (a.far >= 0) this.sim.far.promote(a, 4);
    const sim = this.sim, way: Way = { pts, i: 0, tries: 1, out: true };
    let len = 0, x = a.position.x, z = a.position.z;
    for (let i = 0; i < pts.length; i += 2) { len += dist(pts[i] - x, pts[i + 1] - z); x = pts[i]; z = pts[i + 1]; }
    rescues.set(way, { from: [a.position.x, a.position.z], pts, i: 0, held: 0, best: Infinity, cross: to.e.kind === 'crossing', until: sim.time + len * 1.5 + 6, car: car && { v: car.v, x: car.x, z: car.z } });
    this.leaveSpot(a);
    sim.crowd.host.setEdge(a, to.e, to.dir, to.s);
    a.goal = { x: to.x, z: to.z, then: 'route', way, free: ignore };
    fresh(a); a.adrift = 0; a.resume = 'walk';
    if (a.timer < 15) a.timer = 20;
    calmDown(a, sim.crowd.now);
    squeeze(a, sim.time, Math.min(8, len + 2));
  }

  private help(a: Agent, w: Watch, pacing: boolean) {
    const sim = this.sim, now = sim.time, p = a.position, host = sim.crowd.host, g = a.goal;
    w.x = w.px = p.x; w.z = w.pz = p.z; w.since = w.paced = now;
    if (!w.tries) { w.tx = p.x; w.tz = p.z; }
    const tries = w.tries++;
    w.tried = now; w.off = 0;
    calmDown(a, sim.crowd.now);
    if (tries >= 3) { this.giveUp(a, tries); return; }
    if (a.mind?.errand && (tries > 0 || pacing)) sim.crowd.living.done(a);

    if (g && tries === 0) {
      const d = dist(g.x - p.x, g.z - p.z);
      if (g.then === 'via' && !a.spot && g.next && d < 2.5 && !sim.obs.hits(p.x, p.z, 0.25)) {
        a.goal = { ...g.next, then: 'route' }; fresh(a); this.tally.skipped++;
        return;
      }
      if (g.then === 'route' && a.edge && d < 2.5 && !g.way?.detour && sound(a.edge) && ground(sim, a, this.near, 1).clear(p.x, p.z, g.x, g.z)) {
        a.goal = null; fresh(a); squeeze(a, now); this.tally.skipped++;
        return;
      }
    }
    const e = a.edge;
    if (e && (e.deck || e.passage || (e.through && !e.corridor?.solid) || (e.clipped && !e.corridor?.spine))) {
      if (tries === 0 && this.jostled(a)) { squeeze(a, now); fresh(a); this.tally.squeezed++; return; }
      if (tries < 2 && this.turnBack(a, e)) return;
      this.giveUp(a, tries);
      return;
    }
    if (e && !g && tries === 0 && !pacing && this.jostled(a) && this.openAhead(a, e)) {
      squeeze(a, now); fresh(a); this.tally.squeezed++;
      return;
    }
    const ignore = g?.free !== undefined && sim.obs.hits(p.x, p.z, 0.3) ? g.free : undefined;
    const car = parkedAt(this.near, p.x, p.z, p.y, 1.2);
    this.search(a, { aside: pacing || tries > 1 ? 1 : g ? 2 : 7, least: tries > 1 ? 5 : 3.5, ignore, limit: tries > 0 ? 2200 : 1400 }, (got) => {
      w.since = w.paced = sim.time;
      if (got) {
        if (!got.to.on && a.mind?.errand) sim.crowd.living.done(a);
        this.send(a, got.pts, got.to, car, ignore);
        if (got.to.on) this.tally.round++; else this.tally.aside++;
        return;
      }
      if (e && !g && tries < 2 && this.turnBack(a, e)) return;
      if (!e && tries === 0 && !sim.footing.lanes.on(p.x, p.z) && g) { this.leaveSpot(a); a.goal = null; fresh(a); host.rejoin(a); return; }
      this.giveUp(a, tries);
    });
  }

  private jostled(a: Agent) {
    const p = a.position;
    for (const b of this.sim.near(p.x, p.z, 1.6)) if (b !== a && !b.npc && b.state !== 'sit' && (!a.group || b.group !== a.group)) return true;
    return false;
  }

  private openAhead(a: Agent, e: WEdge) {
    const s = Math.min(e.len, a.s + 3), to = roomAt(e, a.dir > 0 ? s : e.len - s);
    return ground(this.sim, a, this.near, 1).clear(a.position.x, a.position.z, to.x, to.z);
  }

  private turnBack(a: Agent, e: WEdge) {
    const sim = this.sim, dir = -a.dir, s = e.len - a.s;
    if (e.len - s > 2) sim.crowd.host.setEdge(a, e, dir, s);
    else {
      const n = dir > 0 ? e.b : e.a, c = onwardFrom(sim, e, dir) ?? n.edges.find((o) => o !== e && !o.corridor?.closed);
      if (!c) return false;
      sim.crowd.host.setEdge(a, c, c.a === n ? 1 : -1, 0);
    }
    fresh(a);
    a.state = a.edge!.kind === 'crossing' ? 'cross' : 'walk';
    this.tally.back++;
    return true;
  }

  private giveUp(a: Agent, tries: number) {
    const sim = this.sim, p = a.position, host = sim.crowd.host;
    const seen = sim.classChange.doors.watched(p.x, p.y, p.z) || (a.dist < 30 && host.visible(p.x, p.z));
    const road = sim.footing.lanes.on(p.x, p.z) || a.state === 'cross';
    if (!seen || (tries >= 3 && a.dist > 60) || (road && tries >= 6)) { sim.remove(a); this.tally.removed++; return; }
    if (road) {
      if (a.edge && !a.goal && this.turnBack(a, a.edge)) return;
      host.release(a); a.edge = null; host.rejoin(a);
      return;
    }
    host.release(a);
    fresh(a);
    a.resume = 'walk'; a.velocity.x = a.velocity.z = a.speed = 0;
    const phone = (a.id + tries) % 3 !== 0;
    a.state = phone ? 'phone' : 'idle'; a.anim = phone ? 'phone' : 'idle';
    a.timer = 12 + ((a.id * 7 + tries * 5) % 14);
    this.tally.rested++;
  }
}

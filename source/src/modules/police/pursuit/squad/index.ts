
import type { XZ } from '../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import type { DriveGoal } from '../../driver.ts';
import { clamp, dist, isStreet, Path, smooth, type Snap } from '../../nav.ts';
import type { Roster } from '../../nchase2/team.ts';
import type { Cruiser } from '../../tactics/host.ts';
import { chaseSpeed, PRESSURE } from '../../tactics/pressure.ts';
import { shortStreet } from '../../tactics/radio.ts';
import type { Chase, Layer, MakeLayer } from '../api.ts';
import { Calls, type Call } from './calls.ts';
import { beside, join, parallel, stretchBeside, walk, ways, type Lane, type Way } from './streets.ts';

export const SQUAD = {
  rank: 5,
  think: 0.4,
  parallel: [0, 0, 1, 1, 2, 2],
  near: 55, far: 220, run: 140,
  detour: 200,
  arrive: 16,
  station: 35, push: 12,
  stint: 35, rest: 3,
  lone: [0, 0, 0.35, 0.5, 0.6, 0.6],
  wing: { hold: 14, rest: 3, at: -1.5 },
  margin: 22, settle: 1.6, tenure: 6,
  dark: 0.8, carry: 7,
  talk: 7,
  shaky: 0.6,
  hang: 22,
};

export type Role = 'lead' | 'wing' | 'front' | 'parallel' | 'backup' | 'split';

export interface Member {
  c: Cruiser; role: Role;
  t: number;
  cost: number; d: number; al: number; lat: number;
  path: Path | null;
  side: number; on: number; fx: number; fz: number; end: (Snap & { fwd: boolean }) | null;
  way: Way | null;
  rest: number; slow: number; yield: number; wait: number;
}

interface Inner { live?: number; spokeAt?: number; nextFront?: number }
type Car = Cruiser & { goal?: XZ; fix?: number; check?: number; crew?: number };

export class Squad implements Layer {
  readonly name = 'squad';
  readonly members = new Map<Cruiser, Member>();
  lead: Member | null = null;
  handovers = 0;
  split = false;
  private C: Chase;
  private I: Inner;
  private roster: Roster<Cruiser> = { wing: null, ...SQUAD.wing, swap: null, swapped: (c) => this.swap(c) };
  private calls: Calls;
  private rng: () => number;
  private clock = 0;
  private acc = 0;
  private on = false;
  private driving = false;
  private x = 0; private z = 0; private fx = 0; private fz = -1; private sp = 0;
  private rival: Member | null = null;
  private pressed = 0;
  private spoke = -99;
  private pending: { k: Call; c: Cruiser; until: number; street?: string } | null = null;
  private wide = false;
  private phase = 0;
  private splitFor = 0;
  private anchor: XZ = [0, 0];
  private plan = true;
  private off = 0;
  private tried = false;
  private quick = false;
  private nextArrive = 0;
  private flip = 1;

  constructor(C: Chase) {
    this.C = C; this.I = C.tac as unknown as Inner;
    this.rng = C.ctx.rng('police-squad');
    this.calls = new Calls(this.rng());
    const t = C.tac, K = t.cutoff;
    if (K) {
      const update = K.update.bind(K);
      K.update = (dt, level, from, x, z, fx, fz, speed, units, busy) => update(dt, level, from, x, z, fx, fz, speed, units, this.on ? (u) => busy(u) || !!this.members.get(u)?.path : busy);
    }
    if (t.reinforce) {
      const reinforce = t.reinforce.bind(t);
      t.reinforce = (active) => (this.on ? this.arrive(active) : null) ?? reinforce(active);
    }
  }

  role(c: Cruiser): Role | null { return this.members.get(c)?.role ?? null; }
  shadows(x: number, z: number) {
    const side = this.sideOf(x, z);
    for (const m of this.members.values()) if (m.role === 'parallel' && m.side === side) return true;
    return false;
  }
  private sideOf(x: number, z: number) { return Math.sign(-(x - this.x) * this.fz + (z - this.z) * this.fx); }
  private covered(taken: Set<number>) { for (const [x, z] of this.C.layer<Layer & { covers?: XZ[] }>('cutoff')?.covers ?? []) taken.add(this.sideOf(x, z)); }

  reset() {
    this.stand();
    this.handovers = 0; this.driving = this.tried = false; this.spoke = -99; this.clock = this.acc = 0; this.nextArrive = this.C.ctx.time + 6;
  }

  private stand() {
    for (const m of this.members.values()) this.drop(m);
    this.members.clear(); this.lead = this.rival = null; this.pressed = 0; this.split = false; this.pending = null; this.off = 0; this.quick = false;
    this.roster.wing = this.roster.swap = null;
    const t = this.C.tac;
    if (t.team?.roster === this.roster) t.team.roster = null;
    if (t.pacer?.mayPass === this.mayPass) t.pacer.mayPass = null;
    this.on = false;
  }

  private mayPass = (u: object) => {
    const m = this.members.get(u as Cruiser);
    return !m || this.members.size < 2 || (m !== this.lead && !m.path && !this.C.holder(m.c));
  };

  update(dt: number) {
    const C = this.C, h = C.h, t = C.tac;
    if (h.seen) this.driving = !!C.car;
    const thrown = C.shaken || t.evasion.off >= 0 || t.disguised;
    if (!this.driving || C.idle || C.scripted || thrown || !h.everSeen || C.level < 2 || (h.seen && !C.car)) { if (this.on) this.stand(); return; }
    if (!this.on) {
      if (h.wanted.searching && (this.tried || C.belief.dark > 6)) return;
      this.on = true;
      t.pacer.mayPass = this.mayPass;
      this.wide = this.rng() < SQUAD.lone[C.level]; this.phase = 0;
    }
    if (this.pending && this.say(this.pending.k, this.pending.c, this.pending.street)) this.pending = null;
    else if (this.pending && C.ctx.time > this.pending.until) this.pending = null;
    this.acc += dt;
    if ((this.clock -= dt) > 0) return;
    this.clock = SQUAD.think;
    const step = this.acc; this.acc = 0;
    this.think(step);
  }

  private think(dt: number) {
    const C = this.C, h = C.h, B = C.belief, w = h.wanted;
    const [x, z] = h.seen ? B.seenAt : h.known, [vx, vz] = h.seen ? B.seenVel : h.knownVel, sp = Math.hypot(vx, vz);
    this.x = x; this.z = z; this.sp = sp;
    if (sp > 3) { this.fx = vx / sp; this.fz = vz / sp; }
    this.plan = true;

    for (const c of h.cars) if (c.mode === 'chase' || c.mode === 'search') this.member(c);
    for (const m of this.members.values()) {
      const c = m.c, ox = c.d.x - x, oz = c.d.z - z;
      m.t += dt; m.rest -= dt; m.yield -= dt; m.wait -= dt;
      m.d = Math.hypot(ox, oz); m.al = ox * this.fx + oz * this.fz; m.lat = -ox * this.fz + oz * this.fx;
      m.cost = this.cost(m);
      if (m.path && (C.holder(c) !== this.name || C.busy(c) || c.d.path !== m.path)) this.set(m, 'backup', SQUAD.rest);
    }

    if (this.split) {
      if (h.seen && !w.searching) this.regroup();
      else { this.spread(dt); return; }
    }
    if (h.seen) this.tried = false;
    else if (!this.tried && B.dark >= SQUAD.dark) { this.tried = true; if (this.fan()) return; }
    if (w.searching) { this.stand(); return; }

    this.choose(dt);
    for (const m of [...this.members.values()]) if (!this.here(m)) { this.drop(m); this.members.delete(m.c); }
    this.assign(dt);
  }

  private member(c: Cruiser) {
    let m = this.members.get(c);
    if (!m) this.members.set(c, (m = { c, role: 'backup', t: 0, cost: 0, d: 0, al: 0, lat: 0, path: null, side: 0, on: 0, fx: 0, fz: 0, end: null, way: null, rest: 0, slow: 0, yield: 0, wait: 0 }));
    return m;
  }

  private here(m: Member) { const c = m.c as Car; return this.C.h.cars.includes(c) && (c.mode === 'chase' || c.mode === 'search') && c.v.health > 0 && c.crew !== 0; }
  private other(m: Member) { const by = this.C.holder(m.c); return by !== null && by !== this.name; }
  private crashed(m: Member) {
    const c = m.c;
    return !this.here(m) || c.v.kinematic === false || this.C.holder(c) === 'bait';
  }
  private stuck(m: Member) { return m.c.d.stuck > 3; }
  private away(m: Member) { const t = this.C.tac; return this.other(m) || t.cutoff.posts.has(m.c) || t.cuts.cut.has(m.c) || m.c.pulling; }

  private cost(m: Member) {
    const [ux, uz] = yawForward(m.c.d.yaw), same = ux * this.fx + uz * this.fz;
    return m.d + (m.al > 6 ? 20 + m.al : 0) + (1 - same) * 14 + Math.max(0, Math.abs(m.lat) - 12) * 0.6 + (m.c.sees ? 0 : 12) + (m.yield > 0 ? 25 : 0) + (this.stuck(m) ? 60 : 0);
  }

  private choose(dt: number) {
    const t = this.C.tac, L = this.lead;
    let best: Member | null = null;
    for (const m of this.members.values()) {
      if (m === L || this.crashed(m) || this.stuck(m) || this.away(m) || m.c === t.pacer.unit) continue;
      if (!best || m.cost < best.cost) best = m;
    }
    if (!L) { if (best) this.take(best, null); return; }
    const down = this.crashed(L);
    if (!down && (this.away(L) || L.c === t.pacer.unit)) {
      if (best && (L.c === t.pacer.unit || t.cutoff.posts.has(L.c) || t.cuts.cut.has(L.c) || L.d > 60)) this.take(best, null);
      return;
    }
    if (!best) { if (!this.here(L)) this.lead = null; return; }
    if (down) { if (best.d >= 160 && !this.here(L)) this.take(best, null); else if (best.d < 160) this.take(best, L.c.v.kinematic === false || L.c.v.health <= 0 || this.C.holder(L.c) === 'bait' ? 'crashed' : L.d < 120 && best.d < 80 ? 'behind' : null); return; }
    const busy = t.bumper.unit === L.c || t.box.has(L.c);
    if (!busy && L.t > SQUAD.tenure && best.cost + SQUAD.margin < L.cost && best.d < 90 && (L.d > 30 || L.al > 10 || this.stuck(L) || (this.quick && !L.c.sees))) {
      this.pressed = this.rival === best ? this.pressed + dt : dt; this.rival = best;
      if (this.quick || this.pressed >= SQUAD.settle) this.take(best, best.role === 'parallel' || best.side ? 'turned' : 'behind');
    } else { this.pressed = 0; this.rival = null; }
    this.quick = false;
  }

  private take(m: Member, why: Call | null) {
    const old = this.lead;
    if (old && old !== m) { this.set(old, 'backup'); old.yield = why ? 6 : 0; old.side = 0; }
    this.set(m, 'lead'); m.side = 0; m.yield = 0;
    this.lead = m; this.pressed = 0; this.rival = null;
    if (!why) return;
    this.handovers++;
    this.call(why, m.c, undefined, true);
    this.moment('handover', m.c, why);
  }

  private swap(c: Cruiser) {
    const L = this.lead, next = [...this.members.values()].find((m) => m.role === 'wing');
    if (!L || L.c !== c || !next) return;
    this.set(next, 'lead'); this.set(L, 'wing'); this.lead = next; this.pressed = 0;
    next.c.rank = 0; c.rank = 1;
  }

  private set(m: Member, role: Role, rest = 0) {
    if (m.path) this.drop(m);
    if (m.role !== role) m.t = 0;
    m.role = role; m.way = null; m.end = null; m.slow = 0;
    if (rest) m.rest = rest;
    if (role !== 'parallel' && role !== 'backup') m.side = 0;
  }

  private drop(m: Member) {
    if (!m.path) return;
    const c = m.c as Car;
    if (c.d.path === m.path) {
      c.repath = 0; c.fix = m.path.len;
      if (c.mode === 'chase') c.goal = [c.d.x + 999, c.d.z]; else c.age = Math.max(c.age, 3);
    }
    m.path = null;
    this.C.free(c, this.name);
  }

  private drive(m: Member, pts: XZ[]) {
    if (pts.length < 2 || !this.C.claim(m.c, this.name, SQUAD.rank)) return false;
    const c = m.c as Car;
    c.d.setPath(smooth(pts, 8));
    m.path = c.d.path; c.cutting = false; c.fix = m.path?.len ?? 0; c.check = 0; c.goal = pts[pts.length - 1];
    return !!m.path;
  }


  private assign(dt: number) {
    const C = this.C, h = C.h, t = C.tac, L = this.lead, lvl = C.level;
    const street = this.sp > 7 ? h.onStreet(this.x, this.z, 3) : null;
    const steady = !!street && isStreet(street.edge.road) && Math.abs(street.dx * this.fx + street.dz * this.fz) > 0.85;
    this.off = steady ? 0 : this.off + dt;
    const most = this.most();

    const spare: Member[] = [];
    let front = false, out = 0;
    const taken = new Set<number>();
    this.covered(taken); out = taken.size;
    for (const m of this.members.values()) {
      if (m === L) continue;
      if (m.c === t.pacer.unit) { this.set(m, 'front'); front = true; continue; }
      if (m.role === 'front') this.set(m, 'backup');
      if (this.away(m) || this.crashed(m) || this.stuck(m)) { if (m.role !== 'backup') this.set(m, 'backup'); continue; }
      if (m.role === 'parallel') {
        if (out < most && this.keep(m, dt)) { out++; taken.add(m.side); continue; }
        const side = m.side;
        this.set(m, 'backup', Math.abs(m.lat) > SQUAD.near && m.al > -60 && m.c.d.stuck < 2 ? 1 : SQUAD.rest); m.side = side; m.wait = 4;
      }
      if (m.wait <= 0) m.side = 0;
      spare.push(m);
    }
    spare.sort((a, b) => a.cost - b.cost);

    if ((this.phase += dt) > 24) { this.phase = 0; this.wide = this.rng() < SQUAD.lone[lvl]; }
    const total = spare.length + out;
    let wings = C.allows('flank') ? 1 : 0;
    if (total === 1) {
      const m = spare[0];
      const wide = m ? Math.abs(m.lat) > 40 || ((front || this.wide) && m.d > 22 && t.team.flank?.u !== m.c) : true;
      if (most && wide && (!m || m.rest <= 0)) wings = 0;
    }

    let wing = wings ? spare.find((m) => m.role === 'wing' && m.d < 90) ?? null : null;
    if (wings && !wing) wing = spare.find((m) => m.d < 80 && Math.abs(m.lat) < 30 && m.al < 10 && m.wait <= 0) ?? null;
    for (const m of spare) {
      if (m === wing) { this.set(m, 'wing'); continue; }
      if (m.role === 'wing') this.set(m, 'backup');
      if (out < most && steady && this.plan && m.rest <= 0 && L && L.d < 80 && this.sp > 9 && m.d < 220 && !C.busy(m.c)) {
        this.plan = false;
        if (this.send(m, taken)) { out++; taken.add(m.side); continue; }
        m.rest = 2.5;
      }
    }
    if (!wing && total === 1 && C.allows('flank') && spare[0]?.role === 'backup' && spare[0].d < 80 && spare[0].al < 15) { wing = spare[0]; this.set(wing, 'wing'); }
    this.roster.wing = wing?.c ?? null;
    this.roster.swap = wing && L && wing.al < L.al && wing.d < 45 && !this.other(L) && !C.busy(L.c) ? L.c : null;
    t.team.roster = this.members.size > 1 ? this.roster : null;

    if (L) L.c.rank = 0;
    let r = 1;
    if (wing) wing.c.rank = r++;
    for (const m of spare) if (m !== wing && m.role === 'backup') m.c.rank = r++;
    for (const m of this.members.values()) if (m.role === 'parallel') m.c.rank = r++;
  }

  private snap(c: Cruiser) {
    const G = this.C.h.roads;
    return G.snap(c.d.x, c.d.z, 12, (e) => isStreet(e.road) && G.comp(e) === G.main);
  }

  private most() { const C = this.C; return !C.allows('flank') || C.h.wanted.fatigue > 0.75 ? 0 : SQUAD.parallel[C.level]; }
  private fresh() { return this.C.tac.evasion.share(this.C.level) < SQUAD.shaky; }
  private rules() { return { near: SQUAD.near, far: SQUAD.far, run: SQUAD.run, legal: this.C.level < 3 }; }

  private send(m: Member, taken: Set<number>) {
    const C = this.C, d = m.c.d, me = this.snap(m.c);
    if (!me || m.al < -90 || m.al > 140 || !this.fresh()) return false;
    const [ux, uz] = yawForward(d.yaw);
    const first = Math.abs(m.lat) > 3 ? Math.sign(m.lat) : -this.flip;
    for (const side of [first, -first]) {
      if (taken.has(side) || (side !== first && Math.abs(m.lat) > 25)) continue;
      const lane = parallel(C.h.roads, me, ux, uz, this.x, this.z, this.fx, this.fz, side, this.rules());
      if (!lane || !C.h.obs.inBounds(lane.end.x, lane.end.z, 10)) continue;
      if (lane.on > SQUAD.detour || lane.on - m.al > SQUAD.detour + 40) continue;
      return this.go(m, lane);
    }
    return false;
  }

  private go(m: Member, lane: Lane) {
    if (!this.drive(m, lane.pts)) return false;
    m.role = 'parallel'; m.t = 0; m.side = this.flip = lane.side; m.on = lane.on; m.fx = this.fx; m.fz = this.fz; m.end = lane.end; m.slow = 0;
    const name = shortStreet(lane.name);
    this.call('parallel', m.c, name);
    this.moment('parallel', m.c, name);
    return true;
  }

  private arrive(active: number): Cruiser | null {
    const C = this.C, h = C.h, now = C.ctx.time, most = this.most(), L = this.lead;
    if (!most || active < 1 || this.split || !h.seen || !L || L.d > 80 || this.sp < 10 || now < this.nextArrive || now < (this.I.nextFront ?? 0)) return null;
    if ((this.I.live ?? 0) > 0.3 || !this.fresh()) return null;
    const taken = new Set<number>();
    for (const m of this.members.values()) if (m.role === 'parallel') taken.add(m.side);
    this.covered(taken);
    if (taken.size >= most) return null;
    if (active === 1 && !this.wide) return null;
    const here = h.onStreet(this.x, this.z, 3);
    if (!here || !isStreet(here.edge.road)) return null;
    this.nextArrive = now + 3;
    const G = h.roads, R = this.rules(), comp = G.comp(here.edge);
    for (const side of [-this.flip, this.flip]) {
      if (taken.has(side)) continue;
      for (const al of [60, 100, 30]) {
        const s = beside(G, this.x, this.z, this.fx, this.fz, side, al, R, comp);
        if (!s || s.edge.road.bridge || !h.obs.inBounds(s.x, s.z, 10) || h.inView(s.x, s.z) || C.ctx.services.vehicles?.near(s.x, s.z, 12).length) continue;
        const w = stretchBeside(G, s, this.x, this.z, this.fx, this.fz, side, R, R.run + 160);
        if (!w || w.len < R.run) continue;
        const k = s.fwd ? 1 : -1, c = h.makeCar(s.x, s.z, yawFromDir(s.dx * k, s.dz * k), 'chase');
        if (!c) return null;
        h.enlist(c); c.d.speed = clamp(this.sp, 10, 24);
        const m = this.member(c);
        if (!this.go(m, { side, off: s.off, pts: w.pts, on: 0, end: w.end, name: s.edge.road.name })) return c;
        this.nextArrive = now + SQUAD.arrive;
        this.I.nextFront = now + PRESSURE[C.level].front;
        return c;
      }
    }
    return null;
  }

  private keep(m: Member, dt: number) {
    const C = this.C, d = m.c.d, L = this.lead;
    m.slow = this.sp < 5 ? m.slow + dt : 0;
    if (this.fx * m.fx + this.fz * m.fz < 0.7 && this.sp > 5) return false;
    if (m.slow > 2.5 || this.off > 4 || d.stuck > 2 || m.t > SQUAD.stint || m.d > 280) return false;
    if (L && L.d > 160 && m.t > 10) return false;
    if (d.s > m.on && m.al < -150) return false;
    if (d.s > m.on && Math.abs(m.al) < 50) C.teach('squad-parallel', `A cruiser is shadowing you one block ${m.side > 0 ? 'right' : 'left'}. Turn the other way`, 4);
    if (d.remaining < 90 && this.plan && m.end) {
      this.plan = false;
      const w = walk(C.h.roads, m.end, m.end.fwd, 200);
      if (w.len < 40 || (w.end.x - m.end.x) * m.fx + (w.end.z - m.end.z) * m.fz < w.len * 0.7) { m.end = null; return d.remaining > 30; }
      const p = m.path!, a = p.at(d.s), kept: XZ[] = [[a.x, a.z]];
      for (let i = 0; i < p.pts.length; i++) if (p.cum[i] > d.s + 1) kept.push(p.pts[i]);
      const on = Math.max(0, m.on - d.s);
      if (!this.drive(m, join(kept, w.pts))) return false;
      m.on = on; m.end = w.end;
    }
    return d.remaining > 25;
  }


  private leads(): Way[] {
    const B = this.C.belief, out: Way[] = [];
    for (const l of B.leads) {
      if (!l.path || l.path.length < 2) continue;
      const path = new Path(l.path);
      if (path.len < 20) continue;
      let fork = 0;
      if (out.length) { const a = out[0].path; while (fork < path.len) { const q = path.at(fork); if (a.project(q.x, q.z, 0, a.len).d > 10) break; fork += 8; } }
      out.push({ path, weight: l.weight, fork, at: l.at, name: this.C.h.roads.snap(path.end[0], path.end[1], 15)?.edge.road.name });
    }
    return out;
  }

  private fan() {
    const C = this.C, h = C.h, B = C.belief;
    if (B.seenTime < 0 || B.dark > 6 || (h.lostTrail && !h.wanted.searching)) return false;
    const crew = [...this.members.values()].filter((m) => this.here(m) && !this.crashed(m) && !m.c.pulling && dist(m.c.d.x, m.c.d.z, B.seenAt[0], B.seenAt[1]) < 220);
    if (crew.length < 2) return false;
    let list = this.leads();
    if (!list.length) list = ways(h.roads, B.seenAt, B.seenVel);
    if (list.length < 2) return false;
    const main = crew.find((m) => m === this.lead && !this.other(m)) ?? crew.find((m) => !this.other(m)) ?? crew[0];
    const rest = crew.filter((m) => m !== main), open = list.slice(1);
    let sent = 0, named: Member | null = null;
    while (rest.length && open.length) {
      let bi = 0, wi = 0, top = -Infinity;
      rest.forEach((m, i) => open.forEach((w, j) => {
        const q = w.path.at(Math.min(w.path.len, w.fork + 70)), gap = dist(m.c.d.x, m.c.d.z, q.x, q.z);
        const s = w.weight * 200 - gap * 0.8;
        if (s > top) { top = s; bi = i; wi = j; }
      }));
      const m = rest.splice(bi, 1)[0], w = open.splice(wi, 1)[0];
      if (this.follow(m, w)) { sent++; named ??= m; } else C.free(m.c, this.name);
    }
    if (!sent) return false;
    this.split = true; this.splitFor = 0; this.anchor = [h.known[0], h.known[1]];
    this.set(main, 'lead'); main.way = list[0]; this.lead = main;
    this.roster.wing = this.roster.swap = null;
    const street = shortStreet(named?.way?.name);
    if (named && street && this.rng() < 0.5) this.call('check', named.c, street, true); else this.call('split', main.c, undefined, true);
    this.moment('split', main.c);
    return true;
  }

  private follow(m: Member, w: Way) {
    const C = this.C, G = C.h.roads, d = m.c.d;
    if (this.other(m) && !C.claim(m.c, this.name, SQUAD.rank)) return false;
    if (C.busy(m.c)) C.release(m.c);
    if (C.busy(m.c)) return false;
    const me = G.snap(d.x, d.z, 20, (e) => G.comp(e) === G.main);
    if (!me) return false;
    const P = w.path, here = P.project(d.x, d.z, 0, P.len);
    const guess = w.at ? P.project(w.at[0], w.at[1], 0, P.len).s : C.belief.dark * Math.hypot(...C.belief.seenVel);
    let s = here.d < 15 && here.s > w.fork ? here.s + 10 : here.d < 20 || dist(d.x, d.z, P.pts[0][0], P.pts[0][1]) < 120 ? Math.max(w.fork + 12, here.d < 15 ? here.s + 10 : 0) : Math.max(w.fork + 30, guess);
    s = Math.min(s, P.len - 40);
    const q = P.at(s), to = G.snap(q.x, q.z, 20, (e) => G.comp(e) === G.main);
    if (!to) return false;
    const head = G.route(me, to, { heading: d.speed > 3 ? yawForward(d.yaw) : undefined });
    if (head.length < 2 || new Path(head).len > 380) return false;
    const tail = P.pts.filter((_, i) => P.cum[i] > s + 4);
    this.set(m, 'split');
    if (!this.drive(m, join(head, tail))) { m.role = 'backup'; return false; }
    m.way = w;
    return true;
  }

  private spread(dt: number) {
    const C = this.C, h = C.h;
    let n = 0;
    if (h.wanted.searching) {
      if (this.splitFor === 0) this.anchor = [h.known[0], h.known[1]];
      this.splitFor += dt;
      if (this.splitFor > SQUAD.carry || dist(h.known[0], h.known[1], this.anchor[0], this.anchor[1]) > 60) { this.stand(); return; }
    }
    for (const m of [...this.members.values()]) {
      if (!this.here(m)) { this.drop(m); this.members.delete(m.c); if (m === this.lead) this.lead = null; continue; }
      if (m.role !== 'split') continue;
      if (m.c.d.remaining < 15 || m.c.d.stuck > 2.5 || m.t > 16) { this.set(m, 'backup'); continue; }
      n++;
    }
    if (!n && h.wanted.searching) this.stand();
  }

  private regroup() {
    this.split = false;
    for (const m of this.members.values()) { if (m.role === 'split') { this.set(m, 'backup'); m.side = 1; m.wait = 4; } m.way = null; }
    if (this.lead) { this.lead.t = Math.max(this.lead.t, SQUAD.tenure); this.quick = true; }
  }


  steer(c: Cruiser, dt: number) {
    if (!this.on) return false;
    const m = this.members.get(c);
    if (!m?.path) return false;
    const C = this.C, d = c.d, lvl = C.level;
    if (d.path !== m.path || C.busy(c) || C.idle || d.remaining < 8) { this.set(m, 'backup', SQUAD.rest); return false; }
    const tired = C.h.wanted.fatigue;
    let speed: number;
    if (m.role === 'parallel') {
      const top = chaseSpeed(lvl, 20, this.sp, 100, tired) + (d.s < m.on || m.al < SQUAD.station - 30 ? SQUAD.push * (1 - tired) : 0);
      const al = (d.x - this.x) * m.fx + (d.z - this.z) * m.fz;
      speed = d.s < m.on ? top : clamp(this.sp + (SQUAD.station - al) * 0.5, Math.max(8, this.sp * 0.6), top);
      speed = Math.min(speed, PRESSURE[lvl].top);
    } else {
      const was = Math.hypot(...C.belief.seenVel);
      speed = C.h.wanted.searching ? (lvl <= 2 ? 13 : clamp(was, 16, 22)) : clamp(was + 4, 16, 32) * (1 - tired * 0.25);
    }
    const g = C.h.roadGoal(c, speed, 0);
    C.tac.tune(c, g);
    d.update(dt, g, C.h.bodies(c, true));
    return true;
  }

  tune(c: Cruiser, g: DriveGoal) {
    if (!this.on || this.split) return;
    const m = this.members.get(c);
    if (!m || this.other(m) || this.C.busy(c)) return;
    if (m.role === 'backup' && g.stopShort > 0 && this.lead && this.lead.d < 60) g.stopShort += SQUAD.hang + (m.yield > 0 ? 10 : 0);
  }


  private moment(kind: string, c: Cruiser, text?: string) { this.C.ctx.events.emit('police:moment', { kind, at: [c.d.x, c.d.z], text }); }

  private call(k: Call, c: Cruiser, street?: string, keep = false) {
    if (this.say(k, c, street, keep)) { this.pending = null; return true; }
    if (keep) this.pending = { k, c, until: this.C.ctx.time + 4, street };
    return false;
  }

  private say(k: Call, c: Cruiser, street?: string, urgent = true) {
    const C = this.C, now = C.ctx.time;
    if (now - this.spoke < (urgent ? (k === 'crashed' ? 2.5 : SQUAD.talk * 0.6) : SQUAD.talk * 2)) return false;
    const last = this.I.spokeAt;
    if (last !== undefined ? now - last < (urgent ? 1.6 : 5) : C.h.talkT > 11) return false;
    if (C.status.warn) return false;
    this.spoke = now;
    C.radio(this.calls.next(k, street), c);
    return true;
  }
}

export const make: MakeLayer = (c) => new Squad(c);

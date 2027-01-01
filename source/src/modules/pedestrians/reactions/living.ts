import { yawFromDir } from '../../../core/geo.ts';
import { fitsDoor, houseRole, mates as canWalk } from '../people-pdata9/members.ts';
import type { Weather } from '../../render/api.ts';
import type { Agent, Group } from '../agent.ts';
import type { WEdge, WNode } from '../network.ts';
import { Regather } from '../nfollow/regather.ts';
import type { Door, Spot } from '../spots.ts';
import { pick } from '../util.ts';
import { far, type Crowd } from './crowd.ts';
import { mindOf, rushPhase, type Act } from './mind.ts';
import { fieldTo, onward, type Field } from './route.ts';

interface Circle { next: number; speaker: Agent | null; seen: number }
const HALL = /^(academic|university|college|library|school|research)$/;
const wet = (w: Weather) => w === 'rain' || w === 'storm';

export class Living {
  private c: Crowd;
  private t = 0;
  private circles = new Map<Group | Spot, Circle>();
  private met = new WeakSet<Agent>();
  private sky: Weather | null = null;
  drag = 1;
  rushing = false;
  private rushAt = 0;
  private rushLen = 0;
  private clocked = false;
  private halls: Door[] = [];
  private from: Door[] = [];
  private goals: Door[] = [];
  private refuges: Door[] = [];
  private errands = new Set<Agent>();
  private everyone: Agent[] = [];

  private regather: Regather;

  constructor(c: Crowd) { this.c = c; this.regather = new Regather(c); }
  reset() {
    this.circles.clear(); this.errands.clear(); this.rushing = false; this.clocked = false;
    this.sky = null; this.refuges = []; this.regather.reset();
  }

  update(dt: number) {
    if ((this.t -= dt) > 0) return;
    this.t = 0.5;
    const c = this.c, sim = c.sim;
    if (sim.populating) return;
    this.weather();
    this.rush();
    sim.classChange.surge.thin();
    if (this.errands.size) this.follow();
    if (c.f.inside || sim.density <= 0) return;
    this.everyone = c.people(c.f.x, c.f.z, 28 * Math.max(0.7, c.budget), c.f.y);
    this.mingle();
    this.regather.update(0.5);
  }


  private mingle() {
    const c = this.c, list = this.everyone, groups = new Map<Group | Spot, Agent[]>();
    for (const a of list) {
      const key = a.group ?? (a.spot && !a.goal && a.spot.slots.length > 1 ? a.spot : null);
      if (!key) continue;
      const l = groups.get(key);
      if (l) l.push(a); else groups.set(key, [a]);
    }
    for (const [key, l] of groups) {
      if (l.length < 2 || l.some((a) => a.mind?.act && a.mind.act.kind !== 'talk')) continue;
      let q = this.circles.get(key);
      if (!q) this.circles.set(key, (q = { next: c.now + c.r(0.5, 3), speaker: null, seen: c.now }));
      q.seen = c.now;
      if (c.now < q.next) continue;
      q.next = c.now + c.r(2.2, 4.5);
      const last = q.speaker, s = (q.speaker = pick(c.rng, l.filter((a) => a !== last)));
      this.turn(l, s, c.rng() < (s.ch === 'night' ? 0.35 : 0.16));
    }
    if (this.circles.size > 60) for (const [k, q] of this.circles) if (c.now - q.seen > 20) this.circles.delete(k);

    const fair = c.sim.demand.weather > 0.8 && !this.rushing && c.f.onFoot;
    if (fair && c.rng() < 0.25 * c.budget) this.meetUp(list);
    if (this.sky === 'snow' && c.rng() < 0.08 && c.every('play', 20)) this.snowballs(list);
    if (c.f.onFoot && !c.sim.wanted && c.rng() < 0.3) for (const a of list) {
      if (a.dist > 6 || a.dist < 3 || a.state !== 'walk' || a.speed < 0.8 || (c.f.x - a.position.x) * a.velocity.x + (c.f.z - a.position.z) * a.velocity.z < 0) continue;
      if (mindOf(a).social > 0.75 - (c.out.fame?.() ?? 1) * 0.05 && c.every('hello', 18)) { this.hello(a); break; }
    }
    if (this.sky === 'snow') for (const a of list) if ((a.state === 'idle' || a.state === 'chat') && a.id % 3 === 0 && a.anim === 'idle' && !a.spot?.anchor) a.anim = 'shiver';
    if (wet(c.host.weather) && c.rng() < 0.06 && c.count('shelter') < 3) {
      const a = list.find((b) => b.dist > 6 && this.strolling(b));
      if (a) this.shelter(a);
    }
    if (this.rushing && c.rng() < 0.4) { const a = list.length ? pick(c.rng, list) : null; if (a?.state === 'walk' && a.mind?.errand) c.cue(a, 'check_watch'); }
  }

  private hello(a: Agent) {
    const c = this.c, h = c.sim.demand.hour;
    c.cue(a, 'wave', 1.4); c.gaze(a, c.f, 2);
    if (c.rng() < 0.6 && c.sim.demand.weather > 0.8) c.say(a, (c.out.fame?.() ?? 1) >= 3 && c.rng() < 0.4 ? 'known' : h >= 5 && h < 11 ? 'hello' : h >= 18 || h < 5 ? 'helloNight' : 'helloDay', 'greet');
  }

  turn(l: readonly Agent[], s: Agent, laugh: boolean) {
    const c = this.c;
    const others = l.filter((a) => a !== s);
    if (!others.length) return;
    c.gaze(s, pick(c.rng, others).position, 2.5);
    if (s.state === 'walk') { c.cue(s, 'talk', 2.2); const o = others[0]; if (o.state === 'walk' && c.rng() < 0.5) c.after(1.8, o, () => { if (o.state === 'walk') c.cue(o, 'nod'); }); }
    const night = s.ch === 'night' || s.spot?.kind === 'party';
    for (const a of l) {
      if (a !== s) c.gaze(a, s.position, 3);
      if (a.mind?.act) continue;
      const spot = a.spot, open = a.state === 'chat' && (!spot || ((spot.kind === 'chat' || spot.kind === 'party') && !spot.anchor && !spot.mode));
      if (!open) continue;
      a.fidget = 5;
      a.anim = laugh && a !== s ? 'laugh' : a === s ? (spot?.kind === 'party' && c.rng() < 0.4 ? 'dance' : 'talk')
        : spot?.kind === 'party' && a.id % 3 === 0 ? 'dance' : a.id % 4 === 0 && (a.ch === 'food' || night) ? 'drink' : a.id % 7 === 1 ? 'hands_on_hips' : 'idle';
      const o = a === s ? others[0] : s;
      a.face = yawFromDir(o.position.x - a.position.x, o.position.z - a.position.z);
    }
    const g = s.group, L = g?.leader;
    if (!L || L.state !== 'walk' || L.goal || !L.edge || L.edge.kind === 'steps') return;
    if (laugh && c.sim.demand.weather > 0.8 && !this.rushing && !L.mind?.errand && far(L.position, c.f.x, c.f.z) > 4 && c.every('haltLaugh', 14)) { L.state = 'chat'; L.anim = 'laugh'; L.timer = c.r(2.5, 4); }
  }


  private strolling(a: Agent) {
    return a.state === 'walk' && !a.group && !a.goal && !a.jogger && a.pace < 2.2 && !a.mind?.act && !a.mind?.errand && !this.met.has(a) && !!a.edge && this.c.mobile(a);
  }

  private meetUp(list: Agent[]) {
    const c = this.c;
    for (const a of list) {
      if (a.dist < 5 || a.dist > 22 || a.ch === 'home' || a.ch === 'work' || !this.strolling(a)) continue;
      for (const b of list) {
        if (b === a || Math.abs(a.position.x - b.position.x) > 4 || far(a.position, b.position.x, b.position.z) > 4 || !this.strolling(b)) continue;
        if (a.velocity.x * b.velocity.x + a.velocity.z * b.velocity.z > -0.5 || (a.position.x - c.f.x) * c.f.fx + (a.position.z - c.f.z) * c.f.fz < 2) continue;
        if (!c.every('met', 18)) return;
        this.meet(a, b);
        return;
      }
    }
  }

  meet(a: Agent, b: Agent) {
    const c = this.c, len = c.r(6, 10);
    this.met.add(a); this.met.add(b);
    const same = a.edge === b.edge && a.velocity.x * b.velocity.x + a.velocity.z * b.velocity.z > 0;
    const A = c.start(a, 'meet', len, 'talk', { look: b.position, other: b }), B = c.start(b, 'meet', len, 'idle', { look: a.position, other: a });
    if (!A || !B) { c.end(a); c.end(b); return; }
    A.n = same || (a.edge === b.edge && c.rng() < 0.6) ? 1 : 2;
    const dx = a.position.x - b.position.x, dz = a.position.z - b.position.z, d = Math.hypot(dx, dz) || 1, by = { x: b.position.x + dx / d, z: b.position.z + dz / d };
    A.flag = c.rng() < 0.5 && c.clear(a, by.x, by.z) && c.walk(a, A, by, 2);
    if (!A.flag) {
      c.flash(A, 'wave', 1.3); c.flash(B, 'wave', 1.5);
      if (far(a.position, b.position.x, b.position.z) > 1.8) { const to = c.standOff(a, b.position.x, b.position.z, 1.2); if (to) c.walk(a, A, to, 1.6); }
    }
    if (c.say(a, 'meet', 'greet')) c.after(3.1, b, () => { if (b.mind?.act === B) { c.say(b, 'meetBack', 'greet'); c.flash(B, 'talk', 2.5); c.flash(A, 'idle', 2.5); } });
  }

  parting(a: Agent, s: Spot) {
    const c = this.c;
    if (s.slots.length < 2 || s.anchor || s.custom || a.dist > 70 || !['chat', 'lawn', 'party', 'seat'].includes(s.kind)) return;
    const mates = c.people(s.x, s.z, 4, a.position.y).filter((b) => b !== a && b.spot === s && !b.goal && !b.mind?.act && canWalk(a, b) && ['chat', 'sit', 'idle'].includes(b.state)).slice(0, 2);
    if (!mates.length || c.rng() < 0.35) return;
    c.after(0.05, a, () => this.join(a, mates.filter((b) => b.alive && b.spot === s && !b.mind?.act)));
  }

  private join(L: Agent, mates: Agent[]) {
    mates = mates.filter((b) => canWalk(L, b));
    if (!mates.length || L.group || L.state !== 'walk') return;
    const g: Group = { members: [L, ...mates], leader: L };
    L.group = g; L.lane = 0.85;
    mates.forEach((b, i) => {
      this.c.host.release(b);
      b.group = g; b.state = 'walk'; b.timer = 30; b.pace = L.pace; b.edge = L.edge; b.dir = L.dir; b.s = L.s;
      b.slotX = b.formX = i ? -1.55 : -0.8; b.slotZ = b.formZ = -0.15;
    });
  }


  private rush() {
    const c = this.c, sim = c.sim, on = sim.demand.rush > 0.25 && sim.density > 0 && !wet(c.host.weather);
    if (!this.rushing) {
      if (!on) { this.clocked = false; return; }
      if (this.clocked) { if (c.now - this.rushAt < 60) return; }
      else if (c.trouble.scenes.length) return;
      this.clocked = true;
      this.begin();
      return;
    }
    const age = c.now - this.rushAt;
    if (age > this.rushLen) {
      this.rushing = false;
      for (const a of this.errands) { const e = a.mind!.errand!; if (a.far >= 0) sim.far.sync(a); if (e.why === 'class' && !e.late && far(a.position, e.door.x, e.door.z) > 30) this.done(a); }
      sim.classChange.surge.end();
      return;
    }
    const phase = rushPhase(age, this.rushLen);
    sim.classChange.surge.beat(age, this.rushLen);
    if (phase === 'in' || phase === 'late') for (const a of this.errands) {
      const e = a.mind!.errand!;
      if (a.far >= 0 && e.late) sim.far.sync(a);
      if (e.why === 'class' && e.late && e.hurry < 1.9 && !a.group && (phase === 'late' || far(a.position, e.door.x, e.door.z) > 60)) {
        e.hurry = 2.1;
        if (a.dist < 15 && c.every('lateSay', 6)) c.say(a, 'rushLate');
      }
    }
  }

  private begin() {
    const c = this.c, f = c.f;
    this.halls = c.host.doors.filter((d) => HALL.test(d.building?.kind ?? ''));
    this.from = this.halls.filter((d) => { const r = far(d, f.x, f.z); return r > 10 && r < 75; })
      .sort((p, q) => far(p, f.x, f.z) - far(q, f.x, f.z)).slice(0, 5).filter((d) => c.host.threshold(d)).slice(0, 3);
    if (!this.halls.length) return;
    this.goals = [];
    for (const d of this.halls.map((d) => ({ d, k: far(d, f.x, f.z) * 0.5 + c.r(0, 60) + (this.from.some((o) => o.building === d.building) ? 40 : 0) })).sort((u, v) => u.k - v.k).map((o) => o.d)) {
      if (this.goals.length < 4 && !this.goals.some((o) => o.building === d.building && far(o, d.x, d.z) < 60)) this.goals.push(d);
    }
    this.rushing = true; this.rushAt = c.now;
    this.rushLen = 25;
    c.sim.classChange.surge.begin(this.halls, this.from, this.goals, this.errands);
  }

  private send(a: Agent, from: Door | null, why: 'class' | 'shelter') {
    const c = this.c, p = a.position;
    let door: Door | undefined, field: Field | null = null, best = Infinity;
    if (why === 'shelter') this.refuge(a);
    for (const d of why === 'class' ? this.goals : this.refuges) {
      if (d.building === from?.building || !fitsDoor(a, d)) continue;
      const r = far(p, d.x, d.z);
      if (why === 'class' ? r < 15 || r > 150 : r > 90) continue;
      const f = fieldTo(c.sim.net, d), n = a.edge?.a;
      const cost = f ? (n ? f.cost.get(n) ?? Infinity : r) : Infinity;
      const score = why === 'class' ? (cost < Infinity ? c.rng() : Infinity) : cost;
      if (score < best) { best = score; door = d; field = f; }
    }
    if (!door || !field) return false;
    const m = mindOf(a), late = why === 'class' && !a.group && c.rng() < 0.14;
    const hurry = why === 'class' ? 1.15 : c.host.weather === 'storm' ? Math.max(1, c.r(3, 3.6) / a.pace) : a.pace > 2 ? 1 : 1.1;
    m.errand = { door, field, until: c.now + (why === 'class' ? 55 : 50), late, hurry, why };
    this.errands.add(a);
    a.next = null;
    if (a.edge && !a.goal && a.state === 'walk' && a.edge.corridor) {
      const e = a.edge, k = a.edge.corridor, raw = a.dir > 0 ? a.s : e.len - a.s;
      if (raw > k.from + 1 && raw < k.to - 1 && this.way(field, e, raw) !== a.dir) { a.dir = -a.dir; a.s = e.len - a.s; a.veer = a.avoid = 0; }
    }
    return true;
  }

  private refuge(a: Agent) {
    const p = a.position;
    if (this.refuges.some((d) => far(p, d.ax, d.az) < 45) || this.refuges.length > 7) return;
    let near: Door | undefined, best = 90;
    for (const d of this.c.host.doors) { if (houseRole(d.building)) continue; const r = far(p, d.ax, d.az); if (r < best) { best = r; near = d; } }
    if (near) this.refuges.push(near);
  }

  way(f: Field, e: WEdge, s: number) {
    if (e === f.edge) return f.s >= s ? 1 : -1;
    return e.len - s + (f.cost.get(e.b) ?? Infinity) <= s + (f.cost.get(e.a) ?? Infinity) ? 1 : -1;
  }

  pull(a: Agent, n: WNode, e: WEdge) {
    const f = a.mind!.errand!.field;
    let best = Infinity;
    for (const o of n.edges) if (o !== a.edge) best = Math.min(best, onward(f, n, o));
    if (f.edge === a.edge || best === Infinity) return 1;
    const k = onward(f, n, e);
    return k <= best ? 30 : k < best + 8 ? 12 : 0.3;
  }

  done(a: Agent) {
    this.errands.delete(a);
    a.mind!.errand = null;
  }

  private follow() {
    const c = this.c, sim = c.sim;
    for (const a of this.errands) {
      const e = a.mind!.errand!, p = a.position, d = e.door;
      if (!a.alive) { this.errands.delete(a); continue; }
      if (a.far >= 0) sim.far.sync(a);
      if (c.now > e.until || a.spot || (a.state !== 'walk' && a.state !== 'cross' && a.state !== 'wait')) { if (!a.mind!.act || c.now > e.until) this.done(a); continue; }
      if (a.state !== 'walk' || a.goal || !a.edge) continue;
      if (a.timer < 10) a.timer = 30;
      if (far(p, d.ax, d.az) > 9 && far(p, d.x, d.z) > 9) continue;
      if (a.far >= 0) sim.far.promote(a, 2);
      if (c.host.inDanger(d.x, d.z) || !c.host.threshold(d) || !sim.classChange.doors.takes(a, d)) { this.done(a); continue; }
      const direct = sim.obs.clearLine(p.x, p.z, d.x, d.z, 0.25);
      if (!direct) { if (far(p, d.ax, d.az) > 2.5) continue; if (sim.obs.crossesWall(p.x, p.z, d.x, d.z)) { this.done(a); continue; } }
      this.errands.delete(a); a.mind!.errand = null;
      for (const b of a.group?.members.slice() ?? [a]) { b.group = null; b.goal = { x: d.x, z: d.z, then: 'door' }; }
    }
  }


  private weather() {
    const c = this.c, w = c.host.weather, was = this.sky;
    this.sky = w;
    if (was && was !== w) this.changed(was, w);
    this.drag = w === 'snow' ? 0.9 : 1;
    if (w === 'snow' && c.rng() < 0.05 && c.every('slip', 35)) {
      const a = this.everyone.find((b) => b.alive && b.dist > 5 && b.dist < 20 && b.state === 'walk' && !b.group && c.mobile(b));
      if (a) c.trouble.topple(a, Math.sin(a.yaw) * 1.6, Math.cos(a.yaw) * 1.6, 'slip');
    }
    if (w === 'fog' && c.every('fogSay', 30)) { const a = this.everyone.find((b) => b.dist < 8 && c.free(b)); if (a) c.say(a, 'fog', 'chatter'); }
  }

  private changed(was: Weather, w: Weather) {
    this.c.sim.far.wakeAll(1);
    const c = this.c, all = c.sim.agents;
    const near = c.people(c.f.x, c.f.z, 25).filter((a) => c.free(a));
    const speaker = near.sort((a, b) => a.dist - b.dist)[1] ?? near[0];
    if (w === 'snow' && speaker) c.say(speaker, 'snowStart', 'greet');
    if (wet(was) && !wet(w)) {
      for (const a of [...this.errands]) if (a.mind!.errand!.why === 'shelter') this.done(a);
      for (const a of all) if (!a.jogger) a.pace = a.pace > 2.3 ? c.r(1.2, 1.5) : Math.max(1.1, a.pace * 0.82);
      if (speaker) c.say(speaker, 'cleared', 'greet');
      return;
    }
    if (!wet(w)) return;
    this.refuges = [];
    if (speaker) c.say(speaker, w === 'storm' ? 'stormStart' : 'rainStart', 'annoyed');
    let shelters = 0;
    for (const a of all) {
      if (a.jogger || (a.group && a.group.leader !== a)) continue;
      if (!wet(was)) {
        a.pace *= c.rng() < 0.2 && !a.group ? 2 : 1.22;
        for (const b of a.group?.members ?? []) b.pace = a.pace;
      }
      if ((a.state === 'idle' || a.state === 'chat' || a.state === 'sit' || a.state === 'phone') && a.spot?.kind !== 'bus' && a.timer > 6 && !a.mind?.act) a.timer = c.r(0.5, w === 'storm' ? 3 : 6);
      if (shelters < 5 && !a.group && a.state === 'walk' && a.dist < 35 && c.rng() < 0.25 && this.shelter(a)) { shelters++; continue; }
      if (a.state === 'walk' && (w === 'storm' || c.rng() < 0.5)) this.send(a, null, 'shelter');
    }
    for (const a of near) if (a.state === 'walk' && !a.group && c.rng() < 0.2) {
      const act = c.start(a, 'glance', 1.8, 'look_up', { x: a.position.x - Math.sin(a.yaw) * 3, z: a.position.z - Math.cos(a.yaw) * 3 });
      if (act) c.gaze(a, { x: act.lx, y: a.position.y + 6, z: act.lz }, 1.4);
    }
  }

  private shelter(a: Agent) {
    const c = this.c, p = a.position;
    if (c.host.weather === 'storm' || !c.mobile(a) || a.pace > 2.4) return false;
    for (const t of c.host.trees(p.x, p.z, 12).slice(0, 4)) {
      if (t.trunk < 0.12) continue;
      const to = c.standOff(a, t.x, t.z, t.trunk + 0.9);
      if (!to) continue;
      const act = c.start(a, 'shelter', c.r(18, 35), a.id % 2 ? 'phone' : 'idle', { loose: true, x: p.x, z: p.z });
      if (!act) return false;
      c.walk(a, act, to, 3);
      return true;
    }
    return false;
  }

  thunder(x: number, z: number, distance: number) {
    const c = this.c;
    if (distance > 900 || c.f.inside) return;
    c.after(Math.min(distance / 343, 2.5), null, () => {
      let n = 0;
      for (const a of c.people(c.f.x, c.f.z, 30)) {
        if (!c.free(a) || a.state === 'sit' || mindOf(a).courage > 0.45 || n > 6) continue;
        if (!c.start(a, 'glance', 1.3, 'duck', { x, z })) continue;
        if (!n++ && c.every('thunderSay', 12)) c.say(a, 'thunder', 'panic');
      }
    });
  }

  private snowballs(list: Agent[]) {
    const c = this.c, ok = list.filter((a) => a.state === 'walk' && !a.group && !a.goal && a.look.outfit === 'student' && c.mobile(a));
    if (ok.length < 2) return;
    const a = ok[0], b = ok.find((q) => q !== a && far(q.position, a.position.x, a.position.z) < 9 && far(q.position, a.position.x, a.position.z) > 2.5);
    if (!b) return;
    c.start(a, 'play', 7, 'idle', { look: b.position, other: b });
    const B = c.start(b, 'play', 7, 'idle', { look: a.position, other: a });
    if (B) B.n = 1;
    c.say(a, 'snowPlay', 'greet');
  }

  tick(a: Agent, act: Act) {
    const c = this.c, over = act.t >= act.len;
    switch (act.kind) {
      case 'glance': if (over) c.end(a); return;
      case 'shelter':
        if (over || !wet(c.host.weather)) return c.end(a);
        if (!act.go && !act.n) { act.n = 1; if (a.dist < 9 && c.every('shelterSay', 10)) c.say(a, 'shelter', 'chatter'); }
        return;
      case 'play':
        if (over || !act.other?.mind?.act) return c.end(a);
        if (Math.floor((act.t + act.n * 0.9) / 1.8) > act.phase) { act.phase = Math.floor((act.t + act.n * 0.9) / 1.8); c.flash(act, 'throw', 0.7); const o = act.other.mind.act; c.after(0.35, act.other, () => c.flash(o, 'duck')); }
        return;
      case 'meet': {
        const b = act.other!, B = b.mind?.act;
        if (!b.alive || B?.kind !== 'meet') return c.end(a);
        if (act.flag && !act.go) { act.flag = false; if (far(a.position, b.position.x, b.position.z) < 1.6) { c.flash(act, 'high_five', 1); c.flash(B, 'high_five', 1); } }
        if (act.phase === 0 && act.t > act.len - 1.2) { act.phase = 1; act.pose = 'wave'; if (act.n && c.rng() < 0.5) c.say(a, 'bye', 'greet'); }
        if (!over || !act.n) { if (over && act.t > act.len + 1) c.end(a); return; }
        const together = act.n === 1;
        c.end(b); c.end(a);
        if (together) this.join(b, [a]);
        return;
      }
    }
  }
}

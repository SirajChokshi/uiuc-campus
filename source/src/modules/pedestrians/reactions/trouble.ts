import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { Agent } from '../agent.ts';
import { turnFall, outdoors } from '../nreact/room.ts';
import { friendsOf } from '../entry-foes/friends.ts';
import type { HitCause } from '../api.ts';
import { line } from '../chatter.ts';
import { brawling, brawlsOnWay } from '../melee/brawls.ts';
import { mayFight } from '../peaceful-react/block.ts';
import { pick } from '../util.ts';
import { stay, watchOn } from '../people-search/onlookers.ts';
import { hitAt } from './anims.ts';
import { reportAllowed, toppleAllowed } from '../peaceful-temper/temper.ts';
import { calm, far, type Crowd } from './crowd.ts';
import { Nudges } from '../bugactors/nudge.ts';
import type { Bark } from './lines.ts';
import { contagion, gawk, mindOf, witness, type Act } from './mind.ts';

type SceneKind = 'crash' | 'wreck' | 'struck' | 'brawl' | 'lights';
interface Scene { id: number; kind: SceneKind; x: number; y: number; z: number; since: number; until: number; force: number; seen: Set<number>; victim: Agent | null; helped: boolean }

export class Trouble {
  private c: Crowd;
  readonly nudges: Nudges;
  readonly scenes: Scene[] = [];
  private nextId = 1;
  private spreadT = 0;
  private drawT = 0;
  private lit = -1;
  private blows = 0;
  private lastBlow = -100;
  private victim: Agent | null = null;
  private friends = new Set<Agent>();
  private soft = new Map<Agent, Bark>();
  private bruised = new WeakSet<Agent>();
  private caught = false;
  private called = false;
  lastShock = -1000;
  lastShockAt = { x: 0, z: 0 };
  shock: 'fight' | 'crash' = 'fight';

  constructor(c: Crowd) { this.c = c; this.nudges = new Nudges(c); }
  reset() { friendsOf(this.c).reset(); this.scenes.length = 0; this.soft.clear(); this.friends.clear(); this.victim = null; this.blows = 0; this.lit = -1; this.lastShock = -1000; }

  private remember(kind: 'fight' | 'crash', x: number, z: number) { this.shock = kind; this.lastShock = this.c.now; this.lastShockAt = { x, z }; }


  striking(a: Agent, byPlayer: boolean, cause: HitCause) {
    const c = this.c, k = a.mind?.act?.kind;
    this.soft.delete(a);
    this.called = false;
    this.victim = a;
    this.friends = new Set(a.group?.members ?? []);
    if (this.brawl && byPlayer && cause === 'punch') friendsOf(c).note(a);
    if (a.spot) for (const b of c.people(a.position.x, a.position.z, 4, a.position.y)) if (b.spot === a.spot) this.friends.add(b);
    this.friends.delete(a);
    this.nudges.note(this.friends);
    const m = mindOf(a);
    if (byPlayer) m.grudge = c.now;
    if (!mayFight()) m.grudge = -100;
    if (k === 'talk') c.talk.end();
    c.drop(a);
    this.caught = k === 'fight' || k === 'intervene' || k === 'shove';
    if (this.caught) this.bruised.add(a);
    if (cause === 'punch') {
      this.blows = c.now - this.lastBlow < 20 ? this.blows + 1 : 1;
      this.lastBlow = c.now;
      for (const b of c.acting) {
        const act = b.mind!.act!;
        if (act.kind === 'intervene') act.n = 1;
        if ((act.kind === 'film' || act.kind === 'gape' || act.kind === 'report') && this.blows > 3 + b.mind!.courage * 3) c.after(c.r(0.1, 0.6), b, () => { if (b.mind?.act === act) c.flee(b, c.f.x, c.f.z); });
      }
    }
    this.remember(cause === 'punch' ? 'fight' : 'crash', a.position.x, a.position.z);
  }

  struck(a: Agent, cause: HitCause, speed: number, alarm: () => void) {
    const { x, y, z } = a.position;
    if (cause === 'punch' && !mayFight()) { this.cause = cause; alarm(); this.cause = undefined; return; }
    if (cause === 'punch') this.scene(x, z, y, 8, 'brawl', a);
    else if (speed > 5) this.scene(x, z, y, Math.max(8, speed), 'struck', a);
    if (cause === 'punch' && !brawling(a) && this.brawl) friendsOf(this.c).struck(a, true);
    this.cause = cause; alarm(); this.cause = undefined;
  }
  private cause?: HitCause;

  witness(b: Agent, x: number, z: number, d: number, r: number) {
    if (brawling(b) || (this.cause === 'punch' && friendsOf(this.c).claims(b))) return true;
    const cause = this.cause, c = this.c, m = mindOf(b), k = m.act?.kind;
    if (k === 'fight' || k === 'intervene') return this.blows <= 6 + m.courage * 3;
    if (m.pending && k === undefined) return cause === 'punch';
    if (cause !== 'punch') {
      m.panic = cause === 'vehicle' ? this.nudges.panic(0.8) : r >= 12 ? 0.7 : 0;
      if (m.panic) this.stir();
      return false;
    }
    if (k === 'film' || k === 'gape' || k === 'report' || k === 'help') return true;
    const friend = this.friends.has(b);
    let w = witness(m, d, r, friend, this.blows, c.rng());
    if (w === 'intervene' && (!this.canFight(b) || this.called || (this.caught && this.blows > 2))) w = 'back';
    if (w === 'intervene') this.called = true;
    if (w === 'report' && this.c.count('report') > 0) w = 'film';
    if ((w === 'film' || w === 'back') && b.state === 'sit' && d > 6) { c.gaze(b, c.f, 6); return true; }
    if (w === 'flee') { m.panic = this.blows > 2 ? 0.75 : 0.3; this.stir(); return false; }
    if (w === 'cower') { c.cower(b, x, z, c.r(2.5, 5.5)); c.out.reacted?.(b, 'cower'); return true; }
    const choice = w, victim = this.victim;
    c.gaze(b, c.f, 1.5);
    c.after(0.1 + d * 0.015 + c.r(0, 0.25), b, () => {
      if (!calm(b.state)) return;
      if (choice === 'intervene') { this.called = false; if (this.canFight(b)) this.intervene(b, m.temper > 0.8 || (friend && this.blows > 1)); }
      else if (choice === 'report') this.report(b);
      else if (choice === 'back' && friend && victim && m.social > 0.3) this.help(b, victim, null);
      else {
        const film = choice === 'film';
        if (!mayFight()) return;
        const act = c.start(b, film ? 'film' : 'gape', c.r(7, 13), film ? 'film' : 'gasp', { show: film ? 'phone' : 'idle' });
        if (!act) { c.flee(b, x, z); return; }
        act.scene = this.scenes.find((q) => q.kind === 'brawl') ?? null;
        if (d < 7) c.retreat(b, act, x, z, 7.5 - d + c.r(0, 2), 3.4);
        if (c.every('brawlSay', 4)) c.say(b, film ? 'film' : 'backOff', 'annoyed');
      }
    });
    return true;
  }

  topple(a: Agent, vx: number, vz: number, why: Bark) {
    if (!toppleAllowed(why)) return;
    if (why !== 'slip' && !peacefulStarts()) return;
    this.c.drop(a);
    this.soft.set(a, why);
    this.c.loosen(a);
    a.state = 'hit'; a.timer = 0.2; a.anim = 'hit';
    a.velocity.x = vx; a.velocity.z = vz; a.velocity.y = 1;
    a.airborne = true; a.floorY = a.position.y;
    a.face = a.yaw = Math.atan2(vx, vz);
    turnFall(a, outdoors(this.c.sim, a.position.x, a.position.y, a.position.z));
    this.c.after(0.4, a, () => { if (a.state === 'down' && this.soft.has(a)) a.timer = Math.min(a.timer, why === 'slip' ? 1 : 2.5); });
  }

  risen(a: Agent) {
    const c = this.c, m = a.mind, why = this.soft.get(a), f = c.f, d = far(a.position, f.x, f.z);
    this.soft.delete(a);
    const brave = !!m && !this.bruised.has(a) && a.hits === 1 && m.grudge === a.lastHit && f.onFoot && d < 8 && m.courage + m.temper > 1.3 && Math.hypot(a.threatX - f.x, a.threatZ - f.z) < 6 && c.now - a.lastHit < 14 && this.blows < 3 && c.now - this.lastBlow < 14;
    const helped = [...c.acting].some((b) => b.mind?.act?.kind === 'help' && b.mind.act.other === a);
    if (!why && !brave && !(helped && d > 10)) return false;
    a.state = 'walk';
    const act = c.start(a, 'rise', 1.3, 'idle');
    if (!act) return false;
    act.loose = act.moved = true;
    if (!a.edge?.deck) a.edge = null;
    if (why) c.say(a, why, 'annoyed', why === 'bowled' || why === 'skated');
    else c.sim.say(a, line(c.rng, 'recover'), 'pain');
    act.n = why === 'bowled' || why === 'skated' ? 1 : brave ? 2 : 0;
    if (!act.n) { act.look = null; act.lx = a.position.x - Math.sin(a.yaw); act.lz = a.position.z - Math.cos(a.yaw); }
    return true;
  }


  canFight(a: Agent) {
    const c = this.c;
    if (!peacefulStarts()) return false;
    return c.f.onFoot && !c.f.inside && !c.out.busy?.() && c.sim.wanted < 3 && (c.mobile(a) || !!a.mind?.act?.loose || brawlsOnWay(a)) && c.count('fight') + c.count('intervene') < (this.blows >= 3 ? 2 : 1);
  }

  intervene(a: Agent, fight: boolean, why: Bark = 'intervene') {
    if (!peacefulStarts()) return;
    const c = this.c, act = c.start(a, 'intervene', 6, 'calm_down', { loose: true });
    if (!act) return;
    if (fight) act.n = 1;
    c.say(a, why, 'annoyed', true);
  }

  report(a: Agent) {
    if (!reportAllowed()) return;
    const c = this.c, act = c.start(a, 'report', c.r(5, 8), 'phone_call', { show: 'phone' });
    if (!act) return;
    const d = far(a.position, c.f.x, c.f.z);
    if (d < 8) c.retreat(a, act, c.f.x, c.f.z, 9 - d, 3);
    c.say(a, 'report', 'annoyed');
  }

  private help(a: Agent, victim: Agent, s: Scene | null) {
    const c = this.c;
    if (!c.mobile(a)) return false;
    const to = c.standOff(a, victim.position.x, victim.position.z, 1.3, !!s) ?? c.standOff(a, victim.position.x, victim.position.z, 2.2, !!s);
    if (!to) return false;
    const act = c.start(a, 'help', 20, 'kneel', { look: victim.position, other: victim, loose: true });
    if (!act) return false;
    c.walk(a, act, to, 3.4); act.scene = s;
    return true;
  }

  private disengage(a: Agent, why: Bark | null) {
    const c = this.c;
    if (why) c.say(a, why, 'annoyed');
    mindOf(a).cool = c.now + 40;
    c.end(a);
    if (why === 'beaten') c.flee(a, c.f.x, c.f.z, 8);
  }


  stir() { if (!this.c.out.busy?.()) this.lit = this.c.now + 14; }
  infect(a: Agent, k: number) { mindOf(a).panic = k; this.stir(); }

  private spread(dt: number) {
    const c = this.c;
    let budget = 14, any = false;
    const carriers = c.sim.agents.filter((a) => a.state === 'flee' && (a.mind?.panic ?? 0) > 0.15 && a.dist < 80);
    for (const a of carriers) {
      any = true;
      const k = a.mind!.panic;
      a.mind!.panic = k * 0.95;
      if (budget <= 0 || (carriers.length > 14 && c.rng() > 14 / carriers.length)) continue;
      budget--;
      for (const b of c.people(a.position.x, a.position.z, 6, a.position.y)) {
        if (!calm(b.state) || b === a) continue;
        const kind = b.mind?.act?.kind;
        if (kind === 'fight' || kind === 'intervene' || kind === 'rise') continue;
        if (far(b.position, a.threatX, a.threatZ) > 55) continue;
        const m = mindOf(b);
        if (m.pending) continue;
        const ch = contagion(m, k, far(a.position, b.position.x, b.position.z)) * dt;
        if (c.rng() >= ch) {
          if (m.courage > 0.7 && c.rng() < 0.03 && c.free(b) && c.every('uneasy', 6)) { c.start(b, 'glance', 2.8, 'look_around', { x: a.threatX, z: a.threatZ }); c.say(b, 'uneasy', 'chatter'); }
          continue;
        }
        const tx = a.threatX, tz = a.threatZ;
        c.after(c.r(0.2, 0.8), b, () => {
          if (!calm(b.state)) return;
          m.panic = k * 0.72;
          c.out.reacted?.(b, 'panic');
          if (c.every('spreadSay', 3)) c.say(b, 'spread', 'panic');
          c.flee(b, tx, tz, c.r(5, 9));
        });
      }
    }
    if (!any && this.lit - c.now < 10) this.lit = -1;
  }


  seenAt(x: number, z: number) { return this.scenes.some((s) => Math.hypot(s.x - x, s.z - z) < 15); }

  crash(x: number, z: number, y: number, force: number, wreck = false) {
    const c = this.c;
    if (c.f.inside || far(c.f, x, z) > 80) return;
    if (force < 4 && !wreck) {
      if (force > 2 && c.every('scrape', 3)) for (const a of c.people(x, z, 15, y)) {
        c.gaze(a, { x, y, z }, 2);
        if (c.free(a) && c.rng() < 0.4) c.start(a, 'glance', c.r(1.2, 2.2), 'idle', { x, z });
      }
      return;
    }
    const had = this.seenAt(x, z);
    this.scene(x, z, y, wreck ? 25 : force, wreck ? 'wreck' : 'crash');
    if (had || force < 6 && !wreck) return;
    this.remember('crash', x, z);
    const inner = wreck ? 16 : Math.min(12, 4 + force * 0.4);
    for (const a of c.people(x, z, inner, y)) {
      if (!calm(a.state) || a.mind?.act?.kind === 'fight') continue;
      if (a.mind?.act?.kind === 'talk') c.talk.end();
      const m = mindOf(a);
      c.say(a, line(c.rng, 'crash'), 'panic');
      if (wreck || force > 14) { m.panic = wreck ? 0.7 : 0.4; this.stir(); }
      c.flee(a, x, z, c.r(3, 5));
    }
  }

  scene(x: number, z: number, y: number, force: number, kind: SceneKind, victim: Agent | null = null) {
    const c = this.c, life = kind === 'brawl' ? 16 : kind === 'lights' ? 25 : 25 + Math.min(force, 25);
    const old = this.scenes.find((s) => Math.hypot(s.x - x, s.z - z) < 15);
    if (old) {
      old.until = c.now + life; old.force = Math.max(old.force, force);
      if (kind !== 'crash' && kind !== 'lights') Object.assign(old, { kind, victim, x, z });
      return old;
    }
    const s: Scene = { id: this.nextId++, kind, x, y, z, since: c.now, until: c.now + life, force, seen: new Set(), victim, helped: false };
    if (victim) s.seen.add(victim.id);
    this.scenes.push(s);
    if (this.scenes.length > 3) this.scenes.shift()!.until = 0;
    if (kind !== 'brawl') c.after(0.15, null, () => { if (this.scenes.includes(s)) this.draw(s, true); });
    return s;
  }

  private draw(s: Scene, first: boolean) {
    const c = this.c, cap = Math.round((4 + s.force / 3) * c.budget) + 1;
    if (c.sim.wanted >= 3) return;
    let n = 0;
    for (const a of c.acting) if (a.mind?.act?.scene === s) n++;
    const reach = 25 + Math.min(s.force, 20);
    const list = c.people(s.x, s.z, reach, s.y);
    for (const a of list) {
      if (n >= cap) break;
      if (s.seen.has(a.id) || !c.free(a)) continue;
      if (!first && c.rng() < 0.6) continue;
      s.seen.add(a.id);
      const d = far(a.position, s.x, s.z), m = mindOf(a);
      let g = gawk(m, d, s.force, c.rng());
      if (g === 'ignore') continue;
      if (g === 'help' && (s.helped || s.kind === 'lights')) g = 'watch';
      if (g === 'help') s.helped = true;
      if (g === 'recoil' && s.kind === 'lights') g = 'watch';
      if (a.state === 'sit' || a.state === 'wait') { c.gaze(a, { x: s.x, y: s.y, z: s.z }, 6); if (g === 'help') s.helped = false; continue; }
      n++;
      const what = g;
      c.gaze(a, s, 2.5);
      c.after(c.r(0.05, 0.7) + d * 0.015, a, () => { if (c.free(a)) this.attend(a, s, what); });
    }
  }

  private attend(a: Agent, s: Scene, g: ReturnType<typeof gawk>) {
    const c = this.c, d = far(a.position, s.x, s.z), ring = s.kind === 'wreck' ? 14 : 8;
    const seenX = s.x + (a.position.x - s.x) * Math.min(1, 3 / (d || 1)), seenZ = s.z + (a.position.z - s.z) * Math.min(1, 3 / (d || 1));
    if (c.sim.obs.crossesWall(a.position.x, a.position.z, seenX, seenZ)) return;
    if (g === 'help' && s.victim?.alive && (s.victim.state === 'down' || s.victim.state === 'hit') && this.help(a, s.victim, s)) return;
    const helper = g === 'help', film = g === 'film';
    const left = Math.min(s.until - c.now, c.r(14, 30));
    const act = c.start(a, helper ? 'help' : film ? 'film' : 'gawk', left, helper ? 'phone_call' : film ? 'film' : 'idle', { x: s.x, z: s.z, show: film || helper ? 'phone' : 'idle' });
    if (!act) return;
    act.scene = s;
    if (helper) act.n = 1; else stay(c, a, act);
    if (g === 'recoil' || d < ring - 3 || c.sim.net.roadAt(a.position.x, a.position.z, 0.5, false)) c.retreat(a, act, s.x, s.z, Math.max(3, ring - d), 3.2);
    else if ((d > ring + 6 || helper) && c.mobile(a)) {
      const want = helper ? 3.5 : ring + c.r(0, 5);
      let to = c.standOff(a, s.x, s.z, want);
      if (!to) to = c.standOff(a, s.x, s.z, want + 4);
      if (!to) {
        const h = c.sim.net.nearest(s.x, s.z, 25, (e) => e.kind !== 'crossing' && !e.deck && !e.through);
        const q = h?.edge.line.sample(Math.min(h.edge.len, Math.max(0, h.s + c.r(-6, 6))));
        if (q && far(q, a.position.x, a.position.z) > 4 && c.spaced(a, q.x, q.z, 1.3) && c.clear(a, q.x, q.z)) to = { x: q.x, z: q.z };
      }
      if (to) c.walk(a, act, to, helper ? 3.6 : c.r(1.6, 2.4));
    }
  }

  update(dt: number) {
    const c = this.c;
    friendsOf(c).update();
    if (this.lit > c.now && (this.spreadT -= dt) <= 0) { this.spreadT = 0.4; this.spread(0.4); }
    if (this.scenes.length && (this.drawT -= dt) <= 0) {
      this.drawT = 2;
      for (let i = this.scenes.length - 1; i >= 0; i--) {
        const s = this.scenes[i];
        if (s.until <= c.now || far(c.f, s.x, s.z) > 120) { s.until = 0; this.scenes.splice(i, 1); continue; }
        if (s.kind !== 'lights' && c.now - s.since < 20 && far(c.f, s.x, s.z) < 35) c.host.quiet(4);
        if (s.kind !== 'brawl' && s.until - c.now > 10) this.draw(s, false);
      }
    }
  }

  tough(a: Agent, nx: number, nz: number) {
    const act = a.reaction === 'fight' ? a.mind!.act! : null, c = this.c;
    if (!mayFight()) return false;
    if (!act || a.hits || this.bruised.has(a)) return false;
    this.bruised.add(a);
    a.lastHit = c.now; a.hits++;
    act.go = null; act.phase = 1; act.len = Math.max(3, act.len - act.t); act.t = 0.4;
    act.px = nx * 3; act.pz = nz * 3;
    c.flash(act, 'stagger', 0.5);
    c.sim.say(a, line(c.rng, 'hit'), 'pain');
    return true;
  }

  brawl?: (a: Agent, act: Act) => boolean;
  answers(a: Agent) {
    if (!peacefulStarts()) return false;
    const m = mindOf(a), k = a.reaction;
    if (this.bruised.has(a)) return false;
    if (k === 'intervene' || k === 'shove' || k === 'fight') return true;
    return !a.hits && m.courage + m.temper > 1.3 && (this.blows < 3 || this.c.now - this.lastBlow > 20) && this.canFight(a);
  }
  brawled(a: Agent) {
    if (!mayFight()) return;
    const c = this.c;
    this.called = false; this.victim = a; this.caught = this.bruised.has(a);
    this.friends = new Set();
    this.blows = c.now - this.lastBlow < 20 ? this.blows + 1 : 1;
    this.lastBlow = c.now;
    this.remember('fight', a.position.x, a.position.z);
  }
  spent(a: Agent) { this.bruised.add(a); }

  flinch(a: Agent) {
    if (!peacefulStarts()) return false;
    const c = this.c, k = a.mind?.act?.kind;
    if (k === 'fight' || k === 'intervene') { a.mind!.act!.n = 1; return true; }
    if (!calm(a.state) || a.state === 'sit' || a.state === 'cross') return false;
    const m = mindOf(a);
    if (c.now - m.bumped > 30) m.bumps = 0;
    m.bumps += 1.5; m.bumped = m.grudge = c.now;
    if (k === 'talk') c.talk.end();
    if (m.courage < 0.4 || m.bumps > 4 && m.courage < 0.7) return false;
    if ((k === 'confront' || m.bumps >= 3) && m.courage > 0.6 && this.canFight(a)) { this.intervene(a, true, 'standUp'); return true; }
    const act = c.start(a, 'confront', 3, 'angry');
    if (!act) return false;
    c.flash(act, 'flinch');
    c.retreat(a, act, c.f.x, c.f.z, 1.2, 2.8);
    c.say(a, 'shoved');
    return true;
  }


  tick(a: Agent, act: Act) {
    if (act.kind === 'help' && friendsOf(this.c).tick(a, act)) return;
    const c = this.c, f = c.f, d = far(a.position, f.x, f.z), over = act.t >= act.len, p = a.position;
    switch (act.kind) {
      case 'rise':
        if (!over) return;
        if (act.n === 2 && this.canFight(a) && d < 9) this.intervene(a, mindOf(a).temper > 0.7, 'standUp');
        else if (act.n === 1 && mindOf(a).temper > 0.5 && d < 8) { c.start(a, 'confront', 2.5, 'angry'); }
        else c.end(a);
        return;
      case 'gawk': case 'gape': case 'film': case 'report': {
        const s = act.scene as Scene | null, brawl = !s || s.kind === 'brawl';
        if (over || (s && s.until <= c.now)) return c.end(a);
        if (act.check > 0) return;
        act.check = 0.5;
        if (brawl) {
          if (!f.onFoot || d > 30) return c.end(a);
          if (d < 3.2 && !act.go) { if (mindOf(a).courage < 0.6 || !c.retreat(a, act, f.x, f.z, 4, 3.4)) c.flee(a, f.x, f.z); }
          return;
        }
        if (!act.go && act.n === 0) {
          act.n = 1;
          if (a.dist < 17 && c.every('gawkSay', 6)) c.say(a, act.kind === 'film' ? 'film' : s!.kind === 'lights' ? 'siren' : 'gawk', 'annoyed');
        }
        if (watchOn(c, a, act)) return;
        if (!act.go && act.kind === 'gawk' && c.rng() < 0.12) c.flash(act, pick(c.rng, ['point', 'talk', 'shake_head'] as const), 2);
        return;
      }
      case 'help': {
        if (this.nudges.tending(a)) return;
        const v = act.other;
        if (act.phase === 0) {
          if (act.go && !over) return;
          c.next(act, v ? 6 : 7);
          if (over) return c.end(a);
          c.say(a, v ? 'tendVictim' : 'help', 'greet');
          return;
        }
        if (over || (v && act.t > 2.5 && (!v.alive || (v.state !== 'down' && v.state !== 'hit')))) return c.end(a);
        if (v && d < 1.6 && mindOf(a).courage < 0.6) c.flee(a, f.x, f.z, 6);
        return;
      }
      case 'intervene': {
        if (!peacefulStarts()) return c.end(a);
        if (!f.onFoot || d > 22 || over || c.sim.wanted >= 3 || Math.abs(f.y - p.y) > 2) return this.disengage(a, d > 22 || !f.onFoot ? 'backDown' : null);
        if (act.phase === 0) {
          if (d < 2.4) { act.go = null; c.next(act, act.n ? 1.3 : 4); if (act.n) { c.flash(act, 'point'); act.pose = 'angry'; } return; }
          if (act.check <= 0) { act.check = 0.3; if (act.stuck > 1.5 || !c.street.approach(a, act, 1.8, d > 5 ? 4.6 : 2.6)) this.disengage(a, null); }
          return;
        }
        if (d > 5) { act.phase = 0; act.t = 3; return; }
        if (act.n && act.t > 1) {
          const next = c.start(a, 'fight', 14, 'guard');
          if (next && c.every('fightSay', 6)) c.say(a, 'fight', 'annoyed', true);
          return;
        }
        if (over) this.disengage(a, 'backDown');
        return;
      }
      case 'fight': {
        if (!peacefulStarts()) return c.end(a);
        if (this.brawl?.(a, act)) return;
        if (!f.onFoot || d > 18 || over || c.sim.wanted >= 3 || Math.abs(f.y - p.y) > 2) return this.disengage(a, c.sim.wanted >= 3 ? 'beaten' : 'backDown');
        if (act.phase === 1 && act.t < 1.6) return;
        if (act.n >= 3) return this.disengage(a, 'backDown');
        if (act.check <= 0) { act.check = 0.25; if (d > 1.6) { if (act.stuck > 1.5 || !c.street.approach(a, act, 1, d > 4 ? 4.8 : 2.6)) return this.disengage(a, null); } }
        if (d < 1.5) {
          act.go = null; act.phase = 1; act.len = Math.max(2.4, act.len - act.t); act.t = 0; act.n++;
          c.flash(act, 'punch', 0.8);
          c.after(hitAt('punch', 0.25), a, () => {
            if (a.mind?.act !== act || far(a.position, f.x, f.z) > 1.8) return;
            if (c.out.strike && !c.out.strike(a, 5)) this.disengage(a, 'backDown');
          });
        }
        return;
      }
    }
  }
}

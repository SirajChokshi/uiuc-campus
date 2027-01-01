import { yawFromDir } from '../../../core/geo.ts';
import { become, shownGender } from '../people-pdata9/persona.ts';
import { genderOf, type Gendered } from '../../characters/api.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Appearance, Character } from '../../characters/api.ts';
import { throwFrom } from '../../characters/animseat/thrown.ts';
import { Agent } from '../agent.ts';
import type { Ped } from '../api.ts';
import { line } from '../chatter.ts';
import { friendsOf } from '../entry-foes/friends.ts';
import { headOff, keepOff } from '../entry-foes/leave.ts';
import { brawling, brawlsOnWay, type Street } from '../melee/brawls.ts';
import { walkEdge } from '../network.ts';
import { parleyOf } from '../ntrap/parley.ts';
import { calm } from '../reactions/crowd.ts';
import { fresh } from '../reactions/lines.ts';
import { mindOf, type Act } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';
import type { View } from '../view.ts';
import { Lent } from './lent.ts';
import type { AfootAnswer, AfootNow, AfootRider, AfootRiders } from './api.ts';

const GRIPES = ['Hey! I was riding that!', 'What was that for?!', 'You punched me off my ride!', 'Are you serious?! Look at this!', 'Not cool! I just fixed that!'];
const SORE = 120;

interface Handle { crowd: number | null; full: Character | null; fought?: number }
interface Seen { at: number; blows: number; lastBlow: number; fights: number; victim: Agent }
interface Memory { timid: boolean; beaten: boolean; at: number }
interface Punch { dirX: number; dirZ: number; heavy: boolean; damage: number }

const handleOf = (a: Agent) => a.view as Handle | null;
const c0 = (sim: Sim, a: Agent) => sim.crowd.drop(a);

function gripes(a: Agent, wanted: number) {
  const m = mindOf(a);
  return m.temper > 0.5 && m.courage >= 0.3 && wanted < 3;
}

class Walker implements AfootRider {
  readonly ped: Agent;
  host: Afoot;
  hold: Act | null = null;
  fled = false;
  over = false;
  answered = false;
  settling = false;
  private key: object;
  private punch: Punch;
  private seen: Seen;
  private beaten: boolean;
  private goal: { x: number; z: number; speed: number } | null = null;
  private face: { x: number; z: number } | null = null;
  private dodged = false;
  private hits = 1;
  private protest: Act | null = null;
  private trail: { pos: V3; readonly yaw: number } | null = null;
  knocks = 0;
  private base = 0;

  constructor(host: Afoot, a: Agent, key: object, punch: Punch, seen: Seen, beaten: boolean) {
    this.host = host; this.ped = a; this.key = key; this.punch = punch; this.seen = seen; this.beaten = beaten;
  }

  get body() { return handleOf(this.ped)?.full ?? null; }
  get drawn() { const h = handleOf(this.ped); return !!h && (!!h.full || h.crowd !== null); }
  get fighting() { const a = this.ped; return brawling(a) || a.state === 'hit' || a.state === 'down'; }
  get blows() { return this.knocks + (this.ped.hits - this.base); }
  get lent() { return !!this.host.lent?.has(this.ped); }
  get now(): AfootNow {
    const a = this.ped, c = this.host.sim.crowd;
    if (!a.alive) return 'gone';
    if (this.fled) return 'fled';
    if (brawling(a) || a.state === 'hit' || a.state === 'down' || a.state === 'dodge') return 'busy';
    if (a.state === 'flee' || a.state === 'cower') {
      if (this.dodged && a.hits === this.hits && a.state === 'flee') return 'busy';
      return 'fled';
    }
    if (!this.answered) return 'busy';
    if (a.reaction && a.mind!.act !== this.hold) return 'busy';
    if (parleyOf(c)?.settling(a) || a.mind?.pending) return 'busy';
    return 'calm';
  }

  keep() {
    const a = this.ped, c = this.host.sim.crowd;
    if (this.hold && a.mind?.act === this.hold && a.state === this.hold.show) return this.hold;
    if (!calm(a.state)) return null;
    if (a.state === 'cross') a.state = 'walk';
    const act = c.start(a, 'rise', 600, 'idle', { loose: true, look: null, x: a.position.x - Math.sin(a.yaw), z: a.position.z - Math.cos(a.yaw) });
    if (!act) return null;
    act.moved = true;
    a.anim = 'idle';
    this.hold = act;
    return act;
  }

  step(dt: number) {
    if (this.trail) { this.track(); return; }
    const a = this.ped, c = this.host.sim.crowd, g = this.goal;
    if (g) {
      const d = Math.hypot(g.x - a.position.x, g.z - a.position.z);
      if (d > 0.15) {
        const speed = Math.min(g.speed, 0.6 + d * 1.8);
        if (d < 1.6) {
          const k = Math.min(1, dt * 8);
          a.velocity.x += (((g.x - a.position.x) / d) * speed - a.velocity.x) * k;
          a.velocity.z += (((g.z - a.position.z) / d) * speed - a.velocity.z) * k;
          c.host.move(a, dt);
          a.face = yawFromDir(g.x - a.position.x, g.z - a.position.z);
          a.anim = a.speed < 0.25 ? 'idle' : a.speed < 2.3 ? 'walk' : 'run';
        } else c.host.steer(a, g.x, g.z, speed, dt);
        return;
      }
    }
    c.host.halt(a, dt);
    if (Math.abs(a.velocity.x) + Math.abs(a.velocity.z) < 0.12) a.velocity.x = a.velocity.z = a.speed = 0;
    if (this.face) a.face = yawFromDir(this.face.x - a.position.x, this.face.z - a.position.z);
    a.anim = a.speed > 0.5 ? 'walk' : 'idle';
  }

  get trailing() { return !!this.trail && !this.fighting && this.blows <= 0; }

  watch() {
    const a = this.ped;
    if (!a.alive || this.over) return;
    if (this.trail) {
      if (this.fighting || this.blows > 0) return;
      if (!calm(a.state)) { a.state = 'walk'; a.goal = null; }
      if (a.mind?.act !== this.hold) { c0(this.host.sim, a); this.keep(); }
      return;
    }
    if (a.far >= 0) this.host.sim.far.promote(a, 4);
    const h = handleOf(a);
    if (h) h.fought = this.host.sim.time;
    if (a.state === 'dodge') this.dodged = true;
    else if (a.state === 'flee' && this.dodged && a.hits === this.hits) {
      if (a.timer > 1.2) a.timer = 1.2;
    } else if (calm(a.state)) {
      this.dodged = false; this.hits = a.hits;
      if (this.answered && !a.mind?.act && !this.fled) this.keep();
    } else if (a.hits > this.hits) this.dodged = false;
  }

  answer(): AfootAnswer {
    const a = this.ped, sim = this.host.sim, c = sim.crowd, t = c.trouble;
    const struck = a.hits > 1;
    a.hits = 0;
    const how = this.beaten || struck ? 'flee' : this.host.judgeAt(a, this.punch.heavy, this.seen);
    this.answered = true;
    a.hits = this.hits = 1;
    a.lastHit = this.seen.at;
    mindOf(a).grudge = a.lastHit;
    const p = a.position;
    const tx = c.f.x - p.x, tz = c.f.z - p.z, d = Math.hypot(tx, tz) || 1;
    a.threatX = p.x + (tx / d) * 2; a.threatZ = p.z + (tz / d) * 2;
    if (this.beaten) t.spent(a);
    let out = how;
    switch (how) {
      case 'fight':
        if (this.punch.heavy) { if (!this.rise()) out = 'complain'; }
        else if (!this.host.square(a, this.seen)) out = 'complain';
        break;
      case 'complain':
        if (this.punch.heavy) this.rise();
        break;
      case 'flee':
        break;
      default: { const never: never = how; void never; }
    }
    switch (out) {
      case 'fight':
        break;
      case 'complain':
        t.spent(a);
        if (a.mind?.act === this.hold) this.complain();
        break;
      case 'flee':
        t.spent(a);
        sim.say(a, line(c.rng, 'recover'), 'pain');
        c.flee(a, c.f.x, c.f.z, 8);
        this.fled = true;
        break;
      default: { const never: never = out; void never; }
    }
    this.host.remember(this.key, a.timid, true);
    return out;
  }

  follow(at: { pos: V3; readonly yaw: number } | null) {
    const a = this.ped;
    if (at) {
      if (!this.keep()) return;
      this.knocks = 0; this.base = a.hits; this.settling = false;
      this.goal = null; this.face = null;
      this.trail = at;
      this.track();
      return;
    }
    if (!this.trail) return;
    this.trail = null;
    this.settling = false;
    a.gx = 1e9;
    if (this.lent) this.body?.play(a.anim, a.speed);
  }

  track() {
    const a = this.ped, t = this.trail;
    if (!t || !this.trailing) return;
    a.position.x = t.pos.x; a.position.y = t.pos.y; a.position.z = t.pos.z;
    a.yaw = a.face = t.yaw;
    a.velocity.x = a.velocity.z = a.speed = 0;
  }

  private rise() {
    const a = this.ped, c = this.host.sim.crowd, m = mindOf(a);
    const act = this.hold;
    if (!act || m.act !== act) return false;
    m.grudge = a.lastHit = c.now;
    if (!this.host.risen(a, this.seen)) { a.lastHit = m.grudge = this.seen.at; return false; }
    const up = m.act;
    if (!up || up.n !== 2) return false;
    up.t = 0.8;
    if (mindOf(a).temper > 0.7) this.host.street.opened(a, this.seen.at);
    return true;
  }

  private complain() {
    const a = this.ped, c = this.host.sim.crowd, m = mindOf(a);
    m.bumps = 1; m.bumped = c.now;
    const act = c.start(a, 'confront', 3, 'angry', { loose: true });
    if (!act) return;
    c.flash(act, 'point');
    if (Math.hypot(a.position.x - c.f.x, a.position.z - c.f.z) < 1.5) c.retreat(a, act, c.f.x, c.f.z, 0.8, 1.6);
    c.say(a, fresh(c.rng, GRIPES), 'annoyed', true);
  }

  walk(x: number, z: number, speed: number) {
    if (!this.keep()) return false;
    this.goal = { x, z, speed };
    return true;
  }
  stand(x: number, z: number) {
    if (!this.keep()) return false;
    this.goal = null; this.face = { x, z };
    return true;
  }
  open(x: number, z: number) {
    const a = this.ped, p = a.position, o = this.host.sim.obs;
    if (a.edge && brawlsOnWay(a)) return true;
    return o.free(x, z, 0.25) && o.clearLine(p.x, p.z, x, z, 0.2);
  }

  settle(now = false) {
    const a = this.ped, c = this.host.sim.crowd;
    if (!a.alive) return;
    this.settling = true;
    this.answered = true;
    this.fled = false;
    if (brawling(a)) { this.host.street.callOff(a, now); return; }
    if (a.state === 'hit' || a.state === 'down' || a.state === 'dodge') return;
    if (a.state === 'flee' || a.state === 'cower') {
      if (!now) return;
      a.state = 'walk'; a.goal = null; a.edge = null;
    }
    if (a.mind?.act && a.mind.act !== this.hold) c.end(a);
    this.keep();
  }

  robbed(text: string) {
    const a = this.ped, c = this.host.sim.crowd;
    if (!a.alive) return false;
    this.answered = true;
    if (this.protest) return true;
    if (brawling(a)) { this.host.street.callOff(a); return false; }
    if (!calm(a.state)) return false;
    this.goal = null;
    if (a.state === 'cross') a.state = 'walk';
    const act = c.start(a, 'startle', 2.4, 'angry', { loose: true });
    if (!act) return false;
    act.n = 1;
    c.flash(act, 'point');
    this.protest = act;
    c.say(a, text, 'annoyed', true);
    return true;
  }

  leave(flee: boolean) {
    const a = this.ped, c = this.host.sim.crowd;
    if (this.over) return;
    this.over = true;
    this.host.forget(this.key);
    this.host.forgetWalker(this);
    if (!a.alive) return;
    const was = this.lent ? this.body : null;
    if (was) {
      was.object.updateWorldMatrix(true, false);
      const next = this.host.lent!.own(a);
      if (next) throwFrom(next.object, was.object);
    }
    mindOf(a).cool = c.now + 40;
    c.trouble.spent(a);
    if (flee) {
      if (a.state !== 'flee' && a.state !== 'cower' && a.state !== 'hit' && a.state !== 'down') c.flee(a, c.f.x, c.f.z, 8);
      return;
    }
    if (a.mind?.act === this.hold) c.end(a);
    headOff(c, a);
    this.host.walkers.add(a);
  }

  drop() {
    this.over = true;
    this.host.forget(this.key);
    this.host.forgetWalker(this);
    const a = this.ped;
    this.host.lent?.back(a);
    if (a.alive) this.host.sim.remove(a);
  }
}

export class Afoot implements AfootRiders {
  readonly sim: Sim;
  readonly street: Street;
  readonly walkers = new Set<Agent>();
  private live = new Map<Agent, Walker>();
  private seenAt = new WeakMap<object, Seen>();
  private memory = new WeakMap<object, Memory>();
  private after: (() => void)[] = [];
  private view: View | null = null;
  lent: Lent | null = null;
  private hooked = false;
  private resetting = false;
  private next = 800000;
  private keepT = 0;

  constructor(sim: Sim, street: Street) { this.sim = sim; this.street = street; }

  private hook() {
    if (this.hooked) return;
    this.hooked = true;
    const sim = this.sim, c = sim.crowd;
    const tick = c.tick.bind(c), end = c.end.bind(c), flee = c.flee.bind(c), update = c.update.bind(c);
    const remove = sim.remove.bind(sim), reset = sim.reset.bind(sim);
    const knock = sim.knock.bind(sim);
    sim.knock = (...args) => {
      const w = this.live.size ? this.live.get(args[0]) : undefined;
      if (w) w.knocks++;
      knock(...args);
    };
    c.tick = (a, dt) => {
      const w = this.live.size ? this.live.get(a) : undefined;
      if (!w || !w.hold || a.mind?.act !== w.hold || a.state !== w.hold.show) return tick(a, dt);
      w.step(dt);
      return true;
    };
    c.end = (a) => {
      const w = this.live.size ? this.live.get(a) : undefined;
      if (!w || !w.answered || !a.alive || !a.mind?.act || a.state !== a.mind.act.show) { end(a); return; }
      const act = a.mind.act;
      if (act === w.hold) return;
      if (act.kind === 'talk') c.talk.left(a);
      c.drop(a);
      a.state = 'walk';
      a.velocity.x = a.velocity.z = a.speed = 0;
      if (!w.keep()) { a.anim = 'idle'; c.host.rejoin(a); }
    };
    c.flee = (a, x, z, t) => {
      const w = this.live.size ? this.live.get(a) : undefined;
      if (w?.trailing) return;
      if (w && w.answered && !w.settling && !(a.state === 'dodge' && a.hits <= 1)) w.fled = true;
      flee(a, x, z, t);
    };
    c.update = (dt, vehicles) => {
      update(dt, vehicles);
      if (this.live.size) for (const w of this.live.values()) w.watch();
      if (this.walkers.size && (this.keepT -= dt) <= 0) {
        this.keepT = 0.5;
        for (const a of this.walkers) {
          if (!a.alive || sim.time - (a.mind?.grudge ?? 0) > 45) { this.walkers.delete(a); continue; }
          keepOff(c, a);
        }
      }
    };
    sim.reset = () => { this.resetting = true; try { reset(); } finally { this.resetting = false; } };
    sim.remove = (a) => {
      if (!this.resetting && (this.live.size || this.walkers.size) && (this.live.has(a) || (this.walkers.has(a) && a.state === 'flee')) && a.view && !a.passage && !a.mind?.rider && this.seen(a.position.x, a.position.z)) return;
      remove(a);
    };
  }

  drawn(view: object | null, fn: () => void) {
    const v = view as View | null;
    if (v && !this.view) {
      this.view = v;
      const update = v.update.bind(v), lent = (this.lent = Lent.fits(v) ? new Lent(v, this.sim) : null);
      v.update = (sim, dt) => {
        if (this.live.size) for (const a of this.live.keys()) {
          const h = handleOf(a);
          if (!h || !h.full) { v.refresh(); break; }
        }
        if (this.live.size) for (const w of this.live.values()) w.track();
        if (lent) lent.draw(() => update(sim, dt)); else update(sim, dt);
        if (!this.live.size) return;
        for (const a of this.live.keys()) {
          const h = handleOf(a);
          if (h) h.fought = sim.time;
          if (h?.full && !h.full.object.visible && a.dist < 8) h.full.object.visible = true;
        }
        for (const f of this.after) f();
      };
    }
    this.after.push(fn);
    return () => { const i = this.after.indexOf(fn); if (i >= 0) this.after.splice(i, 1); };
  }

  seen(x: number, z: number) {
    const f = this.sim.focus;
    if (f.inside) return false;
    return Math.hypot(x - f.x, z - f.z) < 60 && this.sim.crowd.host.visible(x, z);
  }

  witness(key: object, at: V3, heavy: boolean) {
    const sim = this.sim, c = sim.crowd, t = c.trouble;
    const old = this.seenAt.get(key);
    if (old && sim.time - old.at < 15) return;
    const victim = new Agent(this.next++, { seed: this.next, gender: genderOf(key as Gendered) ?? undefined, role: 'passerby' });
    victim.position = { x: at.x, y: at.y, z: at.z };
    victim.state = 'down'; victim.alive = false;
    this.seenAt.set(key, { at: sim.time, blows: t['blows'], lastBlow: t['lastBlow'], fights: c.count('fight') + c.count('intervene'), victim });
    t.brawled(victim);
    friendsOf(c).struck(victim, heavy);
    t.struck(victim, 'punch', 3.2, () => sim.alarm(at.x, at.z, 16, 'witness'));
    if (heavy) for (const b of sim.near(at.x, at.z, 16 * 1.8)) {
      if (b.npc || b.group || b.spot || b.goal || b.state !== 'walk' || c.rng() < 0.5) continue;
      b.state = c.rng() < 0.4 ? 'phone' : 'idle'; b.anim = b.state === 'phone' ? 'phone' : 'idle';
      b.face = yawFromDir(at.x - b.position.x, at.z - b.position.z); b.timer = c.r(4, 9);
    }
  }

  forget(key: object) { this.seenAt.delete(key); }
  forgetWalker(w: Walker) { this.live.delete(w.ped); }
  remember(key: object, timid: boolean, beaten: boolean) { this.memory.set(key, { timid, beaten, at: this.sim.time }); }

  judge(ped: Ped, heavy: boolean): AfootAnswer {
    const a = ped as Agent, sim = this.sim, c = sim.crowd, t = c.trouble, m = mindOf(a);
    if (heavy || this.street.nerve(a) === 'plain') {
      const blows = c.now - t['lastBlow'] < 20 ? t['blows'] + 1 : 1;
      const brave = !a.hits && !t['bruised'].has(a) && m.courage + m.temper > 1.3 && blows < 3 && c.f.onFoot && t.canFight(a);
      if (brave) return m.temper > 0.7 ? 'fight' : 'complain';
    } else if (this.street.nerve(a) === 'fights') return 'fight';
    return !a.hits && !t['bruised'].has(a) && gripes(a, sim.wanted) ? 'complain' : 'flee';
  }

  judgeAt(a: Agent, heavy: boolean, seen: Seen) {
    return this.asThen(seen, () => this.judge(a, heavy));
  }

  square(a: Agent, seen: Seen) {
    const hits = a.hits;
    a.hits = 0;
    const ok = this.asThen(seen, () => this.street.squareUp(a, seen.at));
    a.hits = Math.max(1, hits);
    return ok;
  }

  private asThen<T>(seen: Seen, fn: () => T): T {
    const c = this.sim.crowd, t = c.trouble, blows = t['blows'], last = t['lastBlow'];
    const count = c.count, own = Object.hasOwn(c, 'count');
    t['blows'] = seen.blows; t['lastBlow'] = seen.lastBlow;
    c.count = (k) => (k === 'fight' ? seen.fights : k === 'intervene' ? 0 : count.call(c, k));
    try { return fn(); } finally {
      t['blows'] = blows; t['lastBlow'] = last;
      if (own) c.count = count; else delete (c as { count?: unknown }).count;
    }
  }

  risen(a: Agent, seen: Seen) {
    const t = this.sim.crowd.trouble, blows = t['blows'], last = t['lastBlow'];
    t['blows'] = Math.min(2, seen.at - seen.lastBlow < 20 ? seen.blows + 1 : 1);
    t['lastBlow'] = this.sim.time;
    try { return t.risen(a); } finally { t['blows'] = blows; t['lastBlow'] = last; }
  }

  put(key: object, at: V3, yaw: number, look: Appearance, punch: Punch, lent?: { body: Character; owner(): boolean }): AfootRider | null {
    const sim = this.sim, c = sim.crowd, host = c.host;
    if (sim.focus.inside || !sim.net.nearest(at.x, at.z, 40, walkEdge)) return null;
    this.hook();
    this.witness(key, at, punch.heavy);
    const seen = this.seenAt.get(key)!;
    const mix = sim.demand.mix(at.x, at.z);
    const a = host.make(at.x, at.z, sim.demand.dominant(mix), mix);
    const was = this.memory.get(key);
    become(a, look, { gender: shownGender(look, lent?.body) ?? genderOf(key as Gendered), role: look.role }); a.mind = null;
    become(seen.victim, { ...a.look });
    a.timid = was ? was.timid : ((Math.imul((look.seed ?? a.id) | 0, 0x9e3779b1) >>> 0) % 5) === 0;
    a.position.x = at.x; a.position.y = at.y; a.position.z = at.z;
    a.yaw = a.face = yaw;
    a.anim = 'idle'; a.state = 'walk'; a.timer = 60;
    a.ground = at.y; a.gx = 1e9;
    host.rejoin(a);
    if (!a.alive) return null;
    a.state = 'walk';
    a.position.x = at.x; a.position.y = at.y; a.position.z = at.z;
    a.yaw = a.face = yaw;
    const m = mindOf(a);
    m.cool = c.now + 60;
    const beaten = !!was?.beaten && sim.time - was.at < SORE;
    const w = new Walker(this, a, key, punch, seen, beaten);
    if (!w.keep()) { sim.remove(a); return null; }
    this.live.set(a, w);
    for (const s of c.trouble.scenes) if (s.victim === seen.victim) { s.victim = a; s.seen.add(a.id); }
    if (c.trouble['victim'] === seen.victim) c.trouble['victim'] = a;
    a.hits = 1; a.lastHit = m.grudge = seen.at;
    a.threatX = at.x - punch.dirX * 2; a.threatZ = at.z - punch.dirZ * 2;
    if (lent && this.lent) this.lent.give(a, lent.body, lent.owner, () => w.trailing);
    else this.view?.refresh();
    return w;
  }
}

import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { allows } from '../../../core/peaceful.ts';
import type { FighterState, MeleeBody, MeleeEnd } from '../../player/api.ts';
import type { Loan } from '../actors/host.ts';
import { OffSteps } from '../entry-counter/offsteps.ts';
import { Curb } from '../entry-foes/curb.ts';
import { spares } from '../entry-pal/hook.ts';
import { guardBrawls, mayFight } from '../peaceful-react/block.ts';
import type { Agent } from '../agent.ts';
import type { Actor, Ped } from '../api.ts';
import { aimedBlow, caught, floorAlong, halt } from '../ncarin2/struck.ts';
import type { WEdge } from '../network.ts';
import type { Sample } from '../util.ts';
import { line } from '../chatter.ts';
import { friendsOf } from '../entry-foes/friends.ts';
import { parleyOf } from '../ntrap/parley.ts';
import { calm } from '../reactions/crowd.ts';
import { mindOf, type Act } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';
import type { BrawlHooks, BrawlNerve, Brawls } from './api.ts';

const drawn = (a: Agent): Character | null => (a.view as { full?: Character | null } | null)?.full ?? null;
const held = new Map<Agent, Held>();

export const brawling = (a: Agent) => held.size > 0 && held.has(a);
export function holdBrawler(a: Agent, act: Act) {
  const h = held.size > 0 ? held.get(a) : undefined;
  return !!h && h.act === act;
}

let ways = false;
export const brawlsOnWay = (a: Agent) => ways && !!a.edge && !a.goal && !a.spot && !a.edge.cross && a.edge.kind !== 'crossing' && a.state !== 'cross' && a.state !== 'sit'
  && (!!a.edge.deck || a.edge.through || !!a.edge.clipped || !!a.edge.passage || !!a.edge.bridge || a.edge.kind === 'steps');
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

abstract class Held implements MeleeBody {
  readonly brawler = true as const;
  a: Agent; sim: Sim; act: Act | null = null;
  over = false;
  constructor(sim: Sim, a: Agent) { this.sim = sim; this.a = a; held.set(a, this); }
  get id() { return this.a.id; }
  get position() { return this.a.position; }
  get yaw() { return this.a.yaw; }
  set yaw(v: number) { this.a.yaw = this.a.face = v; }
  character() { return drawn(this.a); }
  play(anim: Anim, speed?: number) { this.a.anim = anim; if (speed !== undefined) this.a.speed = speed; }
  done() { this.over = true; if (held.get(this.a) === this) held.delete(this.a); }
  abstract alive(): boolean;
  abstract move(vx: number, vz: number, dt: number): void;
}

class Passer extends Held {
  scripted: boolean;
  since: number;
  reported = -100;
  how: 'flee' | 'leave' | null = null;
  way: WEdge | null; room = 0;
  private exit: OffSteps | null = null;
  curb: Curb | null;
  constructor(sim: Sim, a: Agent, act: Act, scripted: boolean, way: WEdge | null = null) {
    super(sim, a); this.act = act; this.scripted = scripted; this.since = sim.time; act.go = null; act.px = act.pz = 0; act.look = null;
    this.way = way; this.curb = scripted ? null : new Curb(sim, a);
    if (way) { a.edge = way; this.room = Math.max(way.hw + 0.3, this.off(way, a.position.x, a.position.z)); }
  }
  private off(e: WEdge, x: number, z: number) { e.line.sample(e.line.project(x, z), q); return Math.hypot(q.x - x, q.z - z); }
  private fits(x: number, z: number) {
    const e = this.way!, s = e.line.project(x, z);
    e.line.sample(s, q);
    const past = (s <= 0.05 || s >= e.len - 0.05) && Math.abs((x - q.x) * q.dx + (z - q.z) * q.dz) > 0.1;
    if (past) {
      const L = this.sim.host().levels, y = this.a.position.y;
      const next = (s <= 0.05 ? e.a : e.b).edges.find((o) => {
        if (o === e || o.cross || o.kind === 'crossing') return false;
        const t = o.line.project(x, z);
        return t > 0.02 && t < o.len - 0.02 && Math.abs(L.on(o, t) - y) < 0.8 && this.off(o, x, z) <= this.room + 0.5;
      });
      if (!next) { e.line.sample(s, q); return false; }
      this.way = this.a.edge = next; this.room = Math.max(this.room, next.hw + 0.3);
      if (!brawlsOnWay(this.a)) { this.way = null; this.sim.crowd.loosen(this.a); }
      return true;
    }
    return Math.hypot(q.x - x, q.z - z) <= this.room;
  }
  alive() { return !this.over && this.a.alive && this.a.mind?.act === this.act && this.a.state === this.act!.show; }
  shuns(x: number, z: number) { return !this.way && !!this.curb?.bars(x, z); }
  move(vx: number, vz: number, dt: number) {
    if (!mayFight()) return;
    const a = this.a, p = a.position;
    if (this.way && (this.exit ??= new OffSteps(this.sim, a)).leaves(this.way, this.room, this.act!, dt)) this.way = null;
    if (this.way && (vx || vz) && !this.fits(p.x + vx * dt, p.z + vz * dt)) {
      const t = vx * q.dx + vz * q.dz;
      vx = q.dx * t; vz = q.dz * t;
      if (!this.fits(p.x + vx * dt, p.z + vz * dt)) vx = vz = 0;
    }
    if (this.curb && !this.way) ({ x: vx, z: vz } = this.curb.keep(vx, vz, dt));
    a.velocity.x = vx; a.velocity.z = vz;
    this.sim.crowd.host.move(a, dt);
  }
  approach(x: number, z: number, speed: number, dt: number) {
    if (!mayFight()) return;
    if (!this.way) { this.sim.crowd.host.steer(this.a, x, z, speed, dt); return; }
    const a = this.a, dx = x - a.position.x, dz = z - a.position.z, d = Math.hypot(dx, dz) || 1;
    this.move((dx / d) * speed, (dz / d) * speed, dt);
    this.yaw = Math.atan2(-dx, -dz);
    a.anim = a.speed > 2.4 ? 'run' : 'walk';
  }
  quit(): MeleeEnd | null {
    const c = this.sim.crowd;
    if (this.act!.len <= 0 || !peacefulStarts()) return 'released';
    if (this.scripted || this.act!.kind !== 'fight') return null;
    return this.sim.wanted >= 4 || this.sim.time - this.since > 60 || !c.f.onFoot ? 'gave_up' : parleyOf(c)?.quit(this.a) ?? null;
  }
  struck(h: { dirX: number; dirZ: number; outcome: string; crime: boolean }) {
    if (!peacefulStarts()) return false;
    const a = this.a, c = this.sim.crowd, t = c.trouble, p = a.position, first = this.reported < 0;
    a.lastHit = this.sim.time;
    mindOf(a).grudge = this.sim.time;
    a.threatX = p.x - h.dirX * 2; a.threatZ = p.z - h.dirZ * 2;
    const say = h.crime && (first || h.outcome === 'ko' || (h.outcome === 'knockdown' && this.sim.time - this.reported > 12));
    if (!say) return false;
    this.reported = this.sim.time;
    a.hits++;
    if (first) t.brawled(a);
    friendsOf(c).struck(a, h.outcome === 'ko');
    this.sim.host().world.onHit(a, true, 'punch', 3.2);
    if (first || c.every('brawlPain', 3)) this.sim.say(a, line(c.rng, 'hit'), 'pain');
    t.struck(a, 'punch', 3.2, () => this.sim.alarm(p.x, p.z, first ? 16 : 10, 'witness'));
    return true;
  }
  changed(s: FighterState) { if (peacefulStarts() && this.alive()) this.a.state = this.act!.show = s === 'down' || s === 'out' ? 'down' : 'idle'; }
  back(why: MeleeEnd) {
    const a = this.a, c = this.sim.crowd, live = this.alive();
    this.done();
    if (!live) return;
    a.velocity.x = a.velocity.z = a.speed = 0;
    a.state = this.act!.show = 'idle';
    mindOf(a).cool = c.now + 40;
    c.trouble.spent(a);
    if (!this.scripted && this.how === null && parleyOf(c)?.over(a, why, !!this.way)) return;
    const flee = this.how ? this.how === 'flee' : !this.scripted && (why === 'ko' || (why === 'gave_up' && this.sim.wanted >= 3));
    if (!this.scripted && this.how === null) {
      if (why === 'ko') this.sim.say(a, line(c.rng, 'recover'), 'pain');
      else if (why === 'gave_up' || why === 'escaped') c.say(a, flee ? 'beaten' : 'backDown', 'annoyed');
    }
    if (flee) {
      c.flee(a, c.f.x, c.f.z, 8);
      if (this.way && a.alive && a.goal) { a.goal = null; c.host.rejoin(a); }
      return;
    }
    c.end(a);
  }
}

class Cast extends Held {
  loan!: Loan;
  constructor(sim: Sim, a: Agent) { super(sim, a); }
  alive() { return !this.over && this.a.alive && !this.a.npc?.actor?.hidden; }
  move(vx: number, vz: number, dt: number) { this.loan.move(vx, vz, dt); }
  struck(h: { crime: boolean }) {
    if (!peacefulStarts()) return false;
    this.loan.report('punch', true, 3.2, h.crime);
    return h.crime && this.loan.crime;
  }
  changed(s: FighterState) {
    if (!peacefulStarts()) return;
    const lying = s === 'down' || s === 'out';
    this.a.state = lying ? 'down' : 'idle';
    this.loan.show(lying ? 'down' : s === 'stagger' ? 'hurt' : s === 'approach' ? 'walk' : 'idle');
  }
  back() { this.done(); this.loan.giveBack(); }
}

export class Street implements Brawls {
  private sim: Sim;
  private hooks: BrawlHooks | null = null;
  constructor(sim: Sim) {
    this.sim = sim;
    held.clear(); ways = true;
    sim.crowd.trouble.brawl = (a, act) => { if (allows('fight')) return this.offer(a, act); sim.crowd.end(a); return true; };
  }
  attach(h: BrawlHooks | null) { this.hooks = h; }

  private offer(a: Agent, act: Act) {
    if (!peacefulStarts()) { this.sim.crowd.end(a); return true; }
    if (!this.hooks) return false;
    if (brawling(a) || !(this.sim.crowd.mobile(a) || act.loose || this.free(a))) return false;
    const way = this.loosen(a, act);
    if (way === undefined) return false;
    const b = new Passer(this.sim, a, act, false, way);
    if (this.opening.has(a)) { b.reported = Math.max(0, this.opening.get(a)!); this.opening.delete(a); }
    if (this.hooks.start(b, a)) return true;
    b.done();
    if (way) { this.sim.crowd.end(a); return true; }
    act.look = this.sim.focus;
    return false;
  }

  private loosen(a: Agent, act: Act): WEdge | null | undefined {
    const c = this.sim.crowd, p = a.position;
    if (act.loose || c.cut(a)) return null;
    if (a.spot?.anchor || a.goal?.free !== undefined || a.state === 'cross') return undefined;
    const way = brawlsOnWay(a) ? a.edge : null, e = a.edge;
    if (!way && ((e && (e.deck || e.through)) || (a.goal && c.host.stacked(p.x, p.z)))) return undefined;
    c.loosen(a); act.loose = true;
    return way;
  }

  private readonly guarded = guardBrawls(this);
  actor(ped: Ped) { return ((ped as Agent).npc?.actor as unknown as Actor | undefined); }

  canHit(ped: Ped) {
    const a = ped as Agent;
    if (!peacefulStarts()) return false;
    if (!a.alive || (a.npc && spares(a.npc.actor))) return false;
    if (a.npc?.opts.invulnerable || a.npc?.actor?.hidden) return false;
    if (brawling(a)) return true;
    return a.state !== 'down' && (a.state !== 'hit' || (!!a.npc?.actor && a.velocity.y <= 0));
  }

  nerve(ped: Ped): BrawlNerve {
    const a = ped as Agent, c = this.sim.crowd;
    if (!peacefulStarts()) return 'plain';
    if (caught(this.sim, a)) return 'reels';
    if (a.npc || !a.alive || !calm(a.state) || a.state === 'sit' || a.state === 'cross' || !this.free(a)) return 'plain';
    if (a.mind?.act && !a.reaction) return 'plain';
    return c.trouble.answers(a) ? 'fights' : 'reels';
  }

  take(ped: Ped, suspend = false) {
    const a = ped as Agent, c = this.sim.crowd;
    if (!a?.alive || brawling(a) || !peacefulStarts()) return null;
    if (a.far >= 0) this.sim.far.promote(a, 4);
    if (a.npc) {
      const ctl = a.npc.actor;
      if (!ctl?.borrow) return null;
      const b = new Cast(this.sim, a), loan = ctl.borrow({ tick() {}, ended() { b.done(); }, suspend });
      if (!loan) { b.done(); return null; }
      b.loan = loan; a.state = 'idle';
      return b;
    }
    friendsOf(c).note(a);
    if (a.mind?.act?.kind === 'talk') c.talk.end();
    if (!this.free(a)) return null;
    const scripted = !this.asking;
    const kind = !scripted && !c.trouble.answers(a) ? 'confront' : 'fight';
    const usual = c.mobile(a);
    const act = c.start(a, kind, 600, 'idle', { loose: usual, look: null });
    if (!act) return null;
    const way = usual ? (act.loose ? null : undefined) : this.loosen(a, act);
    if (way === undefined) { c.end(a); return null; }
    this.opening.delete(a);
    return new Passer(this.sim, a, act, scripted, way);
  }
  private free(a: Agent) {
    const c = this.sim.crowd, e = a.edge;
    if (c.mobile(a) || brawlsOnWay(a)) return true;
    return !a.spot?.anchor && !a.goal && a.state !== 'cross' && a.state !== 'sit' && !(e && (e.deck || e.through || e.cross)) && c.host.stacked(a.position.x, a.position.z);
  }
  private asking = false;
  provoke(ped: Ped) {
    if (!peacefulStarts()) return null;
    this.asking = true;
    const undo = caught(this.sim, ped as Agent) ? halt(this.sim, ped as Agent) : null;
    try {
      const b = this.take(ped);
      if (!b) undo?.();
      if (b && (b as Passer).act?.kind === 'fight') this.sim.crowd.after(0.4, ped as Agent, () => { if (b.alive()) this.sim.crowd.say(ped as Agent, 'standUp', 'annoyed', true); });
      return b;
    } finally { this.asking = false; }
  }

  squareUp(ped: Ped, reported: number) {
    const b = this.hooks ? this.provoke(ped) : null;
    if (!(b instanceof Passer)) return false;
    b.reported = Math.max(0, reported);
    if (b.act?.kind === 'fight' && this.hooks!.start(b, ped as Agent)) return true;
    b.done(); this.sim.crowd.end(ped as Agent);
    return false;
  }
  knock(ped: Ped, dx: number, dz: number) {
    if (!peacefulStarts()) return;
    const a = ped as Agent;
    if (!a.alive) return;
    if (a.far >= 0) this.sim.far.promote(a, 4);
    a.lastHit = -10;
    const facing = a.yaw, seated = a.state === 'sit';
    aimedBlow(a, () => this.sim.knock(a, dx * 3.2, dz * 3.2, true, 'punch', 3.2));
    floorAlong(this.sim, a, facing, seated, dx, dz);
  }
  wade(x: number, z: number) {
    for (const a of this.sim.near(x, z, 2.5)) if (!a.npc) mindOf(a).bumped = this.sim.crowd.now;
  }
  miss(x: number, y: number, z: number) {
    if (!peacefulStarts()) return;
    for (const a of this.sim.near(x, z, 3)) if (!a.npc && !brawling(a) && calm(a.state) && Math.abs(a.position.y - y) < 1.5) this.sim.crowd.trouble.flinch(a);
  }
  private opening = new WeakMap<Agent, number>();
  opened(ped: Ped, at: number) { this.opening.set(ped as Agent, at); }
  callOff(ped: Ped, now = false) {
    const h = held.get(ped as Agent);
    if (!(h instanceof Passer) || !h.act) return;
    h.how = 'leave'; h.act.len = 0;
    if (now) h.back('released');
  }
  dismiss(ped: Ped, how: 'flee' | 'leave') { const h = held.get(ped as Agent); if (h instanceof Passer) h.how = how; }
}

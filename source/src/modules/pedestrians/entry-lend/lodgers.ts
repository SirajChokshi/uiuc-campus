import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../activities/api.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { isSeated } from '../../characters/climb/indoor/names.ts';
import '../../interiors/api.ts';
import type { Lendable } from '../../player/brawl/lend.ts';
import type { MeleeReply } from '../../player/entry-lend/api.ts';
import { rise, type Riser } from '../../player/entry-lend/rise.ts';
import type { Foe } from '../../player/melee/foe.ts';
import type { EngageOptions, FighterState, MeleeBody, MeleeEnd } from '../../player/melee/api.ts';
import type { ActorControl, Borrower, Loan } from '../actors/host.ts';
import { keepPersona, keptPersona, lendPersona, ownedPersona, useLooks, type ActorPersona } from '../actors/persona.ts';
import type { Agent } from '../agent.ts';
import type { Actor, HitCause, NpcOptions, Ped } from '../api.ts';
import { line } from '../chatter.ts';
import type { BrawlHooks } from '../melee/api.ts';
import { brawling, type Street } from '../melee/brawls.ts';
import { bout, type Bout, type Outcome } from '../ntrap/verdict.ts';
import { traitsOf } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';
import { angleDiff, clamp } from '../util.ts';
import type { Lodger, Lodgers, Lodging, Temper } from './api.ts';
import { Brawl, MOST } from './brawl.ts';
import { Floor } from './floor.ts';

export const NERVE: Record<Temper, number> = { meek: 1.6, usual: 1.3, lively: 1.2, rowdy: 0.95 };
const NEAR = 4.5, FAR = 6;
const LEVEL = 1.5;
const LONGEST = 45;

const far = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);
const drawn = (a: Agent): Character | null => (a.view as { full?: Character | null } | null)?.full ?? null;
const sits = (a: string) => isSeated(a) || a === 'sit_ground';
const stuck = (a: string) => /^(down|drive|ride|home_)/.test(a);

export function brave(seed: number, outfit: string | undefined, temper: Temper) {
  const t = traitsOf(seed, false, outfit);
  return t.courage + t.temper > NERVE[temper];
}

type Lent = MeleeBody & Riser & { loan?: Loan };
type Phase = 'held' | 'back' | 'watch' | 'home' | 'settle';

class Guest implements Lendable {
  readonly host: House; readonly a: Agent; readonly key: Agent;
  L: Lodging; who: Lodger;
  opts: EngageOptions = { nerve: 'reels', vehicles: false, crime: true };
  off: (() => void) | null = null;
  constructor(host: House, a: Agent, L: Lodging, who: Lodger) {
    this.host = host; this.a = this.key = a; this.L = L; this.who = who;
    ownedPersona(a, who.gender, who.role);
  }
  get persona(): ActorPersona { return keptPersona(this.a)!; }
  get gender() { return this.persona.gender; }
  get role() { return this.persona.role; }
  get pronouns() { return this.persona.pronouns; }
  get voice() { return this.persona.voice; }
  get position() { return this.a.position; }
  character() { return drawn(this.a); }
  open() { return this.host.open(this); }
  ready: MeleeBody | null = null;
  react() { return this.host.meet(this); }
  lend() { const b = this.ready ?? this.host.lend(this); this.ready = null; return b; }
}

class Roused implements ActorControl {
  hidden = false; gaze: V3 | null = null;
  readonly g: Guest; readonly a: Agent; readonly L: Lodging; readonly who: Lodger;
  readonly own: (ActorControl & Actor) | null;
  readonly home: V3;
  door: V3;
  readonly opts: NpcOptions;
  phase: Phase = 'held';
  body: Lent | null = null;
  loan: { who: Borrower; state: 'idle' | 'walk' | 'hurt' | 'down' } | null = null;
  fights = false;
  bout: FighterState = 'approach';
  seen: Bout = bout();
  out: Outcome | null = null;
  reported = -100;
  t = 0; age = 0; len = 0;
  pose: Anim = 'idle';
  path: XZ[] = []; speed = 0;
  from: V3 = { x: 0, y: 0, z: 0 };
  over = false;
  joined = false; yieldIn = -1; yields = false;

  constructor(g: Guest, door: V3) {
    this.g = g; this.a = g.a; this.L = g.L; this.who = g.who;
    this.own = (this.a.npc!.actor as (ActorControl & Actor) | undefined) ?? null;
    this.home = { ...this.a.position }; this.door = door;
    this.opts = this.a.npc!.opts;
  }
  get ped() { return this.a; }
  get gender() { return this.g.persona.gender; }
  get role() { return this.g.persona.role; }
  get pronouns() { return this.g.persona.pronouns; }
  get voice() { return this.g.persona.voice; }
  get position() { return this.a.position; }
  get state() { return this.loan?.state ?? (this.phase === 'held' ? 'hurt' : 'walk'); }
  hit(_vx: number, _vz: number, byPlayer: boolean, cause: HitCause, speed: number) {
    if (this.loan || !peacefulStarts()) return;
    this.g.host.sim.host().world.onHit(this.a, byPlayer, cause, speed);
    this.g.host.retreat(this, 3.2);
  }
  borrow(who: Borrower): Loan | null {
    if (this.loan || this.over || !peacefulStarts()) return null;
    const a = this.a, loan = (this.loan = { who, state: 'idle' as 'idle' | 'walk' | 'hurt' | 'down' });
    a.velocity.x = a.velocity.z = a.speed = 0;
    keepPersona(a);
    const self = this;
    return {
      body: a, crime: true,
      get gender() { return self.gender; }, get role() { return self.role; }, get pronouns() { return self.pronouns; }, get voice() { return self.voice; },
      move: (vx, vz, dt) => { if (this.loan === loan) this.g.host.step(this, vx, vz, dt); },
      report: (cause, byPlayer, speed, crime = true) => { if (crime) this.g.host.sim.host().world.onHit(a, byPlayer, cause, speed); },
      show: (s) => { loan.state = s; },
      giveBack: () => {
        if (this.loan !== loan) return;
        this.loan = null;
        a.velocity.x = a.velocity.y = a.velocity.z = a.speed = 0; a.state = 'idle'; a.anim = 'idle'; a.face = a.yaw;
        keepPersona(a);
        who.ended('back');
        keepPersona(a);
      },
    };
  }
}

export class House implements Lodgers {
  readonly ctx: Ctx; readonly sim: Sim; readonly floor: Floor;
  private houses = new Set<Lodging>();
  private guests = new Map<Agent, Guest>();
  private away = new Map<Agent, Roused>();
  private cowed = new WeakSet<Agent>();
  private wait = 0;
  private blows = 0; private last = -100;
  readonly brawl: Brawl<Roused>;

  constructor(ctx: Ctx, sim: Sim) {
    this.ctx = ctx; this.sim = sim;
    this.floor = new Floor((o, d, max, mask) => ctx.physics.raycast(o, d, max, mask));
    const S = ctx.services;
    useLooks(() => S.characters);
    this.brawl = new Brawl<Roused>({
      sim, me: () => this.me,
      open: () => peacefulStarts() && S.player.mode === 'foot' && !S.player.dead && sim.wanted < 3 && !S.activities?.active && !(S.player.melee?.hostile ?? []).some((f) => f.scripted || f.body?.officer),
      hostile: () => S.player.melee?.hostile ?? [],
      free: (a) => this.joinable(a),
      sees: (p, q) => this.floor.clear(p.x, p.z, q.x, q.z, Math.min(p.y, q.y), 1.4),
      enlist: (a, health, harm) => this.enlist(a, health, harm),
      end: (r) => { const f = S.player.melee?.fighter(r.a) as Foe | null | undefined; if (f) f.arena.end(f, 'gave_up'); },
    }, ctx.rng('bar-brawl'));
    ctx.events.on('melee:engage', (e) => { const r = this.away.get(e.ped as Agent); if (r?.fights && r.who.temper === 'rowdy' && !e.fighter.scripted) this.brawl.began(r); });
    ctx.events.on('melee:end', (e) => { const r = this.away.get(e.ped as Agent); if (r) this.brawl.ended(r, e.reason, r.out === 'conceded'); });
    ctx.events.on('melee:swing', (e) => { if (e.by === 'player' && this.brawl.size) this.brawl.swung(); });
    ctx.events.on('melee:hit', (e) => {
      if (e.by !== 'opponent' || !this.away.size || !e.ped) return;
      const r = this.away.get(e.ped as Agent);
      if (r) { r.seen.unanswered++; r.seen.taken += e.damage; }
    });
  }

  house(l: Lodging) {
    this.houses.add(l);
    return () => {
      this.houses.delete(l);
      for (const r of [...this.away.values()]) if (r.L === l) this.finish(r);
      for (const g of [...this.guests.values()]) if (g.L === l) this.withdraw(g);
    };
  }
  roused(ped: Ped) { return this.away.has(ped as Agent); }
  settle(ped: Ped) { const r = this.away.get(ped as Agent); if (r) this.finish(r); }

  private get me(): V3 { return this.ctx.services.player.position; }
  private get now() { return this.ctx.time; }

  update(dt: number) {
    if (!this.houses.size) return;
    if (!peacefulStarts()) {
      for (const r of [...this.away.values()]) this.finish(r);
      for (const g of [...this.guests.values()]) this.withdraw(g);
      return;
    }
    try {
      for (const r of this.away.values()) this.tick(r, dt);
      if (this.brawl.size) this.brawl.tick(dt);
      if ((this.wait -= dt) <= 0) { this.wait = 0.2; this.scan(); }
    } catch (e) {
      console.warn('[lodgers]', e);
      for (const r of [...this.away.values()]) this.finish(r);
      for (const g of [...this.guests.values()]) this.withdraw(g);
      this.wait = 5;
    }
  }

  private scan() {
    const M = this.ctx.services.player?.melee, me = this.me;
    if (!M?.offer) return;
    for (const g of this.guests.values()) {
      const r = this.away.get(g.a);
      if (!g.a.alive || (!r && (far(g.a.position, me) > FAR || Math.abs(g.a.position.y - me.y) > LEVEL + 0.5))) this.withdraw(g);
      else if (r || this.cowed.has(g.a)) g.opts.nerve = 'reels';
      else g.opts.nerve = this.fights(g) ? 'fights' : 'reels';
    }
    for (const a of this.sim.npcs) {
      const p = a.position;
      if (Math.abs(p.x - me.x) > NEAR || Math.abs(p.z - me.z) > NEAR || Math.abs(p.y - me.y) > LEVEL || this.guests.has(a) || far(p, me) > NEAR) continue;
      const n = a.npc!;
      if (!n.indoor || n.opts.invulnerable || n.opts.name || n.actor?.hidden || stuck(n.anim) || brawling(a)) continue;
      for (const L of this.houses) {
        const who = L.lodger(a);
        if (!who) continue;
        const g = new Guest(this, a, L, who);
        g.opts.nerve = this.fights(g) ? 'fights' : 'reels';
        g.off = M.offer(g, g.opts);
        this.guests.set(a, g);
        break;
      }
    }
  }
  private withdraw(g: Guest) { g.off?.(); g.off = null; if (this.guests.get(g.a) === g) this.guests.delete(g.a); }

  private fights(g: Guest) {
    const a = g.a, S = this.ctx.services, t = g.who.temper;
    if (this.cowed.has(a) || !brave(a.look.seed ?? a.id, a.look.outfit, t)) return false;
    if (this.sim.wanted >= 3 || S.activities?.active) return false;
    if (t !== 'rowdy' && this.blows >= 3 && this.now - this.last <= 20) return false;
    return (S.player.melee?.hostile.length ?? 0) < (t === 'rowdy' ? MOST : 1);
  }

  private needed(p: V3) {
    const A = this.ctx.services.activities;
    if (!A?.active) return false;
    const g = A.indoorGuide, at = g && !g.chosen ? g.place.spot?.at ?? g.place.near : A.objective?.target;
    return !!at && Math.hypot(at[0] - p.x, at[1] - p.z) < 3;
  }

  open(g: Guest) {
    const a = g.a, n = a.npc!;
    if (!peacefulStarts() || !a.alive || a.sheltered || n.opts.invulnerable || brawling(a)) return false;
    const r = this.away.get(a);
    if (r) return r.phase !== 'held' && r.phase !== 'settle';
    if (n.actor) {
      const s = (n.actor as unknown as Actor).state;
      if (n.actor.hidden || (s !== 'idle' && s !== 'walk' && s !== 'wait')) return false;
    }
    return !this.needed(a.position);
  }

  private crowded(a: Agent) {
    return (x: number, z: number) => this.sim.npcs.some((o) => o !== a && Math.abs(o.position.x - x) < 0.55 && Math.abs(o.position.z - z) < 0.55 && Math.abs(o.position.y - a.position.y) < 1.5 && far(o.position, { x, z }) < 0.55);
  }

  meet(g: Guest): MeleeReply {
    if (!peacefulStarts()) return 'miss';
    g.ready = this.lend(g);
    if (g.ready) return 'fight';
    const a = g.a, n = a.npc!;
    if (!a.alive || n.actor || brawling(a)) return 'miss';
    a.lastHit = this.sim.time; a.hits++;
    n.react = 0.6; n.reactAnim = 'hit';
    this.sim.host().world.onHit(a, true, 'punch', 3.2);
    this.sim.say(a, line(this.sim.crowd.rng, 'hit'), 'pain');
    return 'stagger';
  }

  private owner(a: Agent) {
    for (const L of this.houses) { const who = L.lodger(a); if (who) return { L, who }; }
    return null;
  }
  private joinable(a: Agent) {
    const n = a.npc!;
    if (!a.alive || !n.indoor || n.opts.invulnerable || n.opts.name || n.actor?.hidden || stuck(n.anim) || this.away.has(a) || this.cowed.has(a) || brawling(a)) return false;
    return this.owner(a)?.who.temper === 'rowdy';
  }
  private enlist(a: Agent, health: number, harm: number): Roused | null {
    const S = this.ctx.services, M = S.player.melee, street = S.pedestrians.brawls as Street | undefined;
    const hooks: BrawlHooks | null = street?.['hooks'] ?? null, o = this.owner(a);
    if (!M || !hooks || !o || !peacefulStarts()) return null;
    const g = this.guests.get(a) ?? new Guest(this, a, o.L, o.who);
    const got = this.take(g, true);
    if (!got) return null;
    const { r, body, up } = got;
    r.joined = true; this.cowed.add(a); g.opts.nerve = 'reels';
    this.hold(r, body, true);
    if (!hooks.start(body, a)) { r.body = null; body.back?.('released'); this.finish(r); return null; }
    const f = M.fighter(a) as Foe | null;
    if (f) {
      M.engage(body, { health: Math.round(f.maxHealth * health), damage: f.damage * harm, civilian: true });
      const G = f['ground'];
      if (up && G) { body.riseTo = up; rise(f, G); } else if (up) put(a.position, up);
    }
    return r;
  }

  lend(g: Guest): MeleeBody | null {
    const got = this.take(g, false);
    if (!got) return null;
    const { r, body, up } = got, a = g.a;
    if (up) body.riseTo = up;
    const fights = g.opts.nerve === 'fights' && this.fights(g);
    g.opts.nerve = fights ? 'fights' : 'reels';
    this.cowed.add(a);
    this.blows = this.now - this.last < 20 ? this.blows + 1 : 1; this.last = this.now;
    this.hold(r, body, fights);
    return body;
  }

  private take(g: Guest, afar: boolean) {
    const a = g.a, n = a.npc!, p = a.position, me = this.me, S = this.ctx.services.pedestrians.brawls;
    if (!S || !this.open(g)) return null;
    let r = this.away.get(a), up: V3 | null = null;
    const fresh = !r;
    if (!r) {
      const who = this.houses.has(g.L) ? g.L.lodger(a) : null;
      if (!who) { this.withdraw(g); return null; }
      g.who = who;
      ownedPersona(a, who.gender, who.role);
      let door: V3 = { ...p };
      if (!n.actor) {
        const y = who.floor ?? (sits(n.anim) ? me.y : p.y);
        if (sits(n.anim) || Math.abs(p.y - y) > 0.2 || (g.L.open && !g.L.open(p.x, p.z, y))) {
          up = this.floor.beside(p, n.yaw, y, me, g.L, this.crowded(a), afar);
          if (!up) return null;
          door = up;
        }
      }
      if (afar && !this.floor.reaches(door, me, g.L)) return null;
      r = new Roused(g, door);
      if (!r.own) { n.actor = r; n.react = 0; n.opts = { ...n.opts, greet: false }; }
    }
    keepPersona(a);
    const body = S.take(a, true) as Lent | null;
    if (!body) {
      if (fresh && !r.own) { n.actor = undefined; n.opts = r.opts; }
      return null;
    }
    if (fresh) { this.away.set(a, r); r.who.taken?.(); }
    a.anim = 'idle';
    body.person = a; body.walker = r.own ?? undefined;
    lendPersona(body, a);
    return { r, body, up };
  }

  private hold(r: Roused, b: Lent, fights: boolean) {
    const a = r.a, sim = this.sim, c = sim.crowd, struck = b.struck!, changed = b.changed!, back = b.back!, alive = b.alive!;
    r.phase = 'held'; r.body = b; r.fights = fights; r.seen = bout(); r.out = null; r.reported = -100; r.bout = 'approach'; r.age = 0; r.t = 0; r.yieldIn = -1;
    if (a.mind) c.gaze(a, null);
    b.alive = () => !r.over && alive.call(b);
    b.struck = (h) => {
      const first = r.reported < 0;
      r.seen.lull = r.seen.unanswered = 0;
      this.brawl.struck(r);
      a.lastHit = sim.time;
      if (!h.crime) return struck.call(b, h);
      if (!(first || h.outcome === 'ko' || (h.outcome === 'knockdown' && this.now - r.reported > 12))) { struck.call(b, { ...h, crime: false }); return true; }
      r.reported = this.now; a.hits++;
      const told = struck.call(b, h);
      if (first || c.every('brawlPain', 3)) sim.say(a, line(c.rng, 'hit'), 'pain');
      sim.alarm(a.position.x, a.position.z, first ? 16 : 10);
      return told;
    };
    b.changed = (s) => {
      r.bout = s; changed.call(b, s);
      if (s !== 'down' && s !== 'out') b.loan?.show('hurt');
    };
    b.quit = () => {
      if (!r.fights) return null;
      if (this.ctx.services.player.mode !== 'foot') return 'gave_up';
      if (r.bout !== 'circle' && r.bout !== 'approach') return null;
      r.out ??= this.brawl.verdict(r);
      return r.out ? 'gave_up' : null;
    };
    b.back = (why) => { back.call(b, why); keepPersona(a); if (r.body === b) { r.body = null; this.after(r, why); } };
    if (fights && !r.joined) c.after(0.5, a, () => { if (r.body === b) c.say(a, 'standUp', 'annoyed', true); });
  }

  private after(r: Roused, why: MeleeEnd) {
    if (r.over) return;
    const a = r.a, c = this.sim.crowd, joined = r.joined, yields = r.yieldIn >= 0;
    this.brawl.ended(r, why, r.out === 'conceded');
    r.age = 0; r.joined = false; r.yieldIn = -1;
    if (!a.alive || why === 'gone') { this.finish(r); return; }
    if (yields && why === 'gave_up') {
      r.g.opts.nerve = 'reels';
      this.watch(r, 0.9, 'calm_down'); r.yields = true;
      return;
    }
    if (joined && why === 'gave_up' && !r.out && r.reported < 0) { r.g.opts.nerve = 'reels'; this.watch(r, 0.8); return; }
    r.g.opts.nerve = 'reels';
    a.velocity.x = a.velocity.z = a.speed = 0;
    if (why === 'ko') this.sim.say(a, line(c.rng, 'recover'), 'pain');
    else if (r.fights && (why === 'gave_up' || why === 'escaped')) c.say(a, r.out === 'conceded' ? 'beaten' : 'backDown', 'annoyed');
    if (why === 'released' || why === 'player_down' || why === 'escaped') { this.watch(r, 1.2); return; }
    if (r.fights && why === 'gave_up' && r.out !== 'conceded') { this.watch(r, 2, 'angry'); return; }
    this.retreat(r, why === 'ko' ? 2.6 : 3.2, why === 'ko' ? 5 : 4);
  }

  retreat(r: Roused, speed: number, reach = 4) {
    if (far(r.a.position, this.me) > 6) { this.watch(r, 2); return; }
    const p = r.a.position, to = this.floor.away(p, this.me, r.L, this.crowded(r.a), reach) ?? this.floor.away(p, this.me, r.L, () => false, reach, true);
    if (!to) { this.watch(r, 2.5, 'cower'); return; }
    this.go(r, 'back', [[to.x, to.z]], speed);
  }
  private go(r: Roused, phase: Phase, path: XZ[], speed: number) {
    r.phase = phase; r.path = path; r.speed = speed; r.t = 0;
  }
  private watch(r: Roused, len: number, anim: Anim = 'idle') {
    const a = r.a;
    r.phase = 'watch'; r.t = 0; r.len = len; r.yields = false;
    a.velocity.x = a.velocity.z = a.speed = 0; a.state = 'idle'; a.anim = r.pose = anim;
  }

  step(r: Roused, vx: number, vz: number, dt: number) {
    const a = r.a, p = a.position, sp = Math.hypot(vx, vz), len = sp * dt;
    a.velocity.x = a.velocity.z = a.speed = 0;
    if (len < 1e-5) return;
    const dx = vx / sp, dz = vz / sp, x = p.x + dx * len, z = p.z + dz * len;
    if (this.floor.free(p.x, p.y, p.z, dx, dz, len + 0.25) < len + 0.25) return;
    if (r.L.open && !r.L.open(x, z, p.y) && r.L.open(p.x, p.z, p.y)) return;
    p.x = x; p.z = z;
    a.velocity.x = vx; a.velocity.z = vz; a.speed = sp;
  }

  private turn(a: Agent, to: number, dt: number, rate = 8) { a.face = to; a.yaw += clamp(angleDiff(a.yaw, to), -rate * dt, rate * dt); }

  private tick(r: Roused, dt: number) {
    const a = r.a, p = a.position, me = this.me;
    if (!a.alive) { this.finish(r); return; }
    a.dist = far(p, me);
    r.t += dt; r.age += dt;
    if (r.phase === 'held') {
      const b = r.seen;
      b.age += dt;
      if (r.bout !== 'down' && r.bout !== 'rising') b.lull += dt;
      const f = this.ctx.services.player.melee?.fighter(a);
      if (f) b.left = f.health / f.maxHealth;
      const F = this.sim.focus, d = a.dist || 1;
      b.away = (F.vx * (me.x - p.x) + F.vz * (me.z - p.z)) / d > 1.5 ? b.away + dt : 0;
      return;
    }
    if (r.own && (brawling(a) || r.own.hidden || r.own.state !== 'idle')) { this.finish(r); return; }
    const left = Math.abs(me.y - p.y) > 3 || a.dist > 40;
    if (r.age > LONGEST || (left && (r.own || a.dist > 40 || !this.watched(r)))) { this.finish(r); return; }
    const look = yawFromDir(me.x - p.x, me.z - p.z);
    switch (r.phase) {
      case 'watch':
        this.turn(a, look, dt, 5);
        a.anim = r.pose; a.state = 'idle';
        if (r.t < r.len) return;
        if (r.yields) { r.yields = false; this.retreat(r, 2.2, 5); return; }
        const onSpot = far(me, r.home) < 0.7 && Math.abs(me.y - r.home.y) < 1.5;
        if (!r.own && ((onSpot && r.age < 35) || ((a.dist < 2.2 || far(me, r.home) < 0.9) && r.age < 20))) { r.t = r.len - 1; if (r.pose === 'angry') a.anim = r.pose = 'idle'; return; }
        if (r.own) { this.finish(r); return; }
        const way = this.floor.way(p, r.door, r.L);
        if (way.length || far(p, r.door) < 1.5) this.go(r, 'home', way.length ? way : [[r.door.x, r.door.z]], 1.4);
        else if (r.age > 25 || !this.watched(r)) this.finish(r);
        else r.t = r.len - 3;
        return;
      case 'settle': {
        const k = Math.min(1, r.t / r.len), e = k * k * (3 - 2 * k), n = a.npc!;
        p.x = r.from.x + (r.home.x - r.from.x) * e; p.y = r.from.y + (r.home.y - r.from.y) * e; p.z = r.from.z + (r.home.z - r.from.z) * e;
        this.turn(a, n.yaw, dt, 9);
        if (k > 0.4 && sits(n.anim)) { a.anim = n.anim; a.speed = 0; }
        if (k >= 1) this.finish(r);
        return;
      }
      default: this.walk(r, dt);
    }
  }

  private watched(r: Roused) {
    const p = r.a.position, f = this.sim.focus, d = far(p, f) || 1;
    return (f.fx * (p.x - f.x) + f.fz * (p.z - f.z)) / d > -0.2;
  }

  private walk(r: Roused, dt: number) {
    const a = r.a, p = a.position, q = r.path[0], d = Math.hypot(q[0] - p.x, q[1] - p.z);
    const arrive = () => {
      if (r.phase === 'back') { this.watch(r, 3.5); return; }
      r.phase = 'settle'; r.t = 0; r.from = { ...p };
      const gap = far(p, r.home);
      r.len = clamp(gap / 1.6, 0.3, 1.6);
      a.velocity.x = a.velocity.z = 0;
      if (gap < 0.2) { a.anim = 'idle'; a.speed = 0; }
    };
    if (d < 0.12) {
      r.path.shift();
      if (!r.path.length) arrive();
      return;
    }
    const dx = (q[0] - p.x) / d, dz = (q[1] - p.z) / d, s = Math.min(d, r.speed * dt);
    p.x += dx * s; p.z += dz * s;
    const g = this.floor.under(p.x, p.y, p.z);
    if (Math.abs(g - p.y) < 0.3) p.y += (g - p.y) * Math.min(1, dt * 14);
    a.velocity.x = dx * r.speed; a.velocity.z = dz * r.speed; a.speed = r.speed;
    a.state = r.phase === 'back' && r.speed > 2.4 ? 'flee' : 'walk';
    a.anim = r.speed > 2.4 ? 'run' : 'walk';
    this.turn(a, yawFromDir(dx, dz), dt, 10);
    if (r.t > 20) arrive();
  }

  private restore(r: Roused) {
    const a = r.a, n = a.npc!;
    n.actor = undefined; n.opts = r.opts; n.react = 0; n.greeted = this.sim.time;
    put(a.position, r.home);
    a.velocity.x = a.velocity.y = a.velocity.z = a.speed = 0;
    a.state = 'npc'; a.anim = n.anim; a.face = a.yaw = n.yaw;
  }

  private finish(r: Roused) {
    if (r.over) return;
    r.over = true;
    this.away.delete(r.a);
    this.brawl.ended(r, 'gone');
    const b = r.body; r.body = null;
    if (b) {
      const f = this.ctx.services.player.melee?.fighter(r.a);
      f?.release();
      b.back?.('released');
    }
    const a = r.a;
    if (!r.own) this.restore(r);
    else if (a.alive && !brawling(a) && r.own.state === 'idle') { a.velocity.x = a.velocity.z = a.speed = 0; a.state = 'npc'; a.anim = 'idle'; a.face = a.yaw; }
    keepPersona(a);
    try { r.who.back?.(); } catch (e) { console.warn('[lodgers]', e); }
    keepPersona(a);
  }
}

function put(p: V3, q: V3) { p.x = q.x; p.y = q.y; p.z = q.z; }

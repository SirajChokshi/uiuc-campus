import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import { become, shownGender } from '../people-pdata9/persona.ts';
import type { V3 } from '../../../core/physics.ts';
import { refuse } from '../../../core/peaceful-vehicles.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import type { Fighter, FighterState, MeleeBody, MeleeEnd } from '../../player/api.ts';
import { Agent } from '../agent.ts';
import type { Ped } from '../api.ts';
import { line } from '../chatter.ts';
import { mayFight } from '../peaceful-react/block.ts';
import { Curb } from '../entry-foes/curb.ts';
import type { BrawlNerve } from '../melee/api.ts';
import { Street } from '../melee/brawls.ts';
import { Lesson } from './hard-real-melee/lesson.ts';
import { Afoot } from './afoot.ts';
import { mindOf } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';
import { carryTumble, chooseWay, layTumble, startTumble, tumbleAnim } from '../tumble.ts';
import type { CastBrawls, CastClient, CastDouble, CastErrand, CastGrip } from './api.ts';
import { Lease, actorErrand, actorOf, actorReady, actorSeated, fixedPose, seatedPose } from './lease.ts';

const drawn = (a: Agent): Character | null => (a.view as { full?: Character | null } | null)?.full ?? null;
type Blow = Parameters<NonNullable<MeleeBody['struck']>>[0];

class Grip implements CastGrip {
  readonly home: V3;
  readonly homeYaw: number;
  readonly errand: CastErrand;
  live = true;
  body: Lent | null = null;
  fall: { rises: boolean } | null = null;
  host: CastStreet; a: Agent; seated: boolean;
  lease: Lease | null = null;
  double: CastDouble | null;

  constructor(host: CastStreet, a: Agent, double: CastDouble | null) {
    this.host = host; this.a = a; this.double = double;
    const c = double ? null : actorOf(a);
    if (double) { a.position = double.position; a.yaw = a.face = double.yaw; }
    const f = host.world.focus;
    a.dist = Math.hypot(a.position.x - f.x, a.position.z - f.z);
    this.home = { x: a.position.x, y: a.position.y, z: a.position.z }; this.homeYaw = a.yaw;
    this.errand = c ? actorErrand(c) : 'stand';
    this.seated = double ? seatedPose(double.anim()) : !!c && actorSeated(c);
    if (c) this.lease = Lease.of(c, () => this.drop());
    if (double || this.lease) { a.state = 'idle'; a.anim = 'idle'; }
  }
  get ped(): Ped { return this.a; }
  get recalled() { return !!this.lease?.recalled; }
  get jumped() { return !!this.lease?.jumped; }
  get yaw() { return this.a.yaw; }
  set yaw(v: number) { this.a.yaw = this.a.face = v; if (this.double) this.double.yaw = v; }
  move(vx: number, vz: number, dt: number) {
    if (!this.live || dt <= 0) return;
    const a = this.a, p = a.position, x = p.x, z = p.z;
    if (this.lease) this.lease.move(vx, vz, dt);
    else if (this.double) { this.double.move(vx, vz, dt); a.velocity.x = vx; a.velocity.z = vz; a.speed = Math.hypot(p.x - x, p.z - z) / dt; }
    const f = this.host.world.focus;
    a.dist = Math.hypot(p.x - f.x, p.z - f.z);
  }
  play(anim: Anim, speed = 0) {
    if (!this.live) return;
    this.a.anim = anim; this.a.speed = speed;
    this.double?.play(anim, speed);
  }
  show(s: 'walk' | 'flee' | 'wait') {
    if (!this.live) return;
    this.a.state = s === 'wait' ? 'idle' : s;
    this.lease?.show(s === 'wait' ? 'hurt' : 'walk');
  }
  open(x: number, z: number) {
    const p = this.a.position, sim = this.host.world, o = sim.obs;
    if (this.lease) { if (!this.lease.clear(x, z)) return false; }
    else if (!sim.focus.inside && !o.buildingAt(p.x, p.z) && (o.buildingAt(x, z) || o.inWater(x, z) || o.crossesWall(p.x, p.z, x, z))) return false;
    return this.host.client?.clear(p, x, z) ?? true;
  }
  squared(f: Fighter) {
    if (!mayFight()) return;
    const b = this.body;
    if (!b) return;
    b.fighter = f;
    if (!b.fights) { b.fights = true; this.host.dare(b); }
  }
  tick(dt: number) { if (this.fall) this.host.lying(this, dt); }
  fight() { return this.live && !this.body && this.host.square(this); }
  release() { if (this.live) this.close(); }
  drop() { if (!this.live) return; this.close(); this.host.client?.lost(this); }
  private close() {
    this.live = false;
    this.host.grips.delete(this.a);
    if (this.body) this.body.over = true;
    if (this.fall) startTumble(this.a, this.a.yaw, 0, 0, 'punch', 0);
    this.body = null; this.fall = null;
    this.lease?.end();
    if (this.double) { this.a.state = 'npc'; this.a.speed = 0; }
  }
}

class Lent implements MeleeBody {
  readonly brawler = true as const;
  g: Grip; inner: MeleeBody | null; fights: boolean;
  over = false;
  how: 'flee' | 'leave' | null = null;
  fighter: Fighter | null = null;
  struckBy: 'knock' | 'bump' | null = null;
  private curb: Curb;
  private reported = -100;
  readonly lesson = new Lesson();
  private at: number;

  constructor(g: Grip, inner: MeleeBody | null, fights: boolean) {
    this.g = g; this.inner = inner; this.fights = fights; this.at = g.host.world.time;
    this.curb = new Curb(g.host.world, g.a);
    g.body = this;
    g.a.state = 'idle';
  }
  get id() { return this.g.a.id; }
  get position() { return this.g.a.position; }
  get yaw() { return this.g.yaw; }
  set yaw(v: number) { this.g.yaw = v; }
  character() { return this.g.double ? this.g.double.character() : drawn(this.g.a); }
  alive() { return !this.over && this.g.live && this.g.a.alive; }
  shuns(x: number, z: number) { return !this.g.host.world.focus.inside && this.curb.bars(x, z); }
  move(vx: number, vz: number, dt: number) {
    if (!mayFight()) return;
    if (this.over) return;
    if (!this.struckBy && !this.g.host.world.focus.inside) ({ x: vx, z: vz } = this.curb.keep(vx, vz, dt));
    this.g.move(vx, vz, dt);
  }
  play(anim: Anim, speed?: number) { if (!this.over) this.g.play(anim, speed ?? 0); }
  quit(): MeleeEnd | null {
    if (!mayFight()) return 'released';
    if (!this.fights) return null;
    const sim = this.g.host.world, b = this.lesson.b, dt = Math.min(0.1, Math.max(0, sim.time - this.at)), f = sim.focus, p = this.position;
    this.at = sim.time; b.age += dt; b.lull += dt;
    const dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz) || 1;
    b.away = (f.vx * dx + f.vz * dz) / d > 1.5 ? b.away + dt : 0;
    if (sim.wanted >= 4 || b.age > 60 || !f.onFoot) return 'gave_up';
    return this.lesson.over(this.fighter) ? 'gave_up' : null;
  }
  struck(h: Blow) {
    if (!peacefulStarts()) return false;
    const g = this.g, a = g.a, sim = g.host.world, c = sim.crowd, first = this.reported < 0;
    this.lesson.swung();
    a.lastHit = sim.time;
    mindOf(a).grudge = sim.time;
    a.threatX = a.position.x - h.dirX * 2; a.threatZ = a.position.z - h.dirZ * 2;
    g.lease?.report();
    if (!this.alive()) return false;
    if (!(first || h.outcome === 'ko' || (h.outcome === 'knockdown' && sim.time - this.reported > 12))) return false;
    this.reported = sim.time;
    if (first || c.every('brawlPain', 3)) sim.say(a, line(c.rng, 'hit'), 'pain');
    if (g.double && h.crime) { a.hits++; return false; }
    return g.host.alarm(g, first, h.crime);
  }
  changed(s: FighterState) {
    if (!peacefulStarts()) return;
    if (!this.alive()) return;
    if (this.inner) this.inner.changed?.(s); else this.g.a.state = s === 'down' || s === 'out' ? 'down' : 'idle';
  }
  back(why: MeleeEnd) {
    if (this.over) return;
    this.over = true;
    const g = this.g, sim = g.host.world, c = sim.crowd, a = g.a;
    this.inner?.back?.(why);
    g.body = null;
    if (!g.live) return;
    a.velocity.x = a.velocity.z = a.speed = 0; a.state = 'idle';
    mindOf(a).cool = c.now + 40;
    c.trouble.spent(a);
    let how: 'flee' | 'leave' = this.how ?? (why === 'ko' || (why === 'gave_up' && (!this.fights || sim.wanted >= 3 || this.lesson.out === 'conceded')) ? 'flee' : 'leave');
    if (why === 'released' || why === 'player_down' || why === 'gone' || this.struckBy === 'bump') how = 'leave';
    if (this.how === null && this.fights) {
      if (why === 'ko') sim.say(a, line(c.rng, 'recover'), 'pain');
      else if (how === 'flee' && why === 'gave_up' && this.lesson.out !== 'conceded') g.host.shout(a, 'beaten', false);
      else this.lesson.part(c, a, why);
    } else if (why === 'ko') sim.say(a, line(c.rng, 'recover'), 'pain');
    g.host.client?.after(g, how);
  }
}

export class CastStreet extends Street implements CastBrawls {
  readonly world: Sim;
  readonly grips = new Map<Agent, Grip>();
  client: CastClient | null = null;
  private doubles = new WeakMap<Agent, CastDouble>();
  private next = 700000;

  constructor(sim: Sim) { super(sim); this.world = sim; }
  get cast() { return this; }
  private walkers?: Afoot;
  get afoot() { return (this.walkers ??= new Afoot(this.world, this)); }
  serve(client: CastClient | null) {
    for (const g of [...this.grips.values()]) g.release();
    this.client = client;
  }
  double(d: CastDouble, look?: Appearance, name?: string): Ped {
    const id = this.next++, worn = { outfit: 'casual' as const, ...look, seed: look?.seed ?? id * 7919 }, a = new Agent(id, { ...worn }), body = d.character();
    a.position = d.position; a.yaw = d.yaw; a.state = 'npc';
    become(a, worn, { name: name || undefined, gender: shownGender(worn, body) });
    a.npc = { yaw: d.yaw, anim: 'idle', opts: {}, indoor: false, greeted: -100, look: 0, hidden: false, react: 0, reactAnim: 'hit' };
    this.doubles.set(a, d);
    return a;
  }

  private terms(a: Agent) { return this.client && a?.npc ? this.client.terms(a) : null; }
  private mine(a: Agent) {
    if (!mayFight()) return false;
    if (this.terms(a) !== 'open' || !a.alive || a.sheltered) return false;
    const d = this.doubles.get(a);
    if (d) return !fixedPose(d.anim());
    const c = actorOf(a);
    return !!c && actorReady(c);
  }

  private room() {
    const c = this.world.crowd;
    let n = c.count('fight') + c.count('intervene');
    for (const g of this.grips.values()) if (g.body?.fights) n++;
    return c.f.onFoot && this.world.wanted < 3 && n < (c.trouble['blows'] >= 3 ? 2 : 1);
  }
  brave(ped: Ped) {
    if (!peacefulStarts()) return false;
    const a = ped as Agent;
    if (this.grips.has(a) || !this.mine(a) || !this.room()) return false;
    const c = actorOf(a);
    if (c ? actorSeated(c) : seatedPose(this.doubles.get(a)?.anim())) return false;
    const T = this.world.crowd.trouble;
    T.canFight = () => true;
    try { return T.answers(a); } finally { delete (T as { canFight?: unknown }).canFight; }
  }
  shout(a: Agent, what: 'standUp' | 'beaten' | 'backDown', force: boolean) {
    this.world.crowd.say(a, what, 'annoyed', force);
  }
  alarm(g: Grip, first: boolean, crime: boolean) {
    const a = g.a, sim = this.world, t = sim.crowd.trouble, p = a.position;
    if (!mayFight()) return false;
    a.hits++;
    const told = crime && !!g.lease?.crime;
    if (told) sim.host().world.onHit(a, true, 'punch', 3.2);
    if (first) t.brawled(a);
    t.struck(a, 'punch', 3.2, () => sim.alarm(p.x, p.z, first ? 16 : 10, 'witness'));
    return told;
  }

  private grip(a: Agent) {
    if (!this.mine(a) || !this.client!.seize(a)) return null;
    const g = new Grip(this, a, this.doubles.get(a) ?? null);
    if (!g.lease && !g.double) { g.live = false; this.client!.lost(g); return null; }
    this.grips.set(a, g);
    return g;
  }
  give(g: Grip, fights: boolean) {
    const b = new Lent(g, g.lease ? g.lease.within(() => super.take(g.a)) : null, fights);
    if (fights) this.dare(b);
    return b;
  }
  dare(b: Lent) { const a = b.g.a; this.world.crowd.after(0.4, a, () => { if (b.alive()) this.shout(a, 'standUp', true); }); }
  lesson(f: Fighter) { for (const g of this.grips.values()) if (g.body?.fighter === f) return g.body.lesson; return null; }
  swung() { for (const g of this.grips.values()) g.body?.lesson.swung(); }
  open(ped: Ped) { if (!peacefulStarts()) return false; const a = ped as Agent, g = this.grips.get(a); return g ? !g.body && !g.fall : !!this.mine(a); }
  lend(ped: Ped) { return !peacefulStarts() ? null : this.borrow(ped as Agent, false); }
  runDown(ped: Ped, knock: boolean) {
    if (refuse('mission')) return;
    const b = this.grips.get(ped as Agent)?.body;
    if (!b) return;
    b.struckBy = knock ? 'knock' : 'bump';
    const a = b.g.a, sim = this.world;
    a.lastHit = sim.time; a.hits++;
    if (knock) sim.say(a, line(sim.crowd.rng, 'hit'), 'pain'); else sim.crowd.say(a, 'shoved');
  }
  private borrow(a: Agent, fights: boolean) {
    let g = this.grips.get(a) ?? null;
    if (!mayFight()) return null;
    g ??= this.grip(a);
    if (!g || g.body) return null;
    const b = this.give(g, fights);
    this.client!.held(g, b);
    return b;
  }
  square(g: Grip) {
    if (!peacefulStarts()) return false;
    const hooks = (this as Street)['hooks'];
    if (!hooks || !this.room()) return false;
    const b = this.give(g, true);
    if (hooks.start(b, g.a)) { this.client?.held(g, b); return true; }
    b.over = true; b.inner?.back?.('released'); g.body = null;
    return false;
  }


  take(...args: Parameters<Street['take']>) {
    if (!peacefulStarts()) return null;
    this.grips.get(args[0] as Agent)?.drop();
    return super.take(...args);
  }
  canHit(ped: Ped) {
    if (!peacefulStarts()) return false;
    const a = ped as Agent, g = this.grips.size ? this.grips.get(a) : undefined;
    if (g) return !g.body && !g.fall;
    return this.terms(a) !== 'shield' && super.canHit(ped);
  }
  nerve(ped: Ped): BrawlNerve {
    if (!peacefulStarts()) return 'plain';
    const a = ped as Agent;
    if (this.grips.has(a)) return 'reels';
    return this.mine(a) ? (this.brave(a) ? 'fights' : 'reels') : super.nerve(ped);
  }
  provoke(ped: Ped) {
    if (!peacefulStarts()) return null;
    const a = ped as Agent;
    if (!this.grips.has(a) && !this.mine(a)) return super.provoke(ped);
    return this.borrow(a, this.brave(a)) as unknown as ReturnType<Street['take']>;
  }
  dismiss(ped: Ped, how: 'flee' | 'leave') {
    const b = this.grips.get(ped as Agent)?.body;
    if (b) b.how = how; else super.dismiss(ped, how);
  }
  knock(ped: Ped, dx: number, dz: number) {
    if (!peacefulStarts()) return;
    const a = ped as Agent, sim = this.world, c = sim.crowd;
    let g = this.grips.get(a) ?? null, rises = false;
    if (!g) {
      rises = this.brave(a);
      g = this.grip(a);
      if (!g) { super.knock(ped, dx, dz); return; }
    }
    a.lastHit = sim.time; mindOf(a).grudge = sim.time;
    a.threatX = a.position.x - dx * 3; a.threatZ = a.position.z - dz * 3;
    this.client!.held(g, null);
    a.state = 'down'; a.speed = 0; g.lease?.show('down');
    const n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n, { way, off } = chooseWay(a.yaw, ux, uz);
    layTumble(a, a.yaw, way, off, ux, uz, 0.9, c.r(2, 3.5));
    g.fall = { rises };
    g.lease?.report();
    if (!g.live) return;
    sim.say(a, line(c.rng, 'hit'), 'pain');
    this.alarm(g, true, true);
  }
  lying(g: Grip, dt: number) {
    const fall = g.fall!, a = g.a, c = this.world.crowd;
    if ((carryTumble(a, dt) ?? 0) > 0) { g.move(a.velocity.x, a.velocity.z, dt); g.play(tumbleAnim(a, a.anim), 0); return; }
    startTumble(a, a.yaw, 0, 0, 'punch', 0);
    g.fall = null; a.state = 'idle'; g.play('idle', 0); c.trouble.spent(a);
    this.world.say(a, line(c.rng, 'recover'), 'pain');
    const near = Math.hypot(a.position.x - c.f.x, a.position.z - c.f.z) < 8;
    this.client?.after(g, fall.rises && near ? 'fight' : 'flee');
  }
}

import { peacefulRefuses } from '../../player/peaceful-start/start.ts';
import { holdBrawler } from '../melee/brawls.ts';
import { parleyOf } from '../ntrap/parley.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { Anim } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { calmAct } from '../peaceful-react/block.ts';
import type { Agent, State } from '../agent.ts';
import { watchOffroad } from '../ncross/offroad.ts';
import { recover } from '../people-search/recover.ts';
import { keepFree } from '../people-unstick/index.ts';
import type { Reaction, SayKind } from '../api.ts';
import type { Sim } from '../sim.ts';
import { range, type Rng } from '../util.ts';
import { backOff, stepBack } from '../ncol4/backstep.ts';
import { carryOn, hurried } from '../ncross/onward.ts';
import { onceFor } from './anims.ts';
import type { Host, Outside } from './host.ts';
import { KeepOut } from './keepout.ts';
import { bark, type Bark } from './lines.ts';
import { Living } from './living.ts';
import { FallenSeats } from '../ncrowd/fallen.ts';
import { mindOf, type Act, type Moving } from './mind.ts';
import { Riders } from './riders.ts';
import { Spirit } from './spirit.ts';
import { Street } from './street.ts';
import { Talk } from './talk.ts';
import { Trouble } from './trouble.ts';

export const calm = (s: State) => s === 'walk' || s === 'wait' || s === 'cross' || s === 'idle' || s === 'sit' || s === 'chat' || s === 'phone' || s === 'greet';
export const far = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

interface Opts { look?: Moving | null; x?: number; z?: number; loose?: boolean; show?: State; other?: Agent }

export class Crowd {
  readonly sim: Sim;
  readonly host: Host;
  rng: Rng = makeRng(7, 'crowd');
  out: Outside = {};
  readonly street: Street;
  readonly trouble: Trouble;
  readonly living: Living;
  readonly talk: Talk;
  readonly riders: Riders;
  readonly spirit: Spirit;
  readonly keepOut: KeepOut;
  readonly fallen = new FallenSeats(this);
  readonly acting = new Set<Agent>();
  vehicles: readonly Vehicle[] = [];
  private later: { at: number; a: Agent | null; fn: () => void }[] = [];
  private barkT = -10;
  private heldT = -10;
  private speaker: Agent | null = null;
  private cool = new Map<string, number>();
  budget = 1;

  constructor(sim: Sim, host: Host) {
    this.sim = sim; this.host = host;
    this.street = new Street(this); this.trouble = new Trouble(this);
    this.living = new Living(this); this.talk = new Talk(this); this.riders = new Riders(this); this.spirit = new Spirit(this); this.keepOut = new KeepOut(this);
  }

  get now() { return this.sim.time; }
  get f() { return this.sim.focus; }
  r(a: number, b: number) { return range(this.rng, a, b); }
  every(key: string, gap: number) {
    if ((this.cool.get(key) ?? -1) > this.now) return false;
    this.cool.set(key, this.now + gap);
    return true;
  }

  reset() {
    this.later = [];
    for (const a of this.acting) this.drop(a);
    this.trouble.reset(); this.street.reset(); this.living.reset(); this.riders.reset(); this.spirit.reset(); this.keepOut.reset(); this.talk.end();
  }

  after(t: number, a: Agent | null, fn: () => void) {
    if (a && a.far >= 0) this.sim.far.promote(a, 6);
    if (a) mindOf(a).pending++;
    this.later.push({ at: this.now + t, a, fn });
  }

  update(dt: number, vehicles: readonly Vehicle[]) {
    this.vehicles = vehicles;
    if (this.later.length) {
      for (let i = this.later.length - 1; i >= 0; i--) {
        const q = this.later[i];
        if (!q || q.at > this.now) continue;
        this.later.splice(i, 1);
        if (q.a) { q.a.mind!.pending--; if (!q.a.alive) continue; }
        q.fn();
      }
    }
    for (const a of this.acting) if (!a.alive || !a.reaction) { if (a.mind?.act?.kind === 'talk') this.talk.left(a); this.drop(a); }
    this.street.update(dt);
    watchOffroad(this, dt);
    recover(this, dt); keepFree(this, dt);
    this.trouble.update(dt);
    parleyOf(this)?.update(dt);
    this.fallen.update();
    this.living.update(dt);
    this.talk.update(); this.riders.update(dt); this.spirit.update(dt); this.keepOut.update(dt);
  }

  people(x: number, z: number, r: number, y = this.f.y) {
    if (this.sim.far?.n) this.sim.far.wake(x, z, r);
    const out: Agent[] = [];
    for (const a of this.sim.agents) {
      const dx = a.position.x - x, dz = a.position.z - z;
      if (dx * dx + dz * dz <= r * r && Math.abs(a.position.y - y) < 3) out.push(a);
    }
    return out;
  }

  free(a: Agent) { return a.alive && !a.npc && !a.passage && calm(a.state) && a.state !== 'cross' && !a.mind?.act && !a.mind?.pending; }
  mobile(a: Agent) {
    const e = a.edge, p = a.position;
    return !(e && (e.deck || e.through || e.clipped || e.passage || e.kind === 'steps')) && !(a.spot?.anchor) && a.goal?.free === undefined && !this.host.stacked(p.x, p.z) && a.state !== 'cross';
  }


  say(a: Agent, what: Bark | string, kind: SayKind = 'annoyed', force = false) {
    if (a.dist > 17 && far(a.position, this.f.x, this.f.z) > 17) return false;
    if (!force && (this.now < this.barkT || this.now - a.lastSaid < 2.5 || this.talk.partner)) return false;
    if (force && a !== this.speaker && this.now < this.heldT - 1.4) return false;
    const text = /[ .!?]/.test(what) ? what : bark(this.rng, what as Bark);
    this.barkT = this.now + 3.05; this.heldT = this.now + 2.6; this.speaker = a;
    this.host.quiet(4.5);
    if (force && this.out.shout && kind !== 'panic') { a.lastSaid = this.now; this.out.shout(a, text, kind); } else this.sim.say(a, text, kind);
    return true;
  }

  heard(a: Agent, kind: SayKind) {
    if (a.dist < (kind === 'chatter' ? 9 : 18)) this.barkT = Math.max(this.barkT, this.now + 3.05);
    if (kind !== 'chatter' && kind !== 'greet' && a.dist < 18 && a !== this.speaker) this.host.quiet(3.2);
  }
  floor(a: Agent, t: number) { this.speaker = a; this.heldT = this.now + Math.min(t, 2.6); this.barkT = Math.max(this.barkT, this.now + t); }
  get speaking() { return this.now < this.heldT || !!this.talk.partner; }

  gaze(a: Agent, at: Moving | null, t = 2) {
    const m = mindOf(a);
    m.gaze = at; m.gazeUntil = this.now + t;
  }
  cue(a: Agent, anim: Anim | null, k = 0) { if (a.dist < 26) mindOf(a).cue = { anim, at: this.now, k }; }
  gazeOf(a: Agent): Moving | null {
    const m = a.mind;
    return m && m.gaze && m.gazeUntil > this.now ? m.gaze : null;
  }


  start(a: Agent, kind: Reaction, len: number, pose: Anim, o: Opts = {}): Act | null {
    if (!a.alive || a.npc || a.passage || !calm(a.state) || peacefulRefuses(kind)) return null;
    if (a.far >= 0) this.sim.far.promote(a, 6);
    const m = mindOf(a);
    const prev = m.act && m.act.show === a.state ? m.act : null;
    if (a.state === 'cross') return null;
    let loose = !!o.loose || !!prev?.loose;
    if (a.state === 'sit' && !loose) return null;
    if (loose && !prev?.loose && (a.spot?.anchor || a.goal?.free || (a.edge && (a.edge.deck || a.edge.through)))) {
      if (a.state === 'sit') return null;
      loose = false;
    }
    if (loose && !prev?.loose) this.loosen(a);
    let back = prev ? prev.back : a.state, saved = prev ? prev.saved : a.timer;
    if (!prev && a.state === 'greet') { back = a.resume; saved = a.saved; }
    const act: Act = m.act = {
      kind, show: o.show ?? 'idle', t: 0, len, phase: 0, back, saved,
      anim0: prev ? prev.anim0 : a.state === 'greet' ? (back === 'phone' ? 'phone' : 'idle') : a.anim,
      face0: prev ? prev.face0 : a.face, loose, moved: !!prev?.moved,
      pose, poseUntil: 0, flash: pose,
      look: o.look === undefined ? (o.x === undefined ? this.f : null) : o.look, lx: o.x ?? 0, lz: o.z ?? 0,
      go: null, speed: 1.5, px: 0, pz: 0, other: o.other ?? null, scene: null, check: 0, stuck: 0, n: 0, flag: false,
    };
    this.hold(act, pose);
    this.acting.add(a);
    a.state = act.show; a.yield = 1; a.stuck = 0;
    if (a.speed < 0.6 || prev || kind === 'bump' || kind === 'startle') a.anim = pose;
    if (a.coast) { a.coast = false; a.coasted = 0; }
    this.out.reacted?.(a, kind);
    return act;
  }

  loosen(a: Agent) {
    this.host.release(a);
    a.goal = null; a.next = null; a.edge = null; a.gx = 1e9; a.avoid = a.veer = 0;
  }
  cut(a: Agent) {
    const act = a.mind?.act;
    if (!act || act.loose || !this.mobile(a)) return !!act?.loose;
    this.loosen(a); act.loose = true;
    return true;
  }

  flash(act: Act, anim: Anim, t = 1.5) { act.flash = anim; act.poseUntil = this.now + (onceFor(anim) ?? t); }
  private hold(act: Act, anim: Anim) {
    const len = onceFor(anim);
    act.pose = len === undefined ? anim : 'idle';
    if (len !== undefined) this.flash(act, anim, len);
  }
  next(act: Act, len: number, pose?: Anim) { act.phase++; act.t = 0; act.len = len; if (pose) this.hold(act, pose); }

  drop(a: Agent) {
    this.acting.delete(a);
    if (a.mind) a.mind.act = null;
  }

  end(a: Agent) {
    const act = a.mind?.act;
    if (!act) return;
    this.drop(a);
    if (act.kind === 'talk') this.talk.left(a);
    if (!a.alive || a.state !== act.show) return;
    a.checkT = 0; a.checkX = a.position.x; a.checkZ = a.position.z; a.stuck = 0;
    if (act.loose) {
      a.state = 'walk'; a.timer = this.r(15, 40); a.anim = 'idle';
      if (act.kind !== 'startle' || !carryOn(this.sim, a)) this.host.rejoin(a);
      return;
    }
    a.state = act.back; a.timer = act.saved; a.anim = act.anim0; a.face = act.face0;
    if (a.slot && act.moved && act.back !== 'walk' && far(a.position, a.slot.x, a.slot.z) > 0.5) {
      this.loosen(a); a.state = 'walk'; a.timer = 20; this.host.rejoin(a);
    }
    if (a.state === 'wait' && (!a.edge || !a.next) && !(a.group && a.group.leader !== a)) { a.state = 'walk'; a.timer = 20; }
  }

  flee(a: Agent, x: number, z: number, t = this.r(7, 12)) {
    if (a.mind?.act) { if (a.mind.act.kind === 'talk') this.talk.left(a); this.drop(a); }
    this.host.flee(a, x, z, t);
  }
  cower(a: Agent, x: number, z: number, t: number) {
    if (a.mind?.act) { if (a.mind.act.kind === 'talk') this.talk.left(a); this.drop(a); }
    this.host.release(a);
    a.state = 'cower'; a.timer = t; a.threatX = x; a.threatZ = z; a.anim = 'cower';
  }

  clear(a: Agent, x: number, z: number, road = false) {
    const p = a.position, o = this.sim.obs, net = this.sim.net;
    if (!o.free(x, z, 0.35) || !o.clearLine(p.x, p.z, x, z, 0.25)) return false;
    if (this.keepOut.any && this.keepOut.crosses(p.x, p.z, x, z)) return false;
    if (road) return true;
    if (net.roadAt(x, z, 0.6, false)) return false;
    const n = Math.floor(far(p, x, z) / 3);
    for (let i = 1; i <= n; i++) if (net.roadAt(p.x + ((x - p.x) * i) / (n + 1), p.z + ((z - p.z) * i) / (n + 1), -0.5, false)) return false;
    return true;
  }

  spaced(a: Agent, x: number, z: number, gap = 1.1) {
    const g = gap * gap;
    for (const b of this.sim.agents) {
      if (b === a) continue;
      const t = b.mind?.act?.go ?? b.position;
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < g && (t !== b.position || b.speed < 0.5 || b.state !== 'walk')) return false;
    }
    if (this.sim.far?.n && this.sim.far.loiters(x, z, gap, a)) return false;
    return !this.f.onFoot || far(this.f, x, z) > gap + 0.1;
  }

  standOff(a: Agent, x: number, z: number, d: number, road = false) {
    const base = Math.atan2(a.position.z - z, a.position.x - x) + this.r(-0.5, 0.5);
    for (let k = 0; k < 9; k++) {
      const ang = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4, px = x + Math.cos(ang) * d, pz = z + Math.sin(ang) * d;
      if (far(a.position, px, pz) > 40) continue;
      if ((d < 4 || this.spaced(a, px, pz, 1.3)) && this.clear(a, px, pz, road)) return { x: px, z: pz };
    }
    return null;
  }

  retreat(a: Agent, act: Act, x: number, z: number, d: number, speed = 1.6) {
    if (!this.mobile(a) && !act.loose) return false;
    const base = Math.atan2(a.position.z - z, a.position.x - x), road = !!this.sim.net.roadAt(a.position.x, a.position.z, 0.8, false);
    for (const off of [0, 0.7, -0.7, 1.3, -1.3]) {
      const px = a.position.x + Math.cos(base + off) * d, pz = a.position.z + Math.sin(base + off) * d;
      if ((d < 2 || this.spaced(a, px, pz, 0.9)) && this.clear(a, px, pz, road && !this.sim.net.roadAt(px, pz, 0, false))) { if (this.walk(a, act, { x: px, z: pz }, speed)) backOff(a, act, x, z, this.now); return true; }
    }
    return false;
  }

  walk(a: Agent, act: Act, to: { x: number; z: number }, speed: number) {
    if (far(a.position, to.x, to.z) > 2.5 && !this.cut(a)) return false;
    act.go = to; act.speed = speed; act.moved = true; act.stuck = 0;
    return true;
  }

  tick(a: Agent, dt: number) {
    const act = a.mind!.act!;
    if (act.show !== a.state) { this.drop(a); return false; }
    if (!calmAct(act)) { this.end(a); return false; }
    if (holdBrawler(a, act)) return true;
    act.t += dt; act.check -= dt;
    const p = a.position;
    if (act.look) { act.lx = act.look.x; act.lz = act.look.z; }
    const lx = act.lx - p.x, lz = act.lz - p.z;
    if (act.px !== 0 || act.pz !== 0) {
      if (act.loose || this.mobile(a)) {
        a.velocity.x = act.px; a.velocity.z = act.pz; act.moved = true;
        this.host.move(a, dt);
      }
      const k = Math.max(0, 1 - dt * 6);
      act.px *= k; act.pz *= k;
      if (Math.abs(act.px) + Math.abs(act.pz) < 0.2) { act.px = act.pz = 0; a.velocity.x = a.velocity.z = 0; a.speed = 0; }
      a.face = yawFromDir(lx, lz);
      a.anim = act.poseUntil > this.now ? act.flash : act.pose;
    } else if (act.go && stepBack(this.host, a, act, dt, this.now)) {
    } else if (act.go) {
      const d = far(p, act.go.x, act.go.z), face = yawFromDir(lx, lz), through = act.kind === 'detour';
      if (act.poseUntil > this.now - dt && act.kind !== 'talk') act.poseUntil += dt;
      if (d < (through ? 0.6 : 0.3) || act.stuck > 1.5) {
        act.go = null;
        if (!through) { this.host.halt(a, dt); a.face = face; if (a.speed < 0.6) a.anim = act.pose; }
      } else {
        const sp = through ? act.speed : Math.min(act.speed, 0.6 + d * 1.5);
        this.host.steer(a, act.go.x, act.go.z, sp, dt);
        act.stuck = a.speed < sp * 0.25 && act.t > 0.4 ? act.stuck + dt : Math.max(0, act.stuck - dt);
      }
    } else {
      if (a.speed > 0.01 || a.velocity.x !== 0 || a.velocity.z !== 0 || a.dist < 1.2) {
        this.host.halt(a, dt);
        if (Math.abs(a.velocity.x) + Math.abs(a.velocity.z) < 0.12) { a.velocity.x = a.velocity.z = a.speed = 0; }
      }
      if (lx * lx + lz * lz > 0.01) a.face = yawFromDir(lx, lz);
      if (a.speed > 0.6) { if (act.poseUntil > this.now) act.poseUntil += dt; a.anim = a.anim === 'run' || a.anim === 'sprint' ? a.anim : 'walk'; }
      else a.anim = act.poseUntil > this.now ? act.flash : act.pose;
    }
    if (a.dist > 110 && act.kind !== 'talk') { this.end(a); return true; }
    if (parleyOf(this)?.tick(a, act)) return true;
    switch (act.kind) {
      case 'bump': case 'aside': case 'confront': case 'shove': case 'startle': case 'watch': case 'avoid': case 'point': this.street.tick(a, act); break;
      case 'gawk': case 'gape': case 'film': case 'help': case 'report': case 'intervene': case 'fight': case 'rise': this.trouble.tick(a, act); break;
      case 'meet': case 'shelter': case 'play': case 'glance': this.living.tick(a, act); break;
      case 'invite': case 'cheer': this.spirit.tick(a, act); break;
      case 'detour': this.keepOut.tick(a, act); break;
      case 'talk': this.talk.tick(a, act); break;
      case 'cower': case 'panic': this.end(a); break;
      default: { const never: never = act.kind; void never; }
    }
    return true;
  }

  pace(a: Agent) {
    if (a.mind?.rider === 'on') return 2.6;
    const rush = hurried(this.sim, a.group?.leader ?? a);
    if (rush) return Math.max(rush, a.pace);
    const e = (a.group?.leader ?? a).mind?.errand;
    return a.pace * (e ? e.hurry : this.living.drag);
  }

  count(kind: Reaction) {
    let n = 0;
    for (const a of this.acting) if (a.mind?.act?.kind === kind) n++;
    return n;
  }
}

import { peacefulStarts } from '../../../player/peaceful-start/start.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Reaction, SayKind } from '../../../pedestrians/api.ts';
import { line } from '../../../pedestrians/chatter.ts';
import { bark, type Bark } from '../../../pedestrians/reactions/lines.ts';
import { traitsOf, type Traits } from '../../../pedestrians/reactions/mind.ts';
import { may, spares } from '../../peaceful-people/rules.ts';
import type { Person, RealService } from '../api.ts';
import { guessed } from '../cast/bodies.ts';
import { charges } from '../hard-play-realsweep/rules.ts';
import { Owed, Way } from './hard-play-story/footing.ts';
import { Chase } from './hard-play-story/quarry.ts';
import { ActorPuppet, BodyPuppet, innerOf, type Puppet } from './puppet.ts';
import { fright, grudge, knock, MEET, PATIENCE, stanceOf, type Grudge, type Knock } from './rules.ts';

interface Beat { len: number; begin?(): void; tick(dt: number, t: number): boolean | void }

interface One {
  p: Person; u: Puppet; t: Traits; g: Grudge;
  beats: Beat[]; age: number; begun: boolean;
  home: { x: number; z: number; yaw: number } | null;
  calm: number;
  hush: number;
  sinceRide: number;
  ghost: boolean;
}

const yawTo = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const PASSING = new Set(['follow', 'lead', 'board', 'flee']);

export class Contact {
  private ctx: Ctx; private real: RealService; private rng: () => number;
  private all = new Map<Person, One>();
  private close: One[] = [];
  private now = 0;
  private spoke = -10;
  private push = 0; private side = 1; private check = 0; private loss = 0;
  private swung = -10; private used = -10;
  private alarmAt = -10;
  private pending: { x: number; z: number; r: number }[] = [];
  private blows = { at: -10, fight: false };
  private owed = new Owed<One>();
  private chase: Chase;

  constructor(ctx: Ctx, real: RealService) {
    this.ctx = ctx; this.real = real; this.rng = ctx.rng?.('real.bump') ?? Math.random;
    this.chase = new Chase(ctx, real);
    const ev = ctx.events;
    for (const p of real.people) this.add(p);
    ev.on('real:enrolled', (e) => { if (e.person) this.add(e.person); });
    ev.on('real:gone', (e) => { if (e.person) { this.owed.forget(e.person); const o = this.all.get(e.person); if (o) { o.beats = []; this.all.delete(e.person); } } });
    ev.on('player:attack', () => { this.swung = this.now; });
    ev.on('melee:swing', (e) => { if (e.by === 'player') this.swung = this.now; });
    ev.on('melee:engage', (e) => { const o = this.of(real.find(e.ped) ?? (e.fighter?.scripted ? real.find(e.fighter.body?.character?.()) : null)); if (o) { this.end(o); this.owed.forget(o.p); } });
    ev.on('ped:hit', (e) => {
      const o = this.of(real.find(e.ped)); if (o) { o.g.hard = -100; this.end(o); this.owed.forget(o.p); }
      this.blows = { at: this.now, fight: e.cause !== 'vehicle' };
      this.alarm(e.x, e.z, e.cause === 'vehicle' ? 24 : 14);
    });
    ev.on('real:offence', (e) => {
      if (e.cause === 'shove' || e.cause === 'knock' || !e.person) return;
      const o = this.all.get(e.person); if (o) { this.end(o); this.owed.forget(o.p); }
      this.blows = { at: this.now, fight: e.cause === 'punch' };
      this.alarm(e.at.x, e.at.z, e.cause === 'vehicle' ? 24 : 14);
    });
    ev.on('activity:start', () => this.settle());
    ev.on('player:teleport', () => { for (const o of this.all.values()) o.ghost = true; });
  }

  private of(x: unknown) { return x ? this.all.get(x as Person) : undefined; }

  private add(p: Person) {
    if (this.all.has(p)) return;
    const inner = innerOf(p), u: Puppet | null = inner ? new ActorPuppet(this.ctx, p, inner) : p.body ? new BodyPuppet(this.ctx, p) : null;
    if (!u) return;
    if (!inner) this.real.link?.(p, u.ped);
    const t = traitsOf(p.look?.seed ?? p.id * 7919, false, p.look?.outfit);
    this.all.set(p, { p, u, t, g: grudge(), beats: [], age: 0, begun: false, home: null, calm: 0, hush: 0, sinceRide: 99, ghost: true });
  }

  private solid(o: One) {
    const { p, u } = o;
    if (!p.touchable() || p.ownFight || u.out() || u.lying() || o.sinceRide < 3) return false;
    if (p.role === 'ally' || PASSING.has(u.doing())) return false;
    const s = stanceOf(u.pose());
    return s !== 'none' && s !== 'seat';
  }

  private movable(o: One) {
    if (o.u.held) return true;
    const s = stanceOf(o.u.pose());
    if (o.p.body && o.u.doing() !== 'idle' && (!o.p.opts.resume || guessed.has(o.p.opts.resume))) return false;
    return o.p.role !== 'foe' && o.p.role !== 'ally' && this.now >= o.hush && (s === 'stand' || s === 'walk') && !PASSING.has(o.u.doing()) && !o.u.out();
  }

  private get me() { return this.ctx.services.player; }

  step(f: V3, v: { x: number; z: number }, dt: number) {
    if (!this.close.length) { this.push = 0; this.check = 0; return; }
    const P = this.me, fight = P.melee;
    if (may('bump') && (this.now - this.swung < 0.6 || (fight && (fight.action !== 'none' || fight.target)))) return;
    const sp = Math.hypot(v.x, v.z), gentle = !!P.courteous || !may('bump');
    let pressed = false;
    for (const o of this.close) {
      const q = o.p.position, dx = q.x - f.x, dz = q.z - f.z, d = Math.hypot(dx, dz);
      if (Math.abs(q.y - f.y) > 1.2) continue;
      if (o.ghost) { if (d > MEET + 0.05) o.ghost = false; else continue; }
      if (d < 1e-3 || d > 1.6 || !this.solid(o)) continue;
      const nx = dx / d, nz = dz / d, uv = o.u.vel, theirs = -(uv.x * nx + uv.z * nz);
      const goal = o.u.goal();
      if (!o.u.held && ((goal && gap(goal, f) < 2.5) || (theirs > 0.6 && theirs > sp * 0.5))) { if (d < MEET) o.ghost = true; continue; }
      const on = sp > 0.2 ? (v.x * nx + v.z * nz) / sp : 0;

      if (sp > 1 && on > 0.25 && d < 0.82 + Math.min(sp, 8) * 0.03 && this.now - o.g.last > 1.2 && this.now - this.used > 1) {
        if (gentle) { o.g.last = this.now; if (this.rng() < 0.5) this.say(o, 'sorry', 'greet'); }
        else this.bump(o, nx, nz, sp, on);
      }
      if (o.u.lying() || o.u.out()) continue;

      const into = v.x * nx + v.z * nz;
      if (into <= 0 || d - into * dt > MEET) continue;
      pressed = true;
      if (this.push > PATIENCE) { o.ghost = true; continue; }
      const room = Math.max(0, (d - MEET) / dt), cut = Math.max(0, into - room);
      let tx = -nz, tz = nx;
      const along = v.x * tx + v.z * tz;
      if (Math.abs(along) > 0.15) this.side = Math.sign(along);
      tx *= this.side; tz *= this.side;
      const now = Math.hypot(v.x, v.z), have = v.x * tx + v.z * tz;
      const round = Math.max(0, Math.min(now * 0.7, have + cut) - have);
      v.x += tx * round - nx * cut; v.z += tz * round - nz * cut;
    }
    if (this.check > 0 && (P as { body?: { grounded?: boolean } }).body?.grounded !== false) {
      const k = 1 - this.loss * Math.min(1, this.check / 0.3);
      v.x *= k; v.z *= k; this.check -= dt;
    }
    this.push = pressed ? this.push + dt : Math.max(0, this.push - dt * 2);
  }

  private bump(o: One, nx: number, nz: number, sp: number, on: number) {
    if (spares('bump')) { o.g.last = this.now; return; }
    const k = this.chase.soften(o.p, o.g, knock(o.g, o.t, o.p.role, sp, on, this.now, this.rng(), charges(this.me, sp)), this.now);
    if (!k) return;
    const { p, u } = o, P = this.me, hard = k.level !== 'brush';
    u.jolt(P.position, hard ? 1 : 0.5);
    if (p.role === 'foe') return;
    if (hard) {
      this.reacted(o, 'bump');
      const j = k.down ? 0.3 : k.level === 'bump' ? 0.12 : 0.22;
      P.shake?.(j * 0.6); P.character?.impact?.(p.position, 0.4 + 0.5 * k.force);
      this.ctx.input?.rumble?.(j + 0.1, 90);
      this.ctx.services.audio?.play('impact_soft', { at: { x: P.position.x, y: P.position.y + 1.2, z: P.position.z }, volume: 0.25 + j });
      this.check = 0.5; this.loss = 0.3 + 0.2 * k.force;
    }
    const free = this.movable(o), down = k.down && free && this.floor(o, nx, nz);
    if (k.meant && peacefulStarts()) this.real.offend({ cause: 'shove', person: p, byPlayer: true, force: k.force, speed: sp, down });
    if (!p.alive || down) return;
    if (!free || !hard || !this.take(o)) {
      if (hard) { u.gesture('stagger', 0.5); this.say(o, line(this.rng, 'bump')); }
      else if (this.rng() < 0.6) { u.gesture(k.answer === 'sorry' ? 'apologize' : 'shake_head'); this.say(o, k.answer === 'sorry' ? 'sorry' : line(this.rng, 'bump'), k.answer === 'sorry' ? 'greet' : 'annoyed'); }
      return;
    }
    const walking = u.doing() !== 'idle';
    const side = -this.side, slip = (1 - on) * 0.8 + 0.25;
    const px = (nx - nz * side * slip) * k.push, pz = (nz + nx * side * slip) * k.push;
    const beats: Beat[] = [this.stagger(o, px, pz)];
    if (walking && !k.meant) { this.say(o, line(this.rng, 'bump')); this.run(o, beats); return; }
    this.run(o, [...beats, ...this.answer(o, k), ...this.back(o)]);
  }

  private floor(o: One, nx: number, nz: number) {
    if (spares('topple')) return false;
    if (!peacefulStarts()) return false;
    const q = o.p.position;
    if (!o.u.open(q.x + nx * 1.2, q.z + nz * 1.2)) return false;
    const home = o.u.held ? o.home : o.u.doing() === 'idle' ? this.owed.home(o.p) ?? { x: q.x, z: q.z, yaw: o.p.yaw } : null;
    if (o.u.topple(nx * 3, nz * 3)) {
      this.owed.owe(o, home, true, this.me.position);
      o.beats = []; o.home = null; this.say(o, 'bowled', 'pain', true);
      return true;
    }
    if (!this.take(o)) return false;
    const u = o.u, face = Math.atan2(nx, nz);
    let vx = nx * 3, vz = nz * 3;
    this.run(o, [
      { len: 1.8, begin: () => { u.face(face, 10); u.show('down'); this.say(o, 'bowled', 'pain', true); }, tick: (dt) => { u.move(vx, vz, dt); const k = Math.max(0, 1 - dt * 6); vx *= k; vz *= k; } },
      this.stand(o, 1.1, 'idle'),
      this.stand(o, 1.2, 'idle', 'shake_head'),
      ...this.back(o),
    ]);
    return true;
  }

  private answer(o: One, k: Knock): Beat[] {
    const P = this.me, u = o.u;
    switch (k.answer) {
      case 'sorry': return [this.stand(o, 1.3, 'idle', 'apologize', () => this.say(o, 'sorry', 'greet'))];
      case 'complain': return [this.stand(o, 1.4, 'idle', 'shake_head', () => this.say(o, o.g.bumps > 1 ? 'shoved' : line(this.rng, 'bump')))];
      case 'confront': return [this.stand(o, 2.2, 'angry', 'point', () => { this.say(o, 'confront', 'annoyed', true); })];
      case 'shove': {
        let hit = -1;
        return [
          this.walk(o, () => P.position, 2.2, 1.1, 1.5, () => this.say(o, 'confront', 'annoyed', true)),
          { len: 0.9, begin: () => { hit = -1; u.show('angry'); if (gap(o.p.position, P.position) < 1.8) { u.gesture('shove'); hit = 0.25; this.say(o, 'shoveBack', 'annoyed', true); } },
            tick: (dt) => {
              u.face(yawTo(o.p.position, P.position), dt);
              if (hit > 0 && (hit -= dt) <= 0 && gap(o.p.position, P.position) < 1.8) {
                P.shake?.(0.25); P.character?.impact?.(o.p.position, 0.7);
                this.ctx.services.audio?.play('impact_soft', { at: { x: P.position.x, y: P.position.y + 1.2, z: P.position.z }, volume: 0.7 });
              }
            } },
          this.stand(o, 1.4, 'hands_on_hips'),
        ];
      }
      case 'flee': return [...this.retreat(o, P.position, o.p.role === 'extra' ? 8 : 3, 4.5, () => this.say(o, 'avoid', 'panic')), this.stand(o, 1.2, 'catch_breath')];
      default: { const never: never = k.answer; return never; }
    }
  }


  alarm(x: number, z: number, r: number) { if (r > 0 && may('alarm') && this.pending.length < 4) this.pending.push({ x, z, r: Math.min(r, 40) }); }

  private scare(x: number, z: number, r: number) {
    if (this.now - this.alarmAt < 2) return;
    this.alarmAt = this.now;
    const fight = this.now - this.blows.at < 1 && this.blows.fight, at = { x, z };
    let n = 0;
    for (const p of this.real.near(x, z, r)) {
      const o = this.all.get(p);
      if (!o || n >= 6 || this.now < o.calm || !p.touchable() || p.ownFight || o.u.out() || Math.abs(p.position.y - this.me.position.y) > 4) continue;
      const d = gap(p.position, at);
      if (d < 0.5) continue;
      const how = fright(o.t, p.role, d, r, fight, this.rng());
      if (!how) continue;
      o.calm = this.now + 12; n++;
      const cry = () => this.say(o, fight ? 'backOff' : line(this.rng, 'witness'), fight ? 'annoyed' : 'panic');
      const s = stanceOf(o.u.pose());
      if (s === 'none' || s === 'busy') continue;
      if (how === 'flinch' || !this.movable(o) || !this.take(o)) { o.u.gesture('startle'); if (d < 10) cry(); continue; }
      const look = { x, z };
      const beats: Beat[] = how === 'cower' ? [this.stand(o, 3, 'cower', undefined, () => { this.reacted(o, 'cower'); cry(); }, look)]
        : how === 'flee' ? [...this.retreat(o, look, 10, 5, () => { this.reacted(o, 'panic'); cry(); }), this.stand(o, 2.5, 'catch_breath', undefined, undefined, look)]
        : how === 'back' ? [...this.retreat(o, look, 3, 3.4, cry), this.stand(o, 2, 'idle', 'gasp', undefined, look)]
        : how === 'film' ? [this.stand(o, 4, 'film', undefined, () => this.say(o, 'film', 'chatter'), look)]
        : [this.stand(o, 2.5, 'idle', 'gasp', cry, look)];
      this.run(o, [...beats, ...this.back(o)]);
    }
  }


  private take(o: One) {
    if (spares('shove')) return false;
    if (o.u.held) return true;
    const q = o.p.position, home = o.u.doing() === 'idle' ? this.owed.home(o.p) ?? { x: q.x, z: q.z, yaw: o.p.yaw } : null;
    if (!o.u.hold()) return false;
    this.owed.forget(o.p);
    o.home = home;
    return true;
  }
  private run(o: One, beats: Beat[]) { o.beats = beats; o.age = 0; o.begun = false; }
  private end(o: One) { o.beats = []; o.home = null; o.u.free(); }
  interact() { this.used = this.now; this.settle(); }
  settle() { for (const o of this.all.values()) if (o.u.held && !o.u.lying()) { this.end(o); o.hush = this.now + 2; } }

  private stagger(o: One, vx: number, vz: number): Beat {
    return { len: 0.6, begin: () => { o.u.show('idle'); o.u.gesture('stagger', 0.5); },
      tick: (dt) => { o.u.move(vx, vz, dt); const k = Math.max(0, 1 - dt * 7); vx *= k; vz *= k; if (Math.hypot(vx, vz) < 0.1) vx = vz = 0; o.u.face(yawTo(o.p.position, this.me.position), dt); } };
  }
  private stand(o: One, len: number, anim: Anim, flash?: Anim, begin?: () => void, look?: { x: number; z: number }): Beat {
    return { len, begin: () => { o.u.move(0, 0, 0); o.u.show(anim); if (flash) o.u.gesture(flash); begin?.(); },
      tick: (dt) => { o.u.face(yawTo(o.p.position, look ?? this.me.position), dt); } };
  }
  private walk(o: One, to: () => { x: number; z: number }, speed: number, within: number, len: number, begin?: () => void): Beat {
    return { len, begin: () => { o.u.show(speed > 2.8 ? 'run' : 'walk', speed); begin?.(); },
      tick: (dt) => {
        const q = o.p.position, t = to(), d = gap(q, t);
        if (d <= within) { o.u.move(0, 0, dt); return false; }
        const s = Math.min(speed, d / Math.max(dt, 1e-3));
        o.u.face(yawTo(q, t), dt);
        o.u.move(((t.x - q.x) / d) * s, ((t.z - q.z) / d) * s, dt);
      } };
  }
  private retreat(o: One, from: { x: number; z: number }, far: number, speed: number, begin: () => void): Beat[] {
    const q = o.p.position, a = Math.atan2(q.x - from.x, q.z - from.z);
    for (const len of [far, far / 2]) for (const t of [0, 0.7, -0.7, 1.4, -1.4]) {
      const to = { x: q.x + Math.sin(a + t) * len, z: q.z + Math.cos(a + t) * len };
      if (o.u.open(to.x, to.z)) return [this.walk(o, () => to, speed, 0.3, len / speed + 0.8, begin)];
    }
    return [this.stand(o, 1.5, 'cower', undefined, begin)];
  }
  private back(o: One): Beat[] {
    const h = o.home;
    if (!h) return [];
    const go = this.walk(o, () => h, 1.5, 0.12, 8), way = new Way();
    const tick = (dt: number, t: number) => {
      const q = o.p.position, me = this.me.position;
      if (gap(q, h) > 0.12 && way.stopped(q, h, me, dt)) { this.owed.owe(o, h, false, me); return false; }
      return go.tick(dt, t);
    };
    return [
      { len: go.len, begin: () => { way.reset(); if (gap(o.p.position, h) > 0.25) go.begin!(); }, tick: (dt, t) => (gap(o.p.position, h) > 0.25 || t > 0 ? tick(dt, t) : false) },
      { len: 0.4, begin: () => { o.u.move(0, 0, 0); o.u.show('idle'); }, tick: (dt) => { o.u.face(h.yaw, dt); } },
    ];
  }

  private reacted(o: One, reaction: Reaction) {
    const q = o.p.position;
    this.ctx.events.emit('ped:react', { ped: o.u.ped, reaction, x: q.x, y: q.y, z: q.z });
  }
  private say(o: One, what: Bark | string, kind: SayKind = 'annoyed', force = false) {
    if (this.now - this.spoke < (force ? 1.2 : 3) || gap(o.p.position, this.me.position) > 17) return;
    this.spoke = this.now;
    o.u.say(/[ .!?]/.test(what) ? what : bark(this.rng, what as Bark), kind);
  }

  update(dt: number) {
    this.now += dt;
    this.chase.update(this.now);
    const f = this.me.position;
    if (this.pending.length) { const a = this.pending[0]; this.pending.length = 0; this.scare(a.x, a.z, a.r); }
    this.owed.update(dt, f, (o, h, fell) => {
      if (!o.p.touchable() || !this.movable(o) || !this.take(o)) return false;
      o.home = h;
      this.run(o, fell ? [this.stand(o, 1, 'idle', 'shake_head'), ...this.back(o)] : this.back(o));
      return true;
    });
    this.close.length = 0;
    for (const o of this.all.values()) {
      const q = o.p.position, d = Math.abs(q.x - f.x) + Math.abs(q.z - f.z);
      if (d > 30 && !o.u.held) { if (o.beats.length) o.beats = []; o.ghost = false; continue; }
      o.u.tick(dt);
      o.sinceRide = o.p.actor?.vehicle || o.u.doing() === 'board' ? 0 : o.sinceRide + dt;
      if (o.beats.length) this.play(o, dt);
      if (d < 4) this.close.push(o);
    }
  }

  private play(o: One, dt: number) {
    if (!o.u.held) { o.beats = []; o.home = null; return; }
    if (!o.p.touchable()) { this.end(o); this.owed.forget(o.p); return; }
    const b = o.beats[0];
    if (!o.begun) { o.begun = true; b.begin?.(); }
    const more = b.tick(dt, o.age);
    o.age += dt;
    if (more === false || o.age >= b.len) {
      o.beats.shift(); o.age = 0; o.begun = false;
      if (!o.beats.length) this.end(o);
    }
  }
}

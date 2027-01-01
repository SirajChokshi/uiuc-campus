import { peacefulStarts } from '../../player/peaceful-start/start.ts';

import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { fightKey } from '../../player/keys-fight/cues.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { LINES } from '../chatter.ts';
import { clamp, dist } from '../nav.ts';
import type { Host, Officer } from '../tactics/host.ts';
import type { Topic } from '../tactics/radio.ts';
import { send, short } from '../entry-after/backup.ts';
import { scufflesAllowed } from '../peaceful-scuffle/block.ts';
import { mark, unmark } from '../entry-after/callout.ts';
import { Hints } from '../entry-after/hints.ts';
import { Sideline } from '../entry-after/sideline.ts';
import { FALLBACK, OPENING, REGROUP, regroupFor, STEADY, tell } from '../entry-after/stakes.ts';
import type { ChaseStatus } from '../api.ts';
import { BACKUP, balkFor, balkKeeps, balkReach, calls, COVER, REACH, squadAt, STAGGER, SURROUND } from '../entry-after/rules.ts';
import { Lending, type Attack } from './lending.ts';
import { connects, creep, formAt, held, hurt, lets, mended, shaken, SPARE, strike, TEMPER, type Grit } from './grip.ts';

export interface Brawler {
  id: number; pos: V3; ch: Character;
  readonly yaw: number;
  turn(yaw: number): void;
  shift(x: number, z: number): void;
  here(): boolean;
  lie(down: boolean): void;
  resume(): void;
  pose(a: Anim, speed?: number): void;
}

type Phase = 'circle' | 'reel' | 'wind' | 'recover' | 'down';
interface Bout { who: Brawler; phase: Phase; t: number; away: number; px: number; pz: number; out: boolean }

export interface Calls { say(topic: Topic): void; tip(text: string): void }

export class Scuffle {
  private ctx: Ctx;
  private h: Host & { commit(crime: string, x: number, z: number): void };
  private calls: Calls;
  private rnd: () => number;
  private bouts: Bout[] = [];
  private outdoors = new WeakMap<object, Brawler>();
  private grit = new WeakMap<object, { g: Grit; at: number }>();
  private temper = -1;
  private next = 0;
  private taken = 0;
  private by: V3 | null = null;
  private won = false;
  private lent: Lending;
  private joins = 0; private called = -99; private due = -1; private shouted = -99; private covered = -99;
  private hints = new Hints();
  private aside = new Sideline();
  private regroup = -1;
  indoors: () => Brawler[] = () => [];
  afield: (c: Officer) => boolean = () => false;

  constructor(ctx: Ctx, host: Host, calls: Calls) {
    this.ctx = ctx; this.h = host as Scuffle['h']; this.calls = calls; this.rnd = ctx.rng('police-scuffle');
    this.lent = new Lending(ctx, host, {
      struck: (who) => { this.temper = this.ctx.time + TEMPER; if (who.id >= 0) this.offense(who.id, who.pos.x, who.pos.z, false); },
      floored: () => {
        this.calls.say('floored');
        if (!this.status && this.hints.due('escape', this.ctx.time)) this.S.hud?.toast(OPENING, 2.2);
      },
      covered: () => { if (this.ctx.time - this.covered > 10 && this.shout(COVER, 0)) this.covered = this.ctx.time; },
      last: () => { if (!this.status?.gauge && this.hints.due('last', this.ctx.time)) this.S.hud?.toast('One more hit and you\'re caught! Dodge or run', 2); },
      risen: (who) => { if (who.id >= 0 && this.lent.active) this.aside.add(who); },
      yields: (who) => { if (who.id >= 0) this.aside.add(who, this.ctx.time + regroupFor(this.L), 'guard'); },
      won: (by) => { this.won = true; this.by = by; },
    });
  }

  private get P() { return this.ctx.services.player; }
  private get S() { return this.ctx.services; }
  private get L() { return this.h.wanted.level; }
  private get status() { return (this.h as { status?: ChaseStatus }).status; }
  private gap(who: Brawler) { const p = this.P.position; return dist(who.pos.x, who.pos.z, p.x, p.z); }
  private bout(ch: Character) { return this.bouts.length ? this.bouts.find((b) => b.who.ch === ch) : undefined; }

  has(c: { ch: Character }) { return !!this.bout(c.ch) || this.lent.has(c); }
  get busy() { return this.lent.active > 0 || this.bouts.some((b) => b.phase !== 'down'); }
  get on() { return this.ctx.time < this.temper; }

  attacked(e: Attack) {
    if (!peacefulStarts()) return true;
    const h = this.h, p = this.P;
    if (h.bust || p.mode !== 'foot' || !scufflesAllowed()) return false;
    const aimed = e.move !== undefined && this.lent.ready;
    if (aimed && (h.indoors ? !!e.target : e.officer === undefined)) return true;
    const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw);
    const fits = (o: V3, bd: number) => {
      if (Math.abs(o.y - p.position.y) > 2) return 0;
      const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz);
      return d < bd && (d < 1.4 || (dx * fx + dz * fz) / d > 0.3) ? d || 1e-3 : 0;
    };
    let who: Brawler | null = null, cop: Officer | null = null, bd = 2.4;
    if (h.indoors) {
      if (!this.L) return false;
      for (const b of this.indoors()) { if (this.bout(b.ch)?.phase === 'down') continue; const d = aimed && e.officer !== undefined ? +(b.id === e.officer) : fits(b.pos, Math.min(bd, 2.2)); if (d) { bd = d; who = b; } }
    } else {
      if (aimed) cop = h.cops.find((c) => c.id === e.officer && c.state !== 'down') ?? null;
      else for (const c of h.cops) { if (c.state === 'down') continue; const d = fits(c.position, bd); if (d) { bd = d; cop = c; } }
      if (cop && this.lent.has(cop)) return true;
      if (!cop || (!this.L && !h.canReport())) return false;
      const opening = !this.on;
      this.offense(cop.id, e.x, e.z, opening);
      if (!this.L) return false;
      if (this.afield(cop)) {
        this.S.audio?.play('punch', { at: cop.position });
        cop.ch.impact?.(p.position, 0.5);
        return true;
      }
      who = this.of(cop);
    }
    if (!who) return false;
    const key = fightKey('jump', this.ctx.input.usingPad ? 'A' : 'Space');
    if (aimed) {
      const opening = !this.busy;
      if (!this.lend(who, !!e.absorbs)) return h.indoors;
      if (opening) { this.joins = this.ctx.time + STAGGER; h.warnedArrest = true; this.calls.tip(`Officers fight back! Tap ${key} to dodge, or sprint away`); }
      if (!e.absorbs && !who.ch.oneShot?.('flinch', { seconds: 0.55 })) who.ch.impact?.(p.position, 0.7);
      this.temper = this.ctx.time + TEMPER;
      return true;
    }
    if (!this.on) {
      h.warnedArrest = true;
      this.next = this.ctx.time + (this.L >= 3 ? 0.6 : 1.4);
      this.calls.tip(`Officers fight back! Jump (${key}) to dodge a shove, or sprint away`);
    }
    this.temper = this.ctx.time + TEMPER;
    this.land(this.bout(who.ch) ?? this.join(who, true), e.combo ?? 0);
    return true;
  }

  private shout(lines: readonly string[], gap = 8) {
    if (this.ctx.time - this.shouted < gap) return false;
    this.shouted = this.ctx.time;
    this.h.say('Officer', lines[Math.floor(this.rnd() * lines.length) % lines.length], true);
    return true;
  }

  private lend(who: Brawler, opening = false) {
    if (!peacefulStarts() || this.ctx.state.health < SPARE || !this.lent.lend(who, opening)) return false;
    this.aside.drop(who);
    return true;
  }

  private offense(id: number, x: number, z: number, opening: boolean) { if (!scufflesAllowed()) return;
    const h = this.h, w = h.wanted, now = this.ctx.time;
    if (opening) {
      this.S.pedestrians?.alarm(x, z, 20);
      h.say('Officer', LINES.hit[Math.floor(Math.abs(x * 7 + z)) % LINES.hit.length], true);
    }
    if (!h.canReport() || w.recently(`cop:${id}`, now, 6)) return;
    if (w.level && !w.once('brawl', now, opening ? 6 : 12)) return;
    w.once('brawl', now, 0); w.once(`cop:${id}`, now, 6);
    w.once('r:hit_police', now, 0); w.once('r:assault', now, 0);
    h.commit('hit_police', x, z);
  }

  private of(c: Officer): Brawler {
    let b = this.outdoors.get(c);
    if (b) return b;
    const h = this.h;
    b = {
      id: c.id, pos: c.position, ch: c.ch,
      get yaw() { return c.yaw; },
      turn: (y) => { c.yaw = y; c.ch.object.rotation.y = y; },
      shift: (x, z) => this.shift(c, x, z),
      here: () => h.cops.includes(c) && !h.indoors && (c.state === 'chase' || c.state === 'down' || (c.state === 'search' && this.lent.has(c))),
      lie: (down) => { c.state = down ? 'down' : 'chase'; c.timer = 1; c.push = [0, 0]; c.speed = 0; if (down) c.sees = false; },
      resume: () => {
        c.path = null; c.repath = 0; c.grab = 0; c.speed = 0; c.stuck = 0; c.anchor = [c.position.x, c.position.z]; c.anchorT = 0;
        if (c.state === 'chase') c.timer = 0;
      },
      pose: (a, s) => h.anim(c, a, s ?? 0),
    };
    this.outdoors.set(c, b);
    return b;
  }

  private shift(c: Officer, x: number, z: number) {
    const o = c.position, obs = this.h.obs, dx = x - o.x, dz = z - o.z, l = Math.hypot(dx, dz);
    if (l < 1e-5) return;
    if (!obs.inBuilding(o.x, o.z)) {
      [x, z] = obs.resolve(x, z, 0.35);
      if (obs.crosses(o.x, o.z, x, z, false)) return;
    }
    const hit = this.ctx.physics.raycast({ x: o.x, y: o.y + 0.9, z: o.z }, { x: dx / l, y: 0, z: dz / l }, l + 0.3, GROUP.prop | GROUP.static);
    if (hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6) return;
    for (const v of this.S.vehicles?.near(x, z, 6) ?? []) {
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), ox = x - v.position.x, oz = z - v.position.z;
      if (Math.abs(ox * fx + oz * fz) < v.size.z / 2 + 0.3 && Math.abs(-ox * fz + oz * fx) < v.size.x / 2 + 0.3 && ox * dx + oz * dz < 0) return;
    }
    o.x = x; o.z = z; o.y = this.h.groundY(x, z, o.y);
    c.ch.object.position.set(o.x, o.y, o.z);
  }

  private join(who: Brawler, forced = false): Bout {
    if (forced) {
      const up = this.bouts.filter((b) => b.phase !== 'down'), free = up.filter((b) => b.phase !== 'wind');
      if (free.length && up.length >= formAt(this.L).most) this.drop(free.sort((a, b) => this.gap(b.who) - this.gap(a.who))[0]);
    }
    const b: Bout = { who, phase: 'circle', t: 0, away: 0, px: 0, pz: 0, out: false };
    if (!scufflesAllowed()) return b;
    this.bouts.push(b);
    who.pose('guard');
    return b;
  }

  private drop(b: Bout) {
    this.bouts.splice(this.bouts.indexOf(b), 1);
    if (b.phase === 'down') {
      const c = this.h.cops.find((o) => o.ch === b.who.ch);
      if (c) { c.timer = Math.max(0.5, b.t); c.push = [0, 0]; b.who.resume(); return; }
      b.who.lie(false); b.who.ch.play('idle');
    } else b.who.ch.oneShot?.(null);
    b.who.resume();
  }

  private set(b: Bout, phase: Phase, t = 0) { b.phase = phase; b.t = t; }

  private act(who: Brawler, a: Anim, seconds: number) {
    if (!who.ch.oneShot?.(a, { seconds })) who.pose(a);
  }

  private land(b: Bout, combo: number) { if (!scufflesAllowed()) return;
    const who = b.who, p = this.P, L = this.L, F = formAt(L), now = this.ctx.time, was = this.grit.get(who.ch);
    const g = was ? mended(was.g, L, now - was.at) : { health: F.health, poise: F.poise };
    const heavy = combo >= 2;
    const guarding = !!was && (b.phase === 'circle' || b.phase === 'recover') && this.rnd() < F.guard;
    const how = strike(g, L, combo, guarding);
    this.grit.set(who.ch, { g: how === 'out' ? { health: F.health * 0.6, poise: F.poise } : g, at: now });
    const o = who.pos, dx = o.x - p.position.x, dz = o.z - p.position.z, d = Math.hypot(dx, dz) || 1;
    who.turn(yawFromDir(-dx, -dz));
    this.S.audio?.play(heavy ? 'punch_heavy' : 'punch', { at: o, volume: guarding ? 0.6 : 1 });
    this.ctx.input.rumble?.(heavy ? 0.3 : 0.15, 90);
    const kick = how === 'guard' ? 0.6 : heavy ? 2.4 : 1.2;
    b.px = (dx / d) * kick; b.pz = (dz / d) * kick;
    switch (how) {
      case 'down': case 'out':
        who.lie(true); who.pose('down');
        b.out = how === 'out'; b.px *= 1.6; b.pz *= 1.6;
        this.set(b, 'down', b.out ? 7 : 2.8);
        this.h.arrest = Math.max(0, this.h.arrest - (L >= 3 ? 0.2 : 0.5)); this.taken = shaken(this.taken, L);
        this.calls.say('floored');
        this.S.audio?.play('body_fall', { at: o, volume: 0.7 });
        this.S.fx?.burst('dust', { x: o.x, y: o.y + 0.3, z: o.z }, { count: 8 });
        return;
      case 'guard':
        who.ch.impact?.(p.position, 0.3);
        return;
      case 'stagger':
        if (b.phase === 'wind' && L >= 3) { who.ch.impact?.(p.position, 0.7); return; }
        this.act(who, 'stagger', 0.8); this.set(b, 'reel', 0.7);
        return;
      case 'flinch':
        if (b.phase === 'wind') { who.ch.impact?.(p.position, 0.5); return; }
        this.act(who, 'flinch', 0.5); this.set(b, 'reel', 0.3);
        return;
      default: { const never: never = how; void never; }
    }
  }

  holds(c: Officer, dt: number) { if (!scufflesAllowed()) return false;
    if (!this.has(c)) {
      const b = this.aside.any ? this.outdoors.get(c) : undefined;
      if (!b || !this.aside.has(b)) return false;
      if (c.state !== 'chase' || this.h.bust) { this.aside.drop(b); return false; }
      const until = this.aside.until(b);
      if (!this.aside.hold(b, this.P.position, dt, until >= 0 ? this.ctx.time < until && !!this.L : this.lent.active > 0 && !this.lent.fleeing && this.lent.spent(b))) return false;
    }
    c.age += dt; c.speed = 0; c.stuck = 0; c.anchor = [c.position.x, c.position.z]; c.anchorT = 0;
    c.ch.object.position.set(c.position.x, c.position.y, c.position.z);
    c.ch.object.rotation.y = c.yaw;
    c.ch.update(dt);
    return true;
  }

  update(dt: number) {
    if (!scufflesAllowed()) { if (this.bouts.length || this.lent.any || this.on || this.won || this.due >= 0) this.clear(); return; }
    if (!this.bouts.length && !this.lent.any && !this.on && !this.lent.broke && this.due < 0) { this.taken = 0; return; }
    const h = this.h, w = h.wanted, p = this.P, now = this.ctx.time;
    const over = !w.level || w.gaveUp || (w.searching && !this.lent.any) || p.mode !== 'foot' || !!p.dead;
    if (over || !peacefulStarts()) { this.clear(); return; }
    if (this.lent.any) { this.lent.update(dt); if (this.won) return; }
    if (this.lent.broke) this.breakAway();
    if (this.lent.routed) this.fallBack();
    if (this.lent.ready) this.backup();
    for (const b of this.bouts.slice()) {
      if (!b.who.here() || (h.indoors ? b.who.id >= 0 : b.who.id < 0)) { this.drop(b); continue; }
      this.step(b, dt);
      if (h.arrest >= 1) return;
    }
    if (this.lent.ready && !this.bouts.length) { this.muster(); return; }
    if (this.busy) this.ctx.input?.controls?.claim('fight');
    if (!this.on) { if (!this.bouts.length) this.taken = 0; return; }
    if (this.L < 3 || w.searching || this.bouts.filter((b) => b.phase !== 'down').length + this.lent.active >= formAt(this.L).most) return;
    const free = (who: Brawler) => !this.has(who) && this.gap(who) < 2.6;
    let who: Brawler | undefined;
    if (h.indoors) who = this.indoors().find(free);
    else {
      const c = h.cops.find((o) => o.state === 'chase' && o.wait <= 0 && Math.abs(o.position.y - p.position.y) < 1.2 && !this.has(o) && !this.afield(o) && dist(o.position.x, o.position.z, p.position.x, p.position.z) < 2.6);
      if (c) who = this.of(c);
    }
    if (who && this.lent.ready) { if (this.lend(who)) this.calls.say('grapple'); return; }
    if (who) { this.join(who); this.next = Math.max(this.next, now + 0.4); this.calls.say('grapple'); }
  }

  private muster() { if (!scufflesAllowed()) return;
    const h = this.h, p = this.P.position, now = this.ctx.time, n = this.lent.active;
    if (!n || now < this.joins || h.wanted.searching || this.lent.lulled || this.lent.fleeing || !this.lent.standing || !this.lent.room || n >= squadAt(this.L)) return;
    let who: Brawler | undefined, best = REACH;
    if (h.indoors) { for (const b of this.indoors()) { const d = this.gap(b); if (d < best && !this.has(b) && !this.lent.spent(b)) { best = d; who = b; } } }
    else {
      let c: Officer | undefined;
      for (const o of h.cops) {
        const d = dist(o.position.x, o.position.z, p.x, p.z);
        if (d >= best || o.state !== 'chase' || o.wait > 0 || Math.abs(o.position.y - p.y) > 1.2 || this.has(o) || this.afield(o)) continue;
        const was = this.outdoors.get(o);
        if (was && this.lent.spent(was)) continue;
        if (d > 2.6 && h.obs.crosses(o.position.x, o.position.z, p.x, p.z, false)) continue;
        best = d; c = o;
      }
      if (c) who = this.of(c);
    }
    if (!who || !this.lend(who)) return;
    this.joins = now + STAGGER;
    this.temper = Math.max(this.temper, now + TEMPER);
    if (n < 2 || !this.shout(SURROUND, 20)) this.calls.say('grapple');
  }

  private breakAway() {
    this.lent.broke = false;
    this.temper = -1; this.due = -1;
    this.hints.learned('escape');
    this.balk(balkFor(this.L), balkReach(this.L), balkKeeps(this.L));
  }

  private fallBack() {
    this.lent.routed = false;
    this.temper = -1; this.due = -1;
    const wait = regroupFor(this.L);
    this.regroup = this.ctx.time + wait;
    this.balk(wait, 40);
    if (this.lent.joined > 1) this.shout(FALLBACK, 0);
    if (!this.status) this.S.hud?.toast(REGROUP, 2.5);
  }

  private balk(wait: number, reach = 25, keeps = 0) {
    const p = this.P.position;
    for (const c of this.h.cops) {
      if (c.state !== 'chase' || dist(c.position.x, c.position.z, p.x, p.z) > reach) continue;
      c.wait = Math.max(c.wait, wait); c.grab = 0;
    }
    this.h.arrest *= keeps;
  }

  private backup() { if (!scufflesAllowed()) return;
    const h = this.h, now = this.ctx.time, p = this.P.position;
    if (this.due >= 0) {
      if (now < this.due) return;
      this.due = -1;
      if (short(h, p.x, p.z)) send(h, p.x, p.z);
      return;
    }
    if (!this.lent.standing || now - this.shouted < 3 || !calls(this.L, this.lent.fought, this.lent.downs, now - this.called) || !short(h, p.x, p.z)) return;
    this.called = now; this.due = now + 2.5;
    this.shout(BACKUP, 0);
    this.S.audio?.play('police_radio', { at: p, volume: 0.7 });
  }

  private step(b: Bout, dt: number) {
    const who = b.who, o = who.pos, p = this.P.position, F = formAt(this.L), now = this.ctx.time;
    const d = this.gap(who) || 1e-3, ux = (p.x - o.x) / d, uz = (p.z - o.z) / d;
    b.t -= dt;
    if (Math.abs(b.px) + Math.abs(b.pz) > 0.05) {
      who.shift(o.x + b.px * dt, o.z + b.pz * dt);
      const f = Math.exp(-dt * 7); b.px *= f; b.pz *= f;
    }
    if (b.phase === 'down') {
      if (b.t > 0) return;
      if (!this.on || d > 4 || Math.hypot(this.P.velocity.x, this.P.velocity.z) > 4) { this.drop(b); return; }
      who.lie(false); who.pose('guard'); b.out = false; this.set(b, 'recover', 1);
      return;
    }
    who.turn(wrapAngle(who.yaw + clamp(wrapAngle(yawFromDir(ux, uz) - who.yaw), -9 * dt, 9 * dt)));
    b.away = d > 3.4 ? b.away + dt : 0;
    switch (b.phase) {
      case 'circle': {
        if (lets(d, b.away) || !this.on) { this.drop(b); return; }
        if (d > 1.5) {
          const v = Math.min(5, 1.5 + (d - 1.5) * 2), s = Math.min(d - 1.3, v * dt);
          who.shift(o.x + ux * s, o.z + uz * s);
          who.pose(v > 2.8 ? 'run' : 'walk', v);
        } else who.pose('guard');
        if (d < 2 && now >= this.next && this.h.wanted.level) {
          this.next = now + F.every * (0.85 + this.rnd() * 0.3);
          who.pose('guard');
          this.act(who, 'guard', F.wind);
          this.S.audio?.play('whistle', { at: o, volume: 0.35, pitch: 1.15 });
          this.set(b, 'wind', F.wind);
        }
        return;
      }
      case 'wind': {
        who.ch.lean?.(0, b.t > F.wind * 0.5 ? -0.8 : 1);
        if (b.t < 0.25 && b.t + dt >= 0.25) this.act(who, 'shove', 0.55);
        if (d > 1.1) { const s = Math.min(d - 1.05, 5 * dt); who.shift(o.x + ux * s, o.z + uz * s); }
        if (b.t > 0) return;
        if (connects(this.gap(who), o.y - p.y, this.P.grounded === false)) { this.shove(who); this.set(b, 'recover', 0.6); }
        else { this.act(who, 'stumble', 0.7); this.set(b, 'recover', 0.9); }
        return;
      }
      case 'reel': case 'recover':
        if (b.t <= 0) { this.set(b, 'circle'); who.pose('guard'); }
        return;
      default: { const never: never = b.phase; void never; }
    }
  }

  private shove(who: Brawler) { if (!scufflesAllowed()) return;
    const h = this.h, p = this.P, k = hurt(this.L, this.ctx.state.health);
    this.taken++;
    h.warnedArrest = true;
    h.arrest = held(h.arrest, this.L, this.taken);
    if (k > 0) p.damage(k, 'police');
    p.character?.impact?.(who.pos, 0.9);
    p.cameraAccent?.({ push: -0.25, nod: 0.03, seconds: 0.35 });
    this.S.audio?.play('punch', { at: p.position, volume: 0.8, pitch: 0.85 });
    this.ctx.input.rumble?.(0.4, 180);
    if (k < 5) void p.perform?.('stagger', 0.6);
    if (h.arrest >= 1) { this.won = true; this.by = who.pos; }
  }

  grip() { if (!scufflesAllowed()) return -1;
    const B = this.lent;
    if (this.P.mode === 'foot' && !this.won && (B.active || B.opening)) mark(this.status, this.ctx.time, B.taken, formAt(this.L).hold, B.opening);
    else unmark(this.status);
    if (this.P.mode === 'foot' && !this.won) {
      if (this.ctx.time < this.regroup && !this.lent.active) { tell(this.status, REGROUP); return 0; }
      if (this.lent.lulled) {
        if (this.lent.opening) tell(this.status, OPENING);
        return this.lent.any ? this.lent.grip() : 0;
      }
      if (this.lent.active) tell(this.status, STEADY);
    }
    if (this.P.mode !== 'foot' || (!this.bouts.length && !this.lent.any && !this.won)) return -1;
    if (this.won) return 1;
    if (this.lent.any) return this.lent.grip();
    const up = this.bouts.filter((b) => b.phase !== 'down').length;
    if (!up) return -1;
    this.h.warnedArrest = true;
    return creep(this.h.arrest, up);
  }

  floor() { if (!scufflesAllowed()) return false;
    const by = this.by;
    this.by = null;
    if (!by) return false;
    const p = this.P;
    const face = yawFromDir(by.x - p.position.x, by.z - p.position.z);
    if (p.perform) void p.perform('down', 4, { hold: true, face }); else p.character?.play('down');
    this.calls.say('pinned');
    this.S.audio?.play('body_fall', { at: p.position, volume: 0.8 });
    return true;
  }

  clear() {
    for (const b of this.bouts.slice()) this.drop(b);
    this.lent.clear(); this.aside.clear(); unmark(this.status); this.regroup = -1;
    this.bouts.length = 0; this.taken = 0; this.temper = -1; this.due = -1; this.joins = 0;
    if (!this.won) this.by = null;
    this.won = false;
  }
}

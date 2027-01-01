import type { Blow, Coming, Level, Result, Went } from '../brawl/api.ts';
import { STYLE_NAMES, profileOf } from '../brawl/profile.ts';
import { BLOWS, repertoire, strikeOf, type Kind } from '../entry-attack/blows.ts';
import { formationOf } from '../entry-tactics/formation.ts';
import { inView } from '../entry-tactics/inview.ts';
import { behind } from '../entry-tactics/pack.ts';
import type { Field, Next, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, wrap, yawOf, type Move } from '../melee/rules.ts';

const SIZE: readonly [number, number, number][] = [[1.4, 0.3, 0.5], [1.15, 0.25, 0.55], [1.07, 0.2, 0.65], [1.0, 0.2, 0.65]];
const STREET: readonly [number, number, number][] = [[1.5, 0.15, 0.8], [1.32, 0.15, 0.7], [1.16, 0.1, 0.85]];
const GRACE = [0.6, 0.6, 0.5, 0.45];
const TOUGH = [0.75, 0.8, 0.88, 0.95];
const NERVE: Record<Level, number> = { easy: 0.4, street: 1, normal: 1, hard: 1.3 };
const NEAR = 7;
const BREATH = 0.4, RESPITE = 1.1;
const STAGGER = 0.6;

type Role = 'plain' | 'punish' | 'join';
interface Seat { f: Foe; last: number; asked: number; role: Role; sent: number; busy: boolean; with: Foe | null; count: number; more: boolean;   went: boolean; turns: number;   due: number;   kept: number;   drawn: boolean; off: number; dart?: boolean }

const mine = (f: Foe) => !!f.mind && !f.body.officer && !f.timid;
function keptBy(f: Foe) {
  const p = f.mind!.profile, style = STYLE_NAMES.find((s) => s === p.style);
  return style ? clamp(p.tier.damage / profileOf(p.level, style).tier.damage, 0.1, 1) : 1;
}

export class GangTurns implements Part {
  private F: Field;
  private seats = new Map<Foe, Seat>();
  private now = 0;
  private n = 0;
  private most = 0;
  private calm = 0;
  private safe = 0;
  private hitAt = -9; private hits = 0;
  private lastBy: Foe | null = null;
  private attacks = 0;
  private joinAt = 0; private punishAt = 0; private swapAt = 0;
  private next: Seat | null = null; private nextBy = 0;
  private mash = 0; private swungAt = -9; private run = 0;
  private fixed: Foe | null = null; private fix = 0;

  constructor(F: Field) { this.F = F; }

  private seat(f: Foe) {
    let s = this.seats.get(f);
    if (!s) this.seats.set(f, (s = { f, last: this.now - 5, asked: -9, role: 'plain', sent: -9, busy: false, with: null, count: 0, more: false, went: false, turns: 0, due: 0, kept: keptBy(f), drawn: false, off: 0 }));
    return s;
  }
  private street = false;
  private get size() { return this.street ? STREET[clamp(this.most - 2, 0, STREET.length - 1)] : SIZE[clamp(this.n - 2, 0, SIZE.length - 1)]; }
  private on(f: Foe) { return this.n >= 2 && mine(f); }
  private nerve(f: Foe) { return NERVE[f.mind!.profile.level] ?? 1; }

  joined(f: Foe) { if (mine(f) && this.seat(f).kept < 0.99 && !f.scripted) this.street = true; }
  ended(f: Foe) {
    if (this.seats.get(f)?.busy) this.calm = Math.max(this.calm, this.now + 0.4);
    this.seats.delete(f);
    if (this.lastBy === f) this.lastBy = null;
    if (this.fixed === f) { this.fixed = null; this.fix = 0; }
    if (this.F.foes.length <= 1) { this.mash = this.hits = this.attacks = this.fix = 0; this.fixed = this.lastBy = null; this.calm = this.safe = this.joinAt = this.punishAt = this.swapAt = 0; this.next = null; this.most = 0; this.street = false; this.hitAt = -9; }
  }

  private opened = 0;
  private get owed() { return this.opened > 0 && this.opened < GRACE[clamp(this.most - 2, 0, GRACE.length - 1)] * (inView(this.F) ? 0.6 : 1); }
  private get open() {
    for (const f of this.F.foes) {
      if (f.arena.owed) return true;
      if (f.up && f.exposed > 0 && f.went !== 'miss') return true;
    }
    return false;
  }
  private active(f: Foe) { return f.attacking || f.closing || !!this.seats.get(f)?.busy; }
  private busy(but?: Foe) {
    let k = 0;
    for (const f of this.F.foes) if (f !== but && this.active(f)) k++;
    return k;
  }
  private free(f: Foe) { return f.state === 'circle' && f.fights && !f.closing && !f.answering && !f.slipping && f.exposed <= 0 && f.dist < 2.55 && !this.seat(f).busy && this.now >= this.seat(f).off; }

  tick(dt: number) {
    this.now += dt;
    let n = 0;
    for (const f of this.F.foes) {
      if (f.body.officer) { n = 0; break; }
      if (mine(f) && !f.passive && f.dist < NEAR) n++;
    }
    this.n = n; this.most = Math.max(this.most, n);
    this.opened = n >= 2 && this.open ? this.opened + dt : 0;
    if (this.now - this.swungAt > 1.2) this.mash = Math.max(0, this.mash - dt * 0.3);
    if (this.now - this.swungAt > 2.5) this.fix = Math.max(0, this.fix - dt * 0.8);
    for (const s of this.seats.values()) {
      const f = s.f;
      if (s.drawn && f.state !== 'windup') this.dropped(s);
      if (s.busy && !f.attacking && !f.closing) {
        s.busy = false; s.with = null; s.role = 'plain';
        this.calm = Math.max(this.calm, this.now + (inView(this.F) ? 0.3 : 0.8) * this.size[1]);
      }
      if (s.due > 0) this.arrive(s);
      else if (!s.busy && s.role !== 'plain' && !f.answering && this.now - s.sent > 0.1) { s.role = 'plain'; s.with = null; }
      if (n >= 2 && f.state === 'circle' && f.wait > 0) f.wait -= dt * (1 + (n - 1) * 0.7);
    }
    const V = n >= 2 ? inView(this.F) : undefined;
    if (V) for (const s of this.seats.values()) {
      const f = s.f;
      if (f.state !== 'circle' || !V.sees(f)) continue;
      if (f.wait > 0 && f.exposed <= 0) f.wait -= dt * 3;
      if (s.busy && f.closing && !f.answering && f.dist < 2.3) { s.dart = true; f.reply(0); }
    }
    if (n >= 3) this.rotate();
    if (n >= 2 && this.F.melee.action === 'hurt') this.safe = Math.max(this.safe, this.now + BREATH);
  }

  private dropped(s: Seat) { s.drawn = false; s.off = this.now + 1.5; s.f.wait = Math.max(s.f.wait, 1); }

  private rotate() {
    const R = formationOf(this.F), t = this.now;
    if (!R || t < this.swapAt) return;
    this.swapAt = t + 0.25;
    let out: Seat | null = null, next: Seat | null = null;
    for (const s of this.seats.values()) {
      const f = s.f;
      if (R.waits(f)) { if (f.state === 'circle' && t >= s.off && (!next || s.turns < next.turns || (s.turns === next.turns && s.last < next.last))) next = s; }
      else if (s.went && R.presses(f) && f.state === 'circle' && !this.active(f) && !f.answering && f.exposed <= 0 && t - s.last > 0.5 && (!out || s.turns > out.turns)) out = s;
    }
    if (out && next && next.last < out.last - 2 && R.call(next.f, out.f)) { this.swapAt = t + 2.5; out.went = next.went = false; this.next = next; this.nextBy = t + 1.6; }
  }

  private arrive(s: Seat) {
    const f = s.f;
    if (this.now > s.due || !f.up || this.n < 2 || f.state === 'stagger') { s.due = 0; s.role = 'plain'; return; }
    if (f.dist < 2.5 && this.free(f) && this.now + 0.7 >= this.safe && !this.F.foes.some((o) => o.attacking)) { s.due = 0; s.sent = this.now; f.reply(0); }
  }

  private score(s: Seat) {
    const f = s.f;
    let v = Math.min(8, this.now - s.last) - f.dist * 0.8;
    if (f === this.lastBy) v -= 4;
    if (inView(this.F)?.favours(f)) v += 6;
    if (behind(f) > 1.9) v -= 1.5;
    if (f === this.fixed && this.fix >= 3) v -= 2;
    return v;
  }

  turn(f: Foe, counter: boolean): boolean | undefined {
    if (f.body.officer || !this.on(f)) return undefined;
    const s = this.seat(f), t = this.now;
    if (s.drawn && f.state !== 'windup') this.dropped(s);
    if (t < s.off) return false;
    if (s.busy) return true;
    if (!counter && s.role !== 'plain') { s.role = 'plain'; s.with = null; }
    const others = this.busy(f);
    if (counter && s.role === 'join') {
      const o = s.with;
      if (!o || others !== 1 || o.incoming < 0.15) { s.role = 'plain'; s.with = null; return false; }
      return this.go(s);
    }
    if (others > 0) {
      if (others > 1) return false;
      let o: Seat | undefined;
      for (const x of this.F.foes) if (x !== f && this.active(x)) o = this.seats.get(x);
      if (!o || o.with) return false;
      if (counter) {
        if ((this.mash < 0.6 && s.role !== 'punish') || !o.f.closing || o.f.attacking || t + 0.7 < this.safe || (s.role !== 'punish' && this.owed)) return false;
        o.with = f; s.with = o.f;
        return this.go(s);
      }
      if (o.f.state !== 'strike' || o.more) return false;
    } else if (counter) return t + 0.7 < this.safe || (s.role !== 'punish' && this.owed) ? false : this.go(s);
    s.asked = t;
    for (const o of this.seats.values()) if (o !== s && o.due > 0) return false;
    if (this.next && this.next !== s && t < this.nextBy && this.next.f.up && this.seats.has(this.next.f)) return false;
    if ((f.sight.action === 'hurt' && this.hits >= 2) || t + 0.9 < this.safe) return false;
    if ((t < this.calm && !others) || this.owed) return false;
    const v = this.score(s);
    for (const o of this.seats.values()) if (o !== s && t - o.asked < 0.15 && o.f.ready && o.f.dist < 3.4 && this.score(o) > v) return false;
    return this.go(s);
  }

  private go(s: Seat) { s.busy = true; s.last = this.now; s.count = 0; s.went = true; s.turns++; s.due = 0; if (this.next === s) this.next = null; this.lastBy = s.f; this.attacks++; return true; }

  rest(f: Foe, rest: number) {
    if (!this.on(f)) return rest;
    const s = this.seat(f);
    if (s.drawn && f.state === 'windup') this.dropped(s);
    const r = rest * this.size[1] * (inView(this.F) ? 0.4 : 1) * (1 - 0.4 * this.mash) / Math.sqrt(this.nerve(f));
    this.calm = Math.max(this.now + r, this.safe - 0.5);
    if (!f.attacking) { s.busy = false; s.with = null; s.role = 'plain'; }
    return r;
  }

  choose(f: Foe, m: Move, counter: boolean, second: boolean): Move {
    if (!this.on(f)) return m;
    const s = this.seat(f), k = strikeOf(m);
    if (!k) return m;
    const hard = k.heavy || k.kind === 'breaker';
    if ((hard && (s.with || behind(f) > 1.6 || this.now - this.hitAt < 2)) || (s.role === 'join' && k.kind === 'counter')) {
      const list = repertoire(f.mind!.profile.style).single.filter((x) => !BLOWS[x].heavy && x !== 'breaker');
      const pick: Kind = list[Math.floor(f.rng() * list.length) % list.length] ?? 'straight';
      return BLOWS[pick];
    }
    if (s.dart) { s.dart = false; if (counter && !second && (k.kind === 'counter' || hard)) { const list = repertoire(f.mind!.profile.style).single.filter((x) => !BLOWS[x].heavy && x !== 'breaker'); return BLOWS[list[Math.floor(f.rng() * list.length) % list.length] ?? 'straight']; } }
    if (s.role === 'punish' && counter && !second && k.heavy) return BLOWS.counter;
    return m;
  }

  lead(f: Foe, m: Move, lead: number) {
    if (!this.on(f)) return lead;
    const s = this.seat(f);
    s.busy = true; s.more = false; s.drawn = true;
    const back = clamp((behind(f) - 1.1) / 1.3, 0, 1);
    let v = lead + back * 0.3;
    if (f.dist > 1.6 && inView(this.F)) v = Math.max(v, 0.5);
    if (back > 0.5) v = Math.max(v, 0.75);
    v = Math.max(v, this.safe - this.now);
    for (const o of this.F.foes) if (o !== f && o.incoming >= 0) v = Math.max(v, o.incoming + Math.max(STAGGER, f.tier.window + 0.25));
    if (s.count === 0 && !s.with) this.pair(s);
    s.count++;
    return Math.max(0.42, v);
  }

  private pair(a: Seat) {
    const f = a.f, k = strikeOf(f.move);
    if (this.attacks < 1 || this.now < this.joinAt || this.now - this.hitAt < 2 || k?.heavy || k?.kind === 'breaker') return;
    if (this.street && this.now - this.swungAt > 1.5 && this.now - this.hitAt < 5) return;
    const V = inView(this.F);
    if (f.rng() > this.size[2] * this.nerve(f) * (1 + clamp(this.mash - 0.3, 0, 1)) * (V ? 1.6 : 1)) return;
    const me = this.F.player.position, yaw = (o: Foe) => yawOf(o.position.x - me.x, o.position.z - me.z);
    let best: Seat | null = null, top = -Infinity;
    for (const s of this.seats.values()) {
      if (s === a || !this.free(s.f) || (V && !V.beside(f, s.f))) continue;
      const apart = Math.abs(wrap(yaw(s.f) - yaw(f)));
      if (apart < (V ? 0.25 : 0.4)) continue;
      const v = this.score(s) - (behind(s.f) > 2.2 ? 2 : 0);
      if (v > top) { top = v; best = s; }
    }
    if (!best) return;
    best.role = 'join'; best.with = f; best.sent = this.now;
    a.with = best.f;
    this.joinAt = this.now + (this.most >= 3 ? 2 : 3.5) * (V ? 0.6 : 1);
    best.f.reply(0.05);
  }

  threw(f: Foe, m: Move, went: Went, again: boolean) {
    if (!this.on(f)) return again;
    const s = this.seat(f);
    s.drawn = false;
    return (s.more = this.follows(s, m, went, again));
  }

  private follows(s: Seat, m: Move, went: Went, again: boolean) {
    const f = s.f, k = strikeOf(m);
    if (went === 'hit') {
      this.hits = this.now - this.hitAt < 3 ? this.hits + 1 : 1;
      this.hitAt = this.now;
      const reel = k?.heavy || k?.kind === 'breaker' || f.sight.stamina < 5 ? 0.9 : 0.45;
      this.safe = this.now + reel + (this.hits >= 2 ? RESPITE : BREATH);
      this.mash *= 0.8; this.fix *= 0.5;
      for (const o of this.seats.values()) if (o !== s && (o.f.incoming >= 0 || o.role !== 'plain')) { o.due = 0; o.drawn = false; o.f.unsettle(); o.role = 'plain'; o.with = null; }
      return again && this.hits < 2 && !s.with;
    }
    if (s.with) return false;
    if (again && this.n >= 4 && s.count >= 2) return false;
    return again;
  }

  private gentle(f: Foe) { return f.mind!.profile.level === 'easy'; }

  hit(f: Foe, m: Move, o: Blow, next: Next): Result {
    if (!this.on(f) || this.street || o.paid || this.gentle(f)) return next(m, o);
    return next({ ...m, damage: m.damage * TOUGH[clamp(this.most - 2, 0, TOUGH.length - 1)] }, o);
  }

  harm(f: Foe, _m: Move, damage: number) {
    if (!this.on(f)) return damage;
    if (inView(this.F) && !this.gentle(f)) damage *= 1.12;
    const s = this.seat(f);
    if (this.street) return (damage * this.size[0]) / s.kept;
    const base = this.gentle(f) ? Math.min(0.8, this.size[0]) : SIZE[clamp(this.most - 2, 0, SIZE.length - 1)][0];
    const cut = base < 1 ? Math.min(1, base / s.kept) : base;
    const k = cut + (Math.max(1.2, cut + 0.1) - cut) * (s.role === 'punish' ? 0.6 : clamp((this.mash - 0.4) / 0.4, 0, 1));
    return damage * k * (s.role === 'join' ? (this.most >= 4 ? 0.8 : 0.7) : 1) * (behind(f) > 1.9 ? 0.9 : 1);
  }

  sees(f: Foe, c: Coming) {
    if (!this.on(f)) return;
    const quick = this.now - this.swungAt < 0.9, earned = c.counter || f.exposed > 0;
    this.run = quick ? this.run + 1 : 1;
    this.swungAt = this.now;
    if (f !== this.fixed) { this.fixed = f; this.fix = 0; }
    this.fix += earned ? 0.5 : 1;
    if (!earned) this.mash = clamp(this.mash + (quick ? (this.run > 2 ? 0.25 : 0.12) : 0) + (this.busy() > 0 ? 0.2 : 0), 0, 1);
    else this.mash = Math.max(0, this.mash - 0.1);

    const fixated = this.fix >= 6, mashing = this.mash >= 0.75;
    if ((!fixated && !mashing) || this.now < this.punishAt || this.busy() > 1 || this.F.foes.some((o) => o.attacking || (o.closing && this.seats.get(o)?.with)) || this.now + 0.7 < this.safe) return;
    if (earned && this.fix < 7) return;
    let best: Seat | null = null, top = -Infinity;
    const V = inView(this.F);
    for (const s of this.seats.values()) {
      if (s.f === f || !this.free(s.f) || (V && !V.sees(s.f))) continue;
      const v = this.score(s) + Math.min(behind(s.f), 1.8);
      if (v > top) { top = v; best = s; }
    }
    const R = formationOf(this.F);
    let far: Seat | null = null;
    if (R && (fixated || !best)) {
      top = -Infinity;
      for (const s of this.seats.values()) {
        if (s.f === f || this.now < s.off || !R.waits(s.f) || s.f.state !== 'circle' || s.f.dist > 5.5) continue;
        const v = this.score(s) + Math.min(behind(s.f), 1.8);
        if (v > top) { top = v; far = s; }
      }
    }
    const who = far ?? best;
    if (!who) return;
    this.punishAt = this.now + 1;
    if (who.f.rng() > (far && fixated ? 0.9 : 0.6) * this.nerve(who.f)) return;
    this.punishAt = this.now + 4;
    this.fix = 0;
    if (far && R!.call(far.f, undefined, f)) { far.role = 'punish'; far.due = this.now + 2.2; this.swapAt = this.now + 2.5; this.next = null; return; }
    if (!best) return;
    best.role = 'punish'; best.sent = this.now;
    best.f.reply(0.05);
  }
}

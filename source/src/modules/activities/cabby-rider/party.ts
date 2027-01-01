import { ownRide } from '../../../core/peaceful-borrow/borrow.ts';
import type { XZ } from '../../../core/data.ts';
import type { Anim, Appearance } from '../../characters/api.ts';
import type { Actor, ActorHit } from '../../pedestrians/api.ts';
import type { CabinSeat, Vehicle } from '../../vehicles/api.ts';
import { meetsCab } from '../bugseat/fare.ts';
import { keepCast, partyLook } from '../cabby-core/gender.ts';
import type { Passengers, RiderCast } from '../cabby-core/parts.ts';
import { carWatched } from '../entry-cast/view.ts';
import { dist } from '../graph.ts';
import type { Contract } from '../missions/gigs.ts';
import type { PackHost } from '../packs.ts';
import type { Offence } from '../play-real/api.ts';
import { enrol, enrolled, letGo } from '../play-real/jobs/enrol.ts';
import { rngFrom } from '../sites.ts';
import { allowed, ridersMayBeHurt } from '../peaceful-cabby/index.ts';
import { call, leaveAll, sendOff, type Exit, type Parting } from './leaving.ts';
import { farewell, manners, parting, tone, type Manners } from './manners.ts';
import { assign, doorOpen, freeSeats, room, taking, waitingSpot, walkTo } from './seats.ts';
import { meeting, posts, type Post } from './spots.ts';
import { after, attempt, clamp, gap, reeling, valid, World, xz } from './world.ts';

const NOTICE = 38, FORGET = 75;
const EARSHOT = 19;
const WALK_LEAST = 5.2, WALK_MOST = 9;
const CLIMB = 2.6;
const STALL = 2.2;

type Phase = 'wait' | 'board' | 'ride' | 'gone';
type Doing = 'stand' | 'come' | 'meet' | 'home' | 'queue' | 'walk' | 'linger' | 'sat' | 'off';
const BOARDING = new Set<Doing>(['queue', 'walk', 'linger', 'sat', 'off']);

interface Member {
  k: number;
  a: Actor;
  look: Appearance;
  post: Post;
  doing: Doing;
  next: number;
  greeted: boolean;
  car?: Vehicle;
  seat?: CabinSeat;
  far: number; graced: boolean;
  t: number; most: number; door: number; tries: number; failed: boolean; order: number;
  mark?: XZ; still: number;
  shaken: boolean;
  waved: boolean;
}

export class Party implements Passengers {
  private w: World;
  private cast: RiderCast;
  private m: Manners;
  private hurry: boolean;
  private at: XZ;
  private yaw: number;
  private size: number;
  private rng: () => number;
  private phase: Phase = 'wait';
  private folk: Member[] = [];
  private car: Vehicle | null = null;
  private asked = false;
  private t = 0;
  private look = 0;
  private last: XZ;
  private exit?: Exit;
  private line?: string;
  private lineAt = -99;
  private clock = 0;
  private refused = false;
  private struckAt = -99;
  private eyes = { x: 0, y: 0, z: 0 };
  private most = WALK_LEAST;
  private paused = false;
  private owed?: { text: string; left: number };

  constructor(host: PackHost, cast: RiderCast, at: XZ, yaw: number) {
    this.w = new World(host); this.cast = keepCast(cast);
    this.at = valid(at) ? [at[0], at[1]] : this.w.here(); this.last = this.at;
    this.yaw = Number.isFinite(yaw) ? yaw : 0;
    const r = cast?.rider;
    this.m = manners(r?.mood); this.hurry = r?.mood === 'hurry';
    const n = Number.isFinite(r?.party) ? r.party : cast?.looks?.length || 1;
    this.size = clamp(Math.round(n), 1, 3);
    this.rng = rngFrom(`cabby-rider:${r?.seed ?? 0}`);
    attempt(() => this.appear(), undefined);
  }

  get position(): XZ {
    if ((this.phase === 'ride' || this.phase === 'board') && this.w.exists(this.car) && (this.phase === 'ride' || !this.folk.length)) return (this.last = xz(this.car));
    const f = (this.phase === 'board' && this.folk.find((q) => (q.doing === 'walk' || q.doing === 'linger') && !q.a.vehicle)) || this.speaker();
    if (f && this.phase !== 'gone') this.last = f.doing === 'come' ? f.post.at : xz(f.a);
    return this.last;
  }
  get aboard() { return this.phase === 'ride'; }


  private expected(): number {
    const v = this.car ?? this.w.car();
    const listed = attempt(() => this.w.S.activities?.cabby?.drive?.state?.()?.car, null);
    const told = listed && listed.seats > 0 && (!v || listed.kind === v.kind) ? listed.seats : Infinity;
    const have = v && this.w.exists(v) ? room(v) : Infinity;
    return Math.max(1, Math.min(told, have));
  }

  private hidden(f: Member) { return (f.a as { hidden?: boolean }).hidden === true; }

  private appear() {
    const P = this.w.S?.pedestrians;
    if (!P?.spawnActor) return;
    const n = Math.min(this.size, this.expected()), spots = posts(this.w, this.at, this.yaw, n);
    let k = 0;
    for (const post of spots) {
      const look = this.lookOf(k);
      const f: Member = { k, a: null!, look, post, doing: 'stand', next: 3 + this.rng() * this.m.every, greeted: false, t: 0, most: 0, door: -1, tries: 0, failed: false, order: 0, far: 0, graced: false, still: 0, shaken: false, waved: false };
      const name = k ? undefined : this.cast?.rider?.name;
      const a = attempt(() => P.spawnActor?.(post.at, post.yaw, {
        appearance: look, gender: look.gender, role: look.role, anim: this.idle(k), indoor: false, greet: false, unseen: true, ...(name ? { name } : {}),
        onHit: (h) => this.hit(f, h), tone: (text) => tone(this.cast?.lines, text),
      }), null);
      if (!a) continue;
      f.a = a;
      k++;
      if (a.state === 'walk') f.doing = 'come';
      this.folk.push(f);
      enrol(this.w.ctx, a, {
        role: 'client', name: name ?? (this.cast?.rider?.name ? `${this.cast.rider.name}’s friend` : undefined), look,
        touchable: () => this.phase === 'wait' || this.phase === 'gone' || f.doing === 'off',
        judge: (o) => this.judge(o),
      });
    }
  }

  private lookOf(k: number): Appearance {
    const l = partyLook(this.cast ?? { rider: { name: '', seed: 1 } as RiderCast['rider'], looks: [] }, k);
    const out = attempt(() => this.w.S.characters?.resolve?.(l, { unpacked: true }), undefined) ?? l;
    if (this.cast?.looks?.[k]) this.cast.looks[k] = out;
    return out;
  }

  private idle(k: number): Anim { return k === 2 ? this.w.anim('phone_call', 'phone') : 'phone'; }

  private settle(f: Member) {
    f.doing = 'stand';
    if (this.car && f.greeted) { f.a.play('idle'); f.a.face(this.car.position); return; }
    f.a.play(this.idle(f.k));
    f.a.face([f.post.at[0] - Math.sin(f.post.yaw) * 4, f.post.at[1] - Math.cos(f.post.yaw) * 4]);
  }


  private hit(f: Member, h: ActorHit) {
    if (this.phase !== 'wait' || !ridersMayBeHurt()) return;
    f.shaken = true;
    if (!h.byPlayer) return;
    this.struckAt = this.clock;
    if (!enrolled(f.a)) this.refuse();
  }

  private judge(o: Offence) {
    if (this.phase !== 'wait' || !o.byPlayer || o.cause === 'shove' || !ridersMayBeHurt()) return false;
    this.struckAt = this.clock;
    if (!o.activity) this.refuse();
    return false;
  }

  private refuse() {
    if (this.refused) return;
    this.refused = true;
    for (const f of this.folk) {
      if (f.doing === 'off' || f.a.state === 'removed') continue;
      f.doing = 'off'; f.order++;
      f.a.lookAt?.(null);
      sendOff(f.a, { run: true, delay: f.k ? 0.3 * f.k : 0 });
    }
  }


  greet(car: Vehicle) {
    if (this.phase !== 'wait' || !this.w.exists(car) || this.refused) return;
    this.asked = true;
    if (car === this.car) {
      for (const f of this.folk) if (f.waved && f.next < this.m.again * 0.6) f.next = Math.min(f.next, f.k * 0.3);
      return;
    }
    attempt(() => this.notice(car), undefined);
  }

  private notice(car: Vehicle) {
    if (this.car === car) return;
    this.car = car;
    this.trim(car);
    this.aim(car);
    for (const f of this.folk) { f.greeted = f.waved = false; f.next = f.k * 0.35; }
  }

  private trim(car: Vehicle) {
    const n = Math.max(1, Math.min(room(car), this.expected()));
    const on = this.folk.filter((f) => f.doing !== 'off');
    for (const f of on.slice(n)) {
      f.doing = 'off'; f.order++;
      if (this.w.seen(f.a.position, 110)) sendOff(f.a); else f.a.remove();
    }
  }

  private aim(car: Vehicle) { this.eyes.x = car.position.x; this.eyes.y = car.position.y + 1.2; this.eyes.z = car.position.z; }

  private wait(dt: number) {
    if (this.refused || !this.folk.length) return;
    if ((this.look -= dt) <= 0) {
      this.look = 0.25;
      const v = this.car && this.w.exists(this.car) ? this.car : this.w.car();
      const d = v ? dist(xz(v), this.at) : Infinity;
      if (this.car && (!this.w.exists(this.car) || d > (this.asked ? FORGET * 1.5 : FORGET))) this.forget();
      else if (!this.car && v && d < NOTICE + Math.min(12, Math.abs(v.speed) * 0.6)) this.notice(v);
    }
    const car = this.car;
    if (car) this.aim(car);
    if (this.owed) {
      const f = this.speaker(), o = this.owed;
      if (!f || (o.left -= dt) <= 0) this.owed = undefined;
      else if (dist(xz(f.a), this.w.here()) < EARSHOT) { this.owed = undefined; call(f.a, o.text); }
    }
    for (const f of this.folk) this.idleOn(f, dt, car);
  }

  private forget() {
    this.car = null; this.asked = false;
    for (const f of this.folk) {
      if (f.doing === 'off') continue;
      f.greeted = f.waved = false; f.next = 4; f.a.lookAt?.(null);
      if (reeling(f.a)) { f.shaken = true; continue; }
      if (f.doing === 'meet' || f.doing === 'stand') this.home(f);
    }
  }

  private home(f: Member) {
    if (dist(xz(f.a), f.post.at) < 1.2) { this.settle(f); return; }
    this.walk(f, 'home', f.post.at, 1.6);
  }

  private walk(f: Member, doing: Doing, to: XZ, speed: number, within = 0.4) {
    const n = ++f.order;
    f.doing = doing; f.t = 0;
    after(f.a.walkTo(to, { speed, within }), (ok) => {
      if (n !== f.order || this.phase !== 'wait' || f.doing !== doing) return;
      if (!ok && doing === 'home') f.post = { at: xz(f.a), yaw: f.post.yaw };
      this.settle(f);
    });
  }

  private idleOn(f: Member, dt: number, car: Vehicle | null) {
    const a = f.a;
    if (f.doing === 'off' || a.state === 'removed') return;
    if (reeling(a)) { f.shaken = true; return; }
    f.t += dt;
    if (f.shaken) {
      f.shaken = false; f.next = 1;
      if (f.doing !== 'come' || a.state === 'idle') { f.order++; this.home(f); }
      return;
    }
    if (f.doing === 'come' && a.state !== 'walk' && a.state !== 'wait') this.settle(f);
    if (this.hidden(f)) return;
    if (f.doing === 'home' && f.t > 12) { f.order++; a.stop(); f.post = { at: xz(f.a), yaw: f.post.yaw }; this.settle(f); }
    f.next -= dt;
    if (!car) {
      if (f.doing === 'stand' && f.next <= 0) {
        f.next = this.m.every * (0.7 + this.rng() * 0.7);
        const g = this.w.anim(this.m.fidget, 'idle');
        if (g !== 'idle' && dist(xz(a), this.w.here()) < 70) a.play(g, this.w.length(g, 2, 2.6));
      }
      return;
    }
    const d = gap(a.position, car.position);
    if (f.doing === 'come') {
      if (!f.greeted && d < 35) {
        f.greeted = true; f.next = 0.5;
        a.lookAt?.(this.eyes, 8);
        if (dist(xz(a), f.post.at) > 5 || this.hurry) this.walk(f, 'home', f.post.at, 3.6);
        else a.play('wave', 1.6);
      }
      return;
    }
    if (f.doing !== 'stand' && f.doing !== 'meet') return;
    if (this.hurry && meetsCab(this.deal, car) && d < 30 && d > 6 && (f.doing === 'stand' ? f.greeted || f.next <= 0 : f.t > 1.5)) {
      f.t = 0;
      const to = meeting(this.w, f.post.at, car, f.k);
      if (to && dist(to, xz(a)) > 3) {
        if (!f.greeted) { f.greeted = true; f.next = 1.5; }
        a.lookAt?.(this.eyes, 8);
        this.walk(f, 'meet', to, 4.2, 0.8);
        return;
      }
    }
    if (f.doing !== 'stand') return;
    if (f.greeted) a.face(car.position);
    if (f.next > 0) return;
    if (!f.greeted) {
      f.greeted = true;
      a.play('idle'); a.face(car.position);
      f.next = 0.35;
      a.lookAt?.(this.eyes, 10);
      return;
    }
    a.lookAt?.(this.eyes, 10);
    const first = !f.waved;
    f.waved = true;
    if (!f.k || first || this.rng() < 0.5) a.play('wave', f.k ? 1.4 : 1.9);
    f.next = this.m.again * (0.8 + this.rng() * 0.5) + f.k;
  }

  private get deal() { return { soul: { rider: this.cast?.rider?.mood } } as unknown as Contract; }


  board(car: Vehicle) {
    if (this.phase === 'gone' || !car) return;
    if ((this.phase === 'board' || this.phase === 'ride') && car === this.car) return;
    if (this.phase !== 'wait') {
      if (!this.w.usable(car)) return;
      for (const f of this.folk) this.callOff(f);
    }
    this.car = car;
    attempt(() => this.trim(car), undefined);
    this.phase = 'board'; this.t = 0; this.most = WALK_LEAST; this.paused = false;
    if (this.owed) { const f = this.speaker(); if (f) call(f.a, this.owed.text); this.owed = undefined; }
    const on = this.folk.filter((f) => f.doing !== 'off' && f.a.state !== 'removed');
    if (!on.length || !this.w.usable(car) || on.some((f) => !f.a.enter)) {
      for (const f of on) this.drop(f);
      this.phase = 'ride';
      return;
    }
    attempt(() => this.setOff(on, car), undefined);
    for (const f of on) if (!BOARDING.has(f.doing)) this.cut(f, car);
    this.check();
  }

  private callOff(f: Member) {
    if (f.doing === 'off') return;
    f.order++;
    if (f.a.vehicle) after(f.a.exit?.({ instant: true }), () => {}); else f.a.stop();
    f.doing = 'stand';
  }

  private far(f: Member, car: Vehicle) { return f.seat && car.cabin ? walkTo(car, f.seat, f.a.position) : gap(f.a.position, car.position); }

  private muster(on: Member[], car: Vehicle) {
    const far = on.map((f) => this.far(f, car));
    const reach = Math.min(30, Math.max(0, ...far.map((d) => (d > 40 ? 0 : d))));
    this.t = 0;
    this.most = clamp(3.6 + reach / 4 + (on.length - 1) * 0.5, WALK_LEAST, WALK_MOST);
    const rank = on.map((_, i) => i).sort((i, j) => far[j] - far[i]);
    on.forEach((f, i) => {
      Object.assign(f, { car, doing: 'queue', t: 0, door: -1, tries: 0, failed: false, still: 0, graced: false, far: far[i] });
      f.next = on.length > 1 ? rank.indexOf(i) * 0.2 : 0;
    });
  }

  private setOff(on: Member[], car: Vehicle) {
    for (const f of on) { letGo(this.w.ctx, f.a); f.a.lookAt?.(null); f.order++; }
    const from = on.map((f) => (f.doing === 'come' || f.doing === 'home') && dist(xz(f.a), f.post.at) > 12 ? { x: f.post.at[0], z: f.post.at[1] } : f.a.position);
    const seats = assign(this.w, car, from);
    on.forEach((f, i) => { f.seat = seats[i]; });
    this.muster(on, car);
    if (this.w.driverless(car)) { this.pause(car); return; }
    this.start(on, car);
  }

  private start(on: Member[], car: Vehicle) {
    for (const f of on) {
      if (this.hidden(f) || f.far > 40) { this.cut(f, car); continue; }
      if (f.a.state === 'walk') f.a.stop();
      f.a.play('idle');
      if (f.next <= 0) this.go(f, car); else f.a.face(car.position);
    }
  }

  private pause(car: Vehicle) {
    this.paused = true;
    for (const f of this.folk) {
      if ((f.doing !== 'queue' && f.doing !== 'walk') || f.a.vehicle === car) continue;
      const a = f.a, n = ++f.order;
      f.seat = a.cabinSeat ?? f.seat;
      f.doing = 'linger'; f.next = 3 + f.k;
      a.stop(); a.play('idle');
      const spot = attempt(() => waitingSpot(this.w, car, f.seat, a, f.k), null);
      const idle = () => { if (n === f.order && f.doing === 'linger') { a.play('idle'); a.face(this.w.here()); } };
      if (spot && dist(spot, xz(a)) > 1.5) after(a.walkTo(spot, { speed: dist(spot, xz(a)) > 8 ? 3 : 1.6, within: 0.6 }), idle);
      else idle();
    }
  }

  private resume(car: Vehicle) {
    this.paused = false;
    const on = this.folk.filter((f) => f.doing === 'linger');
    for (const f of on) { f.order++; letGo(this.w.ctx, f.a); f.a.stop(); }
    if (!on.length) return;
    const free = freeSeats(car, on[0].a.position), used = new Set<number>();
    for (const f of on) {
      const s = free.find((q) => q.index === f.seat?.index && !used.has(q.index)) ?? free.find((q) => !used.has(q.index) && !on.some((o) => o !== f && o.seat?.index === q.index));
      f.seat = s; if (s) used.add(s.index);
    }
    this.muster(on, car);
    this.start(on, car);
  }

  private linger(f: Member, dt: number) {
    if ((f.next -= dt) > 0 || f.a.state === 'walk') return;
    f.next = 4 + this.rng() * 4;
    f.a.face(this.w.here());
    const g = this.w.anim(f.k ? 'look_around' : this.hurry ? 'check_watch' : 'shrug', 'idle');
    if (g !== 'idle' && this.rng() < 0.6) f.a.play(g, this.w.length(g, 1.5, 2.4));
  }

  private go(f: Member, car: Vehicle) {
    const a = f.a, far = f.far, n = ++f.order;
    f.doing = 'walk'; f.t = 0; f.door = -1; f.failed = false; f.still = 0; f.mark = xz(a);
    const left = Math.max(1.5, this.most - 1 - this.t);
    const run = this.hurry || f.tries > 0 || far > 2.25 * Math.min(3, left);
    const speed = run ? clamp(far / Math.min(2.3, left), this.hurry ? 4.2 : 3.4, 6.3) : clamp((far / 2.2) * this.m.brisk, 1.8, 2.25);
    f.most = clamp(far / speed + 2.2, 3.6, Math.max(2.5, this.most - this.t));

    const p = taking(car.cabin, f.seat, () => ownRide(a, car).enter!(car, { seat: 'passenger', role: 'fare', run: true, speed }));
    after(p, (ok) => {
      if (n !== f.order || f.doing !== 'walk') return;
      if (ok) this.sat(f, car); else f.failed = true;
    });
  }

  private sat(f: Member, car: Vehicle) {
    if (f.doing === 'sat') return;
    f.doing = 'sat'; f.order++;
    if (f.door < 0 && car.doors?.busy === false && f.a.vehicle === car) {
      const s = f.a.cabinSeat;
      if (s) car.cabin?.board?.(s, false, 0.8);
    }
    if (carWatched(this.w.ctx, car) || car === this.w.car()) this.w.sound('car_door', car, f.k ? 0.5 : 0.7);
    this.check();
  }

  private cut(f: Member, car: Vehicle) {
    if (f.doing === 'off' || f.doing === 'sat') return;
    if (f.a.vehicle !== car && this.w.driverless(car)) { f.doing = 'queue'; this.pause(car); return; }
    f.order++;
    attempt(() => {
      letGo(this.w.ctx, f.a);
      const seat = f.a.cabinSeat ?? f.seat;
      after(taking(car.cabin, seat, () => ownRide(f.a, car).enter?.(car, { seat: 'passenger', role: 'fare', instant: true })), () => {});
    }, undefined);
    if (f.a.vehicle === car) this.sat(f, car); else this.drop(f);
  }

  private overdue(f: Member, car: Vehicle, d: number) {
    if (!f.graced && !f.failed && d < 6 && Math.abs(car.speed) < 1.5 && carWatched(this.w.ctx, car)) {
      f.graced = true; f.most = f.t + 1.8;
      return;
    }
    this.cut(f, car);
  }

  private drop(f: Member) {
    if (f.doing === 'off') return;
    f.doing = 'off'; f.order++;
    sendOff(f.a);
  }

  private check() {
    if (this.phase !== 'board' || !this.folk.every((f) => f.doing === 'sat' || f.doing === 'off')) return;
    if (this.paused && this.car && this.w.driverless(this.car)) return;
    this.paused = false; this.phase = 'ride';
  }

  private boarding(dt: number) {
    const car = this.car!;
    if (!this.w.usable(car)) {
      for (const f of this.folk) if (f.doing !== 'sat' || !this.w.exists(car)) this.drop(f);
      this.paused = false; this.check(); return;
    }
    const out = this.w.driverless(car);
    if (out && !this.paused) this.pause(car);
    else if (!out && this.paused) this.resume(car);
    if (!this.paused) this.t += dt;
    const away = this.t > 0.8 && Math.abs(car.speed) > 4;
    for (const f of this.folk) {
      if (f.doing !== 'queue' && f.doing !== 'walk' && f.doing !== 'linger') continue;
      const a = f.a;
      if (a.state === 'removed') { f.doing = 'off'; continue; }
      if (f.doing === 'linger') { this.linger(f, dt); continue; }
      if (f.doing === 'queue') { if ((f.next -= dt) <= 0) this.go(f, car); continue; }
      f.t += dt;
      if (a.vehicle === car) {
        if (f.door < 0) { f.door = f.t; if (!f.k) this.w.sound('car_door_open', car, 0.6); }
        if (f.t - f.door > CLIMB) this.cut(f, car);
        continue;
      }
      if (this.paused) { this.pause(car); continue; }
      if (away) { this.cut(f, car); continue; }
      const s = a.cabinSeat ?? f.seat, d = s && car.cabin ? gap(a.position, car.cabin.doorAt(s)) : gap(a.position, car.position);
      if (!f.mark || dist(f.mark, xz(a)) > 0.6) { f.mark = xz(a); f.still = 0; } else f.still += dt;
      const stuck = f.still > STALL && d > 2.5;
      if (f.failed || stuck) {
        if (f.tries++ < 1 && this.t < this.most - 2.4 && d < 30) { this.retry(f, car); continue; }
        this.overdue(f, car, d);
        continue;
      }
      if (f.t > f.most || (!f.graced && this.t > this.most)) this.overdue(f, car, d);
    }
    this.check();
  }

  private retry(f: Member, car: Vehicle) {
    const a = f.a, was = a.cabinSeat ?? f.seat;
    f.order++; a.stop();
    const kept = new Set(this.folk.filter((q) => q !== f && q.doing !== 'off' && q.seat).map((q) => (q.a.cabinSeat ?? q.seat)!.index));
    const others = freeSeats(car, a.position).filter((s) => !kept.has(s.index));
    const alt = others.filter((s) => s.index !== was?.index && doorOpen(this.w, car, s)).sort((p, q) => walkTo(car, p, a.position) - walkTo(car, q, a.position))[0];
    f.seat = alt ?? others.find((s) => s.index === was?.index) ?? others[0];
    f.far = this.far(f, car); f.graced = false;
    this.go(f, car);
  }


  private riding() {
    const car = this.car;
    for (const f of this.folk) {
      if (f.doing !== 'sat') continue;
      if (f.a.state === 'removed') { f.doing = 'off'; continue; }
      if (f.a.vehicle === null && f.a.state !== undefined) {
        if (!car || !this.w.usable(car) || gap(f.a.position, car.position) >= 40) this.drop(f);
        else if (!this.w.driverless(car)) { f.doing = 'walk'; this.cut(f, car); }
      }
    }
  }


  leave(to: XZ) {
    if (this.phase === 'gone') return;
    this.last = this.position;
    this.phase = 'gone';
    const recent = this.clock - this.lineAt < 6 ? this.line : undefined;
    const live = attempt(() => this.w.S.activities?.cabby?.drive?.state?.()?.ride, null);
    const mood = parting(this.cast?.lines, recent ?? live?.said, live?.stars);
    const goal = valid(to) ? to : undefined;
    attempt(() => {
      const party: Parting[] = [];
      for (const f of this.folk) {
        if (f.doing === 'off' || f.a.state === 'removed') continue;
        f.order++;
        party.push({ a: f.a, k: f.k, to: goal, gesture: farewell(this.m, mood, f.k), pace: mood === 2 ? Math.max(2, this.m.pace) : this.m.pace, lag: f.k * 0.3 });
      }
      if (party.length) this.exit = leaveAll(this.w, party, goal);
    }, undefined);
    if (!this.exit) for (const f of this.folk) if (f.doing !== 'off') sendOff(f.a);
  }

  dismiss() {
    if (this.phase === 'gone') return;
    this.last = this.position;
    const sore = this.clock - this.struckAt < 10;
    this.phase = 'gone';
    const party: Parting[] = [];
    for (const f of this.folk) {
      if (f.doing === 'off' || f.a.state === 'removed') continue;
      f.order++; f.doing = 'off';
      attempt(() => {
        const a = f.a, near = dist(xz(a), this.w.here()) < 30;
        if (!a.vehicle) a.stop();
        if (!near || reeling(a)) { a.lookAt?.(null); sendOff(a, { run: sore }); return; }
        party.push({ a, k: f.k, gesture: sore ? undefined : f.k ? 'shrug' : 'shake_head', pace: 1.8, run: sore, lag: f.k * 0.3 });
      }, undefined);
    }
    if (party.length) this.exit = attempt(() => leaveAll(this.w, party), undefined);
    if (!this.exit) for (const p of party) sendOff(p.a);
  }


  say(text: string) {
    if (!text || !allowed(text)) return;
    this.line = text; this.lineAt = this.clock;
    attempt(() => {
      if (this.phase === 'gone') { this.exit?.say(text); return; }
      const f = this.speaker();
      if (!f) return;
      if (this.phase === 'wait' && dist(xz(f.a), this.w.here()) >= EARSHOT) this.owed = { text, left: 8 };
      else call(f.a, text);
    }, undefined);
  }

  private speaker() {
    const here = this.folk.filter((q) => q.doing !== 'off' && q.a.state !== 'removed'), g = this.cast?.rider?.gender;
    return here.find((q) => q.k === 0) ?? here.find((q) => q.look.gender === g) ?? here[0];
  }

  tick(dt: number): boolean {
    if (!(dt > 0)) dt = 0;
    this.clock += dt;
    try {
      switch (this.phase) {
        case 'wait': if (dt) this.wait(dt); return false;
        case 'board': this.boarding(dt); return this.phase === 'board';
        case 'ride': this.riding(); return false;
        case 'gone': this.exit?.tick(dt); return !!this.exit?.busy;
        default: { const never: never = this.phase; void never; return false; }
      }
    } catch (e) {
      console.warn('[cabby] riders', e);
      if (this.phase === 'board') { for (const f of this.folk) if (this.car) this.cut(f, this.car); this.phase = 'ride'; }
      return false;
    }
  }
}

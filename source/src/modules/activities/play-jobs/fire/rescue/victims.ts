import * as THREE from 'three/webgpu';
import { watchFireRescue } from '../../../companions/jobs.ts';
import type { XZ } from '../../../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../../../core/geo.ts';
import type { Anim, Recurring } from '../../../../characters/api.ts';
import type { FxEmitter } from '../../../../fx/api.ts';
import { doorSmoke, sharedFire, spotHandle } from '../../../../fx/fire/missions/spots.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist } from '../../../graph.ts';
import { castLook, seedFor, type Look } from '../../../packs/jobs/people.ts';
import { at as xz, local } from '../../../packs/jobs/roads.ts';
import { clamp, toward } from '../../../packs/jobs/rules.ts';
import type { Figure, Shift } from '../../../packs/jobs/shift.ts';
import { inWorld } from '../../../play-world/fire/lean.ts';
import type { Behaviour, Crew, Place, V3 } from '../api.ts';
import { settleCall, settleVictims } from '../people.ts';
import { FREE_AT, type Victim } from '../sim/sim.ts';
import { ALONE, PLEA, THANKS, type Part } from './cast.ts';
import { bulk, groundOf, refuge, type Dressing } from './layout.ts';
import { findPath, gapTo, pathLength, type Block, type Ground } from './path.ts';
import { Seated } from './seat.ts';

const HOLD = 2.5;

export const partOf = (v: { extra?: Record<string, any> }): Part | undefined => v.extra?.rescue;

const JOBS: [RegExp, Partial<Recurring>][] = [
  [/cook|chef|kitchen|baker|barista|server|waiter/i, { outfit: 'staff', age: 'adult', jobs: ['food_service'] }],
  [/professor|dean|lecturer/i, { outfit: 'staff', age: 'adult', jobs: ['professor'] }],
  [/worker|janitor|custodian|mechanic|tech|courier|mover/i, { outfit: 'staff', age: 'adult', jobs: ['worker'] }],
  [/nurse|medic/i, { outfit: 'staff', age: 'adult', jobs: ['nurse'] }],
  [/fan|tailgat/i, { outfit: 'casual', jobs: ['fan'] }],
  [/driver|commuter|neighbo|owner|parent/i, { outfit: 'casual', age: 'adult' }],
];

export function victimLooks(C: Shift<unknown>['S']['characters'] | undefined, all: Victim[], place?: Place): Look[] {
  const troupe = settleVictims(all, place, C, (v) => JOBS.find(([r]) => r.test(v.role ?? ''))?.[1]);
  return troupe.map((who) => castLook(C, who, { seed: seedFor(who.id ?? who.name), outfit: who.outfit ?? 'student', occupation: who.jobs?.[0], backpack: false }, troupe));
}

const carBlock = (v: Vehicle, fear = 0): Block => ({ at: xz(v.position), yaw: v.yaw, hw: v.size.x / 2, hl: v.size.z / 2, fear });

function roofOf(v: Vehicle, z: number) {
  let y = v.size.y * 0.95;
  try {
    v.object.updateMatrixWorld(true);
    const from = v.object.localToWorld(new THREE.Vector3(0, v.size.y + 2, z));
    const hit = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0), 0, v.size.y + 2).intersectObject(v.object, true).find((h) => h.object.visible);
    if (hit) y = v.object.worldToLocal(hit.point.clone()).y;
  } catch {   }
  return clamp(y, v.size.y * 0.6, v.size.y);
}

type Phase = 'wait' | 'exit' | 'run' | 'safe';
interface Move { t: number; len: number; step: (k: number) => void; done: () => void }

class Scene {
  readonly crew: Crew; readonly sh: Shift<unknown>; readonly sim: Crew['sim']; readonly call: Crew['call'];
  readonly people: Person[] = [];
  readonly ground: Ground;
  ended = false;
  stood: Crew['spots'] = [];
  private spoke = -9;
  private n = 0;
  private owed: { who: string; text: string; at: number }[] = [];

  constructor(crew: Crew) {
    this.crew = crew; this.sh = crew.shift as Shift<unknown>; this.sim = crew.sim; this.call = crew.call;
    const sites = this.sh.s.sites;
    this.stood = crew.spots;
    this.ground = groundOf(sites);
  }

  blocks(p: XZ, calm = false): Block[] {
    const out: Block[] = [], seen = new Set<Vehicle>();
    const spots = this.crew.sim === this.sim ? (this.stood = this.crew.spots) : inWorld(this.sh) ? this.stood : [];
    for (const s of spots) {
      const c = this.sim.cells[s.i], fear = c?.lit && !calm ? (c.heat > FREE_AT ? 2.6 : 1.2) : 0;
      if (s.vehicle) {
        if (seen.has(s.vehicle)) { if (fear) out.push({ at: xz(s.src), yaw: 0, hw: 0.5, hl: 0.5, fear }); continue; }
        seen.add(s.vehicle); out.push(carBlock(s.vehicle, fear)); continue;
      }
      const b = s.spec.facade || s.spec.on !== undefined ? null : bulk(s.spec.form);
      if (b) out.push({ at: s.at, yaw: s.spec.yaw, hw: b[0], hl: b[1], fear });
      else if (fear && s.spec.up < 2.5) out.push({ at: s.at, yaw: 0, hw: 0.2, hl: 0.2, fear });
    }
    for (const d of (this.call.recipe.extra?.dressing ?? []) as Dressing[]) { const b = bulk(d.form); if (b) out.push({ at: d.at, yaw: d.yaw, hw: b[0], hl: b[1] }); }
    for (const d of this.call.decor ?? []) { const b = d.form === 'car' ? null : bulk(d.form); if (b) out.push({ at: d.at, yaw: d.yaw, hw: b[0], hl: b[1] }); }
    for (const v of this.sh.S.vehicles?.near?.(p[0], p[1], 28) ?? []) if (!seen.has(v) && v.size.z > 1) out.push(carBlock(v));
    for (const t of this.sh.S.nature?.treesNear?.(p[0], p[1], 20) ?? []) { const r = (t.trunk || 0.25) + 0.05; out.push({ at: [t.x, t.z], yaw: 0, hw: r, hl: r }); }
    for (const q of this.sh.S.world?.propsNear?.(p[0], p[1], 20) ?? []) {
      if (q.kind === 'crossing' || (q.height !== undefined && q.height < 0.4)) continue;
      const r = clamp(q.radius ?? 0.3, 0.15, 1.2); out.push({ at: [q.x, q.z], yaw: 0, hw: r, hl: r });
    }
    return out;
  }

  pick<T>(list: readonly T[]): T { return list[(this.n++ + Math.floor(Math.abs(this.call.stop.center[0]))) % list.length]; }

  say(who: string, text: string, urgent: boolean, last = false) {
    if (this.call.kind === 'finale') { if (last && text) this.owed.push({ who, text, at: this.sh.s.ctx.time }); return; }
    if (this.call.kind !== 'rescue') return;
    if (this.ended || this.sh.closing || !this.sh.s.live) return;
    const now = this.sh.s.ctx.time;
    if (urgent ? now - this.spoke < 2.5 : this.sh.silence < 0.5) return;
    this.spoke = now; this.sh.say(who, text);
  }

  voice() {
    const o = this.owed[0], sh = this.sh;
    if (!o || this.ended || sh.closing || !sh.s.live) return;
    const waited = sh.s.ctx.time - o.at;
    if (waited < 0.8 || (sh.silence < 0.2 && waited < 4)) return;
    this.owed.shift();
    if (sh.silence < -1.5) sh.say(o.who, o.text); else sh.also(o.who, o.text);
  }
}

class Person {
  readonly v: Victim; readonly f: Figure; readonly sc: Scene;
  phase: Phase = 'wait';
  glad = true; quiet = false;
  loose = 0;
  private t = 0; private beat = 0; private move?: Move;
  private seat: Seated | null = null;
  private perch?: { v: Vehicle; z: number; h: number; again: number };
  private home: XZ; private out?: XZ;
  private path: XZ[] = []; private leg = 0; private pace = 0; private top = 4.3; private replan = 0;
  private smoke?: FxEmitter; private haze = 0;
  private stunt = false; private warned = false; private begged = false; private stuck = 0;
  goal: XZ;

  constructor(sc: Scene, v: Victim, f: Figure) {
    this.sc = sc; this.v = v; this.f = f; this.home = [...f.p]; this.goal = v.safe;
    this.beat = 1 + Math.random() * 1.5;
    const spot = v.car !== undefined ? sc.crew.spots[v.car] : undefined;
    if (v.how === 'car') {
      const car = spot?.vehicle ?? this.carNear(1.5);
      this.seat = car ? Seated.take(sc.sh, f, car) : null;
      if (car) {
        car.lights = true;
        if (!this.seat) { f.p = this.home = local(xz(car.position), car.yaw, 0, -(car.size.x / 2 + 0.6)); f.place(); }
      }
    } else if (v.how === 'roof') {
      const car = spot?.vehicle ?? this.carNear(0.5);
      if (car) {
        const dx = v.at[0] - car.position.x, dz = v.at[1] - car.position.z;
        const z = clamp(dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw), -car.size.z * 0.1, car.size.z * 0.3);
        this.perch = { v: car, z, h: roofOf(car, z), again: 3 };
        this.stand();
      } else { f.lift = Math.max(0, v.up ?? 0); f.place(); }
    } else {
      this.out = this.outward();
      if (v.how === 'door' && this.out) this.toDoor();
    }
    if (v.how === 'door') {
      const o = this.out ?? [0, 0], g = sc.sh.s.ground([this.home[0] - o[0] * 0.2, this.home[1] - o[1] * 0.2], 2.6);
      const shared = sharedFire(sc.crew.ctx), smoke = this.smoke = shared ? doorSmoke(shared, g, Math.atan2(-o[0], -o[1])) : spotHandle();
      sc.sh.s.cleanup?.(() => smoke.stop());
      smoke.strength = this.haze = sc.sim.active(v) ? 0.8 : 0;
    }
    if (!this.seat) f.watch(sc.crew.ride);
    f.each = (dt) => this.tick(dt);
  }

  private carNear(r: number) {
    return (this.sc.sh.S.vehicles?.near?.(this.v.at[0], this.v.at[1], 6) ?? []).find((c) => c !== this.sc.crew.ride && c.size.z > 2 && gapTo(carBlock(c), this.v.at) < r);
  }

  private outward(): XZ | undefined {
    const given = this.v.extra?.out as XZ | undefined;
    if (given) return given;
    const fac = this.sc.call.place.facade;
    if (fac) return fac.out;
    for (let i = 0; i < 16; i++) {
      const [x, z] = yawForward((i / 16) * Math.PI * 2);
      if (this.sc.ground.solid([this.home[0] + x * 2.5, this.home[1] + z * 2.5])) return [-x, -z];
    }
    return undefined;
  }

  private toDoor() {
    const { sh, call } = this.sc, b = call.place.facade?.building, o = this.out!;
    let sill: XZ | undefined;
    try {
      const e = b && sh.s.sites.entrances?.(b).find((d) => dist(d.at, this.v.at) < 3);
      const d = e && b ? sh.S.buildings?.doorSill?.(b.id, e) : null;
      if (d && dist(d.at, this.v.at) < 3.5 && d.face[0] * o[0] + d.face[1] * o[1] > 0.7) { sill = d.at; this.out = [d.face[0], d.face[1]]; }
    } catch {   }
    const w = this.out!;
    if (!sill) for (let k = 0.2; k <= 2.6; k += 0.2) { const q: XZ = [this.home[0] - w[0] * k, this.home[1] - w[1] * k]; if (this.sc.ground.solid(q)) { sill = q; break; } }
    if (!sill) return;
    const q: XZ = [sill[0] + w[0] * 0.8, sill[1] + w[1] * 0.8];
    if (this.sc.ground.solid(q)) return;
    this.f.p = this.home = q; this.f.yaw = yawFromDir(w[0], w[1]); this.f.place();
  }

  private stand() {
    const k = this.perch!, f = this.f;
    f.p = local(xz(k.v.position), k.v.yaw, -k.z);
    f.lift = k.v.position.y + k.h - this.sc.sh.s.ground(f.p).y;
    f.place();
  }

  get top3(): V3 {
    if (this.seat && !this.seat.out) { const c = this.seat.v; return { x: c.position.x, y: c.position.y + c.size.y + 1.3, z: c.position.z }; }
    const o = this.f.ch.object.position;
    return { x: o.x, y: o.y + 2.7, z: o.z };
  }

  private get here(): V3 { return this.sc.sh.s.ground(this.f.p, 1.2); }
  private sound(n: string, vol = 0.6) { if (!this.quiet) this.sc.sh.sound(n, vol, this.here); }
  private has(a: Anim) { return !!this.sc.sh.S.characters?.clipInfo?.(a); }
  private len(a: Anim, or: number) { return this.sc.sh.S.characters?.clipInfo?.(a)?.duration || or; }

  private tick(dt: number) {
    const f = this.f;
    if (this.smoke) {
      this.haze = toward(this.haze, this.phase === 'wait' && this.sc.sim.active(this.v) ? 0.8 : 0, dt * 0.7);
      this.smoke.strength = this.haze;
      if (this.haze <= 0 && this.phase !== 'wait') this.hush();
    }
    if (this.phase !== 'wait') this.loose += dt;
    if (this.phase !== 'wait' && (this.sc.sh.closing || this.sc.ended || this.sc.sim.over)) f.callOff();
    this.seat?.tick(dt);
    this.t += dt;
    if (this.move) {
      const m = this.move; m.t += dt;
      m.step(Math.min(1, m.t / m.len));
      if (m.t >= m.len && this.move === m) { this.move = undefined; m.done(); }
      return;
    }
    switch (this.phase) {
      case 'wait': this.wait(dt); return;
      case 'run': this.run(dt); return;
      case 'exit': case 'safe': if (this.phase === 'safe' && f.anim !== 'idle' && (this.beat -= dt) <= 0) this.rest(); return;
      default: { const never: never = this.phase; void never; }
    }
  }

  private go(len: number, step: (k: number) => void, done: () => void) { this.move = { t: 0, len: Math.max(0.01, len), step, done }; }
  private hold(len: number, done: () => void) { this.go(len, () => {}, done); }
  private pose(a: Anim, or: Anim = 'idle') { if (this.f.anim !== a) this.f.play(a, or); }


  private wait(dt: number) {
    const { crew, sim, sh } = this.sc, v = this.v, f = this.f;
    if (v.state !== 'trapped') { this.release(v.state === 'freed'); return; }
    if (this.perch) {
      if ((this.perch.again -= dt) <= 0 && dist(f.p, crew.here) < 60) { this.perch.h = roofOf(this.perch.v, this.perch.z); this.perch.again = 6; }
      this.stand();
    }
    if (!crew.arrived || !sim.active(v)) return;
    const share = v.clock.share, helped = crew.dousing && !!crew.aim && v.blockers.includes(crew.aim.i);
    if (!this.warned && share < 0.35) {
      this.warned = true;
      if (!this.seat) f.act('startle');
    }
    if (!this.begged && crew.dousing && !helped && (this.stuck += dt) > 2.2) {
      this.stuck = 0;
      const first = sim.threats().find((q) => q.what === 'victim' || q.what === 'stakes');
      if (first?.who !== undefined && sim.victims[first.who] === v) { this.begged = true; this.sc.say(v.name, partOf(v)?.plea ?? this.sc.pick(PLEA[v.how] ?? PLEA.cornered), true); }
    }
    if ((this.beat -= dt) > 0) return;
    if (this.seat) {
      this.beat = 3 + Math.random() * 2;
      if (dist(f.p, crew.here) < 45) sh.sound(share < 0.5 ? 'horn_double' : 'horn', 0.45, this.here);
      return;
    }
    const fire = v.blockers.map((b) => crew.spots[b]).find((s) => s && sim.cells[s.i]?.lit);
    if (helped) {
      this.pose('idle'); if (fire) f.face(fire.at); this.beat = 0.8; return;
    }
    const waving = f.anim !== 'wave' && (share > 0.3 || v.how === 'roof');
    if (waving) { this.pose('wave'); f.face(crew.here); this.beat = 1.8 + Math.random(); }
    else {
      this.pose(v.how === 'roof' ? 'shiver' : 'cower', 'cower');
      if (fire && Math.random() < 0.5) f.face(fire.at);
      this.beat = 1.6 + Math.random() * 1.4;
    }
  }


  release(glad: boolean, quiet = false) {
    if (this.phase !== 'wait') return;
    const f = this.f, v = this.v;
    this.phase = 'exit'; this.glad = glad; this.quiet = quiet; this.top = quiet ? 3 : glad ? 4.2 : 5.2;
    f.ch.oneShot?.(null); f.watch(null);
    if (!glad && !quiet) this.sc.say(v.name, partOf(v)?.alone ?? this.sc.pick(ALONE[v.how] ?? ALONE.cornered)[1], true, true);
    if (glad && !quiet && this.sc.call.kind === 'finale') this.sc.say(v.name, partOf(v)?.thanks ?? this.sc.pick(THANKS[v.how] ?? THANKS.cornered), true, true);
    const wild = !glad && !quiet;
    if (this.seat) {
      this.seat.v.lights = false;
      if (wild) this.sound('kick', 0.8);
      this.seat.leave(wild, () => (wild ? this.gesture('stumble', () => this.flee()) : this.flee()));
      return;
    }
    if (v.how === 'roof' && f.lift > 0.3) { this.descend(wild); return; }
    if (v.how === 'door' && this.out) {
      this.sound(wild ? 'door_heavy' : 'door_open', 0.7);
      const to: XZ = [f.p[0] + this.out[0] * 1.1, f.p[1] + this.out[1] * 1.1];
      if (wild) this.sc.sh.burst('smoke', this.here, { count: 8, scale: 1.2, color: '#6a6560' });
      if (!this.sc.ground.solid(to)) { this.stride(to, wild ? 0.4 : 0.6, wild ? 'run' : 'walk', () => this.flee()); return; }
    }
    if (wild) { this.flee(true); return; }
    if (!quiet && f.act('gasp', 0.6)) { this.pose('idle'); this.hold(0.45, () => this.flee()); return; }
    this.flee();
  }

  private gesture(a: Anim, done: () => void) {
    if (!this.has(a)) { done(); return; }
    this.f.play(a); this.hold(Math.min(1.1, this.len(a, 0.8)), done);
  }

  private stride(to: XZ, len: number, a: Anim, done: () => void, arc = 0) {
    const f = this.f, from: XZ = [f.p[0], f.p[1]], y0 = f.yaw, turn = wrapAngle(yawFromDir(to[0] - from[0], to[1] - from[1]) - y0), l0 = f.lift;
    f.anim = a; f.ch.play(a, a === 'walk' || a === 'run' ? dist(from, to) / len : undefined);
    this.go(len, (k) => {
      f.yaw = y0 + turn * Math.min(1, k * 3);
      f.p = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
      f.lift = l0 + arc * 4 * k * (1 - k); f.place();
    }, done);
  }

  private descend(wild: boolean) {
    const f = this.f, k = this.perch, blocks = this.sc.blocks(f.p, wild);
    const open = (q: XZ) => !this.sc.ground.solid(q) && blocks.every((b) => gapTo(b, q) > 0.3);
    let edge: XZ, land: XZ;
    if (k) {
      const c = xz(k.v.position), yaw = k.v.yaw, hw = k.v.size.x / 2, hl = k.v.size.z / 2;
      const opts: [XZ, XZ][] = [
        [local(c, yaw, -hl + 0.35), local(c, yaw, -hl - 1.2)],
        [local(c, yaw, -k.z, hw - 0.3), local(c, yaw, -k.z, hw + 1.2)],
        [local(c, yaw, -k.z, -hw + 0.3), local(c, yaw, -k.z, -hw - 1.2)],
      ];
      const want = (this.v.extra?.land as XZ | undefined) ?? this.v.safe;
      const score = (q: XZ) => dist(q, want) + (open(q) ? 0 : 100) + blocks.reduce((n, b) => n + (b.fear ? Math.max(0, b.fear - gapTo(b, q)) * 4 : 0), 0);
      [edge, land] = opts.sort((a, b) => score(a[1]) - score(b[1]))[0];
    } else {
      const yaw = yawFromDir(this.v.safe[0] - f.p[0], this.v.safe[1] - f.p[1]);
      let best: [XZ, XZ] | undefined;
      for (let d = 1; d <= 10 && !best; d += 0.5) for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
        const q = local(f.p, yaw + a, d);
        if (open(q) && !this.sc.ground.solid(local(f.p, yaw + a, d + 1))) { best = [local(f.p, yaw + a, Math.max(0, d - 0.6)), local(f.p, yaw + a, d + 1.1)]; break; }
      }
      [edge, land] = best ?? [f.p, local(f.p, yaw, 1.5)];
    }
    const hop = () => {
      const from: XZ = [f.p[0], f.p[1]], h = f.lift, len = clamp(0.45 + h * 0.12, 0.5, 1);
      f.yaw = yawFromDir(land[0] - from[0], land[1] - from[1]);
      f.anim = 'jump'; f.ch.play('jump'); this.sound('jump', 0.6);
      let fell = false;
      this.go(len, (t) => {
        f.p = [from[0] + (land[0] - from[0]) * t, from[1] + (land[1] - from[1]) * t];
        f.lift = Math.max(0, h * (1 - t * t) + 0.35 * 4 * t * (1 - t));
        f.ch.air?.(((-2 * h * t) + 1.4 * (1 - 2 * t)) / len, { airtime: len });
        if (!fell && t > 0.55) { fell = true; f.anim = 'fall'; f.ch.play('fall'); }
        f.place();
      }, () => {
        f.lift = 0; f.place(); this.perch = undefined;
        this.sound('land', 0.8);
        this.sc.sh.burst('dust', this.sc.sh.s.ground(f.p, 0.1), { count: wild ? 10 : 5, scale: 0.8 });
        if (wild && this.has('roll')) {
          const on = local(f.p, f.yaw, 1.8);
          if (open(on) && open(local(f.p, f.yaw, 0.9))) { this.stride(on, 0.75, 'roll', () => this.gesture('wobble_forward', () => this.flee())); return; }
        }
        this.gesture(wild ? 'land_hard' : 'jump_land', () => this.flee());
      });
    };
    const d = dist(f.p, edge);
    if (d > 0.2) this.stride(edge, Math.max(0.3, d / 2.2), 'walk', hop); else hop();
  }

  private route(): XZ[] {
    const f = this.f, sites = this.sc.sh.s.sites, blocks = this.sc.blocks(f.p, !this.glad && this.loose < 1);
    const taken = this.sc.people.filter((o) => o !== this && o.phase !== 'wait').map((o) => o.goal);
    let goal = this.goal;
    const bad = dist(f.p, goal) > 18 || this.sc.ground.solid(goal) || blocks.some((b) => gapTo(b, goal) < (b.fear ? 3 : 0.8)) || taken.some((q) => dist(q, goal) < 1.2);
    let way = bad ? null : findPath(f.p, goal, blocks, this.sc.ground);
    if (!way) {
      const alt = refuge(sites, f.p, yawFromDir(goal[0] - f.p[0], goal[1] - f.p[1]), blocks, taken);
      if (alt) { goal = alt; way = findPath(f.p, alt, blocks, this.sc.ground); }
    }
    way ??= findPath(f.p, goal, blocks, this.sc.ground, 12) ?? findPath(f.p, goal, blocks.filter((b) => b.hl > 1.5), this.sc.ground, 12);
    if (!way) { goal = f.p; way = [f.p, f.p]; }
    this.goal = goal;
    return way;
  }

  private flee(stunt = false) {
    this.path = this.route(); this.leg = 1; this.phase = 'run'; this.replan = 1.5;
    if (pathLength(this.path) < 0.4) { this.arrive(); return; }
    if (stunt) {
      this.stunt = this.has('roll');
    }
    this.pace = Math.max(this.pace, 1.5); this.gait();
  }

  private gait() { const a: Anim = this.top > 4.6 ? 'sprint' : 'run'; this.f.anim = a; this.f.ch.play(a, this.top); }

  private run(dt: number) {
    const f = this.f;
    if ((this.replan -= dt) <= 0) {
      this.replan = 1.2;
      const r = carBlock(this.sc.crew.ride), next = this.path[this.leg];
      if (next && [0.3, 0.6, 1].some((k) => gapTo(r, [f.p[0] + (next[0] - f.p[0]) * k, f.p[1] + (next[1] - f.p[1]) * k]) < 0.2)) { this.path = this.route(); this.leg = 1; }
    }
    const left = pathLength([f.p, ...this.path.slice(this.leg)]);
    if (left < 0.15 || this.loose > 16) { this.arrive(); return; }
    this.pace = toward(this.pace, Math.min(this.top, 1.2 + left * 2), (this.pace < this.top ? 8 : 10) * dt);
    if (this.stunt) {
      const g = this.path[this.leg], d = g ? dist(f.p, g) : 0;
      if (d > 2.4 && left > 4) {
        this.stunt = false; this.phase = 'exit';
        this.stride([f.p[0] + ((g[0] - f.p[0]) / d) * 2.2, f.p[1] + ((g[1] - f.p[1]) / d) * 2.2], 0.75, 'roll', () => { this.phase = 'run'; this.pace = 3.5; this.gait(); });
        return;
      }
    }
    let step = this.pace * dt;
    while (step > 0 && this.leg < this.path.length) {
      const g = this.path[this.leg], d = dist(f.p, g);
      if (d > 0.01) f.yaw += clamp(wrapAngle(yawFromDir(g[0] - f.p[0], g[1] - f.p[1]) - f.yaw), -10 * dt, 10 * dt);
      if (d <= step) { f.p = [g[0], g[1]]; step -= d; this.leg++; }
      else { f.p = [f.p[0] + ((g[0] - f.p[0]) / d) * step, f.p[1] + ((g[1] - f.p[1]) / d) * step]; step = 0; }
    }
    f.place();
  }


  private arrive() {
    const f = this.f, ride = this.sc.crew.here;
    this.phase = 'safe'; f.lift = 0; f.face(ride); f.watch(this.sc.crew.ride);
    if (this.quiet) { this.pose('idle'); this.done(); return; }
    if (this.glad) {
      this.sc.say(this.v.name, partOf(this.v)?.thanks ?? this.sc.pick(THANKS[this.v.how] ?? THANKS.cornered), true);
      this.f.play('catch_breath', 'idle');
      this.hold(1.1, () => { f.play(this.sc.pick<Anim>(['cheer_jump', 'cheer_pump', 'cheer']), 'cheer'); this.beat = 3; });
    } else {
      f.play('idle');
      const a = this.sc.pick<Anim>(['check_watch', 'shrug', 'shake_head']);
      this.hold(0.4, () => { f.act(a); this.hold(this.len(a, 1.2), () => { f.play('hands_on_hips', 'idle'); this.beat = 4; }); });
    }
  }

  private rest() {
    const f = this.f;
    if (this.glad && f.anim !== 'clap' && f.anim !== 'wave' && !this.sc.ended) { f.play(this.sc.pick<Anim>(['clap', 'wave']), 'wave'); this.beat = 2.5; return; }
    f.play('idle'); this.done();
  }

  private done() { this.hush(); this.f.each = undefined; }

  flinch() { if (this.phase === 'wait' && !this.seat) this.f.act('flinch'); else if (this.phase === 'safe' && !this.move) this.f.act('startle'); }

  hush() { this.smoke?.stop(); this.smoke = undefined; }

  end() {
    this.hush();
    if (this.phase === 'wait') this.release(true, true);
    if (this.seat && !this.seat.out) this.seat.v.lights = false;
  }
}

export function victims(crew: Crew): Behaviour {
  const sc = new Scene(crew), sim = crew.sim;
  let made = 0;
  const stage = () => {
    if (made >= sim.victims.length) return;
    settleCall(crew.call, sc.sh.S?.characters, sim.victims);
    const looks = victimLooks(sc.sh.S.characters, sim.victims, crew.call.place);
    for (; made < sim.victims.length; made++) {
      const v = sim.victims[made], s = crew.call.stop.center;
      const f = crew.actor(v.at, yawFromDir(s[0] - v.at[0], s[1] - v.at[1]), 'cower', looks[made]);
      if (f) sc.people.push(new Person(sc, v, f));
    }
  };
  stage();
  const end = () => { if (sc.ended) return; sc.ended = true; for (const p of sc.people) p.end(); };
  crew.own(end);
  return {
    arrive() { for (const p of sc.people) if (!p.f.carried) { p.f.face(crew.here); p.f.play('wave'); } },
    tick() { stage(); sc.voice(); },
    on(e) {
      if (e.type === 'freed' || e.type === 'fled') sc.people.find((p) => p.v === sim.victims[e.who])?.release(e.type === 'freed');
      else if (e.type === 'caught' || e.type === 'blown' || e.type === 'burst') for (const p of sc.people) p.flinch();
    },
    busy: () => sc.people.some((p) => (p.phase === 'exit' || p.phase === 'run') && p.loose < HOLD),
    paint() {
      for (const p of sc.people) {
        if (p.phase === 'wait' && sim.active(p.v)) crew.mark(p.v, p.top3, 'cross');
        else if (p.phase === 'safe' && p.glad && p.loose < 7) crew.mark(p, p.top3, 'check');
      }
    },
    end,
  };
}

watchFireRescue(Person.prototype);

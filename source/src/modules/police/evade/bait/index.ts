
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../../core/geo.ts';
import { GROUP } from '../../../../core/physics.ts';
import { crashSmoke } from '../../../fx/fire/others/puffs.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { passOn } from '../../../vehicles/bugdrive/pileup.ts';
import { clamp, dist } from '../../nav.ts';
import { fend, sink } from '../../npolice/contact.ts';
import type { Chase, ChaseMark, Layer, MakeLayer } from '../../pursuit/api.ts';
import type { Cruiser } from '../../tactics/host.ts';
import { ahead, BAIT, clears, course, meeting, off, onset, probe, Trail, type Box, type Field, type Obstacle, type Sample } from './read.ts';

export { BAIT };

export const CREDIT = { parked: 0.22, traffic: 0.25, wall: 0.22, turn: 0.2, spin: 0.15, pair: 0.3 };
export const OUT = [0, 16, 14, 12, 11, 10];
export const COOLDOWN = 14;
const HANDOVER = 0.4;
const RANK = 30, NAME = 'bait';

export type Kind = keyof typeof CREDIT;

const WORDS: Record<Kind, { name: string; lines: string[] }> = {
  parked: { name: 'Baited into a crash', lines: ['I hit a parked car! Where did that come from?', '{She} swerved and I did not. Give me a minute!'] },
  traffic: { name: 'Baited into traffic', lines: ['Collision! {She} led me right into traffic!', 'I am in a pile-up here. Somebody else take it!'] },
  wall: { name: 'Baited into a wall', lines: ['That wall came out of nowhere!', 'I found the wall. My car needs a moment.'] },
  turn: { name: 'Too fast for the turn', lines: ['Took that turn too hot! I am stuck.', 'Missed the corner. Missed it completely.'] },
  spin: { name: 'Spun them out', lines: ['Spun out! Lost {him} on that turn.', 'Too fast for that corner. I am facing the wrong way.'] },
  pair: { name: 'Double pile-up', lines: ['We hit each other! Whose idea was that?', 'Two units down. We, uh, met in the middle.'] },
};

interface Run {
  c: Cruiser; kind: Kind; phase: 'run' | 'fly' | 'out';
  t: number;
  x: number; z: number; v: number;
  target: Vehicle | null;
  ox: number; oz: number;
  mate: Run | null;
  side: number;
  hit: number; fouled: boolean;
  last: number; left: number; paid: boolean;
  mark: ChaseMark;
  steered: number;
}

const slip = (v: Vehicle, k: number) => { (v as { slip?: number }).slip = k; };

export class Bait implements Layer {
  readonly name = NAME;
  readonly runs = new Map<Cruiser, Run>();
  readonly tally = { tried: 0, done: 0, missed: 0, kinds: {} as Record<string, number> };
  private leaving = new Map<Cruiser, { o: Vehicle; t: number; side: number; back: number; tries: number }>();
  private ch: Chase;
  private trail = new Trail();
  private think = 0;
  private ready = 0;
  private shaken = 0;
  private touched = new WeakMap<Vehicle, number>();
  private pace = new WeakMap<Cruiser, number>();
  private said = 0;
  private tail = 0;
  private moved: Sample | null = null;
  private field: Field;
  private y = 0;

  constructor(ch: Chase) {
    this.ch = ch;
    this.field = {
      cars: (x, z, r) => this.cars(x, z, r),
      wall: (x, z, dx, dz, len) => {
        if (len <= 0.1) return null;
        const h = ch.ctx.physics.raycast({ x, y: this.y + 0.9, z }, { x: dx, y: 0, z: dz }, len, GROUP.static);
        if (!h || h.dist < 0.05 || Math.abs(h.normal.y) > 0.5) return null;
        const l = Math.hypot(h.normal.x, h.normal.z) || 1;
        return { d: h.dist, nx: h.normal.x / l, nz: h.normal.z / l };
      },
    };
    ch.ctx.events.on('vehicle:crash', (e) => this.crash(e.vehicle, e.other, e.force));
  }

  reset() {
    for (const r of [...this.runs.values()]) this.end(r);
    this.leaving.clear();
    this.trail.clear(); this.moved = null; this.ready = this.shaken = this.think = 0;
  }

  private get now() { return this.ch.ctx.time; }

  private fair(v: Vehicle) {
    return v.size.x >= 1.4 && v.size.z >= 3 && v.owner !== 'police' && v.owner !== 'activities' && v.owner !== 'transit' && v.kind !== 'bus' && !this.ch.ctx.services.traffic?.driver?.(v);
  }

  private cars(x: number, z: number, r: number): Box[] {
    const S = this.ch.ctx.services, me = S.player.vehicle, out: Box[] = [];
    for (const v of S.vehicles.near(x, z, r)) {
      if (v === me || Math.abs(v.position.y - this.y) > 2.5 || !this.fair(v)) continue;
      const [fx, fz] = yawForward(v.yaw);
      out.push({ x: v.position.x, z: v.position.z, vx: fx * v.speed, vz: fz * v.speed, hw: v.size.x / 2, hl: v.size.z / 2, yaw: v.yaw, ref: v });
    }
    return out;
  }

  private crash(a: Vehicle, b: Vehicle | undefined, force: number) {
    if (!this.ch.level) return;
    const me = this.ch.ctx.services.player.vehicle;
    if (me && (a === me || b === me)) {
      const o = a === me ? b : a;
      if (o) this.touch(o, force);
      if (force > 5 && o?.owner !== 'police') { this.shaken = this.now + 1.5; this.trail.clear(); this.moved = null; }
      return;
    }
    if (!this.runs.size) return;
    for (const r of this.runs.values()) if ((r.c.v === a || r.c.v === b) && r.phase === 'fly') r.hit = Math.max(r.hit, force);
  }

  private touch(v: Vehicle, force = 0) {
    const p = this.ch.ctx.services.player, ox = v.position.x - p.position.x, oz = v.position.z - p.position.z, l = Math.hypot(ox, oz) || 1;
    const sp = Math.hypot(p.velocity.x, p.velocity.z), toward = (p.velocity.x * ox + p.velocity.z * oz) / l;
    const rammed = toward > Math.max(2, sp * 0.35);
    const until = this.now + (rammed ? 3 : force > 6 ? 1.2 : 0.4);
    this.touched.set(v, Math.max(until, this.touched.get(v) ?? 0));
    if (rammed && force > 5) { this.shaken = this.now + 1.5; this.trail.clear(); this.moved = null; }
    if (!rammed && force < 3) return;
    for (const r of this.runs.values()) if (r.c.v === v && r.phase !== 'out') { r.fouled = true; if (r.mate) r.mate.fouled = true; }
  }

  update(dt: number) {
    const ch = this.ch, h = ch.h;
    if (this.runs.size) for (const r of [...this.runs.values()]) if (this.runs.has(r.c)) this.step(r, dt);
    if (this.leaving.size) for (const [c, l] of this.leaving) if ((l.t += dt) > 10 || c.mode !== 'search' || ch.idle || dist(c.d.x, c.d.z, l.o.position.x, l.o.position.z) > 22) this.left(c);
    const v = ch.car;
    if (!v || h.wanted.searching || ch.idle) { if (this.trail.list.length) this.trail.clear(); return; }
    const now = this.now, p = ch.ctx.services.player;
    if (!h.seen && ch.belief.dark > 0.6) { if (this.trail.list.length) this.trail.clear(); return; }
    for (const c of h.cars) {
      if (Math.abs(c.d.x - v.position.x) > 7 || Math.abs(c.d.z - v.position.z) > 7) continue;
      if (sink(c.d.x, c.d.z, c.d.yaw, c.d.hw + 0.2, c.d.hl + 0.2, this.boxOf(v)) > 0) this.touch(c.v);
    }
    if (now < this.shaken || v.speed < 0) return;
    this.trail.add(now, v.position.x, v.position.z, p.velocity.x, p.velocity.z);
    if ((this.think -= dt) > 0) return;
    this.think = 0.1;
    for (const c of h.cars) if (Math.abs(c.d.x - v.position.x) < 60 && Math.abs(c.d.z - v.position.z) < 60) this.pace.set(c, Math.max(c.d.speed, (this.pace.get(c) ?? 0) - 0.5));
    if (now < this.ready || ch.tac.overruns.any || ch.tac.evasion.off >= 0) return;
    if (this.runs.size) for (const r of this.runs.values()) if (r.phase !== 'out') return;
    if (ch.scripted && (ch.opts.locked || !ch.allows('ram'))) return;
    this.y = v.position.y;
    this.look(v);
  }

  private boxOf(v: Vehicle): Box { return { x: v.position.x, z: v.position.z, vx: 0, vz: 0, hw: v.size.x / 2, hl: v.size.z / 2, yaw: v.yaw }; }

  private open(c: Cruiser, least = BAIT.chase) {
    const ch = this.ch, d = c.d;
    if (c.mode !== 'chase' || c.pulling || c.v.kinematic === false || c.v.driver !== 'ai' || !c.v.giveWay || d.shoved || d.speed < least) return false;
    if (this.runs.has(c) || this.now < (this.touched.get(c.v) ?? 0) || Math.abs(c.v.position.y - this.y) > 2.5) return false;
    if (ch.tac.box.has(c)) return false;
    const b = ch.tac.bumper.now;
    return !(b && b.u === c && b.phase === 'back');
  }

  private was(c: Cruiser) { return Math.max(c.d.speed, Math.min(this.pace.get(c) ?? 0, c.d.speed + 6)); }

  private follower(s: Sample, n: Sample) {
    let best: Cruiser | null = null, near = BAIT.close;
    for (const c of this.ch.h.cars) {
      const d = dist(c.d.x, c.d.z, n.x, n.z);
      if (d > near || !this.open(c, BAIT.chase - 3) || this.was(c) < BAIT.chase) continue;
      if (ahead(s, c.d.x, c.d.z) > ahead(s, n.x, n.z) - 3 || Math.abs(off(s, c.d.x, c.d.z)) > 7) continue;
      if (Math.abs(wrapAngle(c.d.yaw - s.yaw)) > 0.4) continue;
      best = c; near = d;
    }
    return best;
  }

  private look(v: Vehicle) {
    const tr = this.trail, n = tr.now;
    if (!n || tr.list.length < 8) return;
    const hw = v.size.x / 2, hl = v.size.z / 2;

    if (this.tail < 6) {
      const f = n.v > BAIT.speed + 2 && this.follower(n, n);
      if (f && (this.tail += 0.1) >= 6) this.ch.teach('bait', 'Tip: swerve late past a truck or wall and the cruiser behind you may not', 4);
    }

    const s = onset(tr);
    if (s && s.v >= BAIT.speed && (Math.abs(wrapAngle(n.yaw - s.yaw)) >= 0.18 || Math.abs(off(s, n.x, n.z)) >= 1) && (!this.moved || n.t - this.moved.t > 2.2)) this.moved = s;
    if (this.moved && n.t - this.moved.t < 2.2 && this.pair(this.moved, n, hw, hl)) return;
    if (s && s.v >= BAIT.speed && Math.abs(off(s, n.x, n.z)) >= BAIT.shift) {
      const c = this.follower(s, n);
      if (c && this.dodge(c, s, n, hw, hl)) return;
    }
    const t = onset(tr, BAIT.turn, BAIT.turnTime);
    if (t && t.v >= BAIT.turnSpeed) {
      const c = this.follower(t, n);
      if (c) this.corner(c, t, n, hw, hl);
    }
  }

  private dodge(c: Cruiser, s: Sample, n: Sample, hw: number, hl: number) {
    const F = this.field, lag = n.t - s.t, reach = s.v * BAIT.late;
    const cars = F.cars(s.x + s.fx * reach * 0.6, s.z + s.fz * reach * 0.6, reach * 0.6 + 30);
    const o = probe(F, cars, s.x, s.z, s.fx, s.fz, s.v, hw * 0.75, hl, BAIT.late, lag);
    if (!o || o.t < lag - 0.3) return false;
    if (!clears(F, o, n, this.trail.rate(), hw * 0.9, hl, Math.max(0.5, o.t - lag + 0.5))) return false;
    const d = c.d, pace = Math.max(this.was(c), Math.min(s.v * 0.95, d.speed + 4));
    const k = course(F, o, s, d.x, d.z, d.yaw, pace, d.hw, d.hl);
    if (!k) return false;
    return this.begin(c, o.kind, o, k.x, k.z, k.v, k.t, n, -Math.sign(off(s, n.x, n.z)));
  }

  private corner(c: Cruiser, s: Sample, n: Sample, hw: number, hl: number) {
    const F = this.field, d = c.d, side = Math.sign(wrapAngle(n.yaw - s.yaw));
    const pace = Math.max(this.was(c), Math.min(s.v * 0.95, d.speed + 4));
    const yaw = d.yaw + side * 0.12, [fx, fz] = yawForward(yaw);
    const past = Math.max(0, ahead(s, n.x, n.z) - ahead(s, d.x, d.z));
    const span = clamp((past + 22) / pace, 0.8, BAIT.run);
    const cars = F.cars(d.x + fx * pace * span * 0.5, d.z + fz * pace * span * 0.5, pace * span * 0.5 + 15);
    const line: Sample = { ...s, x: d.x, z: d.z, fx, fz, yaw };
    const o = probe(F, cars, d.x, d.z, fx, fz, pace, d.hw, d.hl, span);
    if (o && o.t > 0.3 && clears(F, o, n, this.trail.rate(), hw, hl, 1)) {
      const k = course(F, o, line, d.x, d.z, d.yaw, pace, d.hw, d.hl, 0.3);
      if (k && this.begin(c, 'turn', o, k.x, k.z, k.v, k.t, n, side)) return true;
    }
    if (o || s.v < BAIT.spinSpeed) return false;
    const t = clamp(past / pace, 0.3, 1.2);
    return this.begin(c, 'spin', null, d.x + fx * pace * t, d.z + fz * pace * t, pace, t, n, side);
  }

  private pair(s: Sample, n: Sample, hw: number, hl: number) {
    const was = (c: Cruiser) => Math.max(c.d.speed, Math.min(this.pace.get(c) ?? 0, c.d.speed + 8));
    const near = this.ch.h.cars.filter((c) => dist(c.d.x, c.d.z, n.x, n.z) < BAIT.meet && this.open(c, 4) && was(c) >= BAIT.chase);
    if (near.length < 2) return false;
    const mv = (c: Cruiser) => ({ x: c.d.x, z: c.d.z, yaw: c.d.yaw, v: was(c) });
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const a = near[i], b = near[j];
      const m = meeting(mv(a), mv(b), n, (x, z, t) => {
        const al = ahead(s, x, z);
        if (al < -8 || al > s.v * 3 || Math.abs(off(s, x, z)) > 8) return false;
        return this.safe(a, x, z, t, n, hw, hl, null, b) && this.safe(b, x, z, t, n, hw, hl, null, a);
      });
      if (!m) continue;
      if (!this.claim(a)) continue;
      if (!this.claim(b)) { this.ch.free(a, NAME); continue; }
      const A = this.make(a, 'pair', m.x, m.z, m.va, null, 1), B = this.make(b, 'pair', m.x, m.z, m.vb, null, -1);
      A.mate = B; B.mate = A;
      this.tally.tried++;
      return true;
    }
    return false;
  }

  private claim(c: Cruiser) { return this.ch.claim(c, NAME, RANK); }

  private begin(c: Cruiser, kind: Kind, o: Obstacle | null, x: number, z: number, v: number, t: number, n: Sample, side: number) {
    const target = (o?.box?.ref as Vehicle | undefined) ?? null;
    if (!this.safe(c, x, z, t, n, 1, 2.3, target)) return false;
    if (kind === 'spin') {
      const [fx, fz] = yawForward(c.d.yaw);
      if (this.people(x, z, x + fx * 18, z + fz * 18, 6)) return false;
    }
    if (!this.claim(c)) return false;
    this.make(c, kind, x, z, v, target, side || 1);
    this.tally.tried++;
    return true;
  }

  private make(c: Cruiser, kind: Kind, x: number, z: number, v: number, target: Vehicle | null, side: number): Run {
    this.ch.release(c);
    c.cutting = true; c.d.nimble = 1.5;
    const r: Run = {
      c, kind, phase: 'run', t: 0, x, z, v, target, ox: target ? x - target.position.x : 0, oz: target ? z - target.position.z : 0,
      mate: null, side, hit: 0, fouled: false, last: c.d.speed, left: 0, paid: false, steered: this.now,
      mark: { kind: 'wreck', at: [c.d.x, c.d.z], label: 'Wrecked cruiser' },
    };
    this.runs.set(c, r);
    this.ch.ctx.services.audio?.play('screech', { at: c.v.position, volume: 0.6 });
    return r;
  }

  private people(ax: number, az: number, bx: number, bz: number, margin: number) {
    const S = this.ch.ctx.services, l = dist(ax, az, bx, bz), dx = (bx - ax) / (l || 1), dz = (bz - az) / (l || 1);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, R = l / 2 + margin + 8;
    const inWay = (x: number, y: number, z: number, m = margin) => {
      if (Math.abs(y - this.y) > 3) return false;
      const al = (x - ax) * dx + (z - az) * dz;
      if (al < -2 || al > l + 8) return false;
      return Math.abs(-(x - ax) * dz + (z - az) * dx) < (al > l - 4 ? m + 3 : m);
    };
    for (const o of S.pedestrians?.near(mx, mz, R) ?? []) {
      const q = o.position, w = o.velocity;
      if (inWay(q.x, q.y, q.z) || (w && inWay(q.x + w.x, q.y, q.z + w.z))) return true;
    }
    for (const o of this.ch.h.cops) if (inWay(o.position.x, o.position.y, o.position.z)) return true;
    const p = S.player;
    if (!this.ch.car && inWay(p.position.x, p.position.y, p.position.z)) return true;
    for (const v of S.vehicles.near(mx, mz, R)) if (v.size.x < 1.4 && v.driver !== 'none' && inWay(v.position.x, v.position.y, v.position.z, margin + 1)) return true;
    for (const q of S.squirrels?.near?.(mx, mz, R) ?? []) if (!q.onTree && inWay(q.position.x, q.position.y, q.position.z, 2)) return true;
    return false;
  }

  private safe(c: Cruiser, x: number, z: number, t: number, n: Sample, hw: number, hl: number, target: Vehicle | null = null, mate: Cruiser | null = null) {
    const d = c.d, l = dist(d.x, d.z, x, z);
    if (l < 2) return false;
    const dx = (x - d.x) / l, dz = (z - d.z) / l;
    if (this.people(d.x, d.z, x + dx * 3, z + dz * 3, 3.5)) return false;
    if (target === null && this.field.wall(d.x, d.z, dx, dz, l - 1)) return false;
    const yaw = yawFromDir(dx, dz), w = clamp(this.trail.rate(), -1.5, 1.5);
    const others = this.ch.ctx.services.vehicles.near((d.x + x) / 2, (d.z + z) / 2, l / 2 + 8)
      .filter((v) => v !== c.v && v !== target && v !== this.ch.car && v.size.x >= 1.2 && Math.abs(v.position.y - this.y) < 2.5 && !(mate && v === mate.v) && !(target && this.fair(v)));
    let px = n.x, pz = n.z, py = n.yaw;
    const g: Box = { x: 0, z: 0, vx: 0, vz: 0, hw, hl, yaw: 0 };
    for (let k = 0.1; k <= t + 0.05; k += 0.1) {
      py += w * 0.1 * Math.max(0, 1 - k / 0.5);
      const [fx, fz] = yawForward(py);
      px += fx * n.v * 0.1; pz += fz * n.v * 0.1;
      const f = Math.min(1, k / t), cx = d.x + (x - d.x) * f, cz = d.z + (z - d.z) * f;
      g.x = px; g.z = pz; g.yaw = py;
      if (sink(cx, cz, yaw, d.hw + 0.4, d.hl + 0.6, g) > 0) return false;
      for (const o of others) {
        const [ox, oz] = yawForward(o.yaw);
        const b: Box = { x: o.position.x + ox * o.speed * k, z: o.position.z + oz * o.speed * k, vx: 0, vz: 0, hw: o.size.x / 2, hl: o.size.z / 2, yaw: o.yaw };
        if (sink(cx, cz, yaw, d.hw, d.hl, b) > 0) return false;
      }
    }
    return true;
  }

  private loose(c: Cruiser) {
    const v = c.v, d = c.d;
    if (!v.giveWay?.({ by: v, closing: 20, struck: 20, striking: 0, jolt: 16 })) return false;
    v.place(d.x, v.position.y, d.z, d.yaw, d.speed);
    v.setKinematic(false);
    c.cutting = false; d.nimble = 1; slip(v, 0);
    return v.kinematic === false;
  }

  private fly(r: Run) {
    if (r.phase !== 'run') return true;
    if (!this.loose(r.c)) { this.miss(r); return false; }
    r.phase = 'fly'; r.t = 0; r.last = r.c.d.speed;
    passOn(r.c.v, this.now);
    r.c.v.control(0, 0, 0);
    if (r.kind === 'spin') r.c.v.body?.setAngvel({ x: 0, y: r.side * 3.2, z: 0 }, true);
    return true;
  }

  private miss(r: Run) {
    this.tally.missed++;
    this.ready = Math.max(this.ready, this.now + 2);
    const m = r.mate;
    this.end(r);
    if (m && this.runs.has(m.c) && m.phase !== 'out') this.end(m);
  }

  private end(r: Run) {
    const c = r.c;
    this.runs.delete(c);
    this.ch.free(c, NAME);
    c.d.nimble = 1; c.cutting = false; c.repath = 0;
    if (c.v.indicator === 'hazard') c.v.indicator = null;
    if (c.v.kinematic !== false) {
      slip(c.v, 0);
      if (r.phase === 'run') c.d.resume(); else { c.d.setPath([]); c.d.recover(); c.d.steer = 0; }
      if (r.phase === 'out' && r.target && c.mode === 'search' && this.ch.claim(c, NAME, 1)) this.leaving.set(c, { o: r.target, t: 0, side: 0, back: 0, tries: 0 });
    }
  }

  private left(c: Cruiser) { this.leaving.delete(c); this.ch.free(c, NAME); }

  private pass(c: Cruiser, dt: number) {
    const l = this.leaving.get(c), d = c.d, h = this.ch.h, P = d.path;
    if (!l || !P || d.arrived || d.offroad) return false;
    const o = l.o.position, pr = P.project(o.x, o.z, d.s, 40), q = P.at(pr.s), [fx, fz] = yawForward(d.yaw);
    const bodies = h.bodies(c);
    const done = () => { this.left(c); d.resume(); return false; };
    d.s = P.project(d.x, d.z, d.s, 40).s;
    if (d.s > pr.s + l.o.size.z / 2 + d.hl || fx * q.dx + fz * q.dz < -0.3 || l.tries > 3) return done();
    if (bodies.some((b) => (b.stop || b.hl < 1) && dist(b.x, b.z, d.x, d.z) < 15)) return done();
    const lat = (x: number, z: number) => -(x - q.x) * q.dz + (z - q.z) * q.dx, at = lat(o.x, o.z), room = l.o.size.x / 2 + d.hw + 0.7;
    if (!l.side) {
      const g = h.roadGoal(c, 15, 2), lo = g.left ?? -4, hi = g.right ?? 4, nose = lat(d.x + fx * 4, d.z + fz * 4) - at;
      l.side = Math.abs(nose) > 1 ? Math.sign(nose) : hi - at > at - lo ? 1 : -1;
      const to = at + l.side * room;
      if (to > hi + 2 || to < lo - 2) l.side = -l.side;
    }
    const x = d.x, z = d.z, yaw = d.yaw;
    if (l.back > 0) {
      l.back -= dt;
      if (!h.obs.free(x - fx * (d.hl + 1.5), z - fz * (d.hl + 1.5), 1)) { l.back = 0; d.speed = 0; return true; }
      d.steer = l.side * 0.8; d.speed = -3.5; d.halt(dt, 0);
      if (fend(d, x, z, yaw, bodies, dt)) l.back = 0;
      if (l.back <= 0) d.speed = 0;
      return true;
    }
    const a = d.s - pr.s + 6, k = at + l.side * room;
    d.steerAt(dt, q.x + q.dx * a - q.dz * k, q.z + q.dz * a + q.dx * k, 8, 6);
    if (fend(d, x, z, yaw, bodies, dt)) { l.tries++; l.back = 1.4; }
    return true;
  }

  steer(c: Cruiser, dt: number) {
    if (this.leaving.size && this.pass(c, dt)) return true;
    if (!this.runs.size) return false;
    const r = this.runs.get(c);
    if (!r) return false;
    r.steered = this.now;
    const d = c.d;
    if (r.phase === 'out') { d.speed = 0; d.steer = 0; d.stuck = 0; return true; }
    if (r.phase !== 'run') return false;
    if (d.shoved || r.fouled) { this.miss(r); return false; }
    c.cutting = true;
    d.speed = Math.max(d.speed, r.last - 6 * dt);
    if (r.target) {
      const T = r.target, [fx, fz] = yawForward(T.yaw), left = dist(d.x, d.z, T.position.x + r.ox, T.position.z + r.oz);
      const [ux, uz] = yawForward(d.yaw), closing = Math.max(6, d.speed - (fx * ux + fz * uz) * T.speed), t = left / closing;
      r.x = T.position.x + r.ox + fx * T.speed * t; r.z = T.position.z + r.oz + fz * T.speed * t;
    }
    const l = dist(d.x, d.z, r.x, r.z), eta = l / Math.max(5, d.speed);
    const [fx, fz] = yawForward(d.yaw), front = (r.x - d.x) * fx + (r.z - d.z) * fz;
    if (eta < (r.mate ? 0.7 : r.kind === 'spin' ? 0.15 : HANDOVER) || front < 1) {
      if (!this.fly(r)) return false;
      if (r.mate && !this.fly(r.mate)) return false;
      return true;
    }
    d.steerAt(dt, r.x + ((r.x - d.x) / l) * 6, r.z + ((r.z - d.z) / l) * 6, r.v, r.mate ? 14 : 10, 8, 0.6);
    r.last = d.speed;
    slip(c.v, 0.5);
    return true;
  }

  private step(r: Run, dt: number) {
    const ch = this.ch, c = r.c, v = c.v, d = c.d;
    if (!ch.h.cars.includes(c) || v.driver !== 'ai') { this.runs.delete(c); return; }
    r.t += dt;
    if (r.phase === 'fly' && v.health < 25) v.health = 25;
    if (r.phase === 'run') {
      if (ch.idle || c.mode !== 'chase' || r.fouled || r.t > BAIT.run + 0.6 || v.kinematic === false || this.now - r.steered > 0.3) { this.miss(r); return; }
      if (Math.floor(r.t * 10) !== Math.floor((r.t - dt) * 10)) {
        this.y = v.position.y;
        const me = ch.car, [fx, fz] = yawForward(d.yaw);
        if (this.people(d.x, d.z, r.x + fx * 3, r.z + fz * 3, 2.5)) { this.miss(r); return; }
        if (me) {
          const reach = Math.min(dist(d.x, d.z, r.x, r.z), d.speed * 0.35), p = ch.ctx.services.player.velocity, b = this.boxOf(me);
          b.x += p.x * 0.35; b.z += p.z * 0.35;
          if (sink(d.x + fx * reach, d.z + fz * reach, d.yaw, d.hw, d.hl, b) > 0) { this.miss(r); return; }
        }
      }
      return;
    }
    if (r.phase === 'fly') {
      const body = v.body, l = body?.linvel(), sp = l ? Math.hypot(l.x, l.z) : 0;
      if (r.fouled) { this.miss(r); return; }
      const drop = r.last - sp;
      r.last = sp;
      const struck = r.kind === 'spin' ? r.t > 0.5 : r.hit >= 3.5 || (r.t > 0.05 && drop > 5) || (r.mate?.hit ?? 0) >= 3.5 || r.mate?.phase === 'out';
      if (struck) { this.wreck(r); return; }
      if (v.kinematic !== false || r.t > (r.mate ? 1.8 : 1.1)) { this.miss(r); return; }
      if (Math.floor(r.t * 10) !== Math.floor((r.t - dt) * 10)) {
        this.y = v.position.y;
        const [fx, fz] = yawForward(v.yaw);
        if (this.people(v.position.x, v.position.z, v.position.x + fx * 8, v.position.z + fz * 8, 2)) { v.control(0, 0, 1); this.miss(r); return; }
      }
      if (r.mate) {
        const o = r.mate.c.v.position, w = r.mate.c.v.body?.linvel(), k = Math.min(0.8, dist(o.x, o.z, v.position.x, v.position.z) / Math.max(10, sp * 2));
        r.x = o.x + (w?.x ?? 0) * k; r.z = o.z + (w?.z ?? 0) * k;
      } else if (r.target) {
        const T = r.target, [fx, fz] = yawForward(T.yaw), k = Math.min(0.5, dist(T.position.x, T.position.z, v.position.x, v.position.z) / Math.max(10, sp * 1.5));
        r.x = T.position.x + r.ox + fx * T.speed * k; r.z = T.position.z + r.oz + fz * T.speed * k;
      }
      const err = wrapAngle(yawFromDir(r.x - v.position.x, r.z - v.position.z) - v.yaw);
      v.control(r.kind === 'spin' ? 0 : r.mate && sp > r.v + 1 ? 0 : 0.6, r.kind === 'spin' ? r.side : clamp(err * 3, -0.5, 0.5), r.kind === 'spin' ? 0.5 : 0);
      if (r.kind === 'spin' && body && r.t < 0.5) {
        const w = body.angvel();
        body.setAngvel({ x: w.x, y: r.side * 3, z: w.z }, true);
      }
      return;
    }
    if (v.health < 25) v.health = 25;
    r.left -= dt;
    c.sees = false;
    if (c.mode === 'chase') c.age = Math.min(c.age, 3);
    if (ch.busy(c) && v.kinematic !== false) ch.release(c);
    if (v.kinematic === false) v.control(0, r.kind === 'spin' && r.t < 0.8 ? r.side : 0, r.kind === 'spin' && r.t < 0.8 ? 0.3 : 1);
    else {
      d.speed = 0;
      if ((ch.tac.overruns.any || this.now - r.steered > 0.3) && r.left > 0 && (c.mode === 'chase' || c.mode === 'search')) this.loose(c);
    }
    r.mark.at[0] = v.position.x; r.mark.at[1] = v.position.z;
    ch.marks.push(r.mark);
    if (r.t < 2.5 && !ch.h.wanted.searching) ch.help(r.kind === 'pair' ? 'Two cruisers out of the chase!' : 'Cruiser out of the chase!');
    if ((r.left <= 0 || ch.idle) && v.kinematic !== false) this.end(r);
    else if (c.mode !== 'chase' && c.mode !== 'search') this.end(r);
  }

  private wreck(r: Run) {
    const ch = this.ch, c = r.c, v = c.v, S = ch.ctx.services;
    r.phase = 'out'; r.t = 0;
    r.left = (OUT[ch.level] ?? 12) * (ch.scripted ? 0.6 : 1);
    v.health = Math.max(25, Math.min(v.health, 40));
    v.indicator = 'hazard';
    c.sees = false;
    if (r.kind !== 'spin') S.fx?.burst('smoke', { x: v.position.x, y: v.position.y + 1, z: v.position.z }, crashSmoke(8));
    if (r.mate?.paid) { r.paid = true; return; }
    r.paid = true;
    this.tally.done++;
    this.tally.kinds[r.kind] = (this.tally.kinds[r.kind] ?? 0) + 1;
    this.ready = this.now + COOLDOWN * (ch.scripted ? 1.5 : 1);
    this.trail.clear(); this.moved = null;
    const W = WORDS[r.kind], at: XZ = [v.position.x, v.position.z];
    ch.quiet(4);
    ch.credit(W.name, CREDIT[r.kind]);
    ch.ctx.events.emit('police:moment', { kind: 'baited', at, text: W.name });
    ch.radio(W.lines[this.said++ % W.lines.length], c);
    if (ch.tac.evasion.off < 0) ch.teach('baited', 'Gotcha! That cruiser is out of the chase for a while', 3);
  }

  clear(x: number, _y: number, z: number) {
    if (!this.runs.size) return true;
    for (const r of this.runs.values()) if (r.phase === 'out' && Math.abs(r.c.d.x - x) < 0.5 && Math.abs(r.c.d.z - z) < 0.5) return false;
    return true;
  }
}

export const make: MakeLayer = (ch) => new Bait(ch);

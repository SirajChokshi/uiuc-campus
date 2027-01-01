import type { XZ } from '../../../core/data.ts';
import '../../audio/api.ts';
import '../../fx/api.ts';
import type { Vehicle } from '../api.ts';
import { clamp, live, type Bout } from './core.ts';
import { REACH, type Exit, type Scan } from './hold-scan.ts';

const V3 = { x: 0, y: 0, z: 0 };
const wheel = (dir: number, side: number) => -side * dir;

export class Wheel {
  mine = false;
  private fled: { speed: number } | null = null;
  private retaken = 0;
  private barred = false;
  private seed: number;
  private phase = 0; private len = 0; private dir = -1; private side = 0; private gas = 0; private tries = 0;
  private honked = -9; private chirped = -9;
  private hx = 0; private hz = 0; private hyaw = 0; private pace = 0;
  private out = 0; private outDir = 1; private outSide = 0; private stuck = 0; private turns = 0; private spent = 0; private leave = 1; private block: Vehicle | null = null; private span = 2;
  top = 0;
  from: Vehicle | null = null;

  constructor(v: Vehicle) { this.seed = ((v.id ?? 1) * 2654435761) >>> 0 || 7; }
  private rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  take(b: Bout) {
    const v = b.target;
    if (this.mine) return true;
    if (this.barred || v.driver === 'player' || b.seized || v.unoccupied) return false;
    if (!b.opts.onResume) {
      const T = b.ctx.services.traffic, st = T?.driver?.(v);
      if (st ? st.mode !== 'flee' || st.state === 'arrived' || !T.flee : T?.info?.(v)) return false;
      if (b.opts.onSeize) return false;
      this.fled = st ? { speed: clamp(this.top || 16, 12, 30) } : null;
    }
    b.seize();
    if (!b.seized) return false;
    this.mine = true; this.phase = this.len = 0; this.tries = 0; this.dir = -1; this.retaken = 0; this.out = 0;
    return true;
  }

  keep(b: Bout) {
    const v = b.target;
    if (!this.mine) return false;
    if (v.driver === 'player' || !b.seized || b.state === 'spinning') { this.mine = false; this.fled = null; return false; }
    if (v.kinematic || v.driver !== 'ai') {
      if (++this.retaken > 2) { this.barred = true; this.mine = false; this.fled = null; b.resume(); return false; }
      if (b.opts.onSeize) b.opts.onSeize(); else b.ctx.services.traffic?.release(v);
      v.driver = 'ai'; v.setKinematic(false);
    }
    return true;
  }

  give(b: Bout) {
    if (!this.mine) return;
    this.mine = false;
    const fled = this.fled, v = b.target;
    this.fled = null;
    b.resume();
    if (fled && v.driver !== 'player' && v.health > 0) {
      const a = this.from ?? b.foes[0]?.v, at: XZ = [v.position.x + Math.sin(v.yaw) * 20, v.position.z + Math.cos(v.yaw) * 20];
      b.ctx.services.traffic?.flee?.(v, () => { if (a) { at[0] = a.position.x; at[1] = a.position.z; } return at; }, { speed: fled.speed });
    }
  }

  private cue(b: Bout, hard: boolean) {
    if (b.opts.feedback === false) return;
    const S = b.ctx.services, v = b.target, p = v.position;
    if (b.t - this.chirped > 0.9) {
      this.chirped = b.t;
      S.audio?.play(hard ? 'tire_chirp' : 'tire_scrub', { at: p, volume: hard ? 0.5 : 0.35 });
      S.fx?.burst('smoke', { x: p.x - b.me.fx * b.me.hl * 0.6, y: p.y + 0.3, z: p.z - b.me.fz * b.me.hl * 0.6 }, { count: 3, scale: 0.5 });
    }
    if (this.tries === 2 && b.t - this.honked > 6) { this.honked = b.t; v.honk?.(); }
  }

  private pick(S: Scan, dir: number): Exit {
    const i = dir > 0 ? 0 : 3;
    let best = S.exits[i], top = -Infinity;
    for (let k = i; k < i + 3; k++) {
      const e = S.exits[k], s = e.room + (e.side ? 0.4 : 0) + (e.by?.stuff === 'foe' ? -0.3 : 0) + this.rnd() * 0.8;
      if (s > top) { top = s; best = e; }
    }
    return best;
  }

  struggle(b: Bout, S: Scan, dt: number, rolling: boolean) {
    const v = b.target, sp = v.speed, m = b.me;
    if (!this.tries) { this.hx = m.x; this.hz = m.z; this.hyaw = v.yaw; this.pace = Math.max(0, sp);}
    if ((this.phase -= dt) <= 0) {
      this.tries++;
      const f = S.most(1), r = S.most(-1);
      this.dir = rolling ? 1 : this.tries === 1 ? (r > f + 0.5 ? -1 : 1) : -this.dir;
      const e = this.pick(S, this.dir);
      this.side = e.side || (this.rnd() < 0.5 ? -1 : 1);
      this.len = this.phase = rolling ? 0.8 + this.rnd() * 0.6 : 0.45 + this.rnd() * 0.3;
      this.gas = 0.6 + this.rnd() * 0.3;
      if (this.tries > 1 || this.rnd() < 0.5) this.cue(b, this.rnd() < 0.4);
    }
    const swung = Math.atan2(Math.sin(v.yaw - this.hyaw), Math.cos(v.yaw - this.hyaw));
    if (rolling) {
      const lead = S.fore.by, pace = lead ? lead.vx * m.fx + lead.vz * m.fz : sp;
      this.pace = Math.max(0, this.pace - 1.6 * dt);
      const want = Math.max(0, Math.min(this.pace, pace + (S.fore.room - 1) * 0.8)), err = want - sp;
      const l = S.flanks[0].room, r = S.flanks[1].room, open = Math.abs(l - r) > 1 ? (r > l ? 1 : -1) : this.side;
      const aim = this.hyaw - open * 0.04 * Math.sin((this.phase / this.len) * Math.PI), off = Math.atan2(Math.sin(aim - v.yaw), Math.cos(aim - v.yaw));
      v.control(err > 0 ? clamp(0.2 + err * 0.3, 0, 0.8) : 0, clamp(off * 4, -0.5, 0.5), err < -0.3 ? clamp(-err * 0.3, 0, 0.7) : want < 0.5 ? 0.6 : 0);
      return;
    }
    const age = this.len - this.phase, gone = ((m.x - this.hx) * m.fx + (m.z - this.hz) * m.fz) * this.dir;
    let steer = wheel(this.dir, this.side) * 0.9;
    if (Math.abs(swung) > 0.12) steer = -Math.sign(swung) * this.dir * 0.8;
    if (age < 0.1) { v.control(0, steer, 0.7); return; }
    const going = sp * this.dir;
    if (gone > 0.7 || going > 2.2) { v.control(0, steer, 0.8); if (this.phase > 0.15) this.phase = 0.15; return; }
    v.control(this.gas * (1 - 0.3 * b.hold) * this.dir, steer, 0);
    const car = v as Vehicle & { pitchV?: number; rollV?: number; rpm?: number };
    if (typeof car.pitchV === 'number' && typeof car.rollV === 'number') {
      if (age < 0.1 + dt) { car.pitchV += this.dir * 0.5; car.rollV += this.side * 0.4; }
      if (typeof car.rpm === 'number') car.rpm = Math.max(car.rpm, 0.45 + 0.3 * Math.sin(Math.min(1, age / 0.5) * Math.PI));
    }
    const rb = live(v);
    if (rb && Math.abs(sp) < 0.6 && age < 0.35 && !v.handling?.airborne) {
      const k = Math.sin(((age - 0.1) / 0.25) * Math.PI), w = rb.angvel(), u = rb.linvel(), j = k * dt * 14;
      V3.x = u.x + m.fx * this.dir * j; V3.y = u.y; V3.z = u.z + m.fz * this.dir * j;
      rb.setLinvel(V3, true);
      V3.x = w.x; V3.y = w.y + steer * this.dir * k * dt * 8; V3.z = w.z;
      rb.setAngvel(V3, true);
    }
  }

  way(S: Scan, need = 3.5): Exit | null {
    let best: Exit | null = null, top = -Infinity;
    for (const e of S.exits) {
      if (e.room < need) continue;
      const s = e.room + (e.dir > 0 ? 2.5 : 0) + (e.side ? 0 : 0.8);
      if (s > top) { top = s; best = e; }
    }
    return best;
  }

  bolt(b: Bout, S: Scan) {
    const e = this.way(S, 0.8);
    this.out = 0.001; this.stuck = 0; this.turns = 0; this.spent = 0;
    this.outDir = e?.dir ?? 1; this.outSide = e?.side ?? 0;
    const lean = S.exits[2].room - S.exits[1].room + (Math.min(S.flanks[1].room, 5) - Math.min(S.flanks[0].room, 5)) * 0.5;
    this.leave = Math.abs(lean) > 0.5 ? Math.sign(lean) : this.rnd() < 0.5 ? -1 : 1;
    this.block = S.fore.room < 5 ? S.fore.by?.v ?? null : null;
    if (this.block) {
      this.span = S.fore.by!.er;
      const n = S.fore.by!, geo = b.ctx.geo, m = b.me;
      const off = (k: number) => { const d = n.er + m.hw + 1, x = n.x - m.fz * d * k, z = n.z + m.fx * d * k, q = geo?.nearestRoad?.(x, z, 30); return q ? Math.max(0, q.dist - q.road.width / 2) : 0; };
      const score = (k: number) => S.exits[k < 0 ? 1 : 2].room * 0.3 + Math.min(S.flanks[k < 0 ? 0 : 1].room, 5) - off(k) * 2 - n.r * k;
      this.leave = score(1) > score(-1) ? 1 : -1;
    }
    if (e) { this.chirped = -9; this.cue(b, true); }
    return !!e;
  }

  get bolting() { return this.out > 0; }

  flee(b: Bout, S: Scan, dt: number) {
    const v = b.target, m = b.me;
    this.out += dt; this.spent += dt;
    const hx = -Math.sin(this.hyaw), hz = -Math.cos(this.hyaw), swung = Math.atan2(Math.sin(v.yaw - this.hyaw), Math.cos(v.yaw - this.hyaw));
    const o = this.block, ox = o ? o.position.x - m.x : 0, oz = o ? o.position.z - m.z : 0;
    const ahead = ox * hx + oz * hz, beside = (oz * hx - ox * hz) * this.leave;
    const passing = !!o && ahead > -(m.hl + 3) && ahead < 14 && Math.abs(beside) < 6;
    if (this.outDir < 0) {
      const ready = passing ? ahead > m.hl + 4.5 || (S.exits[this.leave < 0 ? 1 : 2].room > 5 && S.fore.room > 2.5) : S.most(1) > 6;
      if (this.out > 0.6 && this.turns < 3 && ready) {
        if (v.speed < -1.2) { v.control(0, 0, 1); return this.spent > 6; }
        this.outDir = 1; this.outSide = 0; this.out = 0.2; this.turns++;
      } else this.outSide = Math.abs(swung) < 0.35 && S.exits[this.leave < 0 ? 5 : 4].room > 2 ? -this.leave : 0;
    }
    let steer: number, room: number;
    if (this.outDir > 0 && o) {
      const wide = ahead > 0 ? clamp((beside + (this.span + m.hw + 0.8)) * 0.22, 0, 0.7) : 0, aim = -this.leave * wide;
      steer = clamp((aim - swung) * 2.5, -1, 1);
      room = S.exits[Math.abs(steer) < 0.4 ? 0 : steer > 0 ? 1 : 2].room;
    } else {
      const i = this.outDir > 0 ? 0 : 3;
      if (this.outDir > 0 && this.outSide && this.out > 0.5 && S.fore.room > 6) this.outSide = 0;
      room = S.exits[i + (this.outSide < 0 ? 1 : this.outSide > 0 ? 2 : 0)].room;
      if (room < 2) {
        const same = [S.exits[i], S.exits[i + 1], S.exits[i + 2]].sort((p, q) => q.room - p.room)[0];
        if (same.room > room + 1.5) { this.outSide = same.side; room = same.room; }
      }
      steer = wheel(this.outDir, this.outSide) * (this.outDir > 0 ? 1 : 0.7);
    }
    if (room < 1.2 && this.turns < 3 && this.out > 0.4) {
      const n = this.way(S, 3);
      if (n && n.dir !== this.outDir) { this.turns++; this.outDir = n.dir; this.outSide = n.side; this.out = 0.01; if (this.turns > 1) this.block = null; }
    }
    this.stuck = Math.abs(v.speed) < 0.8 ? this.stuck + dt : 0;
    const clear = this.outDir > 0 && this.out > 0.8 && v.speed > 5 && S.fore.room > 6 && (!o || (!passing && Math.abs(swung) < 0.25));
    if (this.stuck > 1.3 || this.spent > 6 || clear) { this.out = 0; return true; }
    v.control(this.outDir, steer, 0);
    return false;
  }

  calm() { this.out = 0; this.phase = 0; this.tries = 0; }
}

export class Halt {
  t = 0; done = false;
  step(b: Bout, dt: number) {
    const v = b.target;
    if (this.done) return;
    if (v.driver !== 'ai' || v.kinematic || !b.seized) { if (this.t > 0 || v.driver === 'player') this.done = true; this.t += dt; return; }
    this.t += dt;
    const rb = live(v), m = b.me;
    if (!rb) { v.control(0, 0, 1); if (this.t > 1 || !v.body) this.done = true; return; }
    const u = rb.linvel(), w = rb.angvel(), sp = Math.hypot(u.x, u.z);
    if ((sp < 0.25 && Math.abs(w.y) < 0.1 && this.t > 0.4) || this.t > 6) { v.control(0, 0, 1); this.done = true; return; }
    const spin = Math.abs(w.y);
    v.control(0, 0, spin > 1.5 && this.t < 1 ? 0.45 : clamp(0.45 + this.t * 1.5, 0.45, 0.9));
    if (v.handling?.airborne) return;
    let f = u.x * m.fx + u.z * m.fz, r = u.z * m.fx - u.x * m.fz;
    const cut = (x: number, d: number) => x - clamp(x, -d, d);
    f = cut(f, (sp < 3 ? 5 : this.t > 1.5 ? 4 : 1.5) * dt);
    r = cut(r, 4 * dt);
    V3.x = m.fx * f - m.fz * r; V3.y = u.y; V3.z = m.fz * f + m.fx * r;
    rb.setLinvel(V3, true);
    V3.x = w.x; V3.y = cut(w.y, (this.t < 0.8 ? 1 : 3) * dt); V3.z = w.z;
    rb.setAngvel(V3, true);
  }
}

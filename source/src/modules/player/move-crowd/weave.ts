
import type { V3 } from '../../../core/physics.ts';
import type { Ped } from '../../pedestrians/api.ts';

export const CLEAR = 0.68;
const SQUARE = 0.26;
const GRAZE = 0.38;
const MEET = 0.6;
const SNUG = 0.5;
export const LOOK = 4;
const PATIENCE = 0.8, CHECK = 0.5, AGAIN = 1.5;

const PASS = new Set(['npc', 'sit', 'down']);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

type Vel = { x: number; z: number };
export type Open = (x: number, y: number, z: number, dx: number, dz: number, d: number) => boolean;

interface Passer extends Ped { alive?: boolean; npc?: unknown }

export const passer = (p: Passer, f: V3) => !PASS.has(p.state) && p.alive !== false && Math.abs(p.position.y - f.y) <= 1.2;

function missBy(dx: number, dz: number, vx: number, vz: number, ox: number, oz: number) {
  const sp = Math.hypot(vx, vz) || 1, ux = vx / sp, uz = vz / sp;
  const ahead = dx * ux + dz * uz, off = dz * ux - dx * uz;
  if (ahead <= 0) return Math.hypot(dx, dz);
  const t = ahead / Math.max(sp * 0.5, sp - (ox * ux + oz * uz));
  return Math.abs(off + 0.5 * (oz * ux - ox * uz) * t);
}

export class Weave {
  private open: Open;
  private now = 0;
  private px = 0; private pz = 0;
  private met = new Map<Ped, number>();
  private who: Ped | null = null;
  private side = 0;
  private room = CLEAR;
  private look = 0;
  private drift = 0;
  private dip = 0;
  private check = 0; private loss = 0; private kick = 0; private kx = 0; private kz = 0; private worn = 0;
  private push = 0;
  private held: Ped | null = null;
  private heldSide = 1;
  private flip = 1;
  private last = 0; private lastAt = -9;
  struck: Ped | null = null;
  jolt = 0;

  constructor(open: Open = () => true) { this.open = open; }

  reset() { this.met.clear(); this.who = this.held = null; this.side = this.drift = this.dip = this.check = this.worn = this.push = this.last = 0; }

  step(f: V3, v: Vel, people: readonly Ped[], dt: number) {
    this.struck = null; this.jolt = 0;
    this.now += dt;
    if (Math.hypot(f.x - this.px, f.z - this.pz) > 2) this.reset();
    this.px = f.x; this.pz = f.z;
    this.worn = Math.max(0, this.worn - dt / 2);
    if (this.met.size) for (const [p, t] of this.met) if (this.now - t > AGAIN) this.met.delete(p);
    const sp = Math.hypot(v.x, v.z);
    if (sp < 0.2) { this.who = this.held = null; this.side = this.drift = this.dip = this.check = this.push = 0; return; }
    if (!people.length && !this.drift && !this.dip && !this.check && !this.push) { this.who = this.held = null; return; }
    const ux = v.x / sp, uz = v.z / sp, sx = -uz, sz = ux;

    if (sp > 2.2) this.meet(f, v, people, sp, ux, uz, dt);

    let want = 0, dip = 0;
    if (this.check <= 0 && sp > 0.6) {
      want = this.weave(f, people, sp, ux, uz, dt);
      if (this.who && this.side) dip = sp > 2.4 ? 0.06 : 0;
    } else { this.who = null; this.side = 0; }
    const rate = (Math.abs(want) > Math.abs(this.drift) ? 14 : 10) * dt;
    this.drift += clamp(want - this.drift, -rate, rate);
    this.dip += clamp(dip - this.dip, -0.5 * dt, 0.8 * dt);

    let on = sp * (1 - this.dip), across = this.drift;
    if (this.drift) {
      on = Math.sqrt(Math.max(on * on * 0.85, on * on - across * across * 0.4));
    }
    let vx = ux * on + sx * across, vz = uz * on + sz * across;
    if (this.check > 0) {
      const age = CHECK - this.check, w = Math.min(1, this.check / (CHECK * 0.6), 0.35 + age / 0.08), k = 1 - this.loss * w;
      vx = vx * k + this.kx * this.kick * w; vz = vz * k + this.kz * this.kick * w;
      this.check = Math.max(0, this.check - dt);
    }
    v.x = vx; v.z = vz;
    this.press(f, v, people, ux, uz, dt);
    const now = Math.hypot(v.x, v.z), cap = this.check > 0 || this.push > 0 ? sp : sp * 1.04;
    if (now > cap) { v.x *= cap / now; v.z *= cap / now; }
  }

  slide(f: V3, v: Vel, people: readonly Ped[], dt: number) {
    this.struck = null; this.jolt = 0;
    this.now += dt; this.px = f.x; this.pz = f.z;
    this.who = null; this.side = this.drift = this.dip = this.check = 0;
    const sp = Math.hypot(v.x, v.z);
    if (sp >= 0.2 && people.length) this.press(f, v, people, v.x / sp, v.z / sp, dt);
  }

  private meet(f: V3, v: Vel, people: readonly Ped[], sp: number, ux: number, uz: number, dt: number) {
    const reach = 0.8 + Math.min(sp, 8) * 0.03 - sp * dt;
    for (const p of people) {
      if (this.met.has(p) || !passer(p, f)) continue;
      const dx = p.position.x - f.x, dz = p.position.z - f.z, d = Math.hypot(dx, dz);
      const ahead = dx * ux + dz * uz, off = dz * ux - dx * uz;
      if (d < 1e-3 || ahead <= 0 || d > reach) continue;
      const ox = p.velocity?.x ?? 0, oz = p.velocity?.z ?? 0;
      const bumped = p.reaction === 'bump' || p.state === 'hit';
      if (sp - (ox * ux + oz * uz) < 2 && !bumped) continue;
      const miss = bumped ? Math.abs(off) : missBy(dx, dz, v.x, v.z, ox, oz);
      if (miss >= (p === this.who ? CLEAR : MEET)) continue;
      this.met.set(p, this.now);
      const force = clamp((sp - 2) / 5, 0.15, 1);
      this.struck = p;
      if (miss >= GRAZE || (p === this.who && this.side && miss >= SQUARE)) { this.jolt = 0.15 + 0.15 * force; continue; }
      const sq = clamp((GRAZE - miss) / (GRAZE - 0.2), 0, 1), k = 0.45 + 0.55 * sq;
      this.jolt = (0.4 + 0.5 * force) * (0.6 + 0.4 * sq);
      const s = this.choose(f, p, people, ux, uz, ahead, off);
      this.held = p; this.heldSide = s;
      this.loss = (0.3 + 0.2 * force) * k; this.check = CHECK;
      const back = this.last === -s && this.now - this.lastAt < 0.6;
      if (!back) { this.last = s; this.lastAt = this.now; }
      this.kick = Math.min(sp * 0.4, 2.2) * (1 - this.worn) * k * (back ? 0.3 : 1);
      this.worn = Math.min(1, this.worn + 0.8);
      this.kx = -uz * s; this.kz = ux * s;
      return;
    }
  }

  private choose(f: V3, p: Ped, people: readonly Ped[], ux: number, uz: number, ahead: number, off: number) {
    const first = Math.abs(off) < 0.03 ? (this.flip = -this.flip) : off > 0 ? -1 : 1;
    const a = this.gap(f, p, people, ux, uz, ahead, off, first);
    if (a >= SNUG) return first;
    return this.gap(f, p, people, ux, uz, ahead, off, -first) > a + 0.1 ? -first : first;
  }

  private gap(f: V3, p: Ped, people: readonly Ped[], ux: number, uz: number, ahead: number, off: number, s: number) {
    let gap = CLEAR;
    for (const o of people) {
      if (o === p || o.state === 'down' || Math.abs(o.position.y - f.y) > 1.2) continue;
      const ox = o.position.x - p.position.x, oz = o.position.z - p.position.z;
      const along = ox * ux + oz * uz, across = (oz * ux - ox * uz) * s;
      if (along < -0.6 || along > 1 || across <= 0) continue;
      gap = Math.min(gap, across / 2);
    }
    const need = off * s + gap;
    if (need > 0.02) {
      const back = Math.max(0, ahead - 0.3), x = f.x + ux * back, z = f.z + uz * back;
      if (!this.open(x, f.y, z, -uz * s, ux * s, need)) gap = Math.min(gap, -off * s);
    }
    return gap;
  }

  private weave(f: V3, people: readonly Ped[], sp: number, ux: number, uz: number, dt: number) {
    const horizon = sp > 2.4 ? 0.45 : 1.1;
    let who: Ped | null = null, soon = horizon, fore = 0, lat = 0;
    for (const p of people) {
      if (!passer(p, f) || p.state === 'hit') continue;
      const kept = p === this.who;
      const dx = p.position.x - f.x, dz = p.position.z - f.z, ahead = dx * ux + dz * uz;
      if (ahead <= 0.1) continue;
      const ox = p.velocity?.x ?? 0, oz = p.velocity?.z ?? 0, along = ox * ux + oz * uz, closing = sp - along;
      if (closing < 0.5) continue;
      const t = ahead / closing;
      if (t >= soon && !(kept && t < horizon + 0.2)) continue;
      const cross = oz * ux - ox * uz;
      if (!kept && Math.abs(cross) > 1.6 && Math.abs(cross) > Math.abs(along)) continue;
      const off = dz * ux - dx * uz + clamp(cross, -1.5, 1.5) * Math.min(t, 0.3) * 0.5;
      if (Math.abs(off) >= CLEAR + (kept ? 0.2 : 0)) continue;
      if (!kept && sp > 2.4 && Math.abs(off) < SQUARE) { who = null; soon = t; continue; }
      who = p; soon = t; fore = Math.max(0.3, ahead + along * t); lat = off;
      if (kept) break;
    }
    if (!who) { this.who = null; this.side = 0; return 0; }
    if (who !== this.who) {
      this.who = who; this.look = 0.15;
      this.side = Math.abs(lat) < 0.05 ? 1 : lat > 0 ? -1 : 1;
      this.room = this.gap(f, who, people, ux, uz, fore, lat, this.side);
      if (this.room < 0.4 && sp <= 2.4) {
        const other = this.gap(f, who, people, ux, uz, fore, lat, -this.side);
        if (other > this.room + 0.15) { this.side = -this.side; this.room = other; }
      }
    } else if ((this.look -= dt) <= 0) { this.look = 0.15; this.room = this.gap(f, who, people, ux, uz, fore, lat, this.side); }
    const need = lat * this.side + (sp > 2.4 ? this.room : Math.min(this.room, 0.6));
    if (need <= 0) return 0;
    const back = this.last === -this.side && this.now - this.lastAt < 0.5;
    if (!back) { this.last = this.side; this.lastAt = this.now; }
    const most = Math.min(1.8, sp * (sp > 2.4 ? 0.45 : 0.35)) * (back ? 0.5 : 1);
    return this.side * Math.min(most, need / Math.max(0.18, soon - 0.08));
  }

  private press(f: V3, v: Vel, people: readonly Ped[], ux: number, uz: number, dt: number) {
    const sp = Math.hypot(v.x, v.z), on0 = v.x * ux + v.z * uz;
    let left = false, right = false;
    for (const p of people) {
      if (!passer(p, f)) continue;
      const dx = p.position.x - f.x, dz = p.position.z - f.z;
      if (dx * dx + dz * dz > 1) continue;
      const ahead = dx * ux + dz * uz, off = dz * ux - dx * uz;
      if (ahead < -0.1 || Math.abs(off) > 0.9) continue;
      if (off > 0.1) right = true; else if (off < -0.1) left = true;
    }
    const between = left && right;
    let pressed = false;
    for (const p of people) {
      if (!passer(p, f)) continue;
      const now = Math.hypot(v.x, v.z);
      if (now < 0.2) break;
      const dx = p.position.x - f.x, dz = p.position.z - f.z, d = Math.hypot(dx, dz);
      if (d < 1e-3 || d > 1.2) continue;
      const off = dz * ux - dx * uz, meet = between || p === this.who || Math.abs(off) > GRAZE ? SNUG : MEET;
      const nx = dx / d, nz = dz / d, into = v.x * nx + v.z * nz;
      if (into <= 0 || d - into * dt > meet) continue;
      pressed = true;
      if (this.push > PATIENCE) continue;
      if (this.held !== p) {
        this.held = p;
        this.heldSide = p === this.who && this.side ? this.side : this.choose(f, p, people, ux, uz, dx * ux + dz * uz, off);
      }
      const give = p.state === 'hit' ? 0.3 : 0;
      const cut = Math.max(0, into - Math.max(0, (d - meet) / dt)) * (1 - give);
      const s = between ? (off > 0 ? -1 : 1) : this.heldSide;
      const tx = -nz * s, tz = nx * s, along = v.x * tx + v.z * tz;
      const round = Math.max(0, Math.min(now * 0.85, along + cut) - along);
      v.x += tx * round - nx * cut; v.z += tz * round - nz * cut;
    }
    if (pressed) {
      const on = v.x * ux + v.z * uz, least = on0 * (between ? 0.6 : 0.25);
      if (on < least) { v.x += ux * (least - on); v.z += uz * (least - on); }
      if (between) {
        const across = v.z * ux - v.x * uz, keep = clamp(across, -sp * 0.4, sp * 0.4) - across;
        v.x -= uz * keep; v.z += ux * keep;
      }
    }
    this.push = pressed ? this.push + dt : Math.max(0, this.push - dt * 2);
    if (!pressed && this.push === 0 && this.check === 0) this.held = null;
  }
}

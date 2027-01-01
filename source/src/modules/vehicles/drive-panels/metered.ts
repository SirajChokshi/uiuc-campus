
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import { Dents, type DentBook, type Watch } from '../dents.ts';
import type { Car } from '../vehicle.ts';
import { blowFor, dentAt, FAINTEST, merged, spotDepth, zoneFor, type Place } from './depth.ts';

interface Mark { x: number; z: number; nx: number; nz: number }
interface Foe { v: Vehicle; hw?: number; hl?: number }
interface Bout {
  integrity: number; state?: string; foes: Foe[];
  opts?: { showDamage?: boolean };
  mem: { damage: { mark?: Mark | null; charging?: boolean; by?: Vehicle | null } };
}
export interface MeteredHit { by: Vehicle | null; kind: string; damage?: number; at: { x: number; y: number; z: number } }

interface Spot extends Place {
  took: number;
  base: number;
  cost: number; due: number;
  struck: boolean;
  bank: number; firm: number;
  by: Car | undefined; y: number;
}

const SAME = 0.5, ECHO = 0.9;
const LATELY = 3;
const STEP = 0.04;
const MOST_SPOTS = 8;
const PIT = 0.75;

const clamp = (x: number, m: number) => Math.max(-m, Math.min(m, x));

function boutOf(ctx: Ctx, v: Vehicle): Bout | null {
  const list = (ctx.services as { takedown?: { list?: Map<Vehicle, Bout> } } | undefined)?.takedown?.list;
  const b = list instanceof Map ? list.get(v) : undefined;
  return b && typeof b.integrity === 'number' && Array.isArray(b.foes) && b.mem?.damage ? b : null;
}

class Hunt {
  c: Car; d: Dents; b: Bout;
  seen: number;
  spots: Spot[] = [];
  all = 0;
  hit: MeteredHit | null = null;
  last: Spot | null = null; lastBy: Vehicle | null = null; lastAt = -99; hitAt = -99; weight = 1;
  knock: Place = { x: 0, z: 0, nx: 0, nz: 0, spread: 0 }; knockBy: unknown = null; knockAt = -99;
  readonly before = new Float32Array(8); kept = false;
  constructor(c: Car, d: Dents, b: Bout) { this.c = c; this.d = d; this.b = b; this.seen = b.integrity; }
}

export class Metered {
  private hunts = new Map<object, Hunt>();
  private live: Hunt[] = [];
  private ctx: Ctx; private book: DentBook;
  private tell: Watch['hit'] | null = null;
  private readonly p: Place = { x: 0, z: 0, nx: 0, nz: 0, spread: 0 };

  constructor(ctx: Ctx, book: DentBook) {
    this.ctx = ctx; this.book = book;
    const bus = ctx.events as unknown as { on(name: string, fn: (e: { target?: Vehicle; vehicle?: Vehicle; health?: number }) => void): unknown };
    bus.on('takedown:disabled', (e) => { const H = e.target && this.hunts.get(e.target); if (H) { this.settle(H); this.flush(H, true); } });
    bus.on('vehicle:repaired', (e) => { const H = e.vehicle && this.hunts.get(e.vehicle); if (H && (e.health ?? 100) >= 99.5) this.forget(H); });
  }

  private get now() { return this.ctx.time ?? 0; }

  engage(c: Car) {
    const b = boutOf(this.ctx, c), W = this.book.watch;
    if (!b || !W || b.opts?.showDamage === false || c.trailer) return false;
    if (this.hunts.has(c)) return true;
    if (!this.tell) {
      const tell = (this.tell = W.hit);
      W.hit = (v, d, by, e, amount, cost, x, z, nx, nz, spread) => {
        const H = this.hunts.size ? this.hunts.get(v) : undefined;
        if (H && this.knocked(H, by, x, z, nx, nz, spread)) return;
        tell(v, d, by, e, amount, cost, x, z, nx, nz, spread);
      };
    }
    const d = this.book.entry(c), H = new Hunt(c, d, b);
    Dents.prototype.follow.call(d, c.health, !c.depth);
    this.hunts.set(c, H); this.live.push(H);
    d.hit = (x, z, nx, nz, spread, amount, w, l) => {
      if (this.ownMark(H, x, z, nx, nz, w, l)) return;
      H.before.set(d.zones); H.kept = true;
      Dents.prototype.hit.call(d, x, z, nx, nz, spread, amount, w, l);
    };
    d.follow = (health: number, worn?: boolean) => {
      if (worn === undefined) {
        if (health < c.health - 1e-6 && H.b.integrity < H.seen) return;
        if (H.kept && H.b.integrity < H.seen) this.settle(H);
      } else if (worn && health === c.health && H.b.integrity < H.seen) {
        const W = H.b.mem.damage;
        if (!((H.hit || W.charging) && W.mark && d.owed(health) <= 0)) this.settle(H);
      }
      Dents.prototype.follow.call(d, health, worn);
    };
    return true;
  }

  hit(c: Car, h: MeteredHit) {
    const H = this.hunts.get(c);
    if (!H) return false;
    this.settle(H);
    H.hit = h;
    return true;
  }

  release(c: Car) {
    const H = this.hunts.get(c);
    if (!H) return false;
    this.close(H);
    return true;
  }

  frame() {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const H = this.live[i];
      if (H.c.alive === false || boutOf(this.ctx, H.c) !== H.b) { this.close(H); continue; }
      H.kept = false;
      this.settle(H);
      this.flush(H, false);
    }
  }

  private close(H: Hunt) {
    if (H.c.alive !== false) { this.settle(H); this.flush(H, true); }
    this.hunts.delete(H.c); this.live.splice(this.live.indexOf(H), 1);
    delete (H.d as Partial<Dents>).follow; delete (H.d as Partial<Dents>).hit;
  }

  private forget(H: Hunt) {
    H.spots.length = 0; H.all = 0; H.last = null; H.hit = null; H.lastBy = null;
    H.lastAt = H.hitAt = H.knockAt = -99; H.seen = H.b.integrity;
  }

  private ownMark(H: Hunt, x: number, z: number, nx: number, nz: number, w: number, l: number) {
    const m = H.b.mem.damage.mark;
    if (!m || !(H.hit || H.b.mem.damage.charging)) return false;
    return m.nx === nx && m.nz === nz && Math.abs((m.x * w) / 2 - x) < 1e-6 && Math.abs((m.z * l) / 2 - z) < 1e-6;
  }

  private knocked(H: Hunt, by: unknown, x: number, z: number, nx: number, nz: number, spread: number) {
    const now = this.now, kept = H.kept;
    H.kept = false;
    if (kept && by && by === H.lastBy && now - H.hitAt < ECHO) {
      H.d.zones.set(H.before);
      return true;
    }
    const k = H.knock;
    k.x = x; k.z = z; k.nx = nx; k.nz = nz; k.spread = spread;
    H.knockBy = by ?? null; H.knockAt = now;
    return false;
  }

  private foe(H: Hunt, v: unknown) {
    if (!v) return false;
    const F = H.b.foes;
    for (let i = 0; i < F.length; i++) if (F[i].v === v) return true;
    return false;
  }

  private settle(H: Hunt) {
    const { c, d, b } = H, i = b.integrity, lost = H.seen - i;
    if (lost < 0 || (c.health >= 99.5 && H.spots.length && d.owed(c.health) < 0)) { this.forget(H); return; }
    if (!(lost > 1e-9)) { if (H.hit && !(H.hit.damage! > 0)) H.hit = null; return; }
    H.seen = i;
    const hit = H.hit, W = b.mem.damage, now = this.now;
    H.hit = null;
    const cost = Math.max(0, d.owed(c.health));
    if (c.health >= 99.5) return;
    if (cost <= 0 && c.driver === 'player') return;
    let s: Spot | null = null, by: Vehicle | null = null, struck = false, weight = 1;
    if (hit || W.charging) {
      by = hit ? hit.by : (W.by ?? null);
      const knock = now - H.knockAt < SAME && (hit ? !!by && H.knockBy === by : !this.foe(H, H.knockBy));
      const p = knock ? H.knock : this.placed(c, W.mark, hit);
      if (p) {
        s = this.spot(H, p, knock);
        struck = !knock;
        if (hit) { H.lastBy = by; H.hitAt = now; H.weight = weight = hit.kind === 'pit' ? PIT : 1; s.y = hit.at.y - c.position.y; }
        if (knock) { H.knockAt = -99; if (!hit) by = (H.knockBy as Vehicle | null) ?? null; }
      }
    } else {
      if (H.last && now - H.hitAt < SAME) { s = H.last; by = H.lastBy; weight = H.weight; }
      else {
        const f = this.pressing(H);
        if (f) {
          by = f;
          const L = H.last;
          s = L && L.by === f && now - H.lastAt < LATELY && Math.hypot(L.x - this.p.x, L.z - this.p.z) < 1.6 ? L : this.spot(H, this.p, false);
        }
        else if (H.last && now - H.lastAt < LATELY) { s = H.last; by = s.by ?? null; }
      }
    }
    if (!s) { Dents.prototype.follow.call(d, c.health, !c.depth); return; }
    Dents.prototype.follow.call(d, c.health);
    s.took += lost * weight; s.due += lost; s.bank += lost; s.cost += cost; H.all += lost * weight;
    if (struck) s.struck = true;
    if (by) s.by = by as Car; else if (!hit) s.by = undefined;
    H.last = s; H.lastAt = now;
  }

  private placed(c: Car, m: Mark | null | undefined, hit: MeteredHit | null): Place | null {
    const { w, l } = c.spec, p = this.p;
    if (m && (m.nx || m.nz)) {
      p.x = (m.x * w) / 2; p.z = (m.z * l) / 2; p.nx = m.nx; p.nz = m.nz;
    } else if (hit?.at) {
      const dx = hit.at.x - c.position.x, dz = hit.at.z - c.position.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
      const x = dx * k - dz * s, z = dx * s + dz * k;
      const end = hit.kind === 'rear' || hit.kind === 'headon' || (hit.kind !== 'pit' && hit.kind !== 'side' && hit.kind !== 'tbone' && Math.abs(z) / l >= Math.abs(x) / w);
      if (end) { p.nx = 0; p.nz = hit.kind === 'rear' ? 1 : hit.kind === 'headon' ? -1 : z < 0 ? -1 : 1; p.x = clamp(x, w * 0.4); p.z = (p.nz * l) / 2; }
      else { p.nz = 0; p.nx = x < 0 ? -1 : 1; p.x = (p.nx * w) / 2; p.z = clamp(z, l * 0.42); }
    } else return null;
    p.spread = p.nz ? w * 0.3 : l * 0.18;
    return p;
  }

  private pressing(H: Hunt): Vehicle | null {
    const c = H.c, { w, l } = c.spec, s = Math.sin(c.yaw), k = Math.cos(c.yaw), p = this.p;
    let best: Vehicle | null = null, near = Infinity;
    for (const f of H.b.foes) {
      const o = f.v as Car;
      if (!o?.position || o === c) continue;
      const dx = o.position.x - c.position.x, dz = o.position.z - c.position.z;
      if (dx * dx + dz * dz > 400) continue;
      const x = dx * k - dz * s, z = dx * s + dz * k, ow = f.hw ?? (o.spec?.w ?? 1.8) / 2, ol = f.hl ?? (o.spec?.l ?? 4.5) / 2;
      const gx = Math.abs(x) - w / 2 - ow, gz = Math.abs(z) - l / 2 - ol;
      const end = gz >= gx;
      if (end ? gx > 0.3 || gz > (z > 0 ? 4 : 1) : gx > 1 || gz > 0) continue;
      const gap = Math.max(gx, gz);
      if (gap >= near) continue;
      near = gap; best = o;
      if (end) { p.nx = 0; p.nz = z > 0 ? 1 : -1; p.x = clamp(x, w * 0.4); p.z = (p.nz * l) / 2; p.spread = w * 0.3; }
      else { p.nz = 0; p.nx = x < 0 ? -1 : 1; p.x = (p.nx * w) / 2; p.z = clamp(z, l * 0.42); p.spread = l * 0.18; }
    }
    return best;
  }

  private scars(H: Hunt): (Place & { amount: number })[] | undefined { return H.d.wreck?.own.dents?.list; }

  private spot(H: Hunt, p: Place, knock: boolean): Spot {
    const { l } = H.c.spec, end = Math.abs(p.nz) >= Math.abs(p.nx), reach = end ? Infinity : Math.max(1.2, l * 0.25);
    for (const s of H.spots) {
      if (s.nx * p.nx + s.nz * p.nz < 0.8) continue;
      if ((end ? Math.abs(s.x - p.x) : Math.abs(s.z - p.z)) <= reach) return s;
    }
    if (H.spots.length >= MOST_SPOTS) {
      let least = 0;
      for (let i = 1; i < H.spots.length; i++) if (H.spots[i].took < H.spots[least].took) least = i;
      if (H.last === H.spots[least]) H.last = null;
      H.spots.splice(least, 1);
    }
    const had = dentAt(this.scars(H), p);
    const s: Spot = { x: p.x, z: p.z, nx: p.nx, nz: p.nz, spread: p.spread, took: 0, base: had && !knock ? had.amount : 0, cost: 0, due: 0, struck: false, bank: 0, firm: 0, by: undefined, y: 0.6 };
    H.spots.push(s);
    return s;
  }

  private flush(H: Hunt, all: boolean) {
    for (let i = 0; i < H.spots.length; i++) {
      const s = H.spots[i];
      if (s.due > 0 || s.struck) this.show(H, s, all || H.b.integrity <= 1e-6);
    }
  }

  private show(H: Hunt, s: Spot, all: boolean) {
    const { c, d } = H;
    if (c.health >= 99.5) { s.due = s.cost = 0; s.struck = false; return; }
    const dent = dentAt(this.scars(H), s), had = dent?.amount ?? 0;
    const spent = H.b.integrity <= 1e-6;
    let want = spotDepth(s.took, H.all, s.base);
    if (s.struck) want = Math.max(want, FAINTEST);
    const grow = want - had;
    if (!s.struck && !all && grow < STEP) {
      if (had >= 0.98) { s.due = s.cost = 0; }
      return;
    }
    let a = blowFor(had, want);
    if (want >= 0.6 && s.firm < 3 && (s.bank >= (s.struck ? 0.12 : 0.2) || (spent && s.took > 0.3)) && had < want + 0.02) a = Math.max(a, 0.5);
    else if (s.struck && had < want) a = Math.max(a, 0.16);
    const cost = s.cost;
    s.due = s.cost = 0; s.struck = false;
    if (want < 0.6 || a >= 0.4) { if (a >= 0.45) s.firm++; s.bank = 0; }
    if (a < 0.03) return;
    if (dent) { s.x = dent.x; s.z = dent.z; s.nx = dent.nx; s.nz = dent.nz; }
    const { w, l } = c.spec, sn = Math.sin(c.yaw), k = Math.cos(c.yaw);
    const Z = d.zones, i = Math.abs(s.nz) >= Math.abs(s.nx) ? (s.nz < 0 ? 0 : 2) : s.nx < 0 ? 4 : 6;
    const half = i < 4 ? (s.x < 0 ? 0 : 1) : s.z < 0 ? 0 : 1, deep = merged(had, a);
    const za = Math.min(a, zoneFor(i < 4 ? Math.max(Z[i], Z[i + 1]) : Z[i + half], deep));
    if (za > 0.01) Dents.prototype.hit.call(d, s.x, s.z, s.nx, s.nz, Math.max(0.15, s.spread), za, w, l);
    const at = { force: 4 + 40 * a * a, x: c.position.x + s.x * k + s.z * sn, y: c.position.y + Math.max(0.3, s.y), z: c.position.z - s.x * sn + s.z * k };
    this.tell!(c, d, s.by, at, a, cost, s.x, s.z, s.nx, s.nz, s.spread);
  }
}

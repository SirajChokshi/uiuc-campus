
import type { XZ } from '../../../core/data.ts';
import { clamp, dist, Path } from '../nav.ts';
import type { Role } from '../tactics/runners.ts';

interface V3 { x: number; y: number; z: number }
export interface Chaser { id: number; position: V3; state: string; path: Path | null; s: number; goal: XZ; repath: number; speed: number; wait: number; timer: number; stuck: number; barred: boolean }

export interface Field<C extends Chaser> {
  open(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  clear(ax: number, az: number, bx: number, bz: number): boolean;
  tackler(): C | null;
  exempt(c: C): boolean;
}

export const FAN: readonly (readonly [number, number])[] = [[0.5, 3.4], [1.5, -3.6], [3.5, 6.2], [4.5, -6], [6, 0.8], [9.5, 3], [10, -3], [14.5, -0.6], [12.5, 6.5]];
export const REACH = 32;
const TIGHT = 2.2;

export function fanFor(n: number, right: number, left: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [b, l] of FAN) {
    if (out.length >= n) break;
    const room = l > 0 ? right : left;
    if (Math.abs(l) <= room) out.push([b, l]);
    else if (Math.abs(l) < 4 && b < 3 && room >= TIGHT) out.push([b + 1, Math.sign(l) * room]);
  }
  let back = out.reduce((m, [b]) => Math.max(m, b), 0);
  for (let i = 0; out.length < n; i++) {
    back += 3.2;
    const l = i % 2 ? -Math.min(1.2, left) : Math.min(1.2, right);
    out.push([back, l]);
  }
  return out;
}

export function meetIn(x: number, z: number, vx: number, vz: number, ox: number, oz: number, pace: number, most = 7) {
  for (let t = 0.5; t <= most; t += 0.5) if (dist(ox, oz, x + vx * t, z + vz * t) <= pace * t) return t;
  return -1;
}

interface Post {
  role: Role; slot: number; back: number; lat: number; laid: Path | null; look: number; t: number; mx: number; mz: number;
  trail: boolean; until: number; hold: number;
}

export class Pack<C extends Chaser = Chaser> {
  readonly posts = new Map<C, Post>();
  point: C | null = null;
  sent: C | null = null;
  private F: Field<C>;
  private list: readonly C[] = [];
  private x = 0; private y = 0; private z = 0;
  private fx = 0; private fz = -1; private v = 0;
  private on = false;
  private slow = 0;
  private think = 0;
  private now = 0;
  private anchor = 3;
  private squeeze = 1;
  private push = 4;
  private pushing = false;
  private called = -99;

  constructor(F: Field<C>) { this.F = F; }

  reset() { this.clear(); this.now = 0; this.called = -99; this.push = 4; this.squeeze = 1; this.pushing = false; }

  private clear() {
    for (const [c, p] of this.posts) this.drop(c, p);
    this.posts.clear(); this.point = null; this.on = false; this.think = 0; this.slow = 0;
  }

  private drop(c: C, p: Post) {
    if (p.laid && c.path === p.laid) {
      const o = c.position;
      c.path = this.F.clear(o.x, o.z, this.x, this.z) ? new Path([[o.x, o.z], [this.x, this.z]]) : null;
      c.s = 0; c.goal = [this.x, this.z];
    }
    if (p.laid) c.repath = 0;
    p.laid = null;
  }

  private along(c: C) { return (c.position.x - this.x) * this.fx + (c.position.z - this.z) * this.fz; }
  private side(c: C) { return (c.position.z - this.z) * this.fx - (c.position.x - this.x) * this.fz; }
  private at(al: number, lat: number): XZ { return [this.x + this.fx * al - this.fz * lat, this.z + this.fz * al + this.fx * lat]; }

  update(dt: number, level: number, list: readonly C[], live: boolean, press: boolean, close: boolean, q: V3, vx: number, vz: number, sprint: number) {
    this.now += dt; this.sent = null;
    if (!live || list.length < 2) { if (this.on) this.clear(); return; }
    this.list = list; this.x = q.x; this.y = q.y; this.z = q.z;
    const sp = Math.hypot(vx, vz);
    this.slow = sp < 2.5 ? this.slow + dt : 0;
    if (this.slow > (this.on ? 0.8 : 0)) { if (this.on) this.clear(); return; }
    if (sp >= 2.5) {
      const ux = vx / sp, uz = vz / sp, dot = ux * this.fx + uz * this.fz;
      if (!this.on || dot < -0.5) { this.fx = ux; this.fz = uz; this.v = sp; this.think = 0; }
      else {
        const k = Math.min(1, dt * 5), nx = this.fx + (ux - this.fx) * k, nz = this.fz + (uz - this.fz) * k, l = Math.hypot(nx, nz) || 1;
        this.fx = nx / l; this.fz = nz / l;
        this.v += (sp - this.v) * Math.min(1, dt * 4);
        if (dot < 0.7) this.think = Math.min(this.think, 0.1);
      }
    }
    this.on = true;
    if (level >= 2 && press && !close && (this.push -= dt) <= 0) { this.pushing = !this.pushing; this.push = this.pushing ? 6 : 12 - level; }
    if (!press) this.pushing = false;
    this.squeeze += ((close ? 0.35 : 1) - this.squeeze) * Math.min(1, dt * 1.5);
    const lead = this.point ? clamp(-this.along(this.point), 3, 14) : 4;
    this.anchor += (lead - this.anchor) * Math.min(1, dt * 2);
    for (const p of this.posts.values()) p.t += dt;
    if ((this.think -= dt) > 0) return;
    this.think = 0.4;
    this.deal(level, press, sprint);
  }

  private free(c: C) { return c.state === 'chase' && c.wait <= 0 && !this.F.exempt(c); }

  private deal(level: number, press: boolean, sprint: number) {
    const F = this.F, tackler = F.tackler();
    const group = this.list.filter((c) => this.free(c) && dist(c.position.x, c.position.z, this.x, this.z) < 70);
    for (const [c, p] of this.posts) if (!group.includes(c)) { this.drop(c, p); this.posts.delete(c); }
    if (group.length < 2) { for (const [c, p] of this.posts) this.drop(c, p); this.posts.clear(); this.point = null; return; }
    const gap = (c: C) => dist(c.position.x, c.position.z, this.x, this.z);
    const post = (c: C, role: Role) => {
      let p = this.posts.get(c);
      if (!p) this.posts.set(c, (p = { role, slot: -1, back: 0, lat: 0, laid: null, look: 0, t: 0, mx: this.fx, mz: this.fz, trail: false, until: 0, hold: 0 }));
      if (p.role !== role) { if (role === 'chase') this.drop(c, p); p.trail = false; p.until = 0; p.role = role; p.slot = -1; p.t = 0; p.look = 0; }
      return p;
    };

    const cuts: { c: C; t: number }[] = [];
    const most = !press ? 0 : level <= 1 ? 1 : level <= 2 ? 2 : 3;
    for (const c of group) {
      if (c === tackler || !most || (this.posts.get(c)?.until ?? 0) > this.now) continue;
      const d = gap(c), al = this.along(c), was = this.posts.get(c)?.role === 'cut';
      if (d < 6 || al < (was ? -0.4 : -0.15) * d) continue;
      const t = meetIn(this.x, this.z, this.fx * this.v, this.fz * this.v, c.position.x, c.position.z, sprint * (was ? 1.05 : 0.9));
      if (t < 0) continue;
      const [mx, mz] = this.at(this.v * t, 0);
      if (!F.clear(this.x, this.z, mx, mz) || !F.clear(c.position.x, c.position.z, mx, mz)) continue;
      cuts.push({ c, t: t - (was ? 1 : 0) });
    }
    cuts.sort((a, b) => a.t - b.t);
    cuts.length = Math.min(cuts.length, most);
    const taken: number[] = [];
    for (const { c, t } of cuts) {
      const was = this.posts.get(c)?.role === 'cut', p = post(c, 'cut');
      const mine = Math.sign(this.side(c)) || 1;
      p.lat = !taken.length ? 0 : [mine * 3.5, -mine * 3.5, mine * 6].find((l) => !taken.includes(l)) ?? 0;
      if (p.lat) { const [ax, az] = this.at(this.v * Math.max(t, 1), 0), [bx, bz] = this.at(this.v * Math.max(t, 1), p.lat); if (!F.clear(ax, az, bx, bz)) p.lat = 0; }
      taken.push(p.lat);
      if (!was && t > 1.5 && this.now - this.called > 10) { this.sent = c; this.called = this.now; }
    }

    const rest = group.filter((c) => !cuts.some((k) => k.c === c));
    const rank = (c: C) => (c === tackler ? -99 : gap(c) - (c === this.point ? 3 : 0) + (c.timer > 0 ? 4 : 0));
    rest.sort((a, b) => rank(a) - rank(b));
    const was = this.point;
    this.point = rest[0] ?? null;
    if (this.point) post(this.point, 'chase');
    if (this.point && !was) this.anchor = clamp(-this.along(this.point), 3, 14);

    const wings: C[] = [];
    for (const c of rest.slice(1)) {
      const d = gap(c), had = this.posts.get(c)?.role === 'flank';
      if (d > REACH + (had ? 6 : 0)) { post(c, 'chase'); continue; }
      const p = post(c, 'flank');
      const ok = p.until <= this.now && Math.abs(c.position.y - this.y) < 2.5 && F.clear(c.position.x, c.position.z, this.x, this.z);
      if (ok) { p.trail = false; wings.push(c); } else { this.drop(c, p); p.trail = true; p.slot = -1; }
    }
    if (!wings.length) return;
    const [ax, az] = this.at(-this.anchor - 2, 0);
    const room = (k: number) => {
      for (const w of [7, 4, TIGHT + 0.4]) {
        const [bx, bz] = this.at(-this.anchor - 2, w * k), [cx, cz] = this.at(-this.anchor + 4, w * k);
        if (F.open(ax, az, bx, bz, this.y) && F.open(bx, bz, cx, cz, this.y)) return w;
      }
      return 0;
    };
    const fan = fanFor(wings.length, room(1), room(-1));
    const used = new Set<number>(), fresh: C[] = [];
    for (const c of wings) {
      const p = post(c, 'flank');
      if (p.slot >= 0 && p.slot < fan.length && !used.has(p.slot) && Math.abs(fan[p.slot][1] - p.lat) < 1.5) { used.add(p.slot); [p.back, p.lat] = fan[p.slot]; }
      else fresh.push(c);
    }
    for (const c of fresh) {
      const p = this.posts.get(c)!, b = -this.along(c) - this.anchor, l = this.side(c);
      let best = -1, cost = Infinity;
      fan.forEach(([fb, fl], i) => {
        if (used.has(i)) return;
        const k = Math.abs(fl - l) + Math.abs(fb - b) * 0.6 + i * 0.8;
        if (k < cost) { cost = k; best = i; }
      });
      used.add(best); p.slot = best; [p.back, p.lat] = fan[best];
    }
  }

  private depth(p: Post) { return this.pushing && p.back < 2 ? -1.5 : (this.anchor + p.back) * this.squeeze; }

  pace(c: C, own: number, sprint: number) {
    const p = this.posts.size ? this.posts.get(c) : undefined;
    if (!p || p.role !== 'flank') return own;
    let want = own;
    if (!p.trail) {
      const err = -this.along(c) - this.depth(p) + Math.max(0, Math.abs(p.lat - this.side(c)) - 3) * 0.6;
      want = (this.v + err * 0.8) / sprint;
    }
    if (this.squeeze > 0.6) {
      const o = c.position, e = c.path?.at(c.s + 2), l = e ? dist(o.x, o.z, e.x, e.z) : 0;
      if (e && l > 0.3) {
        const ux = (e.x - o.x) / l, uz = (e.z - o.z) / l;
        for (const k of this.list) {
          if (k === c || k.state !== 'chase' || k.speed < 1) continue;
          const ex = k.position.x - o.x, ez = k.position.z - o.z, a = ex * ux + ez * uz;
          if (a > 0.2 && a < 3.2 && Math.abs(ez * ux - ex * uz) < 1.3) want = Math.min(want, (k.speed - (3.2 - a) * 1.2) / sprint);
        }
      }
    }
    return Math.min(own, Math.max(0.4, want));
  }

  steer(c: C, dt: number) {
    const p = this.posts.size ? this.posts.get(c) : undefined;
    if (!p || p.role === 'chase' || p.trail) return;
    const o = c.position, F = this.F;
    const leave = (s: number) => { this.drop(c, p); p.trail = true; p.until = this.now + s; p.slot = -1; };
    if (c.state !== 'chase' || c.wait > 0 || c === F.tackler() || F.exempt(c)) { this.drop(c, p); this.posts.delete(c); return; }
    if (p.laid && c.path !== p.laid) { p.laid = null; return leave(1); }
    if (!p.laid && (c.barred || c.stuck > 0 || (c.path && c.path.len > dist(o.x, o.z, c.path.end[0], c.path.end[1]) * 1.3 + 3))) return leave(1);

    let tx: number, tz: number;
    const d = dist(o.x, o.z, this.x, this.z);
    if (p.role === 'cut') {
      if (d < 5) { this.drop(c, p); p.role = 'chase'; this.think = 0; return; }
      const t = Math.max(0.6, meetIn(this.x, this.z, this.fx * this.v, this.fz * this.v, o.x, o.z, Math.max(c.speed, 5)));
      [tx, tz] = this.at(this.v * t, p.lat * clamp((d - 5) / 10, 0, 1));
    } else {
      const al = this.along(c), lat = this.side(c), off = p.lat * (0.5 + this.squeeze * 0.5) - lat;
      [tx, tz] = this.at(al + 5, lat + clamp(off, -3 - Math.max(0, Math.abs(off) - 5), 3 + Math.max(0, Math.abs(off) - 5)));
    }
    let mx = tx - o.x, mz = tz - o.z;
    const l = Math.hypot(mx, mz);
    if (l < 0.3) { mx = this.x - o.x; mz = this.z - o.z; }
    const l1 = Math.hypot(mx, mz) || 1; mx /= l1; mz /= l1;
    for (const k of this.list) {
      if (k === c || k.state === 'down') continue;
      const ex = o.x - k.position.x, ez = o.z - k.position.z, e = Math.hypot(ex, ez);
      if (e < 2 && e > 1e-3) { const w = (2 - e) * 0.5; mx += (ex / e) * w; mz += (ez / e) * w; }
    }
    const l2 = Math.hypot(mx, mz) || 1; mx /= l2; mz /= l2;
    if (!p.laid) { p.mx = mx; p.mz = mz; }
    else if (p.hold <= this.now) { const k = Math.min(1, dt * 8); p.mx += (mx - p.mx) * k; p.mz += (mz - p.mz) * k; const l3 = Math.hypot(p.mx, p.mz) || 1; p.mx /= l3; p.mz /= l3; }

    if ((p.look -= dt) <= 0 || !p.laid) {
      p.look = 0.25 + (c.id % 5) * 0.03;
      const span = p.role === 'cut' ? Math.min(l, 5) : 4;
      if (!F.open(o.x, o.z, o.x + p.mx * span, o.z + p.mz * span, o.y)) {
        const k = p.mx * (this.z - o.z) - p.mz * (this.x - o.x) > 0 ? 1 : -1;
        let found = false;
        for (const a of [0.5, -0.5]) {
          const cs = Math.cos(a * k), sn = Math.sin(a * k), nx = p.mx * cs - p.mz * sn, nz = p.mx * sn + p.mz * cs;
          if (F.open(o.x, o.z, o.x + nx * span, o.z + nz * span, o.y)) { p.mx = nx; p.mz = nz; p.hold = this.now + 0.45; p.look = 0.4; found = true; break; }
        }
        if (!found) return leave(0.8);
      }
    }
    const len = 6, end: XZ = [o.x + p.mx * len, o.z + p.mz * len];
    p.laid = new Path([[o.x, o.z], end]);
    c.path = p.laid; c.s = 0; c.goal = [this.x, this.z]; c.repath = Math.max(c.repath, 0.3); c.barred = false;
  }
}

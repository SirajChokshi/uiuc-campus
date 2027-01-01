import type { XZ } from '../../../core/data.ts';
import { clamp, dist } from '../nav.ts';

interface V3 { x: number; y: number; z: number }
export interface Member { id: number; position: V3; yaw: number; state: string; path: unknown; repath: number; speed: number; wait: number; age: number; timer: number; stuck: number; anchor: XZ; anchorT: number; }
export interface Ground {
  cops(): readonly Member[];
  player(): { position: V3; velocity: { x: number; z: number }; mode: string };
  live(): boolean;
  can(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  ground(x: number, z: number, y: number): number;
  exempt(c: Member): boolean;
  pace(c: Member, d: number, dt: number): number;
  show(c: Member, pose: 'move' | 'grab' | 'watch', dt: number): void;
}

export const NEAR = 14;
export const INNER = 1.6, OUTER = 3.1;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

export function spread(from: number[], ok: (i: number, a: number) => boolean = () => true, held: number[] = []): (number | null)[] {
  const n = from.length + held.length, step = Math.max((Math.PI * 2) / Math.max(n, 3), 1.25), out: (number | null)[] = [], taken = [...held];
  from.forEach((a0, i) => {
    let best: number | null = null, cost = Infinity;
    if (!i && ok(i, a0)) best = a0;
    else for (let k = -12; k <= 12; k++) {
      const a = wrap(a0 + k * 0.26);
      let room = Math.PI;
      for (const t of taken) room = Math.min(room, Math.abs(wrap(a - t)));
      if (room < Math.min(step, 1.1) * 0.8) continue;
      const c = Math.abs(room - step) * 1.5 + Math.abs(k * 0.26) * 0.6;
      if (c < cost && ok(i, a)) { cost = c; best = a; }
    }
    out.push(best);
    if (best !== null) taken.push(best);
  });
  return out;
}

interface Place { a: number; r: number; first: boolean; set: boolean; look: number; stuck: number; direct: boolean; ax: number; az: number; spell: number }

export class Ring {
  private G: Ground;
  private places = new Map<Member, Place>();
  private think = 0;
  private cx = 0;
  private cz = 0;
  private rest = new WeakMap<Member, number>();
  private now = 0;
  constructor(G: Ground) { this.G = G; }
  has(c: Member) { return this.places.has(c); }
  reset() { this.places.clear(); this.think = 0; }

  private shun(c: Member) { this.rest.set(c, this.now + 1.5); this.places.delete(c); c.repath = 0; c.path = null; return false; }

  private fits(c: Member, q: V3, r: number) {
    const o = c.position;
    return c.state === 'chase' && c.wait <= 0 && Math.abs(o.y - q.y) < 0.8 && dist(o.x, o.z, q.x, q.z) < r && (this.rest.get(c) ?? 0) <= this.now && !this.G.exempt(c);
  }

  update(dt: number) {
    this.now += dt;
    const G = this.G, p = G.player(), q = p.position, sp = Math.hypot(p.velocity.x, p.velocity.z);
    if (p.mode !== 'foot' || sp > (this.places.size ? 2.5 : 2) || !G.live()) { if (this.places.size) this.drop(); return; }
    if ((this.think -= dt) > 0 && dist(q.x, q.z, this.cx, this.cz) < 1.5) return;
    this.think = 0.4;
    const gap = (c: Member) => dist(c.position.x, c.position.z, q.x, q.z);
    const group = G.cops().filter((c) => this.fits(c, q, NEAR + (this.places.has(c) ? 3 : 0)) && G.can(c.position.x, c.position.z, q.x, q.z, q.y));
    if (group.length < 2) { this.drop(); return; }
    const moved = dist(q.x, q.z, this.cx, this.cz) > 1.5;
    if (!moved && group.length === this.places.size && group.every((c) => this.places.has(c))) return;
    this.cx = q.x; this.cz = q.z;
    group.sort((a, b) => (this.places.get(a)?.first ? -5 : 0) + gap(a) - ((this.places.get(b)?.first ? -5 : 0) + gap(b)));
    const old = new Map(this.places);
    this.places.clear();
    const held = G.cops().filter((c) => !group.includes(c) && c.state === 'chase' && gap(c) < 3).map((c) => Math.atan2(c.position.z - q.z, c.position.x - q.x));
    const lay = (list: Member[], r: number, turn: number) => {
      const from = list.map((c) => old.get(c)?.a ?? Math.atan2(c.position.z - q.z, c.position.x - q.x) + turn);
      const at = spread(from, (i, a) => {
        const rr = i || r > INNER ? r : 1.2, x = q.x + Math.cos(a) * rr, z = q.z + Math.sin(a) * rr;
        return G.can(q.x, q.z, x, z, q.y);
      }, r === INNER ? held : []);
      const rest: Member[] = [];
      list.forEach((c, i) => {
        const a = at[i];
        if (a === null) { rest.push(c); return; }
        this.places.set(c, { a, r: !i && r === INNER ? 1.2 : r, first: !i && r === INNER, set: false, look: 0, stuck: 0, direct: false, ax: c.position.x, az: c.position.z, spell: 0 });
      });
      return rest;
    };
    const rest = lay(group.slice(0, 4), INNER, 0);
    if (rest.length === Math.min(4, group.length)) { for (const c of group) this.shun(c); return; }
    const more = [...rest, ...group.slice(4)];
    if (more.length) lay(more, OUTER, 0.6);
    for (const c of old.keys()) if (!this.places.has(c)) { c.repath = 0; c.path = null; }
  }

  private drop() { for (const c of this.places.keys()) { c.repath = 0; c.path = null; } this.places.clear(); this.think = 0; }

  move(c: Member, dt: number) {
    const m = this.places.size ? this.places.get(c) : undefined;
    if (!m) return false;
    const G = this.G, o = c.position, q = G.player().position;
    const release = () => { this.places.delete(c); c.repath = 0; c.path = null; return false; };
    if (!this.fits(c, q, NEAR + 4)) return release();
    const d = dist(o.x, o.z, q.x, q.z) || 1e-3, tx = q.x + Math.cos(m.a) * m.r, tz = q.z + Math.sin(m.a) * m.r, left = dist(o.x, o.z, tx, tz);
    const look = (m.look -= dt) <= 0;
    if (look) { m.look = 0.35; if (!G.can(o.x, o.z, q.x, q.z, q.y) || !G.can(q.x, q.z, tx, tz, q.y)) return this.shun(c); }
    if (m.set && left > 0.6) m.set = false;
    else if (!m.set && (left < 0.2 || (m.first && d < m.r + 0.15))) m.set = true;
    let mx = 0, mz = 0;
    if (!m.set) {
      const a = Math.atan2(o.z - q.z, o.x - q.x), turn = wrap(m.a - a);
      let ax = tx, az = tz;
      if (Math.abs(turn) > 0.5) {
        const b = a + clamp(turn, -0.7, 0.7), r = Math.max(m.r + 0.6, Math.min(d, m.r + Math.abs(turn) * 1.6));
        const bx = q.x + Math.cos(b) * r, bz = q.z + Math.sin(b) * r;
        if (look) m.direct = !G.can(o.x, o.z, bx, bz, q.y);
        if (!m.direct) { ax = bx; az = bz; }
      }
      const l = dist(o.x, o.z, ax, az) || 1;
      mx = (ax - o.x) / l; mz = (az - o.z) / l;
      for (const k of G.cops()) {
        if (k === c || k.state === 'down') continue;
        const ox = o.x - k.position.x, oz = o.z - k.position.z, e = Math.hypot(ox, oz);
        if (e < 1.1 && e > 1e-3) { mx += (ox / e) * (1.1 - e) * 2; mz += (oz / e) * (1.1 - e) * 2; }
      }
      const l2 = Math.hypot(mx, mz) || 1; mx /= l2; mz /= l2;
    }
    const want = m.set ? 0 : Math.min(Math.max(G.pace(c, d, dt), 3), Math.max(1.6, left * 1.8 + 0.8));
    c.speed = approach(c.speed, want, dt * 14);
    if (!m.set) {
      const s = Math.min(c.speed * dt, Math.max(left, 0.05)), nx = o.x + mx * s, nz = o.z + mz * s;
      if (dist(nx, nz, q.x, q.z) <= 0.95 && d >= 0.95) { if ((m.stuck += dt) > 0.5) m.set = true; }
      else { o.x = nx; o.z = nz; o.y = G.ground(nx, nz, o.y); }
      if ((m.spell += dt) > 1.2) {
        if (dist(o.x, o.z, m.ax, m.az) < 0.5) { if (d > 2.2) return this.shun(c); m.set = true; }
        m.spell = 0; m.ax = o.x; m.az = o.z;
      }
    } else { c.speed = 0; m.spell = 0; m.ax = o.x; m.az = o.z; }
    const face = !m.set && left > 1.5 ? Math.atan2(-mx, -mz) : Math.atan2(-(q.x - o.x), -(q.z - o.z));
    c.yaw += clamp(wrap(face - c.yaw), -9 * dt, 9 * dt);
    c.age += dt; c.wait -= dt; c.timer -= dt; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0; c.path = null;
    G.show(c, c.speed > 0.4 ? 'move' : m.first ? 'grab' : 'watch', dt);
    return true;
  }
}

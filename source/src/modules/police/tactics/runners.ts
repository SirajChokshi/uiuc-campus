import type { XZ } from '../../../core/data.ts';
import { clamp, dist, type Obstacles } from '../nav.ts';
import { TOP } from '../nreact/pace.ts';

export const RUN = [
  { tail: 0.3, dash: 0.3, wind: 8, squad: 0 },
  { tail: 0.7, dash: 1.05, wind: 12, squad: 1 },
  { tail: 0.8, dash: 1.05, wind: 16, squad: 2 },
  { tail: 0.8, dash: 1.05, wind: 20, squad: 3 },
  { tail: 0.83, dash: 1.05, wind: 24, squad: 4 },
  { tail: 0.86, dash: 1.05, wind: 28, squad: 5 },
];

const OPENING = [0, 11, 10, 14, 17, 20];
export const opening = (level: number, spree: number) => spree < OPENING[level];
export const surge = (level: number, spree: number, id: number) => opening(level, spree) || (spree + id * 3.7) % 12 < [0, 1, 2.5, 3.4, 3.8, 4.2][level];

export function runShare(level: number, gap: number, fatigue: number, resting: boolean, role: Role, fresh = true, pace = 1, lazy = false) {
  const r = RUN[level];
  if (role === 'lead') return TOP;
  const top = fresh ? r.dash : (level <= 2 ? 0.8 + level * 0.07 : 0.78 + (level - 3) * 0.03);
  const k = r.tail + (top - r.tail) * clamp((gap - (level <= 2 ? 3 : 6)) / 10, 0, 1) + (role === 'cut' ? 0.08 : 0);
  const own = k * (resting ? 0.75 : 1) * (1 - fatigue * (level <= 2 ? 0.32 : 0.25));
  return Math.min(TOP, lazy ? Math.max(own, Math.max(0.85, pace + 0.25)) : own);
}

export const windFor = (level: number) => RUN[level].wind;

export type Role = 'chase' | 'flank' | 'cut' | 'lead';
export interface Runner { id: number; position: { x: number; z: number }; state: string; side: number; repath: number; stuck?: number }
interface Job { role: Role; at: XZ | null; t: number; side?: number }

export function cutPoint(obs: Obstacles, x: number, z: number, fx: number, fz: number, speed: number, ox: number, oz: number, pace: number): XZ | null {
  for (const t of [4, 5.5, 7, 8.5]) {
    const len = clamp(speed * t, 12, 50), px = x + fx * len, pz = z + fz * len;
    if (!obs.clear(x, z, px, pz, 0.4) || !obs.free(px, pz, 0.6)) return null;
    const d = dist(ox, oz, px, pz);
    if (d < 4 || d > 70 || d / pace > (len / speed) * 1.4 + 0.5) continue;
    return [px, pz];
  }
  return null;
}

export class Squad<R extends Runner = Runner> {
  readonly jobs = new Map<R, Job>();
  private o: Obstacles;
  private think = 0;
  private leader: R | null = null;
  sent: R | null = null;
  constructor(o: Obstacles) { this.o = o; }
  private breather = 2;
  reset() { this.breather = 2; this.jobs.clear(); this.leader = this.sent = null; this.think = 0; }
  role(r: R): Role { return this.jobs.get(r)?.role ?? 'chase'; }

  update(dt: number, level: number, list: R[], live: boolean, x: number, z: number, vx: number, vz: number, sprint: number) {
    this.sent = null;
    for (const j of this.jobs.values()) j.t += dt;
    this.breather -= dt;
    if ((this.think -= dt) > 0) return;
    this.think = 0.5;
    const sp = Math.hypot(vx, vz);
    if (!live || sp < 2.5 || level < 2) { if (this.jobs.size) { this.jobs.clear(); this.leader = null; } this.think = 0.5; return; }
    const fx = vx / sp, fz = vz / sp;
    const pack = list.filter((r) => r.state === 'chase' && dist(r.position.x, r.position.z, x, z) < 90);
    for (const r of this.jobs.keys()) if (!pack.includes(r)) this.jobs.delete(r);
    const gap = (r: R) => dist(r.position.x, r.position.z, x, z) * (r === this.leader ? 0.8 : 1);
    pack.sort((a, b) => gap(a) - gap(b));
    if (pack.length < 2) { this.jobs.clear(); return; }
    this.leader = pack.find((r) => this.role(r) !== 'cut' && this.role(r) !== 'lead') ?? pack[0];
    let cutting = [...this.jobs].some(([r, j]) => j.role === 'cut' && r !== this.leader);
    let side = 1, cuts = 0;
    for (const r of pack) {
      const ox = r.position.x - x, oz = r.position.z - z, d = Math.hypot(ox, oz), al = ox * fx + oz * fz, lat = -ox * fz + oz * fx;
      let j = this.jobs.get(r);
      if (!j) this.jobs.set(r, (j = { role: 'chase', at: null, t: 0 }));
      const set = (role: Role, at: XZ | null) => { if (role !== j!.role) r.repath = 0; j!.role = role; j!.at = at; j!.t = 0; };
      if (j.role === 'cut' && j.at) {
        const ax = j.at[0] - x, az = j.at[1] - z, l = Math.hypot(ax, az);
        if (d > 7 && j.t < 10 && (r.stuck ?? 0) < 2 && (ax * fx + az * fz) / (l || 1) > 0.5 && cuts === 0) { cuts++; r.repath = Math.max(r.repath, 0.6); continue; }
        set('chase', null); cutting = false; continue;
      }
      const ahead = (k: number): XZ | null => {
        for (const [a, w] of al < 12 ? [[Math.max(14, al + 12), 5], [Math.max(10, al + 8), 3]] : [[al + 4, 1.5], [al + 4, 0.5]]) {
          const px = x + fx * a - fz * w * k, pz = z + fz * a + fx * w * k;
          if (this.o.free(px, pz, 0.5) && this.o.clear(r.position.x, r.position.z, px, pz, 0.4)) return [px, pz];
        }
        return null;
      };
      if (j.role === 'lead') {
        const at = j.t < 9 && al > -18 && d < 40 && (r.stuck ?? 0) < 2 ? ahead(j.side!) : null;
        if (at && al < 16) { j.at = at; r.repath = Math.min(r.repath, 0.2); continue; }
        set('cut', at ? [x + fx * 14, z + fz * 14] : null); this.breather = 16 - level * 2; cutting ||= !!at; continue;
      }
      if (r === this.leader || (r.stuck ?? 0) >= 2) { set('chase', null); continue; }
      if (!cutting && this.breather <= 0 && d < 16 && al < 4 && sp > 3.5 && sp < sprint * 0.7) {
        const k = Math.sign(lat) || side, at = ahead(k);
        if (at) { set('lead', at); j.side = k; cutting = true; this.sent = r; this.breather = 20; continue; }
      }
      if (d < 8) { set('chase', null); continue; }
      if (!cutting && d > 14 && al > -d * 0.2) {
        const at = cutPoint(this.o, x, z, fx, fz, sp, r.position.x, r.position.z, sprint * RUN[level].dash);
        if (at) { set('cut', at); cuts++; cutting = true; this.sent = r; continue; }
      }
      const k = Math.abs(lat) > 2 ? Math.sign(lat) : side;
      side = -k;
      let at: XZ | null = null;
      for (const w of [clamp(d * 0.4, 4, 10), 3.5]) {
        const a = Math.min(8, sp * 1.5), px = x + fx * a - fz * w * k, pz = z + fz * a + fx * w * k;
        if (this.o.free(px, pz, 0.5) && this.o.clear(x, z, px, pz, 0.4)) { at = [px, pz]; break; }
      }
      set(at ? 'flank' : 'chase', at);
    }
  }

  aim(r: R): XZ | null { return this.jobs.get(r)?.at ?? null; }

  sweep(i: number, n: number, x: number, z: number, base: number, r: number, roll: number): XZ | null {
    const span = (Math.PI * 2) / Math.max(3, n), off = i % 2 ? (i + 1) / 2 : -i / 2;
    for (let t = 0; t < 6; t++) {
      const a = base + off * span + (((roll + t * 0.37) % 1) - 0.5) * span, k = r * (0.35 + 0.65 * ((roll * 7 + t * 0.29) % 1));
      const px = x + Math.cos(a) * k, pz = z + Math.sin(a) * k;
      if (this.o.free(px, pz, 0.5)) return [px, pz];
    }
    return null;
  }
}

export function freshSide(cands: XZ[], x: number, z: number, others: XZ[], vx: number, vz: number): XZ | null {
  let best: XZ | null = null, top = -Infinity;
  const sp = Math.hypot(vx, vz);
  for (const c of cands) {
    const d = dist(c[0], c[1], x, z) || 1, ux = (c[0] - x) / d, uz = (c[1] - z) / d;
    let near = -1;
    for (const o of others) { const l = dist(o[0], o[1], x, z) || 1; near = Math.max(near, (ux * (o[0] - x) + uz * (o[1] - z)) / l); }
    const front = sp > 2 ? (ux * vx + uz * vz) / sp : 0;
    const score = -near * 0.6 + front * 2;
    if (score > top) { top = score; best = c; }
  }
  return best;
}

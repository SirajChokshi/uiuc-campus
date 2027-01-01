import type { Road, XZ } from '../../../../core/data.ts';
import { boundsOf, SpatialHash } from '../../../../core/geo.ts';
import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { clamp, dist } from '../../nav.ts';
import { through } from '../../npolice/cover.ts';

export type Screen = 'vehicle' | 'under' | 'crowd';

export const RIG = {
  tall: 2.6, long: 6, tallFoot: 2.2,
  reach: { car: 40, foot: 18 }, near: { car: 20, foot: 8 },
};

export const PASS = {
  along: { car: 45, foot: 16 }, aside: { car: 22, foot: 8 },
  linger: { car: 3, foot: 2.5 },
  turnFoot: 3,
  clearance: 2.4,
};

export const CROWD = {
  radius: 9, least: 4,
  calm: 11, rush: 16,
  settle: 0.6, linger: 2,
  sprint: 5.5,
  turn: 2,
};

interface Rig { v: Vehicle; x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; h: number; tall: boolean }
interface Seg { ax: number; az: number; bx: number; bz: number; dx: number; dz: number; hw: number; deck: boolean; roof: boolean }
export interface Passage { x: number; z: number; y: number; dx: number; dz: number; deck: boolean }

const lengthOf = (p: XZ[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += dist(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]); return l; };

export function passageKind(r: Road): 'tunnel' | 'covered' | 'deck' | null {
  if (!r.points || r.points.length < 2) return null;
  if (r.bridge) return 'deck';
  if (r.kind === 'rail') return null;
  if (r.tunnel || r.tags?.tunnel === 'building_passage') return 'tunnel';
  return r.tags?.covered === 'yes' && r.tags.footway !== 'sidewalk' && r.tags.service !== 'parking_aisle' && lengthOf(r.points) >= 10 ? 'covered' : null;
}

export class Passages {
  private hash: SpatialHash<Seg> | null = null;
  private ctx: Ctx;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private index() {
    if (this.hash) return this.hash;
    const H = (this.hash = new SpatialHash<Seg>(48));
    for (const r of this.ctx.data?.roads ?? []) {
      const k = passageKind(r);
      if (!k) continue;
      const hw = Math.max(k === 'deck' ? 4 : 2.5, (r.width || 3) / 2 + 1);
      for (let i = 1; i < r.points.length; i++) {
        const [ax, az] = r.points[i - 1], [bx, bz] = r.points[i], l = dist(ax, az, bx, bz);
        if (l < 0.1) continue;
        const b = boundsOf([r.points[i - 1], r.points[i]]);
        H.insert({ ax, az, bx, bz, dx: (bx - ax) / l, dz: (bz - az) / l, hw, deck: k === 'deck', roof: k === 'covered' }, { minX: b.minX - hw, minZ: b.minZ - hw, maxX: b.maxX + hw, maxZ: b.maxZ + hw });
      }
    }
    return H;
  }

  at(x: number, y: number, z: number): Passage | null {
    const list = this.index().at(x, z);
    if (!list) return null;
    for (const s of list) {
      const l = dist(s.ax, s.az, s.bx, s.bz), u = (x - s.ax) * s.dx + (z - s.az) * s.dz, v = Math.abs(-(x - s.ax) * s.dz + (z - s.az) * s.dx);
      if (u < -0.5 || u > l + 0.5 || v > s.hw) continue;
      if (s.deck) {
        const W = this.ctx.services.world;
        if (!W || W.groundY(x, z, y + 40) < y + PASS.clearance) continue;
        return { x, y, z, dx: -s.dz, dz: s.dx, deck: true };
      }
      if (s.roof && this.ctx.physics && !this.ctx.physics.raycast({ x, y: y + 2, z }, { x: 0, y: 1, z: 0 }, 20, GROUP.ground | GROUP.static)) continue;
      return { x, y, z, dx: s.dx, dz: s.dz, deck: false };
    }
    return null;
  }
}

export function passReach(q: Passage, x: number, y: number, z: number, px: number, pz: number, car: boolean, level: number) {
  if (q.deck && y > q.y + PASS.clearance) return 0;
  const d = dist(x, z, px, pz) || 1, al = Math.abs(((px - x) * q.dx + (pz - z) * q.dz) / d), m = car ? 'car' : 'foot';
  const k = clamp((al - 0.75) / 0.2, 0, 1);
  return (PASS.aside[m] + (PASS.along[m] - PASS.aside[m]) * k) * (0.8 + level * 0.08);
}

export function crowdReach(n: number, speed: number, level: number) {
  if (n < CROWD.least) return Infinity;
  const base = speed < CROWD.sprint ? CROWD.calm : CROWD.rush;
  return base * (1.25 - clamp((n - CROWD.least) / 6, 0, 1) * 0.4) * (0.85 + level * 0.06);
}

const big = (v: Vehicle, car: boolean) => v.owner !== 'police' && (car ? v.size.y >= RIG.tall && v.size.z >= RIG.long : v.size.y >= RIG.tallFoot && v.size.x > 1.5);

export class Screens {
  readonly passages: Passages;
  private ctx: Ctx;
  private rigs: Rig[] = [];
  private car: Vehicle | null = null;
  around = 0;
  under: Passage | null = null;
  pass: Passage | null = null;
  passLeft = 0;
  crowdLeft = 0;
  sinceTurn = Infinity;
  private mingled = 0;
  private crowdN = 0;
  private t = 0;

  constructor(ctx: Ctx) { this.ctx = ctx; this.passages = new Passages(ctx); }
  reset() { this.rigs.length = 0; this.around = this.passLeft = this.crowdLeft = this.mingled = this.crowdN = this.t = 0; this.under = this.pass = null; this.sinceTurn = Infinity; }
  get any() { return this.rigs.length > 0 || this.passLeft > 0 || this.crowdLeft > 0; }
  get passed() { return this.passLeft > 0 && (!!this.car || this.sinceTurn < PASS.turnFoot); }
  get crowded() { return this.mingled >= CROWD.settle; }

  update(dt: number, car: Vehicle | null) {
    this.passLeft -= dt; this.crowdLeft -= dt; this.sinceTurn += dt;
    if (car !== this.car) { this.reset(); this.car = car; }
    const S = this.ctx.services, { x, y, z } = S.player.position, m = car ? 'car' : 'foot';
    const was = this.under, vel = S.player.velocity, sp = Math.hypot(vel.x, vel.z);
    this.under = this.passages.at(x, y, z);
    if (this.under) {
      if (this.under.deck) { if (was?.deck) { this.under.dx = was.dx; this.under.dz = was.dz; } else if (sp > 2) { this.under.dx = vel.x / sp; this.under.dz = vel.z / sp; } }
      this.pass = this.under; this.passLeft = PASS.linger[m];
    }
    if ((this.t -= dt) > 0) return;
    const step = 0.2 - this.t;
    this.t = 0.2;
    this.rigs.length = 0;
    for (const v of S.vehicles?.near(x, z, RIG.reach[m] + 6) ?? []) {
      if (v === car || !big(v, !!car) || Math.abs(v.position.y - y) > 4) continue;
      this.rigs.push({ v, x: 0, y: 0, z: 0, fx: 0, fz: 0, hw: v.size.x / 2, hl: v.size.z / 2 - 0.2, h: v.size.y, tall: true });
    }
    this.around = 0;
    if (car) return;
    for (const q of S.pedestrians?.near(x, z, CROWD.radius) ?? []) {
      if (Math.abs(q.position.y - y) > 2.5 || q.state === 'down' || q.state === 'flee' || q.state === 'cower' || q.state === 'hit') continue;
      this.around++;
    }
    const blends = sp < CROWD.sprint || this.sinceTurn < CROWD.turn;
    if (this.around >= CROWD.least && blends) {
      this.mingled += Math.min(step, 0.4);
      if (this.crowded) { this.crowdLeft = CROWD.linger; this.crowdN = this.around; }
    } else this.mingled = Math.max(0, this.mingled - step);
  }

  between(x: number, y: number, z: number, level: number): Screen | null {
    if (!this.any) return null;
    const P = this.ctx.services.player, p = P.position, d = dist(x, z, p.x, p.z), car = this.car, m = car ? 'car' : 'foot';
    if (d < 6) return null;
    if (this.pass && this.passed && d > passReach(this.pass, x, y, z, p.x, p.z, !!car, level)) return 'under';
    if (d > RIG.near[m]) for (const b of this.rigs) {
      const v = b.v;
      b.x = v.position.x; b.y = v.position.y; b.z = v.position.z; b.fx = -Math.sin(v.yaw); b.fz = -Math.cos(v.yaw);
      if (Math.abs(b.y - y) > 4 || dist(b.x, b.z, p.x, p.z) > RIG.reach[m] + b.hl * 0.5) continue;
      if (!through(b, x, z, p.x, p.z)) continue;
      if (car) {
        const o = car.size.x * 0.4, nx = (-(p.z - z) / d) * o, nz = ((p.x - x) / d) * o;
        if (!through(b, x, z, p.x + nx, p.z + nz) && !through(b, x, z, p.x - nx, p.z - nz)) continue;
      }
      return 'vehicle';
    }
    if (!car && this.crowdLeft > 0 && d > crowdReach(this.crowdN, Math.hypot(P.velocity.x, P.velocity.z), level)) return 'crowd';
    return null;
  }
}

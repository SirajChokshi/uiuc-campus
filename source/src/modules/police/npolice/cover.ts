import type { Prop } from '../../../core/data.ts';
import { boundsOf, SpatialHash, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { TreeInfo } from '../../nature/api.ts';
import { clamp } from '../nav.ts';
import type { Host } from '../tactics/host.ts';

interface Box { x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; h: number; tall: boolean }
interface Hedge { ax: number; az: number; bx: number; bz: number; h: number; leafy: boolean }

export function through(b: Box, ax: number, az: number, bx: number, bz: number) {
  const loc = (x: number, z: number): [number, number] => [(x - b.x) * b.fx + (z - b.z) * b.fz, (z - b.z) * b.fx - (x - b.x) * b.fz];
  const [a0, a1] = loc(ax, az), [b0, b1] = loc(bx, bz);
  const inside = (u: number, v: number) => Math.abs(u) < b.hl && Math.abs(v) < b.hw;
  if (inside(a0, a1) || inside(b0, b1)) return false;
  let t0 = 0, t1 = 1;
  for (const [s, e, r] of [[a0, b0, b.hl], [a1, b1, b.hw]]) {
    const d = e - s;
    if (Math.abs(d) < 1e-6) { if (Math.abs(s) > r) return false; continue; }
    const p = (-r - s) / d, q = (r - s) / d;
    t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
    if (t0 > t1) return false;
  }
  return true;
}

function off(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return [Math.hypot(ax + dx * t - x, az + dz * t - z), t];
}
function cross(ax: number, az: number, bx: number, bz: number, s: Hedge) {
  const side = (px: number, pz: number, qx: number, qz: number, x: number, z: number) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
  return side(ax, az, bx, bz, s.ax, s.az) * side(ax, az, bx, bz, s.bx, s.bz) < 0 && side(s.ax, s.az, s.bx, s.bz, ax, az) * side(s.ax, s.az, s.bx, s.bz, bx, bz) < 0;
}

export const CROWD = 4, CROWD_R = 6;

export function crowdReach(n: number, speed: number, level: number) {
  if (n < 2) return Infinity;
  const k = clamp((n - 1) / (CROWD - 1), 0, 1), full = 9 + level * 0.8;
  const r = 40 + (full - 40) * k;
  return speed < 2.6 ? r : speed < 5.5 ? r * 2 : r * 3;
}

export class Cover {
  private ctx: Ctx;
  private h: Host;
  private props: Prop[];
  private hedges: SpatialHash<Hedge> | null = null;
  private boxes: Box[] = [];
  private folk: V3[] = [];
  private trees: TreeInfo[] = [];
  private treeAt = [Infinity, 0];
  private t = 0;
  private on = false;
  private around = 0;
  private low: number | null = null;
  private screened = 0;
  private why = '';

  constructor(ctx: Ctx, h: Host) { this.ctx = ctx; this.h = h; this.props = ctx.data?.props ?? []; }

  private get S() { return this.ctx.services; }
  get crouched() { return this.on && this.S.player.performing === 'kneel'; }
  get help() {
    if (!this.on) return undefined;
    if (this.crouched) return 'Crouched behind cover';
    if (this.around >= CROWD && this.speed < 2.6) return 'Blending into the crowd';
    return this.screened > 0 ? this.why : undefined;
  }
  private get speed() { const v = this.S.player.velocity; return Math.hypot(v.x, v.z); }

  start() {
    this.ctx.interactions.add({
      label: () => (this.crouched ? 'Stand up' : 'Crouch behind cover'), at: null, priority: -0.5,
      enabled: () => this.on && (this.crouched || (this.low !== null && this.speed < 0.5 && !this.S.player.performing && !!this.S.player.perform)),
      run: () => {
        const p = this.S.player;
        if (this.crouched) void p.perform?.('kneel', 0);
        else if (this.low !== null) void p.perform?.('kneel', 120, { face: this.low });
      },
    });
  }

  reset() { this.stop(); this.treeAt = [Infinity, 0]; }
  private stop() {
    if (this.crouched) void this.S.player.perform?.('kneel', 0);
    this.on = false; this.low = null; this.around = this.screened = this.t = 0;
  }

  update(dt: number, lost: boolean) {
    const p = this.S.player;
    if (!lost || p.mode !== 'foot' || this.h.indoors) { if (this.on) this.stop(); return; }
    this.on = true; this.screened -= dt;
    if ((this.t -= dt) > 0) return;
    this.t = 0.25;
    const { x, y, z } = p.position;
    this.boxes.length = 0;
    for (const v of this.S.vehicles?.near(x, z, 45) ?? []) {
      if (v.size.x < 1.4 || v.size.y < 1.1 || Math.abs(v.position.y - y) > 4) continue;
      const [fx, fz] = yawForward(v.yaw);
      this.boxes.push({ x: v.position.x, y: v.position.y, z: v.position.z, fx, fz, hw: v.size.x / 2 - 0.1, hl: v.size.z / 2 - 0.15, h: v.size.y, tall: v.size.y >= 1.85 });
    }
    this.folk.length = 0; this.around = 0;
    for (const q of this.S.pedestrians?.near(x, z, 20) ?? []) {
      const o = q.position;
      if (Math.abs(o.y - y) > 2.5 || q.state === 'down' || q.state === 'flee' || q.state === 'cower') continue;
      this.folk.push(o);
      if (Math.hypot(o.x - x, o.z - z) < CROWD_R) this.around++;
    }
    if (Math.hypot(x - this.treeAt[0], z - this.treeAt[1]) > 10) { this.treeAt = [x, z]; this.trees = this.S.nature?.treesNear(x, z, 40) ?? []; }
    if (!this.crouched) this.low = this.speed < 0.5 ? this.lowCover(x, y, z) : null;
  }

  private lines() {
    if (this.hedges) return this.hedges;
    const H = (this.hedges = new SpatialHash<Hedge>(32));
    for (const p of this.props) {
      if ((p.kind !== 'hedge' && p.kind !== 'wall') || !p.points || (p.height ?? 1.2) < 0.9) continue;
      for (let i = 1; i < p.points.length; i++) {
        const [ax, az] = p.points[i - 1], [bx, bz] = p.points[i];
        H.insert({ ax, az, bx, bz, h: p.height ?? 1.2, leafy: p.kind === 'hedge' }, boundsOf([p.points[i - 1], p.points[i]]));
      }
    }
    return H;
  }

  private lowCover(x: number, y: number, z: number): number | null {
    for (const b of this.boxes) {
      if (b.tall) continue;
      const u = (x - b.x) * b.fx + (z - b.z) * b.fz, v = (z - b.z) * b.fx - (x - b.x) * b.fz;
      if (Math.abs(u) < b.hl + 1.6 && Math.abs(v) < b.hw + 1.6) return yawFromDir(b.x - x, b.z - z);
    }
    for (const s of this.lines().query(x, z, 2)) {
      const [d, t] = off(x, z, s.ax, s.az, s.bx, s.bz);
      if (d < 2) return yawFromDir(s.ax + (s.bx - s.ax) * t - x, s.az + (s.bz - s.az) * t - z);
    }
    for (let i = 0; i < 8; i++) {
      const a = i * 0.785, dx = Math.cos(a), dz = Math.sin(a);
      if (this.wall(x, y, z, dx, dz, 1.8)) return yawFromDir(dx, dz);
    }
    return null;
  }

  private wall(x: number, y: number, z: number, dx: number, dz: number, len: number) {
    const P = this.ctx.physics;
    if (!P) return false;
    const dir = { x: dx, y: 0, z: dz }, m = GROUP.static | GROUP.prop;
    const hit = P.raycast({ x, y: y + 0.85, z }, dir, len, m);
    return !!hit && Math.abs(hit.normal.y) < 0.5 && !/building|home|landmark/.test(hit.tag?.kind ?? '') && !P.raycast({ x, y: y + 1.9, z }, dir, hit.dist + 0.6, m);
  }

  clear(x: number, y: number, z: number, range: number) {
    if (!this.on) return true;
    const p = this.S.player.position, d = Math.hypot(p.x - x, p.z - z), low = this.crouched;
    if (d < 4) return true;
    const hide = (why: string) => { this.screened = 1.5; this.why = why; return false; };
    for (const b of this.boxes) {
      if (Math.abs(b.y - y) > 4) continue;
      if (b.tall ? through(b, x, z, p.x, p.z) : low && Math.hypot(b.x - p.x, b.z - p.z) < 6 && through(b, x, z, p.x, p.z)) return hide(b.h > 2.4 ? 'Hidden behind a large vehicle' : 'Hidden behind a vehicle');
    }
    for (const s of this.lines().query(p.x, p.z, 25)) {
      if ((low || (s.leafy && s.h >= 1.5)) && cross(x, z, p.x, p.z, s)) return hide(s.leafy ? 'Hidden behind a hedge' : 'Hidden behind a wall');
    }
    let r = Math.min(range, crowdReach(this.around, this.speed, this.h.wanted.level));
    if (d > r) return hide('Screened by people');
    let k = 1, leafy = 0;
    for (const o of this.folk) { const [e, t] = off(o.x, o.z, x, z, p.x, p.z); if (e < 0.7 && t > 0.1 && t < 0.95) k *= 0.75; }
    for (const t of this.trees) {
      const [e, s] = off(t.x, t.z, x, z, p.x, p.z);
      if (s <= 0.05 || s >= 0.98) continue;
      if (t.evergreen && e < t.radius * 0.7) leafy += 1;
      else if (e < Math.max(0.5, t.trunk + 0.3)) leafy += 0.4;
    }
    r = range * Math.max(0.4, k) * Math.max(0.25, 1 - leafy * 0.45);
    if (low) r *= 0.6;
    if (d > r) return leafy < 0.8 && k === 1 ? false : hide(leafy >= 0.8 ? 'Hidden among the trees' : 'Screened by people');
    if (low && this.wall(p.x, p.y, p.z, (x - p.x) / d, (z - p.z) / d, 3)) return hide('Hidden behind cover');
    return true;
  }
}

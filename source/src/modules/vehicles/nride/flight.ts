import type { Object3D } from 'three/webgpu';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character, TumbleWay } from '../../characters/api.ts';
import type { FallOptions } from '../twowheel/fall.ts';
import { clamp, smooth } from '../twowheel/model.ts';

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle, FLOOR = GROUP.ground | SOLID;
const DOWN = { x: 0, y: -1, z: 0 }, UP = { x: 0, y: 1, z: 0 };
const TALLEST = 1.7, DEEPEST = 3.1;
const BUDGET = 3.7;
const LIE = 1.05, RISE = 0.9, CLIP_UP = 0.85, LANDS = 0.39;

export type ThrowKind = 'over' | 'on' | 'crumple';
interface Mount { readonly position: V3; readonly yaw: number; readonly body?: RAPIER.RigidBody | null }

interface Plan {
  kind: ThrowKind;
  x: number; z: number; g: number; dx: number; dz: number;
  land: number; rest: number; landY: number; restY: number;
  lift: number;
  near: number; far: number; top: number;
  air: number; slide: number;
}

class Probe {
  ctx: Ctx; skip?: RAPIER.RigidBody;
  constructor(ctx: Ctx, skip?: RAPIER.RigidBody) { this.ctx = ctx; this.skip = skip; }
  ray(x: number, y: number, z: number, dx: number, dz: number, d: number, mask: number = SOLID) {
    return this.ctx.physics.raycast({ x, y, z }, { x: dx, y: 0, z: dz }, d, mask, this.skip);
  }
  below(x: number, from: number, z: number, d = 6) {
    const h = this.ctx.physics.raycast({ x, y: from, z }, DOWN, d, FLOOR, this.skip);
    return h ? h.point.y : NaN;
  }
  roofed(x: number, y: number, z: number, d: number) { return !!this.ctx.physics.raycast({ x, y, z }, UP, d, SOLID, this.skip); }
  footing(x: number, g: number, z: number, home: V3) {
    const h = this.ctx.physics.raycast({ x, y: g + 1, z }, DOWN, 2.4, FLOOR, this.skip);
    if (!h) return NaN;
    const y = h.point.y;
    if (!(y > g - 1.2 && y < g + 0.5)) return NaN;
    if (h.tag?.kind === 'vehicle' || h.normal.y < 0.8 || (h.collider.collisionGroups() >>> 16) & GROUP.prop) return NaN;
    if (this.ctx.services.world?.surfaceAt(x, z, y) === 'water') return NaN;
    const geo = this.ctx.geo;
    if (geo?.buildingAt?.(x, z) && !geo.buildingAt(home.x, home.z)) return NaN;
    if (this.roofed(x, y + 0.2, z, 2)) return NaN;
    return y;
  }
}

function face(P: Probe, x: number, g: number, z: number, dx: number, dz: number, d: number) {
  let best = null;
  for (const h of [0.45, 0.7, 1.0]) {
    const q = P.ray(x, g + h, z, dx, dz, d);
    if (q && (!best || q.dist < best.dist)) best = q;
  }
  return best;
}

function across(P: Probe, B: V3, g: number, dx: number, dz: number, sp: number, near: number): Plan | null {
  const at = (s: number) => [B.x + dx * s, B.z + dz * s] as const;
  const reach = near + DEEPEST + 1.5;
  for (const w of [-0.3, 0, 0.3]) for (const h of [TALLEST + 0.05, TALLEST + 0.6]) {
    if (P.ray(B.x - dz * w, g + h, B.z + dx * w, dx, dz, reach)) return null;
  }
  let top = 0, far = near;
  for (let s = near + 0.05; s <= near + DEEPEST + 0.3; s += 0.15) {
    const [x, z] = at(s), y = P.below(x, g + TALLEST + 0.3, z, TALLEST + 2) - g;
    if (y > 0.4) { top = Math.max(top, y); far = s; }
    else if (s - far > 0.6) break;
  }
  for (let h = 0.5; h <= TALLEST; h += 0.15) if (P.ray(B.x, g + h, B.z, dx, dz, near + 0.8)) top = Math.max(top, h + 0.1);
  const end = far + 0.6, [ex, ez] = at(end), back = face(P, ex, g, ez, -dx, -dz, end - near + 0.05);
  if (back) far = Math.max(far, end - back.dist);
  if (far - near > DEEPEST || top > TALLEST) return null;
  const land = Math.max(far + 0.8, Math.min(sp * 0.26, 3.3));
  let rest = Math.max(land, Math.min(land + clamp((sp - 6) * 0.15, 0.4, 1.2), 5.2));
  const [lx, lz] = at(land);
  const landY = P.footing(lx, g, lz, B);
  if (Number.isNaN(landY)) return null;
  const ahead = face(P, lx, landY, lz, dx, dz, rest - land + 1);
  if (ahead) rest = land + Math.max(0, ahead.dist - 1);
  if (ahead && ahead.dist < 0.9) return null;
  let [rx, rz] = at(rest), restY = P.footing(rx, g, rz, B);
  if (!(Math.abs(restY - landY) < 0.4)) { rest = land; [rx, rz] = at(rest); restY = landY; }
  for (const k of [-1, 1]) if (P.ray(rx, restY + 0.5, rz, -dz * k, dx * k, 0.45)) return null;
  const lift = Math.max(clamp(0.85 + sp * 0.035, 1.15, 1.3), top + 0.2);
  for (const s of [0, near, (near + far) / 2, far]) { const [x, z] = at(s); if (P.roofed(x, g + top + 0.1, z, lift - top + 1.3)) return null; }
  const air = clamp(land / clamp(sp * 0.62, 5.5, 8), 0.6, 0.8);
  return { kind: 'over', x: B.x, z: B.z, g, dx, dz, land, rest, landY, restY, lift, near, far, top, air, slide: 0.35 };
}

function onward(P: Probe, B: V3, g: number, dx: number, dz: number, sp: number, side: number): Plan | null {
  const land = clamp(sp * 0.3, 2, 3.8);
  let rest = land + clamp(sp * 0.15, 0.6, 2);
  const out = side * 0.9, len = Math.hypot(rest, out), ux = (dx * rest - dz * out) / len, uz = (dz * rest + dx * out) / len;
  const q = face(P, B.x, g, B.z, ux, uz, len + 1);
  const L = q ? q.dist - 1 : len;
  if (L < 2) return null;
  const l = Math.min(land, L);
  rest = L;
  const landY = P.footing(B.x + ux * l, g, B.z + uz * l, B), restY = P.footing(B.x + ux * rest, g, B.z + uz * rest, B);
  if (Number.isNaN(landY) || Number.isNaN(restY) || P.roofed(B.x, g + 0.5, B.z, 2.2)) return null;
  return { kind: 'on', x: B.x, z: B.z, g, dx: ux, dz: uz, land: l, rest, landY, restY, lift: 0.75, near: 0, far: 0, top: 0, air: 0.5, slide: 0.4 };
}

function crumple(P: Probe, B: V3, g: number, dx: number, dz: number, nx: number, nz: number, near: number, side: number): Plan | null {
  let tx = -nz, tz = nx;
  const along = tx * dx + tz * dz, right = -tx * dz + tz * dx;
  if ((Math.abs(along) > 0.25 ? along : right * side) < 0) { tx = -tx; tz = -tz; }
  for (const k of [1, -1]) {
    const ox = tx * k * 1.0 + nx * 0.25, oz = tz * k * 1.0 + nz * 0.25, d = Math.hypot(ox, oz), ux = ox / d, uz = oz / d;
    if (P.ray(B.x, g + 0.6, B.z, ux, uz, d + 0.6)) continue;
    const y = P.footing(B.x + ux * d, g, B.z + uz * d, B);
    if (Number.isNaN(y)) continue;
    return { kind: 'crumple', x: B.x, z: B.z, g, dx: ux, dz: uz, land: d, rest: d, landY: y, restY: y, lift: 0.55, near, far: near, top: 0, air: 0.5, slide: 0 };
  }
  return null;
}

export class Flight {
  readonly kind: ThrowKind;
  readonly side: number;
  yaw: number;
  landed = false;
  private p: Plan;
  private bike: Mount;
  private probe: Probe;
  private t = 0;
  private mx: number; private mz: number;
  private way: TumbleWay;
  private clips = true;
  private who: Character | null = null;
  private pace = 1;
  private back = -1;
  private backFor = 0;
  private from = { x: 0, y: 0, z: 0 };
  private vaulting = false;

  private constructor(p: Plan, bike: Mount, probe: Probe, mx: number, mz: number, side: number) {
    this.p = p; this.kind = p.kind; this.bike = bike; this.probe = probe; this.mx = mx; this.mz = mz;
    const [fx, fz] = yawForward(bike.yaw);
    if (p.kind === 'crumple') {
      this.side = p.dx * -fz + p.dz * fx > 0 ? -1 : 1;
      this.yaw = yawFromDir(mx, mz);
      this.way = 'back';
    } else {
      this.side = side;
      this.yaw = yawFromDir(p.dx, p.dz);
      this.way = 'forward';
    }
  }

  static plan(ctx: Ctx, bike: Mount, v: V3, side: number): Flight | null {
    const sp = Math.hypot(v.x, v.z), [fx, fz] = yawForward(bike.yaw);
    if (sp < 5.5 || !ctx.physics) return null;
    const mx = v.x / sp, mz = v.z / sp;
    if (mx * fx + mz * fz < 0.5) return null;
    const B = bike.position, P = new Probe(ctx, bike.body ?? undefined);
    let g = P.below(B.x, B.y + 0.5, B.z, 2);
    if (Number.isNaN(g)) return null;
    g = Math.min(g, B.y + 0.1);
    const hit = face(P, B.x, g, B.z, mx, mz, 2.6);
    let p: Plan | null = null;
    if (!hit) {
      const l = bike.body?.isValid() ? bike.body.linvel() : { x: 0, z: 0 };
      if (Math.hypot(l.x, l.z) > 6) return null;
      p = onward(P, B, g, mx, mz, sp, -side);
    } else {
      if (sp >= 7) p = across(P, B, g, mx, mz, sp, hit.dist);
      if (!p) {
        let nx = hit.normal.x, nz = hit.normal.z; const n = Math.hypot(nx, nz);
        if (n < 0.5) { nx = -mx; nz = -mz; } else { nx /= n; nz /= n; }
        p = crumple(P, B, g, mx, mz, nx, nz, hit.dist, -side);
      }
    }
    return p ? new Flight(p, bike, P, mx, mz, side) : null;
  }

  fit(o: FallOptions & { daze?: number }): FallOptions {
    const daze = o.daze ?? 0, p = this.p, spent = p.air + p.slide;
    this.backFor = p.kind === 'crumple' ? 0.15 : clamp(p.rest / 6, 0.5, 0.9);
    let lie = Math.max(spent + 0.25, LIE + daze * 0.65), rise = RISE + daze * 0.35;
    const spare = BUDGET - this.backFor - 0.1;
    if (lie + rise > spare) { rise = Math.min(rise, 0.9); lie = Math.max(spent + 0.1, Math.min(lie, spare - rise)); }
    return { ...o, lie, rise };
  }

  begin(who: Character, ctx: Ctx) {
    this.who = who;
    who.object.rotation.order = 'YXZ';
    const clip: Anim = `tumble_${this.way}`;
    this.clips = !!ctx.services.characters?.clipInfo?.(clip);
    if (this.clips) { who.play(clip); this.pace = (LANDS - 0.12) / this.p.air; }
    else { who.play('down'); this.yaw = wrapAngle(this.yaw + (this.way === 'forward' ? Math.PI : 0)); }
    who.update(0.12);
  }

  get rate() { return this.pace; }

  step(pos: V3, dt: number) {
    const p = this.p;
    this.t += dt;
    const u = Math.min(1, this.t / p.air);
    let s: number, y: number, push = 0;
    if (p.kind === 'crumple') {
      s = p.land * smooth(0.25, 1, u);
      push = Math.min(0.45, Math.max(0, p.near - 0.45)) * Math.sin(Math.PI * Math.min(1, u * 1.4));
      y = p.g + (p.landY - p.g) * u + 0.15 * (1 - u) + p.lift * 4 * u * (1 - u) * 0.5;
    } else if (u < 1) {
      s = p.land * u;
      y = p.g + (p.landY - p.g) * u + this.height(s, u);
    } else {
      const w = Math.min(1, (this.t - p.air) / p.slide);
      s = p.land + (p.rest - p.land) * (1 - (1 - w) ** 2);
      y = p.landY + (p.restY - p.landY) * w;
    }
    pos.x = p.x + p.dx * s + this.mx * push; pos.z = p.z + p.dz * s + this.mz * push; pos.y = y;
    if (u >= 1 && !this.landed) { this.landed = true; this.pace = 1; return true; }
    return false;
  }

  private height(s: number, u: number) {
    const p = this.p, start = 0.35;
    if (p.kind === 'on') return start * (1 - u) + p.lift * 4 * u * (1 - u);
    const a = Math.max(0.3, p.near - 0.2), b = Math.max(a, p.far);
    if (s < a) { const k = s / a; return start + (p.lift - start) * (1 - (1 - k) ** 2); }
    if (s < b) return p.lift + 0.12 * Math.sin(Math.PI * (s - a) / Math.max(0.01, b - a));
    const k = (s - b) / Math.max(0.01, p.land - b);
    return p.lift * (1 - k * k);
  }

  rise(span: number) {
    if (!this.clips || !this.who) return false;
    this.who.play(`tumble_${this.way}_up`);
    this.pace = CLIP_UP / span;
    return true;
  }

  home(pos: V3, dt: number, hurry: boolean) {
    const p = this.p, B = this.bike.position, [fx, fz] = yawForward(this.bike.yaw);
    const near = -this.side, tx = B.x - fz * near * 0.6, tz = B.z + fx * near * 0.6;
    if (Math.hypot(B.x - p.x, B.z - p.z) > 4) return 0;
    if (this.back < 0) {
      this.back = 0; this.pace = 1; this.from = { x: pos.x, y: pos.y, z: pos.z };
      if (hurry) this.backFor *= 0.75;
    }
    this.back += dt;
    const u = Math.min(1, this.back / this.backFor);
    this.yaw = wrapAngle(this.yaw + wrapAngle(yawFromDir(tx - this.from.x, tz - this.from.z) - this.yaw) * Math.min(1, dt * 16));
    const x = this.from.x + (tx - this.from.x) * u, z = this.from.z + (tz - this.from.z) * u;
    let y = this.from.y + (B.y - this.from.y) * u;
    if (p.kind === 'over') {
      const s = (x - p.x) * p.dx + (z - p.z) * p.dz;
      const k = smooth(p.near - 0.7, p.near, s) * (1 - smooth(p.far, p.far + 0.7, s));
      y = Math.max(y, y + (p.g + p.top - 0.25 - y) * k);
      if (k > 0.05 && !this.vaulting) { this.vaulting = true; this.who?.oneShot?.('vault', { seconds: Math.max(0.35, ((p.far - p.near + 1.4) / p.rest) * this.backFor) }); }
    }
    pos.x = x; pos.y = y; pos.z = z;
    return u >= 1 ? 0 : Math.max(3.5, Math.hypot(tx - this.from.x, tz - this.from.z) / this.backFor);
  }

  show(o: Object3D) {
    if (!this.clips || this.kind === 'crumple' || this.back >= 0) { o.rotation.x = 0; return; }
    const u = this.t / this.p.air, tip = (this.kind === 'over' ? 1.1 : 0.5) * Math.sin(Math.PI * clamp(u, 0, 1));
    const h = 0.7, fwd = h * Math.sin(tip);
    o.rotation.x = -tip;
    o.position.x -= this.p.dx * fwd; o.position.z -= this.p.dz * fwd; o.position.y += h * (1 - Math.cos(tip));
  }
}

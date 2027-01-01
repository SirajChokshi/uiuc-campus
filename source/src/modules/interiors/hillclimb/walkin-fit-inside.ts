
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { RAPIER, type V3 } from '../../../core/physics.ts';
import { BODY, Shell, gapTo, solid, type Solid } from '../climb/clear-b-body.ts';
import { levelAt, ofWell } from '../climb/sidegrade-well.ts';
import type { Stair } from '../furnish.ts';
import type { Exit, Plan } from '../plan.ts';
import type { Doorway } from './walkin-api.ts';
import { landInside } from './walkin-cross-fit.ts';
import { onLeg, type Leg } from './walkin-fit-way.ts';

const STAND = BODY + 0.08, PASS = BODY;
const AROUND = 9;
const FURTHEST = 9;
const AHEAD = 1.4;
export const VIEW = 2;
const SIGHT = 6;
const ASKEW = 0.2;
const SEAM = 0.35, PAST = 0.25, CARRY = 1.1;
const SHUNNED = /^(restroom|bathroom|elevator|reserved)$/;
const STRAIGHT = Math.SQRT1_2 - 0.01;

interface Box { b: Solid; h: number }

export function builtSolids(plan: Plan, y: number, held: Iterable<{ desc: RAPIER.ColliderDesc }>): Solid[] {
  const out: Solid[] = [], F = plan.frame;
  for (const { desc } of held) {
    const s = desc.shape as RAPIER.Shape & { halfExtents?: V3; vertices?: Float32Array }, c = desc.translation, q = desc.rotation;
    if (s.type === RAPIER.ShapeType.Cuboid && s.halfExtents) {
      const e = s.halfExtents;
      if (c.y + e.y < y + 0.3 || c.y - e.y > y + 1.7) continue;
      const [x, z] = F.toLocal(c.x, c.z);
      if (c.y + e.y < y + Math.max(0, levelAt(plan, x, z)) + 0.3) continue;
      if (ofWell(plan, x, c.y - y, z, e.x * 2, e.y * 2, e.z * 2)) continue;
      out.push(solid(x, z, e.x * 2, e.z * 2, 2 * Math.atan2(q.y, q.w) - F.angle));
    } else if (s.type === RAPIER.ShapeType.ConvexPolyhedron && s.vertices) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, lo = Infinity, hi = -Infinity;
      for (let i = 0; i + 2 < s.vertices.length; i += 3) {
        const [x, z] = F.toLocal(s.vertices[i] + c.x, s.vertices[i + 2] + c.z), h = s.vertices[i + 1] + c.y;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      if (hi > y - 0.5 && lo < y + 1.7) out.push(solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0));
    }
  }
  return out;
}

export class Around {
  readonly walls: Solid[];
  readonly props: Box[] = [];
  private plan: Plan;
  constructor(plan: Plan, shell: Shell, stairs: readonly Stair[], [x, z]: XZ, built?: readonly Solid[]) {
    this.plan = plan;
    this.walls = shell.near(x, z, AROUND);
    const add = (b: Solid, h: number) => { if (b.x0 < x + AROUND && b.x1 > x - AROUND && b.z0 < z + AROUND && b.z1 > z - AROUND) this.props.push({ b, h }); };
    for (const it of plan.items) {
      if (!it.solid || it.y > 1.7 || Math.abs(it.x - x) > AROUND + it.w + it.d || Math.abs(it.z - z) > AROUND + it.w + it.d) continue;
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
      if (it.kind === 'hoop') add(solid(it.x + s * (it.d / 2 - 0.5), it.z + c * (it.d / 2 - 0.5), 1, 1, it.yaw), 1.8);
      else if (it.parts) { for (const [px, pz, w, h, d] of it.parts) if (it.y + h > 0.3) add(solid(it.x + px * c + pz * s, it.z - px * s + pz * c, w, d, it.yaw), it.y + h); }
      else add(solid(it.x, it.z, it.w, it.d, it.yaw), it.y + (it.kind === 'stage' ? it.h : Math.max(it.h, 0.5)));
    }
    for (const s of stairs) {
      const [fx, fz] = yawForward(s.yaw), len = s.run + s.half;
      add(solid(s.o[0] + (fx * len - fz * s.back) / 2, s.o[1] + (fz * len + fx * s.back) / 2, s.w + s.back, len, s.yaw), 2);
    }
    if (built) for (const b of extra(this.walls, this.props, built, x, z)) add(b, 2);
  }
  room(x: number, z: number, most = 1) {
    let m = most;
    for (const b of this.walls) if (x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m) m = Math.min(m, gapTo(b, x, z));
    for (const { b } of this.props) if (x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m) m = Math.min(m, gapTo(b, x, z));
    return m;
  }
  sees(x: number, z: number, ux: number, uz: number) {
    const tall = (this.tall ??= [...this.walls, ...this.props.filter((q) => q.h > 1.7).map((q) => q.b)]);
    return sightOf(tall, x, z, ux, uz);
  }
  private tall?: Solid[];
  joined(x: number, z: number) {
    const P = this.plan, g = P.grid, k = g.idx(x, z);
    if (k < 0 || P.cellRoom[k] < 0 || P.rooms[P.cellRoom[k]].kind === 'reserved') return false;
    if (P.reach[k]) return true;
    if (!P.block[k]) return false;
    for (const o of [1, -1, g.w, -g.w, g.w + 1, g.w - 1, 1 - g.w, -1 - g.w]) if (P.reach[k + o]) return true;
    return false;
  }
  kind(x: number, z: number) { const k = this.plan.grid.idx(x, z); return k < 0 ? '' : this.plan.rooms[this.plan.cellRoom[k]]?.kind ?? ''; }
  run(x: number, z: number, ux: number, uz: number, most: number, need = PASS) {
    let d = 0;
    while (d < most - 1e-6) {
      const px = x + ux * (d + 0.1), pz = z + uz * (d + 0.1), k = this.plan.grid.idx(px, pz);
      if (k < 0 || this.plan.cellRoom[k] < 0 || this.room(px, pz, need) < need) break;
      d += 0.1;
    }
    return d;
  }
}

function hit(b: Solid, x: number, z: number, ux: number, uz: number, most: number) {
  const dx = x - b.x, dz = z - b.z;
  let t0 = 0, t1 = most;
  for (let k = 0; k < 2; k++) {
    const o = k ? dx * b.s + dz * b.c : dx * b.c - dz * b.s, v = k ? ux * b.s + uz * b.c : ux * b.c - uz * b.s, h = k ? b.hz : b.hx;
    if (Math.abs(v) < 1e-9) { if (Math.abs(o) > h) return most; continue; }
    let a = (-h - o) / v, e = (h - o) / v;
    if (a > e) { const q = a; a = e; e = q; }
    if (a > t0) t0 = a;
    if (e < t1) t1 = e;
    if (t0 > t1) return most;
  }
  return t0;
}
function sightOf(list: readonly Solid[], x: number, z: number, ux: number, uz: number) {
  const one = (a: number) => { const [vx, vz] = turn(ux, uz, a); let m = SIGHT; for (const b of list) m = hit(b, x, z, vx, vz, m); return m; };
  const p = one(-0.3), q = one(0), r = one(0.3);
  return Math.max(Math.min(p, q), Math.min(Math.max(p, q), r));
}

export function viewAhead(plan: Plan, x: Exit, p: V3, shell = new Shell(plan)) {
  const [lx, lz] = plan.frame.toLocal(p.x, p.z), list = shell.near(lx, lz, SIGHT);
  for (const it of plan.items) if (it.solid && !it.parts && it.y < 1.2 && it.y + it.h > 1.7 && Math.abs(it.x - lx) < SIGHT && Math.abs(it.z - lz) < SIGHT) list.push(solid(it.x, it.z, it.w, it.d, it.yaw));
  return sightOf(list, lx, lz, x.door.n[0], x.door.n[1]);
}

function extra(walls: readonly Solid[], props: readonly Box[], built: readonly Solid[], x: number, z: number) {
  const near = (b: Solid) => b.x0 < x + AROUND && b.x1 > x - AROUND && b.z0 < z + AROUND && b.z1 > z - AROUND;
  const same = (a: Solid, b: Solid) => Math.abs(a.x - b.x) < 0.05 && Math.abs(a.z - b.z) < 0.05 && Math.abs(a.x1 - a.x0 - (b.x1 - b.x0)) < 0.1 && Math.abs(a.z1 - a.z0 - (b.z1 - b.z0)) < 0.1;
  return built.filter((b) => near(b) && !walls.some((w) => same(w, b)) && !props.some((p) => same(p.b, b)));
}

export function staysClear(plan: Plan, l: Leg, built: readonly Solid[]) {
  const [ex, ez] = plan.frame.toLocal(l.x, l.z), R = l.len + Math.abs(l.lean) + 2;
  const near = built.filter((b) => b.x0 < ex + R && b.x1 > ex - R && b.z0 < ez + R && b.z1 > ez - R);
  const room = (t: number) => { const p = onLeg(l, t), [x, z] = plan.frame.toLocal(p.x, p.z); let m = 1; for (const b of near) m = Math.min(m, gapTo(b, x, z)); return m; };
  if (room(l.len) < BODY + 0.03) return false;
  for (let t = Math.max(l.land, l.len - CARRY); t < l.len + 0.8; t += 0.15) if (t > 0.7 || l.keep === 0) { if (room(t) < BODY - 0.05) return false; }
  return true;
}

function soup(plan: Plan, A: Around, [cx, cz]: XZ, y: number) {
  const g = plan.grid, v: number[] = [], i: number[] = [], R = AROUND - 1;
  const i0 = Math.max(0, g.ci(cx - R)), i1 = Math.min(g.w - 1, g.ci(cx + R)), j0 = Math.max(0, g.cj(cz - R)), j1 = Math.min(g.h - 1, g.cj(cz + R));
  const has = (k: number) => plan.cellRoom[k] >= 0 && plan.rooms[plan.cellRoom[k]].kind !== 'reserved';
  for (let j = j0; j <= j1; j++) for (let a = i0; a <= i1; a++) {
    if (!has(j * g.w + a)) continue;
    let b = a;
    while (b < i1 && has(j * g.w + b + 1)) b++;
    const x0 = g.x0 + a * g.cell, x1 = g.x0 + (b + 1) * g.cell, z0 = g.z0 + j * g.cell, z1 = z0 + g.cell, n = v.length / 3;
    for (const [px, pz] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) { const [wx, wz] = plan.frame.toWorld(px, pz); v.push(wx, y, wz); }
    i.push(n, n + 1, n + 2, n, n + 2, n + 3);
    a = b;
  }
  const box = (b: Solid, h: number) => { const [wx, wz] = plan.frame.toWorld(b.x, b.z); return { c: { x: wx, y: y + h / 2, z: wz }, s: { x: b.hx * 2, y: h, z: b.hz * 2 }, yaw: Math.atan2(b.s, b.c) + plan.frame.angle }; };
  return { v: Float32Array.from(v), i: Uint32Array.from(i), boxes: [...A.walls.map((b) => box(b, 2.5)), ...A.props.map((p) => box(p.b, p.h))] };
}

const world = (plan: Plan, [x, z]: XZ, y: number): V3 => { const [wx, wz] = plan.frame.toWorld(x, z); return { x: wx, y, z: wz }; };
const turn = (ux: number, uz: number, a: number): XZ => { const c = Math.cos(a), s = Math.sin(a); return [ux * c - uz * s, ux * s + uz * c]; };

export function innerLeg(plan: Plan, x: Exit, y: number, shell = new Shell(plan), stairs: readonly Stair[] = [], known?: { reach: number; lean?: number }, built?: readonly Solid[], no: (why: string) => null = () => null, may: (nx: number, nz: number) => boolean = () => true): Leg | null {
  const d = x.door, [ax, az] = d.at, [ix, iz] = d.n;
  if (d.w < 0.6) return no('inside');
  const A = new Around(plan, shell, stairs, d.at, built);
  const at = (r: number, s: number): XZ => [ax + ix * r + iz * s, az + iz * r - ix * s];
  const own = A.kind(...at(0.5, 0)) || plan.rooms[d.a]?.kind || '';
  const fits = (p: XZ, need = STAND) => A.joined(p[0], p[1]) && A.room(p[0], p[1]) >= need && (!SHUNNED.test(A.kind(p[0], p[1])) || SHUNNED.test(own));

  let spot: XZ | null = null, half = 0.15;
  if (known && fits(at(known.reach, known.lean ?? 0))) { spot = at(known.reach, known.lean ?? 0); half = known.lean ? 0.1 : Math.max(0.1, Math.min(0.4, d.w / 2 - BODY - 0.1)); }
  if (!spot) {
    const door = world(plan, d.at, y), back = world(plan, at(-1, 0), y), home = x.spot;
    const frame = { at: door, nx: back.x - door.x, nz: back.z - door.z, width: Math.max(0.9, d.w), in: world(plan, home, y) } as Doorway;
    const got = landInside(frame, soup(plan, A, d.at, y));
    if (got?.joined) {
      for (const more of [0.3, 0.15, 0]) {
        const p = at(got.inner + more, got.side);
        if (fits(p, more ? STAND : BODY + 0.04) && (!more || A.run(...at(got.inner, got.side), ix, iz, more) >= more - 1e-6)) { spot = p; half = Math.max(0.05, Math.min(0.4, got.half)); break; }
      }
    }
  }
  if (!spot) for (const home of [x.spot, x.land]) {
    if (!home || spot || Math.hypot(home[0] - ax, home[1] - az) > FURTHEST) continue;
    for (let r = 0; r <= 1.2 && !spot; r += 0.2) for (let k = 0; k < (r ? 12 : 1); k++) {
      const p: XZ = [home[0] + Math.cos(k * 0.5236) * r, home[1] + Math.sin(k * 0.5236) * r];
      if (fits(p)) { spot = p; break; }
    }
  }
  if (!spot) return no('inside');

  const r = (spot[0] - ax) * ix + (spot[1] - az) * iz, s = (spot[0] - ax) * iz - (spot[1] - az) * ix;
  const toWorld = (ux: number, uz: number): XZ => { const { c, s: q } = plan.frame; return [ux * c + uz * q, -ux * q + uz * c]; };
  const leg = (o: XZ, u: XZ, len: number, lean: number, seam: number, w: number, keep: number): Leg => {
    const [wx, wz] = plan.frame.toWorld(o[0], o[1]), [nx, nz] = toWorld(u[0], u[1]);
    return { x: wx, y, z: wz, nx, nz, len, lean, endY: y, seam, land: Math.min(len, seam + PAST), half: w, keep };
  };

  const far = Math.hypot(r, s);
  let straight: Leg | null = null;
  if (r >= 0.6 && Math.abs(s) <= Math.max(0.5, r * 0.6)) {
    const ux = (spot[0] - ax) / far, uz = (spot[1] - az) / far;
    const free = A.run(spot[0], spot[1], -ux, -uz, far, 0.2);
    if (far - free <= 0.75) {
      const seam = Math.max(SEAM, Math.min(r - 0.4, (far - free) * 0.6), r - CARRY - PAST);
      const clear = A.run(spot[0], spot[1], ix, iz, 3);
      let w = half;
      while (w > 0.05 && Math.min(A.room(...at(r, s + w)), A.room(...at(r, s - w))) < PASS) w -= 0.05;
      const keep = clear >= 2.5 ? 0.6 : 0.2;
      if (Math.abs(s) <= ASKEW) straight = leg(d.at, d.n, r, -s, seam, Math.max(0.05, w), keep);
      else {
        const back = Math.min(r - seam, A.run(spot[0], spot[1], -ix, -iz, r - seam));
        straight = leg(at(r - back - SEAM, s), d.n, back + SEAM, 0, SEAM, Math.max(0.05, w), keep);
      }
      if (clear >= AHEAD - 0.5 && A.sees(spot[0], spot[1], ix, iz) >= VIEW) return straight;
    }
  }

  const well = A.kind(spot[0], spot[1]) === 'stairs';
  let best: { u: XZ; back: number; sees: number } | null = null, top = -Infinity, barred = false;
  for (let k = 0; k < 16; k++) {
    const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
    if (Math.abs(a) > 2.4) break;
    const u = turn(ix, iz, a);
    if (!may(...toWorld(u[0], u[1]))) continue;
    const run = A.run(spot[0], spot[1], u[0], u[1], 3);
    if (run < 0.8) continue;
    const back = A.run(spot[0], spot[1], -u[0], -u[1], 2.5);
    if (back >= 2.5 - 1e-6) continue;
    if (well && Math.cos(a) < STRAIGHT) { barred = true; continue; }
    const home = far > 0.3 ? (u[0] * (spot[0] - ax) + u[1] * (spot[1] - az)) / far : 1;
    const sees = A.sees(spot[0], spot[1], u[0], u[1]);
    const score = Math.min(run, 2) - Math.abs(a) * 1.4 - (Math.cos(a) < STRAIGHT ? 1.5 : 0) + home * 0.5 - back * 0.5 + Math.min(sees, 4) * 0.5 - (sees < VIEW ? 4 : 0);
    if (score > top) { top = score; best = { u, back, sees }; }
  }
  if (!best) return straight ?? no(barred ? 'stairwell' : 'inside');
  if (straight && best.sees < VIEW) return straight;
  const [vx, vz] = best.u, len = best.back + 0.5, l = leg([spot[0] - vx * len, spot[1] - vz * len], best.u, len, 0, 0.5, 0.08, 0);
  l.land = Math.max(l.land, len - CARRY);
  return l;
}

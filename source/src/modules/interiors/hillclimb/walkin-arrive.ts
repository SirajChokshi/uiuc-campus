
import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import { BODY, Shell, gapTo, solid, type Solid } from '../climb/clear-b-body.ts';
import { wellAt, wellOf } from '../climb/sidegrade-well.ts';
import { pose, shutDoor, wants, type ShutDoor } from '../fix/doorlook-shut.ts';
import type { Stair } from '../furnish.ts';
import { isCirculation } from '../kinds.ts';
import type { Exit, Plan } from '../plan.ts';
import { leafSpans } from '../v2/doors-leaves.ts';
import { Around } from './walkin-fit-inside.ts';
import { beside, onLeg, type Leg } from './walkin-fit-way.ts';

export const AHEAD = 2.2, NEAR = 1.5;
export const CROWDED = 0.3;
const FAR = 7;
const WIDE = 1, RAYS = 15, RING = 96;
const TALL = 1.5;
const ON = 1;
const BOOM = 2.2, SHOULDER = 0.6;
const SEAM = 0.5, PAST = 0.2, CARRY = 0.5;
const BACK = 2.5;
const SPOTS: XZ[] = [[0, 0]];
for (const f of [0, 0.5, 1, 1.5, -0.3]) for (const s of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2, -2]) if (f || s) SPOTS.push([f, s]);
const TURNS = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.15, -1.15, Math.PI / 2, -Math.PI / 2];
const OFFS = Array.from({ length: RAYS }, (_, i) => Math.atan((((i + 0.5) / RAYS) * 2 - 1) * WIDE));
const SHUN = /^(restroom|bathroom|storage|mechanical|elevator|kitchen_pro|reserved|bedroom|dorm|locker)$/;

function hit(b: Solid, x: number, z: number, dx: number, dz: number, most: number) {
  const px = x - b.x, pz = z - b.z;
  const u = px * b.c - pz * b.s, v = px * b.s + pz * b.c, du = dx * b.c - dz * b.s, dv = dx * b.s + dz * b.c;
  let t0 = 0, t1 = most;
  if (Math.abs(du) < 1e-9) { if (Math.abs(u) > b.hx) return most; }
  else { let a = (-b.hx - u) / du, c = (b.hx - u) / du; if (a > c) { const k = a; a = c; c = k; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return most; }
  if (Math.abs(dv) < 1e-9) { if (Math.abs(v) > b.hz) return most; }
  else { let a = (-b.hz - v) / dv, c = (b.hz - v) / dv; if (a > c) { const k = a; a = c; c = k; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return most; }
  return t0;
}

export interface Sight {
  ahead: number;
  near: number;
  walk: number;
  open: number;
  close: number;
}

export const clear = (s: Sight) => s.ahead >= AHEAD && s.near <= CROWDED && s.walk >= 0.75;
const worth = (s: Sight) => Math.min(s.ahead, 5) * 0.7 + s.open * 0.7 - s.near * 5 - s.close * 6 + Math.min(s.walk, 2.5) * 0.6;
const MOST = 5 * 0.7 + 6 * 0.7 + 2.5 * 0.6 + 0.8;

const turn = (ux: number, uz: number, a: number): XZ => { const c = Math.cos(a), s = Math.sin(a); return [ux * c - uz * s, ux * s + uz * c]; };

export class Surround {
  readonly A: Around;
  private plan: Plan; private x: Exit;
  private seen: Solid[];
  private doors: { s: ShutDoor; shut: Solid[]; open: Solid[] }[] = [];
  private behind: boolean;
  constructor(plan: Plan, x: Exit, at: XZ, shell: Shell, stairs: readonly Stair[] = [], built?: readonly Solid[], behind = false) {
    this.plan = plan; this.x = x; this.behind = behind;
    const A = (this.A = new Around(plan, shell, stairs, at, built));
    const list = [...A.walls, ...A.props.filter((q) => q.h >= TALL).map((q) => q.b)];
    for (const q of plan.doors) {
      if (q.kind !== 'door' || q.b < 0 || Math.abs(q.at[0] - at[0]) > 5 || Math.abs(q.at[1] - at[1]) > 5) continue;
      const s = shutDoor(plan, q);
      if (s) { const at = (k: number) => s.leaves.map((l) => { const [x, z, yaw] = pose(l, k); return solid(x, z, l.len, 0.05, yaw); }); this.doors.push({ s, shut: at(s.rest), open: at(1) }); continue; }
      for (const l of leafSpans(plan, q) ?? []) {
        const ex = l.b[0] - l.a[0], ez = l.b[1] - l.a[1], len = Math.hypot(ex, ez);
        if (len > 0.2) list.push(solid((l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2, len, 0.05, Math.atan2(-ez, ex)));
      }
    }
    this.seen = list.map((b) => [gapTo(b, at[0], at[1]), b] as const).filter((q) => q[0] < FAR + 3).sort((m, n) => m[0] - n[0]).map((q) => q[1]);
  }

  cast(x: number, z: number, dx: number, dz: number, most = FAR, more: readonly Solid[] = []) {
    let t = most;
    for (const b of more) t = hit(b, x, z, dx, dz, t);
    for (const b of this.seen) {
      if ((dx > 0 ? b.x0 - x : x - b.x1) > t || (dz > 0 ? b.z0 - z : z - b.z1) > t) continue;
      t = hit(b, x, z, dx, dz, t);
    }
    return t;
  }
  walk(x: number, z: number, dx: number, dz: number, most = 3) {
    let t = 0;
    while (t < most - 1e-6 && this.A.room(x + dx * (t + 0.25), z + dz * (t + 0.25), BODY) >= BODY - 0.03) t += 0.25;
    return t;
  }

  from(x: number, z: number, bx = x, bz = z) {
    const rings = new Map<number, Float32Array>(), near = this.doors.filter((q) => Math.hypot(q.s.d.at[0] - bx, q.s.d.at[1] - bz) < 6).slice(0, 20);
    return (ux: number, uz: number): Sight => {
      let key = 0;
      near.forEach((q, i) => { if (wants(q.s, { x: bx, z: bz, vx: ux * 3, vz: uz * 3, fx: ux, fz: uz })) key |= 1 << i; });
      let ring = rings.get(key), more: Solid[] | undefined;
      if (!ring) rings.set(key, (ring = new Float32Array(RING).fill(-1)));
      const R = ring, ray = (a: number) => {
        const i = ((Math.round((a / (2 * Math.PI)) * RING) % RING) + RING) % RING;
        if (R[i] < 0) { const b = (i / RING) * 2 * Math.PI; more ??= near.flatMap((q, k) => (key & (1 << k) ? q.open : q.shut)); R[i] = this.cast(x, z, Math.cos(b), Math.sin(b), FAR, more); }
        return R[i];
      };
      const a = Math.atan2(uz, ux);
      let l = 0, h = 0, sum = 0, close = 0;
      for (let i = 0; i < RAYS; i++) {
        const t = ray(a + OFFS[i]);
        if (t < NEAR) { if (i < RAYS >> 1) l++; else if (i > RAYS >> 1) h++; else { l += 0.5; h += 0.5; } }
        sum += Math.min(t, 6);
        if (t < NEAR * 1.5) close += 1 - t / (NEAR * 1.5);
      }
      const ahead = Math.min(ray(a), Math.max(ray(a - 0.13), ray(a + 0.13)));
      return { ahead, near: Math.max(l, h) / (RAYS / 2), walk: this.walk(x, z, ux, uz), open: sum / RAYS, close: close / RAYS };
    };
  }

  see(x: number, z: number, ux: number, uz: number, eye = this.from(x, z)(ux, uz)): Sight {
    if (!this.behind) return eye;
    const on = Math.min(ON, eye.walk), bx = x + ux * on, bz = z + uz * on;
    let cx = bx, cz = bz, got = 0;
    for (const s of [SHOULDER, 0]) {
      const n = Math.hypot(BOOM, s), dx = (-ux * BOOM - uz * s) / n, dz = (-uz * BOOM + ux * s) / n, t = Math.min(n, this.cast(bx, bz, dx, dz, n + 0.3) - 0.3);
      if (t > got + 0.3) { got = t; cx = bx + dx * t; cz = bz + dz * t; }
    }
    if (got < 0.5) return eye;
    const c = this.from(cx, cz, bx, bz)(ux, uz);
    return { ...eye, near: Math.max(eye.near, c.near - 0.2), close: Math.max(eye.close, c.close * 0.8) };
  }

  welcome(x: number, z: number, ux: number, uz: number, far: number) {
    const d = Math.max(0, Math.min(far - 0.3, 3.5)), k = this.plan.grid.idx(x + ux * d, z + uz * d), q = k < 0 ? undefined : this.plan.rooms[this.plan.cellRoom[k]];
    if (!q) return 0;
    if (q.i === this.x.door.a) return 0.3;
    return isCirculation(q.kind) ? 0.8 : SHUN.test(q.kind) ? -1.5 : q.kind === 'stairs' ? -0.5 : 0;
  }
}

const local = (plan: Plan, ux: number, uz: number): XZ => { const { c, s } = plan.frame; return [ux * c - uz * s, ux * s + uz * c]; };
const world = (plan: Plan, ux: number, uz: number): XZ => { const { c, s } = plan.frame; return [ux * c + uz * s, -ux * s + uz * c]; };

export interface Ground { plan: Plan; y: number; stairs?: readonly Stair[] }

export function sightAt(g: Ground, x: Exit, p: V3, ux: number, uz: number, shell = new Shell(g.plan), built?: readonly Solid[], behind = false) {
  const at = g.plan.frame.toLocal(p.x, p.z);
  return new Surround(g.plan, x, at, shell, g.stairs ?? [], built, behind).see(at[0], at[1], ...local(g.plan, ux, uz));
}

export const crowded = (g: Ground, x: Exit, p: V3, shell?: Shell, built?: readonly Solid[], behind = false) => !wellOf(g.plan, x) && !clear(sightAt(g, x, p, ...world(g.plan, x.door.n[0], x.door.n[1]), shell, built, behind));

export function clearer(g: Ground, x: Exit, l: Leg, shell = new Shell(g.plan), built?: readonly Solid[], may: (nx: number, nz: number) => boolean = () => true, behind = false): Leg {
  if (wellOf(g.plan, x)) return l;
  const { plan } = g, e = onLeg(l, l.len), at = plan.frame.toLocal(e.x, e.z), [fx, fz] = local(plan, l.nx, l.nz);
  const S = new Surround(plan, x, at, shell, g.stairs ?? [], built, behind), A = S.A;
  const was = S.see(at[0], at[1], fx, fz);
  if (clear(was)) return l;
  const own = A.kind(at[0], at[1]);
  if (own === 'stairs') return l;
  const [ix, iz] = x.door.n, byStairs = (p: XZ, r: number) => plan.links.some((k) => Math.hypot(k.spot[0] - p[0], k.spot[1] - p[1]) < r);

  const turns = byStairs(at, 2.5) ? [0] : was.ahead >= AHEAD && was.walk >= 1.5 ? TURNS.filter((a) => Math.abs(a) <= 0.5) : TURNS;
  let best: { p: XZ; u: XZ; back: number; run: number } | null = null, top = worth(was) + S.welcome(at[0], at[1], fx, fz, was.ahead) + 0.8;
  for (const [f, s] of SPOTS) {
    const moved = Math.hypot(f, s), p: XZ = [at[0] + fx * f - fz * s, at[1] + fz * f + fx * s];
    const shift = moved * 0.6 + Math.max(0, -f);
    if (MOST - shift < top) continue;
    if (moved > 0) {
      const kind = A.kind(p[0], p[1]);
      if (!A.joined(p[0], p[1]) || A.room(p[0], p[1]) < BODY + 0.1 || kind === 'stairs' || (kind !== own && SHUN.test(kind)) || byStairs(p, 1.5) || wellAt(plan, p[0], p[1], 0.4)) continue;
      if (A.run(at[0], at[1], (p[0] - at[0]) / moved, (p[1] - at[1]) / moved, moved) < moved - 0.11) continue;
    }
    const eye = S.from(p[0], p[1]);
    for (const a of turns) {
      const cost = shift + Math.abs(a) * 1.4;
      if (MOST - cost < top) continue;
      const u = turn(fx, fz, a);
      if (!may(...world(plan, u[0], u[1]))) continue;
      const first = eye(u[0], u[1]);
      if (first.walk < 1 || worth(first) + 0.8 - cost < top) continue;
      const back = A.run(p[0], p[1], -u[0], -u[1], BACK);
      if (back >= BACK - 1e-6 && u[0] * ix + u[1] * iz < 0.95) continue;
      const v = S.see(p[0], p[1], u[0], u[1], first);
      const on = Math.min(ON, first.walk - 0.5), later = S.from(p[0] + u[0] * on, p[1] + u[1] * on)(u[0], u[1]);
      const score = worth(v) - Math.max(0, later.near - CROWDED) * 3 + S.welcome(p[0], p[1], u[0], u[1], v.ahead) - cost;
      if (score > top) { top = score; best = { p, u, back, run: v.walk }; }
    }
  }
  if (!best) return l;
  const { p, u, back, run } = best, len = back + SEAM, [wx, wz] = plan.frame.toWorld(p[0] - u[0] * len, p[1] - u[1] * len), [nx, nz] = world(plan, u[0], u[1]);
  const straight = u[0] * ix + u[1] * iz > 0.99;
  const out: Leg = { x: wx, y: g.y, z: wz, nx, nz, len, lean: 0, endY: g.y, seam: SEAM, land: Math.max(SEAM + PAST, len - CARRY), half: 0.08, keep: straight && run >= 2.5 ? 0.4 : 0 };
  if (u[0] * ix + u[1] * iz > 0.85) {
    const [dx, dz] = plan.frame.toWorld(...x.door.at), o = beside(out, dx, dz);
    if (Math.abs(o) > 0.2) out.door = Math.max(-2.4, Math.min(2.4, o));
  }
  return out;
}

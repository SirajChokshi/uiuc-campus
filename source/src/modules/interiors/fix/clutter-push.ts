
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Item } from '../furnish.ts';
import { inPoly } from '../geom.ts';
import type { Mesher } from '../mesher.ts';
import { HALF, type Plan } from '../plan.ts';

const BODY = 0.27;
const ROAM = 1.3, STRAIN = 2.2;
const DRAG = 0.2, LINGER = 0.2;
const CELL = 3;
const KINDS = new Set(['chair', 'office_chair', 'stool', 'trash', 'lamp']);
const TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6];

export const pushable = (it: Item) => KINDS.has(it.kind) && !it.solid && !it.parts && it.y < 0.1 && it.h > 0.25 && Math.max(it.w, it.d) < 1;

let held: { ctx: Ctx; k: number; until: number } | null = null;
export const pushPace = (ctx: Ctx) => (held && held.ctx === ctx && ctx.time < held.until ? held.k : 1);

interface Span { mat: string; a: number; b: number; pos?: THREE.BufferAttribute; nor?: THREE.BufferAttribute; p0?: Float32Array; n0?: Float32Array }
interface Piece { it: Item; r: number; x: number; z: number; turn: number; vx: number; vz: number; spin: number; side: number; idle: number;   slip: number; back: boolean; spans?: Span[]; tile?: THREE.Object3D }
interface Solid { x: number; z: number; c: number; s: number; hw: number; hd: number }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
function put<T>(m: Map<number, T[]>, k: number, v: T) { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); }

function into(o: Solid, x: number, z: number, r: number) {
  const dx = x - o.x, dz = z - o.z, u = Math.abs(dx * o.c - dz * o.s) - o.hw, v = Math.abs(dx * o.s + dz * o.c) - o.hd;
  if (u >= r || v >= r) return 0;
  return u < 0 && v < 0 ? r - Math.max(u, v) : Math.max(0, r - Math.hypot(Math.max(u, 0), Math.max(v, 0)));
}

export class Pushes {
  private ctx: Ctx; private plan: Plan; private y: number;
  private cells = new Map<number, Piece[]>();
  private solids = new Map<number, Solid[]>();
  private byItem = new Map<Item, Piece>();
  private away = new Set<Piece>();
  private people: number[] = [];
  private look = 0; private quiet = 0; private drag = 0; private last = -1;
  private px = NaN; private pz = NaN;
  private draw: (it: Item, x: number, z: number, yaw: number) => boolean = () => false;
  count = 0;

  constructor(ctx: Ctx, plan: Plan, y: number) {
    this.ctx = ctx; this.plan = plan; this.y = y;
    if (plan.rooms.some((r) => r.kind === 'reserved')) return;
    for (const it of plan.items) {
      if (pushable(it)) {
        const r = Math.min(0.3, Math.max(0.16, ((it.w + it.d) / 4) * (it.kind === 'lamp' ? 0.75 : 0.92)));
        const p: Piece = { it, r, x: it.x, z: it.z, turn: 0, vx: 0, vz: 0, spin: 0, side: 1, idle: 0, slip: NaN, back: false };
        this.byItem.set(it, p); put(this.cells, key(Math.floor(it.x / CELL), Math.floor(it.z / CELL)), p);
      } else if (it.solid && it.y < 1 && it.h > 0.2) {
        const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
        for (const [ox, oz, w, , d] of it.parts ?? [[0, 0, it.w, it.h, it.d]]) {
          const o = { x: it.x + ox * c + oz * s, z: it.z - ox * s + oz * c, c, s, hw: w / 2, hd: d / 2 }, e = Math.hypot(w, d) / 2 + 0.3;
          for (let i = Math.floor((o.x - e) / CELL); i <= Math.floor((o.x + e) / CELL); i++) for (let j = Math.floor((o.z - e) / CELL); j <= Math.floor((o.z + e) / CELL); j++) put(this.solids, key(i, j), o);
        }
      }
    }
  }

  merge(it: Item, F: Mesher, m: Mesher, tile: THREE.Object3D) {
    const p = this.byItem.get(it);
    if (p) { p.tile = tile; p.spans = [...m.bufs].map(([mat, b]) => { const a = F.bufs.get(mat)?.n ?? 0; return { mat, a, b: a + b.n }; }); }
    F.add(m);
  }
  attach(draw: (it: Item, x: number, z: number, yaw: number) => boolean) { this.draw = draw; }

  at(it: Item) { const p = this.byItem.get(it); return p ? { x: p.x, z: p.z, yaw: it.yaw + p.turn } : null; }

  dispose() { if (held?.ctx === this.ctx) held = null; }
  get moved() { return this.away.size > 0; }

  private show(p: Piece) {
    const { it } = p;
    if (!p.spans) { this.draw(it, p.x, p.z, it.yaw + p.turn); return; }
    const c = Math.cos(p.turn), s = Math.sin(p.turn);
    for (const q of p.spans) {
      if (!q.pos) {
        const g = (p.tile!.children.find((o) => o.name === q.mat) as THREE.Mesh | undefined)?.geometry;
        if (!g) continue;
        const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined, nor = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
        if (!pos?.array || !nor?.array || pos.count < q.b) continue;
        if (q.b > q.a && Math.hypot(pos.getX(q.a) - it.x, pos.getZ(q.a) - it.z) > 1.5) continue;
        q.pos = pos; q.nor = nor;
        q.p0 = (pos.array as Float32Array).slice(q.a * 3, q.b * 3); q.n0 = (nor.array as Float32Array).slice(q.a * 3, q.b * 3);
      }
      const P = q.pos.array as Float32Array, N = q.nor!.array as Float32Array, p0 = q.p0!, n0 = q.n0!;
      for (let i = 0, k = q.a * 3; i < p0.length; i += 3, k += 3) {
        const x = p0[i] - it.x, z = p0[i + 2] - it.z;
        P[k] = p.x + x * c + z * s; P[k + 2] = p.z - x * s + z * c;
        N[k] = n0[i] * c + n0[i + 2] * s; N[k + 2] = -n0[i] * s + n0[i + 2] * c;
      }
      q.pos.needsUpdate = q.nor!.needsUpdate = true;
    }
  }

  private sunk(p: Piece, x: number, z: number) {
    const r = this.plan.rooms[p.it.room], e = p.r * 0.8;
    let d = 0;
    for (const o of this.solids.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) d += into(o, x, z, e);
    if (r) {
      if (!inPoly(r.poly, x, z)) return d + 1;
      for (const w of r.walls) {
        const sg = w.left === r.i ? 1 : -1, dx = x - w.a[0], dz = z - w.a[1], t = dx * w.dx + dz * w.dz;
        if (t < 0 || t > w.len) continue;
        const gap = (dz * w.dx - dx * w.dz) * sg - (w.left < 0 || w.right < 0 ? 0 : HALF);
        if (gap < e && gap > -0.5) d += (e - gap) * 3;
      }
    }
    return d;
  }

  private taken(p: Piece) {
    const P = this.people;
    for (let i = 0; i < P.length; i += 2) if ((P[i] - p.it.x) ** 2 + (P[i + 1] - p.it.z) ** 2 < 0.3) return true;
    return false;
  }

  private gather(x: number, z: number, far: number) {
    const S = this.ctx.services, f = this.plan.frame, P = this.people;
    P.length = 0;
    const add = (wx: number, wz: number) => { const [a, b] = f.toLocal(wx, wz); P.push(a, b); };
    for (const q of S.pedestrians?.near?.(x, z, far) ?? []) if (Math.abs(q.position.y - this.y) < 1.5) add(q.position.x, q.position.z);
    if (S.indoorlife?.active) for (const q of S.indoorlife.dwellers()) if (!q.moving && Math.abs(q.x - x) < far && Math.abs(q.z - z) < far) add(q.x, q.z);
  }

  private shove(p: Piece, x: number, z: number, ux: number, uz: number, speed: number, dt: number) {
    const reach = BODY + p.r + Math.min(0.06, speed * 0.015);
    let nx = p.x - x, nz = p.z - z;
    const d = Math.hypot(nx, nz);
    if (d >= reach) return false;
    if (d < 1e-3) { nx = -uz; nz = ux; } else { nx /= d; nz /= d; }
    const across = nx * -uz + nz * ux, ahead = nx * ux + nz * uz;
    const fresh = !this.away.has(p) || p.idle > 0.6;
    if (fresh) { p.side = across >= 0 ? 1 : -1; p.slip = NaN; }
    let dx = nx, dz = nz;
    if (ahead > 0 && speed > 0.2) { const k = 1.2 * ahead * p.side; dx += -uz * k; dz += ux * k; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
    const need = reach - d, was = this.sunk(p, p.x, p.z), gone = Math.hypot(p.x - p.it.x, p.z - p.it.z);
    let bx = 0, bz = 0, best = Infinity, mx = 0, mz = 0;
    for (const t of TURNS) {
      const a = t * p.side, c = Math.cos(a), s = Math.sin(a), ex = dx * c - dz * s, ez = dx * s + dz * c;
      if (ex * nx + ez * nz < 0.1) continue;
      const b = (p.x - x) * ex + (p.z - z) * ez, len = -b + Math.sqrt(Math.max(0, b * b + reach * reach - d * d));
      const step = Math.min(len + 0.005, Math.max(need, 0.02) * 2.5 + 0.1), qx = p.x + ex * step, qz = p.z + ez * step;
      const off = Math.hypot(qx - p.it.x, qz - p.it.z), more = Math.max(0, this.sunk(p, qx, qz) - was);
      const cost = more * 20 + Math.max(0, off - ROAM) * 4 + (off > STRAIN ? 50 : 0) + Math.abs(t) * 0.15;
      if (cost < best) { best = cost; bx = qx; bz = qz; mx = ex; mz = ez; }
      if (more < 0.005 && off < ROAM) break;
    }
    if (best > 0.4 || !Number.isNaN(p.slip) || (gone > 0.4 && mx * ux + mz * uz > 0.6)) {
      const home = Math.max(was, this.sunk(p, p.it.x, p.it.z)), R = reach + 0.02, now = Math.atan2(nz, nx);
      let low = Infinity, to = now;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2, ex = Math.cos(a), ez = Math.sin(a), qx = x + ex * R, qz = z + ez * R;
        const fore = ex * ux + ez * uz, off = Math.hypot(qx - p.it.x, qz - p.it.z);
        const cost = Math.max(0, this.sunk(p, qx, qz) - home) * 12 + Math.abs(wrap(a - now)) * 0.5 + (fore > 0.2 ? 2 * fore : 0) + Math.max(0, off - ROAM) * 4 + (off > STRAIN ? 50 : 0)
          + (Number.isNaN(p.slip) ? 0 : Math.abs(wrap(a - p.slip)) * 0.6);
        if (cost < low) { low = cost; to = a; }
      }
      if (low < 50) {
        p.slip = to;
        const most = (Math.max(speed, 2) * 3 * dt) / R, a = now + Math.max(-most, Math.min(most, wrap(to - now)));
        bx = x + Math.cos(a) * R; bz = z + Math.sin(a) * R;
        const l = Math.hypot(bx - p.x, bz - p.z) || 1;
        mx = (bx - p.x) / l; mz = (bz - p.z) / l; best = 0;
      }
    }
    if (best >= 50) return false;
    const go = Math.min(speed, 4) * 0.4 + 0.2;
    p.x = bx; p.z = bz; p.vx = mx * go; p.vz = mz * go; p.idle = 0; p.back = false;
    if (fresh) {
      p.spin = -p.side * (0.6 + Math.min(speed, 4) * 0.3);
      this.count++;
      if (this.quiet <= 0) {
        this.quiet = 0.25;
        const [wx, wz] = this.plan.frame.toWorld(p.x, p.z);
        this.ctx.services.audio?.play('scuff_hard', { at: { x: wx, y: this.y + 0.2, z: wz }, volume: 0.7, pitch: 0.75 + (Math.abs(p.it.x * 7.3) % 0.2) });
        this.ctx.input?.rumble?.(0.08, 60);
      }
    }
    p.turn = Math.max(-0.7, Math.min(0.7, p.turn + p.spin * dt));
    this.away.add(p);
    this.show(p);
    return true;
  }

  update() {
    const now = this.ctx.time ?? 0, dt = this.last < 0 ? 0 : Math.min(0.05, Math.max(0, now - this.last));
    this.last = now;
    const S = this.ctx.services, pl = S?.player;
    if (!pl || !this.byItem.size || dt <= 0) return;
    const [x, z] = this.plan.frame.toLocal(pl.position.x, pl.position.z);
    const mx = x - this.px, mz = z - this.pz, moved = Math.hypot(mx, mz);
    this.px = x; this.pz = z;
    this.quiet -= dt; this.look -= dt;
    const here = Math.abs(pl.position.y - this.y) < 1.2, walking = here && pl.mode === 'foot' && !pl.dead;
    const seated = !!S.indoorlife?.seated;
    const speed = moved > 1.5 || !(moved >= 0) ? 0 : moved / dt;
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let near = false;
    for (let i = ci - 1; i <= ci + 1 && !near; i++) for (let j = cj - 1; j <= cj + 1; j++) if (this.cells.has(key(i, j))) { near = true; break; }
    if (!near && !this.away.size) { this.ease(0, dt); return; }
    if (this.look <= 0) { this.look = 0.25; this.gather(pl.position.x, pl.position.z, this.away.size ? 14 : 5); }

    let hit = false;
    if (walking && speed > 0.15) {
      const ux = mx / moved, uz = mz / moved;
      const touch = (p: Piece) => { if ((p.x - x) ** 2 + (p.z - z) ** 2 < (BODY + p.r + 0.06) ** 2 && !this.taken(p) && this.shove(p, x, z, ux, uz, speed, dt)) hit = true; };
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const p of this.cells.get(key(i, j)) ?? []) if (!this.away.has(p)) touch(p);
      for (const p of this.away) if (p.idle > 0) touch(p);
    }
    this.ease(hit ? 1 : 0, dt);

    for (const p of this.away) {
      if (p.idle === 0) { p.idle = 1e-6; continue; }
      p.idle += dt;
      const gap = Math.hypot(p.it.x - x, p.it.z - z), off = Math.hypot(p.x - p.it.x, p.z - p.it.z);
      const wanted = (seated && gap < 2.5) || (this.look === 0.25 && this.taken(p));
      if (wanted) p.back = true;
      else if (!p.back && p.idle > 4 && gap > 2.5) p.back = true;
      if (p.back && !wanted && gap < 1.2 && walking) p.back = false;
      if (p.back) {
        const v = (gap > 12 ? 100 : wanted || gap < 3 ? 4 : 1.2) * dt, k = off > v ? v / off : 1;
        p.x += (p.it.x - p.x) * k; p.z += (p.it.z - p.z) * k; p.turn *= 1 - k; p.vx = p.vz = p.spin = 0;
        if (k === 1) { p.x = p.it.x; p.z = p.it.z; p.turn = 0; p.back = false; this.away.delete(p); }
        this.show(p);
        continue;
      }
      const sp = Math.hypot(p.vx, p.vz);
      if (sp < 0.05) { p.vx = p.vz = p.spin = 0; continue; }
      const qx = p.x + p.vx * dt, qz = p.z + p.vz * dt;
      if (Math.hypot(qx - p.it.x, qz - p.it.z) > ROAM || this.sunk(p, qx, qz) > this.sunk(p, p.x, p.z) + 0.005) { p.vx = p.vz = p.spin = 0; continue; }
      const f = Math.exp(-7 * dt);
      p.x = qx; p.z = qz; p.turn = Math.max(-0.7, Math.min(0.7, p.turn + p.spin * dt));
      p.vx *= f; p.vz *= f; p.spin *= f;
      this.show(p);
    }
  }

  private linger = 0;
  private ease(on: number, dt: number) {
    this.linger = on ? LINGER : Math.max(0, this.linger - dt);
    this.drag = this.linger > 0 ? Math.min(1, this.drag + dt * 12) : Math.max(0, this.drag - dt * 6);
    if (this.drag > 0) held = { ctx: this.ctx, k: 1 - DRAG * this.drag, until: this.ctx.time + 0.1 };
    else if (held?.ctx === this.ctx) held = null;
  }
}

import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { V3 } from '../../../core/physics.ts';
import { over } from '../peaceful-missions/over.ts';

export const APART = 0.7;
const FOLK = 0.6, LOOK = 1.2;

type Fn = (...a: any[]) => any;
interface Ped { position: V3; velocity?: V3; state?: string; alive?: boolean; npc?: { actor?: unknown } | null; hidden?: boolean }
interface Body { feet: V3; vel: V3; step(dt: number): unknown; free?(x: number, y: number, z: number): boolean }
interface Her { at(): XZ; y(): number; live(): boolean; v(): XZ }

const watched = new WeakMap<object, Set<Her>>();

export function bendWalk(me: XZ, v: { x: number; z: number }, her: XZ, dt: number, side: { k: number }, free: (p: XZ) => boolean, hv: XZ = [0, 0]) {
  const dx = her[0] - me[0], dz = her[1] - me[1], d = Math.hypot(dx, dz), sp = Math.hypot(v.x, v.z);
  if (d > APART + LOOK + sp * 0.3) { side.k = 0; return; }
  const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0, rx = v.x - hv[0], rz = v.z - hv[1], rs = Math.hypot(rx, rz), into = rx * nx + rz * nz;
  if (into <= 0 && d >= APART) return;
  const ux = rs > 0.1 ? rx / rs : nx, uz = rs > 0.1 ? rz / rs : nz, ahead = dx * ux + dz * uz, lat = dz * ux - dx * uz;
  if (d >= APART && (Math.abs(lat) >= APART + 0.05 || ahead > APART + 0.4 + rs * 0.3)) return;
  if (!side.k) {
    side.k = lat > 0 ? -1 : 1;
    const q: XZ = [her[0] - uz * side.k * APART, her[1] + ux * side.k * APART];
    if (!free(q)) side.k = -side.k;
  }
  if (ahead > 0 && rs > 0.1) {
    const want = (APART + 0.1 - Math.abs(lat)) / Math.max(0.2, ahead), k = Math.min(1, Math.max(0, want));
    const tx = ux - uz * side.k * k, tz = uz + ux * side.k * k, l = Math.hypot(tx, tz);
    v.x = hv[0] + (tx / l) * rs; v.z = hv[1] + (tz / l) * rs;
  }
  const now = (v.x - hv[0]) * nx + (v.z - hv[1]) * nz, most = (d - APART) / Math.max(dt, 1e-3);
  if (now <= most) return;
  const cut = Math.min(now - most, Math.max(now, 0) + 3);
  v.x -= nx * cut; v.z -= nz * cut;
  v.x += -nz * side.k * cut * 0.8; v.z += nx * side.k * cut * 0.8;
  const l = Math.hypot(v.x, v.z), top = Math.max(sp, 1.5);
  if (l > top) { v.x *= top / l; v.z *= top / l; }
}

export function steerPlayer(ctx: Ctx, her: Her) {
  const P = ctx.services.player, b = (P as unknown as { body?: Body }).body;
  if (!b || typeof b.step !== 'function') return () => {};
  let set = watched.get(b);
  if (!set) {
    const all = (set = new Set<Her>()), side = { k: 0 };
    watched.set(b, all);
    const free = (p: XZ) => b.free?.(p[0], b.feet.y, p[1]) ?? true;
    over<Fn>(b, 'step', (f) => (dt) => {
      if (all.size && P.mode === 'foot' && !P.vehicle && !P.traversing && !P.boarding) for (const h of all) {
        if (h.live() && Math.abs(h.y() - b.feet.y) < 1.5) bendWalk([b.feet.x, b.feet.z], b.vel, h.at(), dt, side, free, h.v());
      }
      return f()?.call(b, dt);
    });
  }
  set.add(her);
  return () => { set!.delete(her); };
}

export function stepApart(ctx: Ctx, from: XZ, to: XZ, y: number, dt: number, self: unknown, free: (p: XZ) => boolean, own?: unknown): XZ {
  const P = ctx.services.player, hx = dt > 0 ? (to[0] - from[0]) / dt : 0, hz = dt > 0 ? (to[1] - from[1]) / dt : 0;
  let x = to[0], z = to[1];
  const away = (ox: number, oz: number, gap: number, most: number, vx = 0, vz = 0) => {
    let dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz);
    vx -= hx; vz -= hz;
    const sp = Math.hypot(vx, vz);
    if (sp > 1 && d < gap + 0.3 + sp * 0.15) {
      const ux = vx / sp, uz = vz / sp, ahead = dx * ux + dz * uz, lat = dz * ux - dx * uz;
      if (ahead > 0 && Math.abs(lat) < gap + 0.05) {
        const k = lat < 0 ? -1 : 1, m = Math.min(2.5 * dt, gap + 0.05 - Math.abs(lat));
        const q: XZ = [x - uz * k * m, z + ux * k * m];
        if (free(q)) { x = q[0]; z = q[1]; dx = x - ox; dz = z - oz; d = Math.hypot(dx, dz); }
      }
    }
    if (d >= gap) return;
    const ux = d > 1e-3 ? dx / d : 1, uz = d > 1e-3 ? dz / d : 0, m = Math.min(gap - d, most);
    for (const a of [0, 0.8, -0.8, 1.5, -1.5]) {
      const c = Math.cos(a), s = Math.sin(a), q: XZ = [x + (ux * c - uz * s) * m, z + (ux * s + uz * c) * m];
      if (free(q)) { x = q[0]; z = q[1]; return; }
    }
  };
  const folk = (ctx.services.pedestrians?.near?.(x, z, 1.5) ?? []) as unknown as Ped[], mine = (self as { ped?: unknown } | null)?.ped;
  for (const q of folk) {
    if (q === mine || (self && q.npc?.actor === self) || q.alive === false || q.hidden || Math.abs(q.position.y - y) > 1.5) continue;
    if (q.state === 'sit' || q.state === 'down') continue;
    const dx = q.position.x - x, dz = q.position.z - z, d = Math.hypot(dx, dz);
    if (d < FOLK && d > 1e-3 && Math.hypot(q.velocity?.x ?? 0, q.velocity?.z ?? 0) > 0.3) {
      const m = Math.min((FOLK - d) * 0.6, 4 * dt), o: XZ = [q.position.x + (dx / d) * m, q.position.z + (dz / d) * m];
      if (free(o)) { q.position.x = o[0]; q.position.z = o[1]; }
    }
    away(q.position.x, q.position.z, FOLK, 3 * dt + Math.hypot(hx, hz) * dt, q.velocity?.x ?? 0, q.velocity?.z ?? 0);
  }
  for (const q of ctx.services.real?.people ?? []) {
    if (q === own || q.actor || q.ped || !q.alive || !q.body || Math.abs(q.position.x - x) > 1.5 || Math.abs(q.position.z - z) > 1.5 || Math.abs(q.position.y - y) > 1.5) continue;
    away(q.position.x, q.position.z, FOLK, 3 * dt);
  }
  if (P.mode === 'foot' && !P.vehicle && Math.abs(P.position.y - y) < 1.5) {
    const sp = Math.hypot(P.velocity.x, P.velocity.z);
    away(P.position.x, P.position.z, APART, Math.max(3, sp) * dt + Math.hypot(x - from[0], z - from[1]), P.velocity.x, P.velocity.z);
  }
  return x === to[0] && z === to[1] ? to : [x, z];
}


import type { XZ } from '../../data.ts';
import type { Ctx } from '../../types.ts';

export type NearTest = (x: number, z: number, reach: number) => boolean;

const STEP = 8, PATIENCE = 4000;

interface Held { reach: number; near: NearTest; go: () => void }

export class Nearby {
  private held = new Set<Held>();
  private running = new Set<Promise<void>>();
  private x: number;
  private z: number;

  constructor(x: number, z: number) { this.x = x; this.z = z; }

  hold(reach: number, near: NearTest): { due: Promise<void>; end: () => void } | null {
    if (near(this.x, this.z, reach)) return null;
    let over!: () => void, go!: () => void;
    const done = new Promise<void>((ok) => { over = ok; }), due = new Promise<void>((ok) => { go = ok; });
    const h: Held = { reach, near, go: () => { this.running.add(done); go(); } };
    this.held.add(h);
    return { due, end: () => { if (this.held.delete(h)) go(); this.running.delete(done); over(); } };
  }

  get waiting() { return this.held.size; }

  move(x: number, z: number, exact = false) {
    if (!exact && Math.abs(x - this.x) + Math.abs(z - this.z) < STEP) return;
    this.x = x; this.z = z;
    for (const h of this.held) if (h.near(x, z, h.reach)) { this.held.delete(h); h.go(); }
  }

  async arrive(x: number, z: number, wait: boolean) {
    this.move(x, z, true);
    if (!wait || !this.running.size) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const now = [...this.running];
    await Promise.race([Promise.all(now), new Promise((ok) => { timer = setTimeout(ok, PATIENCE); })]);
    clearTimeout(timer);
    for (const p of now) this.running.delete(p);
  }
}

const gates = new WeakMap<object, Nearby>();

export const nearbyFor = (key: object | undefined): Nearby | null => (key && gates.get(key)) ?? null;

export function attachNearby(ctx: Ctx, x: number, z: number, startup: { pending: boolean }) {
  const chunks = ctx.chunks;
  if (!startup.pending || !chunks?.alongside) return;
  const g = new Nearby(x, z);
  gates.set(ctx, g); gates.set(ctx.assets, g);
  const update = chunks.update;
  chunks.update = function (x: number, z: number) { update.call(this, x, z); g.move(x, z); };
  chunks.alongside.push((x, z) => g.arrive(x, z, !startup.pending));
}

export function nearRing(ring: readonly XZ[], x: number, z: number, reach: number) {
  let inside = false;
  const R = reach * reach;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i];
    if (az > z !== bz > z && x < ax + ((z - az) * (bx - ax)) / (bz - az)) inside = !inside;
    const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
    const ex = ax + dx * t - x, ez = az + dz * t - z;
    if (ex * ex + ez * ez <= R) return true;
  }
  return inside;
}

export function nearPoints(a: ArrayLike<number>, stride: number, x: number, z: number, reach: number) {
  const R = reach * reach;
  for (let o = 0; o + 2 < a.length; o += stride) { const dx = a[o] - x, dz = a[o + 2] - z; if (dx * dx + dz * dz <= R) return true; }
  return false;
}

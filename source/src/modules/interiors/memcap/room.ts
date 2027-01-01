
import type { AssetEntry } from '../../../core/assets.ts';
import { MiB, memcap, type Budget, type Bytes, type Pool, type Reservation } from '../../../core/memcap/index.ts';

export const REST = 20, LONGEST = 240;
export const CALM = 5;
export const LARGE = 96 * MiB;
const MOST = 768 * MiB;

const now = () => performance.now() / 1000;

export class Lull {
  private budget: Budget;
  private clock: () => number;
  private until = -Infinity;
  private rest = REST;
  private calmSince = -Infinity;

  constructor(budget: Budget = memcap, clock: () => number = now) { this.budget = budget; this.clock = clock; }

  taken() {
    const t = this.clock();
    this.rest = t - this.until < this.rest * 2 ? Math.min(LONGEST, this.rest * 2) : REST;
    this.until = t + this.rest;
  }

  get short(): boolean { return this.on || this.budget.tight(); }

  get on(): boolean {
    const b = this.budget;
    if (!b.active) return false;
    const t = this.clock();
    if (b.level === 'hard') { this.calmSince = t; return true; }
    if (this.until === -Infinity) return false;
    if (b.tight()) { this.calmSince = t; return true; }
    return t < this.until || t - this.calmSince < CALM;
  }
}

export function makeRoom(need: Bytes, budget: Budget = memcap): () => void {
  if (!budget.active) return () => {};
  const claims: Reservation[] = [];
  let over = false;
  for (const pool of ['cpu', 'gpu'] as Pool[]) {
    const n = Math.min(MOST, need[pool]);
    if (!(n >= LARGE)) continue;
    void budget.reserve(pool, n, 0).then((c) => { if (over) c.release(); else claims.push(c); });
  }
  return () => { over = true; for (const c of claims.splice(0)) c.release(); };
}

export function withRoom<T>(need: () => Bytes, job: () => Promise<T>, budget: Budget = memcap): Promise<T> {
  if (!budget.active) return job();
  let done = () => {};
  try { done = makeRoom(need(), budget); } catch {   }
  let p: Promise<T>;
  try { p = job(); } catch (e) { done(); throw e; }
  p.then(done, done);
  return p;
}

export interface Cost { cpu: number; gpu: number; tri: number }

export function costOf(e: Pick<AssetEntry, 'lods'> | null | undefined, c: Cost, edge = Infinity): Bytes {
  const l = e?.lods?.find((q) => q.path);
  if (!l) return { cpu: 0, gpu: 0 };
  const texels = Math.min(l.texels ?? 0, edge), geo = (l.triangles ?? 0) * c.tri;
  return { cpu: texels * c.cpu + geo, gpu: texels * c.gpu + geo };
}

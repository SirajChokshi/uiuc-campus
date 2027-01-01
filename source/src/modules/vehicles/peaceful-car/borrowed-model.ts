import type { SavedBorrow } from '../../../core/peaceful-saves/borrowed.ts';
import type { Ctx } from '../../../core/types.ts';
import type { VehicleKind } from '../api.ts';
import { KIND_OF, matchAssets, specOf, type Role } from '../assets.ts';
import { specFor } from '../cabby-fleet/body.ts';
import { looksOf, namesTaxi } from '../cabby-fleet/retired.ts';
import type { Model } from '../model.ts';
import { SPECS } from '../specs.ts';
import type { Car } from '../vehicle.ts';

type Any = any;
export interface Footprint { w: number; l: number }
interface Load { done: boolean; ok: boolean; waited: number; since: number; again: boolean }
export const MODEL_WAIT = 4;
const r2 = (n: number) => Math.round(n * 100) / 100;
const kept = new WeakMap<object, { body: { model: string; w: number; l: number }; stand: string }>();

export function bodyOf(v: Car) {
  const k = kept.get(v);
  if (k && (v.waiting || v.model.key === k.stand)) return k.body;
  return { model: v.modelId, w: r2(v.spec.w), l: r2(v.spec.l) };
}

const modelOf = (r: SavedBorrow) => (r.model && !namesTaxi(r.model) ? r.model : null);
const keyOf = (r: SavedBorrow) => `${looksOf(r.kind)}:${r.model}`;

export class BorrowedModels {
  private ctx: Ctx;
  private F: Any;
  private loads = new Map<string, Load>();
  private ready: () => void;
  now: Footprint | null = null;

  constructor(ctx: Ctx, F: Any, ready: () => void) { this.ctx = ctx; this.F = F; this.ready = ready; }

  private want(r: SavedBorrow): Model | true | null {
    const id = modelOf(r);
    return id && this.F.garage?.want ? this.F.garage.want(looksOf(r.kind), id) : null;
  }

  ask(r: SavedBorrow) {
    if (this.loads.has(keyOf(r)) || this.want(r) !== true) return;
    this.load(r, false);
  }

  private load(r: SavedBorrow, again: boolean) {
    const q: Load = { done: false, ok: false, waited: 0, since: -1, again };
    this.loads.set(keyOf(r), q);
    const end = (ok: boolean) => { q.done = true; q.ok = ok; this.ready(); };
    try { Promise.resolve(this.F.loadModel(looksOf(r.kind), modelOf(r))).then((ok) => end(!!ok), () => end(false)); } catch { end(false); }
  }

  tick(dt: number) {
    let out = false;
    for (const q of this.loads.values()) {
      if (q.done || q.since < 0) continue;
      q.waited += dt;
      if (q.waited >= MODEL_WAIT || performance.now() - q.since >= MODEL_WAIT * 1000) { q.done = true; out = true; }
    }
    return out;
  }

  can(r: SavedBorrow) {
    if (this.want(r) !== true) return true;
    let q = this.loads.get(keyOf(r));
    if (!q) { this.load(r, false); q = this.loads.get(keyOf(r))!; }
    else if (q.done && q.ok && !q.again) { this.load(r, true); q = this.loads.get(keyOf(r))!; }
    if (q.done) return true;
    if (q.since < 0) q.since = performance.now();
    return false;
  }

  private expected(r: SavedBorrow): Footprint {
    const kind = looksOf(r.kind) as VehicleKind, id = modelOf(r);
    if (!id) return SPECS[kind];
    if (r.w && r.l) return { w: r.w, l: r.l };
    const e = this.ctx.assets?.entries?.get(id);
    const role = e && (Object.keys(KIND_OF) as Role[]).find((k) => KIND_OF[k] === kind && matchAssets([e], k).length > 0);
    return role ? specOf(role) : SPECS[kind];
  }

  size(r: SavedBorrow): Footprint {
    const kind = looksOf(r.kind) as VehicleKind, got = this.want(r);
    if (got && got !== true) return specFor(kind, got.spec);
    const s = this.expected(r);
    if (!modelOf(r) || (got === true && !this.loads.get(keyOf(r))?.done)) return s;
    return { w: Math.max(s.w, SPECS[kind].w), l: Math.max(s.l, SPECS[kind].l) };
  }

  brought(v: Car, r: SavedBorrow) {
    const id = modelOf(r);
    if (!id) return;
    const got = this.want(r), s = this.expected(r);
    if (!got || got === true) kept.set(v, { body: { model: id, w: r2(s.w), l: r2(s.l) }, stand: v.model.key });
    if (this.loads.get(keyOf(r))?.ok) this.loads.delete(keyOf(r));
  }
}

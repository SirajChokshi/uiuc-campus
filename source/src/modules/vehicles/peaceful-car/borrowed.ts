import { borrow, borrowed, endBorrow, mayBorrow } from '../../../core/peaceful-borrow/borrow.ts';
import { forgetTaken } from '../../../core/peaceful-saves/carry.ts';
import { BORROWED_MOST, borrowedSynced, borrowFrom, borrowSpot, cleanBorrowed, keepBorrowed, readBorrowed, writeBorrowed, type SavedBorrow } from '../../../core/peaceful-saves/borrowed.ts';
import { bodyOf, BorrowedModels } from './borrowed-model.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SpawnSpot, Vehicle, VehicleKind } from '../api.ts';
import { looksOf, namesTaxi } from '../cabby-fleet/retired.ts';
import { holdGround } from '../njobs/held.ts';
import '../peaceful-borrow/inside.ts';
import { hasKeys, isOwn } from '../peaceful-entry/keys.ts';
import { peace, type PeacePart } from '../peaceful-own/seam.ts';
import type { Car } from '../vehicle.ts';
import { SPECS } from '../specs.ts';
import { findSpot, setDown } from './spot.ts';

type Any = any;
const NEAR = 120;
const SEAT = 30;
const LOOK = 0.5, PATIENCE = 5;
const LENDERS = new Set(['own', 'garage', 'player', 'rental', 'veo', 'activities']);
const r2 = (n: number) => Math.round(n * 100) / 100;
const record = (v: Car, seated: boolean): SavedBorrow => {
  const { x, y, z } = v.position, { model, w, l } = bodyOf(v), color = v.object?.userData?.paint, spot = borrowSpot(v);
  return {
    borrowed: true, kind: v.kind, owner: v.owner, x: r2(x), y: r2(y), z: r2(z), yaw: r2(v.yaw), health: v.health > 0 ? Math.round(v.health) || 1 : 100,
    ...(model && { model }), ...(typeof color === 'string' && { color }), ...(spot && { spot }), ...(seated && { seated: true as const }), w, l,
  };
};

export class BorrowedRides {
  private ctx: Ctx;
  private F: Any;
  private live: Car[] = [];
  private waiting: SavedBorrow[] = [];
  private seat: Car | null = null;
  private seated = 0;
  private look = 0;
  private models: BorrowedModels;

  constructor(ctx: Ctx, F: Any) {
    this.ctx = ctx; this.F = F;
    this.models = new BorrowedModels(ctx, F, () => { this.look = 0; });
    if (ctx.state?.flags) cleanBorrowed(ctx.state.flags);
    this.waiting = readBorrowed(ctx.state?.flags);
    for (const r of this.waiting) this.hold(r);
    if (ctx.state) keepBorrowed(ctx.state, { write: () => this.write(), reload: () => this.reload(), carry: (r) => this.carry(r) });
    ctx.events?.on?.('vehicle:enter', ({ vehicle }: Any) => { this.sync(); this.note(vehicle); });
    ctx.events?.on?.('vehicle:exit', () => { this.sync(); this.write(); });
  }

  private sync() { if (this.ctx.state) borrowedSynced(this.ctx.state); }

  private hold(r: SavedBorrow) {
    if (r.spot) this.F.vacate?.(r.spot);
    this.models.ask(r);
    const s = this.models.size(r);
    holdGround(this.F, r.x, r.z, r.yaw, s.w + 0.6, s.l + 0.6, () => this.waiting.includes(r));
  }

  private mine(v: Car | null | undefined) { return !!v && (isOwn(v) || !!peace.own?.is(v)); }

  private note(v: Car) {
    if (!borrowed(v) || this.mine(v)) return;
    const spot = borrowSpot(v);
    if (spot) this.F.vacate?.(spot);
    this.live = [v, ...this.live.filter((o) => o !== v)];
    this.write();
  }

  private write() {
    const flags = this.ctx.state?.flags;
    if (!flags) return;
    this.sync();
    const p = this.ctx.services.player?.position;
    for (const v of this.live.slice(0, BORROWED_MOST)) {
      if (v.alive || !borrowed(v) || !p || v.health <= 0) continue;
      const { x, y, z } = v.position;
      if (![x, y, z, v.yaw].every(Number.isFinite) || Math.hypot(x - p.x, z - p.z) < NEAR) continue;
      const r = record(v, false);
      this.waiting.unshift(r);
      this.hold(r);
    }
    this.live = this.live.filter((v) => v.alive && borrowed(v) && !this.mine(v) && !LENDERS.has(v.owner));
    const list: SavedBorrow[] = [];
    for (const v of this.live) {
      const { x, y, z } = v.position;
      if ([x, y, z, v.yaw].every(Number.isFinite)) list.push(record(v, this.F.current === v || this.seat === v));
    }
    writeBorrowed(flags, [...list, ...this.waiting]);
  }

  private reload() {
    for (const v of this.live) { endBorrow(v); v.leftAt = this.ctx.time; if (v.alive && !this.mine(v)) this.F.remove(v); }
    this.live = []; this.seat = null;
    this.waiting = readBorrowed(this.ctx.state.flags);
    for (const r of this.waiting) this.hold(r);
    this.look = 0;
  }

  private carry(r: SavedBorrow) {
    const same = (o: SavedBorrow) => o.seated || (o.kind === r.kind && Math.hypot(o.x - r.x, o.y - r.y, o.z - r.z) < 2);
    const had = this.live.find((o) => o.alive && o.kind === r.kind && Math.hypot(o.position.x - r.x, o.position.y - r.y, o.position.z - r.z) < 2);
    r = { ...r, ...(r.spot ?? this.waiting.find(same)?.spot ? { spot: r.spot ?? this.waiting.find(same)?.spot } : {}) };
    this.waiting = this.waiting.filter((o) => !same(o));
    if (had) { if (this.F.current !== had) { this.seat = had; this.seated = 0; } } else { this.waiting.unshift(r); this.hold(r); }
    this.look = 0;
    this.write();
  }

  private clear(r: SavedBorrow, kind: VehicleKind) {
    const F = this.F, s = (this.models.now = this.models.size(r)), cs = Math.cos(r.yaw), sn = Math.sin(r.yaw);
    const around = (): Car[] => F.near(r.x, r.z, s.l + 3).filter((o: Car) => {
      const dx = o.position.x - r.x, dz = o.position.z - r.z;
      if (Math.abs(o.position.y - r.y) > 2.5) return false;
      const turn = Math.abs(Math.sin(o.yaw - r.yaw)), along = Math.abs(Math.cos(o.yaw - r.yaw));
      return Math.abs(dx * cs - dz * sn) < (s.w + o.spec.w * along + o.spec.l * turn) / 2 && Math.abs(dx * sn + dz * cs) < (s.l + o.spec.l * along + o.spec.w * turn) / 2;
    });
    let near = around();
    if (near.some((o) => !borrowed(o) && !mayBorrow(o))) { this.ctx.services.traffic?.clear?.(r.x, r.z, s.l / 2 + 3); near = around(); }
    const own = (o: Car) => this.mine(o) || o === F.starter || (hasKeys(o) && o.owner === 'vehicles' && mayBorrow(o));
    for (const o of near) {
      if (o === F.current || borrowed(o)) return false;
      if (!own(o) && (!mayBorrow(o) || hasKeys(o) || LENDERS.has(o.owner))) return false;
    }
    for (const o of near) {
      if (own(o)) {
        const clear = (x: number, z: number) => Math.hypot(x - r.x, z - r.z) >= (s.l + o.spec.l) / 2 + 1;
        const q = findSpot(this.ctx, F, o.kind, r.x - sn * 10, r.z - cs * 10, r.y, o, clear);
        if (!q || !setDown(this.ctx, o, q)) return false;
        continue;
      }
      F.unpark?.(o);
      F.remove(o);
    }
    return true;
  }

  private bring(r: SavedBorrow): Car | null {
    const F = this.F, old = namesTaxi(r.model) || (r.kind === 'taxi' && !r.model), kind = looksOf(r.kind) as VehicleKind;
    let at: SpawnSpot | null = { x: r.x, y: r.y, z: r.z, yaw: r.yaw };
    if (!this.clear(r, kind)) at = F.findSpawnSpot?.(kind, r.x, r.z, { yaw: r.yaw, radius: 25, where: 'any' }) ?? null;
    if (!at) return null;
    if (!r.seated || Math.hypot(this.ctx.services.player.position.x - r.x, this.ctx.services.player.position.z - r.z) >= SEAT) this.aside(at, kind);
    const v: Car = F.spawn(kind, at.x, at.z, at.yaw, { y: at.y, owner: r.owner, driver: 'none', enterable: true, ...(r.color && { color: r.color }), ...(r.model && !old && { modelId: r.model }) });
    forgetTaken(v);
    this.models.brought(v, r);
    borrowFrom(v, r.spot);
    if ((v as Any).stolen) (v as Any).stolen = false;
    borrow(v);
    if (!mayBorrow(v) || this.mine(v)) { endBorrow(v); F.remove(v); return null; }
    (v as Any).enterable = true;
    v.health = r.health; v.used = true; v.leftAt = Infinity;
    F.setLocked?.(v, false);
    const { x, z } = at;
    holdGround(F, x, z, at.yaw, v.spec.w + 0.6, v.spec.l + 0.6, () => v.alive && borrowed(v) && Math.hypot(v.position.x - x, v.position.z - z) < 3);
    return v;
  }

  private aside(at: SpawnSpot, kind: VehicleKind) {
    const P: Any = this.ctx.services.player, p = P.position, s = this.models.now ?? SPECS[kind];
    if (P.mode !== 'foot' || this.ctx.services.interiors?.inside || this.ctx.services.homes?.current || Math.abs(p.y - at.y) > 2) return;
    const cs = Math.cos(at.yaw), sn = Math.sin(at.yaw), dx = p.x - at.x, dz = p.z - at.z;
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    if (Math.abs(lx) > s.w / 2 + 0.3 || Math.abs(lz) > s.l / 2 + 0.3) return;
    const side = (k: number) => { const out = k * (s.w / 2 + 0.7); return { x: at.x + out * cs + lz * sn, y: at.y, z: at.z - out * sn + lz * cs }; };
    const k = lx < 0 ? -1 : 1, near = side(k), to = P.body?.free?.(near.x, near.y, near.z) === false ? side(-k) : near;
    P.put?.(to, P.yaw, true);
  }

  private sit(dt: number) {
    const v = this.seat, S = this.ctx.services;
    if (!v) return;
    this.seated += dt;
    if (!v.alive || S.interiors?.inside || S.homes?.current || this.F.current || this.seated > PATIENCE) {
      this.seat = null;
      this.models.now = v.spec;
      if (v.alive && !this.F.current) this.aside({ x: v.position.x, y: v.position.y, z: v.position.z, yaw: v.yaw }, v.kind);
      return;
    }
    if (S.player?.mode !== 'foot' || inTransit(this.ctx)) return;
    this.seat = null;
    if (!this.F.enter(v)) this.seat = v;
  }

  update(dt: number) {
    const F = this.F;
    this.sync();
    if (!F.populated) return;
    this.sit(dt);
    if (this.models.tick(dt)) this.look = 0;
    if ((this.look -= dt) > 0) return;
    this.look = LOOK;
    const p = this.ctx.services.player?.position;
    if (!p) return;
    if (this.waiting.length) {
      const left: SavedBorrow[] = [];
      for (const r of this.waiting) {
        const d = Math.hypot(r.x - p.x, r.z - p.z), v = d < NEAR && this.models.can(r) ? this.bring(r) : null;
        if (!v) { if (d >= NEAR) delete r.seated; left.push(r); continue; }
        this.waiting = this.waiting.filter((o) => o !== r);
        this.live.push(v);
        if (r.seated && d < SEAT) { this.seat = v; this.seated = 0; }
      }
      this.waiting = left;
      this.sit(0);
    }
    if (F.current && borrowed(F.current) && this.live[0] !== F.current) this.note(F.current);
    for (const v of this.live.slice(0, BORROWED_MOST)) if (v.alive && borrowed(v)) { v.used = true; v.leftAt = Infinity; (v as Any).enterable = true; }
    this.write();
  }
}

type MayUse = (v: Vehicle) => boolean | null;
const answered = new WeakSet<MayUse>();
const answer = (f: MayUse): MayUse => {
  if (answered.has(f)) return f;
  const a: MayUse = (v) => { const said = f(v); return said !== true && mayBorrow(v) ? true : said; };
  answered.add(a);
  return a;
};
export function borrowMayUse() {
  let mayUse = answer(peace.mayUse);
  if (Object.getOwnPropertyDescriptor(peace, 'mayUse')?.get) { peace.mayUse = mayUse; return; }
  Object.defineProperty(peace, 'mayUse', { configurable: true, enumerable: true, get: () => mayUse, set: (f: MayUse) => { mayUse = answer(f); } });
}

let rides: BorrowedRides | null = null;
export const borrowedPart: PeacePart = {
  name: 'borrowed',
  init(ctx, f) { rides = new BorrowedRides(ctx, f); },
  update(dt) { rides?.update(dt); },
};

import type * as THREE from 'three';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Lender } from '../bugdrive/shed.ts';
import { dent, type DentBook, type Dents } from '../dents.ts';
import { Ahead } from '../drive-pileup/ahead.ts';
import type { Part } from '../model.ts';
import type { Car } from '../vehicle.ts';
import { MissionMarks } from '../drive-mission/index.ts';
import { Aimed } from './aimed.ts';
import { CORNERS, hostDamage, type Blow, type Corner, type DamageHost, type StrikeOpts } from './api.ts';
import { Kept } from './keep/index.ts';
import { BikeBook } from './bike/record.ts';
import { BENDY_ON, BIKES, BIKES_ON, SLICES } from './slices.ts';
import { Wreck, type Drawn, type Slice, type Stage } from './state.ts';
import { markSlot, RIDE, type ExtraTable } from './table.ts';
import { attachRams } from '../drive-ram/attach.ts';
import { Rams } from '../drive-ram/index.ts';

const NEAR = 90;
const clamp01 = (x: number) => (x > 0 ? Math.min(1, x) : 0);

interface Crash { force: number; y: number; x: number; z: number }

export class Wrecks implements DamageHost {
  private ahead: Ahead | null;
  private book: DentBook;
  private ctx: Ctx;
  private table: ExtraTable | null;
  private slices: readonly Slice[];
  private aimed: Aimed;
  private f = {} as Drawn;
  private kept: Kept;
  private bikes: BikeBook | null = null;
  private rides: readonly Slice[];
  private rams: Rams | null = null;

  constructor(ctx: Ctx, book: DentBook, table: ExtraTable | null, root: THREE.Object3D, lent: Lender, slices: readonly Slice[] = SLICES, rides: readonly Slice[] = slices === SLICES && BIKES_ON ? BIKES : []) {
    this.rides = rides;
    this.ctx = ctx; this.book = book; this.table = table; this.slices = slices;
    const stage: Stage = {
      ...lent, ctx, root,
      record: (v) => {
        if (v.spec.two) return this.bikes ? this.of(v, this.bikes.entry(v)) : null;
        if (v.trailer && !BENDY_ON) return null;
        const d = book.entry(v);
        d.follow(v.health, !v.depth);
        return this.of(v, d);
      },
      put: (parts, l, m, d) => { for (const b of lent.batches(parts, l)) b.add(m, d); },
      tell: (vehicle, part, state) => ctx.events.emit('vehicle:part', { vehicle, part, state } as GameEvents['vehicle:part']),
    };
    this.ahead = ctx.camera && slices === SLICES ? new Ahead(ctx.camera.position) : null;
    book.watch = {
      hit: (v, d, by, e, amount, cost, x, z, nx, nz, spread) => this.hit(v as unknown as Car, d, by as unknown as Car | undefined, e, amount, cost, x, z, nx, nz, spread),
      worn: (v, d, k) => this.worn(v as unknown as Car, d, k),
    };
    this.aimed = new Aimed(ctx, book, (v, o, lost) => this.strike(v, o, lost));
    ctx.events.on('vehicle:repaired', (e) => { if (e.health >= 99.5) this.mend(book.peek(e.vehicle) ?? this.bikes?.peek(e.vehicle as Car)); });
    const tell = stage.tell;
    this.kept = new Kept({ ctx, book, slices, of: (v, d) => this.of(v, d), mend: (d) => this.mend(d), hush: (on) => { stage.tell = on ? () => {} : tell; } });
    for (const s of slices) s.open?.(stage);
    for (const s of rides) s.open?.(stage);
    if (rides.length) this.bikes = new BikeBook(ctx, {
      hit: (...a) => this.hit(...a), worn: (v, d, k) => this.worn(v, d, k),
      hurt: (v, n) => (ctx.services.vehicles as unknown as { life?: { hurt(v: Car, n: number): void } })?.life?.hurt(v, n),
    });
    if (slices === SLICES) attachRams((this.rams = new Rams(ctx, stage, (v, d) => this.of(v, d))), book, this.kept);
    hostDamage(this);
    new MissionMarks({ stage, book, slices, of: (v, d) => this.of(v, d), mend: (d) => this.mend(d) }).attach(this.kept);
  }

  private of(v: Car, d: Dents) { return (d.wreck ??= v.spec.two ? new Wreck(v, d) : this.kept.opened(new Wreck(v, d))); }
  private list(v: Car) { return v.spec.two ? this.rides : this.slices; }

  other(v: Car, d: Dents | null) {
    if (v.spec.two) { const b = this.bikes?.peek(v); return b?.wreck ? b : null; }
    return BENDY_ON ? d ?? this.book.marked(v) : null;
  }

  private hit(v: Car, d: Dents, by: Car | undefined, e: Crash, amount: number, cost: number, x: number, z: number, nx: number, nz: number, spread: number) {
    const w = this.of(v, d), y = Number.isFinite(e.y) ? Math.min(v.spec.h, Math.max(0.2, e.y - v.position.y)) : 0.6;
    const b: Blow = { vehicle: v, by, x, y, z, nx, nz, spread, amount: clamp01(amount), force: e.force, cost, at: { x: e.x, y: e.y, z: e.z }, time: this.ctx.time ?? 0 };
    w.keep(b); w.packBlows();
    for (const s of this.list(v)) s.blow?.(w, b);
    this.ctx.events.emit('vehicle:blow', b);
    return b;
  }

  private worn(v: Car, d: Dents, k: number) {
    if (k <= 0) { this.mend(d); return; }
    const w = this.of(v, d);
    if (k < 1) { for (const b of w.blows) b.amount *= k; w.packBlows(); }
    w.rev++;
    for (const s of this.list(v)) s.worn?.(w, k);
  }

  private mend(d: Dents | undefined) {
    const w = d?.wreck;
    if (!d || !w) return;
    for (const s of this.list(w.car)) s.mend?.(w);
    d.wreck = null;
  }

  report(v: Vehicle) {
    const c = v as Car;
    if (c?.spec?.two) { const b = this.bikes?.peek(c); return b?.wreck ?? null; }
    if (!c?.spec) return null;
    const d = this.book.get(c);
    return d ? this.of(c, d) : (this.book.peek(c)?.wreck ?? null);
  }

  strike(v: Vehicle, o: StrikeOpts, lost = 0): Blow | null {
    const c = v as Car;
    if (!c?.spec || c.alive === false || !(o.amount > 0) || !Number.isFinite(o.x + o.z)) return null;
    if (c.spec.two) return (this.bikes?.strike(c, o) as Blow | null) ?? null;
    const d = this.book.entry(c), was = c.health;
    if (o.cost && o.cost > 0) (this.ctx.services.vehicles as unknown as { life?: { hurt(v: Car, n: number): void } })?.life?.hurt(c, o.cost);
    if (c.health >= 99.5) return null;
    const e = { force: 4 + 40 * o.amount * o.amount, x: o.x, y: o.y ?? c.position.y + 0.6, z: o.z };
    let b: Blow | null = null;
    dent(d, undefined, c, undefined, o.x, o.z, clamp01(o.amount), (x, z, nx, nz, spread) => { const paid = was - c.health + lost; d.follow(c.health); b = this.hit(c, d, o.by as Car | undefined, e, o.amount, paid, x, z, nx, nz, spread); }, o.spread);
    d.follow(c.health);
    return b;
  }

  puncture(v: Vehicle, corner: Corner, amount: number) {
    const c = v as Car, i = CORNERS.indexOf(corner);
    if (!c?.spec || (c.spec.two && !this.bikes) || i < 0) return false;
    const w = this.of(c, c.spec.two ? this.bikes!.entry(c) : this.book.entry(c));
    w.tyres[i] = Math.max(w.tyres[i], clamp01(amount)); w.rev++;
    this.ctx.events.emit('vehicle:part', { vehicle: v, part: `tyre:${corner}`, state: 'broken' });
    return true;
  }

  begin(dt: number, cars: readonly Car[]) {
    this.aimed.frame();
    this.table?.begin();
    this.ahead?.frame(cars);
    this.kept.frame();
    for (const s of this.slices) s.frame?.(dt, cars);
    if (this.bikes) { this.bikes.frame(); for (const s of this.rides) s.frame?.(dt, cars); }
  }

  ready(v: Car, dents: Dents, l: number, parts: Part[], base: THREE.Matrix4, body: THREE.Matrix4, d: Float32Array, dist: number, dt: number, mine: boolean) {
    const f = this.f;
    f.w = this.of(v, dents); f.l = l; f.parts = parts; f.base = base; f.body = body; f.d = d; f.dist = dist; f.dt = dt; f.mine = mine;
    if (!mine && dist > NEAR) return f;
    for (const s of this.list(v)) s.pack?.(f);
    this.rams?.packed(f.w);
    if (this.table) { const k = this.table.take(f.w.data); markSlot(d, k && v.spec.two ? k + RIDE : k); }
    return f;
  }

  draw(f: Drawn) {
    for (const s of this.list(f.w.car)) if (s.draw?.(f)) return true;
    return false;
  }

  release(parts: Part[]) { for (const s of this.slices) s.release?.(parts); for (const s of this.rides) s.release?.(parts); }
}

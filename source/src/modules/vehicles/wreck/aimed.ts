
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { DentBook, Dents } from '../dents.ts';
import { Metered } from '../drive-panels/metered.ts';
import type { Car } from '../vehicle.ts';
import type { StrikeOpts } from './api.ts';
import { chaseOf } from './limp/chase.ts';

interface Hit { target: Vehicle; by: Vehicle | null; kind: string; at: { x: number; y: number; z: number } }
interface Mark { x: number; z: number; nx: number; nz: number; spread: number; amount: number }

const WAIT = 0.5;

function spot(c: Car, h: Hit): [number, number] {
  const hw = c.spec.w / 2, hl = c.spec.l / 2, dx = h.at.x - c.position.x, dz = h.at.z - c.position.z;
  const s = Math.sin(c.yaw), k = Math.cos(c.yaw);
  const x = dx * k - dz * s, z = dx * s + dz * k, side = x < 0 ? -1 : 1;
  const within = (v: number, m: number) => Math.max(-m, Math.min(m, v));
  switch (h.kind) {
    case 'rear': return [within(x, hw * 0.6), hl];
    case 'headon': return [within(x, hw * 0.6), -hl];
    case 'pit': return [side * hw, hl * 0.7];
    case 'side': case 'tbone': return [side * hw, within(z, hl * 0.8)];
    default: return [x, z];
  }
}

interface Waiting { h: Hit | null; until: number; x: number; z: number; d: Dents;   kept: boolean; mark: Mark | null; held: boolean; by: Vehicle | null }

const AHEAD = 0.7;

export class Aimed {
  private waiting = new Map<Car, Waiting>();
  private metered: Metered;
  private ctx: Ctx;
  private book: DentBook;
  private strike: (v: Vehicle, o: StrikeOpts, lost: number) => unknown;

  constructor(ctx: Ctx, book: DentBook, strike: (v: Vehicle, o: StrikeOpts, lost: number) => unknown) {
    this.ctx = ctx; this.book = book; this.strike = strike;
    const M = (this.metered = new Metered(ctx, book));
    const bus = ctx.events as unknown as { on(name: string, fn: (h: Hit) => void): unknown };
    const car = (h: Hit) => { const c = h.target as Car; return c?.spec && !c.spec.two ? c : null; };
    bus.on('takedown:engaged', (h) => { const c = car(h); if (c && !M.engage(c)) this.watch(c).kept = true; });
    bus.on('takedown:released', (h) => { const c = car(h); if (c && !M.release(c)) { this.claim(c); this.drop(c); } });
    bus.on('takedown:hit', (h) => {
      const c = car(h);
      if (!c || !h.at || M.hit(c, h)) return;
      this.claim(c);
      const w = this.watch(c);
      w.h = h; w.by = h.by; w.until = ctx.time + WAIT; w.mark = null; w.held = false;
      [w.x, w.z] = spot(c, h);
    });
  }

  private watch(c: Car): Waiting {
    const had = this.waiting.get(c);
    if (had) return had;
    const d = this.book.entry(c), w: Waiting = { h: null, until: 0, x: 0, z: 0, d, kept: false, mark: null, held: false, by: null };
    this.waiting.set(c, w);
    const follow = d.follow, hit = d.hit;
    let read = false;
    d.hit = (x, z, nx, nz, spread, amount, wide, long) => {
      hit.call(d, x, z, nx, nz, spread, amount, wide, long);
      if (read) w.mark = { x, z, nx, nz, spread, amount };
    };
    d.follow = (health: number, worn?: boolean) => {
      const after = read;
      read = !!worn && health === c.health;
      if (after && worn === undefined && health < c.health - 0.005) {
        w.mark ??= this.guess(c, w, (c.health - health) / AHEAD);
        w.held = true;
        return;
      }
      if (!w.held) w.mark = null;
      if (worn && d.owed(health) > (w.held ? 0.005 : 0.5) && this.claim(c)) return;
      follow.call(d, health, worn);
    };
    return w;
  }

  private guess(c: Car, w: Waiting, lost: number): Mark {
    const hw = c.spec.w / 2, hl = c.spec.l / 2, last = w.d.wreck?.blows.at(-1);
    const amount = Math.min(0.85, Math.sqrt(Math.min(1, lost / 60)));
    if (!w.h && last) return { x: last.x, z: last.z, nx: last.nx, nz: last.nz, spread: last.spread, amount };
    const x = w.h ? w.x : 0, z = w.h ? w.z : hl, end = Math.abs(z) / hl >= Math.abs(x) / hw;
    return { x, z, nx: end ? 0 : Math.sign(x), nz: end ? Math.sign(z) : 0, spread: 0.5, amount };
  }

  private drop(c: Car) {
    const w = this.waiting.get(c);
    if (!w) return;
    this.waiting.delete(c);
    delete (w.d as Partial<Dents>).follow; delete (w.d as Partial<Dents>).hit;
  }

  private claim(c: Car) {
    const w = this.waiting.get(c);
    if (!w || c.alive === false || c.health >= 99.5) return false;
    const { h, x, z, d, until, mark } = w, lost = d.owed(c.health), s = Math.sin(c.yaw), k = Math.cos(c.yaw);
    const fresh = h && this.ctx.time <= until ? h : null;
    if (w.held && mark && lost > 0.005 && this.book.watch) {
      w.h = w.mark = null; w.held = false;
      if (!w.kept) this.drop(c);
      d.follow(c.health);
      const amount = Math.min(1, Math.max(0.01, mark.amount));
      const at = { force: 4 + 40 * amount * amount, x: c.position.x + mark.x * k + mark.z * s, y: fresh?.at.y ?? c.position.y + 0.6, z: c.position.z - mark.x * s + mark.z * k };
      this.book.watch.hit(c, d, (w.by as Car | null) ?? undefined, at, amount, lost, mark.x, mark.z, mark.nx, mark.nz, mark.spread);
      return true;
    }
    if (!fresh || !(lost > 0.5)) return false;
    const amount = Math.min(fresh.kind === 'pit' ? 0.3 : 0.85, Math.sqrt(Math.min(1, lost / 60)));
    w.h = w.mark = null;
    if (!w.kept) this.drop(c);
    d.follow(c.health);
    this.strike(c, { x: c.position.x + x * k + z * s, y: fresh.at.y, z: c.position.z - x * s + z * k, amount, spread: 0.5, by: fresh.by ?? undefined }, lost);
    return true;
  }

  frame() {
    this.metered.frame();
    if (!this.waiting.size) return;
    for (const [c, w] of this.waiting) {
      this.claim(c);
      if (w.kept) { if (c.alive === false || !chaseOf(this.ctx, c)) this.drop(c); }
      else if (this.ctx.time > w.until) this.drop(c);
    }
  }
}

import type { Ctx } from '../../../core/types.ts';
import { withLegroom } from '../../characters/animseat/legroom.ts';
import type { Appearance, Character } from '../../characters/api.ts';
import type { CabinSeat } from '../cabinfit/api.ts';
import { coachRiders } from '../entry-slide/bustheft.ts';
import type { Car } from '../vehicle.ts';
import { bailOut, carries, mix, noteFront, passengerLook, passengerSeats } from './passengers.ts';

const EACH = 3;


export function spreadSeats(seats: readonly CabinSeat[], id: number, n = EACH): CabinSeat[] {
  const all = withLegroom(seats).filter((s) => s.index > 0).sort((a, b) => a.at.z - b.at.z);
  if (!all.length) return [];
  const first = mix(id) < 0.5 ? -1 : 1, shift = Math.floor(mix(id + 7) * n), out: CabinSeat[] = [];
  for (let k = 0; k < n; k++) {
    const band = (k + shift) % n, part = all.slice(Math.floor((band * all.length) / n), Math.floor(((band + 1) * all.length) / n));
    const want = k % 2 ? -first : first, fit = part.filter((s) => Math.sign(s.at.x) === want), from = fit.length ? fit : part;
    const score = (s: CabinSeat) => Math.abs(s.at.x) * 2 + s.at.y + mix(id * 31 + s.index) * 0.3;
    if (from.length) out.push(from.reduce((a, b) => (score(b) > score(a) ? b : a)));
  }
  return out;
}

interface Load { seats: readonly CabinSeat[]; picks: CabinSeat[]; riders: Character[];   mate?: Appearance | null;   wait: number }

export class BusRiders {
  private ctx: Ctx;
  private loads = new Map<Car, Load>();
  private near: Car[] = [];
  constructor(ctx: Ctx) { this.ctx = ctx; }

  get count() { let n = 0; for (const l of this.loads.values()) n += l.riders.length; return n; }

  update(cars: readonly Car[], budget: number, used: number, dt: number) {
    const C = this.ctx.services.characters, eye = this.ctx.camera.position, near = this.near;
    coachRiders(this.ctx, cars, budget, dt);
    near.length = 0;
    for (const v of cars) if (v.rider && v.driver === 'ai' && v.alive && (v.kind === 'bus' ? v.owner === 'transit' : carries(v))) near.push(v);
    for (const [v, l] of this.loads) {
      if (v.kind === 'police') { if (!near.includes(v) || v.cabin?.seats !== l.seats || l.mate !== v.cabin?.partner) this.empty(v); }
      else if (v.kind !== 'bus' && v.alive && l.riders.length && (v.driver !== 'ai' || v.unoccupied)) {
        if (v.driver !== 'player' && (l.wait += dt) < 5 && (l.wait < 1 || Math.abs(v.speed) > 1)) { for (const r of l.riders) r.update(dt || 0.01); continue; }
        this.loads.delete(v); bailOut(this.ctx, v, l.riders, l.picks);
      } else if (!near.includes(v) || v.cabin?.seats !== l.seats) this.empty(v);
    }
    if (!C || !near.length) return;
    const rank = (v: Car) => v.object.position.distanceTo(eye) - (this.loads.has(v) ? 8 : 0) - (v.kind === 'police' ? 40 : 0);
    if (near.length > 1) near.sort((a, b) => rank(a) - rank(b));
    const hour = this.ctx.services.env?.time ?? 12, most = hour < 6 || hour >= 22 ? 1 : EACH;
    let spare = Math.min(Math.ceil(budget / 2) - this.count, budget - used), make = true;
    if (spare <= 0 && near[0].kind === 'police' && !this.loads.get(near[0])?.riders.length) {
      for (const [v, l] of this.loads) if (v.kind !== 'police' && l.riders.length && !l.wait) { spare += l.riders.length; this.empty(v); break; }
    }
    for (const v of near) {
      let l = this.loads.get(v);
      if (!l && spare <= 0) continue;
      if (!l) {
        const seats = v.cabin?.seats;
        if (!seats) continue;
        this.loads.set(v, (l = { seats, picks: v.kind === 'bus' ? spreadSeats(seats, v.id % 4) : passengerSeats(v, seats), riders: [], wait: 0, mate: v.cabin?.partner }));
      }
      if (make && spare > 0 && l.riders.length < (v.kind === 'bus' ? Math.min(most, l.picks.length) : l.picks.length)) {
        make = false; spare--;
        const k = l.riders.length, seat = l.picks[k];
        const bus = v.kind === 'bus';
        const ch = C.create(bus ? { seed: v.id * 7919 + 101 + k * 37, outfit: mix(v.id * 13 + k) < 0.65 ? 'student' : 'casual', backpack: false } : passengerLook(v, k));
        if (!bus && !seat.rear) noteFront(v, true);
        ch.object.userData.actor = true;
        v.cabin!.sit(ch.object, seat);
        ch.play('drive', 0); ch.update(1.5);
        l.riders.push(ch);
      }
      for (const r of l.riders) r.update(dt || 0.01);
    }
  }

  private empty(v: Car) {
    const l = this.loads.get(v);
    if (!l) return;
    l.riders.forEach(drop); this.loads.delete(v); noteFront(v, false);
  }
}

function drop(ch: Character) { ch.object.removeFromParent(); ch.dispose(); }

import { yawFromDir } from '../../core/geo.ts';
import type { Ctx } from '../../core/types.ts';
import { ridersBusKept, ridersOpenBus } from './peaceful-borrow/borrow.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { pose } from './path.ts';
import type { Sim } from './sim.ts';

const LONGEST = 9.5;
const q = pose();

export class Paratransit {
  van: Vehicle | null = null;
  private ctx: Ctx;
  private sim: Sim;
  private rng: () => number;
  private seen: (x: number, z: number) => boolean;
  private wait: number;
  private rest = 0;
  private idle = false;
  private none = false;

  constructor(ctx: Ctx, sim: Sim, seen: (x: number, z: number) => boolean) {
    this.ctx = ctx; this.sim = sim; this.seen = seen;
    this.rng = ctx.rng('transit.van');
    this.wait = 15 + this.rng() * 30;
  }

  update(dt: number) {
    if (this.none) return;
    const v = this.van, { vehicles, player, traffic } = this.ctx.services, p = player.position;
    if (!v) {
      if ((this.wait -= dt) > 0) return;
      this.wait = 10;
      if (traffic && traffic.density > 0 && this.sim.period !== 'late') this.start();
      return;
    }
    if (!vehicles.all.includes(v) || ridersBusKept(v)) { this.gone(); return; }
    const d = Math.hypot(v.position.x - p.x, v.position.z - p.z);
    this.rest = v.speed < 0.5 ? this.rest + dt : 0;
    if (d > 450 || (this.rest > (this.idle ? 8 : 40) && !this.seen(v.position.x, v.position.z))) { this.remove(); return; }
    if (this.idle && this.rest > 6) this.next(v);
  }

  remove() {
    const v = this.van;
    if (!v) return;
    this.gone();
    if (ridersBusKept(v)) return;
    this.ctx.services.traffic.release(v);
    this.ctx.services.vehicles.remove(v);
  }

  private gone() { this.van = null; this.wait = 120 + this.rng() * 180; }

  private spot(x: number, z: number, near: number, far: number, ok: () => boolean) {
    const lines = [...new Set(this.sim.trips.map((t) => t.pattern))].filter((l) => this.sim.active(l));
    for (let k = 0, tries = 0; k < Math.min(8, lines.length * 2) && tries < 12; k++) {
      const path = lines[Math.floor(this.rng() * lines.length)].path;
      for (let s = this.rng() * 40; s < path.length && tries < 12; s += 40) {
        path.at(s, q);
        const d = Math.hypot(q.x - x, q.z - z);
        if (d < near || d > far || this.rng() < 0.5) continue;
        tries++;
        if (!path.onDeck(s) && Math.abs(path.turn(s - 15, s + 15)) < 0.2 && ok()) return true;
      }
    }
    return false;
  }

  private start() {
    const { vehicles, player } = this.ctx.services;
    if (!this.spot(player.position.x, player.position.z, 120, 280, () => !this.seen(q.x, q.z) && !vehicles.near(q.x, q.z, 14).length)) return;
    const v = vehicles.spawn('bus', q.x, q.z, yawFromDir(q.dx, q.dz), { owner: 'transit', kinematic: true, driver: 'ai', enterable: false, body: 'cutaway' });
    if (!v) return;
    if (v.size.z > LONGEST) { vehicles.remove(v); this.none = true; return; }
    ridersOpenBus(v);
    this.van = v; this.next(v);
  }

  private next(v: Vehicle) {
    this.rest = 0; this.idle = false;
    const done = () => { if (this.van === v) this.idle = true; };
    if (!this.spot(v.position.x, v.position.z, 350, 900, () => true)) { done(); return; }
    this.ctx.services.traffic.driveTo(v, q.x, q.z).then(done, done);
  }
}

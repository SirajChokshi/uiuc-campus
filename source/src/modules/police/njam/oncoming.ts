import { refused } from '../peaceful-cops/seal.ts';
import type { Ctx } from '../../../core/types.ts';
import { leeway, runway } from '../../traffic/behavior/lane.ts';
import type { Mood } from '../../traffic/behavior/mood.ts';
import { CAR } from '../../traffic/graph.ts';
import { sample } from '../../traffic/path.ts';
import type { Agent, Body, Sim } from '../../traffic/sim.ts';
import type { PoliceService } from '../api.ts';

const P = sample();
const STEP = 0.15, PATIENCE = 10;

interface Held { a: Agent; from: number; shift: number; honked: boolean }

export class Oncoming {
  private sim: Sim;
  private police: () => PoliceService | undefined;
  private wait = 0;
  private held = new Map<Agent, Held>();
  private rested = new WeakMap<Agent, number>();
  private pack: Body[] = [];
  private near: Agent[] = [];
  private grab = (a: Agent) => { this.near.push(a); };

  constructor(sim: Sim, police: () => PoliceService | undefined) { this.sim = sim; this.police = police; }

  get busy() { return this.held.size > 0; }

  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = STEP;
    const sim = this.sim, now = sim.time, F = this.police();
    let me: Body | null = null;
    this.pack.length = 0;
    if (F && F.level > 0 && (F.pursuing ?? true)) {
      for (const b of sim.bodies) {
        if (b.player) { if (b.kind === 'vehicle' && b.hw > 0.6) me = b; }
        else if (b.siren && b.vx * b.vx + b.vz * b.vz > 9) this.pack.push(b);
      }
    }
    for (const h of this.held.values()) {
      const a = h.a;
      if (a.dead || !a.mood || a.passing || a.lane.src || a.held.length) { this.held.delete(a); continue; }
      if (now - h.from > PATIENCE || !me) { this.held.delete(a); this.rested.set(a, now + 8); continue; }
      const lon = (me.x - a.x) * a.dx + (me.z - a.z) * a.dz;
      if (!h.honked && lon < 6) {
        h.honked = true;
        const m = a.mood;
        if (m.t.temper > 0.55 && !m.honks) { m.honks = 1; m.honkAt = now + 0.2; m.honkStyle = m.t.temper > 0.8 ? 1 : 0; }
      }
      if (this.coming(a, me) || this.pack.some((b) => this.coming(a, b))) this.keep(h);
      else { this.held.delete(a); this.rested.set(a, now + 3); }
    }
    if (!me) return;
    const sp = Math.hypot(me.vx, me.vz);
    if (sp < 7 || !this.pack.some((b) => Math.abs(b.x - me!.x) < 120 && Math.abs(b.z - me!.z) < 120)) return;
    const ux = me.vx / sp, uz = me.vz / sp, reach = Math.min(95, 30 + sp * 3.5);
    this.near.length = 0;
    sim.around(me.x + ux * reach * 0.5, me.z + uz * reach * 0.5, reach * 0.6 + 10, this.grab);
    for (const a of this.near) {
      const m = a.mood;
      if (!m || a.cls !== CAR || !a.ambient || m.curb || this.held.has(a) || (this.rested.get(a) ?? 0) > now) continue;
      if (a.dx * ux + a.dz * uz > -0.8 || Math.abs(a.y - (me.y ?? a.y)) > 4) continue;
      const rx = a.x - me.x, rz = a.z - me.z, lon = rx * ux + rz * uz;
      if (lon < 12 || lon > reach * (1 - 0.35 * m.t.nerve)) continue;
      const l = a.lane, e = l.edge;
      const across = (me.z - a.z) * a.dx - (me.x - a.x) * a.dz + l.lat + a.shift;
      if (Math.abs(across) > e.width / 2 + 1) continue;
      if (!this.free(a, m)) continue;
      const h: Held = { a, from: now, shift: this.room(a), honked: false };
      this.held.set(a, h);
      a.intend = null;
      this.keep(h);
      sim.life.cue('makeWay', a);
    }
  }

  private coming(a: Agent, b: Body) {
    const rx = b.x - a.x, rz = b.z - a.z, lon = rx * a.dx + rz * a.dz;
    return lon > -8 && lon < 130 && Math.abs(rz * a.dx - rx * a.dz) < 16 && b.vx * a.dx + b.vz * a.dz < 1;
  }

  private keep(h: Held) {
    h.a.pull = Math.max(h.a.pull, this.sim.time + 1.2);
    h.a.shiftGoal = h.shift;
  }

  private free(a: Agent, m: Mood) {
    const l = a.lane, e = l.edge, stop = (a.v * a.v) / 8;
    if (l.src || a.held.length || e.internal || e.roundabout || a.passing || a.push > 0 || a.glide !== 0 || a.shift !== 0) return false;
    if (m.act !== 'none' && m.act !== 'gawk') return false;
    return this.sim.life.ops.sinceJunction(a) + stop > a.hl + 5 && runway(a, 60) > stop + 4;
  }

  private room(a: Agent) {
    let room = Math.min(1.8, leeway(a, 1, true));
    a.lane.path.at(a.s, P);
    const span = (a.v * a.v) / 7 + 4;
    const mind = (x: number, z: number, dx: number, dz: number, hl: number, hw: number) => {
      const rx = x - P.x, rz = z - P.z;
      if (Math.abs(rx) > 60 || Math.abs(rz) > 60) return;
      const c = Math.abs(dx * P.dx + dz * P.dz), s = Math.abs(dx * P.dz - dz * P.dx), el = c * hl + s * hw, ew = s * hl + c * hw;
      const lon = rx * P.dx + rz * P.dz, lat = rz * P.dx - rx * P.dz;
      if (lat < a.hw * 0.5 + ew * 0.5 || lon + el < -a.hl - 1 || lon - el > a.hl + span) return;
      room = Math.min(room, lat - ew - a.hw - 0.5);
    };
    for (const b of this.sim.bodies) if (b.kind !== 'ped' && !(Math.abs((b.y ?? a.y) - a.y) > 4)) mind(b.x, b.z, b.dx, b.dz, b.hl, b.hw);
    this.sim.around(a.x, a.z, 50, (o) => { if (o !== a && o.lane !== a.lane && !(Math.abs(o.y - a.y) > 4)) mind(o.x, o.z, o.dx, o.dz, o.hl, o.hw); });
    return room < 0.2 ? 0 : room;
  }
}

export function heedChases(ctx: Ctx, sim: Sim) {
  if (refused('heedChases')) return;
  const police = () => ctx.services.police, o = new Oncoming(sim, police), life = sim.life, up = life.update.bind(life);
  life.update = (dt) => {
    up(dt);
    if (o.busy || (police()?.level ?? 0) > 0) o.update(dt);
  };
}

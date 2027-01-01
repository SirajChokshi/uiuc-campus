import type { V3 } from '../../../core/physics.ts';
import type { Agent } from '../agent.ts';
import { streamHome, streamPull } from '../bugpeds/streams.ts';
import { bandAt, type Band } from '../corridor.ts';
import type { Sim } from '../sim.ts';
import { clamp, type Sample } from '../util.ts';

const ROOM = 1.2;
const AHEAD = 2.6;
const FARTHEST = 9;
const DETOUR = 3.2;
const PATIENCE = 2.2;

export interface Way { x: number; z: number; v: number; slow: number }
interface Choice { k: number; until: number; waited: number }

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const band: Band = { lo: 0, hi: 0, min: 0, max: 0 };

export class CameraRoom {
  private sim: Sim;
  private cam: V3;
  private way: Way = { x: 0, z: 0, v: 0, slow: 1 };
  private chosen = new WeakMap<Agent, Choice>();

  constructor(sim: Sim, cam: V3) { this.sim = sim; this.cam = cam; }

  private open(a: Agent, x: number, z: number, need: number) {
    const { obs, net, footing, crowd } = this.sim, p = a.position, e = a.edge;
    if (obs.rails.bars(p, x, z, 0.2)) return false;
    if (crowd.keepOut.any && crowd.keepOut.crosses(p.x, p.z, x, z)) return false;
    if (footing.loose(a)) return !e!.deck || need < 0.6;
    if (!obs.free(x, z, 0.3) || obs.crossesWall(p.x, p.z, x, z)) return false;
    if (e?.deck) {
      if (need > 1.2) return false;
      e.line.sample(e.line.project(x, z), q);
      if (Math.hypot(q.x - x, q.z - z) > Math.max(1, Math.hypot(q.x - p.x, q.z - p.z))) return false;
    }
    return a.state === 'cross' || !net.roadAt(x, z, 0.2) || !!net.roadAt(p.x, p.z, 0.2);
  }

  make(a: Agent, vx: number, vz: number, lead: boolean, dt: number, usual?: { x: number; z: number; v: number }): Way | null {
    const sim = this.sim, f = sim.focus, c = this.cam, p = a.position, w = this.way;
    if (f.inside || a.mind?.act || a.mind?.rider === 'on' || Math.abs(f.y - p.y) > 2 || c.y - p.y > 4) return null;
    if ((a.state !== 'walk' && a.state !== 'cross') || a.goal?.free !== undefined) return null;
    const sx = f.x - c.x, sz = f.z - c.z, len = Math.hypot(sx, sz);
    if (len < 0.5 || len > FARTHEST) return null;
    if (a.goal) {
      const t = clamp(((a.goal.x - c.x) * sx + (a.goal.z - c.z) * sz) / (len * len), 0, 1);
      if (Math.hypot(c.x + sx * t - a.goal.x, c.z + sz * t - a.goal.z) < ROOM + 0.5) return null;
    }
    if (usual && usual.v < 0) return null;
    const give = usual && usual.v > 0 ? usual.v : 0;
    w.v = 0; w.slow = 1;
    let rx = f.vx - vx, rz = f.vz - vz;
    const sp = Math.hypot(rx, rz);
    if (sp < 0.4) return null;
    rx /= sp; rz /= sp;
    const nx = -rz, nz = rx;
    const aF = (p.x - f.x) * rx + (p.z - f.z) * rz, lF = (p.x - f.x) * nx + (p.z - f.z) * nz;
    const aC = (p.x - c.x) * rx + (p.z - c.z) * rz, lC = (p.x - c.x) * nx + (p.z - c.z) * nz;
    const near = Math.min(aF, aC), far = Math.max(aF, aC);
    const room = sp > 3 ? ROOM + 0.1 : ROOM, up = room - Math.min(lF, lC), down = room + Math.max(lF, lC);
    const now = sim.time;
    let ch = this.chosen.get(a);
    if (ch && now > ch.until) { this.chosen.delete(a); ch = undefined; }
    if (far < -0.9 || near > 14) return give ? null : w;
    if (up <= 0 || down <= 0) {
      if (ch && Math.min(up, down) > -0.6) { ch.until = now + 0.6; this.keep(a, lead, 0.5); }
      return give ? null : w;
    }
    const meet = Math.abs(lC - lF) > 1e-3 ? clamp(-lF / (lC - lF), 0, 1) : 0;
    const enter = Math.max(0, Math.min(near + 0.5, aF + (aC - aF) * meet) - 0.8), t = enter / sp;
    if (t > AHEAD) return give ? null : w;

    const pv = Math.hypot(f.vx, f.vz), av = Math.hypot(vx, vz);
    if (pv > 1.2 && av > 0.3 && Math.abs(vx * f.vx + vz * f.vz) < 0.6 * pv * av && a.state === 'walk') {
      const ux = f.vx / pv, uz = f.vz / pv, ox = p.x - f.x, oz = p.z - f.z;
      const side = oz * ux - ox * uz, on = vz * ux - vx * uz, toward = -side * Math.sign(on);
      const along = ox * ux + oz * uz;
      const tail = -((c.x - f.x) * ux + (c.z - f.z) * uz);
      if (toward > 1.1 && toward < 0.9 + Math.abs(on) * 1.6 && along > -Math.max(tail, 0) - 1 && along < pv * (toward / Math.max(Math.abs(on), 0.5) + 0.6) + 1) {
        if (!ch) this.chosen.set(a, (ch = { k: 0, until: 0, waited: 0 }));
        ch.until = now + 1.5;
        if (ch.waited < PATIENCE) {
          ch.waited += dt;
          w.slow = toward < 1.6 ? 0.05 : 0.4;
          if (toward < 1.6) a.checkT = 0;
          return w;
        }
      }
    }

    const fits = (k: number) => {
      const need = k > 0 ? up : down;
      return need <= DETOUR && this.open(a, p.x + nx * k * need, p.z + nz * k * need, need);
    };
    let k = (give ? a.berth : 0) || ch?.k || a.berth || 0;
    if (!k) {
      const bias = (lC - lF) * 0.25;
      const cu = up + Math.max(0, -bias), cd = down + Math.max(0, bias);
      k = Math.abs(cu - cd) < 0.24 ? -1 : cu < cd ? 1 : -1;
    }
    if (!fits(k)) {
      if (!give && fits(-k) && (near > 1 || (k > 0 ? up : down) > DETOUR)) k = -k;
      else return null;
    }
    if (!ch) this.chosen.set(a, (ch = { k, until: 0, waited: 0 }));
    ch.k = k; ch.until = now + 0.8;
    const need = k > 0 ? up : down;
    a.berth = k;
    w.x = nx * k; w.z = nz * k;
    w.v = Math.max(give, clamp((need / Math.max(t - 0.15, 0.25)) * 1.3, 0.3, sp > 3 ? 3 : 1.8));
    w.slow = w.v > 2 ? 0.6 : need > 1.3 ? 0.6 : 0.85;
    if (a.dist < 1.5 && (f.x - p.x) * vx + (f.z - p.z) * vz > 0.6 * av) w.slow = 0.2;
    this.keep(a, lead, 0.8);
    return w;
  }

  private keep(a: Agent, lead: boolean, hold: number) {
    if (a.berthT < hold) a.berthT = hold;
    const e = a.edge;
    if (!lead || !e?.corridor) return;
    const p = a.position;
    e.line.sample(a.dir > 0 ? a.s : e.len - a.s, q);
    const here = ((p.z - q.z) * q.dx - (p.x - q.x) * q.dz) * a.dir;
    a.veer = a.avoid = clamp(here - streamHome(a, bandAt(e, a.s + 1.5, a.dir, band), streamPull(this.sim.demand.rush)), -2.5, 2.5);
    a.hold = 1.5; a.passSide = 0;
  }
}

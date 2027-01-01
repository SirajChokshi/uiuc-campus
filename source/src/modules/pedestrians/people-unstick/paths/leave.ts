import { flood, type Job } from '../../actors/grid.ts';
import type { Agent } from '../../agent.ts';
import { wayOut } from '../../bugpeds/spurs.ts';
import { roomAt } from '../../footing/mend.ts';
import { sweep } from '../../footing/sweep.ts';
import type { WEdge } from '../../network.ts';
import type { Recovery } from '../../people-street/recover.ts';
import { ground, parkedAt, sound, type Found, type Landing } from '../../people-street/wayout.ts';
import type { Sim } from '../../sim.ts';
import { cellKey, dist } from '../../util.ts';
import { endOf, rawOf, type Reach } from './reach.ts';

const RANGE = 32;
const FORGET = 45;

export const recoveryOf = (sim: Sim) => (sim as unknown as { recovery: Recovery }).recovery;

export function onwardDir(sim: Sim, reach: Reach, e: WEdge, s: number, dir: number) {
  dir = wayOut(sim.net, e, dir);
  const n = endOf(e, dir), run = reach.run(e, endOf(e, -dir)).run - rawOf(e, dir, s);
  if (run < 15 && reach.run(e, n).run - rawOf(e, -dir, s) > run + 5) return -dir;
  return dir;
}

export class Leaving {
  private sim: Sim;
  private reach: Reach;
  private job: { a: Agent; x: number; z: number; run: Job<Found>; key: number } | null = null;
  private failed = new Map<number, number>();
  private rest = new WeakMap<Agent, number>();
  readonly tally = { led: 0, rested: 0, removed: 0 };

  constructor(sim: Sim, reach: Reach) { this.sim = sim; this.reach = reach; }
  reset() { this.job = null; this.failed.clear(); }

  update(sliced: boolean) {
    const j = this.job;
    if (!j) return;
    const a = j.a;
    if (!free(a) || dist(a.position.x - j.x, a.position.z - j.z) > 3) { this.job = null; return; }
    const end = sliced ? performance.now() + 0.5 : Infinity;
    do {
      const r = j.run.next();
      if (!r.done) continue;
      this.job = null;
      if (r.value) { recoveryOf(this.sim).lead(a, r.value.pts, r.value.to); this.tally.led++; return; }
      if (this.failed.size > 60) this.failed.clear();
      this.failed.set(j.key, this.sim.time);
      this.stay(a);
      return;
    } while (performance.now() < end);
  }

  help(a: Agent, scrap: Set<WEdge>) {
    const now = this.sim.time, p = a.position;
    if ((this.rest.get(a) ?? -1) > now || this.job) return;
    this.rest.set(a, now + 6);
    const key = cellKey(Math.floor(p.x / 4), Math.floor(p.z / 4)), no = this.failed.get(key);
    this.sim.far.retain(a, 6);
    if (no !== undefined && now >= no && now - no < FORGET) { this.stay(a); return; }
    this.job = { a, x: p.x, z: p.z, key, run: this.search(a, scrap) };
  }

  private *search(a: Agent, scrap: Set<WEdge>): Job<Found> {
    const sim = this.sim, { x, y, z } = a.position, { ensure, levels } = sim.host(), near = recoveryOf(sim).standing;
    const lanes = sim.footing.lanes, layered = levels.near(x, z), keep = sim.crowd.keepOut;
    const grid = new Map<number, Landing[]>(), at = { x: 0, z: 0 };
    let any = false;
    for (const e of sim.net.edgesNear(x, z, RANGE)) {
      if (scrap.has(e) || e.kind === 'crossing' || e.deck || e.passage) continue;
      const s0 = e.line.project(x, z), q = e.line.sample(s0);
      if (dist(q.x - x, q.z - z) > RANGE) continue;
      ensure(e);
      if (!sound(e) || this.reach.scrap(e)) continue;
      for (let r = Math.max(e.corridor!.from, s0 - 14); r <= Math.min(e.corridor!.to, s0 + 14); r += 1.5) {
        roomAt(e, r, at);
        if (lanes.on(at.x, at.z) || sim.obs.hits(at.x, at.z, 0.25) || parkedAt(near, at.x, at.z, y, 0.7)) continue;
        if (layered && Math.abs(levels.on(e, r) - y) > 1.2) continue;
        if (keep.any && keep.has(at.x, at.z, 1)) continue;
        const p = e.line.sample(r), dir = onwardDir(sim, this.reach, e, r, (at.x - x) * p.dx + (at.z - z) * p.dz >= 0 ? 1 : -1);
        const l: Landing = { e, dir, s: rawOf(e, dir, r), x: at.x, z: at.z, extra: e.kind === 'cycle' ? 4 : 0, on: false };
        const k = cellKey(Math.floor(at.x / 2), Math.floor(at.z / 2)), c = grid.get(k);
        if (c) c.push(l); else grid.set(k, [l]);
        any = true;
      }
      yield;
    }
    if (!any) return null;
    const hit = (u: number, v: number) => {
      const i = Math.floor(u / 2), j = Math.floor(v / 2);
      for (let m = -1; m <= 1; m++) for (let o = -1; o <= 1; o++) {
        const c = grid.get(cellKey(i + m, j + o));
        if (c) for (const l of c) if ((l.x - u) ** 2 + (l.z - v) ** 2 < 1 && !sweep(sim.obs, u, v, l.x, l.z, 0.2)) return { v: l, extra: l.extra, x: l.x, z: l.z };
      }
      return null;
    };
    const got = yield* flood<Landing>(ground(sim, a, near, 10), x, z, hit, { cell: 0.6, reach: RANGE, limit: 2600 });
    return got.pts && got.pts.length >= 4 ? { pts: got.pts.slice(2), to: got.v } : null;
  }

  private stay(a: Agent) {
    const sim = this.sim, p = a.position, host = sim.crowd.host;
    this.rest.set(a, sim.time + 40);
    if (a.mind?.errand) sim.crowd.living.done(a);
    if (!sim.classChange.doors.watched(p.x, p.y, p.z) && !host.visible(p.x, p.z)) { sim.remove(a); this.tally.removed++; return; }
    if (sim.footing.lanes.on(p.x, p.z)) return;
    host.release(a);
    a.resume = 'walk'; a.next = null;
    const phone = a.id % 3 !== 0;
    a.state = phone ? 'phone' : 'idle'; a.anim = phone ? 'phone' : 'idle';
    a.timer = 25 + (a.id % 15);
    this.tally.rested++;
  }
}

export const free = (a: Agent) => a.alive && a.state === 'walk' && !a.goal && !a.passage && !a.npc && !a.sheltered && !a.mind?.act && !a.mind?.rider && (!a.group || a.group.leader === a);

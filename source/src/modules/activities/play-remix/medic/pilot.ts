import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import { footpaths } from '../../footpath.ts';
import { dist } from '../../graph.ts';
import { local } from '../../packs/jobs/roads.ts';
import type { Shift } from '../../packs/jobs/shift.ts';

const DRIVE_KEYS = ['forward', 'back', 'left', 'right'] as const;

export class Walker {
  private sh: Shift<unknown>;
  private tapped = -9; private path: XZ[] = []; private goal: XZ | null = null; private planned = -9;
  private last: XZ = [0, 0]; private still = 0; private since = 0; private frame = 0; private was = -9; private leaving = -1; private knocks = 0;
  private by: XZ[] = []; private byUntil = 0;
  constructor(sh: Shift<unknown>) { this.sh = sh; }
  tap(k: string): string[] { const t = this.sh.s.ctx.time; if (t - this.tapped < 1.2) return []; this.tapped = t; return [k]; }

  leave(): string[] {
    const sh = this.sh, t = sh.s.ctx.time, I = sh.s.ctx.input;
    if (this.leaving < 0 || t - this.leaving > 8) this.leaving = t;
    const busy = Math.abs(sh.ride.speed) > 0.3 || DRIVE_KEYS.some((k) => I.held(k));
    return busy && t - this.leaving < 6 ? [] : this.tap('KeyF');
  }

  private offered() {
    const sh = this.sh, p = sh.s.ctx.interactions.active.find((q) => q.action === 'vehicle');
    if (!p || !p.item.at) return false;
    const o = sh.S.vehicles.offered;
    return o === undefined || o === sh.ride;
  }

  private around(me: XZ, to: XZ): XZ[] {
    const v = this.sh.ride, c = this.sh.here, s = Math.sin(v.yaw), k = Math.cos(v.yaw), hw = v.size.x / 2, hl = v.size.z / 2;
    const fr = (q: XZ): XZ => { const x = q[0] - c[0], z = q[1] - c[1]; return [x * k - z * s, -(x * s + z * k)]; };
    const [r, f] = fr(me), [R, G] = fr(to);
    let hit = false;
    for (let i = 1; i < 20 && !hit; i++) { const u = i / 20; hit = Math.abs(r + (R - r) * u) < hw + 0.3 && Math.abs(f + (G - f) * u) < hl + 0.3; }
    if (!hit) return [];
    const end = (Math.abs(f) > hl ? Math.sign(f) : Math.abs(G) > hl ? Math.sign(G) : Math.sign(f + G) || -1) * (hl + 1.5);
    const a = (Math.sign(r) || 1) * (hw + 1.2), b = (Math.sign(R) || 1) * (hw + 1.2), out: XZ[] = [];
    if (Math.abs(f) <= hl + 0.5) out.push(local(c, v.yaw, end, a));
    if (Math.abs(G) <= hl + 0.5) out.push(local(c, v.yaw, end, b));
    return out;
  }

  keys(to: XZ | undefined, wait: boolean): string[] {
    const sh = this.sh, P = sh.S.player, t = sh.s.ctx.time, me = sh.s.here, v = sh.ride;
    if (t - this.was > 1) { this.since = 0; this.path = []; this.by = []; this.goal = null; this.knocks = 0; this.leaving = -1; }
    this.was = t; this.frame++; this.since += 1 / 30;
    if (sh.s.car && sh.s.car !== v) return this.tap('KeyF');
    if (P.mode !== 'foot' || wait) return [];
    const side = (me[0] - sh.here[0]) * Math.cos(v.yaw) - (me[1] - sh.here[1]) * Math.sin(v.yaw) >= 0 ? 1 : -1;
    const door = local(sh.here, v.yaw, 1, side * (v.size.x / 2 + 0.7));
    if (!to && dist(me, sh.here) < 5.5 && this.offered()) return this.tap('KeyF');
    const goal = to ?? door;
    if (this.since > 60 || (!to && this.since > 25)) {
      this.since = 0;
      if (to) void sh.s.teleport(goal); else sh.S.vehicles.enter(v);
      return [];
    }
    let aim = goal;
    while (this.by.length && dist(me, this.by[0]) < 1) this.by.shift();
    if (t > this.byUntil) this.by = [];
    if (!this.by.length && dist(me, sh.here) < 12) { this.by = this.around(me, goal); this.byUntil = t + 6; }
    if (this.by.length) aim = this.by[0];
    else if (dist(me, goal) > 3) {
      if (!this.goal || dist(this.goal, goal) > 4 || t - this.planned > 4) {
        this.goal = [goal[0], goal[1]]; this.planned = t;
        const F = footpaths(sh.s.ctx, sh.s.sites);
        this.path = (F.live ? F.route(me, goal, 80, 80).slice(1, -1) : sh.S.world.route(me, goal, 'walk')).slice();
      }
      while (this.path.length && dist(me, this.path[0]) < 1.5) this.path.shift();
      if (this.path[0]) aim = this.path[0];
    }
    const k = Math.round(wrapAngle(yawFromDir(aim[0] - me[0], aim[1] - me[1]) - P.cameraYaw) / (Math.PI / 4)), out: string[] = [];
    if (Math.abs(k) <= 1) out.push('KeyW');
    if (Math.abs(k) >= 3) out.push('KeyS');
    if (k >= 1 && k <= 3) out.push('KeyA');
    if (k <= -1 && k >= -3) out.push('KeyD');
    if (dist(me, goal) > 8) out.push('ShiftLeft');
    this.still = dist(me, this.last) < 0.02 ? this.still + 1 / 30 : 0; this.last = [...me];
    if (this.still > 0.8) {
      if (this.frame % 20 === 0) out.push('Space');
      if (this.still > 2.5) { this.still = 0; this.planned = -9; this.by = []; if (++this.knocks > 3) { this.knocks = 0; this.since = 61; } }
    }
    return out;
  }
}

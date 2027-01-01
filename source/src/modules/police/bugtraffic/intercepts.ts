import type { Ctx } from '../../../core/types.ts';
import type { ChaseOptions, ChaseStatus } from '../api.ts';
import type { Meeting } from '../tactics/meetings.ts';
import type { Cruiser, Host } from '../tactics/host.ts';
import type { Ground, Quarry, Unit } from '../tactics/pacer.ts';
import { PRESSURE } from '../tactics/pressure.ts';
import { callsign } from '../tactics/radio.ts';
import { clamp, dist, type Snap } from '../nav.ts';
import { junctions } from '../tactics/cutoff.ts';
import { CutIn } from './cutin.ts';
import { onMission } from '../people-soak/mission.ts';

export interface Pursuit {
  ctx: Ctx; h: Host; q: Quarry | null; live: number; opts: ChaseOptions; status: ChaseStatus; hunted: number;
  cutoff: { posts: Map<Cruiser, { m: Meeting }> };
  announce(c: Cruiser, m: Meeting): Cruiser;
  evasion: { off: number; gain(level: number, n: number): void };
  pacer: { unit: Unit | null }; bumper: { unit: Unit | null }; box: { has(c: Cruiser): boolean };
}

const PULL = ['Cutting in front of {him} now!', 'Pulling out ahead. I will slow {him} down.', 'Got in front! Braking {him} up.'];
const PAST = ['{She} got round me!', 'Slipped right past. Stay on {him}.'];

export class Intercepts {
  readonly cut: CutIn;
  private t: Pursuit;
  private n = 0;
  private taught = false;
  private arm = 1;

  constructor(t: object) {
    const T = (this.t = t as Pursuit), S = T.ctx.services;
    const g: Ground = { roads: T.h.roads, street: (x, z) => T.h.onStreet(x, z, 2), bodies: (u) => { const me = S.player.vehicle; return T.h.bodies(u as Cruiser, true).filter((b) => !me || b.x !== me.position.x || b.z !== me.position.z); } };
    this.cut = new CutIn(g, {
      pull: (u) => {
        const c = u as Cruiser;
        S.audio?.play('siren_chirp', { at: c.v.position, volume: 0.9 });
        S.audio?.play('screech', { at: c.v.position, volume: 0.5 });
        S.feedback?.cue?.('warn', { strength: 0.6, skip: ['sound'] });
        T.h.say(callsign(c.v.id), PULL[this.n++ % PULL.length], true);
        T.h.talkT = 8;
        if (!this.taught) { this.taught = true; S.hud?.toast('They cut in front to slow you. Swerve round them', 3); }
      },
      passed: (u) => {
        const c = u as Cruiser;
        if (T.evasion.off < 0) T.evasion.gain(T.h.wanted.level, 1);
        S.feedback?.cue?.('near_miss', { strength: 0.7 });
        T.h.say(callsign(c.v.id), PAST[this.n++ % PAST.length], true);
      },
    });
  }

  update(dt: number) {
    const T = this.t, h = T.h, w = h.wanted, q = T.q;
    if (!q || w.searching) { if (this.cut.now.size) this.cut.reset(); return; }
    const ok = T.live < 0.3 && w.fatigue < 0.75 && !T.opts.without?.includes('intercept') && !onMission(T.ctx.services.activities);
    this.cut.update(dt, w.level, ok, T.cutoff.posts, q, Math.hypot(q.vx, q.vz), (u) => {
      const c = u as Cruiser;
      return h.cars.includes(c) && c.mode === 'chase' && c.v.kinematic !== false && c !== T.pacer.unit && c !== T.bumper.unit && !T.box.has(c);
    });
  }

  arrive(s: Snap, fwd: boolean, ok: (q: Snap) => boolean, make: (q: Snap, dx: number, dz: number, off?: number) => Cruiser | null): Cruiser | null {
    const T = this.t, h = T.h, q = T.q, G = h.roads;
    if (!q || h.wanted.level < 3 || onMission(T.ctx.services.activities)) return null;
    const sp = Math.hypot(q.vx, q.vz);
    if (sp < 9) return null;
    const aim = clamp(sp * 5.5, 90, 170), arm = (m: Meeting) => (-(m.side!.x - m.x) * m.dz + (m.side!.z - m.z) * m.dx < 0 ? -1 : 1);
    const cost = (m: Meeting) => Math.abs(m.len - aim) + (arm(m) === this.arm ? 50 : 0);
    let tries = 0;
    for (const m of junctions(G, s, fwd, 70, 260, 12).sort((a, b) => cost(a) - cost(b))) {
      const side = m.side!, out = dist(side.x, side.z, m.x, m.z);
      if (m.edge.edge.road.width < 7 || [...this.cut.now.values()].some((c) => c.m.x === m.x && c.m.z === m.z)) continue;
      const want = clamp((m.len / sp - 2) * 16, 35, 130);
      let at: Snap | null = null, back = 1;
      for (const r of [want, want + 30, 50, 80]) {
        const o = r > out ? G.ahead(side, side.fwd, r - out, true) : G.ahead(side, !side.fwd, out - r);
        if (o && ok(o)) { at = o; back = (o.fwd ? 1 : -1) * (r > out ? -1 : 1); break; }
      }
      if (!at) continue;
      if (++tries > 3) break;
      const c = make(at, at.dx * back, at.dz * back);
      if (!c) return null;
      c.d.speed = 14;
      if (!this.cut.send(c, m, q, sp)) { h.dropCar(c, true); continue; }
      this.arm = arm(m);
      return T.announce(c, m);
    }
    if (this.cut.ready) for (const len of [150, 190, 240, 305]) {
      const at = G.ahead(s, fwd, len);
      if (!at || at.edge.road.width < 8 || !ok(at)) continue;
      const k = at.fwd ? 1 : -1, dx = at.dx * k, dz = at.dz * k, c = make(at, dx, dz, 1.6);
      if (!c) return null;
      const m: Meeting = { x: at.x, z: at.z, dx, dz, len, edge: at, side: null, name: at.edge.road.name };
      if (this.cut.ahead(c, m, q, sp)) return T.announce(c, m);
      h.dropCar(c, true);
    }
    return null;
  }

  steer(c: Cruiser, dt: number) {
    const q = this.t.q;
    if (!q || !this.cut.now.size) return false;
    const L = this.t.h.wanted.level, k = PRESSURE[L];
    const on = this.cut.drive(c, dt, q, Math.hypot(q.vx, q.vz), L, k.top, k.accel);
    if (on && !this.t.h.wanted.searching) this.t.status.warn ??= this.cut.warn;
    return on;
  }
}

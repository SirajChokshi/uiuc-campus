import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { clamp, dist, isStreet } from '../../nav.ts';
import { compass, shortStreet } from '../../tactics/radio.ts';
import { RESPONSE } from '../../wanted.ts';
import { isCar, type Chase, type Layer, type MakeLayer, type Unit } from '../api.ts';
import { Tracker, type Eye } from './tracker.ts';
import { HEAR, KEEP, PRESS } from './tuning.ts';
import { turnOf, type Sighting } from './watch.ts';

export { HEAR, KEEP, ODDS, PACE, PRESS } from './tuning.ts';

const SAMPLE = 0.1, THINK = 0.3;

export class Tracking implements Layer {
  readonly name = 'track';
  readonly T: Tracker;
  pressed = 0;
  private c: Chase;
  private beat = 0;
  private think = 0;
  private car = false;
  private ride = false;
  private minor = false;
  private chaser: XZ | null = null;
  private since = 0;
  private broke = false;
  private lean0: number | null = null;
  private held: XZ | null = null;
  private told = -99;
  private called = false;
  private rng: () => number;

  constructor(c: Chase) {
    this.c = c;
    this.T = new Tracker({ roads: c.h.roads, walks: c.h.walks, obs: c.h.obs });
    this.rng = c.ctx.rng?.('police-track') ?? Math.random;
  }

  reset() { this.T.reset(); this.held = this.chaser = this.lean0 = null; this.broke = false; this.pressed = this.beat = this.think = 0; this.called = false; }

  private get P() { return this.c.ctx.services.player; }

  private get sharp() {
    const c = this.c, t = c.tac;
    return !c.idle && !c.shaken && !t.disguised && !(t.evasion?.off >= 0) && !(t.footwork?.off >= 0);
  }

  update(dt: number) {
    const c = this.c, h = c.h, B = c.belief, T = this.T;
    if (h.seen) { this.observe(dt); return; }
    if (c.idle) { if (T.on) { T.stop(); B.leads.length = 0; } return; }
    if (!h.wanted.searching && (!h.everSeen || B.seenTime < 0)) return;
    if (!T.on) {
      if (!h.lostTrail && !h.wanted.searching && this.glimpsed()) return;
      this.start();
      if (!T.on) return;
    } else if (h.known !== this.held) {
      if ((this.since += dt) < 0.5) return;
      this.restart();
    }
    this.held = h.known;

    T.step(dt);
    if ((this.think -= dt) <= 0) { this.think = THINK; this.ponder(THINK); }
    this.press(dt);
    T.publish(B.leads);
  }

  guess(): { at: XZ; vel: XZ } | null {
    const c = this.c, h = c.h;
    if (c.idle || this.ride) return null;
    if (!this.T.on) {
      if (this.glimpsed()) return null;
      if (c.belief.seenTime < 0) return null;
      this.start();
      if (!this.T.on) return null;
      this.T.publish(c.belief.leads);
    } else if (h.known !== this.held) return null;
    const g = this.T.guess();
    if (g) this.held = g.at;
    return g;
  }

  private glimpsed() {
    const c = this.c, h = c.h, last = this.T.watch.latest;
    if (this.broke || c.belief.dark >= (this.car ? KEEP.glimpse.car : KEEP.glimpse.foot) || c.tac.refuge || !last) return false;
    const [vx, vz] = h.knownVel, a = Math.hypot(last.vx, last.vz), b = Math.hypot(vx, vz);
    if (a < 1 || b < 1) return true;
    const turn = turnOf(last.vx / a, last.vz / a, vx / b, vz / b);
    this.lean0 ??= this.T.watch.read(this.car, null)?.lean ?? 0;
    const expected = this.car && Math.abs(this.lean0) > 0.15 && Math.sign(turn) === Math.sign(this.lean0);
    if (Math.abs(turn) > (expected ? 1.6 : this.car ? 0.25 : 0.5)) this.broke = true;
    return !this.broke;
  }

  private observe(dt: number) {
    const c = this.c, T = this.T, p = this.P, v = c.car;
    if (T.on) { T.learn(p.position.x, p.position.z); T.stop(); T.watch.cut(); }
    this.held = this.lean0 = null; this.broke = false; this.pressed = 0; this.called = false;
    this.ride = p.mode === 'drive' && !v;
    if (!!v !== this.car) { this.car = !!v; T.watch.reset(); }
    if ((this.beat -= dt) > 0) return;
    this.beat = SAMPLE;
    const { x, z } = p.position, sp = Math.hypot(p.velocity.x, p.velocity.z);
    if (this.car) { const s = c.h.streetOfTarget?.(x, z); this.minor = sp > 5 && (!s || !isStreet(s.edge.road)); }
    else this.minor = sp > 3 && !c.h.walks.snap(x, z, 6) && !c.h.onStreet?.(x, z, 6);
    const steer = v?.steer ? clamp((v.steer * sp * sp) / 30, -1, 1) : 0;
    T.watch.add({
      t: c.ctx.time, x, z, vx: p.velocity.x, vz: p.velocity.z, steer, brake: !!v?.braking,
      signal: v?.indicator === 'left' ? 1 : v?.indicator === 'right' ? -1 : 0, nose: v ? yawForward(v.yaw) : undefined,
    }, this.car, this.minor);
    this.chaser = this.nearest(x, z)?.at ?? null;
  }

  private nearest(x: number, z: number): { at: XZ; d: number; u: Unit } | null {
    const h = this.c.h;
    let best: { at: XZ; d: number; u: Unit } | null = null;
    for (const o of h.cars) if ((o.mode === 'chase' || o.mode === 'search') && this.c.holder(o) !== 'bait') { const d = dist(o.d.x, o.d.z, x, z); if (!best || d < best.d) best = { at: [o.d.x, o.d.z], d, u: o }; }
    for (const o of h.cops) if (o.state === 'chase' || o.state === 'search') { const d = dist(o.position.x, o.position.z, x, z); if (!best || d < best.d) best = { at: [o.position.x, o.position.z], d, u: o }; }
    return best;
  }

  private start() {
    const c = this.c, h = c.h, T = this.T, B = c.belief;
    if (this.ride) return;
    const fooled = c.shaken || c.tac.evasion?.off >= 0;
    const S = B.seenTime >= 0 ? T.watch.read(this.car, this.chaser) : null;
    const [kx, kz] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
    if (!S || fooled || dist(kx, kz, S.at[0], S.at[1]) > (this.car ? 60 : 15)) { this.restart(); return; }
    if (dist(kx, kz, S.at[0], S.at[1]) > 0.5) {
      const last = T.watch.latest!;
      T.watch.add({ ...last, t: c.ctx.time, x: kx, z: kz, vx, vz, steer: 0, brake: false, nose: undefined }, this.car, this.minor);
      const R = T.watch.read(this.car, this.chaser)!;
      if (Math.abs(S.lean) > Math.abs(R.lean)) R.lean = S.lean;
      R.slowing = Math.max(R.slowing, S.slowing);
      T.begin(R);
    } else T.begin(S);
    this.held = h.known; this.think = THINK; this.since = 1;
  }

  private restart() {
    const c = this.c, h = c.h, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
    const car = c.belief.seenTime >= 0 ? this.car : !!c.car;
    const S: Sighting = { at: [h.known[0], h.known[1]], vel: [vx, vz], from: sp > 0.5 ? [vx / sp, vz / sp] : [0, 0], lean: 0, slowing: 0, cruise: sp, car, steady: 1, chaser: null };
    this.T.begin(S, c.shaken);
    this.held = h.known; this.think = THINK; this.since = 0;
  }

  private eyes(): Eye[] {
    const c = this.c, h = c.h, w = h.wanted, car = !!this.T.from?.car;
    const base = RESPONSE[w.level].sight * (car ? 1.3 : 0.9) * (1 - 0.45 * w.fatigue);
    const reach = w.searching ? base * 0.7 * (w.level <= 2 ? 0.8 : 1) : car ? Math.max(base, 120) : base;
    const out: Eye[] = [];
    for (const o of h.cars) {
      if (o.mode === 'leave' || o.mode === 'patrol' || (o as { crew?: number }).crew === 0 || c.holder(o) === 'bait') continue;
      const [fx, fz] = yawForward(o.d.yaw); out.push({ x: o.d.x, z: o.d.z, fx, fz, reach, cone: w.searching });
    }
    for (const o of h.cops) {
      if (o.state === 'down' || o.state === 'leave') continue;
      const [fx, fz] = yawForward(o.yaw); out.push({ x: o.position.x, z: o.position.z, fx, fz, reach, cone: w.searching });
    }
    return out;
  }

  private ponder(dt: number) {
    const c = this.c, T = this.T, was = T.main;
    if (!this.sharp) return;
    if (!this.called && T.t > 1 && !c.h.wanted.searching && was && was.way.path.len > 20 && !c.scripted) {
      this.called = true;
      c.ctx.events.emit('police:moment', { kind: 'track', at: was.lead.at, text: 'Police are guessing where you went' });
    }
    const n = T.look(this.eyes(), dt);
    if (n && T.main && T.main !== was && !T.main.gone) {
      c.ctx.events.emit('police:moment', { kind: 'ruled-out', at: was!.lead.at });
      if (c.ctx.time - this.told > 20 && !c.scripted) {
        this.told = c.ctx.time;
        const m = T.main, st = T.from?.car ? shortStreet(c.h.roads.snap(m.lead.at[0], m.lead.at[1], 15)?.edge.road.name) : '';
        c.radio(st ? `Nothing here. {She} must have taken ${st}.` : `Not this way. {She} must have gone ${compass(m.dx * 5, m.dz * 5)!.replace('bound', '')}.`, this.nearest(m.lead.at[0], m.lead.at[1])?.u);
      }
    }
    this.listen(dt);
  }

  private listen(dt: number) {
    const c = this.c, T = this.T, S = T.from, p = this.P;
    if (!S || T.t > HEAR.lasts || c.scripted || c.cover.hidden > 0.3 || c.tac.refuge?.roofed) return;
    const sp = c.speed, v = c.car;
    if (S.car !== !!v || (!v && p.mode !== 'foot')) return;
    const loud = v ? (v.handling?.boosting || (v.slip ?? 0) > 0.5 ? 1.3 : 1) : 1;
    if (sp < (v ? HEAR.engineMin : HEAR.stepsMin) && loud === 1) return;
    const range = (v ? HEAR.engine * clamp(0.6 + sp / 40, 0.6, 1.2) : HEAR.steps) * loud;
    const ear = this.nearest(p.position.x, p.position.z);
    if (!ear || ear.d > range) return;
    const err = ear.d * 0.35, a = this.rng() * 6.283;
    T.hear({ ear: ear.at, at: [p.position.x + Math.cos(a) * err, p.position.z + Math.sin(a) * err], k: 1 - (ear.d / range) * 0.6 }, dt);
  }

  private press(dt: number) {
    const c = this.c, h = c.h, w = h.wanted, T = this.T, k = T.main, S = T.from;
    if (!k || !S || k.gone || w.searching || h.lostTrail || c.scripted || !this.sharp || c.tac.clinging) return;
    if (c.layer<Layer & { breaking?: boolean }>('sight')?.breaking) return;
    if (k.way.path.len < 5) return;
    const car = S.car, most = (car ? PRESS.car : PRESS.foot)[w.level] * (1 - w.fatigue);
    const p = this.P.position, off = dist(p.x, p.z, k.lead.at[0], k.lead.at[1]);
    if (off > (car ? PRESS.cold.car : PRESS.cold.foot)) {
      if (this.pressed > 0) c.loosen(1); else if (!car) c.loosen(dt / w.memory);
      return;
    }
    if (this.pressed >= most || k.lead.weight < PRESS.trust) return;
    if (c.cover.hidden > 0.3 || (!car && c.tac.breath?.on)) return;
    if (w.unseen < w.memory * 0.5 || off > (car ? PRESS.warm.car : PRESS.warm.foot)) return;
    const near = this.nearest(k.lead.at[0], k.lead.at[1]);
    if (!near || near.d > (car ? PRESS.near.car : PRESS.near.foot)) return;
    if (isCar(near.u) && near.u.d.speed < 5) return;
    this.pressed += dt;
    c.loosen(-dt / w.memory);
  }
}

export const make: MakeLayer = (c) => (c.h.roads && c.h.obs ? new Tracking(c) : null);

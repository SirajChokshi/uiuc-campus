import type { XZ } from '../../../../core/data.ts';
import { clamp, dist, Path, type Obstacles, type RoadGraph } from '../../nav.ts';
import type { Lead } from '../api.ts';
import { groundWays, runOn, straighten } from './ground.ts';
import { extendRoad, roadWays, type Way } from './roads.ts';
import { HEAR, KEEP, PACE } from './tuning.ts';
import { turnOf, Watch, type Choice, type Sighting } from './watch.ts';

export interface World { roads: RoadGraph; walks: RoadGraph; obs: Pick<Obstacles, 'free' | 'crosses' | 'sees' | 'clear'> }
export interface Eye { x: number; z: number; fx: number; fz: number; reach: number; cone: boolean }

export interface Track { way: Way; lead: Lead; s: number; v: number; prior: number; heard: number; looked: number; gone: boolean; dx: number; dz: number }

export interface Sound { ear: XZ; at: XZ; k: number }

export class Tracker {
  readonly watch = new Watch();
  tracks: Track[] = [];
  main: Track | null = null;
  from: Sighting | null = null;
  t = 0;
  fooled = false;
  private W: World;
  private cruise = 0;
  private dropped = 0;

  constructor(W: World) { this.W = W; }

  get on() { return !!this.main; }
  reset() { this.stop(); this.watch.reset(); }
  stop() { this.tracks = []; this.main = null; this.from = null; this.t = 0; this.fooled = false; this.dropped = 0; }

  begin(S: Sighting, fooled = false) {
    this.stop();
    const { roads, walks, obs } = this.W, H = this.watch.habits, sp = Math.hypot(S.vel[0], S.vel[1]);
    this.from = S; this.fooled = fooled;
    let ways: Way[] = [];
    if (S.car) {
      const usual = Math.max(S.cruise, H.pace);
      this.cruise = sp < 3 ? sp : Math.min(PACE.top, Math.max(sp, PACE.floor, sp + (usual - sp) * PACE.regain));
      if (sp >= 1.5) ways = roadWays(roads, obs, S, H, 8, fooled);
      if (sp >= 1.5 && !ways.length) ways = groundWays(obs, [], S, H, 160, 5, fooled);
    } else {
      this.cruise = sp < 1.2 ? 0 : Math.min(10, Math.max(S.cruise, sp * 0.95)) * (0.7 + 0.3 * S.steady);
      if (sp >= 1.2) ways = groundWays(obs, [walks, roads], S, H, clamp(this.cruise * 13, 45, 110), 7, fooled);
    }
    if (!ways.length) ways = [{ path: new Path([S.at, [S.at[0] + 0.01, S.at[1]]]), p: 1, choice: 'straight', fork: 0, bends: [], dead: true }];
    const sum = ways.reduce((a, w) => a + w.p, 0) || 1;
    this.tracks = ways.map((way) => {
      const q = way.path.at(0.5);
      return { way, lead: { path: way.path.pts, weight: way.p / sum, at: [S.at[0], S.at[1]] }, s: 0, v: Math.min(sp, S.car ? PACE.top : 10), prior: way.p / sum, heard: 1, looked: 0, gone: false, dx: q.dx, dz: q.dz };
    });
    this.main = this.tracks[0];
    this.share();
  }

  step(dt: number) {
    const S = this.from;
    if (!S) return;
    this.t += dt;
    const fade = S.car ? Math.max(PACE.keep, 1 - Math.max(0, this.t - 6) * PACE.fade) : Math.max(PACE.footKeep, 1 - this.t * PACE.footFade);
    for (const k of this.tracks) {
      if (k.gone && k !== this.main) continue;
      let want = this.cruise * fade;
      if (S.car) {
        for (const [s, v] of k.way.bends) {
          if (s < k.s - 6) continue;
          if (s > k.s + 60) break;
          want = Math.min(want, Math.sqrt(v * v + 2 * 6 * Math.max(0, s - k.s - 4)));
        }
        k.v += clamp(want - k.v, -8 * dt, PACE.accel * dt);
      } else k.v += clamp(want - k.v, -4 * dt, 3 * dt);
      if (!k.gone && !k.way.dead && k.way.path.len - k.s < (k === this.main ? 30 : 12)) this.grow(k);
      k.s = Math.min(k.way.path.len, k.s + k.v * dt);
      if (k.way.path.len < 1) continue;
      const q = k.way.path.at(k.s);
      k.lead.at = [q.x, q.z]; k.dx = q.dx; k.dz = q.dz;
    }
  }

  private grow(k: Track) {
    const w = k.way, S = this.from!;
    if (w.path.len > (S.car ? 1200 : 260)) { w.dead = true; return; }
    if (w.end) extendRoad(this.W.roads, w, S, this.watch.habits);
    else {
      const e = w.path.at(w.path.len), more = runOn(this.W.obs, e.x, e.z, [e.dx, e.dz], 50);
      if (more.length < 4) w.dead = true;
      else w.path = new Path([...w.path.pts, ...straighten(this.W.obs, more).slice(1)]);
    }
    k.lead.path = w.path.pts;
  }

  guess(): { at: XZ; vel: XZ } | null {
    const k = this.main;
    if (!k || !this.from) return null;
    if (k.way.path.len < 1) return { at: k.lead.at, vel: [this.from.vel[0], this.from.vel[1]] };
    const v = Math.max(k.v, this.from.car ? 5 : 2);
    return { at: k.lead.at, vel: [k.dx * v, k.dz * v] };
  }

  look(eyes: readonly Eye[], dt: number) {
    const S = this.from;
    if (!S || this.t < KEEP.settle || !eyes.length) return 0;
    const cap = S.car ? KEEP.reach.car : KEEP.reach.foot, least = S.car ? 15 : 5;
    let n = 0;
    for (const k of this.tracks) {
      if (k.gone) continue;
      const P = k.way.path, d = Math.max(least, k.s * KEEP.spread);
      if (k.s < k.way.fork + least * 0.6 && P.len > 1) continue;
      const seen = this.empty(eyes, P, k.s, d, cap);
      k.looked = seen ? k.looked + dt : Math.max(0, k.looked - dt);
      if (k.looked >= KEEP.look) { k.gone = true; this.dropped += k.prior; n++; }
    }
    if (n) this.share();
    return n;
  }

  private empty(eyes: readonly Eye[], P: Path, s: number, d: number, cap: number) {
    const obs = this.W.obs;
    for (const o of [0, -1, 1]) {
      const q = P.at(s + o * d);
      let ok = false;
      for (const e of eyes) {
        const dx = q.x - e.x, dz = q.z - e.z, l = Math.hypot(dx, dz);
        if (l > Math.min(cap, e.reach)) continue;
        if (e.cone && l > 8 && (dx * e.fx + dz * e.fz) / l < 0.3) continue;
        if (l < 5 || obs.sees(e.x, e.z, q.x, q.z)) { ok = true; break; }
      }
      if (!ok) return false;
    }
    return true;
  }

  hear(snd: Sound, dt: number) {
    const S = this.from;
    if (!S || this.fooled || this.t > HEAR.lasts) return;
    const [ex, ez] = snd.ear, sx = snd.at[0] - ex, sz = snd.at[1] - ez, sl = Math.hypot(sx, sz) || 1;
    for (const k of this.tracks) {
      if (k.gone) continue;
      const kx = k.lead.at[0] - ex, kz = k.lead.at[1] - ez, kl = Math.hypot(kx, kz) || 1;
      const fit = (sx * kx + sz * kz) / (sl * kl) - Math.min(1, Math.abs(sl - kl) / (sl + kl));
      k.heard = clamp(k.heard * Math.exp(HEAR.rate * snd.k * dt * (fit - 0.3)), 1 / HEAR.most, HEAR.most);
    }
    this.share();
  }

  private mass(k: Track) { return k.gone ? 0 : k.prior * k.heard; }

  private share() {
    let sum = 0;
    for (const k of this.tracks) sum += this.mass(k);
    const all = sum + this.dropped * 0.35;
    for (const k of this.tracks) k.lead.weight = all > 0 ? this.mass(k) / all : 0;
    this.tracks.sort((a, b) => b.lead.weight - a.lead.weight);
    const top = this.tracks[0];
    if (top && !top.gone && (!this.main || this.main.gone || top.lead.weight > this.main.lead.weight * KEEP.swap)) this.main = top;
  }

  publish(out: Lead[]) {
    out.length = 0;
    for (const k of this.tracks) {
      if (k.gone || out.length >= KEEP.most) break;
      if (out.length && k.lead.weight < KEEP.least) break;
      out.push(k.lead);
    }
    if (!out.length && this.main) { this.main.lead.weight = 0.05; out.push(this.main.lead); }
  }

  learn(x: number, z: number): Choice | null {
    const S = this.from;
    if (!S || this.t < 2.5 || this.fooled) return null;
    const sp = Math.hypot(S.vel[0], S.vel[1]), d = dist(S.at[0], S.at[1], x, z);
    if (sp < 1.5 || d < (S.car ? 40 : 10)) return null;
    let best: Track | null = null, bd = S.car ? 18 : 8;
    for (const k of this.tracks) {
      const q = k.way.path.project(x, z, 0, k.way.path.len);
      if (q.d < bd - 2 || (!best && q.d < bd)) { bd = q.d; best = k; }
    }
    const a = turnOf(S.vel[0] / sp, S.vel[1] / sp, (x - S.at[0]) / d, (z - S.at[1]) / d);
    const c: Choice = best && best.way.choice !== 'straight' ? best.way.choice : Math.abs(a) > 2.1 ? 'back' : best ? 'straight' : Math.abs(a) < 0.6 ? 'straight' : a > 0 ? 'left' : 'right';
    this.watch.habits.note(c, true);
    return c;
  }
}

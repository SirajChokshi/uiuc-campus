import type { XZ } from '../../../../../core/data.ts';
import type { Markers } from '../../../fx.ts';
import { dist, Path } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { toward } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import { along } from '../../../play-world/patrol/keeper.ts';
import type { DriveStyle } from '../api.ts';
import type { Chase, Place, Scene, Suspect } from '../contract.ts';
import { bare, DISPATCH } from './cast.ts';
import type { Want } from './gazetteer.ts';

export const scaleOf = (sc: Scene) => (sc.atlas.big ? 1 : 0.45);

export function rel(sc: Scene, s: Suspect) {
  const dx = sc.me[0] - s.at[0], dz = sc.me[1] - s.at[1], sin = Math.sin(s.v.yaw), cos = Math.cos(s.v.yaw);
  return { fwd: -dx * sin - dz * cos, side: dx * cos - dz * sin };
}

export function fleeFrom(sc: Scene, place: Place, style: DriveStyle, len = 700, shun?: Path | null): Path | null {
  const p = place.stop.center, home = sc.sh.c.start.center;
  let best: Path | null = null, top = -Infinity;
  for (const yaw of place.stop.oneway ? [place.stop.yaw] : [place.stop.yaw, place.stop.yaw + Math.PI]) {
    const path = sc.routes.escape(p, yaw, sc.me, style, len, sc.rng, { toward: home, shun });
    if (!path) continue;
    const score = dist(path.sample(80).at, sc.me) - dist(p, sc.me) + path.length * 0.1;
    if (score > top) { top = score; best = path; }
  }
  return best;
}

export function spawnOn(sc: Scene, path: Path | null, place: Place, who: 'main' | 'partner' = 'main', s = 0): Suspect | null {
  const spot = path ? sc.routes.laneOn(path, along(sc.sh, sc.routes, path, s, who)) : { at: place.stop.lane, yaw: place.stop.yaw };
  return sc.suspect(spot.at, spot.yaw, who);
}

export function cut(sc: Scene, path: Path, a: number, b: number, style: DriveStyle = 'direct'): Path {
  b = Math.min(b, path.length);
  const q = path.sample(a), way = sc.routes.way(q.at, path.sample(b).at, style, Math.atan2(-q.dx, -q.dz));
  return way && way.length < (b - a) * 1.3 + 40 && dist(way.sample(way.length).at, path.sample(b).at) < 30 ? way : kit.trim(path, a, b);
}

export function wayTo(sc: Scene, from: XZ, yaw: number, what: Want, lo: number, hi: number, avoid: Place[] = [], style: DriveStyle = 'direct'): { place: Place; path: Path } | null {
  const skip = [...avoid], k = scaleOf(sc);
  let best: { place: Place; path: Path } | null = null, top = -Infinity;
  for (let i = 0; i < 3; i++) {
    const place = sc.atlas.pick(what, from, [lo, hi], sc.rng, skip, sc.sh.c.start.center);
    if (!place) break;
    skip.push(place);
    const path = sc.routes.way(from, place.stop.center, style, yaw);
    if (!path || path.length < lo * k * 0.5) continue;
    const q = path.sample(40).at, d = dist(q, from) || 1;
    const on = ((q[0] - from[0]) * -Math.sin(yaw) + (q[1] - from[1]) * -Math.cos(yaw)) / d;
    const score = on * 2 - Math.max(0, path.length - hi * k) / 100;
    if (score > top) { top = score; best = { place, path }; }
    if (on > 0.3 && path.length < hi * k * 1.3) break;
  }
  return best;
}

export class Surge {
  private now = 1; private want = 1; private left = 0; private then: [number, number][] = [];
  base = 1;
  go(k: number, t: number, ...then: [number, number][]) { this.want = k; this.left = t; this.then = then; }
  get busy() { return this.left > 0; }
  get level() { return this.left > 0 ? this.want : 1; }
  tick(c: Chase, dt: number) {
    if (this.left > 0 && (this.left -= dt) <= 0) { const n = this.then.shift(); if (n) [this.want, this.left] = n; }
    this.now = toward(this.now, this.base * this.level, 0.6 * dt);
    c.boost = this.now;
  }
}

export class Clues {
  private list: { at: XZ; t: number; got: number }[] = [];
  private queue = 0; private wait = 0; private side = 1;
  got = 0; dropped = 0;
  private sc: Scene;
  constructor(sc: Scene) { this.sc = sc; }
  get live() { return this.list.some((c) => c.got < 0); }
  drop(n: number) { this.queue += n; this.wait = 0; }
  clear() { this.list = []; this.queue = 0; }
  tick(s: Suspect, dt: number) {
    if (this.queue > 0 && (this.wait -= dt) <= 0) {
      this.queue--; this.wait = 0.9; this.side = -this.side; this.dropped++;
      let at = local(s.at, s.v.yaw, -s.v.size.z / 2 - 1.5, this.side * 2.2);
      if (!this.sc.atlas.roads.sites.onRoadway(at)) at = local(s.at, s.v.yaw, -s.v.size.z / 2 - 1.5);
      this.list.push({ at, t: 9, got: -1 });
    }
    let n = 0;
    for (const c of this.list) {
      if (c.got >= 0) { c.got += dt; continue; }
      c.t -= dt;
      if (this.sc.driving && dist(c.at, this.sc.me) < 4.2) { c.got = 0; this.got++; n++; this.sc.sh.sound('collect', 0.7, undefined, 1 + this.got * 0.06); this.sc.sh.feel(0.25, 90); }
    }
    if (this.list.length) this.list = this.list.filter((c) => c.t > 0 && c.got < 0.3);
    return n;
  }
  paint(fx: Markers) { for (const c of this.list) fx.token(c.at[0], c.at[1], '#6fb7ff', c.at[0], c.got >= 0 ? c.got : c.t < 0.3 ? 0.3 - c.t : -1, 160); }
}

export function banter(sc: Scene, s: Suspect) {
  let said = false, wait = 5;
  return (c: Chase, dt: number) => {
    wait -= dt;
    if (said || wait > 0 || s.gap > 45 || c.t < 4) return;
    if (!sc.sh.chat('You', s.who.order, 0.3)) return;
    said = true;
    sc.sh.sound('siren_chirp', 0.6);
    sc.sh.retort(2.6, bare(s.who.name), s.who.back);
  };
}

export const mutter = (sc: Scene, s: Suspect, text: string | readonly string[]) => sc.sh.chat(bare(s.who.name), text, -1.5);
export const advise = (sc: Scene, text: string | readonly string[]) => sc.sh.chat(DISPATCH, text, -1);
